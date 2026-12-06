import type { ReactNode } from "react";
import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { format, parseISO } from "date-fns";
import { ar } from "date-fns/locale";
import { Loader2, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { daysText } from "@/lib/arabic";
import { cn } from "@/lib/utils";
import {
  daysUntil,
  errorMessage,
  expiryStatus,
  stockLevel,
  type ExpiryStatus,
  medicinesSold,
} from "@/lib/pharmacy";
import logoMark from "@/assets/pharmatrack-mark.png.asset.json";

export function BrandMark({ className }: { className?: string }) {
  return <img src={logoMark.url} alt="" className={cn("size-9 object-contain", className)} />;
}

export function BrandName({ className, onDark }: { className?: string; onDark?: boolean }) {
  return (
    <span dir="ltr" className={cn("text-lg font-extrabold tracking-tight", className)}>
      <span className={onDark ? "text-sidebar-foreground" : "text-primary"}>Pharma</span>
      <span className={onDark ? "text-teal" : "text-teal-strong"}>Track</span>
    </span>
  );
}

export function PageLoading() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center text-muted-foreground">
      <Loader2 className="me-2 size-5 animate-spin" />
      جارٍ التحميل…
    </div>
  );
}

export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h2 className="text-lg font-bold">تعذّر تحميل الصفحة</h2>
      <p className="mt-2 text-sm text-muted-foreground">{errorMessage(error)}</p>
      <Button
        className="mt-5"
        onClick={() => {
          void router.invalidate();
          reset();
        }}
      >
        حاول مجددًا
      </Button>
    </div>
  );
}

export function RouteNotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h2 className="text-lg font-bold">الصفحة غير موجودة</h2>
      <Button asChild className="mt-5">
        <Link to="/dashboard">العودة إلى لوحة التحكم</Link>
      </Button>
    </div>
  );
}

export function PageIntro({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h2 className="text-xl font-bold tracking-tight sm:text-2xl">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("min-w-0 overflow-hidden rounded-xl border bg-card shadow-card", className)}>{children}</div>
  );
}

export function Toolbar({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:items-center">{children}</div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
}) {
  return (
    <div className="relative min-w-0 flex-1">
      <Search className="pointer-events-none absolute top-1/2 start-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="ps-9"
      />
    </div>
  );
}

export function EmptyRow({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-4 py-12 text-center text-sm text-muted-foreground">
        {children}
      </td>
    </tr>
  );
}

export function Field({
  label,
  htmlFor,
  error,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string | undefined;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? <p className="text-xs font-medium text-destructive">{error}</p> : null}
    </div>
  );
}

const tone = {
  danger: "border-destructive/25 bg-destructive/10 text-destructive",
  warning: "border-warning/40 bg-warning/15 text-warning-foreground",
  success: "border-success/25 bg-success/10 text-success",
  info: "border-info/25 bg-info/10 text-info",
  neutral: "border-border bg-muted text-muted-foreground",
} as const;

export function Pill({ kind, children }: { kind: keyof typeof tone; children: ReactNode }) {
  return (
    <Badge variant="outline" className={cn("whitespace-nowrap font-semibold", tone[kind])}>
      {children}
    </Badge>
  );
}

const expiryLabel: Record<ExpiryStatus, string> = {
  expired: "منتهي الصلاحية",
  expiring: "ينتهي قريبًا",
  valid: "صالح",
};

export function ExpiryPill({ expiry, today }: { expiry: string; today: string }) {
  const status = expiryStatus(expiry, today);
  return (
    <Pill kind={status === "expired" ? "danger" : status === "expiring" ? "warning" : "success"}>
      {expiryLabel[status]}
    </Pill>
  );
}

export function daysLeftText(expiry: string, today: string): string {
  const days = daysUntil(expiry, today);
  if (days < 0) return `منذ ${daysText(Math.abs(days))}`;
  if (days === 0) return "اليوم";
  return `باقي ${daysText(days)}`;
}

export function StockPill({ sellable, min }: { sellable: number; min: number }) {
  const level = stockLevel(sellable, min);
  if (level === "out") return <Pill kind="danger">غير متوفر</Pill>;
  if (level === "low") return <Pill kind="warning">مخزون منخفض</Pill>;
  return <Pill kind="success">متوفر</Pill>;
}

export function formatDate(date: string): string {
  return format(parseISO(date), "d MMMM yyyy", { locale: ar });
}

export function formatDateTime(date: string): string {
  return format(new Date(date), "d MMMM yyyy، HH:mm", { locale: ar });
}

const subNavLink =
  "whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground";
const subNavActive = "bg-card text-foreground shadow-card";

export function SubNav({ children }: { children: ReactNode }) {
  return <nav className="mb-5 inline-flex max-w-full gap-1 overflow-x-auto rounded-lg bg-muted p-1">{children}</nav>;
}

export const subNavProps = {
  className: subNavLink,
  activeProps: { className: subNavActive },
  activeOptions: { exact: true, includeSearch: false },
} as const;

/** Medicine names in a sale: up to two, then how many more. Names keep their own direction. */
export function MedicinesSold({ items }: { items: readonly { medicine_name: string }[] }) {
  const sold = medicinesSold(items);
  if (sold.shown.length === 0) return <>—</>;
  return (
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
  );
}
