import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import {
  Bell,
  Boxes,
  CalendarClock,
  ChevronDown,
  Clock,
  LayoutDashboard,
  LogOut,
  Pill as PillIcon,
  ShoppingCart,
  Truck,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  BrandMark,
  BrandName,
  PageLoading,
  RouteError,
  RouteNotFound,
} from "@/components/pharma/shared";
import { supabase } from "@/integrations/supabase/client";
import { roleLabel } from "@/lib/arabic";
import { cn } from "@/lib/utils";
import { expiryStatus, stockLevel, todayISO } from "@/lib/pharmacy";
import { batchesQuery, meQuery, stockQuery, type Me } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated")({
  // The session lives in the browser, so this whole area renders there.
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    return { user: { id: data.user.id, email: data.user.email ?? "" } };
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(meQuery(context.user.id, context.user.email)),
  component: AppLayout,
  pendingComponent: PageLoading,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const modules = [
  { to: "/dashboard", label: "لوحة التحكم", icon: LayoutDashboard },
  { to: "/medicines", label: "إدارة الأدوية", icon: PillIcon },
  { to: "/inventory", label: "إدارة المخزون", icon: Boxes },
  { to: "/sales", label: "إدارة المبيعات", icon: ShoppingCart },
  { to: "/suppliers", label: "الموردون والمشتريات", icon: Truck },
  { to: "/expiry", label: "إدارة تواريخ الصلاحية", icon: CalendarClock },
] as const;

function isActive(pathname: string, to: string) {
  if (to === "/suppliers" && pathname.startsWith("/purchases")) return true;
  return pathname === to || pathname.startsWith(`${to}/`);
}

function pageTitle(pathname: string) {
  if (pathname.startsWith("/staff")) return "إدارة الموظفين";
  return modules.find((m) => isActive(pathname, m.to))?.label ?? "PharmaTrack";
}

function useSignOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  };
}

function AppLayout() {
  const { user } = Route.useRouteContext();
  const { data: me } = useSuspenseQuery(meQuery(user.id, user.email));

  if (me.role === null) return <AwaitingAccess me={me} />;

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full">
        <AppSidebar manager={me.role === "manager"} />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar me={me} />
          <main className="flex-1 bg-surface p-4 sm:p-6">
            <div className="mx-auto w-full max-w-7xl">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}

function AppSidebar({ manager }: { manager: boolean }) {
  const { state, setOpenMobile, isMobile } = useSidebar();
  const collapsed = state === "collapsed" && !isMobile;
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  return (
    <Sidebar collapsible="icon" side="right">
      <SidebarHeader className="border-b border-sidebar-border">
        <Link
          to="/dashboard"
          onClick={() => setOpenMobile(false)}
          className="flex h-10 items-center gap-2 overflow-hidden px-1"
        >
          <BrandMark className={cn("shrink-0 rounded-lg bg-card p-1", collapsed ? "size-8" : "size-9")} />
          {collapsed ? null : <BrandName onDark />}
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>الأقسام</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {modules.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton
                    asChild
                    tooltip={item.label}
                    isActive={isActive(pathname, item.to)}
                    className="h-10 font-medium min-h-11 data-[active=true]:font-bold data-[active=true]:text-teal md:min-h-0"
                  >
                    <Link to={item.to} onClick={() => setOpenMobile(false)}>
                      <item.icon />
                      <span>{item.label}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        {manager ? (
          <SidebarGroup>
            <SidebarGroupLabel>الإدارة</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    tooltip="إدارة الموظفين"
                    isActive={isActive(pathname, "/staff")}
                    className="h-10 font-medium min-h-11 data-[active=true]:font-bold data-[active=true]:text-teal md:min-h-0"
                  >
                    <Link to="/staff" onClick={() => setOpenMobile(false)}>
                      <Users />
                      <span>إدارة الموظفين</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ) : null}
      </SidebarContent>
    </Sidebar>
  );
}

function TopBar({ me }: { me: Me }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const signOut = useSignOut();
  const initials = me.name.slice(0, 2).toUpperCase();

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-card px-3 sm:px-4">
      <SidebarTrigger aria-label="إظهار أو إخفاء القائمة" />
      <BrandMark className="size-8 shrink-0 md:hidden" />
      <h1 className="min-w-0 flex-1 truncate text-base font-bold tracking-tight sm:text-lg">
        {pageTitle(pathname)}
      </h1>
      <Notifications />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="h-10 gap-2 px-1.5" aria-label="قائمة الحساب">
            <span className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              {initials}
            </span>
            <span className="hidden text-start leading-tight sm:block">
              <span dir="auto" className="block max-w-56 text-sm font-semibold break-words">{me.name}</span>
              <span className="block text-xs text-muted-foreground">{roleLabel(me.role)}</span>
            </span>
            <ChevronDown className="hidden text-muted-foreground sm:block" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64 max-w-[calc(100vw-1.5rem)]">
          <DropdownMenuLabel>
            <span dir="auto" className="block break-words">{me.name}</span>
            <span dir="ltr" className="block text-start text-xs font-normal break-all text-muted-foreground">
              {me.email}
            </span>
            <span className="mt-1 block text-xs font-semibold text-teal-strong">
              {roleLabel(me.role)}
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {me.role === "manager" ? (
            <DropdownMenuItem asChild>
              <Link to="/staff">
                <Users />
                إدارة الموظفين
              </Link>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onSelect={() => void signOut()}>
            <LogOut />
            تسجيل الخروج
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}

function Notifications() {
  const stock = useQuery(stockQuery).data ?? [];
  const batches = useQuery(batchesQuery).data ?? [];
  const today = todayISO();
  const live = batches.filter((b) => b.quantity > 0);
  const out = stock.filter((m) => stockLevel(m.sellable_quantity, m.min_stock) === "out").length;
  const low = stock.filter((m) => stockLevel(m.sellable_quantity, m.min_stock) === "low").length;
  const expired = live.filter((b) => expiryStatus(b.expiry_date, today) === "expired").length;
  const expiring = live.filter((b) => expiryStatus(b.expiry_date, today) === "expiring").length;
  const total = out + low + expired + expiring;
  const row = "flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm hover:bg-muted";
  const count = "font-bold tabular-nums";

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label="الإشعارات">
          <Bell />
          {total > 0 ? (
            <span className="absolute -top-0.5 -end-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
              {total}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 max-w-[calc(100vw-1.5rem)] p-2">
        <p className="px-3 py-2 text-sm font-bold">الإشعارات</p>
        {total === 0 ? (
          <p className="px-3 pb-3 text-sm text-muted-foreground">كل شيء على ما يرام.</p>
        ) : (
          <div>
            {expired > 0 ? (
              <Link to="/expiry" search={{ status: "expired" }} className={row}>
                تشغيلات منتهية الصلاحية <span className={`${count} text-destructive`}>{expired}</span>
              </Link>
            ) : null}
            {expiring > 0 ? (
              <Link to="/expiry" search={{ status: "expiring" }} className={row}>
                تنتهي خلال 90 يومًا{" "}
                <span className={`${count} text-warning-foreground`}>{expiring}</span>
              </Link>
            ) : null}
            {out > 0 ? (
              <Link to="/inventory" search={{ status: "out" }} className={row}>
                غير متوفر في المخزون <span className={`${count} text-destructive`}>{out}</span>
              </Link>
            ) : null}
            {low > 0 ? (
              <Link to="/inventory" search={{ status: "low" }} className={row}>
                مخزون منخفض <span className={`${count} text-warning-foreground`}>{low}</span>
              </Link>
            ) : null}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function AwaitingAccess({ me }: { me: Me }) {
  const signOut = useSignOut();
  return (
    <div className="flex min-h-screen items-center justify-center bg-surface px-4">
      <div className="w-full max-w-md rounded-2xl border bg-card p-8 text-center shadow-card">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-accent">
          <Clock className="size-6 text-teal-strong" />
        </div>
        <h1 className="mt-4 text-xl font-bold tracking-tight">بانتظار الموافقة</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          تم إنشاء حسابك (<bdi dir="ltr">{me.email}</bdi>). يجب أن يمنحك مدير الصيدلية صلاحية الدخول قبل أن تتمكن من
          استخدام PharmaTrack.
        </p>
        <Button variant="outline" className="mt-6" onClick={() => void signOut()}>
          <LogOut />
          تسجيل الخروج
        </Button>
      </div>
    </div>
  );
}
