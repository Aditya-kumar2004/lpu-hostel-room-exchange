import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CheckCircle2,
  GitCompareArrows,
  Loader2,
  Pencil,
  Plus,
  Repeat,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { OverviewHeroBanner, OverviewStatGrid } from "@/components/dashboard/OverviewPrimitives";
import { extractApiError, formatDateTime, formatRoomType } from "@/lib/formatters";
import { useLiveProfile } from "@/lib/useLiveProfile";
import { cn } from "@/lib/utils";
import { exchangeService } from "@/services/exchangeService";
import { hostelService } from "@/services/hostelService";

const STATUS_BADGE = {
  OPEN: "bg-blue-tint text-brand-blue",
  MATCHED: "bg-lpu-orange/15 text-lpu-orange",
  PENDING_APPROVAL: "bg-amber-50 text-amber-700",
  APPROVED: "bg-emerald-50 text-emerald-700",
  REJECTED: "bg-rose-50 text-rose-600",
  WITHDRAWN: "bg-slate-100 text-slate-600",
  EXPIRED: "bg-slate-100 text-slate-500",
  CANCELLED: "bg-slate-100 text-slate-500",
};

const EMPTY_FORM = {
  desired_room: "",
  preferred_hostel: "",
  preferred_block: "",
  preferred_room_type: "",
  allow_cross_hostel: false,
  reason: "",
};

function describeTarget(req) {
  if (req.desired_room_detail) {
    return `${req.desired_room_detail.hostel_code} · Room ${req.desired_room_detail.room_number} (${formatRoomType(req.desired_room_detail.room_type)})`;
  }
  const parts = [];
  if (req.preferred_hostel_detail) parts.push(req.preferred_hostel_detail.code);
  if (req.preferred_block_detail) parts.push(req.preferred_block_detail.name);
  if (req.preferred_room_type) parts.push(formatRoomType(req.preferred_room_type));
  if (parts.length > 0) return parts.join(" · ");
  return req.allow_cross_hostel ? "Any compatible campus room" : "Same-hostel swap";
}

/** Shared interactive Student Create-Request + My Requests workspace. */
export function StudentRequestsWorkspace({ focusCreate = false }) {
  const displayUser = useLiveProfile();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [statusFilter, setStatusFilter] = useState("");
  const [previewResult, setPreviewResult] = useState(null);

  const { data: eligibility } = useQuery({
    queryKey: ["my-eligibility", displayUser?.id],
    queryFn: () => exchangeService.getMyEligibility(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: requests, isLoading: reqLoading } = useQuery({
    queryKey: ["my-exchange-requests", displayUser?.id, statusFilter],
    queryFn: () =>
      exchangeService.listRequests(statusFilter ? { status: statusFilter } : undefined),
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

  const { data: blocks } = useQuery({
    queryKey: ["blocks", "all"],
    queryFn: () => hostelService.listBlocks(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: rooms } = useQuery({
    queryKey: ["rooms", "all-active"],
    queryFn: () => hostelService.listRooms({ is_active: true }),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const activeAlloc = eligibility?.active_allocation;
  const hostelsList = useMemo(() => (Array.isArray(hostels) ? hostels : []), [hostels]);
  const blocksList = useMemo(() => (Array.isArray(blocks) ? blocks : []), [blocks]);
  const roomsList = useMemo(() => (Array.isArray(rooms) ? rooms : []), [rooms]);
  const requestsList = useMemo(() => (Array.isArray(requests) ? requests : []), [requests]);

  const filteredBlocks = useMemo(() => {
    if (!form.preferred_hostel) return blocksList;
    return blocksList.filter((b) => String(b.hostel) === String(form.preferred_hostel));
  }, [blocksList, form.preferred_hostel]);

  const filteredRooms = useMemo(() => {
    return roomsList.filter((r) => {
      if (activeAlloc && r.id === activeAlloc.room_id) return false;
      if (form.preferred_hostel && String(r.hostel_id) !== String(form.preferred_hostel)) {
        return false;
      }
      if (form.preferred_block && String(r.block) !== String(form.preferred_block)) {
        return false;
      }
      if (form.preferred_room_type && r.room_type !== form.preferred_room_type) {
        return false;
      }
      return true;
    });
  }, [
    roomsList,
    activeAlloc,
    form.preferred_hostel,
    form.preferred_block,
    form.preferred_room_type,
  ]);

  const buildPayload = () => ({
    desired_room: form.desired_room ? Number(form.desired_room) : null,
    preferred_hostel: form.preferred_hostel ? Number(form.preferred_hostel) : null,
    preferred_block: form.preferred_block ? Number(form.preferred_block) : null,
    preferred_room_type: form.preferred_room_type || "",
    allow_cross_hostel: Boolean(form.allow_cross_hostel),
    reason: form.reason.trim(),
  });

  const saveMutation = useMutation({
    mutationFn: (payload) =>
      editingId
        ? exchangeService.updateRequest(editingId, payload)
        : exchangeService.createRequest(payload),
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ["my-exchange-requests"] });
      queryClient.invalidateQueries({ queryKey: ["exchange-proposals"] });
      queryClient.invalidateQueries({ queryKey: ["my-eligibility"] });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      if (saved.active_proposal) {
        toast.success(
          `Request ${saved.request_code} matched (${saved.active_proposal.proposal_code})! Accept in My Proposals to send to your Warden.`,
        );
      } else {
        toast.success(
          editingId
            ? `Updated exchange request ${saved.request_code}.`
            : `Created exchange request ${saved.request_code}. Your Hostel Warden has been notified.`,
        );
      }
      setEditingId(null);
      setForm(EMPTY_FORM);
      setPreviewResult(null);
      if (focusCreate) {
        navigate({ to: saved.active_proposal ? "/proposals" : "/student-requests" });
      }
    },
    onError: (err) => {
      toast.error(extractApiError(err, "Could not save exchange request."));
    },
  });

  const withdrawMutation = useMutation({
    mutationFn: (id) => exchangeService.withdrawRequest(id),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["my-exchange-requests"] });
      queryClient.invalidateQueries({ queryKey: ["my-eligibility"] });
      toast.success(`Withdrew request ${updated.request_code}.`);
    },
    onError: (err) => {
      toast.error(extractApiError(err, "Could not withdraw exchange request."));
    },
  });

  const targetCheckMutation = useMutation({
    mutationFn: () =>
      exchangeService.checkEligibility({
        desired_room_id: form.desired_room ? Number(form.desired_room) : null,
        preferred_hostel_id: form.preferred_hostel ? Number(form.preferred_hostel) : null,
        preferred_block_id: form.preferred_block ? Number(form.preferred_block) : null,
        preferred_room_type: form.preferred_room_type || "",
        allow_cross_hostel: Boolean(form.allow_cross_hostel),
        ignore_request_id: editingId ?? null,
      }),
    onSuccess: (res) => setPreviewResult(res),
    onError: (err) => toast.error(extractApiError(err, "Eligibility check failed.")),
  });

  const handleEditStart = (req) => {
    setEditingId(req.id);
    setPreviewResult(null);
    setForm({
      desired_room: req.desired_room ? String(req.desired_room) : "",
      preferred_hostel: req.preferred_hostel ? String(req.preferred_hostel) : "",
      preferred_block: req.preferred_block ? String(req.preferred_block) : "",
      preferred_room_type: req.preferred_room_type || "",
      allow_cross_hostel: Boolean(req.allow_cross_hostel),
      reason: req.reason || "",
    });
  };

  const openCount = requestsList.filter((r) => r.status === "OPEN").length;
  const matchedCount = requestsList.filter((r) =>
    ["MATCHED", "PENDING_APPROVAL"].includes(r.status),
  ).length;
  const approvedCount = requestsList.filter((r) => r.status === "APPROVED").length;

  const stats = [
    {
      label: "Total Requests",
      value: requestsList.length,
      icon: Repeat,
      tone: "bg-lpu-orange/15 text-lpu-orange",
    },
    {
      label: "Open in Pool",
      value: openCount,
      icon: Sparkles,
      tone: "bg-blue-tint text-brand-blue",
    },
    {
      label: "Matched Cycles",
      value: matchedCount,
      icon: GitCompareArrows,
      tone: "bg-amber-50 text-amber-600",
    },
    {
      label: "Completed Swaps",
      value: approvedCount,
      icon: CheckCircle2,
      tone: "bg-emerald-50 text-emerald-600",
    },
  ];

  const isEligibleToCreate = Boolean(eligibility?.eligible || editingId);

  return (
    <DashboardLayout
      roles={["STUDENT"]}
      title={focusCreate ? "Create Exchange Request" : "My Exchange Requests"}
      hideHeader
      compact
    >
      <div className="space-y-3">
        <OverviewHeroBanner
          eyebrow="Student Exchange Portal"
          greetingPrefix={focusCreate ? "Create" : "My"}
          highlight={focusCreate ? "Exchange Request" : "Exchange Requests"}
          badge={eligibility?.eligible ? "Eligible" : eligibility ? "Check Hold" : undefined}
          subtitle="Specify your preferred room, block, or hostel and track live matching cycles."
        />

        <OverviewStatGrid stats={stats} />

        <div className="grid gap-3 lg:grid-cols-[1.05fr_1.35fr]">
          {/* Create / Edit Request Panel */}
          <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2 pb-3">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <Plus className="size-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-navy-900">
                    {editingId ? "Edit Open Request" : "New Room Exchange Request"}
                  </h2>
                  <p className="text-[11px] text-muted-foreground">
                    {activeAlloc
                      ? `Current: ${activeAlloc.hostel_code} · Room ${activeAlloc.room_number} (${formatRoomType(activeAlloc.room_type)})`
                      : "Active room allocation required before submission."}
                  </p>
                </div>
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setForm(EMPTY_FORM);
                  }}
                  className="cursor-pointer text-xs font-semibold text-muted-foreground hover:text-navy-900"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            {eligibility && !eligibility.eligible && !editingId && (
              <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50/80 p-3 text-xs text-rose-900">
                <p className="flex items-center gap-1.5 font-bold">
                  <ShieldAlert className="size-4 text-rose-600" />
                  <span>Cannot create new request right now</span>
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px]">
                  {eligibility.reasons?.map((r) => (
                    <li key={r.code}>{r.message}</li>
                  ))}
                </ul>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveMutation.mutate(buildPayload());
              }}
              className="space-y-2.5 text-xs"
            >
              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="font-semibold text-navy-900">Preferred Hostel</span>
                  <select
                    value={form.preferred_hostel}
                    onChange={(e) => {
                      const nextHostelId = e.target.value;
                      const chosen = hostelsList.find((h) => String(h.id) === nextHostelId);
                      const autoCross =
                        chosen && activeAlloc && chosen.id !== activeAlloc.hostel_id;
                      setForm((s) => ({
                        ...s,
                        preferred_hostel: nextHostelId,
                        preferred_block: "",
                        desired_room: "",
                        allow_cross_hostel: autoCross ? true : s.allow_cross_hostel,
                      }));
                    }}
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
                  >
                    <option value="">Any / Default Hostel</option>
                    {hostelsList.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.code} · {h.name} ({h.gender_policy})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-semibold text-navy-900">Preferred Block (Optional)</span>
                  <select
                    value={form.preferred_block}
                    onChange={(e) =>
                      setForm((s) => ({ ...s, preferred_block: e.target.value, desired_room: "" }))
                    }
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
                  >
                    <option value="">Any Block</option>
                    {filteredBlocks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.hostel_code} · {b.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-semibold text-navy-900">Room Type Preference</span>
                  <select
                    value={form.preferred_room_type}
                    onChange={(e) =>
                      setForm((s) => ({ ...s, preferred_room_type: e.target.value }))
                    }
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
                  >
                    <option value="">Any Room Type</option>
                    <option value="SINGLE">Single Room</option>
                    <option value="DOUBLE">Double Sharing</option>
                    <option value="TRIPLE">Triple Sharing</option>
                    <option value="SHARED">Shared Room</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="font-semibold text-navy-900">Exact Target Room (Optional)</span>
                  <select
                    value={form.desired_room}
                    onChange={(e) => setForm((s) => ({ ...s, desired_room: e.target.value }))}
                    className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
                  >
                    <option value="">Open Preference (Match Any Fitting Room)</option>
                    {filteredRooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.hostel_code} · {r.room_number} ({formatRoomType(r.room_type)})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border/80 bg-blue-wash/55 px-3 py-2">
                <div>
                  <p className="font-bold text-navy-900">Allow Cross-Hostel Matching</p>
                  <p className="text-[11px] text-muted-foreground">
                    Enable swaps with compatible students in other campus hostels (Chief Warden
                    approval).
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.allow_cross_hostel}
                  onChange={(e) => setForm((s) => ({ ...s, allow_cross_hostel: e.target.checked }))}
                  className="size-4 accent-lpu-orange"
                />
              </label>

              <label className="block space-y-1">
                <span className="font-semibold text-navy-900">Reason / Notes</span>
                <textarea
                  rows={2}
                  value={form.reason}
                  onChange={(e) => setForm((s) => ({ ...s, reason: e.target.value }))}
                  placeholder="Optional reason for room exchange (e.g., closer to lab/quiet floor)…"
                  className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
                />
              </label>

              {previewResult && (
                <div
                  className={cn(
                    "rounded-xl border px-3 py-2 text-[11px]",
                    previewResult.eligible
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-rose-200 bg-rose-50 text-rose-800",
                  )}
                >
                  {previewResult.eligible ? (
                    <span className="flex items-center gap-1.5 font-bold">
                      <ShieldCheck className="size-3.5 text-emerald-600" />
                      Target preference passes all campus policy checks.
                    </span>
                  ) : (
                    previewResult.reasons?.map((r) => <p key={r.code}>• {r.message}</p>)
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={targetCheckMutation.isPending}
                  onClick={() => targetCheckMutation.mutate()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-blue-wash/75 px-3.5 py-2 text-xs font-bold text-navy-900 transition hover:border-lpu-orange disabled:opacity-60"
                >
                  <ShieldCheck className="size-3.5 text-brand-blue" />
                  <span>Check Eligibility</span>
                </button>

                <button
                  type="submit"
                  disabled={saveMutation.isPending || !isEligibleToCreate}
                  className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-lpu-orange px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saveMutation.isPending ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Plus className="size-3.5" />
                  )}
                  <span>{editingId ? "Update Request" : "Submit Exchange Request"}</span>
                </button>
              </div>
            </form>
          </section>

          {/* My Requests List */}
          <section className="flex flex-col rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <Repeat className="size-4" />
                </span>
                <h2 className="text-sm font-bold text-navy-900">My Requests</h2>
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Filter requests by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="rounded-lg border border-input bg-background px-2.5 py-1 text-xs font-semibold text-navy-900"
                >
                  <option value="">All Statuses</option>
                  <option value="OPEN">Open</option>
                  <option value="MATCHED">Matched</option>
                  <option value="PENDING_APPROVAL">Pending Approval</option>
                  <option value="APPROVED">Approved</option>
                  <option value="REJECTED">Rejected</option>
                  <option value="WITHDRAWN">Withdrawn</option>
                  <option value="EXPIRED">Expired</option>
                </select>
                <Link
                  to="/matches"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-blue hover:text-lpu-orange"
                >
                  <span>Matching Results</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </div>
            </div>

            {reqLoading ? (
              <div className="flex h-48 items-center justify-center text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
                <span>Loading your exchange requests…</span>
              </div>
            ) : requestsList.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-blue-wash/50 px-4 py-12 text-center text-xs text-muted-foreground">
                No exchange requests found. Use the form on the left to create one.
              </div>
            ) : (
              <div className="max-h-[430px] space-y-2 overflow-y-auto pr-1">
                {requestsList.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-xl border border-border/85 bg-card p-3 text-xs transition hover:border-lpu-orange/40"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-navy-900">{req.request_code}</span>
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[10px] font-bold",
                            STATUS_BADGE[req.status] ?? "bg-slate-100 text-slate-600",
                          )}
                        >
                          {req.status}
                        </span>
                        {req.allow_cross_hostel && (
                          <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                            Cross-Hostel
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-muted-foreground">
                        {req.expires_at ? `Expires ${formatDateTime(req.expires_at)}` : ""}
                      </span>
                    </div>

                    <p className="mt-1.5 font-semibold text-navy-900">
                      From {req.current_room_detail?.hostel_code} Room{" "}
                      {req.current_room_detail?.room_number} → {describeTarget(req)}
                    </p>
                    {req.reason && (
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{req.reason}</p>
                    )}

                    {/* Live 4-Stage Student Request Tracker */}
                    {req.tracking && (
                      <div className="mt-2.5 rounded-xl border border-border/80 bg-blue-wash/55 p-2.5">
                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                          {[
                            {
                              label: "1. Submitted",
                              done: true,
                            },
                            {
                              label:
                                req.tracking.proposal_type === "VACANT"
                                  ? "2. Vacant Room"
                                  : "2. Peer Match",
                              done: Boolean(req.tracking.proposal_code),
                            },
                            {
                              label: "3. Warden Review",
                              done: Boolean(req.tracking.warden_decision),
                              rejected: req.tracking.warden_decision?.decision === "REJECTED",
                              active: req.tracking.stage === "PENDING_WARDEN",
                            },
                            {
                              label: "4. Chief Warden Final",
                              done: req.status === "APPROVED",
                              rejected: req.tracking.chief_warden_decision?.decision === "REJECTED",
                              active: req.tracking.stage === "PENDING_CHIEF_WARDEN",
                            },
                          ].map((step) => (
                            <div
                              key={step.label}
                              className={cn(
                                "rounded-lg border px-2 py-1 text-[10px] font-bold",
                                step.rejected
                                  ? "border-rose-200 bg-rose-50 text-rose-700"
                                  : step.done
                                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                    : step.active
                                      ? "border-lpu-orange/35 bg-lpu-orange/15 text-lpu-orange"
                                      : "border-border/70 bg-card text-muted-foreground",
                              )}
                            >
                              {step.label}
                              {step.done ? " ✓" : step.rejected ? " ✕" : step.active ? " •" : ""}
                            </div>
                          ))}
                        </div>

                        {Array.isArray(req.tracking.approvals) &&
                          req.tracking.approvals.length > 0 && (
                            <div className="mt-2 space-y-1">
                              {req.tracking.approvals.map((apv, idx) => (
                                <p
                                  key={`${req.id}-apv-${idx}`}
                                  className="rounded-lg bg-card px-2 py-1 text-[11px] text-navy-900"
                                >
                                  <span className="font-bold">
                                    {apv.approver_role === "CHIEF_WARDEN"
                                      ? "Chief Warden"
                                      : "Hostel Warden"}{" "}
                                    {apv.approver_name} ({apv.decision}):
                                  </span>{" "}
                                  <span className="text-muted-foreground">{apv.remarks}</span>
                                </p>
                              ))}
                            </div>
                          )}
                      </div>
                    )}

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2">
                      {req.active_proposal ? (
                        <Link
                          to="/proposals"
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-lpu-orange hover:underline"
                        >
                          <GitCompareArrows className="size-3.5" />
                          <span>
                            {req.active_proposal.proposal_code} (
                            {req.active_proposal.proposal_status.replaceAll("_", " ")}) → Review
                          </span>
                        </Link>
                      ) : (
                        <Link
                          to="/matches"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-blue hover:text-lpu-orange"
                        >
                          <GitCompareArrows className="size-3.5" />
                          <span>Find Matches</span>
                        </Link>
                      )}

                      {req.status === "OPEN" && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleEditStart(req)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-blue-wash/70 px-2.5 py-1 text-[11px] font-semibold text-navy-900 hover:border-lpu-orange"
                          >
                            <Pencil className="size-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            disabled={withdrawMutation.isPending}
                            onClick={() => withdrawMutation.mutate(req.id)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                          >
                            <Trash2 className="size-3" />
                            <span>Withdraw</span>
                          </button>
                        </div>
                      )}
                    </div>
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
