import { Link } from "@tanstack/react-router";
import {
  ArrowLeftRight,
  BarChart3,
  BedDouble,
  ChevronLeft,
  ChevronRight,
  Layers,
  PlayCircle,
  Repeat,
  ShieldCheck,
  UserCheck,
  Users,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";
import hero1 from "@/assets/hero/hero-1.jpg";
import hero2 from "@/assets/hero/hero-2.jpg";
import hero3 from "@/assets/hero/hero-3.jpg";
import { cn } from "@/lib/utils";

const SLIDE_DURATION_MS = 6000;

const HERO_SLIDES = [
  {
    src: hero1,
    alt: "LPU campus buildings and green lawn",
    line1Start: "Hostel Room ",
    line1Highlight: "Exchange",
    line1End: " &",
    line2Start: "Multi-Party ",
    line2Highlight: "Swap",
    line2End: " Platform",
    subtext:
      "A secure and official platform to request, match, approve and record hostel room exchanges — including direct swaps and multi-party rotations.",
  },
  {
    src: hero2,
    alt: "Modern LPU hostel room",
    line1Start: "Swap Rooms With Up to ",
    line1Highlight: "5 Students",
    line1End: "",
    line2Start: "Safely & ",
    line2Highlight: "Transparently",
    line2End: "",
    subtext:
      "Direct swaps or 3, 4 and 5-party rotations — every participant reviews and approves every move before anything changes.",
  },
  {
    src: hero3,
    alt: "Students in hostel common lounge",
    line1Start: "Every Room ",
    line1Highlight: "Transfer",
    line1End: "",
    line2Start: "Approved & ",
    line2Highlight: "Recorded",
    line2End: "",
    subtext:
      "Warden approval workflow, atomic bed occupancy updates, and an auditable transfer record for every exchange.",
  },
];

const HERO_FEATURES = [
  { icon: ArrowLeftRight, line1: "Direct &", line2: "Multi-Party Swaps" },
  { icon: ShieldCheck, line1: "Policy &", line2: "Eligibility Checks" },
  { icon: UserCheck, line1: "Warden", line2: "Approval Workflow" },
  { icon: Layers, line1: "Auditable", line2: "Transfer Records" },
];

const HERO_HIGHLIGHTS = [
  { icon: Users, title: "5", subtitle: "User Roles", inline: true },
  { icon: Repeat, title: "Direct & 3–5 Party", subtitle: "Swaps" },
  {
    icon: ShieldCheck,
    title: "Policy Validations",
    subtitle: "(Fees, Holds, Gender, Cooling-off)",
  },
  { icon: Zap, title: "Atomic & Secure", subtitle: "Occupancy Update" },
  { icon: BarChart3, title: "Reports &", subtitle: "Analytics" },
];

export function Hero() {
  const [slideIndex, setSlideIndex] = useState(0);
  const currentSlide = HERO_SLIDES[slideIndex] || HERO_SLIDES[0];

  function prevSlide() {
    setSlideIndex((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length);
  }

  function nextSlide() {
    setSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length);
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      setSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length);
    }, SLIDE_DURATION_MS);
    return () => clearTimeout(timer);
  }, [slideIndex]);

  return (
    <section
      id="top"
      className="relative flex min-h-svh flex-col justify-between overflow-hidden bg-navy-900 pt-16 pb-5 lg:h-svh lg:min-h-[640px]"
    >
      {/* Background Slides */}
      {HERO_SLIDES.map((slide, index) => (
        <div
          key={slide.alt}
          aria-hidden={index !== slideIndex}
          className={cn(
            "absolute inset-0 transition-opacity duration-1000",
            index === slideIndex ? "opacity-100" : "opacity-0",
          )}
        >
          <img
            src={slide.src}
            alt={slide.alt}
            width={1920}
            height={1088}
            fetchPriority={index === 0 ? "high" : "auto"}
            className={cn(
              "size-full object-cover brightness-110 contrast-105 saturate-110",
              index === slideIndex && "animate-kenburns",
            )}
          />
        </div>
      ))}

      {/* Clean Lighting & Readability Overlays */}
      <div className="pointer-events-none absolute inset-0 bg-linear-to-tr from-transparent via-primary-foreground/10 to-lpu-yellow/15" />
      <div className="pointer-events-none absolute inset-0 bg-linear-to-b from-navy-900/45 via-navy-900/25 to-navy-900/55" />
      <div className="pointer-events-none absolute inset-0 bg-radial from-navy-900/45 via-navy-900/15 to-transparent" />

      {/* Warm Ambient Sunlight Glows */}
      <div className="pointer-events-none absolute -top-24 -left-24 size-96 rounded-full bg-lpu-yellow/20 blur-3xl" />
      <div className="pointer-events-none absolute top-1/4 -right-24 size-96 rounded-full bg-lpu-orange/15 blur-3xl" />

      {/* Left & Right Slide Arrows */}
      <button
        type="button"
        aria-label="Previous slide"
        onClick={prevSlide}
        className="absolute left-4 top-1/2 z-20 hidden size-10 -translate-y-1/2 place-items-center rounded-full border border-primary-foreground/35 bg-navy-900/45 text-primary-foreground backdrop-blur-sm transition hover:bg-primary-foreground/15 md:grid"
      >
        <ChevronLeft className="size-5" />
      </button>
      <button
        type="button"
        aria-label="Next slide"
        onClick={nextSlide}
        className="absolute right-4 top-1/2 z-20 hidden size-10 -translate-y-1/2 place-items-center rounded-full border border-primary-foreground/35 bg-navy-900/45 text-primary-foreground backdrop-blur-sm transition hover:bg-primary-foreground/15 md:grid"
      >
        <ChevronRight className="size-5" />
      </button>

      {/* Centered Hero Content */}
      <div className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-4 py-4 text-center sm:px-6 lg:px-8">
        <div key={slideIndex} className="flex flex-col items-center animate-fade-up">
          {/* Top Badge */}
          <p className="inline-flex items-center gap-2 rounded-full border border-lpu-orange/55 bg-navy-900/70 px-4 py-1 text-xs font-semibold text-lpu-yellow backdrop-blur-sm">
            <BedDouble className="size-3.5 text-lpu-orange" />
            Official Hostel Services – LPU
          </p>

          {/* Main Headline */}
          <h1 className="mt-3 text-3xl font-extrabold leading-[1.1] tracking-tight text-primary-foreground drop-shadow-md sm:text-5xl lg:text-[3.2rem]">
            {currentSlide.line1Start}
            <span className="text-lpu-orange">{currentSlide.line1Highlight}</span>
            {currentSlide.line1End}
            <br />
            {currentSlide.line2Start}
            <span className="text-lpu-orange">{currentSlide.line2Highlight}</span>
            {currentSlide.line2End}
          </h1>

          {/* Subtitle */}
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-primary-foreground/95 drop-shadow-sm sm:text-base">
            {currentSlide.subtext}
          </p>

          {/* Two Action Buttons */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-xl bg-lpu-orange px-6 py-3 text-sm font-semibold text-primary-foreground shadow-lg transition hover:-translate-y-0.5 hover:brightness-110"
            >
              <ArrowLeftRight className="size-4" />
              Create Exchange Request
            </Link>
            <a
              href="#how"
              className="inline-flex items-center gap-2 rounded-xl border border-primary-foreground/50 bg-navy-900/45 px-6 py-3 text-sm font-semibold text-primary-foreground backdrop-blur-sm transition hover:bg-primary-foreground/10"
            >
              <PlayCircle className="size-4" />
              How It Works
            </a>
          </div>

          {/* 4 Feature Icons */}
          <div className="mt-6 grid w-full max-w-3xl grid-cols-2 gap-y-4 sm:grid-cols-4 sm:divide-x sm:divide-primary-foreground/20">
            {HERO_FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <div key={feature.line2} className="flex flex-col items-center px-3 text-center">
                  <span className="grid size-10 place-items-center rounded-lg border border-primary-foreground/35 bg-navy-900/35 text-primary-foreground backdrop-blur-sm">
                    <Icon className="size-5" />
                  </span>
                  <span className="mt-2 text-xs font-medium leading-snug text-primary-foreground drop-shadow-sm">
                    {feature.line1}
                    <br />
                    {feature.line2}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Slide Dots */}
          <div className="mt-5 flex items-center justify-center gap-2">
            {HERO_SLIDES.map((_, index) => (
              <button
                key={index}
                type="button"
                aria-label={`Go to slide ${index + 1}`}
                onClick={() => setSlideIndex(index)}
                className={cn(
                  "h-1.5 cursor-pointer rounded-full transition-all",
                  index === slideIndex ? "w-5 bg-lpu-orange" : "w-1.5 bg-primary-foreground/60",
                )}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Bottom White 5-Item Summary Strip */}
      <div className="relative z-10 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-4 rounded-2xl border border-border bg-card px-5 py-3.5 shadow-2xl sm:grid-cols-3 lg:grid-cols-5 lg:gap-0 lg:divide-x lg:divide-border">
          {HERO_HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.subtitle}
                className="flex items-center gap-3 lg:justify-center lg:px-4"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-lpu-orange/10 text-lpu-orange">
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0 text-left">
                  {item.inline ? (
                    <p className="text-xs font-medium text-ink">
                      <span className="mr-1 text-base font-extrabold text-navy-900">
                        {item.title}
                      </span>
                      {item.subtitle}
                    </p>
                  ) : (
                    <>
                      <p className="text-xs font-bold text-navy-900">{item.title}</p>
                      <p className="text-[11px] leading-tight text-muted-foreground">
                        {item.subtitle}
                      </p>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
