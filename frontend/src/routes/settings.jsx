import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  BellRing,
  Building2,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  UserCog,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { Switch } from "@/components/ui/switch";
import { ROLE_META } from "@/config/roles";
import { extractApiError, formatDateTime } from "@/lib/formatters";
import { useLiveProfile } from "@/lib/useLiveProfile";
import { cn } from "@/lib/utils";
import { authService } from "@/services/authService";
import { useAuth } from "@/store/auth";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Account Settings – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SettingsPage,
});

const SECTIONS = [
  {
    id: "account",
    label: "Account & Contact",
    description: "Display name, mobile number & verified university details",
    icon: UserCog,
  },
  {
    id: "notifications",
    label: "Notifications",
    description: "Email alerts & in-app exchange notifications",
    icon: BellRing,
  },
  {
    id: "security",
    label: "Password & Security",
    description: "Password updates & active session controls",
    icon: ShieldCheck,
  },
  {
    id: "workspace",
    label: "Role & Workspace",
    description: "Permissions scope & quick portal destinations",
    icon: SlidersHorizontal,
  },
];

const DEFAULT_PREFS = {
  email_match_found: true,
  email_proposal_updates: true,
  email_approval_decisions: true,
  email_expiry_reminders: true,
  in_app_alerts: true,
  weekly_summary_digest: false,
};

const NOTIFICATION_GROUPS = [
  {
    title: "Exchange & Approval Emails",
    subtitle:
      "Control optional workflow notifications sent to your registered LPU email. Security OTP and password reset emails always stay active.",
    items: [
      {
        key: "email_match_found",
        title: "Match proposal discovered",
        description: "Email me when the matching engine finds a direct swap or 3–5 party cycle.",
      },
      {
        key: "email_proposal_updates",
        title: "Participant responses & queue readiness",
        description:
          "Email me when co-participants accept, decline, or forward a proposal for review.",
      },
      {
        key: "email_approval_decisions",
        title: "Warden & Chief Warden decisions",
        description:
          "Email me when a proposal is approved, rejected, or escalated with official remarks.",
      },
      {
        key: "email_expiry_reminders",
        title: "Expiry & deadline alerts",
        description:
          "Email me if an open request or pending proposal closes due to validity expiry.",
      },
    ],
  },
  {
    title: "Portal Inbox & Digest",
    subtitle: "Manage portal alert visibility inside the web dashboard.",
    items: [
      {
        key: "in_app_alerts",
        title: "In-app badge & toast highlights",
        description:
          "Show unread notification counters and status highlights inside the portal sidebar.",
      },
      {
        key: "weekly_summary_digest",
        title: "Weekly hostel swap summary",
        description:
          "Receive a weekly digest summarizing room availability and open matching trends.",
      },
    ],
  },
];

const ROLE_SHORTCUTS = {
  STUDENT: [
    { label: "Create Exchange Request", to: "/create-request", hint: "Submit a new swap target" },
    { label: "My Room & Allocation", to: "/my-room", hint: "Verify active room & eligibility" },
    { label: "My Proposals", to: "/proposals", hint: "Accept or decline pending matches" },
    {
      label: "Transfer Records",
      to: "/transfer-records",
      hint: "Download official transfer receipts",
    },
  ],
  WARDEN: [
    { label: "Approval Queue", to: "/approvals", hint: "Review within-hostel swap proposals" },
    { label: "Hostel Occupancy", to: "/occupancy", hint: "Inspect assigned hostel rooms & beds" },
    {
      label: "Approval History",
      to: "/approval-history",
      hint: "Audit past approvals and remarks",
    },
    {
      label: "Completed Transfers",
      to: "/transfer-records",
      hint: "Download executed swap records",
    },
  ],
  CHIEF_WARDEN: [
    { label: "Cross-Hostel Requests", to: "/cross-hostel", hint: "Manage cross-hostel rotations" },
    { label: "Approval Queue", to: "/approvals", hint: "Decide cross-hostel & escalated cycles" },
    { label: "Warden Activity", to: "/warden-activity", hint: "Monitor hostel warden turnaround" },
    { label: "Exchange Statistics", to: "/analytics", hint: "Inspect campus-wide swap funnel" },
  ],
  HOSTEL_ADMIN: [
    {
      label: "System Settings & Audit",
      to: "/admin-settings",
      hint: "View immutable AuditLog & trigger matching",
    },
    {
      label: "Policy Configuration",
      to: "/policies",
      hint: "Edit max cycle length, cooling-off & holds",
    },
    {
      label: "Portal Users & Roles",
      to: "/admin-users",
      hint: "Create & manage all 4 account roles",
    },
    {
      label: "Hostels, Rooms & Beds",
      to: "/admin-rooms",
      hint: "Manage room inventory & bed assignments",
    },
  ],
};

function AccountProfileForm({ displayUser, onUpdated }) {
  const [fullName, setFullName] = useState(displayUser?.name ?? "");
  const [mobile, setMobile] = useState(displayUser?.phone_number ?? displayUser?.mobile ?? "");
  const [formErr, setFormErr] = useState(null);

  const updateMutation = useMutation({
    mutationFn: (payload) => authService.updateProfile(payload),
    onSuccess: (updated) => {
      onUpdated(updated);
      toast.success("Account details saved to PostgreSQL.");
      setFormErr(null);
    },
    onError: (err) => {
      const msg = extractApiError(err, "Could not update account details.");
      setFormErr(msg);
      toast.error(msg);
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleanedName = fullName.trim();
    const cleanedMobile = mobile.trim().replace(/\s+/g, "");
    if (cleanedName.length < 2) {
      setFormErr("Full name must be at least 2 characters.");
      return;
    }
    if (cleanedMobile && !/^\+?\d{10,13}$/.test(cleanedMobile)) {
      setFormErr("Enter a valid 10-digit mobile number.");
      return;
    }
    setFormErr(null);
    updateMutation.mutate({ fullName: cleanedName, mobile: cleanedMobile });
  };

  const dirty =
    fullName.trim() !== (displayUser?.name ?? "").trim() ||
    mobile.trim() !== (displayUser?.phone_number ?? displayUser?.mobile ?? "").trim();

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-border/90 bg-card p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-navy-900">
              Personal &amp; Contact Information
            </h2>
            <p className="text-xs text-muted-foreground">
              Changes update your verified portal profile immediately.
            </p>
          </div>
          {dirty && (
            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
              Unsaved edits
            </span>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {formErr && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {formErr}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-1.5 text-xs">
              <span className="font-bold text-navy-900">Full Name</span>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter full name"
                className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
              />
            </label>

            <label className="block space-y-1.5 text-xs">
              <span className="font-bold text-navy-900">Mobile / Contact Number</span>
              <input
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="10-digit mobile number"
                className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
              />
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={updateMutation.isPending || !dirty}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-lpu-orange px-4 py-2 text-xs font-bold text-primary-foreground shadow-xs transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {updateMutation.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Save className="size-3.5" />
              )}
              <span>Save Contact Details</span>
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-border/90 bg-card p-5 shadow-sm">
        <div className="mb-3">
          <h2 className="text-base font-bold text-navy-900">Verified Institutional Record</h2>
          <p className="text-xs text-muted-foreground">
            Hostel, room, role, and registration identifiers are locked by university governance.
          </p>
        </div>

        <dl className="grid gap-3 sm:grid-cols-2">
          {[
            { label: "University Email", value: displayUser?.email || "—" },
            { label: "Registration / Staff ID", value: displayUser?.regNo || "Not assigned" },
            {
              label: "Assigned Role",
              value: ROLE_META[displayUser?.role]?.label || displayUser?.role || "—",
            },
            {
              label: "Hostel & Room",
              value: displayUser?.hostel
                ? `${displayUser.hostel}${displayUser.room ? ` · Room ${displayUser.room}` : ""}`
                : "Campus-wide scope",
            },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-border/75 bg-blue-wash/50 px-3.5 py-2.5"
            >
              <dt className="text-[11px] font-semibold text-muted-foreground">{item.label}</dt>
              <dd className="mt-0.5 text-sm font-bold text-navy-900">{item.value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

function NotificationPreferencesPanel({ displayUser, onUpdated }) {
  const prefs = {
    ...DEFAULT_PREFS,
    ...(displayUser?.notification_preferences ?? {}),
  };

  const prefMutation = useMutation({
    mutationFn: (nextPrefs) => authService.updateProfile({ notification_preferences: nextPrefs }),
    onSuccess: (updated, nextPrefs) => {
      onUpdated(updated);
      const enabledCount = Object.values(nextPrefs).filter(Boolean).length;
      toast.success(`Notification preferences saved (${enabledCount} active).`);
    },
    onError: (err) =>
      toast.error(extractApiError(err, "Failed to update notification preferences.")),
  });

  const handleToggle = (key, checked) => {
    prefMutation.mutate({ ...prefs, [key]: checked });
  };

  const handleReset = () => {
    prefMutation.mutate({ ...DEFAULT_PREFS });
  };

  return (
    <div className="space-y-4">
      {NOTIFICATION_GROUPS.map((group) => (
        <section
          key={group.title}
          className="rounded-2xl border border-border/90 bg-card p-5 shadow-sm"
        >
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-navy-900">{group.title}</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">{group.subtitle}</p>
            </div>
            {group.title === NOTIFICATION_GROUPS[0].title && (
              <button
                type="button"
                disabled={prefMutation.isPending}
                onClick={handleReset}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-blue-wash/70 px-3 py-1.5 text-[11px] font-bold text-navy-900 transition hover:border-lpu-orange disabled:opacity-50"
              >
                <RotateCcw className="size-3" />
                <span>Reset Defaults</span>
              </button>
            )}
          </div>

          <ul className="divide-y divide-border/70">
            {group.items.map((item) => (
              <li
                key={item.key}
                className="flex items-center justify-between gap-4 py-3.5 first:pt-1 last:pb-1"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-navy-900">{item.title}</p>
                  <p className="text-xs text-muted-foreground">{item.description}</p>
                </div>
                <Switch
                  checked={Boolean(prefs[item.key])}
                  disabled={prefMutation.isPending}
                  aria-label={item.title}
                  onCheckedChange={(checked) => handleToggle(item.key, checked)}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function PasswordSecurityPanel({ displayUser, onSignOut }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [pwErr, setPwErr] = useState(null);

  const pwChecks = [
    { label: "At least 8 characters", met: newPassword.length >= 8 },
    {
      label: "Includes uppercase letter & digit/symbol",
      met: /[A-Z]/.test(newPassword) && /[\d\W]/.test(newPassword),
    },
    {
      label: "Matches confirmation",
      met: Boolean(newPassword) && newPassword === confirmPassword,
    },
  ];

  const pwMutation = useMutation({
    mutationFn: (payload) => authService.changePassword(payload),
    onSuccess: () => {
      toast.success("Password updated cleanly.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwErr(null);
    },
    onError: (err) => {
      const msg = extractApiError(err, "Could not update password.");
      setPwErr(msg);
      toast.error(msg);
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!currentPassword || !newPassword || !confirmPassword) {
      setPwErr("Fill in current, new, and confirmation password fields.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwErr("New passwords do not match.");
      return;
    }
    setPwErr(null);
    pwMutation.mutate({
      current_password: currentPassword,
      new_password: newPassword,
      confirm_password: confirmPassword,
    });
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-border/90 bg-card p-5 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <KeyRound className="size-4 text-lpu-orange" />
          <div>
            <h2 className="text-base font-bold text-navy-900">Change Account Password</h2>
            <p className="text-xs text-muted-foreground">
              Validated against Django password strength policies before saving.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {pwErr && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {pwErr}
            </div>
          )}

          <label className="block space-y-1 text-xs">
            <span className="font-bold text-navy-900">Current Password</span>
            <div className="relative">
              <input
                type={showCurrent ? "text" : "password"}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                className="w-full rounded-xl border border-input bg-background py-2.5 pr-10 pl-3.5 text-sm focus:outline-hidden focus:ring-2 focus:ring-ring"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((v) => !v)}
                aria-label="Toggle current password visibility"
                className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-navy-900"
              >
                {showCurrent ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </label>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <label className="block space-y-1 text-xs">
              <span className="font-bold text-navy-900">New Password</span>
              <div className="relative">
                <input
                  type={showNew ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Create strong password"
                  className="w-full rounded-xl border border-input bg-background py-2.5 pr-10 pl-3.5 text-sm focus:outline-hidden focus:ring-2 focus:ring-ring"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  aria-label="Toggle new password visibility"
                  className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-navy-900"
                >
                  {showNew ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-bold text-navy-900">Confirm New Password</span>
              <input
                type={showNew ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm focus:outline-hidden focus:ring-2 focus:ring-ring"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-3 rounded-xl border border-border/75 bg-blue-wash/50 px-3.5 py-2.5">
            {pwChecks.map((rule) => (
              <span
                key={rule.label}
                className={cn(
                  "inline-flex items-center gap-1.5 text-[11px] font-semibold",
                  rule.met ? "text-emerald-700" : "text-muted-foreground",
                )}
              >
                {rule.met ? (
                  <CheckCircle2 className="size-3.5 text-emerald-600" />
                ) : (
                  <Circle className="size-3.5" />
                )}
                <span>{rule.label}</span>
              </span>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Link
              to="/forgot-password"
              className="text-xs font-semibold text-brand-blue transition hover:text-lpu-orange"
            >
              Forgot password? Recover with Email OTP →
            </Link>
            <button
              type="submit"
              disabled={pwMutation.isPending}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-bold text-white transition hover:bg-navy-800 disabled:opacity-50"
            >
              {pwMutation.isPending && <Loader2 className="size-3.5 animate-spin" />}
              <span>Update Password</span>
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-border/90 bg-card p-5 shadow-sm">
        <h2 className="text-base font-bold text-navy-900">Session &amp; Authentication Status</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Signing out blacklists your current JWT refresh token on the server.
        </p>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 text-xs">
          <div className="rounded-xl border border-border/75 bg-blue-wash/50 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-muted-foreground">Last Server Sign-In</p>
            <p className="mt-0.5 font-bold text-navy-900">
              {formatDateTime(displayUser?.last_login, "Active session")}
            </p>
          </div>
          <div className="rounded-xl border border-border/75 bg-blue-wash/50 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-muted-foreground">Account Verification</p>
            <p className="mt-0.5 inline-flex items-center gap-1.5 font-bold text-emerald-700">
              <CheckCircle2 className="size-3.5" />
              <span>University OTP Verified · Active</span>
            </p>
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
          >
            <LogOut className="size-3.5" />
            <span>Sign Out &amp; Revoke Session Token</span>
          </button>
        </div>
      </section>
    </div>
  );
}

function SettingsPage() {
  const displayUser = useLiveProfile();
  const refresh = useAuth((s) => s.refresh);
  const logout = useAuth((s) => s.logout);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [activeSection, setActiveSection] = useState("account");

  const handleProfileUpdated = (updated) => {
    const current = useAuth.getState().user;
    if (current && updated) {
      useAuth.getState().setUser({ ...current, ...updated });
    }
    queryClient.invalidateQueries({ queryKey: ["my-profile"] });
  };

  const handleSignOut = async () => {
    try {
      await authService.logout(refresh);
    } catch {
      // Clear local session even if server refresh token already expired
    }
    logout();
    navigate({ to: "/login" });
  };

  if (!displayUser) {
    return <DashboardLayout title="Account Settings" />;
  }

  const roleMeta = ROLE_META[displayUser.role] ?? { label: displayUser.role, home: "/student" };
  const initials = (displayUser.name || displayUser.email || "LP")
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const shortcuts = ROLE_SHORTCUTS[displayUser.role] ?? ROLE_SHORTCUTS.STUDENT;

  return (
    <DashboardLayout title="Account Settings">
      <div className="space-y-4">
        {/* Top Account Summary Banner */}
        <div className="flex flex-col gap-4 rounded-2xl border border-border/90 bg-card p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="grid size-13 shrink-0 place-items-center rounded-2xl border-2 border-lpu-orange/35 bg-navy-900 text-base font-extrabold text-white">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-lg font-extrabold text-navy-900">
                  {displayUser.name}
                </h1>
                <span className="rounded-full bg-lpu-orange/15 px-2.5 py-0.5 text-[11px] font-bold text-lpu-orange">
                  {roleMeta.label}
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                  Active
                </span>
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Mail className="size-3.5 text-brand-blue" />
                  <span>{displayUser.email}</span>
                </span>
                {displayUser.hostel && (
                  <span className="inline-flex items-center gap-1">
                    <Building2 className="size-3.5 text-lpu-orange" />
                    <span>
                      {displayUser.hostel}
                      {displayUser.room ? ` · ${displayUser.room}` : ""}
                    </span>
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {displayUser.role === "HOSTEL_ADMIN" && (
              <Link
                to="/admin-settings"
                className="inline-flex items-center gap-1 rounded-xl border border-lpu-orange/35 bg-lpu-orange/10 px-3 py-2 text-xs font-bold text-lpu-orange transition hover:bg-lpu-orange/15"
              >
                <span>System Settings &amp; Audit</span>
                <ArrowRight className="size-3.5" />
              </Link>
            )}
            <Link
              to="/profile"
              className="inline-flex items-center gap-1 rounded-xl border border-border bg-blue-wash/75 px-3 py-2 text-xs font-bold text-navy-900 transition hover:border-lpu-orange"
            >
              <span>Full Profile</span>
              <ArrowRight className="size-3.5" />
            </Link>
          </div>
        </div>

        {/* Left Category Navigation + Active Settings Content */}
        <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
          <aside className="rounded-2xl border border-border/90 bg-card p-2.5 shadow-sm lg:self-start">
            <nav aria-label="Settings sections" className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
              {SECTIONS.map((sec) => {
                const Icon = sec.icon;
                const active = activeSection === sec.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setActiveSection(sec.id)}
                    className={cn(
                      "flex cursor-pointer items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition",
                      active
                        ? "bg-navy-900 text-white shadow-xs"
                        : "text-navy-900 hover:bg-blue-wash/80",
                    )}
                  >
                    <Icon
                      className={cn(
                        "mt-0.5 size-4 shrink-0",
                        active ? "text-lpu-orange" : "text-muted-foreground",
                      )}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold leading-tight">{sec.label}</p>
                      <p
                        className={cn(
                          "mt-0.5 hidden text-[11px] leading-snug lg:block",
                          active ? "text-white/75" : "text-muted-foreground",
                        )}
                      >
                        {sec.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </nav>
          </aside>

          <div className="min-w-0">
            {activeSection === "account" && (
              <AccountProfileForm
                key={`${displayUser.id}:${displayUser.name}:${displayUser.phone_number}`}
                displayUser={displayUser}
                onUpdated={handleProfileUpdated}
              />
            )}

            {activeSection === "notifications" && (
              <NotificationPreferencesPanel
                displayUser={displayUser}
                onUpdated={handleProfileUpdated}
              />
            )}

            {activeSection === "security" && (
              <PasswordSecurityPanel displayUser={displayUser} onSignOut={handleSignOut} />
            )}

            {activeSection === "workspace" && (
              <section className="rounded-2xl border border-border/90 bg-card p-5 shadow-sm">
                <div className="mb-4">
                  <h2 className="text-base font-bold text-navy-900">
                    Role Workspace &amp; Permissions ({roleMeta.label})
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Direct shortcuts to live modules authorized for your university portal role.
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {shortcuts.map((item) => (
                    <Link
                      key={item.to + item.label}
                      to={item.to}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border/80 bg-blue-wash/50 p-3.5 transition hover:border-lpu-orange hover:bg-card"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-navy-900">{item.label}</p>
                        <p className="text-xs text-muted-foreground">{item.hint}</p>
                      </div>
                      <ArrowRight className="size-4 shrink-0 text-lpu-orange" />
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
