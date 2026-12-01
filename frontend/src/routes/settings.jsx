import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { Switch } from "@/components/ui/switch";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Account settings – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Settings,
});

function Settings() {
  const prefs = [
    "Email me when a match is found",
    "Email me when a proposal changes",
    "Remind me before a request expires",
  ];
  return (
    <DashboardLayout title="Account Settings">
      <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
        <h2 className="font-bold text-navy-900">Notification preferences</h2>
        <ul className="mt-4 divide-y divide-border">
          {prefs.map((p) => (
            <li key={p} className="flex items-center justify-between gap-4 py-4">
              <span className="text-sm">{p}</span>
              <Switch
                defaultChecked
                aria-label={p}
                onCheckedChange={() => toast.success("Preference saved")}
              />
            </li>
          ))}
        </ul>
      </div>
    </DashboardLayout>
  );
}
