# How to Connect Mergen to Supabase

To make your application real (storing data in the cloud instead of your browser), we will use **Supabase**.

## Phase 1: Setup Supabase
1.  Go to [Supabase.com](https://supabase.com) and "Start your project".
2.  Create a new project (Name: `Mergen`, Password: *secure_password*, Region: *closest to you*).
3.  Wait for the database to setup (approx 1-2 mins).

## Phase 2: Database Structure
1.  In your Supabase Dashboard, go to the **SQL Editor** (icon on the left).
2.  Click **New Query**.
3.  Copy and Paste the content from the file `supabase_schema.sql` (I have created this file for you in your project folder).
4.  Click **Run**.
    *   This creates the `surveys` table, `profiles` table, and sets up security policies.

## Phase 3: Get API Keys
1.  Go to **Project Settings** (Cog icon) > **API**.
2.  Find the `Project URL` and `anon` / `public` Key.
3.  You will need these two strings to connect your code.

## Phase 4: Update Code
1. Open `js/supabase-config.js`.
2. Replace:
   - `YOUR_SUPABASE_PROJECT_URL`
   - `YOUR_SUPABASE_ANON_KEY`
3. Reload the website.

You can also set keys from the browser console:
```js
localStorage.setItem('mergen_supabase_url', 'https://YOUR_PROJECT.supabase.co');
localStorage.setItem('mergen_supabase_anon_key', 'YOUR_ANON_KEY');
location.reload();
```

## Auth Behavior (One Account Per Person)
- Mergen now uses Supabase Auth email/password for both Client and Community login/signup pages.
- Supabase enforces unique emails, so one email = one account.
- If a user tries to sign up again with the same email, they are asked to log in instead.

*Note: Since we are deploying a static site to Cloudflare, these keys will be visible to users. The "Row Level Security" (RLS) policies we set up in Phase 2 prevent users from editing each other's data.*
