import { createFileRoute } from "@tanstack/react-router";
import { ApprovalQueueWorkspace } from "@/components/exchanges/ApprovalQueueWorkspace";

export const Route = createFileRoute("/approval-history")({
  head: () => ({
    meta: [
      { title: "Approval History – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ApprovalHistoryPage,
});

function ApprovalHistoryPage() {
  return <ApprovalQueueWorkspace initialTab="HISTORY" />;
}
