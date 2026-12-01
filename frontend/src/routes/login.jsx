import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeftRight,
  Bell,
  ClipboardCheck,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import campusShowcase from "@/assets/landing/campus-showcase.jpg";
import { AuthBrandMark } from "@/components/auth/AuthBrandMark";
import { AUTH_ROLE_ICONS } from "@/components/auth/roleIcons";
import { cn } from "@/lib/utils";
import { DEMO_USERS, ROLE_META } from "@/mocks/users";
import { authService } from "@/services/authService";
import { useAuth } from "@/store/auth";

const ROLES = Object.keys(ROLE_META);

const LEFT_HIGHLIGHTS = [
  { icon: ArrowLeftRight, line1: "Direct &", line2: "Multi-Party Swaps" },
  { icon: ShieldCheck, line1: "Policy-Driven", line2: "Validations" },
  { icon: Users, line1: "Warden", line2: "Approved" },
];

const RIGHT_HIGHLIGHTS = [
  { icon: ArrowLeftRight, line1: "Manage", line2: "Exchange Requests" },
  { icon: Bell, line1: "Get", line2: "Real-Time Updates" },
  { icon: ClipboardCheck, line1: "Track", line2: "Transfer History" },
];

export const Route = createFileRoute("/login")({
  validateSearch: (s) => {
    const r = s["role"];
    return typeof r === "string" && ROLES.includes(r) ? { role: r } : {};
  },
  head: () => ({
    meta: [
      { title: "Login – LPU Hostel Exchange" },
      { name: "description", content: "Sign in to the LPU hostel exchange portal." },
    ],
  }),
  component: LoginPage,
});

const schema = z.object({
  identifier: z.string().trim().min(1, "Enter your email or registration number").max(120),
  password: z.string().min(6, "Password must be at least 6 characters").max(100),
  role: z.enum(["STUDENT", "WARDEN", "CHIEF_WARDEN", "HOSTEL_ADMIN", "DEAN"]),
  remember: z.boolean(),
});

function LoginPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const login = useAuth((s) => s.login);
  const [show, setShow] = useState(false);
  const [serverError, setServerError] = useState(null);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { identifier: "", password: "", role: search.role ?? "STUDENT", remember: true },
  });
  const role = watch("role");

  const onSubmit = async (v) => {
    setServerError(null);
    try {
      const res = await authService.login(v);
      login(res);
      toast.success(`Welcome, ${res.user.name}`);
      navigate({ to: ROLE_META[res.user.role].home });
    } catch (e) {
      const err = e;
      setServerError(Object.values(err).flat()[0] ?? "Login failed");
    }
  };

  const fill = (r) => {
    const u = DEMO_USERS.find((d) => d.role === r);
    setValue("role", r);
    setValue("identifier", u.email);
    setValue("password", u.password);
    setServerError(null);
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Left Brand Showcase Column */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-navy-900 lg:flex">
        {/* Campus Showcase at Bottom Right */}
        <img
          src={campusShowcase}
          alt="LPU campus"
          className="pointer-events-none absolute inset-0 size-full object-cover object-[72%_bottom] opacity-65"
        />
        <div className="pointer-events-none absolute inset-0 bg-linear-to-b from-navy-900 via-navy-900/75 to-navy-900/35" />

        <div className="relative z-10 flex flex-1 flex-col justify-between px-10 pt-8 pb-6 xl:px-14">
          <AuthBrandMark />

          <div className="my-auto max-w-lg py-6">
            <p className="inline-flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-lpu-orange">
              <span className="h-px w-8 bg-lpu-orange" />
              <span>Hostel Exchange Portal</span>
            </p>
            <h2 className="mt-3 text-4xl font-extrabold leading-[1.12] tracking-tight text-primary-foreground xl:text-[2.6rem]">
              Fair Room Exchanges,
              <br />
              <span className="text-lpu-orange">Officially Approved</span>
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-primary-foreground/85 sm:text-base">
              Sign in with your university credentials to manage room exchange requests, proposals
              and approvals.
            </p>

            {/* 3 Highlight Badges */}
            <div className="mt-7 grid grid-cols-3 divide-x divide-primary-foreground/20 text-center">
              {LEFT_HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.line2} className="flex flex-col items-center px-2">
                    <span className="grid size-10 place-items-center rounded-xl border border-primary-foreground/25 bg-navy-900/55 text-lpu-orange backdrop-blur-xs">
                      <Icon className="size-5" />
                    </span>
                    <span className="mt-2.5 text-xs font-medium leading-snug text-primary-foreground/90">
                      {item.line1}
                      <br />
                      {item.line2}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div />
        </div>

        {/* Bottom Curved Orange Ribbon + Copyright */}
        <div className="relative z-10">
          <svg
            viewBox="0 0 720 56"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="block h-10 w-full"
          >
            <path d="M0,10 C190,-2 350,24 540,48 L0,56 Z" fill="var(--lpu-orange)" />
            <path d="M0,24 C200,44 400,52 720,40 L720,56 L0,56 Z" fill="var(--navy-900)" />
          </svg>
          <div className="bg-navy-900 px-10 pb-5 pt-1 text-xs text-primary-foreground/75 xl:px-14">
            © 2026 Lovely Professional University. All Rights Reserved.
          </div>
        </div>
      </div>

      {/* Right Sign-In Column */}
      <div className="relative flex items-center justify-center overflow-hidden bg-blue-wash px-4 py-8 sm:px-8">
        <div className="pointer-events-none absolute -top-20 -right-20 size-64 rounded-full bg-lpu-orange/15 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-20 -left-20 size-64 rounded-full bg-blue-tint/70 blur-2xl" />

        <div className="relative z-10 w-full max-w-[490px]">
          <div className="mb-5 lg:hidden">
            <AuthBrandMark dark />
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-navy-900">Sign In</h1>
          <span className="mt-1.5 block h-0.5 w-8 rounded-full bg-lpu-orange" />
          <p className="mt-2.5 text-sm text-muted-foreground">
            Choose your role and enter your credentials to continue.
          </p>

          {/* Form Card */}
          <form
            onSubmit={handleSubmit(onSubmit)}
            className="mt-5 space-y-4 rounded-2xl border border-border/90 bg-card p-5 shadow-md sm:p-6"
            noValidate
          >
            <div>
              <span className="mb-2 block text-xs font-bold text-navy-900 sm:text-sm">
                Select Your Role
              </span>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {ROLES.map((r) => {
                  const Icon = AUTH_ROLE_ICONS[r];
                  const active = role === r;
                  return (
                    <button
                      type="button"
                      key={r}
                      onClick={() => setValue("role", r)}
                      className={cn(
                        "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-center text-[11px] font-semibold leading-tight transition",
                        active
                          ? "border-lpu-orange bg-lpu-orange/10 text-lpu-orange shadow-xs"
                          : "border-border bg-background text-navy-900/75 hover:border-navy-700/40 hover:text-navy-900",
                      )}
                    >
                      <Icon className="size-4" />
                      <span>{ROLE_META[r].label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="identifier"
                className="mb-1.5 inline-flex items-center gap-2 text-xs font-bold text-navy-900 sm:text-sm"
              >
                <Mail className="size-4 text-navy-900/65" />
                <span>Email or Registration Number</span>
              </label>
              <input
                id="identifier"
                {...register("identifier")}
                autoComplete="username"
                className="w-full rounded-xl border border-input bg-background px-4 py-2.5 text-sm focus:outline-hidden focus:ring-2 focus:ring-ring"
                placeholder="e.g. 12215678 or student@lpu.co.in"
              />
              {errors.identifier && (
                <p className="mt-1 text-xs text-destructive">{errors.identifier.message}</p>
              )}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="password"
                  className="inline-flex items-center gap-2 text-xs font-bold text-navy-900 sm:text-sm"
                >
                  <Lock className="size-4 text-navy-900/65" />
                  <span>Password</span>
                </label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-semibold text-brand-blue hover:underline"
                >
                  Forgot Password?
                </Link>
              </div>
              <div className="relative">
                <input
                  id="password"
                  type={show ? "text" : "password"}
                  {...register("password")}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-input bg-background px-4 py-2.5 pr-11 text-sm focus:outline-hidden focus:ring-2 focus:ring-ring"
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  aria-label={show ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-navy-900"
                >
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              {errors.password && (
                <p className="mt-1 text-xs text-destructive">{errors.password.message}</p>
              )}
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-muted-foreground sm:text-sm">
              <input
                type="checkbox"
                {...register("remember")}
                className="size-4 rounded border-input accent-[var(--lpu-orange)]"
              />
              Remember me
            </label>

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
                <LogIn className="size-4" />
              )}
              <span>Sign In</span>
            </button>

            <p className="text-center text-xs text-muted-foreground sm:text-sm">
              Don&apos;t have an account?{" "}
              <Link
                to="/register"
                search={{ role }}
                className="font-semibold text-brand-blue hover:underline"
              >
                Create Account
              </Link>
            </p>
          </form>

          {/* Bottom Peach 3-Item Strip */}
          <div className="mt-4 grid grid-cols-3 divide-x divide-lpu-orange/20 rounded-2xl border border-lpu-orange/20 bg-lpu-orange/10 px-2 py-3 text-center">
            {RIGHT_HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.line2} className="flex flex-col items-center px-2">
                  <Icon className="size-5 text-lpu-orange" />
                  <p className="mt-1.5 text-[11px] font-semibold leading-tight text-navy-900">
                    {item.line1}
                    <br />
                    {item.line2}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Demo Accounts Quick-Fill */}
          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-1.5">
            <span className="text-[11px] font-semibold text-muted-foreground">
              Demo (pass: demo123):
            </span>
            {ROLES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => fill(r)}
                className="cursor-pointer rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-semibold text-navy-900 transition hover:border-lpu-orange hover:text-lpu-orange"
              >
                {ROLE_META[r].label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
