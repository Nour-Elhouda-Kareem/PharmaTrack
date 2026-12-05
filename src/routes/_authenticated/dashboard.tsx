import type { ReactNode } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  Pill as PillIcon,
  Plus,
  ReceiptText,
  ShoppingCart,
  Truck,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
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
  ExpiryPill,
  PageLoading,
  Panel,
  Pill,
  RouteError,
  RouteNotFound,
  StockPill,
  formatDate,
  formatDateTime,
} from "@/components/pharma/shared";
import { useMe } from "@/hooks/use-me";
import { paymentLabel, roleLabel, unitLabel } from "@/lib/arabic";
import {
  EXPIRING_SOON_DAYS,
  expiryAlerts,
  formatMoney,
  medicinesSold,
  needsRestock,
  startOfTodayISO,
  todayISO,
} from "@/lib/pharmacy";
import { batchesQuery, salesQuery, stockQuery, todaySalesQuery } from "@/lib/queries";
import { pageHead } from "@/lib/search";
import { cn } from "@/lib/utils";

const ALERT_ROWS = 6;

export const Route = createFileRoute("/_authenticated/dashboard")({
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(stockQuery),
      context.queryClient.ensureQueryData(batchesQuery),
      context.queryClient.ensureQueryData(salesQuery),
      context.queryClient.ensureQueryData(todaySalesQuery(startOfTodayISO())),
    ]),
  head: () => pageHead("لوحة التحكم", "نظرة سريعة على مخزون الصيدلية ومبيعاتها وتنبيهاتها اليوم."),
  component: DashboardPage,
  pendingComponent: PageLoading,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function DashboardPage() {
  const me = useMe();
  const today = todayISO();
  const { data: stock } = useSuspenseQuery(stockQuery);
  const { data: batches } = useSuspenseQuery(batchesQuery);
  const { data: sales } = useSuspenseQuery(salesQuery);
  const { data: todaySales } = useSuspenseQuery(todaySalesQuery(startOfTodayISO()));

  const restock = needsRestock(stock);
  const { expired, expiring } = expiryAlerts(batches, today);
  const expiryRows = [...expired, ...expiring];
  const recentSales = sales.slice(0, 5);

  return (
    <div className="space-y-5">
      <div className="min-w-0">
        <h2 className="text-xl font-bold sm:text-2xl">
          مرحبًا بعودتك، <bdi>{me.name}</bdi>
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          <span className="font-semibold text-teal-strong">{roleLabel(me.role)}</span> · هذه حالة
          الصيدلية الآن.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 lg:grid-cols-4">
        <StatCard
          to="/medicines"
          icon={PillIcon}
          tone="bg-info/10 text-info"
          title="إجمالي الأدوية"
          value={stock.length}
          hint="دواء مسجّل"
        />
        <StatCard
          to="/sales/history"
          icon={ReceiptText}
          tone="bg-success/10 text-success"
          title="مبيعات اليوم"
          value={todaySales.count}
          hint={`بقيمة ${formatMoney(todaySales.total)}`}
        />
        <StatCard
          to="/inventory"
          icon={AlertTriangle}
          tone="bg-warning/15 text-warning-foreground"
          title="مخزون منخفض"
          value={restock.length}
          hint="دواء يحتاج إعادة طلب"
        />
        <StatCard
          to="/expiry"
          search={{ status: "expiring" }}
          icon={CalendarClock}
          tone="bg-destructive/10 text-destructive"
          title="تنتهي قريبًا"
          value={expiring.length}
          hint={`تشغيلة خلال ${EXPIRING_SOON_DAYS} يومًا`}
        />
      </div>

      <section aria-label="إجراءات سريعة" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <QuickAction to="/medicines" search={{ new: "1" }} icon={Plus} label="إضافة دواء" />
        <QuickAction to="/sales" icon={ShoppingCart} label="بيع جديد" primary />
        <QuickAction to="/purchases" search={{ new: "1" }} icon={Truck} label="شراء جديد" />
        <QuickAction to="/suppliers" search={{ new: "1" }} icon={UserPlus} label="إضافة مورد" />
      </section>

      <div className="grid gap-5 xl:grid-cols-2">
        <Section
          title="تنبيهات المخزون المنخفض"
          link={<SectionLink to="/inventory">عرض كل المخزون</SectionLink>}
          more={restock.length - ALERT_ROWS}
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>الدواء</TableHead>
                <TableHead className="text-end">المتوفر</TableHead>
                <TableHead className="text-end">الحد الأدنى</TableHead>
                <TableHead>الحالة</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {restock.length === 0 ? (
                <EmptyRow colSpan={4}>لا توجد أدوية تحتاج إعادة طلب.</EmptyRow>
              ) : (
                restock.slice(0, ALERT_ROWS).map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="min-w-36 font-semibold">
                      <bdi>{m.name}</bdi>
                    </TableCell>
                    <TableCell className="text-end whitespace-nowrap tabular-nums">
                      {m.sellable_quantity} {unitLabel(m.unit)}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">{m.min_stock}</TableCell>
                    <TableCell>
                      <StockPill sellable={m.sellable_quantity} min={m.min_stock} />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Section>

        <Section
          title="تنبيهات الصلاحية"
          link={<SectionLink to="/expiry">عرض الكل</SectionLink>}
          more={expiryRows.length - ALERT_ROWS}
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>الدواء</TableHead>
                <TableHead>التشغيلة</TableHead>
                <TableHead className="text-end">الكمية</TableHead>
                <TableHead>تاريخ الانتهاء</TableHead>
                <TableHead>الحالة</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {expiryRows.length === 0 ? (
                <EmptyRow colSpan={5}>لا توجد تشغيلات منتهية أو قريبة الانتهاء.</EmptyRow>
              ) : (
                expiryRows.slice(0, ALERT_ROWS).map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="min-w-36 font-semibold">
                      <bdi>{b.medicines?.name ?? "—"}</bdi>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      <bdi dir="ltr">{b.batch_number}</bdi>
                    </TableCell>
                    <TableCell className="text-end tabular-nums">{b.quantity}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(b.expiry_date)}</TableCell>
                    <TableCell>
                      <ExpiryPill expiry={b.expiry_date} today={today} />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Section>
      </div>

      <Section
        title="أحدث المبيعات"
        link={<SectionLink to="/sales/history">عرض كل المبيعات</SectionLink>}
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>رقم الإيصال</TableHead>
              <TableHead>التاريخ</TableHead>
              <TableHead>الأدوية المباعة</TableHead>
              <TableHead className="text-end">الإجمالي</TableHead>
              <TableHead>طريقة الدفع</TableHead>
              <TableHead>الحالة</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {recentSales.length === 0 ? (
              <EmptyRow colSpan={6}>لا توجد مبيعات بعد. أتمم عملية بيع لتظهر هنا.</EmptyRow>
            ) : (
              recentSales.map((s) => {
                const sold = medicinesSold(s.sale_items);
                return (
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
                  <TableCell className="whitespace-nowrap">{formatDateTime(s.created_at)}</TableCell>
                  <TableCell className="min-w-44">
                    {sold.shown.length === 0 ? (
                      "—"
                    ) : (
                      <span className="flex flex-col gap-0.5">
                        {sold.shown.map((name) => (
                          <bdi key={name} dir="auto" className="font-medium">
                            {name}
                          </bdi>
                        ))}
                        {sold.more > 0 ? (
                          <span className="text-xs text-muted-foreground">+{sold.more} أخرى</span>
                        ) : null}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-end font-semibold tabular-nums">
                    {formatMoney(s.total)}
                  </TableCell>
                  <TableCell>
                    <Pill kind={s.payment_method === "cash" ? "success" : "info"}>
                      {paymentLabel(s.payment_method)}
                    </Pill>
                  </TableCell>
                  <TableCell>
                    <Pill kind="success">مكتملة</Pill>
                  </TableCell>
                </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Section>
    </div>
  );
}

type Target = "/medicines" | "/sales" | "/sales/history" | "/inventory" | "/expiry" | "/purchases" | "/suppliers";

function StatCard({
  to,
  search,
  icon: Icon,
  tone,
  title,
  value,
  hint,
}: {
  to: Target;
  search?: Record<string, string>;
  icon: LucideIcon;
  tone: string;
  title: string;
  value: number;
  hint: string;
}) {
  return (
    <Link
      to={to}
      search={search ?? {}}
      className="flex min-w-0 items-start gap-3 rounded-xl border bg-card p-4 shadow-card transition-colors hover:border-teal/60"
    >
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg", tone)}>
        <Icon className="size-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-muted-foreground">{title}</span>
        <span className="block text-2xl font-extrabold tabular-nums">{value}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </Link>
  );
}

function QuickAction({
  to,
  search,
  icon: Icon,
  label,
  primary,
}: {
  to: Target;
  search?: Record<string, string>;
  icon: LucideIcon;
  label: string;
  primary?: boolean;
}) {
  return (
    <Link
      to={to}
      search={search ?? {}}
      className={cn(
        "flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-center text-sm font-bold shadow-card transition-colors",
        primary
          ? "border-teal bg-teal text-teal-foreground hover:bg-teal/90"
          : "bg-card hover:border-teal/60 hover:text-teal-strong",
      )}
    >
      <Icon className="size-4 shrink-0" />
      {label}
    </Link>
  );
}

function Section({
  title,
  link,
  more = 0,
  children,
}: {
  title: string;
  link: ReactNode;
  more?: number;
  children: ReactNode;
}) {
  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <h3 className="font-bold">{title}</h3>
        {link}
      </div>
      {children}
      {more > 0 ? (
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">و{more} أخرى غير معروضة هنا.</p>
      ) : null}
    </Panel>
  );
}

function SectionLink({ to, children }: { to: Target; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-1 text-sm font-semibold text-teal-strong hover:underline"
    >
      {children}
      <ArrowLeft className="size-4" />
    </Link>
  );
}
