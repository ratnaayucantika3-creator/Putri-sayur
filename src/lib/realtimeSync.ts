import type { RealtimeChannel } from '@supabase/supabase-js';
import { isSupabaseFrontendConfigured, supabase } from './supabase';

export type ClientRealtimeStatus = 'SUBSCRIBED' | 'CONNECTING' | 'DISCONNECTED' | 'DISABLED';

export interface ExternalDbChangePayload {
  table: string;
  eventType: string;
  timestamp: string;
}

let ignoreLocalEchoUntil = 0;

export function markLocalMutation(windowMs = 2800): void {
  ignoreLocalEchoUntil = Math.max(ignoreLocalEchoUntil, Date.now() + windowMs);
}

export function subscribeSupabaseRealtime(callbacks: {
  onStatusChange: (status: ClientRealtimeStatus) => void;
  onExternalChange: (evt: ExternalDbChangePayload) => void;
}): () => void {
  const client = supabase;
  if (!isSupabaseFrontendConfigured || !client) {
    callbacks.onStatusChange('DISABLED');
    return () => {};
  }

  callbacks.onStatusChange('CONNECTING');

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let lastPendingEvent: ExternalDbChangePayload | null = null;

  const channel: RealtimeChannel = client
    .channel(`segar-client-sync-${Date.now()}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public' },
      (payload) => {
        const table = String(payload.table || 'unknown');
        if (table === 'db_transaction_logs') return;

        if (Date.now() < ignoreLocalEchoUntil) return;

        lastPendingEvent = {
          table,
          eventType: String(payload.eventType || 'CHANGE'),
          timestamp: new Date().toISOString(),
        };

        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          if (lastPendingEvent) {
            const evt = lastPendingEvent;
            lastPendingEvent = null;
            callbacks.onExternalChange(evt);
          }
        }, 650);
      }
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        callbacks.onStatusChange('SUBSCRIBED');
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        callbacks.onStatusChange('DISCONNECTED');
      }
    });

  return () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    client.removeChannel(channel);
  };
}
