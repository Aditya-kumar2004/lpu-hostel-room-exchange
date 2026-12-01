import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Bell,
  ChevronRight,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  User as UserIcon,
  BellRing,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { LOGO_SEAL } from "@/config/brand";
import { cn } from "@/lib/utils";
import { NOTIFICATIONS, ROLE_META } from "@/mocks/users";
import { useAuth } from "@/store/auth";
import { ROLE_NAV } from "./nav";

export function DashboardLayout({ roles, title, children }) {
  const user = useAuth((s) => s.user);
  // Auth is persisted in localStorage, so wait for the client before deciding access.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);

  useEffect(() => {
    if (!hydrated) return;
    if (!user) navigate({ to: "/login" });
    else if (roles && !roles.includes(user.role)) navigate({ to: "/unauthorized" });
  }, [hydrated, user, roles, navigate]);

  if (!hydrated || !user || (roles && !roles.includes(user.role))) {
    return (
      <div className="grid min-h-screen place-items-center bg-blue-wash">
        <div
          className="size-10 animate-spin rounded-full border-4 border-blue-tint border-t-lpu-orange"
          aria-label="Loading"
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-blue-wash">
      <aside
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 bg-sidebar transition-all duration-200 lg:block",
          collapsed ? "w-20" : "w-64",
        )}
      >
        <SidebarBody user={user} collapsed={collapsed} />
      </aside>
      <Sheet open={mobile} onOpenChange={setMobile}>
        <SheetContent side="left" className="w-72 border-0 bg-sidebar p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarBody user={user} collapsed={false} onNavigate={() => setMobile(false)} />
        </SheetContent>
      </Sheet>
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          onMenu={() => setMobile(true)}
          collapsed={collapsed}
          onCollapse={() => setCollapsed((c) => !c)}
          user={user}
        />
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          <nav
            aria-label="Breadcrumb"
            className="mb-2 flex items-center gap-1 text-xs text-muted-foreground"
          >
            <Link to={ROLE_META[user.role].home} className="hover:text-brand-blue">
              {ROLE_META[user.role].label}
            </Link>
            <ChevronRight className="size-3" />
            <span className="font-medium text-ink">{title}</span>
          </nav>
          <h1 className="mb-6 text-2xl font-extrabold tracking-tight text-navy-900 sm:text-3xl">
            {title}
          </h1>
          {children}
        </main>
      </div>
    </div>
  );
}

function SidebarBody({ user, collapsed, onNavigate }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const items = ROLE_NAV[user.role];
  const common = [
    { label: "Notifications", to: "/notifications", icon: BellRing },
    { label: "Profile", to: "/profile", icon: UserIcon },
    { label: "Settings", to: "/settings", icon: Settings },
  ];
  const linkCls = (active) =>
    cn(
      "relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
      active
        ? "bg-sidebar-accent text-sidebar-accent-foreground before:absolute before:inset-y-2 before:-left-3 before:w-1 before:rounded-r before:bg-lpu-orange"
        : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
      collapsed && "justify-center",
    );
  return (
    <div className="flex h-full flex-col">
      <Link
        to="/"
        className={cn(
          "flex items-center gap-3 border-b border-sidebar-border px-5 py-5",
          collapsed && "justify-center px-0",
        )}
      >
        <img src={LOGO_SEAL} alt="LPU seal" className="size-10 rounded-full bg-background" />
        {!collapsed && (
          <div>
            <p className="text-sm font-extrabold text-primary-foreground">LPU Hostel</p>
            <p className="text-xs text-lpu-yellow">Exchange Portal</p>
          </div>
        )}
      </Link>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {items.map((it, idx) => {
          const I = it.icon;
          if (idx === 0 || it.live)
            return (
              <Link
                key={it.label}
                to={it.to}
                onClick={onNavigate}
                className={linkCls(path === it.to)}
                title={it.label}
              >
                <I className="size-5 shrink-0" />
                {!collapsed && it.label}
              </Link>
            );
          return (
            <div
              key={it.label}
              title={`${it.label} — available in the next stage`}
              className={cn(linkCls(false), "cursor-not-allowed opacity-50 hover:bg-transparent")}
              aria-disabled="true"
            >
              <I className="size-5 shrink-0" />
              {!collapsed && (
                <>
                  <span className="flex-1">{it.label}</span>
                  <span className="rounded bg-sidebar-accent px-1.5 py-0.5 text-[10px]">Soon</span>
                </>
              )}
            </div>
          );
        })}
        <div className="my-3 border-t border-sidebar-border" />
        {common.map((it) => {
          const I = it.icon;
          return (
            <Link
              key={it.to}
              to={it.to}
              onClick={onNavigate}
              className={linkCls(path === it.to)}
              title={it.label}
            >
              <I className="size-5 shrink-0" />
              {!collapsed && it.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function TopBar({ onMenu, collapsed, onCollapse, user }) {
  const logout = useAuth((s) => s.logout);
  const navigate = useNavigate();
  const unread = NOTIFICATIONS.filter((n) => !n.read).length;
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/90 px-4 backdrop-blur sm:px-6">
      <button
        onClick={onMenu}
        className="rounded-lg p-2 hover:bg-blue-tint lg:hidden"
        aria-label="Open menu"
      >
        <Menu className="size-5" />
      </button>
      <button
        onClick={onCollapse}
        className="hidden rounded-lg p-2 hover:bg-blue-tint lg:block"
        aria-label="Collapse sidebar"
      >
        {collapsed ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}
      </button>
      <label className="relative hidden max-w-md flex-1 md:block">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          placeholder="Search requests, rooms, students…"
          className="w-full rounded-xl border border-border bg-blue-wash py-2 pl-9 pr-3 text-sm focus:outline-hidden focus:ring-2 focus:ring-ring"
        />
      </label>
      <div className="ml-auto flex items-center gap-2">
        <Popover>
          <PopoverTrigger
            className="relative rounded-xl p-2 hover:bg-blue-tint"
            aria-label="Notifications"
          >
            <Bell className="size-5" />
            {unread > 0 && (
              <span className="absolute right-1 top-1 grid size-4 place-items-center rounded-full bg-lpu-orange text-[10px] font-bold text-primary-foreground">
                {unread}
              </span>
            )}
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 rounded-2xl p-0">
            <p className="border-b border-border px-4 py-3 font-bold text-navy-900">
              Notifications
            </p>
            {NOTIFICATIONS.map((n) => (
              <div
                key={n.id}
                className={cn(
                  "border-b border-border px-4 py-3 text-sm",
                  !n.read && "bg-blue-wash",
                )}
              >
                <p className="font-semibold text-ink">{n.title}</p>
                <p className="text-xs text-muted-foreground">{n.time}</p>
              </div>
            ))}
            <Link
              to="/notifications"
              className="block px-4 py-3 text-center text-sm font-semibold text-brand-blue"
            >
              View all
            </Link>
          </PopoverContent>
        </Popover>
        <DropdownMenu>
          <DropdownMenuTrigger className="flex items-center gap-2 rounded-xl p-1 pr-2 hover:bg-blue-tint">
            <span className="grid size-9 place-items-center rounded-full bg-navy-900 text-sm font-bold text-primary-foreground">
              {user.name
                .split(" ")
                .map((p) => p[0])
                .slice(0, 2)
                .join("")}
            </span>
            <span className="hidden text-left sm:block">
              <span className="block text-sm font-semibold leading-tight">{user.name}</span>
              <span className="block text-xs text-muted-foreground">
                {ROLE_META[user.role].label}
              </span>
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel>{user.email}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => navigate({ to: "/profile" })}>
              Profile
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => navigate({ to: "/settings" })}>
              Account settings
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => {
                logout();
                navigate({ to: "/login" });
              }}
              className="text-destructive"
            >
              <LogOut className="size-4" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
