/**
 * Accessible component library (WCAG 2.2 AA baseline).
 * - Every control has a visible label, a large (>=44px) target and a visible focus ring.
 * - No component relies on sound; state changes are announced via polite live regions.
 */
import { useId, type ReactNode } from "react";

const focusRing =
  "outline-none focus-visible:ring-4 focus-visible:ring-[var(--sb-focus)] focus-visible:ring-offset-2";

export function VisuallyHidden({ children }: { children: ReactNode }) {
  return <span className="sr-only">{children}</span>;
}

/** Polite live region: announces text to screen readers / braille displays. */
export function LiveRegion({
  message,
  assertive = false,
}: {
  message: string;
  assertive?: boolean;
}) {
  return (
    <div
      role="status"
      aria-live={assertive ? "assertive" : "polite"}
      aria-atomic="true"
      className="sr-only"
    >
      {message}
    </div>
  );
}

export function Button({
  children,
  onClick,
  pressed,
  variant = "primary",
  type = "button",
}: {
  children: ReactNode;
  onClick?: () => void;
  pressed?: boolean;
  variant?: "primary" | "secondary";
  type?: "button" | "submit";
}) {
  const base =
    "min-h-11 min-w-11 rounded-lg px-4 py-2 text-base font-semibold border-2 transition-colors";
  const styles =
    variant === "primary"
      ? "bg-[var(--sb-accent)] text-[var(--sb-on-accent)] border-[var(--sb-accent)]"
      : "bg-[var(--sb-surface)] text-[var(--sb-fg)] border-[var(--sb-fg)]";
  return (
    <button
      type={type}
      onClick={onClick}
      aria-pressed={pressed}
      className={`${base} ${styles} ${focusRing}`}
    >
      {children}
    </button>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format = (v) => String(v),
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between font-semibold">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} aria-hidden="true">
          {format(value)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={format(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        className={`h-11 w-full accent-[var(--sb-accent)] ${focusRing}`}
      />
    </div>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
  description,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  description?: string;
}) {
  const id = useId();
  const descId = `${id}-desc`;
  return (
    <div className="flex items-start gap-3">
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        aria-checked={checked}
        aria-describedby={description ? descId : undefined}
        onChange={(e) => onChange(e.target.checked)}
        className={`mt-1 h-6 w-6 shrink-0 accent-[var(--sb-accent)] ${focusRing}`}
      />
      <div>
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        {description ? (
          <p id={descId} className="text-sm opacity-80">
            {description}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className={`min-h-11 rounded-lg border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] px-3 ${focusRing}`}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Mandatory limitation notice (Section 4.3). Visual, never audio-only. */
export function Disclaimer({ children }: { children: ReactNode }) {
  return (
    <aside
      role="note"
      className="rounded-lg border-s-8 border-[var(--sb-warn)] bg-[var(--sb-warn-bg)] p-4 text-[var(--sb-fg)]"
    >
      <span aria-hidden="true" className="me-2 text-xl">
        ⚠
      </span>
      {children}
    </aside>
  );
}
