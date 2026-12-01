import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  BedDouble,
  Building2,
  ChevronDown,
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
  Lock,
  Mail,
  Phone,
  User,
  UserPlus,
  Users,
} from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { AuthBrandMark } from "@/components/auth/AuthBrandMark";
import { RegisterShowcasePanel } from "@/components/auth/RegisterShowcasePanel";
import { AUTH_ROLE_ICONS } from "@/components/auth/roleIcons";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { HOSTELS, ROLE_META } from "@/mocks/users";
import { authService } from "@/services/authService";
import { useAuth } from "@/store/auth";

const ROLES = Object.keys(ROLE_META);

const LEGAL_COPY = {
  terms: {
    title: "Terms & Conditions",
    subtitle: "Lovely Professional University — Hostel Room Exchange Portal",
    points: [
      "Accounts must use an authentic university registration/staff number and official LPU email address.",
      "All room exchange requests are subject to hostel policy checks, including gender-block matching, cooling-off intervals, fee clearance, and disciplinary holds.",
      "Direct and multi-party swaps take effect only after every participating student accepts and the assigned Warden approves the transfer.",
      "Any impersonation or falsified room information may result in account suspension and disciplinary review.",
    ],
  },
  privacy: {
    title: "Privacy Policy",
    subtitle: "How your hostel & registration data is handled",
    points: [
      "We collect your name, registration number, LPU email, mobile number, and hostel/room assignment solely to verify eligibility and process room exchanges.",
      "Your room listing details are visible only to authenticated portal participants and authorized hostel staff (Wardens, Chief Warden, Hostel Admin, Dean).",
      "Every approval, rejection, and bed transfer is recorded in an auditable institutional log.",
    ],
  },
};

export const Route = createFileRoute("/register")({
  validateSearch: (s) => {
    const r = s["role"];
    return typeof r === "string" && ROLES.includes(r) ? { role: r } : {};
  },
  head: () => ({
    meta: [
      { title: "Create Account – LPU Hostel Exchange" },
      { name: "description", content: "Register for the LPU hostel room exchange portal." },
    ],
  }),
  component: RegisterPage,
});

const schema = z
  .object({
    fullName: z.string().trim().min(2, "Enter your full name").max(100),
    regNo: z.string().trim().min(3, "Enter your registration number").max(30),
    email: z.string().trim().email("Enter a valid university email").max(120),
    mobile: z
      .string()
      .trim()
      .regex(/^\d{10}$/, "Enter a valid 10-digit mobile number"),
    hostel: z.string().trim(),
    room: z.string().trim().max(20),
    password: z.string().min(6, "Password must be at least 6 characters").max(100),
    confirmPassword: z.string().min(1, "Confirm your password").max(100),
    role: z.enum(["STUDENT", "WARDEN", "CHIEF_WARDEN", "HOSTEL_ADMIN", "DEAN"]),
    terms: z
      .boolean()
      .refine((v) => v === true, "You must agree to the Terms & Conditions and Privacy Policy"),
  })
  .superRefine((data, ctx) => {
    if (data.password !== data.confirmPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["confirmPassword"],
        message: "Passwords do not match",
      });
    }
    if ((data.role === "STUDENT" || data.role === "WARDEN") && !data.hostel) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["hostel"],
        message: "Select your hostel",
      });
    }
    if (data.role === "STUDENT" && !data.room) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["room"],
        message: "Enter your room number (e.g. B-307)",
      });
    }
  });

const INPUT_CLASS =
  "w-full rounded-xl border border-input bg-background px-4 py-2.5 text-sm text-navy-900 placeholder:text-muted-foreground/75 focus:outline-hidden focus:ring-2 focus:ring-ring";

function FieldLabel({ htmlFor, icon: Icon, children, required = true }) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-bold text-navy-900 sm:text-[13px]"
    >
      <Icon className="size-4 text-navy-900/70" />
      <span>{children}</span>
      {required && <span className="text-destructive">*</span>}
    </label>
  );
}

function RegisterPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const login = useAuth((s) => s.login);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [serverError, setServerError] = useState(null);
  const [legalDoc, setLegalDoc] = useState(null);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      fullName: "",
      regNo: "",
      email: "",
      mobile: "",
      hostel: "",
      room: "",
      password: "",
      confirmPassword: "",
      role: search.role ?? "STUDENT",
      terms: false,
    },
  });

  const role = watch("role");
  const hostelRequired = role === "STUDENT" || role === "WARDEN";
  const roomRequired = role === "STUDENT";

  const onSubmit = async (values) => {
    setServerError(null);
    try {
      const res = await authService.register(values);
      login(res);
      toast.success(`Account created! Welcome, ${res.user.name}`);
      navigate({ to: ROLE_META[res.user.role].home });
    } catch (err) {
      setServerError(Object.values(err).flat()[0] ?? "Registration failed");
    }
  };

  const activeLegal = legalDoc ? LEGAL_COPY[legalDoc] : null;

  return (
    <div className="grid min-h-screen lg:grid-cols-[41%_1fr]">
      {/* Left Brand Showcase Column */}
      <RegisterShowcasePanel />

      {/* Right Registration Form Column */}
      <div className="relative flex items-center justify-center overflow-hidden bg-blue-wash px-4 py-7 sm:px-8 lg:px-10">
        <div className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-lpu-orange/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-16 size-72 rounded-full bg-lpu-orange/15 blur-3xl" />

        <div className="relative z-10 w-full max-w-[680px]">
          <div className="mb-5 lg:hidden">
            <AuthBrandMark dark />
          </div>

          {/* Header */}
          <div className="flex items-center gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-lpu-orange/15 text-lpu-orange">
              <UserPlus className="size-6" />
            </span>
            <span className="h-11 w-px bg-border" />
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-navy-900 sm:text-3xl">
                Create Your <span className="text-lpu-orange">Account</span>
              </h1>
              <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                Register using your university registration number and details.
              </p>
            </div>
          </div>

          {/* Form Card */}
          <form
            onSubmit={handleSubmit(onSubmit)}
            className="mt-5 space-y-4 rounded-2xl border border-border/90 bg-card p-5 shadow-md sm:p-6"
            noValidate
          >
            <div className="grid gap-4 sm:grid-cols-2">
              {/* Full Name */}
              <div>
                <FieldLabel htmlFor="fullName" icon={User}>
                  Full Name
                </FieldLabel>
                <input
                  id="fullName"
                  {...register("fullName")}
                  autoComplete="name"
                  placeholder="Enter your full name"
                  className={INPUT_CLASS}
                />
                {errors.fullName && (
                  <p className="mt-1 text-xs text-destructive">{errors.fullName.message}</p>
                )}
              </div>

              {/* Registration Number */}
              <div>
                <FieldLabel htmlFor="regNo" icon={GraduationCap}>
                  Registration Number
                </FieldLabel>
                <input
                  id="regNo"
                  {...register("regNo")}
                  placeholder="e.g. 12215678"
                  className={INPUT_CLASS}
                />
                {errors.regNo && (
                  <p className="mt-1 text-xs text-destructive">{errors.regNo.message}</p>
                )}
              </div>

              {/* University Email */}
              <div>
                <FieldLabel htmlFor="email" icon={Mail}>
                  University Email
                </FieldLabel>
                <input
                  id="email"
                  type="email"
                  {...register("email")}
                  autoComplete="email"
                  placeholder="e.g. 12215678@lpu.co.in"
                  className={INPUT_CLASS}
                />
                {errors.email && (
                  <p className="mt-1 text-xs text-destructive">{errors.email.message}</p>
                )}
              </div>

              {/* Mobile Number */}
              <div>
                <FieldLabel htmlFor="mobile" icon={Phone}>
                  Mobile Number
                </FieldLabel>
                <input
                  id="mobile"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  {...register("mobile")}
                  autoComplete="tel"
                  placeholder="Enter 10-digit mobile number"
                  className={INPUT_CLASS}
                />
                {errors.mobile && (
                  <p className="mt-1 text-xs text-destructive">{errors.mobile.message}</p>
                )}
              </div>

              {/* Hostel */}
              <div>
                <FieldLabel htmlFor="hostel" icon={Building2} required={hostelRequired}>
                  Hostel
                </FieldLabel>
                <div className="relative">
                  <select
                    id="hostel"
                    {...register("hostel")}
                    defaultValue=""
                    className={cn(INPUT_CLASS, "appearance-none pr-10")}
                  >
                    <option value="">
                      {hostelRequired ? "Select your hostel" : "Select hostel (optional)"}
                    </option>
                    {HOSTELS.map((h) => (
                      <option key={h.code} value={h.code}>
                        {h.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                </div>
                {errors.hostel && (
                  <p className="mt-1 text-xs text-destructive">{errors.hostel.message}</p>
                )}
              </div>

              {/* Room Number */}
              <div>
                <FieldLabel htmlFor="room" icon={BedDouble} required={roomRequired}>
                  Room Number
                </FieldLabel>
                <input
                  id="room"
                  {...register("room")}
                  placeholder={roomRequired ? "e.g. B-307" : "Optional for staff"}
                  className={INPUT_CLASS}
                />
                {errors.room && (
                  <p className="mt-1 text-xs text-destructive">{errors.room.message}</p>
                )}
              </div>

              {/* Password */}
              <div>
                <FieldLabel htmlFor="password" icon={Lock}>
                  Password
                </FieldLabel>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    {...register("password")}
                    autoComplete="new-password"
                    placeholder="Create a password"
                    className={cn(INPUT_CLASS, "pr-11")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-navy-900"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                {errors.password && (
                  <p className="mt-1 text-xs text-destructive">{errors.password.message}</p>
                )}
              </div>

              {/* Confirm Password */}
              <div>
                <FieldLabel htmlFor="confirmPassword" icon={Lock}>
                  Confirm Password
                </FieldLabel>
                <div className="relative">
                  <input
                    id="confirmPassword"
                    type={showConfirm ? "text" : "password"}
                    {...register("confirmPassword")}
                    autoComplete="new-password"
                    placeholder="Confirm your password"
                    className={cn(INPUT_CLASS, "pr-11")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((s) => !s)}
                    aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-navy-900"
                  >
                    {showConfirm ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                {errors.confirmPassword && (
                  <p className="mt-1 text-xs text-destructive">{errors.confirmPassword.message}</p>
                )}
              </div>
            </div>

            {/* Role Selection */}
            <div>
              <span className="mb-2 inline-flex items-center gap-1.5 text-xs font-bold text-navy-900 sm:text-[13px]">
                <Users className="size-4 text-navy-900/70" />
                <span>Role</span>
                <span className="text-destructive">*</span>
              </span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {ROLES.map((r) => {
                  const Icon = AUTH_ROLE_ICONS[r];
                  const active = role === r;
                  return (
                    <button
                      type="button"
                      key={r}
                      onClick={() => setValue("role", r, { shouldValidate: true })}
                      className={cn(
                        "flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-center text-xs font-semibold leading-tight transition",
                        active
                          ? "border-lpu-orange bg-lpu-orange/10 text-lpu-orange shadow-xs"
                          : "border-border bg-background text-navy-900/80 hover:border-navy-700/40 hover:text-navy-900",
                      )}
                    >
                      <Icon className="size-4 shrink-0" />
                      <span className="truncate">{ROLE_META[r].label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Terms & Privacy Checkbox */}
            <div>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground sm:text-sm">
                <input
                  type="checkbox"
                  {...register("terms")}
                  className="size-4 shrink-0 rounded border-input accent-[var(--lpu-orange)]"
                />
                <span>
                  I agree to the{" "}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      setLegalDoc("terms");
                    }}
                    className="cursor-pointer font-semibold text-brand-blue underline underline-offset-2 hover:brightness-110"
                  >
                    Terms &amp; Conditions
                  </button>{" "}
                  and{" "}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      setLegalDoc("privacy");
                    }}
                    className="cursor-pointer font-semibold text-brand-blue underline underline-offset-2 hover:brightness-110"
                  >
                    Privacy Policy
                  </button>
                  .
                </span>
              </label>
              {errors.terms && (
                <p className="mt-1 text-xs text-destructive">{errors.terms.message}</p>
              )}
            </div>

            {serverError && (
              <p
                role="alert"
                className="rounded-xl bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive sm:text-sm"
              >
                {serverError}
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-lpu-orange py-3 text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-110 disabled:opacity-70"
            >
              {isSubmitting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <UserPlus className="size-4" />
              )}
              <span>Create Account</span>
            </button>

            <p className="text-center text-xs text-muted-foreground sm:text-sm">
              Already have an account?{" "}
              <Link
                to="/login"
                search={{ role }}
                className="font-semibold text-brand-blue hover:underline"
              >
                Sign In
              </Link>
            </p>
          </form>
        </div>
      </div>

      {/* Terms & Privacy Info Sheet */}
      <Sheet open={Boolean(legalDoc)} onOpenChange={(open) => !open && setLegalDoc(null)}>
        <SheetContent side="right" className="w-full sm:max-w-md">
          {activeLegal && (
            <>
              <SheetHeader>
                <SheetTitle className="text-navy-900">{activeLegal.title}</SheetTitle>
                <SheetDescription>{activeLegal.subtitle}</SheetDescription>
              </SheetHeader>
              <ul className="mt-6 space-y-3 text-sm leading-relaxed text-ink">
                {activeLegal.points.map((point) => (
                  <li key={point} className="flex items-start gap-2.5">
                    <span className="mt-2 size-1.5 shrink-0 rounded-full bg-lpu-orange" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
