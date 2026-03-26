// js/owner.js — Owner dashboard (all tabs).    SF47PWX1 new worker ID 

import supabase from './supabase.js';
import { AppState, showToast, showConfirm, openModal, closeModal } from './ui.js';
import { subscribeOrders, subscribeTables, subscribeTeamMembers } from './realtime.js';
import { printBill, formatCurrency, calculateTotals } from './print.js';

let realtimeInited = false;
let chartInstances = {};

// ─── Tab Router ───────────────────────────────────────────────────────────────
export function renderTab(tabId) {
  const hotel = AppState.hotel;
  if (!hotel) return;
  if (!realtimeInited) { initRealtime(hotel.id); realtimeInited = true; }
  const content = document.getElementById('page-content');
  content.innerHTML = `<div class="skeleton" style="height:200px;border-radius:1rem;"></div>`;
  const map = {
    overview: renderOverview, floorplan: renderFloorPlan, menu: renderMenu,
    tables: renderTables, team: renderTeam, orders: renderOrders, reports: renderReports, settings: renderSettings
  };
  (map[tabId] || renderOverview)();
}

// ─── Realtime ─────────────────────────────────────────────────────────────────
function initRealtime(hotelId) {
  subscribeOrders(hotelId, () => { }, () => { });
  subscribeTables(hotelId, (updated) => {
    const shape = document.querySelector(`[data-table-id="${updated.id}"]`);
    if (shape) updateTableShapeColor(shape, updated.status);
  });
  subscribeTeamMembers(hotelId, () => { }, () => { });
}

// ─── Overview Tab ─────────────────────────────────────────────────────────────
async function renderOverview() {
  const hotel = AppState.hotel;
  const today = new Date().toISOString().split('T')[0];

  const [{ count: tableCount }, { data: todayOrders }, { data: teamData }, { data: lastOrders }] = await Promise.all([
    supabase.from('tables').select('*', { count: 'exact', head: true }).eq('hotel_id', hotel.id),
    supabase.from('orders').select('total, status').eq('hotel_id', hotel.id).gte('created_at', today),
    supabase.from('team_members').select('id').eq('hotel_id', hotel.id).eq('status', 'approved'),
    supabase.from('orders').select('*, tables(table_number), profiles!orders_waiter_id_fkey(full_name)').eq('hotel_id', hotel.id).order('created_at', { ascending: false }).limit(5),
  ]);

  const activeOrders = todayOrders?.filter(o => !['served', 'cancelled'].includes(o.status)).length || 0;
  const revenue = todayOrders?.filter(o => o.status === 'served').reduce((s, o) => s + Number(o.total), 0) || 0;
  const currency = hotel.currency || 'INR';

  const statusBadge = (s) => {
    const map = { pending: 'badge-amber', confirmed: 'badge-blue', preparing: 'badge-purple', ready: 'badge-green', served: 'badge-gray', cancelled: 'badge-red' };
    return `<span class="badge ${map[s] || 'badge-gray'}">${s}</span>`;
  };

  document.getElementById('page-content').innerHTML = `
    <div style="margin-bottom:2.5rem; display:flex; justify-content:space-between; align-items:flex-end;">
      <div>
        <h2 style="font-family:'Inter', sans-serif; font-size:2.5rem; font-weight:300; letter-spacing:-0.03em; margin:0;">Overview</h2>
        <p style="color:var(--text-muted); font-size:0.85rem; text-transform:uppercase; letter-spacing:0.15em; margin-top:0.5rem;">Analytics & Performance</p>
      </div>
    </div>
    
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:1.5rem;margin-bottom:2.5rem;">
      ${statCard('🪑', 'Tables Active', tableCount || 0, 'linear-gradient(135deg, rgba(168,164,255,0.2), transparent)')}
      ${statCard('📋', 'Live Orders', activeOrders, 'linear-gradient(135deg, rgba(245,158,11,0.2), transparent)')}
      ${statCard('💰', 'Revenue (Today)', formatCurrency(revenue, currency), 'linear-gradient(135deg, rgba(6,182,212,0.2), transparent)')}
      ${statCard('👥', 'Staff Online', teamData?.length || 0, 'linear-gradient(135deg, rgba(255,157,208,0.2), transparent)')}
    </div>

    <!-- Abstract Heatmap Graphic Placeholder -->
    <div class="card" style="margin-bottom:3rem; padding:2rem; background: linear-gradient(180deg, var(--bg-card) 0%, var(--bg-lowest) 100%); border: 1px solid var(--border); position: relative; overflow: hidden; border-radius: 1.5rem;">
      <div style="position:absolute; top:-50%; right:-10%; width:300px; height:300px; background:var(--primary); filter:blur(100px); opacity:0.15; border-radius:50%;"></div>
      <h3 style="font-size:1.1rem; font-weight:400; margin-bottom:2rem; letter-spacing:0.05em; text-transform:uppercase; color:var(--text-muted);">Daily Volume Heatmap</h3>
      <div style="height:140px; display:flex; align-items:flex-end; gap:6px; opacity:0.8;">
        ${Array.from({length:28}, ()=>Math.random()*100).map(h=>`<div style="flex:1; background:var(--primary); height:${h}%; min-height:4px; border-radius:3px 3px 0 0; opacity:${0.2 + (h/100)*0.8}; transition:all 0.3s ease;"></div>`).join('')}
      </div>
    </div>

    <div style="background:transparent; border:none; margin-bottom:2rem;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.5rem;">
        <h3 style="font-size:1.1rem; font-weight:400; letter-spacing:0.05em; text-transform:uppercase; color:var(--text-muted);">Real-time Kanban</h3>
      </div>
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:1.5rem; align-items:start;">
        <!-- Pending Column -->
        <div style="background:var(--bg-low); border-radius:1.5rem; padding:1.25rem; border:1px solid var(--border);">
          <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); margin-bottom:1.25rem; font-weight:600; letter-spacing:0.1em; display:flex; justify-content:space-between; align-items:center;">
            <span>Preparation</span>
            <span style="background:var(--bg-card); padding:2px 8px; border-radius:12px; font-size:0.7rem;">${lastOrders?.filter(o=>['pending','confirmed','preparing'].includes(o.status)).length || 0}</span>
          </div>
          <div style="display:flex; flex-direction:column; gap:1rem;">
            ${lastOrders?.filter(o=>['pending','confirmed','preparing'].includes(o.status)).map(kanbanCard).join('') || '<div class="empty-state" style="padding:2rem 1rem; opacity:0.5;">No active tasks</div>'}
          </div>
        </div>
        <!-- Ready Column -->
        <div style="background:var(--bg-low); border-radius:1.5rem; padding:1.25rem; border:1px solid var(--border);">
          <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); margin-bottom:1.25rem; font-weight:600; letter-spacing:0.1em; display:flex; justify-content:space-between; align-items:center;">
            <span>Ready for Service</span>
            <span style="background:var(--bg-card); padding:2px 8px; border-radius:12px; font-size:0.7rem;">${lastOrders?.filter(o=>o.status==='ready').length || 0}</span>
          </div>
          <div style="display:flex; flex-direction:column; gap:1rem;">
            ${lastOrders?.filter(o=>o.status==='ready').map(kanbanCard).join('') || '<div class="empty-state" style="padding:2rem 1rem; opacity:0.5;">No active tasks</div>'}
          </div>
        </div>
        <!-- Served Column -->
        <div style="background:var(--bg-low); border-radius:1.5rem; padding:1.25rem; border:1px solid var(--border);">
          <div style="font-size:0.75rem; text-transform:uppercase; color:var(--text-muted); margin-bottom:1.25rem; font-weight:600; letter-spacing:0.1em; display:flex; justify-content:space-between; align-items:center;">
            <span>Completed</span>
            <span style="background:var(--bg-card); padding:2px 8px; border-radius:12px; font-size:0.7rem;">${lastOrders?.filter(o=>o.status==='served').length || 0}</span>
          </div>
          <div style="display:flex; flex-direction:column; gap:1rem;">
            ${lastOrders?.filter(o=>o.status==='served').map(kanbanCard).join('') || '<div class="empty-state" style="padding:2rem 1rem; opacity:0.5;">No active tasks</div>'}
          </div>
        </div>
      </div>
    </div>`;
}

function kanbanCard(o) {
  return `
    <div style="background:var(--bg-card); border:1px solid var(--border); padding:1.25rem; border-radius:1rem; box-shadow:0 8px 24px rgba(0,0,0,0.2); transition:transform 0.2s;">
      <div style="display:flex; justify-content:space-between; margin-bottom:0.75rem; align-items:center;">
        <span style="font-weight:700; font-size:1.1rem; color:var(--primary);">T${o.tables?.table_number || '?'}</span>
        <span class="badge ${o.status==='ready'?'badge-green':o.status==='served'?'badge-gray':o.status==='pending'?'badge-amber':'badge-purple'}" style="font-size:0.65rem;">${o.status}</span>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span style="font-size:0.8rem; color:var(--text-muted);">${o.customer_name || 'Walk-in'}</span>
        <span style="font-size:0.8rem; color:var(--text-primary); opacity:0.8;">${o.profiles?.full_name || 'Staff'}</span>
      </div>
    </div>`;
}

function statCard(icon, label, value, bg) {
  return `<div class="stat-card" style="background:var(--bg-low); border:1px solid var(--border); border-radius:1.5rem; padding:1.5rem;"><div class="stat-icon" style="background:${bg}; width:48px; height:48px; border-radius:12px; font-size:1.5rem;">${icon}</div><div><div class="stat-value" style="font-size:2.5rem; font-weight:300; font-family:'Inter', sans-serif; line-height:1.1;">${value}</div><div class="stat-label" style="text-transform:uppercase; letter-spacing:0.05em; font-size:0.75rem; margin-top:0.25rem;">${label}</div></div></div>`;
}

// ─── Floor Plan Tab ───────────────────────────────────────────────────────────
async function renderFloorPlan() {
  const hotel = AppState.hotel;
  const { data: tables } = await supabase.from('tables').select('*').eq('hotel_id', hotel.id);

  document.getElementById('page-content').innerHTML = `
    <div class="fp-toolbar">
      <button class="btn btn-primary btn-sm" onclick="ownerAddTable()">+ Add Table</button>
      <div class="legend">
        <div class="legend-item"><div class="legend-dot" style="background:#10b981"></div> Free</div>
        <div class="legend-item"><div class="legend-dot" style="background:#ef4444"></div> Occupied</div>
        <div class="legend-item"><div class="legend-dot" style="background:#f59e0b"></div> Reserved</div>
      </div>
    </div>
    <div class="card" style="overflow:auto;">
      <svg id="floor-plan-svg" width="800" height="600" style="min-width:800px;background:rgba(255,255,255,0.02);"></svg>
    </div>`;

  window.ownerAddTable = () => showAddTableModal();

  const svg = document.getElementById('floor-plan-svg');
  if (!tables?.length) {
    svg.innerHTML = `<text x="400" y="300" text-anchor="middle" fill="rgba(255,255,255,0.2)" font-size="16">No tables yet — click "+ Add Table"</text>`;
    return;
  }

  tables.forEach(t => renderSVGTable(svg, t, true));
  setupDrag(svg, hotel.id);
}

function tableColor(status) {
  return { free: '#10b981', occupied: '#ef4444', reserved: '#f59e0b' }[status] || '#6c63ff';
}

function renderSVGTable(svg, t, owner = false) {
  const x = t.position_x || 80, y = t.position_y || 80;
  const color = tableColor(t.status);
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  g.setAttribute('data-table-id', t.id);
  g.setAttribute('data-x', x);
  g.setAttribute('data-y', y);
  g.style.cursor = 'pointer';

  let shape;
  if (t.shape === 'rectangle') {
    shape = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    shape.setAttribute('x', x - 35); shape.setAttribute('y', y - 22);
    shape.setAttribute('width', 70); shape.setAttribute('height', 44);
    shape.setAttribute('rx', 6);
  } else if (t.shape === 'hexagon') {
    const pts = hexPoints(x, y, 30);
    shape = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    shape.setAttribute('points', pts);
  } else {
    shape = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    shape.setAttribute('cx', x); shape.setAttribute('cy', y); shape.setAttribute('r', 30);
  }
  shape.setAttribute('fill', color);
  shape.setAttribute('fill-opacity', '0.85');
  shape.setAttribute('stroke', 'rgba(255,255,255,0.25)');
  shape.setAttribute('stroke-width', '1.5');
  shape.classList.add('table-shape');

  const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  label.setAttribute('x', x); label.setAttribute('y', y + 1);
  label.setAttribute('text-anchor', 'middle'); label.setAttribute('dominant-baseline', 'middle');
  label.setAttribute('fill', 'white'); label.setAttribute('font-size', '12');
  label.setAttribute('font-weight', '700'); label.classList.add('table-label');
  label.textContent = `T${t.table_number}`;

  g.appendChild(shape); g.appendChild(label);

  g.addEventListener('click', () => {
    if (owner) showBillModal(t);
  });

  svg.appendChild(g);
}

function hexPoints(cx, cy, r) {
  return Array.from({ length: 6 }, (_, i) => {
    const a = Math.PI / 180 * (60 * i - 30);
    return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
  }).join(' ');
}

function updateTableShapeColor(g, status) {
  const shape = g.querySelector('circle, rect, polygon');
  if (shape) shape.setAttribute('fill', tableColor(status));
}

function setupDrag(svg, hotelId) {
  let dragging = null, startX = 0, startY = 0, origX = 0, origY = 0;

  svg.addEventListener('mousedown', (e) => {
    const g = e.target.closest('[data-table-id]');
    if (!g) return;
    dragging = g;
    startX = e.clientX; startY = e.clientY;
    origX = parseInt(g.dataset.x); origY = parseInt(g.dataset.y);
    g.style.opacity = '0.8';
  });

  svg.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    moveGroup(dragging, origX + dx, origY + dy);
  });

  svg.addEventListener('mouseup', async (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    const nx = Math.max(40, Math.min(760, origX + dx));
    const ny = Math.max(40, Math.min(560, origY + dy));
    dragging.style.opacity = '1';
    dragging.dataset.x = nx; dragging.dataset.y = ny;
    const tableId = dragging.dataset.tableId;
    await supabase.from('tables').update({ position_x: nx, position_y: ny }).eq('id', tableId);
    dragging = null;
  });
}

function moveGroup(g, cx, cy) {
  const circle = g.querySelector('circle');
  const rect = g.querySelector('rect');
  const poly = g.querySelector('polygon');
  const text = g.querySelector('text');
  if (circle) { circle.setAttribute('cx', cx); circle.setAttribute('cy', cy); }
  if (rect) { rect.setAttribute('x', cx - 35); rect.setAttribute('y', cy - 22); }
  if (poly) poly.setAttribute('points', hexPoints(cx, cy, 30));
  if (text) { text.setAttribute('x', cx); text.setAttribute('y', cy + 1); }
}

// ─── Bill Modal ───────────────────────────────────────────────────────────────
async function showBillModal(table) {
  const hotel = AppState.hotel;
  const { data: activeOrder } = await supabase
    .from('orders')
    .select('*, profiles!orders_waiter_id_fkey(full_name)')
    .eq('table_id', table.id)
    .not('status', 'in', '(served,cancelled)')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  let itemsHTML = '<div class="empty-state"><div class="empty-icon">🍽️</div><p>No active order for this table</p></div>';
  let order = activeOrder;

  if (order) {
    const { data: items } = await supabase
      .from('order_items')
      .select('*, menu_items(name)')
      .eq('order_id', order.id);

    const currency = hotel.currency || 'INR';
    itemsHTML = `
      <table class="data-table" style="margin-bottom:1rem;">
        <thead><tr><th>Item</th><th>Qty</th><th>Total</th></tr></thead>
        <tbody>${items?.map(i => `<tr><td>${i.menu_items?.name || '?'}</td><td>${i.quantity}</td><td>${formatCurrency(i.item_total, currency)}</td></tr>`).join('') || ''}</tbody>
      </table>
      <div style="border-top:1px solid var(--border);padding-top:0.75rem;">
        <div style="display:flex;justify-content:space-between;font-size:0.875rem;margin-bottom:0.25rem;"><span>Subtotal</span><span>${formatCurrency(order.subtotal, currency)}</span></div>
        <div style="display:flex;justify-content:space-between;font-size:0.875rem;margin-bottom:0.25rem;color:var(--text-muted);"><span>GST 18%</span><span>${formatCurrency(order.tax, currency)}</span></div>
        <div style="display:flex;justify-content:space-between;font-weight:700;font-size:1.1rem;"><span>Total</span><span style="color:var(--primary)">${formatCurrency(order.total, currency)}</span></div>
      </div>`;
  }

  const statusOptions = ['pending', 'confirmed', 'preparing', 'ready', 'served', 'cancelled'].map(s => `<option value="${s}" ${order?.status === s ? 'selected' : ''}>${s}</option>`).join('');

  const mid = openModal(`
    <div class="modal-header">
      <h2>Table ${table.table_number} — Bill</h2>
      <button class="modal-close" onclick="closeModal('${Date.now()}')">✕</button>
    </div>
    ${order ? `
    <div style="margin-bottom:0.75rem;">
      <span class="badge badge-purple">Order #${order.id?.slice(0, 8).toUpperCase()}</span>
      <span style="margin-left:0.5rem;font-size:0.8rem;color:var(--text-muted);">by ${order.profiles?.full_name || '—'}</span>
    </div>` : ''}
    ${itemsHTML}
    ${order ? `
    <div style="display:flex;gap:0.75rem;margin-top:1rem;flex-wrap:wrap;">
      <select id="bill-status" class="form-input" style="flex:1;min-width:160px;">${statusOptions}</select>
      <button class="btn btn-secondary" onclick="updateOrderStatus('${order.id}')">Update Status</button>
      <button class="btn btn-primary" id="print-bill-btn" onclick="triggerPrint('${order.id}','${table.id}')">🖨️ Print Bill</button>
    </div>` : ''}
  `, { wide: false });

  // Fix the close button
  const closeBtn = document.querySelector(`#${mid} .modal-close`);
  if (closeBtn) closeBtn.setAttribute('onclick', `closeModal('${mid}')`);
  document.querySelector(`#${mid} .modal-close`)?.addEventListener('click', () => closeModal(mid));

  window.updateOrderStatus = async (orderId) => {
    const status = document.getElementById('bill-status').value;
    const { error } = await supabase.from('orders').update({ status }).eq('id', orderId);
    if (error) showToast(error.message, 'error');
    else { showToast('Status updated', 'success'); closeModal(mid); if (status === 'served' || status === 'cancelled') await supabase.from('tables').update({ status: 'free' }).eq('id', table.id); }
  };

  window.triggerPrint = async (orderId, tableId) => {
    const { data: fullOrder } = await supabase.from('orders').select('*').eq('id', orderId).single();
    const { data: items } = await supabase.from('order_items').select('*, menu_items(name)').eq('order_id', orderId);
    const { data: waiter } = await supabase.from('profiles').select('full_name').eq('id', fullOrder.waiter_id).single();
    const { data: tbl } = await supabase.from('tables').select('table_number').eq('id', tableId).single();
    printBill({ order: fullOrder, items, hotel: AppState.hotel, waiter, table: tbl });
  };
}

// ─── Add Table Modal ──────────────────────────────────────────────────────────
function showAddTableModal(editTable = null) {
  const mid = openModal(`
    <div class="modal-header">
      <h2>${editTable ? 'Edit Table' : 'Add Table'}</h2>
      <button class="modal-close">✕</button>
    </div>
    <div class="form-group"><label class="form-label">Table Number</label>
      <input type="text" id="t-num" class="form-input" value="${editTable?.table_number || ''}" placeholder="e.g. 1 or A1" required /></div>
    <div class="form-group"><label class="form-label">Capacity</label>
      <input type="number" id="t-cap" class="form-input" value="${editTable?.capacity || 4}" min="1" max="20" /></div>
    <div class="form-group"><label class="form-label">Shape</label>
      <select id="t-shape" class="form-input">
        <option value="circle" ${editTable?.shape === 'circle' ? 'selected' : ''}>Circle</option>
        <option value="rectangle" ${editTable?.shape === 'rectangle' ? 'selected' : ''}>Rectangle</option>
        <option value="hexagon" ${editTable?.shape === 'hexagon' ? 'selected' : ''}>Hexagon</option>
      </select></div>
    <div style="display:flex;gap:0.75rem;margin-top:1rem;">
      <button class="btn btn-secondary" style="flex:1;" id="t-cancel">Cancel</button>
      <button class="btn btn-primary" style="flex:1;" id="t-save">Save Table</button>
    </div>
    <p id="t-err" style="color:var(--danger);font-size:0.8rem;margin-top:0.5rem;display:none;"></p>
  `, { small: true });

  document.querySelector(`#${mid} .modal-close`)?.addEventListener('click', () => closeModal(mid));
  document.getElementById('t-cancel')?.addEventListener('click', () => closeModal(mid));
  document.getElementById('t-save')?.addEventListener('click', async () => {
    const num = document.getElementById('t-num').value.trim();
    const cap = parseInt(document.getElementById('t-cap').value);
    const shape = document.getElementById('t-shape').value;
    if (!num) { document.getElementById('t-err').textContent = 'Table number required'; document.getElementById('t-err').style.display = 'block'; return; }
    const hotel = AppState.hotel;
    if (editTable) {
      const { error } = await supabase.from('tables').update({ table_number: num, capacity: cap, shape }).eq('id', editTable.id);
      if (error) { document.getElementById('t-err').textContent = error.message; document.getElementById('t-err').style.display = 'block'; return; }
    } else {
      const { error } = await supabase.from('tables').insert({ hotel_id: hotel.id, table_number: num, capacity: cap, shape, position_x: Math.round(Math.random() * 600) + 80, position_y: Math.round(Math.random() * 400) + 80 });
      if (error) { document.getElementById('t-err').textContent = error.message; document.getElementById('t-err').style.display = 'block'; return; }
    }
    showToast(editTable ? 'Table updated' : 'Table added', 'success');
    closeModal(mid);
    renderTab('floorplan');
  });
}

// ─── Menu Tab ─────────────────────────────────────────────────────────────────
async function renderMenu() {
  const hotel = AppState.hotel;
  const { data: items } = await supabase.from('menu_items').select('*').eq('hotel_id', hotel.id).order('category');

  const categories = ['All', ...new Set(items?.map(i => i.category) || [])];
  window._menuItems = items || [];
  window._menuCat = 'All';

  document.getElementById('page-content').innerHTML = `
    <div style="margin-bottom:2rem; display:flex; justify-content:space-between; align-items:flex-end;">
      <div>
        <h2 style="font-family:'Inter', sans-serif; font-size:2.5rem; font-weight:300; letter-spacing:-0.03em; margin:0;">Menu</h2>
        <p style="color:var(--text-muted); font-size:0.85rem; text-transform:uppercase; letter-spacing:0.15em; margin-top:0.5rem;">Digital Catalog</p>
      </div>
      <div style="display:flex;gap:0.5rem;">
        <input type="text" id="menu-search" class="form-input" placeholder="🔍 Search menu…" style="width:200px;" oninput="filterMenuSearch()" />
        <button class="btn btn-primary" onclick="showMenuItemModal()" style="box-shadow: 0 4px 14px rgba(168,164,255,0.4);">+ Add Item</button>
      </div>
    </div>
    <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-bottom:1.5rem;">
      ${categories.map(c => `<button class="tab-btn ${c === 'All' ? 'active' : ''}" onclick="filterMenuCat('${c}')" data-cat="${c}">${c}</button>`).join('')}
    </div>
    <div id="menu-grid" class="menu-grid"></div>`;

  window.filterMenuCat = (cat) => {
    window._menuCat = cat;
    document.querySelectorAll('[data-cat]').forEach(b => b.classList.toggle('active', b.dataset.cat === cat));
    renderMenuGrid();
  };
  window.filterMenuSearch = () => renderMenuGrid();
  window.showMenuItemModal = (item = null) => openMenuItemModal(item);
  window.toggleMenuAvail = toggleMenuAvail;
  window.deleteMenuItem = deleteMenuItem;

  renderMenuGrid();
}

function renderMenuGrid() {
  const search = document.getElementById('menu-search')?.value.toLowerCase() || '';
  const cat = window._menuCat || 'All';
  const items = (window._menuItems || []).filter(i =>
    (cat === 'All' || i.category === cat) &&
    (!search || i.name.toLowerCase().includes(search) || i.category.toLowerCase().includes(search))
  );
  const hotel = AppState.hotel;
  const grid = document.getElementById('menu-grid');
  if (!grid) return;

  if (!items.length) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><div class="empty-icon">🍽️</div><h3>No items found</h3><p>Add menu items or clear your search.</p></div>`;
    return;
  }

  grid.innerHTML = items.map(item => `
    <div class="menu-card">
      ${item.image_url
      ? `<img src="${item.image_url}" alt="${item.name}" class="menu-card-img" style="display:block;" />`
      : `<div class="menu-card-img">${categoryEmoji(item.category)}</div>`}
      <div class="menu-card-body">
        <div class="menu-card-name">${item.name}</div>
        <div class="menu-card-cat">${item.category}</div>
        <div class="menu-card-price">${formatCurrency(item.price, hotel.currency)}</div>
        <div style="display:flex;align-items:center;gap:0.5rem;margin-top:0.5rem;">
          <label class="toggle-switch" title="${item.is_available ? 'Available' : 'Unavailable'}">
            <input type="checkbox" ${item.is_available ? 'checked' : ''} onchange="toggleMenuAvail('${item.id}',this.checked)" />
            <span class="toggle-slider"></span>
          </label>
          <span style="font-size:0.75rem;color:var(--text-muted);">${item.is_available ? 'Available' : 'Hidden'}</span>
        </div>
        <div class="menu-card-actions">
          <button class="btn btn-secondary btn-sm" style="flex:1;" onclick="showMenuItemModal(${JSON.stringify(item).replace(/"/g, '&quot;')})">✏️ Edit</button>
          <button class="btn btn-danger btn-sm" onclick="deleteMenuItem('${item.id}')">🗑️</button>
        </div>
      </div>
    </div>`).join('');
}

function categoryEmoji(cat) {
  const map = { Starters: '🥗', Mains: '🍛', Desserts: '🍨', Drinks: '🥤', Biryani: '🍚', Pizza: '🍕', Burgers: '🍔', Salads: '🥙', Soups: '🍲' };
  return map[cat] || '🍽️';
}

async function toggleMenuAvail(id, avail) {
  const { error } = await supabase.from('menu_items').update({ is_available: avail }).eq('id', id);
  if (error) showToast(error.message, 'error');
  else {
    const item = window._menuItems?.find(i => i.id === id);
    if (item) item.is_available = avail;
    showToast(`Item ${avail ? 'enabled' : 'disabled'}`, 'success');
  }
}

async function deleteMenuItem(id) {
  const ok = await showConfirm({ title: 'Delete Menu Item', message: 'This action cannot be undone.', confirmText: 'Delete', danger: true, icon: '🗑️' });
  if (!ok) return;
  const { error } = await supabase.from('menu_items').delete().eq('id', id);
  if (error) showToast(error.message, 'error');
  else {
    window._menuItems = window._menuItems?.filter(i => i.id !== id);
    showToast('Item deleted', 'success');
    renderMenuGrid();
  }
}

function openMenuItemModal(item = null) {
  const hotel = AppState.hotel;
  const mid = openModal(`
    <div class="modal-header">
      <h2>${item ? 'Edit' : 'Add'} Menu Item</h2>
      <button class="modal-close">✕</button>
    </div>
    <div class="form-group"><label class="form-label">Name</label>
      <input type="text" id="mi-name" class="form-input" value="${item?.name || ''}" placeholder="Butter Chicken" required /></div>
    <div class="form-group"><label class="form-label">Category</label>
      <input type="text" id="mi-cat" class="form-input" value="${item?.category || ''}" list="cat-list" placeholder="e.g. Mains, Starters…" />
      <datalist id="cat-list"><option value="Starters"><option value="Mains"><option value="Desserts"><option value="Drinks"><option value="Biryani"><option value="Pizza"><option value="Burgers"><option value="Salads"><option value="Soups"></datalist>
    </div>
    <div class="form-group"><label class="form-label">Price (${hotel.currency || 'INR'})</label>
      <input type="number" id="mi-price" class="form-input" value="${item?.price || ''}" placeholder="0.00" min="0" step="0.01" required /></div>
    <div class="form-group"><label class="form-label">Description (optional)</label>
      <input type="text" id="mi-desc" class="form-input" value="${item?.description || ''}" placeholder="Short description…" /></div>
    <div class="form-group"><label class="form-label">Image Upload</label>
      <input type="file" id="mi-img" class="form-input" accept="image/*" /></div>
    ${item?.image_url ? `<img src="${item.image_url}" style="width:80px;height:60px;object-fit:cover;border-radius:8px;margin-bottom:0.75rem;" />` : ''}
    <div style="display:flex;align-items:center;gap:0.75rem;margin-bottom:1rem;">
      <label class="toggle-switch"><input type="checkbox" id="mi-avail" ${item?.is_available !== false ? 'checked' : ''}><span class="toggle-slider"></span></label>
      <span style="font-size:0.875rem;">Available</span>
    </div>
    <div style="display:flex;gap:0.75rem;">
      <button class="btn btn-secondary" style="flex:1;" id="mi-cancel">Cancel</button>
      <button class="btn btn-primary" style="flex:1;" id="mi-save">Save Item</button>
    </div>
    <p id="mi-err" style="color:var(--danger);font-size:0.8rem;margin-top:0.5rem;display:none;"></p>
  `);

  document.querySelector(`#${mid} .modal-close`)?.addEventListener('click', () => closeModal(mid));
  document.getElementById('mi-cancel')?.addEventListener('click', () => closeModal(mid));
  document.getElementById('mi-save')?.addEventListener('click', () => saveMenuItem(mid, item));
}

async function saveMenuItem(mid, existingItem) {
  const name = document.getElementById('mi-name').value.trim();
  const cat = document.getElementById('mi-cat').value.trim();
  const price = parseFloat(document.getElementById('mi-price').value);
  const desc = document.getElementById('mi-desc').value.trim();
  const avail = document.getElementById('mi-avail').checked;
  const file = document.getElementById('mi-img').files[0];
  const hotel = AppState.hotel;
  const errEl = document.getElementById('mi-err');

  if (!name || !cat || isNaN(price)) {
    errEl.textContent = 'Name, category and price are required.';
    errEl.style.display = 'block'; return;
  }

  const btn = document.getElementById('mi-save');
  btn.disabled = true; btn.innerHTML = '<span class="spin-sm"></span> Saving…';

  let imageUrl = existingItem?.image_url || null;
  if (file) {
    const path = `menu/${hotel.id}/${Date.now()}-${file.name}`;
    const { error: upErr } = await supabase.storage.from('hotel-assets').upload(path, file, { upsert: true });
    if (upErr) { showToast('Image upload failed: ' + upErr.message, 'error'); }
    else {
      const { data: urlData } = supabase.storage.from('hotel-assets').getPublicUrl(path);
      imageUrl = urlData.publicUrl;
    }
  }

  const payload = { hotel_id: hotel.id, name, category: cat, price, description: desc, is_available: avail, image_url: imageUrl };

  const { data, error } = existingItem
    ? await supabase.from('menu_items').update(payload).eq('id', existingItem.id).select().single()
    : await supabase.from('menu_items').insert(payload).select().single();

  btn.disabled = false; btn.innerHTML = 'Save Item';

  if (error) { errEl.textContent = error.message; errEl.style.display = 'block'; return; }

  // Update local cache
  if (existingItem) {
    const idx = window._menuItems?.findIndex(i => i.id === existingItem.id);
    if (idx >= 0) window._menuItems[idx] = data;
  } else {
    window._menuItems = [...(window._menuItems || []), data];
  }

  showToast(existingItem ? 'Item updated!' : 'Item added!', 'success');
  closeModal(mid);
  renderMenuGrid();
}

// ─── Tables Tab ───────────────────────────────────────────────────────────────
async function renderTables() {
  const hotel = AppState.hotel;
  const { data: tables } = await supabase.from('tables').select('*').eq('hotel_id', hotel.id).order('table_number');

  const statusBadge = (s) => ({ free: 'badge-green', occupied: 'badge-red', reserved: 'badge-amber' })[s] || 'badge-gray';
  document.getElementById('page-content').innerHTML = `
    <div style="margin-bottom:2rem; display:flex; justify-content:space-between; align-items:flex-end;">
      <div>
        <h2 style="font-family:'Inter', sans-serif; font-size:2.5rem; font-weight:300; letter-spacing:-0.03em; margin:0;">Tables</h2>
        <p style="color:var(--text-muted); font-size:0.85rem; text-transform:uppercase; letter-spacing:0.15em; margin-top:0.5rem;">Floor Plan Management</p>
      </div>
      <button class="btn btn-primary" onclick="ownerAddTable2()" style="box-shadow: 0 4px 14px rgba(168,164,255,0.4);">+ Add Table</button>
    </div>
    <div class="card"><div style="overflow-x:auto;">
      <table class="data-table">
        <thead><tr><th>#</th><th>Number</th><th>Capacity</th><th>Shape</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${tables?.length ? tables.map((t, i) => `<tr>
          <td>${i + 1}</td><td><strong>T${t.table_number}</strong></td>
          <td>${t.capacity} people</td><td>${t.shape}</td>
          <td><span class="badge ${statusBadge(t.status)}">${t.status}</span></td>
          <td style="display:flex;gap:0.5rem;">
            <button class="btn btn-secondary btn-sm" onclick="ownerEditTable(${JSON.stringify(t).replace(/"/g, '&quot;')})">Edit</button>
            <button class="btn btn-danger btn-sm" onclick="ownerDeleteTable('${t.id}')">Delete</button>
          </td>
        </tr>`).join('') : `<tr><td colspan="6"><div class="empty-state"><div class="empty-icon">🪑</div><h3>No tables</h3></div></td></tr>`}
        </tbody>
      </table>
    </div></div>`;

  window.ownerAddTable2 = () => { showAddTableModal(); };
  window.ownerEditTable = (t) => { showAddTableModal(t); };
  window.ownerDeleteTable = async (id) => {
    const ok = await showConfirm({ title: 'Delete Table', message: 'This will also delete related orders.', confirmText: 'Delete', danger: true });
    if (!ok) return;
    const { error } = await supabase.from('tables').delete().eq('id', id);
    if (error) showToast(error.message, 'error'); else { showToast('Table deleted', 'success'); renderTables(); }
  };
}

// ─── Team Tab ─────────────────────────────────────────────────────────────────
async function renderTeam() {
  const hotel = AppState.hotel;
  const { data: members } = await supabase
    .from('team_members')
    .select('*, profiles(full_name,email,unique_user_id)')
    .eq('hotel_id', hotel.id)
    .order('created_at');

  const pending = members?.filter(m => m.status === 'pending') || [];
  const approved = members?.filter(m => m.status === 'approved') || [];

  const roleColor = { owner: 'badge-purple', waiter: 'badge-blue', cook: 'badge-amber' };

  document.getElementById('page-content').innerHTML = `
    <div style="margin-bottom:2.5rem;">
      <h2 style="font-family:'Inter', sans-serif; font-size:2.5rem; font-weight:300; letter-spacing:-0.03em; margin:0;">Team</h2>
      <p style="color:var(--text-muted); font-size:0.85rem; text-transform:uppercase; letter-spacing:0.15em; margin-top:0.5rem;">Staff Directory</p>
    </div>

    ${pending.length ? `
    <div class="card" style="margin-bottom:1.25rem;">
      <div class="card-header"><h3>⏳ Pending Requests (${pending.length})</h3></div>
      <div style="overflow-x:auto;"><table class="data-table">
        <thead><tr><th>Name</th><th>Email</th><th>User ID</th><th>Role</th><th>Action</th></tr></thead>
        <tbody>${pending.map(m => `<tr>
          <td>${m.profiles?.full_name || '?'}</td>
          <td>${m.profiles?.email || '?'}</td>
          <td><span style="font-family:monospace;">${m.profiles?.unique_user_id || '?'}</span></td>
          <td><span class="badge ${roleColor[m.role] || 'badge-gray'}">${m.role}</span></td>
          <td style="display:flex;gap:0.5rem;">
            <button class="btn btn-success btn-sm" onclick="approveMember('${m.id}')">✔ Approve</button>
            <button class="btn btn-danger btn-sm" onclick="rejectMember('${m.id}')">✖ Reject</button>
          </td>
        </tr>`).join('')}
        </tbody>
      </table></div>
    </div>` : ''}

    <div class="card" style="margin-bottom:1.25rem;">
      <div class="card-header"><h3>Invite by User ID</h3></div>
      <div class="card-body" style="display:flex;gap:0.75rem;flex-wrap:wrap;align-items:flex-end;">
        <div style="flex:1;min-width:160px;">
          <label class="form-label">User ID (8 chars)</label>
          <input type="text" id="inv-uid" class="form-input" placeholder="e.g. HX4R2T9K" maxlength="8" style="text-transform:uppercase;letter-spacing:0.1em;" />
        </div>
        <div style="flex:1;min-width:120px;">
          <label class="form-label">Role</label>
          <select id="inv-role" class="form-input"><option value="waiter">Waiter</option><option value="cook">Cook</option></select>
        </div>
        <button class="btn btn-primary" onclick="inviteByUID()">Add to Team</button>
      </div>
      <p id="inv-err" style="color:var(--danger);font-size:0.8rem;margin:0.5rem 1.25rem 0;display:none;"></p>
    </div>

    <div class="card">
      <div class="card-header"><h3>Team Members (${approved.length})</h3></div>
      <div style="overflow-x:auto;"><table class="data-table">
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Actions</th></tr></thead>
        <tbody>${approved.length ? approved.map(m => `<tr>
          <td>${m.profiles?.full_name || '?'}</td>
          <td>${m.profiles?.email || '?'}</td>
          <td><span class="badge ${roleColor[m.role] || 'badge-gray'}">${m.role}</span></td>
          <td style="display:flex;gap:0.5rem;">
            ${m.role !== 'owner' ? `
            <select class="form-input" style="width:110px;padding:0.3rem 0.5rem;font-size:0.8rem;" onchange="changeRole('${m.id}',this.value)">
              <option value="waiter" ${m.role === 'waiter' ? 'selected' : ''}>Waiter</option>
              <option value="cook" ${m.role === 'cook' ? 'selected' : ''}>Cook</option>
            </select>
            <button class="btn btn-danger btn-sm" onclick="removeMember('${m.id}')">Remove</button>` : '<span style="color:var(--text-muted);font-size:0.8rem;">Owner</span>'}
          </td>
        </tr>`).join('') : `<tr><td colspan="4"><div class="empty-state"><div class="empty-icon">👥</div><h3>No team members</h3></div></td></tr>`}
        </tbody>
      </table></div>
    </div>`;

  window.approveMember = async (id) => {
    await supabase.from('team_members').update({ status: 'approved' }).eq('id', id);
    showToast('Member approved!', 'success'); renderTeam();
  };
  window.rejectMember = async (id) => {
    const ok = await showConfirm({ title: 'Reject Request', message: 'Remove this join request?', confirmText: 'Reject', danger: true });
    if (!ok) return;
    await supabase.from('team_members').update({ status: 'rejected' }).eq('id', id);
    showToast('Request rejected', 'info'); renderTeam();
  };
  window.changeRole = async (id, role) => {
    await supabase.from('team_members').update({ role }).eq('id', id);
    showToast('Role updated', 'success');
  };
  window.removeMember = async (id) => {
    const ok = await showConfirm({ title: 'Remove Member', message: 'Remove this person from your hotel team?', confirmText: 'Remove', danger: true });
    if (!ok) return;
    await supabase.from('team_members').delete().eq('id', id);
    showToast('Member removed', 'info'); renderTeam();
  };
  window.inviteByUID = async () => {
    const uid = document.getElementById('inv-uid').value.trim().toUpperCase();
    const role = document.getElementById('inv-role').value;
    const errEl = document.getElementById('inv-err');
    errEl.style.display = 'none';
    if (uid.length !== 8) { errEl.textContent = 'User ID must be 8 characters.'; errEl.style.display = 'block'; return; }
    const { data: profile } = await supabase.from('profiles').select('id').eq('unique_user_id', uid).maybeSingle();
    if (!profile) { errEl.textContent = 'User not found.'; errEl.style.display = 'block'; return; }
    const { error } = await supabase.from('team_members').upsert({ hotel_id: hotel.id, user_id: profile.id, role, status: 'approved' });
    if (error) { errEl.textContent = error.message; errEl.style.display = 'block'; return; }
    showToast('Member added to team!', 'success'); document.getElementById('inv-uid').value = ''; renderTeam();
  };
}

// ─── Orders Tab ───────────────────────────────────────────────────────────────
async function renderOrders() {
  const hotel = AppState.hotel;
  const { data: orders } = await supabase
    .from('orders')
    .select('*, tables(table_number), profiles!orders_waiter_id_fkey(full_name)')
    .eq('hotel_id', hotel.id)
    .order('created_at', { ascending: false })
    .limit(100);

  const statusBadge = (s) => {
    const map = { pending: 'badge-amber', confirmed: 'badge-blue', preparing: 'badge-purple', ready: 'badge-green', served: 'badge-gray', cancelled: 'badge-red' };
    return `<span class="badge ${map[s] || 'badge-gray'}">${s}</span>`;
  };

  document.getElementById('page-content').innerHTML = `
    <div style="margin-bottom:2rem; display:flex; justify-content:space-between; align-items:flex-end;">
      <div>
        <h2 style="font-family:'Inter', sans-serif; font-size:2.5rem; font-weight:300; letter-spacing:-0.03em; margin:0;">Orders</h2>
        <p style="color:var(--text-muted); font-size:0.85rem; text-transform:uppercase; letter-spacing:0.15em; margin-top:0.5rem;">Transaction History</p>
      </div>
      <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
        <select id="ord-status" class="form-input" style="width:140px; border-radius:0.5rem;" onchange="filterOrders()">
          <option value="">All Statuses</option>
          <option>pending</option><option>confirmed</option><option>preparing</option>
          <option>ready</option><option>served</option><option>cancelled</option>
        </select>
        <input type="date" id="ord-date" class="form-input" style="width:160px; border-radius:0.5rem;" onchange="filterOrders()" />
        <button class="btn btn-secondary" onclick="exportOrdersCSV()">⬇ Export CSV</button>
      </div>
    </div>
    <div class="card"><div style="overflow-x:auto;" id="orders-table-wrap">
      <table class="data-table" id="orders-data-table">
        <thead><tr><th>Order ID</th><th>Table</th><th>Customer</th><th>Waiter</th><th>Total</th><th>Status</th><th>Date</th><th>Actions</th></tr></thead>
        <tbody id="orders-tbody">
          ${orders?.length ? orders.map(o => `<tr>
            <td style="font-family:monospace;font-size:0.8rem;">#${o.id?.slice(0, 8).toUpperCase()}</td>
            <td>T${o.tables?.table_number || '?'}</td>
            <td>${o.customer_name || 'Walk-in'}</td>
            <td>${o.profiles?.full_name || '—'}</td>
            <td>${formatCurrency(o.total, hotel.currency)}</td>
            <td>${statusBadge(o.status)}</td>
            <td style="font-size:0.8rem;color:var(--text-muted);">${new Date(o.created_at).toLocaleDateString()}</td>
            <td><select class="form-input" style="width:110px;padding:0.3rem;font-size:0.78rem;" onchange="changeOrdStatus('${o.id}',this.value)">
              <option value="pending" ${o.status === 'pending' ? 'selected' : ''}>pending</option>
              <option value="confirmed" ${o.status === 'confirmed' ? 'selected' : ''}>confirmed</option>
              <option value="preparing" ${o.status === 'preparing' ? 'selected' : ''}>preparing</option>
              <option value="ready" ${o.status === 'ready' ? 'selected' : ''}>ready</option>
              <option value="served" ${o.status === 'served' ? 'selected' : ''}>served</option>
              <option value="cancelled" ${o.status === 'cancelled' ? 'selected' : ''}>cancelled</option>
            </select></td>
          </tr>`).join('') : `<tr><td colspan="8"><div class="empty-state"><div class="empty-icon">📋</div><h3>No orders found</h3></div></td></tr>`}
        </tbody>
      </table>
    </div></div>`;

  window._allOrders = orders || [];
  window.filterOrders = () => {
    const status = document.getElementById('ord-status').value;
    const date = document.getElementById('ord-date').value;
    let filtered = window._allOrders;
    if (status) filtered = filtered.filter(o => o.status === status);
    if (date) filtered = filtered.filter(o => o.created_at.startsWith(date));
    document.getElementById('orders-tbody').innerHTML = filtered.map(o => `<tr>
      <td style="font-family:monospace;font-size:0.8rem;">#${o.id?.slice(0, 8).toUpperCase()}</td>
      <td>T${o.tables?.table_number || '?'}</td><td>${o.customer_name || 'Walk-in'}</td>
      <td>${o.profiles?.full_name || '—'}</td><td>${formatCurrency(o.total, hotel.currency)}</td>
      <td><span class="badge ${{ pending: 'badge-amber', confirmed: 'badge-blue', preparing: 'badge-purple', ready: 'badge-green', served: 'badge-gray', cancelled: 'badge-red' }[o.status] || 'badge-gray'}">${o.status}</span></td>
      <td style="font-size:0.8rem;color:var(--text-muted);">${new Date(o.created_at).toLocaleDateString()}</td>
      <td><select class="form-input" style="width:110px;padding:0.3rem;font-size:0.78rem;" onchange="changeOrdStatus('${o.id}',this.value)">
        ${['pending', 'confirmed', 'preparing', 'ready', 'served', 'cancelled'].map(s => `<option value="${s}" ${o.status === s ? 'selected' : ''}>${s}</option>`).join('')}
      </select></td>
    </tr>`).join('') || `<tr><td colspan="8"><div class="empty-state"><div class="empty-icon">📋</div><h3>No orders match</h3></div></td></tr>`;
  };

  window.changeOrdStatus = async (id, status) => {
    const { error } = await supabase.from('orders').update({ status }).eq('id', id);
    if (error) showToast(error.message, 'error'); else showToast('Status updated', 'success');
  };

  window.exportOrdersCSV = () => {
    const rows = [['Order ID', 'Tables', 'Customer', 'Waiter', 'Subtotal', 'Tax', 'Total', 'Status', 'Date']];
    (window._allOrders || []).forEach(o => rows.push([
      o.id?.slice(0, 8).toUpperCase(), o.tables?.table_number, o.customer_name || 'Walk-in',
      o.profiles?.full_name, o.subtotal, o.tax, o.total, o.status,
      new Date(o.created_at).toLocaleString(),
    ]));
    const csv = rows.map(r => r.join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `orders-${new Date().toISOString().slice(0, 10)}.csv` });
    a.click(); URL.revokeObjectURL(url);
  };
}

// ─── Reports Tab ──────────────────────────────────────────────────────────────
async function renderReports() {
  const hotel = AppState.hotel;
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [{ data: recentOrders }, { data: topItems }] = await Promise.all([
    supabase.from('orders').select('total, status, created_at').eq('hotel_id', hotel.id).gte('created_at', sevenDaysAgo).order('created_at'),
    supabase.from('order_items').select('quantity, menu_items(name)').eq('orders.hotel_id', hotel.id).limit(200),
  ]);

  // Build 7-day revenue
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - 6 + i);
    return d.toISOString().slice(0, 10);
  });
  const revenueByDay = {};
  days.forEach(d => revenueByDay[d] = 0);
  recentOrders?.filter(o => o.status === 'served').forEach(o => {
    const d = o.created_at.slice(0, 10);
    if (revenueByDay[d] !== undefined) revenueByDay[d] += Number(o.total);
  });

  // Status distribution
  const statusCount = {};
  recentOrders?.forEach(o => { statusCount[o.status] = (statusCount[o.status] || 0) + 1; });

  document.getElementById('page-content').innerHTML = `
    <div style="margin-bottom:2.5rem;">
      <h2 style="font-family:'Inter', sans-serif; font-size:2.5rem; font-weight:300; letter-spacing:-0.03em; margin:0;">Reports</h2>
      <p style="color:var(--text-muted); font-size:0.85rem; text-transform:uppercase; letter-spacing:0.15em; margin-top:0.5rem;">Deep Analytics</p>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:1.5rem;">
      <div class="card"><div class="card-header"><h3>Revenue — Last 7 Days</h3></div>
        <div class="card-body"><div class="chart-container"><canvas id="chart-revenue"></canvas></div></div>
      </div>
      <div class="card"><div class="card-header"><h3>Orders by Status</h3></div>
        <div class="card-body"><div class="chart-container"><canvas id="chart-status"></canvas></div></div>
      </div>
    </div>`;

  // Destroy old charts
  Object.values(chartInstances).forEach(c => c?.destroy());
  chartInstances = {};

  const chartDefaults = {
    color: 'rgba(234,234,234,0.7)',
    plugins: { legend: { labels: { color: 'rgba(234,234,234,0.7)' } } },
  };

  chartInstances.revenue = new Chart(document.getElementById('chart-revenue'), {
    type: 'bar',
    data: {
      labels: days.map(d => new Date(d + 'T12:00:00').toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' })),
      datasets: [{ label: `Revenue (${hotel.currency || 'INR'})`, data: days.map(d => revenueByDay[d]), backgroundColor: 'rgba(108,99,255,0.7)', borderRadius: 6 }],
    },
    options: {
      responsive: true, maintainAspectRatio: false, plugins: chartDefaults.plugins,
      scales: { x: { ticks: { color: 'rgba(234,234,234,0.5)' }, grid: { color: 'rgba(255,255,255,0.04)' } }, y: { ticks: { color: 'rgba(234,234,234,0.5)' }, grid: { color: 'rgba(255,255,255,0.04)' } } }
    }
  });

  chartInstances.status = new Chart(document.getElementById('chart-status'), {
    type: 'doughnut',
    data: {
      labels: Object.keys(statusCount),
      datasets: [{ data: Object.values(statusCount), backgroundColor: ['#f59e0b', '#3b82f6', '#6c63ff', '#10b981', '#94a3b8', '#ef4444'] }],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: chartDefaults.plugins },
  });
}

// ─── Settings Tab ─────────────────────────────────────────────────────────────
async function renderSettings() {
  const hotel = AppState.hotel;
  document.getElementById('page-content').innerHTML = `
    <div style="margin-bottom:2.5rem;">
      <h2 style="font-family:'Inter', sans-serif; font-size:2.5rem; font-weight:300; letter-spacing:-0.03em; margin:0;">Settings</h2>
      <p style="color:var(--text-muted); font-size:0.85rem; text-transform:uppercase; letter-spacing:0.15em; margin-top:0.5rem;">Preferences</p>
    </div>
    <div class="card" style="max-width:600px;margin-bottom:1.5rem;">
      <div class="card-header"><h3>Hotel Settings</h3></div>
      <div class="card-body">
        <div class="form-group"><label class="form-label">Hotel Name</label>
          <input type="text" id="set-name" class="form-input" value="${hotel.name || ''}" /></div>
        <div class="form-group"><label class="form-label">Address</label>
          <input type="text" id="set-addr" class="form-input" value="${hotel.address || ''}" /></div>
        <div class="form-group"><label class="form-label">Currency</label>
          <select id="set-curr" class="form-input">
            <option value="INR" ${hotel.currency === 'INR' ? 'selected' : ''}>INR ₹</option>
            <option value="USD" ${hotel.currency === 'USD' ? 'selected' : ''}>USD $</option>
            <option value="EUR" ${hotel.currency === 'EUR' ? 'selected' : ''}>EUR €</option>
            <option value="GBP" ${hotel.currency === 'GBP' ? 'selected' : ''}>GBP £</option>
          </select></div>
        <div class="form-group"><label class="form-label">Logo Image</label>
          <input type="file" id="set-logo" class="form-input" accept="image/*" /></div>
        ${hotel.logo_url ? `<img src="${hotel.logo_url}" style="width:80px;height:60px;object-fit:cover;border-radius:8px;margin-bottom:0.75rem;" />` : ''}
        <div style="margin-bottom:0.5rem;padding:0.625rem 0.875rem;background:rgba(108,99,255,0.1);border-radius:0.5rem;font-size:0.85rem;">
          Hotel ID: <strong style="font-family:monospace;color:var(--primary);letter-spacing:0.05em;">${hotel.unique_hotel_id}</strong>
          &nbsp;<button class="btn btn-secondary btn-sm" onclick="navigator.clipboard.writeText('${hotel.unique_hotel_id}').then(()=>showToast('Hotel ID copied!','success'))">Copy</button>
        </div>
        <button class="btn btn-primary" onclick="saveSettings()">Save Changes</button>
      </div>
    </div>
    <div class="card" style="max-width:600px;border-color:rgba(239,68,68,0.3);">
      <div class="card-header" style="border-color:rgba(239,68,68,0.2);"><h3 style="color:var(--danger);">⚠️ Danger Zone</h3></div>
      <div class="card-body">
        <p style="font-size:0.875rem;color:var(--text-muted);margin-bottom:1rem;">Deleting your hotel is permanent and cannot be undone. All tables, orders, menu items, and team memberships will be deleted.</p>
        <button class="btn btn-danger" onclick="deleteHotel()">Delete Hotel</button>
      </div>
    </div>`;

  window.saveSettings = async () => {
    const name = document.getElementById('set-name').value.trim();
    const address = document.getElementById('set-addr').value.trim();
    const currency = document.getElementById('set-curr').value;
    const file = document.getElementById('set-logo').files[0];
    let logoUrl = hotel.logo_url;

    if (file) {
      const path = `logos/${hotel.id}/${Date.now()}-${file.name}`;
      const { error: upErr } = await supabase.storage.from('hotel-assets').upload(path, file, { upsert: true });
      if (upErr) { showToast('Logo upload failed', 'error'); }
      else {
        const { data } = supabase.storage.from('hotel-assets').getPublicUrl(path);
        logoUrl = data.publicUrl;
      }
    }

    const { error } = await supabase.from('hotels').update({ name, address, currency, logo_url: logoUrl }).eq('id', hotel.id);
    if (error) { showToast(error.message, 'error'); return; }
    AppState.hotel = { ...hotel, name, address, currency, logo_url: logoUrl };
    document.getElementById('sidebar-hotel-name').textContent = name;
    document.getElementById('topbar-hotel-tag').textContent = name;
    showToast('Settings saved!', 'success');
  };

  window.deleteHotel = async () => {
    const ok = await showConfirm({ title: 'Delete Hotel', message: `Type DELETE to confirm deletion of "${hotel.name}". This cannot be undone.`, confirmText: 'Delete Hotel', danger: true, icon: '🗑️' });
    if (!ok) return;
    const { error } = await supabase.from('hotels').delete().eq('id', hotel.id);
    if (error) { showToast(error.message, 'error'); return; }
    showToast('Hotel deleted', 'info');
    await supabase.auth.signOut();
    window.location.reload();
  };
}

export { renderTab as initOwnerDashboard };