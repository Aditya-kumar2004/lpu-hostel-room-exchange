import { createFileRoute } from "@tanstack/react-router";
import { ApprovalQueueWorkspace } from "@/components/exchanges/ApprovalQueueWorkspace";

export const Route = createFileRoute("/cross-hostel")({
  head: () => ({
    meta: [
      { title: "Cross-Hostel Exchanges – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CrossHostelPage,
});

function CrossHostelPage() {
  return <ApprovalQueueWorkspace initialTab="CROSS" />;
}
