import { createClient } from "npm:@supabase/supabase-js@2";

export const CATEGORIES = [
  "Dining", "Groceries", "Travel", "Shopping",
  "Bills", "Entertainment", "Health", "Other",
];
export const CAT_EMOJI: Record<string, string> = {
  Dining: "🍽️", Groceries: "🛒", Travel: "🚕", Shopping: "🛍️",
  Bills: "💡", Entertainment: "🎬", Health: "💊", Other: "📦",
};

export const env = (k: string, d = "") => Deno.env.get(k) ?? d;

export const db = createClient(
  env("SUPABASE_URL"),
  env("SUPABASE_SERVICE_ROLE_KEY"),
  { auth: { persistSession: false } },
);

export function inr(n: number): string {
  return "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

// ---- IST (Asia/Kolkata, UTC+5:30) date helpers ----
const IST_MS = 330 * 60 * 1000;
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

function istParts() {
  const n = new Date(Date.now() + IST_MS);
  return { y: n.getUTCFullYear(), m: n.getUTCMonth(), d: n.getUTCDate() };
}
export function istToday(): string {
  const { y, m, d } = istParts();
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
export function istMonthRange(offset = 0) {
  const { y, m } = istParts();
  const from = Date.UTC(y, m + offset, 1) - IST_MS;
  const to = Date.UTC(y, m + offset + 1, 1) - IST_MS;
  const label = new Date(Date.UTC(y, m + offset, 1)).toLocaleString("en-IN", {
    month: "long", year: "numeric", timeZone: "UTC",
  });
  return { from: iso(from), to: iso(to), label };
}
export function istDayRange() {
  const { y, m, d } = istParts();
  const from = Date.UTC(y, m, d) - IST_MS;
  return { from: iso(from), to: iso(from + DAY), label: "Today" };
}
export function lastDaysRange(n: number) {
  const now = Date.now();
  return { from: iso(now - n * DAY), to: iso(now + 1000), label: `Last ${n} days` };
}
export function istDateStart(s: string): string {
  return new Date(`${s}T00:00:00+05:30`).toISOString();
}
export function istDateOf(isoStr: string): string {
  return new Date(isoStr).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}
