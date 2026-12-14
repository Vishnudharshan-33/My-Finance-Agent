#!/usr/bin/env bash
# Simulates the phone forwarding a bank SMS.
# Usage: bash scripts/test_sms.sh <supabase-project-ref> "Rs 450 debited at SWIGGY via UPI"
set -euo pipefail
REF="${1:?project ref}"; SMS="${2:-Rs 450 debited at SWIGGY via UPI}"
set -a; source "$(dirname "$0")/../supabase/.env"; set +a
curl -i -X POST "https://${REF}.supabase.co/functions/v1/sms-webhook?sender=TEST" \
  -H "x-webhook-secret: ${SMS_WEBHOOK_SECRET}" \
  -H "Content-Type: text/plain" \
  --data-raw "$SMS"
