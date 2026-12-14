import { CAT_EMOJI, db, inr, istMonthRange } from "./config.ts";
import { esc } from "./telegram.ts";

type Row = { amount: number; category: string | null; merchant: string | null };

export function groupSum(rows: Row[], key: (r: Row) => string): [string, number][] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + Number(r.amount));
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

export async function fetchDebits(fromIso: string, toIso: string): Promise<Row[]> {
  const { data, error } = await db
    .from("expenses")
    .select("amount,category,merchant")
    .eq("direction", "debit")
    .neq("status", "ignored")
    .gte("txn_at", fromIso)
    .lt("txn_at", toIso)
    .limit(5000);
  if (error) console.error(error);
  return (data ?? []) as Row[];
}

export async function buildSummary(fromIso: string, toIso: string, label: string): Promise<string> {
  const rows = await fetchDebits(fromIso, toIso);
  if (!rows.length) return `📊 <b>${esc(label)}</b>\nNo expenses recorded.`;
  const total = rows.reduce((s, r) => s + Number(r.amount), 0);
  const cats = groupSum(rows, (r) => r.category ?? "Uncategorized");
  const merchants = groupSum(rows.filter((r) => r.merchant), (r) => r.merchant!).slice(0, 3);
  const lines = cats.map(([c, v]) => {
    const pct = (v / total) * 100;
    return `${CAT_EMOJI[c] ?? "•"} ${esc(c)}  <b>${inr(v)}</b>  ${"█".repeat(Math.max(1, Math.round(pct / 10)))} ${Math.round(pct)}%`;
  });
  let out = `📊 <b>${esc(label)}</b>\nSpent <b>${inr(total)}</b> across ${rows.length} transactions\n\n${lines.join("\n")}`;
  if (merchants.length) {
    out += `\n\n🏪 Top: ${merchants.map(([m, v]) => `${esc(m)} ${inr(v)}`).join(" · ")}`;
  }
  return out;
}

export async function budgetsReport(): Promise<string> {
  const { data: budgets } = await db.from("budgets").select("category,monthly_limit");
  if (!budgets?.length) return "No budgets set. Use <code>/budget Dining 5000</code>";
  const { from, to, label } = istMonthRange();
  const spent = new Map(groupSum(await fetchDebits(from, to), (r) => r.category ?? "Uncategorized"));
  const lines = budgets.map((b) => {
    const s = spent.get(b.category) ?? 0;
    const pct = Math.round((s / Number(b.monthly_limit)) * 100);
    const icon = pct >= 100 ? "🚨" : pct >= 80 ? "⚠️" : "✅";
    return `${icon} ${esc(b.category)}: ${inr(s)} / ${inr(Number(b.monthly_limit))} (${pct}%)`;
  });
  return `💰 <b>Budgets · ${esc(label)}</b>\n${lines.join("\n")}`;
}

/** Returns a warning string if the category crossed 80% / 100% of its monthly budget. */
export async function budgetAlert(category: string | null): Promise<string | null> {
  if (!category) return null;
  const { data: b } = await db.from("budgets").select("monthly_limit").eq("category", category).maybeSingle();
  if (!b) return null;
  const { from, to } = istMonthRange();
  const rows = (await fetchDebits(from, to)).filter((r) => r.category === category);
  const spent = rows.reduce((s, r) => s + Number(r.amount), 0);
  const limit = Number(b.monthly_limit);
  const pct = (spent / limit) * 100;
  if (pct >= 100) return `🚨 <b>${esc(category)}</b> budget exceeded: ${inr(spent)} / ${inr(limit)}`;
  if (pct >= 80) return `⚠️ <b>${esc(category)}</b> at ${Math.round(pct)}% of budget (${inr(spent)} / ${inr(limit)})`;
  return null;
}
