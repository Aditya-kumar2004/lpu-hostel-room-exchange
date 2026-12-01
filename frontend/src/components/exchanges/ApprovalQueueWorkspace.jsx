import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  History,
  Loader2,
  Repeat,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { OverviewHeroBanner, OverviewStatGrid } from "@/components/dashboard/OverviewPrimitives";
import { extractApiError, formatDateTime } from "@/lib/formatters";
import { useLiveProfile } from "@/lib/useLiveProfile";
import { cn } from "@/lib/utils";
import { exchangeService } from "@/services/exchangeService";

const DECISION_BADGE = {
  APPROVED: "bg-emerald-50 text-emerald-700",
  REJECTED: "bg-rose-50 text-rose-700",
  ESCALATED: "bg-violet-50 text-violet-700",
};

const PROPOSAL_BADGE = {
  PENDING_ACCEPTANCE: "bg-amber-50 text-amber-800",
  PENDING_WARDEN_APPROVAL: "bg-blue-tint text-brand-blue",
  PENDING_CHIEF_WARDEN_APPROVAL: "bg-violet-50 text-violet-700",
  APPROVED: "bg-emerald-50 text-emerald-700",
  REJECTED: "bg-rose-50 text-rose-700",
  CANCELLED: "bg-slate-100 text-slate-600",
  EXPIRED: "bg-slate-100 text-slate-500",
};

function ApprovalProposalCard({ proposal, userRole, busy, onDecide }) {
  const [remarks, setRemarks] = useState("");
  const participants = Array.isArray(proposal.participants) ? proposal.participants : [];
  const priorApprovals = Array.isArray(proposal.approvals) ? proposal.approvals : [];

  const canActAsWarden =
    userRole === "WARDEN" &&
    proposal.status === "PENDING_WARDEN_APPROVAL" &&
    !proposal.is_cross_hostel;
  const canActAsChief =
    userRole === "CHIEF_WARDEN" && proposal.status === "PENDING_CHIEF_WARDEN_APPROVAL";
  const canAct = canActAsWarden || canActAsChief;

  const submitDecision = (action) => {
    const trimmed = remarks.trim();
    if (!trimmed) {
      toast.error("Please enter official remarks before recording your decision.");
      return;
    }
    onDecide({ id: proposal.id, action, remarks: trimmed });
  };

  return (
    <article className="rounded-2xl border border-border/90 bg-card p-4 text-xs shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-extrabold text-navy-900">{proposal.proposal_code}</span>
          <span className="rounded-full bg-blue-tint px-2.5 py-0.5 text-[10px] font-bold text-brand-blue">
            {proposal.cycle_length}-Party
          </span>
          {proposal.is_cross_hostel && (
            <span className="rounded-full bg-violet-50 px-2.5 py-0.5 text-[10px] font-bold text-violet-700">
              Cross-Hostel
            </span>
          )}
        </div>

        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-[10px] font-bold",
            PROPOSAL_BADGE[proposal.status] ?? "bg-slate-100 text-slate-700",
          )}
        >
          {proposal.status.replaceAll("_", " ")}
        </span>
      </div>

      <p className="mt-1 text-[11px] text-muted-foreground">
        All accepted: {formatDateTime(proposal.all_accepted_at, "Pending participant consent")}
      </p>

      <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
        {participants.map((p) => (
          <div
            key={p.id}
            className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-blue-wash/60 px-3 py-2"
          >
            <div className="min-w-0">
              <p className="truncate font-bold text-navy-900">
                #{p.sequence_order + 1} · {p.student_name} ({p.student_reg_no || "—"})
              </p>
              <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-muted-foreground">
                <span>
                  {p.from_room_detail?.hostel_code} {p.from_room_detail?.room_number}
                </span>
                <ArrowRight className="size-3 shrink-0 text-lpu-orange" />
                <span className="font-semibold text-brand-blue">
                  {p.to_room_detail?.hostel_code} {p.to_room_detail?.room_number}
                </span>
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
              {p.response_status}
            </span>
          </div>
        ))}
      </div>

      {priorApprovals.length > 0 && (
        <div className="mt-3 space-y-1 rounded-xl border border-border/80 bg-blue-wash/40 p-2.5">
          <p className="text-[10px] font-bold tracking-wide text-muted-foreground uppercase">
            Decision Trail
          </p>
          {priorApprovals.map((apv) => (
            <div
              key={apv.id}
              className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
            >
              <span>
                <strong className="text-navy-900">{apv.approver_name}</strong> ({apv.approver_role}
                ): {apv.remarks}
              </span>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[10px] font-bold",
                  DECISION_BADGE[apv.decision] ?? "bg-slate-100 text-slate-600",
                )}
              >
                {apv.decision}
              </span>
            </div>
          ))}
        </div>
      )}

      {canAct && (
        <div className="mt-3 space-y-2 border-t border-border/75 pt-3">
          <input
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Required approval/rejection/escalation remarks…"
            className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            {canActAsWarden && (
              <button
                type="button"
                disabled={busy}
                onClick={() => submitDecision("escalate")}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-3.5 py-1.5 text-xs font-bold text-violet-700 transition hover:bg-violet-100 disabled:opacity-60"
              >
                <ArrowUpRight className="size-3.5" />
                <span>Escalate to Chief Warden</span>
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => submitDecision("reject")}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
            >
              <XCircle className="size-3.5" />
              <span>Reject</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => submitDecision("approve")}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-lpu-orange px-4 py-1.5 text-xs font-bold text-primary-foreground shadow-sm transition hover:brightness-110 disabled:opacity-60"
            >
              <CheckCircle2 className="size-3.5" />
              <span>Approve Swap</span>
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

/** Shared Approval Queue, Cross-Hostel Review & Approval History workspace. */
export function ApprovalQueueWorkspace({ initialTab = "QUEUE" }) {
  const displayUser = useLiveProfile();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState(initialTab);

  const { data: proposals, isLoading: propLoading } = useQuery({
    queryKey: ["exchange-proposals", displayUser?.id],
    queryFn: () => exchangeService.listProposals(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: approvalRecords, isLoading: histLoading } = useQuery({
    queryKey: ["exchange-approval-records", displayUser?.id],
    queryFn: () => exchangeService.listApprovalRecords(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const decisionMutation = useMutation({
    mutationFn: ({ id, action, remarks }) => {
      if (action === "approve") return exchangeService.approveProposal(id, { remarks });
      if (action === "reject") return exchangeService.rejectProposal(id, { remarks });
      return exchangeService.escalateProposal(id, { remarks });
    },
    onSuccess: (updated, vars) => {
      queryClient.invalidateQueries({ queryKey: ["exchange-proposals"] });
      queryClient.invalidateQueries({ queryKey: ["exchange-approval-records"] });
      queryClient.invalidateQueries({ queryKey: ["exchange-transfers"] });
      queryClient.invalidateQueries({ queryKey: ["my-allocations"] });
      queryClient.invalidateQueries({ queryKey: ["warden-proposals"] });
      queryClient.invalidateQueries({ queryKey: ["warden-allocations"] });
      queryClient.invalidateQueries({ queryKey: ["warden-rooms"] });
      queryClient.invalidateQueries({ queryKey: ["chief-proposals"] });
      queryClient.invalidateQueries({ queryKey: ["chief-warden-allocations"] });
      queryClient.invalidateQueries({ queryKey: ["admin-allocations"] });
      queryClient.invalidateQueries({ queryKey: ["admin-rooms"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      toast.success(
        vars.action === "approve"
          ? `Approved & atomically executed transfer for ${updated.proposal_code}.`
          : vars.action === "reject"
            ? `Rejected proposal ${updated.proposal_code}.`
            : `Escalated ${updated.proposal_code} to Chief Warden.`,
      );
    },
    onError: (err) => {
      toast.error(extractApiError(err, "Could not record approval decision."));
    },
  });

  const proposalsList = useMemo(() => (Array.isArray(proposals) ? proposals : []), [proposals]);
  const historyList = useMemo(
    () => (Array.isArray(approvalRecords) ? approvalRecords : []),
    [approvalRecords],
  );

  const actionableQueue = useMemo(() => {
    if (displayUser?.role === "WARDEN") {
      return proposalsList.filter(
        (p) => p.status === "PENDING_WARDEN_APPROVAL" && !p.is_cross_hostel,
      );
    }
    if (displayUser?.role === "CHIEF_WARDEN") {
      return proposalsList.filter((p) => p.status === "PENDING_CHIEF_WARDEN_APPROVAL");
    }
    return proposalsList.filter((p) =>
      ["PENDING_WARDEN_APPROVAL", "PENDING_CHIEF_WARDEN_APPROVAL"].includes(p.status),
    );
  }, [proposalsList, displayUser?.role]);

  const crossHostelList = useMemo(
    () => proposalsList.filter((p) => p.is_cross_hostel),
    [proposalsList],
  );

  const approvedCount = historyList.filter((a) => a.decision === "APPROVED").length;
  const escalatedCount = historyList.filter((a) => a.decision === "ESCALATED").length;
  const rejectedCount = historyList.filter((a) => a.decision === "REJECTED").length;

  const stats = [
    {
      label: "Pending Review",
      value: actionableQueue.length,
      icon: Clock,
      tone: "bg-lpu-orange/15 text-lpu-orange",
    },
    {
      label: "Approved",
      value: approvedCount,
      icon: CheckCircle2,
      tone: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Escalated",
      value: escalatedCount,
      icon: ArrowUpRight,
      tone: "bg-violet-50 text-violet-600",
    },
    {
      label: "Rejected",
      value: rejectedCount,
      icon: XCircle,
      tone: "bg-rose-50 text-rose-500",
    },
  ];

  const displayedProposals =
    activeTab === "QUEUE"
      ? actionableQueue
      : activeTab === "CROSS"
        ? crossHostelList
        : proposalsList;

  return (
    <DashboardLayout
      roles={["WARDEN", "CHIEF_WARDEN", "HOSTEL_ADMIN"]}
      title="Approval Governance"
      hideHeader
      compact
    >
      <div className="space-y-3">
        <OverviewHeroBanner
          eyebrow={
            displayUser?.role === "WARDEN"
              ? `Warden Approval (${displayUser.hostel || "Hostel"})`
              : "Chief Warden & Campus Governance"
          }
          greetingPrefix="Exchange"
          highlight="Approvals"
          badge={
            actionableQueue.length > 0
              ? `${actionableQueue.length} Awaiting Decision`
              : "Queue Clear"
          }
          subtitle="Review fully accepted swap cycles, approve with mandatory remarks, or escalate within authority boundaries."
        />

        <OverviewStatGrid stats={stats} />

        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-border/90 bg-card px-4 py-2.5 shadow-sm">
          {[
            ["QUEUE", `Pending Queue (${actionableQueue.length})`, ClipboardCheck],
            ["CROSS", `Cross-Hostel (${crossHostelList.length})`, Repeat],
            ["ALL", `All Scoped Proposals (${proposalsList.length})`, ShieldCheck],
            ["HISTORY", `Approval History (${historyList.length})`, History],
          ].map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition",
                activeTab === key
                  ? "bg-lpu-orange text-primary-foreground shadow-xs"
                  : "bg-blue-wash/75 text-navy-900 hover:bg-blue-tint",
              )}
            >
              <Icon className="size-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {activeTab === "HISTORY" ? (
          <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
            {histLoading ? (
              <div className="flex h-40 items-center justify-center text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
                <span>Loading approval history…</span>
              </div>
            ) : historyList.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-blue-wash/50 px-4 py-10 text-center text-xs text-muted-foreground">
                No approval, rejection, or escalation decisions recorded in your scope yet.
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                {historyList.map((row) => (
                  <div
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-blue-wash/45 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-navy-900">{row.proposal_code}</span>
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[10px] font-bold",
                            DECISION_BADGE[row.decision] ?? "bg-slate-100 text-slate-600",
                          )}
                        >
                          {row.decision}
                        </span>
                        {row.hostel_code && (
                          <span className="text-[11px] font-semibold text-brand-blue">
                            {row.hostel_code}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-navy-900">{row.remarks}</p>
                      <p className="text-[11px] text-muted-foreground">
                        By {row.approver_name} ({row.approver_role}) ·{" "}
                        {formatDateTime(row.decided_at)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : propLoading ? (
          <div className="flex h-40 items-center justify-center rounded-2xl border border-border/90 bg-card text-xs text-muted-foreground">
            <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
            <span>Loading scoped proposals…</span>
          </div>
        ) : displayedProposals.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card px-4 py-12 text-center text-xs text-muted-foreground">
            No proposals currently require attention in this tab.
          </div>
        ) : (
          <div className="space-y-3">
            {displayedProposals.map((proposal) => (
              <ApprovalProposalCard
                key={proposal.id}
                proposal={proposal}
                userRole={displayUser?.role}
                busy={decisionMutation.isPending}
                onDecide={(payload) => decisionMutation.mutate(payload)}
              />
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
