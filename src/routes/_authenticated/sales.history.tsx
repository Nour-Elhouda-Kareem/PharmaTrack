import { useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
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
import {
  EmptyRow,
  PageIntro,
  Panel,
  Pill,
  RouteError,
  RouteNotFound,
  SearchInput,
  Toolbar,
  formatDateTime,
} from "@/components/pharma/shared";
import { ReceiptDialog } from "@/components/pharma/receipt";
import { formatMoney } from "@/lib/pharmacy";
import { salesQuery, type SaleRow } from "@/lib/queries";
import { pageHead, searchString } from "@/lib/search";
import { SalesNav } from "./sales.index";

interface Search {
  q?: string | undefined;
  payment?: string | undefined;
}

export const Route = createFileRoute("/_authenticated/sales/history")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    q: searchString(s, "q"),
    payment: searchString(s, "payment"),
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(salesQuery),
  head: () => pageHead("Sales history", "Review completed sales and reprint receipts."),
  component: SalesHistoryPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function SalesHistoryPage() {
  const { q = "", payment = "all" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: sales } = useSuspenseQuery(salesQuery);
  const [open, setOpen] = useState<SaleRow | null>(null);
  const setSearch = (patch: Search) =>
    navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });

  const term = q.trim().toLowerCase();
  const rows = sales.filter(
    (s) =>
      (payment === "all" || s.payment_method === payment) &&
      (term === "" ||
        s.receipt_number.toLowerCase().includes(term) ||
        s.cashier_name.toLowerCase().includes(term) ||
        s.sale_items.some((i) => i.medicine_name.toLowerCase().includes(term))),
  );

  return (
    <>
      <PageIntro title="Sales" description={`${sales.length} completed sales on record.`} />
      <SalesNav />
      <Panel>
        <Toolbar>
          <SearchInput
            label="Search sales"
            placeholder="Search by receipt number, medicine or staff"
            value={q}
            onChange={(value) => void setSearch({ q: value || undefined })}
          />
          <Select
            value={payment}
            onValueChange={(value) =>
              void setSearch({ payment: value === "all" ? undefined : value })
            }
          >
            <SelectTrigger className="sm:w-44" aria-label="Filter by payment method">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All payments</SelectItem>
              <SelectItem value="cash">Cash</SelectItem>
              <SelectItem value="card">Card</SelectItem>
            </SelectContent>
          </Select>
        </Toolbar>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Receipt</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Served by</TableHead>
              <TableHead className="text-right">Items</TableHead>
              <TableHead>Payment</TableHead>
              <TableHead className="text-right">Discount</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Details</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <EmptyRow colSpan={8}>
                {sales.length === 0 ? "No sales yet. Complete a sale to see it here." : "No sales match your search."}
              </EmptyRow>
            ) : (
              rows.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-mono text-xs font-semibold">
                    {s.receipt_number}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDateTime(s.created_at)}</TableCell>
                  <TableCell className="whitespace-nowrap">{s.cashier_name || "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {s.sale_items.reduce((sum, i) => sum + i.quantity, 0)}
                  </TableCell>
                  <TableCell>
                    <Pill kind={s.payment_method === "cash" ? "success" : "info"}>
                      {s.payment_method === "cash" ? "Cash" : "Card"}
                    </Pill>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {s.discount > 0 ? formatMoney(s.discount) : "—"}
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">
                    {formatMoney(s.total)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={`View receipt ${s.receipt_number}`}
                      onClick={() => setOpen(s)}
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
      <ReceiptDialog sale={open} onClose={() => setOpen(null)} />
    </>
  );
}
