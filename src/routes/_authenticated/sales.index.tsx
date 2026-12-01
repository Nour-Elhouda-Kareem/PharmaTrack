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
  head: () => pageHead("New sale", "Sell medicines, take payment and print a receipt."),
  component: PosPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

export function SalesNav() {
  return (
    <SubNav>
      <Link to="/sales" {...subNavProps}>
        New sale
      </Link>
      <Link to="/sales/history" {...subNavProps}>
        Sales history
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
          ? `${medicine.name} only has expired stock and can't be sold.`
          : `${medicine.name} is out of stock.`,
      );
      return;
    }
    if (inCart + 1 > medicine.sellable_quantity) {
      toast.error(`Only ${medicine.sellable_quantity} of ${medicine.name} available.`);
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
      toast.error(`Only ${medicine.sellable_quantity} of ${medicine.name} available.`);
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
      toast.success(`Sale ${sale.receipt_number} completed`);
      await refreshPharmacy(queryClient);
    },
    onError: async (error) => {
      toast.error(errorMessage(error));
      await refreshPharmacy(queryClient);
    },
  });

  return (
    <>
      <PageIntro title="Sales" description="Search or scan a medicine to add it to the sale." />
      <SalesNav />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <Panel>
          <form onSubmit={submitSearch} className="border-b p-3">
            <SearchInput
              label="Search medicines to sell"
              placeholder="Search by name or scan a barcode"
              value={term}
              onChange={setTerm}
            />
          </form>
          <ul className="max-h-[32rem] divide-y overflow-y-auto">
            {results.length === 0 ? (
              <li className="px-4 py-12 text-center text-sm text-muted-foreground">
                No medicines match your search.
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
                      <p className="truncate font-semibold">{m.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {m.generic_name} · {formatMoney(m.selling_price)} ·{" "}
                        <span className={sellable ? "" : "font-semibold text-destructive"}>
                          {sellable
                            ? `${m.sellable_quantity} available`
                            : m.total_quantity > 0
                              ? "Expired stock only"
                              : "Out of stock"}
                        </span>
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!sellable}
                      aria-label={`Add ${m.name} to sale`}
                      onClick={() => add(m)}
                    >
                      <Plus />
                      Add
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
            <h3 className="font-bold">Current sale</h3>
            <span className="ml-auto text-xs text-muted-foreground">
              {lines.length} item{lines.length === 1 ? "" : "s"}
            </span>
          </div>
          {lines.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-muted-foreground">
              The cart is empty. Add a medicine to start.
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
                      <p className="truncate font-semibold">{medicine.name}</p>
                      <p className="font-semibold tabular-nums">
                        {formatMoney(medicine.selling_price * quantity)}
                      </p>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {plan.allocations
                        .map(
                          (a) =>
                            `Batch ${a.batch.batch_number} ×${a.quantity} (exp. ${formatDate(a.batch.expiry_date)})`,
                        )
                        .join(", ")}
                    </p>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="icon"
                        className="size-8"
                        aria-label={`Decrease ${medicine.name}`}
                        disabled={quantity <= 1}
                        onClick={() => setQuantity(medicine, quantity - 1)}
                      >
                        <Minus />
                      </Button>
                      <Input
                        type="number"
                        min={1}
                        max={medicine.sellable_quantity}
                        aria-label={`Quantity of ${medicine.name}`}
                        className="h-8 w-16 text-center"
                        value={quantity}
                        onChange={(e) => setQuantity(medicine, Number(e.target.value))}
                      />
                      <Button
                        variant="outline"
                        size="icon"
                        className="size-8"
                        aria-label={`Increase ${medicine.name}`}
                        onClick={() => setQuantity(medicine, quantity + 1)}
                      >
                        <Plus />
                      </Button>
                      <span className="ml-1 text-xs text-muted-foreground">
                        × {formatMoney(medicine.selling_price)}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="ml-auto size-8 text-destructive hover:text-destructive"
                        aria-label={`Remove ${medicine.name}`}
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
              <Label htmlFor="discount">Discount ($)</Label>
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
                <p className="text-xs text-muted-foreground">Only managers can apply discounts.</p>
              )}
            </div>
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Payment method</p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { value: "cash", label: "Cash", icon: Banknote },
                    { value: "card", label: "Card", icon: CreditCard },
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
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="text-right tabular-nums">{formatMoney(totals.subtotal)}</dd>
              <dt className="text-muted-foreground">Discount</dt>
              <dd className="text-right tabular-nums">−{formatMoney(totals.discount)}</dd>
              <dt className="pt-1 text-lg font-bold">Total</dt>
              <dd className="pt-1 text-right text-lg font-bold tabular-nums">
                {formatMoney(totals.total)}
              </dd>
            </dl>
            <Button
              className="h-11 w-full bg-teal text-base font-bold text-teal-foreground hover:bg-teal/85"
              disabled={lines.length === 0 || overStock || complete.isPending}
              onClick={() => complete.mutate()}
            >
              {complete.isPending ? <Loader2 className="animate-spin" /> : null}
              Complete sale
            </Button>
          </div>
        </Panel>
      </div>
      <ReceiptDialog sale={receipt} onClose={() => setReceipt(null)} />
    </>
  );
}
