import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { Loader2, MapPin, Sparkles } from "lucide-react";
import { useState } from "react";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { EmptyState } from "@/components/common/EmptyState";
import { StatusBadge } from "@/components/common/StatusBadge";
import { recommendListings } from "@/lib/recommend.functions";
import { EXCHANGE_LISTINGS } from "@/mocks/listings";

export const Route = createFileRoute("/recommendations")({
  head: () => ({
    meta: [
      { title: "AI Room Finder – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

const EXAMPLES = [
  "I need a quiet AC room close to the library — I study late and my current wing is noisy.",
  "Looking for a ground-floor room near the medical centre, cheaper fees are a plus.",
  "Want a room near the mess and sports complex, 2-seater is fine.",
];

function Page() {
  const [needs, setNeeds] = useState("");
  const [gender, setGender] = useState("Male");
  const [error, setError] = useState(null);
  const run = useServerFn(recommendListings);
  const m = useMutation({ mutationFn: () => run({ data: { needs, gender } }) });

  const submit = (e) => {
    e.preventDefault();
    if (needs.trim().length < 10) {
      setError("Describe your needs in a little more detail.");
      return;
    }
    setError(null);
    m.mutate();
  };
  const result = m.data;

  return (
    <DashboardLayout roles={["STUDENT"]} title="AI Room Finder">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <form
          onSubmit={submit}
          className="h-fit space-y-4 rounded-2xl border border-border bg-card p-6 shadow-sm"
        >
          <div className="flex items-center gap-2 text-navy-900">
            <Sparkles className="size-5 text-lpu-orange" />
            <h2 className="font-bold">Describe what you need</h2>
          </div>
          <label htmlFor="needs" className="sr-only">
            Your hostel needs
          </label>
          <textarea
            id="needs"
            value={needs}
            onChange={(e) => setNeeds(e.target.value)}
            maxLength={1000}
            rows={6}
            placeholder="e.g. quiet room near the library, AC, lower floor…"
            className="w-full rounded-xl border border-input bg-background p-3 text-sm focus:outline-hidden focus:ring-2 focus:ring-ring"
          />
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((x) => (
              <button
                type="button"
                key={x}
                onClick={() => setNeeds(x)}
                className="rounded-full border border-border px-3 py-1 text-left text-xs text-muted-foreground hover:border-lpu-orange hover:text-lpu-orange"
              >
                {x.slice(0, 42)}…
              </button>
            ))}
          </div>
          <label className="block text-sm font-semibold text-ink">
            Hostel category
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value)}
              className="mt-1 w-full rounded-xl border border-input bg-background p-2.5 text-sm font-normal"
            >
              <option value="Male">Boys hostels</option>
              <option value="Female">Girls hostels</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={m.isPending}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-lpu-orange py-3 font-semibold text-primary-foreground disabled:opacity-70"
          >
            {m.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Sparkles className="size-4" />
            )}
            Find matching rooms
          </button>
          <p className="text-xs text-muted-foreground">
            Suggestions are a guide only. Eligibility and approval are still checked officially.
          </p>
        </form>

        <div className="space-y-4">
          {m.isPending &&
            [0, 1, 2].map((k) => (
              <div key={k} className="h-32 animate-pulse rounded-2xl bg-blue-tint" />
            ))}
          {m.isError && (
            <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-sm text-destructive">
              Something went wrong. Please try again.
            </p>
          )}
          {result && !result.ok && (
            <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-sm text-destructive">
              {result.error}
            </p>
          )}
          {result?.ok && (
            <>
              <p className="rounded-2xl bg-navy-900 p-5 text-sm text-primary-foreground">
                {result.summary}
              </p>
              {result.recommendations.length === 0 && (
                <EmptyState
                  title="No good fits right now"
                  body="Try describing your needs differently, or check back when new listings open."
                />
              )}
              {result.recommendations.map((r) => {
                const l = EXCHANGE_LISTINGS.find((x) => x.id === r.listingId);
                if (!l) return null;
                return (
                  <article
                    key={r.listingId}
                    className="rounded-2xl border border-border bg-card p-5 shadow-sm"
                  >
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-muted-foreground">
                          {l.id} · listed by {l.student}
                        </p>
                        <h3 className="mt-1 flex items-center gap-1.5 font-bold text-navy-900">
                          <MapPin className="size-4 text-lpu-orange" />
                          {l.hostel} · Room {l.room}
                        </h3>
                        <p className="text-sm text-muted-foreground">
                          {l.roomType} · Floor {l.floor}
                        </p>
                      </div>
                      <span className="rounded-xl bg-lpu-orange/10 px-3 py-1.5 text-sm font-extrabold text-lpu-orange">
                        {r.score}% fit
                      </span>
                    </div>
                    <p className="mt-3 text-sm text-ink">
                      <span className="font-semibold">Why it fits: </span>
                      {r.reason}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <StatusBadge status={l.status} />
                      {l.features.map((f) => (
                        <span
                          key={f}
                          className="rounded-full bg-blue-wash px-2.5 py-1 text-xs text-navy-700"
                        >
                          {f}
                        </span>
                      ))}
                    </div>
                  </article>
                );
              })}
            </>
          )}
          {!m.isPending && !result && !m.isError && (
            <EmptyState
              icon={Sparkles}
              title="Your matches will appear here"
              body="Tell us what matters to you and we'll rank open exchange listings that fit."
            />
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
