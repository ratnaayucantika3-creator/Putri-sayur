import crypto from 'node:crypto';

export interface AuthTokenClaims {
  sub: string;
  username: string;
  role: string;
  iat: number;
  exp: number;
}

const DEFAULT_TTL_SECONDS = 7 * 24 * 60 * 60;
let ephemeralFallback: string | null = null;

const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;
const failedLoginBuckets = new Map<string, { count: number; resetAt: number }>();

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

export function resolveAuthSecret(explicitSecret?: string, serviceKey?: string): string {
  const explicit = (explicitSecret || '').trim();
  const svc = (serviceKey || '').trim();
  if (!explicit && !svc && !ephemeralFallback) {
    ephemeralFallback = crypto.randomBytes(32).toString('hex');
  }
  const raw = explicit || svc || ephemeralFallback!;
  return crypto.createHash('sha256').update(`segarledger-auth-v1:${raw}`).digest('hex');
}

export function signAuthToken(
  user: { id: string; username: string; role: string },
  secret: string,
  ttlSeconds = DEFAULT_TTL_SECONDS
): string {
  const now = Math.floor(Date.now() / 1000);
  const claims: AuthTokenClaims = {
    sub: user.id,
    username: user.username,
    role: user.role,
    iat: now,
    exp: now + ttlSeconds,
  };
  const payloadB64 = toBase64Url(JSON.stringify(claims));
  const sig = crypto.createHmac('sha256', secret).update(payloadB64).digest();
  return `${payloadB64}.${toBase64Url(sig)}`;
}

export function verifyAuthToken(token: string, secret: string): AuthTokenClaims | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest();
    const actualSig = fromBase64Url(sigB64);
    if (actualSig.length !== expectedSig.length) return null;
    if (!crypto.timingSafeEqual(actualSig, expectedSig)) return null;

    const claims = JSON.parse(fromBase64Url(payloadB64).toString('utf8')) as Partial<AuthTokenClaims>;
    if (!claims || typeof claims.sub !== 'string' || typeof claims.username !== 'string') {
      return null;
    }
    const now = Math.floor(Date.now() / 1000);
    if (typeof claims.exp !== 'number' || claims.exp <= now) return null;

    return {
      sub: claims.sub,
      username: claims.username,
      role: String(claims.role || 'Admin'),
      iat: Number(claims.iat || 0),
      exp: claims.exp,
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(authHeader: string | null | undefined): string | null {
  if (!authHeader) return null;
  const match = authHeader.trim().match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const bucket = failedLoginBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    if (bucket) failedLoginBuckets.delete(key);
    return { allowed: true, retryAfterSec: 0 };
  }
  if (bucket.count >= LOGIN_MAX_FAILURES) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordLoginFailure(key: string): void {
  const now = Date.now();
  if (failedLoginBuckets.size > 500) {
    for (const [k, v] of failedLoginBuckets) {
      if (v.resetAt <= now) failedLoginBuckets.delete(k);
    }
  }
  const existing = failedLoginBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    failedLoginBuckets.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    existing.count += 1;
  }
}

export function clearLoginFailures(key: string): void {
  failedLoginBuckets.delete(key);
}

const REDACT_FIELD_RE = /^(password|password_hash|secret|token|serviceKey|apiKey)$/i;

export function scrubSensitiveFields(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined || depth > 6) return value;
  if (Array.isArray(value)) return value.map((item) => scrubSensitiveFields(item, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACT_FIELD_RE.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = scrubSensitiveFields(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export const SECURITY_RESPONSE_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
