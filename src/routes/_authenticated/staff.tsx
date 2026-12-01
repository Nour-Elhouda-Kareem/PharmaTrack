import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageIntro, Panel, Pill, RouteError, RouteNotFound } from "@/components/pharma/shared";
import { useMe } from "@/hooks/use-me";
import { supabase } from "@/integrations/supabase/client";
import { errorMessage } from "@/lib/pharmacy";
import { refreshPharmacy, staffQuery, type Role } from "@/lib/queries";
import { pageHead } from "@/lib/search";

export const Route = createFileRoute("/_authenticated/staff")({
  loader: ({ context }) => context.queryClient.ensureQueryData(staffQuery),
  head: () => pageHead("Staff", "Give staff access and choose who is a manager or a pharmacist."),
  component: StaffPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function StaffPage() {
  const me = useMe();
  const queryClient = useQueryClient();
  const { data: staff } = useSuspenseQuery(staffQuery);

  // The database only lets managers change roles; this screen mirrors that.
  const setRole = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: Role | null }) => {
      const removed = await supabase.from("user_roles").delete().eq("user_id", userId);
      if (removed.error) throw new Error(removed.error.message);
      if (role) {
        const added = await supabase.from("user_roles").insert({ user_id: userId, role });
        if (added.error) throw new Error(added.error.message);
      }
    },
    onSuccess: async () => {
      await refreshPharmacy(queryClient);
      toast.success("Access updated");
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (me.role !== "manager") {
    return (
      <PageIntro title="Staff" description="Only managers can see and change staff access." />
    );
  }

  return (
    <>
      <PageIntro
        title="Staff"
        description="New accounts have no access until you give them a role here."
      />
      <Panel>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Access</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {staff.map((person) => (
              <TableRow key={person.id}>
                <TableCell className="font-semibold whitespace-nowrap">
                  {person.name}
                  {person.id === me.id ? (
                    <span className="ml-2 text-xs font-normal text-muted-foreground">(you)</span>
                  ) : null}
                </TableCell>
                <TableCell>{person.email}</TableCell>
                <TableCell>
                  {person.id === me.id ? (
                    <Pill kind="success">Manager</Pill>
                  ) : (
                    <Select
                      value={person.role ?? "none"}
                      disabled={setRole.isPending}
                      onValueChange={(value) =>
                        setRole.mutate({
                          userId: person.id,
                          role: value === "manager" || value === "pharmacist" ? value : null,
                        })
                      }
                    >
                      <SelectTrigger className="w-40" aria-label={`Access for ${person.name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No access</SelectItem>
                        <SelectItem value="pharmacist">Pharmacist</SelectItem>
                        <SelectItem value="manager">Manager</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>
    </>
  );
}
