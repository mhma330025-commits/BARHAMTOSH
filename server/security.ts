import crypto from 'crypto';
import path from 'path';

// Production must use stable, independently managed secrets. Random fallbacks are
// allowed only for local development and automated tests.
if (process.env.NODE_ENV === 'production') {
  const requiredSecrets = ['SESSION_SECRET', 'HEALTH_ENCRYPTION_KEY', 'BARHAMTOSH_ADMIN_PASSCODE'];
  const missingSecrets = requiredSecrets.filter((name) => {
    const value = process.env[name];
    return !value || value.trim().length < 32;
  });
  if (missingSecrets.length > 0) {
    throw new Error(
      `Production startup blocked: configure strong (32+ character) values for: ${missingSecrets.join(', ')}`
    );
  }
}

const RUNTIME_SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const RUNTIME_HEALTH_KEY = crypto
  .createHash('sha256')
  .update(process.env.HEALTH_ENCRYPTION_KEY || RUNTIME_SESSION_SECRET)
  .digest();

export function hashSecret(value: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(value, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(value: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(value, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function hashSessionToken(token: string): string {
  return crypto.createHmac('sha256', RUNTIME_SESSION_SECRET).update(token).digest('hex');
}

export function encryptSensitiveJson(payload: unknown): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', RUNTIME_HEALTH_KEY, iv);
  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    v: 1,
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    data: encrypted.toString('hex'),
  });
}

export function decryptSensitiveJson<T = unknown>(ciphertextJson: string | null | undefined, fallback: T): T {
  if (!ciphertextJson) return fallback;
  try {
    const parsed = JSON.parse(ciphertextJson);
    if (!parsed || parsed.v !== 1 || !parsed.iv || !parsed.tag || !parsed.data) {
      return fallback;
    }
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      RUNTIME_HEALTH_KEY,
      Buffer.from(parsed.iv, 'hex')
    );
    decipher.setAuthTag(Buffer.from(parsed.tag, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(parsed.data, 'hex')),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString('utf8')) as T;
  } catch {
    return fallback;
  }
}

export function normalizePhone(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\s\-()]/g, '');
  // Egyptian mobile: 010/011/012/015 + 8 digits -> +201...
  if (/^01[0125][0-9]{8}$/.test(cleaned)) {
    return `+20${cleaned.slice(1)}`;
  }
  if (/^\+201[0125][0-9]{8}$/.test(cleaned)) {
    return cleaned;
  }
  // International E.164 (+ followed by 8 to 15 digits)
  if (/^\+[1-9][0-9]{7,14}$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

export function sanitizePublicUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/src/assets/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function safeResolveInDir(baseDir: string, unsafeSegment: string): string | null {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, unsafeSegment);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}
