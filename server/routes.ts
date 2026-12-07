import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { db, logAudit } from './db.ts';
import {
  decryptSensitiveJson,
  encryptSensitiveJson,
  generateSessionToken,
  hashSecret,
  hashSessionToken,
  normalizePhone,
  safeResolveInDir,
  sanitizePublicUrl,
  sha256Hex,
  verifySecret,
} from './security.ts';
import { runBarhamtoshAssistant } from './ai.ts';
import { createInvoiceRouter } from './invoices.ts';
import { createNewsRouter } from './news.ts';
import { calculateDeliveryQuote, createDeliveryRouter } from './delivery.ts';
import { createInnovationsRouter } from './innovations.ts';
import { broadcastEvent } from './ws.ts';
import { buildZipArchive } from '../scripts/build-delivery-package.ts';

export interface AuthUser {
  id: number;
  barhamtosh_id: string;
  phone: string;
  username: string;
  name: string;
  email: string | null;
  avatar_url: string | null;
  role: string;
  verification_level: string;
  is_minor: number;
  guardian_user_id: number | null;
  privacy_settings: string;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
  sessionTokenHash?: string;
  activeProfileId?: number | null;
}

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '');
      const allowed = ['.jpg', '.jpeg', '.png', '.webp', '.pdf', '.mp3', '.wav', '.ogg', '.webm', '.mp4'];
      const safeExt = allowed.includes(ext) ? ext : '.bin';
      cb(null, `bt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${safeExt}`);
    },
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok =
      file.mimetype.startsWith('image/') ||
      file.mimetype.startsWith('audio/') ||
      file.mimetype.startsWith('video/') ||
      file.mimetype === 'application/pdf';
    if (!ok) return cb(new Error('نوع الملف غير مدعوم'));
    cb(null, true);
  },
});

// Simple in-memory rate limiter per IP for auth & sensitive mutations
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
function rateLimit(maxHits: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const bodyPhone = typeof req.body?.phone === 'string' ? normalizePhone(req.body.phone) || req.body.phone : '';
    const key = `${req.ip || 'local'}:${req.path}:${bodyPhone}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt < now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxHits) {
      return res.status(429).json({ error: 'تم تجاوز الحد المسموح من المحاولات، يرجى الانتظار قليلاً.' });
    }
    bucket.count += 1;
    next();
  };
}

function parseAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return next();
  const token = header.slice(7).trim();
  if (!token) return next();
  const tokenHash = hashSessionToken(token);
  const row = db
    .prepare(
      `SELECT s.user_id, s.active_profile_id, s.expires_at,
              u.id, u.barhamtosh_id, u.phone, u.username, u.name, u.email, u.avatar_url,
              u.role, u.verification_level, u.is_minor, u.guardian_user_id, u.privacy_settings, u.is_active
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as (AuthUser & { expires_at: string; active_profile_id: number | null; is_active: number }) | undefined;

  if (row && row.is_active === 1 && new Date(row.expires_at).getTime() > Date.now()) {
    req.user = {
      id: row.id,
      barhamtosh_id: row.barhamtosh_id,
      phone: row.phone,
      username: row.username,
      name: row.name,
      email: row.email,
      avatar_url: row.avatar_url,
      role: row.role,
      verification_level: row.verification_level,
      is_minor: row.is_minor,
      guardian_user_id: row.guardian_user_id,
      privacy_settings: row.privacy_settings,
    };
    req.sessionTokenHash = tokenHash;
    req.activeProfileId = row.active_profile_id;
  }
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ error: 'يجب تسجيل الدخول بحساب برهمتوش الموحد أولاً.' });
  }
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user || (req.user.role !== 'admin' && req.user.role !== 'health_director')) {
    return res.status(403).json({ error: 'صلاحية غير مصرح بها — يتطلب تفويضًا إداريًا معتمدًا.' });
  }
  next();
}

function requireStrictAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'هذا الإجراء مقصور على مدير المنصة المعتمد فقط.' });
  }
  next();
}

function nextBarhamtoshId(): string {
  const row = db.prepare(`SELECT MAX(id) as maxId FROM users`).get() as { maxId: number | null };
  const num = 100025 + (row?.maxId ?? 0) + 1;
  return `BT-${num}`;
}

function formatPublicUser(u: AuthUser, includePrivate = false) {
  let privacy = { showPhone: false, showLocation: false, postVisibility: 'village' };
  try {
    privacy = JSON.parse(u.privacy_settings);
  } catch {
    // keep default
  }
  return {
    id: u.id,
    barhamtosh_id: u.barhamtosh_id,
    username: u.username,
    name: u.name,
    avatar_url: u.avatar_url,
    role: u.role,
    verification_level: u.verification_level,
    is_minor: u.is_minor === 1,
    phone: includePrivate || privacy.showPhone ? u.phone : undefined,
    email: includePrivate ? u.email : undefined,
    privacy_settings: includePrivate ? privacy : undefined,
  };
}

export function createApiRouter() {
  const router = express.Router();
  router.use(parseAuth);

  // Health & Config Check
  router.get('/health', (_req, res) => {
    const adminExists = !!(db.prepare(`SELECT id FROM users WHERE role = 'admin' AND password_hash IS NOT NULL LIMIT 1`).get());
    const envPasscodeSet = Boolean(process.env.BARHAMTOSH_ADMIN_PASSCODE && process.env.BARHAMTOSH_ADMIN_PASSCODE.trim().length > 0);
    res.json({
      status: 'ok',
      village: 'برهمتوش — مركز السنبلاوين — محافظة الدقهلية',
      adminClaimed: adminExists || envPasscodeSet,
    });
  });

  // ==================== AUTH & UNIFIED ACCOUNT ====================
  router.post('/auth/request-otp', rateLimit(15, 60_000), (req, res) => {
    const rawPhone = String(req.body?.phone || '');
    const phone = normalizePhone(rawPhone);
    if (!phone) {
      return res.status(400).json({ error: 'يرجى إدخال رقم هاتف مصري (010/011/012/015) أو دولي صحيح.' });
    }
    // OTP delivery is not yet connected to a verified SMS provider. Never issue
    // or expose preview codes from a production deployment.
    if (process.env.NODE_ENV === 'production') {
      return res.status(503).json({
        error: 'خدمة إرسال رمز التحقق غير مفعّلة بعد. يرجى المحاولة لاحقًا.',
      });
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    db.prepare(`INSERT INTO otp_codes (phone, code_hash, expires_at) VALUES (?, ?, ?)`).run(
      phone,
      hashSecret(code),
      expiresAt
    );

    const existingUser = db.prepare(`SELECT id, name, barhamtosh_id, username FROM users WHERE phone = ?`).get(phone) as
      | { id: number; name: string; barhamtosh_id: string; username: string }
      | undefined;

    logAudit(existingUser?.id ?? null, 'OTP_REQUESTED', 'auth', phone);

    // Note: In production an SMS gateway sends the code. In preview/test without external SMS provider,
    // previewOtp is returned only when SMS_PROVIDER_URL is unset so testers can complete verification.
    res.json({
      phone,
      isExistingUser: Boolean(existingUser),
      expiresAt,
      previewOtp: code,
      message: 'تم إنشاء رمز التحقق OTP بنجاح (صالح لمدة 5 دقائق).',
    });
  });

  router.post('/auth/verify-otp', rateLimit(20, 60_000), (req, res) => {
    const phone = normalizePhone(String(req.body?.phone || ''));
    const code = String(req.body?.code || '').trim();
    const name = String(req.body?.name || '').trim();
    const usernameInput = String(req.body?.username || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    const email = req.body?.email ? String(req.body.email).trim() : null;
    const isMinor = Boolean(req.body?.isMinor);

    if (!phone || !/^[0-9]{6}$/.test(code)) {
      return res.status(400).json({ error: 'رقم الهاتف أو رمز التحقق غير صالح.' });
    }

    const otpRow = db
      .prepare(`SELECT * FROM otp_codes WHERE phone = ? AND verified = 0 ORDER BY id DESC LIMIT 1`)
      .get(phone) as { id: number; code_hash: string; expires_at: string; attempts: number } | undefined;

    if (!otpRow) {
      return res.status(400).json({ error: 'لا يوجد رمز تحقق نشط لهذا الرقم، اطلب رمزًا جديدًا.' });
    }
    if (otpRow.attempts >= 5) {
      return res.status(429).json({ error: 'تم تجاوز عدد محاولات التحقق المسموحة، اطلب رمزًا جديدًا.' });
    }
    if (new Date(otpRow.expires_at).getTime() < Date.now()) {
      return res.status(400).json({ error: 'انتهت صلاحية رمز التحقق، يرجى طلب رمز جديد.' });
    }

    const ok = verifySecret(code, otpRow.code_hash);
    if (!ok) {
      db.prepare(`UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?`).run(otpRow.id);
      return res.status(400).json({ error: 'رمز التحقق غير صحيح.' });
    }

    db.prepare(`UPDATE otp_codes SET verified = 1 WHERE id = ?`).run(otpRow.id);

    let user = db.prepare(`SELECT * FROM users WHERE phone = ?`).get(phone) as AuthUser | undefined;
    if (!user) {
      if (!name || name.length < 2) {
        return res.status(400).json({ error: 'يرجى إدخال الاسم الكامل لإتمام إنشاء الحساب الموحد.' });
      }
      const btId = nextBarhamtoshId();
      let username = usernameInput || `user_${btId.toLowerCase().replace('-', '')}`;
      const existingUsername = db.prepare(`SELECT id FROM users WHERE username = ?`).get(username);
      if (existingUsername) {
        username = `${username}_${Math.floor(100 + Math.random() * 899)}`;
      }
      // Rule 6: NEVER grant official permissions merely upon registration — always 'citizen'
      const result = db
        .prepare(
          `INSERT INTO users (barhamtosh_id, phone, username, name, email, role, verification_level, is_minor)
           VALUES (?, ?, ?, ?, ?, 'citizen', 'phone_verified', ?)`
        )
        .run(btId, phone, username, name, email, isMinor ? 1 : 0);

      user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(result.lastInsertRowid) as AuthUser;
      db.prepare(
        `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'welcome', ?, ?, 'account')`
      ).run(user.id, 'مرحبًا بك في برهمتوش', `تم إنشاء حسابك الموحد بمعرف ${user.barhamtosh_id}`);
      logAudit(user.id, 'USER_REGISTERED', 'users', user.id, `BT_ID=${user.barhamtosh_id}`);
    } else {
      logAudit(user.id, 'USER_LOGIN_OTP', 'users', user.id);
    }

    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    db.prepare(`INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)`).run(
      user.id,
      tokenHash,
      expiresAt
    );

    const profiles = db.prepare(`SELECT * FROM activity_profiles WHERE user_id = ?`).all(user.id);
    res.json({
      token,
      user: formatPublicUser(user, true),
      profiles,
    });
  });

  // First-run Admin Claim OR Passcode Admin Login
  router.post('/auth/claim-admin', rateLimit(10, 60_000), (req, res) => {
    const passcode = String(req.body?.passcode || '').trim();
    const phone = normalizePhone(String(req.body?.phone || '+201099990001')) || '+201099990001';
    const name = String(req.body?.name || 'مدير منصة برهمتوش').trim();

    if (passcode.length < 6) {
      return res.status(400).json({ error: 'يجب أن لا تقل كلمة مرور الإدارة عن 6 أحرف.' });
    }

    const envPasscode = process.env.BARHAMTOSH_ADMIN_PASSCODE?.trim();
    const existingAdmin = db
      .prepare(`SELECT * FROM users WHERE role = 'admin' AND password_hash IS NOT NULL LIMIT 1`)
      .get() as (AuthUser & { password_hash: string }) | undefined;

    if (envPasscode) {
      if (passcode !== envPasscode) {
        return res.status(403).json({ error: 'رمز الإدارة غير مطابق لإعدادات الخادم.' });
      }
    } else if (existingAdmin) {
      // Already claimed — verify against stored scrypt hash
      if (!verifySecret(passcode, existingAdmin.password_hash)) {
        return res.status(403).json({ error: 'كلمة مرور مدير المنصة غير صحيحة.' });
      }
    }

    let adminUser = existingAdmin;
    if (!adminUser) {
      const existingByPhone = db.prepare(`SELECT * FROM users WHERE phone = ?`).get(phone) as AuthUser | undefined;
      const hash = hashSecret(passcode);
      if (existingByPhone) {
        db.prepare(`UPDATE users SET role = 'admin', password_hash = ?, verification_level = 'licensed_verified' WHERE id = ?`).run(
          hash,
          existingByPhone.id
        );
        adminUser = db.prepare(`SELECT * FROM users WHERE id = ?`).get(existingByPhone.id) as AuthUser & { password_hash: string };
      } else {
        const btId = nextBarhamtoshId();
        const id = db
          .prepare(
            `INSERT INTO users (barhamtosh_id, phone, username, name, password_hash, role, verification_level)
             VALUES (?, ?, ?, ?, ?, 'admin', 'licensed_verified')`
          )
          .run(btId, phone, `admin_${btId.toLowerCase()}`, name, hash).lastInsertRowid;
        adminUser = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as AuthUser & { password_hash: string };
      }
      logAudit(adminUser.id, 'ADMIN_CLAIMED', 'users', adminUser.id);
    }

    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    db.prepare(`INSERT INTO sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)`).run(
      adminUser.id,
      tokenHash,
      expiresAt
    );

    const profiles = db.prepare(`SELECT * FROM activity_profiles WHERE user_id = ?`).all(adminUser.id);
    res.json({
      token,
      user: formatPublicUser(adminUser, true),
      profiles,
    });
  });

  router.post('/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    if (req.sessionTokenHash) {
      db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(req.sessionTokenHash);
    }
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const profiles = db.prepare(`SELECT * FROM activity_profiles WHERE user_id = ?`).all(req.user!.id);
    res.json({
      user: formatPublicUser(req.user!, true),
      profiles,
      activeProfileId: req.activeProfileId ?? null,
    });
  });

  router.patch('/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const { name, username, email, avatar_url, privacy_settings } = req.body || {};
    if (username) {
      const cleanUser = String(username).trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
      const conflict = db
        .prepare(`SELECT id FROM users WHERE username = ? AND id != ?`)
        .get(cleanUser, req.user!.id);
      if (conflict) return res.status(400).json({ error: 'اسم المستخدم محجوز بالفعل.' });
      db.prepare(`UPDATE users SET username = ? WHERE id = ?`).run(cleanUser, req.user!.id);
    }
    if (name && String(name).trim().length >= 2) {
      db.prepare(`UPDATE users SET name = ? WHERE id = ?`).run(String(name).trim(), req.user!.id);
    }
    if (email !== undefined) {
      db.prepare(`UPDATE users SET email = ? WHERE id = ?`).run(email ? String(email).trim() : null, req.user!.id);
    }
    if (avatar_url !== undefined) {
      db.prepare(`UPDATE users SET avatar_url = ? WHERE id = ?`).run(sanitizePublicUrl(avatar_url), req.user!.id);
    }
    if (privacy_settings && typeof privacy_settings === 'object') {
      db.prepare(`UPDATE users SET privacy_settings = ? WHERE id = ?`).run(
        JSON.stringify(privacy_settings),
        req.user!.id
      );
    }
    const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user!.id) as AuthUser;
    logAudit(req.user!.id, 'PROFILE_UPDATED', 'users', req.user!.id);
    res.json({ user: formatPublicUser(updated, true) });
  });

  // Switch active dashboard/profile within the single account
  router.post('/auth/switch-profile', requireAuth, (req: AuthedRequest, res) => {
    const profileId = req.body?.profileId ? Number(req.body.profileId) : null;
    if (profileId !== null) {
      const owned = db
        .prepare(`SELECT id FROM activity_profiles WHERE id = ? AND user_id = ?`)
        .get(profileId, req.user!.id);
      if (!owned) {
        return res.status(403).json({ error: 'ملف النشاط لا يتبع هذا الحساب.' });
      }
    }
    if (req.sessionTokenHash) {
      db.prepare(`UPDATE sessions SET active_profile_id = ? WHERE token_hash = ?`).run(
        profileId,
        req.sessionTokenHash
      );
    }
    res.json({ activeProfileId: profileId });
  });

  // Lookup user strictly by BARHAMTOSH ID without revealing phone
  router.get('/users/lookup/:btId', requireAuth, (req, res) => {
    const btId = String(req.params.btId || '').trim().toUpperCase();
    const user = db.prepare(`SELECT * FROM users WHERE barhamtosh_id = ?`).get(btId) as AuthUser | undefined;
    if (!user) return res.status(404).json({ error: 'لم يتم العثور على مستخدم بهذا المعرف.' });
    res.json({ user: formatPublicUser(user, false) });
  });

  // ==================== FILE UPLOADS ====================
  router.post('/upload', requireAuth, upload.single('file'), (req: AuthedRequest, res) => {
    if (!req.file) return res.status(400).json({ error: 'لم يتم إرفاق ملف صالح.' });
    const resolved = safeResolveInDir(UPLOADS_DIR, req.file.filename);
    if (!resolved) return res.status(400).json({ error: 'مسار الملف غير آمن.' });
    logAudit(req.user!.id, 'FILE_UPLOADED', 'uploads', req.file.filename, req.file.mimetype);
    res.json({
      url: `/uploads/${req.file.filename}`,
      mimetype: req.file.mimetype,
      size: req.file.size,
      originalName: req.file.originalname,
    });
  });

  // ==================== ACTIVITY PROFILES (MULTI-PROFILE) ====================
  router.get('/profiles', (req: AuthedRequest, res) => {
    const type = req.query.type ? String(req.query.type) : null;
    const q = req.query.q ? `%${String(req.query.q).trim()}%` : null;
    let sql = `SELECT ap.*, u.barhamtosh_id, u.name as owner_name, u.avatar_url as owner_avatar
               FROM activity_profiles ap JOIN users u ON ap.user_id = u.id WHERE 1=1`;
    const params: unknown[] = [];
    if (type && type !== 'all') {
      sql += ` AND ap.profile_type = ?`;
      params.push(type);
    }
    if (q) {
      sql += ` AND (ap.display_name LIKE ? OR ap.specialty LIKE ? OR ap.bio LIKE ?)`;
      params.push(q, q, q);
    }
    sql += ` ORDER BY ap.rating_avg DESC, ap.id DESC`;
    res.json({ profiles: db.prepare(sql).all(...params) });
  });

  router.post('/profiles', requireAuth, (req: AuthedRequest, res) => {
    const {
      profile_type,
      display_name,
      specialty = '',
      bio = '',
      service_areas = 'برهمتوش',
      hours = '09:00 - 21:00',
      indicative_price = '',
      license_number = null,
      is_adult_certified = false,
    } = req.body || {};

    const validTypes = [
      'doctor', 'pharmacy', 'lab', 'teacher', 'school', 'craftsman', 'technician',
      'engineer', 'merchant', 'store', 'service_provider', 'innovator', 'farmer',
      'driver', 'courier', 'organization', 'field_team',
    ];
    if (!validTypes.includes(profile_type) || !display_name || String(display_name).trim().length < 2) {
      return res.status(400).json({ error: 'بيانات ملف النشاط غير مكتملة.' });
    }
    if ((profile_type === 'driver' || profile_type === 'courier') && (req.user!.is_minor === 1 || !is_adult_certified)) {
      return res.status(403).json({
        error: 'التسجيل كمندوب توصيل أو سائق مقصور على البالغين المستوفين لشروط العمل والتراخيص فقط.',
      });
    }

    const verificationLevel = license_number ? 'docs_pending' : 'profile_complete';
    const result = db
      .prepare(
        `INSERT INTO activity_profiles (
          user_id, profile_type, display_name, specialty, bio, service_areas, hours,
          indicative_price, verification_level, license_number, is_adult_certified
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user!.id,
        profile_type,
        String(display_name).trim(),
        String(specialty).trim(),
        String(bio).trim(),
        String(service_areas).trim(),
        String(hours).trim(),
        String(indicative_price).trim(),
        verificationLevel,
        license_number ? String(license_number).trim() : null,
        is_adult_certified ? 1 : 0
      );

    logAudit(req.user!.id, 'ACTIVITY_PROFILE_CREATED', 'activity_profiles', result.lastInsertRowid, profile_type);

    let createdStoreId: number | null = null;
    if (profile_type === 'store') {
      const storeCategory = String(req.body?.store_category || specialty || 'سوبرماركت وخضار').trim();
      const prepTimeMin = Math.max(5, Number(req.body?.prep_time_min || 20));
      const deliveryAvailable = req.body?.delivery_available !== false ? 1 : 0;
      const pickupAvailable = req.body?.pickup_available !== false ? 1 : 0;
      createdStoreId = db
        .prepare(
          `INSERT INTO stores (
            owner_user_id, profile_id, name, category, description, address, prep_time_min,
            delivery_available, pickup_available, verification_level, cover_url
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          req.user!.id,
          result.lastInsertRowid,
          String(display_name).trim(),
          storeCategory,
          String(bio || `${storeCategory} — برهمتوش`).trim(),
          String(service_areas || 'برهمتوش').trim(),
          prepTimeMin,
          deliveryAvailable,
          pickupAvailable,
          verificationLevel,
          '/src/assets/images/barhamtosh_market_showcase_1796603193983.jpg'
        ).lastInsertRowid as number;
    }

    res.status(201).json({
      profile: db.prepare(`SELECT * FROM activity_profiles WHERE id = ?`).get(result.lastInsertRowid),
      storeId: createdStoreId,
    });
  });

  // ==================== UNIFIED SEARCH (PRIVACY-AWARE) ====================
  router.get('/search', (req: AuthedRequest, res) => {
    const rawQ = String(req.query.q || '').trim();
    if (!rawQ) return res.json({ results: {} });
    const q = `%${rawQ}%`;

    const users = db
      .prepare(
        `SELECT id, barhamtosh_id, username, name, avatar_url, verification_level
         FROM users
         WHERE is_active = 1 AND (barhamtosh_id LIKE ? OR username LIKE ? OR name LIKE ?)
         LIMIT 8`
      )
      .all(q, q, q);

    const profiles = db
      .prepare(
        `SELECT id, profile_type, display_name, specialty, service_areas, verification_level
         FROM activity_profiles
         WHERE display_name LIKE ? OR specialty LIKE ? OR bio LIKE ?
         LIMIT 10`
      )
      .all(q, q, q);

    const stores = db
      .prepare(`SELECT id, name, category, address FROM stores WHERE name LIKE ? OR category LIKE ? LIMIT 8`)
      .all(q, q);

    const products = db
      .prepare(
        `SELECT p.id, p.name, p.price, p.discount_price, s.name as store_name
         FROM products p JOIN stores s ON p.store_id = s.id
         WHERE p.is_active = 1 AND (p.name LIKE ? OR p.category LIKE ?) LIMIT 8`
      )
      .all(q, q);

    const jobs = db
      .prepare(`SELECT id, title, category, location, salary_range FROM jobs WHERE title LIKE ? OR description LIKE ? LIMIT 6`)
      .all(q, q);

    const realEstate = db
      .prepare(`SELECT id, title, property_type, listing_type, price FROM real_estate_listings WHERE title LIKE ? OR location_text LIKE ? LIMIT 6`)
      .all(q, q);

    const posts = db
      .prepare(
        `SELECT id, title, content, category FROM posts
         WHERE visibility IN ('public', 'village') AND (title LIKE ? OR content LIKE ?) LIMIT 6`
      )
      .all(q, q);

    const events = db
      .prepare(`SELECT id, title, kind, event_date, target_area FROM events_alerts WHERE approved_by_admin = 1 AND (title LIKE ? OR body LIKE ?) LIMIT 6`)
      .all(q, q);

    const locations = db
      .prepare(`SELECT id, name, category, street_or_district, lat, lng FROM map_locations WHERE name LIKE ? OR street_or_district LIKE ? LIMIT 8`)
      .all(q, q);

    const news = db
      .prepare(`SELECT id, title, summary, category, source_name, published_at FROM news_articles WHERE editorial_status = 'published' AND (title LIKE ? OR summary LIKE ? OR source_name LIKE ?) LIMIT 6`)
      .all(q, q, q);

    res.json({
      results: { users, profiles, stores, products, jobs, realEstate, posts, events, locations, news },
    });
  });

  // ==================== COMMUNITY & SOCIAL ====================
  router.get('/community/posts', (req: AuthedRequest, res) => {
    const category = req.query.category ? String(req.query.category) : null;
    let sql = `SELECT p.*, u.name as author_name, u.barhamtosh_id as author_bt_id, u.verification_level as author_verified,
                      g.name as group_name
               FROM posts p
               JOIN users u ON p.user_id = u.id
               LEFT JOIN groups g ON p.group_id = g.id
               WHERE (p.visibility IN ('public', 'village') OR p.user_id = ?)`;
    const params: unknown[] = [req.user?.id ?? -1];
    if (category && category !== 'all') {
      sql += ` AND p.category = ?`;
      params.push(category);
    }
    sql += ` ORDER BY p.id DESC LIMIT 50`;
    const posts = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

    const withComments = posts.map((post) => {
      const comments = db
        .prepare(
          `SELECT c.*, u.name as author_name, u.barhamtosh_id as author_bt_id
           FROM post_comments c JOIN users u ON c.user_id = u.id
           WHERE c.post_id = ? ORDER BY c.id ASC`
        )
        .all(post.id);
      const liked = req.user
        ? Boolean(db.prepare(`SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?`).get(post.id, req.user.id))
        : false;
      return { ...post, comments, likedByMe: liked };
    });
    res.json({ posts: withComments });
  });

  router.post('/community/posts', requireAuth, (req: AuthedRequest, res) => {
    const { category = 'community', title = '', content, media_url = null, media_type = 'none', visibility = 'village', group_id = null } = req.body || {};
    if (!content || String(content).trim().length < 2) {
      return res.status(400).json({ error: 'محتوى المنشور مطلوب.' });
    }
    const result = db
      .prepare(
        `INSERT INTO posts (user_id, category, title, content, media_url, media_type, visibility, group_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user!.id,
        category,
        String(title).trim(),
        String(content).trim(),
        sanitizePublicUrl(media_url),
        media_type,
        visibility,
        group_id ? Number(group_id) : null
      );
    res.status(201).json({ id: result.lastInsertRowid });
  });

  router.post('/community/posts/:id/like', requireAuth, (req: AuthedRequest, res) => {
    const postId = Number(req.params.id);
    const existing = db.prepare(`SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?`).get(postId, req.user!.id);
    if (existing) {
      db.prepare(`DELETE FROM post_likes WHERE post_id = ? AND user_id = ?`).run(postId, req.user!.id);
      db.prepare(`UPDATE posts SET likes_count = MAX(0, likes_count - 1) WHERE id = ?`).run(postId);
    } else {
      db.prepare(`INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)`).run(postId, req.user!.id);
      db.prepare(`UPDATE posts SET likes_count = likes_count + 1 WHERE id = ?`).run(postId);
    }
    const updated = db.prepare(`SELECT likes_count FROM posts WHERE id = ?`).get(postId);
    res.json({ liked: !existing, likes_count: (updated as { likes_count: number })?.likes_count ?? 0 });
  });

  router.post('/community/posts/:id/comments', requireAuth, (req: AuthedRequest, res) => {
    const postId = Number(req.params.id);
    const content = String(req.body?.content || '').trim();
    if (!content) return res.status(400).json({ error: 'نص التعليق مطلوب.' });
    db.prepare(`INSERT INTO post_comments (post_id, user_id, content) VALUES (?, ?, ?)`).run(
      postId,
      req.user!.id,
      content
    );
    db.prepare(`UPDATE posts SET comments_count = comments_count + 1 WHERE id = ?`).run(postId);
    res.status(201).json({ ok: true });
  });

  router.post('/community/posts/:id/report', requireAuth, (req: AuthedRequest, res) => {
    const postId = Number(req.params.id);
    db.prepare(`UPDATE posts SET report_count = report_count + 1 WHERE id = ?`).run(postId);
    logAudit(req.user!.id, 'POST_REPORTED', 'posts', postId, String(req.body?.reason || ''));
    res.json({ ok: true });
  });

  router.get('/community/groups', (_req, res) => {
    res.json({ groups: db.prepare(`SELECT * FROM groups ORDER BY members_count DESC`).all() });
  });

  router.post('/community/groups', requireAuth, (req: AuthedRequest, res) => {
    const { name, category = 'community', description = '' } = req.body || {};
    if (!name) return res.status(400).json({ error: 'اسم المجموعة مطلوب.' });
    const id = db
      .prepare(`INSERT INTO groups (name, category, description, owner_id) VALUES (?, ?, ?, ?)`)
      .run(String(name).trim(), category, String(description).trim(), req.user!.id).lastInsertRowid;
    db.prepare(`INSERT INTO group_members (group_id, user_id, role) VALUES (?, ?, 'owner')`).run(id, req.user!.id);
    res.status(201).json({ id });
  });

  router.post('/community/friends/request', requireAuth, (req: AuthedRequest, res) => {
    const targetBtId = String(req.body?.barhamtosh_id || '').trim().toUpperCase();
    const target = db.prepare(`SELECT id FROM users WHERE barhamtosh_id = ?`).get(targetBtId) as { id: number } | undefined;
    if (!target || target.id === req.user!.id) {
      return res.status(404).json({ error: 'المعرف غير موجود أو لا يمكنك إرسال طلب لنفسك.' });
    }
    db.prepare(
      `INSERT OR IGNORE INTO friendships (requester_id, addressee_id, status) VALUES (?, ?, 'pending')`
    ).run(req.user!.id, target.id);
    db.prepare(
      `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'friend', 'طلب تواصل جديد', ?, 'community')`
    ).run(target.id, `أرسل ${req.user!.name} (${req.user!.barhamtosh_id}) طلب تواصل.`);
    res.status(201).json({ ok: true });
  });

  router.get('/community/friends', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT f.id, f.status, f.requester_id, f.addressee_id,
                u.id as peer_id, u.name as peer_name, u.barhamtosh_id as peer_bt_id, u.verification_level as peer_verified
         FROM friendships f
         JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
         WHERE f.requester_id = ? OR f.addressee_id = ?`
      )
      .all(req.user!.id, req.user!.id, req.user!.id);
    res.json({ friendships: rows });
  });

  router.post('/community/friends/:id/respond', requireAuth, (req: AuthedRequest, res) => {
    const fid = Number(req.params.id);
    const action = req.body?.action === 'blocked' ? 'blocked' : 'accepted';
    db.prepare(`UPDATE friendships SET status = ? WHERE id = ? AND addressee_id = ?`).run(action, fid, req.user!.id);
    res.json({ ok: true });
  });

  // ==================== MESSAGING SYSTEM ====================
  router.get('/messages/conversations', requireAuth, (req: AuthedRequest, res) => {
    const convs = db
      .prepare(
        `SELECT c.*,
                (SELECT content FROM messages m WHERE m.conversation_id = c.id AND m.deleted_at IS NULL ORDER BY m.id DESC LIMIT 1) as last_message,
                (SELECT created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) as last_message_at
         FROM conversations c
         JOIN conversation_participants cp ON cp.conversation_id = c.id
         WHERE cp.user_id = ?
         ORDER BY COALESCE(last_message_at, c.created_at) DESC`
      )
      .all(req.user!.id) as Array<Record<string, unknown>>;

    const enriched = convs.map((c) => {
      const participants = db
        .prepare(
          `SELECT u.id, u.name, u.barhamtosh_id, cp.is_typing
           FROM conversation_participants cp JOIN users u ON cp.user_id = u.id
           WHERE cp.conversation_id = ?`
        )
        .all(c.id);
      return { ...c, participants };
    });
    res.json({ conversations: enriched });
  });

  router.post('/messages/start', requireAuth, (req: AuthedRequest, res) => {
    const targetBtId = String(req.body?.barhamtosh_id || '').trim().toUpperCase();
    const target = db.prepare(`SELECT id, name FROM users WHERE barhamtosh_id = ?`).get(targetBtId) as
      | { id: number; name: string }
      | undefined;
    if (!target || target.id === req.user!.id) {
      return res.status(404).json({ error: 'تعذر العثور على الحساب المستهدف.' });
    }
    const blocked = db
      .prepare(
        `SELECT 1 FROM friendships WHERE ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)) AND status = 'blocked'`
      )
      .get(req.user!.id, target.id, target.id, req.user!.id);
    if (blocked) return res.status(403).json({ error: 'التواصل محظور بين الحسابين.' });

    const existing = db
      .prepare(
        `SELECT c.id FROM conversations c
         JOIN conversation_participants p1 ON p1.conversation_id = c.id AND p1.user_id = ?
         JOIN conversation_participants p2 ON p2.conversation_id = c.id AND p2.user_id = ?
         WHERE c.type = 'direct' LIMIT 1`
      )
      .get(req.user!.id, target.id) as { id: number } | undefined;

    if (existing) return res.json({ conversationId: existing.id });

    const convId = db
      .prepare(`INSERT INTO conversations (type, title) VALUES ('direct', ?)`)
      .run(`${req.user!.name} ↔ ${target.name}`).lastInsertRowid as number;
    db.prepare(`INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)`).run(convId, req.user!.id);
    db.prepare(`INSERT INTO conversation_participants (conversation_id, user_id) VALUES (?, ?)`).run(convId, target.id);
    res.status(201).json({ conversationId: convId });
  });

  router.get('/messages/:convId', requireAuth, (req: AuthedRequest, res) => {
    const convId = Number(req.params.convId);
    const member = db
      .prepare(`SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_id = ?`)
      .get(convId, req.user!.id);
    if (!member) return res.status(403).json({ error: 'غير مصرح لك بالوصول إلى هذه المحادثة.' });

    // Mark delivered/read
    db.prepare(`UPDATE messages SET status = 'read' WHERE conversation_id = ? AND sender_id != ?`).run(
      convId,
      req.user!.id
    );
    const msgs = db
      .prepare(
        `SELECT m.*, u.name as sender_name, u.barhamtosh_id as sender_bt_id
         FROM messages m JOIN users u ON m.sender_id = u.id
         WHERE m.conversation_id = ? ORDER BY m.id ASC`
      )
      .all(convId);
    res.json({ messages: msgs });
  });

  router.post('/messages/:convId', requireAuth, (req: AuthedRequest, res) => {
    const convId = Number(req.params.convId);
    const member = db
      .prepare(`SELECT 1 FROM conversation_participants WHERE conversation_id = ? AND user_id = ?`)
      .get(convId, req.user!.id);
    if (!member) return res.status(403).json({ error: 'غير مصرح لك بالإرسال في هذه المحادثة.' });

    const { content, message_type = 'text', media_url = null, reply_to_id = null, ephemeral_once = false } = req.body || {};
    if (!content && !media_url) return res.status(400).json({ error: 'محتوى الرسالة مطلوب.' });

    const id = db
      .prepare(
        `INSERT INTO messages (conversation_id, sender_id, content, message_type, media_url, reply_to_id, ephemeral_once, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'delivered')`
      )
      .run(
        convId,
        req.user!.id,
        String(content || '').trim(),
        message_type,
        sanitizePublicUrl(media_url),
        reply_to_id ? Number(reply_to_id) : null,
        ephemeral_once ? 1 : 0
      ).lastInsertRowid;

    // Notify other participants
    const others = db
      .prepare(`SELECT user_id FROM conversation_participants WHERE conversation_id = ? AND user_id != ?`)
      .all(convId, req.user!.id) as Array<{ user_id: number }>;
    for (const o of others) {
      db.prepare(
        `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'message', 'رسالة جديدة', ?, 'messages')`
      ).run(o.user_id, `رسالة من ${req.user!.name}`);
    }

    res.status(201).json({ id });
  });

  router.post('/messages/item/:msgId/consume', requireAuth, (req: AuthedRequest, res) => {
    const msgId = Number(req.params.msgId);
    const msg = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(msgId) as
      | { id: number; conversation_id: number; sender_id: number; ephemeral_once: number; viewed_by_recipient: number }
      | undefined;
    if (!msg) return res.status(404).json({ error: 'الرسالة غير موجودة.' });
    if (msg.ephemeral_once === 1 && msg.sender_id !== req.user!.id) {
      db.prepare(`UPDATE messages SET viewed_by_recipient = 1, content = '[رسالة عرض لمرة واحدة — تم العرض]', deleted_at = datetime('now') WHERE id = ?`).run(
        msgId
      );
    }
    res.json({ ok: true });
  });

  router.delete('/messages/item/:msgId', requireAuth, (req: AuthedRequest, res) => {
    const msgId = Number(req.params.msgId);
    db.prepare(`UPDATE messages SET deleted_at = datetime('now'), content = '[تم حذف الرسالة]' WHERE id = ? AND sender_id = ?`).run(
      msgId,
      req.user!.id
    );
    res.json({ ok: true });
  });

  // ==================== NOTIFICATIONS ====================
  router.get('/notifications', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT * FROM notifications WHERE user_id = ? OR user_id IS NULL ORDER BY id DESC LIMIT 40`
      )
      .all(req.user!.id);
    res.json({ notifications: rows });
  });

  router.post('/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(req.user!.id);
    res.json({ ok: true });
  });

  // ==================== MARKETPLACE, STORES, FOOD & ORDERS ====================
  router.get('/stores', (req, res) => {
    const category = req.query.category ? String(req.query.category) : null;
    let sql = `SELECT * FROM stores WHERE 1=1`;
    const params: unknown[] = [];
    if (category && category !== 'all') {
      sql += ` AND category = ?`;
      params.push(category);
    }
    const stores = db.prepare(sql + ` ORDER BY rating_avg DESC`).all(...params) as Array<Record<string, unknown>>;
    const full = stores.map((s) => ({
      ...s,
      products: db.prepare(`SELECT * FROM products WHERE store_id = ? AND is_active = 1`).all(s.id),
    }));
    res.json({ stores: full });
  });

  router.post('/stores', requireAuth, (req: AuthedRequest, res) => {
    const {
      name,
      category,
      description = '',
      address = 'برهمتوش',
      prep_time_min = 20,
      delivery_available = true,
      pickup_available = true,
    } = req.body || {};
    if (!name || !category) return res.status(400).json({ error: 'اسم المتجر والتصنيف مطلوبان.' });
    const id = db
      .prepare(
        `INSERT INTO stores (
          owner_user_id, name, category, description, address, prep_time_min,
          delivery_available, pickup_available, cover_url
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user!.id,
        String(name).trim(),
        String(category).trim(),
        String(description).trim(),
        String(address).trim(),
        Math.max(5, Number(prep_time_min || 20)),
        delivery_available ? 1 : 0,
        pickup_available ? 1 : 0,
        '/src/assets/images/barhamtosh_market_showcase_1796603193983.jpg'
      ).lastInsertRowid;
    logAudit(req.user!.id, 'STORE_CREATED', 'stores', id, String(name).trim());
    res.status(201).json({ id });
  });

  router.post('/stores/:storeId/products', requireAuth, (req: AuthedRequest, res) => {
    const storeId = Number(req.params.storeId);
    const store = db.prepare(`SELECT owner_user_id FROM stores WHERE id = ?`).get(storeId) as { owner_user_id: number } | undefined;
    if (!store || (store.owner_user_id !== req.user!.id && req.user!.role !== 'admin')) {
      return res.status(403).json({ error: 'غير مصرح لك بإضافة منتجات لهذا المتجر.' });
    }
    const {
      name,
      category = 'عام',
      description = '',
      price,
      discount_price = null,
      stock = 10,
      unit = 'قطعة',
      image_url = null,
    } = req.body || {};
    if (!name || Number(price) <= 0) return res.status(400).json({ error: 'اسم المنتج والسعر الصحيح مطلوبان.' });
    const safeImg = sanitizePublicUrl(image_url);
    const id = db
      .prepare(
        `INSERT INTO products (store_id, name, category, description, price, discount_price, stock, unit, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        storeId,
        String(name).trim(),
        String(category).trim(),
        String(description).trim(),
        Number(price),
        discount_price && Number(discount_price) > 0 ? Number(discount_price) : null,
        Math.max(0, Number(stock)),
        String(unit).trim() || 'قطعة',
        safeImg
      ).lastInsertRowid;
    res.status(201).json({ id });
  });

  // Idempotent order checkout (safe for weak-internet retries!)
  router.post('/orders', requireAuth, (req: AuthedRequest, res) => {
    const { store_id, items, fulfillment_type = 'delivery', delivery_address = '', notes = '', idempotency_key } = req.body || {};
    if (!store_id || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'سلة الطلب فارغة.' });
    }

    if (idempotency_key) {
      const existing = db.prepare(`SELECT * FROM orders WHERE idempotency_key = ?`).get(String(idempotency_key));
      if (existing) {
        return res.json({ order: existing, deduplicated: true });
      }
    }

    let subtotal = 0;
    const normalizedItems: Array<{ product_id: number; name: string; qty: number; unit_price: number; addons?: string[] }> = [];
    const trx = db.transaction(() => {
      for (const item of items) {
        const prod = db.prepare(`SELECT * FROM products WHERE id = ? AND store_id = ?`).get(item.product_id, store_id) as
          | { id: number; name: string; price: number; discount_price: number | null; stock: number }
          | undefined;
        if (!prod) throw new Error('PRODUCT_NOT_FOUND');
        const qty = Math.max(1, Number(item.qty || 1));
        if (prod.stock < qty) throw new Error(`INSUFFICIENT_STOCK:${prod.name}`);
        const unitPrice = prod.discount_price ?? prod.price;
        subtotal += unitPrice * qty;
        db.prepare(`UPDATE products SET stock = stock - ? WHERE id = ?`).run(qty, prod.id);
        normalizedItems.push({ product_id: prod.id, name: prod.name, qty, unit_price: unitPrice, addons: item.addons });
      }

      const orderCode = `ORD-${Date.now().toString().slice(-6)}`;
      const deliveryFee = fulfillment_type === 'pickup' ? 0 : 15;
      const total = subtotal + deliveryFee;

      const orderId = db
        .prepare(
          `INSERT INTO orders (order_code, idempotency_key, buyer_user_id, store_id, items_json, subtotal, delivery_fee, total, fulfillment_type, delivery_address, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          orderCode,
          idempotency_key ? String(idempotency_key) : null,
          req.user!.id,
          Number(store_id),
          JSON.stringify(normalizedItems),
          subtotal,
          deliveryFee,
          total,
          fulfillment_type,
          String(delivery_address).trim(),
          String(notes).trim()
        ).lastInsertRowid as number;

      const store = db.prepare(`SELECT owner_user_id, name, address FROM stores WHERE id = ?`).get(store_id) as {
        owner_user_id: number;
        name: string;
        address: string;
      };
      db.prepare(
        `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'order', 'طلب شراء جديد', ?, 'market')`
      ).run(store.owner_user_id, `طلب رقم ${orderCode} بقيمة ${total} ج.م`);

      if (fulfillment_type === 'delivery') {
        const delivCode = `DLV-${Date.now().toString().slice(-6)}`;
        const otpPin = String(Math.floor(1000 + Math.random() * 9000));
        const quote = calculateDeliveryQuote({ category: 'store', urgency: 'standard' });
        const dlvId = db.prepare(
          `INSERT INTO delivery_requests (
            delivery_code, requester_user_id, order_id, category, pickup_point, dropoff_point, item_summary,
            pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, distance_km, estimated_minutes, estimated_fee,
            delivery_otp_pin, source_module, source_ref_id
          ) VALUES (?, ?, ?, 'store', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'market', ?)`
        ).run(
          delivCode,
          req.user!.id,
          orderId,
          store.name,
          delivery_address || 'عنوان العميل ببرهمتوش',
          `توصيل طلب ${orderCode}`,
          quote.pickup_lat,
          quote.pickup_lng,
          quote.dropoff_lat,
          quote.dropoff_lng,
          quote.distance_km,
          quote.estimated_minutes,
          quote.estimated_fee,
          otpPin,
          orderId
        ).lastInsertRowid;

        db.prepare(
          `INSERT INTO delivery_tracking_events (delivery_id, actor_user_id, event_type, status, lat, lng, note)
           VALUES (?, ?, 'created', 'open', ?, ?, ?)`
        ).run(dlvId, req.user!.id, quote.pickup_lat, quote.pickup_lng, `طلب توصيل موحد تلقائي لطلب السوق ${orderCode}`);

        broadcastEvent('fleet:ops', 'delivery:new_request', {
          id: Number(dlvId),
          delivery_code: delivCode,
          category: 'store',
          pickup_point: store.name,
          dropoff_point: delivery_address || 'عنوان العميل ببرهمتوش',
          distance_km: quote.distance_km,
          estimated_fee: quote.estimated_fee,
        });
      }

      return db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId);
    });

    try {
      const order = trx();
      res.status(201).json({ order });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.startsWith('INSUFFICIENT_STOCK:')) {
        return res.status(400).json({ error: `الكمية المطلوبة غير متوفرة لـ ${msg.split(':')[1]}` });
      }
      return res.status(400).json({ error: 'تعذر إتمام الطلب، تحقق من توفر المنتجات.' });
    }
  });

  router.get('/orders/mine', requireAuth, (req: AuthedRequest, res) => {
    const asBuyer = db
      .prepare(
        `SELECT o.*, s.name as store_name FROM orders o JOIN stores s ON o.store_id = s.id
         WHERE o.buyer_user_id = ? ORDER BY o.id DESC`
      )
      .all(req.user!.id);
    const asSeller = db
      .prepare(
        `SELECT o.*, s.name as store_name, u.name as buyer_name, u.barhamtosh_id as buyer_bt_id
         FROM orders o JOIN stores s ON o.store_id = s.id JOIN users u ON o.buyer_user_id = u.id
         WHERE s.owner_user_id = ? ORDER BY o.id DESC`
      )
      .all(req.user!.id);
    res.json({ asBuyer, asSeller });
  });

  router.patch('/orders/:id/status', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const status = String(req.body?.status || '');
    const order = db
      .prepare(`SELECT o.*, s.owner_user_id FROM orders o JOIN stores s ON o.store_id = s.id WHERE o.id = ?`)
      .get(id) as { id: number; buyer_user_id: number; owner_user_id: number; order_code: string } | undefined;
    if (!order) return res.status(404).json({ error: 'الطلب غير موجود.' });
    if (order.owner_user_id !== req.user!.id && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'غير مصرح بتحديث حالة الطلب.' });
    }
    db.prepare(`UPDATE orders SET status = ? WHERE id = ?`).run(status, id);
    db.prepare(
      `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'order', 'تحديث حالة الطلب', ?, 'orders')`
    ).run(order.buyer_user_id, `أصبح الطلب ${order.order_code} في حالة: ${status}`);
    res.json({ ok: true });
  });

  // ==================== TRANSPORT (DRIVER-DETERMINED PRICING RULE) ====================
  router.get('/transport/requests', (req: AuthedRequest, res) => {
    const reqs = db
      .prepare(
        `SELECT t.*, u.name as passenger_name, u.barhamtosh_id as passenger_bt_id
         FROM transport_requests t JOIN users u ON t.passenger_user_id = u.id
         ORDER BY t.id DESC LIMIT 40`
      )
      .all() as Array<Record<string, unknown>>;

    const enriched = reqs.map((t) => ({
      ...t,
      bids: db
        .prepare(
          `SELECT b.*, u.name as driver_name, u.barhamtosh_id as driver_bt_id
           FROM driver_bids b JOIN users u ON b.driver_user_id = u.id
           WHERE b.transport_request_id = ? ORDER BY b.proposed_fare ASC`
        )
        .all(t.id),
    }));
    res.json({ requests: enriched });
  });

  router.post('/transport/requests', requireAuth, (req: AuthedRequest, res) => {
    const { vehicle_type = 'tuktuk', origin, destination, scheduled_at = null, notes = '' } = req.body || {};
    if (!origin || !destination) {
      return res.status(400).json({ error: 'يرجى تحديد نقطة الانطلاق والوجهة.' });
    }
    // IMPORTANT RULE: App NEVER sets a ride fare; only driver bids propose the fare.
    const requestCode = `TRP-${Date.now().toString().slice(-5)}`;
    const id = db
      .prepare(
        `INSERT INTO transport_requests (request_code, passenger_user_id, vehicle_type, origin, destination, scheduled_at, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(requestCode, req.user!.id, vehicle_type, String(origin).trim(), String(destination).trim(), scheduled_at, String(notes).trim()).lastInsertRowid;
    res.status(201).json({ id, request_code: requestCode });
  });

  router.post('/transport/requests/:id/bid', requireAuth, (req: AuthedRequest, res) => {
    const reqId = Number(req.params.id);
    const proposedFare = Number(req.body?.proposed_fare);
    const etaMinutes = Number(req.body?.eta_minutes || 5);
    const note = String(req.body?.note || '').trim();

    if (req.user!.is_minor === 1) {
      return res.status(403).json({ error: 'غير مسموح للقُصّر بقيادة المركبات أو تقديم عروض النقل.' });
    }
    const driverProfile = db
      .prepare(`SELECT id FROM activity_profiles WHERE user_id = ? AND profile_type = 'driver' AND is_adult_certified = 1 LIMIT 1`)
      .get(req.user!.id) as { id: number } | undefined;
    if (!driverProfile && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'يتطلب تقديم عروض النقل امتلاك ملف سائق موثق للبالغين.' });
    }
    if (!Number.isFinite(proposedFare) || proposedFare <= 0) {
      return res.status(400).json({ error: 'يرجى تحديد أجرة الرحلة المقترحة من السائق.' });
    }
    const trip = db.prepare(`SELECT * FROM transport_requests WHERE id = ?`).get(reqId) as
      | { id: number; status: string; fare_locked: number; passenger_user_id: number; request_code: string }
      | undefined;
    if (!trip || trip.fare_locked === 1 || trip.status !== 'open') {
      return res.status(400).json({ error: 'الرحلة مغلقة أو تم تثبيت الأجرة بالفعل.' });
    }

    const bidId = db
      .prepare(
        `INSERT INTO driver_bids (transport_request_id, driver_user_id, driver_profile_id, proposed_fare, eta_minutes, note)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(reqId, req.user!.id, driverProfile?.id ?? null, proposedFare, etaMinutes, note).lastInsertRowid;

    db.prepare(
      `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'transport', 'عرض أجرة رحلة جديد', ?, 'transport')`
    ).run(trip.passenger_user_id, `عرض سائق للرحلة ${trip.request_code} بأجرة ${proposedFare} ج.م`);

    res.status(201).json({ id: bidId });
  });

  router.post('/transport/requests/:id/accept-bid', requireAuth, (req: AuthedRequest, res) => {
    const reqId = Number(req.params.id);
    const bidId = Number(req.body?.bid_id);
    const trip = db.prepare(`SELECT * FROM transport_requests WHERE id = ?`).get(reqId) as
      | { id: number; passenger_user_id: number; status: string; fare_locked: number }
      | undefined;
    if (!trip || trip.passenger_user_id !== req.user!.id) {
      return res.status(403).json({ error: 'صاحب الطلب فقط يمكنه قبول عرض السائق.' });
    }
    if (trip.fare_locked === 1) {
      return res.status(400).json({ error: 'تم تثبيت السعر مسبقًا ولا يمكن تغييره دون موافقة الطرفين.' });
    }
    const bid = db
      .prepare(`SELECT * FROM driver_bids WHERE id = ? AND transport_request_id = ?`)
      .get(bidId, reqId) as { id: number; driver_user_id: number; proposed_fare: number } | undefined;
    if (!bid) return res.status(404).json({ error: 'عرض السائق غير موجود.' });

    db.prepare(
      `UPDATE transport_requests SET status = 'accepted', accepted_bid_id = ?, accepted_driver_user_id = ?, agreed_fare = ?, fare_locked = 1 WHERE id = ?`
    ).run(bid.id, bid.driver_user_id, bid.proposed_fare, reqId);
    db.prepare(`UPDATE driver_bids SET status = 'accepted' WHERE id = ?`).run(bid.id);
    db.prepare(`UPDATE driver_bids SET status = 'rejected' WHERE transport_request_id = ? AND id != ?`).run(reqId, bid.id);

    res.json({ ok: true, agreed_fare: bid.proposed_fare, fare_locked: true });
  });

  router.patch('/transport/requests/:id/status', requireAuth, (req: AuthedRequest, res) => {
    const reqId = Number(req.params.id);
    const { status, new_fare } = req.body || {};
    const trip = db.prepare(`SELECT * FROM transport_requests WHERE id = ?`).get(reqId) as
      | { id: number; passenger_user_id: number; accepted_driver_user_id: number | null; fare_locked: number }
      | undefined;
    if (!trip) return res.status(404).json({ error: 'الرحلة غير موجودة.' });
    if (trip.passenger_user_id !== req.user!.id && trip.accepted_driver_user_id !== req.user!.id) {
      return res.status(403).json({ error: 'غير مصرح.' });
    }
    // Enforce locked fare rule: unilateral fare mutation blocked!
    if (new_fare !== undefined && trip.fare_locked === 1) {
      return res.status(403).json({ error: 'الأجرة مثبتة بعد موافقة الطرفين ولا تتغير أحاديًا.' });
    }
    if (['in_progress', 'completed', 'cancelled'].includes(status)) {
      db.prepare(`UPDATE transport_requests SET status = ? WHERE id = ?`).run(status, reqId);
    }
    res.json({ ok: true });
  });

  // ==================== EDITORIAL NEWS & UBER-GRADE DELIVERY NETWORK ====================
  router.use('/news', createNewsRouter({ requireAuth, requireAdmin }));
  router.use('/delivery', createDeliveryRouter({ requireAuth, requireAdmin }));

  // ==================== SERVICE BOOKINGS (TEACHERS, CRAFTSMEN, ENGINEERS, DOCTORS, ELDERLY) ====================
  router.get('/bookings', requireAuth, (req: AuthedRequest, res) => {
    const modFilter = req.query.module_type ? String(req.query.module_type).split(',').map((s) => s.trim()).filter(Boolean) : [];
    const rows = db
      .prepare(
        `SELECT b.*, ap.display_name as provider_name, ap.profile_type, ap.specialty as provider_specialty,
                u.name as client_name, u.barhamtosh_id as client_bt_id
         FROM service_bookings b
         JOIN activity_profiles ap ON b.provider_profile_id = ap.id
         JOIN users u ON b.client_user_id = u.id
         WHERE b.client_user_id = ? OR b.provider_user_id = ? OR ? = 'admin'
         ORDER BY b.id DESC`
      )
      .all(req.user!.id, req.user!.id, req.user!.role) as Array<Record<string, unknown>>;

    const filtered = modFilter.length > 0 ? rows.filter((r) => modFilter.includes(String(r.module_type))) : rows;
    const enriched = filtered.map((b) => ({
      ...b,
      quotes: db
        .prepare(
          `SELECT sq.*, u.name as provider_name
           FROM service_quotes sq JOIN users u ON sq.provider_user_id = u.id
           WHERE sq.booking_id = ? ORDER BY sq.id DESC`
        )
        .all(b.id),
    }));
    res.json({ bookings: enriched });
  });

  router.post('/bookings', requireAuth, (req: AuthedRequest, res) => {
    const { provider_profile_id, module_type, title, details = '', scheduled_date, guardian_approved = true } = req.body || {};
    const provider = db.prepare(`SELECT * FROM activity_profiles WHERE id = ?`).get(Number(provider_profile_id)) as
      | { id: number; user_id: number; display_name: string }
      | undefined;
    if (!provider) return res.status(404).json({ error: 'مقدم الخدمة غير موجود.' });
    if (req.user!.is_minor === 1 && module_type === 'teacher' && !guardian_approved) {
      return res.status(403).json({ error: 'يتطلب حجز الدروس للطلاب القُصّر موافقة ولي الأمر لحماية البيانات.' });
    }
    const bookingCode = `BKG-${Date.now().toString().slice(-6)}`;
    const linkMod = module_type === 'craftsman' || module_type === 'technician' ? 'craftsmen' : 'services';
    const id = db
      .prepare(
        `INSERT INTO service_bookings (booking_code, client_user_id, provider_profile_id, provider_user_id, module_type, title, details, scheduled_date, guardian_approved)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        bookingCode,
        req.user!.id,
        provider.id,
        provider.user_id,
        module_type || 'service',
        String(title || 'طلب خدمة').trim(),
        String(details).trim(),
        String(scheduled_date || new Date().toISOString().slice(0, 10)),
        guardian_approved ? 1 : 0
      ).lastInsertRowid;

    db.prepare(
      `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'booking', 'طلب حجز/معاينة جديد', ?, ?)`
    ).run(provider.user_id, `${bookingCode}: ${title} من ${req.user!.name}`, linkMod);

    res.status(201).json({ id, booking_code: bookingCode });
  });

  router.patch('/bookings/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { status, quoted_price } = req.body || {};
    const b = db.prepare(`SELECT * FROM service_bookings WHERE id = ?`).get(id) as
      | { client_user_id: number; provider_user_id: number; booking_code: string }
      | undefined;
    if (!b || (b.client_user_id !== req.user!.id && b.provider_user_id !== req.user!.id && req.user!.role !== 'admin')) {
      return res.status(403).json({ error: 'غير مصرح.' });
    }
    db.prepare(
      `UPDATE service_bookings SET status = COALESCE(?, status), quoted_price = COALESCE(?, quoted_price) WHERE id = ?`
    ).run(status || null, quoted_price !== undefined ? Number(quoted_price) : null, id);
    res.json({ ok: true });
  });

  router.post('/bookings/:id/quotes', requireAuth, (req: AuthedRequest, res) => {
    const bookingId = Number(req.params.id);
    const b = db.prepare(`SELECT * FROM service_bookings WHERE id = ?`).get(bookingId) as
      | { id: number; client_user_id: number; provider_user_id: number; booking_code: string; module_type: string }
      | undefined;
    if (!b) return res.status(404).json({ error: 'الطلب غير موجود.' });
    if (b.provider_user_id !== req.user!.id && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'إرسال عرض السعر متاح لمقدم الخدمة المحدد فقط.' });
    }
    const amount = Number(req.body?.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: 'يرجى إدخال قيمة عرض سعر صالحة.' });
    }
    const estimatedDuration = String(req.body?.estimated_duration || '').trim();
    const notes = String(req.body?.notes || '').trim();

    const quoteId = db
      .prepare(
        `INSERT INTO service_quotes (booking_id, provider_user_id, amount, estimated_duration, notes, status)
         VALUES (?, ?, ?, ?, ?, 'pending')`
      )
      .run(bookingId, req.user!.id, amount, estimatedDuration, notes).lastInsertRowid;

    db.prepare(`UPDATE service_bookings SET quoted_price = ?, status = 'quoted' WHERE id = ?`).run(amount, bookingId);
    const linkMod = b.module_type === 'craftsman' || b.module_type === 'technician' ? 'craftsmen' : 'services';
    db.prepare(
      `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'service_quote', 'عرض سعر جديد لطلبك', ?, ?)`
    ).run(b.client_user_id, `عرض سعر ${amount} ج.م على الطلب ${b.booking_code}`, linkMod);

    res.status(201).json({ id: quoteId, amount, status: 'pending' });
  });

  router.patch('/bookings/quotes/:quoteId/accept', requireAuth, (req: AuthedRequest, res) => {
    const quoteId = Number(req.params.quoteId);
    const qRow = db
      .prepare(
        `SELECT sq.*, sb.client_user_id, sb.provider_user_id, sb.booking_code, sb.module_type
         FROM service_quotes sq JOIN service_bookings sb ON sq.booking_id = sb.id WHERE sq.id = ?`
      )
      .get(quoteId) as
      | { id: number; booking_id: number; amount: number; client_user_id: number; provider_user_id: number; booking_code: string; module_type: string }
      | undefined;
    if (!qRow) return res.status(404).json({ error: 'عرض السعر غير موجود.' });
    if (qRow.client_user_id !== req.user!.id && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'اعتماد عرض السعر متاح للعميل صاحب الطلب فقط.' });
    }
    db.prepare(`UPDATE service_quotes SET status = 'rejected' WHERE booking_id = ? AND id != ?`).run(qRow.booking_id, quoteId);
    db.prepare(`UPDATE service_quotes SET status = 'accepted' WHERE id = ?`).run(quoteId);
    db.prepare(`UPDATE service_bookings SET quoted_price = ?, status = 'confirmed' WHERE id = ?`).run(qRow.amount, qRow.booking_id);
    const linkMod = qRow.module_type === 'craftsman' || qRow.module_type === 'technician' ? 'craftsmen' : 'services';
    db.prepare(
      `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'quote_accepted', 'تم اعتماد عرض السعر', ?, ?)`
    ).run(qRow.provider_user_id, `وافق العميل على عرض ${qRow.amount} ج.م للطلب ${qRow.booking_code}`, linkMod);

    res.json({ ok: true, status: 'confirmed', quoted_price: qRow.amount });
  });

  router.post('/bookings/:id/review', requireAuth, (req: AuthedRequest, res) => {
    const bookingId = Number(req.params.id);
    const b = db.prepare(`SELECT * FROM service_bookings WHERE id = ?`).get(bookingId) as
      | { id: number; client_user_id: number; provider_profile_id: number; booking_code: string }
      | undefined;
    if (!b) return res.status(404).json({ error: 'الطلب غير موجود.' });
    if (b.client_user_id !== req.user!.id) {
      return res.status(403).json({ error: 'التقييم متاح لصاحب الطلب فقط.' });
    }
    const quality = Math.min(5, Math.max(1, Number(req.body?.quality_score || 5)));
    const commitment = Math.min(5, Math.max(1, Number(req.body?.commitment_score || quality)));
    const speed = Math.min(5, Math.max(1, Number(req.body?.speed_score || quality)));
    const comment = String(req.body?.comment || '').trim();

    db.prepare(
      `INSERT INTO reviews (reviewer_user_id, target_type, target_id, related_order_or_booking_code, quality_score, commitment_score, speed_score, comment, is_verified_transaction)
       VALUES (?, 'activity_profile', ?, ?, ?, ?, ?, ?, 1)`
    ).run(req.user!.id, b.provider_profile_id, b.booking_code, quality, commitment, speed, comment);

    const avgRow = db
      .prepare(
        `SELECT COUNT(*) as cnt, AVG((quality_score + commitment_score + speed_score) / 3.0) as avgScore
         FROM reviews WHERE target_type = 'activity_profile' AND target_id = ?`
      )
      .get(b.provider_profile_id) as { cnt: number; avgScore: number };
    db.prepare(`UPDATE activity_profiles SET rating_avg = ?, rating_count = ? WHERE id = ?`).run(
      Number((avgRow.avgScore || quality).toFixed(1)),
      avgRow.cnt,
      b.provider_profile_id
    );
    db.prepare(`UPDATE service_bookings SET status = 'completed' WHERE id = ?`).run(bookingId);
    res.status(201).json({ ok: true, rating_avg: Number((avgRow.avgScore || quality).toFixed(1)) });
  });

  router.get('/reviews', (req, res) => {
    const targetType = String(req.query.target_type || 'activity_profile');
    const targetId = Number(req.query.target_id || 0);
    const rows = targetId > 0
      ? db
          .prepare(
            `SELECT r.*, u.name as reviewer_name, u.barhamtosh_id as reviewer_bt_id
             FROM reviews r JOIN users u ON r.reviewer_user_id = u.id
             WHERE r.target_type = ? AND r.target_id = ? ORDER BY r.id DESC LIMIT 30`
          )
          .all(targetType, targetId)
      : db
          .prepare(
            `SELECT r.*, u.name as reviewer_name, ap.display_name as provider_name
             FROM reviews r
             JOIN users u ON r.reviewer_user_id = u.id
             LEFT JOIN activity_profiles ap ON r.target_type = 'activity_profile' AND r.target_id = ap.id
             ORDER BY r.id DESC LIMIT 30`
          )
          .all();
    res.json({ reviews: rows });
  });

  // ==================== HEALTH SUITE: ROSHETTY, TAHALILTY & HEALTH FILE (ENCRYPTED & PRIVATE) ====================
  router.get('/health/my-file', requireAuth, (req: AuthedRequest, res) => {
    const rxRows = db
      .prepare(
        `SELECT p.*, ap.display_name as doctor_name, ap.specialty as doctor_specialty, ap.license_number as doctor_license,
                ph.display_name as pharmacy_name
         FROM prescriptions p
         JOIN activity_profiles ap ON p.doctor_profile_id = ap.id
         LEFT JOIN activity_profiles ph ON p.shared_pharmacy_profile_id = ph.id
         WHERE p.patient_user_id = ? OR p.doctor_user_id = ?
         ORDER BY p.id DESC`
      )
      .all(req.user!.id, req.user!.id) as Array<Record<string, unknown>>;

    const prescriptions = rxRows.map((r) => {
      db.prepare(
        `INSERT INTO health_access_logs (patient_user_id, accessor_user_id, resource_type, resource_id, action) VALUES (?, ?, 'prescription', ?, 'read')`
      ).run(r.patient_user_id, req.user!.id, r.id);
      return {
        ...r,
        diagnosis: decryptSensitiveJson(String(r.diagnosis_encrypted), { diagnosis: 'بيانات محمية', notes: '' }),
        medications: decryptSensitiveJson(String(r.medications_encrypted), []),
        diagnosis_encrypted: undefined,
        medications_encrypted: undefined,
      };
    });

    const labRows = db
      .prepare(
        `SELECT l.*, lb.display_name as lab_name, lb.license_number as lab_license,
                doc.display_name as doctor_name
         FROM lab_requests l
         JOIN activity_profiles lb ON l.lab_profile_id = lb.id
         LEFT JOIN activity_profiles doc ON l.doctor_profile_id = doc.id
         WHERE l.patient_user_id = ? OR lb.user_id = ? OR doc.user_id = ?
         ORDER BY l.id DESC`
      )
      .all(req.user!.id, req.user!.id, req.user!.id) as Array<Record<string, unknown>>;

    const labs = labRows.map((l) => {
      db.prepare(
        `INSERT INTO health_access_logs (patient_user_id, accessor_user_id, resource_type, resource_id, action) VALUES (?, ?, 'lab_request', ?, 'read')`
      ).run(l.patient_user_id, req.user!.id, l.id);
      return {
        ...l,
        test_categories: JSON.parse(String(l.test_categories_json || '[]')),
        results: l.results_encrypted ? decryptSensitiveJson(String(l.results_encrypted), []) : null,
        results_encrypted: undefined,
      };
    });

    const accessLogs = db
      .prepare(
        `SELECT hal.*, u.name as accessor_name, u.barhamtosh_id as accessor_bt_id
         FROM health_access_logs hal JOIN users u ON hal.accessor_user_id = u.id
         WHERE hal.patient_user_id = ? ORDER BY hal.id DESC LIMIT 25`
      )
      .all(req.user!.id);

    // Pharmacy incoming prescriptions (only where patient consented!)
    const pharmacyQueue = db
      .prepare(
        `SELECT p.id, p.rx_code, p.patient_barhamtosh_id, p.instructions, p.status, p.created_at,
                p.medications_encrypted, ap.display_name as doctor_name, u.name as patient_name
         FROM prescriptions p
         JOIN activity_profiles ph ON p.shared_pharmacy_profile_id = ph.id
         JOIN activity_profiles ap ON p.doctor_profile_id = ap.id
         JOIN users u ON p.patient_user_id = u.id
         WHERE ph.user_id = ? AND p.patient_share_consent = 1
         ORDER BY p.id DESC`
      )
      .all(req.user!.id) as Array<Record<string, unknown>>;

    const pharmacyOrders = pharmacyQueue.map((r) => ({
      ...r,
      medications: decryptSensitiveJson(String(r.medications_encrypted), []),
      medications_encrypted: undefined,
    }));

    res.json({ prescriptions, labs, accessLogs, pharmacyOrders });
  });

  router.post('/health/prescriptions', requireAuth, (req: AuthedRequest, res) => {
    const docProfile = db
      .prepare(`SELECT id FROM activity_profiles WHERE user_id = ? AND profile_type = 'doctor' LIMIT 1`)
      .get(req.user!.id) as { id: number } | undefined;
    if (!docProfile) {
      return res.status(403).json({ error: 'إصدار الوصفة الإلكترونية متاح لحسابات الأطباء المعتمدة فقط.' });
    }
    const { patient_lookup, diagnosis, notes = '', medications, instructions = '' } = req.body || {};
    const lookup = String(patient_lookup || '').trim();
    const normalized = normalizePhone(lookup);
    const patient = db
      .prepare(`SELECT id, barhamtosh_id, name FROM users WHERE barhamtosh_id = ? OR phone = ?`)
      .get(lookup.toUpperCase(), normalized || lookup) as { id: number; barhamtosh_id: string; name: string } | undefined;
    if (!patient) return res.status(404).json({ error: 'لم يتم العثور على المريض برقم الهاتف أو BARHAMTOSH ID.' });
    if (!Array.isArray(medications) || medications.length === 0) {
      return res.status(400).json({ error: 'يجب إضافة دواء واحد على الأقل للروشتة.' });
    }

    const rxCode = `RX-${Date.now().toString().slice(-6)}`;
    const id = db
      .prepare(
        `INSERT INTO prescriptions (rx_code, doctor_profile_id, doctor_user_id, patient_user_id, patient_barhamtosh_id, diagnosis_encrypted, medications_encrypted, instructions)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        rxCode,
        docProfile.id,
        req.user!.id,
        patient.id,
        patient.barhamtosh_id,
        encryptSensitiveJson({ diagnosis: diagnosis || '', notes }),
        encryptSensitiveJson(medications),
        String(instructions).trim()
      ).lastInsertRowid;

    db.prepare(
      `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'health', 'وصفة طبية جديدة — روشتتي', ?, 'health')`
    ).run(patient.id, `وصفة إلكترونية برقم ${rxCode} من ${req.user!.name}`);

    res.status(201).json({ id, rx_code: rxCode });
  });

  router.post('/health/prescriptions/:id/share', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const pharmacyId = Number(req.body?.pharmacy_profile_id);
    const rx = db.prepare(`SELECT * FROM prescriptions WHERE id = ?`).get(id) as { patient_user_id: number } | undefined;
    if (!rx || rx.patient_user_id !== req.user!.id) {
      return res.status(403).json({ error: 'المريض وحده يملك حق مشاركة وصفته الطبية مع الصيدلية.' });
    }
    db.prepare(
      `UPDATE prescriptions SET shared_pharmacy_profile_id = ?, patient_share_consent = 1, status = 'shared_with_pharmacy' WHERE id = ?`
    ).run(pharmacyId, id);
    res.json({ ok: true });
  });

  router.post('/health/prescriptions/:id/dispense', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const phProfile = db
      .prepare(`SELECT id FROM activity_profiles WHERE user_id = ? AND profile_type = 'pharmacy' LIMIT 1`)
      .get(req.user!.id) as { id: number } | undefined;
    if (!phProfile) return res.status(403).json({ error: 'توثيق الصرف متاح للصيدليات فقط.' });
    db.prepare(
      `UPDATE prescriptions SET dispensed_by_pharmacy_id = ?, dispensed_at = datetime('now'), status = 'dispensed'
       WHERE id = ? AND shared_pharmacy_profile_id = ? AND patient_share_consent = 1`
    ).run(phProfile.id, id, phProfile.id);
    res.json({ ok: true });
  });

  router.post('/health/labs', requireAuth, (req: AuthedRequest, res) => {
    const { patient_lookup, lab_profile_id, test_categories, custom_tests = '' } = req.body || {};
    const docProfile = db
      .prepare(`SELECT id FROM activity_profiles WHERE user_id = ? AND profile_type = 'doctor' LIMIT 1`)
      .get(req.user!.id) as { id: number } | undefined;
    const lookup = String(patient_lookup || req.user!.barhamtosh_id).trim();
    const normalized = normalizePhone(lookup);
    const patient = db
      .prepare(`SELECT id, barhamtosh_id FROM users WHERE barhamtosh_id = ? OR phone = ?`)
      .get(lookup.toUpperCase(), normalized || lookup) as { id: number; barhamtosh_id: string } | undefined;
    if (!patient) return res.status(404).json({ error: 'المريض غير موجود.' });
    if (!Array.isArray(test_categories) || test_categories.length === 0) {
      return res.status(400).json({ error: 'اختر تحليلًا واحدًا على الأقل.' });
    }
    const labCode = `LAB-${Date.now().toString().slice(-6)}`;
    const id = db
      .prepare(
        `INSERT INTO lab_requests (lab_code, doctor_profile_id, patient_user_id, patient_barhamtosh_id, lab_profile_id, test_categories_json, custom_tests)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        labCode,
        docProfile?.id ?? null,
        patient.id,
        patient.barhamtosh_id,
        Number(lab_profile_id),
        JSON.stringify(test_categories),
        String(custom_tests).trim()
      ).lastInsertRowid;

    res.status(201).json({ id, lab_code: labCode });
  });

  router.post('/health/labs/:id/results', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const labProfile = db
      .prepare(`SELECT id FROM activity_profiles WHERE user_id = ? AND profile_type = 'lab' LIMIT 1`)
      .get(req.user!.id) as { id: number } | undefined;
    if (!labProfile) return res.status(403).json({ error: 'إدخال النتائج مقصور على المعمل المعتمد.' });
    const { results, specialist_approved_by, sample_status = 'verified' } = req.body || {};
    db.prepare(
      `UPDATE lab_requests SET results_encrypted = ?, specialist_approved_by = ?, sample_status = ?, approved_at = datetime('now')
       WHERE id = ? AND lab_profile_id = ?`
    ).run(encryptSensitiveJson(results || []), specialist_approved_by || req.user!.name, sample_status, id, labProfile.id);
    res.json({ ok: true });
  });

  // ==================== REAL ESTATE, JOBS, AGRICULTURE, INNOVATIONS ====================
  router.get('/real-estate', (_req, res) => {
    res.json({ listings: db.prepare(`SELECT * FROM real_estate_listings ORDER BY id DESC`).all() });
  });
  router.post('/real-estate', requireAuth, (req: AuthedRequest, res) => {
    const { property_type, listing_type, title, description, area_sqm, price, location_text, exact_address_approved = false } = req.body || {};
    if (!title || !price) return res.status(400).json({ error: 'بيانات العقار مطلوبة.' });
    const id = db
      .prepare(
        `INSERT INTO real_estate_listings (owner_user_id, property_type, listing_type, title, description, area_sqm, price, location_text, exact_address_approved)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(req.user!.id, property_type || 'apartment', listing_type || 'rent', title, description || '', Number(area_sqm || 100), Number(price), location_text || 'برهمتوش', exact_address_approved ? 1 : 0).lastInsertRowid;
    res.status(201).json({ id });
  });

  router.get('/jobs', (_req, res) => {
    res.json({ jobs: db.prepare(`SELECT * FROM jobs ORDER BY id DESC`).all() });
  });
  router.post('/jobs', requireAuth, (req: AuthedRequest, res) => {
    const { title, category = 'عام', job_type = 'full_time', description, salary_range = '', location = 'برهمتوش', is_training = false } = req.body || {};
    if (!title || !description) return res.status(400).json({ error: 'المسمى والوصف مطلوبان.' });
    const id = db
      .prepare(`INSERT INTO jobs (employer_user_id, title, category, job_type, description, salary_range, location, is_training) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(req.user!.id, title, category, job_type, description, salary_range, location, is_training ? 1 : 0).lastInsertRowid;
    res.status(201).json({ id });
  });
  router.post('/jobs/:id/apply', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    db.prepare(`INSERT INTO job_applications (job_id, applicant_user_id, cover_note) VALUES (?, ?, ?)`).run(
      id,
      req.user!.id,
      String(req.body?.cover_note || 'طلب تقديم عبر منصة برهمتوش')
    );
    res.status(201).json({ ok: true });
  });
  router.post('/jobs/:id/report', requireAuth, (req: AuthedRequest, res) => {
    db.prepare(`UPDATE jobs SET report_count = report_count + 1 WHERE id = ?`).run(Number(req.params.id));
    res.json({ ok: true });
  });

  router.get('/agriculture', (_req, res) => {
    res.json({ listings: db.prepare(`SELECT * FROM agriculture_listings ORDER BY id DESC`).all() });
  });
  router.post('/agriculture', requireAuth, (req: AuthedRequest, res) => {
    const { listing_kind = 'crop_sale', title, crop_or_item, quantity, indicative_price, unit = 'طن', notes = '' } = req.body || {};
    if (!title || !crop_or_item) return res.status(400).json({ error: 'بيانات المحصول أو الخدمة مطلوبة.' });
    const id = db
      .prepare(
        `INSERT INTO agriculture_listings (user_id, listing_kind, title, crop_or_item, quantity, indicative_price, unit, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(req.user!.id, listing_kind, title, crop_or_item, quantity || '', Number(indicative_price || 0), unit, notes).lastInsertRowid;
    res.status(201).json({ id });
  });

  // ==================== INNOVATORS & ENGINEERS COLLABORATION HUB ====================
  router.use('/innovations', createInnovationsRouter({ requireAuth, requireAdmin }));

  // ==================== DEVELOPMENT FUND (COMMUNITY FUND - NOT A BANK) ====================
  router.get('/fund/projects', (_req, res) => {
    const projects = db.prepare(`SELECT * FROM development_fund_projects ORDER BY id DESC`).all() as Array<Record<string, unknown>>;
    const enriched = projects.map((p) => ({
      ...p,
      contributions: db.prepare(`SELECT * FROM fund_contributions WHERE project_id = ? ORDER BY id DESC`).all(p.id),
      expenses: db.prepare(`SELECT * FROM fund_expenses WHERE project_id = ? ORDER BY id DESC`).all(p.id),
    }));
    res.json({ projects: enriched });
  });

  router.post('/fund/projects', requireAuth, (req: AuthedRequest, res) => {
    const { title, category = 'تنمية مجتمعية', description, target_budget } = req.body || {};
    if (!title || Number(target_budget) <= 0) return res.status(400).json({ error: 'عنوان المشروع والميزانية المستهدفة مطلوبان.' });
    const code = `FND-${Date.now().toString().slice(-5)}`;
    const id = db
      .prepare(
        `INSERT INTO development_fund_projects (project_code, title, category, description, target_budget, created_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(code, title, category, description || '', Number(target_budget), req.user!.id).lastInsertRowid;
    res.status(201).json({ id, project_code: code });
  });

  router.post('/fund/projects/:id/contribute', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const amount = Number(req.body?.amount);
    if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: 'قيمة المساهمة غير صالحة.' });
    const receiptCode = `RCP-${Date.now().toString().slice(-6)}`;
    db.prepare(
      `INSERT INTO fund_contributions (project_id, contributor_user_id, contributor_label, amount, receipt_code) VALUES (?, ?, ?, ?, ?)`
    ).run(id, req.user!.id, req.user!.name, amount, receiptCode);
    db.prepare(`UPDATE development_fund_projects SET raised_amount = raised_amount + ? WHERE id = ?`).run(amount, id);
    logAudit(req.user!.id, 'FUND_CONTRIBUTION_RECORDED', 'development_fund_projects', id, `${amount} EGP (${receiptCode})`);
    res.status(201).json({ receipt_code: receiptCode });
  });

  router.patch('/fund/projects/:id/approve', requireStrictAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { status = 'approved', technical_review_note, financial_review_note } = req.body || {};
    db.prepare(
      `UPDATE development_fund_projects SET status = ?, trustee_approved = 1,
       technical_review_note = COALESCE(?, technical_review_note),
       financial_review_note = COALESCE(?, financial_review_note) WHERE id = ?`
    ).run(status, technical_review_note || null, financial_review_note || null, id);
    logAudit(req.user!.id, 'FUND_PROJECT_APPROVED', 'development_fund_projects', id);
    res.json({ ok: true });
  });

  // ==================== INTERACTIVE MAP & HOME REGISTRY ====================
  router.get('/map/locations', (_req, res) => {
    const rows = db
      .prepare(
        `SELECT m.*, CASE WHEN m.owner_name_consent = 1 THEN u.name ELSE NULL END as owner_display_name
         FROM map_locations m LEFT JOIN users u ON m.owner_user_id = u.id
         ORDER BY m.id DESC`
      )
      .all();
    res.json({ locations: rows });
  });

  router.post('/map/locations', requireAuth, (req: AuthedRequest, res) => {
    const { category = 'home', name, street_or_district, house_number = null, description = '', lat, lng, owner_name_consent = false, facade_image_url = null } = req.body || {};
    if (!name || !street_or_district || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) {
      return res.status(400).json({ error: 'بيانات الموقع والإحداثيات مطلوبة.' });
    }
    const id = db
      .prepare(
        `INSERT INTO map_locations (category, name, street_or_district, house_number, description, lat, lng, owner_user_id, owner_name_consent, facade_image_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        category,
        String(name).trim(),
        String(street_or_district).trim(),
        house_number,
        String(description).trim(),
        Number(lat),
        Number(lng),
        req.user!.id,
        owner_name_consent ? 1 : 0,
        sanitizePublicUrl(facade_image_url)
      ).lastInsertRowid;
    res.status(201).json({ id });
  });

  router.post('/map/locations/:id/report-wrong', requireAuth, (req: AuthedRequest, res) => {
    db.prepare(`UPDATE map_locations SET report_wrong_count = report_wrong_count + 1 WHERE id = ?`).run(Number(req.params.id));
    res.json({ ok: true });
  });

  // ==================== COMPLAINTS, FIELD OPS & PUBLIC ASSETS ====================
  router.get('/complaints', (_req, res) => {
    const rows = db
      .prepare(
        `SELECT c.*, u.name as reporter_name FROM complaints c JOIN users u ON c.reporter_user_id = u.id ORDER BY c.id DESC`
      )
      .all();
    const fieldOps = db.prepare(`SELECT * FROM field_operations ORDER BY id DESC`).all();
    const assets = db.prepare(`SELECT * FROM public_assets ORDER BY id DESC`).all();
    res.json({ complaints: rows, fieldOps, assets });
  });

  router.post('/complaints', requireAuth, (req: AuthedRequest, res) => {
    const { category, title, description, location_text, lat = null, lng = null, photo_url = null } = req.body || {};
    if (!title || !description || !location_text) {
      return res.status(400).json({ error: 'عنوان الشكوى والوصف والموقع مطلوبون.' });
    }
    const trackingCode = `CMP-${Date.now().toString().slice(-5)}`;
    const id = db
      .prepare(
        `INSERT INTO complaints (tracking_code, reporter_user_id, category, title, description, location_text, lat, lng, photo_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(trackingCode, req.user!.id, category || 'general', title, description, location_text, lat, lng, sanitizePublicUrl(photo_url)).lastInsertRowid;
    res.status(201).json({ id, tracking_code: trackingCode });
  });

  router.patch('/complaints/:id/assign', requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { assigned_team = 'فريق الصيانة والطوارئ الميداني', status = 'in_progress', resolution_note = '' } = req.body || {};
    db.prepare(`UPDATE complaints SET assigned_team = ?, status = ?, resolution_note = ? WHERE id = ?`).run(
      assigned_team,
      status,
      resolution_note,
      id
    );
    const c = db.prepare(`SELECT location_text, reporter_user_id, tracking_code FROM complaints WHERE id = ?`).get(id) as
      | { location_text: string; reporter_user_id: number; tracking_code: string }
      | undefined;
    if (c && status === 'in_progress') {
      db.prepare(
        `INSERT INTO field_operations (complaint_id, team_name, lead_user_id, location_text, started_at, status) VALUES (?, ?, ?, ?, datetime('now'), 'active')`
      ).run(id, assigned_team, req.user!.id, c.location_text);
      db.prepare(
        `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'complaint', 'تحديث الشكوى', ?, 'complaints')`
      ).run(c.reporter_user_id, `تمت إحالة الشكوى ${c.tracking_code} إلى ${assigned_team}`);
    }
    res.json({ ok: true });
  });

  router.post('/public-assets', requireStrictAdmin, (req: AuthedRequest, res) => {
    const { asset_type, name, location_text, condition_status = 'good', notes = '' } = req.body || {};
    if (!name || !location_text) return res.status(400).json({ error: 'بيانات الأصل مطلوبة.' });
    const code = `AST-${Date.now().toString().slice(-5)}`;
    const id = db
      .prepare(
        `INSERT INTO public_assets (asset_code, asset_type, name, location_text, condition_status, last_maintenance_at, notes, updated_by_user_id)
         VALUES (?, ?, ?, ?, ?, date('now'), ?, ?)`
      )
      .run(code, asset_type || 'مرفق عام', name, location_text, condition_status, notes, req.user!.id).lastInsertRowid;
    logAudit(req.user!.id, 'PUBLIC_ASSET_ADDED', 'public_assets', id);
    res.status(201).json({ id, asset_code: code });
  });

  // ==================== EVENTS, VERIFIED ALERTS & COMMUNITY MODULES ====================
  router.get('/events', (_req, res) => {
    res.json({
      events: db.prepare(`SELECT * FROM events_alerts WHERE approved_by_admin = 1 ORDER BY id DESC`).all(),
    });
  });

  router.post('/events', requireAuth, (req: AuthedRequest, res) => {
    const { kind = 'event', title, body, target_area = 'قرية برهمتوش', event_date, source_name, is_urgent = false } = req.body || {};
    if (!title || !body) return res.status(400).json({ error: 'العنوان والتفاصيل مطلوبان.' });
    // Dangerous/urgent alerts strictly require admin approval!
    const urgentFlag = is_urgent ? 1 : 0;
    if (urgentFlag === 1 && req.user!.role !== 'admin' && req.user!.role !== 'health_director') {
      return res.status(403).json({
        error: 'التنبيهات الخطرة والعاجلة لا يرسلها المستخدم العادي؛ تُعتمد من أصحاب الصلاحية فقط.',
      });
    }
    const id = db
      .prepare(
        `INSERT INTO events_alerts (kind, title, body, target_area, event_date, source_name, is_urgent, approved_by_admin, author_user_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
      )
      .run(
        kind,
        title,
        body,
        target_area,
        event_date || new Date().toISOString().slice(0, 10),
        source_name || req.user!.name,
        urgentFlag,
        req.user!.id
      ).lastInsertRowid;
    res.status(201).json({ id });
  });

  router.get('/community-modules', (req, res) => {
    const key = req.query.key ? String(req.query.key) : null;
    if (key) {
      return res.json({ items: db.prepare(`SELECT * FROM community_modules WHERE module_key = ? ORDER BY id DESC`).all(key) });
    }
    res.json({ items: db.prepare(`SELECT * FROM community_modules ORDER BY id DESC`).all() });
  });

  router.post('/community-modules', requireAuth, (req: AuthedRequest, res) => {
    const { module_key, title, subtitle = '', details = '', contact_label = '' } = req.body || {};
    if (!module_key || !title) return res.status(400).json({ error: 'البيانات غير مكتملة.' });
    const id = db
      .prepare(
        `INSERT INTO community_modules (module_key, title, subtitle, details, contact_label, created_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(module_key, title, subtitle, details, contact_label || 'تواصل محمي داخل المنصة', req.user!.id).lastInsertRowid;
    res.status(201).json({ id });
  });

  // ==================== REVIEWS, SUPPORT TICKETS, DISPUTES & MY REQUESTS HUB ====================
  router.get('/my-requests', requireAuth, (req: AuthedRequest, res) => {
    const orders = db
      .prepare(`SELECT o.*, s.name as store_name FROM orders o JOIN stores s ON o.store_id = s.id WHERE o.buyer_user_id = ? ORDER BY o.id DESC`)
      .all(req.user!.id);
    const transport = db.prepare(`SELECT * FROM transport_requests WHERE passenger_user_id = ? ORDER BY id DESC`).all(req.user!.id);
    const delivery = db.prepare(`SELECT * FROM delivery_requests WHERE requester_user_id = ? ORDER BY id DESC`).all(req.user!.id);
    const bookings = db
      .prepare(`SELECT b.*, ap.display_name as provider_name FROM service_bookings b JOIN activity_profiles ap ON b.provider_profile_id = ap.id WHERE b.client_user_id = ? ORDER BY b.id DESC`)
      .all(req.user!.id);
    const complaints = db.prepare(`SELECT * FROM complaints WHERE reporter_user_id = ? ORDER BY id DESC`).all(req.user!.id);
    const labs = db
      .prepare(`SELECT l.id, l.lab_code, l.sample_status, l.created_at, ap.display_name as lab_name FROM lab_requests l JOIN activity_profiles ap ON l.lab_profile_id = ap.id WHERE l.patient_user_id = ? ORDER BY l.id DESC`)
      .all(req.user!.id);
    const invoices = db
      .prepare(
        `SELECT id, invoice_number, provider_display_name, total_amount, paid_amount, remaining_amount, status, issued_at
         FROM invoices WHERE status != 'draft' AND (customer_user_id = ? OR UPPER(customer_barhamtosh_id) = ?) ORDER BY id DESC LIMIT 20`
      )
      .all(req.user!.id, req.user!.barhamtosh_id.toUpperCase());

    res.json({ orders, transport, delivery, bookings, complaints, labs, invoices });
  });

  router.post('/reviews', requireAuth, (req: AuthedRequest, res) => {
    const { target_type, target_id, related_code = null, quality_score = 5, commitment_score = 5, speed_score = 5, comment = '' } = req.body || {};
    const id = db
      .prepare(
        `INSERT INTO reviews (reviewer_user_id, target_type, target_id, related_order_or_booking_code, quality_score, commitment_score, speed_score, comment, is_verified_transaction)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user!.id,
        target_type || 'profile',
        Number(target_id),
        related_code,
        Number(quality_score),
        Number(commitment_score),
        Number(speed_score),
        comment,
        related_code ? 1 : 0
      ).lastInsertRowid;
    res.status(201).json({ id });
  });

  router.get('/support/tickets', requireAuth, (req: AuthedRequest, res) => {
    const sql = req.user!.role === 'admin' ? `SELECT * FROM support_tickets ORDER BY id DESC` : `SELECT * FROM support_tickets WHERE user_id = ? ORDER BY id DESC`;
    const tickets = req.user!.role === 'admin' ? db.prepare(sql).all() : db.prepare(sql).all(req.user!.id);
    const disputes =
      req.user!.role === 'admin'
        ? db.prepare(`SELECT * FROM disputes ORDER BY id DESC`).all()
        : db.prepare(`SELECT * FROM disputes WHERE opener_user_id = ? ORDER BY id DESC`).all(req.user!.id);
    res.json({ tickets, disputes });
  });

  router.post('/support/tickets', requireAuth, (req: AuthedRequest, res) => {
    const { category, subject, description } = req.body || {};
    if (!subject || !description) return res.status(400).json({ error: 'الموضوع والتفاصيل مطلوبان.' });
    const code = `TKT-${Date.now().toString().slice(-5)}`;
    const id = db
      .prepare(`INSERT INTO support_tickets (ticket_code, user_id, category, subject, description) VALUES (?, ?, ?, ?, ?)`)
      .run(code, req.user!.id, category || 'دعم فني', subject, description).lastInsertRowid;
    res.status(201).json({ id, ticket_code: code });
  });

  router.post('/disputes', requireAuth, (req: AuthedRequest, res) => {
    const { dispute_type, reference_code, summary, evidence_note = '' } = req.body || {};
    if (!reference_code || !summary) return res.status(400).json({ error: 'رقم المرجع وملخص النزاع مطلوبان.' });
    const code = `DSP-${Date.now().toString().slice(-5)}`;
    const id = db
      .prepare(
        `INSERT INTO disputes (dispute_code, opener_user_id, dispute_type, reference_code, summary, evidence_note) VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(code, req.user!.id, dispute_type || 'order', reference_code, summary, evidence_note).lastInsertRowid;
    res.status(201).json({ id, dispute_code: code });
  });

  // ==================== TRANSPARENCY, METRICS, CMS & ADMIN ====================
  router.get('/transparency', (_req, res) => {
    const projects = db.prepare(`SELECT project_code, title, category, target_budget, raised_amount, spent_amount, status, trustee_approved FROM development_fund_projects`).all();
    const totalComplaints = (db.prepare(`SELECT COUNT(*) as c FROM complaints`).get() as { c: number }).c;
    const resolvedComplaints = (db.prepare(`SELECT COUNT(*) as c FROM complaints WHERE status = 'resolved'`).get() as { c: number }).c;
    res.json({
      projects,
      indicators: {
        totalComplaints,
        resolvedComplaints,
        resolutionRate: totalComplaints ? Math.round((resolvedComplaints / totalComplaints) * 100) : 100,
        lastUpdated: new Date().toISOString(),
        dataSource: 'سجلات منصة برهمتوش المجمعة (بدون بيانات شخصية)',
      },
    });
  });

  router.get('/metrics', (_req, res) => {
    res.json({
      activeUsers: (db.prepare(`SELECT COUNT(*) as c FROM users WHERE is_active = 1`).get() as { c: number }).c,
      registeredStores: (db.prepare(`SELECT COUNT(*) as c FROM stores`).get() as { c: number }).c,
      publishedServices: (db.prepare(`SELECT COUNT(*) as c FROM activity_profiles`).get() as { c: number }).c,
      completedOrders: (db.prepare(`SELECT COUNT(*) as c FROM orders`).get() as { c: number }).c,
      complaintsCount: (db.prepare(`SELECT COUNT(*) as c FROM complaints`).get() as { c: number }).c,
      initiativesCount: (db.prepare(`SELECT COUNT(*) as c FROM community_modules`).get() as { c: number }).c,
      fundProjectsCount: (db.prepare(`SELECT COUNT(*) as c FROM development_fund_projects`).get() as { c: number }).c,
      mapPinsCount: (db.prepare(`SELECT COUNT(*) as c FROM map_locations`).get() as { c: number }).c,
    });
  });

  router.get('/cms/homepage', (_req, res) => {
    const row = db.prepare(`SELECT value_json, updated_at FROM cms_config WHERE key = 'homepage'`).get() as
      | { value_json: string; updated_at: string }
      | undefined;
    res.json({ config: row ? JSON.parse(row.value_json) : null, updatedAt: row?.updated_at });
  });

  router.put('/cms/homepage', requireStrictAdmin, (req: AuthedRequest, res) => {
    db.prepare(`INSERT OR REPLACE INTO cms_config (key, value_json, updated_at) VALUES ('homepage', ?, datetime('now'))`).run(
      JSON.stringify(req.body || {})
    );
    logAudit(req.user!.id, 'CMS_UPDATED', 'cms_config', 'homepage');
    res.json({ ok: true });
  });

  // Admin: Manage Users, Verification Levels, Audit Logs, Disputes
  router.get('/admin/overview', requireAdmin, (_req, res) => {
    const users = db
      .prepare(`SELECT id, barhamtosh_id, username, name, role, verification_level, is_active, created_at FROM users ORDER BY id DESC`)
      .all();
    const pendingProfiles = db
      .prepare(`SELECT ap.*, u.name as owner_name, u.barhamtosh_id FROM activity_profiles ap JOIN users u ON ap.user_id = u.id ORDER BY ap.id DESC`)
      .all();
    const auditLogs = db
      .prepare(`SELECT a.*, u.name as actor_name FROM audit_logs a LEFT JOIN users u ON a.actor_user_id = u.id ORDER BY a.id DESC LIMIT 50`)
      .all();
    const pendingLocations = db.prepare(`SELECT * FROM map_locations ORDER BY id DESC`).all();
    res.json({ users, pendingProfiles, auditLogs, pendingLocations });
  });

  router.patch('/admin/profiles/:id/verify', requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const level = String(req.body?.verification_level || 'verified_activity');
    db.prepare(`UPDATE activity_profiles SET verification_level = ? WHERE id = ?`).run(level, id);
    logAudit(req.user!.id, 'PROFILE_VERIFICATION_UPDATED', 'activity_profiles', id, level);
    res.json({ ok: true });
  });

  router.patch('/admin/users/:id/role', requireStrictAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { role, verification_level } = req.body || {};
    db.prepare(
      `UPDATE users SET role = COALESCE(?, role), verification_level = COALESCE(?, verification_level) WHERE id = ?`
    ).run(role || null, verification_level || null, id);
    logAudit(req.user!.id, 'USER_ROLE_UPDATED', 'users', id, String(role));
    res.json({ ok: true });
  });

  router.patch('/admin/disputes/:id/decide', requireStrictAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { status = 'resolved', admin_decision } = req.body || {};
    db.prepare(`UPDATE disputes SET status = ?, admin_decision = ? WHERE id = ?`).run(status, admin_decision || '', id);
    logAudit(req.user!.id, 'DISPUTE_DECIDED', 'disputes', id, status);
    res.json({ ok: true });
  });

  // ==================== DEV TASK BOARD (SECTION 10) ====================
  router.get('/dev-tasks', (_req, res) => {
    res.json({ tasks: db.prepare(`SELECT * FROM dev_tasks ORDER BY id ASC`).all() });
  });

  router.post('/dev-tasks', requireAuth, (req: AuthedRequest, res) => {
    const { module_name, title, description, acceptance_criteria, affected_files, owner_name, status = 'backlog' } = req.body || {};
    if (!title || !module_name) return res.status(400).json({ error: 'بيانات المهمة مطلوبة.' });
    const id = db
      .prepare(
        `INSERT INTO dev_tasks (module_name, title, description, acceptance_criteria, affected_files, owner_name, status)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(module_name, title, description || '', acceptance_criteria || '', affected_files || '', owner_name || req.user!.name, status).lastInsertRowid;
    res.status(201).json({ id });
  });

  router.patch('/dev-tasks/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { status, test_status } = req.body || {};
    const completedAt = status === 'completed' ? new Date().toISOString() : null;
    db.prepare(
      `UPDATE dev_tasks SET status = COALESCE(?, status), test_status = COALESCE(?, test_status), completed_at = COALESCE(?, completed_at) WHERE id = ?`
    ).run(status || null, test_status || null, completedAt, id);
    res.json({ ok: true });
  });

  // ==================== BARHAMTOSH AI ASSISTANT ====================
  router.post('/ai/assistant', rateLimit(20, 60_000), async (req: AuthedRequest, res) => {
    const { message, taskType = 'assistant', targetLang = 'ar' } = req.body || {};
    if (!message || String(message).trim().length < 2) {
      return res.status(400).json({ error: 'يرجى كتابة سؤالك أو طلبك للمساعد الذكي.' });
    }
    try {
      const result = await runBarhamtoshAssistant({
        message: String(message),
        taskType,
        targetLang,
        userRole: req.user?.role,
      });
      res.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'GEMINI_API_KEY_NOT_CONFIGURED') {
        return res.status(503).json({
          error: 'خدمة المساعد الذكي غير مفعلة حاليًا؛ يرجى ضبط GEMINI_API_KEY في لوحة الأسرار (Settings > Secrets).',
        });
      }
      res.status(502).json({
        error: 'تعذر الاتصال بخدمة المساعد الذكي حاليًا، يرجى المحاولة بعد قليل.',
      });
    }
  });

  // ==================== SECTION-SCOPED NOTIFICATIONS & OPERATIONS LOG ====================
  router.get('/sections/:sectionId/feed', (req: AuthedRequest, res) => {
    const sectionId = String(req.params.sectionId || 'home').toLowerCase();
    const entityMap: Record<string, string[]> = {
      innovators: ['innovations', 'engineering_specialties', 'activity_profiles'],
      craftsmen: ['service_bookings', 'activity_profiles', 'reviews'],
      services: ['service_bookings', 'activity_profiles', 'jobs'],
      delivery: ['delivery_requests', 'courier_live_status'],
      market: ['orders', 'stores', 'products'],
      transport: ['transport_requests', 'driver_bids'],
      health: ['prescriptions', 'lab_requests'],
      complaints: ['complaints', 'field_operations', 'public_assets'],
      fund: ['development_fund_projects', 'fund_contributions'],
      invoices: ['invoices', 'invoice_payments', 'invoice_corrections'],
      map: ['map_locations'],
      community: ['posts', 'groups'],
      messages: ['messages'],
      home: ['news_articles', 'events_alerts'],
    };
    const entities = entityMap[sectionId] || [];

    const notifications = req.user
      ? db
          .prepare(
            `SELECT * FROM notifications
             WHERE user_id = ? AND (link_module = ? OR (? = 'services' AND link_module = 'orders'))
             ORDER BY id DESC LIMIT 20`
          )
          .all(req.user.id, sectionId, sectionId)
      : [];

    let logs: Array<Record<string, unknown>> = [];
    if (req.user && entities.length > 0) {
      const placeholders = entities.map(() => '?').join(',');
      logs = db
        .prepare(
          `SELECT id, action, entity_type, entity_id, details, created_at
           FROM audit_logs
           WHERE entity_type IN (${placeholders})
             AND (actor_user_id = ? OR ? = 'admin')
           ORDER BY id DESC LIMIT 20`
        )
        .all(...entities, req.user.id, req.user.role) as Array<Record<string, unknown>>;
    }

    res.json({ sectionId, notifications, logs });
  });

  // ==================== CENTRALIZED ELECTRONIC INVOICING ====================
  router.use('/invoices', createInvoiceRouter({ requireAuth, requireAdmin, requireStrictAdmin }));

  // ==================== PROJECT DELIVERY & LOCAL EXPORT ====================
  router.get('/project-export/info', (_req, res) => {
    try {
      const deliveryDir = path.resolve(process.cwd(), 'delivery');
      const manifestPath = safeResolveInDir(deliveryDir, 'package-manifest.json');
      const zipPath = safeResolveInDir(deliveryDir, 'barhamtosh-super-app-complete.zip');
      if (!manifestPath || !zipPath) {
        return res.status(500).json({ error: 'تعذر تحديد مسار حزمة التسليم.' });
      }
      let manifest: Record<string, unknown>;
      if (!fs.existsSync(manifestPath) || !fs.existsSync(zipPath)) {
        manifest = buildZipArchive();
      } else {
        manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      }
      res.json({
        available: fs.existsSync(zipPath),
        ...manifest,
        previewUrl: process.env.APP_URL || '',
        connectedServices: [
          'قاعدة بيانات SQLite + WAL (71 جدولًا وفهرسًا)',
          'الحساب الموحد + OTP + Bearer Auth + RBAC',
          'تشفير السجلات الصحية AES-256-GCM',
          'البث الفوري WebSocket + خرائط Leaflet + فواتير QR',
        ],
        pendingExternalServices: [
          'GEMINI_API_KEY للمساعد الذكي في الإنتاج',
          'SMS_PROVIDER_URL لبوابة رسائل الهاتف الفعلية',
          'ETA_CLIENT_ID لربط الضرائب الإلكترونية الإنتاجي',
          'PAYMENT_GATEWAY_WEBHOOK_URL لبوابات الدفع الإلكتروني',
        ],
      });
    } catch {
      res.status(500).json({ error: 'تعذر تحضير بيانات حزمة التسليم.' });
    }
  });

  router.get('/project-export/download', (_req, res) => {
    try {
      const deliveryDir = path.resolve(process.cwd(), 'delivery');
      const zipPath = safeResolveInDir(deliveryDir, 'barhamtosh-super-app-complete.zip');
      if (!zipPath) {
        return res.status(500).json({ error: 'مسار الحزمة غير صالح.' });
      }
      if (!fs.existsSync(zipPath)) {
        buildZipArchive();
      }
      res.setHeader('Content-Type', 'application/zip');
      res.download(zipPath, 'barhamtosh-super-app-complete.zip');
    } catch {
      res.status(500).json({ error: 'تعذر تنزيل حزمة المشروع.' });
    }
  });

  return router;
}
