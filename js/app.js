// js/app.js — Main entry, SPA router, auth state management

import supabase from './supabase.js';
import { renderAuthView, renderPendingView, renderJoinView, logout } from './auth.js';
import { initOwnerDashboard } from './owner.js';
import { initWaiterDashboard } from './waiter.js';
import { initCookDashboard } from './cook.js';
import { initPWA } from './pwa.js';

import { AppState, setLoading, showToast, showConfirm, openModal, closeModal } from './ui.js';
import { generateUID, generateHotelID } from './utils.js';


// ─── Sidebar Navigation Setup ─────────────────────────────────────────────────
const NAV_ITEMS = {
  owner: [
    { id: 'overview', icon: '📊', label: 'Overview' },
    { id: 'floorplan', icon: '🗺️', label: 'Floor Plan' },
    { id: 'menu', icon: '🍽️', label: 'Menu' },
    { id: 'tables', icon: '🪑', label: 'Tables' },
    { id: 'team', icon: '👥', label: 'Team' },
    { id: 'orders', icon: '📋', label: 'Orders' },
    { id: 'reports', icon: '📈', label: 'Reports' },
    { id: 'settings', icon: '⚙️', label: 'Settings' },
  ],
  waiter: [
    { id: 'floorplan', icon: '🗺️', label: 'Floor Plan' },
    { id: 'myorders', icon: '📋', label: 'My Orders' },
  ],
  cook: [
    { id: 'queue', icon: '🍳', label: 'Order Queue' },
  ],
};

function buildSidebar(role, activeTab, onNavigate) {
  const nav = document.getElementById('sidebar-nav');
  const mobile = document.getElementById('mobile-tab-bar');
  const items = NAV_ITEMS[role] || [];

  nav.innerHTML = items.map(item => `
    <div class="nav-item ${item.id === activeTab ? 'active' : ''}" data-tab="${item.id}">
      <span class="nav-icon">${item.icon}</span>
      <span class="nav-label">${item.label}</span>
    </div>
  `).join('');

  mobile.innerHTML = items.slice(0, 5).map(item => `
    <div class="mobile-tab ${item.id === activeTab ? 'active' : ''}" data-tab="${item.id}">
      <span class="tab-icon">${item.icon}</span>
      <span>${item.label}</span>
    </div>
  `).join('');

  nav.querySelectorAll('.nav-item').forEach(el => el.addEventListener('click', () => onNavigate(el.dataset.tab)));
  mobile.querySelectorAll('.mobile-tab').forEach(el => el.addEventListener('click', () => onNavigate(el.dataset.tab)));
}

function setActiveNav(tabId) {
  document.querySelectorAll('.nav-item, .mobile-tab').forEach(el => {
    el.classList.toggle('active', el.dataset.tab === tabId);
  });
}

// ─── App Shell ────────────────────────────────────────────────────────────────
function showAppShell(profile, hotel, membership) {
  document.getElementById('auth-root').innerHTML = '';
  const shell = document.getElementById('app-shell');
  shell.style.display = 'flex';

  // Topbar hotel tag
  if (hotel) document.getElementById('topbar-hotel-tag').textContent = hotel.name;

  // Sidebar info
  const initials = (profile.full_name || 'U').split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
  document.getElementById('sidebar-avatar').textContent = initials;
  document.getElementById('sidebar-user-name').textContent = profile.full_name;
  document.getElementById('sidebar-user-role').textContent = membership.role;
  document.getElementById('sidebar-hotel-name').textContent = hotel?.name || 'My-Hotel';
  document.getElementById('sidebar-logo').textContent = (hotel?.name || 'M')[0].toUpperCase();

  // Toggle sidebar
  const sidebar = document.getElementById('sidebar');
  const main = document.getElementById('main-content');
  document.getElementById('toggle-sidebar-btn').addEventListener('click', () => {
    sidebar.classList.toggle('collapsed');
    main.classList.toggle('sidebar-collapsed');
  });

  // ─── Theme Toggle ─────────────────────────────────────────────────────────
  const themeBtn = document.getElementById('theme-toggle-btn');
  const applyTheme = (theme) => {
    const html = document.documentElement;
    if (theme === 'light') {
      html.setAttribute('data-theme', 'light');
      themeBtn.textContent = '☀️';
      themeBtn.title = 'Switch to Dark Mode';
    } else {
      html.removeAttribute('data-theme');
      themeBtn.textContent = '🌙';
      themeBtn.title = 'Switch to Light Mode';
    }
    localStorage.setItem('mh-theme', theme);
  };
  // Apply correct icon on load
  const currentTheme = localStorage.getItem('mh-theme') || 'dark';
  applyTheme(currentTheme);
  // Toggle on click
  themeBtn.addEventListener('click', () => {
    const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
    applyTheme(isDark ? 'light' : 'dark');
  });

  // Logout
  document.getElementById('logout-btn').addEventListener('click', async () => {
    const ok = await showConfirm({ title: 'Logout', message: 'Are you sure you want to logout?', confirmText: 'Logout', danger: true });
    if (ok) logout();
  });

  // Store state
  AppState.profile = profile;
  AppState.hotel = hotel;
  AppState.membership = membership;
  AppState.user = profile;

  const role = membership.role;

  // Router
  function navigate(tabId) {
    AppState.activeTab = tabId;
    setActiveNav(tabId);
    const titles = { overview: 'Overview', floorplan: 'Floor Plan', menu: 'Menu', tables: 'Tables', team: 'Team', orders: 'Orders', reports: 'Reports', settings: 'Settings', myorders: 'My Orders', queue: 'Order Queue' };
    document.getElementById('page-title').textContent = titles[tabId] || tabId;
    window.location.hash = tabId;

    if (role === 'owner') renderOwnerTab(tabId);
    else if (role === 'waiter') renderWaiterTab(tabId);
    else if (role === 'cook') renderCookTab(tabId);
  }

  // Build sidebar
  const defaultTab = NAV_ITEMS[role]?.[0]?.id || 'overview';
  buildSidebar(role, defaultTab, navigate);
  navigate(defaultTab);
}

let ownerModule, waiterModule, cookModule;

async function renderOwnerTab(tabId) {
  if (!ownerModule) ownerModule = await import('./owner.js');
  ownerModule.renderTab(tabId);
}
async function renderWaiterTab(tabId) {
  if (!waiterModule) waiterModule = await import('./waiter.js');
  waiterModule.renderTab(tabId);
}
async function renderCookTab(tabId) {
  if (!cookModule) cookModule = await import('./cook.js');
  cookModule.renderTab(tabId);
}

// ─── Auth State Handler ───────────────────────────────────────────────────────
async function handleAuthState(session) {
  console.log('[My-Hotel] Handling auth state:', session ? 'Session found' : 'No session');
  try {
    if (!session) {
      setLoading(false);
      renderAuthView();
      return;
    }

    // Load profile
    const { data: profile, error: profileErr } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', session.user.id)
      .maybeSingle();

    if (profileErr || !profile) {
      // Profile missing — user just confirmed email, try to create it from signup metadata
      const meta = session.user.user_metadata || {};
      if (meta.full_name && meta.unique_user_id) {
        const { data: created, error: createErr } = await supabase.from('profiles').upsert({
          id: session.user.id,
          full_name: meta.full_name,
          email: session.user.email,
          unique_user_id: meta.unique_user_id,
        }).select().single();
        if (!createErr && created) {
          return handleAuthState(session); // retry with profile now existing
        }
      }
      setLoading(false);
      renderAuthView();
      return;
    }

    // Load membership (approved or pending)
    const { data: memberships } = await supabase
      .from('team_members')
      .select('*, hotels(*)')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false });

    const approved = memberships?.find(m => m.status === 'approved');
    const pending = memberships?.find(m => m.status === 'pending');

    setLoading(false);

    if (approved) {
      const hotel = approved.hotels;
      showAppShell(profile, hotel, { role: approved.role, status: 'approved', hotel_id: hotel.id, id: approved.id });
      initPWA(profile, approved.role);
    } else if (pending) {
      renderPendingView(pending.hotels?.name, profile);
    } else {
      // Check if user is an owner of any hotel
      const { data: ownedHotel } = await supabase
        .from('hotels')
        .select('*')
        .eq('owner_id', profile.id)
        .maybeSingle();

      if (ownedHotel) {
        // Ensure owner membership record exists
        const { data: ownerMembership } = await supabase
          .from('team_members')
          .select('*')
          .eq('hotel_id', ownedHotel.id)
          .eq('user_id', profile.id)
          .maybeSingle();

        if (!ownerMembership) {
          await supabase.from('team_members').insert({
            hotel_id: ownedHotel.id,
            user_id: profile.id,
            role: 'owner',
            status: 'approved',
          });
        }

        showAppShell(profile, ownedHotel, { role: 'owner', status: 'approved', hotel_id: ownedHotel.id });
        initPWA(profile, 'owner');
      } else {
        console.log('[My-Hotel] User does not own any hotel, rendering no-hotel view.');
        // No hotel — show join or create hotel
        renderNoHotelView(profile);
      }
    }
  } catch (err) {
    console.error('[My-Hotel] Auth state handler failed:', err);
    showToast('An initialization error occurred. Please refresh.', 'error');
    renderAuthView(); // Ensure auth view is shown on error
  } finally {
    setLoading(false);
  }
}

function renderNoHotelView(profile) {
  const root = document.getElementById('auth-root');
  root.innerHTML = `
    <div id="join-view">
      <div class="pending-card" style="max-width:480px;">
        <div style="font-size:2.5rem; margin-bottom:1rem;">🏨</div>
        <h2 style="font-size:1.2rem; font-weight:800; margin-bottom:0.375rem;">Welcome, ${profile.full_name}!</h2>
        <p style="font-size:0.85rem; color:var(--text-muted); margin-bottom:0.375rem;">
          Your User ID: <strong style="color:var(--primary);">${profile.unique_user_id}</strong>
        </p>
        <p style="font-size:0.8rem; color:var(--text-muted); margin-bottom:1.5rem;">
          You are not assigned to any hotel. You can create your own hotel or join an existing one.
        </p>
        <div style="display:flex; gap:0.75rem; justify-content:center; margin-bottom:1.5rem;">
          <button class="btn btn-primary" onclick="showCreateHotel()">🏗️ Create Hotel</button>
          <button class="btn btn-secondary" onclick="showJoinHotelPanel()">🔗 Join Hotel</button>
        </div>
        <div id="no-hotel-panel"></div>
        <button class="btn btn-secondary" onclick="handleLogout()" style="width:100%; justify-content:center; margin-top:0.75rem;">Logout</button>
      </div>
    </div>
  `;

  window.handleLogout = logout;

  window.showCreateHotel = () => {
    document.getElementById('no-hotel-panel').innerHTML = `
      <form id="create-hotel-form" onsubmit="handleCreateHotel(event)">
        <div class="form-group">
          <label class="form-label">Hotel Name</label>
          <input type="text" id="ch-name" class="form-input" placeholder="Grand Palace Hotel" required />
        </div>
        <div class="form-group">
          <label class="form-label">Address (optional)</label>
          <input type="text" id="ch-address" class="form-input" placeholder="123 Main St, City" />
        </div>
        <div class="form-group">
          <label class="form-label">Currency</label>
          <select id="ch-currency" class="form-input">
            <option value="INR">INR ₹</option>
            <option value="USD">USD $</option>
            <option value="EUR">EUR €</option>
            <option value="GBP">GBP £</option>
          </select>
        </div>
        <button type="submit" id="ch-btn" class="btn btn-primary" style="width:100%; justify-content:center;">Create Hotel</button>
        <p id="ch-err" style="color:var(--danger); font-size:0.8rem; margin-top:0.5rem; display:none;"></p>
      </form>
    `;
    window.handleCreateHotel = (e) => createHotel(e, profile);
  };

  window.showJoinHotelPanel = () => {
    const { renderJoinView: _rjv } = window._authModule || {};
    import('./auth.js').then(m => m.renderJoinView(profile));
  };
}

async function createHotel(e, profile) {
  e.preventDefault();
  const name = document.getElementById('ch-name').value.trim();
  const address = document.getElementById('ch-address').value.trim();
  const currency = document.getElementById('ch-currency').value;
  const btn = document.getElementById('ch-btn');
  const errEl = document.getElementById('ch-err');

  btn.disabled = true;
  btn.innerHTML = '<span class="spin-sm"></span> Creating…';

  const hotelId = generateHotelID();

  const { data: hotel, error } = await supabase.from('hotels').insert({
    name, address, currency,
    owner_id: profile.id,
    unique_hotel_id: hotelId,
  }).select().single();

  if (error) {
    btn.disabled = false;
    btn.innerHTML = 'Create Hotel';
    errEl.textContent = error.message;
    errEl.style.display = 'block';
    return;
  }

  // Create owner membership
  await supabase.from('team_members').insert({
    hotel_id: hotel.id,
    user_id: profile.id,
    role: 'owner',
    status: 'approved',
  });

  showToast(`Hotel "${name}" created! ID: ${hotelId}`, 'success', 8000);
  showAppShell(profile, hotel, { role: 'owner', status: 'approved', hotel_id: hotel.id });
  initPWA(profile, 'owner');
}

// ─── Bootstrap ────────────────────────────────────────────────────────────────
async function bootstrap() {
  setLoading(true);

  // Register service worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/service-worker.js').catch(console.warn);
  }

  console.log('[My-Hotel] Bootstrapping app...');

  // Single source of truth for auth state
  // onAuthStateChange fires INITIAL_SESSION immediately on sub in Supabase v2
  supabase.auth.onAuthStateChange(async (event, session) => {
    console.log(`[My-Hotel] Auth event: ${event}`, session ? 'User logged in' : 'No session');

    if (event === 'PASSWORD_RECOVERY') {
      showPasswordUpdateModal();
      return;
    }

    if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
      await handleAuthState(session);
    } else if (event === 'SIGNED_OUT') {
      // Prevent infinite reload loop by checking if we're already on auth view
      const shell = document.getElementById('app-shell');
      if (shell && shell.style.display !== 'none') {
        window.location.reload();
      } else {
        setLoading(false);
        renderAuthView();
      }
    } else if (event === 'TOKEN_REFRESHED') {
      // No action needed
    } else if (event === 'USER_UPDATED') {
      showToast('Profile updated!', 'success');
    }
  });

  // safety timeout to prevent infinite loader hang
  setTimeout(() => {
    const loader = document.getElementById('loading-overlay');
    if (loader && loader.style.display !== 'none') {
      console.warn('[My-Hotel] Loader took too long, forcing hide.');
      setLoading(false);
    }
  }, 12000);
}

bootstrap();
