import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Banknote, CreditCard, Loader2, Minus, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  PageIntro,
  Panel,
  RouteError,
  RouteNotFound,
  SearchInput,
  SubNav,
  formatDate,
  subNavProps,
} from "@/components/pharma/shared";
import { ReceiptDialog } from "@/components/pharma/receipt";
import { useMe } from "@/hooks/use-me";
import { supabase } from "@/integrations/supabase/client";
import { allocateFefo, cartTotals, errorMessage, formatMoney, todayISO } from "@/lib/pharmacy";
import {
  batchesQuery,
  fetchSale,
  refreshPharmacy,
  stockQuery,
  type SaleRow,
  type StockRow,
} from "@/lib/queries";
import { pageHead } from "@/lib/search";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/sales/")({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(stockQuery),
      context.queryClient.ensureQueryData(batchesQuery),
    ]),
  head: () => pageHead("عملية بيع جديدة", "بِع الأدوية واستلم الدفع واطبع الإيصال."),
  component: PosPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

export function SalesNav() {
  return (
    <SubNav>
      <Link to="/sales" {...subNavProps}>
        بيع جديد
      </Link>
      <Link to="/sales/history" {...subNavProps}>
        سجل المبيعات
      </Link>
    </SubNav>
  );
}

interface CartLine {
  id: string;
  quantity: number;
}

function PosPage() {
  const me = useMe();
  const queryClient = useQueryClient();
  const { data: stock } = useSuspenseQuery(stockQuery);
  const { data: batches } = useSuspenseQuery(batchesQuery);
  const [term, setTerm] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState("");
  const [payment, setPayment] = useState<"cash" | "card">("cash");
  const [receipt, setReceipt] = useState<SaleRow | null>(null);
  const today = todayISO();
  const canDiscount = me.role === "manager";

  const needle = term.trim().toLowerCase();
  const results = stock
    .filter(
      (m) =>
        needle === "" ||
        m.name.toLowerCase().includes(needle) ||
        m.generic_name.toLowerCase().includes(needle) ||
        (m.barcode ?? "").includes(needle),
    )
    .slice(0, 40);

  const lines = cart.flatMap((line) => {
    const medicine = stock.find((m) => m.id === line.id);
    return medicine ? [{ medicine, quantity: line.quantity }] : [];
  });
  const totals = cartTotals(
    lines.map((l) => ({ unitPrice: l.medicine.selling_price, quantity: l.quantity })),
    canDiscount ? Number(discount) || 0 : 0,
  );
  const overStock = lines.some((l) => l.quantity > l.medicine.sellable_quantity);

  function add(medicine: StockRow) {
    const inCart = cart.find((l) => l.id === medicine.id)?.quantity ?? 0;
    if (medicine.sellable_quantity <= 0) {
      toast.error(
        medicine.total_quantity > 0
          ? `${medicine.name}: المخزون المتوفر منتهي الصلاحية ولا يمكن بيعه.`
          : `${medicine.name} غير متوفر في المخزون.`,
      );
      return;
    }
    if (inCart + 1 > medicine.sellable_quantity) {
      toast.error(`المتوفر من ${medicine.name} هو ${medicine.sellable_quantity} فقط.`);
      return;
    }
    setCart(
      inCart === 0
        ? [...cart, { id: medicine.id, quantity: 1 }]
        : cart.map((l) => (l.id === medicine.id ? { ...l, quantity: l.quantity + 1 } : l)),
    );
  }

  function setQuantity(medicine: StockRow, quantity: number) {
    const clamped = Math.max(1, Math.min(Math.floor(quantity) || 1, medicine.sellable_quantity));
    if (quantity > medicine.sellable_quantity) {
      toast.error(`المتوفر من ${medicine.name} هو ${medicine.sellable_quantity} فقط.`);
    }
    setCart(cart.map((l) => (l.id === medicine.id ? { ...l, quantity: clamped } : l)));
  }

  // A scanned barcode (or a search with one match) followed by Enter adds the medicine.
  function submitSearch(event: FormEvent) {
    event.preventDefault();
    const exact = stock.find((m) => m.barcode !== null && m.barcode === term.trim());
    const match = exact ?? (results.length === 1 ? results[0] : undefined);
    if (match) {
      add(match);
      setTerm("");
    }
  }

  const complete = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("complete_sale", {
        p_items: lines.map((l) => ({ medicine_id: l.medicine.id, quantity: l.quantity })),
        p_discount: totals.discount,
        p_payment_method: payment,
      });
      if (error) throw new Error(error.message);
      return fetchSale(data);
    },
    onSuccess: async (sale) => {
      setCart([]);
      setDiscount("");
      setReceipt(sale);
      toast.success(`تم إتمام عملية البيع ${sale.receipt_number}`);
      await refreshPharmacy(queryClient);
    },
    onError: async (error) => {
      toast.error(errorMessage(error));
      await refreshPharmacy(queryClient);
    },
  });

  return (
    <>
      <PageIntro title="المبيعات" description="ابحث عن دواء أو امسح الباركود لإضافته إلى عملية البيع." />
      <SalesNav />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <Panel>
          <form onSubmit={submitSearch} className="border-b p-3">
            <SearchInput
              label="البحث عن دواء للبيع"
              placeholder="ابحث بالاسم أو امسح الباركود"
              value={term}
              onChange={setTerm}
            />
          </form>
          <ul className="max-h-[32rem] divide-y overflow-y-auto">
            {results.length === 0 ? (
              <li className="px-4 py-12 text-center text-sm text-muted-foreground">
                لا توجد أدوية تطابق بحثك.
              </li>
            ) : (
              results.map((m) => {
                const sellable = m.sellable_quantity > 0;
                return (
                  <li
                    key={m.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="break-words font-semibold"><bdi>{m.name}</bdi></p>
                      <p className="text-xs text-muted-foreground">
                        <bdi>{m.generic_name}</bdi> · {formatMoney(m.selling_price)} ·{" "}
                        <span className={sellable ? "" : "font-semibold text-destructive"}>
                          {sellable
                            ? `المتوفر: ${m.sellable_quantity}`
                            : m.total_quantity > 0
                              ? "مخزون منتهي الصلاحية فقط"
                              : "غير متوفر"}
                        </span>
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!sellable}
                      aria-label={`إضافة ${m.name} إلى البيع`}
                      onClick={() => add(m)}
                    >
                      <Plus />
                      إضافة
                    </Button>
                  </li>
                );
              })
            )}
          </ul>
        </Panel>

        <Panel className="flex flex-col self-start">
          <div className="flex items-center gap-2 border-b px-4 py-3">
            <ShoppingCart className="size-4 text-teal-strong" />
            <h3 className="font-bold">عملية البيع الحالية</h3>
            <span className="ms-auto text-xs text-muted-foreground">
              عدد الأصناف: {lines.length}
            </span>
          </div>
          {lines.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-muted-foreground">
              السلة فارغة. أضف دواءً للبدء.
            </p>
          ) : (
            <ul className="divide-y">
              {lines.map(({ medicine, quantity }) => {
                const plan = allocateFefo(
                  batches.filter((b) => b.medicine_id === medicine.id),
                  quantity,
                  today,
                );
                return (
                  <li key={medicine.id} className="space-y-2 px-4 py-3">
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                      <p className="break-words font-semibold"><bdi>{medicine.name}</bdi></p>
                      <p className="font-semibold tabular-nums">
                        {formatMoney(medicine.selling_price * quantity)}
                      </p>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {plan.allocations
                        .map(
                          (a) =>
                            `تشغيلة ${a.batch.batch_number} ×${a.quantity} (تنتهي ${formatDate(a.batch.expiry_date)})`,
                        )
                        .join("، ")}
                    </p>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="icon"
                        className="size-8"
                        aria-label={`إنقاص ${medicine.name}`}
                        disabled={quantity <= 1}
                        onClick={() => setQuantity(medicine, quantity - 1)}
                      >
                        <Minus />
                      </Button>
                      <Input
                        type="number"
                        min={1}
                        max={medicine.sellable_quantity}
                        aria-label={`كمية ${medicine.name}`}
                        className="h-8 w-16 text-center"
                        value={quantity}
                        onChange={(e) => setQuantity(medicine, Number(e.target.value))}
                      />
                      <Button
                        variant="outline"
                        size="icon"
                        className="size-8"
                        aria-label={`زيادة ${medicine.name}`}
                        onClick={() => setQuantity(medicine, quantity + 1)}
                      >
                        <Plus />
                      </Button>
                      <span className="ms-1 text-xs text-muted-foreground">
                        × {formatMoney(medicine.selling_price)}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="ms-auto size-8 text-destructive hover:text-destructive"
                        aria-label={`حذف ${medicine.name}`}
                        onClick={() => setCart(cart.filter((l) => l.id !== medicine.id))}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="space-y-4 border-t p-4">
            <div className="space-y-1.5">
              <Label htmlFor="discount">الخصم ($)</Label>
              <Input
                id="discount"
                type="number"
                min="0"
                step="0.01"
                placeholder="0.00"
                disabled={!canDiscount}
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
              />
              {canDiscount ? null : (
                <p className="text-xs text-muted-foreground">الخصم متاح للمدير فقط.</p>
              )}
            </div>
            <div className="space-y-1.5">
              <p className="text-sm font-medium">طريقة الدفع</p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { value: "cash", label: "نقدًا", icon: Banknote },
                    { value: "card", label: "بطاقة", icon: CreditCard },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={payment === option.value}
                    onClick={() => setPayment(option.value)}
                    className={cn(
                      "flex h-10 items-center justify-center gap-2 rounded-md border text-sm font-semibold transition-colors",
                      payment === option.value
                        ? "border-teal bg-accent text-teal-strong"
                        : "text-muted-foreground hover:bg-muted",
                    )}
                  >
                    <option.icon className="size-4" />
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-y-1 text-sm">
              <dt className="text-muted-foreground">المجموع الفرعي</dt>
              <dd className="text-end tabular-nums">{formatMoney(totals.subtotal)}</dd>
              <dt className="text-muted-foreground">الخصم</dt>
              <dd className="text-end tabular-nums">
                <span dir="ltr">−{formatMoney(totals.discount)}</span>
              </dd>
              <dt className="pt-1 text-lg font-bold">الإجمالي</dt>
              <dd className="pt-1 text-end text-lg font-bold tabular-nums">
                {formatMoney(totals.total)}
              </dd>
            </dl>
            <Button
              className="h-11 w-full bg-teal text-base font-bold text-teal-foreground hover:bg-teal/85"
              disabled={lines.length === 0 || overStock || complete.isPending}
              onClick={() => complete.mutate()}
            >
              {complete.isPending ? <Loader2 className="animate-spin" /> : null}
              إتمام البيع
            </Button>
          </div>
        </Panel>
      </div>
      <ReceiptDialog sale={receipt} onClose={() => setReceipt(null)} />
    </>
  );
}
