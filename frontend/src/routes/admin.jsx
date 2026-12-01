import { createFileRoute } from "@tanstack/react-router";
import { Building2, BedDouble, Users, ShieldCheck } from "lucide-react";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { RoleOverview } from "@/components/dashboard/RoleOverview";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Hostel Admin Overview – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <DashboardLayout roles={["HOSTEL_ADMIN"]} title="Hostel Admin Overview">
      <RoleOverview
        stats={[
          { label: "Hostels", value: 32, icon: Building2 },
          { label: "Rooms", value: "6,420", icon: BedDouble },
          { label: "Users", value: "18,240", icon: Users },
          { label: "Active Policies", value: 7, icon: ShieldCheck },
        ]}
        statuses={["OPEN", "MATCHED", "EXPIRED", "WITHDRAWN"]}
      />
    </DashboardLayout>
  );
}
