import { CAT_EMOJI, CATEGORIES, env } from "./config.ts";

export const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function tg(method: string, body: Record<string, unknown>) {
  const res = await fetch(
    `https://api.telegram.org/bot${env("TELEGRAM_BOT_TOKEN")}/${method}`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
  );
  const json = await res.json();
  if (!json.ok) console.error("telegram error", method, JSON.stringify(json));
  return json;
}

export const send = (text: string, extra: Record<string, unknown> = {}) =>
  tg("sendMessage", { chat_id: env("TELEGRAM_CHAT_ID"), text, parse_mode: "HTML", ...extra });

export function categoryKeyboard(id: string) {
  const btns = CATEGORIES.map((c, i) => ({
    text: `${CAT_EMOJI[c] ?? ""} ${c}`.trim(),
    callback_data: `c:${id}:${i}`,
  }));
  const rows: unknown[][] = [];
  for (let i = 0; i < btns.length; i += 2) rows.push(btns.slice(i, i + 2));
  rows.push([
    { text: "✏️ Custom", callback_data: `u:${id}` },
    { text: "🚫 Ignore", callback_data: `x:${id}` },
  ]);
  return { inline_keyboard: rows };
}

export function editMessage(chat_id: number | string, message_id: number, text: string, keyboard?: unknown) {
  return tg("editMessageText", {
    chat_id, message_id, text, parse_mode: "HTML",
    reply_markup: keyboard ?? { inline_keyboard: [] },
  });
}
