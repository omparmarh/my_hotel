// js/waiter.js — Waiter dashboard (Floor Plan + My Orders + New Order flow)

import supabase from './supabase.js';
import { AppState, showToast, openModal, closeModal } from './ui.js';
import { subscribeOrders, subscribeTables, trackTablePresence, untrackTablePresence, getTableLockedBy } from './realtime.js';
import { formatCurrency, calculateTotals } from './print.js';

let presenceState = {};
let realtimeInited = false;

export function renderTab(tabId) {
  const hotel = AppState.hotel;
  if (!hotel) return;
  if (!realtimeInited) { initRealtime(hotel.id); realtimeInited = true; }
  const map = { floorplan: renderFloorPlan, myorders: renderMyOrders };
  (map[tabId] || renderFloorPlan)();
}

function initRealtime(hotelId) {
  subscribeTables(hotelId, (updated) => {
    const el = document.querySelector(`[data-table-id="${updated.id}"]`);
    if (el) {
      const shape = el.querySelector('circle, rect, polygon');
      if (shape) shape.setAttribute('fill', tableColor(updated.status));
    }
  });
  subscribeOrders(hotelId, () => {}, (order) => {
    if (order.waiter_id === AppState.profile?.id && order.status === 'ready') {
      showToast(`🔔 Table order is ready to serve!`, 'success', 6000);
    }
    const badge = document.querySelector(`[data-order-id="${order.id}"] .order-status-badge`);
    if (badge) { badge.textContent = order.status; }
  });
}

// ─── Floor Plan ───────────────────────────────────────────────────────────────
async function renderFloorPlan() {
  const hotel = AppState.hotel;
  const { data: tables } = await supabase.from('tables').select('*').eq('hotel_id', hotel.id);

  document.getElementById('page-content').innerHTML = `
    <div style="margin-bottom:1rem; display:flex; justify-content:space-between; align-items:center;">
      <div class="legend" style="display:flex; gap:1.5rem; margin-left: 0.5rem;">
        <div class="legend-item" style="display:flex; align-items:center; gap:0.5rem; color:var(--text-muted); font-weight:600; font-size:0.85rem;"><div class="legend-dot" style="width:12px;height:12px;border-radius:50%;background:#06b6d4;box-shadow:0 0 10px #06b6d4"></div>Free</div>
        <div class="legend-item" style="display:flex; align-items:center; gap:0.5rem; color:var(--text-muted); font-weight:600; font-size:0.85rem;"><div class="legend-dot" style="width:12px;height:12px;border-radius:50%;background:#a8a4ff;box-shadow:0 0 10px #a8a4ff"></div>Dining</div>
        <div class="legend-item" style="display:flex; align-items:center; gap:0.5rem; color:var(--text-muted); font-weight:600; font-size:0.85rem;"><div class="legend-dot" style="width:12px;height:12px;border-radius:50%;background:#f59e0b;box-shadow:0 0 10px #f59e0b"></div>Payment</div>
      </div>
    </div>
    <div class="card" style="overflow:auto; border-radius: 1.5rem; padding: 0.5rem; background: var(--bg-lowest); border: 1px solid var(--border);">
      <svg id="floor-plan-svg" width="800" height="600" style="min-width:800px; background: url('data:image/svg+xml;utf8,<svg width=\\'40\\' height=\\'40\\' xmlns=\\'http://www.w3.org/2000/svg\\'><circle cx=\\'20\\' cy=\\'20\\' r=\\'1\\' fill=\\'rgba(255,255,255,0.05)\\'/></svg>'); border-radius: 1rem;"></svg>
    </div>
    <p style="font-size:0.8rem;color:var(--text-muted);margin-top:0.75rem; text-align:center;">Select any table to coordinate service.</p>`;

  const svg = document.getElementById('floor-plan-svg');
  if (!tables?.length) {
    svg.innerHTML = `<text x="400" y="300" text-anchor="middle" fill="rgba(255,255,255,0.2)" font-size="16">No tables set up yet</text>`;
    return;
  }

  tables.forEach(t => renderSVGTable(svg, t));

  // Presence for table locking
  trackTablePresence(hotel.id, AppState.profile?.id, null, (state) => {
    presenceState = state;
  });
}

function renderSVGTable(svg, t) {
  const x = t.position_x || 80, y = t.position_y || 80;
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('data-table-id', t.id);
  g.style.cursor = 'pointer';

  let shape;
  if (t.shape === 'rectangle') {
    shape = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    shape.setAttribute('x', x-35); shape.setAttribute('y', y-22);
    shape.setAttribute('width', 70); shape.setAttribute('height', 44); shape.setAttribute('rx', 6);
  } else if (t.shape === 'hexagon') {
    shape = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    shape.setAttribute('points', hexPoints(x, y, 30));
  } else {
    shape = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    shape.setAttribute('cx', x); shape.setAttribute('cy', y); shape.setAttribute('r', 30);
  }
  const color = tableColor(t.status);
  shape.setAttribute('fill', 'rgba(26,24,35,0.7)');
  shape.setAttribute('stroke', color);
  shape.setAttribute('stroke-width', '2');
  shape.style.filter = `drop-shadow(0 0 8px ${color})`;

  const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  label.setAttribute('x', x); label.setAttribute('y', y+1);
  label.setAttribute('text-anchor','middle'); label.setAttribute('dominant-baseline','middle');
  label.setAttribute('fill','white'); label.setAttribute('font-size','12');
  label.setAttribute('font-weight','700');
  label.textContent = `T${t.table_number}`;

  g.appendChild(shape); g.appendChild(label);
  svg.appendChild(g);

  g.addEventListener('click', () => handleTableClick(t));
}

function tableColor(status) {
  return { free:'#06b6d4', occupied:'#a8a4ff', reserved:'#f59e0b' }[status] || '#484751';
}

function hexPoints(cx, cy, r) {
  return Array.from({length:6},(_,i)=>{ const a=Math.PI/180*(60*i-30); return `${cx+r*Math.cos(a)},${cy+r*Math.sin(a)}`; }).join(' ');
}

async function handleTableClick(table) {
  // Check presence lock
  const locker = getTableLockedBy(presenceState, table.id);
  if (locker && locker.user_id !== AppState.profile?.id) {
    showToast(`Table is being served by another waiter.`, 'warning');
    return;
  }

  // Check for active order
  const { data: existingOrder } = await supabase.from('orders')
    .select('id, status')
    .eq('table_id', table.id)
    .not('status', 'in', '(served,cancelled)')
    .maybeSingle();

  if (existingOrder) {
    const ok = await new Promise(resolve => {
      const confirmed = confirm(`Table T${table.table_number} already has an active order (#${existingOrder.id?.slice(0,8).toUpperCase()}, status: ${existingOrder.status}). Add more items?`);
      resolve(confirmed);
    });
    if (!ok) return;
  }

  // Track presence for lock
  trackTablePresence(AppState.hotel.id, AppState.profile.id, table.id, (state) => { presenceState = state; });
  showOrderModal1(table, existingOrder?.id);

  // Release lock after 60s
  setTimeout(() => untrackTablePresence(), 60000);
}

// ─── Order Modal 1 — Items ────────────────────────────────────────────────────
async function showOrderModal1(table, existingOrderId = null) {
  const hotel = AppState.hotel;
  const { data: menuItems } = await supabase.from('menu_items').select('*').eq('hotel_id', hotel.id).eq('is_available', true).order('category');

  if (!menuItems?.length) {
    showToast('No menu items available. Ask the owner to add items.', 'warning');
    return;
  }

  window._cart = [];
  window._menuForOrder = menuItems;

  const mid = openModal(`
    <div class="modal-header">
      <h2>Table T${table.table_number} — New Order</h2>
      <button class="modal-close">✕</button>
    </div>
    <div class="autocomplete-wrapper" style="margin-bottom:0.75rem;">
      <input type="text" id="item-search" class="form-input" placeholder="🔍 Search menu items…" oninput="searchMenuItems()" />
      <div id="item-autocomplete" class="autocomplete-list" style="display:none;"></div>
    </div>
    <div id="menu-results" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:0.5rem;max-height:220px;overflow-y:auto;margin-bottom:1rem;"></div>
    <div style="border-top:1px solid var(--border);padding-top:0.75rem;">
      <div style="font-weight:700;font-size:0.9rem;margin-bottom:0.5rem;">🛒 Cart</div>
      <div id="cart-items" style="min-height:40px;"></div>
      <div style="display:flex;justify-content:space-between;font-weight:700;margin-top:0.5rem;" id="cart-subtotal-row" style="display:none;">
        <span>Subtotal</span><span id="cart-subtotal">—</span>
      </div>
    </div>
    <div style="display:flex;gap:0.75rem;margin-top:1rem;">
      <button class="btn btn-secondary" style="flex:1;" id="om1-cancel">Cancel</button>
      <button class="btn btn-primary" style="flex:1;" id="om1-next" disabled>Next: Customer Details</button>
    </div>
  `, { wide: true });

  document.querySelector(`#${mid} .modal-close`)?.addEventListener('click', () => { closeModal(mid); untrackTablePresence(); });
  document.getElementById('om1-cancel')?.addEventListener('click', () => { closeModal(mid); untrackTablePresence(); });
  document.getElementById('om1-next')?.addEventListener('click', () => { closeModal(mid); showOrderModal2(table, existingOrderId); });

  // Render all items initially
  renderMenuResults(menuItems);

  let searchTimer;
  window.searchMenuItems = () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      const q = document.getElementById('item-search').value.toLowerCase();
      const filtered = menuItems.filter(i => i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q));
      renderMenuResults(filtered);
    }, 300);
  };

  window.addToCart = (id) => {
    const item = menuItems.find(i => i.id === id);
    if (!item) return;
    const ex = window._cart.find(c => c.menu_item_id === id);
    if (ex) ex.quantity++;
    else window._cart.push({ menu_item_id: id, name: item.name, unit_price: item.price, quantity: 1, special_instructions: '' });
    renderCart();
  };

  window.updateQty = (id, delta) => {
    const ex = window._cart.find(c => c.menu_item_id === id);
    if (!ex) return;
    ex.quantity += delta;
    if (ex.quantity <= 0) window._cart = window._cart.filter(c => c.menu_item_id !== id);
    renderCart();
  };

  window.updateInstructions = (id, val) => {
    const ex = window._cart.find(c => c.menu_item_id === id);
    if (ex) ex.special_instructions = val;
  };
}

function renderMenuResults(items) {
  const hotel = AppState.hotel;
  const grid = document.getElementById('menu-results');
  if (!grid) return;
  if (!items.length) { grid.innerHTML = `<div style="color:var(--text-muted);font-size:0.85rem;padding:0.5rem;">No items found</div>`; return; }
  grid.innerHTML = items.map(i => `
    <div style="background:var(--bg-input);border:1px solid var(--border);border-radius:0.5rem;padding:0.625rem;cursor:pointer;" onclick="addToCart('${i.id}')">
      <div style="font-weight:600;font-size:0.85rem;">${i.name}</div>
      <div style="font-size:0.72rem;color:var(--text-muted);">${i.category}</div>
      <div style="font-size:0.9rem;font-weight:700;color:var(--primary);margin-top:0.25rem;">${formatCurrency(i.price,AppState.hotel?.currency)}</div>
    </div>`).join('');
}

function renderCart() {
  const cart = window._cart || [];
  const hotel = AppState.hotel;
  const container = document.getElementById('cart-items');
  const nextBtn   = document.getElementById('om1-next');
  const subtotalEl= document.getElementById('cart-subtotal');
  if (!container) return;

  if (!cart.length) {
    container.innerHTML = `<p style="font-size:0.8rem;color:var(--text-muted);">No items in cart</p>`;
    if (nextBtn) nextBtn.disabled = true;
    return;
  }

  const { subtotal } = calculateTotals(cart.map(c => ({ unit_price: c.unit_price, quantity: c.quantity })));

  container.innerHTML = cart.map(c => `
    <div style="display:flex;align-items:center;gap:0.5rem;margin-bottom:0.5rem;border-bottom:1px solid rgba(255,255,255,0.05);padding-bottom:0.5rem;">
      <div style="flex:1;font-size:0.875rem;font-weight:600;">${c.name}</div>
      <div style="display:flex;align-items:center;gap:0.375rem;">
        <button class="btn btn-secondary btn-sm btn-icon" onclick="updateQty('${c.menu_item_id}',-1)" style="width:26px;height:26px;font-size:1rem;">−</button>
        <span style="min-width:20px;text-align:center;font-weight:700;">${c.quantity}</span>
        <button class="btn btn-secondary btn-sm btn-icon" onclick="updateQty('${c.menu_item_id}',1)" style="width:26px;height:26px;font-size:1rem;">+</button>
      </div>
      <div style="min-width:64px;text-align:right;font-weight:700;font-size:0.9rem;color:var(--primary);">${formatCurrency(c.unit_price*c.quantity,hotel?.currency)}</div>
    </div>
    <div style="margin-bottom:0.5rem;">
      <input type="text" class="form-input" style="font-size:0.75rem;padding:0.375rem 0.625rem;" placeholder="Special instructions…" value="${c.special_instructions||''}" oninput="updateInstructions('${c.menu_item_id}',this.value)" />
    </div>`).join('');

  if (subtotalEl) subtotalEl.textContent = formatCurrency(subtotal, hotel?.currency);
  if (nextBtn) nextBtn.disabled = false;
}

// ─── Order Modal 2 — Customer Details ─────────────────────────────────────────
function showOrderModal2(table, existingOrderId = null) {
  const hotel = AppState.hotel;
  const cart  = window._cart || [];
  const { subtotal, tax, total } = calculateTotals(cart.map(c => ({ unit_price: c.unit_price, quantity: c.quantity })));

  const mid = openModal(`
    <div class="modal-header">
      <h2>Table T${table.table_number} — Customer Details</h2>
      <button class="modal-close">✕</button>
    </div>
    <div class="form-group"><label class="form-label">Customer Name *</label>
      <input type="text" id="cust-name" class="form-input" placeholder="Customer name" required />
      <span class="form-error" id="cust-name-err"></span>
    </div>
    <div class="form-group"><label class="form-label">Phone (optional)</label>
      <input type="tel" id="cust-phone" class="form-input" placeholder="+91 9999999999" /></div>
    <div class="form-group"><label class="form-label">Order Notes</label>
      <input type="text" id="ord-notes" class="form-input" placeholder="Any special requests…" /></div>
    <div style="background:rgba(255,255,255,0.04);border-radius:0.625rem;padding:0.875rem;margin-bottom:1rem;">
      <div style="font-weight:700;margin-bottom:0.5rem;font-size:0.875rem;">Order Summary</div>
      ${cart.map(c=>`<div style="display:flex;justify-content:space-between;font-size:0.8rem;margin-bottom:0.25rem;"><span>${c.name} ×${c.quantity}</span><span>${formatCurrency(c.unit_price*c.quantity,hotel.currency)}</span></div>`).join('')}
      <hr style="border-color:rgba(255,255,255,0.1);margin:0.5rem 0;" />
      <div style="display:flex;justify-content:space-between;font-size:0.8rem;margin-bottom:0.2rem;"><span>Subtotal</span><span>${formatCurrency(subtotal,hotel.currency)}</span></div>
      <div style="display:flex;justify-content:space-between;font-size:0.8rem;margin-bottom:0.2rem;color:var(--text-muted);"><span>GST 18%</span><span>${formatCurrency(tax,hotel.currency)}</span></div>
      <div style="display:flex;justify-content:space-between;font-weight:800;font-size:1rem;"><span>Total</span><span style="color:var(--primary);">${formatCurrency(total,hotel.currency)}</span></div>
    </div>
    <div style="display:flex;gap:0.75rem;">
      <button class="btn btn-secondary" style="flex:1;" id="om2-back">← Back</button>
      <button class="btn btn-success" style="flex:1;" id="om2-confirm">✔ Confirm Order</button>
    </div>
    <p id="om2-err" style="color:var(--danger);font-size:0.8rem;margin-top:0.5rem;display:none;"></p>
  `);

  document.querySelector(`#${mid} .modal-close`)?.addEventListener('click', () => { closeModal(mid); untrackTablePresence(); });
  document.getElementById('om2-back')?.addEventListener('click', () => { closeModal(mid); showOrderModal1(table, existingOrderId); });
  document.getElementById('om2-confirm')?.addEventListener('click', () => confirmOrder(mid, table, existingOrderId, { subtotal, tax, total }));
}

async function confirmOrder(mid, table, existingOrderId, totals) {
  const custName  = document.getElementById('cust-name').value.trim();
  const custPhone = document.getElementById('cust-phone').value.trim();
  const notes     = document.getElementById('ord-notes').value.trim();
  const errEl     = document.getElementById('om2-err');
  const btn       = document.getElementById('om2-confirm');
  const hotel     = AppState.hotel;
  const waiter    = AppState.profile;
  const cart      = window._cart || [];

  if (!custName) {
    errEl.textContent = 'Customer name is required'; errEl.style.display = 'block';
    document.getElementById('cust-name-err').textContent = 'Required';
    document.getElementById('cust-name-err').classList.add('visible');
    return;
  }

  btn.disabled = true; btn.innerHTML = '<span class="spin-sm"></span> Placing Order…';
  errEl.style.display = 'none';

  try {
    let orderId = existingOrderId;

    if (!existingOrderId) {
      const { data: order, error: ordErr } = await supabase.from('orders').insert({
        hotel_id: hotel.id,
        table_id: table.id,
        waiter_id: waiter.id,
        customer_name: custName,
        customer_phone: custPhone,
        notes,
        subtotal: totals.subtotal,
        tax: totals.tax,
        total: totals.total,
        status: 'pending',
      }).select().single();

      if (ordErr) throw ordErr;
      orderId = order.id;
    } else {
      await supabase.from('orders').update({
        subtotal: totals.subtotal, tax: totals.tax, total: totals.total,
        customer_name: custName, customer_phone: custPhone, notes,
      }).eq('id', existingOrderId);
    }

    // Insert order items
    const items = cart.map(c => ({
      order_id: orderId,
      menu_item_id: c.menu_item_id,
      quantity: c.quantity,
      unit_price: c.unit_price,
      item_total: c.unit_price * c.quantity,
      special_instructions: c.special_instructions || null,
    }));

    const { error: itemsErr } = await supabase.from('order_items').insert(items);
    if (itemsErr) throw itemsErr;

    // Update table status to occupied
    await supabase.from('tables').update({ status: 'occupied' }).eq('id', table.id);

    closeModal(mid);
    untrackTablePresence();
    window._cart = [];
    showToast(`Order placed for T${table.table_number}! 🎉`, 'success');
    renderFloorPlan();
  } catch (err) {
    btn.disabled = false; btn.innerHTML = '✔ Confirm Order';

    // Offline fallback — save to IndexedDB
    if (!navigator.onLine) {
      saveOfflineOrder({ table, custName, custPhone, notes, totals, cart, hotelId: hotel.id, waiterId: waiter.id });
      showToast('Order queued — will sync when online 📶', 'warning');
      closeModal(mid);
    } else {
      errEl.textContent = err.message; errEl.style.display = 'block';
    }
  }
}

function saveOfflineOrder(data) {
  const req = indexedDB.open('my-hotel-offline', 1);
  req.onupgradeneeded = (e) => e.target.result.createObjectStore('orders', { keyPath: 'id', autoIncrement: true });
  req.onsuccess = (e) => {
    const db = e.target.result;
    db.transaction('orders', 'readwrite').objectStore('orders').add({ ...data, savedAt: Date.now() });
  };
}

// ─── My Orders Tab ────────────────────────────────────────────────────────────
async function renderMyOrders() {
  const hotel = AppState.hotel;
  const waiter = AppState.profile;
  const today = new Date().toISOString().split('T')[0];

  const { data: orders } = await supabase
    .from('orders')
    .select('*, tables(table_number), order_items(quantity, menu_items(name))')
    .eq('hotel_id', hotel.id)
    .eq('waiter_id', waiter.id)
    .gte('created_at', today)
    .order('created_at', { ascending: false });

  const statusBadge = (s) => {
    const map = { pending:'badge-amber', confirmed:'badge-blue', preparing:'badge-purple', ready:'badge-green', served:'badge-gray', cancelled:'badge-red' };
    return `<span class="badge ${map[s]||'badge-gray'} order-status-badge">${s}</span>`;
  };

  document.getElementById('page-content').innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;">
      <h3 style="font-weight:700;">My Orders Today</h3>
      <button class="btn btn-secondary btn-sm" onclick="renderMyOrdersRefresh()">↻ Refresh</button>
    </div>
    ${orders?.length ? orders.map(o => `
      <div class="card" style="margin-bottom:0.75rem;" data-order-id="${o.id}">
        <div style="padding:1rem;display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:0.5rem;">
          <div>
            <strong>Table T${o.tables?.table_number||'?'}</strong>
            <span style="font-size:0.78rem;color:var(--text-muted);margin-left:0.5rem;">#${o.id?.slice(0,8).toUpperCase()}</span>
            <div style="font-size:0.8rem;color:var(--text-muted);margin-top:0.25rem;">${o.customer_name||'Walk-in'}</div>
          </div>
          <div style="text-align:right;">
            ${statusBadge(o.status)}
            <div style="font-weight:700;margin-top:0.25rem;">${formatCurrency(o.total,hotel.currency)}</div>
          </div>
        </div>
        <div style="padding:0 1rem 1rem;">
          ${o.order_items?.map(i=>`<span style="font-size:0.78rem;background:rgba(255,255,255,0.06);padding:0.2rem 0.5rem;border-radius:999px;margin-right:0.25rem;">${i.menu_items?.name} ×${i.quantity}</span>`).join('')||''}
        </div>
      </div>`).join('') : `<div class="empty-state"><div class="empty-icon">📋</div><h3>No orders today</h3><p>Start by clicking a table on the Floor Plan.</p></div>`}`;

  window.renderMyOrdersRefresh = renderMyOrders;
}

export { renderTab as initWaiterDashboard };
