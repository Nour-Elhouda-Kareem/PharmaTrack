import { useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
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
  MedicinesSold,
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
import { paymentLabel, systemText } from "@/lib/arabic";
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
  head: () => pageHead("سجل المبيعات", "راجع المبيعات المكتملة وأعد طباعة الإيصالات."),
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
      <PageIntro title="المبيعات" description={`عدد المبيعات المكتملة: ${sales.length}`} />
      <SalesNav />
      <Panel>
        <Toolbar>
          <SearchInput
            label="البحث في المبيعات"
            placeholder="ابحث برقم الإيصال أو الدواء أو الموظف"
            value={q}
            onChange={(value) => void setSearch({ q: value || undefined })}
          />
          <Select
            value={payment}
            onValueChange={(value) =>
              void setSearch({ payment: value === "all" ? undefined : value })
            }
          >
            <SelectTrigger className="sm:w-44" aria-label="تصفية حسب طريقة الدفع">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل طرق الدفع</SelectItem>
              <SelectItem value="cash">نقدًا</SelectItem>
              <SelectItem value="card">بطاقة</SelectItem>
            </SelectContent>
          </Select>
        </Toolbar>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>الإيصال</TableHead>
              <TableHead>الأدوية المباعة</TableHead>
              <TableHead>التاريخ</TableHead>
              <TableHead>الموظف</TableHead>
              <TableHead className="text-end">الكمية</TableHead>
              <TableHead>طريقة الدفع</TableHead>
              <TableHead className="text-end">الخصم</TableHead>
              <TableHead className="text-end">الإجمالي</TableHead>
              <TableHead className="text-end">التفاصيل</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <EmptyRow colSpan={9}>
                {sales.length === 0 ? "لا توجد مبيعات بعد. أتمم عملية بيع لتظهر هنا." : "لا توجد مبيعات تطابق بحثك."}
              </EmptyRow>
            ) : (
              rows.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-mono text-xs font-semibold">
                    <Link
                      to="/sales/$saleId"
                      params={{ saleId: s.id }}
                      aria-label={`عرض تفاصيل الإيصال ${s.receipt_number}`}
                      className="inline-flex min-h-9 items-center whitespace-nowrap text-teal-strong underline-offset-4 hover:underline"
                    >
                      <bdi dir="ltr">{s.receipt_number}</bdi>
                    </Link>
                  </TableCell>
                  <TableCell className="min-w-40">
                    <MedicinesSold items={s.sale_items} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDateTime(s.created_at)}</TableCell>
                  <TableCell className="whitespace-nowrap"><bdi>{systemText(s.cashier_name) || "—"}</bdi></TableCell>
                  <TableCell className="text-end tabular-nums">
                    {s.sale_items.reduce((sum, i) => sum + i.quantity, 0)}
                  </TableCell>
                  <TableCell>
                    <Pill kind={s.payment_method === "cash" ? "success" : "info"}>
                      {paymentLabel(s.payment_method)}
                    </Pill>
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {s.discount > 0 ? formatMoney(s.discount) : "—"}
                  </TableCell>
                  <TableCell className="text-end font-semibold tabular-nums">
                    {formatMoney(s.total)}
                  </TableCell>
                  <TableCell className="text-end">
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={`عرض الإيصال ${s.receipt_number}`}
                      onClick={() => setOpen(s)}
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
      <ReceiptDialog sale={open} onClose={() => setOpen(null)} />
    </>
  );
}
