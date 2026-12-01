import { Inbox } from "lucide-react";

export function EmptyState({ title, body, icon: I = Inbox, action }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-card px-6 py-14 text-center">
      <span className="grid size-14 place-items-center rounded-full bg-blue-tint text-brand-blue">
        <I className="size-6" />
      </span>
      <h3 className="mt-4 font-bold text-navy-900">{title}</h3>
      {body && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
