#!/usr/bin/env bash
# Usage: bash scripts/set_webhook.sh <supabase-project-ref>
set -euo pipefail
REF="${1:?usage: set_webhook.sh <supabase-project-ref>}"
set -a; source "$(dirname "$0")/../supabase/.env"; set +a

API="https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}"
curl -s "$API/setWebhook" \
  -d "url=https://${REF}.supabase.co/functions/v1/telegram-webhook" \
  -d "secret_token=${TELEGRAM_WEBHOOK_SECRET}" \
  -d 'allowed_updates=["message","callback_query"]'
echo
curl -s "$API/setMyCommands" -H 'Content-Type: application/json' -d '{"commands":[
 {"command":"today","description":"Today'"'"'s spending"},
 {"command":"week","description":"Last 7 days"},
 {"command":"month","description":"This month"},
 {"command":"pending","description":"Tag uncategorized spends"},
 {"command":"budgets","description":"Budget status"},
 {"command":"help","description":"How to use"}]}'
echo
