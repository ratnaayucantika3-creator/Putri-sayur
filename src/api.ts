import type {
  BackupArchiveInfo,
  DatabaseState,
  StoreProfile,
  TransactionLogEntry,
  TransactionSystemStatus,
} from '../shared/types';

export type CollectionKey =
  | 'units'
  | 'products'
  | 'departments'
  | 'customers'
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

function getCurrentActor(): string {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return 'anonymous';
    const parsed = JSON.parse(raw) as { username?: string };
    return parsed?.username || 'anonymous';
  } catch {
    return 'anonymous';
  }
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const fullUrl = `${API_BASE}${url}`;
  const res = await fetch(fullUrl, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'x-actor': getCurrentActor(),
      ...(options?.headers || {}),
    },
  });
  if (!res.ok) {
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
  return res.json() as Promise<T>;
}

export const api = {
  getState: () => request<DatabaseState>('/api/state'),
  login: (username: string, password: string) =>
    request<{ ok: boolean; user: { id: string; username: string; fullName: string; role: string } }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      }
    ),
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
  getBackupDownloadUrl: (filename: string) =>
    `${API_BASE}/api/transactions/backups/${encodeURIComponent(filename)}`,
};
