export function StatCard({ label, value, icon: I, hint }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted-foreground">{label}</p>
          <p className="mt-2 text-3xl font-extrabold text-navy-900">{value}</p>
          {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
        </div>
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-lpu-orange/10 text-lpu-orange">
          <I className="size-5" />
        </span>
      </div>
    </div>
  );
}
