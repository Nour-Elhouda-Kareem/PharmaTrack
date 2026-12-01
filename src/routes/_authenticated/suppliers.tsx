import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  EmptyRow,
  Field,
  PageIntro,
  Panel,
  RouteError,
  RouteNotFound,
  SearchInput,
  Toolbar,
} from "@/components/pharma/shared";
import { supabase } from "@/integrations/supabase/client";
import { errorMessage, fieldErrors } from "@/lib/pharmacy";
import { refreshPharmacy, suppliersQuery, type SupplierRow } from "@/lib/queries";
import { pageHead, searchString } from "@/lib/search";

interface Search {
  q?: string | undefined;
}

export const Route = createFileRoute("/_authenticated/suppliers")({
  validateSearch: (s: Record<string, unknown>): Search => ({ q: searchString(s, "q") }),
  loader: ({ context }) => context.queryClient.ensureQueryData(suppliersQuery),
  head: () => pageHead("Suppliers", "Manage the suppliers your pharmacy buys from."),
  component: SuppliersPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const supplierSchema = z.object({
  name: z.string().trim().min(1, "Supplier name is required").max(120, "Name is too long"),
  contact_person: z.string().trim().max(120, "Too long"),
  phone: z.string().trim().max(40, "Too long"),
  email: z.union([z.literal(""), z.string().trim().email("Enter a valid email").max(255)]),
  address: z.string().trim().max(300, "Too long"),
  notes: z.string().trim().max(500, "Too long"),
});

function SuppliersPage() {
  const { q = "" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const { data: suppliers } = useSuspenseQuery(suppliersQuery);
  const [editing, setEditing] = useState<SupplierRow | "new" | null>(null);
  const [deleting, setDeleting] = useState<SupplierRow | null>(null);

  const term = q.trim().toLowerCase();
  const rows = suppliers.filter(
    (s) =>
      term === "" ||
      s.name.toLowerCase().includes(term) ||
      s.contact_person.toLowerCase().includes(term) ||
      s.phone.includes(term) ||
      s.email.toLowerCase().includes(term),
  );

  const remove = useMutation({
    mutationFn: async (supplier: SupplierRow) => {
      const { error } = await supabase.from("suppliers").delete().eq("id", supplier.id);
      if (error) {
        throw new Error(
          error.code === "23503"
            ? `${supplier.name} has purchases on record, so it can't be deleted.`
            : error.message,
        );
      }
    },
    onSuccess: async (_data, supplier) => {
      await refreshPharmacy(queryClient);
      toast.success(`${supplier.name} deleted`);
      setDeleting(null);
    },
    onError: (error) => {
      toast.error(errorMessage(error));
      setDeleting(null);
    },
  });

  return (
    <>
      <PageIntro
        title="Suppliers"
        description={`${suppliers.length} suppliers on record.`}
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus />
            Add supplier
          </Button>
        }
      />
      <Panel>
        <Toolbar>
          <SearchInput
            label="Search suppliers"
            placeholder="Search by name, contact, phone or email"
            value={q}
            onChange={(value) =>
              void navigate({ to: ".", search: { q: value || undefined }, replace: true })
            }
          />
        </Toolbar>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Supplier</TableHead>
              <TableHead>Contact person</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Address</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <EmptyRow colSpan={6}>No suppliers match your search.</EmptyRow>
            ) : (
              rows.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="min-w-44 font-semibold">
                    {s.name}
                    {s.notes ? (
                      <span className="block text-xs font-normal text-muted-foreground">
                        {s.notes}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{s.contact_person || "—"}</TableCell>
                  <TableCell className="whitespace-nowrap">{s.phone || "—"}</TableCell>
                  <TableCell>{s.email || "—"}</TableCell>
                  <TableCell className="min-w-40">{s.address || "—"}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${s.name}`}
                        onClick={() => setEditing(s)}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:text-destructive"
                        aria-label={`Delete ${s.name}`}
                        onClick={() => setDeleting(s)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Panel>

      {editing !== null ? (
        <SupplierDialog
          key={editing === "new" ? "new" : editing.id}
          supplier={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the supplier from your records. It can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={remove.isPending}
              onClick={(event) => {
                event.preventDefault();
                if (deleting) remove.mutate(deleting);
              }}
            >
              Delete supplier
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function SupplierDialog({ supplier, onClose }: { supplier: SupplierRow | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: supplier?.name ?? "",
    contact_person: supplier?.contact_person ?? "",
    phone: supplier?.phone ?? "",
    email: supplier?.email ?? "",
    address: supplier?.address ?? "",
    notes: supplier?.notes ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (key: keyof typeof form, value: string) => setForm({ ...form, [key]: value });

  const save = useMutation({
    mutationFn: async (values: z.infer<typeof supplierSchema>) => {
      const { error } = supplier
        ? await supabase.from("suppliers").update(values).eq("id", supplier.id)
        : await supabase.from("suppliers").insert(values);
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      await refreshPharmacy(queryClient);
      toast.success(supplier ? "Supplier updated" : "Supplier added");
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = supplierSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    save.mutate(parsed.data);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{supplier ? `Edit ${supplier.name}` : "Add supplier"}</DialogTitle>
          <DialogDescription>Contact details for ordering and deliveries.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
          <Field label="Supplier name" htmlFor="s-name" error={errors["name"]}>
            <Input id="s-name" value={form.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label="Contact person" htmlFor="s-contact" error={errors["contact_person"]}>
            <Input
              id="s-contact"
              value={form.contact_person}
              onChange={(e) => set("contact_person", e.target.value)}
            />
          </Field>
          <Field label="Phone number" htmlFor="s-phone" error={errors["phone"]}>
            <Input
              id="s-phone"
              type="tel"
              value={form.phone}
              onChange={(e) => set("phone", e.target.value)}
            />
          </Field>
          <Field label="Email" htmlFor="s-email" error={errors["email"]}>
            <Input
              id="s-email"
              type="email"
              value={form.email}
              onChange={(e) => set("email", e.target.value)}
            />
          </Field>
          <Field
            label="Address"
            htmlFor="s-address"
            error={errors["address"]}
            className="sm:col-span-2"
          >
            <Input
              id="s-address"
              value={form.address}
              onChange={(e) => set("address", e.target.value)}
            />
          </Field>
          <Field label="Notes" htmlFor="s-notes" error={errors["notes"]} className="sm:col-span-2">
            <Textarea
              id="s-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => set("notes", e.target.value)}
            />
          </Field>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? <Loader2 className="animate-spin" /> : null}
              {supplier ? "Save changes" : "Add supplier"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
