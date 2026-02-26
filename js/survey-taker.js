document.addEventListener('DOMContentLoaded', () => {
    initSurvey();
});

let currentSurvey = null;
let surveyQuestions = [];
let currentQuestionIndex = 0;
let responses = {};
let startedAt = Date.now();

async function initSurvey() {
    const params = new URLSearchParams(window.location.search);
    const surveyId = params.get('id');

    if (!surveyId) {
        alert('Survey not found.');
        window.location.href = 'community-dashboard.html';
        return;
    }

    if (typeof MergenDB === 'undefined') {
        alert('Backend is not configured.');
        window.location.href = 'community-dashboard.html';
        return;
    }

    try {
        const { data: survey, error: surveyError } = await MergenDB.getSurveyById(surveyId);
        if (surveyError || !survey) throw new Error(surveyError?.message || 'Survey not found');
        currentSurvey = survey;

        const { data: questions, error: questionError } = await MergenDB.getSurveyQuestions(surveyId);
        if (questionError) {
            throw new Error(questionError.message || 'Failed to load survey questions.');
        }
        surveyQuestions = Array.isArray(questions) ? questions : [];
        if (!surveyQuestions.length) {
            throw new Error('This survey is not assigned correctly yet. Please refresh dashboard and try another available survey.');
        }

        document.getElementById('q-total').innerText = surveyQuestions.length || '--';
        document.getElementById('survey-loading').style.display = 'none';
        document.getElementById('question-container').style.display = 'block';

        await MergenDB.startSurvey(surveyId).catch(() => null);

        renderQuestion();
        startedAt = Date.now();

        document.getElementById('btn-next').addEventListener('click', handleNext);
        document.getElementById('btn-prev').addEventListener('click', handlePrev);
    } catch (err) {
        console.error(err);
        alert(err.message || 'Unable to load survey.');
        window.location.href = 'community-dashboard.html';
    }
}

function renderQuestion() {
    const q = surveyQuestions[currentQuestionIndex];
    const container = document.getElementById('options-area');

    if (!q) return;

    document.getElementById('q-current').innerText = currentQuestionIndex + 1;
    document.getElementById('q-text').innerText = q.question_text || 'Question';
    document.getElementById('q-category').innerText = guessCategory(q.type);

    const pct = (currentQuestionIndex / surveyQuestions.length) * 100;
    document.getElementById('progress-fill').style.width = `${pct}%`;

    container.innerHTML = '';

    if (q.type === 'rating') renderScale(container, q.id);
    else if (q.type === 'single_choice') renderChoice(container, q, false);
    else if (q.type === 'multi_choice') renderChoice(container, q, true);
    else renderText(container, q.id);

    updateButtons();
}

function guessCategory(type) {
    if (type === 'rating') return 'RATING';
    if (type === 'single_choice') return 'PREFERENCE';
    if (type === 'multi_choice') return 'SELECTION';
    return 'FEEDBACK';
}

function renderScale(container, questionId) {
    const wrapper = document.createElement('div');
    wrapper.className = 'scale-options';

    for (let i = 1; i <= 5; i++) {
        const btn = document.createElement('div');
        btn.className = 'scale-btn';
        btn.innerText = i;
        btn.onclick = () => selectScale(questionId, i, btn);
        if (responses[questionId] === i) btn.classList.add('selected');
        wrapper.appendChild(btn);
    }

    const labels = document.createElement('div');
    labels.style.display = 'flex';
    labels.style.justifyContent = 'space-between';
    labels.style.marginTop = '0.5rem';
    labels.style.color = '#9CA3AF';
    labels.style.fontSize = '0.8rem';
    labels.innerHTML = '<span>Not Likely</span><span>Very Likely</span>';

    container.appendChild(wrapper);
    container.appendChild(labels);
}

function selectScale(questionId, val, btn) {
    document.querySelectorAll('.scale-btn').forEach((b) => b.classList.remove('selected'));
    btn.classList.add('selected');
    responses[questionId] = val;
}

function renderChoice(container, q, isMulti) {
    const opts = Array.isArray(q.options) ? q.options : [];
    const selected = responses[q.id] || (isMulti ? [] : null);

    opts.forEach((opt) => {
        const row = document.createElement('div');
        row.className = 'option-card';
        row.innerHTML = `<div class="radio-circle"></div> <span>${opt}</span>`;
        row.onclick = () => selectChoice(q.id, opt, row, isMulti);
        if (!isMulti && selected === opt) row.classList.add('selected');
        if (isMulti && Array.isArray(selected) && selected.includes(opt)) row.classList.add('selected');
        container.appendChild(row);
    });
}

function selectChoice(questionId, val, row, isMulti) {
    if (!isMulti) {
        document.querySelectorAll('.option-card').forEach((r) => r.classList.remove('selected'));
        row.classList.add('selected');
        responses[questionId] = val;
        return;
    }

    const existing = Array.isArray(responses[questionId]) ? responses[questionId] : [];
    if (existing.includes(val)) {
        responses[questionId] = existing.filter((v) => v !== val);
        row.classList.remove('selected');
    } else {
        responses[questionId] = [...existing, val];
        row.classList.add('selected');
    }
}

function renderText(container, questionId) {
    const area = document.createElement('textarea');
    area.className = 'text-answer-input';
    area.placeholder = 'Type your answer here...';
    area.value = responses[questionId] || '';
    area.oninput = (e) => {
        responses[questionId] = e.target.value;
    };
    container.appendChild(area);
}

function handleNext() {
    if (currentQuestionIndex < surveyQuestions.length - 1) {
        currentQuestionIndex++;
        renderQuestion();
    } else {
        submitSurvey();
    }
}

function handlePrev() {
    if (currentQuestionIndex > 0) {
        currentQuestionIndex--;
        renderQuestion();
    }
}

function updateButtons() {
    document.getElementById('btn-prev').disabled = currentQuestionIndex === 0;
    const isLast = currentQuestionIndex === surveyQuestions.length - 1;
    document.getElementById('btn-next').innerText = isLast ? 'Finish Survey' : 'Next →';
}

async function submitSurvey() {
    document.getElementById('question-container').style.display = 'none';
    document.getElementById('completion-screen').style.display = 'block';
    document.getElementById('progress-fill').style.width = '100%';

    const completionTimeSeconds = Math.round((Date.now() - startedAt) / 1000);
    let aiEvaluation = null;

    try {
        if (window.MergenAI && typeof window.MergenAI.request === 'function') {
            try {
                aiEvaluation = await window.MergenAI.request('/api/ai/score-response', {
                    survey: {
                        id: currentSurvey?.id,
                        title: currentSurvey?.title,
                        questions: surveyQuestions
                    },
                    answers: responses,
                    durationSeconds: completionTimeSeconds
                });
            } catch (aiErr) {
                console.warn('AI scoring failed, continuing with DB heuristic scoring.', aiErr?.message || aiErr);
            }
        }

        const { data, error } = await MergenDB.submitSurvey(currentSurvey.id, responses, completionTimeSeconds, aiEvaluation);
        if (error) throw new Error(error.message || 'Submission failed');

        const credits = data?.credits_awarded ?? 0;
        const earnedEl = document.getElementById('earned-amount');
        if (earnedEl) earnedEl.innerText = `+${credits} credits`;

        const qualityScore = document.getElementById('ai-quality-score');
        if (qualityScore) {
            const value = Number(aiEvaluation?.qualityScore);
            qualityScore.innerText = Number.isFinite(value) ? `${Math.round(value)}/100` : 'Completed';
        }
        const qualityReason = document.getElementById('ai-quality-reason');
        if (qualityReason) {
            qualityReason.innerText = aiEvaluation?.reasoning || 'Your response was successfully submitted.';
        }
        const trustDelta = document.getElementById('ai-trust-delta');
        if (trustDelta) {
            const delta = Number(data?.trust_delta ?? aiEvaluation?.recommendedTrustDelta);
            trustDelta.innerText = Number.isFinite(delta)
                ? `${delta > 0 ? '+' : ''}${Math.round(delta)}`
                : '0';
        }
    } catch (err) {
        console.error(err);
        alert(err.message || 'Submission failed.');
    }
}

function exitSurvey() {
    window.location.href = 'community-dashboard.html';
}

window.exitSurvey = exitSurvey;
