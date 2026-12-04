import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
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
import { Textarea } from "@/components/ui/textarea";
import {
  EmptyRow,
  Field,
  PageIntro,
  Panel,
  Pill,
  RouteError,
  RouteNotFound,
  SearchInput,
  Toolbar,
} from "@/components/pharma/shared";
import { supabase } from "@/integrations/supabase/client";
import { categoryLabel, unitLabel } from "@/lib/arabic";
import {
  CATEGORIES,
  UNITS,
  errorMessage,
  fieldErrors,
  formatMoney,
  medicineSchema,
} from "@/lib/pharmacy";
import { refreshPharmacy, stockQuery, type StockRow } from "@/lib/queries";
import { pageHead, searchString } from "@/lib/search";

interface Search {
  q?: string | undefined;
  category?: string | undefined;
  new?: string | undefined;
}

export const Route = createFileRoute("/_authenticated/medicines")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    q: searchString(s, "q"),
    category: searchString(s, "category"),
    new: searchString(s, "new"),
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(stockQuery),
  head: () => pageHead("الأدوية", "أضف الأدوية التي تبيعها صيدليتك وعدّلها وابحث فيها."),
  component: MedicinesPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function MedicinesPage() {
  const { q = "", category = "all", new: openNew } = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const { data: medicines } = useSuspenseQuery(stockQuery);
  const [editing, setEditing] = useState<StockRow | "new" | null>(null);
  const [deleting, setDeleting] = useState<StockRow | null>(null);

  const setSearch = (patch: Search) =>
    navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });

  // A shortcut link can ask for the "add" form; open it once and tidy the address.
  useEffect(() => {
    if (!openNew) return;
    setEditing("new");
    void navigate({ to: ".", search: (prev) => ({ ...prev, new: undefined }), replace: true });
  }, [openNew, navigate]);

  const term = q.trim().toLowerCase();
  const categories = Array.from(
    new Set<string>([...CATEGORIES, ...medicines.map((m) => m.category)]),
  );
  const rows = medicines.filter(
    (m) =>
      (category === "all" || m.category === category) &&
      (term === "" ||
        m.name.toLowerCase().includes(term) ||
        m.generic_name.toLowerCase().includes(term) ||
        (m.barcode ?? "").toLowerCase().includes(term) ||
        m.code.toLowerCase().includes(term)),
  );

  const remove = useMutation({
    mutationFn: async (medicine: StockRow) => {
      const { error } = await supabase.from("medicines").delete().eq("id", medicine.id);
      if (error) {
        throw new Error(
          error.code === "23503"
            ? `لا يمكن حذف ${medicine.name} لوجود مخزون أو مبيعات أو مشتريات مسجلة له.`
            : error.message,
        );
      }
    },
    onSuccess: async (_data, medicine) => {
      await refreshPharmacy(queryClient);
      toast.success(`تم حذف ${medicine.name}`);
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
        title="الأدوية"
        description={`عدد الأدوية في القائمة: ${medicines.length}`}
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus />
            إضافة دواء
          </Button>
        }
      />
      <Panel>
        <Toolbar>
          <SearchInput
            label="البحث في الأدوية"
            placeholder="ابحث بالاسم أو الباركود"
            value={q}
            onChange={(value) => void setSearch({ q: value || undefined })}
          />
          <Select
            value={category}
            onValueChange={(value) =>
              void setSearch({ category: value === "all" ? undefined : value })
            }
          >
            <SelectTrigger className="sm:w-52" aria-label="تصفية حسب التصنيف">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل التصنيفات</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c} value={c}>
                  {categoryLabel(c)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Toolbar>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>الرمز</TableHead>
              <TableHead>الدواء</TableHead>
              <TableHead>الباركود</TableHead>
              <TableHead>التصنيف</TableHead>
              <TableHead>الشركة المصنعة</TableHead>
              <TableHead className="text-end">سعر البيع</TableHead>
              <TableHead className="text-end">سعر الشراء</TableHead>
              <TableHead className="text-end">الحد الأدنى</TableHead>
              <TableHead>الوحدة</TableHead>
              <TableHead className="text-end">الإجراءات</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <EmptyRow colSpan={10}>لا توجد أدوية تطابق بحثك.</EmptyRow>
            ) : (
              rows.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="font-mono text-xs whitespace-nowrap"><bdi dir="ltr">{m.code}</bdi></TableCell>
                  <TableCell className="min-w-44">
                    <span className="font-semibold"><bdi>{m.name}</bdi></span>
                    <span className="block text-xs text-muted-foreground"><bdi>{m.generic_name}</bdi></span>
                  </TableCell>
                  <TableCell className="font-mono text-xs"><bdi dir="ltr">{m.barcode ?? "—"}</bdi></TableCell>
                  <TableCell>
                    <Pill kind="info">{categoryLabel(m.category)}</Pill>
                  </TableCell>
                  <TableCell className="whitespace-nowrap"><bdi>{m.manufacturer || "—"}</bdi></TableCell>
                  <TableCell className="text-end font-semibold tabular-nums">
                    {formatMoney(m.selling_price)}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {formatMoney(m.purchase_price)}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">{m.min_stock}</TableCell>
                  <TableCell>{unitLabel(m.unit)}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`تعديل ${m.name}`}
                        onClick={() => setEditing(m)}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:text-destructive"
                        aria-label={`حذف ${m.name}`}
                        onClick={() => setDeleting(m)}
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
        <MedicineDialog
          key={editing === "new" ? "new" : editing.id}
          medicine={editing === "new" ? null : editing}
          existing={medicines}
          categories={categories}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>حذف {deleting?.name}؟</AlertDialogTitle>
            <AlertDialogDescription>
              سيُحذف الدواء من القائمة، ولا يمكن التراجع عن ذلك.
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
              حذف الدواء
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function MedicineDialog({
  medicine,
  existing,
  categories,
  onClose,
}: {
  medicine: StockRow | null;
  existing: StockRow[];
  categories: string[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: medicine?.name ?? "",
    generic_name: medicine?.generic_name ?? "",
    barcode: medicine?.barcode ?? "",
    category: medicine?.category ?? "General",
    manufacturer: medicine?.manufacturer ?? "",
    description: medicine?.description ?? "",
    selling_price: medicine ? String(medicine.selling_price) : "",
    purchase_price: medicine ? String(medicine.purchase_price) : "0",
    min_stock: medicine ? String(medicine.min_stock) : "10",
    unit: medicine?.unit ?? "Box",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (key: keyof typeof form) => (value: string) => setForm({ ...form, [key]: value });

  const save = useMutation({
    mutationFn: async (values: ReturnType<typeof medicineSchema.parse>) => {
      const payload = { ...values, barcode: values.barcode === "" ? null : values.barcode };
      const { error } = medicine
        ? await supabase.from("medicines").update(payload).eq("id", medicine.id)
        : await supabase.from("medicines").insert(payload);
      if (error) {
        throw new Error(
          error.code === "23505" ? "هذا الباركود مستخدم لدواء آخر." : error.message,
        );
      }
    },
    onSuccess: async () => {
      await refreshPharmacy(queryClient);
      toast.success(medicine ? "تم تحديث الدواء" : "تمت إضافة الدواء");
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = medicineSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues));
      return;
    }
    const barcode = parsed.data.barcode;
    if (barcode !== "" && existing.some((m) => m.barcode === barcode && m.id !== medicine?.id)) {
      setErrors({ barcode: "هذا الباركود مستخدم لدواء آخر." });
      return;
    }
    setErrors({});
    save.mutate(parsed.data);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{medicine ? `تعديل ${medicine.name}` : "إضافة دواء"}</DialogTitle>
          <DialogDescription>
            {medicine ? `رمز الدواء ${medicine.code}` : "يُنشأ رمز الدواء تلقائيًا."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
          <Field label="اسم الدواء" htmlFor="m-name" error={errors["name"]}>
            <Input id="m-name" value={form.name} onChange={(e) => set("name")(e.target.value)} />
          </Field>
          <Field label="الاسم العلمي" htmlFor="m-generic" error={errors["generic_name"]}>
            <Input
              id="m-generic"
              value={form.generic_name}
              onChange={(e) => set("generic_name")(e.target.value)}
            />
          </Field>
          <Field label="الباركود" htmlFor="m-barcode" error={errors["barcode"]}>
            <Input
              id="m-barcode"
              inputMode="numeric"
              value={form.barcode}
              onChange={(e) => set("barcode")(e.target.value)}
            />
          </Field>
          <Field label="الشركة المصنعة" htmlFor="m-manufacturer" error={errors["manufacturer"]}>
            <Input
              id="m-manufacturer"
              value={form.manufacturer}
              onChange={(e) => set("manufacturer")(e.target.value)}
            />
          </Field>
          <Field label="التصنيف" htmlFor="m-category" error={errors["category"]}>
            <Select value={form.category} onValueChange={set("category")}>
              <SelectTrigger id="m-category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {categories.map((c) => (
                  <SelectItem key={c} value={c}>
                    {categoryLabel(c)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="وحدة القياس" htmlFor="m-unit" error={errors["unit"]}>
            <Select value={form.unit} onValueChange={set("unit")}>
              <SelectTrigger id="m-unit">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from(new Set<string>([...UNITS, form.unit])).map((u) => (
                  <SelectItem key={u} value={u}>
                    {unitLabel(u)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="سعر البيع ($)" htmlFor="m-selling" error={errors["selling_price"]}>
            <Input
              id="m-selling"
              type="number"
              step="0.01"
              min="0"
              value={form.selling_price}
              onChange={(e) => set("selling_price")(e.target.value)}
            />
          </Field>
          <Field label="سعر الشراء ($)" htmlFor="m-purchase" error={errors["purchase_price"]}>
            <Input
              id="m-purchase"
              type="number"
              step="0.01"
              value={form.purchase_price}
              onChange={(e) => set("purchase_price")(e.target.value)}
            />
          </Field>
          <Field label="الحد الأدنى للمخزون" htmlFor="m-min" error={errors["min_stock"]}>
            <Input
              id="m-min"
              type="number"
              step="1"
              min="0"
              value={form.min_stock}
              onChange={(e) => set("min_stock")(e.target.value)}
            />
          </Field>
          <Field
            label="الوصف"
            htmlFor="m-description"
            error={errors["description"]}
            className="sm:col-span-2"
          >
            <Textarea
              id="m-description"
              rows={3}
              value={form.description}
              onChange={(e) => set("description")(e.target.value)}
            />
          </Field>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>
              إلغاء
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? <Loader2 className="animate-spin" /> : null}
              {medicine ? "حفظ التغييرات" : "إضافة دواء"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
