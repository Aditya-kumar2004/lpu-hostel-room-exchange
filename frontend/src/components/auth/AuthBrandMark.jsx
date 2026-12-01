import { Link } from "@tanstack/react-router";
import { BedDouble } from "lucide-react";
import { LOGO_SEAL } from "@/config/brand";
import { cn } from "@/lib/utils";

/** Shared LPU Hostel Room Exchange header mark for auth pages. */
export function AuthBrandMark({ dark = false }) {
  return (
    <Link to="/" className="inline-flex items-center gap-3 self-start">
      <div className="flex items-center gap-2">
        <img
          src={LOGO_SEAL}
          alt="Lovely Professional University"
          className="size-9 rounded-full bg-background object-cover"
        />
        <div className="flex items-center gap-1.5">
          <div className="flex flex-col gap-0.5 text-[8px] font-extrabold leading-none text-navy-900">
            <span className="grid size-3 place-items-center rounded-[2px] bg-lpu-orange">L</span>
            <span className="grid size-3 place-items-center rounded-[2px] bg-lpu-orange">P</span>
            <span className="grid size-3 place-items-center rounded-[2px] bg-lpu-orange">U</span>
          </div>
          <div
            className={cn(
              "text-[9px] font-bold leading-tight tracking-wider",
              dark ? "text-navy-900" : "text-primary-foreground",
            )}
          >
            <div>LOVELY</div>
            <div>PROFESSIONAL</div>
            <div>UNIVERSITY</div>
          </div>
        </div>
      </div>

      <span className={cn("h-6 w-px", dark ? "bg-border" : "bg-primary-foreground/25")} />

      <span
        className={cn(
          "inline-flex items-center gap-2 text-sm font-semibold",
          dark ? "text-navy-900" : "text-primary-foreground",
        )}
      >
        <BedDouble
          className={cn("size-4", dark ? "text-lpu-orange" : "text-primary-foreground/85")}
        />
        <span>Hostel Room Exchange</span>
      </span>
    </Link>
  );
}
