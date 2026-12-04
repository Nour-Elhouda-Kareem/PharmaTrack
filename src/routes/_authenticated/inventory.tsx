import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Loader2, SlidersHorizontal } from "lucide-react";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  EmptyRow,
  ExpiryPill,
  Field,
  PageIntro,
  Panel,
  Pill,
  RouteError,
  RouteNotFound,
  SearchInput,
  StockPill,
  Toolbar,
  formatDate,
  formatDateTime,
} from "@/components/pharma/shared";
import { supabase } from "@/integrations/supabase/client";
import { categoryLabel, systemText, unitLabel } from "@/lib/arabic";
import { errorMessage, stockLevel, todayISO } from "@/lib/pharmacy";
import {
  batchesQuery,
  movementsQuery,
  refreshPharmacy,
  stockQuery,
  type BatchRow,
  type MovementRow,
  type StockRow,
} from "@/lib/queries";
import { pageHead, searchString } from "@/lib/search";

interface Search {
  q?: string | undefined;
  status?: string | undefined;
  view?: string | undefined;
  type?: string | undefined;
}

export const Route = createFileRoute("/_authenticated/inventory")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    q: searchString(s, "q"),
    status: searchString(s, "status"),
    view: searchString(s, "view"),
    type: searchString(s, "type"),
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(stockQuery),
      context.queryClient.ensureQueryData(batchesQuery),
      context.queryClient.ensureQueryData(movementsQuery),
    ]),
  head: () =>
    pageHead("المخزون", "تابع كميات المخزون والأدوية المنخفضة وكل حركة على المخزون."),
  component: InventoryPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const movementLabel: Record<MovementRow["type"], string> = {
  purchase_received: "استلام مشتريات",
  sale: "بيع",
  adjustment: "تعديل يدوي",
  removal: "إتلاف تالف أو منتهي",
};
const movementKind = {
  purchase_received: "success",
  sale: "info",
  adjustment: "neutral",
  removal: "danger",
} as const;

function Quantity({ value }: { value: number }) {
  return (
    <span
      dir="ltr"
      className={`font-semibold tabular-nums ${value > 0 ? "text-success" : "text-destructive"}`}
    >
      {value > 0 ? `+${value}` : value}
    </span>
  );
}

function InventoryPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: stock } = useSuspenseQuery(stockQuery);
  const { data: batches } = useSuspenseQuery(batchesQuery);
  const { data: movements } = useSuspenseQuery(movementsQuery);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState<BatchRow | null>(null);

  const q = search.q ?? "";
  const status = search.status ?? "all";
  const type = search.type ?? "all";
  const view = search.view === "movements" ? "movements" : "stock";
  const term = q.trim().toLowerCase();
  const setSearch = (patch: Search) =>
    navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });

  const lowCount = stock.filter((m) => stockLevel(m.sellable_quantity, m.min_stock) !== "ok").length;
  const stockRows = stock.filter(
    (m) =>
      (status === "all" || stockLevel(m.sellable_quantity, m.min_stock) === status) &&
      (term === "" ||
        m.name.toLowerCase().includes(term) ||
        (m.barcode ?? "").includes(term) ||
        m.category.toLowerCase().includes(term) ||
        categoryLabel(m.category).includes(term)),
  );
  const movementRows = movements.filter(
    (m) =>
      (type === "all" || m.type === type) &&
      (term === "" ||
        (m.medicines?.name ?? "").toLowerCase().includes(term) ||
        m.batch_number.toLowerCase().includes(term) ||
        m.reference.toLowerCase().includes(term)),
  );
  const detail = stock.find((m) => m.id === detailId) ?? null;

  return (
    <>
      <PageIntro
        title="المخزون"
        description={
          lowCount > 0
            ? `عدد الأدوية المنخفضة أو غير المتوفرة: ${lowCount}`
            : "جميع الأدوية أعلى من الحد الأدنى للمخزون."
        }
      />
      <Tabs
        value={view}
        onValueChange={(value) =>
          void setSearch({ view: value === "movements" ? "movements" : undefined, q: undefined })
        }
        className="mb-4"
      >
        <TabsList>
          <TabsTrigger value="stock">المخزون الحالي</TabsTrigger>
          <TabsTrigger value="movements">سجل الحركات</TabsTrigger>
        </TabsList>
      </Tabs>

      {view === "stock" ? (
        <Panel>
          <Toolbar>
            <SearchInput
              label="البحث في المخزون"
              placeholder="ابحث بالدواء أو الباركود أو التصنيف"
              value={q}
              onChange={(value) => void setSearch({ q: value || undefined })}
            />
            <Select
              value={status}
              onValueChange={(value) =>
                void setSearch({ status: value === "all" ? undefined : value })
              }
            >
              <SelectTrigger className="sm:w-48" aria-label="تصفية حسب حالة المخزون">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">كل حالات المخزون</SelectItem>
                <SelectItem value="low">مخزون منخفض</SelectItem>
                <SelectItem value="out">غير متوفر</SelectItem>
                <SelectItem value="ok">متوفر</SelectItem>
              </SelectContent>
            </Select>
          </Toolbar>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>الدواء</TableHead>
                <TableHead>التصنيف</TableHead>
                <TableHead className="text-end">قابل للبيع</TableHead>
                <TableHead className="text-end">على الرف</TableHead>
                <TableHead className="text-end">الحد الأدنى</TableHead>
                <TableHead>الحالة</TableHead>
                <TableHead>أقرب انتهاء</TableHead>
                <TableHead className="text-end">التفاصيل</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stockRows.length === 0 ? (
                <EmptyRow colSpan={8}>لا توجد أدوية تطابق التصفية.</EmptyRow>
              ) : (
                stockRows.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="min-w-44">
                      <span className="font-semibold"><bdi>{m.name}</bdi></span>
                      <span className="block text-xs text-muted-foreground"><bdi dir="ltr">{m.code}</bdi></span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{categoryLabel(m.category)}</TableCell>
                    <TableCell className="text-end font-semibold tabular-nums">
                      {m.sellable_quantity}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">{m.total_quantity}</TableCell>
                    <TableCell className="text-end tabular-nums">{m.min_stock}</TableCell>
                    <TableCell>
                      <StockPill sellable={m.sellable_quantity} min={m.min_stock} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {m.nearest_expiry ? formatDate(m.nearest_expiry) : "—"}
                    </TableCell>
                    <TableCell className="text-end">
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`تفاصيل مخزون ${m.name}`}
                        onClick={() => setDetailId(m.id)}
                      >
                        عرض
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Panel>
      ) : (
        <Panel>
          <Toolbar>
            <SearchInput
              label="البحث في حركات المخزون"
              placeholder="ابحث بالدواء أو التشغيلة أو المرجع"
              value={q}
              onChange={(value) => void setSearch({ q: value || undefined })}
            />
            <Select
              value={type}
              onValueChange={(value) => void setSearch({ type: value === "all" ? undefined : value })}
            >
              <SelectTrigger className="sm:w-60" aria-label="تصفية حسب نوع الحركة">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">كل أنواع الحركات</SelectItem>
                {Object.entries(movementLabel).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Toolbar>
          <MovementTable rows={movementRows} showMedicine />
        </Panel>
      )}

      <Dialog open={detail !== null} onOpenChange={(open) => !open && setDetailId(null)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          {detail ? (
            <StockDetail
              medicine={detail}
              batches={batches.filter((b) => b.medicine_id === detail.id)}
              movements={movements.filter((m) => m.medicine_id === detail.id).slice(0, 25)}
              onAdjust={setAdjusting}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      {adjusting ? (
        <AdjustDialog key={adjusting.id} batch={adjusting} onClose={() => setAdjusting(null)} />
      ) : null}
    </>
  );
}

function MovementTable({ rows, showMedicine }: { rows: MovementRow[]; showMedicine?: boolean }) {
  const columns = showMedicine ? 7 : 6;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>التاريخ</TableHead>
          {showMedicine ? <TableHead>الدواء</TableHead> : null}
          <TableHead>التشغيلة</TableHead>
          <TableHead>النوع</TableHead>
          <TableHead className="text-end">التغيير</TableHead>
          <TableHead>التفاصيل</TableHead>
          <TableHead>بواسطة</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.length === 0 ? (
          <EmptyRow colSpan={columns}>لا توجد حركات مخزون.</EmptyRow>
        ) : (
          rows.map((m) => (
            <TableRow key={m.id}>
              <TableCell className="whitespace-nowrap">{formatDateTime(m.created_at)}</TableCell>
              {showMedicine ? (
                <TableCell className="font-semibold whitespace-nowrap">
                  <bdi>{m.medicines?.name ?? "—"}</bdi>
                </TableCell>
              ) : null}
              <TableCell className="font-mono text-xs"><bdi dir="ltr">{m.batch_number || "—"}</bdi></TableCell>
              <TableCell>
                <Pill kind={movementKind[m.type]}>{movementLabel[m.type]}</Pill>
              </TableCell>
              <TableCell className="text-end">
                <Quantity value={m.quantity} />
              </TableCell>
              <TableCell className="min-w-40 text-sm">
                <bdi>{systemText(m.note)}</bdi>
                {m.reference ? (
                  <span className="block text-xs text-muted-foreground"><bdi>{systemText(m.reference)}</bdi></span>
                ) : null}
              </TableCell>
              <TableCell className="whitespace-nowrap"><bdi>{systemText(m.created_by_name) || "—"}</bdi></TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}

function StockDetail({
  medicine,
  batches,
  movements,
  onAdjust,
}: {
  medicine: StockRow;
  batches: BatchRow[];
  movements: MovementRow[];
  onAdjust: (batch: BatchRow) => void;
}) {
  const today = todayISO();
  return (
    <>
      <DialogHeader>
        <DialogTitle><bdi>{medicine.name}</bdi></DialogTitle>
        <DialogDescription>
          <bdi dir="ltr">{medicine.code}</bdi> · قابل للبيع: {medicine.sellable_quantity} {unitLabel(medicine.unit)} · الحد
          الأدنى: {medicine.min_stock}
        </DialogDescription>
      </DialogHeader>
      <section>
        <h3 className="mb-2 text-sm font-bold">التشغيلات</h3>
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>التشغيلة</TableHead>
                <TableHead className="text-end">الكمية</TableHead>
                <TableHead>تاريخ الانتهاء</TableHead>
                <TableHead>الحالة</TableHead>
                <TableHead className="text-end">تعديل</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {batches.length === 0 ? (
                <EmptyRow colSpan={5}>
                  لا توجد تشغيلات بعد. يدخل المخزون عند استلام المشتريات.
                </EmptyRow>
              ) : (
                batches.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="font-mono text-xs"><bdi dir="ltr">{b.batch_number}</bdi></TableCell>
                    <TableCell className="text-end font-semibold tabular-nums">
                      {b.quantity}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(b.expiry_date)}</TableCell>
                    <TableCell>
                      <ExpiryPill expiry={b.expiry_date} today={today} />
                    </TableCell>
                    <TableCell className="text-end">
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`تعديل التشغيلة ${b.batch_number}`}
                        onClick={() => onAdjust(b)}
                      >
                        <SlidersHorizontal />
                        تعديل
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </section>
      <section>
        <h3 className="mb-2 text-sm font-bold">آخر حركات المخزون</h3>
        <div className="rounded-lg border">
          <MovementTable rows={movements} />
        </div>
      </section>
    </>
  );
}

function AdjustDialog({ batch, onClose }: { batch: BatchRow; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<"add" | "remove" | "removal">("remove");
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const adjust = useMutation({
    mutationFn: async (change: number) => {
      const { error } = await supabase.rpc("adjust_stock", {
        p_batch_id: batch.id,
        p_change: change,
        p_type: kind === "removal" ? "removal" : "adjustment",
        p_note: note.trim(),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => {
      await refreshPharmacy(queryClient);
      toast.success("تم تحديث المخزون وتسجيل الحركة");
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const amount = Number(quantity);
    const next: Record<string, string> = {};
    if (!Number.isInteger(amount) || amount <= 0) next["quantity"] = "أدخل رقمًا صحيحًا أكبر من صفر";
    else if (kind !== "add" && amount > batch.quantity) {
      next["quantity"] = `هذه التشغيلة فيها ${batch.quantity} فقط. لا يمكن أن ينزل المخزون تحت الصفر.`;
    }
    if (note.trim() === "") next["note"] = "اذكر سبب هذا التغيير";
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    adjust.mutate(kind === "add" ? amount : -amount);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>تعديل المخزون</DialogTitle>
          <DialogDescription>
            <bdi>{batch.medicines?.name}</bdi> · تشغيلة <bdi dir="ltr">{batch.batch_number}</bdi> · في المخزون: {batch.quantity}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="space-y-4">
          <Field label="نوع التغيير" htmlFor="adj-kind">
            <Select
              value={kind}
              onValueChange={(value) =>
                setKind(value === "add" || value === "removal" ? value : "remove")
              }
            >
              <SelectTrigger id="adj-kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="remove">تعديل يدوي — إنقاص المخزون</SelectItem>
                <SelectItem value="add">تعديل يدوي — زيادة المخزون</SelectItem>
                <SelectItem value="removal">إتلاف مخزون تالف أو منتهي الصلاحية</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="الكمية" htmlFor="adj-quantity" error={errors["quantity"]}>
            <Input
              id="adj-quantity"
              type="number"
              min="1"
              step="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </Field>
          <Field label="السبب" htmlFor="adj-note" error={errors["note"]}>
            <Textarea
              id="adj-note"
              rows={2}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="مثال: تصحيح بعد الجرد، عبوة تالفة"
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              إلغاء
            </Button>
            <Button type="submit" disabled={adjust.isPending}>
              {adjust.isPending ? <Loader2 className="animate-spin" /> : null}
              حفظ التعديل
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
