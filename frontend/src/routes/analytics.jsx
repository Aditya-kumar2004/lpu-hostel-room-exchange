import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  BarChart3,
  CheckCircle2,
  Download,
  GitBranch,
  Loader2,
  Repeat,
  TrendingUp,
} from "lucide-react";
import { useMemo } from "react";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { OverviewStatGrid } from "@/components/dashboard/OverviewPrimitives";
import { downloadCsv } from "@/lib/csv";
import { useLiveProfile } from "@/lib/useLiveProfile";
import { cn } from "@/lib/utils";
import { exchangeService } from "@/services/exchangeService";

export const Route = createFileRoute("/analytics")({
  head: () => ({
    meta: [
      { title: "Exchange Statistics & Analytics – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ExchangeAnalyticsPage,
});

const PROPOSAL_TYPE_LABELS = [
  { key: "DIRECT", label: "2-Party Direct Swap", tone: "bg-brand-blue" },
  { key: "CYCLE_3", label: "3-Party Cycle", tone: "bg-lpu-orange" },
  { key: "CYCLE_4", label: "4-Party Cycle", tone: "bg-violet-600" },
  { key: "CYCLE_5", label: "5-Party Cycle", tone: "bg-emerald-600" },
];

const STATUS_ROWS = [
  { key: "OPEN", label: "Open Requests", dot: "bg-brand-blue" },
  { key: "MATCHED", label: "Matched in Proposal", dot: "bg-lpu-orange" },
  { key: "PENDING_APPROVAL", label: "Pending Approval", dot: "bg-amber-500" },
  { key: "APPROVED", label: "Approved & Executed", dot: "bg-emerald-600" },
  { key: "REJECTED", label: "Rejected", dot: "bg-rose-500" },
  { key: "WITHDRAWN", label: "Withdrawn", dot: "bg-slate-400" },
  { key: "EXPIRED", label: "Expired", dot: "bg-zinc-400" },
];

function ExchangeAnalyticsPage() {
  const user = useLiveProfile();

  const { data: analytics, isLoading } = useQuery({
    queryKey: ["exchange-analytics", user?.id],
    queryFn: () => exchangeService.getAnalytics(),
    enabled: Boolean(user),
    retry: false,
  });

  const reqStatus = analytics?.requests_by_status ?? {};
  const propTypes = analytics?.proposals_by_type ?? {};
  const dailyTrend = useMemo(
    () => (Array.isArray(analytics?.daily_trend) ? analytics.daily_trend : []),
    [analytics],
  );
  const hostels = useMemo(
    () => (Array.isArray(analytics?.hostel_breakdown) ? analytics.hostel_breakdown : []),
    [analytics],
  );

  const totalRequests = Object.values(reqStatus).reduce((sum, v) => sum + v, 0);
  const totalProposals = Object.values(propTypes).reduce((sum, v) => sum + v, 0);
  const completedTransfers = hostels.reduce((sum, h) => sum + (h.completed_transfers || 0), 0);
  const openRequests = reqStatus.OPEN || 0;

  const maxDaily = Math.max(
    1,
    ...dailyTrend.map((d) => Math.max(d.requests || 0, d.transfers || 0)),
  );

  const stats = [
    {
      label: "Total Requests",
      value: totalRequests,
      icon: Repeat,
      tone: "bg-lpu-orange/15 text-lpu-orange",
    },
    {
      label: "Open Requests",
      value: openRequests,
      icon: TrendingUp,
      tone: "bg-blue-tint text-brand-blue",
    },
    {
      label: "Detected Cycles",
      value: totalProposals,
      icon: GitBranch,
      tone: "bg-violet-50 text-violet-600",
    },
    {
      label: "Completed Transfers",
      value: completedTransfers,
      icon: CheckCircle2,
      tone: "bg-emerald-50 text-emerald-600",
    },
  ];

  const handleExportCsv = () => {
    const rows = [
      [
        "Hostel Code",
        "Hostel Name",
        "Policy",
        "Rooms",
        "Total Beds",
        "Occupied Beds",
        "Vacant Beds",
        "Open Requests",
        "Completed Transfers",
      ],
      ...hostels.map((h) => [
        h.hostel_code,
        h.hostel_name,
        h.gender_policy,
        h.total_rooms,
        h.total_beds,
        h.occupied_beds,
        h.vacant_beds,
        h.open_requests,
        h.completed_transfers,
      ]),
    ];
    downloadCsv(`exchange-analytics-${analytics?.scope || "campus"}.csv`, rows);
    toast.success("Downloaded exchange statistics CSV report.");
  };

  return (
    <DashboardLayout
      roles={["WARDEN", "CHIEF_WARDEN", "HOSTEL_ADMIN"]}
      title="Exchange Statistics & Analytics"
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-3 rounded-2xl border border-border/90 bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-bold tracking-wide text-lpu-orange uppercase">
              Scope · {analytics?.scope || "Loading"}
            </p>
            <h1 className="text-lg font-extrabold text-navy-900">
              Hostel Exchange &amp; Cycle Analytics
            </h1>
            <p className="text-xs text-muted-foreground">
              Real-time PostgreSQL aggregations across exchange requests, graph match cycles, and
              completed transfers.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={hostels.length === 0}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-lpu-orange px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-xs transition hover:brightness-110 disabled:opacity-50"
          >
            <Download className="size-3.5" />
            <span>Export Analytics CSV</span>
          </button>
        </div>

        <OverviewStatGrid stats={stats} />

        {isLoading ? (
          <div className="flex h-40 items-center justify-center rounded-2xl border border-border bg-card text-xs text-muted-foreground">
            <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
            <span>Computing PostgreSQL analytics…</span>
          </div>
        ) : (
          <>
            <div className="grid gap-4 lg:grid-cols-3">
              {/* 7-Day Daily Trend */}
              <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="size-4 text-lpu-orange" />
                    <h2 className="text-sm font-bold text-navy-900">7-Day Activity</h2>
                  </div>
                  <div className="flex items-center gap-3 text-[10px] font-bold">
                    <span className="inline-flex items-center gap-1 text-lpu-orange">
                      <span className="size-2 rounded-full bg-lpu-orange" /> Requests
                    </span>
                    <span className="inline-flex items-center gap-1 text-emerald-600">
                      <span className="size-2 rounded-full bg-emerald-500" /> Transfers
                    </span>
                  </div>
                </div>
                <div className="flex h-36 items-end gap-2 border-b border-border/70 pb-1.5">
                  {dailyTrend.map((d) => {
                    const reqH =
                      d.requests > 0 ? Math.max(12, Math.round((d.requests / maxDaily) * 100)) : 4;
                    const trH =
                      d.transfers > 0
                        ? Math.max(12, Math.round((d.transfers / maxDaily) * 100))
                        : 4;
                    return (
                      <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
                        <div className="flex h-28 w-full items-end justify-center gap-1">
                          <div
                            title={`${d.label}: ${d.requests} request(s)`}
                            style={{ height: `${reqH}%` }}
                            className={cn(
                              "w-3 rounded-t transition-all",
                              d.requests > 0 ? "bg-lpu-orange" : "bg-blue-tint",
                            )}
                          />
                          <div
                            title={`${d.label}: ${d.transfers} transfer(s)`}
                            style={{ height: `${trH}%` }}
                            className={cn(
                              "w-3 rounded-t transition-all",
                              d.transfers > 0 ? "bg-emerald-500" : "bg-border/60",
                            )}
                          />
                        </div>
                        <span className="text-[10px] text-muted-foreground">{d.label}</span>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Cycle Length Breakdown */}
              <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
                <h2 className="mb-3 text-sm font-bold text-navy-900">Proposals by Cycle Length</h2>
                <div className="space-y-2.5">
                  {PROPOSAL_TYPE_LABELS.map((item) => {
                    const count = propTypes[item.key] || 0;
                    const pct = totalProposals > 0 ? Math.round((count / totalProposals) * 100) : 0;
                    return (
                      <div key={item.key} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between font-semibold">
                          <span className="text-navy-900">{item.label}</span>
                          <span className="text-muted-foreground">
                            {count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-blue-wash">
                          <div style={{ width: `${pct}%` }} className={cn("h-full", item.tone)} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Request Funnel by Status */}
              <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
                <h2 className="mb-3 text-sm font-bold text-navy-900">Requests by Status</h2>
                <div className="space-y-1.5 text-xs">
                  {STATUS_ROWS.map((row) => (
                    <div
                      key={row.key}
                      className="flex items-center justify-between rounded-lg border border-border/70 bg-blue-wash/50 px-3 py-1.5"
                    >
                      <span className="inline-flex items-center gap-2 font-semibold text-navy-900">
                        <span className={cn("size-2 rounded-full", row.dot)} />
                        <span>{row.label}</span>
                      </span>
                      <span className="font-extrabold text-navy-900">
                        {reqStatus[row.key] || 0}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Per-Hostel Breakdown Table */}
            <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-navy-900">Hostel Performance Matrix</h2>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                      <th className="py-2 pr-3">Hostel</th>
                      <th className="py-2 pr-3">Policy</th>
                      <th className="py-2 pr-3">Rooms</th>
                      <th className="py-2 pr-3">Occupied / Beds</th>
                      <th className="py-2 pr-3">Vacant</th>
                      <th className="py-2 pr-3">Open Requests</th>
                      <th className="py-2">Completed Transfers</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {hostels.map((h) => (
                      <tr key={h.hostel_code} className="hover:bg-blue-wash/40">
                        <td className="py-2.5 pr-3">
                          <span className="font-bold text-navy-900">{h.hostel_code}</span> ·{" "}
                          <span className="text-muted-foreground">{h.hostel_name}</span>
                        </td>
                        <td className="py-2.5 pr-3">{h.gender_policy}</td>
                        <td className="py-2.5 pr-3 font-semibold">{h.total_rooms}</td>
                        <td className="py-2.5 pr-3 font-semibold">
                          {h.occupied_beds} / {h.total_beds}
                        </td>
                        <td className="py-2.5 pr-3 font-bold text-amber-600">{h.vacant_beds}</td>
                        <td className="py-2.5 pr-3 font-bold text-brand-blue">{h.open_requests}</td>
                        <td className="py-2.5 font-bold text-emerald-600">
                          {h.completed_transfers}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
