import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BarChart3,
  BedDouble,
  Building2,
  ClipboardCheck,
  Loader2,
  Repeat,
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
import { downloadOccupancyReportCsv } from "@/lib/csv";
import {
  extractFirstName,
  formatDateTime,
  formatRoomType,
  summarizeOccupancy,
} from "@/lib/formatters";
import { useLiveProfile } from "@/lib/useLiveProfile";
import { useNotifications } from "@/lib/useNotifications";
import { cn } from "@/lib/utils";
import { authService } from "@/services/authService";
import { exchangeService } from "@/services/exchangeService";
import { hostelService } from "@/services/hostelService";

export const Route = createFileRoute("/chief-warden")({
  head: () => ({
    meta: [
      { title: "Chief Warden Overview – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ChiefWardenOverviewPage,
});

function groupOccupancyByHostel(rooms) {
  const buckets = new Map();
  for (const r of rooms) {
    const key = r.hostel_code;
    const entry = buckets.get(key) ?? {
      code: key,
      name: r.hostel_name,
      occupied: 0,
      capacity: 0,
    };
    entry.occupied += r.occupied_beds || 0;
    entry.capacity += r.capacity || 0;
    buckets.set(key, entry);
  }
  return Array.from(buckets.values())
    .sort((a, b) => b.occupied - a.occupied || b.capacity - a.capacity)
    .slice(0, 3);
}

/** Single-screen Chief Warden Dashboard with live cross-hostel PostgreSQL occupancy & wardens. */
function ChiefWardenOverviewPage() {
  const displayUser = useLiveProfile();
  const { unreadCount } = useNotifications();
  const navigate = useNavigate();

  const [roomsOpen, setRoomsOpen] = useState(false);
  const [wardensOpen, setWardensOpen] = useState(false);
  const [auditSearch, setAuditSearch] = useState("");

  const firstName = extractFirstName(displayUser, "Chief Warden");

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
    queryKey: ["chief-warden-rooms"],
    queryFn: () => hostelService.listRooms({ is_active: true }),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: allocations } = useQuery({
    queryKey: ["chief-warden-allocations"],
    queryFn: () => hostelService.listAllocations(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: wardens } = useQuery({
    queryKey: ["chief-warden-wardens"],
    queryFn: () => authService.listUsers({ role: "WARDEN" }),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: chiefProposals } = useQuery({
    queryKey: ["chief-proposals", displayUser?.id],
    queryFn: () => exchangeService.listProposals(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const hostelsList = useMemo(() => (Array.isArray(hostels) ? hostels : []), [hostels]);
  const blocksList = useMemo(() => (Array.isArray(blocks) ? blocks : []), [blocks]);
  const allocationsList = useMemo(
    () => (Array.isArray(allocations) ? allocations : []),
    [allocations],
  );
  const wardensList = useMemo(() => (Array.isArray(wardens) ? wardens : []), [wardens]);
  const proposalsList = useMemo(
    () => (Array.isArray(chiefProposals) ? chiefProposals : []),
    [chiefProposals],
  );
  const pendingChiefQueue = useMemo(
    () => proposalsList.filter((p) => p.status === "PENDING_CHIEF_WARDEN_APPROVAL"),
    [proposalsList],
  );
  const crossHostelProposals = useMemo(
    () =>
      proposalsList.filter(
        (p) => p.is_cross_hostel || p.status === "PENDING_CHIEF_WARDEN_APPROVAL",
      ),
    [proposalsList],
  );

  const occupancy = useMemo(() => summarizeOccupancy(rooms), [rooms]);
  const topHostels = useMemo(() => groupOccupancyByHostel(occupancy.rooms), [occupancy.rooms]);

  const filteredAllocations = useMemo(() => {
    const term = auditSearch.trim().toLowerCase();
    if (!term) return allocationsList;
    return allocationsList.filter(
      (a) =>
        a.student_name.toLowerCase().includes(term) ||
        (a.student_reg_no ?? "").toLowerCase().includes(term) ||
        a.hostel_code.toLowerCase().includes(term) ||
        a.room_number.toLowerCase().includes(term),
    );
  }, [allocationsList, auditSearch]);

  const summaryStats = [
    {
      label: "Active Hostels",
      value: hostelsList.length,
      icon: Building2,
      tone: "bg-lpu-orange/15 text-lpu-orange",
    },
    {
      label: "Cross-Hostel Queue",
      value: pendingChiefQueue.length,
      icon: Repeat,
      tone: "bg-blue-tint text-brand-blue",
    },
    {
      label: "Occupied Beds",
      value: `${occupancy.occupiedBeds} / ${occupancy.totalBeds}`,
      icon: BedDouble,
      tone: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Active Wardens",
      value: wardensList.length,
      icon: ShieldCheck,
      tone: "bg-violet-50 text-violet-600",
    },
  ];

  const governanceRows = [
    { label: "Gender Rule", value: "Strict Boys / Girls" },
    { label: "Blocks Monitored", value: `${blocksList.length} blocks` },
    { label: "Active Allocations", value: `${allocationsList.length} students` },
  ];

  const quickActions = [
    {
      id: "escalations",
      label: "Cross-Hostel Queue",
      icon: ClipboardCheck,
      cardCls: "border-lpu-orange/25 bg-lpu-orange/10",
      iconCls: "text-lpu-orange",
      onClick: () => navigate({ to: "/approvals" }),
    },
    {
      id: "campus-rooms",
      label: "Browse Rooms",
      icon: BedDouble,
      cardCls: "border-brand-blue/20 bg-blue-tint/70",
      iconCls: "text-brand-blue",
      onClick: () => setRoomsOpen(true),
    },
    {
      id: "warden-audit",
      label: "Wardens & Students",
      icon: Users,
      cardCls: "border-violet-200 bg-violet-50/80",
      iconCls: "text-violet-600",
      onClick: () => setWardensOpen(true),
    },
    {
      id: "campus-report",
      label: "Export Campus CSV",
      icon: BarChart3,
      cardCls: "border-emerald-200 bg-emerald-50/80",
      iconCls: "text-emerald-600",
      onClick: () => {
        downloadOccupancyReportCsv({
          prefix: "campus-occupancy",
          scope: "all-hostels",
          rooms: occupancy.rooms,
          allocations: allocationsList,
        });
        toast.success("Downloaded campus-wide occupancy and allocation report.");
      },
    },
  ];

  return (
    <DashboardLayout roles={["CHIEF_WARDEN"]} title="Chief Warden Overview" hideHeader compact>
      <div className="space-y-2.5">
        <OverviewHeroBanner
          eyebrow="Chief Warden Dashboard"
          greetingPrefix="Welcome,"
          highlight={`${firstName}!`}
          badge="Campus Oversight"
          unreadAlerts={unreadCount}
          subtitle="Oversee cross-hostel exchange governance, campus occupancy and warden coordination."
        />

        <OverviewStatGrid stats={summaryStats} />

        {/* Middle Row: Cross-Hostel Queue & Campus Occupancy */}
        <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
          <section className="rounded-2xl border border-border/90 bg-card p-3.5 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-2">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <Repeat className="size-3.5" />
                </span>
                <h2 className="text-sm font-bold text-navy-900">Cross-Hostel Approval Queue</h2>
              </div>
              <Link
                to="/approvals"
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-blue transition hover:text-lpu-orange"
              >
                <span>View All</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </div>

            <div className="hidden grid-cols-5 gap-2 border-b border-border/70 pb-1.5 text-[11px] font-bold text-muted-foreground sm:grid">
              <span>Proposal</span>
              <span>Hostel Route</span>
              <span>Type</span>
              <span>Status</span>
              <span className="text-right">Updated</span>
            </div>

            {crossHostelProposals.length > 0 ? (
              <div className="mt-1.5 space-y-1">
                {crossHostelProposals.slice(0, 3).map((p) => {
                  const first = p.participants?.[0];
                  return (
                    <Link
                      key={p.id}
                      to="/approvals"
                      className="grid grid-cols-2 items-center gap-2 rounded-lg border border-border/75 bg-blue-wash/55 px-2.5 py-1.5 text-[11px] transition hover:border-lpu-orange sm:grid-cols-5"
                    >
                      <span className="font-extrabold text-navy-900">{p.proposal_code}</span>
                      <span className="truncate text-muted-foreground">
                        {first?.from_room_detail?.hostel_code} →{" "}
                        {first?.to_room_detail?.hostel_code}
                      </span>
                      <span className="hidden font-semibold text-navy-900 sm:inline">
                        {p.cycle_length}-Party
                      </span>
                      <span className="truncate font-bold text-lpu-orange">
                        {p.status.replaceAll("_", " ")}
                      </span>
                      <span className="hidden text-right text-muted-foreground sm:inline">
                        {formatDateTime(p.created_at)}
                      </span>
                    </Link>
                  );
                })}
              </div>
            ) : (
              <div className="mt-2 flex flex-col items-center justify-between gap-2 rounded-xl border border-dashed border-border bg-blue-wash/50 px-4 py-3 text-center sm:flex-row sm:text-left">
                <div>
                  <p className="text-xs font-bold text-navy-900">
                    No cross-hostel escalations awaiting Chief Warden review
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Accepted cross-hostel swaps and Warden escalations appear here for final
                    approval.
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRoomsOpen(true)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-lpu-orange px-3 py-1.5 text-[11px] font-semibold text-primary-foreground shadow-xs transition hover:brightness-110"
                  >
                    <BedDouble className="size-3" />
                    <span>Hostels</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setWardensOpen(true)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-[11px] font-semibold text-navy-900 transition hover:border-lpu-orange hover:text-lpu-orange"
                  >
                    <ShieldCheck className="size-3 text-lpu-orange" />
                    <span>Wardens ({wardensList.length})</span>
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-border/90 bg-card p-3.5 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-2">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <Building2 className="size-3.5" />
                </span>
                <h2 className="text-sm font-bold text-navy-900">Campus Occupancy</h2>
              </div>
              <span className="text-[11px] font-semibold text-muted-foreground">
                {occupancy.totalRooms} rooms
              </span>
            </div>

            {roomsLoading ? (
              <div className="flex h-24 items-center justify-center text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
                <span>Calculating campus occupancy…</span>
              </div>
            ) : (
              <div className="flex items-center gap-4">
                <OccupancyDonut percentage={occupancy.percentage} />
                <div className="min-w-0 flex-1 space-y-1.5">
                  {topHostels.map((h) => {
                    const pct = h.capacity > 0 ? Math.round((h.occupied / h.capacity) * 100) : 0;
                    return (
                      <div key={h.code} className="space-y-0.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-navy-900">{h.code}</span>
                          <span className="text-[11px] text-muted-foreground">
                            {h.occupied}/{h.capacity} beds
                          </span>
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
              </div>
            )}
          </section>
        </div>

        {/* Bottom Row: Warden Roster, Governance & Quick Actions */}
        <div className="grid gap-3 lg:grid-cols-[1.05fr_1.05fr_1.2fr]">
          <section className="rounded-2xl border border-border/90 bg-card p-3.5 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-2">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <ShieldCheck className="size-3.5" />
                </span>
                <h2 className="text-sm font-bold text-navy-900">Warden Roster</h2>
              </div>
              <button
                type="button"
                onClick={() => setWardensOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-brand-blue transition hover:text-lpu-orange"
              >
                <span>All</span>
                <ArrowRight className="size-3.5" />
              </button>
            </div>

            {wardensList.length === 0 ? (
              <p className="py-5 text-center text-xs text-muted-foreground">
                No active wardens found.
              </p>
            ) : (
              <ul className="divide-y divide-border/70 border-t border-border/70">
                {wardensList.slice(0, 3).map((w) => (
                  <li key={w.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-navy-900">{w.name}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{w.email}</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-lpu-orange/15 px-2.5 py-0.5 text-[11px] font-bold text-lpu-orange">
                      {w.hostel || "Unassigned"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-border/90 bg-card p-3.5 shadow-sm">
            <div className="flex items-center gap-2 pb-2">
              <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                <Building2 className="size-3.5" />
              </span>
              <h2 className="text-sm font-bold text-navy-900">Governance Guardrails</h2>
            </div>

            <div className="space-y-1.5">
              {governanceRows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-blue-wash/75 px-3 py-1.5 text-xs"
                >
                  <span className="font-medium text-muted-foreground">{row.label}</span>
                  <span className="font-bold text-navy-900">{row.value}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-border/90 bg-card p-3.5 shadow-sm">
            <div className="flex items-center gap-2 pb-2">
              <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                <Zap className="size-3.5" />
              </span>
              <h2 className="text-sm font-bold text-navy-900">Quick Actions</h2>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {quickActions.map((action) => {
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

      <RoomDirectorySheet
        open={roomsOpen}
        onOpenChange={setRoomsOpen}
        hostels={hostelsList}
        title="Campus Rooms & Occupancy"
        description="Inspect live bed capacity across all hostels and blocks in PostgreSQL."
      />

      {/* Wardens & Campus Allocations Drawer */}
      <Sheet open={wardensOpen} onOpenChange={setWardensOpen}>
        <SheetContent side="right" className="flex w-full flex-col sm:max-w-lg">
          <SheetHeader>
            <SheetTitle className="text-navy-900">Wardens &amp; Active Allocations</SheetTitle>
            <SheetDescription>
              Live directory of hostel wardens ({wardensList.length}) and allocated students (
              {allocationsList.length}).
            </SheetDescription>
          </SheetHeader>

          <div className="mt-4 space-y-2">
            <p className="text-xs font-bold text-navy-900">Assigned Hostel Wardens</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {wardensList.map((w) => (
                <div
                  key={w.id}
                  className="rounded-xl border border-border/90 bg-blue-wash/60 px-3 py-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-bold text-navy-900">{w.name}</span>
                    <span className="rounded-full bg-lpu-orange/15 px-2 py-0.5 text-[10px] font-bold text-lpu-orange">
                      {w.hostel || "—"}
                    </span>
                  </div>
                  <p className="truncate text-[11px] text-muted-foreground">{w.email}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="relative mt-4">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Search student allocations by name, reg no, hostel…"
              className="w-full rounded-xl border border-input bg-background py-2 pr-3 pl-9 text-sm focus:outline-hidden focus:ring-2 focus:ring-ring"
            />
          </div>

          <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1">
            {filteredAllocations.map((alloc) => (
              <div
                key={alloc.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-border/90 bg-card px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-bold text-navy-900">
                    {alloc.student_name}{" "}
                    {alloc.student_reg_no && (
                      <span className="font-normal text-muted-foreground">
                        ({alloc.student_reg_no})
                      </span>
                    )}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {alloc.block_name} · {formatRoomType(alloc.room_type)}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-blue-tint px-2.5 py-0.5 text-[11px] font-bold text-brand-blue">
                  {alloc.hostel_code} · {alloc.room_number}
                </span>
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </DashboardLayout>
  );
}
