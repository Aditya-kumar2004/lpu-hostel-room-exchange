import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileClock,
  Loader2,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { OverviewHeroBanner, OverviewStatGrid } from "@/components/dashboard/OverviewPrimitives";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { extractApiError, formatDateTime } from "@/lib/formatters";
import { useLiveProfile } from "@/lib/useLiveProfile";
import { cn } from "@/lib/utils";
import { exchangeService } from "@/services/exchangeService";
import { policyService } from "@/services/policyService";

export const Route = createFileRoute("/policies")({
  head: () => ({
    meta: [
      { title: "Policy Configuration – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PolicyConfigurationPage,
});

const DEFAULT_POLICY_FORM = {
  max_chain_length: 5,
  allow_direct_swaps: true,
  cooling_off_days: 30,
  proposal_validity_hours: 48,
  request_validity_days: 30,
  max_active_requests_per_student: 1,
  require_fee_clearance: true,
  require_no_disciplinary_hold: true,
  allow_cross_hostel_exchanges: true,
  enforce_gender_policy: true,
  enforce_same_room_type: false,
  auto_expire_stale_requests: true,
};

const POLICY_TOGGLES = [
  {
    key: "require_fee_clearance",
    label: "Require Fee Clearance",
    hint: "Block requests if student has pending hostel/mess dues.",
  },
  {
    key: "require_no_disciplinary_hold",
    label: "Require Clean Disciplinary Standing",
    hint: "Block students with an active disciplinary hold.",
  },
  {
    key: "allow_cross_hostel_exchanges",
    label: "Allow Cross-Hostel Exchanges",
    hint: "Permit Chief Warden-supervised swaps across hostels.",
  },
  {
    key: "enforce_gender_policy",
    label: "Enforce Hostel Gender Policy",
    hint: "Prevent Boys/Girls hostel cross-assignment unless Co-ed.",
  },
  {
    key: "enforce_same_room_type",
    label: "Enforce Same Room Type",
    hint: "Restrict swaps to matching Single/Double/Triple tiers.",
  },
  {
    key: "allow_direct_swaps",
    label: "Allow 2-Party Direct Swaps",
    hint: "Enable direct 1-to-1 room swaps during matching.",
  },
];

function StandingRow({ row, busy, onUpdate }) {
  const [feeInput, setFeeInput] = useState(row.outstanding_fee_amount ?? "0.00");
  const hasHold = !row.fee_cleared || row.has_disciplinary_hold || row.manual_block;

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border/80 bg-card px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="truncate font-bold text-navy-900">{row.student_name}</p>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[10px] font-bold",
              hasHold ? "bg-rose-50 text-rose-600" : "bg-emerald-50 text-emerald-700",
            )}
          >
            {hasHold ? "Hold Active" : "Eligible Standing"}
          </span>
        </div>
        <p className="truncate text-[11px] text-muted-foreground">
          {row.student_reg_no ? `${row.student_reg_no} · ` : ""}
          {row.hostel || "No Hostel"} {row.room ? `(${row.room})` : ""} · {row.student_email}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex items-center gap-1 rounded-lg border border-input bg-background px-2 py-1">
          <span className="text-[10px] font-semibold text-muted-foreground">INR</span>
          <input
            type="number"
            min="0"
            step="50"
            aria-label={`Outstanding fee for ${row.student_email}`}
            value={feeInput}
            onChange={(e) => setFeeInput(e.target.value)}
            className="w-16 bg-transparent text-xs font-semibold text-navy-900 focus:outline-hidden"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              onUpdate(row.student_id, {
                outstanding_fee_amount: Number(feeInput || 0).toFixed(2),
                fee_cleared: Number(feeInput || 0) <= 0,
              })
            }
            className="cursor-pointer rounded bg-blue-tint px-1.5 py-0.5 text-[10px] font-bold text-brand-blue hover:bg-brand-blue hover:text-white disabled:opacity-60"
          >
            Set Dues
          </button>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() =>
            onUpdate(row.student_id, {
              has_disciplinary_hold: !row.has_disciplinary_hold,
              disciplinary_remarks: !row.has_disciplinary_hold
                ? row.disciplinary_remarks || "Disciplinary review hold placed by Hostel Admin."
                : "",
            })
          }
          className={cn(
            "cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-60",
            row.has_disciplinary_hold
              ? "border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
              : "border-border bg-blue-wash/70 text-navy-900 hover:border-lpu-orange",
          )}
        >
          {row.has_disciplinary_hold ? "Clear Disc. Hold" : "Place Disc. Hold"}
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() =>
            onUpdate(row.student_id, {
              manual_block: !row.manual_block,
              manual_block_reason: !row.manual_block
                ? row.manual_block_reason || "Administrative block."
                : "",
            })
          }
          className={cn(
            "cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-60",
            row.manual_block
              ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
              : "border-border bg-blue-wash/70 text-navy-900 hover:border-lpu-orange",
          )}
        >
          {row.manual_block ? "Unblock" : "Block Swap"}
        </button>
      </div>
    </div>
  );
}

/** Hostel Administrator Policy Configuration & Student Standing governance page. */
function PolicyConfigurationPage() {
  const displayUser = useLiveProfile();
  const queryClient = useQueryClient();

  const [overrides, setOverrides] = useState({});
  const [search, setSearch] = useState("");
  const [holdOnly, setHoldOnly] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);

  const { data: policy, isLoading: policyLoading } = useQuery({
    queryKey: ["policy-config"],
    queryFn: () => policyService.getPolicyConfig(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: standings, isLoading: standingsLoading } = useQuery({
    queryKey: ["student-standings", search, holdOnly],
    queryFn: () =>
      policyService.listStudentStandings({
        ...(search.trim() ? { search: search.trim() } : {}),
        ...(holdOnly ? { hold_only: "true" } : {}),
      }),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: auditLogs, isLoading: auditLoading } = useQuery({
    queryKey: ["exchange-audit-logs"],
    queryFn: () => exchangeService.listAuditLogs(),
    enabled: Boolean(displayUser && auditOpen),
    retry: false,
  });

  const form = useMemo(
    () => ({ ...DEFAULT_POLICY_FORM, ...(policy ?? {}), ...overrides }),
    [policy, overrides],
  );

  const savePolicyMutation = useMutation({
    mutationFn: (payload) => policyService.updatePolicyConfig(payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(["policy-config"], updated);
      queryClient.invalidateQueries({ queryKey: ["my-eligibility"] });
      queryClient.invalidateQueries({ queryKey: ["exchange-audit-logs"] });
      setOverrides({});
      toast.success("Campus exchange policy saved to PostgreSQL.");
    },
    onError: (err) => {
      toast.error(extractApiError(err, "Could not update policy configuration."));
    },
  });

  const standingMutation = useMutation({
    mutationFn: ({ studentId, payload }) => policyService.updateStudentStanding(studentId, payload),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["student-standings"] });
      queryClient.invalidateQueries({ queryKey: ["my-eligibility"] });
      queryClient.invalidateQueries({ queryKey: ["exchange-audit-logs"] });
      toast.success(`Updated eligibility standing for ${updated.student_name}.`);
    },
    onError: (err) => {
      toast.error(extractApiError(err, "Could not update student standing."));
    },
  });

  const standingsList = useMemo(() => (Array.isArray(standings) ? standings : []), [standings]);
  const auditList = useMemo(() => (Array.isArray(auditLogs) ? auditLogs : []), [auditLogs]);

  const handleSavePolicy = (e) => {
    e.preventDefault();
    savePolicyMutation.mutate({
      max_chain_length: Number(form.max_chain_length),
      cooling_off_days: Number(form.cooling_off_days),
      proposal_validity_hours: Number(form.proposal_validity_hours),
      request_validity_days: Number(form.request_validity_days),
      max_active_requests_per_student: Number(form.max_active_requests_per_student),
      allow_direct_swaps: Boolean(form.allow_direct_swaps),
      require_fee_clearance: Boolean(form.require_fee_clearance),
      require_no_disciplinary_hold: Boolean(form.require_no_disciplinary_hold),
      allow_cross_hostel_exchanges: Boolean(form.allow_cross_hostel_exchanges),
      enforce_gender_policy: Boolean(form.enforce_gender_policy),
      enforce_same_room_type: Boolean(form.enforce_same_room_type),
      auto_expire_stale_requests: Boolean(form.auto_expire_stale_requests),
    });
  };

  const holdsCount = standingsList.filter(
    (s) => !s.fee_cleared || s.has_disciplinary_hold || s.manual_block,
  ).length;

  const summaryStats = [
    {
      label: "Max Chain Length",
      value: `${form.max_chain_length}-Party`,
      icon: ShieldCheck,
      tone: "bg-lpu-orange/15 text-lpu-orange",
    },
    {
      label: "Cooling-Off Window",
      value: `${form.cooling_off_days} Days`,
      icon: Clock,
      tone: "bg-blue-tint text-brand-blue",
    },
    {
      label: "Proposal Validity",
      value: `${form.proposal_validity_hours} Hours`,
      icon: CheckCircle2,
      tone: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Active Student Holds",
      value: holdsCount,
      icon: ShieldAlert,
      tone: holdsCount > 0 ? "bg-rose-50 text-rose-600" : "bg-violet-50 text-violet-600",
    },
  ];

  return (
    <DashboardLayout roles={["HOSTEL_ADMIN"]} title="Policy Configuration" hideHeader compact>
      <div className="space-y-3">
        <OverviewHeroBanner
          eyebrow="Governance & Rules Engine"
          greetingPrefix="Exchange"
          highlight="Policies"
          badge="PostgreSQL Live"
          subtitle="Configure cycle limits, cooling-off periods, fee/disciplinary gates, and inspect student standings."
        />

        <OverviewStatGrid stats={summaryStats} />

        <div className="grid gap-3 lg:grid-cols-[1.05fr_1.35fr]">
          {/* Exchange Rules Form */}
          <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-3">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <ShieldCheck className="size-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-navy-900">Campus Exchange Policy</h2>
                  {policy?.updated_at && (
                    <p className="text-[11px] text-muted-foreground">
                      Updated {formatDateTime(policy.updated_at)}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAuditOpen(true)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-blue-wash/70 px-2.5 py-1.5 text-xs font-semibold text-brand-blue transition hover:border-lpu-orange hover:text-lpu-orange"
              >
                <FileClock className="size-3.5" />
                <span>Audit Logs</span>
              </button>
            </div>

            {policyLoading ? (
              <div className="flex h-48 items-center justify-center text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
                <span>Loading policy configuration…</span>
              </div>
            ) : (
              <form onSubmit={handleSavePolicy} className="space-y-3">
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-navy-900">Max Chain Length (3–5)</span>
                    <select
                      value={form.max_chain_length}
                      onChange={(e) =>
                        setOverrides((o) => ({ ...o, max_chain_length: Number(e.target.value) }))
                      }
                      className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs font-semibold text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
                    >
                      <option value={3}>3-Party Max Cycle</option>
                      <option value={4}>4-Party Max Cycle</option>
                      <option value={5}>5-Party Max Cycle</option>
                    </select>
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-navy-900">Cooling-Off Days</span>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      value={form.cooling_off_days}
                      onChange={(e) =>
                        setOverrides((o) => ({ ...o, cooling_off_days: e.target.value }))
                      }
                      className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs font-semibold text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
                    />
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-navy-900">Proposal Validity (Hours)</span>
                    <input
                      type="number"
                      min={1}
                      max={720}
                      value={form.proposal_validity_hours}
                      onChange={(e) =>
                        setOverrides((o) => ({ ...o, proposal_validity_hours: e.target.value }))
                      }
                      className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs font-semibold text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
                    />
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="font-semibold text-navy-900">Request Validity (Days)</span>
                    <input
                      type="number"
                      min={1}
                      max={180}
                      value={form.request_validity_days}
                      onChange={(e) =>
                        setOverrides((o) => ({ ...o, request_validity_days: e.target.value }))
                      }
                      className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs font-semibold text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
                    />
                  </label>
                </div>

                <div className="space-y-1.5">
                  {POLICY_TOGGLES.map((item) => (
                    <label
                      key={item.key}
                      className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border/80 bg-blue-wash/55 px-3 py-2 text-xs transition hover:border-lpu-orange/40"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-navy-900">{item.label}</p>
                        <p className="text-[11px] text-muted-foreground">{item.hint}</p>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(form[item.key])}
                        onChange={(e) =>
                          setOverrides((o) => ({ ...o, [item.key]: e.target.checked }))
                        }
                        className="size-4 accent-lpu-orange"
                      />
                    </label>
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={savePolicyMutation.isPending}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-lpu-orange py-2 text-xs font-bold text-primary-foreground shadow-sm transition hover:brightness-110 disabled:opacity-60"
                >
                  {savePolicyMutation.isPending ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Save className="size-3.5" />
                  )}
                  <span>Save Policy Configuration</span>
                </button>
              </form>
            )}
          </section>

          {/* Fee & Disciplinary Standing Management */}
          <section className="flex flex-col rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <Wallet className="size-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-navy-900">
                    Student Fee &amp; Disciplinary Standing
                  </h2>
                  <p className="text-[11px] text-muted-foreground">
                    Live eligibility holds checked before request creation and matching.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHoldOnly((v) => !v)}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1 text-[11px] font-bold transition",
                  holdOnly
                    ? "border-rose-300 bg-rose-50 text-rose-700"
                    : "border-border bg-blue-wash/70 text-navy-900 hover:border-lpu-orange",
                )}
              >
                {holdOnly ? "Showing Holds Only" : "Show Holds Only"}
              </button>
            </div>

            <div className="relative mb-3">
              <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student by name, reg no, or email…"
                className="w-full rounded-xl border border-input bg-background py-1.5 pr-3 pl-9 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
              />
            </div>

            {standingsLoading ? (
              <div className="flex h-48 items-center justify-center text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
                <span>Loading student standings…</span>
              </div>
            ) : standingsList.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-blue-wash/50 px-4 py-10 text-center text-xs text-muted-foreground">
                No matching student records found.
              </div>
            ) : (
              <div className="max-h-[430px] space-y-2 overflow-y-auto pr-1">
                {standingsList.map((row) => (
                  <StandingRow
                    key={`${row.student_id}-${row.outstanding_fee_amount}-${row.fee_cleared}`}
                    row={row}
                    busy={standingMutation.isPending}
                    onUpdate={(studentId, payload) =>
                      standingMutation.mutate({ studentId, payload })
                    }
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Audit Trail Drawer */}
      <Sheet open={auditOpen} onOpenChange={setAuditOpen}>
        <SheetContent side="right" className="flex w-full flex-col sm:max-w-lg">
          <SheetHeader>
            <SheetTitle className="text-navy-900">Governance Audit Trail</SheetTitle>
            <SheetDescription>
              Immutable log of policy updates, student holds, and exchange events.
            </SheetDescription>
          </SheetHeader>

          <div className="mt-4 flex-1 space-y-2 overflow-y-auto pr-1">
            {auditLoading ? (
              <div className="flex h-36 items-center justify-center text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
                <span>Loading audit entries…</span>
              </div>
            ) : auditList.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-blue-wash/50 px-4 py-10 text-center text-xs text-muted-foreground">
                No audit events recorded yet.
              </div>
            ) : (
              auditList.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-xl border border-border/90 bg-card p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-blue-tint px-2 py-0.5 text-[10px] font-bold text-brand-blue">
                      {entry.action}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {formatDateTime(entry.created_at)}
                    </span>
                  </div>
                  <p className="mt-1.5 font-semibold text-navy-900">{entry.summary}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                    <AlertTriangle className="size-3 text-lpu-orange" />
                    <span>
                      {entry.actor_name} ({entry.actor_role || "SYSTEM"})
                    </span>
                  </p>
                </div>
              ))
            )}
          </div>
        </SheetContent>
      </Sheet>
    </DashboardLayout>
  );
}
