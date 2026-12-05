import { useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowRight, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  PageIntro,
  PageLoading,
  Panel,
  Pill,
  RouteError,
  formatDateTime,
} from "@/components/pharma/shared";
import { ReceiptDialog } from "@/components/pharma/receipt";
import { paymentLabel, systemText } from "@/lib/arabic";
import { formatMoney, totalUnits } from "@/lib/pharmacy";
import { saleQuery } from "@/lib/queries";
import { pageHead } from "@/lib/search";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/_authenticated/sales/$saleId")({
  loader: async ({ context, params }) => {
    if (!UUID.test(params.saleId)) throw notFound();
    const sale = await context.queryClient.ensureQueryData(saleQuery(params.saleId));
    if (!sale) throw notFound();
  },
  head: () => pageHead("تفاصيل عملية البيع", "كل الأدوية والكميات والأسعار في عملية البيع."),
  component: SaleDetailsPage,
  pendingComponent: PageLoading,
  errorComponent: RouteError,
  notFoundComponent: SaleNotFound,
});

function BackLink() {
  return (
    <Link
      to="/sales/history"
      className="mb-4 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-teal-strong hover:underline"
    >
      <ArrowRight className="size-4" />
      العودة إلى سجل المبيعات
    </Link>
  );
}

function SaleNotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h2 className="text-lg font-bold">عملية البيع غير موجودة</h2>
      <p className="mt-2 text-sm text-muted-foreground">لم نجد إيصالًا بهذا الرابط.</p>
      <div className="mt-5">
        <BackLink />
      </div>
    </div>
  );
}

function SaleDetailsPage() {
  const { saleId } = Route.useParams();
  const { data: sale } = useSuspenseQuery(saleQuery(saleId));
  const [printing, setPrinting] = useState(false);
  if (!sale) return <SaleNotFound />;

  const facts = [
    { label: "التاريخ", value: formatDateTime(sale.created_at) },
    { label: "الموظف", value: <bdi>{systemText(sale.cashier_name) || "—"}</bdi> },
    {
      label: "طريقة الدفع",
      value: (
        <Pill kind={sale.payment_method === "cash" ? "success" : "info"}>
          {paymentLabel(sale.payment_method)}
        </Pill>
      ),
    },
    { label: "إجمالي الكمية", value: <span className="tabular-nums">{totalUnits(sale.sale_items)}</span> },
  ];

  return (
    <>
      <BackLink />
      <PageIntro
        title={`الإيصال \u2066${sale.receipt_number}\u2069`}
        description="كل الأدوية المباعة في هذه العملية مع الكميات والأسعار."
        actions={
          <Button variant="outline" onClick={() => setPrinting(true)}>
            <Printer />
            طباعة الإيصال
          </Button>
        }
      />

      <dl className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {facts.map((f) => (
          <div key={f.label} className="min-w-0 rounded-xl border bg-card p-4 shadow-card">
            <dt className="text-xs font-semibold text-muted-foreground">{f.label}</dt>
            <dd className="mt-1 text-sm font-bold">{f.value}</dd>
          </div>
        ))}
      </dl>

      <Panel>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>الدواء</TableHead>
              <TableHead>التشغيلة</TableHead>
              <TableHead className="text-end">الكمية</TableHead>
              <TableHead className="text-end">سعر الوحدة</TableHead>
              <TableHead className="text-end">الإجمالي</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sale.sale_items.map((item) => (
              <TableRow key={item.id}>
                <TableCell className="min-w-40 font-semibold">
                  <bdi dir="auto">{item.medicine_name}</bdi>
                </TableCell>
                <TableCell className="font-mono text-xs">
                  <bdi dir="ltr">{item.batch_number}</bdi>
                </TableCell>
                <TableCell className="text-end tabular-nums">{item.quantity}</TableCell>
                <TableCell className="text-end whitespace-nowrap tabular-nums">
                  {formatMoney(item.unit_price)}
                </TableCell>
                <TableCell className="text-end font-semibold whitespace-nowrap tabular-nums">
                  {formatMoney(item.line_total)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <dl className="ms-auto grid max-w-sm grid-cols-2 gap-y-1.5 border-t p-4 text-sm">
          <dt className="text-muted-foreground">المجموع الفرعي</dt>
          <dd className="text-end tabular-nums">{formatMoney(sale.subtotal)}</dd>
          <dt className="text-muted-foreground">الخصم</dt>
          <dd className="text-end tabular-nums">
            {sale.discount > 0 ? <bdi dir="ltr">-{formatMoney(sale.discount)}</bdi> : "—"}
          </dd>
          <dt className="text-base font-bold">الإجمالي</dt>
          <dd className="text-end text-base font-extrabold tabular-nums">{formatMoney(sale.total)}</dd>
        </dl>
      </Panel>

      <ReceiptDialog sale={printing ? sale : null} onClose={() => setPrinting(false)} />
    </>
  );
}
