// js/ui.js — UI state, toast, modals, and loading overlay management

// ─── Global App State ─────────────────────────────────────────────────────────
export const AppState = {
  user: null,
  profile: null,
  hotel: null,
  membership: null, // { role, status, hotel_id }
  activeTab: null,
};

// ─── Loading Overlay ──────────────────────────────────────────────────────────
export function setLoading(show) {
  const overlay = document.getElementById('loading-overlay');
  if (!overlay) return;
  if (show) {
    overlay.classList.remove('hidden');
    overlay.style.display = 'flex'; // Ensure it's visible if hidden class is removed
  } else {
    overlay.classList.add('hidden');
    overlay.style.display = 'none'; // Force hide
  }
}

// ─── Toast Notifications ──────────────────────────────────────────────────────
const TOAST_ICONS = { success: '✅', error: '❌', warning: '⚠️', info: '💡' };

export function showToast(message, type = 'info', duration = 4000) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  // Max 3 toasts
  while (container.children.length >= 3) container.removeChild(container.firstChild);

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<span class="toast-icon">${TOAST_ICONS[type] || 'ℹ️'}</span><span>${message}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('removing');
    setTimeout(() => toast.remove(), 320);
  }, duration);
}

// Expose to window for inline onclick handlers
window.showToast = showToast;

// ─── Confirm Modal ────────────────────────────────────────────────────────────
export function showConfirm({ title, message, icon = '⚠️', confirmText = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modals-root');
    const id = 'confirm-modal-' + Date.now();
    const div = document.createElement('div');
    div.className = 'modal-backdrop';
    div.id = id;
    div.innerHTML = `
      <div class="modal-box modal-sm">
        <div class="confirm-modal">
          <div class="confirm-icon">${icon}</div>
          <h2>${title}</h2>
          <p>${message}</p>
          <div class="confirm-actions">
            <button class="btn btn-secondary" id="${id}-cancel">Cancel</button>
            <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="${id}-ok">${confirmText}</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(div);

    const cleanup = (result) => { div.remove(); resolve(result); };
    div.querySelector(`#${id}-cancel`).addEventListener('click', () => cleanup(false));
    div.querySelector(`#${id}-ok`).addEventListener('click', () => cleanup(true));
    div.addEventListener('click', (e) => { if (e.target === div) cleanup(false); });

    const escHandler = (e) => { if (e.key === 'Escape') { cleanup(false); document.removeEventListener('keydown', escHandler); } };
    document.addEventListener('keydown', escHandler);
  });
}

// ─── Modal Helper ─────────────────────────────────────────────────────────────
export function openModal(htmlContent, { wide = false, small = false } = {}) {
  const root = document.getElementById('modals-root');
  const id = 'modal-' + Date.now();
  const sizeClass = wide ? 'modal-wide' : small ? 'modal-sm' : '';
  root.insertAdjacentHTML('beforeend', `
    <div class="modal-backdrop" id="${id}">
      <div class="modal-box ${sizeClass}">
        ${htmlContent}
      </div>
    </div>
  `);

  const backdrop = document.getElementById(id);
  const box = backdrop.querySelector('.modal-box');

  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeModal(id); });

  const escHandler = (e) => { if (e.key === 'Escape') { closeModal(id); document.removeEventListener('keydown', escHandler); } };
  document.addEventListener('keydown', escHandler);

  const focusable = box.querySelectorAll('button, input, select, textarea, a[href]');
  if (focusable.length) focusable[0].focus();

  return id;
}

export function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.remove();
}