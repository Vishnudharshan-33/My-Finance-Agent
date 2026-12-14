# 💸 Personal Expense Tracker (₹0, always-on, no laptop needed)

Bank SMS → Android (MacroDroid) → Supabase Edge Function → parse → Postgres → **Telegram asks "what was this for?"** → tap a category → saved.
It learns: after you tag a merchant twice, it auto-categorizes next time.

```
 Android phone ──SMS──▶ MacroDroid ──POST──▶ Supabase Edge Fn (sms-webhook)
                                                │ regex parse (Gemini fallback)
                                                ▼
                                       Supabase Postgres  ◀──── Streamlit dashboard
                                                ▲
 Telegram app ◀──buttons/answers──▶ Edge Fn (telegram-webhook) ◀── Gemini (NL queries)
 GitHub Actions cron ──▶ Edge Fn (cron): weekly summary + pending reminders
```

## What you get
- Auto-capture of debit/credit SMS (SBI, HDFC, ICICI, Axis, Kotak, UPI, cards – tested formats in `_shared/parse_test.ts`)
- Telegram buttons: Dining · Groceries · Travel · Shopping · Bills · Entertainment · Health · Other · ✏️ Custom · 🚫 Ignore
- Learns merchant → category; keyword suggestions (Swiggy→Dining, Uber→Travel …)
- Manual entry: `swiggy 350`, `uber 220 airport`
- Ask in plain English: *"how much did I spend on dining this month?"*, *"top merchants last week"*
- `/today /week /month /lastmonth /pending /budget Dining 5000 /budgets` + 80%/100% budget alerts
- Streamlit dashboard (charts, budgets, CSV download), weekly summary on Telegram

## Free tiers used
Supabase (DB + Edge Functions) · Telegram Bot API · Gemini API free tier · Streamlit Community Cloud · GitHub Actions · MacroDroid free.
No credit card needed for any of them.

---

## Setup (≈20 min)

### 0. Accounts / keys
1. **Supabase**: create a free project at supabase.com. Note the **project ref** (the `xxxx` in `https://xxxx.supabase.co`).
2. **Telegram**: open **@BotFather** → `/newbot` → copy the **bot token**.
3. **Gemini**: get a free key at https://aistudio.google.com/apikey
4. Install Node.js (for `npx supabase`) and `openssl`/Git Bash.

### 1. Configure secrets
```bash
cp supabase/.env.example supabase/.env
# fill TELEGRAM_BOT_TOKEN and GEMINI_API_KEY
# generate three random values for TELEGRAM_WEBHOOK_SECRET, SMS_WEBHOOK_SECRET, CRON_SECRET:
openssl rand -hex 16
```
Leave `TELEGRAM_CHAT_ID` empty for now.

### 2. Deploy backend
```bash
npx supabase login
npx supabase link --project-ref <PROJECT-REF>
npx supabase db push                                   # creates the tables
npx supabase secrets set --env-file supabase/.env
npx supabase functions deploy sms-webhook --no-verify-jwt
npx supabase functions deploy telegram-webhook --no-verify-jwt
npx supabase functions deploy cron --no-verify-jwt
```

### 3. Connect Telegram
```bash
bash scripts/set_webhook.sh <PROJECT-REF>
```
Open your bot in Telegram and send `/start` – it replies with **your chat id**.
Put it in `supabase/.env` as `TELEGRAM_CHAT_ID=...`, then re-run:
```bash
npx supabase secrets set --env-file supabase/.env
```
Now `/start` shows the help menu. Only your chat id can use the bot.

### 4. Android SMS forwarding
Follow `android/MACRODROID_SETUP.md`. Test without the phone:
```bash
bash scripts/test_sms.sh <PROJECT-REF> "Rs 450 debited at SWIGGY via UPI"
```
You should get a Telegram message with category buttons within a second or two.

### 5. Dashboard (Streamlit Community Cloud)
1. Push this repo to GitHub (**keep `.env` out** – `.gitignore` already does it; make the repo private).
2. share.streamlit.io → *New app* → repo, branch, main file `dashboard/app.py`.
3. App *Settings → Secrets*: paste the contents of `dashboard/.streamlit/secrets.toml.example` with real values
   (service-role key is in Supabase → Project Settings → API). Pick a strong `APP_PASSWORD`.
4. Open the URL on your phone → browser menu → *Add to Home screen*.

### 6. Weekly summary + reminders (optional)
In your GitHub repo → Settings → Secrets → Actions, add:
- `FUNCTIONS_URL` = `https://<PROJECT-REF>.supabase.co/functions/v1`
- `CRON_SECRET` = same value as in `supabase/.env`

`.github/workflows/cron.yml` then sends a weekly summary (Sun 9am IST) and a nightly "pending" nudge (9pm IST).

---

## Notes & gotchas
- **Android only** for SMS capture (iOS can't read SMS).
- **Supabase free projects pause after ~1 week of zero activity** – daily SMS/Telegram traffic keeps it awake. If paused, click *Restore* in the dashboard.
- Gemini model names change over time; if you see `gemini error 404` in function logs (Supabase → Edge Functions → Logs), update `GEMINI_MODEL`. Without Gemini the app still works: regex parsing, buttons, and `<merchant> <amount>` entries; only free-form questions need it.
- Duplicate forwards of the same SMS text are ignored automatically.
- Credits (money received) are logged as `Income` and excluded from spend totals.
- To tweak categories edit `CATEGORIES` in `supabase/functions/_shared/config.ts` and redeploy the functions.
- Run parser tests: `cd supabase/functions/_shared && deno test parse_test.ts`
- Your SMS text is stored in your own Supabase DB; Gemini only sees an SMS when regex can't parse it, or your free-text messages to the bot.

## Project layout
```
supabase/migrations/001_init.sql      tables: expenses, merchant_rules, budgets, awaiting_input
supabase/functions/_shared/           parse, gemini, telegram, summary, config helpers
supabase/functions/sms-webhook/       receives SMS, stores, asks you on Telegram
supabase/functions/telegram-webhook/  buttons, commands, manual entry, NL queries
supabase/functions/cron/              weekly summary + pending reminder
dashboard/app.py                      Streamlit dashboard
android/MACRODROID_SETUP.md           phone setup
scripts/                              set_webhook.sh, test_sms.sh
```
