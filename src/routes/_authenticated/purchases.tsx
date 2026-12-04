import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Eye, Loader2, PackageCheck, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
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
  SubNav,
  Toolbar,
  formatDate,
  formatDateTime,
  subNavProps,
} from "@/components/pharma/shared";
import { supabase } from "@/integrations/supabase/client";
import { unitLabel } from "@/lib/arabic";
import { errorMessage, formatMoney, purchaseItemSchema, todayISO } from "@/lib/pharmacy";
import {
  purchasesQuery,
  refreshPharmacy,
  stockQuery,
  suppliersQuery,
  type PurchaseRow,
  type StockRow,
  type SupplierRow,
} from "@/lib/queries";
import { pageHead, searchString } from "@/lib/search";

interface Search {
  supplier?: string | undefined;
  status?: string | undefined;
  new?: string | undefined;
}

export const Route = createFileRoute("/_authenticated/purchases")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    supplier: searchString(s, "supplier"),
    status: searchString(s, "status"),
    new: searchString(s, "new"),
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(purchasesQuery),
      context.queryClient.ensureQueryData(suppliersQuery),
      context.queryClient.ensureQueryData(stockQuery),
    ]),
  head: () => pageHead("المشتريات", "أنشئ طلبات الشراء من الموردين واستلم الكميات في المخزون."),
  component: PurchasesPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function StatusPill({ status }: { status: PurchaseRow["status"] }) {
  return status === "received" ? (
    <Pill kind="success">تم الاستلام</Pill>
  ) : (
    <Pill kind="warning">بانتظار الاستلام</Pill>
  );
}

function PurchasesPage() {
  const { supplier = "all", status = "all", new: openNew } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: purchases } = useSuspenseQuery(purchasesQuery);
  const { data: suppliers } = useSuspenseQuery(suppliersQuery);
  const { data: medicines } = useSuspenseQuery(stockQuery);
  const [creating, setCreating] = useState(false);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const viewing = purchases.find((p) => p.id === viewingId) ?? null;

  const setSearch = (patch: Search) =>
    navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });

  // A shortcut link can ask for the "new purchase" form; open it once and tidy the address.
  useEffect(() => {
    if (!openNew) return;
    setCreating(true);
    void navigate({ to: ".", search: (prev) => ({ ...prev, new: undefined }), replace: true });
  }, [openNew, navigate]);

  const rows = purchases.filter(
    (p) =>
      (supplier === "all" || p.supplier_id === supplier) &&
      (status === "all" || p.status === status),
  );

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
        title="المشتريات"
        description="الكميات تدخل المخزون عند استلام الطلب."
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus />
            شراء جديد
          </Button>
        }
      />
      <Panel>
        <Toolbar>
          <Select
            value={supplier}
            onValueChange={(value) => void setSearch({ supplier: value === "all" ? undefined : value })}
          >
            <SelectTrigger className="sm:w-64" aria-label="تصفية حسب المورد">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل الموردين</SelectItem>
              {suppliers.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={status}
            onValueChange={(value) => void setSearch({ status: value === "all" ? undefined : value })}
          >
            <SelectTrigger className="sm:w-48" aria-label="تصفية حسب الحالة">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل الحالات</SelectItem>
              <SelectItem value="pending">بانتظار الاستلام</SelectItem>
              <SelectItem value="received">تم الاستلام</SelectItem>
            </SelectContent>
          </Select>
        </Toolbar>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>رقم الطلب</TableHead>
              <TableHead>المورد</TableHead>
              <TableHead>التاريخ</TableHead>
              <TableHead className="text-end">الأصناف</TableHead>
              <TableHead className="text-end">الإجمالي</TableHead>
              <TableHead>الحالة</TableHead>
              <TableHead className="text-end">التفاصيل</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <EmptyRow colSpan={7}>
                {purchases.length === 0
                  ? "لا توجد مشتريات بعد. أنشئ طلب شراء ليظهر هنا."
                  : "لا توجد مشتريات تطابق التصفية."}
              </EmptyRow>
            ) : (
              rows.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-mono text-xs font-semibold">
                    <bdi dir="ltr">{p.number}</bdi>
                  </TableCell>
                  <TableCell className="min-w-36 font-semibold">
                    <bdi>{p.suppliers?.name ?? "—"}</bdi>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDateTime(p.created_at)}</TableCell>
                  <TableCell className="text-end tabular-nums">{p.purchase_items.length}</TableCell>
                  <TableCell className="text-end font-semibold tabular-nums">
                    {formatMoney(Number(p.total))}
                  </TableCell>
                  <TableCell>
                    <StatusPill status={p.status} />
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end">
                      <Button variant="outline" size="sm" onClick={() => setViewingId(p.id)}>
                        {p.status === "pending" ? <PackageCheck /> : <Eye />}
                        {p.status === "pending" ? "استلام" : "عرض"}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Panel>

      {creating ? (
        <NewPurchaseDialog
          suppliers={suppliers}
          medicines={medicines}
          defaultSupplier={supplier === "all" ? "" : supplier}
          onClose={() => setCreating(false)}
        />
      ) : null}
      {viewing ? <PurchaseDialog purchase={viewing} onClose={() => setViewingId(null)} /> : null}
    </>
  );
}

function PurchaseDialog({ purchase, onClose }: { purchase: PurchaseRow; onClose: () => void }) {
  const queryClient = useQueryClient();
  const receive = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("receive_purchase", { p_purchase_id: purchase.id });
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      await refreshPharmacy(queryClient);
      toast.success("تم استلام الطلب وإضافة الكميات إلى المخزون");
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            طلب شراء <bdi dir="ltr">{purchase.number}</bdi>
          </DialogTitle>
          <DialogDescription>
            <bdi>{purchase.suppliers?.name ?? "—"}</bdi> · {formatDateTime(purchase.created_at)}
            {purchase.created_by_name ? (
              <>
                {" "}
                · <bdi>{purchase.created_by_name}</bdi>
              </>
            ) : null}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StatusPill status={purchase.status} />
          {purchase.received_at ? (
            <span className="text-muted-foreground">{formatDateTime(purchase.received_at)}</span>
          ) : null}
        </div>
        {purchase.notes ? (
          <p className="text-sm text-muted-foreground">
            <bdi>{purchase.notes}</bdi>
          </p>
        ) : null}
        <div className="min-w-0 overflow-hidden rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>الدواء</TableHead>
                <TableHead>التشغيلة</TableHead>
                <TableHead>تاريخ الانتهاء</TableHead>
                <TableHead className="text-end">الكمية</TableHead>
                <TableHead className="text-end">السعر</TableHead>
                <TableHead className="text-end">المجموع</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {purchase.purchase_items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="min-w-32 font-semibold">
                    <bdi>{item.medicines?.name ?? "—"}</bdi>
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    <bdi dir="ltr">{item.batch_number}</bdi>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(item.expiry_date)}</TableCell>
                  <TableCell className="text-end whitespace-nowrap tabular-nums">
                    {item.quantity} {unitLabel(item.medicines?.unit ?? "")}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {formatMoney(Number(item.purchase_price))}
                  </TableCell>
                  <TableCell className="text-end font-semibold tabular-nums">
                    {formatMoney(item.quantity * Number(item.purchase_price))}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="flex items-center justify-between text-base font-bold">
          <span>الإجمالي</span>
          <span className="tabular-nums">{formatMoney(Number(purchase.total))}</span>
        </p>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>
            إغلاق
          </Button>
          {purchase.status === "pending" ? (
            <Button disabled={receive.isPending} onClick={() => receive.mutate()}>
              {receive.isPending ? <Loader2 className="animate-spin" /> : <PackageCheck />}
              استلام وإضافة إلى المخزون
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface Line {
  key: number;
  medicine_id: string;
  quantity: string;
  purchase_price: string;
  batch_number: string;
  expiry_date: string;
}

const emptyLine = (key: number): Line => ({
  key,
  medicine_id: "",
  quantity: "",
  purchase_price: "",
  batch_number: "",
  expiry_date: "",
});

function NewPurchaseDialog({
  suppliers,
  medicines,
  defaultSupplier,
  onClose,
}: {
  suppliers: SupplierRow[];
  medicines: StockRow[];
  defaultSupplier: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const today = todayISO();
  const [supplierId, setSupplierId] = useState(defaultSupplier);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>([emptyLine(0)]);
  const [nextKey, setNextKey] = useState(1);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const patch = (key: number, change: Partial<Line>) =>
    setLines((current) => current.map((l) => (l.key === key ? { ...l, ...change } : l)));

  const total = lines.reduce(
    (sum, l) => sum + (Number(l.quantity) || 0) * (Number(l.purchase_price) || 0),
    0,
  );

  const save = useMutation({
    mutationFn: async (items: unknown[]) => {
      const { error } = await supabase.rpc("create_purchase", {
        p_supplier_id: supplierId,
        p_notes: notes.trim(),
        p_items: items as never,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      await refreshPharmacy(queryClient);
      toast.success("تم إنشاء طلب الشراء. استلمه عند وصول البضاعة.");
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (!supplierId) found["supplier"] = "اختر المورد";
    const schema = purchaseItemSchema(today);
    const items: unknown[] = [];
    for (const line of lines) {
      const parsed = schema.safeParse(line);
      if (parsed.success) {
        items.push(parsed.data);
      } else {
        for (const issue of parsed.error.issues) {
          const field = `${line.key}.${String(issue.path[0])}`;
          if (!(field in found)) found[field] = issue.message;
        }
      }
    }
    setErrors(found);
    if (Object.keys(found).length === 0) save.mutate(items);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>شراء جديد</DialogTitle>
          <DialogDescription>
            أضف الأدوية المطلوبة مع رقم التشغيلة وتاريخ الانتهاء لكل منها.
          </DialogDescription>
        </DialogHeader>
        {suppliers.length === 0 || medicines.length === 0 ? (
          <p className="rounded-lg border bg-muted p-4 text-sm">
            {suppliers.length === 0
              ? "أضف موردًا أولًا من صفحة الموردين."
              : "أضف دواءً أولًا من صفحة الأدوية."}
          </p>
        ) : (
          <form onSubmit={submit} className="min-w-0 space-y-4">
            <Field label="المورد" htmlFor="purchase-supplier" error={errors["supplier"]}>
              <Select value={supplierId} onValueChange={setSupplierId}>
                <SelectTrigger id="purchase-supplier">
                  <SelectValue placeholder="اختر المورد" />
                </SelectTrigger>
                <SelectContent>
                  {suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <div className="space-y-3">
              {lines.map((line, index) => {
                const id = (field: string) => `line-${line.key}-${field}`;
                const err = (field: string) => errors[`${line.key}.${field}`];
                return (
                  <fieldset key={line.key} className="min-w-0 rounded-lg border p-3">
                    <legend className="px-1 text-xs font-semibold text-muted-foreground">
                      الصنف {index + 1}
                    </legend>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Field
                        label="الدواء"
                        htmlFor={id("medicine")}
                        error={err("medicine_id")}
                        className="col-span-2 min-w-0 sm:col-span-4"
                      >
                        <Select
                          value={line.medicine_id}
                          onValueChange={(value) => {
                            const medicine = medicines.find((m) => m.id === value);
                            patch(line.key, {
                              medicine_id: value,
                              purchase_price:
                                line.purchase_price || String(medicine?.purchase_price ?? ""),
                            });
                          }}
                        >
                          <SelectTrigger id={id("medicine")}>
                            <SelectValue placeholder="اختر الدواء" />
                          </SelectTrigger>
                          <SelectContent>
                            {medicines.map((m) => (
                              <SelectItem key={m.id} value={m.id}>
                                {m.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field label="الكمية" htmlFor={id("quantity")} error={err("quantity")}>
                        <Input
                          id={id("quantity")}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          step={1}
                          value={line.quantity}
                          onChange={(e) => patch(line.key, { quantity: e.target.value })}
                        />
                      </Field>
                      <Field
                        label="سعر الشراء ($)"
                        htmlFor={id("price")}
                        error={err("purchase_price")}
                      >
                        <Input
                          id={id("price")}
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="0.01"
                          value={line.purchase_price}
                          onChange={(e) => patch(line.key, { purchase_price: e.target.value })}
                        />
                      </Field>
                      <Field label="رقم التشغيلة" htmlFor={id("batch")} error={err("batch_number")}>
                        <Input
                          id={id("batch")}
                          dir="ltr"
                          value={line.batch_number}
                          onChange={(e) => patch(line.key, { batch_number: e.target.value })}
                        />
                      </Field>
                      <Field label="تاريخ الانتهاء" htmlFor={id("expiry")} error={err("expiry_date")}>
                        <Input
                          id={id("expiry")}
                          type="date"
                          min={today}
                          value={line.expiry_date}
                          onChange={(e) => patch(line.key, { expiry_date: e.target.value })}
                        />
                      </Field>
                    </div>
                    {lines.length > 1 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="mt-2 text-destructive hover:text-destructive"
                        onClick={() => setLines(lines.filter((l) => l.key !== line.key))}
                      >
                        <Trash2 />
                        حذف الصنف
                      </Button>
                    ) : null}
                  </fieldset>
                );
              })}
              <Button
                type="button"
                variant="outline"
                className="w-full sm:w-auto"
                onClick={() => {
                  setLines([...lines, emptyLine(nextKey)]);
                  setNextKey(nextKey + 1);
                }}
              >
                <Plus />
                إضافة صنف آخر
              </Button>
            </div>

            <Field label="ملاحظات" htmlFor="purchase-notes">
              <Textarea
                id="purchase-notes"
                dir="auto"
                rows={2}
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>

            <p className="flex items-center justify-between rounded-lg bg-muted px-3 py-2 font-bold">
              <span>الإجمالي</span>
              <span className="tabular-nums">{formatMoney(total)}</span>
            </p>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                إلغاء
              </Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? <Loader2 className="animate-spin" /> : null}
                حفظ طلب الشراء
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
