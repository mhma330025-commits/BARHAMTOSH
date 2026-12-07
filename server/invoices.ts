import express, { Request, Response, NextFunction, RequestHandler } from 'express';
import { db, logAudit } from './db.ts';
import { normalizePhone, sha256Hex } from './security.ts';

interface AuthUser {
  id: number;
  barhamtosh_id: string;
  phone: string;
  username: string;
  name: string;
  email: string | null;
  role: string;
  verification_level: string;
  is_minor: number;
  privacy_settings: string;
}

interface AuthedRequest extends Request {
  user?: AuthUser;
  activeProfileId?: number | null;
}

interface InvoiceRouteDeps {
  requireAuth: RequestHandler;
  requireAdmin: RequestHandler;
  requireStrictAdmin: RequestHandler;
}

const VALID_PAYMENT_METHODS = ['cash', 'bank_transfer', 'e_wallet', 'in_app_gateway'] as const;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function getEffectiveSettings(providerUserId?: number | null) {
  let globalRow = db.prepare(`SELECT * FROM invoice_settings WHERE provider_user_id IS NULL LIMIT 1`).get() as
    | Record<string, unknown>
    | undefined;
  if (!globalRow) {
    db.prepare(
      `INSERT INTO invoice_settings (provider_user_id, tax_enabled, default_tax_rate, payment_methods_json, template_theme, provider_invoicing_enabled, eta_environment)
       VALUES (NULL, 0, 14, '["cash","bank_transfer","e_wallet","in_app_gateway"]', 'royal_navy_gold', 1, 'preprod_sandbox')`
    ).run();
    globalRow = db.prepare(`SELECT * FROM invoice_settings WHERE provider_user_id IS NULL LIMIT 1`).get() as Record<string, unknown>;
  }

  let providerRow: Record<string, unknown> | undefined;
  if (providerUserId) {
    providerRow = db.prepare(`SELECT * FROM invoice_settings WHERE provider_user_id = ? LIMIT 1`).get(providerUserId) as
      | Record<string, unknown>
      | undefined;
  }

  const taxReg = String(providerRow?.tax_registration_number || '');
  return {
    global: globalRow,
    provider: providerRow || null,
    tax_enabled: Number(providerRow?.tax_enabled ?? globalRow.tax_enabled ?? 0) === 1,
    default_tax_rate: Number(providerRow?.default_tax_rate ?? globalRow.default_tax_rate ?? 14),
    tax_registration_number: taxReg,
    payment_methods: JSON.parse(String(providerRow?.payment_methods_json || globalRow.payment_methods_json || '["cash","bank_transfer","e_wallet"]')) as string[],
    template_theme: String(providerRow?.template_theme || globalRow.template_theme || 'royal_navy_gold'),
    terms_text: String(providerRow?.terms_text || globalRow.terms_text || ''),
    provider_invoicing_enabled: Number(providerRow?.provider_invoicing_enabled ?? 1) === 1,
    eta_environment: String(globalRow.eta_environment || 'preprod_sandbox'),
  };
}

function allocateNextInvoiceNumber(): string {
  const year = new Date().getFullYear();
  let seq = db.prepare(`SELECT * FROM invoice_sequences WHERE year = ?`).get(year) as
    | { id: number; prefix: string; year: number; current_number: number; padding: number; format_template: string }
    | undefined;

  if (!seq) {
    const fallback = db.prepare(`SELECT prefix, padding, format_template FROM invoice_sequences ORDER BY id DESC LIMIT 1`).get() as
      | { prefix: string; padding: number; format_template: string }
      | undefined;
    db.prepare(`INSERT INTO invoice_sequences (prefix, year, current_number, padding, format_template) VALUES (?, ?, 0, ?, ?)`).run(
      fallback?.prefix || 'INV',
      year,
      fallback?.padding || 4,
      fallback?.format_template || '{PREFIX}-{YEAR}-{SEQ}'
    );
    seq = db.prepare(`SELECT * FROM invoice_sequences WHERE year = ?`).get(year) as typeof seq;
  }

  const nextNum = seq!.current_number + 1;
  db.prepare(`UPDATE invoice_sequences SET current_number = ? WHERE id = ?`).run(nextNum, seq!.id);

  const padded = String(nextNum).padStart(Math.max(3, seq!.padding), '0');
  const template = seq!.format_template || '{PREFIX}-{YEAR}-{SEQ}';
  return template
    .replace('{PREFIX}', seq!.prefix)
    .replace('{YEAR}', String(year))
    .replace('{SEQ}', padded);
}

function generateReceiptNumber(): string {
  const year = new Date().getFullYear();
  const row = db.prepare(`SELECT COUNT(*) as c FROM invoice_payments`).get() as { c: number };
  const next = row.c + 1;
  return `PAY-${year}-${String(next).padStart(4, '0')}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
}

function refreshOverdueStatuses() {
  const today = new Date().toISOString().slice(0, 10);
  db.prepare(
    `UPDATE invoices
     SET status = 'overdue', updated_at = datetime('now')
     WHERE status IN ('issued', 'due', 'partially_paid')
       AND remaining_amount > 0.005
       AND due_date IS NOT NULL
       AND due_date != ''
       AND due_date < ?`
  ).run(today);
}

function maskPhone(phone: string): string {
  if (!phone || phone.length < 6) return '***';
  return `${phone.slice(0, 5)}****${phone.slice(-3)}`;
}

export function createInvoiceRouter({ requireAuth, requireAdmin, requireStrictAdmin }: InvoiceRouteDeps) {
  const router = express.Router();

  // ==================== CUSTOMER LOOKUP (PRIVACY-AWARE) ====================
  router.get('/lookup-customer', requireAuth, (req: AuthedRequest, res: Response) => {
    const rawQ = String(req.query.q || '').trim();
    if (!rawQ) return res.status(400).json({ error: 'أدخل BARHAMTOSH ID أو رقم هاتف العميل.' });

    const normPhone = normalizePhone(rawQ);
    const user = db
      .prepare(
        `SELECT id, barhamtosh_id, name, phone, privacy_settings
         FROM users
         WHERE is_active = 1 AND (UPPER(barhamtosh_id) = ? OR phone = ?)`
      )
      .get(rawQ.toUpperCase(), normPhone || rawQ) as
      | { id: number; barhamtosh_id: string; name: string; phone: string; privacy_settings: string }
      | undefined;

    if (!user) return res.status(404).json({ error: 'لم يتم العثور على عميل مسجل بهذا المعرف أو الهاتف.' });

    let showPhone = false;
    try {
      showPhone = Boolean(JSON.parse(user.privacy_settings).showPhone);
    } catch {
      showPhone = false;
    }

    res.json({
      customer: {
        id: user.id,
        name: user.name,
        barhamtosh_id: user.barhamtosh_id,
        phone: showPhone ? user.phone : maskPhone(user.phone),
        phoneVisible: showPhone,
      },
    });
  });

  // ==================== SETTINGS & CONTEXT ====================
  router.get('/settings', requireAuth, (req: AuthedRequest, res: Response) => {
    const eff = getEffectiveSettings(req.user!.id);
    const year = new Date().getFullYear();
    const sequence = db.prepare(`SELECT * FROM invoice_sequences WHERE year = ?`).get(year) || db.prepare(`SELECT * FROM invoice_sequences ORDER BY id DESC LIMIT 1`).get();
    const myProfiles = db.prepare(`SELECT * FROM activity_profiles WHERE user_id = ? ORDER BY id ASC`).all(req.user!.id);
    const recentBookings = db
      .prepare(
        `SELECT b.id, b.booking_code, b.title, b.quoted_price, b.scheduled_date, b.client_user_id,
                u.name as client_name, u.barhamtosh_id as client_bt_id
         FROM service_bookings b JOIN users u ON b.client_user_id = u.id
         WHERE b.provider_user_id = ? ORDER BY b.id DESC LIMIT 20`
      )
      .all(req.user!.id);
    const recentOrders = db
      .prepare(
        `SELECT o.id, o.order_code, o.total, o.buyer_user_id, s.name as store_name,
                u.name as buyer_name, u.barhamtosh_id as buyer_bt_id
         FROM orders o JOIN stores s ON o.store_id = s.id JOIN users u ON o.buyer_user_id = u.id
         WHERE s.owner_user_id = ? ORDER BY o.id DESC LIMIT 20`
      )
      .all(req.user!.id);

    res.json({
      settings: eff,
      sequence,
      myProfiles,
      recentBookings,
      recentOrders,
    });
  });

  router.put('/settings', requireAuth, (req: AuthedRequest, res: Response) => {
    const scope = req.body?.scope === 'global' ? 'global' : 'provider';

    if (scope === 'global') {
      if (req.user!.role !== 'admin') {
        return res.status(403).json({ error: 'تعديل إعدادات الفوترة المركزية مقصور على مدير المنصة فقط.' });
      }
      const {
        tax_enabled,
        default_tax_rate,
        payment_methods,
        template_theme,
        terms_text,
        eta_environment,
        sequence_prefix,
        sequence_padding,
        sequence_template,
      } = req.body || {};

      const rate = Math.max(0, Math.min(25, Number(default_tax_rate ?? 14)));
      const methods = Array.isArray(payment_methods)
        ? payment_methods.filter((m) => VALID_PAYMENT_METHODS.includes(m))
        : [...VALID_PAYMENT_METHODS];

      db.prepare(
        `UPDATE invoice_settings
         SET tax_enabled = ?, default_tax_rate = ?, payment_methods_json = ?,
             template_theme = COALESCE(?, template_theme), terms_text = COALESCE(?, terms_text),
             eta_environment = COALESCE(?, eta_environment), updated_at = datetime('now')
         WHERE provider_user_id IS NULL`
      ).run(
        tax_enabled ? 1 : 0,
        rate,
        JSON.stringify(methods.length ? methods : ['cash']),
        template_theme || null,
        terms_text !== undefined ? String(terms_text) : null,
        eta_environment || null
      );

      if (sequence_prefix || sequence_padding || sequence_template) {
        const year = new Date().getFullYear();
        const prefixClean = String(sequence_prefix || 'INV').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 8) || 'INV';
        const padClean = Math.max(3, Math.min(8, Number(sequence_padding || 4)));
        const tplClean = String(sequence_template || '{PREFIX}-{YEAR}-{SEQ}').slice(0, 32);
        db.prepare(
          `UPDATE invoice_sequences SET prefix = ?, padding = ?, format_template = ? WHERE year = ?`
        ).run(prefixClean, padClean, tplClean, year);
      }

      db.prepare(
        `INSERT INTO invoice_audit_logs (invoice_id, actor_user_id, action, details) VALUES (NULL, ?, 'GLOBAL_INVOICE_SETTINGS_UPDATED', ?)`
      ).run(req.user!.id, `tax_enabled=${Boolean(tax_enabled)}, rate=${rate}%`);
      logAudit(req.user!.id, 'GLOBAL_INVOICE_SETTINGS_UPDATED', 'invoice_settings', 'global');
      return res.json({ ok: true, settings: getEffectiveSettings(req.user!.id) });
    }

    // Provider-level settings
    const { tax_registration_number = '', tax_enabled = false, default_tax_rate = 14, payment_methods, template_theme, terms_text } = req.body || {};
    const taxRegClean = String(tax_registration_number).trim();
    const canEnableTax = Boolean(tax_enabled) && taxRegClean.length >= 6;
    const rate = Math.max(0, Math.min(25, Number(default_tax_rate ?? 14)));
    const methods = Array.isArray(payment_methods)
      ? payment_methods.filter((m) => VALID_PAYMENT_METHODS.includes(m))
      : ['cash', 'bank_transfer', 'e_wallet'];

    const existing = db.prepare(`SELECT id FROM invoice_settings WHERE provider_user_id = ?`).get(req.user!.id) as { id: number } | undefined;
    if (existing) {
      db.prepare(
        `UPDATE invoice_settings
         SET tax_registration_number = ?, tax_enabled = ?, default_tax_rate = ?,
             payment_methods_json = ?, template_theme = COALESCE(?, template_theme),
             terms_text = COALESCE(?, terms_text), updated_at = datetime('now')
         WHERE provider_user_id = ?`
      ).run(
        taxRegClean,
        canEnableTax ? 1 : 0,
        rate,
        JSON.stringify(methods.length ? methods : ['cash']),
        template_theme || null,
        terms_text !== undefined ? String(terms_text) : null,
        req.user!.id
      );
    } else {
      db.prepare(
        `INSERT INTO invoice_settings (provider_user_id, tax_enabled, default_tax_rate, tax_registration_number, payment_methods_json, template_theme, terms_text)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        req.user!.id,
        canEnableTax ? 1 : 0,
        rate,
        taxRegClean,
        JSON.stringify(methods.length ? methods : ['cash']),
        template_theme || 'royal_navy_gold',
        String(terms_text || 'تسري الفاتورة وفق ضوابط الشفافية في منصة برهمتوش.')
      );
    }

    db.prepare(
      `INSERT INTO invoice_audit_logs (invoice_id, actor_user_id, action, details) VALUES (NULL, ?, 'PROVIDER_INVOICE_SETTINGS_UPDATED', ?)`
    ).run(req.user!.id, `taxReg=${taxRegClean || 'none'}`);

    res.json({ ok: true, settings: getEffectiveSettings(req.user!.id) });
  });

  // ==================== PROVIDER INVOICES & FINANCIAL ANALYTICS ====================
  router.get('/provider', requireAuth, (req: AuthedRequest, res: Response) => {
    refreshOverdueStatuses();
    const statusFilter = req.query.status ? String(req.query.status) : 'all';
    const fromDate = req.query.fromDate ? String(req.query.fromDate) : '';
    const toDate = req.query.toDate ? String(req.query.toDate) : '';
    const customerQ = req.query.customer ? String(req.query.customer).trim() : '';
    const serviceType = req.query.serviceType ? String(req.query.serviceType).trim() : '';

    let sql = `SELECT i.*, itr.submission_status as eta_status, itr.eta_uuid
               FROM invoices i
               LEFT JOIN invoice_tax_records itr ON itr.invoice_id = i.id
               WHERE i.provider_user_id = ?`;
    const params: unknown[] = [req.user!.id];

    if (statusFilter && statusFilter !== 'all') {
      sql += ` AND i.status = ?`;
      params.push(statusFilter);
    }
    if (fromDate) {
      sql += ` AND date(COALESCE(i.issued_at, i.created_at)) >= date(?)`;
      params.push(fromDate);
    }
    if (toDate) {
      sql += ` AND date(COALESCE(i.issued_at, i.created_at)) <= date(?)`;
      params.push(toDate);
    }
    if (customerQ) {
      sql += ` AND (i.customer_name LIKE ? OR i.customer_barhamtosh_id LIKE ? OR i.invoice_number LIKE ?)`;
      const like = `%${customerQ}%`;
      params.push(like, like, like);
    }
    if (serviceType && serviceType !== 'all') {
      sql += ` AND i.service_category = ?`;
      params.push(serviceType);
    }
    sql += ` ORDER BY i.id DESC LIMIT 200`;

    const invoices = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

    // Authoritative analytics across all non-draft/non-cancelled invoices for this provider
    const allProvider = db
      .prepare(`SELECT * FROM invoices WHERE provider_user_id = ? ORDER BY id DESC`)
      .all(req.user!.id) as Array<{
      id: number;
      status: string;
      total_amount: number;
      paid_amount: number;
      remaining_amount: number;
      issued_at: string | null;
      created_at: string;
      service_category: string;
    }>;

    const activeIssued = allProvider.filter((inv) => inv.status !== 'draft' && inv.status !== 'cancelled');
    const totalInvoiced = round2(activeIssued.reduce((s, r) => s + Number(r.total_amount), 0));
    const totalCollected = round2(activeIssued.reduce((s, r) => s + Number(r.paid_amount), 0));
    const totalRemaining = round2(
      activeIssued
        .filter((r) => ['issued', 'due', 'partially_paid', 'overdue'].includes(r.status))
        .reduce((s, r) => s + Number(r.remaining_amount), 0)
    );
    const invoiceCount = activeIssued.length;
    const averageValue = invoiceCount > 0 ? round2(totalInvoiced / invoiceCount) : 0;
    const overdueInvoices = allProvider.filter((r) => r.status === 'overdue');

    const monthlyMap = new Map<string, { month: string; invoiced: number; collected: number; count: number }>();
    for (const r of activeIssued) {
      const m = (r.issued_at || r.created_at).slice(0, 7);
      const curr = monthlyMap.get(m) || { month: m, invoiced: 0, collected: 0, count: 0 };
      curr.invoiced = round2(curr.invoiced + Number(r.total_amount));
      curr.collected = round2(curr.collected + Number(r.paid_amount));
      curr.count += 1;
      monthlyMap.set(m, curr);
    }
    const monthlyRevenue = Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month));
    const serviceCategories = Array.from(new Set(allProvider.map((r) => r.service_category).filter(Boolean)));

    res.json({
      invoices,
      analytics: {
        totalInvoiced,
        totalCollected,
        totalRemaining,
        invoiceCount,
        averageValue,
        overdueCount: overdueInvoices.length,
        cancelledCount: allProvider.filter((r) => r.status === 'cancelled').length,
        draftCount: allProvider.filter((r) => r.status === 'draft').length,
        monthlyRevenue,
        serviceCategories,
      },
    });
  });

  // ==================== CUSTOMER INVOICES ====================
  router.get('/customer', requireAuth, (req: AuthedRequest, res: Response) => {
    refreshOverdueStatuses();
    const statusFilter = req.query.status ? String(req.query.status) : 'all';
    let sql = `SELECT i.*, itr.submission_status as eta_status, itr.eta_uuid
               FROM invoices i
               LEFT JOIN invoice_tax_records itr ON itr.invoice_id = i.id
               WHERE i.status != 'draft'
                 AND (i.customer_user_id = ? OR UPPER(i.customer_barhamtosh_id) = ?)`;
    const params: unknown[] = [req.user!.id, req.user!.barhamtosh_id.toUpperCase()];

    if (statusFilter && statusFilter !== 'all') {
      sql += ` AND i.status = ?`;
      params.push(statusFilter);
    }
    sql += ` ORDER BY i.id DESC LIMIT 200`;

    const invoices = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    const unreadNotifs = db
      .prepare(`SELECT * FROM invoice_notifications WHERE recipient_user_id = ? AND is_read = 0 ORDER BY id DESC`)
      .all(req.user!.id);

    const summary = {
      totalDue: round2(
        invoices
          .filter((r) => ['issued', 'due', 'partially_paid', 'overdue'].includes(String(r.status)))
          .reduce((s, r) => s + Number(r.remaining_amount), 0)
      ),
      totalPaid: round2(
        invoices
          .filter((r) => String(r.status) !== 'cancelled')
          .reduce((s, r) => s + Number(r.paid_amount), 0)
      ),
      count: invoices.length,
    };

    res.json({ invoices, unreadNotifications: unreadNotifs, summary });
  });

  // ==================== PUBLIC / SCANNABLE QR VERIFICATION (NO CUSTOMER PII!) ====================
  router.get('/verify/:tokenOrNumber', (req: Request, res: Response) => {
    refreshOverdueStatuses();
    const key = String(req.params.tokenOrNumber || '').trim();
    if (!key) return res.status(400).json({ error: 'رمز التحقق مطلوب.' });

    const row = db
      .prepare(
        `SELECT i.invoice_number, i.provider_display_name, i.provider_barhamtosh_id,
                i.issued_at, i.created_at, i.total_amount, i.currency, i.status,
                i.tax_classification, i.provider_tax_reg_number,
                itr.eta_uuid, itr.submission_status as eta_submission_status
         FROM invoices i
         LEFT JOIN invoice_tax_records itr ON itr.invoice_id = i.id
         WHERE i.qr_token = ? OR UPPER(i.invoice_number) = ?
         LIMIT 1`
      )
      .get(key, key.toUpperCase()) as
      | {
          invoice_number: string;
          provider_display_name: string;
          provider_barhamtosh_id: string;
          issued_at: string | null;
          created_at: string;
          total_amount: number;
          currency: string;
          status: string;
          tax_classification: string;
          provider_tax_reg_number: string;
          eta_uuid: string | null;
          eta_submission_status: string | null;
        }
      | undefined;

    if (!row || row.status === 'draft') {
      return res.status(404).json({
        found: false,
        is_valid: false,
        error: 'الفاتورة غير موجودة أو لم يتم إصدارها رسميًا بعد.',
      });
    }

    // Privacy check: NEVER return customer_name, customer_phone, customer_address, or line items!
    res.json({
      found: true,
      is_valid: row.status !== 'cancelled',
      verification: {
        invoice_number: row.invoice_number,
        issuer_name: row.provider_display_name,
        issuer_bt_id: row.provider_barhamtosh_id,
        issued_at: row.issued_at || row.created_at,
        total_amount: row.total_amount,
        currency: row.currency,
        status: row.status,
        tax_classification: row.tax_classification,
        is_tax_certified: row.tax_classification === 'eta_certified' && row.eta_submission_status === 'accepted',
        eta_uuid: row.eta_uuid || null,
      },
    });
  });

  // ==================== CENTRAL ADMIN OVERSIGHT ====================
  router.get('/admin/all', requireAdmin, (req: AuthedRequest, res: Response) => {
    refreshOverdueStatuses();
    const q = req.query.q ? String(req.query.q).trim() : '';
    const status = req.query.status ? String(req.query.status) : 'all';

    let sql = `SELECT i.*, itr.submission_status as eta_status, itr.eta_uuid
               FROM invoices i
               LEFT JOIN invoice_tax_records itr ON itr.invoice_id = i.id
               WHERE 1=1`;
    const params: unknown[] = [];

    if (q) {
      const like = `%${q}%`;
      sql += ` AND (i.invoice_number LIKE ? OR i.provider_display_name LIKE ? OR i.provider_barhamtosh_id LIKE ? OR i.customer_name LIKE ? OR i.customer_barhamtosh_id LIKE ?)`;
      params.push(like, like, like, like, like);
    }
    if (status && status !== 'all') {
      sql += ` AND i.status = ?`;
      params.push(status);
    }
    sql += ` ORDER BY i.id DESC LIMIT 200`;

    const invoices = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    const corrections = db
      .prepare(
        `SELECT ic.*, i.invoice_number, i.provider_display_name, u.name as created_by_name
         FROM invoice_corrections ic
         JOIN invoices i ON ic.invoice_id = i.id
         JOIN users u ON ic.created_by_user_id = u.id
         ORDER BY ic.id DESC LIMIT 50`
      )
      .all();
    const auditLogs = db
      .prepare(
        `SELECT ial.*, i.invoice_number, u.name as actor_name
         FROM invoice_audit_logs ial
         LEFT JOIN invoices i ON ial.invoice_id = i.id
         LEFT JOIN users u ON ial.actor_user_id = u.id
         ORDER BY ial.id DESC LIMIT 80`
      )
      .all();

    const providers = db
      .prepare(
        `SELECT DISTINCT u.id as user_id, u.name, u.barhamtosh_id,
                COALESCE(ins.provider_invoicing_enabled, 1) as invoicing_enabled,
                COALESCE(ins.tax_registration_number, '') as tax_registration_number
         FROM users u
         JOIN activity_profiles ap ON ap.user_id = u.id
         LEFT JOIN invoice_settings ins ON ins.provider_user_id = u.id
         ORDER BY u.id ASC`
      )
      .all();

    const active = invoices.filter((r) => r.status !== 'draft' && r.status !== 'cancelled');
    const summary = {
      totalInvoices: invoices.length,
      totalValue: round2(active.reduce((s, r) => s + Number(r.total_amount), 0)),
      totalCollected: round2(active.reduce((s, r) => s + Number(r.paid_amount), 0)),
      totalRemaining: round2(active.reduce((s, r) => s + Number(r.remaining_amount), 0)),
      cancelledCount: invoices.filter((r) => r.status === 'cancelled').length,
      overdueCount: invoices.filter((r) => r.status === 'overdue').length,
    };

    res.json({
      invoices,
      corrections,
      auditLogs,
      providers,
      summary,
      globalSettings: getEffectiveSettings(null),
    });
  });

  router.patch('/admin/providers/:userId/permission', requireStrictAdmin, (req: AuthedRequest, res: Response) => {
    const providerUserId = Number(req.params.userId);
    const enabled = Boolean(req.body?.provider_invoicing_enabled);
    const existing = db.prepare(`SELECT id FROM invoice_settings WHERE provider_user_id = ?`).get(providerUserId);
    if (existing) {
      db.prepare(`UPDATE invoice_settings SET provider_invoicing_enabled = ?, updated_at = datetime('now') WHERE provider_user_id = ?`).run(
        enabled ? 1 : 0,
        providerUserId
      );
    } else {
      db.prepare(`INSERT INTO invoice_settings (provider_user_id, provider_invoicing_enabled) VALUES (?, ?)`).run(
        providerUserId,
        enabled ? 1 : 0
      );
    }
    db.prepare(
      `INSERT INTO invoice_audit_logs (invoice_id, actor_user_id, action, details) VALUES (NULL, ?, 'PROVIDER_INVOICING_PERMISSION_CHANGED', ?)`
    ).run(req.user!.id, `providerUserId=${providerUserId}, enabled=${enabled}`);
    logAudit(req.user!.id, 'PROVIDER_INVOICING_PERMISSION_CHANGED', 'invoice_settings', providerUserId, String(enabled));
    res.json({ ok: true, enabled });
  });

  // ==================== CREATE / ISSUE INVOICE ====================
  router.post('/', requireAuth, (req: AuthedRequest, res: Response) => {
    const eff = getEffectiveSettings(req.user!.id);
    if (!eff.provider_invoicing_enabled) {
      return res.status(403).json({ error: 'تم تعليق صلاحية إصدار الفواتير لهذا الحساب من الإدارة المركزية.' });
    }

    // Must own an activity profile, store, or be admin
    const requestedProfileId = req.body?.provider_profile_id ? Number(req.body.provider_profile_id) : null;
    const ownedProfile = requestedProfileId
      ? (db.prepare(`SELECT * FROM activity_profiles WHERE id = ? AND user_id = ?`).get(requestedProfileId, req.user!.id) as
          | { id: number; display_name: string; profile_type: string; service_areas: string }
          | undefined)
      : (db.prepare(`SELECT * FROM activity_profiles WHERE user_id = ? ORDER BY id ASC LIMIT 1`).get(req.user!.id) as
          | { id: number; display_name: string; profile_type: string; service_areas: string }
          | undefined);

    const ownedStore = db
      .prepare(`SELECT id, name, address FROM stores WHERE owner_user_id = ? LIMIT 1`)
      .get(req.user!.id) as { id: number; name: string; address: string } | undefined;

    if (!ownedProfile && !ownedStore && req.user!.role !== 'admin') {
      return res.status(403).json({
        error: 'يتطلب إصدار الفواتير الإلكترونية امتلاك ملف نشاط مهني/خدمي أو متجر مرتبط بحسابك الموحد.',
      });
    }

    const {
      customer_barhamtosh_id = '',
      customer_phone = '',
      customer_name = '',
      customer_address = '',
      booking_id = null,
      order_id = null,
      service_category = ownedProfile?.profile_type || 'service',
      items,
      discount_amount = 0,
      additional_fees = 0,
      apply_tax = false,
      tax_rate,
      due_date = null,
      notes = '',
      action = 'issue',
      initial_payment,
    } = req.body || {};

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'يجب إضافة خدمة أو بند واحد على الأقل داخل الفاتورة.' });
    }

    // Match registered customer if BT-ID or phone provided
    let matchedCustomer: { id: number; name: string; barhamtosh_id: string; phone: string } | undefined;
    const btLookup = String(customer_barhamtosh_id || '').trim().toUpperCase();
    const phoneLookup = normalizePhone(String(customer_phone || ''));

    if (btLookup || phoneLookup) {
      matchedCustomer = db
        .prepare(`SELECT id, name, barhamtosh_id, phone FROM users WHERE UPPER(barhamtosh_id) = ? OR phone = ? LIMIT 1`)
        .get(btLookup || '__NONE__', phoneLookup || '__NONE__') as typeof matchedCustomer;
    }

    const finalCustomerName = String(customer_name || matchedCustomer?.name || '').trim();
    if (finalCustomerName.length < 2) {
      return res.status(400).json({ error: 'اسم العميل أو رقم BARHAMTOSH ID مطلوب.' });
    }

    // Authoritative Server Calculation of line items & totals (never trust client totals!)
    const normalizedItems: Array<{
      item_type: 'service' | 'manual';
      service_name: string;
      description: string;
      quantity: number;
      unit_price: number;
      execution_duration: string;
      line_total: number;
    }> = [];

    for (const raw of items) {
      const sName = String(raw?.service_name || '').trim();
      const qty = Number(raw?.quantity ?? 1);
      const unitPrice = Number(raw?.unit_price ?? 0);
      if (!sName || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
        return res.status(400).json({ error: 'تأكد من صحة اسم الخدمة والكمية والسعر لجميع البنود.' });
      }
      const lineTotal = round2(qty * unitPrice);
      normalizedItems.push({
        item_type: raw?.item_type === 'manual' ? 'manual' : 'service',
        service_name: sName,
        description: String(raw?.description || '').trim(),
        quantity: round2(qty),
        unit_price: round2(unitPrice),
        execution_duration: String(raw?.execution_duration || '').trim(),
        line_total: lineTotal,
      });
    }

    const subtotal = round2(normalizedItems.reduce((s, it) => s + it.line_total, 0));
    const addFees = Math.max(0, round2(Number(additional_fees || 0)));
    const discount = Math.max(0, round2(Number(discount_amount || 0)));
    if (discount > subtotal + addFees) {
      return res.status(400).json({ error: 'قيمة الخصم لا يمكن أن تتجاوز إجمالي الخدمات والرسوم الإضافية.' });
    }

    const taxableBase = Math.max(0, round2(subtotal - discount + addFees));
    // Apply tax ONLY when requested AND tax is legally enabled with registration / global setting
    const isTaxAllowed = Boolean(apply_tax) && (eff.tax_enabled || (eff.tax_registration_number.length >= 6 && Number(tax_rate ?? eff.default_tax_rate) > 0));
    const effectiveTaxRate = isTaxAllowed ? Math.max(0, Math.min(25, Number(tax_rate ?? eff.default_tax_rate ?? 0))) : 0;
    const taxAmount = round2(taxableBase * (effectiveTaxRate / 100));
    const totalAmount = round2(taxableBase + taxAmount);

    const isDraft = action === 'draft';
    const providerDisplayName = ownedProfile?.display_name || ownedStore?.name || req.user!.name;
    const providerAddress = ownedProfile?.service_areas || ownedStore?.address || 'قرية برهمتوش';

    const trx = db.transaction(() => {
      const invoiceNumber = isDraft
        ? `DRF-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`
        : allocateNextInvoiceNumber();
      const qrToken = sha256Hex(`${invoiceNumber}:${req.user!.id}:${Date.now()}:${Math.random()}`).slice(0, 24);
      const issuedAt = isDraft ? null : new Date().toISOString();

      let paidAmount = 0;
      let status: string = isDraft ? 'draft' : 'issued';

      const validInitPay =
        !isDraft &&
        initial_payment &&
        Number(initial_payment.amount) > 0 &&
        VALID_PAYMENT_METHODS.includes(initial_payment.payment_method);

      if (validInitPay) {
        const payAmt = round2(Number(initial_payment.amount));
        if (payAmt > totalAmount + 0.01) {
          throw new Error('PAYMENT_EXCEEDS_TOTAL');
        }
        paidAmount = payAmt;
        status = totalAmount - paidAmount <= 0.005 ? 'paid' : 'partially_paid';
      }

      const remainingAmount = Math.max(0, round2(totalAmount - paidAmount));

      const invId = db
        .prepare(
          `INSERT INTO invoices (
            invoice_number, qr_token, provider_user_id, provider_profile_id, provider_display_name,
            provider_barhamtosh_id, provider_phone, provider_address, provider_tax_reg_number,
            customer_user_id, customer_name, customer_phone, customer_barhamtosh_id, customer_address,
            booking_id, order_id, service_category, subtotal, discount_amount, additional_fees,
            tax_rate, tax_amount, total_amount, paid_amount, remaining_amount, status,
            due_date, issued_at, payment_methods_allowed, tax_classification, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'internal_platform', ?)`
        )
        .run(
          invoiceNumber,
          qrToken,
          req.user!.id,
          ownedProfile?.id ?? null,
          providerDisplayName,
          req.user!.barhamtosh_id,
          req.user!.phone,
          providerAddress,
          eff.tax_registration_number,
          matchedCustomer?.id ?? null,
          finalCustomerName,
          phoneLookup || matchedCustomer?.phone || String(customer_phone || ''),
          matchedCustomer?.barhamtosh_id || btLookup,
          String(customer_address || '').trim(),
          booking_id ? Number(booking_id) : null,
          order_id ? Number(order_id) : null,
          String(service_category || 'service'),
          subtotal,
          discount,
          addFees,
          effectiveTaxRate,
          taxAmount,
          totalAmount,
          paidAmount,
          remainingAmount,
          status,
          due_date ? String(due_date) : null,
          issuedAt,
          JSON.stringify(eff.payment_methods),
          String(notes || '').trim()
        ).lastInsertRowid as number;

      const insItem = db.prepare(
        `INSERT INTO invoice_items (invoice_id, item_type, service_name, description, quantity, unit_price, execution_duration, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const it of normalizedItems) {
        insItem.run(invId, it.item_type, it.service_name, it.description, it.quantity, it.unit_price, it.execution_duration, it.line_total);
      }

      if (validInitPay && paidAmount > 0) {
        const receiptNum = generateReceiptNumber();
        db.prepare(
          `INSERT INTO invoice_payments (invoice_id, receipt_number, amount, payment_method, reference_note, recorded_by_user_id)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(
          invId,
          receiptNum,
          paidAmount,
          initial_payment.payment_method,
          String(initial_payment.reference_note || 'دفعة عند الإصدار').trim(),
          req.user!.id
        );
      }

      // Initialize ETA readiness record (explicitly non-submitted internal platform document)
      db.prepare(
        `INSERT INTO invoice_tax_records (invoice_id, tax_authority, tax_reg_number, submission_status, digital_signature_status)
         VALUES (?, 'ETA_EGYPT', ?, 'not_submitted', ?)`
      ).run(invId, eff.tax_registration_number, eff.tax_registration_number ? 'token_pending_sign' : 'no_tax_reg');

      db.prepare(
        `INSERT INTO invoice_audit_logs (invoice_id, actor_user_id, action, previous_status, new_status, details)
         VALUES (?, ?, ?, NULL, ?, ?)`
      ).run(invId, req.user!.id, isDraft ? 'INVOICE_DRAFT_CREATED' : 'INVOICE_ISSUED', status, `total=${totalAmount}, paid=${paidAmount}`);

      logAudit(req.user!.id, isDraft ? 'INVOICE_DRAFT_CREATED' : 'INVOICE_ISSUED', 'invoices', invId, invoiceNumber);

      if (!isDraft && matchedCustomer) {
        const msg = `تم إصدار فاتورة إلكترونية جديدة رقم ${invoiceNumber} من ${providerDisplayName} بقيمة ${totalAmount} ج.م`;
        db.prepare(`INSERT INTO invoice_notifications (invoice_id, recipient_user_id, message) VALUES (?, ?, ?)`).run(
          invId,
          matchedCustomer.id,
          msg
        );
        db.prepare(
          `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'invoice', 'فاتورة إلكترونية جديدة', ?, 'invoices')`
        ).run(matchedCustomer.id, msg);
      }

      return db.prepare(`SELECT * FROM invoices WHERE id = ?`).get(invId);
    });

    try {
      const invoice = trx();
      res.status(201).json({ invoice });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'PAYMENT_EXCEEDS_TOTAL') {
        return res.status(400).json({ error: 'المبلغ المدفوع يتجاوز الإجمالي النهائي للفاتورة.' });
      }
      return res.status(400).json({ error: 'تعذر حفظ أو إصدار الفاتورة، تحقق من البيانات.' });
    }
  });

  // ==================== ISSUE A DRAFT INVOICE ====================
  router.post('/:id/issue', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const inv = db.prepare(`SELECT * FROM invoices WHERE id = ?`).get(id) as
      | { id: number; provider_user_id: number; status: string; customer_user_id: number | null; provider_display_name: string; total_amount: number }
      | undefined;

    if (!inv) return res.status(404).json({ error: 'الفاتورة غير موجودة.' });
    if (inv.provider_user_id !== req.user!.id && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'غير مصرح بإصدار هذه الفاتورة.' });
    }
    if (inv.status !== 'draft') {
      return res.status(400).json({ error: 'تم إصدار هذه الفاتورة بالفعل.' });
    }

    const trx = db.transaction(() => {
      const officialNumber = allocateNextInvoiceNumber();
      const qrToken = sha256Hex(`${officialNumber}:${inv.provider_user_id}:${Date.now()}`).slice(0, 24);
      const issuedAt = new Date().toISOString();
      db.prepare(
        `UPDATE invoices SET invoice_number = ?, qr_token = ?, status = 'issued', issued_at = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(officialNumber, qrToken, issuedAt, id);

      db.prepare(
        `INSERT INTO invoice_audit_logs (invoice_id, actor_user_id, action, previous_status, new_status, details)
         VALUES (?, ?, 'INVOICE_ISSUED_FROM_DRAFT', 'draft', 'issued', ?)`
      ).run(id, req.user!.id, officialNumber);

      if (inv.customer_user_id) {
        const msg = `تم إصدار فاتورة إلكترونية رقم ${officialNumber} من ${inv.provider_display_name} بقيمة ${inv.total_amount} ج.م`;
        db.prepare(`INSERT INTO invoice_notifications (invoice_id, recipient_user_id, message) VALUES (?, ?, ?)`).run(
          id,
          inv.customer_user_id,
          msg
        );
        db.prepare(
          `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'invoice', 'فاتورة إلكترونية جديدة', ?, 'invoices')`
        ).run(inv.customer_user_id, msg);
      }
      return db.prepare(`SELECT * FROM invoices WHERE id = ?`).get(id);
    });

    const updated = trx();
    res.json({ invoice: updated });
  });

  // ==================== IMMUTABILITY GUARD (BLOCK DIRECT EDIT / HARD DELETE) ====================
  router.delete('/:id', requireAuth, (_req: AuthedRequest, res: Response) => {
    return res.status(403).json({
      error: 'لا يُسمح بحذف الفواتير المصدرة نهائيًا من السجلات؛ يمكن فقط إلغاؤها أو تعديلها عبر إشعار تصحيح موثق.',
    });
  });

  router.patch('/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const inv = db.prepare(`SELECT status FROM invoices WHERE id = ?`).get(id) as { status: string } | undefined;
    if (!inv) return res.status(404).json({ error: 'الفاتورة غير موجودة.' });
    if (inv.status !== 'draft') {
      return res.status(403).json({
        error: 'الفواتير المصدرة محمية ضد التعديل المباشر؛ استخدم نظام الإشعارات والتصحيحات أو التحصيل الموثق.',
      });
    }
    return res.status(400).json({ error: 'استخدم مسار الإصدار لتثبيت المسودة.' });
  });

  // ==================== INVOICE FULL DETAILS (STRICT ACCESS CHECK) ====================
  router.get('/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    refreshOverdueStatuses();
    const id = Number(req.params.id);
    const inv = db.prepare(`SELECT * FROM invoices WHERE id = ?`).get(id) as
      | (Record<string, unknown> & {
          id: number;
          provider_user_id: number;
          customer_user_id: number | null;
          customer_barhamtosh_id: string;
          status: string;
        })
      | undefined;

    if (!inv) return res.status(404).json({ error: 'الفاتورة غير موجودة.' });

    const isProvider = inv.provider_user_id === req.user!.id;
    const isCustomer =
      inv.customer_user_id === req.user!.id ||
      (Boolean(inv.customer_barhamtosh_id) && inv.customer_barhamtosh_id.toUpperCase() === req.user!.barhamtosh_id.toUpperCase());
    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'health_director';

    if (!isProvider && !isCustomer && !isAdmin) {
      return res.status(403).json({ error: 'غير مصرح لك بالاطلاع على تفاصيل هذه الفاتورة.' });
    }
    if (inv.status === 'draft' && !isProvider && !isAdmin) {
      return res.status(403).json({ error: 'هذه الفاتورة لا تزال مسودة ولم تُصدر للعميل بعد.' });
    }

    if (isCustomer) {
      db.prepare(`UPDATE invoice_notifications SET is_read = 1 WHERE invoice_id = ? AND recipient_user_id = ?`).run(
        id,
        req.user!.id
      );
    }

    const items = db.prepare(`SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id ASC`).all(id);
    const payments = db
      .prepare(
        `SELECT p.*, u.name as recorded_by_name
         FROM invoice_payments p LEFT JOIN users u ON p.recorded_by_user_id = u.id
         WHERE p.invoice_id = ? ORDER BY p.id ASC`
      )
      .all(id);
    const corrections = db
      .prepare(
        `SELECT c.*, u.name as created_by_name
         FROM invoice_corrections c LEFT JOIN users u ON c.created_by_user_id = u.id
         WHERE c.invoice_id = ? ORDER BY c.id DESC`
      )
      .all(id);
    const taxRecord = db.prepare(`SELECT * FROM invoice_tax_records WHERE invoice_id = ?`).get(id);
    const auditLogs = db
      .prepare(
        `SELECT a.*, u.name as actor_name
         FROM invoice_audit_logs a LEFT JOIN users u ON a.actor_user_id = u.id
         WHERE a.invoice_id = ? ORDER BY a.id DESC`
      )
      .all(id);

    const eff = getEffectiveSettings(inv.provider_user_id);

    res.json({
      invoice: inv,
      items,
      payments,
      corrections,
      taxRecord,
      auditLogs,
      templateTheme: eff.template_theme,
      termsText: eff.terms_text,
    });
  });

  // ==================== RECORD PAYMENT (FULL / PARTIAL / MULTI-PAYMENT) ====================
  router.post('/:id/payments', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const inv = db.prepare(`SELECT * FROM invoices WHERE id = ?`).get(id) as
      | {
          id: number;
          invoice_number: string;
          provider_user_id: number;
          customer_user_id: number | null;
          total_amount: number;
          paid_amount: number;
          remaining_amount: number;
          status: string;
        }
      | undefined;

    if (!inv) return res.status(404).json({ error: 'الفاتورة غير موجودة.' });
    if (inv.provider_user_id !== req.user!.id && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'تسجيل الدفعات المحصلة متاح لمقدم الخدمة المُصدر أو الإدارة فقط.' });
    }
    if (inv.status === 'draft' || inv.status === 'cancelled') {
      return res.status(400).json({ error: 'لا يمكن تسجيل دفعات على فاتورة مسودة أو ملغاة.' });
    }

    const amount = round2(Number(req.body?.amount));
    const paymentMethod = String(req.body?.payment_method || 'cash');
    const referenceNote = String(req.body?.reference_note || '').trim();

    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: 'قيمة الدفعة يجب أن تكون أكبر من صفر.' });
    }
    if (!VALID_PAYMENT_METHODS.includes(paymentMethod as typeof VALID_PAYMENT_METHODS[number])) {
      return res.status(400).json({ error: 'طريقة الدفع غير مدعومة.' });
    }
    if (amount > inv.remaining_amount + 0.01) {
      return res.status(400).json({ error: `قيمة الدفعة تتجاوز المبلغ المتبقي (${inv.remaining_amount} ج.م).` });
    }

    const trx = db.transaction(() => {
      const receiptNumber = generateReceiptNumber();
      db.prepare(
        `INSERT INTO invoice_payments (invoice_id, receipt_number, amount, payment_method, reference_note, recorded_by_user_id)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(id, receiptNumber, amount, paymentMethod, referenceNote, req.user!.id);

      const sumRow = db
        .prepare(`SELECT COALESCE(SUM(amount), 0) as totalPaid FROM invoice_payments WHERE invoice_id = ?`)
        .get(id) as { totalPaid: number };
      const newPaid = round2(sumRow.totalPaid);
      const newRemaining = Math.max(0, round2(inv.total_amount - newPaid));
      const newStatus = newRemaining <= 0.005 ? 'paid' : 'partially_paid';

      db.prepare(
        `UPDATE invoices SET paid_amount = ?, remaining_amount = ?, status = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(newPaid, newRemaining, newStatus, id);

      db.prepare(
        `INSERT INTO invoice_audit_logs (invoice_id, actor_user_id, action, previous_status, new_status, details)
         VALUES (?, ?, 'PAYMENT_RECORDED', ?, ?, ?)`
      ).run(id, req.user!.id, inv.status, newStatus, `receipt=${receiptNumber}, amount=${amount}, method=${paymentMethod}`);

      logAudit(req.user!.id, 'INVOICE_PAYMENT_RECORDED', 'invoices', id, `${receiptNumber} (${amount} EGP)`);

      if (inv.customer_user_id) {
        const msg =
          newStatus === 'paid'
            ? `تم سداد كامل الفاتورة رقم ${inv.invoice_number} بموجب إيصال ${receiptNumber}`
            : `تم تسجيل دفعة بقيمة ${amount} ج.م للفاتورة ${inv.invoice_number} (المتبقي ${newRemaining} ج.م)`;
        db.prepare(`INSERT INTO invoice_notifications (invoice_id, recipient_user_id, message) VALUES (?, ?, ?)`).run(
          id,
          inv.customer_user_id,
          msg
        );
        db.prepare(
          `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'invoice_payment', 'إيصال سداد فاتورة', ?, 'invoices')`
        ).run(inv.customer_user_id, msg);
      }

      return {
        receipt_number: receiptNumber,
        invoice: db.prepare(`SELECT * FROM invoices WHERE id = ?`).get(id),
      };
    });

    const result = trx();
    res.status(201).json(result);
  });

  // ==================== DOCUMENTED CORRECTIONS / CREDIT-DEBIT NOTES / CANCELLATION ====================
  router.post('/:id/corrections', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const inv = db.prepare(`SELECT * FROM invoices WHERE id = ?`).get(id) as
      | {
          id: number;
          invoice_number: string;
          provider_user_id: number;
          customer_user_id: number | null;
          total_amount: number;
          paid_amount: number;
          remaining_amount: number;
          status: string;
        }
      | undefined;

    if (!inv) return res.status(404).json({ error: 'الفاتورة غير موجودة.' });
    if (inv.provider_user_id !== req.user!.id && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'غير مصرح بإنشاء إشعار تصحيح لهذه الفاتورة.' });
    }
    if (inv.status === 'draft') {
      return res.status(400).json({ error: 'الفاتورة لا تزال مسودة.' });
    }
    if (inv.status === 'cancelled') {
      return res.status(400).json({ error: 'الفاتورة ملغاة مسبقًا.' });
    }

    const { correction_type, reason, amount_delta = 0 } = req.body || {};
    const validTypes = ['credit_note', 'debit_note', 'cancellation', 'amount_adjustment'];
    if (!validTypes.includes(correction_type)) {
      return res.status(400).json({ error: 'نوع الإشعار التصحيحي غير صالح.' });
    }
    const cleanReason = String(reason || '').trim();
    if (cleanReason.length < 3) {
      return res.status(400).json({ error: 'يجب ذكر سبب واضح للإلغاء أو التصحيح.' });
    }

    const delta = round2(Number(amount_delta || 0));

    const trx = db.transaction(() => {
      const code = `COR-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
      let newStatus = inv.status;
      let newTotal = inv.total_amount;
      let newRemaining = inv.remaining_amount;

      if (correction_type === 'cancellation') {
        newStatus = 'cancelled';
        newRemaining = 0;
      } else if (correction_type === 'credit_note' || (correction_type === 'amount_adjustment' && delta < 0)) {
        const creditVal = Math.abs(delta);
        if (creditVal <= 0 || creditVal > inv.remaining_amount + 0.01) {
          throw new Error('INVALID_CREDIT_DELTA');
        }
        newTotal = round2(inv.total_amount - creditVal);
        newRemaining = Math.max(0, round2(inv.remaining_amount - creditVal));
        if (newRemaining <= 0.005 && inv.paid_amount > 0) newStatus = 'paid';
      } else if (correction_type === 'debit_note' || (correction_type === 'amount_adjustment' && delta > 0)) {
        const debitVal = Math.abs(delta);
        if (debitVal <= 0) throw new Error('INVALID_DEBIT_DELTA');
        newTotal = round2(inv.total_amount + debitVal);
        newRemaining = round2(inv.remaining_amount + debitVal);
        if (inv.status === 'paid') newStatus = 'partially_paid';
      }

      db.prepare(
        `INSERT INTO invoice_corrections (invoice_id, correction_code, correction_type, reason, amount_delta, created_by_user_id, approved_by_admin_id, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'recorded')`
      ).run(
        id,
        code,
        correction_type,
        cleanReason,
        correction_type === 'cancellation' ? -inv.remaining_amount : delta,
        req.user!.id,
        req.user!.role === 'admin' ? req.user!.id : null
      );

      db.prepare(
        `UPDATE invoices SET total_amount = ?, remaining_amount = ?, status = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(newTotal, newRemaining, newStatus, id);

      db.prepare(
        `INSERT INTO invoice_audit_logs (invoice_id, actor_user_id, action, previous_status, new_status, details)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(id, req.user!.id, `INVOICE_${String(correction_type).toUpperCase()}`, inv.status, newStatus, `${code}: ${cleanReason}`);

      logAudit(req.user!.id, 'INVOICE_CORRECTION_RECORDED', 'invoices', id, `${code} (${correction_type})`);

      if (inv.customer_user_id) {
        const msg =
          correction_type === 'cancellation'
            ? `تم إلغاء الفاتورة ${inv.invoice_number} بموجب إشعار موثق (${code}) — السبب: ${cleanReason}`
            : `تم إصدار إشعار تصحيح (${code}) على الفاتورة ${inv.invoice_number}: ${cleanReason}`;
        db.prepare(`INSERT INTO invoice_notifications (invoice_id, recipient_user_id, message) VALUES (?, ?, ?)`).run(
          id,
          inv.customer_user_id,
          msg
        );
        db.prepare(
          `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'invoice', 'تحديث / تصحيح على الفاتورة', ?, 'invoices')`
        ).run(inv.customer_user_id, msg);
      }

      return {
        correction_code: code,
        invoice: db.prepare(`SELECT * FROM invoices WHERE id = ?`).get(id),
      };
    });

    try {
      const result = trx();
      res.status(201).json(result);
    } catch (err: unknown) {
      const m = err instanceof Error ? err.message : '';
      if (m === 'INVALID_CREDIT_DELTA') {
        return res.status(400).json({ error: 'قيمة الإشعار الدائن يجب أن تكون موجبة ولا تتجاوز الرصيد المتبقي.' });
      }
      if (m === 'INVALID_DEBIT_DELTA') {
        return res.status(400).json({ error: 'قيمة الإشعار المدين يجب أن تكون أكبر من صفر.' });
      }
      return res.status(400).json({ error: 'تعذر تسجيل الإشعار التصحيحي.' });
    }
  });

  // ==================== CUSTOMER DISPUTE ON INVOICE ====================
  router.post('/:id/dispute', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const inv = db.prepare(`SELECT * FROM invoices WHERE id = ?`).get(id) as
      | { id: number; invoice_number: string; provider_user_id: number; customer_user_id: number | null; customer_barhamtosh_id: string }
      | undefined;
    if (!inv) return res.status(404).json({ error: 'الفاتورة غير موجودة.' });

    const isCustomer =
      inv.customer_user_id === req.user!.id ||
      (Boolean(inv.customer_barhamtosh_id) && inv.customer_barhamtosh_id.toUpperCase() === req.user!.barhamtosh_id.toUpperCase());
    if (!isCustomer) return res.status(403).json({ error: 'العميل المستلم للفاتورة فقط يمكنه فتح اعتراض عليها.' });

    const summary = String(req.body?.summary || '').trim();
    if (summary.length < 4) return res.status(400).json({ error: 'يرجى كتابة سبب الاعتراض بوضوح.' });

    const code = `DSP-${Date.now().toString().slice(-5)}`;
    db.prepare(
      `INSERT INTO disputes (dispute_code, opener_user_id, dispute_type, reference_code, summary, evidence_note)
       VALUES (?, ?, 'invoice', ?, ?, 'مرفق بسجل الفاتورة الإلكترونية')`
    ).run(code, req.user!.id, inv.invoice_number, summary);

    db.prepare(
      `INSERT INTO invoice_audit_logs (invoice_id, actor_user_id, action, details) VALUES (?, ?, 'INVOICE_DISPUTED_BY_CUSTOMER', ?)`
    ).run(id, req.user!.id, `${code}: ${summary}`);

    db.prepare(
      `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'dispute', 'اعتراض عميل على فاتورة', ?, 'invoices')`
    ).run(inv.provider_user_id, `فتح العميل اعتراضًا رقم ${code} على الفاتورة ${inv.invoice_number}`);

    res.status(201).json({ dispute_code: code });
  });

  // ==================== EGYPTIAN TAX AUTHORITY (ETA) PREPARATION & METADATA READINESS ====================
  router.post('/:id/eta-prepare', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const inv = db.prepare(`SELECT * FROM invoices WHERE id = ?`).get(id) as
      | (Record<string, unknown> & { id: number; provider_user_id: number; invoice_number: string; tax_classification: string; status: string })
      | undefined;

    if (!inv) return res.status(404).json({ error: 'الفاتورة غير موجودة.' });
    if (inv.provider_user_id !== req.user!.id && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'غير مصرح.' });
    }
    if (inv.status === 'draft') {
      return res.status(400).json({ error: 'يجب إصدار الفاتورة أولاً قبل تجهيز ملف التكامل الضريبي ETA.' });
    }

    const items = db.prepare(`SELECT * FROM invoice_items WHERE invoice_id = ?`).all(id) as Array<Record<string, unknown>>;
    const eff = getEffectiveSettings(inv.provider_user_id);
    const taxReg = String(inv.provider_tax_reg_number || eff.tax_registration_number || '').trim();

    // Build standardized ETA v1.0 schema structure without faking live authority submission!
    const etaPayload = {
      documentType: 'I',
      documentTypeVersion: '1.0',
      internalID: inv.invoice_number,
      dateTimeIssued: inv.issued_at || inv.created_at,
      taxpayerActivityCode: '9609',
      issuer: {
        type: 'B',
        id: taxReg || 'PENDING_TAX_REGISTRATION',
        name: inv.provider_display_name,
        address: { country: 'EG', governate: 'الدقهلية', regionCity: 'السنبلاوين - برهمتوش', street: inv.provider_address },
      },
      receiver: {
        type: 'P',
        id: inv.customer_barhamtosh_id || '',
        name: inv.customer_name,
      },
      invoiceLines: items.map((it) => ({
        description: it.service_name,
        itemType: 'GS1',
        unitType: 'EA',
        quantity: it.quantity,
        unitValue: { currencySold: 'EGP', amountEGP: it.unit_price },
        salesTotal: it.line_total,
      })),
      totalSalesAmount: inv.subtotal,
      totalDiscountAmount: inv.discount_amount,
      netAmount: round2(Number(inv.subtotal) - Number(inv.discount_amount) + Number(inv.additional_fees)),
      totalAmount: inv.total_amount,
      environment: eff.eta_environment,
    };

    const hasTaxReg = taxReg.length >= 6;
    const submissionStatus = 'not_submitted';
    const sigStatus = hasTaxReg ? 'ready_for_usb_token_signature' : 'missing_tax_registration';

    db.prepare(
      `UPDATE invoice_tax_records
       SET tax_reg_number = ?, submission_status = ?, digital_signature_status = ?, request_payload_json = ?, response_payload_json = ?
       WHERE invoice_id = ?`
    ).run(
      taxReg,
      submissionStatus,
      sigStatus,
      JSON.stringify(etaPayload),
      JSON.stringify({
        note: hasTaxReg
          ? 'حزمة ETA جاهزة للتوقيع الإلكتروني عبر التوكن والربط الرسمي ببيئة مصلحة الضرائب عند تفعيل بيانات الاعتماد.'
          : 'مطلوب إدخال الرقم الضريبي الساري لمقدم الخدمة وتفعيل التوقيع الإلكتروني قبل الإرسال لمصلحة الضرائب.',
      }),
      id
    );

    db.prepare(
      `INSERT INTO invoice_audit_logs (invoice_id, actor_user_id, action, details) VALUES (?, ?, 'ETA_PAYLOAD_PREPARED', ?)`
    ).run(id, req.user!.id, `taxReg=${taxReg || 'missing'}, sigStatus=${sigStatus}`);

    res.json({
      taxRecord: db.prepare(`SELECT * FROM invoice_tax_records WHERE invoice_id = ?`).get(id),
      isTaxCertified: false,
      message: hasTaxReg
        ? 'تم تجهيز حزمة الفاتورة الإلكترونية وفق مواصفات ETA بنجاح (فاتورة داخلية جاهزة للتوقيع والإرسال عند ربط التوكن الضريبي).'
        : 'تم إنشاء المسودة الهيكلية لـ ETA — يلزم إدخال الرقم الضريبي الساري أولاً ولا تُعد الفاتورة مستندًا ضريبيًا معتمدًا قبل الإرسال والقبول الرسمي.',
    });
  });

  return router;
}
