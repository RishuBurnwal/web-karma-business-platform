import type { AccentKey } from "./types";

/** Tailwind class maps for the six brand accents (tokens only, no raw hex). */
export const accentText: Record<AccentKey, string> = {
  blue: "text-brand-blue",
  green: "text-brand-green",
  violet: "text-brand-violet",
  orange: "text-brand-orange",
  red: "text-brand-red",
  teal: "text-brand-teal",
  pink: "text-brand-pink",
};

export const accentTint: Record<AccentKey, string> = {
  blue: "bg-brand-blue/10 text-brand-blue",
  green: "bg-brand-green/10 text-brand-green",
  violet: "bg-brand-violet/10 text-brand-violet",
  orange: "bg-brand-orange/15 text-brand-orange",
  red: "bg-brand-red/10 text-brand-red",
  teal: "bg-brand-teal/15 text-brand-teal",
  pink: "bg-brand-pink/10 text-brand-pink",
};

export const accentDot: Record<AccentKey, string> = {
  blue: "bg-brand-blue",
  green: "bg-brand-green",
  violet: "bg-brand-violet",
  orange: "bg-brand-orange",
  red: "bg-brand-red",
  teal: "bg-brand-teal",
  pink: "bg-brand-pink",
};

/** CSS variable references for chart fills/strokes. */
export const accentVar: Record<AccentKey, string> = {
  blue: "var(--brand-blue)",
  green: "var(--brand-green)",
  violet: "var(--brand-violet)",
  orange: "var(--brand-orange)",
  red: "var(--brand-red)",
  teal: "var(--brand-teal)",
  pink: "var(--brand-pink)",
};

export const ACCENT_ORDER: AccentKey[] = [
  "blue",
  "violet",
  "green",
  "orange",
  "teal",
  "red",
  "pink",
];

export const accentAt = (i: number) => ACCENT_ORDER[i % ACCENT_ORDER.length]!;
