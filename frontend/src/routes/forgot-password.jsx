import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  Mail,
  RefreshCw,
  Send,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import campusShowcase from "@/assets/landing/campus-showcase.jpg";
import { AuthBrandMark } from "@/components/auth/AuthBrandMark";
import { AuthShowcaseFrame } from "@/components/auth/AuthShowcaseFrame";
import { cn } from "@/lib/utils";
import { authService } from "@/services/authService";

const RECOVERY_HIGHLIGHTS = [
  { icon: Mail, line1: "Get a verification code", line2: "on your LPU email" },
  { icon: ShieldCheck, line1: "Secure & verified process" },
  { icon: Zap, line1: "Quick and easy reset" },
];

const STEPS = ["Email", "Verify OTP", "New Password", "Done"];

const PASSWORD_RULES = [
  { label: "At least 8 characters", test: (pw) => pw.length >= 8 },
  { label: "1 uppercase", test: (pw) => /[A-Z]/.test(pw) },
  { label: "1 number", test: (pw) => /\d/.test(pw) },
  { label: "1 special character", test: (pw) => /[^A-Za-z0-9]/.test(pw) },
];

const RESEND_SECONDS = 59;

export const Route = createFileRoute("/forgot-password")({
  head: () => ({
    meta: [
      { title: "Forgot Password – LPU Hostel Exchange" },
      { name: "description", content: "Reset your LPU hostel exchange password." },
    ],
  }),
  component: ForgotPasswordPage,
});

function StepProgress({ currentStep }) {
  return (
    <nav aria-label="Password reset progress" className="mb-5 flex items-start justify-between">
      {STEPS.map((label, idx) => {
        const isDone = idx < currentStep;
        const isActive = idx === currentStep;
        return (
          <div key={label} className="flex flex-1 items-start last:flex-none">
            <div className="flex flex-col items-center">
              <span
                className={cn(
                  "grid size-8 place-items-center rounded-full text-xs font-bold transition-colors",
                  isDone || isActive
                    ? "bg-lpu-orange text-primary-foreground shadow-xs"
                    : "border border-border bg-card text-muted-foreground",
                )}
              >
                {isDone ? <Check className="size-4 stroke-[2.5]" /> : idx + 1}
              </span>
              <span
                className={cn(
                  "mt-1.5 whitespace-nowrap text-[11px] font-semibold sm:text-xs",
                  isActive ? "text-lpu-orange" : isDone ? "text-navy-900" : "text-muted-foreground",
                )}
              >
                {label}
              </span>
            </div>

            {idx < STEPS.length - 1 && (
              <div
                aria-hidden="true"
                className={cn(
                  "mx-2 mt-4 h-0.5 flex-1 rounded-full transition-colors",
                  idx < currentStep ? "bg-lpu-orange" : "bg-border",
                )}
              />
            )}
          </div>
        );
      })}
    </nav>
  );
}

function CardHero({ icon: Icon, title, subtitle }) {
  return (
    <div className="text-center">
      <span className="mx-auto grid size-13 place-items-center rounded-2xl bg-lpu-orange/15 text-lpu-orange">
        <Icon className="size-6" />
      </span>
      <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-navy-900">{title}</h1>
      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{subtitle}</p>
    </div>
  );
}

function ForgotPasswordPage() {
  const [step, setStep] = useState(0);
  const [email, setEmail] = useState("");
  const [otpDigits, setOtpDigits] = useState(Array(6).fill(""));
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const otpRefs = useRef([]);

  useEffect(() => {
    if (step !== 1 || secondsLeft <= 0) return;
    const timer = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [step, secondsLeft]);

  useEffect(() => {
    if (step === 1) otpRefs.current[0]?.focus();
  }, [step]);

  async function sendCode(targetEmail) {
    const res = await authService.requestPasswordReset(targetEmail);
    setSecondsLeft(RESEND_SECONDS);
    if (res.demoOtp) {
      toast.info(`Demo verification code: ${res.demoOtp}`);
    } else {
      toast.success(res.detail);
    }
  }

  async function handleEmailSubmit(e) {
    e.preventDefault();
    const parsed = z
      .string()
      .trim()
      .email("Enter a valid LPU email address")
      .max(255)
      .safeParse(email);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid email");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await sendCode(parsed.data);
      setEmail(parsed.data);
      setOtpDigits(Array(6).fill(""));
      setStep(1);
    } catch (err) {
      setError(Object.values(err).flat()[0] ?? "Failed to send verification code");
    } finally {
      setBusy(false);
    }
  }

  function handleOtpChange(idx, rawValue) {
    const cleaned = rawValue.replace(/\D/g, "");
    if (!cleaned) {
      setOtpDigits((prev) => prev.map((d, i) => (i === idx ? "" : d)));
      return;
    }
    if (cleaned.length > 1) {
      const next = [...otpDigits];
      for (let i = 0; i < cleaned.length && idx + i < 6; i += 1) {
        next[idx + i] = cleaned[i];
      }
      setOtpDigits(next);
      otpRefs.current[Math.min(idx + cleaned.length, 5)]?.focus();
      setError(null);
      return;
    }
    setOtpDigits((prev) => prev.map((d, i) => (i === idx ? cleaned : d)));
    setError(null);
    if (idx < 5) otpRefs.current[idx + 1]?.focus();
  }

  function handleOtpKeyDown(idx, e) {
    if (e.key === "Backspace" && !otpDigits[idx] && idx > 0) {
      setOtpDigits((prev) => prev.map((d, i) => (i === idx - 1 ? "" : d)));
      otpRefs.current[idx - 1]?.focus();
    } else if (e.key === "ArrowLeft" && idx > 0) {
      otpRefs.current[idx - 1]?.focus();
    } else if (e.key === "ArrowRight" && idx < 5) {
      otpRefs.current[idx + 1]?.focus();
    }
  }

  function handleOtpPaste(e) {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = Array.from({ length: 6 }, (_, i) => pasted[i] ?? "");
    setOtpDigits(next);
    setError(null);
    otpRefs.current[Math.min(pasted.length, 6) - 1]?.focus();
  }

  async function handleOtpSubmit(e) {
    e.preventDefault();
    const code = otpDigits.join("");
    if (code.length !== 6) {
      setError("Enter all 6 digits of the verification code");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await authService.verifyResetOtp({ email, otp: code });
      setResetToken(res.resetToken ?? "");
      setStep(2);
    } catch (err) {
      setError(Object.values(err).flat()[0] ?? "Invalid verification code");
    } finally {
      setBusy(false);
    }
  }

  async function handleResend() {
    if (secondsLeft > 0 || busy) return;
    setError(null);
    setBusy(true);
    try {
      await sendCode(email);
      setOtpDigits(Array(6).fill(""));
      otpRefs.current[0]?.focus();
    } catch (err) {
      setError(Object.values(err).flat()[0] ?? "Could not resend code");
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordSubmit(e) {
    e.preventDefault();
    const allRulesMet = PASSWORD_RULES.every((rule) => rule.test(newPassword));
    if (!allRulesMet) {
      setError("Password must satisfy all 4 requirements above");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await authService.confirmPasswordReset({
        email,
        otp: otpDigits.join(""),
        resetToken,
        newPassword,
      });
      setStep(3);
    } catch (err) {
      setError(Object.values(err).flat()[0] ?? "Could not update password");
    } finally {
      setBusy(false);
    }
  }

  const goBack = (targetStep) => {
    setError(null);
    setStep(targetStep);
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-[41%_1fr]">
      {/* Left Account Recovery Showcase Column */}
      <AuthShowcaseFrame
        background={
          <img
            src={campusShowcase}
            alt="LPU campus"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[56%] w-full object-cover object-[72%_bottom] opacity-90"
          />
        }
      >
        <div className="mt-10 max-w-md">
          <p className="inline-flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-lpu-orange">
            <span className="h-px w-6 bg-lpu-orange" />
            <span>Account Recovery</span>
          </p>
          <h2 className="mt-3 text-4xl font-extrabold leading-[1.08] tracking-tight text-primary-foreground xl:text-[2.65rem]">
            Forgot Your
            <br />
            <span className="text-lpu-orange">Password?</span>
          </h2>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-primary-foreground/85 sm:text-[15px]">
            No worries! Reset your password in a few simple steps.
          </p>

          <div className="mt-7 space-y-4">
            {RECOVERY_HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.line1} className="flex items-center gap-3.5">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-lpu-orange/45 bg-navy-900/65 text-lpu-orange backdrop-blur-xs">
                    <Icon className="size-5" />
                  </span>
                  <span className="text-sm font-medium leading-snug text-primary-foreground/95">
                    {item.line1}
                    {item.line2 && (
                      <>
                        <br />
                        {item.line2}
                      </>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </AuthShowcaseFrame>

      {/* Right Recovery Flow Column */}
      <div className="relative flex items-center justify-center overflow-hidden bg-blue-wash px-4 py-8 sm:px-8">
        <div className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-lpu-orange/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-16 size-72 rounded-full bg-lpu-orange/15 blur-3xl" />

        <div className="relative z-10 w-full max-w-[520px]">
          <div className="mb-5 lg:hidden">
            <AuthBrandMark dark />
          </div>

          <StepProgress currentStep={step} />

          <div className="rounded-2xl border border-border/90 bg-card p-6 shadow-md sm:p-8">
            {/* Step 1: Enter LPU Email */}
            {step === 0 && (
              <form onSubmit={handleEmailSubmit} className="space-y-5" noValidate>
                <CardHero
                  icon={Mail}
                  title="Reset Your Password"
                  subtitle="Enter your LPU email address to receive a verification code."
                />

                <div>
                  <label
                    htmlFor="recovery-email"
                    className="mb-1.5 block text-xs font-bold text-navy-900 sm:text-sm"
                  >
                    LPU Email Address
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      id="recovery-email"
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (error) setError(null);
                      }}
                      autoComplete="email"
                      placeholder="e.g. 12215678@lpu.co.in"
                      className="w-full rounded-xl border border-input bg-background py-2.5 pr-4 pl-10 text-sm text-navy-900 placeholder:text-muted-foreground/75 focus:outline-hidden focus:ring-2 focus:ring-ring"
                    />
                  </div>
                </div>

                {error && (
                  <p
                    role="alert"
                    className="rounded-xl bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
                  >
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-lpu-orange py-3 text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-110 disabled:opacity-70"
                >
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  <span>Send Verification Code</span>
                </button>

                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-blue hover:underline"
                >
                  <ArrowLeft className="size-4" />
                  <span>Back to Sign In</span>
                </Link>
              </form>
            )}

            {/* Step 2: Verify 6-digit OTP */}
            {step === 1 && (
              <form onSubmit={handleOtpSubmit} className="space-y-5" noValidate>
                <CardHero
                  icon={ShieldCheck}
                  title="Verify Your Email"
                  subtitle={
                    <>
                      We&apos;ve sent a 6-digit verification code to{" "}
                      <span className="font-semibold text-navy-900">{email}</span>.
                    </>
                  }
                />

                <div
                  className="grid grid-cols-6 gap-2 sm:gap-2.5"
                  onPaste={handleOtpPaste}
                  aria-label="6-digit verification code"
                >
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        otpRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      autoComplete={idx === 0 ? "one-time-code" : "off"}
                      aria-label={`Digit ${idx + 1}`}
                      value={digit}
                      onChange={(e) => handleOtpChange(idx, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                      className="h-12 w-full rounded-xl border border-input bg-background text-center text-lg font-bold text-navy-900 transition focus:border-lpu-orange focus:outline-hidden focus:ring-2 focus:ring-lpu-orange/25"
                    />
                  ))}
                </div>

                <p className="text-center text-xs text-muted-foreground sm:text-sm">
                  Didn&apos;t receive the code?{" "}
                  {secondsLeft > 0 ? (
                    <span className="font-semibold text-navy-900">
                      Resend in 00:{String(secondsLeft).padStart(2, "0")}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleResend}
                      disabled={busy}
                      className="cursor-pointer font-semibold text-brand-blue hover:underline"
                    >
                      Resend Code
                    </button>
                  )}
                </p>

                {error && (
                  <p
                    role="alert"
                    className="rounded-xl bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
                  >
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-lpu-orange py-3 text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-110 disabled:opacity-70"
                >
                  {busy ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="size-4" />
                  )}
                  <span>Verify Code</span>
                </button>

                <button
                  type="button"
                  onClick={() => goBack(0)}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-brand-blue hover:underline"
                >
                  <ArrowLeft className="size-4" />
                  <span>Back</span>
                </button>
              </form>
            )}

            {/* Step 3: Set New Password */}
            {step === 2 && (
              <form onSubmit={handlePasswordSubmit} className="space-y-4" noValidate>
                <CardHero
                  icon={Lock}
                  title="Set a New Password"
                  subtitle="Create a strong new password for your account."
                />

                <div>
                  <label
                    htmlFor="new-password"
                    className="mb-1.5 block text-xs font-bold text-navy-900 sm:text-sm"
                  >
                    New Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      id="new-password"
                      type={showNew ? "text" : "password"}
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      autoComplete="new-password"
                      placeholder="Enter new password"
                      className="w-full rounded-xl border border-input bg-background py-2.5 pr-11 pl-10 text-sm text-navy-900 placeholder:text-muted-foreground/75 focus:outline-hidden focus:ring-2 focus:ring-ring"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNew((s) => !s)}
                      aria-label={showNew ? "Hide new password" : "Show new password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-navy-900"
                    >
                      {showNew ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>

                  {/* Live Password Strength Rules */}
                  <div className="mt-2.5 flex flex-wrap gap-x-3.5 gap-y-1.5">
                    {PASSWORD_RULES.map((rule) => {
                      const met = rule.test(newPassword);
                      return (
                        <span
                          key={rule.label}
                          className={cn(
                            "inline-flex items-center gap-1 text-[11px] font-medium transition-colors",
                            met ? "text-green-600" : "text-muted-foreground",
                          )}
                        >
                          {met ? (
                            <CheckCircle2 className="size-3.5 shrink-0" />
                          ) : (
                            <Circle className="size-3.5 shrink-0" />
                          )}
                          <span>{rule.label}</span>
                        </span>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="confirm-new-password"
                    className="mb-1.5 block text-xs font-bold text-navy-900 sm:text-sm"
                  >
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <input
                      id="confirm-new-password"
                      type={showConfirm ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (error) setError(null);
                      }}
                      autoComplete="new-password"
                      placeholder="Confirm new password"
                      className="w-full rounded-xl border border-input bg-background py-2.5 pr-11 pl-10 text-sm text-navy-900 placeholder:text-muted-foreground/75 focus:outline-hidden focus:ring-2 focus:ring-ring"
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
                </div>

                {error && (
                  <p
                    role="alert"
                    className="rounded-xl bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
                  >
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-lpu-orange py-3 text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-110 disabled:opacity-70"
                >
                  {busy ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <RefreshCw className="size-4" />
                  )}
                  <span>Update Password</span>
                </button>

                <button
                  type="button"
                  onClick={() => goBack(1)}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-brand-blue hover:underline"
                >
                  <ArrowLeft className="size-4" />
                  <span>Back</span>
                </button>
              </form>
            )}

            {/* Step 4: Done */}
            {step === 3 && (
              <div className="py-3 text-center animate-fade-up">
                <div className="relative mx-auto flex size-24 items-center justify-center">
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full border-2 border-dashed border-lpu-orange/45"
                  />
                  <span className="grid size-16 place-items-center rounded-full bg-green-500 text-primary-foreground shadow-lg shadow-green-500/25">
                    <Check className="size-8 stroke-[3]" />
                  </span>
                </div>

                <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-navy-900">
                  Password Updated Successfully!
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Your password has been reset. You can now sign in to your Hostel Room Exchange
                  account using your new password.
                </p>

                <Link
                  to="/login"
                  className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-lpu-orange py-3 text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-110"
                >
                  <LogIn className="size-4" />
                  <span>Go to Sign In</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
