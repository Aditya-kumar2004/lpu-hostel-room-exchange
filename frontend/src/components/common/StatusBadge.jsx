import { CheckCircle2, Circle, Clock, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

const MAP = {
  OPEN: { cls: "bg-blue-100 text-blue-700", icon: Circle },
  MATCHED: { cls: "bg-violet-100 text-violet-700", icon: Circle },
  WITHDRAWN: { cls: "bg-slate-100 text-slate-600", icon: XCircle },
  EXPIRED: { cls: "bg-amber-100 text-amber-700", icon: Clock },
  PENDING_ACCEPTANCE: { cls: "bg-amber-100 text-amber-700", icon: Clock },
  READY_FOR_APPROVAL: { cls: "bg-sky-100 text-sky-700", icon: Clock },
  APPROVED: { cls: "bg-green-100 text-green-700", icon: CheckCircle2 },
  REJECTED: { cls: "bg-red-100 text-red-700", icon: XCircle },
  DECLINED: { cls: "bg-rose-100 text-rose-700", icon: XCircle },
  EXECUTED: { cls: "bg-emerald-100 text-emerald-700", icon: CheckCircle2 },
  PENDING: { cls: "bg-amber-100 text-amber-700", icon: Clock },
  ACCEPTED: { cls: "bg-green-100 text-green-700", icon: CheckCircle2 },
};

export function StatusBadge({ status }) {
  const m = MAP[status] ?? { cls: "bg-slate-100 text-slate-600", icon: Circle };
  const I = m.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold",
        m.cls,
      )}
    >
      <I className="size-3.5" />
      {status.replaceAll("_", " ")}
    </span>
  );
}
