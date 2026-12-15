import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { config } from './config';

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

function boundSerializedPayload(value: unknown): unknown {
  if (!config.logging.logDbPayload || value === undefined) return undefined;
  const sanitized = sanitizeValue(value);
  try {
    const raw = JSON.stringify(sanitized);
    if (raw.length <= config.logging.maxBodyChars) {
      return sanitized;
    }
    return {
      _truncated: true,
      totalChars: raw.length,
      preview: raw.slice(0, config.logging.maxBodyChars),
    };
  } catch {
    return '[UNSERIALIZABLE]';
  }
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

function emit(level: LogLevel, event: string, fields: Record<string, unknown> = {}): void {
  if (LEVEL_RANK[level] < LEVEL_RANK[config.logging.level]) return;

  const entry: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    level,
    service: config.serviceName,
    env: config.nodeEnv,
    event,
    ...fields,
  };

  for (const key of Object.keys(entry)) {
    if (entry[key] === undefined) delete entry[key];
  }

  const line =
    config.logging.format === 'pretty'
      ? JSON.stringify(entry, null, 2)
      : JSON.stringify(entry);

  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export interface DbOperationLogParams {
  operation: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'ROLLBACK' | 'TX' | 'BACKUP';
  collection: string;
  storageMode: 'supabase' | 'local-json' | 'supabase-storage';
  requestId?: string;
  cfRay?: string;
  actor?: string;
  txId?: string;
  recordId?: string;
  durationMs: number;
  status?: number;
  rowCount?: number;
  payload?: unknown;
  dbData?: unknown;
  meta?: Record<string, unknown>;
}

export const logger = {
  debug(event: string, fields?: Record<string, unknown>) {
    emit('debug', event, fields);
  },

  info(event: string, fields?: Record<string, unknown>) {
    emit('info', event, fields);
  },

  warn(event: string, fields?: Record<string, unknown>) {
    emit('warn', event, fields);
  },

  error(event: string, err: unknown, fields?: Record<string, unknown>) {
    emit('error', event, {
      ...fields,
      error: serializeError(err),
    });
  },

  dbOp(params: DbOperationLogParams) {
    const dbSummary =
      params.dbData !== undefined ? boundSerializedPayload(params.dbData) : undefined;
    const reqPayload =
      params.payload !== undefined ? boundSerializedPayload(params.payload) : undefined;

    emit('info', `db.${params.operation.toLowerCase()}`, {
      operation: params.operation,
      collection: params.collection,
      storageMode: params.storageMode,
      requestId: params.requestId,
      cfRay: params.cfRay,
      actor: params.actor,
      txId: params.txId,
      recordId: params.recordId,
      status: params.status ?? 200,
      rowCount: params.rowCount,
      durationMs: Math.round(params.durationMs * 100) / 100,
      payload: reqPayload,
      dbData: dbSummary,
      ...(params.meta || {}),
    });
  },

  dbError(
    params: Omit<DbOperationLogParams, 'dbData'> & {
      error: unknown;
    }
  ) {
    emit('error', `db.${params.operation.toLowerCase()}.error`, {
      operation: params.operation,
      collection: params.collection,
      storageMode: params.storageMode,
      requestId: params.requestId,
      cfRay: params.cfRay,
      actor: params.actor,
      txId: params.txId,
      recordId: params.recordId,
      status: params.status ?? 500,
      durationMs: Math.round(params.durationMs * 100) / 100,
      payload: params.payload !== undefined ? boundSerializedPayload(params.payload) : undefined,
      error: serializeError(params.error),
      ...(params.meta || {}),
    });
  },
};

export interface RequestTraceContext {
  requestId: string;
  cfRay?: string;
  cfConnectingIp?: string;
  actor: string;
  actorId?: string;
  startedAt: number;
}

declare global {
  namespace Express {
    interface Request {
      trace?: RequestTraceContext;
    }
  }
}

export function requestObservabilityMiddleware(req: Request, res: Response, next: NextFunction): void {
  const cfRay = req.header('cf-ray') || undefined;
  const cfConnectingIp = req.header('cf-connecting-ip') || undefined;
  const requestId = req.header('x-request-id') || cfRay || crypto.randomUUID();
  const actor = req.header('x-actor') || 'anonymous';
  const actorId = req.header('x-actor-id') || undefined;
  const startedAt = performance.now();

  req.trace = {
    requestId,
    cfRay,
    cfConnectingIp,
    actor,
    actorId,
    startedAt,
  };

  res.setHeader('x-request-id', requestId);

  res.on('finish', () => {
    if (!req.path.startsWith('/api')) return;
    const durationMs = Math.round((performance.now() - startedAt) * 100) / 100;
    const level: LogLevel =
      res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';

    emit(level, 'http.request', {
      requestId,
      cfRay,
      cfConnectingIp: req.header('cf-connecting-ip') || undefined,
      ip: req.ip,
      actor: req.trace?.actor || 'anonymous',
      method: req.method,
      path: req.originalUrl || req.path,
      status: res.statusCode,
      durationMs,
      userAgent: req.header('user-agent')?.slice(0, 120),
    });
  });

  next();
}
