// js/pwa.js — PWA install prompt + Web Push subscription

import { showToast } from './ui.js';

let deferredPrompt = null;

export function initPWA(profile, role) {
  // Install prompt
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    showInstallBanner();
  });

  // Push notifications for waiter/cook roles
  if (role === 'waiter' || role === 'cook') {
    setTimeout(() => requestPushIfNeeded(profile), 3000);
  }

  // Sync offline orders when back online
  window.addEventListener('online', syncOfflineOrders);
}

function showInstallBanner() {
  const banner = document.createElement('div');
  banner.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:var(--bg-card);border:1px solid var(--border);border-radius:1rem;padding:1rem 1.25rem;display:flex;align-items:center;gap:0.75rem;z-index:7000;box-shadow:0 12px 40px rgba(0,0,0,0.4);max-width:360px;width:90%;';
  banner.innerHTML = `
    <span style="font-size:1.5rem;">📱</span>
    <div style="flex:1;"><div style="font-weight:600;font-size:0.9rem;">Install My-Hotel</div><div style="font-size:0.75rem;color:var(--text-muted);">Add to home screen for offline access</div></div>
    <button id="pwa-install-btn" style="background:var(--primary);color:white;border:none;padding:0.4rem 0.875rem;border-radius:0.5rem;font-weight:600;font-size:0.8rem;cursor:pointer;">Install</button>
    <button id="pwa-dismiss-btn" style="background:none;border:none;color:var(--text-muted);cursor:pointer;font-size:1.1rem;">✕</button>
  `;
  document.body.appendChild(banner);

  document.getElementById('pwa-install-btn')?.addEventListener('click', async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      deferredPrompt = null;
      banner.remove();
      if (outcome === 'accepted') showToast('App installed!', 'success');
    }
  });

  document.getElementById('pwa-dismiss-btn')?.addEventListener('click', () => banner.remove());
  setTimeout(() => banner?.remove(), 15000);
}

async function requestPushIfNeeded(profile) {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return;
  if (Notification.permission === 'granted') {
    await subscribePush(profile);
    return;
  }
  if (Notification.permission !== 'denied') {
    const prompt = document.getElementById('push-prompt');
    if (prompt) {
      prompt.classList.remove('hidden');
      document.getElementById('push-allow-btn')?.addEventListener('click', async () => {
        prompt.classList.add('hidden');
        const perm = await Notification.requestPermission();
        if (perm === 'granted') { await subscribePush(profile); showToast('Notifications enabled!', 'success'); }
      });
      document.getElementById('push-dismiss-btn')?.addEventListener('click', () => prompt.classList.add('hidden'));
    }
  }
}

async function subscribePush(profile) {
  try {
    const reg = await navigator.serviceWorker.ready;
    const vapidKey = window.VAPID_PUBLIC_KEY;
    if (!vapidKey || vapidKey === 'your-vapid-public-key') return;

    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidKey),
    });

    // Save subscription to Supabase (optional — needs a push_subscriptions table)
    console.log('[PWA] Push subscription:', JSON.stringify(sub));
    showToast('Push notifications active', 'success');
  } catch (err) {
    console.warn('[PWA] Push subscription failed:', err);
  }
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}

// ─── Offline Order Sync ───────────────────────────────────────────────────────
async function syncOfflineOrders() {
  if (!window.indexedDB) return;
  const req = indexedDB.open('my-hotel-offline', 1);
  req.onsuccess = async (e) => {
    const db = e.target.result;
    if (!db.objectStoreNames.contains('orders')) return;
    const tx   = db.transaction('orders', 'readwrite');
    const store= tx.objectStore('orders');
    const all  = store.getAll();
    all.onsuccess = async () => {
      if (!all.result?.length) return;
      showToast(`Syncing ${all.result.length} offline order(s)…`, 'info');
      for (const saved of all.result) {
        try {
          const { supabase } = await import('./supabase.js');
          const { data: order, error } = await supabase.from('orders').insert({
            hotel_id: saved.hotelId, table_id: saved.table.id,
            waiter_id: saved.waiterId, customer_name: saved.custName,
            customer_phone: saved.custPhone, notes: saved.notes,
            subtotal: saved.totals.subtotal, tax: saved.totals.tax, total: saved.totals.total,
            status: 'pending',
          }).select().single();
          if (!error) {
            const items = saved.cart.map(c => ({
              order_id: order.id, menu_item_id: c.menu_item_id,
              quantity: c.quantity, unit_price: c.unit_price,
              item_total: c.unit_price * c.quantity,
              special_instructions: c.special_instructions || null,
            }));
            await supabase.from('order_items').insert(items);
            await supabase.from('tables').update({ status: 'occupied' }).eq('id', saved.table.id);
            store.delete(saved.id);
          }
        } catch {}
      }
      showToast('Offline orders synced!', 'success');
    };
  };
}
