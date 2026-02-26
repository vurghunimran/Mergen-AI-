Mergen Cloudflare Wrap-up Bundle (Cleaned - 2026-02-26)

This bundle was cleaned from a larger folder containing duplicate copies, nested project folders,
screenshots, archives, and design source exports.

Kept in this bundle:
- Current frontend pages (HTML/CSS/JS/images/video)
- Latest landing page visual/content updates
- Latest create-survey payment UI simplification
- Dodo payment client flow + local backend endpoints (simple_server.js)
- Supabase Edge Functions (ai-assistant, survey-email, dodo-payment)
- Supabase SQL schema and deployment docs

Removed from the source folder when building this clean bundle:
- Duplicate nested project copies (e.g. multiple Mergen folders/build folders)
- Old zip archives and export bundles
- Screenshots and design-only image exports not required for runtime
- Legacy mockup/stitch folders not required by the running app

Important deployment notes:
- Cloudflare Pages hosts only the static frontend.
- `simple_server.js` does not run on Cloudflare Pages.
- Supabase Edge Functions are deployed separately through Supabase.
- For production payment flow on Cloudflare, deploy `supabase/functions/dodo-payment` (included) or migrate to Cloudflare Functions/Workers.
