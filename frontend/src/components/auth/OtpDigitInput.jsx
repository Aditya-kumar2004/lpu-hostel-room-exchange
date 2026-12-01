import { useEffect, useRef } from "react";

/** Shared 6-digit OTP input grid with auto-advance, backspace, arrow keys, and paste support. */
export function OtpDigitInput({ digits, onChange, autoFocus = false }) {
  const inputRefs = useRef([]);

  useEffect(() => {
    if (autoFocus) inputRefs.current[0]?.focus();
  }, [autoFocus]);

  function handleChange(idx, rawValue) {
    const cleaned = rawValue.replace(/\D/g, "");
    if (!cleaned) {
      onChange(digits.map((d, i) => (i === idx ? "" : d)));
      return;
    }
    if (cleaned.length > 1) {
      const next = [...digits];
      for (let i = 0; i < cleaned.length && idx + i < 6; i += 1) {
        next[idx + i] = cleaned[i];
      }
      onChange(next);
      inputRefs.current[Math.min(idx + cleaned.length, 5)]?.focus();
      return;
    }
    onChange(digits.map((d, i) => (i === idx ? cleaned : d)));
    if (idx < 5) inputRefs.current[idx + 1]?.focus();
  }

  function handleKeyDown(idx, e) {
    if (e.key === "Backspace" && !digits[idx] && idx > 0) {
      onChange(digits.map((d, i) => (i === idx - 1 ? "" : d)));
      inputRefs.current[idx - 1]?.focus();
    } else if (e.key === "ArrowLeft" && idx > 0) {
      inputRefs.current[idx - 1]?.focus();
    } else if (e.key === "ArrowRight" && idx < 5) {
      inputRefs.current[idx + 1]?.focus();
    }
  }

  function handlePaste(e) {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = Array.from({ length: 6 }, (_, i) => pasted[i] ?? "");
    onChange(next);
    inputRefs.current[Math.min(pasted.length, 6) - 1]?.focus();
  }

  return (
    <div
      className="grid grid-cols-6 gap-2 sm:gap-2.5"
      onPaste={handlePaste}
      aria-label="6-digit verification code"
    >
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputRefs.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          maxLength={6}
          autoComplete={idx === 0 ? "one-time-code" : "off"}
          aria-label={`Digit ${idx + 1}`}
          value={digit}
          onChange={(e) => handleChange(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          className="h-12 w-full rounded-xl border border-input bg-background text-center text-lg font-bold text-navy-900 transition focus:border-lpu-orange focus:outline-hidden focus:ring-2 focus:ring-lpu-orange/25"
        />
      ))}
    </div>
  );
}
