import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  BarChart3,
  BedDouble,
  Building2,
  CheckCircle2,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  Users,
  Zap,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import {
  OccupancyDonut,
  OverviewHeroBanner,
  OverviewStatGrid,
} from "@/components/dashboard/OverviewPrimitives";
import { RoomDirectorySheet } from "@/components/dashboard/RoomDirectorySheet";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ROLE_META } from "@/config/roles";
import { downloadOccupancyReportCsv } from "@/lib/csv";
import { extractApiError, extractFirstName, summarizeOccupancy } from "@/lib/formatters";
import { useLiveProfile } from "@/lib/useLiveProfile";
import { useNotifications } from "@/lib/useNotifications";
import { cn } from "@/lib/utils";
import { authService } from "@/services/authService";
import { hostelService } from "@/services/hostelService";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Hostel Admin Overview – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: HostelAdminOverviewPage,
});

const ROLE_OPTIONS = Object.entries(ROLE_META).map(([value, meta]) => ({
  value,
  label: meta.label,
}));

function UserRoleRow({ account, isSelf, hostels, busy, compact = false, onUpdate }) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-card",
        compact
          ? "px-3 py-1.5"
          : "flex-col items-stretch gap-2.5 p-3.5 sm:flex-row sm:items-center",
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="truncate text-xs font-bold text-navy-900">{account.name}</p>
          {isSelf && (
            <span className="rounded-full bg-blue-tint px-1.5 py-0.5 text-[10px] font-bold text-brand-blue">
              You
            </span>
          )}
        </div>
        <p className="truncate text-[11px] text-muted-foreground">
          {account.regNo ? `${account.regNo} · ` : ""}
          {account.email}
        </p>
      </div>

      <div
        className={cn("flex items-center gap-2", compact ? "shrink-0" : "flex-wrap sm:flex-nowrap")}
      >
        {!compact && (
          <select
            aria-label={`Hostel for ${account.email}`}
            value={account.hostel ?? ""}
            disabled={busy}
            onChange={(e) => onUpdate(account.id, { role: account.role, hostel: e.target.value })}
            className="rounded-lg border border-input bg-background px-2 py-1 text-xs font-medium text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
          >
            <option value="">No Hostel</option>
            {hostels.map((h) => (
              <option key={h.id} value={h.code}>
                {h.code}
              </option>
            ))}
          </select>
        )}

        <select
          aria-label={`Role for ${account.email}`}
          value={account.role}
          disabled={isSelf || busy}
          title={isSelf ? "You cannot change your own role" : "Change user role"}
          onChange={(e) => onUpdate(account.id, { role: e.target.value })}
          className={cn(
            "rounded-lg border border-input bg-background px-2 py-1 text-xs font-semibold text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring",
            isSelf && "cursor-not-allowed opacity-60",
          )}
        >
          {ROLE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

/** Single-screen Hostel Admin Dashboard with live PostgreSQL stats and role management. */
function HostelAdminOverviewPage() {
  const displayUser = useLiveProfile();
  const { unreadCount } = useNotifications();
  const queryClient = useQueryClient();

  const [usersOpen, setUsersOpen] = useState(false);
  const [roomsOpen, setRoomsOpen] = useState(false);
  const [hostelsOpen, setHostelsOpen] = useState(false);
  const [userSearch, setUserSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [newHostel, setNewHostel] = useState({
    code: "",
    name: "",
    gender_policy: "BOYS",
    address: "",
  });

  const firstName = extractFirstName(displayUser, "Admin");

  const { data: users, isLoading: usersLoading } = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => authService.listUsers(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: hostels } = useQuery({
    queryKey: ["hostels", "active"],
    queryFn: () => hostelService.listHostels({ isActive: true }),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: blocks } = useQuery({
    queryKey: ["blocks", "all"],
    queryFn: () => hostelService.listBlocks(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: rooms, isLoading: roomsLoading } = useQuery({
    queryKey: ["admin-rooms"],
    queryFn: () => hostelService.listRooms({ is_active: true }),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: allocations } = useQuery({
    queryKey: ["admin-allocations"],
    queryFn: () => hostelService.listAllocations(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const roleMutation = useMutation({
    mutationFn: ({ userId, payload }) => authService.updateUserRole(userId, payload),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      queryClient.invalidateQueries({ queryKey: ["chief-warden-wardens"] });
      toast.success(
        `Updated ${updated.name} to ${ROLE_META[updated.role]?.label ?? updated.role}${updated.hostel ? ` (${updated.hostel})` : ""}.`,
      );
    },
    onError: (err) => {
      toast.error(extractApiError(err, "Could not update user role."));
    },
  });

  const createHostelMutation = useMutation({
    mutationFn: (payload) => hostelService.createHostel(payload),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["hostels"] });
      toast.success(`Added hostel ${created.code} (${created.name}).`);
      setNewHostel({ code: "", name: "", gender_policy: "BOYS", address: "" });
    },
    onError: (err) => {
      toast.error(extractApiError(err, "Could not create hostel."));
    },
  });

  const usersList = useMemo(() => (Array.isArray(users) ? users : []), [users]);
  const hostelsList = useMemo(() => (Array.isArray(hostels) ? hostels : []), [hostels]);
  const blocksList = useMemo(() => (Array.isArray(blocks) ? blocks : []), [blocks]);
  const allocationsList = useMemo(
    () => (Array.isArray(allocations) ? allocations : []),
    [allocations],
  );
  const occupancy = useMemo(() => summarizeOccupancy(rooms), [rooms]);

  const previewUsers = useMemo(() => {
    const others = usersList.filter((u) => u.id !== displayUser?.id);
    const ordered = [...others, ...usersList.filter((u) => u.id === displayUser?.id)];
    return ordered.slice(0, 3);
  }, [usersList, displayUser?.id]);

  const filteredUsers = useMemo(() => {
    const term = userSearch.trim().toLowerCase();
    return usersList.filter((u) => {
      if (roleFilter && u.role !== roleFilter) return false;
      if (!term) return true;
      return (
        u.name.toLowerCase().includes(term) ||
        u.email.toLowerCase().includes(term) ||
        (u.regNo ?? "").toLowerCase().includes(term) ||
        (u.hostel ?? "").toLowerCase().includes(term)
      );
    });
  }, [usersList, userSearch, roleFilter]);

  const roleCounts = useMemo(
    () =>
      ROLE_OPTIONS.map((opt) => ({
        ...opt,
        count: usersList.filter((u) => u.role === opt.value).length,
      })),
    [usersList],
  );

  const boysCount = hostelsList.filter((h) => h.gender_policy === "BOYS").length;
  const girlsCount = hostelsList.filter((h) => h.gender_policy === "GIRLS").length;

  const summaryStats = [
    {
      label: "Active Hostels",
      value: hostelsList.length,
      icon: Building2,
      tone: "bg-lpu-orange/15 text-lpu-orange",
    },
    {
      label: "Rooms / Beds",
      value: `${occupancy.totalRooms} / ${occupancy.totalBeds}`,
      icon: BedDouble,
      tone: "bg-blue-tint text-brand-blue",
    },
    {
      label: "Portal Users",
      value: usersList.length,
      icon: Users,
      tone: "bg-violet-50 text-violet-600",
    },
    {
      label: "Active Allocations",
      value: allocationsList.length,
      icon: CheckCircle2,
      tone: "bg-emerald-50 text-emerald-600",
    },
  ];

  const capacityRows = [
    { label: "Blocks Active", value: blocksList.length },
    { label: "Occupied Beds", value: `${occupancy.occupiedBeds} / ${occupancy.totalBeds}` },
    { label: "Gender Split", value: `${boysCount} Boys · ${girlsCount} Girls` },
  ];

  const adminActions = [
    {
      id: "users",
      label: "Manage User Roles",
      icon: Users,
      cardCls: "border-violet-200 bg-violet-50/80",
      iconCls: "text-violet-600",
      onClick: () => setUsersOpen(true),
    },
    {
      id: "rooms",
      label: "Rooms & Beds",
      icon: BedDouble,
      cardCls: "border-brand-blue/20 bg-blue-tint/70",
      iconCls: "text-brand-blue",
      onClick: () => setRoomsOpen(true),
    },
    {
      id: "hostels",
      label: "Hostels & Blocks",
      icon: Building2,
      cardCls: "border-lpu-orange/25 bg-lpu-orange/10",
      iconCls: "text-lpu-orange",
      onClick: () => setHostelsOpen(true),
    },
    {
      id: "export",
      label: "Export System CSV",
      icon: BarChart3,
      cardCls: "border-emerald-200 bg-emerald-50/80",
      iconCls: "text-emerald-600",
      onClick: () => {
        downloadOccupancyReportCsv({
          prefix: "admin-system-report",
          scope: "all",
          rooms: occupancy.rooms,
          allocations: allocationsList,
        });
        toast.success("Downloaded full system occupancy and allocation report.");
      },
    },
  ];

  const handleRoleUpdate = (userId, payload) => {
    roleMutation.mutate({ userId, payload });
  };

  const handleCreateHostel = (e) => {
    e.preventDefault();
    if (!newHostel.code.trim() || !newHostel.name.trim()) {
      toast.error("Hostel code and name are required.");
      return;
    }
    createHostelMutation.mutate({
      ...newHostel,
      code: newHostel.code.trim().toUpperCase(),
      name: newHostel.name.trim(),
      address: newHostel.address.trim(),
    });
  };

  return (
    <DashboardLayout roles={["HOSTEL_ADMIN"]} title="Hostel Admin Overview" hideHeader compact>
      <div className="space-y-2.5">
        <OverviewHeroBanner
          eyebrow="Hostel Administrator"
          greetingPrefix="Welcome,"
          highlight={`${firstName}!`}
          badge="System Admin"
          unreadAlerts={unreadCount}
          subtitle="Manage portal users, assign roles, oversee hostels & rooms and maintain governance policies."
        />

        <OverviewStatGrid stats={summaryStats} />

        {/* Middle Row: Users & Role Management + Infrastructure & Capacity */}
        <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
          <section className="rounded-2xl border border-border/90 bg-card p-3.5 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-2">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <Users className="size-3.5" />
                </span>
                <h2 className="text-sm font-bold text-navy-900">Users &amp; Role Management</h2>
              </div>
              <button
                type="button"
                onClick={() => setUsersOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-brand-blue transition hover:text-lpu-orange"
              >
                <span>Manage All ({usersList.length})</span>
                <ArrowRight className="size-3.5" />
              </button>
            </div>

            {usersLoading ? (
              <div className="flex h-28 items-center justify-center text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
                <span>Loading portal users…</span>
              </div>
            ) : (
              <div className="space-y-1.5">
                {previewUsers.map((account) => (
                  <UserRoleRow
                    key={account.id}
                    account={account}
                    isSelf={account.id === displayUser?.id}
                    hostels={hostelsList}
                    busy={roleMutation.isPending}
                    compact
                    onUpdate={handleRoleUpdate}
                  />
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-border/90 bg-card p-3.5 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-2">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <Building2 className="size-3.5" />
                </span>
                <h2 className="text-sm font-bold text-navy-900">Infrastructure &amp; Capacity</h2>
              </div>
            </div>

            {roomsLoading ? (
              <div className="flex h-24 items-center justify-center text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
                <span>Calculating capacity…</span>
              </div>
            ) : (
              <div className="flex items-center gap-4">
                <OccupancyDonut percentage={occupancy.percentage} />
                <div className="min-w-0 flex-1 space-y-1.5">
                  {capacityRows.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-blue-wash/75 px-3 py-1.5 text-xs"
                    >
                      <span className="truncate font-medium text-muted-foreground">
                        {row.label}
                      </span>
                      <span className="shrink-0 font-bold text-navy-900">{row.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Bottom Row: Role Distribution, Campus Hostels & Admin Actions */}
        <div className="grid gap-3 lg:grid-cols-[1fr_1.05fr_1.25fr]">
          <section className="rounded-2xl border border-border/90 bg-card p-3.5 shadow-sm">
            <div className="flex items-center gap-2 pb-2">
              <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                <ShieldCheck className="size-3.5" />
              </span>
              <h2 className="text-sm font-bold text-navy-900">Role Distribution</h2>
            </div>

            <div className="space-y-1.5 text-xs">
              {roleCounts.map((item) => {
                const pct =
                  usersList.length > 0 ? Math.round((item.count / usersList.length) * 100) : 0;
                return (
                  <div key={item.value} className="space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-muted-foreground">{item.label}</span>
                      <span className="font-bold text-navy-900">{item.count}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-blue-tint">
                      <div
                        className="h-full rounded-full bg-lpu-orange transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-border/90 bg-card p-3.5 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-2">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <Building2 className="size-3.5" />
                </span>
                <h2 className="text-sm font-bold text-navy-900">Campus Hostels</h2>
              </div>
              <button
                type="button"
                onClick={() => setHostelsOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-brand-blue transition hover:text-lpu-orange"
              >
                <span>View / Add</span>
                <ArrowRight className="size-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {hostelsList.slice(0, 6).map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => setHostelsOpen(true)}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition hover:-translate-y-0.5",
                    h.gender_policy === "GIRLS"
                      ? "border-violet-200 bg-violet-50/80 text-navy-900"
                      : "border-brand-blue/20 bg-blue-tint/70 text-navy-900",
                  )}
                >
                  <span>{h.code}</span>
                  <span className="text-[10px] font-semibold text-muted-foreground">
                    {h.gender_policy}
                  </span>
                </button>
              ))}
              {hostelsList.length > 6 && (
                <button
                  type="button"
                  onClick={() => setHostelsOpen(true)}
                  className="inline-flex cursor-pointer items-center rounded-lg border border-dashed border-border px-2.5 py-1.5 text-xs font-semibold text-brand-blue hover:border-lpu-orange hover:text-lpu-orange"
                >
                  +{hostelsList.length - 6} more
                </button>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-border/90 bg-card p-3.5 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-2">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <Zap className="size-3.5" />
                </span>
                <h2 className="text-sm font-bold text-navy-900">Quick Actions</h2>
              </div>
              <Link
                to="/policies"
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-blue transition hover:text-lpu-orange"
              >
                <span>Policies</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {adminActions.map((action) => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.id}
                    type="button"
                    onClick={action.onClick}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition hover:-translate-y-0.5 hover:shadow-xs",
                      action.cardCls,
                    )}
                  >
                    <Icon className={cn("size-4 shrink-0", action.iconCls)} />
                    <span className="text-[11px] font-bold leading-tight text-navy-900">
                      {action.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      {/* Full User & Role Management Sheet */}
      <Sheet open={usersOpen} onOpenChange={setUsersOpen}>
        <SheetContent side="right" className="flex w-full flex-col sm:max-w-xl">
          <SheetHeader>
            <SheetTitle className="text-navy-900">Portal Users &amp; Role Management</SheetTitle>
            <SheetDescription>
              Change any user&apos;s portal role or assigned hostel directly in PostgreSQL.
            </SheetDescription>
          </SheetHeader>

          <div className="mt-4 grid gap-3 sm:grid-cols-[1.4fr_1fr]">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search name, email, reg no, hostel…"
                className="w-full rounded-xl border border-input bg-background py-2 pr-3 pl-9 text-sm focus:outline-hidden focus:ring-2 focus:ring-ring"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="rounded-xl border border-input bg-background px-3 py-2 text-sm text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
            >
              <option value="">All Roles</option>
              {ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-4 flex-1 space-y-2.5 overflow-y-auto pr-1">
            {filteredUsers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-blue-wash/60 px-4 py-10 text-center text-sm text-muted-foreground">
                No portal users match your search.
              </div>
            ) : (
              filteredUsers.map((account) => (
                <UserRoleRow
                  key={account.id}
                  account={account}
                  isSelf={account.id === displayUser?.id}
                  hostels={hostelsList}
                  busy={roleMutation.isPending}
                  onUpdate={handleRoleUpdate}
                />
              ))
            )}
          </div>
        </SheetContent>
      </Sheet>

      <RoomDirectorySheet
        open={roomsOpen}
        onOpenChange={setRoomsOpen}
        hostels={hostelsList}
        title="Rooms & Bed Occupancy"
        description="Inspect live room inventory and capacity across every seeded and created hostel."
      />

      {/* Hostels & Blocks Manager Sheet */}
      <Sheet open={hostelsOpen} onOpenChange={setHostelsOpen}>
        <SheetContent side="right" className="flex w-full flex-col sm:max-w-lg">
          <SheetHeader>
            <SheetTitle className="text-navy-900">Hostels &amp; Blocks</SheetTitle>
            <SheetDescription>
              View active campus hostels ({hostelsList.length}) and {blocksList.length} blocks, or
              add a new hostel to PostgreSQL.
            </SheetDescription>
          </SheetHeader>

          <form
            onSubmit={handleCreateHostel}
            className="mt-4 space-y-2.5 rounded-xl border border-border bg-blue-wash/60 p-3.5"
          >
            <p className="text-xs font-bold text-navy-900">Add New Hostel</p>
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                value={newHostel.code}
                onChange={(e) => setNewHostel((s) => ({ ...s, code: e.target.value }))}
                placeholder="Code (e.g. BH-7)"
                className="rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
              />
              <input
                value={newHostel.name}
                onChange={(e) => setNewHostel((s) => ({ ...s, name: e.target.value }))}
                placeholder="Hostel Name"
                className="rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring sm:col-span-2"
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-[110px_1fr_auto]">
              <select
                value={newHostel.gender_policy}
                onChange={(e) => setNewHostel((s) => ({ ...s, gender_policy: e.target.value }))}
                className="rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
              >
                <option value="BOYS">Boys</option>
                <option value="GIRLS">Girls</option>
                <option value="COED">Co-ed</option>
              </select>
              <input
                value={newHostel.address}
                onChange={(e) => setNewHostel((s) => ({ ...s, address: e.target.value }))}
                placeholder="Campus location / zone"
                className="rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
              />
              <button
                type="submit"
                disabled={createHostelMutation.isPending}
                className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg bg-lpu-orange px-3 py-1.5 text-xs font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-60"
              >
                <Plus className="size-3.5" />
                <span>Add</span>
              </button>
            </div>
          </form>

          <div className="mt-4 flex-1 space-y-2 overflow-y-auto pr-1">
            {hostelsList.map((h) => (
              <div
                key={h.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-border/90 bg-card px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-bold text-navy-900">
                    {h.code} · {h.name}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {h.address || "LPU Campus"}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-blue-tint px-2.5 py-0.5 text-[10px] font-bold text-brand-blue">
                  {h.gender_policy}
                </span>
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </DashboardLayout>
  );
}
