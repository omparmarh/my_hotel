// js/print.js — Receipt builder and print trigger

import { AppState } from './ui.js';

/**
 * Build the receipt HTML and trigger window.print()
 * @param {Object} order - Order row from Supabase
 * @param {Array}  items - Order items with menu_item details
 * @param {Object} hotel - Hotel row
 * @param {Object} waiter - Profile of the waiter
 * @param {Object} table - Table row
 */
export function printBill({ order, items, hotel, waiter, table }) {
  if (!order || !items) {
    console.warn('[print] Missing order data');
    return;
  }

  const currency = hotel?.currency || 'INR';
  const currencySymbol = { INR: '₹', USD: '$', EUR: '€', GBP: '£' }[currency] || currency;

  const dateStr = new Date(order.created_at).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });

  const orderIdShort = order.id?.substring(0, 8).toUpperCase() || 'N/A';
  const subtotal = Number(order.subtotal).toFixed(2);
  const tax      = Number(order.tax).toFixed(2);
  const total    = Number(order.total).toFixed(2);

  const itemRows = items.map(item => {
    const name  = item.menu_items?.name || item.name || 'Item';
    const qty   = item.quantity;
    const price = Number(item.unit_price).toFixed(2);
    const itot  = Number(item.item_total).toFixed(2);
    const instr = item.special_instructions
      ? `<tr><td colspan="4" class="item-instruction">↳ ${item.special_instructions}</td></tr>`
      : '';
    return `
      <tr>
        <td>${name}</td>
        <td class="col-qty">${qty}</td>
        <td class="col-price">${currencySymbol}${price}</td>
        <td class="col-total">${currencySymbol}${itot}</td>
      </tr>${instr}
    `;
  }).join('');

  const logoHTML = hotel?.logo_url
    ? `<img src="${hotel.logo_url}" class="receipt-logo" alt="Logo" />`
    : '';

  const receiptEl = document.getElementById('receipt-print');
  receiptEl.innerHTML = `
    <div class="receipt-header">
      ${logoHTML}
      <h1 class="receipt-hotel-name">${hotel?.name || 'My Hotel'}</h1>
      <p class="receipt-address">${hotel?.address || ''}</p>
      <p class="receipt-date">${dateStr}</p>
      <p class="receipt-order-id">Order #${orderIdShort}</p>
    </div>
    <hr class="receipt-divider" />
    <p class="receipt-table">Table: <strong>${table?.table_number || '—'}</strong></p>
    <p class="receipt-customer">Customer: ${order.customer_name || 'Walk-in'}</p>
    <p class="receipt-waiter">Served by: ${waiter?.full_name || '—'}</p>
    <hr class="receipt-divider" />
    <table class="receipt-items">
      <thead>
        <tr>
          <th>Item</th>
          <th class="col-qty">Qty</th>
          <th class="col-price">Price</th>
          <th class="col-total">Total</th>
        </tr>
      </thead>
      <tbody>${itemRows}</tbody>
    </table>
    <hr class="receipt-divider" />
    <div class="receipt-totals">
      <div><span>Subtotal:</span><span>${currencySymbol}${subtotal}</span></div>
      <div><span>GST (18%):</span><span>${currencySymbol}${tax}</span></div>
      <div class="receipt-grand-total"><span>TOTAL:</span><span>${currencySymbol}${total}</span></div>
    </div>
    <hr class="receipt-divider" />
    <div class="receipt-footer">
      <p>Thank you for visiting ${hotel?.name || 'us'}!</p>
      <p>Please visit again. 😊</p>
    </div>
  `;

  // Give browser time to render before printing
  setTimeout(() => window.print(), 100);
}

/**
 * Format a currency value
 */
export function formatCurrency(amount, currency = 'INR') {
  const symbols = { INR: '₹', USD: '$', EUR: '€', GBP: '£' };
  return (symbols[currency] || currency) + Number(amount || 0).toFixed(2);
}

/**
 * Calculate order totals
 */
export function calculateTotals(cartItems) {
  const subtotal = cartItems.reduce((sum, i) => sum + (i.unit_price * i.quantity), 0);
  const tax      = subtotal * 0.18;
  const total    = subtotal + tax;
  return { subtotal, tax, total };
}
