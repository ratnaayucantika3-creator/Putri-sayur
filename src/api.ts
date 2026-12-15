import type {
  BackupArchiveInfo,
  DatabaseState,
  StoreProfile,
  TransactionLogEntry,
  TransactionSystemStatus,
} from '../shared/types';
import { markLocalMutation } from './lib/realtimeSync';

export type CollectionKey =
  | 'units'
  | 'products'
  | 'departments'
  | 'customers'
  | 'customerPrices'
  | 'suppliers'
  | 'users'
  | 'pics'
  | 'paymentMethods'
  | 'orders'
  | 'payments'
  | 'purchases'
  | 'supplierPayments'
  | 'expenses'
  | 'opnames';

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '').replace(/\/+$/, '');
const AUTH_STORAGE_KEY = 'segarledger_auth_user';

let lastStateEtag: string | null = null;
let lastProfileEtag: string | null = null;
let lastTxId: string | undefined = undefined;
let unauthorizedHandler: (() => void) | null = null;

function getCurrentActorHeaders(): Record<string, string> {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return { 'x-actor': 'anonymous' };
    const parsed = JSON.parse(raw) as { id?: string; username?: string; token?: string };
    const headers: Record<string, string> = {
      'x-actor': parsed?.username || 'anonymous',
    };
    if (parsed?.id) headers['x-actor-id'] = parsed.id;
    if (parsed?.token) headers['Authorization'] = `Bearer ${parsed.token}`;
    return headers;
  } catch {
    return { 'x-actor': 'anonymous' };
  }
}

function captureSyncHeaders(res: Response) {
  const tx = res.headers.get('x-tx-id');
  if (tx) lastTxId = tx;
  const nextEtag = res.headers.get('x-state-etag') || res.headers.get('etag');
  if (nextEtag && !nextEtag.includes('-profile')) {
    lastStateEtag = nextEtag;
  }
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const method = (options?.method || 'GET').toUpperCase();
  const isMutation = method !== 'GET' && method !== 'HEAD';
  if (isMutation) {
    lastTxId = undefined;
    markLocalMutation();
  }

  const fullUrl = `${API_BASE}${url}`;
  const res = await fetch(fullUrl, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...getCurrentActorHeaders(),
      ...(options?.headers || {}),
    },
  });

  if (!res.ok) {
    if (res.status === 401 && url !== '/api/auth/login' && unauthorizedHandler) {
      unauthorizedHandler();
    }
    let msg = `Request failed (${res.status})`;
    try {
      const json = await res.json();
      if (json?.error) msg = json.error;
    } catch {
      const text = await res.text();
      if (text) msg = text;
    }
    throw new Error(msg);
  }

  captureSyncHeaders(res);
  return res.json() as Promise<T>;
}

export const api = {
  getLastTxId: () => lastTxId,
  setUnauthorizedHandler: (fn: (() => void) | null) => {
    unauthorizedHandler = fn;
  },
  resetSyncCache: () => {
    lastStateEtag = null;
    lastProfileEtag = null;
  },

  getPublicProfile: async (opts?: { force?: boolean }): Promise<{ changed: boolean; data: StoreProfile | null }> => {
    const headers: Record<string, string> = { ...getCurrentActorHeaders() };
    if (!opts?.force && lastProfileEtag) {
      headers['If-None-Match'] = lastProfileEtag;
    }
    const res = await fetch(`${API_BASE}/api/public/profile`, { headers });
    if (res.status === 304) {
      return { changed: false, data: null };
    }
    if (!res.ok) {
      throw new Error(`Gagal memuat profil toko (${res.status})`);
    }
    const etag = res.headers.get('etag');
    if (etag) lastProfileEtag = etag;
    const data = (await res.json()) as StoreProfile;
    return { changed: true, data };
  },

  getState: async (opts?: { force?: boolean }): Promise<{ changed: boolean; data: DatabaseState | null }> => {
    const headers: Record<string, string> = { ...getCurrentActorHeaders() };
    if (!opts?.force && lastStateEtag) {
      headers['If-None-Match'] = lastStateEtag;
    }
    const url = opts?.force ? `${API_BASE}/api/state?force=1` : `${API_BASE}/api/state`;
    const res = await fetch(url, { headers });
    if (res.status === 304) {
      return { changed: false, data: null };
    }
    if (!res.ok) {
      if (res.status === 401 && unauthorizedHandler) {
        unauthorizedHandler();
      }
      let msg = `Gagal memuat data (${res.status})`;
      try {
        const json = await res.json();
        if (json?.error) msg = json.error;
      } catch {
      }
      throw new Error(msg);
    }
    const etag = res.headers.get('etag');
    if (etag) lastStateEtag = etag;
    const data = (await res.json()) as DatabaseState;
    return { changed: true, data };
  },

  login: (username: string, password: string) =>
    request<{
      ok: boolean;
      user: { id: string; username: string; fullName: string; role: string };
      token?: string;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  resetDatabase: () => request<DatabaseState>('/api/reset', { method: 'POST' }),
  uploadImage: (dataUrl: string, filename: string) =>
    request<{ url: string }>('/api/upload', {
      method: 'POST',
      body: JSON.stringify({ dataUrl, filename }),
    }),
  updateProfile: (profile: Partial<StoreProfile>) =>
    request<StoreProfile>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(profile),
    }),
  createItem: <T,>(collection: CollectionKey, data: Partial<T>) =>
    request<T>(`/api/${collection}`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  updateItem: <T,>(collection: CollectionKey, id: string, data: Partial<T>) =>
    request<T>(`/api/${collection}/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteItem: (collection: CollectionKey, id: string) =>
    request<{ deleted: boolean; txId?: string }>(`/api/${collection}/${id}`, {
      method: 'DELETE',
    }),
  getTransactions: (params?: { action?: string; collection?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.action) qs.set('action', params.action);
    if (params?.collection) qs.set('collection', params.collection);
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return request<{ transactions: TransactionLogEntry[]; status: TransactionSystemStatus }>(
      `/api/transactions${q ? `?${q}` : ''}`
    );
  },
  rollbackTransaction: (txId: string) =>
    request<{ ok: boolean; rollbackTx: TransactionLogEntry; restored: unknown }>(
      `/api/transactions/${encodeURIComponent(txId)}/rollback`,
      { method: 'POST' }
    ),
  triggerTransactionBackup: (pruneAfterManual = false) =>
    request<{
      archived: boolean;
      reason: string;
      entryCount: number;
      remainingActiveCount: number;
      backup?: BackupArchiveInfo;
    }>('/api/transactions/backup', {
      method: 'POST',
      body: JSON.stringify({ pruneAfterManual }),
    }),
  downloadBackup: async (filename: string) => {
    const res = await fetch(
      `${API_BASE}/api/transactions/backups/${encodeURIComponent(filename)}`,
      { headers: { ...getCurrentActorHeaders() } }
    );
    if (!res.ok) {
      if (res.status === 401 && unauthorizedHandler) unauthorizedHandler();
      throw new Error(`Gagal mengunduh backup (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  },
};
