import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, payload: unknown) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getDodoBaseUrl() {
  const explicit = Deno.env.get("DODO_BASE_URL");
  if (explicit) return String(explicit).replace(/\/$/, "");
  const mode = String(Deno.env.get("DODO_ENV") || "test_mode").toLowerCase();
  return mode === "live_mode"
    ? "https://live.dodopayments.com"
    : "https://test.dodopayments.com";
}

function getAppBaseUrl(req: Request) {
  const env = Deno.env.get("APP_BASE_URL");
  if (env) return String(env).replace(/\/$/, "");
  const origin = req.headers.get("origin") || "";
  if (origin.startsWith("http")) return origin.replace(/\/$/, "");
  return "http://localhost:8085";
}

function isPaidStatus(rawStatus: unknown) {
  const status = String(rawStatus || "").toLowerCase();
  return ["succeeded", "paid", "completed", "success"].includes(status);
}

async function dodoCreateCheckoutSession(req: Request, input: any) {
  const apiKey = Deno.env.get("DODO_PAYMENTS_API_KEY") || "";
  const productId = Deno.env.get("DODO_SURVEY_PRODUCT_ID") || "";
  const baseUrl = getDodoBaseUrl();
  if (!apiKey || !productId) {
    throw new Error("Missing DODO_PAYMENTS_API_KEY or DODO_SURVEY_PRODUCT_ID");
  }

  const appBaseUrl = getAppBaseUrl(req);
  const returnUrl = `${appBaseUrl}/create-survey.html?payment_provider=dodo`;
  const quantity = Math.max(1, Number(input?.quantity || 1));
  const amount = Number(input?.amount);
  const customerEmail = String(input?.customer_email || "").trim();

  const productCart: any[] = [{ product_id: productId, quantity }];
  if (Number.isFinite(amount) && amount > 0) {
    productCart[0].amount = Math.round(amount);
  }

  const payload: any = {
    product_cart: productCart,
    return_url: returnUrl,
    metadata: {
      source: "mergen-web",
      survey_title: String(input?.survey_title || "Survey Launch"),
    },
  };

  if (customerEmail) payload.customer = { email: customerEmail };

  const response = await fetch(`${baseUrl}/checkouts`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
  });

  const text = await response.text();
  let parsed: any = {};
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = {};
  }

  if (!response.ok) {
    const message = parsed?.message || parsed?.error || text || `Dodo create checkout failed (${response.status})`;
    throw new Error(message);
  }

  return parsed;
}

async function dodoGetCheckoutSession(input: any) {
  const apiKey = Deno.env.get("DODO_PAYMENTS_API_KEY") || "";
  const sessionId = String(input?.session_id || "").trim();
  const baseUrl = getDodoBaseUrl();

  if (!apiKey || !sessionId) {
    throw new Error("Missing DODO_PAYMENTS_API_KEY or session_id");
  }

  const response = await fetch(`${baseUrl}/checkouts/${encodeURIComponent(sessionId)}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });

  const text = await response.text();
  let parsed: any = {};
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = {};
  }

  if (!response.ok) {
    const message = parsed?.message || parsed?.error || text || `Dodo checkout lookup failed (${response.status})`;
    throw new Error(message);
  }

  return parsed;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "");
    const payload = body?.payload || {};

    if (action === "create-session") {
      const session = await dodoCreateCheckoutSession(req, payload);
      return json(200, {
        checkout_url: session.checkout_url || "",
        session_id: session.session_id || session.id || "",
      });
    }

    if (action === "verify") {
      const session = await dodoGetCheckoutSession(payload);
      const paymentStatus = session.payment_status || session.status || "unknown";
      return json(200, {
        paid: isPaidStatus(paymentStatus),
        payment_status: paymentStatus,
        session,
      });
    }

    return json(400, { error: "Unsupported action" });
  } catch (error) {
    return json(500, { error: error instanceof Error ? error.message : "Unhandled error" });
  }
});
