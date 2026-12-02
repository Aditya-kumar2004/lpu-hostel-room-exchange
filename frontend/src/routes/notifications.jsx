import { createFileRoute } from "@tanstack/react-router";
import {
  Bell,
  Check,
  CheckCheck,
  IdCard,
  Loader2,
  Mail,
  MessageSquareText,
  User,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/common/EmptyState";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { formatDateTime } from "@/lib/formatters";
import { useNotifications } from "@/lib/useNotifications";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/notifications")({
  head: () => ({
    meta: [
      { title: "Notifications – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: NotificationsPage,
});

function NotificationsPage() {
  const { notifications, unreadCount, isLoading, markRead, markAllRead, markingAll } =
    useNotifications();
  const [filter, setFilter] = useState("ALL");

  const visibleNotifications = useMemo(() => {
    if (filter === "UNREAD") return notifications.filter((n) => !n.is_read);
    return notifications;
  }, [notifications, filter]);

  return (
    <DashboardLayout title="Notifications">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFilter("ALL")}
              className={cn(
                "cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition",
                filter === "ALL"
                  ? "bg-lpu-orange text-primary-foreground shadow-xs"
                  : "bg-blue-wash text-navy-900 hover:bg-blue-tint",
              )}
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter("UNREAD")}
              className={cn(
                "cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition",
                filter === "UNREAD"
                  ? "bg-lpu-orange text-primary-foreground shadow-xs"
                  : "bg-blue-wash text-navy-900 hover:bg-blue-tint",
              )}
            >
              Unread ({unreadCount})
            </button>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              disabled={markingAll}
              onClick={() => {
                markAllRead();
                toast.success("All notifications marked as read.");
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-semibold text-navy-900 transition hover:border-lpu-orange hover:text-lpu-orange disabled:opacity-60"
            >
              <CheckCheck className="size-3.5" />
              <span>Mark All Read</span>
            </button>
          )}
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center rounded-2xl border border-border bg-card py-14 text-sm text-muted-foreground">
            <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
            <span>Loading notifications…</span>
          </div>
        ) : visibleNotifications.length === 0 ? (
          <EmptyState
            icon={Bell}
            title={filter === "UNREAD" ? "No unread notifications" : "No notifications yet"}
            body="Contact support inquiries, exchange matches, multi-party proposals, and approvals will appear here."
          />
        ) : (
          <div className="space-y-3">
            {visibleNotifications.map((item) => {
              const hasSender = Boolean(
                item.sender_name || item.sender_reg_no || item.sender_email,
              );
              return (
                <article
                  key={item.id}
                  className={cn(
                    "rounded-2xl border bg-card p-5 shadow-xs transition",
                    !item.is_read
                      ? "border-lpu-orange/45 bg-lpu-orange/[0.03]"
                      : "border-border/90",
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-tint px-2.5 py-0.5 text-[11px] font-bold text-brand-blue">
                          <MessageSquareText className="size-3" />
                          <span>
                            {item.category === "CONTACT_INQUIRY"
                              ? "Contact Query"
                              : item.category === "EXCHANGE_MATCH"
                                ? "Exchange Match"
                                : item.category === "EXCHANGE_APPROVAL"
                                  ? "Approval Update"
                                  : item.category === "EXCHANGE_TRANSFER"
                                    ? "Room Transfer"
                                    : "Notice"}
                          </span>
                        </span>
                        {!item.is_read && (
                          <span className="rounded-full bg-lpu-orange/15 px-2.5 py-0.5 text-[11px] font-bold text-lpu-orange">
                            New
                          </span>
                        )}
                        <span className="text-xs text-muted-foreground">
                          {formatDateTime(item.created_at, "")}
                        </span>
                      </div>
                      <h2 className="mt-2 text-base font-extrabold text-navy-900">{item.title}</h2>
                    </div>

                    {!item.is_read && (
                      <button
                        type="button"
                        onClick={() => markRead(item.id)}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold text-navy-900 transition hover:border-lpu-orange hover:text-lpu-orange"
                      >
                        <Check className="size-3.5 text-lpu-orange" />
                        <span>Mark read</span>
                      </button>
                    )}
                  </div>

                  {hasSender && (
                    <div className="mt-3 grid gap-2 rounded-xl border border-border/70 bg-blue-wash/60 px-3.5 py-2.5 text-xs sm:grid-cols-3">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <User className="size-3.5 shrink-0 text-lpu-orange" />
                        <span className="text-muted-foreground">Name:</span>
                        <span className="truncate font-bold text-navy-900">
                          {item.sender_name || "—"}
                        </span>
                      </div>
                      <div className="flex min-w-0 items-center gap-1.5">
                        <IdCard className="size-3.5 shrink-0 text-lpu-orange" />
                        <span className="text-muted-foreground">Reg No:</span>
                        <span className="truncate font-bold text-navy-900">
                          {item.sender_reg_no || "Not provided"}
                        </span>
                      </div>
                      <div className="flex min-w-0 items-center gap-1.5">
                        <Mail className="size-3.5 shrink-0 text-lpu-orange" />
                        <span className="text-muted-foreground">Email:</span>
                        {item.sender_email ? (
                          <a
                            href={`mailto:${item.sender_email}`}
                            className="truncate font-bold text-brand-blue hover:underline"
                          >
                            {item.sender_email}
                          </a>
                        ) : (
                          <span className="font-bold text-navy-900">—</span>
                        )}
                      </div>
                    </div>
                  )}

                  <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink">
                    {item.message}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
