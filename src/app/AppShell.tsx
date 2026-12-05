import { useReportDevicePreferences } from "@/features/diagnostics/hooks";
import { useDeliverChangelog } from "@/features/changelog/useDeliverChangelog";
import { Bell, CalendarDays, CarFront, ClipboardList, PanelRightClose, PanelRightOpen, Settings, User, Users } from "lucide-react";
import { type ComponentType, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";

import { DepartmentContextSelector } from "@/components/DepartmentContextSelector";
import { AskChatProvider } from "@/features/ask/components/AskChatHost";
import { useActiveDepartment } from "@/features/auth/useActiveDepartment";
import { CalendarProvider } from "@/features/calendar/CalendarContext";
import { OfflineNotice } from "@/components/OfflineNotice";
import { RideTypeColorsProvider } from "@/components/RideTypeColorsProvider";
import { AppLogoMark } from "@/components/AppLogoMark";
import { useIsSadranAnywhere } from "@/features/auth/useIsSadran";
import { useCanManageOperations } from "@/features/admin/useOperations";
import { useCanViewCarsOverview } from "@/features/carsOverview/hooks";
import { Button } from "@/components/ui/button";
import { useUnreadCount } from "@/features/inbox/hooks";

import { rememberMainPage } from "./landing";
import { he, tv } from "@/i18n/he";
import { cn } from "@/lib/utils";

interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  badge?: number;
}

/**
 * The four tabs shared by the mobile bottom bar and the md+ side nav
 * (ARCHITECTURE.md §4, UX_FLOWS.md §2.1/§2.2): הסידור / הבקשות שלי / הודעות / פרופיל.
 * A fifth tab, סדרן, is appended only while I am Sadran of at least one of
 * my departments for its open/live week; ניהול מערכת (Admin) is never a
 * bottom tab and only appears in the md+ nav (or from Profile).
 */
const BASE_NAV_ITEMS: readonly NavItem[] = [
  { to: "/siddur", label: he.nav.siddur, icon: CalendarDays },
  { to: "/my", label: he.nav.myRequests, icon: ClipboardList },
  { to: "/inbox", label: he.nav.inbox, icon: Bell },
  { to: "/profile", label: he.nav.profile, icon: User },
];

function NavLinks({
  items,
  orientation,
  collapsed = false,
}: {
  items: readonly NavItem[];
  orientation: "horizontal" | "vertical";
  /** md+ side nav folded to an icon rail (owner 2026-10-16): labels become tooltips. */
  collapsed?: boolean;
}) {
  return (
    <>
      {items.map(({ to, label, icon: Icon, badge }) => (
        <NavLink
          key={to}
          to={to}
          title={collapsed ? label : undefined}
          className={({ isActive }) =>
            cn(
              "relative flex min-h-11 items-center gap-2 rounded-md text-sm font-medium transition-smooth",
              orientation === "horizontal"
                ? "flex-1 flex-col gap-0.5 py-2 text-xs"
                : collapsed ? "justify-center px-2 py-2" : "px-3 py-2",
              isActive
                ? orientation === "horizontal"
                  ? "text-primary"
                  : "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            )
          }
        >
          {({ isActive }) => (
            <>
              <span className="relative">
                <Icon className="size-5" />
                {badge ? (
                  <span className="absolute -end-1.5 -top-1.5 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
                    {badge > 9 ? "9+" : badge}
                  </span>
                ) : null}
              </span>
              <span className={collapsed ? "sr-only" : undefined}>{label}</span>
              {orientation === "horizontal" ? (
                <span
                  className={cn(
                    "absolute -top-1 h-0.5 w-8 rounded-full bg-primary transition-smooth",
                    isActive ? "opacity-100" : "opacity-0",
                  )}
                  aria-hidden="true"
                />
              ) : null}
            </>
          )}
        </NavLink>
      ))}
    </>
  );
}

const NAV_COLLAPSED_KEY = "app.nav.collapsed";

/** md+ side nav folded to icons (owner 2026-10-16), remembered on this device. */
function useNavCollapsed(): [boolean, (value: boolean) => void] {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(NAV_COLLAPSED_KEY) === "1"; } catch { return false; }
  });
  return [collapsed, (value: boolean) => {
    setCollapsed(value);
    try { localStorage.setItem(NAV_COLLAPSED_KEY, value ? "1" : "0"); } catch { /* a convenience only */ }
  }];
}

/** App-wide layout: skip link, offline banner, top bar / md+ side nav, mobile bottom tab bar, `<Outlet>`. */
export function AppShell() {
  const context = useActiveDepartment();
  const { isSadran } = useIsSadranAnywhere();
  const canManageOperations = !!useCanManageOperations().data;
  // REQ item 150 (e): the all-cars dashboard for admins and car administrators (who need not reach /admin).
  const canViewCarsOverview = useCanViewCarsOverview().allowed;
  const unreadCount = useUnreadCount();
  // REQ §13.139 (b): a new version's "מה חדש" lands in the inbox, quietly.
  useDeliverChangelog();
  // AN1 (REQ item 225): this device's browser-only preferences, once a day, for the owner's counts.
  useReportDevicePreferences();
  // Local `vite dev` only (`DEV` is false in every production build): show the
  // active department's name plus a marker, so a renamed QA department is obvious.
  const departmentName = context.departments.find((d) => d.id === context.departmentId)?.name;
  const appName = import.meta.env.DEV && departmentName
    ? `${tv("app.nameForDepartment", { department: departmentName })} - TESTING ONLY`
    : he.app.name;
  useEffect(() => {
    if (import.meta.env.DEV) document.title = appName;
  }, [appName]);
  const { pathname } = useLocation();
  const [navCollapsed, setNavCollapsed] = useNavCollapsed();
  // `/` opens the last main page opened on this device (REQ §13.87).
  useEffect(() => rememberMainPage(pathname), [pathname]);

  const navItems: NavItem[] = [
    ...BASE_NAV_ITEMS.map((item) => (item.to === "/inbox" ? { ...item, badge: unreadCount } : item)),
    ...(isSadran ? [{ to: "/sadran", label: he.nav.sadran, icon: Users }] : []),
  ];
  const desktopNavItems: NavItem[] = [
    ...navItems,
    ...(canViewCarsOverview ? [{ to: "/cars", label: he.carsOverview.navLabel, icon: CarFront }] : []),
    ...(canManageOperations ? [{ to: "/admin", label: he.nav.admin, icon: Settings }] : []),
  ];

  return (
    <div className="flex min-h-dvh flex-col md:flex-row lg:h-dvh">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        {he.common.skipToContent}
      </a>

      <nav
        aria-label={he.app.name}
        className={cn("hidden shrink-0 border-e bg-card md:flex md:flex-col md:gap-1", navCollapsed ? "md:w-16 md:p-2" : "md:w-56 md:p-3")}
      >
        <div className={cn("flex items-center gap-2 py-2", navCollapsed ? "justify-center px-0" : "px-2")}>
          <AppLogoMark />
          {navCollapsed ? null : <span className="text-lg font-semibold leading-tight">{appName}</span>}
        </div>
        <NavLinks items={desktopNavItems} orientation="vertical" collapsed={navCollapsed} />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn("mt-auto text-muted-foreground", navCollapsed ? "self-center" : "self-end")}
          onClick={() => setNavCollapsed(!navCollapsed)}
          aria-label={navCollapsed ? he.nav.expand : he.nav.collapse}
          title={navCollapsed ? he.nav.expand : he.nav.collapse}
          aria-expanded={!navCollapsed}
          data-testid="nav-collapse"
        >
          {navCollapsed ? <PanelRightOpen className="size-5" aria-hidden="true" /> : <PanelRightClose className="size-5" aria-hidden="true" />}
        </Button>
      </nav>

      <div className="flex min-w-0 flex-1 flex-col lg:min-h-0">
        <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/60 md:hidden">
          <AppLogoMark />
          <span className="text-base font-semibold leading-tight">{appName}</span>
          {canViewCarsOverview ? (
            <Button asChild size="icon" variant="ghost" className="ms-auto" data-testid="nav-cars-overview">
              <Link to="/cars" aria-label={he.carsOverview.navLabel}><CarFront className="size-5" /></Link>
            </Button>
          ) : null}
          {canManageOperations ? (
            <Button asChild size="icon" variant="ghost" className={canViewCarsOverview ? undefined : "ms-auto"}>
              <Link to="/admin" aria-label={he.nav.admin}><Settings className="size-5" /></Link>
            </Button>
          ) : null}
        </header>
        <OfflineNotice />
        <main id="main-content" className="min-w-0 flex-1 overflow-x-clip pb-16 md:pb-0 lg:relative lg:min-h-0 lg:overflow-y-auto lg:overflow-x-hidden">
          <DepartmentContextSelector />
          <div key={context.departmentId}><RideTypeColorsProvider><CalendarProvider><AskChatProvider><Outlet /></AskChatProvider></CalendarProvider></RideTypeColorsProvider></div>
        </main>

        <nav
          aria-label={he.app.name}
          data-app-bottom-nav
          className="fixed inset-x-0 bottom-0 z-40 flex min-h-16 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_10px_-2px_hsl(var(--foreground)/0.08)] backdrop-blur supports-[backdrop-filter]:bg-background/85 md:hidden"
        >
          <NavLinks items={navItems} orientation="horizontal" />
        </nav>
      </div>
    </div>
  );
}
