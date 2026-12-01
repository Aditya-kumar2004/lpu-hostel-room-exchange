import { BedDouble, ChevronLeft, ChevronRight, Quote, ShieldCheck, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import hero2 from "@/assets/hero/hero-2.jpg";
import hero3 from "@/assets/hero/hero-3.jpg";
import campusShowcase from "@/assets/landing/campus-showcase.jpg";
import { AuthShowcaseFrame } from "@/components/auth/AuthShowcaseFrame";
import { cn } from "@/lib/utils";

const SLIDE_INTERVAL_MS = 4500;

const REGISTER_HIGHLIGHTS = [
  { icon: BedDouble, line1: "Request & exchange rooms", line2: "easily" },
  { icon: ShieldCheck, line1: "Secure with your LPU", line2: "registration number" },
  { icon: Users, line1: "Role-based access", line2: "(Student, Warden, Admin & more)" },
];

const CAROUSEL_SLIDES = [
  {
    src: campusShowcase,
    alt: "Lovely Professional University campus building",
    objectPos: "object-[72%_bottom]",
    tag: "New Beginnings",
    quote: "Every great semester starts with the right space to grow, focus, and feel at home.",
  },
  {
    src: hero2,
    alt: "Bright modern two-seater LPU hostel room",
    objectPos: "object-center",
    tag: "Better Comfort",
    quote: "Your surroundings shape your daily energy — find a room that brings out your best.",
  },
  {
    src: hero3,
    alt: "Students collaborating in a hostel common lounge",
    objectPos: "object-center",
    tag: "Stronger Community",
    quote: "The right roommates turn a hostel floor into lifelong friendships and shared success.",
  },
];

// Clone first slide at the end so wrap-around glides continuously right-to-left.
const TRACK_FRAMES = [...CAROUSEL_SLIDES, CAROUSEL_SLIDES[0]];

/** Left showcase column on /register with a 3-image right-to-left carousel and motivational quotes. */
export function RegisterShowcasePanel() {
  const [trackIndex, setTrackIndex] = useState(0);
  const [animate, setAnimate] = useState(true);
  const [paused, setPaused] = useState(false);

  const activeSlide = trackIndex % CAROUSEL_SLIDES.length;
  const current = CAROUSEL_SLIDES[activeSlide];

  const snapToStart = useCallback(() => {
    setAnimate(false);
    setTrackIndex(0);
  }, []);

  const goNext = useCallback(() => {
    setAnimate(true);
    setTrackIndex((prev) => (prev >= CAROUSEL_SLIDES.length ? 1 : prev + 1));
  }, []);

  const goPrev = useCallback(() => {
    setAnimate(true);
    setTrackIndex((prev) => {
      const idx = prev % CAROUSEL_SLIDES.length;
      return idx === 0 ? CAROUSEL_SLIDES.length - 1 : idx - 1;
    });
  }, []);

  const goTo = useCallback((idx) => {
    setAnimate(true);
    setTrackIndex(idx);
  }, []);

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(goNext, SLIDE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [paused, goNext]);

  // Safety fallback in case transitionend is skipped while the tab is backgrounded.
  useEffect(() => {
    if (trackIndex !== CAROUSEL_SLIDES.length) return;
    const fallback = setTimeout(snapToStart, 750);
    return () => clearTimeout(fallback);
  }, [trackIndex, snapToStart]);

  return (
    <AuthShowcaseFrame
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      aria-roledescription="carousel"
      aria-label="Campus and hostel showcase"
      background={
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[56%] overflow-hidden">
          <div
            onTransitionEnd={() => {
              if (trackIndex === CAROUSEL_SLIDES.length) snapToStart();
            }}
            style={{ transform: `translateX(-${trackIndex * 100}%)` }}
            className={cn(
              "flex h-full",
              animate && "transition-transform duration-700 ease-in-out",
            )}
          >
            {TRACK_FRAMES.map((slide, idx) => (
              <img
                key={`${slide.tag}-${idx}`}
                src={slide.src}
                alt={idx < CAROUSEL_SLIDES.length ? slide.alt : ""}
                aria-hidden={idx >= CAROUSEL_SLIDES.length}
                className={cn("h-full w-full shrink-0 object-cover opacity-90", slide.objectPos)}
              />
            ))}
          </div>
        </div>
      }
      footer={
        <div className="mt-6 max-w-sm rounded-2xl border border-primary-foreground/15 bg-navy-900/70 p-4 backdrop-blur-md">
          <div key={activeSlide} className="animate-fade-up">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-lpu-orange">
              <Quote className="size-3.5 shrink-0" />
              <span>{current.tag}</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed font-medium text-primary-foreground/95 sm:text-[13px]">
              &ldquo;{current.quote}&rdquo;
            </p>
          </div>

          <div className="mt-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              {CAROUSEL_SLIDES.map((slide, idx) => (
                <button
                  key={slide.tag}
                  type="button"
                  onClick={() => goTo(idx)}
                  aria-label={`Show slide ${idx + 1}: ${slide.tag}`}
                  className={cn(
                    "h-1.5 cursor-pointer rounded-full transition-all",
                    idx === activeSlide
                      ? "w-6 bg-lpu-orange"
                      : "w-2 bg-primary-foreground/45 hover:bg-primary-foreground/75",
                  )}
                />
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous image"
                className="grid size-7 cursor-pointer place-items-center rounded-full border border-primary-foreground/25 bg-navy-900/50 text-primary-foreground/90 transition hover:border-lpu-orange hover:text-lpu-orange"
              >
                <ChevronLeft className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Next image"
                className="grid size-7 cursor-pointer place-items-center rounded-full border border-primary-foreground/25 bg-navy-900/50 text-primary-foreground/90 transition hover:border-lpu-orange hover:text-lpu-orange"
              >
                <ChevronRight className="size-3.5" />
              </button>
            </div>
          </div>
        </div>
      }
    >
      <div className="mt-7 max-w-md">
        <p className="inline-flex items-center gap-3 text-xs font-bold uppercase tracking-[0.2em] text-lpu-orange">
          <span className="h-px w-6 bg-lpu-orange" />
          <span>Create Account</span>
        </p>
        <h2 className="mt-2.5 text-4xl font-extrabold leading-[1.08] tracking-tight text-primary-foreground xl:text-[2.6rem]">
          Join the
          <br />
          Hostel <span className="text-lpu-orange">Exchange</span>
          <br />
          <span className="text-lpu-orange">Portal</span>
        </h2>
        <p className="mt-3 max-w-sm text-sm leading-relaxed text-primary-foreground/85 sm:text-[15px]">
          Register with your university details to create your account and start managing room
          exchange requests.
        </p>

        {/* 3 Vertical Highlights */}
        <div className="mt-5 space-y-3">
          {REGISTER_HIGHLIGHTS.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.line2} className="flex items-center gap-3.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-lpu-orange/45 bg-navy-900/65 text-lpu-orange backdrop-blur-xs">
                  <Icon className="size-5" />
                </span>
                <span className="text-sm font-medium leading-snug text-primary-foreground/95">
                  {item.line1}
                  <br />
                  {item.line2}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </AuthShowcaseFrame>
  );
}
