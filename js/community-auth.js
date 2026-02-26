let communityMode = 'signup';

document.addEventListener('DOMContentLoaded', () => {
    const params = new URLSearchParams(window.location.search);
    communityMode = params.get('mode') === 'login' ? 'login' : 'signup';
    switchCommunityTab(communityMode);

    initCommunitySignupEnhancements();
    document.getElementById('auth-form')?.addEventListener('submit', handleCommunitySubmit);
});

function getCommunityValue(id) {
    return document.getElementById(id)?.value?.trim() || '';
}

function getCommunityMetadata() {
    const name = document.querySelector('input[name="name"]')?.value?.trim() || '';
    const surname = document.querySelector('input[name="surname"]')?.value?.trim() || '';
    const fullName = [name, surname].filter(Boolean).join(' ') || 'Community Member';
    const jobSelect = document.getElementById('community-job-select')?.value || '';
    const jobOther = document.getElementById('community-job-other')?.value?.trim() || '';
    const jobTitle = jobSelect === 'Other (Write manually)' ? jobOther : jobSelect;
    const salaryRange = document.getElementById('community-salary-select')?.value || '';
    const region = document.getElementById('community-region-select')?.value || '';
    const selectedInterests = Array.from(document.querySelectorAll('input[name="interests"]:checked'))
        .map((item) => item.value)
        .slice(0, 3);
    const age = Number(document.querySelector('input[name="age"]')?.value || 0);
    const gender = document.querySelector('select[name="gender"]')?.value || '';
    const educationLevel = document.getElementById('community-education-select')?.value || '';
    const phone = document.querySelector('input[name="phone"]')?.value?.trim() || '';

    const financialRangeMap = {
        'under-700': 'Under 700 manat',
        '700-1500': '700 - 1500 manat',
        '1500-3000': '1500 - 3000 manat',
        '3000-5000': '3000 - 5000 manat',
        '5000-plus': '5000 manat +'
    };

    return {
        full_name: fullName,
        user_type: 'community',
        location_region: region,
        age_min: age || null,
        age_max: age || null,
        gender: gender || null,
        education_level: educationLevel || null,
        financial_range: financialRangeMap[salaryRange] || salaryRange,
        interests: selectedInterests
    };
}

function initCommunitySignupEnhancements() {
    const jobSelect = document.getElementById('community-job-select');
    const jobOther = document.getElementById('community-job-other');

    if (jobSelect && jobOther) {
        const syncJobOther = () => {
            const show = jobSelect.value === 'Other (Write manually)';
            jobOther.style.display = show ? 'block' : 'none';
            if (!show) jobOther.value = '';
        };
        jobSelect.addEventListener('change', syncJobOther);
        syncJobOther();
    }

    const interestBoxes = Array.from(document.querySelectorAll('input[name="interests"]'));
    const interestsNote = document.getElementById('community-interests-note');

    const syncInterests = () => {
        const selected = interestBoxes.filter((box) => box.checked);
        if (selected.length > 3) {
            const last = selected[selected.length - 1];
            if (last) last.checked = false;
            alert('Please choose up to 3 interests.');
        }

        const count = interestBoxes.filter((box) => box.checked).length;
        if (interestsNote) interestsNote.innerText = `${count} / 3 selected`;
    };

    interestBoxes.forEach((box) => box.addEventListener('change', syncInterests));
    syncInterests();
}

async function handleCommunitySubmit(event) {
    event.preventDefault();

    const email = (
        communityMode === 'login'
            ? getCommunityValue('community-login-email')
            : getCommunityValue('community-email-signup')
    ).toLowerCase();
    const password = getCommunityValue('community-password');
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
        submitBtn.innerText = communityMode === 'login' ? 'Signing in...' : 'Creating account...';

        let result;
        if (communityMode === 'login') {
            result = await MergenAuth.signIn(email, password);
        } else {
            const metadata = getCommunityMetadata();
            result = await MergenAuth.signUp(email, password, metadata);
        }

        if (result.error) {
            alert(result.error.message || 'Authentication failed.');
            return;
        }

        if (result.pendingVerification) {
            alert('Account created. Please verify your email, then log in.');
            switchCommunityTab('login');
            return;
        }

        if (communityMode !== 'login') {
            const profilePayload = getCommunityMetadata();
            await MergenDB.updateProfile(profilePayload);
        }

        window.location.href = 'community-dashboard.html';
    } catch (error) {
        console.error(error);
        alert('Authentication failed. Please try again.');
    } finally {
        submitBtn.disabled = false;
        submitBtn.style.opacity = '1';
        submitBtn.innerText = originalText;
    }
}

function switchCommunityTab(mode) {
    communityMode = mode === 'login' ? 'login' : 'signup';
    const isLogin = communityMode === 'login';

    const headerTitle = document.getElementById('auth-header-title');
    const headerDesc = document.getElementById('auth-header-desc');
    const submitBtn = document.getElementById('submit-btn');

    if (isLogin) {
        headerTitle.innerText = 'Welcome back';
        headerDesc.innerText = 'Log in to answer surveys and earn rewards.';
        submitBtn.innerText = 'Log In';

        document.querySelectorAll('.signup-only').forEach((el) => {
            el.style.display = 'none';
        });
        document.querySelectorAll('.login-only').forEach((el) => {
            el.style.display = 'block';
        });

        document.getElementById('tab-login')?.classList.add('active');
        document.getElementById('tab-signup')?.classList.remove('active');
    } else {
        headerTitle.innerText = 'Join the Community';
        headerDesc.innerText = 'Sign up to share your wisdom and get paid.';
        submitBtn.innerText = 'Join Community →';

        document.querySelectorAll('.login-only').forEach((el) => {
            el.style.display = 'none';
        });
        document.querySelectorAll('.signup-only').forEach((el) => {
            el.style.display = el.classList.contains('form-grid') ? 'grid' : 'block';
        });

        document.getElementById('tab-login')?.classList.remove('active');
        document.getElementById('tab-signup')?.classList.add('active');
    }
}

window.switchCommunityTab = switchCommunityTab;
