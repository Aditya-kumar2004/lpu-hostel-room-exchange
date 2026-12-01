import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Loader2, Mail, MapPin, Phone, Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import campusShowcase from "@/assets/landing/campus-showcase.jpg";
import { extractApiError } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import { notificationService } from "@/services/notificationService";
import { useAuth } from "@/store/auth";

const SUBJECT_OPTIONS = [
  "Hostel Room Exchange Query",
  "Eligibility or Policy Issue",
  "Multi-Party Proposal Support",
  "Warden / Admin Assistance",
  "Technical Bug Report",
];

function getInitialForm() {
  const user = typeof window !== "undefined" ? useAuth.getState().user : null;
  return {
    name: user?.name ?? "",
    regNo: user?.regNo ?? "",
    email: user?.email ?? "",
    subject: "",
    message: "",
  };
}

const INPUT_STYLE =
  "w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm text-navy-900 placeholder:text-muted-foreground/75 focus:border-brand-blue focus:outline-none focus:ring-2 focus:ring-brand-blue/20";

export function ContactUs({ standalone = false }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(getInitialForm);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [sentDetail, setSentDetail] = useState(null);

  function handleChange(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (sentDetail) setSentDetail(null);
    if (errorMsg) setErrorMsg(null);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErrorMsg(null);
    setSentDetail(null);
    setBusy(true);
    try {
      const res = await notificationService.submitContact({
        name: form.name.trim(),
        regNo: form.regNo.trim(),
        email: form.email.trim(),
        subject: form.subject,
        message: form.message.trim(),
      });
      const detail =
        res?.detail ??
        "Message sent! Chief Warden & Hostel Admin have been notified and a greeting email has been sent to you.";
      setSentDetail(detail);
      toast.success(detail);
      setForm((prev) => ({ ...prev, subject: "", message: "" }));
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    } catch (err) {
      const msg = extractApiError(err, "Could not send your message. Please try again.");
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id="contact"
      className={cn(
        "relative scroll-mt-16 overflow-hidden border-t border-border/60 bg-blue-wash pb-14 sm:pb-16",
        standalone ? "pt-24 sm:pt-28" : "pt-12 sm:pt-14",
      )}
    >
      {/* Top-Right Bright LPU Campus Showcase */}
      <div className="pointer-events-none absolute top-0 right-0 h-[240px] w-full sm:h-[260px] lg:w-[76%]">
        <img
          src={campusShowcase}
          alt=""
          aria-hidden="true"
          className="size-full object-cover object-[78%_36%]"
        />
        <div className="absolute inset-y-0 left-0 w-44 bg-linear-to-r from-blue-wash via-blue-wash/80 to-transparent sm:w-72" />
        <div className="absolute inset-x-0 bottom-0 h-14 bg-linear-to-t from-blue-wash to-transparent" />
      </div>

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Heading */}
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-lpu-orange">
            <span className="h-px w-8 bg-lpu-orange/60" />
            <span>GET IN TOUCH</span>
          </p>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-navy-900 sm:text-4xl">
            Contact <span className="text-lpu-orange">Us</span>
          </h2>
          <p className="mt-2 text-sm text-muted-foreground sm:text-base">
            Have a question, found an issue, or need assistance with room exchange? We&apos;re here
            to help.
          </p>
        </div>

        {/* Form + Contact Info & Map */}
        <div className="mt-8 grid items-stretch gap-6 lg:grid-cols-[1.05fr_1.35fr]">
          {/* Left: Message Form Card */}
          <div className="flex flex-col rounded-2xl border border-border/90 bg-card p-6 shadow-md">
            <div className="flex items-center gap-3.5">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-lpu-orange/10 text-lpu-orange">
                <Mail className="size-5" />
              </span>
              <div>
                <h3 className="text-lg font-bold text-navy-900">Send Us a Message</h3>
                <p className="text-xs text-muted-foreground">
                  Fill in the details below and our team will get back to you soon.
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 flex flex-1 flex-col gap-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="contact-name"
                    className="mb-1.5 block text-xs font-semibold text-navy-900"
                  >
                    Full Name <span className="text-destructive">*</span>
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => handleChange("name", e.target.value)}
                    placeholder="Enter your name"
                    className={INPUT_STYLE}
                  />
                </div>

                <div>
                  <label
                    htmlFor="contact-regno"
                    className="mb-1.5 block text-xs font-semibold text-navy-900"
                  >
                    Registration Number
                  </label>
                  <input
                    id="contact-regno"
                    type="text"
                    maxLength={30}
                    value={form.regNo}
                    onChange={(e) => handleChange("regNo", e.target.value)}
                    placeholder="e.g. 12215678 (if student)"
                    className={INPUT_STYLE}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="contact-email"
                    className="mb-1.5 block text-xs font-semibold text-navy-900"
                  >
                    Email Address <span className="text-destructive">*</span>
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => handleChange("email", e.target.value)}
                    placeholder="Enter your email"
                    className={INPUT_STYLE}
                  />
                </div>

                <div>
                  <label
                    htmlFor="contact-subject"
                    className="mb-1.5 block text-xs font-semibold text-navy-900"
                  >
                    Subject <span className="text-destructive">*</span>
                  </label>
                  <div className="relative">
                    <select
                      id="contact-subject"
                      required
                      value={form.subject}
                      onChange={(e) => handleChange("subject", e.target.value)}
                      className={`${INPUT_STYLE} appearance-none pr-10`}
                    >
                      <option value="" disabled>
                        Select a subject
                      </option>
                      {SUBJECT_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  </div>
                </div>
              </div>

              <div className="flex flex-1 flex-col">
                <label
                  htmlFor="contact-message"
                  className="mb-1.5 block text-xs font-semibold text-navy-900"
                >
                  Message <span className="text-destructive">*</span>
                </label>
                <textarea
                  id="contact-message"
                  rows={4}
                  required
                  value={form.message}
                  onChange={(e) => handleChange("message", e.target.value)}
                  placeholder="Write your message here..."
                  className={`${INPUT_STYLE} min-h-[116px] flex-1 resize-y`}
                />
              </div>

              {errorMsg && (
                <p
                  role="alert"
                  className="rounded-xl bg-destructive/10 px-3.5 py-2 text-xs font-medium text-destructive"
                >
                  {errorMsg}
                </p>
              )}

              {sentDetail && (
                <p className="rounded-xl bg-blue-tint px-3.5 py-2 text-xs font-medium text-brand-blue">
                  {sentDetail}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-lpu-orange px-6 py-3 text-sm font-semibold text-primary-foreground shadow-md transition hover:brightness-110 disabled:opacity-70"
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                <span>{busy ? "Sending..." : "Send Message"}</span>
              </button>
            </form>
          </div>

          {/* Right: 3 Contact Info Cards + Live Campus Map */}
          <div className="flex flex-col gap-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-border/90 bg-card/95 p-4 shadow-md backdrop-blur-xs">
                <span className="grid size-10 place-items-center rounded-xl bg-blue-tint text-brand-blue">
                  <MapPin className="size-5" />
                </span>
                <h3 className="mt-3 text-sm font-bold text-navy-900">Address</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Lovely Professional University
                  <br />
                  Jalandhar – Delhi G.T. Road
                  <br />
                  Phagwara, Punjab – 144411
                  <br />
                  India
                </p>
              </div>

              <div className="rounded-2xl border border-border/90 bg-card/95 p-4 shadow-md backdrop-blur-xs">
                <span className="grid size-10 place-items-center rounded-xl bg-lpu-orange/10 text-lpu-orange">
                  <Phone className="size-5" />
                </span>
                <h3 className="mt-3 text-sm font-bold text-navy-900">Phone</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  <a
                    href="tel:+911824404404"
                    className="font-medium text-ink hover:text-lpu-orange"
                  >
                    +91-1824-404404
                  </a>
                  <br />
                  (University Helpline)
                </p>
              </div>

              <div className="rounded-2xl border border-border/90 bg-card/95 p-4 shadow-md backdrop-blur-xs">
                <span className="grid size-10 place-items-center rounded-xl bg-blue-tint text-brand-blue">
                  <Mail className="size-5" />
                </span>
                <h3 className="mt-3 text-sm font-bold text-navy-900">Email</h3>
                <div className="mt-1 space-y-0.5 text-xs leading-relaxed text-muted-foreground">
                  <a
                    href="mailto:hostel.exchange@lpu.co.in"
                    className="block break-all font-medium text-ink hover:text-brand-blue"
                  >
                    hostel.exchange@lpu.co.in
                  </a>
                  <a
                    href="mailto:support@lpu.co.in"
                    className="block font-medium text-ink hover:text-brand-blue"
                  >
                    support@lpu.co.in
                  </a>
                </div>
              </div>
            </div>

            {/* Embedded Interactive Map */}
            <div className="min-h-[260px] flex-1 overflow-hidden rounded-2xl border border-border/90 bg-blue-tint shadow-md">
              <iframe
                title="Lovely Professional University campus map"
                src="https://maps.google.com/maps?q=Lovely%20Professional%20University,%20Phagwara,%20Punjab%20144411&t=&z=15&ie=UTF8&iwloc=&output=embed"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                className="size-full min-h-[260px] border-0"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
