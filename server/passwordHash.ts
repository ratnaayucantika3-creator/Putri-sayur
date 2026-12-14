import crypto from 'node:crypto';

const HASH_PREFIX = 'scrypt$';
const KEY_LEN = 64;

export function isPasswordHashed(value: string): boolean {
  return typeof value === 'string' && value.startsWith(HASH_PREFIX) && value.split('$').length === 3;
}

export function hashPassword(plain: string): string {
  const trimmed = String(plain);
  if (isPasswordHashed(trimmed)) return trimmed;
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(trimmed, salt, KEY_LEN).toString('hex');
  return `${HASH_PREFIX}${salt}$${derived}`;
}

export function verifyPassword(plain: string, stored: string): boolean {
  if (!stored) return false;
  if (isPasswordHashed(stored)) {
    const [, salt, storedHex] = stored.split('$');
    if (!salt || !storedHex) return false;
    try {
      const derivedBuf = crypto.scryptSync(String(plain), salt, KEY_LEN);
      const storedBuf = Buffer.from(storedHex, 'hex');
      if (derivedBuf.length !== storedBuf.length) return false;
      return crypto.timingSafeEqual(derivedBuf, storedBuf);
    } catch {
      return false;
    }
  }
  return stored === String(plain);
}

export function maskPasswordHash(stored: string): string {
  if (!stored) return '';
  if (isPasswordHashed(stored)) {
    const [, salt, key] = stored.split('$');
    return `scrypt$${salt.slice(0, 6)}...${key.slice(-6)}`;
  }
  return 'hashed';
}
