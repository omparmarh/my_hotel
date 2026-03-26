// js/cook.js — Cook dashboard (Order Queue with Kanban columns)

import supabase from './supabase.js';
import { AppState, showToast } from './ui.js';
import { subscribeOrders } from './realtime.js';
import { formatCurrency } from './print.js';

let timers   = {};
let realtimeInited = false;
const CHIME_B64 = 'data:audio/wav;base64,UklGRl9vT19XQVZFZm10IBAAAA' +
  'ABAAgAESsAACJWAAABAAEAWAoAAGluZm8AAAAPAAAABAAAAEwAAABMAAAA' +
  'AAAQAAAQAAAQAAAQAAAQAAAQAAAQAAAQAAAQAAAQAAAQAAAQAAAQAAAQ';

export function renderTab(tabId) {
  const hotel = AppState.hotel;
  if (!hotel) return;
  if (!realtimeInited) { initRealtime(hotel.id); realtimeInited = true; }
  renderQueue();
}

function initRealtime(hotelId) {
  subscribeOrders(hotelId, (newOrder) => {
    if (['pending','confirmed'].includes(newOrder.status)) {
      playChime();
      showToast('🆕 New order arrived!', 'info');
      renderQueue();
    }
  }, (updatedOrder) => {
    renderQueue();
  });
}

function playChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain= ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.frequency.value = 880; osc.type = 'sine';
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.start(); osc.stop(ctx.currentTime + 0.6);
  } catch {}
}

async function renderQueue() {
  const hotel = AppState.hotel;
  const today = new Date().toISOString().split('T')[0];

  const { data: orders } = await supabase
    .from('orders')
    .select('*, tables(table_number), order_items(quantity, special_instructions, menu_items(name))')
    .eq('hotel_id', hotel.id)
    .not('status', 'in', '(cancelled)')
    .gte('created_at', today)
    .order('created_at', { ascending: true });

  const incoming   = orders?.filter(o => ['pending','confirmed'].includes(o.status)) || [];
  const inProgress = orders?.filter(o => o.status === 'preparing') || [];
  const done       = orders?.filter(o => ['ready','served'].includes(o.status)) || [];

  // Stats
  const avgPrep = calcAvgPrep(done);

  // Clear old timers
  Object.values(timers).forEach(t => clearInterval(t));
  timers = {};

  document.getElementById('page-content').innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:0.75rem;margin-bottom:1.5rem;">
      ${statPill('📦', 'Incoming', incoming.length, 'rgba(245,158,11,0.15)')}
      ${statPill('🍳', 'In Progress', inProgress.length, 'rgba(108,99,255,0.15)')}
      ${statPill('✅', 'Done Today', done.length, 'rgba(16,185,129,0.15)')}
      ${statPill('⏱️', 'Avg Prep', avgPrep, 'rgba(255,101,132,0.15)')}
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:1.25rem;">
      <div class="kanban-col">
        <div class="kanban-col-header">
          <span class="kanban-col-title">🆕 Incoming</span>
          <span class="badge badge-amber">${incoming.length}</span>
        </div>
        <div id="col-incoming">${incoming.length ? incoming.map(o => orderCard(o, 'incoming')).join('') : emptyCol()}</div>
      </div>
      <div class="kanban-col">
        <div class="kanban-col-header">
          <span class="kanban-col-title">🍳 In Progress</span>
          <span class="badge badge-purple">${inProgress.length}</span>
        </div>
        <div id="col-inprogress">${inProgress.length ? inProgress.map(o => orderCard(o, 'inprogress')).join('') : emptyCol()}</div>
      </div>
      <div class="kanban-col">
        <div class="kanban-col-header">
          <span class="kanban-col-title">✅ Done</span>
          <span class="badge badge-green">${done.length}</span>
        </div>
        <div id="col-done" style="max-height:500px;overflow-y:auto;">${done.length ? done.slice().reverse().map(o => orderCard(o, 'done')).join('') : emptyCol('No completed orders yet')}</div>
      </div>
    </div>`;

  // Start timers for active orders
  [...incoming, ...inProgress].forEach(o => startTimer(o));

  window.startCooking = async (orderId) => {
    const { error } = await supabase.from('orders').update({ status: 'preparing' }).eq('id', orderId);
    if (error) showToast(error.message, 'error'); else renderQueue();
  };

  window.markReady = async (orderId) => {
    const { error } = await supabase.from('orders').update({ status: 'ready' }).eq('id', orderId);
    if (error) showToast(error.message, 'error');
    else { showToast('Order marked ready! Waiter notified.', 'success'); renderQueue(); }
  };
}

function orderCard(order, col) {
  const itemsList = order.order_items?.map(i => {
    const instr = i.special_instructions
      ? `<div class="order-item-instruction">↳ ${i.special_instructions}</div>` : '';
    return `<div class="order-item-row">• ${i.menu_items?.name||'?'} ×${i.quantity}</div>${instr}`;
  }).join('') || '';

  let actionBtn = '';
  if (col === 'incoming')  actionBtn = `<button class="btn btn-primary btn-sm" style="width:100%;justify-content:center;margin-top:0.625rem;" onclick="startCooking('${order.id}')">🍳 Start Cooking</button>`;
  if (col === 'inprogress') actionBtn = `<button class="btn btn-success btn-sm" style="width:100%;justify-content:center;margin-top:0.625rem;" onclick="markReady('${order.id}')">✔ Mark Ready</button>`;

  return `
    <div class="order-card" data-order-id="${order.id}">
      <div class="order-card-header">
        <div class="order-card-table">Table T${order.tables?.table_number||'?'}</div>
        <span class="order-timer" id="timer-${order.id}">—</span>
      </div>
      ${order.customer_name ? `<div style="font-size:0.78rem;color:var(--text-muted);margin-bottom:0.375rem;">${order.customer_name}</div>` : ''}
      <div class="order-card-items">${itemsList}</div>
      ${order.notes ? `<div style="font-size:0.75rem;color:var(--warning);margin-top:0.25rem;">📝 ${order.notes}</div>` : ''}
      ${actionBtn}
    </div>`;
}

function emptyCol(msg = 'Nothing here yet') {
  return `<div style="text-align:center;padding:1.5rem;color:var(--text-muted);font-size:0.85rem;">${msg}</div>`;
}

function statPill(icon, label, val, bg) {
  return `<div style="background:${bg};border-radius:0.75rem;padding:0.875rem;text-align:center;">
    <div style="font-size:1.5rem;">${icon}</div>
    <div style="font-size:1.4rem;font-weight:800;">${val}</div>
    <div style="font-size:0.72rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.04em;">${label}</div>
  </div>`;
}

function startTimer(order) {
  const update = () => {
    const el = document.getElementById(`timer-${order.id}`);
    if (!el) { clearInterval(timers[order.id]); return; }
    const elapsed = Math.floor((Date.now() - new Date(order.created_at).getTime()) / 1000);
    const m = Math.floor(elapsed / 60), s = elapsed % 60;
    el.textContent = `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
    el.classList.toggle('urgent', elapsed > 900); // red after 15 min
  };
  update();
  timers[order.id] = setInterval(update, 1000);
}

function calcAvgPrep(doneOrders) {
  if (!doneOrders?.length) return '—';
  const times = doneOrders.map(o => (new Date(o.updated_at) - new Date(o.created_at)) / 60000).filter(t => t > 0 && t < 120);
  if (!times.length) return '—';
  const avg = times.reduce((a,b) => a+b, 0) / times.length;
  return `${Math.round(avg)}m`;
}

export { renderTab as initCookDashboard };
