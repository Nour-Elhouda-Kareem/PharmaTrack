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
    pageHead("Expiry dates", "See expired batches and batches that expire within 90 days."),
  component: ExpiryPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const summaries: { status: ExpiryStatus; label: string; hint: string; color: string }[] = [
  { status: "expired", label: "Expired", hint: "Can't be sold", color: "text-destructive" },
  {
    status: "expiring",
    label: "Expiring soon",
    hint: `Within ${EXPIRING_SOON_DAYS} days`,
    color: "text-warning-foreground",
  },
  { status: "valid", label: "Valid", hint: `More than ${EXPIRING_SOON_DAYS} days`, color: "text-success" },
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
        title="Expiry dates"
        description="Every batch has its own quantity and expiry date."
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
                "rounded-xl border bg-card p-3 text-left shadow-card transition-colors sm:p-4",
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
            label="Search batches"
            placeholder="Search by medicine or batch number"
            value={q}
            onChange={(value) => void setSearch({ q: value || undefined })}
          />
          <Select
            value={status}
            onValueChange={(value) => void setSearch({ status: value === "all" ? undefined : value })}
          >
            <SelectTrigger className="sm:w-48" aria-label="Filter by expiry status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="expired">Expired</SelectItem>
              <SelectItem value="expiring">Expiring soon</SelectItem>
              <SelectItem value="valid">Valid</SelectItem>
            </SelectContent>
          </Select>
        </Toolbar>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Medicine</TableHead>
              <TableHead>Batch</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
              <TableHead>Expiry date</TableHead>
              <TableHead>Time left</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <EmptyRow colSpan={6}>No batches match your filters.</EmptyRow>
            ) : (
              rows.map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="min-w-44">
                    <span className="font-semibold">{b.medicines?.name ?? "—"}</span>
                    <span className="block text-xs text-muted-foreground">{b.medicines?.code}</span>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{b.batch_number}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">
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
