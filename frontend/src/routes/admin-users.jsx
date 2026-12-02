import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Power,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { OverviewStatGrid } from "@/components/dashboard/OverviewPrimitives";
import { extractApiError, formatDateTime } from "@/lib/formatters";
import { useLiveProfile } from "@/lib/useLiveProfile";
import { cn } from "@/lib/utils";
import { authService } from "@/services/authService";
import { hostelService } from "@/services/hostelService";

export const Route = createFileRoute("/admin-users")({
  head: () => ({
    meta: [
      { title: "Portal Users & Role Management – LPU Hostel Exchange" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminUsersPage,
});

const ROLE_OPTIONS = [
  { value: "STUDENT", label: "Student" },
  { value: "WARDEN", label: "Warden" },
  { value: "CHIEF_WARDEN", label: "Chief Warden" },
  { value: "HOSTEL_ADMIN", label: "Hostel Admin" },
];

function UserManagementRow({ account, isSelf, hostels, busy, onUpdate }) {
  const [role, setRole] = useState(account.role);
  const [hostel, setHostel] = useState(account.hostel || "");
  const dirty = role !== account.role || hostel !== (account.hostel || "");

  const fullName = `${account.first_name || ""} ${account.last_name || ""}`.trim() || account.email;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-blue-wash/45 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-bold text-navy-900">{fullName}</p>
          {isSelf && (
            <span className="rounded-full bg-lpu-orange/15 px-2 py-0.5 text-[10px] font-bold text-lpu-orange">
              You
            </span>
          )}
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[10px] font-bold",
              account.is_active ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700",
            )}
          >
            {account.is_active ? "Active" : "Inactive"}
          </span>
        </div>
        <p className="truncate text-[11px] text-muted-foreground">
          {account.email} {account.reg_no ? `· Reg ${account.reg_no}` : ""}{" "}
          {account.room ? `· Room ${account.room}` : ""}
        </p>
        <p className="text-[10px] text-muted-foreground">
          Last sign-in: {formatDateTime(account.last_login, "Never signed in")}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={role}
          disabled={isSelf || busy}
          onChange={(e) => setRole(e.target.value)}
          aria-label={`Role for ${fullName}`}
          className="rounded-xl border border-input bg-background px-2.5 py-1.5 text-xs font-semibold text-navy-900 disabled:opacity-50"
        >
          {ROLE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          value={hostel}
          disabled={isSelf || busy}
          onChange={(e) => setHostel(e.target.value)}
          aria-label={`Hostel for ${fullName}`}
          className="rounded-xl border border-input bg-background px-2.5 py-1.5 text-xs font-semibold text-navy-900 disabled:opacity-50"
        >
          <option value="">No Hostel</option>
          {hostels.map((h) => (
            <option key={h.id} value={h.code}>
              {h.code}
            </option>
          ))}
        </select>

        {dirty && !isSelf && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onUpdate(account.id, { role, hostel })}
            className="cursor-pointer rounded-xl bg-lpu-orange px-3 py-1.5 text-xs font-bold text-primary-foreground transition hover:brightness-110 disabled:opacity-50"
          >
            Save
          </button>
        )}

        {!isSelf && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onUpdate(account.id, { is_active: !account.is_active })}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition disabled:opacity-50",
              account.is_active
                ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100",
            )}
          >
            <Power className="size-3" />
            <span>{account.is_active ? "Disable" : "Enable"}</span>
          </button>
        )}
      </div>
    </div>
  );
}

function AdminUsersPage() {
  const displayUser = useLiveProfile();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [createErr, setCreateErr] = useState(null);
  const [newUser, setNewUser] = useState({
    fullName: "",
    email: "",
    regNo: "",
    mobile: "",
    role: "STUDENT",
    hostel: "",
    room: "",
    password: "",
  });

  const { data: users, isLoading: usersLoading } = useQuery({
    queryKey: ["admin-users-directory"],
    queryFn: () => authService.listUsers(),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const { data: hostels } = useQuery({
    queryKey: ["hostels", "active"],
    queryFn: () => hostelService.listHostels({ isActive: true }),
    enabled: Boolean(displayUser),
    retry: false,
  });

  const usersList = useMemo(() => (Array.isArray(users) ? users : []), [users]);
  const hostelsList = useMemo(() => (Array.isArray(hostels) ? hostels : []), [hostels]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return usersList.filter((u) => {
      if (roleFilter && u.role !== roleFilter) return false;
      if (!q) return true;
      const full = `${u.first_name || ""} ${u.last_name || ""}`.toLowerCase();
      return (
        full.includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.reg_no ?? "").toLowerCase().includes(q) ||
        (u.hostel ?? "").toLowerCase().includes(q)
      );
    });
  }, [usersList, search, roleFilter]);

  const createMutation = useMutation({
    mutationFn: (payload) => authService.createUser(payload),
    onSuccess: (created) => {
      toast.success(`Created ${created.role} account for ${created.email}.`);
      setCreateErr(null);
      setNewUser({
        fullName: "",
        email: "",
        regNo: "",
        mobile: "",
        role: "STUDENT",
        hostel: "",
        room: "",
        password: "",
      });
      queryClient.invalidateQueries({ queryKey: ["admin-users-directory"] });
      queryClient.invalidateQueries({ queryKey: ["admin-allocations-active"] });
    },
    onError: (err) => {
      const msg = extractApiError(err, "Failed to create account.");
      setCreateErr(msg);
      toast.error(msg);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ userId, payload }) => authService.updateUserRole(userId, payload),
    onSuccess: (updated) => {
      toast.success(`Updated account settings for ${updated.email}.`);
      queryClient.invalidateQueries({ queryKey: ["admin-users-directory"] });
    },
    onError: (err) => toast.error(extractApiError(err, "Failed to update account.")),
  });

  const handleCreateUser = (e) => {
    e.preventDefault();
    if (!newUser.fullName.trim() || !newUser.email.trim() || !newUser.password) {
      const msg = "Full name, email, and initial password are required.";
      setCreateErr(msg);
      toast.error(msg);
      return;
    }
    if (newUser.role === "WARDEN" && !newUser.hostel) {
      const msg = "Warden accounts must specify an assigned hostel.";
      setCreateErr(msg);
      toast.error(msg);
      return;
    }
    setCreateErr(null);
    createMutation.mutate({
      ...newUser,
      fullName: newUser.fullName.trim(),
      email: newUser.email.trim().toLowerCase(),
      regNo: newUser.regNo.trim(),
      mobile: newUser.mobile.trim(),
      room: newUser.room.trim(),
    });
  };

  const studentCount = usersList.filter((u) => u.role === "STUDENT").length;
  const wardenCount = usersList.filter((u) => u.role === "WARDEN").length;
  const seniorCount = usersList.filter(
    (u) => u.role === "CHIEF_WARDEN" || u.role === "HOSTEL_ADMIN",
  ).length;

  const stats = [
    {
      label: "Total Accounts",
      value: usersList.length,
      icon: Users,
      tone: "bg-lpu-orange/15 text-lpu-orange",
    },
    {
      label: "Students",
      value: studentCount,
      icon: UserCheck,
      tone: "bg-blue-tint text-brand-blue",
    },
    {
      label: "Wardens",
      value: wardenCount,
      icon: ShieldCheck,
      tone: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Chief & Admins",
      value: seniorCount,
      icon: CheckCircle2,
      tone: "bg-violet-50 text-violet-600",
    },
  ];

  return (
    <DashboardLayout roles={["HOSTEL_ADMIN"]} title="Users & Role Administration">
      <div className="space-y-4">
        <div className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
          <h1 className="text-lg font-extrabold text-navy-900">
            Complete User &amp; Role Administration
          </h1>
          <p className="text-xs text-muted-foreground">
            Create Student, Warden, Chief Warden, or Hostel Admin accounts and manage hostel scopes
            and active access.
          </p>
        </div>

        <OverviewStatGrid stats={stats} />

        {/* Create User Form */}
        <form
          onSubmit={handleCreateUser}
          className="space-y-3 rounded-2xl border border-border/90 bg-card p-4 shadow-sm"
        >
          <div className="flex items-center gap-2">
            <UserPlus className="size-4 text-lpu-orange" />
            <h2 className="text-sm font-bold text-navy-900">Create Portal Account</h2>
          </div>

          {createErr && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
              {createErr}
            </div>
          )}

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <input
              value={newUser.fullName}
              onChange={(e) => setNewUser((s) => ({ ...s, fullName: e.target.value }))}
              placeholder="Full Name"
              className="rounded-xl border border-input bg-background px-3 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
            />
            <input
              type="email"
              value={newUser.email}
              onChange={(e) => setNewUser((s) => ({ ...s, email: e.target.value }))}
              placeholder="University Email (@lpu.in / @lpu.co.in)"
              className="rounded-xl border border-input bg-background px-3 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
            />
            <input
              value={newUser.regNo}
              onChange={(e) => setNewUser((s) => ({ ...s, regNo: e.target.value }))}
              placeholder="Reg / Staff ID (optional)"
              className="rounded-xl border border-input bg-background px-3 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
            />
            <input
              value={newUser.mobile}
              onChange={(e) => setNewUser((s) => ({ ...s, mobile: e.target.value }))}
              placeholder="Mobile Number (optional)"
              className="rounded-xl border border-input bg-background px-3 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
            />
            <select
              value={newUser.role}
              onChange={(e) => setNewUser((s) => ({ ...s, role: e.target.value }))}
              className="rounded-xl border border-input bg-background px-3 py-2 text-xs font-semibold text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
            >
              {ROLE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              value={newUser.hostel}
              onChange={(e) => setNewUser((s) => ({ ...s, hostel: e.target.value }))}
              className="rounded-xl border border-input bg-background px-3 py-2 text-xs font-semibold text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
            >
              <option value="">Assigned Hostel (Required for Warden)</option>
              {hostelsList.map((h) => (
                <option key={h.id} value={h.code}>
                  {h.code} · {h.name}
                </option>
              ))}
            </select>
            <input
              value={newUser.room}
              onChange={(e) => setNewUser((s) => ({ ...s, room: e.target.value }))}
              placeholder="Room No. (Students auto-link)"
              className="rounded-xl border border-input bg-background px-3 py-2 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
            />
            <div className="relative">
              <input
                type={showPw ? "text" : "password"}
                value={newUser.password}
                onChange={(e) => setNewUser((s) => ({ ...s, password: e.target.value }))}
                placeholder="Temporary Password (min 8 chars)"
                className="w-full rounded-xl border border-input bg-background py-2 pr-9 pl-3 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-label="Toggle temporary password visibility"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-navy-900"
              >
                {showPw ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              </button>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-lpu-orange px-4 py-2 text-xs font-bold text-primary-foreground shadow-xs transition hover:brightness-110 disabled:opacity-60"
            >
              {createMutation.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <UserPlus className="size-3.5" />
              )}
              <span>Create Account</span>
            </button>
          </div>
        </form>

        {/* Directory List */}
        <section className="rounded-2xl border border-border/90 bg-card p-4 shadow-sm">
          <div className="mb-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-sm font-bold text-navy-900">
              Account Directory ({filteredUsers.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, email, reg no, hostel…"
                  className="rounded-xl border border-input bg-background py-1.5 pr-3 pl-8 text-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
                />
              </div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="rounded-xl border border-input bg-background px-3 py-1.5 text-xs font-semibold text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
              >
                <option value="">All Roles</option>
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {usersLoading ? (
            <div className="flex h-36 items-center justify-center text-xs text-muted-foreground">
              <Loader2 className="mr-2 size-4 animate-spin text-lpu-orange" />
              <span>Loading portal accounts…</span>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-blue-wash/50 p-6 text-center text-xs text-muted-foreground">
              No portal users match the selected filters.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredUsers.map((account) => (
                <UserManagementRow
                  key={`${account.id}:${account.role}:${account.hostel || ""}:${account.is_active}`}
                  account={account}
                  isSelf={account.id === displayUser?.id}
                  hostels={hostelsList}
                  busy={updateMutation.isPending}
                  onUpdate={(userId, payload) => updateMutation.mutate({ userId, payload })}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </DashboardLayout>
  );
}
