// js/auth.js — Complete authentication flows. 

import supabase from './supabase.js';
import { showToast, setLoading } from './ui.js';
import { generateUID, generateHotelID } from './utils.js';

// ─── Render Login / Signup View ───────────────────────────────────────────────
export function renderAuthView() {
  const root = document.getElementById('auth-root');
  root.innerHTML = `
    <div id="auth-view" style="display:flex; flex-direction:row; padding:0; height:100vh; width:100vw; overflow:hidden;">
      <!-- Imagery Half -->
      <div style="flex:1; display:none; @media(min-width: 768px){display:block;} background: url('https://images.unsplash.com/photo-1566073771259-6a8506099945?ixlib=rb-4.0.3&auto=format&fit=crop&w=1600&q=80') center/cover; position:relative;">
        <div style="position:absolute; inset:0; background: linear-gradient(135deg, rgba(14,13,22,0.1) 0%, rgba(14,13,22,0.8) 100%); mix-blend-mode: multiply;"></div>
      </div>
      
      <!-- Form Half -->
      <div style="flex:1; display:flex; flex-direction:column; justify-content:center; align-items:center; background: var(--bg-dark); position:relative;">
        <div class="auth-card" style="background: rgba(26, 24, 35, 0.6); backdrop-filter: blur(24px); -webkit-backdrop-filter: blur(24px); border: 1px solid var(--border); box-shadow: 0 24px 64px rgba(0,0,0,0.5); width: 100%; max-width: 440px;">
          <div style="display:flex; align-items:center; gap:0.75rem; margin-bottom:2rem;">
            <div class="auth-logo" style="box-shadow: var(--glow);">🏨</div>
            <div>
              <h1 style="font-size:1.75rem; font-weight:800; letter-spacing: -0.02em;">My-Hotel</h1>
              <p style="font-size:0.85rem; color:var(--text-muted); text-transform: uppercase; letter-spacing: 0.1em;">Elite Management</p>
            </div>
          </div>

          <!-- Tab toggle -->
          <div style="display:flex; background:var(--bg-lowest); border-radius:0.75rem; padding:4px; margin-bottom:1.5rem;">
            <button id="tab-login"  class="btn" style="flex:1; justify-content:center; background:linear-gradient(135deg, var(--primary), var(--primary-dark)); color:#000; font-weight:700;" onclick="authSwitchTab('login')">Login</button>
            <button id="tab-signup" class="btn btn-secondary" style="flex:1; justify-content:center; background:transparent; border:none;" onclick="authSwitchTab('signup')">Sign Up</button>
          </div>

          <!-- Login Form -->
          <form id="login-form" onsubmit="handleLogin(event)">
            <div class="form-group">
              <label class="form-label">Email Address</label>
              <input type="email" id="login-email" class="form-input" placeholder="concierge@myhotel.com" required autocomplete="email" />
              <span class="form-error" id="login-email-err"></span>
            </div>
            <div class="form-group">
              <label class="form-label">Password</label>
              <input type="password" id="login-password" class="form-input" placeholder="••••••••" required autocomplete="current-password" />
              <span class="form-error" id="login-password-err"></span>
            </div>
            <div style="text-align:right; margin-bottom:1.5rem;">
              <a href="#" onclick="showPasswordReset()" style="font-size:0.8rem; color:var(--primary); text-decoration:none; font-weight:600;">Recover Access</a>
            </div>
            <button type="submit" id="login-btn" class="btn btn-primary" style="width:100%; justify-content:center; padding: 0.875rem;">
              Authenticate
            </button>
            <p id="login-general-err" style="color:var(--danger); font-size:0.8rem; margin-top:0.75rem; text-align:center; display:none;"></p>
          </form>

          <!-- Signup Form -->
          <form id="signup-form" style="display:none;" onsubmit="handleSignup(event)">
            <div class="form-group">
              <label class="form-label">Full Name</label>
              <input type="text" id="signup-name" class="form-input" placeholder="John Smith" required autocomplete="name" />
              <span class="form-error" id="signup-name-err"></span>
            </div>
            <div class="form-group">
              <label class="form-label">Email Address</label>
              <input type="email" id="signup-email" class="form-input" placeholder="concierge@myhotel.com" required autocomplete="email" />
              <span class="form-error" id="signup-email-err"></span>
            </div>
            <div class="form-group">
              <label class="form-label">Password</label>
              <input type="password" id="signup-password" class="form-input" placeholder="Min 6 characters" required autocomplete="new-password" minlength="6" />
              <span class="form-error" id="signup-password-err"></span>
            </div>
            <button type="submit" id="signup-btn" class="btn btn-primary" style="width:100%; justify-content:center; padding: 0.875rem; margin-top: 1rem;">
              Initialize Profile
            </button>
            <p id="signup-general-err" style="color:var(--danger); font-size:0.8rem; margin-top:0.75rem; text-align:center; display:none;"></p>
          </form>
        </div>
      </div>
    </div>
  `;

  // Expose functions to window for inline handlers
  window.authSwitchTab = authSwitchTab;
  window.handleLogin = handleLogin;
  window.handleSignup = handleSignup;
  window.showPasswordReset = showPasswordReset;
}

function authSwitchTab(tab) {
  const loginForm = document.getElementById('login-form');
  const signupForm = document.getElementById('signup-form');
  const tabLogin = document.getElementById('tab-login');
  const tabSignup = document.getElementById('tab-signup');

  if (tab === 'login') {
    loginForm.style.display = 'block';
    signupForm.style.display = 'none';
    tabLogin.style.background = 'var(--primary)';
    tabLogin.style.color = 'white';
    tabSignup.style.background = 'transparent';
    tabSignup.style.color = 'var(--text-muted)';
  } else {
    loginForm.style.display = 'none';
    signupForm.style.display = 'block';
    tabSignup.style.background = 'var(--primary)';
    tabSignup.style.color = 'white';
    tabLogin.style.background = 'transparent';
    tabLogin.style.color = 'var(--text-muted)';
  }
}

// ─── Login Handler ────────────────────────────────────────────────────────────
async function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const btn = document.getElementById('login-btn');
  const errEl = document.getElementById('login-general-err');

  if (btn.disabled) return; // Guard against rapid clicks

  clearFormErrors('login');
  let valid = true;

  if (!email) { showFieldError('login-email-err', 'Email is required'); valid = false; }
  if (!password) { showFieldError('login-password-err', 'Pass is required'); valid = false; }
  if (!valid) return;

  btn.disabled = true;
  btn.innerHTML = '<span class="spin-sm"></span> Signing in…';

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  btn.disabled = false;
  btn.innerHTML = 'Sign In';

  if (error) {
    errEl.textContent = error.message;
    errEl.style.display = 'block';
    return;
  }

  errEl.style.display = 'none';
  // onAuthStateChange in app.js will handle redirect
}

// ─── Signup Handler ───────────────────────────────────────────────────────────
async function handleSignup(e) {
  e.preventDefault();
  const name = document.getElementById('signup-name').value.trim();
  const email = document.getElementById('signup-email').value.trim();
  const password = document.getElementById('signup-password').value;
  const btn = document.getElementById('signup-btn');
  const errEl = document.getElementById('signup-general-err');

  if (btn.disabled) return; // Guard against rapid clicks

  clearFormErrors('signup');
  let valid = true;

  if (!name) { showFieldError('signup-name-err', 'Full name is required'); valid = false; }
  if (!email) { showFieldError('signup-email-err', 'Email is required'); valid = false; }
  if (password.length < 6) { showFieldError('signup-password-err', 'Password must be at least 6 characters'); valid = false; }
  if (!valid) return;

  btn.disabled = true;
  btn.innerHTML = '<span class="spin-sm"></span> Creating account…';

  const uid = generateUID(8);

  // Pass full_name AND unique_user_id in metadata so the DB trigger can read them
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: name, unique_user_id: uid } },
  });

  btn.disabled = false;
  btn.innerHTML = 'Create Account';

  if (error) {
    errEl.textContent = error.message;
    errEl.style.display = 'block';
    return;
  }

  errEl.style.display = 'none';

  // Case 1: Email confirmation is DISABLED → session is active immediately
  if (data.session) {
    // Insert profile (session exists → auth.uid() works → RLS passes)
    await supabase.from('profiles').upsert({
      id: data.user.id,
      full_name: name,
      email,
      unique_user_id: uid,
    });
    showUserIDModal(uid, name);
    return;
  }

  // Case 2: Email confirmation is ENABLED → session is null after signUp.
  // The DB trigger (see README SQL) will auto-create the profile on email confirm.
  showCheckEmailScreen(email, uid, name);
}

// ─── Check Email Screen ────────────────────────────────────────────────────────
function showCheckEmailScreen(email, uid, name) {
  const root = document.getElementById('auth-root');
  root.innerHTML = `
    <div id="auth-view">
      <div class="auth-card" style="text-align:center;">
        <div style="font-size:3rem; margin-bottom:1rem;">📧</div>
        <h2 style="font-size:1.2rem; font-weight:800; margin-bottom:0.5rem;">Check your email!</h2>
        <p style="font-size:0.85rem; color:var(--text-muted); margin-bottom:1.25rem;">
          We sent a confirmation link to <strong style="color:var(--text-primary);">${email}</strong>.
          Click it to activate your account, then come back and log in.
        </p>
        <div style="margin-bottom:1.25rem;">
          <p style="font-size:0.78rem; color:var(--text-muted); margin-bottom:0.5rem;">Your User ID (save this!):</p>
          <span class="id-display">${uid}</span>
          <button class="btn btn-secondary btn-sm" style="margin-top:0.5rem;width:100%;justify-content:center;"
            onclick="navigator.clipboard.writeText('${uid}').then(()=>window.showToast('Copied!','success'))">
            📋 Copy User ID
          </button>
        </div>
        <p style="font-size:0.75rem; color:var(--text-muted); margin-bottom:1rem;">
          <strong>Tip:</strong> To skip email confirmation during testing:<br/>
          Supabase Dashboard → Authentication → Settings → disable <em>Email Confirmations</em>.
        </p>
        <button class="btn btn-primary" style="width:100%;justify-content:center;" onclick="backToLogin()">
          Back to Login
        </button>
      </div>
    </div>
  `;
  window.backToLogin = () => renderAuthView();
}

// ─── Show unique user ID after immediate signup ────────────────────────────────
function showUserIDModal(uid, name) {
  const root = document.getElementById('modals-root');
  root.innerHTML = `
    <div class="modal-backdrop" id="uid-modal">
      <div class="modal-box modal-sm" style="text-align:center;">
        <div style="font-size:3rem; margin-bottom:0.75rem;">🎉</div>
        <h2 style="font-size:1.2rem; font-weight:800; margin-bottom:0.5rem;">Welcome, ${name}!</h2>
        <p style="font-size:0.85rem; color:var(--text-muted); margin-bottom:1.25rem;">
          Your unique User ID is used by hotel owners to add you to their team. Save it!
        </p>
        <span class="id-display" id="uid-display">${uid}</span>
        <button class="btn btn-primary" style="margin-top:1rem; width:100%; justify-content:center;" onclick="copyUID('${uid}')">
          📋 Copy User ID
        </button>
        <button class="btn btn-secondary" style="margin-top:0.5rem; width:100%; justify-content:center;" onclick="closeUIDModal()">
          Continue to Login
        </button>
      </div>
    </div>
  `;
  window.copyUID = (id) => {
    navigator.clipboard.writeText(id).then(() => showToast('User ID copied!', 'success'));
  };
  window.closeUIDModal = () => {
    document.getElementById('uid-modal').remove();
    authSwitchTab('login');
  };
}

// ─── Password Reset ───────────────────────────────────────────────────────────
async function showPasswordReset() {
  const email = document.getElementById('login-email').value.trim() ||
    prompt('Enter your email address for password reset:');
  if (!email) return;

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin + '/#reset-password',
  });

  if (error) {
    showToast('Password reseting failed: ' + error.message, 'error');
  } else {
    showToast('Password reset email sent! Please check your inbox.', 'success');
  }
}

// ─── Pending / Join Views ─────────────────────────────────────────────────────
export function renderPendingView(hotelName, userInfo) {
  const root = document.getElementById('auth-root');
  root.innerHTML = `
    <div id="pending-view">
      <div class="pending-card">
        <div style="font-size:3rem; margin-bottom:1rem;">⏳</div>
        <h2 style="font-size:1.2rem; font-weight:800; margin-bottom:0.5rem;">Pending Approval</h2>
        <p style="font-size:0.875rem; color:var(--text-muted); margin-bottom:1.25rem;">
          Your request to join <strong style="color:var(--text-primary);">${hotelName || 'the hotel'}</strong> is awaiting approval from the owner.
        </p>
        <p style="font-size:0.78rem; color:var(--text-muted); margin-bottom:1rem;">
          Your User ID: <span class="id-display" style="display:inline-block; padding:0.25rem 0.75rem; font-size:0.9rem;">${userInfo.unique_user_id}</span>
        </p>
        <button class="btn btn-secondary" onclick="handleLogout()" style="width:100%; justify-content:center;">Logout</button>
      </div>
    </div>
  `;
  window.handleLogout = logout;
}

export function renderJoinView(userInfo) {
  const root = document.getElementById('auth-root');
  root.innerHTML = `
    <div id="join-view">
      <div class="pending-card">
        <div class="auth-logo" style="margin:0 auto 1.25rem;">🏨</div>
        <h2 style="font-size:1.2rem; font-weight:800; margin-bottom:0.375rem;">Join a Hotel</h2>
        <p style="font-size:0.8rem; color:var(--text-muted); margin-bottom:1.25rem;">
          You are not currently assigned to any hotel. Enter a Hotel ID to send a join request.<br/>
          Your User ID: <strong style="color:var(--primary);">${userInfo.unique_user_id}</strong>
        </p>
        <form id="join-form" onsubmit="handleJoinHotel(event)">
          <div class="form-group">
            <label class="form-label">Hotel ID (6 characters)</label>
            <input type="text" id="join-hotel-id" class="form-input" placeholder="e.g. A1B2C3" maxlength="6" required
              style="text-transform:uppercase; letter-spacing:0.1em; font-size:1.1rem;" />
            <span class="form-error" id="join-hotel-id-err"></span>
          </div>
          <div class="form-group">
            <label class="form-label">Requested Role</label>
            <select id="join-role" class="form-input" required>
              <option value="waiter">Waiter</option>
              <option value="cook">Cook</option>
            </select>
          </div>
          <button type="submit" id="join-btn" class="btn btn-primary" style="width:100%; justify-content:center;">
            Send Join Request
          </button>
          <p id="join-err" style="color:var(--danger); font-size:0.8rem; margin-top:0.75rem; text-align:center; display:none;"></p>
        </form>
        <button class="btn btn-secondary" onclick="handleLogout()" style="width:100%; justify-content:center; margin-top:0.75rem;">Logout</button>
      </div>
    </div>
  `;
  window.handleJoinHotel = (e) => handleJoinHotel(e, userInfo);
  window.handleLogout = logout;
}

async function handleJoinHotel(e, userInfo) {
  e.preventDefault();
  const hotelCode = document.getElementById('join-hotel-id').value.trim().toUpperCase();
  const role = document.getElementById('join-role').value;
  const btn = document.getElementById('join-btn');
  const errEl = document.getElementById('join-err');

  clearFormErrors('join');
  if (hotelCode.length !== 6) {
    showFieldError('join-hotel-id-err', 'Hotel ID must be exactly 6 characters');
    return;
  }

  btn.disabled = true;
  btn.innerHTML = '<span class="spin-sm"></span> Sending…';

  // Find hotel by unique_hotel_id
  const { data: hotel, error: hotelErr } = await supabase
    .from('hotels')
    .select('id, name')
    .eq('unique_hotel_id', hotelCode)
    .maybeSingle();

  if (hotelErr || !hotel) {
    btn.disabled = false;
    btn.innerHTML = 'Send Join Request';
    errEl.textContent = 'Hotel not found. Please check the Hotel ID.';
    errEl.style.display = 'block';
    return;
  }

  // Insert pending membership
  const { error: memberErr } = await supabase.from('team_members').insert({
    hotel_id: hotel.id,
    user_id: userInfo.id,
    role,
    status: 'pending',
  });

  btn.disabled = false;
  btn.innerHTML = 'Send Join Request';

  if (memberErr) {
    if (memberErr.code === '23505') {
      errEl.textContent = 'You have already sent a request to this hotel.';
    } else {
      errEl.textContent = memberErr.message;
    }
    errEl.style.display = 'block';
    return;
  }

  showToast(`Join request sent to ${hotel.name}!`, 'success');
  renderPendingView(hotel.name, userInfo);
}

// ─── Logout ───────────────────────────────────────────────────────────────────
export async function logout() {
  await supabase.auth.signOut();
  window.location.reload();
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function showFieldError(id, msg) {
  const el = document.getElementById(id);
  if (el) { el.textContent = msg; el.classList.add('visible'); }
}

function clearFormErrors(prefix) {
  document.querySelectorAll(`[id^="${prefix}-"][id$="-err"]`).forEach(el => {
    el.textContent = '';
    el.classList.remove('visible');
    el.style.display = '';
  });
  const genErr = document.getElementById(`${prefix}-general-err`);
  if (genErr) genErr.style.display = 'none';
}
