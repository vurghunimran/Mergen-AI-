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

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

function normalizeQuestion(question: any, idx: number) {
  const supportedTypes = new Set(["Text", "Choice", "Scale", "NPS"]);
  const text = (question?.text ? String(question.text) : `Question ${idx + 1}`).trim();
  const type = supportedTypes.has(question?.type) ? question.type : "Text";
  const options = Array.isArray(question?.options)
    ? question.options.map((opt: any) => String(opt).trim()).filter(Boolean).slice(0, 8)
    : [];

  return {
    text,
    type,
    options: type === "Choice" ? (options.length ? options : ["Option 1", "Option 2"]) : [],
  };
}

async function callOpenAI(params: {
  systemPrompt: string;
  userPayload: unknown;
  schemaName: string;
  schema: Record<string, unknown>;
}) {
  const apiKey = Deno.env.get("OPENAI_API_KEY");
  if (!apiKey) throw new Error("OPENAI_API_KEY is missing.");

  const model = Deno.env.get("OPENAI_MODEL") || "gpt-4o-mini";

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.25,
      messages: [
        { role: "system", content: params.systemPrompt },
        { role: "user", content: JSON.stringify(params.userPayload || {}) },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: params.schemaName,
          strict: true,
          schema: params.schema,
        },
      },
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`OpenAI error: ${response.status} ${text}`);
  }

  const payload = await response.json();
  const content = payload?.choices?.[0]?.message?.content;
  if (!content) throw new Error("OpenAI returned empty content.");
  return JSON.parse(content);
}

function parseJsonFromText(rawText: unknown) {
  const text = String(rawText || "").trim();
  if (!text) throw new Error("Model returned empty text.");

  try {
    return JSON.parse(text);
  } catch (_) {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (fenced && fenced[1]) return JSON.parse(fenced[1]);

    const firstBrace = text.indexOf("{");
    const lastBrace = text.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(text.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("Could not parse JSON from model response.");
  }
}

async function callGemini(params: {
  systemPrompt: string;
  userPayload: unknown;
  schemaName: string;
  schema: Record<string, unknown>;
}) {
  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) throw new Error("GEMINI_API_KEY is missing.");

  const model = Deno.env.get("GEMINI_MODEL") || "gemini-1.5-flash";
  const endpoint =
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const jsonInstruction = [
    "Return only valid JSON (no markdown, no comments).",
    `JSON schema name: ${params.schemaName}`,
    `Schema: ${JSON.stringify(params.schema)}`,
    `User payload: ${JSON.stringify(params.userPayload || {})}`,
  ].join("\n\n");

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [{ text: `${params.systemPrompt}\n\n${jsonInstruction}` }],
        },
      ],
      generationConfig: {
        temperature: 0.25,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Gemini error: ${response.status} ${text}`);
  }

  const payload = await response.json();
  const text = payload?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text || "").join("\n");
  return parseJsonFromText(text);
}

function resolveAIProvider() {
  const explicit = String(Deno.env.get("AI_PROVIDER") || "").toLowerCase().trim();
  if (explicit === "gemini" || explicit === "openai") return explicit;
  if (Deno.env.get("GEMINI_API_KEY")) return "gemini";
  return "openai";
}

async function callAIModel(params: {
  systemPrompt: string;
  userPayload: unknown;
  schemaName: string;
  schema: Record<string, unknown>;
}) {
  const provider = resolveAIProvider();
  const result = provider === "gemini" ? await callGemini(params) : await callOpenAI(params);
  return { provider, result };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "");
    const payload = body?.payload || {};

    if (action === "survey-assistant") {
      const { provider, result } = await callAIModel({
        systemPrompt:
          "You are an expert survey methodologist. Create concise, unbiased, business-focused survey questions.",
        userPayload: payload,
        schemaName: "survey_questions",
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            questions: {
              type: "array",
              minItems: 3,
              maxItems: 25,
              items: {
                type: "object",
                additionalProperties: false,
                properties: {
                  text: { type: "string" },
                  type: { type: "string", enum: ["Text", "Choice", "Scale", "NPS"] },
                  options: { type: "array", items: { type: "string" } },
                },
                required: ["text", "type", "options"],
              },
            },
          },
          required: ["questions"],
        },
      });

      return json(200, {
        questions: (result?.questions || []).map((q: any, idx: number) => normalizeQuestion(q, idx)),
        source: provider,
      });
    }

    if (action === "score-response") {
      const { provider, result } = await callAIModel({
        systemPrompt:
          "Evaluate survey response quality using relevance, depth, consistency, and timing. Return fair trust-score guidance.",
        userPayload: payload,
        schemaName: "response_quality",
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            qualityScore: { type: "integer", minimum: 0, maximum: 100 },
            relevanceScore: { type: "integer", minimum: 0, maximum: 100 },
            depthScore: { type: "integer", minimum: 0, maximum: 100 },
            consistencyScore: { type: "integer", minimum: 0, maximum: 100 },
            timeScore: { type: "integer", minimum: 0, maximum: 100 },
            recommendedTrustDelta: { type: "integer", minimum: -8, maximum: 8 },
            decision: { type: "string", enum: ["increase", "decrease", "neutral"] },
            reasoning: { type: "string" },
            improvements: { type: "array", items: { type: "string" } },
          },
          required: [
            "qualityScore",
            "relevanceScore",
            "depthScore",
            "consistencyScore",
            "timeScore",
            "recommendedTrustDelta",
            "decision",
            "reasoning",
            "improvements",
          ],
        },
      });

      return json(200, {
        ...result,
        qualityScore: clamp(Number(result?.qualityScore || 0), 0, 100),
        recommendedTrustDelta: clamp(Number(result?.recommendedTrustDelta || 0), -8, 8),
        source: provider,
      });
    }

    if (action === "generate-report") {
      const { provider, result } = await callAIModel({
        systemPrompt:
          "You are a senior market research analyst. Produce scientific, data-driven, business-oriented insights.",
        userPayload: payload,
        schemaName: "insight_report",
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            title: { type: "string" },
            executiveSummary: { type: "string" },
            methodology: { type: "string" },
            keyFindings: { type: "array", minItems: 3, items: { type: "string" } },
            businessImplications: { type: "array", minItems: 2, items: { type: "string" } },
            recommendedActions: { type: "array", minItems: 3, items: { type: "string" } },
            riskFlags: { type: "array", minItems: 1, items: { type: "string" } },
            nextResearch: { type: "string" },
            confidence: { type: "integer", minimum: 0, maximum: 100 },
            metrics: {
              type: "object",
              additionalProperties: false,
              properties: {
                targetRespondents: { type: "integer", minimum: 0 },
                completedRespondents: { type: "integer", minimum: 0 },
                completionRate: { type: "integer", minimum: 0, maximum: 100 },
                averageQualityScore: { type: "integer", minimum: 0, maximum: 100 },
              },
              required: [
                "targetRespondents",
                "completedRespondents",
                "completionRate",
                "averageQualityScore",
              ],
            },
          },
          required: [
            "title",
            "executiveSummary",
            "methodology",
            "keyFindings",
            "businessImplications",
            "recommendedActions",
            "riskFlags",
            "nextResearch",
            "confidence",
            "metrics",
          ],
        },
      });

      return json(200, { ...result, source: provider });
    }

    return json(400, { error: "Unsupported action." });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    return json(500, { error: message });
  }
});
