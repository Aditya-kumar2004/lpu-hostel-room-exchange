import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BedDouble,
  Building,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Eye,
  EyeOff,
  IdCard,
  LayoutGrid,
  Loader2,
  Lock,
  Mail,
  Pencil,
  Phone,
  ShieldCheck,
  SquarePen,
  User,
  UserCheck,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import campusShowcase from "@/assets/landing/campus-showcase.jpg";
import { AUTH_ROLE_ICONS } from "@/components/auth/roleIcons";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { deriveBlockLabel, formatDateTime, formatRoomType } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { ROLE_META } from "@/config/roles";
import { authService } from "@/services/authService";
import { hostelService } from "@/services/hostelService";
import { useAuth } from "@/store/auth";

export const Route = createFileRoute("/profile")({
  head: () => ({
    meta: [{ title: "My Profile – LPU Hostel Exchange" }, { name: "robots", content: "noindex" }],
  }),
  component: ProfilePage,
});

function formatMobile(raw) {
  if (!raw) return "Not added";
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  return raw;
}

function ProfilePage() {
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const queryClient = useQueryClient();

  const [editMode, setEditMode] = useState(null); // "profile" | "contact" | null
  const [fullName, setFullName] = useState("");
  const [mobile, setMobile] = useState("");
  const [regNo, setRegNo] = useState("");
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileErr, setProfileErr] = useState(null);

  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwErr, setPwErr] = useState(null);

  const { data: liveProfile } = useQuery({
    queryKey: ["my-profile", user?.id],
    queryFn: () => authService.getProfile(),
    enabled: Boolean(user),
    retry: false,
  });

  useEffect(() => {
    if (liveProfile && user) {
      setUser({ ...user, ...liveProfile });
    }
    // Only sync when liveProfile changes from server fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveProfile]);

  const { data: allocations } = useQuery({
    queryKey: ["my-allocations", user?.id],
    queryFn: () => hostelService.listMyAllocations(),
    enabled: Boolean(user) && user?.role === "STUDENT",
    retry: false,
  });

  const displayUser = liveProfile ? { ...user, ...liveProfile } : user;
  const isStudent = displayUser?.role === "STUDENT";
  const activeAllocation =
    isStudent && Array.isArray(allocations)
      ? (allocations.find((a) => a.student === displayUser?.id) ?? null)
      : null;

  const openEditSheet = (mode) => {
    setFullName(displayUser?.name ?? "");
    setMobile(displayUser?.phone_number ?? displayUser?.mobile ?? "");
    setRegNo(displayUser?.regNo ?? "");
    setProfileErr(null);
    setEditMode(mode);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const trimmedName = fullName.trim();
    const trimmedMobile = mobile.trim();
    const trimmedRegNo = regNo.trim();
    if (trimmedName.length < 2) {
      setProfileErr("Enter your full name (at least 2 characters).");
      return;
    }
    if (trimmedMobile && !/^\+?\d{10,13}$/.test(trimmedMobile.replace(/\s+/g, ""))) {
      setProfileErr("Enter a valid 10-digit mobile number.");
      return;
    }
    setProfileErr(null);
    setProfileBusy(true);
    try {
      const payload = {
        fullName: trimmedName,
        mobile: trimmedMobile.replace(/\s+/g, ""),
      };
      if (!displayUser?.regNo && trimmedRegNo) {
        payload.regNo = trimmedRegNo.toUpperCase();
      }
      const updated = await authService.updateProfile(payload);
      setUser({
        ...displayUser,
        ...updated,
        name: updated?.name ?? trimmedName,
        phone_number: updated?.phone_number ?? trimmedMobile,
      });
      queryClient.invalidateQueries({ queryKey: ["my-profile"] });
      toast.success("Profile updated successfully.");
      setEditMode(null);
    } catch (err) {
      setProfileErr(Object.values(err).flat()[0] ?? "Could not update profile.");
    } finally {
      setProfileBusy(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!currentPassword || !newPassword || !confirmPassword) {
      setPwErr("Fill in all password fields.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwErr("New passwords do not match.");
      return;
    }
    setPwErr(null);
    setPwBusy(true);
    try {
      await authService.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      toast.success("Password updated successfully.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordOpen(false);
    } catch (err) {
      setPwErr(Object.values(err).flat()[0] ?? "Could not change password.");
    } finally {
      setPwBusy(false);
    }
  };

  if (!displayUser) {
    return <DashboardLayout title="My Profile" hideHeader />;
  }

  const RoleIcon = AUTH_ROLE_ICONS[displayUser.role] ?? UserCheck;
  const roleLabel = ROLE_META[displayUser.role]?.label ?? displayUser.role;
  const initials = displayUser.name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const hostelVal = isStudent
    ? (activeAllocation?.hostel_code ?? displayUser.hostel ?? "Not Assigned")
    : (displayUser.hostel ?? "Campus-Wide");
  const roomVal = isStudent
    ? (activeAllocation?.room_number ?? displayUser.room ?? "Pending")
    : "Staff Account";
  const blockVal = isStudent
    ? activeAllocation
      ? deriveBlockLabel(activeAllocation.block_name, activeAllocation.room_number)
      : "—"
    : displayUser.hostel
      ? "All Blocks"
      : "All Hostels";
  const roomTypeVal = isStudent
    ? activeAllocation
      ? formatRoomType(activeAllocation.room_type)
      : "Not Allocated"
    : roleLabel;

  const personalRows = [
    { label: "Full Name", value: displayUser.name, icon: User },
    { label: "University Email", value: displayUser.email, icon: Mail },
    {
      label: "Mobile Number",
      value: formatMobile(displayUser.phone_number ?? displayUser.mobile),
      icon: Phone,
    },
    { label: "Registration Number", value: displayUser.regNo ?? "—", icon: IdCard },
    { label: "Role", value: roleLabel, icon: UserCheck, isBadge: true },
  ];

  const hostelTiles = isStudent
    ? [
        { label: "Hostel", value: hostelVal, icon: Building2 },
        { label: "Block", value: blockVal, icon: Building },
        { label: "Room Number", value: roomVal, icon: BedDouble },
        { label: "Room Type", value: roomTypeVal, icon: LayoutGrid },
      ]
    : [
        { label: "Assigned Hostel", value: hostelVal, icon: Building2 },
        { label: "Coverage", value: blockVal, icon: Building },
        { label: "Account Type", value: roomVal, icon: BedDouble },
        { label: "Role", value: roomTypeVal, icon: LayoutGrid },
      ];

  return (
    <DashboardLayout title="My Profile" hideHeader>
      <div className="space-y-5">
        {/* Top Hero Header with Right Curved Campus Showcase */}
        <div className="relative -mx-4 -mt-4 overflow-hidden px-4 pt-5 pb-6 sm:-mx-6 sm:-mt-6 sm:px-6 lg:-mx-8 lg:-mt-8 lg:px-8">
          <div className="pointer-events-none absolute top-0 right-0 hidden h-full w-[44%] overflow-hidden rounded-bl-[140px] border-l-4 border-lpu-orange md:block">
            <img
              src={campusShowcase}
              alt="LPU campus"
              className="size-full object-cover object-[75%_38%]"
            />
            <div className="absolute inset-0 bg-linear-to-r from-blue-wash/40 via-transparent to-transparent" />
          </div>

          <div className="relative z-10 max-w-xl">
            <nav
              aria-label="Breadcrumb"
              className="mb-1.5 flex items-center gap-1 text-xs text-muted-foreground"
            >
              <Link to={ROLE_META[displayUser.role].home} className="hover:text-brand-blue">
                {roleLabel}
              </Link>
              <ChevronRight className="size-3" />
              <span className="font-medium text-ink">My Profile</span>
            </nav>
            <h1 className="text-3xl font-extrabold tracking-tight text-navy-900">My Profile</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              View and manage your personal, hostel and account details.
            </p>
          </div>
        </div>

        {/* Profile Identity Card */}
        <div className="relative z-10 -mt-3 flex flex-col justify-between gap-4 rounded-2xl border border-border/90 bg-card p-5 shadow-sm sm:flex-row sm:items-center sm:p-6">
          <div className="flex items-center gap-4 sm:gap-5">
            <div className="relative shrink-0">
              <span className="grid size-20 place-items-center rounded-full bg-lpu-orange text-2xl font-extrabold text-primary-foreground shadow-sm">
                {initials}
              </span>
              <button
                type="button"
                onClick={() => openEditSheet("profile")}
                aria-label="Edit profile"
                className="absolute right-0 bottom-0 grid size-7 cursor-pointer place-items-center rounded-full border-2 border-card bg-navy-900 text-primary-foreground shadow-xs transition hover:bg-lpu-orange"
              >
                <Pencil className="size-3.5" />
              </button>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl font-extrabold tracking-tight text-navy-900 sm:text-2xl">
                  {displayUser.name}
                </h2>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-lpu-orange/30 bg-lpu-orange/10 px-2.5 py-0.5 text-xs font-semibold text-lpu-orange">
                  <RoleIcon className="size-3.5" />
                  <span>{roleLabel}</span>
                </span>
              </div>
              <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
                <IdCard className="size-4 text-navy-900/65" />
                <span>Registration No. {displayUser.regNo ?? "—"}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openEditSheet("profile")}
            className="inline-flex cursor-pointer items-center justify-center gap-2 self-start rounded-xl border border-border bg-background px-4 py-2 text-sm font-semibold text-navy-900 shadow-xs transition hover:border-lpu-orange hover:text-lpu-orange sm:self-center"
          >
            <Pencil className="size-4" />
            <span>Edit Profile</span>
          </button>
        </div>

        {/* Middle 2-Column Section */}
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Left: Personal Information */}
          <div className="rounded-2xl border border-border/90 bg-card p-5 shadow-sm sm:p-6">
            <div className="flex items-center gap-2.5 pb-4">
              <span className="grid size-8 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                <User className="size-4" />
              </span>
              <h3 className="text-base font-bold text-navy-900">Personal Information</h3>
            </div>

            <dl className="divide-y divide-border/70 border-t border-border/70">
              {personalRows.map((row) => {
                const Icon = row.icon;
                return (
                  <div
                    key={row.label}
                    className="grid grid-cols-[150px_1fr] items-center gap-3 py-3.5 text-sm sm:grid-cols-[180px_1fr]"
                  >
                    <dt className="inline-flex items-center gap-2 font-medium text-muted-foreground">
                      <Icon className="size-4 shrink-0 text-navy-900/55" />
                      <span>{row.label}</span>
                    </dt>
                    <dd className="min-w-0 truncate font-semibold text-navy-900">
                      {row.isBadge ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-lpu-orange/30 bg-lpu-orange/10 px-2.5 py-0.5 text-xs font-semibold text-lpu-orange">
                          <RoleIcon className="size-3.5" />
                          <span>{row.value}</span>
                        </span>
                      ) : (
                        row.value
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>

          {/* Right: Hostel Details + Quick Actions */}
          <div className="flex flex-col gap-5">
            {/* Hostel & Room Details */}
            <div className="rounded-2xl border border-border/90 bg-card p-5 shadow-sm sm:p-6">
              <div className="flex items-center gap-2.5 pb-4">
                <span className="grid size-8 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
                  <BedDouble className="size-4" />
                </span>
                <h3 className="text-base font-bold text-navy-900">
                  {isStudent ? "Hostel & Room Details" : "Assigned Hostel Scope"}
                </h3>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {hostelTiles.map((tile) => {
                  const Icon = tile.icon;
                  return (
                    <div
                      key={tile.label}
                      className="flex flex-col items-center rounded-xl border border-lpu-orange/15 bg-lpu-orange/5 px-2.5 py-3.5 text-center"
                    >
                      <Icon className="size-5 text-lpu-orange" />
                      <span className="mt-2 text-[11px] font-medium text-muted-foreground">
                        {tile.label}
                      </span>
                      <span className="mt-0.5 text-sm font-extrabold text-navy-900">
                        {tile.value}
                      </span>
                    </div>
                  );
                })}
              </div>
              {isStudent && !activeAllocation && (
                <p className="mt-3 rounded-xl border border-dashed border-border bg-blue-wash/50 px-3 py-2 text-xs text-muted-foreground">
                  No active bed allocation recorded yet. Once Hostel Administration allocates your
                  room (or you complete an approved exchange), your exact block and room type will
                  appear here.
                </p>
              )}
            </div>

            {/* Quick Actions */}
            <div className="flex-1 rounded-2xl border border-border/90 bg-card p-5 shadow-sm sm:p-6">
              <div className="flex items-center gap-2.5 pb-4">
                <Zap className="size-4 text-lpu-orange" />
                <h3 className="text-base font-bold text-navy-900">Quick Actions</h3>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => openEditSheet("profile")}
                  className="flex cursor-pointer flex-col items-center rounded-xl border border-lpu-orange/25 bg-lpu-orange/10 p-3.5 text-center transition hover:-translate-y-0.5 hover:shadow-xs"
                >
                  <SquarePen className="size-5 text-lpu-orange" />
                  <span className="mt-2 text-xs font-bold text-navy-900">Update Profile</span>
                  <span className="mt-0.5 text-[11px] text-muted-foreground">
                    Edit your personal details
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPwErr(null);
                    setPasswordOpen(true);
                  }}
                  className="flex cursor-pointer flex-col items-center rounded-xl border border-brand-blue/20 bg-blue-tint/70 p-3.5 text-center transition hover:-translate-y-0.5 hover:shadow-xs"
                >
                  <Lock className="size-5 text-brand-blue" />
                  <span className="mt-2 text-xs font-bold text-navy-900">Change Password</span>
                  <span className="mt-0.5 text-[11px] text-muted-foreground">
                    Keep your account secure
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => openEditSheet("contact")}
                  className="flex cursor-pointer flex-col items-center rounded-xl border border-violet-200 bg-violet-50/80 p-3.5 text-center transition hover:-translate-y-0.5 hover:shadow-xs"
                >
                  <Mail className="size-5 text-violet-600" />
                  <span className="mt-2 text-xs font-bold text-navy-900">Update Contact</span>
                  <span className="mt-0.5 text-[11px] text-muted-foreground">
                    Modify mobile number
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom: Account Security */}
        <div className="rounded-2xl border border-border/90 bg-card p-5 shadow-sm sm:p-6">
          <div className="flex items-center gap-2.5 pb-4">
            <span className="grid size-8 place-items-center rounded-lg bg-lpu-orange/10 text-lpu-orange">
              <ShieldCheck className="size-4" />
            </span>
            <h3 className="text-base font-bold text-navy-900">Account Security</h3>
          </div>

          <div className="grid gap-4 border-t border-border/70 pt-4 md:grid-cols-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-green-600" />
              <div>
                <p className="text-sm font-bold text-navy-900">Email Verified</p>
                <p className="text-xs text-muted-foreground">Your university email is verified</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-green-600" />
              <div>
                <p className="text-sm font-bold text-navy-900">Account Active</p>
                <p className="text-xs text-muted-foreground">Your account is in good standing</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <CalendarClock className="mt-0.5 size-5 shrink-0 text-lpu-orange" />
              <div>
                <p className="text-sm font-bold text-navy-900">Last Login</p>
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(displayUser.last_login)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Edit Profile / Contact Drawer */}
      <Sheet open={Boolean(editMode)} onOpenChange={(open) => !open && setEditMode(null)}>
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="text-navy-900">
              {editMode === "contact" ? "Update Contact Details" : "Update Profile"}
            </SheetTitle>
            <SheetDescription>
              Update your name or registered mobile number. University email and role are managed by
              LPU Hostel Administration.
            </SheetDescription>
          </SheetHeader>

          <form onSubmit={handleSaveProfile} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="profile-name"
                className="mb-1.5 block text-xs font-bold text-navy-900"
              >
                Full Name
              </label>
              <input
                id="profile-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={editMode === "contact"}
                className={cn(
                  "w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring",
                  editMode === "contact" && "bg-muted text-muted-foreground",
                )}
              />
            </div>

            <div>
              <label
                htmlFor="profile-email"
                className="mb-1.5 block text-xs font-bold text-navy-900"
              >
                University Email (Verified)
              </label>
              <input
                id="profile-email"
                value={displayUser.email}
                disabled
                className="w-full rounded-xl border border-input bg-muted px-3.5 py-2.5 text-sm text-muted-foreground"
              />
            </div>

            <div>
              <label
                htmlFor="profile-mobile"
                className="mb-1.5 block text-xs font-bold text-navy-900"
              >
                Mobile Number
              </label>
              <input
                id="profile-mobile"
                type="tel"
                inputMode="numeric"
                maxLength={13}
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="Enter 10-digit mobile number"
                className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
              />
            </div>

            {!displayUser.regNo && (
              <div>
                <label
                  htmlFor="profile-regno"
                  className="mb-1.5 block text-xs font-bold text-navy-900"
                >
                  Registration / Staff ID
                </label>
                <input
                  id="profile-regno"
                  value={regNo}
                  onChange={(e) => setRegNo(e.target.value)}
                  placeholder="Enter your university Reg / Staff ID"
                  className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-navy-900 focus:outline-hidden focus:ring-2 focus:ring-ring"
                />
              </div>
            )}

            {profileErr && (
              <p
                role="alert"
                className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                {profileErr}
              </p>
            )}

            <button
              type="submit"
              disabled={profileBusy}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-lpu-orange py-3 text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-110 disabled:opacity-70"
            >
              {profileBusy && <Loader2 className="size-4 animate-spin" />}
              <span>Save Changes</span>
            </button>
          </form>
        </SheetContent>
      </Sheet>

      {/* Change Password Drawer */}
      <Sheet open={passwordOpen} onOpenChange={setPasswordOpen}>
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="text-navy-900">Change Password</SheetTitle>
            <SheetDescription>
              Keep your Hostel Room Exchange account secure with a strong password.
            </SheetDescription>
          </SheetHeader>

          <form onSubmit={handleChangePassword} className="mt-6 space-y-4">
            <div>
              <label htmlFor="cur-pw" className="mb-1.5 block text-xs font-bold text-navy-900">
                Current Password
              </label>
              <div className="relative">
                <input
                  id="cur-pw"
                  type={showCurrent ? "text" : "password"}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 pr-10 text-sm focus:outline-hidden focus:ring-2 focus:ring-ring"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((s) => !s)}
                  aria-label="Toggle current password"
                  className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground"
                >
                  {showCurrent ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="new-pw" className="mb-1.5 block text-xs font-bold text-navy-900">
                New Password
              </label>
              <div className="relative">
                <input
                  id="new-pw"
                  type={showNew ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Create a new password"
                  className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 pr-10 text-sm focus:outline-hidden focus:ring-2 focus:ring-ring"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((s) => !s)}
                  aria-label="Toggle new password"
                  className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground"
                >
                  {showNew ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="confirm-pw" className="mb-1.5 block text-xs font-bold text-navy-900">
                Confirm New Password
              </label>
              <input
                id="confirm-pw"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
                className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm focus:outline-hidden focus:ring-2 focus:ring-ring"
              />
            </div>

            {pwErr && (
              <p
                role="alert"
                className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                {pwErr}
              </p>
            )}

            <button
              type="submit"
              disabled={pwBusy}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-lpu-orange py-3 text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-110 disabled:opacity-70"
            >
              {pwBusy && <Loader2 className="size-4 animate-spin" />}
              <span>Update Password</span>
            </button>
          </form>
        </SheetContent>
      </Sheet>
    </DashboardLayout>
  );
}
