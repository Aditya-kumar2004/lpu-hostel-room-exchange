import { Link } from "@tanstack/react-router";
import campusShowcase from "@/assets/landing/campus-showcase.jpg";
import { cn } from "@/lib/utils";

/** Shared top curved campus showcase banner used by compact role overview pages. */
export function OverviewHeroBanner({
  eyebrow,
  greetingPrefix,
  highlight,
  emoji,
  badge,
  unreadAlerts = 0,
  subtitle,
}) {
  return (
    <div className="relative -mx-4 -mt-4 overflow-hidden px-4 pt-2.5 pb-3 sm:-mx-5 sm:px-5 lg:-mx-6 lg:px-6">
      <div className="pointer-events-none absolute top-0 right-0 hidden h-full w-[40%] overflow-hidden rounded-bl-[100px] border-l-4 border-lpu-orange md:block">
        <img
          src={campusShowcase}
          alt="LPU campus"
          className="size-full object-cover object-[75%_38%]"
        />
        <div className="absolute inset-0 bg-linear-to-r from-blue-wash/45 via-transparent to-transparent" />
      </div>

      <div className="relative z-10 max-w-xl">
        {eyebrow && (
          <p className="mb-0.5 text-[11px] font-bold tracking-wide text-muted-foreground uppercase">
            {eyebrow}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-extrabold tracking-tight text-navy-900 sm:text-2xl">
            {greetingPrefix} <span className="text-lpu-orange">{highlight}</span>
            {emoji && (
              <>
                {" "}
                <span aria-hidden="true">{emoji}</span>
              </>
            )}
          </h1>
          {badge && (
            <span className="rounded-full border border-lpu-orange/30 bg-lpu-orange/10 px-2.5 py-0.5 text-[11px] font-bold text-lpu-orange">
              {badge}
            </span>
          )}
          {unreadAlerts > 0 && (
            <Link
              to="/notifications"
              className="rounded-full border border-brand-blue/25 bg-blue-tint px-2.5 py-0.5 text-[11px] font-bold text-brand-blue transition hover:border-lpu-orange hover:bg-lpu-orange/15 hover:text-lpu-orange"
            >
              {unreadAlerts} New {unreadAlerts === 1 ? "Notification" : "Notifications"} →
            </Link>
          )}
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground sm:text-[13px]">{subtitle}</p>
        <div className="mt-2 h-1 w-12 rounded-full bg-lpu-orange" aria-hidden="true" />
      </div>
    </div>
  );
}

/** Shared compact 4-card horizontal stat strip for role dashboards. */
export function OverviewStatGrid({ stats }) {
  return (
    <div className="relative z-10 -mt-1 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {stats.map((stat) => {
        const Icon = stat.icon;
        return (
          <div
            key={stat.label}
            className="flex items-center gap-3 rounded-xl border border-border/90 bg-card px-4 py-2 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md"
          >
            <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", stat.tone)}>
              <Icon className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-lg font-extrabold leading-none text-navy-900">{stat.value}</p>
              <p className="mt-0.5 text-[11px] font-semibold text-muted-foreground">{stat.label}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Shared SVG donut indicator for bed occupancy metrics across staff dashboards. */
export function OccupancyDonut({ percentage, caption = "Occupied", sizeCls = "size-24" }) {
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percentage));
  const strokeDashoffset = circumference * (1 - clamped / 100);

  return (
    <div className={cn("relative grid shrink-0 place-items-center", sizeCls)}>
      <svg viewBox="0 0 100 100" className="size-full -rotate-90">
        <circle cx="50" cy="50" r={radius} fill="none" strokeWidth="10" className="stroke-border" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          className="stroke-lpu-orange transition-all duration-500"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-lg font-extrabold leading-none text-navy-900">{clamped}%</span>
        <span className="mt-0.5 text-[10px] font-semibold text-muted-foreground">{caption}</span>
      </div>
    </div>
  );
}
