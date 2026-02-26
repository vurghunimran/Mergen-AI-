const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 8085; // Using a unique port to avoid conflicts
const MIME_TYPES = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime'
};

function sendJson(res, status, payload) {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(payload));
}

function parseBody(req) {
    return new Promise((resolve, reject) => {
        let data = '';
        req.on('data', (chunk) => {
            data += chunk;
            if (data.length > 1_000_000) {
                reject(new Error('Request body too large'));
            }
        });
        req.on('end', () => {
            if (!data) return resolve({});
            try {
                resolve(JSON.parse(data));
            } catch (error) {
                reject(new Error('Invalid JSON body'));
            }
        });
        req.on('error', reject);
    });
}

function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
}

function normalizeQuestion(question, idx) {
    const supportedTypes = new Set(['Text', 'Choice', 'Scale', 'NPS']);
    const text = (question && question.text ? String(question.text) : `Question ${idx + 1}`).trim();
    const type = supportedTypes.has(question && question.type) ? question.type : 'Text';
    const options = Array.isArray(question && question.options)
        ? question.options.map((opt) => String(opt).trim()).filter(Boolean).slice(0, 8)
        : [];

    return {
        text,
        type,
        options: type === 'Choice' ? (options.length ? options : ['Option 1', 'Option 2']) : []
    };
}

function getMockQuestions({ goal = '', numQuestions = 10, existingQuestions = [] }) {
    const cleanedGoal = String(goal).trim().toLowerCase();
    const subject = cleanedGoal.split(/\s+/).find((word) => word.length > 4) || 'this category';
    const base = [
        { text: `How often do you use ${subject}?`, type: 'Choice', options: ['Daily', 'Weekly', 'Monthly', 'Rarely'] },
        { text: `What is your primary motivation for using ${subject}?`, type: 'Text', options: [] },
        { text: `How satisfied are you with your current ${subject} experience?`, type: 'NPS', options: [] },
        { text: `Which factor matters most when choosing ${subject}?`, type: 'Choice', options: ['Price', 'Quality', 'Speed', 'Trust'] },
        { text: `What would make you switch to a new ${subject} solution?`, type: 'Text', options: [] }
    ];

    const seed = Array.isArray(existingQuestions) && existingQuestions.length > 0 ? existingQuestions : base;
    const output = [];
    for (let i = 0; i < clamp(Number(numQuestions) || 10, 3, 25); i++) {
        const template = seed[i % seed.length];
        output.push(normalizeQuestion(template, i));
    }
    return output;
}

function computeMockQuality({ survey = {}, answers = {}, durationSeconds = 0 }) {
    const questions = Array.isArray(survey.questions) ? survey.questions : [];
    const answerKeys = Object.keys(answers || {});
    const totalQuestions = questions.length || answerKeys.length || 1;
    const answered = answerKeys.filter((key) => {
        const value = answers[key];
        if (value === null || value === undefined) return false;
        return String(value).trim().length > 0;
    }).length;

    const completionScore = (answered / totalQuestions) * 100;
    const textAnswerLengths = answerKeys.map((key) => String(answers[key]).trim().length);
    const avgTextLen = textAnswerLengths.length
        ? textAnswerLengths.reduce((sum, length) => sum + length, 0) / textAnswerLengths.length
        : 0;

    const depthScore = clamp((avgTextLen / 100) * 100, 20, 95);
    const expectedMin = totalQuestions * 7;
    const expectedMax = totalQuestions * 70;
    const boundedDuration = clamp(Number(durationSeconds) || 0, 0, expectedMax * 2);
    let timeScore = 72;
    if (boundedDuration < expectedMin) timeScore = 35;
    else if (boundedDuration > expectedMax) timeScore = 60;
    else timeScore = 88;

    const relevanceScore = clamp(0.55 * completionScore + 0.45 * depthScore, 25, 96);
    const consistencyScore = clamp(0.7 * completionScore + 0.3 * timeScore, 20, 95);
    const qualityScore = Math.round(clamp(
        0.45 * relevanceScore + 0.25 * depthScore + 0.15 * consistencyScore + 0.15 * timeScore,
        15,
        99
    ));
    const trustDelta = clamp(Math.round((qualityScore - 60) / 10), -5, 5);

    return {
        qualityScore,
        relevanceScore: Math.round(relevanceScore),
        depthScore: Math.round(depthScore),
        consistencyScore: Math.round(consistencyScore),
        timeScore: Math.round(timeScore),
        recommendedTrustDelta: trustDelta,
        decision: trustDelta > 0 ? 'increase' : (trustDelta < 0 ? 'decrease' : 'neutral'),
        reasoning: qualityScore >= 70
            ? 'Response quality is strong and aligned with the survey scope.'
            : 'Response quality is below target due to missing depth or low completion.',
        improvements: [
            'Add concrete examples in open-text answers.',
            'Avoid skipping questions unless not applicable.',
            'Keep completion pace steady and thoughtful.'
        ]
    };
}

function buildMockReport({ survey = {}, responses = [] }) {
    const questions = Array.isArray(survey.questions) ? survey.questions : [];
    const target = Number(survey.respondents) || responses.length || 1;
    const completed = responses.length;
    const completionRate = Math.round((completed / target) * 100);
    const avgQuality = responses.length
        ? Math.round(responses.reduce((sum, item) => sum + (item.aiEvaluation?.qualityScore || 65), 0) / responses.length)
        : 0;
    const avgTrustDelta = responses.length
        ? Number((responses.reduce((sum, item) => sum + (item.aiEvaluation?.recommendedTrustDelta || 0), 0) / responses.length).toFixed(2))
        : 0;

    return {
        title: `${survey.title || 'Survey'} - AI Insights Report`,
        executiveSummary: `The study captured ${completed} responses across ${questions.length || 0} questions. Data quality is ${avgQuality >= 70 ? 'high' : 'mixed'}, with a ${completionRate}% completion rate versus target.`,
        methodology: `Responses were evaluated with AI on relevance, depth, consistency, and completion timing. Final metrics are normalized to a 0-100 quality scale.`,
        keyFindings: [
            `Completion rate reached ${completionRate}% of the target sample.`,
            `Average response quality score is ${avgQuality}/100.`,
            `Average trust movement per participant is ${avgTrustDelta}.`
        ],
        businessImplications: [
            'Higher-quality segments can be prioritized for future premium studies.',
            'Questions with low completion should be simplified to reduce survey fatigue.'
        ],
        recommendedActions: [
            'Run a follow-up wave focused on the top two strongest response segments.',
            'A/B test alternative phrasing for low-performing questions.',
            'Introduce adaptive question routing for respondents with low engagement.'
        ],
        riskFlags: [
            completionRate < 35 ? 'Sample size is still limited; conclusions should be directional.' : 'No critical statistical risk detected.',
            avgQuality < 60 ? 'Response quality indicates possible superficial participation.' : 'Response quality supports decision-grade insights.'
        ],
        nextResearch: 'Validate the findings with a segment-specific survey and compare lift against this baseline.',
        confidence: clamp(Math.round((completionRate * 0.45) + (avgQuality * 0.55)), 20, 96),
        metrics: {
            targetRespondents: target,
            completedRespondents: completed,
            completionRate,
            averageQualityScore: avgQuality
        }
    };
}

function parseJsonFromText(rawText) {
    const text = String(rawText || '').trim();
    if (!text) throw new Error('Model returned empty text.');

    try {
        return JSON.parse(text);
    } catch (_) {
        // Some models wrap JSON in markdown fences.
        const fenced = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
        if (fenced && fenced[1]) return JSON.parse(fenced[1]);

        // Fallback: parse first JSON object-like block.
        const firstBrace = text.indexOf('{');
        const lastBrace = text.lastIndexOf('}');
        if (firstBrace >= 0 && lastBrace > firstBrace) {
            return JSON.parse(text.slice(firstBrace, lastBrace + 1));
        }
        throw new Error('Could not parse JSON from model response.');
    }
}

function resolveAIProvider() {
    const explicit = String(process.env.AI_PROVIDER || '').toLowerCase().trim();
    if (explicit === 'gemini' || explicit === 'openai') return explicit;

    // Default priority: Gemini first, then OpenAI.
    if (process.env.GEMINI_API_KEY) return 'gemini';
    return 'openai';
}

async function callOpenAI({ systemPrompt, userPayload, schemaName, schema }) {
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) throw new Error('Missing OPENAI_API_KEY');

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
            model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
            temperature: 0.25,
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: JSON.stringify(userPayload) }
            ],
            response_format: {
                type: 'json_schema',
                json_schema: {
                    name: schemaName,
                    strict: true,
                    schema
                }
            }
        })
    });

    if (!response.ok) {
        const text = await response.text();
        throw new Error(`OpenAI request failed: ${response.status} ${text}`);
    }

    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content;
    if (!content) throw new Error('No content returned from OpenAI');
    return JSON.parse(content);
}

async function callGemini({ systemPrompt, userPayload, schemaName, schema }) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error('Missing GEMINI_API_KEY');

    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const jsonInstruction = [
        'Return only valid JSON (no markdown, no comments).',
        `JSON schema name: ${schemaName}`,
        `Schema: ${JSON.stringify(schema)}`,
        `User payload: ${JSON.stringify(userPayload)}`
    ].join('\n\n');

    const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            contents: [
                {
                    role: 'user',
                    parts: [{ text: `${systemPrompt}\n\n${jsonInstruction}` }]
                }
            ],
            generationConfig: {
                temperature: 0.25,
                responseMimeType: 'application/json'
            }
        })
    });

    if (!response.ok) {
        const text = await response.text();
        throw new Error(`Gemini request failed: ${response.status} ${text}`);
    }

    const payload = await response.json();
    const text = payload?.candidates?.[0]?.content?.parts?.map((p) => p?.text || '').join('\n');
    return parseJsonFromText(text);
}

async function callAIModel(args) {
    const provider = resolveAIProvider();
    const result = provider === 'gemini'
        ? await callGemini(args)
        : await callOpenAI(args);
    return { provider, result };
}

function getDodoBaseUrl() {
    if (process.env.DODO_BASE_URL) return String(process.env.DODO_BASE_URL).replace(/\/$/, '');
    const mode = String(process.env.DODO_ENV || 'test_mode').toLowerCase();
    return mode === 'live_mode'
        ? 'https://live.dodopayments.com'
        : 'https://test.dodopayments.com';
}

function resolveAppBaseUrl(req) {
    if (process.env.APP_BASE_URL) return String(process.env.APP_BASE_URL).replace(/\/$/, '');
    const host = req.headers.host || `localhost:${PORT}`;
    return `http://${host}`.replace(/\/$/, '');
}

function isPaidStatus(rawStatus) {
    const status = String(rawStatus || '').toLowerCase();
    return ['succeeded', 'paid', 'completed', 'success'].includes(status);
}

async function dodoCreateCheckoutSession(req, input) {
    const apiKey = process.env.DODO_PAYMENTS_API_KEY || '';
    const productId = process.env.DODO_SURVEY_PRODUCT_ID || '';
    const baseUrl = getDodoBaseUrl();
    if (!apiKey || !productId) {
        throw new Error('Missing DODO_PAYMENTS_API_KEY or DODO_SURVEY_PRODUCT_ID');
    }

    const appBaseUrl = resolveAppBaseUrl(req);
    const returnUrl = `${appBaseUrl}/create-survey.html?payment_provider=dodo`;
    const quantity = Math.max(1, Number(input.quantity || 1));
    const amount = Number(input.amount);
    const customerEmail = String(input.customer_email || '').trim();

    const productCart = [{ product_id: productId, quantity }];
    if (Number.isFinite(amount) && amount > 0) {
        productCart[0].amount = Math.round(amount);
    }

    const payload = {
        product_cart: productCart,
        return_url: returnUrl,
        metadata: {
            source: 'mergen-web',
            survey_title: String(input.survey_title || 'Survey Launch')
        }
    };

    if (customerEmail) {
        payload.customer = { email: customerEmail };
    }

    const response = await fetch(`${baseUrl}/checkouts`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload)
    });

    const body = await response.text();
    let parsed = {};
    try {
        parsed = JSON.parse(body);
    } catch (_) { }

    if (!response.ok) {
        const message = parsed?.message || parsed?.error || body || `Dodo create checkout failed (${response.status})`;
        throw new Error(message);
    }

    return parsed;
}

async function dodoGetCheckoutSession(input) {
    const apiKey = process.env.DODO_PAYMENTS_API_KEY || '';
    const baseUrl = getDodoBaseUrl();
    const sessionId = String(input.session_id || '').trim();
    if (!apiKey || !sessionId) {
        throw new Error('Missing DODO_PAYMENTS_API_KEY or session_id');
    }

    const response = await fetch(`${baseUrl}/checkouts/${encodeURIComponent(sessionId)}`, {
        method: 'GET',
        headers: {
            Authorization: `Bearer ${apiKey}`
        }
    });

    const body = await response.text();
    let parsed = {};
    try {
        parsed = JSON.parse(body);
    } catch (_) { }

    if (!response.ok) {
        const message = parsed?.message || parsed?.error || body || `Dodo checkout lookup failed (${response.status})`;
        throw new Error(message);
    }

    return parsed;
}

async function handleApi(req, res) {
    if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'Method not allowed' });
        return true;
    }

    const url = req.url.split('?')[0];
    const body = await parseBody(req);
    const input = body;

    if (url === '/api/payments/dodo/create-session') {
        try {
            const session = await dodoCreateCheckoutSession(req, input);
            sendJson(res, 200, {
                checkout_url: session.checkout_url || '',
                session_id: session.session_id || session.id || ''
            });
        } catch (error) {
            sendJson(res, 500, { error: error.message || 'Failed to create Dodo checkout session.' });
        }
        return true;
    }

    if (url === '/api/payments/dodo/verify') {
        try {
            const session = await dodoGetCheckoutSession(input);
            const paymentStatus = session.payment_status || session.status || 'unknown';
            sendJson(res, 200, {
                paid: isPaidStatus(paymentStatus),
                payment_status: paymentStatus,
                session
            });
        } catch (error) {
            sendJson(res, 500, { error: error.message || 'Failed to verify Dodo checkout session.' });
        }
        return true;
    }

    if (url === '/api/ai/survey-assistant' || url === '/api/ai/generate-questions') {
        const mockFallback = () => ({ questions: getMockQuestions(input), source: 'fallback' });
        try {
            const { provider, result } = await callAIModel({
                systemPrompt: 'You are an expert survey methodologist. Create concise, unbiased, business-focused survey questions.',
                userPayload: input,
                schemaName: 'survey_questions',
                schema: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                        questions: {
                            type: 'array',
                            minItems: 3,
                            maxItems: 25,
                            items: {
                                type: 'object',
                                additionalProperties: false,
                                properties: {
                                    text: { type: 'string' },
                                    type: { type: 'string', enum: ['Text', 'Choice', 'Scale', 'NPS'] },
                                    options: { type: 'array', items: { type: 'string' } }
                                },
                                required: ['text', 'type', 'options']
                            }
                        }
                    },
                    required: ['questions']
                }
            });

            sendJson(res, 200, {
                questions: result.questions.map((q, idx) => normalizeQuestion(q, idx)),
                source: provider,
                transport: 'live'
            });
        } catch (error) {
            console.error('AI survey assistant fallback:', error.message);
            sendJson(res, 200, {
                ...mockFallback(),
                transport: 'fallback',
                warning: error.message
            });
        }
        return true;
    }

    if (url === '/api/ai/score-response') {
        const mock = { ...computeMockQuality(input), source: 'fallback' };
        try {
            const { provider, result } = await callAIModel({
                systemPrompt: 'Evaluate survey response quality using relevance, depth, consistency, and timing. Return fair trust-score guidance.',
                userPayload: input,
                schemaName: 'response_quality',
                schema: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                        qualityScore: { type: 'integer', minimum: 0, maximum: 100 },
                        relevanceScore: { type: 'integer', minimum: 0, maximum: 100 },
                        depthScore: { type: 'integer', minimum: 0, maximum: 100 },
                        consistencyScore: { type: 'integer', minimum: 0, maximum: 100 },
                        timeScore: { type: 'integer', minimum: 0, maximum: 100 },
                        recommendedTrustDelta: { type: 'integer', minimum: -8, maximum: 8 },
                        decision: { type: 'string', enum: ['increase', 'decrease', 'neutral'] },
                        reasoning: { type: 'string' },
                        improvements: { type: 'array', items: { type: 'string' } }
                    },
                    required: ['qualityScore', 'relevanceScore', 'depthScore', 'consistencyScore', 'timeScore', 'recommendedTrustDelta', 'decision', 'reasoning', 'improvements']
                }
            });

            sendJson(res, 200, {
                ...mock,
                ...result,
                qualityScore: clamp(Number(result.qualityScore) || mock.qualityScore, 0, 100),
                recommendedTrustDelta: clamp(Number(result.recommendedTrustDelta) || mock.recommendedTrustDelta, -8, 8),
                source: provider
            });
        } catch (error) {
            console.error('AI quality scoring fallback:', error.message);
            sendJson(res, 200, mock);
        }
        return true;
    }

    if (url === '/api/ai/generate-report') {
        const mock = { ...buildMockReport(input), source: 'fallback' };
        try {
            const { provider, result } = await callAIModel({
                systemPrompt: 'You are a senior market research analyst. Produce scientific, data-driven, business-oriented insights.',
                userPayload: input,
                schemaName: 'insight_report',
                schema: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                        title: { type: 'string' },
                        executiveSummary: { type: 'string' },
                        methodology: { type: 'string' },
                        keyFindings: { type: 'array', minItems: 3, items: { type: 'string' } },
                        businessImplications: { type: 'array', minItems: 2, items: { type: 'string' } },
                        recommendedActions: { type: 'array', minItems: 3, items: { type: 'string' } },
                        riskFlags: { type: 'array', minItems: 1, items: { type: 'string' } },
                        nextResearch: { type: 'string' },
                        confidence: { type: 'integer', minimum: 0, maximum: 100 },
                        metrics: {
                            type: 'object',
                            additionalProperties: false,
                            properties: {
                                targetRespondents: { type: 'integer', minimum: 0 },
                                completedRespondents: { type: 'integer', minimum: 0 },
                                completionRate: { type: 'integer', minimum: 0, maximum: 100 },
                                averageQualityScore: { type: 'integer', minimum: 0, maximum: 100 }
                            },
                            required: ['targetRespondents', 'completedRespondents', 'completionRate', 'averageQualityScore']
                        }
                    },
                    required: ['title', 'executiveSummary', 'methodology', 'keyFindings', 'businessImplications', 'recommendedActions', 'riskFlags', 'nextResearch', 'confidence', 'metrics']
                }
            });
            sendJson(res, 200, { ...result, source: provider });
        } catch (error) {
            console.error('AI report fallback:', error.message);
            sendJson(res, 200, mock);
        }
        return true;
    }

    sendJson(res, 404, { error: 'API endpoint not found' });
    return true;
}

const server = http.createServer((req, res) => {
    console.log(`${req.method} ${req.url}`);

    if (req.url.startsWith('/api/')) {
        handleApi(req, res).catch((error) => {
            console.error('API error:', error.message);
            sendJson(res, 500, { error: 'Internal API error' });
        });
        return;
    }

    // Handle URL (remove query strings, default to index.html)
    let filePath = '.' + req.url.split('?')[0];
    if (filePath === './') {
        filePath = './index.html';
    }

    const extname = String(path.extname(filePath)).toLowerCase();
    const contentType = MIME_TYPES[extname] || 'application/octet-stream';

    fs.readFile(filePath, (error, content) => {
        if (error) {
            if (error.code == 'ENOENT') {
                // Page not found
                fs.readFile('./404.html', (error, content) => {
                    if (error) {
                        res.writeHead(404);
                        res.end('Error 404: Resource not found, and no 404 page exists.');
                    } else {
                        res.writeHead(404, { 'Content-Type': 'text/html' });
                        res.end(content, 'utf-8');
                    }
                });
            } else {
                // Server error
                res.writeHead(500);
                res.end('Sorry, check with the site admin for error: ' + error.code + ' ..\n');
            }
        } else {
            // Success
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(content, 'utf-8');
        }
    });
});

server.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}/`);
    console.log('Press Ctrl+C to stop.');
});
