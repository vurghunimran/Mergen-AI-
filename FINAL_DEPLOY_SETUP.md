# Mergen Final Deploy Setup (Cloudflare Pages + Supabase)

This is the final deployment format for this project.

## Architecture (Production)
- Cloudflare Pages: static frontend (`index.html`, `css/`, `js/`, `images/`)
- Supabase Edge Functions: AI, email, Dodo payment
- Supabase Database/Auth: users, surveys, assignments, queue
- Resend: transactional email sending (requires verified sender domain)

## Public values (safe in frontend)
These are already included in `js/supabase-config.js` and can remain public:
- Supabase URL
- Supabase anon key

## Secret values (DO NOT put into Cloudflare frontend files)
Store these in Supabase Edge Function secrets:
- `GEMINI_API_KEY` (or `OPENAI_API_KEY`)
- `AI_PROVIDER` (`gemini` or `openai`)
- `DODO_PAYMENTS_API_KEY`
- `DODO_ENV` (`test_mode` or `live_mode`)
- `DODO_SURVEY_PRODUCT_ID`
- `APP_BASE_URL` (your Cloudflare Pages URL or custom domain)
- `RESEND_API_KEY`
- `EMAIL_FROM` (must be on a verified Resend domain)
- `EMAIL_DISPATCH_SECRET`
- `SUPABASE_SERVICE_ROLE_KEY` (for `survey-email` if used by that function)

## Supabase Functions required
Deploy these functions:
- `ai-assistant`
- `survey-email`
- `dodo-payment` (added for Cloudflare-compatible payment flow)

## Supabase deploy commands (example)
```bash
npx supabase functions deploy ai-assistant --project-ref pjaxxjeplsfvbcuwvuyr
npx supabase functions deploy survey-email --project-ref pjaxxjeplsfvbcuwvuyr
npx supabase functions deploy dodo-payment --project-ref pjaxxjeplsfvbcuwvuyr
```

## Supabase secrets commands (set/update)
```bash
npx supabase secrets set AI_PROVIDER="gemini" --project-ref pjaxxjeplsfvbcuwvuyr
npx supabase secrets set GEMINI_API_KEY="<YOUR_GEMINI_KEY>" --project-ref pjaxxjeplsfvbcuwvuyr
npx supabase secrets set DODO_PAYMENTS_API_KEY="<YOUR_DODO_SECRET_KEY>" --project-ref pjaxxjeplsfvbcuwvuyr
npx supabase secrets set DODO_ENV="test_mode" --project-ref pjaxxjeplsfvbcuwvuyr
npx supabase secrets set DODO_SURVEY_PRODUCT_ID="pdt_0NYpuXiUNQjvjpc9rBgYk" --project-ref pjaxxjeplsfvbcuwvuyr
npx supabase secrets set APP_BASE_URL="https://<your-cloudflare-pages-domain>" --project-ref pjaxxjeplsfvbcuwvuyr
npx supabase secrets set RESEND_API_KEY="<YOUR_RESEND_KEY>" --project-ref pjaxxjeplsfvbcuwvuyr
npx supabase secrets set EMAIL_FROM="Mergen AI <noreply@<your-verified-domain>>" --project-ref pjaxxjeplsfvbcuwvuyr
npx supabase secrets set EMAIL_DISPATCH_SECRET="vurgun_1903" --project-ref pjaxxjeplsfvbcuwvuyr
```

## Cloudflare Pages upload
Upload this folder to Cloudflare Pages after deploying functions.

## Important behavior change in this final bundle
- `js/create-survey.js` now uses:
  - local `simple_server.js` routes only on `localhost` / `127.0.0.1`
  - Supabase Edge Function `dodo-payment` on Cloudflare deployment

## Email domain verification
Resend requires valid DNS records before sending to real users:
- DKIM (CNAME, DNS-only in Cloudflare)
- SPF (TXT, single SPF record for hostname)

## Security note
Do not put service-role keys, Dodo secret keys, or Resend keys into frontend files uploaded to Cloudflare Pages.
