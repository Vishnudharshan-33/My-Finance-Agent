// Telegram bot: category buttons, manual entries, summaries, budgets, and
// natural-language "chat with your expenses" (Gemini turns text into a safe structured query).
import {
  CAT_EMOJI, CATEGORIES, db, env, inr, istDateOf, istDateStart, istDayRange,
  istMonthRange, istToday, lastDaysRange,
} from "../_shared/config.ts";
import { geminiJSON } from "../_shared/gemini.ts";
import { guessCategory, normalizeCategory } from "../_shared/categorize.ts";
import { merchantKey } from "../_shared/parse.ts";
import { budgetAlert, budgetsReport, buildSummary, groupSum } from "../_shared/summary.ts";
import { categoryKeyboard, editMessage, esc, send, tg } from "../_shared/telegram.ts";

const HELP = `👋 <b>Expense bot</b>
Bank SMS arrive automatically and I'll ask what each spend was for.

<b>Add manually:</b> just type <code>swiggy 350</code> or <code>uber 220 airport</code>
<b>Ask me:</b> <i>how much did I spend on dining this month?</i>

/today · /week · /month · /lastmonth
/pending – tag uncategorized spends
/budget Dining 5000 – set monthly budget
/budgets – budget status`;

Deno.serve(async (req) => {
  if (req.headers.get("x-telegram-bot-api-secret-token") !== env("TELEGRAM_WEBHOOK_SECRET")) {
    return new Response("unauthorized", { status: 401 });
  }
  const update = await req.json();
  try {
    await handle(update);
  } catch (e) {
    console.error("handler error", e);
  }
  return new Response("ok"); // always 200 so Telegram doesn't retry
});

async function handle(update: any) {
  const owner = env("TELEGRAM_CHAT_ID");

  if (update.callback_query) {
    const cq = update.callback_query;
    if (String(cq.message?.chat?.id) !== owner) return;
    return onCallback(cq);
  }

  const msg = update.message;
  if (!msg?.text) return;
  const chatId = String(msg.chat.id);
  const text: string = msg.text.trim();

  if (!owner || chatId !== owner) {
    if (/^\/(start|id)\b/.test(text)) {
      await tg("sendMessage", { chat_id: chatId, text: `Your chat id is ${chatId}\nSet it as the TELEGRAM_CHAT_ID secret.` });
    }
    return;
  }

  if (text.startsWith("/")) return onCommand(text);

  const { data: waiting } = await db.from("awaiting_input").select("expense_id").eq("chat_id", chatId).maybeSingle();
  if (waiting) return finishCustom(chatId, waiting.expense_id, text);

  return onFreeText(text);
}

// ---------- category handling ----------
async function setCategory(id: string, category: string) {
  const { data: e } = await db.from("expenses").update({ category, status: "categorized", auto_categorized: false })
    .eq("id", id).select().single();
  if (e?.merchant_key) {
    const { data: r } = await db.from("merchant_rules").select("category,hits").eq("merchant_key", e.merchant_key).maybeSingle();
    const hits = r && r.category === category ? r.hits + 1 : 1;
    await db.from("merchant_rules").upsert({ merchant_key: e.merchant_key, category, hits, updated_at: new Date().toISOString() });
  }
  return e;
}

async function onCallback(cq: any) {
  const [act, id, arg] = String(cq.data).split(":");
  const chat_id = cq.message.chat.id;
  const message_id = cq.message.message_id;
  await tg("answerCallbackQuery", { callback_query_id: cq.id });

  if (act === "c") {
    const cat = CATEGORIES[Number(arg)];
    const e = await setCategory(id, cat);
    if (!e) return;
    await editMessage(chat_id, message_id, `✅ <b>${inr(e.amount)}</b> · ${esc(e.merchant ?? "Unknown")} → ${CAT_EMOJI[cat] ?? ""} ${cat}`);
    const alert = await budgetAlert(cat);
    if (alert) await send(alert);
  } else if (act === "x") {
    await db.from("expenses").update({ status: "ignored" }).eq("id", id);
    await editMessage(chat_id, message_id, "🚫 Ignored (not counted in totals)");
  } else if (act === "u") {
    await db.from("awaiting_input").upsert({ chat_id, expense_id: id });
    await send("✏️ Type the category (e.g. <code>Gifts</code>) for this expense:");
  } else if (act === "r") {
    await tg("editMessageReplyMarkup", { chat_id, message_id, reply_markup: categoryKeyboard(id) });
  }
}

async function finishCustom(chatId: string, expenseId: string, text: string) {
  const category = normalizeCategory(text) ?? text.replace(/\s+/g, " ").slice(0, 30)
    .replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
  const e = await setCategory(expenseId, category);
  await db.from("awaiting_input").delete().eq("chat_id", chatId);
  if (!e) return send("Couldn't find that expense.");
  await send(`✅ <b>${inr(e.amount)}</b> · ${esc(e.merchant ?? "Unknown")} → ${esc(category)}`);
  const alert = await budgetAlert(category);
  if (alert) await send(alert);
}

// ---------- commands ----------
async function onCommand(text: string) {
  const [raw, ...args] = text.split(/\s+/);
  const cmd = raw.toLowerCase().replace(/@.*$/, "");

  switch (cmd) {
    case "/start":
    case "/help":
      return send(HELP);
    case "/today": {
      const r = istDayRange();
      return send(await buildSummary(r.from, r.to, "Today"));
    }
    case "/week": {
      const r = lastDaysRange(7);
      return send(await buildSummary(r.from, r.to, "Last 7 days"));
    }
    case "/month": {
      const r = istMonthRange();
      return send(await buildSummary(r.from, r.to, r.label));
    }
    case "/lastmonth": {
      const r = istMonthRange(-1);
      return send(await buildSummary(r.from, r.to, r.label));
    }
    case "/budgets":
      return send(await budgetsReport());
    case "/budget": {
      const cat = normalizeCategory(args[0]);
      const limit = Number((args[1] ?? "").replace(/,/g, ""));
      if (!cat || !limit || limit <= 0) {
        return send(`Usage: <code>/budget Dining 5000</code>\nCategories: ${CATEGORIES.join(", ")}`);
      }
      await db.from("budgets").upsert({ category: cat, monthly_limit: limit });
      return send(`💰 Budget for <b>${cat}</b> set to ${inr(limit)}/month`);
    }
    case "/pending": {
      const { data } = await db.from("expenses").select("id,amount,merchant")
        .eq("status", "pending").eq("direction", "debit").order("txn_at", { ascending: false }).limit(5);
      if (!data?.length) return send("🎉 Nothing pending.");
      for (const e of data) {
        await send(`💸 <b>${inr(e.amount)}</b> · ${esc(e.merchant ?? "Unknown")}\nWhat was this for?`, { reply_markup: categoryKeyboard(e.id) });
      }
      return;
    }
    case "/add":
      return onFreeText(args.join(" "));
    default:
      return send(HELP);
  }
}

// ---------- free text: manual add or natural-language query ----------
const SYSTEM = () => `You are the brain of a personal expense bot for an Indian user (currency INR).
Today's date (IST) is ${istToday()}. Categories: ${CATEGORIES.join(", ")}.
Classify the user's message and reply with JSON only:
1) Logging a spend, e.g. "swiggy 350", "paid 220 for uber to airport":
   {"action":"add","amount":number,"merchant":string|null,"category":one of the categories|null,"note":string|null}
2) Asking about their spending, e.g. "how much on dining this month", "top merchants last week":
   {"action":"query","from":"YYYY-MM-DD","to":"YYYY-MM-DD" (EXCLUSIVE end date),"category":string|null,"merchant":string|null,"group_by":"category"|"merchant"|"day"|"none"}
3) Anything else: {"action":"chat","reply":"short helpful answer"}`;

async function onFreeText(text: string) {
  if (!text) return send(HELP);
  const intent = await geminiJSON(text, SYSTEM());
  if (intent?.action === "query") return runQuery(intent);
  if (intent?.action === "add" && Number(intent.amount) > 0) return addManual(intent as any);
  if (intent?.action === "chat" && intent.reply) return send(esc(String(intent.reply)));

  // fallback when Gemini is unavailable: "<merchant> <amount>"
  const m = text.match(/(\d[\d,]*(?:\.\d+)?)/);
  if (m) {
    const rest = text.replace(m[0], " ").replace(/\b(rs\.?|inr|₹)/gi, " ").replace(/\s+/g, " ").trim();
    return addManual({ amount: Number(m[1].replace(/,/g, "")), merchant: rest || null });
  }
  return send("I didn't get that. Try <code>swiggy 350</code> or <i>how much did I spend on travel this month?</i>");
}

async function addManual(x: { amount: number; merchant?: string | null; category?: string | null; note?: string | null }) {
  const merchant = x.merchant?.trim() || null;
  const key = merchantKey(merchant);
  let category = normalizeCategory(x.category);
  if (!category && key) {
    const { data: r } = await db.from("merchant_rules").select("category").eq("merchant_key", key).maybeSingle();
    category = r?.category ?? null;
  }
  category ??= guessCategory(merchant);

  const { data: row, error } = await db.from("expenses").insert({
    amount: Number(x.amount), direction: "debit", merchant, merchant_key: key,
    note: x.note ?? null, source: "manual", category, status: category ? "categorized" : "pending",
  }).select().single();
  if (error) {
    console.error(error);
    return send("⚠️ Couldn't save that.");
  }
  if (category) {
    await setCategory(row.id, category);
    await send(`✅ <b>${inr(row.amount)}</b> · ${esc(merchant ?? "Expense")} → ${CAT_EMOJI[category] ?? ""} ${esc(category)}`);
    const alert = await budgetAlert(category);
    if (alert) await send(alert);
  } else {
    await send(`💸 <b>${inr(row.amount)}</b> · ${esc(merchant ?? "Expense")}\nWhat was this for?`, { reply_markup: categoryKeyboard(row.id) });
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
async function runQuery(q: any) {
  const month = istMonthRange();
  const from = DATE_RE.test(q.from) ? istDateStart(q.from) : month.from;
  const to = DATE_RE.test(q.to) ? istDateStart(q.to) : month.to;
  const category = normalizeCategory(q.category) ?? (q.category ? String(q.category) : null);

  let query = db.from("expenses").select("amount,category,merchant,txn_at")
    .eq("direction", "debit").neq("status", "ignored").gte("txn_at", from).lt("txn_at", to).limit(5000);
  if (category) query = query.ilike("category", category);
  if (q.merchant) query = query.ilike("merchant", `%${String(q.merchant).replace(/[%_]/g, "")}%`);
  const { data, error } = await query;
  if (error) {
    console.error(error);
    return send("⚠️ Query failed.");
  }
  const rows = data ?? [];
  const total = rows.reduce((s, r) => s + Number(r.amount), 0);
  const what = [category, q.merchant].filter(Boolean).join(" / ") || "all spending";
  const range = `${istDateOf(from)} → ${istDateOf(new Date(new Date(to).getTime() - 1).toISOString())}`;
  let out = `🔎 <b>${esc(what)}</b> (${range})\n<b>${inr(total)}</b> across ${rows.length} transactions`;

  const by = q.group_by;
  if (rows.length && (by === "category" || by === "merchant" || by === "day")) {
    const keyFn = by === "category" ? (r: any) => r.category ?? "Uncategorized"
      : by === "merchant" ? (r: any) => r.merchant ?? "Unknown"
      : (r: any) => istDateOf(r.txn_at);
    const g = groupSum(rows as any, keyFn);
    if (by === "day") g.sort((a, b) => a[0].localeCompare(b[0]));
    out += "\n\n" + g.slice(0, 10).map(([k, v]) => `• ${esc(k)}: ${inr(v)}`).join("\n");
  }
  return send(out);
}
