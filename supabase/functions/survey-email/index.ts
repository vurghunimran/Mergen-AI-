import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-email-dispatch-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, payload: unknown) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function firstName(fullName: string | null) {
  const normalized = String(fullName || "").trim();
  if (!normalized) return "there";
  return normalized.split(/\s+/)[0] || "there";
}

async function sendViaResend(params: {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
}) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({
      from: params.from,
      to: [params.to],
      subject: params.subject,
      html: params.html,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Resend error ${response.status}: ${text}`);
  }

  return response.json().catch(() => ({}));
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const resendApiKey = Deno.env.get("RESEND_API_KEY") || "";
    const mailFrom = Deno.env.get("EMAIL_FROM") || "Mergen AI <noreply@mergenai.az>";
    const dashboardBaseUrl = Deno.env.get("DASHBOARD_BASE_URL") || "http://localhost:8085";
    const dispatchSecret = Deno.env.get("EMAIL_DISPATCH_SECRET") || "";

    if (!supabaseUrl || !serviceRoleKey) {
      return json(500, { error: "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY" });
    }
    if (!resendApiKey) {
      return json(500, { error: "Missing RESEND_API_KEY" });
    }

    if (dispatchSecret) {
      const headerSecret = req.headers.get("x-email-dispatch-secret") || "";
      if (!headerSecret || headerSecret !== dispatchSecret) {
        return json(401, { error: "Invalid dispatch secret" });
      }
    }

    const body = await req.json().catch(() => ({}));
    const requestedBatch = Number(body?.batch_size || 25);
    const batchSize = Math.max(1, Math.min(200, requestedBatch));

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: jobs, error: claimError } = await admin.rpc("claim_survey_email_jobs", {
      p_limit: batchSize,
    });

    if (claimError) {
      return json(500, { error: `claim_survey_email_jobs failed: ${claimError.message}` });
    }

    const claimed = Array.isArray(jobs) ? jobs : [];
    if (!claimed.length) {
      return json(200, { claimed: 0, sent: 0, failed: 0, message: "No pending jobs." });
    }

    let sent = 0;
    let failed = 0;

    for (const job of claimed) {
      const recipient = String(job?.to_email || "").trim();
      if (!recipient) {
        failed += 1;
        await admin
          .from("survey_email_queue")
          .update({
            status: "failed",
            attempts: Number(job?.attempts || 0) + 1,
            last_error: "Missing recipient email",
            scheduled_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
          })
          .eq("id", job.id);
        continue;
      }

      const surveyTitle = String(job?.survey_title || "New Survey");
      const surveyDescription = String(job?.survey_description || "").trim();
      const surveyId = String(job?.survey_id || "");
      const viewUrl = `${dashboardBaseUrl.replace(/\/$/, "")}/community-dashboard.html?survey_id=${encodeURIComponent(surveyId)}`;

      const html = `
        <div style="font-family: Inter, Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #0F172A;">
          <h2 style="margin-bottom: 12px;">New matched survey for you</h2>
          <p style="font-size: 16px; line-height: 1.5;">Hi ${firstName(job?.full_name || null)},</p>
          <p style="font-size: 16px; line-height: 1.5;">
            A new survey matches your profile and is now available on MERGEN AI.
          </p>
          <div style="background: #FFF3E8; border: 1px solid #FED7AA; border-radius: 12px; padding: 14px; margin: 16px 0;">
            <div style="font-weight: 700; margin-bottom: 6px;">${surveyTitle}</div>
            <div style="font-size: 14px; color: #334155;">${surveyDescription.slice(0, 280) || "Open your dashboard to review and start."}</div>
          </div>
          <a href="${viewUrl}" style="display: inline-block; background: #F97316; color: #fff; text-decoration: none; padding: 10px 16px; border-radius: 10px; font-weight: 600;">Open Dashboard</a>
          <p style="margin-top: 18px; font-size: 12px; color: #64748B;">
            You're receiving this because survey opportunities were enabled for your account.
          </p>
        </div>
      `;

      try {
        await sendViaResend({
          apiKey: resendApiKey,
          from: mailFrom,
          to: recipient,
          subject: `New Survey: ${surveyTitle}`,
          html,
        });

        sent += 1;
        await admin
          .from("survey_email_queue")
          .update({ status: "sent", sent_at: new Date().toISOString(), last_error: null })
          .eq("id", job.id);
      } catch (error) {
        failed += 1;
        const attempts = Number(job?.attempts || 0) + 1;
        const delayMinutes = Math.min(60, attempts * 5);
        await admin
          .from("survey_email_queue")
          .update({
            status: "failed",
            attempts,
            last_error: error instanceof Error ? error.message : "Unknown email error",
            scheduled_at: new Date(Date.now() + delayMinutes * 60 * 1000).toISOString(),
          })
          .eq("id", job.id);
      }
    }

    return json(200, { claimed: claimed.length, sent, failed });
  } catch (error) {
    return json(500, { error: error instanceof Error ? error.message : "Unknown error" });
  }
});
