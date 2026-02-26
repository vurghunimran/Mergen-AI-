#!/bin/bash
# Navigate to project root
cd "$(dirname "$0")/../../.."

# Login to Supabase (interactive)
npx -y supabase login

# Link the project
npx -y supabase link --project-ref pjaxxjeplsfvbcuwvuyr

# Deploy the function
npx -y supabase functions deploy ai-assistant

# Set secrets
npx -y supabase secrets set OPENAI_API_KEY=<YOUR_OPENAI_API_KEY>
npx -y supabase secrets set OPENAI_MODEL=gpt-4o-mini
