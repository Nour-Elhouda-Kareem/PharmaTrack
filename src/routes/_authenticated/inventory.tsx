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
    pageHead("Inventory", "Track stock quantities, low-stock medicines and every stock movement."),
  component: InventoryPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const movementLabel: Record<MovementRow["type"], string> = {
  purchase_received: "Purchase received",
  sale: "Sale",
  adjustment: "Manual adjustment",
  removal: "Damaged / expired removal",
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
        m.category.toLowerCase().includes(term)),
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
        title="Inventory"
        description={
          lowCount > 0
            ? `${lowCount} medicine${lowCount === 1 ? " is" : "s are"} low or out of stock.`
            : "All medicines are above their minimum stock level."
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
          <TabsTrigger value="stock">Current stock</TabsTrigger>
          <TabsTrigger value="movements">Movement history</TabsTrigger>
        </TabsList>
      </Tabs>

      {view === "stock" ? (
        <Panel>
          <Toolbar>
            <SearchInput
              label="Search inventory"
              placeholder="Search by medicine, barcode or category"
              value={q}
              onChange={(value) => void setSearch({ q: value || undefined })}
            />
            <Select
              value={status}
              onValueChange={(value) =>
                void setSearch({ status: value === "all" ? undefined : value })
              }
            >
              <SelectTrigger className="sm:w-48" aria-label="Filter by stock status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All stock levels</SelectItem>
                <SelectItem value="low">Low stock</SelectItem>
                <SelectItem value="out">Out of stock</SelectItem>
                <SelectItem value="ok">In stock</SelectItem>
              </SelectContent>
            </Select>
          </Toolbar>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Medicine</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Sellable</TableHead>
                <TableHead className="text-right">On shelf</TableHead>
                <TableHead className="text-right">Min. level</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Next expiry</TableHead>
                <TableHead className="text-right">Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stockRows.length === 0 ? (
                <EmptyRow colSpan={8}>No medicines match your filters.</EmptyRow>
              ) : (
                stockRows.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="min-w-44">
                      <span className="font-semibold">{m.name}</span>
                      <span className="block text-xs text-muted-foreground">{m.code}</span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{m.category}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {m.sellable_quantity}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{m.total_quantity}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.min_stock}</TableCell>
                    <TableCell>
                      <StockPill sellable={m.sellable_quantity} min={m.min_stock} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {m.nearest_expiry ? formatDate(m.nearest_expiry) : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Stock details for ${m.name}`}
                        onClick={() => setDetailId(m.id)}
                      >
                        View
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
              label="Search stock movements"
              placeholder="Search by medicine, batch or reference"
              value={q}
              onChange={(value) => void setSearch({ q: value || undefined })}
            />
            <Select
              value={type}
              onValueChange={(value) => void setSearch({ type: value === "all" ? undefined : value })}
            >
              <SelectTrigger className="sm:w-60" aria-label="Filter by movement type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All movement types</SelectItem>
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
          <TableHead>Date</TableHead>
          {showMedicine ? <TableHead>Medicine</TableHead> : null}
          <TableHead>Batch</TableHead>
          <TableHead>Type</TableHead>
          <TableHead className="text-right">Change</TableHead>
          <TableHead>Details</TableHead>
          <TableHead>By</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.length === 0 ? (
          <EmptyRow colSpan={columns}>No stock movements found.</EmptyRow>
        ) : (
          rows.map((m) => (
            <TableRow key={m.id}>
              <TableCell className="whitespace-nowrap">{formatDateTime(m.created_at)}</TableCell>
              {showMedicine ? (
                <TableCell className="font-semibold whitespace-nowrap">
                  {m.medicines?.name ?? "—"}
                </TableCell>
              ) : null}
              <TableCell className="font-mono text-xs">{m.batch_number || "—"}</TableCell>
              <TableCell>
                <Pill kind={movementKind[m.type]}>{movementLabel[m.type]}</Pill>
              </TableCell>
              <TableCell className="text-right">
                <Quantity value={m.quantity} />
              </TableCell>
              <TableCell className="min-w-40 text-sm">
                {m.note}
                {m.reference ? (
                  <span className="block text-xs text-muted-foreground">{m.reference}</span>
                ) : null}
              </TableCell>
              <TableCell className="whitespace-nowrap">{m.created_by_name || "—"}</TableCell>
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
        <DialogTitle>{medicine.name}</DialogTitle>
        <DialogDescription>
          {medicine.code} · {medicine.sellable_quantity} {medicine.unit.toLowerCase()} sellable ·{" "}
          minimum {medicine.min_stock}
        </DialogDescription>
      </DialogHeader>
      <section>
        <h3 className="mb-2 text-sm font-bold">Batches</h3>
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Batch</TableHead>
                <TableHead className="text-right">Quantity</TableHead>
                <TableHead>Expiry</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Adjust</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {batches.length === 0 ? (
                <EmptyRow colSpan={5}>
                  No batches yet. Stock arrives when a purchase is received.
                </EmptyRow>
              ) : (
                batches.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="font-mono text-xs">{b.batch_number}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {b.quantity}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(b.expiry_date)}</TableCell>
                    <TableCell>
                      <ExpiryPill expiry={b.expiry_date} today={today} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Adjust batch ${b.batch_number}`}
                        onClick={() => onAdjust(b)}
                      >
                        <SlidersHorizontal />
                        Adjust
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
        <h3 className="mb-2 text-sm font-bold">Recent stock movements</h3>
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
      toast.success("Stock updated and recorded");
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const amount = Number(quantity);
    const next: Record<string, string> = {};
    if (!Number.isInteger(amount) || amount <= 0) next["quantity"] = "Enter a whole number above zero";
    else if (kind !== "add" && amount > batch.quantity) {
      next["quantity"] = `This batch only has ${batch.quantity}. Stock can't go below zero.`;
    }
    if (note.trim() === "") next["note"] = "Give a reason for this change";
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    adjust.mutate(kind === "add" ? amount : -amount);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Adjust stock</DialogTitle>
          <DialogDescription>
            {batch.medicines?.name} · batch {batch.batch_number} · {batch.quantity} in stock
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="space-y-4">
          <Field label="Type of change" htmlFor="adj-kind">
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
                <SelectItem value="remove">Manual adjustment — reduce stock</SelectItem>
                <SelectItem value="add">Manual adjustment — add stock</SelectItem>
                <SelectItem value="removal">Remove damaged or expired stock</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Quantity" htmlFor="adj-quantity" error={errors["quantity"]}>
            <Input
              id="adj-quantity"
              type="number"
              min="1"
              step="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </Field>
          <Field label="Reason" htmlFor="adj-note" error={errors["note"]}>
            <Textarea
              id="adj-note"
              rows={2}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Stock count correction, broken packaging"
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={adjust.isPending}>
              {adjust.isPending ? <Loader2 className="animate-spin" /> : null}
              Save adjustment
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
