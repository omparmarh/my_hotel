// js/realtime.js — All Supabase Realtime subscriptions

import supabase from './supabase.js';

let channels = {};

export function subscribeOrders(hotelId, onInsert, onUpdate) {
  if (channels.orders) { supabase.removeChannel(channels.orders); }
  channels.orders = supabase.channel(`orders-${hotelId}`)
    .on('postgres_changes', {
      event: 'INSERT', schema: 'public', table: 'orders',
      filter: `hotel_id=eq.${hotelId}`,
    }, (payload) => onInsert && onInsert(payload.new))
    .on('postgres_changes', {
      event: 'UPDATE', schema: 'public', table: 'orders',
      filter: `hotel_id=eq.${hotelId}`,
    }, (payload) => onUpdate && onUpdate(payload.new))
    .subscribe();
  return channels.orders;
}

export function subscribeTables(hotelId, onUpdate) {
  if (channels.tables) { supabase.removeChannel(channels.tables); }
  channels.tables = supabase.channel(`tables-${hotelId}`)
    .on('postgres_changes', {
      event: 'UPDATE', schema: 'public', table: 'tables',
      filter: `hotel_id=eq.${hotelId}`,
    }, (payload) => onUpdate && onUpdate(payload.new))
    .subscribe();
  return channels.tables;
}

export function subscribeTeamMembers(hotelId, onInsert, onUpdate) {
  if (channels.team) { supabase.removeChannel(channels.team); }
  channels.team = supabase.channel(`team-${hotelId}`)
    .on('postgres_changes', {
      event: 'INSERT', schema: 'public', table: 'team_members',
      filter: `hotel_id=eq.${hotelId}`,
    }, (payload) => onInsert && onInsert(payload.new))
    .on('postgres_changes', {
      event: 'UPDATE', schema: 'public', table: 'team_members',
      filter: `hotel_id=eq.${hotelId}`,
    }, (payload) => onUpdate && onUpdate(payload.new))
    .subscribe();
  return channels.team;
}

// ─── Table Locking Presence ───────────────────────────────────────────────────
let presenceChannel = null;

export function trackTablePresence(hotelId, userId, tableId, onPresenceUpdate) {
  if (presenceChannel) { supabase.removeChannel(presenceChannel); }
  presenceChannel = supabase.channel(`table-locks-${hotelId}`, {
    config: { presence: { key: userId } },
  });

  presenceChannel
    .on('presence', { event: 'sync' }, () => {
      const state = presenceChannel.presenceState();
      onPresenceUpdate && onPresenceUpdate(state);
    })
    .on('presence', { event: 'join' }, ({ newPresences }) => {
      onPresenceUpdate && onPresenceUpdate(presenceChannel.presenceState());
    })
    .on('presence', { event: 'leave' }, () => {
      onPresenceUpdate && onPresenceUpdate(presenceChannel.presenceState());
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED' && tableId) {
        await presenceChannel.track({ user_id: userId, table_id: tableId, timestamp: Date.now() });
      }
    });

  return presenceChannel;
}

export function untrackTablePresence() {
  if (presenceChannel) {
    presenceChannel.untrack();
    supabase.removeChannel(presenceChannel);
    presenceChannel = null;
  }
}

export function getTableLockedBy(presenceState, tableId) {
  for (const [userId, presences] of Object.entries(presenceState)) {
    for (const p of presences) {
      if (p.table_id === tableId) return p;
    }
  }
  return null;
}

// ─── Cleanup ──────────────────────────────────────────────────────────────────
export function removeAllChannels() {
  Object.values(channels).forEach(ch => supabase.removeChannel(ch));
  channels = {};
  if (presenceChannel) {
    supabase.removeChannel(presenceChannel);
    presenceChannel = null;
  }
}
