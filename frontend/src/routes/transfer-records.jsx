import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Repeat,
  Search,
  ShieldCheck,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { OverviewHeroBanner, OverviewStatGrid } from "@/components/dashboard/OverviewPrimitives";
import { downloadTransferRecordsCsv } from "@/lib/csv";
import { formatDateTime } from "@/lib/formatters";
import { useLiveProfile } from "@/lib/useLiveProfile";
import { exchangeService } from "@/services/exchangeService";

export const Route = createFileRoute("/transfer-records")({
  head: () => ({
    meta: [
      { title: "Transfer Records – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TransferRecordsPage,
});

/** Immutable Transfer Records ledger backed by PostgreSQL TransferRecord rows. */
function TransferRecordsPage() {
  const displayUser = useLiveProfile();
  const [search, setSearch] = useState("");

  const { data: transfers, isLoading } = useQuery({
    queryKey: ["exchange-transfers", displayUser?.id, search],
    queryFn: () =>
      exchangeService.listTransfers(search.trim() ? { search: search.trim() } : undefined),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const list = useMemo(() => (Array.isArray(transfers) ? transfers : []), [transfers]);
  const crossCount = list.filter(
    (t) => t.from_room_detail?.hostel_code !== t.to_room_detail?.hostel_code,
  ).length;
  const latestTransfer = list[0];

  const stats = [
    {
      label: "Completed Transfers",
      value: list.length,
      icon: CheckCircle2,
      tone: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Same-Hostel Moves",
      value: list.length - crossCount,
      icon: Building2,
      tone: "bg-blue-tint text-brand-blue",
    },
    {
      label: "Cross-Hostel Moves",
      value: crossCount,
      icon: Repeat,
      tone: "bg-violet-50 text-violet-600",
    },
    {
      label: "Latest Execution",
      value: latestTransfer ? formatDateTime(latestTransfer.transferred_at, "Recent") : "None",
      icon: FileText,
      tone: "bg-lpu-orange/15 text-lpu-orange",
    },
  ];

  return (
    <DashboardLayout
      roles={["STUDENT", "WARDEN", "CHIEF_WARDEN", "HOSTEL_ADMIN"]}
      title="Transfer Records"
      hideHeader
      compact
    >
      <div className="space-y-3">
        <OverviewHeroBanner
          eyebrow="Permanent Audit Ledger"
          greetingPrefix="Completed"
          highlight="Transfer Records"
          badge="Immutable Ledger"
          subtitle="Verified official room transfers executed atomically in PostgreSQL upon approval."
        />

        <OverviewStatGrid stats={stats} />

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border/90 bg-card px-4 py-2.5 shadow-sm">
          <div className="relative min-w-56 flex-1 sm:max-w-sm">
            <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search transfer code, proposal, student, or room…"
              className="w-full rounded-xl border border-input bg-background py-1.5 pr-3 pl-9 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              downloadTransferRecordsCsv({
                scope: displayUser?.hostel || displayUser?.role || "all",
                transfers: list,
              });
              toast.success("Downloaded Transfer Records CSV.");
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-blue-wash/75 px-3.5 py-1.5 text-xs font-bold text-navy-900 transition hover:border-lpu-orange"
          >
            <Download className="size-3.5 text-brand-blue" />
            <span>Export CSV</span>
          </button>
        </div>

        <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
          {isLoading ? (
            <div className="flex h-44 items-center justify-center text-xs text-muted-foreground">
              <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
              <span>Loading completed transfers…</span>
            </div>
          ) : list.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-blue-wash/50 px-4 py-12 text-center text-xs text-muted-foreground">
              No completed room transfer records match your scope yet.
            </div>
          ) : (
            <div className="space-y-2 text-xs">
              {list.map((tr) => (
                <article
                  key={tr.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-border/85 bg-blue-wash/45 px-3.5 py-3 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-navy-900">{tr.transfer_code}</span>
                      <span className="rounded-full bg-blue-tint px-2 py-0.5 text-[10px] font-bold text-brand-blue">
                        {tr.proposal_code}
                      </span>
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        Executed
                      </span>
                    </div>

                    <p className="flex flex-wrap items-center gap-1.5 font-bold text-navy-900">
                      <span>
                        {tr.student_name} ({tr.student_reg_no || tr.student_email}):
                      </span>
                      <span className="text-muted-foreground">
                        {tr.from_room_detail?.hostel_code} {tr.from_room_detail?.room_number}
                      </span>
                      <ArrowRight className="size-3.5 text-lpu-orange" />
                      <span className="text-brand-blue">
                        {tr.to_room_detail?.hostel_code} {tr.to_room_detail?.room_number}
                      </span>
                    </p>

                    <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <ShieldCheck className="size-3.5 shrink-0 text-emerald-600" />
                      <span>
                        Approved by {tr.approved_by_name} ({tr.approved_by_role}) —{" "}
                        {tr.approval_remarks || "Approved"}
                      </span>
                    </p>
                  </div>

                  <span className="shrink-0 text-[11px] font-semibold text-muted-foreground">
                    {formatDateTime(tr.transferred_at)}
                  </span>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
}
