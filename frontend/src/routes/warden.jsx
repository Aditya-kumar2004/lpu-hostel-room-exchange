import { createFileRoute } from "@tanstack/react-router";
import { Inbox, CheckCircle2, XCircle, BedDouble } from "lucide-react";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { RoleOverview } from "@/components/dashboard/RoleOverview";

export const Route = createFileRoute("/warden")({
  head: () => ({
    meta: [
      { title: "Warden Overview – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <DashboardLayout roles={["WARDEN"]} title="Warden Overview">
      <RoleOverview
        stats={[
          { label: "Pending Approvals", value: 6, icon: Inbox, hint: "BH-4 only" },
          { label: "Approved (30d)", value: 42, icon: CheckCircle2 },
          { label: "Rejected (30d)", value: 5, icon: XCircle },
          { label: "Occupancy", value: "94%", icon: BedDouble },
        ]}
        statuses={["READY_FOR_APPROVAL", "APPROVED", "REJECTED", "EXECUTED"]}
      />
    </DashboardLayout>
  );
}
