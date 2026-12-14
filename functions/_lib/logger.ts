import type { RuntimeConfig } from './env';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SENSITIVE_KEY_RE = /(password|pass|secret|token|apikey|api_key|authorization|cookie|credential)/i;

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (depth > 5) return '[MAX_DEPTH]';

  if (typeof value === 'string') {
    if (value.startsWith('data:image/')) {
      return `[BASE64_IMAGE len=${value.length}]`;
    }
    if (value.length > 600) {
      return `${value.slice(0, 600)}...[truncated len=${value.length}]`;
    }
    return value;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (Array.isArray(value)) {
    const maxItems = 25;
    const sliced = value.slice(0, maxItems).map((item) => sanitizeValue(item, depth + 1));
    if (value.length > maxItems) {
      sliced.push(`[+${value.length - maxItems} more items]`);
    }
    return sliced;
  }

  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    const entries = Object.entries(value as Record<string, unknown>);
    const maxKeys = 40;
    for (let i = 0; i < Math.min(entries.length, maxKeys); i++) {
      const [k, v] = entries[i];
      if (SENSITIVE_KEY_RE.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeValue(v, depth + 1);
      }
    }
    if (entries.length > maxKeys) {
      out._truncatedKeys = entries.length - maxKeys;
    }
    return out;
  }

  return String(value);
}

function serializeError(err: unknown): Record<string, unknown> {
  if (err instanceof Error) {
    const e = err as Error & { code?: string; status?: number; details?: unknown; hint?: string };
    return {
      name: e.name,
      message: e.message,
      code: e.code,
      status: e.status,
      hint: e.hint,
      details: e.details ? sanitizeValue(e.details) : undefined,
      stack: e.stack?.split('\n').slice(0, 8).join('\n'),
    };
  }
  return { message: String(err) };
}

export interface WorkerTraceContext {
  requestId: string;
  cfRay?: string;
  cfConnectingIp?: string;
  actor: string;
  startedAt: number;
}

export function createWorkerLogger(runtime: RuntimeConfig) {
  function boundPayload(value: unknown): unknown {
    if (!runtime.logging.logDbPayload || value === undefined) return undefined;
    const sanitized = sanitizeValue(value);
    try {
      const raw = JSON.stringify(sanitized);
      if (raw.length <= runtime.logging.maxBodyChars) {
        return sanitized;
      }
      return {
        _truncated: true,
        totalChars: raw.length,
        preview: raw.slice(0, runtime.logging.maxBodyChars),
      };
    } catch {
      return '[UNSERIALIZABLE]';
    }
  }

  function emit(level: LogLevel, event: string, fields: Record<string, unknown> = {}): void {
    if (LEVEL_RANK[level] < LEVEL_RANK[runtime.logging.level]) return;

    const entry: Record<string, unknown> = {
      timestamp: new Date().toISOString(),
      level,
      service: runtime.serviceName,
      env: runtime.nodeEnv,
      runtime: 'cloudflare-pages-functions',
      event,
      ...fields,
    };

    for (const key of Object.keys(entry)) {
      if (entry[key] === undefined) delete entry[key];
    }

    const line = JSON.stringify(entry);
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.log(line);
  }

  return {
    info(event: string, fields?: Record<string, unknown>) {
      emit('info', event, fields);
    },
    warn(event: string, fields?: Record<string, unknown>) {
      emit('warn', event, fields);
    },
    error(event: string, err: unknown, fields?: Record<string, unknown>) {
      emit('error', event, { ...fields, error: serializeError(err) });
    },
    dbOp(params: {
      operation: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'ROLLBACK' | 'TX' | 'BACKUP';
      collection: string;
      storageMode: 'supabase' | 'supabase-storage';
      trace: WorkerTraceContext;
      txId?: string;
      recordId?: string;
      durationMs: number;
      status?: number;
      rowCount?: number;
      payload?: unknown;
      dbData?: unknown;
      meta?: Record<string, unknown>;
    }) {
      emit('info', `db.${params.operation.toLowerCase()}`, {
        operation: params.operation,
        collection: params.collection,
        storageMode: params.storageMode,
        requestId: params.trace.requestId,
        cfRay: params.trace.cfRay,
        actor: params.trace.actor,
        txId: params.txId,
        recordId: params.recordId,
        status: params.status ?? 200,
        rowCount: params.rowCount,
        durationMs: Math.round(params.durationMs * 100) / 100,
        payload: params.payload !== undefined ? boundPayload(params.payload) : undefined,
        dbData: params.dbData !== undefined ? boundPayload(params.dbData) : undefined,
        ...(params.meta || {}),
      });
    },
    dbError(params: {
      operation: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'ROLLBACK' | 'TX' | 'BACKUP';
      collection: string;
      storageMode: 'supabase' | 'supabase-storage';
      trace: WorkerTraceContext;
      txId?: string;
      recordId?: string;
      durationMs: number;
      status?: number;
      payload?: unknown;
      error: unknown;
      meta?: Record<string, unknown>;
    }) {
      emit('error', `db.${params.operation.toLowerCase()}.error`, {
        operation: params.operation,
        collection: params.collection,
        storageMode: params.storageMode,
        requestId: params.trace.requestId,
        cfRay: params.trace.cfRay,
        actor: params.trace.actor,
        txId: params.txId,
        recordId: params.recordId,
        status: params.status ?? 500,
        durationMs: Math.round(params.durationMs * 100) / 100,
        payload: params.payload !== undefined ? boundPayload(params.payload) : undefined,
        error: serializeError(params.error),
        ...(params.meta || {}),
      });
    },
  };
}
