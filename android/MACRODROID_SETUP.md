# Android setup: forward bank SMS to your backend (free, ~3 minutes)

Uses **MacroDroid** (free plan allows 5 macros – you need 1).

1. Install **MacroDroid** from the Play Store and grant it **SMS** permission.
   If your phone is Xiaomi/Realme/Oppo/Vivo/Samsung, also set MacroDroid to
   **"Unrestricted" battery** and allow **Autostart**, otherwise Android kills it in the background.
2. **Add Macro** → name it `Expense SMS`.
3. **Trigger** → *Communication* → **SMS Received** → From: *Any number* → Content: *Any content*
   (the server ignores OTPs/promos itself, so you don't need to filter).
   Optional: set "Contains" filter to `debited` / `credited` / `spent` / `sent` if you want fewer calls.
4. **Action** → *Connectivity* → **HTTP Request**
   - Method: **POST**
   - URL: `https://<PROJECT-REF>.supabase.co/functions/v1/sms-webhook?sender={sms_number}`
     (tap the `{ }` icon to insert the **SMS number** magic text)
   - Header: `x-webhook-secret` = *your SMS_WEBHOOK_SECRET*
   - Header: `Content-Type` = `text/plain`
   - Request body: **Custom body** → tap `{ }` → insert **SMS message** (nothing else in the body)
   - Block next actions until complete: off
5. Save, and enable the macro.
6. Test: send yourself a fake SMS from another phone, e.g. `Rs 450 debited at SWIGGY via UPI`,
   or run `bash scripts/test_sms.sh <PROJECT-REF>` from your laptop.

Prefer a different app? Any "SMS forwarder" app that can POST the raw message text to a URL with a custom
header works the same way. If it only supports JSON, send `{"sms":"<message>","sender":"<number>"}`.
