import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BedDouble,
  Bookmark,
  Crown,
  Facebook,
  FileText,
  GraduationCap,
  Headphones,
  Heart,
  HelpCircle,
  Home,
  Instagram,
  LayoutGrid,
  Linkedin,
  Mail,
  MapPin,
  Monitor,
  Phone,
  PlayCircle,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Twitter,
  UserCheck,
  Users,
  Youtube,
} from "lucide-react";
import footerCampusSketch from "@/assets/landing/footer-campus-sketch.jpg";
import { LOGO_SEAL } from "@/config/brand";

const EXPLORE_LINKS = [
  { label: "Home", href: "#top", icon: Home },
  { label: "How It Works", href: "#how", icon: PlayCircle },
  { label: "Features", href: "#features", icon: LayoutGrid },
  { label: "Roles & Permissions", href: "#roles", icon: Users },
  { label: "FAQ", href: "#faq", icon: HelpCircle },
  { label: "Contact Us", href: "#contact", icon: Mail },
];

const PORTAL_LINKS = [
  { label: "Student Login", role: "STUDENT", icon: UserCheck },
  { label: "Warden Login", role: "WARDEN", icon: ShieldCheck },
  { label: "Chief Warden Login", role: "CHIEF_WARDEN", icon: Crown },
  { label: "Hostel Admin Login", role: "HOSTEL_ADMIN", icon: Monitor },
  { label: "Dean Login", role: "DEAN", icon: GraduationCap },
];

const RESOURCE_LINKS = [
  { label: "Hostel Rules", href: "#faq", icon: FileText },
  { label: "Anti-Ragging Policy", href: "#faq", icon: ShieldAlert },
  { label: "Student Well-Being", href: "#faq", icon: Heart },
  { label: "Grievance Redressal", href: "#contact", icon: Scale },
  { label: "Guidelines & Policies", href: "#faq", icon: Bookmark },
];

const LEGAL_LINKS = [
  { label: "Privacy Policy", href: "#faq" },
  { label: "Terms & Conditions", href: "#faq" },
  { label: "Disclaimer", href: "#faq" },
  { label: "RTI", href: "#contact" },
];

const SOCIAL_LINKS = [
  { label: "Facebook", icon: Facebook, href: "https://www.lpu.in" },
  { label: "Twitter / X", icon: Twitter, href: "https://www.lpu.in" },
  { label: "Instagram", icon: Instagram, href: "https://www.lpu.in" },
  { label: "LinkedIn", icon: Linkedin, href: "https://www.lpu.in" },
  { label: "YouTube", icon: Youtube, href: "https://www.lpu.in" },
];

export function SiteFooter() {
  return (
    <footer className="relative overflow-hidden border-t border-border bg-background text-ink">
      {/* Subtle Monochrome LPU Campus Skyline on Right */}
      <div className="pointer-events-none absolute right-0 bottom-12 h-[190px] w-full sm:w-[440px] lg:w-[540px]">
        <img
          src={footerCampusSketch}
          alt=""
          aria-hidden="true"
          className="size-full object-cover object-bottom opacity-90 mix-blend-multiply"
        />
      </div>

      {/* Main 5-Column Footer Content */}
      <div className="relative z-10 mx-auto grid max-w-7xl gap-8 px-4 pt-12 pb-10 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.35fr_0.75fr_0.8fr_0.85fr_1fr] lg:px-8">
        {/* Column 1: Brand + University Info */}
        <div>
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-2">
              <img
                src={LOGO_SEAL}
                alt="Lovely Professional University"
                className="size-10 rounded-full object-cover"
              />
              <div className="flex items-center gap-1.5">
                <div className="flex flex-col gap-0.5 text-[9px] font-extrabold leading-none text-navy-900">
                  <span className="grid size-3 place-items-center rounded-[2px] bg-lpu-orange">
                    L
                  </span>
                  <span className="grid size-3 place-items-center rounded-[2px] bg-lpu-orange">
                    P
                  </span>
                  <span className="grid size-3 place-items-center rounded-[2px] bg-lpu-orange">
                    U
                  </span>
                </div>
                <div className="text-[9px] font-bold leading-tight tracking-wider text-navy-900">
                  <div>LOVELY</div>
                  <div>PROFESSIONAL</div>
                  <div>UNIVERSITY</div>
                </div>
              </div>
            </Link>

            <span className="h-7 w-px bg-border" />

            <Link
              to="/"
              className="inline-flex items-center gap-2 text-xs font-bold leading-tight text-navy-900"
            >
              <BedDouble className="size-5 shrink-0 text-lpu-orange" />
              <span>
                Hostel Room
                <br />
                Exchange
              </span>
            </Link>
          </div>

          <p className="mt-4 max-w-xs text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
            A secure and official platform for hostel room exchanges, including direct swaps and
            multi-party rotations.
          </p>

          <ul className="mt-4 space-y-2.5 text-xs text-navy-900/85 sm:text-[13px]">
            <li className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 size-4 shrink-0 text-lpu-orange" />
              <span>
                Jalandhar–Delhi G.T. Road,
                <br />
                Phagwara, Punjab – 144411, India
              </span>
            </li>
            <li className="flex items-center gap-2.5">
              <Phone className="size-4 shrink-0 text-lpu-orange" />
              <a href="tel:+911824517000" className="transition hover:text-lpu-orange">
                +91-1824-517000
              </a>
            </li>
            <li className="flex items-center gap-2.5">
              <Mail className="size-4 shrink-0 text-lpu-orange" />
              <a
                href="mailto:hostel.exchange@lpu.co.in"
                className="transition hover:text-lpu-orange"
              >
                hostel.exchange@lpu.co.in
              </a>
            </li>
          </ul>
        </div>

        {/* Column 2: Explore */}
        <div>
          <p className="text-sm font-bold text-navy-900">Explore</p>
          <span className="mt-1.5 mb-4 block h-0.5 w-8 rounded-full bg-lpu-orange" />
          <ul className="space-y-2.5 text-xs text-navy-900/80 sm:text-[13px]">
            {EXPLORE_LINKS.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.label}>
                  <a
                    href={item.href}
                    className="inline-flex items-center gap-2 transition hover:text-lpu-orange"
                  >
                    <Icon className="size-3.5 text-navy-900/55" />
                    <span>{item.label}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Column 3: Portals */}
        <div>
          <p className="text-sm font-bold text-navy-900">Portals</p>
          <span className="mt-1.5 mb-4 block h-0.5 w-8 rounded-full bg-lpu-orange" />
          <ul className="space-y-2.5 text-xs text-navy-900/80 sm:text-[13px]">
            {PORTAL_LINKS.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.label}>
                  <Link
                    to="/login"
                    search={{ role: item.role }}
                    className="inline-flex items-center gap-2 transition hover:text-lpu-orange"
                  >
                    <Icon className="size-3.5 text-navy-900/55" />
                    <span>{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Column 4: Resources */}
        <div>
          <p className="text-sm font-bold text-navy-900">Resources</p>
          <span className="mt-1.5 mb-4 block h-0.5 w-8 rounded-full bg-lpu-orange" />
          <ul className="space-y-2.5 text-xs text-navy-900/80 sm:text-[13px]">
            {RESOURCE_LINKS.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.label}>
                  <a
                    href={item.href}
                    className="inline-flex items-center gap-2 transition hover:text-lpu-orange"
                  >
                    <Icon className="size-3.5 text-navy-900/55" />
                    <span>{item.label}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Column 5: Need Help CTA Box */}
        <div className="self-start rounded-2xl border border-lpu-orange/20 bg-lpu-orange/10 p-5 backdrop-blur-xs">
          <div className="flex items-center gap-2.5">
            <Headphones className="size-5 shrink-0 text-lpu-orange" />
            <h3 className="text-base font-bold text-navy-900">Need Help?</h3>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            Get in touch with the hostel support team for any queries or assistance.
          </p>
          <a
            href="#contact"
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-lpu-orange px-4 py-2.5 text-xs font-semibold text-primary-foreground shadow-sm transition hover:brightness-110 sm:text-[13px]"
          >
            <span>Submit Feedback</span>
            <ArrowRight className="size-4" />
          </a>
        </div>
      </div>

      {/* Bottom Curved Orange & Dark Navy Wave */}
      <div className="relative z-10">
        <svg
          viewBox="0 0 1440 72"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="block h-10 w-full sm:h-14"
        >
          <path d="M0,16 C220,-6 450,24 680,46 L680,72 L0,72 Z" fill="var(--lpu-orange)" />
          <path
            d="M0,34 C290,62 560,62 910,32 C1150,10 1310,12 1440,28 L1440,72 L0,72 Z"
            fill="var(--navy-900)"
          />
        </svg>

        <div className="bg-navy-900 pb-5 pt-2 text-primary-foreground">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-xs text-primary-foreground/80 sm:px-6 md:flex-row lg:px-8">
            <p>© 2026 Lovely Professional University. All Rights Reserved.</p>

            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
              {LEGAL_LINKS.map((item, index) => (
                <span key={item.label} className="inline-flex items-center gap-4">
                  {index > 0 && <span className="text-primary-foreground/25">|</span>}
                  <a href={item.href} className="transition hover:text-lpu-yellow">
                    {item.label}
                  </a>
                </span>
              ))}
            </div>

            <div className="flex items-center gap-2.5">
              {SOCIAL_LINKS.map((item) => {
                const Icon = item.icon;
                return (
                  <a
                    key={item.label}
                    href={item.href}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={item.label}
                    className="grid size-8 place-items-center rounded-full border border-primary-foreground/25 text-primary-foreground/85 transition hover:border-lpu-orange hover:bg-lpu-orange hover:text-primary-foreground"
                  >
                    <Icon className="size-3.5" />
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
