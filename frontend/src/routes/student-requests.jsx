import { createFileRoute } from "@tanstack/react-router";
import { StudentRequestsWorkspace } from "@/components/exchanges/StudentRequestsWorkspace";

export const Route = createFileRoute("/student-requests")({
  head: () => ({
    meta: [
      { title: "My Exchange Requests – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: StudentRequestsPage,
});

function StudentRequestsPage() {
  return <StudentRequestsWorkspace />;
}
