import { createFileRoute } from "@tanstack/react-router";
import { BedDouble, ListChecks, Repeat, CheckCircle2 } from "lucide-react";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { RoleOverview } from "@/components/dashboard/RoleOverview";

export const Route = createFileRoute("/student")({
  head: () => ({
    meta: [
      { title: "Student Overview – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <DashboardLayout roles={["STUDENT"]} title="Student Overview">
      <RoleOverview
        stats={[
          {
            label: "Current Room",
            value: "B-214",
            icon: BedDouble,
            hint: "BH-4 · Block B · Bed 2",
          },
          { label: "Total Requests", value: 3, icon: ListChecks },
          { label: "Pending Proposals", value: 1, icon: Repeat },
          { label: "Completed Exchanges", value: 1, icon: CheckCircle2 },
        ]}
        statuses={["OPEN", "MATCHED", "WITHDRAWN", "EXPIRED"]}
      />
    </DashboardLayout>
  );
}
