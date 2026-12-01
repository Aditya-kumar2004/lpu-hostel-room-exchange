import { Link, useRouterState } from "@tanstack/react-router";
import { BedDouble, Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { LOGO_SEAL } from "@/config/brand";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { href: "#top", label: "Home" },
  { href: "#how", label: "How It Works" },
  { href: "#features", label: "Features" },
  { href: "#roles", label: "Roles" },
  { href: "#faq", label: "FAQ" },
  { href: "/contact", label: "Contact" },
];

export function SiteNavbar() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeHref, setActiveHref] = useState(pathname === "/contact" ? "/contact" : "#top");

  useEffect(() => {
    function handleScroll() {
      setScrolled(window.scrollY > 20);
    }
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const showWhiteBar = scrolled || menuOpen || pathname !== "/";
  const resolveHref = (href) => {
    if (href.startsWith("/")) return href;
    return pathname === "/" ? href : `/${href}`;
  };

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 border-b transition-all duration-300",
        showWhiteBar
          ? "border-border bg-background/95 shadow-md backdrop-blur-md"
          : "border-transparent bg-transparent",
      )}
    >
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Left: LPU Logo + Portal Name */}
        <div className="flex items-center gap-3">
          <Link to="/" className="flex items-center gap-2.5">
            <img
              src={LOGO_SEAL}
              alt="Lovely Professional University"
              className="size-9 rounded-full bg-background object-cover"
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
              <div
                className={cn(
                  "hidden text-[9px] font-bold leading-tight tracking-wider transition-colors sm:block",
                  showWhiteBar ? "text-navy-900" : "text-primary-foreground drop-shadow-sm",
                )}
              >
                <div>LOVELY</div>
                <div>PROFESSIONAL</div>
                <div>UNIVERSITY</div>
              </div>
            </div>
          </Link>

          <span
            className={cn(
              "hidden h-6 w-px transition-colors md:block",
              showWhiteBar ? "bg-border" : "bg-primary-foreground/30",
            )}
          />

          <Link
            to="/"
            className={cn(
              "hidden items-center gap-2 text-sm font-semibold transition-colors md:inline-flex",
              showWhiteBar ? "text-navy-900" : "text-primary-foreground drop-shadow-sm",
            )}
          >
            <BedDouble
              className={cn(
                "size-4 transition-colors",
                showWhiteBar ? "text-navy-700" : "text-primary-foreground/90",
              )}
            />
            <span>Hostel Room Exchange</span>
          </Link>
        </div>

        {/* Center: Navigation Links */}
        <div className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((item) => {
            const cls = cn(
              "rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors",
              activeHref === item.href
                ? "bg-lpu-orange font-semibold text-primary-foreground shadow-sm"
                : showWhiteBar
                  ? "text-navy-900/80 hover:bg-blue-wash hover:text-navy-900"
                  : "text-primary-foreground/95 drop-shadow-sm hover:bg-primary-foreground/15 hover:text-primary-foreground",
            );
            if (item.href.startsWith("/")) {
              return (
                <Link
                  key={item.href}
                  to={item.href}
                  onClick={() => setActiveHref(item.href)}
                  className={cls}
                >
                  {item.label}
                </Link>
              );
            }
            return (
              <a
                key={item.href}
                href={resolveHref(item.href)}
                onClick={() => setActiveHref(item.href)}
                className={cls}
              >
                {item.label}
              </a>
            );
          })}
        </div>

        {/* Right: Auth Buttons + Mobile Toggle */}
        <div className="flex items-center gap-2.5">
          <Link
            to="/login"
            className={cn(
              "hidden rounded-lg border px-4 py-1.5 text-sm font-semibold transition sm:inline-flex",
              showWhiteBar
                ? "border-navy-900/25 text-navy-900 hover:bg-blue-wash"
                : "border-primary-foreground/50 bg-navy-900/20 text-primary-foreground backdrop-blur-xs hover:bg-primary-foreground/15",
            )}
          >
            Login
          </Link>
          <Link
            to="/register"
            className="hidden rounded-lg bg-lpu-orange px-4 py-1.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-110 sm:inline-flex"
          >
            Get Started
          </Link>
          <button
            type="button"
            aria-label="Toggle menu"
            onClick={() => setMenuOpen(!menuOpen)}
            className={cn(
              "rounded-lg p-2 transition-colors lg:hidden",
              showWhiteBar ? "text-navy-900" : "text-primary-foreground",
            )}
          >
            {menuOpen ? <X className="size-6" /> : <Menu className="size-6" />}
          </button>
        </div>
      </nav>

      {/* Mobile Menu */}
      {menuOpen && (
        <div className="border-t border-border bg-background px-4 pb-4 shadow-md lg:hidden">
          {NAV_LINKS.map((item) => {
            const cls = cn(
              "mt-1 block rounded-lg px-3 py-2.5 text-sm font-medium",
              activeHref === item.href
                ? "bg-lpu-orange text-primary-foreground"
                : "text-navy-900/80 hover:bg-blue-wash hover:text-navy-900",
            );
            if (item.href.startsWith("/")) {
              return (
                <Link
                  key={item.href}
                  to={item.href}
                  onClick={() => {
                    setActiveHref(item.href);
                    setMenuOpen(false);
                  }}
                  className={cls}
                >
                  {item.label}
                </Link>
              );
            }
            return (
              <a
                key={item.href}
                href={resolveHref(item.href)}
                onClick={() => {
                  setActiveHref(item.href);
                  setMenuOpen(false);
                }}
                className={cls}
              >
                {item.label}
              </a>
            );
          })}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Link
              to="/login"
              onClick={() => setMenuOpen(false)}
              className="rounded-lg border border-navy-900/25 px-4 py-2.5 text-center text-sm font-semibold text-navy-900"
            >
              Login
            </Link>
            <Link
              to="/register"
              onClick={() => setMenuOpen(false)}
              className="rounded-lg bg-lpu-orange px-4 py-2.5 text-center text-sm font-semibold text-primary-foreground"
            >
              Get Started
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
