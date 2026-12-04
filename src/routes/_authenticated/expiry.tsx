import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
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
  ExpiryPill,
  PageIntro,
  Panel,
  RouteError,
  RouteNotFound,
  SearchInput,
  Toolbar,
  daysLeftText,
  formatDate,
} from "@/components/pharma/shared";
import { EXPIRING_SOON_DAYS, expiryStatus, todayISO, type ExpiryStatus } from "@/lib/pharmacy";
import { batchesQuery } from "@/lib/queries";
import { pageHead, searchString } from "@/lib/search";
import { cn } from "@/lib/utils";

interface Search {
  q?: string | undefined;
  status?: string | undefined;
}

export const Route = createFileRoute("/_authenticated/expiry")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    q: searchString(s, "q"),
    status: searchString(s, "status"),
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(batchesQuery),
  head: () =>
    pageHead("تواريخ الصلاحية", "اعرض التشغيلات المنتهية والتي تنتهي صلاحيتها خلال 90 يومًا."),
  component: ExpiryPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const summaries: { status: ExpiryStatus; label: string; hint: string; color: string }[] = [
  { status: "expired", label: "منتهي الصلاحية", hint: "لا يمكن بيعه", color: "text-destructive" },
  {
    status: "expiring",
    label: "ينتهي قريبًا",
    hint: `خلال ${EXPIRING_SOON_DAYS} يومًا`,
    color: "text-warning-foreground",
  },
  { status: "valid", label: "صالح", hint: `أكثر من ${EXPIRING_SOON_DAYS} يومًا`, color: "text-success" },
];

function ExpiryPage() {
  const { q = "", status = "all" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(batchesQuery);
  const today = todayISO();
  const setSearch = (patch: Search) =>
    navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });

  // Each batch is tracked on its own; empty batches no longer need attention.
  const batches = data.filter((b) => b.quantity > 0);
  const term = q.trim().toLowerCase();
  const rows = batches.filter(
    (b) =>
      (status === "all" || expiryStatus(b.expiry_date, today) === status) &&
      (term === "" ||
        (b.medicines?.name ?? "").toLowerCase().includes(term) ||
        b.batch_number.toLowerCase().includes(term)),
  );

  return (
    <>
      <PageIntro
        title="تواريخ الصلاحية"
        description="لكل تشغيلة كميتها وتاريخ صلاحيتها."
      />
      <div className="mb-4 grid grid-cols-3 gap-3">
        {summaries.map((s) => {
          const count = batches.filter((b) => expiryStatus(b.expiry_date, today) === s.status).length;
          const active = status === s.status;
          return (
            <button
              key={s.status}
              type="button"
              aria-pressed={active}
              onClick={() => void setSearch({ status: active ? undefined : s.status })}
              className={cn(
                "rounded-xl border bg-card p-3 text-start shadow-card transition-colors sm:p-4",
                active ? "border-teal ring-1 ring-teal" : "hover:border-teal/50",
              )}
            >
              <span className={cn("block text-2xl font-extrabold tabular-nums", s.color)}>
                {count}
              </span>
              <span className="block text-sm font-semibold">{s.label}</span>
              <span className="hidden text-xs text-muted-foreground sm:block">{s.hint}</span>
            </button>
          );
        })}
      </div>
      <Panel>
        <Toolbar>
          <SearchInput
            label="البحث في التشغيلات"
            placeholder="ابحث باسم الدواء أو رقم التشغيلة"
            value={q}
            onChange={(value) => void setSearch({ q: value || undefined })}
          />
          <Select
            value={status}
            onValueChange={(value) => void setSearch({ status: value === "all" ? undefined : value })}
          >
            <SelectTrigger className="sm:w-48" aria-label="تصفية حسب حالة الصلاحية">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">كل الحالات</SelectItem>
              <SelectItem value="expired">منتهي الصلاحية</SelectItem>
              <SelectItem value="expiring">ينتهي قريبًا</SelectItem>
              <SelectItem value="valid">صالح</SelectItem>
            </SelectContent>
          </Select>
        </Toolbar>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>الدواء</TableHead>
              <TableHead>التشغيلة</TableHead>
              <TableHead className="text-end">الكمية</TableHead>
              <TableHead>تاريخ الانتهاء</TableHead>
              <TableHead>المدة المتبقية</TableHead>
              <TableHead>الحالة</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <EmptyRow colSpan={6}>لا توجد تشغيلات تطابق التصفية.</EmptyRow>
            ) : (
              rows.map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="min-w-44">
                    <span className="font-semibold"><bdi>{b.medicines?.name ?? "—"}</bdi></span>
                    <span className="block text-xs text-muted-foreground"><bdi dir="ltr">{b.medicines?.code}</bdi></span>
                  </TableCell>
                  <TableCell className="font-mono text-xs"><bdi dir="ltr">{b.batch_number}</bdi></TableCell>
                  <TableCell className="text-end font-semibold tabular-nums">
                    {b.quantity}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(b.expiry_date)}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {daysLeftText(b.expiry_date, today)}
                  </TableCell>
                  <TableCell>
                    <ExpiryPill expiry={b.expiry_date} today={today} />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Panel>
    </>
  );
}
