import { createFileRoute } from "@tanstack/react-router";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { ROLE_META } from "@/mocks/users";
import { useAuth } from "@/store/auth";

export const Route = createFileRoute("/profile")({
  head: () => ({
    meta: [{ title: "Profile – LPU Hostel Exchange" }, { name: "robots", content: "noindex" }],
  }),
  component: Profile,
});

function Profile() {
  const user = useAuth((s) => s.user);
  return (
    <DashboardLayout title="My Profile">
      {user && (
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <div className="flex items-center gap-4">
            <span className="grid size-16 place-items-center rounded-full bg-navy-900 text-xl font-bold text-primary-foreground">
              {user.name
                .split(" ")
                .map((p) => p[0])
                .slice(0, 2)
                .join("")}
            </span>
            <div>
              <p className="text-xl font-bold text-navy-900">{user.name}</p>
              <p className="text-sm text-muted-foreground">{ROLE_META[user.role].label}</p>
            </div>
          </div>
          <dl className="mt-6 grid gap-4 sm:grid-cols-2">
            {[
              ["Email", user.email],
              ["Registration / Staff ID", user.regNo],
              ["Hostel", user.hostel ?? "—"],
              ["Room", user.room ?? "—"],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-blue-wash p-4">
                <dt className="text-xs font-semibold uppercase text-muted-foreground">{k}</dt>
                <dd className="mt-1 font-semibold text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </DashboardLayout>
  );
}
