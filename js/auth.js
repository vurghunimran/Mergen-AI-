let currentMode = 'signup';

document.addEventListener('DOMContentLoaded', () => {
    const params = new URLSearchParams(window.location.search);
    currentMode = params.get('mode') === 'login' ? 'login' : 'signup';
    switchTab(currentMode);
    initClientSignupEnhancements();

    const form = document.getElementById('auth-form');
    form?.addEventListener('submit', handleClientAuthSubmit);
});

function getInputValue(selector) {
    return document.querySelector(selector)?.value?.trim() || '';
}

function buildClientMetadata() {
    const firstName = getInputValue('input[name="firstName"]');
    const lastName = getInputValue('input[name="lastName"]');
    const company = getInputValue('input[name="company"]');
    const userTypeTier = getInputValue('#client-type-select') || 'sme';
    const industry = getInputValue('select[name="industry"]');
    const positionSelect = getInputValue('#client-position-select');
    const positionOther = getInputValue('#client-position-other');
    const position = positionSelect === 'Other (Write manually)' ? positionOther : positionSelect;

    const fullName = [firstName, lastName].filter(Boolean).join(' ') || company || 'Client User';
    return {
        full_name: fullName,
        user_type: 'client',
        client_tier: userTypeTier,
        industry: industry,
        position: position
    };
}

function initClientSignupEnhancements() {
    const positionSelect = document.getElementById('client-position-select');
    const positionOther = document.getElementById('client-position-other');
    if (!positionSelect || !positionOther) return;

    const syncOtherInput = () => {
        const show = positionSelect.value === 'Other (Write manually)';
        positionOther.style.display = show ? 'block' : 'none';
        if (!show) positionOther.value = '';
    };

    positionSelect.addEventListener('change', syncOtherInput);
    syncOtherInput();
}

async function handleClientAuthSubmit(event) {
    event.preventDefault();

    const email = getInputValue('#email').toLowerCase();
    const password = getInputValue('#password');
    const submitBtn = document.getElementById('submit-btn');
    const originalText = submitBtn.innerText;

    if (!email || !password) {
        alert('Please enter email and password.');
        return;
    }

    if (!window.MergenAuth || !MergenAuth.isConfigured()) {
        alert('Supabase is not configured. Add your project URL and anon key in js/supabase-config.js.');
        return;
    }

    try {
        submitBtn.disabled = true;
        submitBtn.style.opacity = '0.75';
        submitBtn.innerText = currentMode === 'login' ? 'Signing in...' : 'Creating account...';

        let result;
        if (currentMode === 'login') {
            result = await MergenAuth.signIn(email, password);
        } else {
            result = await MergenAuth.signUp(email, password, buildClientMetadata());
        }

        if (result.error) {
            alert(result.error.message || 'Authentication failed.');
            return;
        }

        if (result.pendingVerification) {
            alert('Account created. Please verify your email, then log in.');
            switchTab('login');
            return;
        }

        window.location.href = 'client-dashboard.html';
    } catch (error) {
        console.error(error);
        alert('Authentication failed. Please try again.');
    } finally {
        submitBtn.disabled = false;
        submitBtn.style.opacity = '1';
        submitBtn.innerText = originalText;
    }
}

function switchTab(mode) {
    currentMode = mode === 'login' ? 'login' : 'signup';
    const isLogin = currentMode === 'login';

    const headerTitle = document.getElementById('auth-header-title');
    const headerDesc = document.getElementById('auth-header-desc');
    const submitBtn = document.getElementById('submit-btn');

    if (isLogin) {
        headerTitle.innerText = 'Welcome back';
        headerDesc.innerText = 'Enter your details.';
        submitBtn.innerText = 'Log In';

        document.querySelectorAll('.signup-only').forEach((el) => {
            el.style.display = 'none';
        });

        document.getElementById('tab-login')?.classList.add('active');
        document.getElementById('tab-signup')?.classList.remove('active');
    } else {
        headerTitle.innerText = 'Create client account';
        headerDesc.innerText = 'Start gathering data-driven insights in minutes.';
        submitBtn.innerText = 'Create Account';

        document.querySelectorAll('.signup-only').forEach((el) => {
            el.style.display = el.classList.contains('form-grid') ? 'grid' : 'block';
        });

        document.getElementById('tab-login')?.classList.remove('active');
        document.getElementById('tab-signup')?.classList.add('active');
    }
}

window.switchTab = switchTab;
