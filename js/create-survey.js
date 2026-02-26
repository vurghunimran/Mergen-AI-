
let currentStep = 1;
const DODO_PENDING_LAUNCH_KEY = 'mergen_dodo_pending_launch';
const DEFAULT_SUPABASE_URL = 'https://pjaxxjeplsfvbcuwvuyr.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBqYXh4amVwbHNmdmJjdXd2dXlyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAxODkwOTQsImV4cCI6MjA4NTc2NTA5NH0.5axz8E62hE4N05hMqA07q-pFT6zECORlxfQhUnQgPlw';

// State management
const formData = {
    ageRange: [25, 55],
    financial: '1500 - 3000 manat',
    location: 'Baku',
    genderTarget: 'Any',
    educationTarget: 'Any',
    interests: ['Tech', 'Finance'],
    respondents: 500,
    numQuestions: 10
};

// Generated Questions Store
let generatedQuestions = [];

// Pricing Constants
const PRICING = {
    baseCostPerResp: 2.00,
    additionalQuestionCost: 0.15,
    targetingFees: {
        financial_low: 0.05,
        financial_mid: 0.10,
        financial_high: 0.20
    }
};

document.addEventListener('DOMContentLoaded', () => {
    if (!localStorage.getItem('mergen_user')) {
        // window.location.href = 'client-auth.html'; // Auth check
    }

    try {
        attachListeners();
        renderInterests();
        updateDualSliderTrack();
        const ageDisplay = document.getElementById('age-display');
        if (ageDisplay) {
            ageDisplay.innerText = `${formData.ageRange[0]} - ${formData.ageRange[1]}`;
        }
        updateCost();
        void handleDodoPaymentReturn();
    } catch (e) {
        console.error("Survey form initialization error:", e);
    }
});

function attachListeners() {
    // Note: Previous listeners for Step 1 are preserved here simplified or can be copy-pasted if needed to be exhaustive.
    // For brevity in this edit, I assume standard listeners.

    // --- Step 1 Listeners ---
    const ageMin = document.getElementById('age-slider-min');
    const ageMax = document.getElementById('age-slider-max');
    if (ageMin && ageMax) {
        const handleDualSlide = () => {
            let minVal = parseInt(ageMin.value);
            let maxVal = parseInt(ageMax.value);
            if (maxVal - minVal < 5) {
                document.activeElement === ageMin ? ageMin.value = maxVal - 5 : ageMax.value = minVal + 5;
            }
            formData.ageRange = [parseInt(ageMin.value), parseInt(ageMax.value)];
            document.getElementById('age-display').innerText = `${formData.ageRange[0]} - ${formData.ageRange[1]}${formData.ageRange[1] === 80 ? '+' : ''}`;
            updateDualSliderTrack();
            updateMatchCount();
        };
        ageMin.addEventListener('input', handleDualSlide);
        ageMax.addEventListener('input', handleDualSlide);
    }

    document.getElementById('resp-select')?.addEventListener('change', (e) => {
        formData.respondents = parseInt(e.target.value);
        document.getElementById('resp-display').innerText = formData.respondents.toLocaleString();
        updateCost();
    });

    ['financial-select', 'location-select', 'gender-select', 'education-select'].forEach(id => {
        document.getElementById(id)?.addEventListener('change', (e) => {
            if (id === 'financial-select') formData.financial = e.target.value;
            if (id === 'location-select') formData.location = e.target.value;
            if (id === 'gender-select') formData.genderTarget = e.target.value;
            if (id === 'education-select') formData.educationTarget = e.target.value;
            updateCost();
            updateMatchCount();
        });
    });

    document.getElementById('btn-dec-q')?.addEventListener('click', () => updateQuestions(-1));
    document.getElementById('btn-inc-q')?.addEventListener('click', () => updateQuestions(1));
    document.getElementById('add-interest-btn')?.addEventListener('click', handleAddInterest);

    // --- Step Actions ---
    document.getElementById('btn-generate')?.addEventListener('click', () => handleGenerate(false)); // From Step 1
    document.getElementById('btn-refine-ai')?.addEventListener('click', () => handleGenerate(true)); // From Step 3 Sidebar

    document.getElementById('btn-add-manual')?.addEventListener('click', addManualQuestion);

    // Updated Navigation Flow
    document.getElementById('btn-proceed-payment')?.addEventListener('click', () => goToStep(4));
    document.getElementById('btn-pay-launch')?.addEventListener('click', handleLaunch);
}

/* -------------------------------------------------------------------------- */
/*                                LOGIC                                       */
/* -------------------------------------------------------------------------- */

function updateDualSliderTrack() {
    const ageMin = document.getElementById('age-slider-min');
    const ageMax = document.getElementById('age-slider-max');
    const track = document.getElementById('age-track');
    if (!ageMin || !ageMax || !track) return;
    const min = parseInt(ageMin.min), max = parseInt(ageMax.max);
    const valMin = parseInt(ageMin.value), valMax = parseInt(ageMax.value);
    const range = max - min;
    const left = ((valMin - min) / range) * 100;
    const right = ((valMax - min) / range) * 100;
    track.style.background = `linear-gradient(to right, #E5E7EB ${left}%, #E05D3A ${left}%, #E05D3A ${right}%, #E5E7EB ${right}%)`;
}

function updateQuestions(delta) {
    let newVal = formData.numQuestions + delta;
    if (newVal < 5) newVal = 5; if (newVal > 25) newVal = 25;
    formData.numQuestions = newVal;
    if (document.getElementById('q-count')) document.getElementById('q-count').value = newVal;
    if (document.getElementById('q-count-summary')) document.getElementById('q-count-summary').innerText = newVal;
    updateCost();
}

function updateCost() {
    // This is the "Estimate" calculator for Step 1 & 3. 
    // We now have a more specific calculator for Step 4. 
    // We can leave this roughly as is for the "pre-calculation" visual or sync it.
    // For simplicity, we leave the basic logic here for the UI feedback in Step 1.
    let base = PRICING.baseCostPerResp;
    if (formData.numQuestions > 10) base += (formData.numQuestions - 10) * PRICING.additionalQuestionCost;
    if (formData.numQuestions < 10) { base -= (10 - formData.numQuestions) * 0.05; if (base < 1) base = 1; }

    let target = 0;
    if (formData.financial === 'Under 700 manat') target += PRICING.targetingFees.financial_low;
    if (formData.financial === '700 - 1500 manat') target += PRICING.targetingFees.financial_mid;
    if (formData.financial === '1500 - 3000 manat') target += PRICING.targetingFees.financial_mid;
    if (formData.financial === '3000 - 5000 manat') target += PRICING.targetingFees.financial_high;
    if (formData.financial === '5000 manat +') target += PRICING.targetingFees.financial_high;
    target += (formData.interests.length * 0.05);

    const totalRate = base + target;
    const totalEst = totalRate * formData.respondents;
    let discount = 0;
    if (formData.respondents >= 1000) discount = totalEst * 0.15;
    else if (formData.respondents >= 500) discount = totalEst * 0.05;

    // Update Step 1 Summary
    setSafeText('cost-base', `$${base.toFixed(2)} / resp.`);
    setSafeText('cost-target', `$${target.toFixed(2)} / resp.`);
    setSafeText('cost-discount', discount > 0 ? `-$${discount.toFixed(2)}` : '-$0.00');
    setSafeText('cost-total', `$${(totalEst - discount).toLocaleString(undefined, { minimumFractionDigits: 2 })}`);

    // Update Step 3 Summary (Canvas)
    setSafeText('canvas-q-summary', formData.numQuestions);
    setSafeText('canvas-cost-base', `$${base.toFixed(2)} / resp.`);
    setSafeText('canvas-cost-target', `$${target.toFixed(2)} / resp.`);
    setSafeText('canvas-cost-discount', discount > 0 ? `-$${discount.toFixed(2)}` : '-$0.00');
    setSafeText('canvas-total', `$${(totalEst - discount).toLocaleString(undefined, { minimumFractionDigits: 2 })}`);
}

function setSafeText(id, text) {
    const el = document.getElementById(id);
    if (el) el.innerText = text;
}

function updateMatchCount() {
    let pool = 45000;
    if (formData.location !== 'Global') pool *= 0.6;
    if (formData.genderTarget !== 'Any') pool *= 0.72;
    if (formData.educationTarget !== 'Any') pool *= 0.78;
    pool = Math.floor(pool);

    // Step 1
    const el1 = document.getElementById('match-count');
    if (el1) { el1.innerText = pool.toLocaleString(); }

    // Step 3
    const el3 = document.getElementById('canvas-match-count');
    if (el3) { el3.innerText = pool.toLocaleString(); }
}

function renderInterests() {
    const container = document.getElementById('interests-container');
    const addBtn = document.getElementById('add-interest-btn');
    if (!container || !addBtn) return;
    Array.from(container.children).forEach(child => { if (child.id !== 'add-interest-btn') container.removeChild(child); });
    formData.interests.forEach(interest => {
        const tag = document.createElement('div');
        tag.className = 'tag-pill';
        tag.innerHTML = `${interest.toUpperCase()} <span class="tag-remove" style="margin-left:8px;" data-val="${interest}">×</span>`;
        container.insertBefore(tag, addBtn);
        tag.querySelector('.tag-remove').addEventListener('click', (e) => { e.stopPropagation(); removeInterest(interest); });
    });
}
function addInterest(val) { if (!formData.interests.includes(val)) { formData.interests.push(val); renderInterests(); updateCost(); } }
function removeInterest(val) { formData.interests = formData.interests.filter(i => i !== val); renderInterests(); updateCost(); }
function handleAddInterest() { const val = prompt("Enter interest:"); if (val && val.trim()) addInterest(val.trim()); }

async function requestAI(endpoint, payload) {
    if (window.MergenAI && typeof window.MergenAI.request === 'function') {
        return window.MergenAI.request(endpoint, payload);
    }

    const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        const errorPayload = await response.json().catch(() => ({}));
        throw new Error(errorPayload.error || `AI request failed with status ${response.status}`);
    }

    return response.json();
}

function escapeHtml(value) {
    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

async function generateQuestionsWithAI(payload) {
    const data = await requestAI('/api/ai/generate-questions', payload);
    if (!Array.isArray(data.questions)) throw new Error('Invalid AI response');
    return data;
}

function normalizeCanvasQuestionType(type) {
    const raw = String(type || '').toLowerCase();
    if (raw.includes('choice') || raw.includes('single') || raw.includes('multi')) return 'Choice';
    if (raw.includes('scale') || raw.includes('rating') || raw.includes('nps')) return 'Scale';
    return 'Text';
}

/* -------------------------------------------------------------------------- */
/*                              AI / GENERATION                               */
/* -------------------------------------------------------------------------- */

function goToStep(step) {
    document.querySelectorAll('.step-content').forEach(el => el.style.display = 'none');
    document.getElementById(`step-${step}`).style.display = 'block';

    // Stepper header logic if visual stepper exists
    document.querySelectorAll('.step').forEach((el, idx) => {
        if (idx + 1 <= step) el.classList.add('active'); else el.classList.remove('active');
    });
    currentStep = step;

    if (step === 4) {
        renderPaymentSummary();
    }

    window.scrollTo(0, 0);
}

// --- NEW PRICING LOGIC ---

const COST_MATRIX = {
    // 5q, 10q, 15q | Buckets: 50, 100, 250, 500, 1000
    academic: {
        50: [60, 120, 180], 100: [100, 200, 300], 250: [200, 400, 500], 500: [300, 600, 750], 1000: [400, 800, 900]
    },
    sme: {
        50: [100, 200, 300], 100: [150, 250, 400], 250: [250, 500, 650], 500: [400, 800, 900], 1000: [650, 1300, 1600]
    },
    enterprise: {
        50: [125, 250, 500], 100: [200, 400, 500], 250: [300, 600, 750], 500: [450, 900, 1200], 1000: [750, 1500, 1900]
    }
    // Startup maps to Academic, Government maps to Enterprise/SME roughly or custom
};

function calculateDetailedPrice(typeRaw, respondents, numQuestions) {
    // 1. Normalize Type
    let type = 'sme'; // Default
    const raw = typeRaw.toLowerCase();

    if (raw.includes('student') || raw.includes('research') || raw.includes('university') || raw.includes('academic') || raw.includes('startup')) {
        type = 'academic';
    } else if (raw.includes('company') || raw.includes('corporation') || raw.includes('inc') || raw.includes('enterprise') || raw.includes('government')) {
        type = 'enterprise';
    } else {
        type = 'sme';
    }

    // 2. Determine Respondent Bucket (Snap up)
    const buckets = [50, 100, 250, 500, 1000];
    let bucket = 1000;
    let multiplier = 1;

    if (respondents <= 50) bucket = 50;
    else if (respondents <= 100) bucket = 100;
    else if (respondents <= 250) bucket = 250;
    else if (respondents <= 500) bucket = 500;
    else if (respondents <= 1000) bucket = 1000;
    else {
        // Linear extrapolation for > 1000
        bucket = 1000;
        multiplier = respondents / 1000;
    }

    // 3. Get Base Costs for 5, 10, 15 questions
    // Fallback if matrix missing specific key
    const matrix = COST_MATRIX[type][bucket] || COST_MATRIX['sme'][bucket] || [150, 250, 400];
    const cost5 = matrix[0];
    const cost10 = matrix[1];
    const cost15 = matrix[2];

    // 4. Calculate Final Cost based on Q count
    let finalCost = 0;
    const q = numQuestions;

    if (q <= 5) {
        finalCost = cost5;
    } else if (q <= 10) {
        // Interpolate 5 -> 10 or just use 10?
        // User asked "for 20 and 25 ... calculate total". 
        // Let's assume discrete steps for 5, 10, 15.
        // If 7 questions, do we charge for 10? Usually yes, blocks of 5.
        finalCost = cost10;
    } else if (q <= 15) {
        finalCost = cost15;
    } else if (q <= 20) {
        // Extrapolate: Step from 10->15
        const step = cost15 - cost10;
        finalCost = cost15 + step;
    } else {
        // 25
        const step = cost15 - cost10;
        finalCost = cost15 + (step * 2);
    }

    return finalCost * multiplier;
}

function renderPaymentSummary() {
    // LocalStorage Check
    let userType = "SME";
    const userStr = localStorage.getItem('mergen_user');
    if (userStr) {
        try {
            const u = JSON.parse(userStr);
            // If user has a specific client type stored
            if (u.type) userType = u.type;
            // Or look for metadata
        } catch (e) { }
    }

    // Check if we selected it in Client Auth via the new Select
    // The auth page saves to 'mergen_user' with { type: ... }

    const countQ = formData.numQuestions;
    const countR = formData.respondents;

    const total = calculateDetailedPrice(userType, countR, countQ);

    setSafeText('summ-client-type', userType.charAt(0).toUpperCase() + userType.slice(1));
    setSafeText('summ-q-count', countQ);
    setSafeText('summ-resp-count', countR.toLocaleString());
    setSafeText('summ-total-price', `$${total.toLocaleString(undefined, { minimumFractionDigits: 2 })}`);
}

function buildLaunchDraft() {
    const titleInput = document.getElementById('survey-title-input')?.value;
    const promptRaw = document.getElementById('ai-prompt-input')?.value || '';
    const promptShort = promptRaw.split(' ').slice(0, 5).join(' ') + '...';
    const title = titleInput || promptShort || 'New Research Survey';

    let userType = 'SME';
    const userStr = localStorage.getItem('mergen_user');
    if (userStr) {
        try {
            const parsed = JSON.parse(userStr);
            if (parsed?.type) userType = parsed.type;
        } catch (_) { }
    }

    const total = calculateDetailedPrice(userType, formData.respondents, formData.numQuestions);
    const surveyPayload = {
        title,
        description: promptRaw || 'No description provided',
        target_location_regions: [formData.location],
        target_age_min: formData.ageRange[0],
        target_age_max: formData.ageRange[1],
        target_financial_ranges: [formData.financial],
        target_genders: formData.genderTarget === 'Any' ? [] : [formData.genderTarget],
        target_education_levels: formData.educationTarget === 'Any' ? [] : [formData.educationTarget],
        target_interests: [...formData.interests],
        respondent_limit: formData.respondents,
        reward_credit_min: 20,
        reward_credit_max: 60
    };
    const questions = (generatedQuestions || []).map((q) => ({
        text: q.text,
        type: normalizeQuestionType(q.type),
        options: q.options || null
    }));

    return { title, total, surveyPayload, questions };
}

function savePendingLaunch(payload) {
    localStorage.setItem(DODO_PENDING_LAUNCH_KEY, JSON.stringify(payload));
}

function loadPendingLaunch() {
    const raw = localStorage.getItem(DODO_PENDING_LAUNCH_KEY);
    if (!raw) return null;
    try {
        return JSON.parse(raw);
    } catch (_) {
        return null;
    }
}

function clearPendingLaunch() {
    localStorage.removeItem(DODO_PENDING_LAUNCH_KEY);
}


function getSupabaseRuntimeConfig() {
    const storedSupabaseUrl = localStorage.getItem('mergen_supabase_url') || '';
    const storedSupabaseAnonKey = localStorage.getItem('mergen_supabase_anon_key') || '';
    const validStoredUrl = storedSupabaseUrl.startsWith('https://') && storedSupabaseUrl.includes('.supabase.co');
    return {
        supabaseUrl: validStoredUrl ? storedSupabaseUrl.replace(/\/$/, '') : DEFAULT_SUPABASE_URL,
        anonKey: storedSupabaseAnonKey || DEFAULT_SUPABASE_ANON_KEY
    };
}

async function callDodoPaymentApi(action, payload) {
    const isLocalHost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
    if (isLocalHost) {
        const route = action === 'create-session'
            ? '/api/payments/dodo/create-session'
            : '/api/payments/dodo/verify';
        const localResponse = await fetch(route, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload || {})
        });
        const localBody = await localResponse.json().catch(() => ({}));
        if (!localResponse.ok) throw new Error(localBody.error || `Local Dodo API failed (${localResponse.status})`);
        return localBody;
    }

    const { supabaseUrl, anonKey } = getSupabaseRuntimeConfig();
    const accessToken = localStorage.getItem('mergen_access_token') || anonKey;
    const response = await fetch(`${supabaseUrl}/functions/v1/dodo-payment`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'apikey': anonKey,
            'Authorization': `Bearer ${accessToken}`
        },
        body: JSON.stringify({
            action,
            payload: payload || {}
        })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(body.error || `Supabase Dodo function failed (${response.status})`);
    }
    return body;
}

function setLaunchButtonState(isLoading, text = 'Process Payment & Launch 🚀') {
    const btn = document.getElementById('btn-pay-launch');
    if (!btn) return;
    if (isLoading) {
        btn.originalText = btn.innerText;
        btn.innerText = text;
        btn.disabled = true;
        return;
    }
    btn.innerText = btn.originalText || text;
    btn.disabled = false;
}

async function startDodoCheckout(draft) {
    const userRaw = localStorage.getItem('mergen_user');
    let customerEmail = '';
    if (userRaw) {
        try {
            customerEmail = JSON.parse(userRaw)?.email || '';
        } catch (_) { }
    }

    const payload = await callDodoPaymentApi('create-session', {
        customer_email: customerEmail,
        survey_title: draft.title,
        amount: Math.round(Number(draft.total || 0) * 100)
    });
    if (!payload.checkout_url || !payload.session_id) {
        throw new Error('Dodo response missing checkout_url or session_id.');
    }
    return payload;
}

async function verifyDodoPayment(sessionId) {
    return await callDodoPaymentApi('verify', { session_id: sessionId });
}

async function finalizeSurveyLaunch(launchData) {
    if (typeof MergenDB === 'undefined') {
        throw new Error('Backend not configured.');
    }

    const { data: survey, error: surveyError } = await MergenDB.createSurvey(launchData.surveyPayload);
    if (surveyError || !survey) {
        throw new Error(surveyError?.message || 'Failed to create survey.');
    }

    const { error: questionError } = await MergenDB.insertSurveyQuestions(survey.id, launchData.questions);
    if (questionError) {
        throw new Error(questionError.message || 'Failed to save questions.');
    }

    const { error: publishError } = await MergenDB.publishSurvey(survey.id);
    if (publishError) {
        const msg = String(publishError.message || '');
        const isFallbackOnly = msg.includes('Published with fallback update only');
        if (!isFallbackOnly) {
            throw new Error(msg || 'Failed to publish survey.');
        }
        alert('Survey published, but assignment automation is not active yet. Run SQL repair for publish_survey RPC to send surveys to community automatically.');
    }

    goToStep(5);
    window.scrollTo(0, 0);
}

async function handleDodoPaymentReturn() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('payment_provider') !== 'dodo') return;

    const pending = loadPendingLaunch();
    if (!pending?.session_id || !pending?.launch_data) {
        alert('Payment return detected, but no pending launch draft found.');
        return;
    }

    goToStep(4);
    setLaunchButtonState(true, 'Verifying Payment...');

    try {
        const verification = await verifyDodoPayment(pending.session_id);
        if (!verification.paid) {
            const statusText = verification.payment_status || 'unknown';
            throw new Error(`Payment is not complete yet (${statusText}).`);
        }

        setLaunchButtonState(true, 'Launching Survey...');
        await finalizeSurveyLaunch(pending.launch_data);
        clearPendingLaunch();
        window.history.replaceState({}, document.title, 'create-survey.html');
    } catch (error) {
        alert(`Payment verification failed: ${error.message}`);
        setLaunchButtonState(false);
    }
}

function handleGenerate(isRefine = false) {
    let promptText = "";
    let requestCount = formData.numQuestions;

    if (isRefine) {
        promptText = document.getElementById('ai-refine-prompt')?.value || "";
        // Check sidebar count override
        const refineCountSelect = document.getElementById('refine-q-count');
        if (refineCountSelect && refineCountSelect.value !== 'Auto') {
            requestCount = parseInt(refineCountSelect.value);
            formData.numQuestions = requestCount; // Update global state
        }
    } else {
        promptText = document.getElementById('ai-prompt-input')?.value || "";
    }

    if (!isRefine) goToStep(2);
    else {
        const btn = document.getElementById('btn-refine-ai');
        if (btn) {
            btn.originalText = btn.innerText;
            btn.innerText = "✨ Thinking...";
            btn.disabled = true;
        }
    }

    (async () => {
        try {
            const aiResponse = await generateQuestionsWithAI({
                mode: isRefine ? 'refine' : 'generate',
                goal: promptText,
                tone: document.querySelector('.ai-select-dark')?.value || 'Professional',
                numQuestions: requestCount,
                audience: {
                    ageRange: formData.ageRange,
                    financial: formData.financial,
                    location: formData.location,
                    interests: formData.interests,
                    homeowners: formData.hasHomeowners,
                    parents: formData.hasParents,
                    businessOwners: formData.hasBusiness
                },
                existingQuestions: generatedQuestions
            });

            const statusEl = document.getElementById('ai-status-message');
            if (statusEl) {
                const isLiveModel = aiResponse.source && aiResponse.source !== 'fallback';
                statusEl.innerText = isLiveModel
                    ? `Using live ${String(aiResponse.source).toUpperCase()} model response (${aiResponse.transport || 'connected backend'}).`
                    : 'Using fallback generation logic.';
                statusEl.style.color = isLiveModel ? '#065F46' : '#B45309';
            }

            generatedQuestions = aiResponse.questions.map((q, index) => ({
                id: index,
                text: q.text || `Question ${index + 1}`,
                type: normalizeCanvasQuestionType(q.type || 'Text'),
                options: normalizeCanvasQuestionType(q.type || 'Text') === 'Choice'
                    ? (Array.isArray(q.options) && q.options.length ? q.options : ['Option 1', 'Option 2'])
                    : []
            }));
        } catch (e) {
            console.error(e);
            const statusEl = document.getElementById('ai-status-message');
            if (statusEl) {
                statusEl.innerText = 'Live AI is unavailable right now. Using local fallback question generation.';
                statusEl.style.color = '#B45309';
            }
            mockGenerate(promptText, requestCount);
        }
        finalizeGeneration();
    })();

    function finalizeGeneration() {
        renderCanvas();
        if (!isRefine) goToStep(3);
        else {
            const btn = document.getElementById('btn-refine-ai');
            if (btn) {
                btn.innerText = "✨ Generate Questions";
                btn.disabled = false;
            }
        }

        setSafeText('canvas-count', generatedQuestions.length);
        updateCost();
        // Scroll to top of canvas to show new questions
        if (isRefine) document.querySelector('.survey-canvas').scrollIntoView({ behavior: 'smooth' });
    }
}

function mockGenerate(topic, count) {
    topic = topic.toLowerCase();
    let theme = 'general';

    // Extended Keyword Detection
    const themes = {
        coffee: ['coffee', 'cafe', 'brew', 'barista', 'espresso'],
        tech: ['tech', 'app', 'software', 'device', 'digital', 'saas', 'platform'],
        food: ['food', 'restaurant', 'dining', 'meal', 'chef', 'baking', 'snack'],
        fashion: ['fashion', 'style', 'clothing', 'wear', 'outfit', 'brand', 'luxury'],
        travel: ['travel', 'trip', 'hotel', 'flight', 'vacation', 'tourism', 'destination'],
        health: ['health', 'fitness', 'gym', 'workout', 'wellness', 'medical', 'doctor'],
        education: ['education', 'school', 'course', 'learning', 'student', 'teacher', 'university'],
        gaming: ['game', 'gaming', 'console', 'player', 'esports', 'stream'],
        finance: ['money', 'finance', 'bank', 'invest', 'crypto', 'saving', 'wallet']
    };

    for (const [key, keywords] of Object.entries(themes)) {
        if (keywords.some(k => topic.includes(k))) {
            theme = key;
            break;
        }
    }

    const questionBanks = {
        coffee: [
            { text: "How often do you visit coffee shops?", type: "Choice", options: ["Daily", "Weekly", "Rarely", "Never"] },
            { text: "What is your preferred coffee beverage?", type: "Text" },
            { text: "Rate the ambiance of your favorite cafe.", type: "NPS" },
            { text: "How much are you willing to pay for a latte?", type: "Scale" },
            { text: "Do you prefer independent cafes or chains?", type: "Choice", options: ["Independent", "Chains", "No Preference"] },
            { text: "What food items do you usually order with coffee?", type: "Text" },
            { text: "How important is sustainable sourcing to you?", type: "Scale" }
        ],
        tech: [
            { text: "Which device do you use most frequently?", type: "Choice", options: ["Smartphone", "Laptop", "Tablet", "Desktop"] },
            { text: "How intuitive do you find our user interface?", type: "NPS" },
            { text: "What features are missing from your current software?", type: "Text" },
            { text: "Rate the performance of your current laptop.", type: "Scale" },
            { text: "How likely are you to upgrade in the next 6 months?", type: "NPS" },
            { text: "Do you prefer subscription or one-time purchase?", type: "Choice", options: ["Subscription", "One-time Purchase"] }
        ],
        food: [
            { text: "How often do you dine out per week?", type: "Scale" },
            { text: "What describes your dietary preferences?", type: "Choice", options: ["No restrictions", "Vegan", "Vegetarian", "Gluten-free"] },
            { text: "Rate the quality of service at our location.", type: "NPS" },
            { text: "What is your favorite cuisine?", type: "Text" },
            { text: "How important is organic produce to you?", type: "Scale" }
        ],
        fashion: [
            { text: "Where do you typically shop for clothes?", type: "Choice", options: ["Online", "Department Stores", "Boutiques", "Thrift Stores"] },
            { text: "How would you describe your personal style?", type: "Text" },
            { text: "Rate the fit of our latest collection.", type: "NPS" },
            { text: "How much do you spend on fashion monthly?", type: "Scale" },
            { text: "Do you prefer online shopping or in-store?", type: "Choice", options: ["Online", "In-store", "Both"] }
        ],
        travel: [
            { text: "How many trips do you take annually?", type: "Scale" },
            { text: "What is your top travel destination?", type: "Text" },
            { text: "Rate your last hotel stay experience.", type: "NPS" },
            { text: "Do you prefer solo travel or groups?", type: "Choice", options: ["Solo", "Groups", "Family"] },
            { text: "How far in advance do you book flights?", type: "Choice", options: ["1-3 months", "3-6 months", "6+ months", "Last minute"] }
        ],
        health: [
            { text: "How many times a week do you exercise?", type: "Scale" },
            { text: "What are your primary health goals?", type: "Text" },
            { text: "Rate your current energy levels.", type: "NPS" },
            { text: "Do you use any fitness tracking apps?", type: "Choice", options: ["Yes", "No"] },
            { text: "How satisfying was your last medical visit?", type: "NPS" }
        ],
        education: [
            { text: "How do you prefer to learn new skills?", type: "Choice", options: ["Online courses", "Books", "Workshops", "Mentorship"] },
            { text: "Rate the quality of course materials.", type: "NPS" },
            { text: "What subject are you most interested in?", type: "Text" },
            { text: "How many hours a week do you study?", type: "Scale" },
            { text: "Do you prefer online or in-person classes?", type: "Choice", options: ["Online", "In-person", "Both"] }
        ],
        gaming: [
            { text: "Which platform do you game on most?", type: "Choice", options: ["PC", "Console", "Mobile"] },
            { text: "How many hours do you play per week?", type: "Scale" },
            { text: "Rate your excitement for our new release.", type: "NPS" },
            { text: "What is your favorite game genre?", type: "Text" },
            { text: "Do you prefer single-player or multiplayer?", type: "Choice", options: ["Single-player", "Multiplayer", "Both"] }
        ],
        finance: [
            { text: "How do you primarily manage your budget?", type: "Choice", options: ["Spreadsheet", "App", "Bank tools", "Mental tracking"] },
            { text: "What is your top financial goal this year?", type: "Text" },
            { text: "Rate your confidence in investing.", type: "NPS" },
            { text: "How often do you check your bank account?", type: "Scale" },
            { text: "Do you use mobile payment apps?", type: "Choice", options: ["Yes", "No"] }
        ]
    };

    // Fallback: Dynamic interpolation
    // If theme is general, try to find a noun in the prompt to inject
    let bank = questionBanks[theme];

    if (!bank || theme === 'general') {
        // Restore extraction logic
        const stopWords = ['generate', 'create', 'survey', 'about', 'questions', 'for', 'the', 'a', 'an', 'ask', 'want', 'to', 'how'];
        const potentialSubject = topic.split(' ').filter(w => !stopWords.includes(w) && w.length > 3)[0] || "this topic";
        const subject = potentialSubject.charAt(0).toUpperCase() + potentialSubject.slice(1);

        bank = [
            { text: `How interested are you in ${subject}?`, type: "NPS" },
            { text: `How often do you engage with ${subject}?`, type: "Choice", options: ["Daily", "Weekly", "Monthly", "Rarely"] },
            { text: `What interests you about ${subject}?`, type: "Text" },
            { text: `Rate your experience with ${subject}.`, type: "Scale" }
        ];
    }

    generatedQuestions = [];
    for (let i = 0; i < count; i++) {
        const template = bank[i % bank.length];
        generatedQuestions.push({
            id: i,
            text: template.text,
            type: template.type,
            options: template.options ? [...template.options] : [] // Clone options if exist
        });
    }
}

/* -------------------------------------------------------------------------- */
/*                              CANVAS RENDER                                 */
/* -------------------------------------------------------------------------- */

function renderCanvas() {
    const container = document.getElementById('canvas-questions-list');
    if (!container) return;

    container.innerHTML = generatedQuestions.map((q, idx) => `
        <div class="question-card" id="q-card-${idx}">
            <div class="q-header-row">
                <span class="drag-handle">⋮⋮</span>
                <span style="color:#E5E7EB; font-weight:700; font-size:0.8rem;">0${idx + 1}</span>
                <input class="q-title" value="${escapeHtml(q.text)}" onchange="updateQuestionText(${idx}, this.value)">
                <select class="q-type-badge" onchange="updateQuestionType(${idx}, this.value)">
                    <option value="Choice" ${q.type === 'Choice' ? 'selected' : ''}>Choice</option>
                    <option value="Text" ${q.type === 'Text' ? 'selected' : ''}>Text</option>
                    <option value="Scale" ${q.type === 'Scale' ? 'selected' : ''}>Scale</option>
                </select>
                <div class="q-actions" onclick="deleteQuestion(${idx})">🗑️</div>
            </div>
            
            ${renderVisualization(q, idx)}
        </div>
    `).join('');

    // Re-attach Preview Listener since DOM might refresh or just ensuring it's there
    const btnPreview = document.getElementById('btn-preview-draft');
    if (btnPreview) {
        // Remove old listeners to avoid dupes (naive way, better to use named func but anon is fine if we re-render whole page logic less often)
        btnPreview.onclick = handlePreview;
    }
}

function renderVisualization(q, idx) {
    if (q.type.includes('NPS') || q.type.includes('Scale')) {
        let max = q.type.includes('NPS') ? 10 : 5;
        let html = '<div class="q-viz-scale">';
        for (let i = 1; i <= Math.min(5, max); i++) {
            html += `<div class="scale-circle">${i}</div>`;
        }
        if (max > 5) html += '...';
        html += '</div>';
        return html + `
            <div style="display:flex; justify-content:space-between; margin-top:0.5rem; font-size:0.7rem; color:#9CA3AF; font-weight:600;">
                <span>NOT LIKELY</span>
                <span>VERY LIKELY</span>
            </div>
        `;
    } else if (q.type.includes('Choice')) {
        // Defend against missing options
        if (!q.options) q.options = ["Option 1", "Option 2"];

        const optionsHtml = q.options.map((opt, optIdx) => `
            <div class="choice-option">
                <div class="radio-circle"></div> 
                <input type="text" value="${escapeHtml(opt)}" 
                    style="border:none; background:transparent; font-size:0.9rem; color:#374151; width:100%; outline:none;"
                    onchange="updateOptionText(${idx}, ${optIdx}, this.value)">
                <span style="cursor:pointer; color:#EF4444; margin-left:auto;" onclick="removeOption(${idx}, ${optIdx})">×</span>
            </div>
        `).join('');

        return `
            <div class="q-viz-choice">
                ${optionsHtml}
                <div style="font-size:0.8rem; font-weight:700; color:#E05D3A; cursor:pointer; margin-left:1rem; margin-top:0.5rem;" onclick="addOption(${idx})">+ Add Option</div>
            </div>
        `;
    } else {
        return `
            <div style="background:#F9FAFB; height:60px; border-radius:8px; border:1px solid #E5E7EB; margin-top:1rem;"></div>
        `;
    }
}

function addManualQuestion() {
    generatedQuestions.push({
        id: generatedQuestions.length,
        text: "New Question",
        type: "Text",
        options: []
    });
    renderCanvas();
    formData.numQuestions = generatedQuestions.length;
    updateQuestions(0);
}

// Global scope for onclick handlers
window.deleteQuestion = function (idx) {
    generatedQuestions.splice(idx, 1);
    renderCanvas();
    formData.numQuestions = generatedQuestions.length;
    updateQuestions(0);
}

window.updateQuestionText = function (idx, val) {
    if (generatedQuestions[idx]) generatedQuestions[idx].text = val;
}

window.updateQuestionType = function (idx, val) {
    if (!generatedQuestions[idx]) return;
    const normalized = ['Choice', 'Text', 'Scale'].includes(val) ? val : 'Text';
    generatedQuestions[idx].type = normalized;
    if (normalized === 'Choice') {
        if (!Array.isArray(generatedQuestions[idx].options) || !generatedQuestions[idx].options.length) {
            generatedQuestions[idx].options = ['Option 1', 'Option 2'];
        }
    } else {
        generatedQuestions[idx].options = [];
    }
    renderCanvas();
}

window.updateOptionText = function (qIdx, optIdx, val) {
    if (generatedQuestions[qIdx] && generatedQuestions[qIdx].options) {
        generatedQuestions[qIdx].options[optIdx] = val;
    }
}

window.removeOption = function (qIdx, optIdx) {
    if (generatedQuestions[qIdx] && generatedQuestions[qIdx].options) {
        generatedQuestions[qIdx].options.splice(optIdx, 1);
        renderCanvas();
    }
}

window.addOption = function (qIdx) {
    if (generatedQuestions[qIdx]) {
        if (!generatedQuestions[qIdx].options) generatedQuestions[qIdx].options = [];
        generatedQuestions[qIdx].options.push(`Option ${generatedQuestions[qIdx].options.length + 1}`);
        renderCanvas();
    }
}

function handlePreview() {
    // Save draft state
    const draft = {
        title: document.getElementById('survey-title-input')?.value || "Draft Survey",
        questions: generatedQuestions
    };
    localStorage.setItem('mergen_draft_preview', JSON.stringify(draft));
    window.open('survey-preview.html', '_blank');
}

async function handleLaunch() {
    setLaunchButtonState(true, 'Creating Checkout...');

    try {
        if (!generatedQuestions.length) {
            throw new Error('Add at least one question before launching.');
        }

        const draft = buildLaunchDraft();
        const checkout = await startDodoCheckout(draft);

        savePendingLaunch({
            session_id: checkout.session_id,
            launch_data: draft
        });

        window.location.assign(checkout.checkout_url);
    } catch (e) {
        console.error("Launch Error", e);
        const errorParts = [
            e?.message,
            e?.details,
            e?.hint,
            e?.code ? `code: ${e.code}` : null
        ].filter(Boolean);
        const errorText = errorParts.join(' | ') || 'Unknown error';
        alert(`Launch failed: ${errorText}`);
        setLaunchButtonState(false);
    }
}

function normalizeQuestionType(type) {
    const raw = String(type || '').toLowerCase();
    if (raw.includes('multi')) return 'multi_choice';
    if (raw.includes('single') || raw.includes('choice') || raw.includes('select')) return 'single_choice';
    if (raw.includes('rating') || raw.includes('nps') || raw.includes('scale')) return 'rating';
    return 'text';
}
