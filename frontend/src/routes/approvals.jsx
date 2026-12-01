import { createFileRoute } from "@tanstack/react-router";
import { ApprovalQueueWorkspace } from "@/components/exchanges/ApprovalQueueWorkspace";

export const Route = createFileRoute("/approvals")({
  head: () => ({
    meta: [
      { title: "Approval Queue – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ApprovalQueuePage,
});

function ApprovalQueuePage() {
  return <ApprovalQueueWorkspace initialTab="QUEUE" />;
}
