import { createFileRoute } from "@tanstack/react-router";
import { Building2, Repeat, Inbox, Clock } from "lucide-react";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { RoleOverview } from "@/components/dashboard/RoleOverview";

export const Route = createFileRoute("/chief-warden")({
  head: () => ({
    meta: [
      { title: "Chief Warden Overview – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <DashboardLayout roles={["CHIEF_WARDEN"]} title="Chief Warden Overview">
      <RoleOverview
        stats={[
          { label: "Hostels", value: 32, icon: Building2 },
          { label: "Cross-Hostel Requests", value: 128, icon: Repeat },
          { label: "Awaiting Approval", value: 17, icon: Inbox },
          { label: "Avg. Approval Time", value: "1.8d", icon: Clock },
        ]}
        statuses={["PENDING_ACCEPTANCE", "READY_FOR_APPROVAL", "APPROVED", "EXECUTED"]}
      />
    </DashboardLayout>
  );
}
