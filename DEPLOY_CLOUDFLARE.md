# How to Deploy Mergen to Cloudflare (Current Version)

This folder is a cleaned Cloudflare upload bundle.

## What Cloudflare Pages will host
- Static frontend only (`.html`, `css/`, `js/`, `images/`, media files)

## What Cloudflare Pages will NOT run
- `simple_server.js` (Node server)
- Supabase Edge Functions in `supabase/functions/*`

Keep those backend pieces deployed separately (Supabase or Cloudflare Workers/Pages Functions).

## Option 1: Upload Assets (Fastest)
1. Go to [Cloudflare Dashboard](https://dash.cloudflare.com/) and sign in.
2. Open **Workers & Pages** -> **Create** -> **Pages** -> **Upload assets**.
3. Choose a project name (example: `mergen-platform`).
4. Upload the contents of this folder (or upload this folder directly if the UI supports folder upload).
5. Deploy.

## Option 2: Git-based Pages Deployment
1. Push this cleaned bundle to a Git repository.
2. In Cloudflare: **Workers & Pages** -> **Create** -> **Pages** -> **Connect to Git**.
3. Select the repository.
4. Build settings:
   - **Framework preset**: `None`
   - **Build command**: leave empty
   - **Build output directory**: leave empty (deploy repository root)
5. Deploy.

## Backend Requirements (Production)
- **AI + Email**: use Supabase Edge Functions (`supabase/functions/ai-assistant`, `supabase/functions/survey-email`)
- **Payments (Dodo)**: current implementation is in `simple_server.js`
  - For Cloudflare production, migrate these endpoints to:
    - Cloudflare Workers / Pages Functions, or
    - Supabase Edge Functions

## Supabase Frontend Config
Update `/js/supabase-config.js` with your production Supabase project values before final deploy.

## Verify After Deployment
1. Open the `*.pages.dev` URL.
2. Test landing page visuals.
3. Test client auth/dashboard pages.
4. Test survey creation flow.
5. If payment is enabled, confirm the payment endpoint points to your deployed backend (not localhost).
