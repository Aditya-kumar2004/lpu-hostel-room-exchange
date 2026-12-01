import { createFileRoute } from "@tanstack/react-router";
import { StudentRequestsWorkspace } from "@/components/exchanges/StudentRequestsWorkspace";

export const Route = createFileRoute("/create-request")({
  head: () => ({
    meta: [
      { title: "Create Exchange Request – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CreateExchangeRequestPage,
});

function CreateExchangeRequestPage() {
  return <StudentRequestsWorkspace focusCreate />;
}
