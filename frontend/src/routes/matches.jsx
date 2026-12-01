import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  GitCompareArrows,
  Loader2,
  Play,
  Repeat,
  Search,
  Sparkles,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { OverviewHeroBanner, OverviewStatGrid } from "@/components/dashboard/OverviewPrimitives";
import { extractApiError, formatDateTime } from "@/lib/formatters";
import { useLiveProfile } from "@/lib/useLiveProfile";
import { cn } from "@/lib/utils";
import { exchangeService } from "@/services/exchangeService";

export const Route = createFileRoute("/matches")({
  head: () => ({
    meta: [
      { title: "Matching Results – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MatchingResultsPage,
});

const CYCLE_BADGE = {
  DIRECT: "2-Party Direct Swap",
  CYCLE_3: "3-Party Rotation",
  CYCLE_4: "4-Party Rotation",
  CYCLE_5: "5-Party Rotation",
};

function CycleHopStrip({ steps }) {
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
      {steps.map((step, idx) => (
        <div
          key={`${step.request_id ?? step.id ?? idx}`}
          className="flex items-center gap-1.5 rounded-lg border border-border/80 bg-blue-wash/75 px-2.5 py-1.5 text-[11px]"
        >
          <span className="font-bold text-navy-900">{step.student_name}</span>
          <span className="text-muted-foreground">
            ({step.from_hostel_code ?? step.from_room_detail?.hostel_code}{" "}
            {step.from_room_number ?? step.from_room_detail?.room_number})
          </span>
          <ArrowRight className="size-3 text-lpu-orange" />
          <span className="font-bold text-brand-blue">
            {step.to_hostel_code ?? step.to_room_detail?.hostel_code}{" "}
            {step.to_room_number ?? step.to_room_detail?.room_number}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Interactive Graph Matching Results & Match Proposal Viewer. */
function MatchingResultsPage() {
  const displayUser = useLiveProfile();
  const queryClient = useQueryClient();
  const [lastRun, setLastRun] = useState(null);

  const { data: requests } = useQuery({
    queryKey: ["my-exchange-requests", displayUser?.id],
    queryFn: () => exchangeService.listRequests(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: proposals, isLoading: proposalsLoading } = useQuery({
    queryKey: ["exchange-proposals", displayUser?.id],
    queryFn: () => exchangeService.listProposals(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const runMutation = useMutation({
    mutationFn: ({ dryRun }) => exchangeService.runMatchingEngine({ dry_run: dryRun }),
    onSuccess: (res) => {
      setLastRun(res);
      queryClient.invalidateQueries({ queryKey: ["exchange-proposals"] });
      queryClient.invalidateQueries({ queryKey: ["my-exchange-requests"] });
      queryClient.invalidateQueries({ queryKey: ["my-eligibility"] });
      if (res.dry_run) {
        toast.info(
          `Preview scanned ${res.open_requests_scanned} open request(s) in ${res.elapsed_ms}ms: ${res.cycles_found} cycle(s) available.`,
        );
      } else {
        toast.success(
          `Matching run complete (${res.elapsed_ms}ms): created ${res.proposals_created} proposal(s).`,
        );
      }
    },
    onError: (err) => {
      toast.error(extractApiError(err, "Could not execute matching engine."));
    },
  });

  const proposalsList = useMemo(() => (Array.isArray(proposals) ? proposals : []), [proposals]);
  const requestsList = useMemo(() => (Array.isArray(requests) ? requests : []), [requests]);
  const openCount = requestsList.filter((r) => r.status === "OPEN").length;

  const stats = [
    {
      label: "Open Requests",
      value: openCount,
      icon: Repeat,
      tone: "bg-blue-tint text-brand-blue",
    },
    {
      label: "Active Proposals",
      value: proposalsList.filter((p) => p.status.startsWith("PENDING")).length,
      icon: GitCompareArrows,
      tone: "bg-lpu-orange/15 text-lpu-orange",
    },
    {
      label: "Preview Cycles",
      value: lastRun ? lastRun.cycles_found : 0,
      icon: Sparkles,
      tone: "bg-violet-50 text-violet-600",
    },
    {
      label: "Last Run Time",
      value: lastRun ? `${lastRun.elapsed_ms} ms` : "Ready",
      icon: Clock,
      tone: "bg-emerald-50 text-emerald-600",
    },
  ];

  return (
    <DashboardLayout
      roles={["STUDENT", "WARDEN", "CHIEF_WARDEN", "HOSTEL_ADMIN"]}
      title="Matching Results"
      hideHeader
      compact
    >
      <div className="space-y-3">
        <OverviewHeroBanner
          eyebrow="Graph Cycle Engine"
          greetingPrefix="Matching"
          highlight="Results"
          badge="2 to 5-Party Cycles"
          subtitle="Run graph-based room swap detection for direct swaps and 3-, 4-, or 5-party cycles."
        />

        <OverviewStatGrid stats={stats} />

        {/* Engine Control Bar */}
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/90 bg-card px-4 py-3 shadow-sm">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-navy-900">Graph Cycle Matcher</h2>
            <p className="text-[11px] text-muted-foreground">
              Scans open eligible requests, checks policy limits &amp; avoids duplicate proposals.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={runMutation.isPending}
              onClick={() => runMutation.mutate({ dryRun: true })}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-blue-wash/75 px-3.5 py-2 text-xs font-bold text-navy-900 transition hover:border-lpu-orange disabled:opacity-60"
            >
              <Search className="size-3.5 text-brand-blue" />
              <span>Preview Cycles (Dry Run)</span>
            </button>
            <button
              type="button"
              disabled={runMutation.isPending}
              onClick={() => runMutation.mutate({ dryRun: false })}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-lpu-orange px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm transition hover:brightness-110 disabled:opacity-60"
            >
              {runMutation.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Play className="size-3.5" />
              )}
              <span>Find &amp; Create Matches</span>
            </button>
          </div>
        </section>

        <div className="grid gap-3 lg:grid-cols-2">
          {/* Preview / Latest Discovery Results */}
          <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-3">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <Sparkles className="size-4" />
                </span>
                <h2 className="text-sm font-bold text-navy-900">Latest Engine Run Output</h2>
              </div>
              {displayUser?.role === "STUDENT" && (
                <Link
                  to="/create-request"
                  className="text-xs font-semibold text-brand-blue hover:text-lpu-orange"
                >
                  New Request →
                </Link>
              )}
            </div>

            {!lastRun ? (
              <div className="rounded-xl border border-dashed border-border bg-blue-wash/50 px-4 py-10 text-center text-xs text-muted-foreground">
                Click <strong>Preview Cycles</strong> or <strong>Find &amp; Create Matches</strong>{" "}
                above to execute live graph cycle detection.
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="flex flex-wrap gap-2 rounded-xl border border-border/80 bg-blue-wash/60 px-3 py-2 text-[11px] font-semibold text-navy-900">
                  <span>Scanned: {lastRun.open_requests_scanned}</span>
                  <span>· Eligible: {lastRun.eligible_requests}</span>
                  <span>· Cycles: {lastRun.cycles_found}</span>
                  <span>· Created: {lastRun.proposals_created}</span>
                  <span>· Time: {lastRun.elapsed_ms} ms</span>
                </div>

                {lastRun.proposals.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-muted-foreground">
                    No new unmatched swap cycles formed right now.
                  </div>
                ) : (
                  <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
                    {lastRun.proposals.map((prop, idx) => (
                      <div
                        key={prop.cycle_signature ?? idx}
                        className="rounded-xl border border-border/90 bg-card p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-navy-900">
                            {prop.proposal_code || `Preview #${idx + 1}`}
                          </span>
                          <span className="rounded-full bg-lpu-orange/15 px-2 py-0.5 text-[10px] font-bold text-lpu-orange">
                            {CYCLE_BADGE[prop.proposal_type] ?? prop.proposal_type}
                          </span>
                        </div>
                        <CycleHopStrip steps={prop.steps ?? []} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Persisted Proposals List */}
          <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-3">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <CheckCircle2 className="size-4" />
                </span>
                <h2 className="text-sm font-bold text-navy-900">Generated Match Proposals</h2>
              </div>
              {displayUser?.role === "STUDENT" ? (
                <Link
                  to="/proposals"
                  className="text-xs font-semibold text-brand-blue hover:text-lpu-orange"
                >
                  Respond on My Proposals →
                </Link>
              ) : (
                <span className="text-[11px] font-semibold text-muted-foreground">
                  {proposalsList.length} total
                </span>
              )}
            </div>

            {proposalsLoading ? (
              <div className="flex h-44 items-center justify-center text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
                <span>Loading match proposals…</span>
              </div>
            ) : proposalsList.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-blue-wash/50 px-4 py-10 text-center text-xs text-muted-foreground">
                No match proposals exist for your scope yet.
              </div>
            ) : (
              <div className="max-h-[380px] space-y-2 overflow-y-auto pr-1">
                {proposalsList.map((proposal) => (
                  <div
                    key={proposal.id}
                    className="rounded-xl border border-border/90 bg-card p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-extrabold text-navy-900">
                          {proposal.proposal_code}
                        </span>
                        <span className="rounded-full bg-blue-tint px-2 py-0.5 text-[10px] font-bold text-brand-blue">
                          {CYCLE_BADGE[proposal.proposal_type] ?? proposal.proposal_type}
                        </span>
                        {proposal.is_cross_hostel && (
                          <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                            Cross-Hostel
                          </span>
                        )}
                      </div>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-bold",
                          proposal.status === "APPROVED"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-700",
                        )}
                      >
                        {proposal.status}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Valid until {formatDateTime(proposal.expires_at)}
                    </p>
                    <CycleHopStrip steps={proposal.participants ?? []} />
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
