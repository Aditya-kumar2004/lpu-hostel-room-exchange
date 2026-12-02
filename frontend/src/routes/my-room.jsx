import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BedDouble,
  Building2,
  CheckCircle2,
  Home,
  Loader2,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { OverviewHeroBanner, OverviewStatGrid } from "@/components/dashboard/OverviewPrimitives";
import { formatDateTime, formatRoomType } from "@/lib/formatters";
import { useLiveProfile } from "@/lib/useLiveProfile";
import { cn } from "@/lib/utils";
import { exchangeService } from "@/services/exchangeService";
import { hostelService } from "@/services/hostelService";

export const Route = createFileRoute("/my-room")({
  head: () => ({
    meta: [{ title: "My Room – LPU Hostel Exchange" }, { name: "robots", content: "noindex" }],
  }),
  component: MyRoomPage,
});

function MyRoomPage() {
  const displayUser = useLiveProfile();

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

  const alloc = Array.isArray(allocations) ? allocations[0] : null;
  const { data: roomInfo } = useQuery({
    queryKey: ["rooms", "my-room-detail", alloc?.room],
    queryFn: () => hostelService.listRooms({ hostel_code: alloc.hostel_code, is_active: true }),
    enabled: Boolean(alloc?.hostel_code),
    retry: false,
  });

  const matchedRoom = Array.isArray(roomInfo) ? roomInfo.find((r) => r.id === alloc?.room) : null;

  const stats = [
    {
      label: "Assigned Hostel",
      value: alloc?.hostel_code ?? displayUser?.hostel ?? "—",
      icon: Building2,
      tone: "bg-lpu-orange/15 text-lpu-orange",
    },
    {
      label: "Room Number",
      value: alloc?.room_number ?? displayUser?.room ?? "Unassigned",
      icon: Home,
      tone: "bg-blue-tint text-brand-blue",
    },
    {
      label: "Room Type",
      value: formatRoomType(alloc?.room_type),
      icon: BedDouble,
      tone: "bg-violet-50 text-violet-600",
    },
    {
      label: "Exchange Status",
      value: eligLoading ? "Checking" : eligibility?.eligible ? "Eligible" : "Hold",
      icon: eligibility?.eligible ? ShieldCheck : ShieldAlert,
      tone: eligibility?.eligible ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600",
    },
  ];

  return (
    <DashboardLayout roles={["STUDENT"]} title="My Room" hideHeader compact>
      <div className="space-y-3">
        <OverviewHeroBanner
          eyebrow="Room Allocation"
          greetingPrefix="My"
          highlight="Allocated Room"
          badge={alloc ? "Active Allocation" : "Pending Allocation"}
          subtitle="Live PostgreSQL room allocation details, bed occupancy, and swap eligibility."
        />

        <OverviewStatGrid stats={stats} />

        <div className="grid gap-3 lg:grid-cols-2">
          <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between pb-3">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <BedDouble className="size-4" />
                </span>
                <h2 className="text-sm font-bold text-navy-900">Allocation Details</h2>
              </div>
              <Link
                to="/create-request"
                className="inline-flex items-center gap-1 rounded-full bg-lpu-orange px-3 py-1 text-xs font-bold text-primary-foreground shadow-xs hover:brightness-110"
              >
                <PlusCircle className="size-3.5" />
                <span>Request Swap</span>
              </Link>
            </div>

            {allocLoading ? (
              <div className="flex h-36 items-center justify-center text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
                <span>Loading active allocation…</span>
              </div>
            ) : alloc ? (
              <div className="space-y-2 text-xs">
                {[
                  ["Hostel", `${alloc.hostel_code} · ${alloc.hostel_name ?? ""}`],
                  ["Block", alloc.block_name],
                  ["Room Number", alloc.room_number],
                  ["Room Tier", formatRoomType(alloc.room_type)],
                  [
                    "Bed Occupancy",
                    matchedRoom
                      ? `${matchedRoom.occupied_beds} / ${matchedRoom.capacity} beds occupied`
                      : "Active",
                  ],
                  ["Allocated Since", formatDateTime(alloc.allocated_at)],
                ].map(([label, value]) => (
                  <div
                    key={label}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-blue-wash/75 px-3.5 py-2"
                  >
                    <span className="font-medium text-muted-foreground">{label}</span>
                    <span className="font-bold text-navy-900">{value}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border bg-blue-wash/50 p-6 text-center text-xs text-muted-foreground">
                No active PostgreSQL room allocation exists for your account yet. Contact your
                Hostel Administrator or Warden.
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between pb-3">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <ShieldCheck className="size-4" />
                </span>
                <h2 className="text-sm font-bold text-navy-900">Eligibility &amp; Policy Status</h2>
              </div>
              <Link
                to="/student-requests"
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-blue hover:text-lpu-orange"
              >
                <span>My Requests</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </div>

            {eligLoading ? (
              <div className="flex h-36 items-center justify-center text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
                <span>Evaluating campus rules…</span>
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                {eligibility?.checks?.map((chk) => (
                  <div
                    key={chk.key}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-blue-wash/60 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-navy-900">{chk.label}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{chk.detail}</p>
                    </div>
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                        chk.passed ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-600",
                      )}
                    >
                      {chk.passed && <CheckCircle2 className="size-3" />}
                      <span>{chk.passed ? "Pass" : "Hold"}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </DashboardLayout>
  );
}
