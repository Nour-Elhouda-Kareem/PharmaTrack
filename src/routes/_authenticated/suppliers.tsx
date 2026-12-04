import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Loader2, Pencil, Plus, ReceiptText, Trash2 } from "lucide-react";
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
  SubNav,
  Toolbar,
  subNavProps,
} from "@/components/pharma/shared";
import { supabase } from "@/integrations/supabase/client";
import { errorMessage, fieldErrors } from "@/lib/pharmacy";
import { refreshPharmacy, suppliersQuery, type SupplierRow } from "@/lib/queries";
import { pageHead, searchString } from "@/lib/search";

interface Search {
  q?: string | undefined;
  new?: string | undefined;
}

export const Route = createFileRoute("/_authenticated/suppliers")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    q: searchString(s, "q"),
    new: searchString(s, "new"),
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(suppliersQuery),
  head: () => pageHead("الموردون", "أدِر الموردين الذين تشتري منهم صيدليتك."),
  component: SuppliersPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const supplierSchema = z.object({
  name: z.string().trim().min(1, "اسم المورد مطلوب").max(120, "الاسم طويل جدًا"),
  contact_person: z.string().trim().max(120, "النص طويل جدًا"),
  phone: z.string().trim().max(40, "النص طويل جدًا"),
  email: z.union([z.literal(""), z.string().trim().email("أدخل بريدًا إلكترونيًا صحيحًا").max(255)]),
  address: z.string().trim().max(300, "النص طويل جدًا"),
  notes: z.string().trim().max(500, "النص طويل جدًا"),
});

function SuppliersPage() {
  const { q = "", new: openNew } = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const { data: suppliers } = useSuspenseQuery(suppliersQuery);
  const [editing, setEditing] = useState<SupplierRow | "new" | null>(null);
  const [deleting, setDeleting] = useState<SupplierRow | null>(null);

  // A shortcut link can ask for the "add" form; open it once and tidy the address.
  useEffect(() => {
    if (!openNew) return;
    setEditing("new");
    void navigate({ to: ".", search: (prev) => ({ ...prev, new: undefined }), replace: true });
  }, [openNew, navigate]);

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
            ? `لا يمكن حذف ${supplier.name} لوجود مشتريات مسجلة له.`
            : error.message,
        );
      }
    },
    onSuccess: async (_data, supplier) => {
      await refreshPharmacy(queryClient);
      toast.success(`تم حذف ${supplier.name}`);
      setDeleting(null);
    },
    onError: (error) => {
      toast.error(errorMessage(error));
      setDeleting(null);
    },
  });

  return (
    <>
      <SubNav>
        <Link to="/suppliers" {...subNavProps}>
          الموردون
        </Link>
        <Link to="/purchases" {...subNavProps}>
          المشتريات
        </Link>
      </SubNav>
      <PageIntro
        title="الموردون"
        description={`عدد الموردين المسجلين: ${suppliers.length}`}
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus />
            إضافة مورد
          </Button>
        }
      />
      <Panel>
        <Toolbar>
          <SearchInput
            label="البحث في الموردين"
            placeholder="ابحث بالاسم أو المسؤول أو الهاتف أو البريد"
            value={q}
            onChange={(value) =>
              void navigate({ to: ".", search: { q: value || undefined }, replace: true })
            }
          />
        </Toolbar>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>المورد</TableHead>
              <TableHead>المسؤول</TableHead>
              <TableHead>الهاتف</TableHead>
              <TableHead>البريد الإلكتروني</TableHead>
              <TableHead>العنوان</TableHead>
              <TableHead className="text-end">الإجراءات</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <EmptyRow colSpan={6}>لا يوجد موردون يطابقون بحثك.</EmptyRow>
            ) : (
              rows.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="min-w-44 font-semibold">
                    <bdi>{s.name}</bdi>
                    {s.notes ? (
                      <span className="block text-xs font-normal text-muted-foreground">
                        <bdi>{s.notes}</bdi>
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="whitespace-nowrap"><bdi>{s.contact_person || "—"}</bdi></TableCell>
                  <TableCell className="whitespace-nowrap">
                    <span dir="ltr">{s.phone || "—"}</span>
                  </TableCell>
                  <TableCell><bdi dir="ltr">{s.email || "—"}</bdi></TableCell>
                  <TableCell className="min-w-40"><bdi>{s.address || "—"}</bdi></TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button asChild variant="ghost" size="icon">
                        <Link
                          to="/purchases"
                          search={{ supplier: s.id }}
                          aria-label={`مشتريات ${s.name}`}
                          title="سجل المشتريات"
                        >
                          <ReceiptText />
                        </Link>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`تعديل ${s.name}`}
                        onClick={() => setEditing(s)}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:text-destructive"
                        aria-label={`حذف ${s.name}`}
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
            <AlertDialogTitle>حذف {deleting?.name}؟</AlertDialogTitle>
            <AlertDialogDescription>
              سيُحذف المورد من سجلاتك، ولا يمكن التراجع عن ذلك.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={remove.isPending}
              onClick={(event) => {
                event.preventDefault();
                if (deleting) remove.mutate(deleting);
              }}
            >
              حذف المورد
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
      toast.success(supplier ? "تم تحديث المورد" : "تمت إضافة المورد");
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
          <DialogTitle>{supplier ? `تعديل ${supplier.name}` : "إضافة مورد"}</DialogTitle>
          <DialogDescription>بيانات التواصل للطلبات والتوريد.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
          <Field label="اسم المورد" htmlFor="s-name" error={errors["name"]}>
            <Input id="s-name" value={form.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label="المسؤول" htmlFor="s-contact" error={errors["contact_person"]}>
            <Input
              id="s-contact"
              value={form.contact_person}
              onChange={(e) => set("contact_person", e.target.value)}
            />
          </Field>
          <Field label="رقم الهاتف" htmlFor="s-phone" error={errors["phone"]}>
            <Input
              id="s-phone"
              type="tel"
              value={form.phone}
              onChange={(e) => set("phone", e.target.value)}
            />
          </Field>
          <Field label="البريد الإلكتروني" htmlFor="s-email" error={errors["email"]}>
            <Input
              id="s-email"
              type="email"
              value={form.email}
              onChange={(e) => set("email", e.target.value)}
            />
          </Field>
          <Field
            label="العنوان"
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
          <Field label="ملاحظات" htmlFor="s-notes" error={errors["notes"]} className="sm:col-span-2">
            <Textarea
              id="s-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => set("notes", e.target.value)}
            />
          </Field>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>
              إلغاء
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? <Loader2 className="animate-spin" /> : null}
              {supplier ? "حفظ التغييرات" : "إضافة مورد"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
