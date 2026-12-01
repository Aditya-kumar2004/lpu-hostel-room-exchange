import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, History, Loader2, Repeat, XCircle } from "lucide-react";
import { useMemo } from "react";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { OverviewHeroBanner, OverviewStatGrid } from "@/components/dashboard/OverviewPrimitives";
import { formatDateTime } from "@/lib/formatters";
import { useLiveProfile } from "@/lib/useLiveProfile";
import { cn } from "@/lib/utils";
import { exchangeService } from "@/services/exchangeService";

export const Route = createFileRoute("/exchange-history")({
  head: () => ({
    meta: [
      { title: "Exchange History – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ExchangeHistoryPage,
});

/** Unified Student Exchange History across submitted requests, proposals, and executed swaps. */
function ExchangeHistoryPage() {
  const displayUser = useLiveProfile();

  const { data: requests, isLoading: reqLoading } = useQuery({
    queryKey: ["my-exchange-requests", displayUser?.id],
    queryFn: () => exchangeService.listRequests(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: proposals, isLoading: propLoading } = useQuery({
    queryKey: ["exchange-proposals", displayUser?.id],
    queryFn: () => exchangeService.listProposals(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: transfers } = useQuery({
    queryKey: ["exchange-transfers", displayUser?.id],
    queryFn: () => exchangeService.listTransfers(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const requestsList = useMemo(() => (Array.isArray(requests) ? requests : []), [requests]);
  const proposalsList = useMemo(() => (Array.isArray(proposals) ? proposals : []), [proposals]);
  const transfersList = useMemo(() => (Array.isArray(transfers) ? transfers : []), [transfers]);

  const approvedCount = proposalsList.filter((p) => p.status === "APPROVED").length;
  const closedCount = requestsList.filter((r) =>
    ["REJECTED", "WITHDRAWN", "EXPIRED", "CANCELLED"].includes(r.status),
  ).length;

  const stats = [
    {
      label: "All Requests",
      value: requestsList.length,
      icon: Repeat,
      tone: "bg-lpu-orange/15 text-lpu-orange",
    },
    {
      label: "Proposals Participated",
      value: proposalsList.length,
      icon: History,
      tone: "bg-blue-tint text-brand-blue",
    },
    {
      label: "Approved & Moved",
      value: approvedCount,
      icon: CheckCircle2,
      tone: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Withdrawn / Closed",
      value: closedCount,
      icon: XCircle,
      tone: "bg-rose-50 text-rose-500",
    },
  ];

  const isLoading = reqLoading || propLoading;

  return (
    <DashboardLayout roles={["STUDENT"]} title="Exchange History" hideHeader compact>
      <div className="space-y-3">
        <OverviewHeroBanner
          eyebrow="Activity Timeline"
          greetingPrefix="Exchange"
          highlight="History"
          badge={`${transfersList.length} Transfer(s)`}
          subtitle="Complete chronological record of your room exchange requests, cycles, and decisions."
        />

        <OverviewStatGrid stats={stats} />

        {isLoading ? (
          <div className="flex h-44 items-center justify-center rounded-2xl border border-border/90 bg-card text-xs text-muted-foreground">
            <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
            <span>Loading your exchange history…</span>
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
              <div className="flex items-center justify-between pb-3">
                <h2 className="text-sm font-bold text-navy-900">Request Outcomes</h2>
                <Link
                  to="/student-requests"
                  className="text-xs font-semibold text-brand-blue hover:text-lpu-orange"
                >
                  Manage Requests →
                </Link>
              </div>
              {requestsList.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border bg-blue-wash/50 py-8 text-center text-xs text-muted-foreground">
                  No exchange requests submitted yet.
                </p>
              ) : (
                <div className="space-y-2 text-xs">
                  {requestsList.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-blue-wash/50 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="font-extrabold text-navy-900">{r.request_code}</p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          From {r.current_room_detail?.hostel_code}{" "}
                          {r.current_room_detail?.room_number} · {formatDateTime(r.created_at)}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                          r.status === "APPROVED"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-blue-tint text-brand-blue",
                        )}
                      >
                        {r.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
              <div className="flex items-center justify-between pb-3">
                <h2 className="text-sm font-bold text-navy-900">Cycle &amp; Transfer Timeline</h2>
                <Link
                  to="/transfer-records"
                  className="text-xs font-semibold text-brand-blue hover:text-lpu-orange"
                >
                  Transfer Ledger →
                </Link>
              </div>
              {proposalsList.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border bg-blue-wash/50 py-8 text-center text-xs text-muted-foreground">
                  No proposal cycles recorded yet.
                </p>
              ) : (
                <div className="space-y-2 text-xs">
                  {proposalsList.map((p) => {
                    const myHop = p.participants?.find((x) => x.student === displayUser?.id);
                    return (
                      <div
                        key={p.id}
                        className="rounded-xl border border-border/80 bg-blue-wash/50 px-3 py-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold text-navy-900">
                            {p.proposal_code} ({p.cycle_length}-Party)
                          </span>
                          <span className="rounded-full bg-lpu-orange/15 px-2 py-0.5 text-[10px] font-bold text-lpu-orange">
                            {p.status.replaceAll("_", " ")}
                          </span>
                        </div>
                        {myHop && (
                          <p className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-navy-900">
                            <span>
                              {myHop.from_room_detail?.hostel_code}{" "}
                              {myHop.from_room_detail?.room_number}
                            </span>
                            <ArrowRight className="size-3 text-lpu-orange" />
                            <span className="text-brand-blue">
                              {myHop.to_room_detail?.hostel_code}{" "}
                              {myHop.to_room_detail?.room_number}
                            </span>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
