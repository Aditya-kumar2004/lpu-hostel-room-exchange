import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  Loader2,
  ShieldAlert,
  Users,
  XCircle,
} from "lucide-react";
import { useMemo } from "react";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { OverviewStatGrid } from "@/components/dashboard/OverviewPrimitives";
import { formatDateTime } from "@/lib/formatters";
import { useLiveProfile } from "@/lib/useLiveProfile";
import { cn } from "@/lib/utils";
import { exchangeService } from "@/services/exchangeService";

export const Route = createFileRoute("/warden-activity")({
  head: () => ({
    meta: [
      { title: "Warden Activity Monitor – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: WardenActivityPage,
});

function WardenActivityPage() {
  const user = useLiveProfile();

  const { data: analytics, isLoading: anaLoading } = useQuery({
    queryKey: ["exchange-analytics", user?.id],
    queryFn: () => exchangeService.getAnalytics(),
    enabled: Boolean(user),
    retry: false,
  });

  const { data: approvalRecords, isLoading: recLoading } = useQuery({
    queryKey: ["warden-activity-approvals", user?.id],
    queryFn: () => exchangeService.listApprovalRecords(),
    enabled: Boolean(user),
    retry: false,
  });

  const wardens = useMemo(
    () => (Array.isArray(analytics?.warden_activity) ? analytics.warden_activity : []),
    [analytics],
  );
  const records = useMemo(
    () => (Array.isArray(approvalRecords) ? approvalRecords : []),
    [approvalRecords],
  );

  const totalApproved = wardens.reduce((sum, w) => sum + (w.approved_count || 0), 0);
  const totalRejected = wardens.reduce((sum, w) => sum + (w.rejected_count || 0), 0);
  const totalEscalated = wardens.reduce((sum, w) => sum + (w.escalated_count || 0), 0);

  const stats = [
    {
      label: "Active Wardens",
      value: wardens.length,
      icon: Users,
      tone: "bg-lpu-orange/15 text-lpu-orange",
    },
    {
      label: "Approvals Logged",
      value: totalApproved,
      icon: CheckCircle2,
      tone: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Rejections Logged",
      value: totalRejected,
      icon: XCircle,
      tone: "bg-rose-50 text-rose-500",
    },
    {
      label: "Escalations",
      value: totalEscalated,
      icon: ShieldAlert,
      tone: "bg-blue-tint text-brand-blue",
    },
  ];

  return (
    <DashboardLayout roles={["CHIEF_WARDEN", "HOSTEL_ADMIN"]} title="Warden Activity & Decisions">
      <div className="space-y-4">
        <div className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-xl bg-lpu-orange/10 text-lpu-orange">
              <Activity className="size-4" />
            </span>
            <div>
              <h1 className="text-lg font-extrabold text-navy-900">
                Campus Warden Activity Monitor
              </h1>
              <p className="text-xs text-muted-foreground">
                Live decision tallies, hostel assignments, and latest sign-ins across all active
                wardens.
              </p>
            </div>
          </div>
        </div>

        <OverviewStatGrid stats={stats} />

        {/* Warden Summary Table */}
        <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-navy-900">Warden Decision Breakdown</h2>
            {anaLoading && <Loader2 className="size-4 animate-spin text-lpu-orange" />}
          </div>
          {wardens.length === 0 && !anaLoading ? (
            <div className="rounded-xl border border-dashed border-border bg-blue-wash/50 p-6 text-center text-xs text-muted-foreground">
              No active wardens found in PostgreSQL.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                    <th className="py-2 pr-3">Warden</th>
                    <th className="py-2 pr-3">Hostel</th>
                    <th className="py-2 pr-3">Approved</th>
                    <th className="py-2 pr-3">Rejected</th>
                    <th className="py-2 pr-3">Escalated</th>
                    <th className="py-2 pr-3">Last Decision</th>
                    <th className="py-2">Last Sign-In</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {wardens.map((w) => (
                    <tr key={w.id} className="hover:bg-blue-wash/40">
                      <td className="py-2.5 pr-3">
                        <p className="font-bold text-navy-900">{w.name}</p>
                        <p className="text-[11px] text-muted-foreground">{w.email}</p>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="rounded-full bg-blue-tint px-2.5 py-0.5 text-[11px] font-bold text-brand-blue">
                          {w.hostel || "Unassigned"}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-bold text-emerald-600">{w.approved_count}</td>
                      <td className="py-2.5 pr-3 font-bold text-rose-600">{w.rejected_count}</td>
                      <td className="py-2.5 pr-3 font-bold text-amber-600">{w.escalated_count}</td>
                      <td className="py-2.5 pr-3 text-muted-foreground">
                        {formatDateTime(w.last_decision_at, "None yet")}
                      </td>
                      <td className="py-2.5 text-muted-foreground">
                        {formatDateTime(w.last_login, "Never")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Recent Approval Decisions Feed */}
        <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ClipboardList className="size-4 text-lpu-orange" />
              <h2 className="text-sm font-bold text-navy-900">Recent Approval Decisions</h2>
            </div>
            {recLoading && <Loader2 className="size-4 animate-spin text-lpu-orange" />}
          </div>
          {records.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-blue-wash/50 p-6 text-center text-xs text-muted-foreground">
              No approval decisions recorded yet.
            </div>
          ) : (
            <div className="space-y-2">
              {records.slice(0, 15).map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-blue-wash/45 px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-navy-900">
                      {rec.proposal_code} · {rec.approver_name} ({rec.approver_role})
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {rec.remarks || "No remarks recorded."}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-[10px] font-bold",
                        rec.decision === "APPROVED"
                          ? "bg-emerald-50 text-emerald-700"
                          : rec.decision === "REJECTED"
                            ? "bg-rose-50 text-rose-700"
                            : "bg-amber-50 text-amber-700",
                      )}
                    >
                      {rec.decision}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {formatDateTime(rec.decided_at, "—")}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
}
