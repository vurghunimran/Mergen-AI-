(() => {
    if (window.__MERGEN_SUPABASE_CONFIG_LOADED__) {
        console.warn('Mergen: supabase-config.js already loaded, skipping duplicate init.');
        return;
    }
    window.__MERGEN_SUPABASE_CONFIG_LOADED__ = true;

    const DEFAULT_SUPABASE_URL = 'https://pjaxxjeplsfvbcuwvuyr.supabase.co';
    const DEFAULT_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBqYXh4amVwbHNmdmJjdXd2dXlyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzAxODkwOTQsImV4cCI6MjA4NTc2NTA5NH0.5axz8E62hE4N05hMqA07q-pFT6zECORlxfQhUnQgPlw';

    const storedSupabaseUrl = localStorage.getItem('mergen_supabase_url') || '';
    const storedSupabaseAnonKey = localStorage.getItem('mergen_supabase_anon_key') || '';

    const validStoredUrl =
        storedSupabaseUrl.startsWith('https://') &&
        storedSupabaseUrl.includes('.supabase.co');

    const SUPABASE_URL = validStoredUrl ? storedSupabaseUrl : DEFAULT_SUPABASE_URL;
    const SUPABASE_ANON_KEY = storedSupabaseAnonKey || DEFAULT_SUPABASE_ANON_KEY;

    let createClientFn = null;
    if (typeof window.createClient === 'function') {
        createClientFn = window.createClient;
    } else if (window.supabase && typeof window.supabase.createClient === 'function') {
        createClientFn = window.supabase.createClient;
    } else if (window.Supabase && typeof window.Supabase.createClient === 'function') {
        createClientFn = window.Supabase.createClient;
    }

    const hasSdk = !!createClientFn;
    const hasKeys = SUPABASE_URL.startsWith('https://') && !!SUPABASE_ANON_KEY;

    const supabaseClient = hasSdk && hasKeys
        ? createClientFn(SUPABASE_URL, SUPABASE_ANON_KEY)
        : null;

    const isRealBackend = !!supabaseClient;

    if (isRealBackend) {
        console.log('Mergen: Supabase initialized.');
    } else {
        console.warn('Mergen: Supabase SDK/keys missing.');
    }

    function normalizeUserType(rawType) {
        const normalized = String(rawType || '').toLowerCase().trim();
        if (normalized === 'community' || normalized === 'community_member' || normalized === 'member') {
            return 'community';
        }
        return 'client';
    }

    function saveLocalUser(user, profile) {
        const userType = normalizeUserType(
            profile?.role || user?.user_metadata?.user_type || user?.type || 'client'
        );

        localStorage.setItem(
            'mergen_user',
            JSON.stringify({
                id: user?.id || profile?.id || 'local-user',
                email: user?.email || '',
                name: profile?.full_name || user?.user_metadata?.full_name || 'User',
                type: userType,
                trustScore: Number(profile?.trust_score ?? 0),
                creditBalance: Number(profile?.credit_balance ?? 0),
                lifetimeCredits: Number(profile?.lifetime_credits ?? 0)
            })
        );
    }

    async function ensureProfile(user, metadata = {}) {
        if (!isRealBackend || !user?.id) return null;

        const userType = normalizeUserType(metadata.user_type || user.user_metadata?.user_type || 'client');
        const fullName =
            metadata.full_name ||
            user.user_metadata?.full_name ||
            (user.email ? user.email.split('@')[0] : 'User');

        const payload = {
            id: user.id,
            full_name: fullName,
            role: userType
        };

        const { error } = await supabaseClient.from('profiles').upsert(payload, { onConflict: 'id' });
        if (error) console.error('Profile upsert failed:', error.message);

        const { data } = await supabaseClient
            .from('profiles')
            .select('id, full_name, role, credit_balance, lifetime_credits, trust_score, location_region, age_min, age_max, financial_range, interests, gender, education_level, email_opt_in')
            .eq('id', user.id)
            .single();

        return data || null;
    }

    const MergenAuth = {
        isConfigured: () => isRealBackend,

        signUp: async (email, password, metadata = {}) => {
            if (!isRealBackend) {
                return { user: null, error: { message: 'Supabase is not configured.' } };
            }

            const { data, error } = await supabaseClient.auth.signUp({
                email,
                password,
                options: {
                    data: {
                        full_name: metadata.full_name || 'User',
                        user_type: normalizeUserType(metadata.user_type || 'client')
                    }
                }
            });

            if (error) return { user: null, error };

            if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
                return { user: null, error: { message: 'An account with this email already exists. Please log in.' } };
            }

            const pendingVerification = !data.session;
            const profile = pendingVerification ? null : await ensureProfile(data.user, metadata);
            if (!pendingVerification) saveLocalUser(data.user, profile);

            return { user: data.user, profile, pendingVerification, error: null };
        },

        signIn: async (email, password) => {
            if (!isRealBackend) {
                return { user: null, error: { message: 'Supabase is not configured.' } };
            }

            const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
            if (error) return { user: null, error };

            const profile = await ensureProfile(data.user, data.user.user_metadata || {});
            saveLocalUser(data.user, profile);

            return { user: data.user, profile, error: null };
        },

        signOut: async () => {
            if (isRealBackend) await supabaseClient.auth.signOut();
            localStorage.removeItem('mergen_user');
        },

        getCurrentUser: async () => {
            if (!isRealBackend) return null;
            const { data, error } = await supabaseClient.auth.getUser();
            if (error) return null;
            return data.user || null;
        }
    };

    const MergenDB = {
        getProfile: async () => {
            if (!isRealBackend) return { data: null, error: { message: 'Backend not configured.' } };
            const user = await MergenAuth.getCurrentUser();
            if (!user) return { data: null, error: { message: 'Not logged in.' } };
            return await supabaseClient
                .from('profiles')
                .select('*')
                .eq('id', user.id)
                .single();
        },

        updateProfile: async (payload) => {
            if (!isRealBackend) return { data: null, error: { message: 'Backend not configured.' } };
            const user = await MergenAuth.getCurrentUser();
            if (!user) return { data: null, error: { message: 'Not logged in.' } };
            return await supabaseClient
                .from('profiles')
                .update(payload)
                .eq('id', user.id)
                .select()
                .single();
        },

        createSurvey: async (surveyData) => {
            if (!isRealBackend) return { data: null, error: { message: 'Backend not configured.' } };
            const user = await MergenAuth.getCurrentUser();
            if (!user) return { data: null, error: { message: 'Not logged in.' } };

            const modernPayload = {
                client_id: user.id,
                title: surveyData.title,
                description: surveyData.description,
                status: 'draft',
                target_location_regions: surveyData.target_location_regions || [],
                target_age_min: surveyData.target_age_min,
                target_age_max: surveyData.target_age_max,
                target_financial_ranges: surveyData.target_financial_ranges || [],
                target_genders: surveyData.target_genders || [],
                target_education_levels: surveyData.target_education_levels || [],
                target_interests: surveyData.target_interests || [],
                respondent_limit: surveyData.respondent_limit || 50,
                reward_credit_min: surveyData.reward_credit_min || 20,
                reward_credit_max: surveyData.reward_credit_max || 60
            };

            let result = await supabaseClient
                .from('surveys')
                .insert(modernPayload)
                .select()
                .single();

            if (!result.error) return result;

            // Legacy schema fallback: old projects may still require user_id/respondents_limit/question_count.
            const statusCandidates = ['draft', 'published', 'active', 'Active', 'Draft'];
            let lastResult = result;
            for (const statusCandidate of statusCandidates) {
                const fallbackPayload = {
                    user_id: user.id,
                    client_id: user.id,
                    title: surveyData.title,
                    description: surveyData.description,
                    status: statusCandidate,
                    target_audience: `${surveyData.target_age_min || 18}-${surveyData.target_age_max || 65}, ${(surveyData.target_location_regions || ['Global'])[0] || 'Global'}`,
                    question_count: Number(surveyData.question_count || 5),
                    respondents_limit: Number(surveyData.respondent_limit || 50)
                };

                lastResult = await supabaseClient
                    .from('surveys')
                    .insert(fallbackPayload)
                    .select()
                    .single();

                if (!lastResult.error) return lastResult;
            }

            return lastResult;
        },

        insertSurveyQuestions: async (surveyId, questions) => {
            if (!isRealBackend) return { data: null, error: { message: 'Backend not configured.' } };
            if (!surveyId) return { data: null, error: { message: 'Missing survey id.' } };
            const payload = (questions || []).map((q, idx) => ({
                survey_id: surveyId,
                type: q.type,
                question_text: q.text,
                options: q.options || null,
                order_index: idx
            }));
            if (!payload.length) return { data: [], error: null };
            return await supabaseClient.from('survey_questions').insert(payload).select();
        },

        publishSurvey: async (surveyId) => {
            if (!isRealBackend) return { data: null, error: { message: 'Backend not configured.' } };
            const attempts = [];

            let result = await supabaseClient.rpc('publish_survey', { p_survey_id: surveyId });
            if (!result.error) return result;
            attempts.push(result.error?.message || 'publish_survey(p_survey_id) failed');

            // Alternate signature fallback for older RPC definitions.
            const altResult = await supabaseClient.rpc('publish_survey', { survey_id: surveyId });
            if (!altResult.error) return altResult;
            attempts.push(altResult.error?.message || 'publish_survey(survey_id) failed');

            // Last-resort fallback: at least mark survey as published for client-side visibility.
            // Note: this does not create assignments/notifications when RPC is missing.
            const directUpdate = await supabaseClient
                .from('surveys')
                .update({
                    status: 'published',
                    published_at: new Date().toISOString()
                })
                .eq('id', surveyId)
                .select()
                .single();

            if (!directUpdate.error) {
                return {
                    data: directUpdate.data,
                    error: {
                        message: 'Published with fallback update only. Run SQL to restore publish_survey RPC for assignments/notifications.'
                    }
                };
            }

            attempts.push(directUpdate.error?.message || 'direct survey publish update failed');
            return { data: null, error: { message: attempts.join(' | ') } };
        },

        closeSurvey: async (surveyId) => {
            if (!isRealBackend) return { data: null, error: { message: 'Backend not configured.' } };
            let result = await supabaseClient.rpc('close_survey', { p_survey_id: surveyId });
            if (!result.error) return result;

            const user = await MergenAuth.getCurrentUser();
            if (!user) return { data: null, error: { message: 'Not logged in.' } };

            const statusCandidates = ['closed', 'Closed'];
            let lastResult = result;
            for (const statusCandidate of statusCandidates) {
                lastResult = await supabaseClient
                    .from('surveys')
                    .update({ status: statusCandidate })
                    .eq('id', surveyId)
                    .or(`client_id.eq.${user.id},user_id.eq.${user.id}`)
                    .select()
                    .single();
                if (!lastResult.error) return lastResult;
            }
            return lastResult;
        },

        deleteSurvey: async (surveyId) => {
            if (!isRealBackend) return { data: null, error: { message: 'Backend not configured.' } };
            const user = await MergenAuth.getCurrentUser();
            if (!user) return { data: null, error: { message: 'Not logged in.' } };

            // Preferred path: DB function handles child rows + ownership safely.
            let result = await supabaseClient.rpc('delete_survey', { p_survey_id: surveyId });
            if (!result.error) return result;

            // Alternate signature fallback.
            result = await supabaseClient.rpc('delete_survey', { survey_id: surveyId });
            if (!result.error) return result;

            // Preferred path for modern schema.
            result = await supabaseClient
                .from('surveys')
                .delete()
                .eq('id', surveyId)
                .eq('client_id', user.id)
                .select()
                .single();
            if (!result.error) return result;

            // Legacy fallback where surveys ownership may still be user_id.
            result = await supabaseClient
                .from('surveys')
                .delete()
                .eq('id', surveyId)
                .eq('user_id', user.id)
                .select()
                .single();
            return result;
        },

        getMyResponses: async () => {
            if (!isRealBackend) return { data: [], error: null };
            return await supabaseClient
                .from('survey_responses')
                .select('survey_id, created_at')
                .order('created_at', { ascending: false });
        },

        getClientSurveys: async () => {
            if (!isRealBackend) return { data: [], error: null };
            const user = await MergenAuth.getCurrentUser();
            if (!user) return { data: [], error: { message: 'Not logged in.' } };

            const byClientId = await supabaseClient
                .from('surveys')
                .select('*')
                .eq('client_id', user.id)
                .order('updated_at', { ascending: false });

            const byUserId = await supabaseClient
                .from('surveys')
                .select('*')
                .eq('user_id', user.id)
                .order('created_at', { ascending: false });

            // Merge both result sets so mixed legacy/modern rows are visible.
            const merged = new Map();
            if (!byClientId.error && Array.isArray(byClientId.data)) {
                byClientId.data.forEach((row) => merged.set(row.id, row));
            }
            if (!byUserId.error && Array.isArray(byUserId.data)) {
                byUserId.data.forEach((row) => merged.set(row.id, row));
            }

            if (merged.size > 0) {
                return { data: Array.from(merged.values()), error: null };
            }

            // Return the most useful error if both failed, otherwise empty data.
            if (byClientId.error && byUserId.error) return { data: [], error: byClientId.error };
            return { data: [], error: null };
        },

        getAssignments: async () => {
            if (!isRealBackend) return { data: [], error: null };
            const user = await MergenAuth.getCurrentUser();
            if (!user) return { data: [], error: { message: 'Not logged in.' } };

            // Step 1: fetch assignments only (more stable than relational select under mixed RLS states).
            const assignmentsResult = await supabaseClient
                .from('survey_assignments')
                .select('*')
                .eq('community_user_id', user.id)
                .order('created_at', { ascending: false });

            if (assignmentsResult.error || !Array.isArray(assignmentsResult.data)) {
                return assignmentsResult;
            }

            const assignments = assignmentsResult.data;
            const surveyIds = [...new Set(assignments.map((a) => a.survey_id).filter(Boolean))];
            if (!surveyIds.length) {
                return { data: assignments, error: null };
            }

            // Step 2: fetch surveys and merge client-side.
            const surveysResult = await supabaseClient
                .from('surveys')
                .select('*')
                .in('id', surveyIds);

            const surveyById = new Map();
            if (!surveysResult.error && Array.isArray(surveysResult.data)) {
                surveysResult.data.forEach((s) => surveyById.set(s.id, s));
            }

            const merged = assignments.map((a) => ({
                ...a,
                survey: surveyById.get(a.survey_id) || null
            }));

            return { data: merged, error: null };
        },

        getSurveyById: async (surveyId) => {
            if (!isRealBackend) return { data: null, error: null };
            return await supabaseClient.from('surveys').select('*').eq('id', surveyId).single();
        },

        getSurveyQuestions: async (surveyId) => {
            if (!isRealBackend) return { data: [], error: null };
            return await supabaseClient
                .from('survey_questions')
                .select('*')
                .eq('survey_id', surveyId)
                .order('order_index', { ascending: true });
        },

        startSurvey: async (surveyId) => {
            if (!isRealBackend) return { data: null, error: { message: 'Backend not configured.' } };
            return await supabaseClient.rpc('start_survey', { p_survey_id: surveyId });
        },

        submitSurvey: async (surveyId, answers, completionTimeSeconds, aiEvaluation = null) => {
            if (!isRealBackend) return { data: null, error: { message: 'Backend not configured.' } };
            const payload = {
                p_survey_id: surveyId,
                p_answers: answers,
                p_completion_time_seconds: completionTimeSeconds
            };

            const aiScore = Number(aiEvaluation?.qualityScore);
            const aiTrustDelta = Number(aiEvaluation?.recommendedTrustDelta);
            if (Number.isFinite(aiScore)) payload.p_ai_quality_score = Math.round(aiScore);
            if (Number.isFinite(aiTrustDelta)) payload.p_ai_trust_delta = Math.round(aiTrustDelta);

            // Newer RPC signature with AI hints.
            let result = await supabaseClient.rpc('submit_survey', payload);
            if (!result.error) return result;

            // Fallback for older DB function signatures.
            return await supabaseClient.rpc('submit_survey', {
                p_survey_id: surveyId,
                p_answers: answers,
                p_completion_time_seconds: completionTimeSeconds
            });
        },

        getRewards: async () => {
            if (!isRealBackend) return { data: [], error: null };
            return await supabaseClient
                .from('rewards')
                .select('*')
                .eq('active', true)
                .order('cost_credits', { ascending: true });
        },

        redeemReward: async (rewardId) => {
            if (!isRealBackend) return { data: null, error: { message: 'Backend not configured.' } };
            return await supabaseClient.rpc('redeem_reward', { p_reward_id: rewardId });
        },

        getCreditTransactions: async () => {
            if (!isRealBackend) return { data: [], error: null };
            return await supabaseClient
                .from('credit_transactions')
                .select('*')
                .order('created_at', { ascending: false });
        },

        getRedemptions: async () => {
            if (!isRealBackend) return { data: [], error: null };
            return await supabaseClient
                .from('reward_redemptions')
                .select('*, reward:rewards(*)')
                .order('created_at', { ascending: false });
        },

        getNotifications: async () => {
            if (!isRealBackend) return { data: [], error: null };
            return await supabaseClient
                .from('notifications')
                .select('*')
                .order('created_at', { ascending: false });
        },

        markNotificationsRead: async (ids) => {
            if (!isRealBackend) return { data: null, error: { message: 'Backend not configured.' } };
            if (!ids?.length) return { data: [], error: null };
            return await supabaseClient
                .from('notifications')
                .update({ is_read: true })
                .in('id', ids);
        }
    };

    const AI_ACTION_MAP = {
        '/api/ai/survey-assistant': 'survey-assistant',
        '/api/ai/generate-questions': 'survey-assistant',
        '/api/ai/score-response': 'score-response',
        '/api/ai/generate-report': 'generate-report'
    };

    async function callLocalAI(endpoint, payload) {
        const response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload || {})
        });

        if (!response.ok) {
            const text = await response.text().catch(() => '');
            throw new Error(`Local AI request failed (${response.status}): ${text || 'Unknown error'}`);
        }
        return response.json();
    }

    async function callSupabaseEdgeAI(endpoint, payload) {
        if (!isRealBackend) throw new Error('Supabase backend is not configured.');

        const action = AI_ACTION_MAP[endpoint];
        if (!action) throw new Error(`Unsupported AI endpoint: ${endpoint}`);

        const { data: sessionData } = await supabaseClient.auth.getSession();
        const accessToken = sessionData?.session?.access_token || SUPABASE_ANON_KEY;

        const controller = new AbortController();
        const timeoutMs = 8000;
        const timeout = setTimeout(() => controller.abort(), timeoutMs);
        let response;
        try {
            response = await fetch(`${SUPABASE_URL}/functions/v1/ai-assistant`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'apikey': SUPABASE_ANON_KEY,
                    'Authorization': `Bearer ${accessToken}`
                },
                body: JSON.stringify({
                    action,
                    payload: payload || {}
                }),
                signal: controller.signal
            });
        } finally {
            clearTimeout(timeout);
        }

        if (!response.ok) {
            const text = await response.text().catch(() => '');
            throw new Error(`Supabase AI request failed (${response.status}): ${text || 'Unknown error'}`);
        }
        return response.json();
    }

    const MergenAI = {
        request: async (endpoint, payload = {}) => {
            if (isRealBackend) {
                try {
                    const result = await callSupabaseEdgeAI(endpoint, payload);
                    return {
                        ...result,
                        transport: 'supabase-function'
                    };
                } catch (error) {
                    console.warn('MergenAI: Supabase Edge failed, trying local API fallback.', error.message);
                }
            }

            const localResult = await callLocalAI(endpoint, payload);
            return {
                ...localResult,
                transport: 'local-api'
            };
        }
    };

    window.supabaseClient = supabaseClient;
    window.MergenAuth = MergenAuth;
    window.MergenDB = MergenDB;
    window.MergenAI = MergenAI;
    window.isRealBackend = isRealBackend;
})();
