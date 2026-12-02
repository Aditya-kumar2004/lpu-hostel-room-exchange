import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BarChart3,
  BedDouble,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Loader2,
  Repeat,
  Search,
  Users,
  XCircle,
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
import { cn } from "@/lib/utils";
import { exchangeService } from "@/services/exchangeService";
import { hostelService } from "@/services/hostelService";

export const Route = createFileRoute("/warden")({
  head: () => ({
    meta: [
      { title: "Warden Overview – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WardenOverviewPage,
});

/** Single-screen Warden Dashboard backed by live PostgreSQL rooms, hostels, and allocations. */
function WardenOverviewPage() {
  const displayUser = useLiveProfile();
  const navigate = useNavigate();

  const [roomsOpen, setRoomsOpen] = useState(false);
  const [studentsOpen, setStudentsOpen] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");

  const assignedHostelCode = displayUser?.hostel ?? "";
  const firstName = extractFirstName(displayUser, "Warden");

  const { data: hostels } = useQuery({
    queryKey: ["hostels", "active"],
    queryFn: () => hostelService.listHostels({ isActive: true }),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: rooms, isLoading: roomsLoading } = useQuery({
    queryKey: ["warden-rooms", assignedHostelCode || "ALL"],
    queryFn: () =>
      hostelService.listRooms(
        assignedHostelCode
          ? { hostel_code: assignedHostelCode, is_active: true }
          : { is_active: true },
      ),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const assignedHostel = Array.isArray(hostels)
    ? hostels.find((h) => h.code === assignedHostelCode)
    : null;

  const { data: allocations, isLoading: allocLoading } = useQuery({
    queryKey: ["warden-allocations", assignedHostel?.id ?? assignedHostelCode ?? "ALL"],
    queryFn: () =>
      hostelService.listAllocations(assignedHostel?.id ? { hostel: assignedHostel.id } : {}),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: requests } = useQuery({
    queryKey: ["warden-requests", displayUser?.id],
    queryFn: () => exchangeService.listRequests(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: proposals } = useQuery({
    queryKey: ["warden-proposals", displayUser?.id],
    queryFn: () => exchangeService.listProposals(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: approvals } = useQuery({
    queryKey: ["exchange-approval-records", displayUser?.id],
    queryFn: () => exchangeService.listApprovalRecords(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: analytics } = useQuery({
    queryKey: ["exchange-analytics", displayUser?.id],
    queryFn: () => exchangeService.getAnalytics(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const scopedAllocations = useMemo(() => {
    if (!Array.isArray(allocations)) return [];
    if (!assignedHostelCode) return allocations;
    return allocations.filter((a) => a.hostel_code === assignedHostelCode);
  }, [allocations, assignedHostelCode]);

  const occupancy = useMemo(() => summarizeOccupancy(rooms), [rooms]);

  const filteredStudents = useMemo(() => {
    const term = studentSearch.trim().toLowerCase();
    if (!term) return scopedAllocations;
    return scopedAllocations.filter(
      (s) =>
        s.student_name.toLowerCase().includes(term) ||
        (s.student_reg_no ?? "").toLowerCase().includes(term) ||
        s.student_email.toLowerCase().includes(term) ||
        s.room_number.toLowerCase().includes(term),
    );
  }, [scopedAllocations, studentSearch]);

  const requestsList = useMemo(() => (Array.isArray(requests) ? requests : []), [requests]);
  const proposalsList = useMemo(() => (Array.isArray(proposals) ? proposals : []), [proposals]);
  const approvalsList = useMemo(() => (Array.isArray(approvals) ? approvals : []), [approvals]);

  const pendingProposalReviewCount = proposalsList.filter(
    (p) => p.status === "PENDING_WARDEN_APPROVAL" && !p.is_cross_hostel,
  ).length;
  const openVacantReviewCount = requestsList.filter(
    (r) =>
      r.status === "OPEN" &&
      r.desired_room_detail?.has_vacant_bed &&
      (!assignedHostelCode || r.current_room_detail?.hostel_code === assignedHostelCode),
  ).length;
  const pendingReviewCount = pendingProposalReviewCount + openVacantReviewCount;
  const approvedCount = approvalsList.filter((a) => a.decision === "APPROVED").length;
  const rejectedCount = approvalsList.filter((a) => a.decision === "REJECTED").length;
  const totalDistCount = pendingReviewCount + approvedCount + rejectedCount;
  const pctOf = (cnt) => (totalDistCount > 0 ? Math.round((cnt / totalDistCount) * 100) : 0);

  const summaryStats = [
    {
      label: "Total Requests",
      value: requestsList.length,
      icon: Repeat,
      tone: "bg-lpu-orange/15 text-lpu-orange",
    },
    {
      label: "Pending Review",
      value: pendingReviewCount,
      icon: Clock,
      tone: "bg-blue-tint text-brand-blue",
    },
    {
      label: "Approved",
      value: approvedCount,
      icon: CheckCircle2,
      tone: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Declined",
      value: rejectedCount,
      icon: XCircle,
      tone: "bg-rose-50 text-rose-500",
    },
  ];

  const occupancyRows = [
    {
      label: "Total Rooms",
      value: occupancy.totalRooms,
      iconCls: "text-lpu-orange",
    },
    {
      label: "Occupied Beds",
      value: `${occupancy.occupiedBeds} / ${occupancy.totalBeds}`,
      iconCls: "text-emerald-600",
    },
    {
      label: "Vacant Beds",
      value: occupancy.vacantBeds,
      iconCls: "text-muted-foreground",
    },
  ];

  const statusLegend = [
    {
      label: "Pending Review",
      dotCls: "bg-lpu-orange",
      value: `${pendingReviewCount} (${pctOf(pendingReviewCount)}%)`,
    },
    {
      label: "Approved",
      dotCls: "bg-emerald-600",
      value: `${approvedCount} (${pctOf(approvedCount)}%)`,
    },
    {
      label: "Declined",
      dotCls: "bg-rose-500",
      value: `${rejectedCount} (${pctOf(rejectedCount)}%)`,
    },
  ];

  const quickActions = [
    {
      id: "review",
      label: "Approval Queue",
      icon: ClipboardCheck,
      cardCls: "border-lpu-orange/25 bg-lpu-orange/10",
      iconCls: "text-lpu-orange",
      onClick: () => navigate({ to: "/approvals" }),
    },
    {
      id: "rooms",
      label: "Manage Rooms",
      icon: BedDouble,
      cardCls: "border-brand-blue/20 bg-blue-tint/70",
      iconCls: "text-brand-blue",
      onClick: () => setRoomsOpen(true),
    },
    {
      id: "students",
      label: "View Students",
      icon: Users,
      cardCls: "border-violet-200 bg-violet-50/80",
      iconCls: "text-violet-600",
      onClick: () => setStudentsOpen(true),
    },
    {
      id: "report",
      label: "Generate Report",
      icon: BarChart3,
      cardCls: "border-emerald-200 bg-emerald-50/80",
      iconCls: "text-emerald-600",
      onClick: () => {
        downloadOccupancyReportCsv({
          prefix: "warden-occupancy",
          scope: assignedHostelCode || "all",
          rooms: occupancy.rooms,
          allocations: scopedAllocations,
        });
        toast.success(
          `Downloaded occupancy & allocation report for ${assignedHostelCode || "all hostels"}.`,
        );
      },
    },
  ];

  const dailyTrend = Array.isArray(analytics?.daily_trend) ? analytics.daily_trend : [];
  const maxTrendValue = Math.max(
    1,
    ...dailyTrend.map((d) => Math.max(d.requests || 0, d.transfers || 0)),
  );
  const totalTrendRequests = dailyTrend.reduce((sum, d) => sum + (d.requests || 0), 0);

  return (
    <DashboardLayout roles={["WARDEN"]} title="Warden Overview" hideHeader compact>
      <div className="space-y-2.5">
        <OverviewHeroBanner
          eyebrow="Warden Dashboard"
          greetingPrefix="Welcome,"
          highlight={`${firstName}!`}
          badge={assignedHostelCode || "All Hostels"}
          subtitle="Manage room exchange requests, approvals and hostel occupancy for your allocated hostel."
        />

        <OverviewStatGrid stats={summaryStats} />

        {/* Middle Row: Recent Exchange Requests & Live Hostel Occupancy */}
        <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
          {/* Left: Recent Exchange Requests */}
          <section className="rounded-2xl border border-border/90 bg-card p-3.5 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-2">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <Repeat className="size-3.5" />
                </span>
                <h2 className="text-sm font-bold text-navy-900">Recent Exchange Requests</h2>
              </div>
              <Link
                to="/approvals"
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-blue transition hover:text-lpu-orange"
              >
                <span>View All</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </div>

            <div className="hidden grid-cols-6 gap-2 border-b border-border/70 pb-1.5 text-[11px] font-bold text-muted-foreground sm:grid">
              <span>Proposal</span>
              <span>Participants</span>
              <span>Type</span>
              <span>Rooms</span>
              <span>Status</span>
              <span className="text-right">Submitted</span>
            </div>

            {proposalsList.length > 0 ? (
              <div className="mt-1.5 space-y-1">
                {proposalsList.slice(0, 3).map((p) => {
                  const firstPart = p.participants?.[0];
                  return (
                    <Link
                      key={p.id}
                      to="/approvals"
                      className="grid grid-cols-2 items-center gap-2 rounded-lg border border-border/75 bg-blue-wash/55 px-2.5 py-1.5 text-[11px] transition hover:border-lpu-orange sm:grid-cols-6"
                    >
                      <span className="font-extrabold text-navy-900">{p.proposal_code}</span>
                      <span className="truncate text-muted-foreground">
                        {firstPart?.student_name ?? "—"} ({p.cycle_length})
                      </span>
                      <span className="hidden font-semibold text-navy-900 sm:inline">
                        {p.cycle_length}-Party
                      </span>
                      <span className="hidden truncate text-muted-foreground sm:inline">
                        {firstPart?.from_room_detail?.room_number} →{" "}
                        {firstPart?.to_room_detail?.room_number}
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
                {requestsList.length > proposalsList.length && (
                  <Link
                    to="/approvals"
                    className="block rounded-lg border border-border/70 bg-card px-2.5 py-1 text-center text-[11px] font-semibold text-brand-blue hover:border-lpu-orange"
                  >
                    View all {requestsList.length} student requests &amp; match status →
                  </Link>
                )}
              </div>
            ) : requestsList.length > 0 ? (
              <div className="mt-1.5 space-y-1">
                {requestsList.slice(0, 3).map((req) => (
                  <Link
                    key={req.id}
                    to="/approvals"
                    className="grid grid-cols-2 items-center gap-2 rounded-lg border border-border/75 bg-blue-wash/55 px-2.5 py-1.5 text-[11px] transition hover:border-lpu-orange sm:grid-cols-6"
                  >
                    <span className="font-extrabold text-navy-900">{req.request_code}</span>
                    <span className="truncate text-muted-foreground">{req.student_name}</span>
                    <span className="hidden font-semibold text-navy-900 sm:inline">
                      {req.allow_cross_hostel ? "Cross-Hostel" : "Same-Hostel"}
                    </span>
                    <span className="hidden truncate text-muted-foreground sm:inline">
                      {req.current_room_detail?.room_number} →{" "}
                      {req.desired_room_detail?.room_number ??
                        req.preferred_hostel_detail?.code ??
                        "Open"}
                    </span>
                    <span className="truncate font-bold text-lpu-orange">
                      {req.status.replaceAll("_", " ")}
                    </span>
                    <span className="hidden text-right text-muted-foreground sm:inline">
                      {formatDateTime(req.created_at)}
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="mt-2 flex flex-col items-center justify-between gap-2 rounded-xl border border-dashed border-border bg-blue-wash/50 px-4 py-3 text-center sm:flex-row sm:text-left">
                <div>
                  <p className="text-xs font-bold text-navy-900">
                    No pending exchange approvals in {assignedHostelCode || "hostels"} yet
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Proposals appear here automatically once all participants accept a match.
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRoomsOpen(true)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-lpu-orange px-3 py-1.5 text-[11px] font-semibold text-primary-foreground shadow-xs transition hover:brightness-110"
                  >
                    <BedDouble className="size-3" />
                    <span>Rooms</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudentsOpen(true)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-[11px] font-semibold text-navy-900 transition hover:border-lpu-orange hover:text-lpu-orange"
                  >
                    <Users className="size-3 text-lpu-orange" />
                    <span>Students ({scopedAllocations.length})</span>
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Right: Live Hostel Occupancy */}
          <section className="rounded-2xl border border-border/90 bg-card p-3.5 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-2">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <BedDouble className="size-3.5" />
                </span>
                <h2 className="text-sm font-bold text-navy-900">
                  Hostel Occupancy ({assignedHostelCode || "All"})
                </h2>
              </div>
              <div className="flex items-center gap-2">
                {assignedHostel?.name && (
                  <span className="hidden text-[11px] font-medium text-muted-foreground xl:inline">
                    {assignedHostel.name}
                  </span>
                )}
                <Link
                  to="/occupancy"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-blue transition hover:text-lpu-orange"
                >
                  <span>Details</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </div>
            </div>

            {roomsLoading ? (
              <div className="flex h-24 items-center justify-center text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
                <span>Calculating occupancy…</span>
              </div>
            ) : (
              <div className="flex items-center gap-4">
                <OccupancyDonut percentage={occupancy.percentage} />
                <div className="min-w-0 flex-1 space-y-1.5">
                  {occupancyRows.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-blue-wash/75 px-3 py-1.5 text-xs"
                    >
                      <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
                        <BedDouble className={cn("size-3.5 shrink-0", row.iconCls)} />
                        <span className="truncate">{row.label}</span>
                      </span>
                      <span className="font-bold text-navy-900">{row.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Bottom Row: Request Trend, Request Status Distribution & Quick Actions */}
        <div className="grid gap-3 lg:grid-cols-[1.05fr_1.1fr_1.15fr]">
          {/* Request Trend (Live 7-Day PostgreSQL Aggregates) */}
          <section className="rounded-2xl border border-border/90 bg-card p-3.5 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-2">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <BarChart3 className="size-3.5" />
                </span>
                <h2 className="text-sm font-bold text-navy-900">7-Day Request Trend</h2>
              </div>
              <Link
                to="/analytics"
                className="text-[11px] font-semibold text-brand-blue transition hover:text-lpu-orange"
              >
                {totalTrendRequests} reqs · Full Stats →
              </Link>
            </div>

            <div className="relative flex h-24 items-end gap-1.5 border-b border-border/70 pt-3 pb-1">
              <div className="pointer-events-none absolute inset-x-0 top-3 bottom-5 flex flex-col justify-between">
                {[0, 1, 2].map((line) => (
                  <div key={line} className="border-t border-dashed border-border/70" />
                ))}
              </div>
              {(dailyTrend.length > 0
                ? dailyTrend
                : [
                    { date: "d1", label: "—", requests: 0, transfers: 0 },
                    { date: "d2", label: "—", requests: 0, transfers: 0 },
                    { date: "d3", label: "—", requests: 0, transfers: 0 },
                    { date: "d4", label: "—", requests: 0, transfers: 0 },
                    { date: "d5", label: "—", requests: 0, transfers: 0 },
                    { date: "d6", label: "—", requests: 0, transfers: 0 },
                    { date: "d7", label: "—", requests: 0, transfers: 0 },
                  ]
              ).map((day) => {
                const reqPct =
                  day.requests > 0
                    ? Math.max(18, Math.round((day.requests / maxTrendValue) * 100))
                    : 8;
                const trPct =
                  day.transfers > 0
                    ? Math.max(18, Math.round((day.transfers / maxTrendValue) * 100))
                    : 8;
                return (
                  <div
                    key={day.date}
                    title={`${day.label}: ${day.requests} request(s), ${day.transfers} transfer(s)`}
                    className="relative z-10 flex flex-1 flex-col items-center gap-1"
                  >
                    <div className="flex h-14 w-full max-w-7 items-end justify-center gap-0.5">
                      <div
                        style={{ height: `${reqPct}%` }}
                        className={cn(
                          "w-2.5 rounded-t transition-all",
                          day.requests > 0 ? "bg-lpu-orange" : "bg-blue-tint",
                        )}
                      />
                      <div
                        style={{ height: `${trPct}%` }}
                        className={cn(
                          "w-2.5 rounded-t transition-all",
                          day.transfers > 0 ? "bg-emerald-500" : "bg-border/70",
                        )}
                      />
                    </div>
                    <span className="truncate text-[9px] text-muted-foreground">{day.label}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Request Status Distribution */}
          <section className="rounded-2xl border border-border/90 bg-card p-3.5 shadow-sm">
            <div className="flex items-center gap-2 pb-2">
              <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                <ClipboardCheck className="size-3.5" />
              </span>
              <h2 className="text-sm font-bold text-navy-900">Request Status Distribution</h2>
            </div>

            <div className="flex items-center gap-4 pt-1">
              <div className="relative grid size-20 shrink-0 place-items-center rounded-full border-8 border-border text-center">
                <div>
                  <span className="block text-sm font-extrabold leading-none text-navy-900">
                    {totalDistCount}
                  </span>
                  <span className="mt-0.5 block text-[9px] font-semibold text-muted-foreground">
                    Reviewed
                  </span>
                </div>
              </div>

              <ul className="min-w-0 flex-1 space-y-1.5 text-xs">
                {statusLegend.map((item) => (
                  <li key={item.label} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 truncate text-muted-foreground">
                      <span className={cn("size-2 shrink-0 rounded-full", item.dotCls)} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span className="shrink-0 font-bold text-navy-900">{item.value}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Quick Actions (2x2 Grid) */}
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

      {/* Live Hostel Rooms Drawer */}
      <RoomDirectorySheet
        open={roomsOpen}
        onOpenChange={setRoomsOpen}
        hostels={hostels}
        defaultHostelCode={assignedHostelCode}
        lockHostelFilter
        title={`Hostel Rooms${assignedHostelCode ? ` (${assignedHostelCode})` : ""}`}
        description="Inspect live room capacities, bed occupancy, and open vacancies within your assigned hostel."
      />

      {/* Live Allocated Students Drawer */}
      <Sheet open={studentsOpen} onOpenChange={setStudentsOpen}>
        <SheetContent side="right" className="flex w-full flex-col sm:max-w-lg">
          <SheetHeader>
            <SheetTitle className="text-navy-900">
              Allocated Students{assignedHostelCode ? ` (${assignedHostelCode})` : ""}
            </SheetTitle>
            <SheetDescription>
              Live student room allocations synced from PostgreSQL ({scopedAllocations.length}{" "}
              active).
            </SheetDescription>
          </SheetHeader>

          <div className="relative mt-4">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder="Search student name, reg no, email, room…"
              className="w-full rounded-xl border border-input bg-background py-2 pr-3 pl-9 text-sm focus:outline-hidden focus:ring-2 focus:ring-ring"
            />
          </div>

          <div className="mt-4 flex-1 space-y-2.5 overflow-y-auto pr-1">
            {allocLoading ? (
              <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
                <span>Loading student allocations…</span>
              </div>
            ) : filteredStudents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-blue-wash/60 px-4 py-10 text-center text-sm text-muted-foreground">
                No active student allocations match your search.
              </div>
            ) : (
              filteredStudents.map((alloc) => (
                <div
                  key={alloc.id}
                  className="rounded-xl border border-border/90 bg-card p-3.5 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold text-navy-900">
                        {alloc.student_name}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {alloc.student_reg_no ? `Reg ${alloc.student_reg_no} · ` : ""}
                        {alloc.student_email}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-lpu-orange/15 px-2.5 py-0.5 text-xs font-bold text-lpu-orange">
                      {alloc.hostel_code} · {alloc.room_number}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
                    <span>
                      {alloc.block_name} · {formatRoomType(alloc.room_type)}
                    </span>
                    <span>Assigned {formatDateTime(alloc.allocated_at, "Active")}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </SheetContent>
      </Sheet>
    </DashboardLayout>
  );
}
