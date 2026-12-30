"use client";

import { useId, type ReactNode } from "react";

const PATHS = {
  hand: "M18 11V6a2 2 0 0 0-4 0m0 5V4a2 2 0 0 0-4 0v2m0 4.5V6a2 2 0 0 0-4 0v8m12-6a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.800 0-4.500-.86-5.990-2.340l-3.600-3.600a2 2 0 0 1 2.830-2.820L7 15",
  mic: "M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Zm7 8v2a7 7 0 0 1-14 0v-2m7 9v3",
  camera:
    "M23 7l-7 5 7 5V7ZM3 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z",
  speaker: "M11 5 6 9H2v6h4l5 4V5Zm4.500 3.500a5 5 0 0 1 0 7m3.500-10.500a10 10 0 0 1 0 14",
  replay: "M3 12a9 9 0 1 0 3-6.700L3 8m0-5v5h5",
  undo: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  trash: "M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm10 2-4.350-4.350",
  play: "M6 4l14 8-14 8V4Z",
} as const;

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-5 w-5 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

export function Panel({ children }: { children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-[2rem] border border-[var(--sb-border)] bg-[var(--sb-surface)] p-5 sm:p-6">
      {children}
    </section>
  );
}

export function PillButton({
  children,
  onClick,
  type = "button",
  variant = "primary",
  pressed,
  disabled,
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
  variant?: "primary" | "secondary" | "danger";
  pressed?: boolean;
  disabled?: boolean;
}) {
  const look = {
    primary: "bg-[var(--sb-accent)] text-[var(--sb-on-accent)] border-transparent",
    secondary: pressed
      ? "bg-[var(--sb-accent-soft)] text-[var(--sb-accent-strong)] border-[var(--sb-accent)]"
      : "bg-[var(--sb-surface)] text-[var(--sb-fg)] border-[var(--sb-control)] hover:bg-[var(--sb-surface-soft)]",
    danger: "bg-[var(--sb-danger)] text-white border-transparent",
  }[variant];
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-full border px-5 py-2 font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${look}`}
    >
      {children}
    </button>
  );
}

export function Chip({
  children,
  onClick,
  active,
  dashed,
  title,
}: {
  children: ReactNode;
  onClick: () => void;
  active?: boolean;
  dashed?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-current={active ? "step" : undefined}
      className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 py-1 font-semibold transition-colors ${
        dashed ? "border-dashed" : ""
      } ${
        active
          ? "border-[var(--sb-accent)] bg-[var(--sb-accent)] text-[var(--sb-on-accent)]"
          : "border-[var(--sb-control)] bg-[var(--sb-surface-soft)] text-[var(--sb-fg)] hover:border-[var(--sb-accent)]"
      }`}
    >
      {children}
    </button>
  );
}

/** One choice out of a few, shown side by side. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  large = false,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  large?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{label}</legend>
      <div className="inline-flex max-w-full flex-wrap gap-1 rounded-3xl border border-[var(--sb-control)] bg-[var(--sb-surface)] p-1">
        {options.map((o) => (
          <label
            key={o.value}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-full font-bold has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-[var(--sb-focus)] ${
              large ? "min-h-12 px-5 text-lg" : "min-h-10 px-4 text-sm"
            } ${
              value === o.value
                ? "bg-[var(--sb-accent)] text-[var(--sb-on-accent)]"
                : "text-[var(--sb-muted)] hover:bg-[var(--sb-surface-soft)]"
            }`}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
