// Receives raw bank SMS from the Android phone (MacroDroid), parses it, stores it,
// and asks you on Telegram what the spend was for.
import { CAT_EMOJI, db, env, inr } from "../_shared/config.ts";
import { merchantKey, parseSms } from "../_shared/parse.ts";
import { guessCategory } from "../_shared/categorize.ts";
import { budgetAlert } from "../_shared/summary.ts";
import { categoryKeyboard, esc, send } from "../_shared/telegram.ts";

const AUTO_AFTER_HITS = 2; // auto-categorize once you've given the same answer this many times

async function sha256(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const url = new URL(req.url);
  const secret = req.headers.get("x-webhook-secret") ?? url.searchParams.get("key");
  if (!secret || secret !== env("SMS_WEBHOOK_SECRET")) return json({ error: "unauthorized" }, 401);

  // Body can be raw SMS text (recommended, never breaks on quotes) or JSON {"sms","sender"}
  let sms = "";
  let sender = url.searchParams.get("sender") ?? "";
  const raw = (await req.text()).trim();
  if (raw.startsWith("{")) {
    try {
      const j = JSON.parse(raw);
      sms = String(j.sms ?? j.message ?? "");
      sender = String(j.sender ?? sender);
    } catch {
      sms = raw;
    }
  } else sms = raw;
  if (!sms) return json({ error: "empty body" }, 400);

  const parsed = await parseSms(sms);
  if (!parsed) return json({ ignored: true });

  const key = merchantKey(parsed.merchant);
  const { data: rule } = key
    ? await db.from("merchant_rules").select("category,hits").eq("merchant_key", key).maybeSingle()
    : { data: null };
  const auto = parsed.direction === "debit" && rule && rule.hits >= AUTO_AFTER_HITS;
  const isCredit = parsed.direction === "credit";

  const { data: row, error } = await db
    .from("expenses")
    .insert({
      amount: parsed.amount,
      direction: parsed.direction,
      merchant: parsed.merchant,
      merchant_key: key,
      raw_sms: sms,
      sender,
      sms_hash: await sha256(sms.trim()),
      source: "sms",
      category: isCredit ? "Income" : auto ? rule!.category : null,
      status: isCredit || auto ? "categorized" : "pending",
      auto_categorized: !!auto,
    })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") return json({ duplicate: true });
    console.error(error);
    return json({ error: "db error" }, 500);
  }

  const who = esc(parsed.merchant ?? "Unknown");
  if (isCredit) {
    await send(`💰 Received <b>${inr(parsed.amount)}</b> from ${who}`);
  } else if (auto) {
    await send(
      `✅ <b>${inr(parsed.amount)}</b> · ${who} → ${CAT_EMOJI[rule!.category] ?? ""} ${esc(rule!.category)} <i>(auto)</i>`,
      { reply_markup: { inline_keyboard: [[{ text: "🔁 Change", callback_data: `r:${row.id}` }]] } },
    );
    const alert = await budgetAlert(rule!.category);
    if (alert) await send(alert);
  } else {
    const hint = guessCategory(parsed.merchant);
    const res = await send(
      `💸 <b>${inr(parsed.amount)}</b> spent at <b>${who}</b>\nWhat was this for?${hint ? `\n<i>💡 Looks like ${hint}</i>` : ""}`,
      { reply_markup: categoryKeyboard(row.id) },
    );
    void res;
  }
  return json({ ok: true, id: row.id });
});
