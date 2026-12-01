import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, FileClock, Loader2, Play, Search, Settings2, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { extractApiError, formatDateTime } from "@/lib/formatters";
import { useLiveProfile } from "@/lib/useLiveProfile";
import { exchangeService } from "@/services/exchangeService";
import { policyService } from "@/services/policyService";

export const Route = createFileRoute("/admin-settings")({
  head: () => ({
    meta: [
      { title: "System Settings & Audit Trail – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminSettingsPage,
});

function AdminSettingsPage() {
  const user = useLiveProfile();
  const queryClient = useQueryClient();

  const [auditSearch, setAuditSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("");

  const { data: policy } = useQuery({
    queryKey: ["policy-config"],
    queryFn: () => policyService.getPolicyConfig(),
    enabled: Boolean(user),
    retry: false,
  });

  const { data: auditLogs, isLoading: logsLoading } = useQuery({
    queryKey: ["admin-audit-logs", auditSearch, actionFilter],
    queryFn: () =>
      exchangeService.listAuditLogs({
        ...(auditSearch.trim() ? { search: auditSearch.trim() } : {}),
        ...(actionFilter ? { action: actionFilter } : {}),
      }),
    enabled: Boolean(user),
    retry: false,
  });

  const matchMutation = useMutation({
    mutationFn: () => exchangeService.runMatchingEngine({ dry_run: false }),
    onSuccess: (res) => {
      const count = Array.isArray(res?.proposals) ? res.proposals.length : 0;
      toast.success(`Graph matching cycle completed: ${count} proposal(s) generated.`);
      queryClient.invalidateQueries({ queryKey: ["admin-audit-logs"] });
      queryClient.invalidateQueries({ queryKey: ["exchange-analytics"] });
    },
    onError: (err) => toast.error(extractApiError(err, "Matching run failed.")),
  });

  const logsList = useMemo(() => (Array.isArray(auditLogs) ? auditLogs : []), [auditLogs]);

  return (
    <DashboardLayout roles={["HOSTEL_ADMIN"]} title="System Settings & Audit Trail">
      <div className="space-y-4">
        <div className="flex flex-col gap-3 rounded-2xl border border-border/90 bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-lpu-orange/10 text-lpu-orange">
              <Settings2 className="size-4" />
            </span>
            <div>
              <h1 className="text-lg font-extrabold text-navy-900">
                System Governance &amp; Audit Trail
              </h1>
              <p className="text-xs text-muted-foreground">
                Inspect active matching parameters, trigger graph cycle detection, and review
                immutable PostgreSQL audit logs.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/policies"
              className="inline-flex items-center gap-1 rounded-xl border border-border bg-blue-wash/70 px-3.5 py-2 text-xs font-bold text-navy-900 transition hover:border-lpu-orange"
            >
              <ShieldCheck className="size-3.5 text-lpu-orange" />
              <span>Edit Policies</span>
              <ArrowRight className="size-3.5" />
            </Link>
            <button
              type="button"
              disabled={matchMutation.isPending}
              onClick={() => matchMutation.mutate()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-lpu-orange px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-xs transition hover:brightness-110 disabled:opacity-60"
            >
              {matchMutation.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Play className="size-3.5" />
              )}
              <span>Run Matching Engine</span>
            </button>
          </div>
        </div>

        {/* Active Policy Snapshot */}
        <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-bold text-navy-900">Active Exchange Policy Snapshot</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <div className="rounded-xl border border-border/75 bg-blue-wash/50 p-3">
              <p className="text-[11px] font-semibold text-muted-foreground">Max Rotation Cycle</p>
              <p className="mt-1 text-base font-extrabold text-navy-900">
                {policy?.max_chain_length ?? "—"} Parties
              </p>
            </div>
            <div className="rounded-xl border border-border/75 bg-blue-wash/50 p-3">
              <p className="text-[11px] font-semibold text-muted-foreground">Cooling-off Period</p>
              <p className="mt-1 text-base font-extrabold text-navy-900">
                {policy?.cooling_off_days ?? "—"} Days
              </p>
            </div>
            <div className="rounded-xl border border-border/75 bg-blue-wash/50 p-3">
              <p className="text-[11px] font-semibold text-muted-foreground">Proposal Validity</p>
              <p className="mt-1 text-base font-extrabold text-navy-900">
                {policy?.proposal_validity_hours ?? "—"} Hours
              </p>
            </div>
            <div className="rounded-xl border border-border/75 bg-blue-wash/50 p-3">
              <p className="text-[11px] font-semibold text-muted-foreground">Guardrails</p>
              <p className="mt-1 text-xs font-bold text-navy-900">
                Fee Check: {policy?.require_fee_clearance ? "On" : "Off"} · Gender:{" "}
                {policy?.enforce_gender_policy ? "Strict" : "Relaxed"}
              </p>
            </div>
          </div>
        </section>

        {/* Immutable Audit Logs Explorer */}
        <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
          <div className="mb-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <FileClock className="size-4 text-lpu-orange" />
              <h2 className="text-sm font-bold text-navy-900">
                Immutable Audit Log ({logsList.length})
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Search summary, actor, entity…"
                  className="rounded-xl border border-input bg-background py-1.5 pr-3 pl-8 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
                />
              </div>
              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                className="rounded-xl border border-input bg-background px-3 py-1.5 text-xs font-semibold text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
              >
                <option value="">All Actions</option>
                <option value="USER_CREATED">USER_CREATED</option>
                <option value="USER_UPDATED">USER_UPDATED</option>
                <option value="POLICY_UPDATED">POLICY_UPDATED</option>
                <option value="MATCHING_RUN">MATCHING_RUN</option>
                <option value="APPROVAL_APPROVED">APPROVAL_APPROVED</option>
                <option value="APPROVAL_REJECTED">APPROVAL_REJECTED</option>
                <option value="APPROVAL_ESCALATED">APPROVAL_ESCALATED</option>
              </select>
            </div>
          </div>

          {logsLoading ? (
            <div className="flex h-36 items-center justify-center text-xs text-muted-foreground">
              <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
              <span>Loading audit logs…</span>
            </div>
          ) : logsList.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-blue-wash/50 p-6 text-center text-xs text-muted-foreground">
              No audit events match the active filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border text-[11px] font-bold text-muted-foreground uppercase">
                    <th className="py-2 pr-3">Timestamp</th>
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2 pr-3">Actor</th>
                    <th className="py-2 pr-3">Entity</th>
                    <th className="py-2">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {logsList.map((entry) => (
                    <tr key={entry.id} className="hover:bg-blue-wash/40">
                      <td className="py-2 pr-3 whitespace-nowrap text-muted-foreground">
                        {formatDateTime(entry.created_at, "—")}
                      </td>
                      <td className="py-2 pr-3">
                        <span className="rounded-full bg-blue-tint px-2 py-0.5 text-[10px] font-bold text-brand-blue">
                          {entry.action}
                        </span>
                      </td>
                      <td className="py-2 pr-3">
                        <p className="font-semibold text-navy-900">{entry.actor_name}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {entry.actor_role || "SYSTEM"}
                        </p>
                      </td>
                      <td className="py-2 pr-3 font-mono text-[11px] text-navy-900">
                        {entry.entity_type}#{entry.entity_id}
                      </td>
                      <td className="py-2 text-navy-900">{entry.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
}
