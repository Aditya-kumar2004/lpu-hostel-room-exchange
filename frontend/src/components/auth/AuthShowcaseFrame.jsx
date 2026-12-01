import { AuthBrandMark } from "@/components/auth/AuthBrandMark";

/**
 * Shared left navy column frame for /register and /forgot-password with curved seam
 * and bottom orange swoosh.
 */
export function AuthShowcaseFrame({ background, footer = null, children, ...props }) {
  return (
    <div
      {...props}
      className="relative hidden flex-col justify-between overflow-hidden bg-navy-900 lg:flex"
    >
      {background}

      {/* Navy Top-to-Bottom Readability Gradient */}
      <div className="pointer-events-none absolute inset-0 bg-linear-to-b from-navy-900 via-navy-900/95 via-50% to-navy-900/35" />

      {/* Subtle Curved Right Seam */}
      <svg
        viewBox="0 0 32 900"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 z-20 h-full w-8"
      >
        <path d="M32,0 L28,0 C2,240 -2,580 14,900 L32,900 Z" fill="var(--blue-wash)" />
      </svg>

      <div className="relative z-10 flex flex-1 flex-col justify-between px-9 pt-7 pb-5 xl:px-12">
        <div>
          <AuthBrandMark />
          {children}
        </div>
        {footer}
      </div>

      {/* Bottom-Left Curved Orange Swoosh */}
      <svg
        viewBox="0 0 600 52"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none relative z-10 block h-8 w-full"
      >
        <path d="M0,10 C180,32 360,46 600,48 L600,52 L0,52 Z" fill="var(--navy-900)" />
        <path d="M0,4 C170,28 340,44 520,52 L0,52 Z" fill="var(--lpu-orange)" />
      </svg>
    </div>
  );
}
