// js/utils.js — Stateless utility functions

/**
 * Generates a random alphanumeric ID.
 * @param {number} len Length of the ID
 * @returns {string}
 */
export function generateUID(len = 8) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let id = '';
  for (let i = 0; i < len; i++) {
    id += chars[Math.floor(Math.random() * chars.length)];
  }
  return id;
}

/**
 * Generates a 6-character hotel ID.
 * @returns {string}
 */
export function generateHotelID() {
  return generateUID(6);
}
