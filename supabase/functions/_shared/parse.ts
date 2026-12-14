import { geminiJSON } from "./gemini.ts";

export interface ParsedTxn {
  amount: number;
  direction: "debit" | "credit";
  merchant: string | null;
}

const OTP_RE = /\b(otp|one[- ]time|verification code|cvv)\b/i;
const NOISE_RE = /\b(due|overdue|reminder|offer|pre-?approved|apply now|collect request|requested|click)\b/i;
const LOOKS_TXN_RE = /\b(debit(?:ed)?|credit(?:ed)?|upi|a\/c|acct|card|txn|transaction|spent|sent|paid|received)\b/i;
const DEBIT_RE = /\b(debited|debit|spent|paid|sent|withdrawn|purchase|purchased|deducted)\b/i;
const CREDIT_RE = /\b(credited|received|deposited|refund(?:ed)?)\b/i;

const AMOUNT_PATTERNS = [
  /(?:\b(?:rs\.?|inr)|₹)\s*([\d,]+(?:\.\d{1,2})?)/i,
  /\b(?:debited|credited)\s+(?:by|with|for)\s+([\d,]+(?:\.\d{1,2})?)/i,
];

const NAME = String.raw`[A-Za-z0-9][A-Za-z0-9 &'_-]{1,40}?`;
const STOP =
  String.raw`(?=\s+(?:on|via|using|ref\w*|upi|txn|dated|towards|from|avl|bal\w*|a\/c|ac|if|not)\b|[.,;(]|\s*$)`;
const VPA = String.raw`[A-Za-z0-9._-]{2,}@[A-Za-z]{2,}`;

const DEBIT_MERCHANT: RegExp[] = [
  new RegExp(String.raw`\bat\s+(${NAME})${STOP}`, "i"),
  new RegExp(String.raw`\b(?:to|towards|vpa)\s+(${VPA})`, "i"),
  /UPI\/(?:P2[MAP]\/)?\d*\/?([A-Za-z][A-Za-z0-9&'_-]{1,40})/i,
  new RegExp(String.raw`;\s*(${NAME})\s+credited`, "i"),
  new RegExp(String.raw`\b(?:trf to|to|towards)\s+(${NAME})${STOP}`, "i"),
  new RegExp(String.raw`(${VPA})`, "i"),
];
const CREDIT_MERCHANT: RegExp[] = [
  new RegExp(String.raw`\b(?:from|by)\s+(?:vpa\s+)?(${VPA})`, "i"),
  new RegExp(String.raw`\bfrom\s+(${NAME})${STOP}`, "i"),
];
const BAD_MERCHANT = /^(your|you|a\/?c|acct|account|bank|upi|ac)\b/i;

function cleanMerchant(raw: string): string | null {
  let m = raw.trim().replace(/\s+/g, " ");
  if (m.includes("@")) m = m.split("@")[0];
  m = m.replace(/[-_.\s]+$/g, "").trim();
  if (m.length < 2 || BAD_MERCHANT.test(m)) return null;
  return m;
}

export function merchantKey(m: string | null | undefined): string | null {
  if (!m) return null;
  const k = m.toLowerCase().replace(/@.*$/, "").replace(/[^a-z0-9 ]+/g, " ")
    .trim().split(/\s+/).slice(0, 2).join(" ");
  return k || null;
}

export function parseSmsRegex(sms: string): ParsedTxn | null {
  if (OTP_RE.test(sms) || NOISE_RE.test(sms)) return null;

  let amount: number | null = null;
  for (const re of AMOUNT_PATTERNS) {
    const m = sms.match(re);
    if (m) {
      amount = Number(m[1].replace(/,/g, ""));
      break;
    }
  }
  if (!amount || !isFinite(amount) || amount <= 0) return null;

  const direction: "debit" | "credit" | null = DEBIT_RE.test(sms)
    ? "debit"
    : CREDIT_RE.test(sms)
    ? "credit"
    : null;
  if (!direction) return null;

  let merchant: string | null = null;
  for (const re of direction === "debit" ? DEBIT_MERCHANT : CREDIT_MERCHANT) {
    const m = sms.match(re);
    if (m) {
      merchant = cleanMerchant(m[1]);
      if (merchant) break;
    }
  }
  return { amount, direction, merchant };
}

async function llmParse(sms: string): Promise<ParsedTxn | null> {
  const out = await geminiJSON(
    sms,
    `You extract bank/UPI/card transactions from Indian SMS alerts.
Return JSON: {"is_transaction": boolean, "amount": number, "direction": "debit"|"credit", "merchant": string|null}.
is_transaction is false for OTPs, balance alerts, bill reminders, promos and loan offers.
merchant is the shop/person/VPA name the money went to (debit) or came from (credit), else null.`,
  );
  if (!out || !out.is_transaction) return null;
  const amount = Number(out.amount);
  if (!amount || amount <= 0) return null;
  const direction = out.direction === "credit" ? "credit" : "debit";
  const merchant = typeof out.merchant === "string" ? cleanMerchant(out.merchant) : null;
  return { amount, direction, merchant };
}

/** Regex first; Gemini only when regex can't find the merchant or the amount. */
export async function parseSms(sms: string): Promise<ParsedTxn | null> {
  if (OTP_RE.test(sms)) return null;
  const r = parseSmsRegex(sms);
  if (r && r.merchant) return r;
  if (!LOOKS_TXN_RE.test(sms) || NOISE_RE.test(sms)) return null;
  const l = await llmParse(sms);
  if (r) return { ...r, merchant: l?.merchant ?? null };
  return l;
}
