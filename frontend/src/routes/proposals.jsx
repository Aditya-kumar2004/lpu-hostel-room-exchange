import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  GitCompareArrows,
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

export const Route = createFileRoute("/proposals")({
  head: () => ({
    meta: [{ title: "My Proposals – LPU Hostel Exchange" }, { name: "robots", content: "noindex" }],
  }),
  component: MyProposalsPage,
});

const CYCLE_LABEL = {
  DIRECT: "2-Party Direct Swap",
  CYCLE_3: "3-Party Rotation",
  CYCLE_4: "4-Party Rotation",
  CYCLE_5: "5-Party Rotation",
};

const PROPOSAL_STATUS_STYLE = {
  PENDING_ACCEPTANCE: "bg-amber-50 text-amber-800 border-amber-200",
  PENDING_WARDEN_APPROVAL: "bg-blue-tint text-brand-blue border-brand-blue/25",
  PENDING_CHIEF_WARDEN_APPROVAL: "bg-violet-50 text-violet-700 border-violet-200",
  APPROVED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  REJECTED: "bg-rose-50 text-rose-700 border-rose-200",
  CANCELLED: "bg-slate-100 text-slate-600 border-slate-200",
  EXPIRED: "bg-slate-100 text-slate-500 border-slate-200",
};

const CONSENT_BADGE = {
  PENDING: "bg-amber-50 text-amber-700",
  ACCEPTED: "bg-emerald-50 text-emerald-700",
  DECLINED: "bg-rose-50 text-rose-700",
  EXPIRED: "bg-slate-100 text-slate-500",
};

function ProposalCard({ proposal, currentUserId, busy, onAccept, onDecline }) {
  const [remarks, setRemarks] = useState("");
  const [confirmDecline, setConfirmDecline] = useState(false);

  const participants = Array.isArray(proposal.participants) ? proposal.participants : [];
  const myPart = participants.find((p) => p.student === currentUserId);
  const needsMyAction =
    proposal.status === "PENDING_ACCEPTANCE" && myPart?.response_status === "PENDING";

  return (
    <article className="rounded-2xl border border-border/90 bg-card p-4 text-xs shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-extrabold text-navy-900">{proposal.proposal_code}</span>
          <span className="rounded-full bg-blue-tint px-2.5 py-0.5 text-[10px] font-bold text-brand-blue">
            {CYCLE_LABEL[proposal.proposal_type] ?? proposal.proposal_type}
          </span>
          {proposal.is_cross_hostel && (
            <span className="rounded-full bg-violet-50 px-2.5 py-0.5 text-[10px] font-bold text-violet-700">
              Cross-Hostel (Chief Warden)
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-full bg-blue-wash px-2 py-0.5 text-[10px] font-bold text-navy-900">
            {proposal.accepted_count ?? 0}/{proposal.total_participants ?? participants.length}{" "}
            Accepted
          </span>
          <span
            className={cn(
              "rounded-full border px-2.5 py-0.5 text-[10px] font-bold",
              PROPOSAL_STATUS_STYLE[proposal.status] ?? "border-border bg-slate-100 text-slate-700",
            )}
          >
            {proposal.status.replaceAll("_", " ")}
          </span>
        </div>
      </div>

      <p className="mt-1 text-[11px] text-muted-foreground">
        Acceptance deadline: {formatDateTime(proposal.expires_at)}
        {proposal.all_accepted_at
          ? ` · All accepted ${formatDateTime(proposal.all_accepted_at)}`
          : ""}
      </p>

      {myPart && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-lpu-orange/25 bg-lpu-orange/10 px-3.5 py-2.5">
          <div>
            <p className="text-[10px] font-bold tracking-wide text-lpu-orange uppercase">
              Your Assigned Move
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs font-extrabold text-navy-900">
              <span>
                {myPart.from_room_detail?.hostel_code} · Room {myPart.from_room_detail?.room_number}
              </span>
              <ArrowRight className="size-3.5 text-lpu-orange" />
              <span className="text-brand-blue">
                {myPart.to_room_detail?.hostel_code} · Room {myPart.to_room_detail?.room_number}
              </span>
            </p>
          </div>
          <span
            className={cn(
              "rounded-full px-2.5 py-0.5 text-[10px] font-bold",
              CONSENT_BADGE[myPart.response_status] ?? "bg-slate-100 text-slate-600",
            )}
          >
            Your Status: {myPart.response_status}
          </span>
        </div>
      )}

      {/* Full Cycle Participants */}
      <div className="mt-3 space-y-1.5">
        <p className="text-[11px] font-bold text-navy-900">Cycle Participants</p>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {participants.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-blue-wash/55 px-3 py-2"
            >
              <div className="min-w-0">
                <p className="truncate font-bold text-navy-900">
                  #{p.sequence_order + 1} · {p.student_name}
                  {p.student === currentUserId ? " (You)" : ""}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {p.from_room_detail?.hostel_code} {p.from_room_detail?.room_number} →{" "}
                  {p.to_room_detail?.hostel_code} {p.to_room_detail?.room_number}
                </p>
              </div>
              <span
                className={cn(
                  "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                  CONSENT_BADGE[p.response_status] ?? "bg-slate-100 text-slate-600",
                )}
              >
                {p.response_status}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Response Actions */}
      {needsMyAction ? (
        <div className="mt-3 space-y-2 border-t border-border/75 pt-3">
          <input
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Optional remarks for accepting or declining this swap…"
            className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            {confirmDecline ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-rose-700">
                  Declining cancels the entire cycle for all participants. Confirm?
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    onDecline(proposal.id, remarks);
                    setConfirmDecline(false);
                  }}
                  className="cursor-pointer rounded-full bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  Confirm Decline
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDecline(false)}
                  className="cursor-pointer rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-navy-900"
                >
                  Keep Open
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDecline(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-4 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
                >
                  <XCircle className="size-3.5" />
                  <span>Decline Proposal</span>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onAccept(proposal.id, remarks)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-lpu-orange px-5 py-1.5 text-xs font-bold text-primary-foreground shadow-sm transition hover:brightness-110 disabled:opacity-60"
                >
                  <CheckCircle2 className="size-3.5" />
                  <span>Accept Proposal</span>
                </button>
              </>
            )}
          </div>
        </div>
      ) : proposal.status === "PENDING_ACCEPTANCE" && myPart?.response_status === "ACCEPTED" ? (
        <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] font-semibold text-emerald-800">
          You have accepted this proposal. Waiting for the remaining participant(s) to respond
          before official approval begins.
        </div>
      ) : proposal.status === "PENDING_WARDEN_APPROVAL" ? (
        <div className="mt-3 flex items-center gap-1.5 rounded-xl border border-brand-blue/25 bg-blue-tint/70 px-3 py-2 text-[11px] font-semibold text-brand-blue">
          <ShieldCheck className="size-4 shrink-0" />
          <span>
            All participants accepted! Pending Hostel Warden review (then Chief Warden final
            approval). Room allocations remain unchanged until final approval.
          </span>
        </div>
      ) : proposal.status === "PENDING_CHIEF_WARDEN_APPROVAL" ? (
        <div className="mt-3 flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50/75 px-3 py-2 text-[11px] font-semibold text-violet-800">
          <ShieldCheck className="size-4 shrink-0" />
          <span>
            {proposal.is_cross_hostel
              ? "All participants accepted! Cross-hostel swap is pending Chief Warden final approval."
              : "Approved by Hostel Warden! Forwarded to Chief Warden for final approval."}
          </span>
        </div>
      ) : proposal.status === "APPROVED" ? (
        <div className="mt-3 flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-[11px] font-semibold text-emerald-800">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>
            Final approval recorded! Your room allocation and student portal profile have been
            updated.
          </span>
        </div>
      ) : null}

      {Array.isArray(proposal.approvals) && proposal.approvals.length > 0 && (
        <div className="mt-2.5 space-y-1 border-t border-border/70 pt-2">
          {proposal.approvals.map((apv) => (
            <div
              key={apv.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-blue-wash/55 px-2.5 py-1.5 text-[11px]"
            >
              <span className="font-semibold text-navy-900">
                {apv.approver_role === "CHIEF_WARDEN" ? "Chief Warden" : "Hostel Warden"}{" "}
                {apv.approver_name} — {apv.decision}
              </span>
              <span className="text-muted-foreground">{apv.remarks}</span>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

/** Student Multi-Party Match Proposals acceptance & tracking workspace. */
function MyProposalsPage() {
  const displayUser = useLiveProfile();
  const queryClient = useQueryClient();
  const [filterTab, setFilterTab] = useState("ALL");

  const { data: proposals, isLoading } = useQuery({
    queryKey: ["exchange-proposals", displayUser?.id],
    queryFn: () => exchangeService.listProposals(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const acceptMutation = useMutation({
    mutationFn: ({ id, remarks }) => exchangeService.acceptProposal(id, { remarks }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["exchange-proposals"] });
      queryClient.invalidateQueries({ queryKey: ["my-exchange-requests"] });
      queryClient.invalidateQueries({ queryKey: ["my-allocations"] });
      queryClient.invalidateQueries({ queryKey: ["my-profile"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      toast.success(
        updated.status === "PENDING_ACCEPTANCE"
          ? `Accepted ${updated.proposal_code}. Waiting for remaining participants.`
          : `All participants accepted ${updated.proposal_code}! Forwarded to ${updated.is_cross_hostel ? "Chief Warden" : "Hostel Warden"} for approval.`,
      );
    },
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: ["exchange-proposals"] });
      toast.error(extractApiError(err, "Could not accept proposal."));
    },
  });

  const declineMutation = useMutation({
    mutationFn: ({ id, remarks }) => exchangeService.declineProposal(id, { remarks }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["exchange-proposals"] });
      queryClient.invalidateQueries({ queryKey: ["my-exchange-requests"] });
      queryClient.invalidateQueries({ queryKey: ["my-eligibility"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      toast.info(
        `Declined ${updated.proposal_code}. The proposal was closed and valid open requests returned to the matching pool.`,
      );
    },
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: ["exchange-proposals"] });
      toast.error(extractApiError(err, "Could not decline proposal."));
    },
  });

  const proposalsList = useMemo(() => (Array.isArray(proposals) ? proposals : []), [proposals]);

  const actionNeededCount = proposalsList.filter(
    (p) =>
      p.status === "PENDING_ACCEPTANCE" &&
      p.participants?.some(
        (part) => part.student === displayUser?.id && part.response_status === "PENDING",
      ),
  ).length;
  const acceptedWaitingCount = proposalsList.filter(
    (p) =>
      p.status === "PENDING_ACCEPTANCE" &&
      p.participants?.some(
        (part) => part.student === displayUser?.id && part.response_status === "ACCEPTED",
      ),
  ).length;
  const inApprovalCount = proposalsList.filter((p) =>
    ["PENDING_WARDEN_APPROVAL", "PENDING_CHIEF_WARDEN_APPROVAL"].includes(p.status),
  ).length;
  const closedCount = proposalsList.filter((p) =>
    ["APPROVED", "REJECTED", "CANCELLED", "EXPIRED"].includes(p.status),
  ).length;

  const filtered = useMemo(() => {
    return proposalsList.filter((p) => {
      if (filterTab === "ACTION") {
        return (
          p.status === "PENDING_ACCEPTANCE" &&
          p.participants?.some(
            (part) => part.student === displayUser?.id && part.response_status === "PENDING",
          )
        );
      }
      if (filterTab === "APPROVAL") {
        return ["PENDING_WARDEN_APPROVAL", "PENDING_CHIEF_WARDEN_APPROVAL"].includes(p.status);
      }
      if (filterTab === "CLOSED") {
        return ["APPROVED", "REJECTED", "CANCELLED", "EXPIRED"].includes(p.status);
      }
      return true;
    });
  }, [proposalsList, filterTab, displayUser?.id]);

  const stats = [
    {
      label: "Action Required",
      value: actionNeededCount,
      icon: Clock,
      tone: "bg-lpu-orange/15 text-lpu-orange",
    },
    {
      label: "Waiting Peers",
      value: acceptedWaitingCount,
      icon: GitCompareArrows,
      tone: "bg-blue-tint text-brand-blue",
    },
    {
      label: "In Approval Queue",
      value: inApprovalCount,
      icon: ShieldCheck,
      tone: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Closed / History",
      value: closedCount,
      icon: Repeat,
      tone: "bg-violet-50 text-violet-600",
    },
  ];

  const busy = acceptMutation.isPending || declineMutation.isPending;

  return (
    <DashboardLayout roles={["STUDENT"]} title="My Proposals" hideHeader compact>
      <div className="space-y-3">
        <OverviewHeroBanner
          eyebrow="Multi-Party Consent"
          greetingPrefix="My Match"
          highlight="Proposals"
          badge={
            actionNeededCount > 0 ? `${actionNeededCount} Pending Your Reply` : "All Caught Up"
          }
          subtitle="All participants must accept a cycle before Warden or Chief Warden approval; one decline cancels it."
        />

        <OverviewStatGrid stats={stats} />

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/90 bg-card px-4 py-2.5 shadow-sm">
          <div className="flex flex-wrap gap-1.5">
            {[
              ["ALL", `All (${proposalsList.length})`],
              ["ACTION", `Action Required (${actionNeededCount})`],
              ["APPROVAL", `In Approval (${inApprovalCount})`],
              ["CLOSED", `Closed (${closedCount})`],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterTab(key)}
                className={cn(
                  "cursor-pointer rounded-full px-3 py-1 text-xs font-bold transition",
                  filterTab === key
                    ? "bg-lpu-orange text-primary-foreground shadow-xs"
                    : "bg-blue-wash/75 text-navy-900 hover:bg-blue-tint",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <Link
            to="/matches"
            className="text-xs font-semibold text-brand-blue hover:text-lpu-orange"
          >
            Back to Matching Results →
          </Link>
        </div>

        {isLoading ? (
          <div className="flex h-48 items-center justify-center rounded-2xl border border-border/90 bg-card text-xs text-muted-foreground">
            <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
            <span>Loading your match proposals…</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card px-4 py-12 text-center text-xs text-muted-foreground">
            <p className="font-bold text-navy-900">No proposals in this view</p>
            <p className="mt-1">
              Submit an exchange request or run Matching Results to discover direct or multi-party
              swaps.
            </p>
            <div className="mt-3 flex justify-center gap-2">
              <Link
                to="/matches"
                className="rounded-full bg-lpu-orange px-4 py-1.5 text-xs font-bold text-primary-foreground"
              >
                Open Matching Results
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((proposal) => (
              <ProposalCard
                key={proposal.id}
                proposal={proposal}
                currentUserId={displayUser?.id}
                busy={busy}
                onAccept={(id, remarks) => acceptMutation.mutate({ id, remarks })}
                onDecline={(id, remarks) => declineMutation.mutate({ id, remarks })}
              />
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
