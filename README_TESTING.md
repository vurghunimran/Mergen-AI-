# Mergen End-to-End Test Guide

## Prereqs
1. Apply `supabase_schema.sql` in Supabase SQL Editor.
2. Ensure `js/supabase-config.js` has your Supabase URL + anon key.
3. Start the local server (`node simple_server.js`) or serve via your hosting.

## Client Flow
1. Sign up at `client-auth.html`.
2. Create a survey at `create-survey.html`.
3. Add questions, then publish.
4. Confirm it appears in `client-projects.html` and `client-dashboard.html`.
5. Visit `client-analytics.html` to verify empty state before responses.

## Community Flow
1. Sign up at `community-auth.html` and complete profile info.
2. Open `community-dashboard.html` and verify assigned surveys appear.
3. Take a survey via `take-survey.html?id=<survey_id>`.
4. Confirm credits awarded and survey moves to `community-my-surveys.html`.
5. Check `community-earnings.html` for credit transactions.
6. Go to `community-rewards.html` and redeem a reward.

## Withdraw Rule
- When credit balance reaches 500+, the Withdraw 10 AZN reward becomes available.
- Redeeming it deducts 500 credits and creates a redemption request.

## Notes
- Analytics charts stay empty until at least one response exists.
- Credits are awarded server-side via RPC after submission.
