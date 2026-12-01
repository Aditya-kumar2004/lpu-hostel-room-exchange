import { createFileRoute } from "@tanstack/react-router";
import { ListChecks, CheckCircle2, XCircle, Clock } from "lucide-react";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { RoleOverview } from "@/components/dashboard/RoleOverview";

export const Route = createFileRoute("/dean")({
  head: () => ({
    meta: [
      { title: "Dean Analytics – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <DashboardLayout roles={["DEAN"]} title="Dean Analytics">
      <RoleOverview
        stats={[
          { label: "Total Requests", value: "12,480", icon: ListChecks },
          { label: "Successful", value: "8,930", icon: CheckCircle2 },
          { label: "Rejected", value: 612, icon: XCircle },
          { label: "Avg. Completion", value: "4 days", icon: Clock },
        ]}
        statuses={["APPROVED", "REJECTED", "EXPIRED", "EXECUTED"]}
      />
    </DashboardLayout>
  );
}
