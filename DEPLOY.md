# Deploying Mergen (HTML/CSS/JS Version)

The project has been converted to pure HTML, CSS, and JavaScript. No build process, npm, or complex setup is required.

## Local Development
Simply open `index.html` in your browser.
For the best experience (navigation, etc.), usage of a simple local server is recommended but not strictly required.
Example (if you have python): `python3 -m http.server`

## AI Features (OpenAI / ChatGPT)
The AI boxes in the product (question generation, response scoring, and report generation) are now wired through backend calls.

You can run AI in 2 ways:

1. Local API server (`simple_server.js`)
2. Supabase Edge Function (`supabase/functions/ai-assistant/index.ts`) - recommended for hosted deployments

### Option A: Local API server
Set env vars and run. For Gemini:

```bash
AI_PROVIDER=gemini GEMINI_API_KEY=your_key_here GEMINI_MODEL=gemini-1.5-flash node simple_server.js
```

For OpenAI (optional alternative):

```bash
AI_PROVIDER=openai OPENAI_API_KEY=your_key_here OPENAI_MODEL=gpt-4o-mini node simple_server.js
```

If model credentials are missing, local fallback logic is used.

### Option B: Supabase Edge Function (recommended)
Deploy function:

```bash
supabase functions deploy ai-assistant
```

Set secrets:

```bash
supabase secrets set AI_PROVIDER=gemini
supabase secrets set GEMINI_API_KEY=your_key_here
supabase secrets set GEMINI_MODEL=gemini-1.5-flash
```

If you want OpenAI instead, set:

```bash
supabase secrets set AI_PROVIDER=openai
supabase secrets set OPENAI_API_KEY=your_key_here
supabase secrets set OPENAI_MODEL=gpt-4o-mini
```

The frontend automatically calls Supabase Edge first when Supabase is configured, then falls back to local `/api/*` routes if needed.

## Email Integration (Survey Assignment Emails)

This project now includes a queue-based sender for fair, throttled survey emails:

- Queue table: `public.survey_email_queue`
- Assignment + queueing: `public.publish_survey(...)`
- Worker function: `supabase/functions/survey-email/index.ts`

### 1) Deploy the email worker

```bash
supabase functions deploy survey-email
```

### 2) Set required secrets

```bash
supabase secrets set RESEND_API_KEY=your_resend_api_key
supabase secrets set EMAIL_FROM=\"Mergen AI <noreply@yourdomain.com>\"
supabase secrets set DASHBOARD_BASE_URL=\"https://your-domain.com\"
supabase secrets set EMAIL_DISPATCH_SECRET=\"your_random_secret\"
```

### 3) Trigger the worker

Manual trigger (recommended for testing first):

```bash
curl -X POST "https://YOUR_PROJECT_REF.supabase.co/functions/v1/survey-email" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_SUPABASE_SERVICE_ROLE_KEY" \
  -H "x-email-dispatch-secret: your_random_secret" \
  -d '{"batch_size":25}'
```

For production, run this from a server-side scheduler every 1-2 minutes.

## Personalize Supabase Confirmation Emails

Yes, you can personalize confirmation emails in Supabase:

1. Go to Supabase Dashboard -> `Authentication` -> `Email Templates`.
2. Edit `Confirm signup` template.
3. Use template variables like `{{ .Email }}` and `{{ .ConfirmationURL }}`.
4. Add your MERGEN branding, greeting, and support links.

## Deployment
You can deploy this to any static hosting provider (Cloudflare Pages, Vercel, Netlify, GitHub Pages).

### Cloudflare Pages / Generic Static Host
1. Upload the project folder.
2. Build command: **Leave empty / None**
3. Output directory: **Root** (or leave empty)

That's it!
