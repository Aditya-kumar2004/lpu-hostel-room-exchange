import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BarChart3,
  BedDouble,
  Bell,
  Building2,
  CheckCircle2,
  Clock,
  Info,
  Repeat,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
  Zap,
} from "lucide-react";
import { useMemo, useState } from "react";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { OverviewHeroBanner, OverviewStatGrid } from "@/components/dashboard/OverviewPrimitives";
import { RoomDirectorySheet } from "@/components/dashboard/RoomDirectorySheet";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  deriveBlockLabel,
  extractFirstName,
  formatDateTime,
  formatRoomType,
} from "@/lib/formatters";
import { useLiveProfile } from "@/lib/useLiveProfile";
import { cn } from "@/lib/utils";
import { exchangeService } from "@/services/exchangeService";
import { hostelService } from "@/services/hostelService";

export const Route = createFileRoute("/student")({
  head: () => ({
    meta: [
      { title: "Student Overview – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StudentOverviewPage,
});

function buildActivityItems(displayUser, activeAllocation) {
  return [
    activeAllocation
      ? {
          id: "allocation",
          icon: CheckCircle2,
          tone: "bg-emerald-50 text-emerald-600",
          text: `Room ${activeAllocation.room_number} (${activeAllocation.hostel_code}) allocation is active.`,
          time: formatDateTime(activeAllocation.allocated_at, "Active"),
        }
      : {
          id: "allocation-pending",
          icon: Info,
          tone: "bg-blue-tint text-brand-blue",
          text: "No active room allocation recorded yet.",
          time: "Pending",
        },
    {
      id: "login",
      icon: Info,
      tone: "bg-blue-tint text-brand-blue",
      text: "Signed in to LPU Hostel Exchange Portal.",
      time: formatDateTime(displayUser?.last_login, "Active session"),
    },
    {
      id: "security",
      icon: Bell,
      tone: "bg-lpu-orange/15 text-lpu-orange",
      text: `University email (${displayUser?.email ?? "—"}) is verified and active.`,
      time: "Verified",
    },
  ];
}

/** Single-screen Student Overview backed by live PostgreSQL profile and room data. */
function StudentOverviewPage() {
  const displayUser = useLiveProfile();
  const navigate = useNavigate();

  const [roomsOpen, setRoomsOpen] = useState(false);
  const [exchangeInfoOpen, setExchangeInfoOpen] = useState(false);

  const { data: allocations, isLoading: allocLoading } = useQuery({
    queryKey: ["my-allocations", displayUser?.id],
    queryFn: () => hostelService.listMyAllocations(),
    enabled: Boolean(displayUser),
    refetchInterval: 30000,
    retry: false,
  });

  const { data: eligibility, isLoading: eligLoading } = useQuery({
    queryKey: ["my-eligibility", displayUser?.id],
    queryFn: () => exchangeService.getMyEligibility(),
    enabled: Boolean(displayUser),
    refetchInterval: 30000,
    retry: false,
  });

  const { data: myRequests } = useQuery({
    queryKey: ["my-exchange-requests", displayUser?.id],
    queryFn: () => exchangeService.listRequests(),
    enabled: Boolean(displayUser),
    refetchInterval: 30000,
    retry: false,
  });

  const { data: hostels } = useQuery({
    queryKey: ["hostels", "active"],
    queryFn: () => hostelService.listHostels({ isActive: true }),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const activeAllocation = Array.isArray(allocations) ? allocations[0] : null;
  const firstName = extractFirstName(displayUser, "Student");

  const hostelCode = activeAllocation?.hostel_code ?? displayUser?.hostel ?? "";
  const blockLabel = deriveBlockLabel(
    activeAllocation?.block_name,
    activeAllocation?.room_number ?? displayUser?.room,
  );
  const roomNumber = activeAllocation?.room_number ?? displayUser?.room ?? "Not assigned";

  const { data: userHostelRooms } = useQuery({
    queryKey: ["rooms", "user-hostel", hostelCode],
    queryFn: () => hostelService.listRooms({ hostel_code: hostelCode, is_active: true }),
    enabled: Boolean(
      displayUser && !activeAllocation && hostelCode && roomNumber !== "Not assigned",
    ),
    retry: false,
  });

  const matchedUserRoom = Array.isArray(userHostelRooms)
    ? userHostelRooms.find((r) => r.room_number.toUpperCase() === roomNumber.toUpperCase())
    : null;
  const roomType = activeAllocation
    ? formatRoomType(activeAllocation.room_type)
    : matchedUserRoom
      ? formatRoomType(matchedUserRoom.room_type)
      : "—";

  const matchedHostel = Array.isArray(hostels) ? hostels.find((h) => h.code === hostelCode) : null;
  const hostelDisplay = hostelCode
    ? matchedHostel?.name
      ? `${hostelCode} · ${matchedHostel.name}`
      : blockLabel !== "—"
        ? `${hostelCode} · Block ${blockLabel}`
        : hostelCode
    : "Not assigned";

  const requestsList = useMemo(() => (Array.isArray(myRequests) ? myRequests : []), [myRequests]);
  const pendingCount = requestsList.filter((r) =>
    ["OPEN", "MATCHED", "PENDING_APPROVAL"].includes(r.status),
  ).length;
  const approvedCount = requestsList.filter((r) => r.status === "APPROVED").length;
  const declinedCount = requestsList.filter((r) =>
    ["REJECTED", "WITHDRAWN"].includes(r.status),
  ).length;

  const summaryStats = [
    {
      label: "My Requests",
      value: requestsList.length,
      icon: Repeat,
      tone: "bg-lpu-orange/15 text-lpu-orange",
    },
    {
      label: "Active / Pending",
      value: pendingCount,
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
      label: "Declined / Closed",
      value: declinedCount,
      icon: XCircle,
      tone: "bg-rose-50 text-rose-500",
    },
  ];

  const roomRows = [
    { label: "Hostel", value: hostelDisplay },
    { label: "Room Number", value: roomNumber },
    { label: "Room Type", value: roomType },
  ];

  const quickActions = [
    {
      id: "create-request",
      label: "Create Exchange Request",
      icon: Repeat,
      cardCls: "border-lpu-orange/25 bg-lpu-orange/10",
      iconCls: "text-lpu-orange",
      onClick: () => navigate({ to: "/create-request" }),
    },
    {
      id: "browse-rooms",
      label: "Browse Available Rooms",
      icon: Search,
      cardCls: "border-brand-blue/20 bg-blue-tint/70",
      iconCls: "text-brand-blue",
      onClick: () => setRoomsOpen(true),
    },
    {
      id: "track-requests",
      label: "Matching Results",
      icon: BarChart3,
      cardCls: "border-violet-200 bg-violet-50/80",
      iconCls: "text-violet-600",
      onClick: () => navigate({ to: "/matches" }),
    },
  ];

  const activityItems = useMemo(
    () => buildActivityItems(displayUser, activeAllocation),
    [displayUser, activeAllocation],
  );

  const heroBadge = eligLoading
    ? undefined
    : eligibility?.eligible
      ? "Eligible to Swap"
      : eligibility
        ? `${eligibility.reasons?.length ?? 1} Eligibility Hold`
        : undefined;

  return (
    <DashboardLayout roles={["STUDENT"]} title="Student Overview" hideHeader compact>
      <div className="space-y-3">
        <OverviewHeroBanner
          greetingPrefix="Welcome back,"
          highlight={`${firstName}!`}
          emoji="👋"
          badge={heroBadge}
          subtitle="Manage your hostel room exchange requests, track approvals and explore opportunities."
        />

        <OverviewStatGrid stats={summaryStats} />

        {/* Middle Row: My Recent Requests & My Current Room */}
        <div className="grid gap-3 lg:grid-cols-[1.35fr_1fr]">
          <section
            id="recent-requests"
            className="rounded-2xl border border-border/90 bg-card p-3.5 shadow-sm sm:p-4"
          >
            <div className="flex items-center justify-between gap-2 pb-2.5">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <Zap className="size-3.5" />
                </span>
                <h2 className="text-sm font-bold text-navy-900">My Recent Requests</h2>
              </div>
              <Link
                to="/student-requests"
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-blue transition hover:text-lpu-orange"
              >
                <span>View All</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </div>

            {requestsList.length > 0 ? (
              <div className="space-y-1.5">
                {requestsList.slice(0, 2).map((req) => (
                  <Link
                    key={req.id}
                    to="/student-requests"
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-blue-wash/60 px-3 py-2 text-xs transition hover:border-lpu-orange/50"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-navy-900">
                        {req.request_code} · Room {req.current_room_detail?.room_number} →{" "}
                        {req.desired_room_detail
                          ? `${req.desired_room_detail.hostel_code} ${req.desired_room_detail.room_number}`
                          : req.preferred_hostel_detail?.code || "Open Preference"}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {req.tracking?.chief_warden_decision
                          ? `Chief Warden ${req.tracking.chief_warden_decision.approver_name} (${req.tracking.chief_warden_decision.decision}): ${req.tracking.chief_warden_decision.remarks}`
                          : req.tracking?.warden_decision
                            ? `Warden ${req.tracking.warden_decision.approver_name} (${req.tracking.warden_decision.decision}): ${req.tracking.warden_decision.remarks}`
                            : req.reason || "Standard room swap request"}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-lpu-orange/15 px-2 py-0.5 text-[10px] font-bold text-lpu-orange">
                      {(req.tracking?.stage ?? req.status).replaceAll("_", " ")}
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center rounded-xl border border-dashed border-border bg-blue-wash/50 px-4 py-3.5 text-center">
                <span className="grid size-9 place-items-center rounded-full bg-lpu-orange/15 text-lpu-orange">
                  <Repeat className="size-4" />
                </span>
                <h3 className="mt-2 text-xs font-bold text-navy-900">No exchange requests yet</h3>
                <p className="mt-0.5 max-w-md text-[11px] text-muted-foreground">
                  Submit your preferred room or run Matching Results to discover swaps.
                </p>
                <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                  <Link
                    to="/create-request"
                    className="inline-flex items-center gap-1.5 rounded-full bg-lpu-orange px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs transition hover:brightness-110"
                  >
                    <Repeat className="size-3.5" />
                    <span>Create Request</span>
                  </Link>
                  <Link
                    to="/recommendations"
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-navy-900 transition hover:border-lpu-orange hover:text-lpu-orange"
                  >
                    <Sparkles className="size-3.5 text-lpu-orange" />
                    <span>AI Room Finder</span>
                  </Link>
                </div>
              </div>
            )}
          </section>

          <section className="relative overflow-hidden rounded-2xl border border-border/90 bg-card p-3.5 shadow-sm sm:p-4">
            <Building2
              aria-hidden="true"
              className="pointer-events-none absolute -right-4 -bottom-4 size-28 text-navy-900/[0.04]"
            />

            <div className="relative z-10 flex items-center justify-between gap-2 pb-2.5">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <BedDouble className="size-3.5" />
                </span>
                <h2 className="text-sm font-bold text-navy-900">My Current Room</h2>
              </div>
              <div className="flex items-center gap-2">
                {eligibility && (
                  <button
                    type="button"
                    onClick={() => setExchangeInfoOpen(true)}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold transition",
                      eligibility.eligible
                        ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        : "bg-rose-50 text-rose-600 hover:bg-rose-100",
                    )}
                  >
                    {eligibility.eligible ? (
                      <ShieldCheck className="size-3" />
                    ) : (
                      <ShieldAlert className="size-3" />
                    )}
                    <span>{eligibility.eligible ? "Eligible" : "Check Hold"}</span>
                  </button>
                )}
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-blue transition hover:text-lpu-orange"
                >
                  <span>Profile</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </div>
            </div>

            {allocLoading ? (
              <div className="relative z-10 space-y-1.5">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-9 animate-pulse rounded-xl border border-border/60 bg-blue-wash/80"
                  />
                ))}
              </div>
            ) : (
              <div className="relative z-10 space-y-1.5">
                {roomRows.map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-blue-wash/75 px-3.5 py-2 text-xs"
                  >
                    <span className="font-medium text-muted-foreground">{row.label}</span>
                    <span className="font-bold text-navy-900">{row.value}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Bottom Row: Quick Actions & Recent Activity */}
        <div className="grid gap-3 lg:grid-cols-[1fr_1.35fr]">
          <section className="rounded-2xl border border-border/90 bg-card p-3.5 shadow-sm sm:p-4">
            <div className="flex items-center gap-2 pb-2.5">
              <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                <Zap className="size-3.5" />
              </span>
              <h2 className="text-sm font-bold text-navy-900">Quick Actions</h2>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3">
              {quickActions.map((action) => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.id}
                    type="button"
                    onClick={action.onClick}
                    className={cn(
                      "flex cursor-pointer flex-col items-center justify-center rounded-xl border p-3 text-center transition hover:-translate-y-0.5 hover:shadow-xs",
                      action.cardCls,
                    )}
                  >
                    <Icon className={cn("size-4", action.iconCls)} />
                    <span className="mt-1.5 text-[11px] font-bold leading-snug text-navy-900">
                      {action.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="rounded-2xl border border-border/90 bg-card p-3.5 shadow-sm sm:p-4">
            <div className="flex items-center justify-between gap-2 pb-2.5">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <Clock className="size-3.5" />
                </span>
                <h2 className="text-sm font-bold text-navy-900">Recent Activity</h2>
              </div>
              <Link
                to="/notifications"
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-blue transition hover:text-lpu-orange"
              >
                <span>View All</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </div>

            <ul className="divide-y divide-border/70 border-t border-border/70">
              {activityItems.map((item) => {
                const Icon = item.icon;
                return (
                  <li
                    key={item.id}
                    className="flex flex-col justify-between gap-1 py-2 text-xs sm:flex-row sm:items-center sm:gap-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={cn(
                          "grid size-6 shrink-0 place-items-center rounded-full",
                          item.tone,
                        )}
                      >
                        <Icon className="size-3.5" />
                      </span>
                      <span className="truncate font-medium text-ink">{item.text}</span>
                    </div>
                    <span className="shrink-0 pl-8 text-[11px] text-muted-foreground sm:pl-0">
                      {item.time}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>

      <RoomDirectorySheet
        open={roomsOpen}
        onOpenChange={setRoomsOpen}
        hostels={hostels}
        highlightRoomNumber={roomNumber !== "Not assigned" ? roomNumber : ""}
      />

      {/* Exchange & Live Eligibility Sheet */}
      <Sheet open={exchangeInfoOpen} onOpenChange={setExchangeInfoOpen}>
        <SheetContent side="right" className="flex w-full flex-col sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="text-navy-900">Exchange Eligibility &amp; Policy</SheetTitle>
            <SheetDescription>
              Live PostgreSQL eligibility verification evaluated against current campus rules.
            </SheetDescription>
          </SheetHeader>

          <div className="mt-5 flex-1 space-y-4 overflow-y-auto pr-1">
            {eligibility ? (
              <>
                <div
                  className={cn(
                    "rounded-xl border p-3.5 text-xs",
                    eligibility.eligible
                      ? "border-emerald-200 bg-emerald-50/80 text-emerald-900"
                      : "border-rose-200 bg-rose-50/80 text-rose-900",
                  )}
                >
                  <div className="flex items-center gap-2 font-bold">
                    {eligibility.eligible ? (
                      <ShieldCheck className="size-4 text-emerald-600" />
                    ) : (
                      <ShieldAlert className="size-4 text-rose-600" />
                    )}
                    <span>
                      {eligibility.eligible
                        ? "You are eligible to participate in room exchanges."
                        : "Your account currently has eligibility hold(s)."}
                    </span>
                  </div>
                  {!eligibility.eligible && eligibility.reasons?.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px]">
                      {eligibility.reasons.map((r) => (
                        <li key={r.code}>
                          <span className="font-bold">{r.title}:</span> {r.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-navy-900">Live Policy Checks</p>
                  {eligibility.checks?.map((chk) => (
                    <div
                      key={chk.key}
                      className="flex items-start justify-between gap-2 rounded-xl border border-border/80 bg-blue-wash/60 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-navy-900">{chk.label}</p>
                        <p className="text-[11px] text-muted-foreground">{chk.detail}</p>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                          chk.passed
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-600",
                        )}
                      >
                        {chk.passed ? "Pass" : "Blocked"}
                      </span>
                    </div>
                  ))}
                </div>

                {eligibility.policy_snapshot && (
                  <div className="rounded-xl border border-border bg-card p-3 text-[11px] text-muted-foreground">
                    <p className="font-bold text-navy-900">Active Campus Policy</p>
                    <p className="mt-1">
                      Max cycle length: {eligibility.policy_snapshot.max_chain_length} ·
                      Cooling-off: {eligibility.policy_snapshot.cooling_off_days} days · Proposal
                      window: {eligibility.policy_snapshot.proposal_validity_hours}h
                    </p>
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-xl border border-lpu-orange/25 bg-lpu-orange/10 p-4 text-sm text-navy-900">
                <p className="font-bold">Live eligibility check unavailable</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Sign in again or refresh to load your current policy checks.
                </p>
              </div>
            )}

            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setExchangeInfoOpen(false);
                  setRoomsOpen(true);
                }}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-lpu-orange py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-110"
              >
                <Search className="size-4" />
                <span>Browse Available Rooms</span>
              </button>
              <Link
                to="/recommendations"
                onClick={() => setExchangeInfoOpen(false)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-border bg-card py-2.5 text-sm font-semibold text-navy-900 transition hover:border-lpu-orange hover:text-lpu-orange"
              >
                <Sparkles className="size-4 text-lpu-orange" />
                <span>Open AI Room Finder</span>
              </Link>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </DashboardLayout>
  );
}
