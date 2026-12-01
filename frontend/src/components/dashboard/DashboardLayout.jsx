import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Bell,
  BellRing,
  ChevronDown,
  ChevronRight,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  User as UserIcon,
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
import { ROLE_META } from "@/config/roles";
import { formatDateTime } from "@/lib/formatters";
import { useNotifications } from "@/lib/useNotifications";
import { cn } from "@/lib/utils";
import { authService } from "@/services/authService";
import { useAuth } from "@/store/auth";
import { ROLE_NAV } from "./nav";

export function DashboardLayout({ roles, title, hideHeader = false, compact = false, children }) {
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
        <main
          className={cn(
            "mx-auto w-full max-w-7xl flex-1",
            compact ? "p-4 sm:px-5 sm:py-4 lg:px-6 lg:py-4" : "p-4 sm:p-6 lg:p-8",
          )}
        >
          {!hideHeader && (
            <>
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
            </>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}

function useSignOut() {
  const refresh = useAuth((s) => s.refresh);
  const logout = useAuth((s) => s.logout);
  const navigate = useNavigate();

  return async () => {
    try {
      await authService.logout(refresh);
    } catch {
      // Clear local session even if backend token already expired
    }
    logout();
    navigate({ to: "/login" });
  };
}

function SidebarBody({ user, collapsed, onNavigate }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const signOut = useSignOut();
  const { unreadCount } = useNotifications();
  const items = ROLE_NAV[user.role];
  const common = [
    { label: "Notifications", to: "/notifications", icon: BellRing, badge: unreadCount },
    { label: "Profile", to: "/profile", icon: UserIcon },
    { label: "Settings", to: "/settings", icon: Settings },
  ];
  const linkCls = (active) =>
    cn(
      "relative flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors",
      active
        ? "bg-lpu-orange font-semibold text-primary-foreground shadow-sm"
        : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
      collapsed && "justify-center",
    );
  return (
    <div className="flex h-full flex-col">
      <Link
        to="/"
        className={cn(
          "flex items-center gap-3 border-b border-sidebar-border px-4 py-3.5",
          collapsed && "justify-center px-0",
        )}
      >
        <img src={LOGO_SEAL} alt="LPU seal" className="size-9 rounded-full bg-background" />
        {!collapsed && (
          <div>
            <p className="text-sm font-extrabold leading-tight text-primary-foreground">
              LPU Hostel
            </p>
            <p className="text-[11px] text-lpu-yellow">Exchange Portal</p>
          </div>
        )}
      </Link>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-2.5">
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
                <I className="size-4 shrink-0" />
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
              <I className="size-4 shrink-0" />
              {!collapsed && (
                <>
                  <span className="flex-1">{it.label}</span>
                  <span className="rounded bg-sidebar-accent px-1.5 py-0.5 text-[10px]">Soon</span>
                </>
              )}
            </div>
          );
        })}
        <div className="my-2 border-t border-sidebar-border" />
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
              <I className="size-4 shrink-0" />
              {!collapsed && <span className="flex-1">{it.label}</span>}
              {!collapsed && it.badge > 0 && (
                <span className="grid size-5 place-items-center rounded-full bg-lpu-orange text-[11px] font-bold text-primary-foreground">
                  {it.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-sidebar-border px-3 py-2.5">
        <button
          type="button"
          onClick={() => {
            onNavigate?.();
            signOut();
          }}
          title="Sign Out"
          className={cn(
            "flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-sidebar-foreground/20 px-3 py-2 text-[13px] font-medium text-sidebar-foreground/85 transition hover:border-lpu-orange/60 hover:bg-sidebar-accent/70 hover:text-primary-foreground",
            collapsed && "justify-center px-0",
          )}
        >
          <LogOut className="size-4 shrink-0" />
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );
}

function TopBar({ onMenu, collapsed, onCollapse, user }) {
  const signOut = useSignOut();
  const navigate = useNavigate();
  const { notifications, unreadCount: unread, markRead, markAllRead } = useNotifications();
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-background/90 px-4 backdrop-blur sm:px-6">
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
          <PopoverContent align="end" className="w-80 rounded-2xl p-0 sm:w-96">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <p className="font-bold text-navy-900">Notifications</p>
              {unread > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="cursor-pointer text-xs font-semibold text-brand-blue hover:text-lpu-orange"
                >
                  Mark all read
                </button>
              )}
            </div>
            <div className="max-h-80 overflow-y-auto">
              {notifications.length === 0 ? (
                <p className="border-b border-border px-4 py-6 text-center text-xs text-muted-foreground">
                  No new notifications right now.
                </p>
              ) : (
                notifications.slice(0, 5).map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      if (!n.is_read) markRead(n.id);
                      navigate({ to: "/notifications" });
                    }}
                    className={cn(
                      "block w-full cursor-pointer border-b border-border px-4 py-3 text-left text-sm transition hover:bg-blue-wash/80",
                      !n.is_read && "bg-blue-wash",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-ink">{n.title}</p>
                      {!n.is_read && (
                        <span className="mt-1.5 size-2 shrink-0 rounded-full bg-lpu-orange" />
                      )}
                    </div>
                    {(n.sender_name || n.sender_reg_no || n.sender_email) && (
                      <p className="mt-0.5 text-[11px] font-medium text-brand-blue">
                        {[
                          n.sender_name,
                          n.sender_reg_no ? `Reg: ${n.sender_reg_no}` : "",
                          n.sender_email,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{n.message}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground/80">
                      {formatDateTime(n.created_at, "")}
                    </p>
                  </button>
                ))
              )}
            </div>
            <Link
              to="/notifications"
              className="block px-4 py-3 text-center text-sm font-semibold text-brand-blue hover:text-lpu-orange"
            >
              View all notifications
            </Link>
          </PopoverContent>
        </Popover>
        <DropdownMenu>
          <DropdownMenuTrigger className="flex cursor-pointer items-center gap-2 rounded-xl p-1 pr-2 hover:bg-blue-tint">
            <span className="grid size-9 place-items-center rounded-full bg-lpu-orange text-sm font-bold text-primary-foreground">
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
            <ChevronDown className="hidden size-4 text-muted-foreground sm:block" />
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
            <DropdownMenuItem onSelect={signOut} className="text-destructive">
              <LogOut className="size-4" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
