async function getSurveys() {
    if (typeof MergenDB === 'undefined') return [];
    const { data } = await MergenDB.getClientSurveys();
    return data || [];
}
let reportGenerationInFlight = false;
let latestResponses = [];
let latestQuestions = [];
let themeChart = null;
let toneChart = null;

function updateList(selector, items) {
    const el = document.getElementById(selector);
    if (!el) return;
    el.innerHTML = '';
    (items && items.length ? items : ['No data available yet.']).forEach((item) => {
        const li = document.createElement('li');
        li.textContent = item;
        el.appendChild(li);
    });
}

function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.innerText = value;
}

function escapeHtml(value) {
    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function asAnonLabel(index) {
    return `Respondent-${String(index + 1).padStart(3, '0')}`;
}

function flattenAnswerValues(answers) {
    const out = [];
    if (!answers || typeof answers !== 'object') return out;
    Object.values(answers).forEach((value) => {
        if (Array.isArray(value)) {
            value.forEach((item) => out.push(item));
        } else {
            out.push(value);
        }
    });
    return out;
}

function extractThemeAndTone(responses) {
    const rows = Array.isArray(responses) ? responses : [];
    const stop = new Set([
        'the', 'and', 'for', 'with', 'that', 'this', 'have', 'from', 'your', 'about', 'would',
        'more', 'very', 'they', 'their', 'what', 'when', 'where', 'which', 'were', 'been',
        'into', 'than', 'them', 'because', 'there', 'also', 'just', 'then', 'some', 'many',
        'will', 'need', 'want', 'make', 'like', 'how', 'our', 'too', 'can', 'you'
    ]);
    const positiveWords = ['good', 'great', 'excellent', 'easy', 'fast', 'helpful', 'love', 'best', 'clear', 'effective', 'improved', 'satisfied'];
    const negativeWords = ['bad', 'poor', 'slow', 'hard', 'difficult', 'issue', 'problem', 'broken', 'expensive', 'confusing', 'inconsistent', 'obstacle', 'constraint'];

    const themeCounts = new Map();
    const toneCounts = { positive: 0, neutral: 0, negative: 0 };

    rows.forEach((row) => {
        const values = flattenAnswerValues(row.answers || {});
        values.forEach((raw) => {
            if (raw === null || raw === undefined) return;
            if (typeof raw === 'number') {
                if (raw >= 4) toneCounts.positive += 1;
                else if (raw <= 2) toneCounts.negative += 1;
                else toneCounts.neutral += 1;
                return;
            }

            const text = String(raw).trim();
            if (!text) return;
            const lower = text.toLowerCase();
            const words = lower.match(/[a-z0-9$]+/g) || [];

            if (words.length > 0 && words.length <= 5 && text.length <= 42) {
                const key = text.toLowerCase();
                themeCounts.set(key, (themeCounts.get(key) || 0) + 1);
            } else {
                words
                    .filter((w) => w.length > 3 && !stop.has(w))
                    .forEach((w) => themeCounts.set(w, (themeCounts.get(w) || 0) + 1));
            }

            const posHits = words.filter((w) => positiveWords.includes(w)).length;
            const negHits = words.filter((w) => negativeWords.includes(w)).length;
            if (posHits > negHits) toneCounts.positive += 1;
            else if (negHits > posHits) toneCounts.negative += 1;
            else toneCounts.neutral += 1;
        });
    });

    const topThemes = Array.from(themeCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8);

    return { topThemes, toneCounts };
}

function renderCharts(responses, questions) {
    const responseRows = Array.isArray(responses) ? responses : [];
    const themeCtx = document.getElementById('theme-insight-chart');
    const toneCtx = document.getElementById('tone-insight-chart');
    if (!themeCtx || !toneCtx || typeof Chart === 'undefined') return;

    const { topThemes, toneCounts } = extractThemeAndTone(responseRows);
    const labels = topThemes.length ? topThemes.map((item) => item[0]) : ['No themes yet'];
    const values = topThemes.length ? topThemes.map((item) => item[1]) : [0];

    if (themeChart) themeChart.destroy();
    themeChart = new Chart(themeCtx, {
        type: 'bar',
        data: {
            labels,
            datasets: [{
                label: 'Mentions',
                data: values,
                backgroundColor: '#F97316'
            }]
        },
        options: {
            plugins: { legend: { display: false } },
            scales: { y: { beginAtZero: true } }
        }
    });

    if (toneChart) toneChart.destroy();
    toneChart = new Chart(toneCtx, {
        type: 'doughnut',
        data: {
            labels: ['Positive', 'Neutral', 'Negative'],
            datasets: [{
                data: [
                    toneCounts.positive,
                    toneCounts.neutral,
                    toneCounts.negative
                ],
                backgroundColor: ['#10B981', '#64748B', '#EF4444']
            }]
        },
        options: { plugins: { legend: { position: 'bottom' } } }
    });
}

function downloadLatestCsv() {
    const rows = latestResponses || [];
    const headers = ['Respondent', 'Submitted At', 'Completion Seconds', 'Answers JSON'];
    const csvRows = rows.map((r, idx) => [
        asAnonLabel(idx),
        new Date(r.created_at).toLocaleString(),
        Number(r.completion_time_seconds || 0),
        JSON.stringify(r.answers || {})
    ]);
    const csv = [headers, ...csvRows]
        .map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
        .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const select = document.getElementById('report-survey-select');
    const surveyId = select?.value || 'survey';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `survey-${surveyId}-raw-data.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
}

function downloadLatestPdf() {
    const rows = latestResponses || [];
    const tableRows = rows.map((r, idx) => `
        <tr>
            <td>${asAnonLabel(idx)}</td>
            <td>${new Date(r.created_at).toLocaleString()}</td>
            <td>${Number(r.completion_time_seconds || 0)}</td>
            <td style="max-width:520px; word-break:break-word;">${escapeHtml(JSON.stringify(r.answers || {}))}</td>
        </tr>
    `).join('');
    const html = `
      <html><head><title>Survey Raw Data</title>
      <style>
        body { font-family: Inter, Arial, sans-serif; padding: 24px; color:#111827; }
        table { width:100%; border-collapse: collapse; }
        th, td { border:1px solid #E5E7EB; padding:8px; text-align:left; vertical-align:top; }
        th { background:#F9FAFB; }
      </style>
      </head><body>
      <h1>Raw Survey Responses</h1>
      <table><thead><tr><th>Respondent</th><th>Submitted At</th><th>Completion (s)</th><th>Answers</th></tr></thead>
      <tbody>${tableRows || '<tr><td colspan="4">No responses.</td></tr>'}</tbody></table>
      </body></html>
    `;
    const win = window.open('', '_blank');
    if (!win) {
        alert('Pop-up blocked. Allow popups to export PDF.');
        return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    win.print();
}

async function requestAI(endpoint, payload) {
    if (window.MergenAI && typeof window.MergenAI.request === 'function') {
        return window.MergenAI.request(endpoint, payload);
    }

    const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload || {})
    });
    if (!response.ok) throw new Error(`AI request failed (${response.status})`);
    return response.json();
}

async function fillSurveyOptions() {
    const select = document.getElementById('report-survey-select');
    if (!select) return;

    const surveys = await getSurveys();
    const params = new URLSearchParams(window.location.search);
    const preselectedId = params.get('id');

    select.innerHTML = surveys.length
        ? surveys.map((survey) => `<option value="${survey.id}">${survey.title}</option>`).join('')
        : '<option value="">No survey available</option>';

    if (preselectedId && surveys.some((survey) => survey.id === preselectedId)) {
        select.value = preselectedId;
    }
}

async function generateReport() {
    if (reportGenerationInFlight) return;
    const select = document.getElementById('report-survey-select');
    const button = document.getElementById('btn-generate-report');
    if (!select || !select.value) return;

    const surveys = await getSurveys();
    const survey = surveys.find((item) => item.id === select.value);
    if (!survey) return;

    const { data: questions } = await MergenDB.getSurveyQuestions(survey.id);
    const { data: responses } = await supabaseClient
        .from('survey_responses')
        .select('*')
        .eq('survey_id', survey.id);
    latestResponses = responses || [];
    latestQuestions = questions || [];
    renderCharts(latestResponses, latestQuestions);
    const responseCount = latestResponses.length;
    setText('live-response-count', responseCount);
    setText('report-last-updated', new Date().toLocaleTimeString());

    if (responseCount < 1) {
        setText('report-title', `${survey.title || 'Survey'} - AI Insight Report`);
        setText('report-summary', 'Report will generate after the first response arrives.');
        setText('report-methodology', 'Awaiting at least one completed response.');
        updateList('report-findings', ['No findings yet.']);
        updateList('report-actions', ['Collect the first response to unlock AI insights.']);
        updateList('report-implications', ['Not enough data to infer implications yet.']);
        updateList('report-risks', ['Low sample size risk: no responses available.']);
        setText('report-next-research', '-');
        setText('metric-target', survey.respondent_limit ?? 0);
        setText('metric-completed', 0);
        setText('metric-rate', '0%');
        setText('metric-quality', '0/100');
        setText('metric-confidence', '0%');
        return;
    }

    const payload = {
        survey: {
            id: survey.id,
            title: survey.title,
            description: survey.description,
            respondents: survey.respondent_limit,
            questions: latestQuestions
        },
        responses: latestResponses
    };

    try {
        reportGenerationInFlight = true;
        button.disabled = true;
        button.innerText = 'Generating...';

        const report = await requestAI('/api/ai/generate-report', payload);

        setText('report-title', report.title || 'AI Insight Report');
        const sourceBadge = report.source === 'fallback' ? ' (fallback mode)' : '';
        setText('report-summary', `${report.executiveSummary || '-'}${sourceBadge}`);
        setText('report-methodology', report.methodology || '-');
        setText('report-next-research', report.nextResearch || '-');

        updateList('report-findings', report.keyFindings || []);
        updateList('report-actions', report.recommendedActions || []);
        updateList('report-implications', report.businessImplications || []);
        updateList('report-risks', report.riskFlags || []);

        setText('metric-target', report.metrics?.targetRespondents ?? 0);
        setText('metric-completed', report.metrics?.completedRespondents ?? 0);
        setText('metric-rate', `${report.metrics?.completionRate ?? 0}%`);
        setText('metric-quality', `${report.metrics?.averageQualityScore ?? 0}/100`);
        setText('metric-confidence', `${report.confidence ?? 0}%`);
    } catch (error) {
        console.error(error);
        setText('report-summary', 'Unable to generate the AI report right now. Please try again.');
    } finally {
        reportGenerationInFlight = false;
        button.disabled = false;
        button.innerText = 'Generate AI Report';
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    await fillSurveyOptions();
    document.getElementById('btn-generate-report')?.addEventListener('click', generateReport);
    document.getElementById('btn-download-csv')?.addEventListener('click', downloadLatestCsv);
    document.getElementById('btn-download-pdf')?.addEventListener('click', downloadLatestPdf);
    document.getElementById('report-survey-select')?.addEventListener('change', generateReport);
    if (document.getElementById('report-survey-select')?.value) {
        generateReport();
    }
    setInterval(() => {
        if (document.getElementById('report-survey-select')?.value) {
            generateReport();
        }
    }, 30000);
});
