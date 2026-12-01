import { createFileRoute } from "@tanstack/react-router";
import { Bell } from "lucide-react";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { NOTIFICATIONS } from "@/mocks/users";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/notifications")({
  head: () => ({
    meta: [
      { title: "Notifications – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Notifications,
});

function Notifications() {
  return (
    <DashboardLayout title="Notifications">
      <ul className="space-y-3">
        {NOTIFICATIONS.map((n) => (
          <li
            key={n.id}
            className={cn(
              "flex gap-4 rounded-2xl border border-border bg-card p-5 shadow-sm",
              !n.read && "border-l-4 border-l-lpu-orange",
            )}
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-blue-tint text-brand-blue">
              <Bell className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-navy-900">{n.title}</p>
              <p className="text-sm text-muted-foreground">{n.body}</p>
              <p className="mt-1 text-xs text-muted-foreground">{n.time}</p>
            </div>
          </li>
        ))}
      </ul>
    </DashboardLayout>
  );
}
