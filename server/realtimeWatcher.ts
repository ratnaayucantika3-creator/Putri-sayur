import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { config } from './config';
import { logger } from './logger';

export type ServerRealtimeStatus = 'SUBSCRIBED' | 'CONNECTING' | 'DISCONNECTED' | 'DISABLED';

export interface RealtimeChangeEvent {
  table: string;
  eventType: string;
  timestamp: string;
}

type ChangeListener = (event: RealtimeChangeEvent) => void;

let realtimeClient: SupabaseClient | null = null;
let channel: RealtimeChannel | null = null;
let status: ServerRealtimeStatus = 'DISABLED';
let lastEventAt: string | null = null;
let lastChangedTable: string | null = null;
const listeners = new Set<ChangeListener>();

export function getServerRealtimeInfo() {
  return {
    status,
    lastEventAt,
    lastChangedTable,
  };
}

export function onRealtimeDbChange(listener: ChangeListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function startServerRealtimeWatcher(): void {
  if (!config.supabase.isConfigured) {
    status = 'DISABLED';
    return;
  }
  if (channel) return;

  const key = config.supabase.serviceKey || config.supabase.anonKey;
  if (!key) {
    status = 'DISABLED';
    return;
  }

  status = 'CONNECTING';
  realtimeClient = createClient(config.supabase.url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    realtime: { params: { eventsPerSecond: 10 } },
  });

  channel = realtimeClient
    .channel('segar-server-db-watcher')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public' },
      (payload) => {
        const table = String(payload.table || 'unknown');
        if (table === 'db_transaction_logs') return;

        const evt: RealtimeChangeEvent = {
          table,
          eventType: String(payload.eventType || 'CHANGE'),
          timestamp: new Date().toISOString(),
        };
        lastEventAt = evt.timestamp;
        lastChangedTable = evt.table;

        logger.info('realtime.postgres_change', {
          table: evt.table,
          eventType: evt.eventType,
        });

        for (const fn of listeners) {
          try {
            fn(evt);
          } catch {
          }
        }
      }
    )
    .subscribe((state) => {
      if (state === 'SUBSCRIBED') {
        status = 'SUBSCRIBED';
        logger.info('realtime.watcher_subscribed', { schema: 'public' });
      } else if (state === 'CLOSED' || state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') {
        status = 'DISCONNECTED';
        logger.warn('realtime.watcher_status', { state });
      }
    });
}
