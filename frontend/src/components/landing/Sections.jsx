import { Link } from "@tanstack/react-router";
import {
  ArrowLeftRight,
  ArrowRight,
  BadgeCheck,
  BarChart3,
  BedDouble,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Crown,
  FileText,
  GraduationCap,
  History,
  Landmark,
  Layers,
  Mail,
  MessageSquareText,
  Repeat,
  ShieldCheck,
  SlidersHorizontal,
  SquareCheck,
  SquarePen,
  TriangleAlert,
  UserRound,
  Users,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import campusShowcase from "@/assets/landing/campus-showcase.jpg";
import howItWorksBg from "@/assets/landing/how-it-works-bg.jpg";
import rolesBg from "@/assets/landing/roles-bg.jpg";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { ROLE_META } from "@/mocks/users";

function SectionHead({ eyebrow, title, sub, center = true, lined = false, compact = false }) {
  return (
    <div className={center ? "mx-auto max-w-2xl text-center" : "max-w-3xl"}>
      <p
        className={
          lined
            ? "inline-flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-lpu-orange"
            : "text-xs font-bold uppercase tracking-[0.2em] text-lpu-orange"
        }
      >
        {lined && <span className="h-px w-8 bg-lpu-orange/50" />}
        <span>{eyebrow}</span>
        {lined && <span className="h-px w-8 bg-lpu-orange/50" />}
      </p>
      <h2
        className={
          compact
            ? "mt-2 text-3xl font-extrabold tracking-tight text-navy-900 sm:text-4xl"
            : "mt-3 text-3xl font-extrabold tracking-tight text-navy-900 sm:text-4xl"
        }
      >
        {title}
      </h2>
      {sub && (
        <p
          className={
            compact
              ? "mt-2 text-sm text-muted-foreground sm:text-base"
              : "mt-4 text-muted-foreground"
          }
        >
          {sub}
        </p>
      )}
    </div>
  );
}

export function TrustStrip() {
  const items = [
    { icon: ShieldCheck, label: "Policy-Checked Requests" },
    { icon: Repeat, label: "Multi-Party Swaps (3–5)" },
    { icon: BadgeCheck, label: "Warden Approved" },
    { icon: Layers, label: "Atomic Occupancy Update" },
    { icon: History, label: "Complete Audit Trail" },
  ];
  return (
    <section className="border-b border-border bg-background">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-6 px-4 py-8 sm:px-6 md:grid-cols-5 lg:px-8">
        {items.map(({ icon: I, label }) => (
          <div key={label} className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-tint text-brand-blue">
              <I className="size-5" />
            </span>
            <span className="text-sm font-semibold text-navy-900">{label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function HowItWorks() {
  const steps = [
    {
      title: "Create request",
      desc: "Pick preferred rooms and give a reason.",
      icon: SquarePen,
    },
    {
      title: "Eligibility check",
      desc: "Cooling-off, fees, holds and gender-block rules.",
      icon: ClipboardCheck,
    },
    {
      title: "Matches found",
      desc: "Direct swap or a 3/4/5-party rotation.",
      icon: Users,
    },
    {
      title: "All students accept",
      desc: "One decline cancels the whole proposal.",
      icon: SquareCheck,
    },
    {
      title: "Warden approves",
      desc: "Transfer record is generated instantly.",
      icon: ShieldCheck,
    },
  ];
  return (
    <section
      id="how"
      className="relative scroll-mt-16 overflow-hidden bg-background pt-16 pb-24 sm:pt-20 sm:pb-28"
    >
      <img
        src={howItWorksBg}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 size-full object-cover object-bottom"
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-linear-to-b from-background to-transparent" />

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHead
          lined
          eyebrow="How it works"
          title="From request to new room in five steps"
          sub="A transparent, rule-driven process — no informal deals, no paperwork chasing."
        />
        <ol className="mt-14 grid gap-6 md:grid-cols-5">
          {steps.map((step, index) => {
            const Icon = step.icon;
            return (
              <li
                key={step.title}
                className="relative rounded-2xl border border-border/90 bg-card/95 p-5 shadow-md backdrop-blur-xs transition duration-200 hover:-translate-y-1 hover:shadow-lg"
              >
                <div className="flex items-center justify-between">
                  <span className="grid size-9 place-items-center rounded-full bg-navy-900 text-sm font-bold text-primary-foreground">
                    {index + 1}
                  </span>
                  <span className="grid size-10 place-items-center rounded-xl bg-lpu-orange/10 text-lpu-orange">
                    <Icon className="size-5" />
                  </span>
                </div>
                <h3 className="mt-4 font-bold text-navy-900">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{step.desc}</p>
                {index < steps.length - 1 && (
                  <ArrowRight className="absolute -right-5 top-1/2 hidden size-4 -translate-y-1/2 text-lpu-orange md:block" />
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

export function Features() {
  const items = [
    {
      icon: ArrowLeftRight,
      title: "Direct & Multi-Party Swaps",
      desc: "Find direct room swaps or rotation chains of 3–5 students.",
      tone: "orange",
    },
    {
      icon: ShieldCheck,
      title: "Policy & Eligibility Checks",
      desc: "Automatic validation for cooling-off, fee status, disciplinary holds and gender-block rules.",
      tone: "blue",
    },
    {
      icon: Users,
      title: "Multi-Party Acceptance",
      desc: "All involved students must accept within a time limit, or the proposal is cancelled.",
      tone: "orange",
    },
    {
      icon: Landmark,
      title: "Warden Approval Workflow",
      desc: "Review participant details and approve or reject with remarks.",
      tone: "blue",
    },
    {
      icon: Layers,
      title: "Atomic Occupancy Update",
      desc: "Update all room allocations in a single, secure transaction — no partial changes.",
      tone: "orange",
    },
    {
      icon: FileText,
      title: "Transfer Records & Audit",
      desc: "Generate official transfer records and maintain a complete, traceable audit trail.",
      tone: "blue",
    },
  ];

  const platformStats = [
    { icon: Users, label: "5 User Roles" },
    { icon: Repeat, label: "3–5 Party Swaps" },
    { icon: ShieldCheck, label: "Policy Driven" },
    { icon: Zap, label: "Atomic & Secure" },
    { icon: BarChart3, label: "Reports & Analytics" },
  ];

  return (
    <section
      id="features"
      className="relative scroll-mt-16 overflow-hidden bg-blue-wash pt-14 pb-12 sm:pt-16 sm:pb-14"
    >
      {/* Main Grid + Right Curved Campus Showcase */}
      <div className="relative">
        <div className="pointer-events-none absolute top-0 right-0 bottom-0 hidden w-[36%] overflow-hidden rounded-tl-[180px] rounded-bl-[240px] border-l-[5px] border-lpu-orange bg-blue-tint shadow-xl lg:block">
          <img
            src={campusShowcase}
            alt="LPU hostel and campus building"
            className="size-full object-cover object-[76%_50%]"
          />
        </div>

        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHead
            center={false}
            lined
            eyebrow="Features"
            title={
              <>
                Everything You Need for a
                <br />
                Seamless <span className="text-lpu-orange">Room Exchange</span>
              </>
            }
            sub="A complete, policy-driven and auditable platform for direct and multi-party hostel room swaps."
          />

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:max-w-[74%] lg:grid-cols-3">
            {items.map((item) => {
              const Icon = item.icon;
              const isOrange = item.tone === "orange";
              return (
                <div
                  key={item.title}
                  className="flex items-start gap-3.5 rounded-2xl border border-border/90 bg-card/95 p-5 shadow-md backdrop-blur-xs transition duration-200 hover:-translate-y-1 hover:shadow-lg"
                >
                  <span
                    className={
                      isOrange
                        ? "grid size-10 shrink-0 place-items-center rounded-xl bg-lpu-orange/10 text-lpu-orange"
                        : "grid size-10 shrink-0 place-items-center rounded-xl bg-blue-tint text-brand-blue"
                    }
                  >
                    <Icon className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-bold leading-snug text-navy-900">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
                      {item.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Summary Strip */}
      <div className="relative z-10 mx-auto mt-10 max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-5 rounded-2xl border border-lpu-orange/20 bg-lpu-orange/10 px-6 py-4 shadow-xs lg:flex-row lg:items-center lg:gap-0">
          <div className="flex items-center gap-3.5 lg:border-r lg:border-lpu-orange/20 lg:pr-8">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-card text-lpu-orange shadow-xs">
              <BedDouble className="size-5" />
            </span>
            <p className="text-sm font-bold leading-snug text-navy-900">
              A Reliable &amp; Transparent
              <br />
              Hostel Exchange Platform
            </p>
          </div>

          <div className="grid flex-1 grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5 lg:gap-0 lg:divide-x lg:divide-lpu-orange/20">
            {platformStats.map((stat) => {
              const Icon = stat.icon;
              return (
                <div
                  key={stat.label}
                  className="flex flex-col items-center justify-center gap-1.5 px-3 text-center"
                >
                  <Icon className="size-5 text-lpu-orange" />
                  <span className="text-xs font-semibold text-navy-900">{stat.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

const ROLE_ICONS = {
  STUDENT: GraduationCap,
  WARDEN: Building2,
  CHIEF_WARDEN: Crown,
  HOSTEL_ADMIN: SlidersHorizontal,
  DEAN: BarChart3,
};

const ROLE_DETAILS = {
  STUDENT: {
    tone: "orange",
    summary: "Raise and participate in room exchange requests.",
    points: [
      "Create, modify or withdraw requests",
      "View and accept/decline proposals",
      "Track request and transfer history",
    ],
  },
  WARDEN: {
    tone: "blue",
    summary: "Review and approve exchanges within your hostel.",
    points: [
      "View pending proposals",
      "Approve or reject with remarks",
      "Monitor hostel exchange activity",
      "View transfer records",
    ],
  },
  CHIEF_WARDEN: {
    tone: "orange",
    summary: "Oversee cross-hostel exchanges and warden activity.",
    points: [
      "Approve cross-hostel proposals",
      "Monitor all hostel exchanges",
      "Handle escalations and conflicts",
      "View hostel-wise reports",
    ],
  },
  HOSTEL_ADMIN: {
    tone: "blue",
    summary: "Configure system rules and hostel data.",
    points: [
      "Manage policy rules (fees, gender, etc.)",
      "Configure hostels, blocks and beds",
      "Manage user roles and access",
      "Set proposal validity and chain limits",
    ],
  },
  DEAN: {
    tone: "orange",
    summary: "View platform analytics and overall performance.",
    points: [
      "Access system-wide analytics",
      "View exchange volume and match rate",
      "Monitor approval and rejection patterns",
      "Download reports",
    ],
  },
};

const ROLE_BAR_ITEMS = [
  { icon: Users, line1: "5", line2: "User Roles" },
  { icon: Repeat, line1: "Direct & 3–5", line2: "Party Swaps" },
  { icon: ShieldCheck, line1: "Policy-Driven", line2: "Validations" },
  { icon: Layers, line1: "Atomic & Secure", line2: "Occupancy Update" },
  { icon: BarChart3, line1: "Reports &", line2: "Analytics" },
];

export function Roles() {
  return (
    <section
      id="roles"
      className="relative scroll-mt-16 overflow-hidden bg-background pt-6 pb-7 sm:pt-7 sm:pb-8"
    >
      {/* Top Bright Campus Horizon Backdrop */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[270px] sm:h-[290px]">
        <img
          src={rolesBg}
          alt=""
          aria-hidden="true"
          className="size-full object-cover object-bottom"
        />
        <div className="absolute inset-x-0 bottom-0 h-16 bg-linear-to-t from-background to-transparent" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHead
          compact
          lined
          eyebrow="Built for every role"
          title={
            <>
              One platform, <span className="text-lpu-orange">five perspectives</span>
            </>
          }
          sub="A role-based system where every stakeholder has the right tools, access and workflow."
        />

        {/* 5 Role Cards */}
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Object.keys(ROLE_META).map((role) => {
            const Icon = ROLE_ICONS[role];
            const info = ROLE_DETAILS[role];
            const isOrange = info.tone === "orange";

            return (
              <div
                key={role}
                className="flex flex-col rounded-2xl border border-border/90 bg-card/95 p-4 shadow-md backdrop-blur-xs transition duration-200 hover:-translate-y-1 hover:border-lpu-orange/40 hover:shadow-lg"
              >
                <span
                  className={
                    isOrange
                      ? "grid size-10 place-items-center rounded-xl bg-lpu-orange/10 text-lpu-orange"
                      : "grid size-10 place-items-center rounded-xl bg-blue-tint text-brand-blue"
                  }
                >
                  <Icon className="size-5" />
                </span>

                <h3 className="mt-2.5 text-base font-bold text-navy-900 sm:text-lg">
                  {ROLE_META[role].label}
                </h3>
                <p className="mt-0.5 text-xs leading-snug text-muted-foreground sm:text-[13px]">
                  {info.summary}
                </p>

                <ul className="mt-2.5 flex-1 space-y-1.5 border-t border-border/70 pt-2.5 text-xs leading-snug text-ink sm:text-[13px]">
                  {info.points.map((point) => (
                    <li key={point} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-lpu-orange" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>

                <Link
                  to="/login"
                  search={{ role }}
                  className="mt-3.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-navy-900/20 bg-background px-3 py-2 text-xs font-semibold text-navy-900 transition hover:border-lpu-orange hover:bg-lpu-orange hover:text-primary-foreground sm:text-[13px]"
                >
                  <span>Login as {ROLE_META[role].label}</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </div>
            );
          })}
        </div>

        {/* Bottom Dark Navy Strip */}
        <div className="mt-4 rounded-2xl bg-navy-900 px-6 py-2.5 text-primary-foreground shadow-lg">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {ROLE_BAR_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.line2} className="flex items-center gap-3 lg:justify-center">
                  <Icon className="size-5 shrink-0 text-lpu-orange" />
                  <div className="text-left text-xs leading-tight sm:text-[13px]">
                    <p className="font-bold text-primary-foreground">{item.line1}</p>
                    <p className="text-primary-foreground/80">{item.line2}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

function Counter({ to, suffix = "" }) {
  const ref = useRef(null);
  const [v, setV] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const tick = (t) => {
        const p = Math.min(1, (t - start) / 1600);
        setV(Math.round(to * (1 - Math.pow(1 - p, 3))));
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [to]);
  return (
    <span ref={ref}>
      {v.toLocaleString("en-IN")}
      {suffix}
    </span>
  );
}

export function Stats() {
  const s = [
    { n: 12480, suf: "+", l: "Requests Processed" },
    { n: 8930, suf: "+", l: "Successful Exchanges" },
    { n: 4, suf: " days", l: "Avg. Completion Time" },
    { n: 32, suf: "", l: "Active Hostels" },
  ];
  return (
    <section className="bg-navy-900 py-16">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-8 px-4 sm:px-6 lg:grid-cols-4 lg:px-8">
        {s.map((x) => (
          <div key={x.l} className="text-center">
            <p className="text-4xl font-extrabold text-lpu-yellow sm:text-5xl">
              <Counter to={x.n} suffix={x.suf} />
            </p>
            <p className="mt-2 text-sm font-medium text-primary-foreground/70">{x.l}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

const FAQS = [
  {
    icon: UserRound,
    q: "Who can create an exchange request?",
    a: "Eligible students can create an exchange request after meeting the configured hostel policies and eligibility requirements (e.g., no disciplinary hold, fee clearance and cooling-off period).",
  },
  {
    icon: Users,
    q: "What is a multi-party swap?",
    a: "A rotation of 3 to 5 students where each moves into the next person's room, so everyone gets a room they asked for.",
  },
  {
    icon: TriangleAlert,
    q: "What happens if one participant declines?",
    a: "The entire proposal is cancelled and every request returns to the matching pool.",
  },
  {
    icon: BedDouble,
    q: "Can I move rooms without warden approval?",
    a: "No. Every proposal must be approved by an authorised warden before any room allocation changes.",
  },
  {
    icon: CalendarClock,
    q: "How long is a request valid?",
    a: "Validity is configured by the Hostel Admin. You'll see the exact expiry date on each request.",
  },
];

const FAQ_BADGES = [
  { icon: ShieldCheck, label: "Policy-Driven", tone: "blue" },
  { icon: Users, label: "Multi-Party Swaps", tone: "orange" },
  { icon: Zap, label: "Quick & Transparent", tone: "blue" },
];

export function FAQ() {
  return (
    <section
      id="faq"
      className="relative scroll-mt-16 overflow-hidden bg-blue-wash pt-12 pb-16 sm:pt-14 sm:pb-20"
    >
      {/* Top-Right Curved Campus Showcase */}
      <div className="pointer-events-none absolute top-0 right-0 hidden h-[240px] w-[42%] overflow-hidden rounded-bl-[240px] border-l-[5px] border-lpu-orange shadow-lg lg:block">
        <img
          src={campusShowcase}
          alt="LPU hostel and campus building"
          className="size-full object-cover object-[76%_42%]"
        />
      </div>

      {/* Subtle Soft Corner Shapes */}
      <div className="pointer-events-none absolute -bottom-16 -left-16 size-64 rounded-full bg-blue-tint/70 blur-2xl" />
      <div className="pointer-events-none absolute -right-16 -bottom-16 size-64 rounded-full bg-lpu-orange/15 blur-2xl" />

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Top Header + Feature Badges */}
        <div className="max-w-xl">
          <p className="inline-flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-lpu-orange">
            <span className="h-px w-8 bg-lpu-orange/60" />
            <span>FAQ</span>
          </p>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-navy-900 sm:text-4xl">
            Frequently Asked <span className="text-lpu-orange">Questions</span>
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground sm:text-base">
            Get clear answers to the most common questions about the Hostel Room Exchange platform
            at LPU.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            {FAQ_BADGES.map((badge) => {
              const Icon = badge.icon;
              const isOrange = badge.tone === "orange";
              return (
                <span
                  key={badge.label}
                  className={
                    isOrange
                      ? "inline-flex items-center gap-2 rounded-full border border-lpu-orange/25 bg-lpu-orange/15 px-3.5 py-1.5 text-xs font-semibold text-navy-900"
                      : "inline-flex items-center gap-2 rounded-full border border-brand-blue/15 bg-blue-tint/80 px-3.5 py-1.5 text-xs font-semibold text-navy-900"
                  }
                >
                  <Icon
                    className={isOrange ? "size-3.5 text-lpu-orange" : "size-3.5 text-brand-blue"}
                  />
                  {badge.label}
                </span>
              );
            })}
          </div>
        </div>

        {/* Bottom 2-Column Content: Support Card + Accordion */}
        <div className="mt-8 grid items-stretch gap-6 lg:grid-cols-[290px_1fr]">
          {/* Left Support Box */}
          <div className="flex flex-col items-center justify-center rounded-2xl border border-lpu-orange/20 bg-lpu-orange/10 p-6 text-center shadow-sm">
            <div className="relative mb-4 grid size-14 place-items-center">
              <MessageSquareText className="size-10 text-navy-900" />
              <span className="absolute -top-1 -right-1 grid size-6 place-items-center rounded-lg bg-lpu-orange text-xs font-extrabold text-primary-foreground shadow-xs">
                ?
              </span>
            </div>

            <h3 className="text-lg font-bold leading-snug text-navy-900">
              Have a Different
              <br />
              Question?
            </h3>
            <p className="mt-2 max-w-[205px] text-xs leading-relaxed text-muted-foreground">
              We&apos;re here to help you with any queries related to room exchange.
            </p>

            <a
              href="#contact"
              className="mt-5 inline-flex items-center justify-center gap-2 rounded-full border border-lpu-orange/60 bg-background px-5 py-2.5 text-xs font-semibold text-lpu-orange shadow-xs transition hover:bg-lpu-orange hover:text-primary-foreground"
            >
              <Mail className="size-3.5" />
              <span>Contact Support</span>
              <ArrowRight className="size-3.5" />
            </a>
          </div>

          {/* Right FAQ Accordion List */}
          <Accordion type="single" collapsible defaultValue="f0" className="space-y-3">
            {FAQS.map((item, index) => {
              const Icon = item.icon;
              return (
                <AccordionItem
                  key={item.q}
                  value={`f${index}`}
                  className="rounded-2xl border border-border/90 bg-card px-5 shadow-sm transition-colors data-[state=open]:border-lpu-orange/30 data-[state=open]:bg-lpu-orange/10"
                >
                  <AccordionTrigger className="py-3.5 text-left text-sm font-bold text-navy-900 hover:no-underline sm:text-[15px] [&[data-state=open]>svg]:text-lpu-orange">
                    <span className="flex items-center gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-lpu-orange/10 text-lpu-orange">
                        <Icon className="size-4" />
                      </span>
                      <span>{item.q}</span>
                    </span>
                  </AccordionTrigger>
                  <AccordionContent className="pl-12 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    {item.a}
                  </AccordionContent>
                </AccordionItem>
              );
            })}
          </Accordion>
        </div>
      </div>
    </section>
  );
}
