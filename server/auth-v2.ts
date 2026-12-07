import express, { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { db, logAudit } from './db.ts';
import { generateSessionToken, hashSecret, hashSessionToken, normalizePhone, verifySecret } from './security.ts';
import { createOtpCode, sendWhatsAppOtp } from './whatsapp.ts';

type AccountRow = {
  id: number;
  barhamtosh_id: string;
  phone: string;
  username: string;
  name: string;
  email: string | null;
  avatar_url: string | null;
  password_hash: string | null;
  role: string;
  verification_level: string;
  is_minor: number;
  guardian_user_id: number | null;
  privacy_settings: string;
  is_active: number;
  phone_verified: number;
  age: number | null;
  gender: string | null;
  failed_login_attempts: number;
  locked_until: string | null;
};

export function ensureBarhamtoshAuthSchema() {
  const columns = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  const existing = new Set(columns.map((column) => column.name));
  const additions: Array<[string, string]> = [
    ['age', 'INTEGER'],
    ['gender', "TEXT CHECK (gender IN ('male', 'female') OR gender IS NULL)"],
    // Existing users were created only after the legacy OTP verification flow.
    ['phone_verified', 'INTEGER NOT NULL DEFAULT 1'],
    ['failed_login_attempts', 'INTEGER NOT NULL DEFAULT 0'],
    ['locked_until', 'TEXT'],
  ];
  for (const [name, definition] of additions) {
    if (!existing.has(name)) db.exec(`ALTER TABLE users ADD COLUMN ${name} ${definition}`);
  }
}

function rateLimit(maxHits: number, windowMs: number) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const phone = typeof req.body?.phone === 'string' ? normalizePhone(req.body.phone) || req.body.phone : '';
    const key = `${req.ip || 'unknown'}:${req.path}:${phone}`;
    const now = Date.now();
    const current = buckets.get(key);
    if (!current || current.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (current.count >= maxHits) {
      return res.status(429).json({ error: 'تم تجاوز عدد المحاولات المسموح. حاول لاحقاً.' });
    }
    current.count += 1;
    return next();
  };
}

function nextBarhamtoshId(): string {
  const row = db.prepare('SELECT MAX(id) AS maxId FROM users').get() as { maxId: number | null };
  return `BT-${100026 + (row?.maxId ?? 0)}`;
}

function publicUser(user: AccountRow) {
  return {
    id: user.id,
    barhamtosh_id: user.barhamtosh_id,
    phone: user.phone,
    username: user.username,
    name: user.name,
    email: user.email,
    avatar_url: user.avatar_url,
    role: user.role,
    verification_level: user.verification_level,
    is_minor: user.is_minor === 1,
    guardian_user_id: user.guardian_user_id,
    privacy_settings: user.privacy_settings,
    age: user.age,
    gender: user.gender,
    phone_verified: user.phone_verified === 1,
  };
}

function issueSession(user: AccountRow) {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)').run(user.id, tokenHash, expiresAt);
  return { token, expiresAt };
}

async function createAndSendOtp(phone: string, userId: number) {
  const code = createOtpCode();
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  db.prepare('UPDATE otp_codes SET verified = 1 WHERE phone = ? AND verified = 0').run(phone);
  const inserted = db.prepare('INSERT INTO otp_codes (phone, code_hash, expires_at, attempts, verified) VALUES (?, ?, ?, 0, 0)').run(
    phone,
    hashSecret(code),
    expiresAt
  );
  const delivery = await sendWhatsAppOtp(phone, code);
  if (!delivery.delivered) {
    db.prepare('DELETE FROM otp_codes WHERE id = ?').run(inserted.lastInsertRowid);
    return { ok: false as const, detail: delivery.detail };
  }
  logAudit(userId, 'WHATSAPP_OTP_SENT', 'auth', phone);
  return { ok: true as const, expiresAt, previewOtp: delivery.previewOtp };
}

function verifyOtp(phone: string, code: string) {
  const otp = db.prepare(
    'SELECT * FROM otp_codes WHERE phone = ? AND verified = 0 ORDER BY id DESC LIMIT 1'
  ).get(phone) as { id: number; code_hash: string; expires_at: string; attempts: number } | undefined;
  if (!otp) return { ok: false as const, status: 400, error: 'لا يوجد رمز تحقق نشط. اطلب رمزاً جديداً.' };
  if (otp.attempts >= 5) return { ok: false as const, status: 429, error: 'تم تجاوز عدد محاولات التحقق. اطلب رمزاً جديداً.' };
  if (new Date(otp.expires_at).getTime() <= Date.now()) return { ok: false as const, status: 400, error: 'انتهت صلاحية رمز التحقق.' };
  if (!verifySecret(code, otp.code_hash)) {
    db.prepare('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?').run(otp.id);
    return { ok: false as const, status: 400, error: 'رمز التحقق غير صحيح.' };
  }
  db.prepare('UPDATE otp_codes SET verified = 1 WHERE id = ?').run(otp.id);
  return { ok: true as const };
}

function validateProfile(age: unknown, gender: unknown) {
  return Number.isInteger(age) && Number(age) >= 1 && Number(age) <= 120 && (gender === 'male' || gender === 'female');
}

export function createAuthV2Router() {
  const router = express.Router();

  // Legacy OTP-only authentication is blocked in production. Test preview is explicitly opt-in.
  router.use((req, res, next) => {
    if (req.path === '/request-otp' || req.path === '/verify-otp') {
      if (process.env.NODE_ENV === 'production' || process.env.BARHAMTOSH_ALLOW_PREVIEW_OTP !== 'true') {
        return res.status(410).json({ error: 'تم إيقاف تسجيل الدخول القديم. استخدم رقم الهاتف وكلمة المرور والتحقق عبر واتساب.' });
      }
    }
    return next();
  });

  router.post('/register', rateLimit(5, 15 * 60 * 1000), async (req, res) => {
    const phone = normalizePhone(String(req.body?.phone || ''));
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const usernameInput = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '') : '';
    const email = typeof req.body?.email === 'string' && req.body.email.trim() ? req.body.email.trim() : null;
    const age = req.body?.age;
    const gender = req.body?.gender;

    if (!phone) return res.status(400).json({ error: 'يرجى إدخال رقم هاتف صحيح.' });
    if (password.length < 8) return res.status(400).json({ error: 'يجب ألا تقل كلمة المرور عن 8 أحرف.' });
    if (name.length < 2) return res.status(400).json({ error: 'يرجى إدخال الاسم الكامل.' });
    if (!validateProfile(age, gender)) return res.status(400).json({ error: 'السن والنوع حقول إلزامية. اختر ذكر أو أنثى وأدخل سناً صحيحاً.' });
    if (db.prepare('SELECT id FROM users WHERE phone = ?').get(phone)) {
      return res.status(409).json({ error: 'رقم الهاتف مسجل بالفعل. استخدم الدخول أو تحديث الحساب القديم.' });
    }

    const digits = phone.replace(/\D/g, '');
    const username = usernameInput || `citizen_${digits.slice(-8)}`;
    if (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) {
      return res.status(409).json({ error: 'اسم المستخدم مستخدم بالفعل.' });
    }

    const id = db.prepare(
      `INSERT INTO users (barhamtosh_id, phone, username, name, email, password_hash, role, verification_level, is_minor, is_active, age, gender, phone_verified)
       VALUES (?, ?, ?, ?, ?, ?, 'citizen', 'pending_whatsapp', ?, 0, ?, ?, 0)`
    ).run(nextBarhamtoshId(), phone, username, name, email, hashSecret(password), Number(age) < 18 ? 1 : 0, Number(age), gender).lastInsertRowid as number;

    const sent = await createAndSendOtp(phone, id);
    if (!sent.ok) {
      db.prepare('DELETE FROM users WHERE id = ?').run(id);
      return res.status(503).json({ error: 'تعذر إرسال رسالة واتساب. لم يتم إنشاء الحساب؛ راجع إعدادات واتساب للأعمال.' });
    }

    logAudit(id, 'USER_REGISTRATION_PENDING_WHATSAPP', 'users', id);
    return res.status(202).json({
      ok: true,
      phone,
      expiresInSeconds: 300,
      previewOtp: sent.previewOtp,
      message: 'أرسلنا رمز التحقق إلى واتساب. لن يتم تفعيل الحساب قبل التحقق.',
    });
  });

  router.post('/verify-registration', rateLimit(10, 5 * 60 * 1000), (req, res) => {
    const phone = normalizePhone(String(req.body?.phone || ''));
    const code = String(req.body?.code || '').trim();
    if (!phone || !/^\d{6}$/.test(code)) return res.status(400).json({ error: 'رقم الهاتف أو رمز التحقق غير صحيح.' });
    const user = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone) as AccountRow | undefined;
    if (!user || user.verification_level !== 'pending_whatsapp') return res.status(400).json({ error: 'لا يوجد تسجيل بانتظار التحقق لهذا الرقم.' });
    const verified = verifyOtp(phone, code);
    if (!verified.ok) return res.status(verified.status).json({ error: verified.error });

    db.prepare("UPDATE users SET phone_verified = 1, is_active = 1, verification_level = 'phone_verified' WHERE id = ?").run(user.id);
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as AccountRow;
    const session = issueSession(updated);
    const profiles = db.prepare('SELECT * FROM activity_profiles WHERE user_id = ?').all(user.id);
    logAudit(user.id, 'USER_REGISTERED', 'users', user.id, `BT_ID=${user.barhamtosh_id}`);
    return res.json({ ...session, user: publicUser(updated), profiles });
  });

  router.post('/login', rateLimit(10, 10 * 60 * 1000), (req, res) => {
    const phone = normalizePhone(String(req.body?.phone || ''));
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!phone || !password) return res.status(400).json({ error: 'رقم الهاتف وكلمة المرور مطلوبان.' });
    const user = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone) as AccountRow | undefined;
    if (!user) return res.status(401).json({ error: 'رقم الهاتف أو كلمة المرور غير صحيحة.' });
    if (!user.password_hash) return res.status(409).json({ error: 'هذا حساب قديم. حدّث الحساب أولاً برمز واتساب ثم أنشئ كلمة مرور سرية.' , upgradeRequired: true });
    if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
      return res.status(429).json({ error: 'تم إيقاف محاولات الدخول مؤقتاً. حاول لاحقاً.' });
    }
    if (!user.password_hash || !verifySecret(password, user.password_hash)) {
      const attempts = (user.failed_login_attempts || 0) + 1;
      const lockedUntil = attempts >= 5 ? new Date(Date.now() + 5 * 60 * 1000).toISOString() : null;
      db.prepare('UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?').run(attempts, lockedUntil, user.id);
      return res.status(401).json({ error: 'رقم الهاتف أو كلمة المرور غير صحيحة.' });
    }
    if (!user.is_active || !user.phone_verified) return res.status(403).json({ error: 'يجب التحقق من رقم الهاتف عبر واتساب أولاً.' });
    if (!Number.isInteger(user.age) || !user.gender) return res.status(403).json({ error: 'أكمل بيانات السن والنوع قبل الدخول.' });

    db.prepare('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(user.id);
    const session = issueSession(user);
    const profiles = db.prepare('SELECT * FROM activity_profiles WHERE user_id = ?').all(user.id);
    logAudit(user.id, 'USER_LOGIN_PASSWORD', 'users', user.id);
    return res.json({ ...session, user: publicUser(user), profiles });
  });

  router.get('/me', (req, res) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) return res.status(401).json({ error: 'يجب تسجيل الدخول أولاً.' });
    const tokenHash = hashSessionToken(token);
    const session = db.prepare(
      'SELECT user_id, active_profile_id, expires_at FROM sessions WHERE token_hash = ?'
    ).get(tokenHash) as { user_id: number; active_profile_id: number | null; expires_at: string } | undefined;
    if (!session || new Date(session.expires_at).getTime() <= Date.now()) {
      return res.status(401).json({ error: 'انتهت جلسة الدخول. سجّل الدخول مرة أخرى.' });
    }
    const user = db.prepare('SELECT * FROM users WHERE id = ? AND is_active = 1').get(session.user_id) as AccountRow | undefined;
    if (!user) return res.status(401).json({ error: 'الحساب غير نشط.' });
    const profiles = db.prepare('SELECT * FROM activity_profiles WHERE user_id = ?').all(user.id);
    return res.json({ user: publicUser(user), profiles, activeProfileId: session.active_profile_id ?? null });
  });

  router.post('/upgrade/request', rateLimit(5, 15 * 60 * 1000), async (req, res) => {
    const phone = normalizePhone(String(req.body?.phone || ''));
    if (!phone) return res.status(400).json({ error: 'رقم الهاتف غير صحيح.' });
    const user = db.prepare('SELECT id FROM users WHERE phone = ?').get(phone) as { id: number } | undefined;
    if (!user) return res.status(404).json({ error: 'لم نعثر على حساب بهذا الرقم.' });
    const sent = await createAndSendOtp(phone, user.id);
    if (!sent.ok) return res.status(503).json({ error: 'تعذر إرسال رسالة واتساب. حاول لاحقاً.' });
    return res.status(202).json({ ok: true, phone, expiresInSeconds: 300, previewOtp: sent.previewOtp });
  });

  router.post('/upgrade/verify', rateLimit(10, 5 * 60 * 1000), (req, res) => {
    const phone = normalizePhone(String(req.body?.phone || ''));
    const code = String(req.body?.code || '').trim();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const age = req.body?.age;
    const gender = req.body?.gender;
    if (!phone || !/^\d{6}$/.test(code)) return res.status(400).json({ error: 'رقم الهاتف أو رمز التحقق غير صحيح.' });
    if (password.length < 8) return res.status(400).json({ error: 'كلمة المرور يجب ألا تقل عن 8 أحرف.' });
    if (!validateProfile(age, gender)) return res.status(400).json({ error: 'السن والنوع حقول إلزامية.' });
    const user = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone) as AccountRow | undefined;
    if (!user) return res.status(404).json({ error: 'لم نعثر على حساب بهذا الرقم.' });
    if (!user.is_active) return res.status(403).json({ error: 'الحساب موقوف ولا يمكن تحديث بيانات الدخول.' });
    const verified = verifyOtp(phone, code);
    if (!verified.ok) return res.status(verified.status).json({ error: verified.error });

    db.prepare("UPDATE users SET password_hash = ?, age = ?, gender = ?, is_minor = ?, phone_verified = 1, verification_level = 'phone_verified', failed_login_attempts = 0, locked_until = NULL WHERE id = ?")
      .run(hashSecret(password), Number(age), gender, Number(age) < 18 ? 1 : 0, user.id);
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as AccountRow;
    const session = issueSession(updated);
    const profiles = db.prepare('SELECT * FROM activity_profiles WHERE user_id = ?').all(user.id);
    logAudit(user.id, 'LEGACY_ACCOUNT_UPGRADED', 'users', user.id);
    return res.json({ ...session, user: publicUser(updated), profiles });
  });

  return router;
}
