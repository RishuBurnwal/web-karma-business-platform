const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "MMM D, YYYY h:mm A" */
export function formatDateTime(input: string | number | Date | null | undefined) {
  if (!input) return "—";
  const d = new Date(input);
  const h24 = d.getHours();
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  const m = String(d.getMinutes()).padStart(2, "0");
  const ampm = h24 < 12 ? "AM" : "PM";
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()} ${h}:${m} ${ampm}`;
}

/** "MMM D, YYYY" */
export function formatDate(input: string | number | Date | null | undefined) {
  if (!input) return "—";
  const d = new Date(input);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

/** "MMM D – MMM D, YYYY" */
export function formatDateRange(from: Date, to: Date) {
  const sameYear = from.getFullYear() === to.getFullYear();
  const left = `${MONTHS[from.getMonth()]} ${from.getDate()}${sameYear ? "" : `, ${from.getFullYear()}`}`;
  return `${left} – ${MONTHS[to.getMonth()]} ${to.getDate()}, ${to.getFullYear()}`;
}

export function formatNumber(n: number) {
  return n.toLocaleString("en-US");
}

export function formatCompact(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${(n / 1000).toFixed(1)}k`;
  return n.toLocaleString("en-US");
}

export function formatPercent(n: number, digits = 1) {
  return `${n.toFixed(digits)}%`;
}

export function formatDuration(sec: number | null | undefined) {
  if (sec == null) return "—";
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

export function relativeTime(input: string | number | Date | null | undefined, now = Date.now()) {
  if (!input) return "never";
  const diff = now - new Date(input).getTime();
  const abs = Math.abs(diff);
  const mins = Math.round(abs / 60000);
  const suffix = diff >= 0 ? "ago" : "from now";
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ${suffix}`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? "" : "s"} ${suffix}`;
  const days = Math.round(hrs / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ${suffix}`;
  const months = Math.round(days / 30);
  return `${months} month${months === 1 ? "" : "s"} ${suffix}`;
}

/** Recursively mask secret-looking keys in a raw payload. */
const SECRET_RE = /(password|token|secret|credential|apikey|api_key|auth)/i;
export function maskSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(maskSecrets);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_RE.test(k) ? "****" : maskSecrets(v);
    }
    return out;
  }
  return value;
}
