import { Construction } from "lucide-react";
import { StatCard } from "@/components/common/StatCard";
import { StatusBadge } from "@/components/common/StatusBadge";
import { EmptyState } from "@/components/common/EmptyState";

export function RoleOverview({ stats, statuses }) {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => (
          <StatCard key={s.label} {...s} />
        ))}
      </div>
      <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
        <p className="text-sm font-semibold text-navy-900">Status legend</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {statuses.map((s) => (
            <StatusBadge key={s} status={s} />
          ))}
        </div>
      </div>
      <EmptyState
        icon={Construction}
        title="Detailed screens arrive in the next stage"
        body="This dashboard's full workflow screens will be built once you say Continue."
      />
    </div>
  );
}
