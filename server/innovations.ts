import express, { RequestHandler } from 'express';
import { db, logAudit } from './db.ts';
import { sanitizePublicUrl, sha256Hex } from './security.ts';
import { broadcastEvent } from './ws.ts';
import type { AuthedRequest } from './routes.ts';

interface MiddlewareSet {
  requireAuth: RequestHandler;
  requireAdmin: RequestHandler;
}

function safeParseArray(jsonStr: unknown): string[] {
  if (Array.isArray(jsonStr)) return jsonStr.map(String);
  if (typeof jsonStr !== 'string') return [];
  try {
    const parsed = JSON.parse(jsonStr);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function safeParseJson<T>(jsonStr: unknown, fallback: T): T {
  if (typeof jsonStr !== 'string') return fallback;
  try {
    return JSON.parse(jsonStr) as T;
  } catch {
    return fallback;
  }
}

function isProjectParticipant(innovationId: number, userId: number | undefined, role: string | undefined) {
  if (!userId) return { isOwner: false, isMember: false, isInvitedEngineer: false, isAdmin: false, hasAccess: false };
  const isAdmin = role === 'admin';
  const inn = db.prepare(`SELECT innovator_user_id FROM innovations WHERE id = ?`).get(innovationId) as
    | { innovator_user_id: number }
    | undefined;
  const isOwner = Boolean(inn && inn.innovator_user_id === userId);
  const member = db
    .prepare(`SELECT id FROM innovation_team_members WHERE innovation_id = ? AND user_id = ?`)
    .get(innovationId, userId);
  const isMember = Boolean(member);
  const reqRow = db
    .prepare(`SELECT id FROM innovation_requests WHERE innovation_id = ? AND engineer_user_id = ?`)
    .get(innovationId, userId);
  const isInvitedEngineer = Boolean(reqRow);
  return {
    isOwner,
    isMember,
    isInvitedEngineer,
    isAdmin,
    hasAccess: isOwner || isMember || isInvitedEngineer || isAdmin,
  };
}

function queryMatchedEngineers(requiredSpecs: string[], specialtyFilter?: string, remoteOnly?: boolean, q?: string) {
  const rows = db
    .prepare(
      `SELECT ap.id as profile_id, ap.user_id, ap.display_name, ap.specialty, ap.bio, ap.service_areas,
              ap.hours, ap.indicative_price, ap.verification_level, ap.license_number, ap.rating_avg, ap.rating_count,
              u.name as owner_name, u.barhamtosh_id,
              epm.specialties_json, epm.verified_qualifications, epm.experience_years,
              epm.past_experience, epm.portfolio_json, epm.services_offered, epm.remote_available
       FROM activity_profiles ap
       JOIN users u ON ap.user_id = u.id
       LEFT JOIN engineer_profiles_meta epm ON epm.profile_id = ap.id
       WHERE ap.profile_type = 'engineer'
       ORDER BY ap.rating_avg DESC, ap.rating_count DESC, ap.id ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const needle = (q || '').trim().toLowerCase();
  const reqSet = new Set(requiredSpecs.map((s) => s.trim()));

  return rows
    .map((r) => {
      const specs = safeParseArray(r.specialties_json);
      if (specs.length === 0 && typeof r.specialty === 'string' && r.specialty) {
        specs.push(r.specialty);
      }
      const matchedSpecs = specs.filter((s) => reqSet.has(s));
      const portfolio = safeParseJson<Array<{ title: string; year: string; outcome: string }>>(r.portfolio_json, []);
      return {
        profile_id: Number(r.profile_id),
        user_id: Number(r.user_id),
        display_name: String(r.display_name),
        owner_name: String(r.owner_name),
        barhamtosh_id: String(r.barhamtosh_id),
        specialty: String(r.specialty),
        specialties: specs,
        matched_specialties: matchedSpecs,
        match_score: reqSet.size > 0 ? Math.round((matchedSpecs.length / reqSet.size) * 100) : 0,
        bio: String(r.bio || ''),
        service_areas: String(r.service_areas || ''),
        hours: String(r.hours || ''),
        indicative_price: String(r.indicative_price || ''),
        verification_level: String(r.verification_level || 'profile_complete'),
        license_number: r.license_number ? String(r.license_number) : null,
        verified_qualifications: String(r.verified_qualifications || (r.license_number ? `ترخيص هندسي رقم ${r.license_number}` : '')),
        experience_years: Number(r.experience_years ?? 3),
        past_experience: String(r.past_experience || r.bio || ''),
        portfolio,
        services_offered: String(r.services_offered || r.specialty || ''),
        remote_available: Number(r.remote_available ?? 1) === 1,
        rating_avg: Number(r.rating_avg ?? 5),
        rating_count: Number(r.rating_count ?? 0),
      };
    })
    .filter((eng) => {
      if (specialtyFilter && specialtyFilter !== 'all') {
        const hasSpec = eng.specialties.some((s) => s === specialtyFilter || s.includes(specialtyFilter)) || eng.specialty.includes(specialtyFilter);
        if (!hasSpec) return false;
      }
      if (remoteOnly && !eng.remote_available) return false;
      if (needle) {
        const hay = `${eng.display_name} ${eng.owner_name} ${eng.specialty} ${eng.specialties.join(' ')} ${eng.services_offered} ${eng.service_areas}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    })
    .sort((a, b) => b.match_score - a.match_score || b.rating_avg - a.rating_avg);
}

export function createInnovationsRouter({ requireAuth, requireAdmin }: MiddlewareSet) {
  const router = express.Router();

  // 1. Engineering Specialties (11 disciplines + Admin CRUD)
  router.get('/specialties', (req: AuthedRequest, res) => {
    const showAll = req.query.all === '1' && req.user?.role === 'admin';
    const rows = showAll
      ? db.prepare(`SELECT * FROM engineering_specialties ORDER BY sort_order ASC, id ASC`).all()
      : db.prepare(`SELECT * FROM engineering_specialties WHERE is_active = 1 ORDER BY sort_order ASC, id ASC`).all();
    res.json({ specialties: rows });
  });

  router.post('/specialties', requireAdmin, (req: AuthedRequest, res) => {
    const nameAr = String(req.body?.name_ar || '').trim();
    const nameEn = String(req.body?.name_en || '').trim();
    const description = String(req.body?.description || '').trim();
    if (nameAr.length < 3) {
      return res.status(400).json({ error: 'اسم التخصص الهندسي مطلوب (3 أحرف على الأقل).' });
    }
    const existing = db.prepare(`SELECT id FROM engineering_specialties WHERE name_ar = ?`).get(nameAr);
    if (existing) {
      return res.status(409).json({ error: 'هذا التخصص الهندسي مسجل بالفعل.' });
    }
    const maxOrder = (db.prepare(`SELECT COALESCE(MAX(sort_order), 0) as m FROM engineering_specialties`).get() as { m: number }).m;
    const id = db
      .prepare(
        `INSERT INTO engineering_specialties (name_ar, name_en, description, is_active, sort_order) VALUES (?, ?, ?, 1, ?)`
      )
      .run(nameAr, nameEn, description, maxOrder + 1).lastInsertRowid;
    logAudit(req.user!.id, 'ENGINEERING_SPECIALTY_ADDED', 'engineering_specialties', id, nameAr);
    res.status(201).json({ id, specialty: db.prepare(`SELECT * FROM engineering_specialties WHERE id = ?`).get(id) });
  });

  router.patch('/specialties/:id', requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare(`SELECT * FROM engineering_specialties WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!existing) return res.status(404).json({ error: 'التخصص غير موجود.' });

    const nameAr = req.body?.name_ar !== undefined ? String(req.body.name_ar).trim() : String(existing.name_ar);
    const nameEn = req.body?.name_en !== undefined ? String(req.body.name_en).trim() : String(existing.name_en);
    const description = req.body?.description !== undefined ? String(req.body.description).trim() : String(existing.description);
    const isActive = req.body?.is_active !== undefined ? (req.body.is_active ? 1 : 0) : Number(existing.is_active);

    db.prepare(`UPDATE engineering_specialties SET name_ar = ?, name_en = ?, description = ?, is_active = ? WHERE id = ?`).run(
      nameAr,
      nameEn,
      description,
      isActive,
      id
    );
    logAudit(req.user!.id, 'ENGINEERING_SPECIALTY_UPDATED', 'engineering_specialties', id, nameAr);
    res.json({ specialty: db.prepare(`SELECT * FROM engineering_specialties WHERE id = ?`).get(id) });
  });

  // 2. Engineers & Experts Directory + Smart Matching
  router.get('/engineers', (req, res) => {
    const specialty = req.query.specialty ? String(req.query.specialty) : undefined;
    const remoteOnly = req.query.remote === '1';
    const q = req.query.q ? String(req.query.q) : undefined;
    let requiredSpecs = req.query.specialties ? String(req.query.specialties).split(',').map((s) => s.trim()).filter(Boolean) : [];
    const innId = Number(req.query.innovation_id || 0);
    if (innId > 0) {
      const inn = db.prepare(`SELECT required_specialties_json FROM innovations WHERE id = ?`).get(innId) as
        | { required_specialties_json: string }
        | undefined;
      if (inn) requiredSpecs = safeParseArray(inn.required_specialties_json);
    }
    const engineers = queryMatchedEngineers(requiredSpecs, specialty, remoteOnly, q);
    res.json({ engineers });
  });

  router.put('/engineers/profile', requireAuth, (req: AuthedRequest, res) => {
    const prof = db
      .prepare(`SELECT id FROM activity_profiles WHERE user_id = ? AND profile_type = 'engineer' LIMIT 1`)
      .get(req.user!.id) as { id: number } | undefined;
    if (!prof) {
      return res.status(403).json({ error: 'يتطلب هذا التحديث وجود ملف نشاط هندسي مرتبط بحسابك الموحد.' });
    }
    const specialties = safeParseArray(req.body?.specialties);
    const verifiedQualifications = String(req.body?.verified_qualifications || '').trim();
    const experienceYears = Math.max(0, Number(req.body?.experience_years || 1));
    const pastExperience = String(req.body?.past_experience || '').trim();
    const portfolio = Array.isArray(req.body?.portfolio) ? req.body.portfolio : [];
    const servicesOffered = String(req.body?.services_offered || '').trim();
    const remoteAvailable = req.body?.remote_available !== false ? 1 : 0;

    db.prepare(
      `INSERT INTO engineer_profiles_meta (
        profile_id, specialties_json, verified_qualifications, experience_years, past_experience, portfolio_json, services_offered, remote_available, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(profile_id) DO UPDATE SET
        specialties_json = excluded.specialties_json,
        verified_qualifications = excluded.verified_qualifications,
        experience_years = excluded.experience_years,
        past_experience = excluded.past_experience,
        portfolio_json = excluded.portfolio_json,
        services_offered = excluded.services_offered,
        remote_available = excluded.remote_available,
        updated_at = datetime('now')`
    ).run(
      prof.id,
      JSON.stringify(specialties),
      verifiedQualifications,
      experienceYears,
      pastExperience,
      JSON.stringify(portfolio),
      servicesOffered,
      remoteAvailable
    );
    logAudit(req.user!.id, 'ENGINEER_META_UPDATED', 'activity_profiles', prof.id);
    res.json({ ok: true });
  });

  // 3. Incoming requests for logged-in Engineer
  router.get('/my-engineer-requests', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT ir.*, i.title as innovation_title, i.field as innovation_field, i.stage as innovation_stage,
                i.summary as innovation_summary, i.privacy_level, u.name as requester_name, u.barhamtosh_id as requester_bt_id
         FROM innovation_requests ir
         JOIN innovations i ON ir.innovation_id = i.id
         JOIN users u ON ir.requester_user_id = u.id
         WHERE ir.engineer_user_id = ?
         ORDER BY ir.id DESC`
      )
      .all(req.user!.id);
    res.json({ requests: rows });
  });

  // 4. Innovations List & Create & Update
  router.get('/', (req: AuthedRequest, res) => {
    const uid = req.user?.id ?? -1;
    const role = req.user?.role ?? 'citizen';
    const stage = req.query.stage ? String(req.query.stage) : '';
    const mine = req.query.mine === '1';

    let rows = db
      .prepare(
        `SELECT i.*, u.name as innovator_name, u.barhamtosh_id as innovator_bt_id,
                (SELECT COUNT(*) FROM innovation_team_members tm WHERE tm.innovation_id = i.id) as team_count,
                (SELECT COUNT(*) FROM innovation_requests ir WHERE ir.innovation_id = i.id AND ir.status = 'pending') as pending_requests_count
         FROM innovations i
         JOIN users u ON i.innovator_user_id = u.id
         WHERE i.privacy_level = 'public'
            OR i.innovator_user_id = ?
            OR ? = 'admin'
            OR EXISTS (SELECT 1 FROM innovation_team_members tm WHERE tm.innovation_id = i.id AND tm.user_id = ?)
            OR EXISTS (SELECT 1 FROM innovation_requests ir WHERE ir.innovation_id = i.id AND ir.engineer_user_id = ?)
         ORDER BY i.id DESC`
      )
      .all(uid, role, uid, uid) as Array<Record<string, unknown>>;

    if (stage && stage !== 'all') {
      rows = rows.filter((r) => r.stage === stage);
    }
    if (mine && req.user) {
      rows = rows.filter((r) => Number(r.innovator_user_id) === req.user!.id);
    }

    const enriched = rows.map((r) => ({
      ...r,
      required_specialties: safeParseArray(r.required_specialties_json),
    }));
    res.json({ innovations: enriched });
  });

  router.post('/', requireAuth, (req: AuthedRequest, res) => {
    const {
      title,
      field,
      stage = 'idea',
      summary,
      support_needed = '',
      privacy_level = 'public',
      funding_requested = 0,
      required_specialties = [],
      prototype_notes = '',
      funding_needs_details = '',
      manufacturing_needs_details = '',
      nda_required = true,
    } = req.body || {};

    if (!title || !summary) {
      return res.status(400).json({ error: 'عنوان الفكرة والملخص مطلوبان.' });
    }

    const specsArr = safeParseArray(required_specialties);
    const ipHash = sha256Hex(`${req.user!.id}:${title}:${Date.now()}`);
    const id = db
      .prepare(
        `INSERT INTO innovations (
          innovator_user_id, title, field, stage, summary, support_needed, ip_hash,
          privacy_level, funding_requested, required_specialties_json, prototype_notes,
          funding_needs_details, manufacturing_needs_details, nda_required, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
      )
      .run(
        req.user!.id,
        String(title).trim(),
        String(field || 'ابتكار عام').trim(),
        String(stage),
        String(summary).trim(),
        String(support_needed || '').trim(),
        ipHash,
        privacy_level === 'private' ? 'private' : 'public',
        Number(funding_requested || 0),
        JSON.stringify(specsArr),
        String(prototype_notes || '').trim(),
        String(funding_needs_details || '').trim(),
        String(manufacturing_needs_details || '').trim(),
        nda_required === false ? 0 : 1
      ).lastInsertRowid as number;

    db.prepare(
      `INSERT INTO innovation_activity_log (innovation_id, actor_user_id, action, details) VALUES (?, ?, 'IDEA_REGISTERED', ?)`
    ).run(id, req.user!.id, `تسجيل الفكرة وتوثيق بصمة الملكية الفكرية (${ipHash.slice(0, 12)})`);
    logAudit(req.user!.id, 'INNOVATION_CREATED', 'innovations', id, String(title));

    const matchedEngineers = queryMatchedEngineers(specsArr);
    res.status(201).json({ id, ip_hash: ipHash, matchedEngineers });
  });

  router.patch('/:id', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const inn = db.prepare(`SELECT * FROM innovations WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
    if (!inn) return res.status(404).json({ error: 'المشروع غير موجود.' });
    if (Number(inn.innovator_user_id) !== req.user!.id && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'تعديل بيانات الفكرة مقصور على صاحبها أو الإدارة.' });
    }

    const nextStage = req.body?.stage !== undefined ? String(req.body.stage) : String(inn.stage);
    const nextProto = req.body?.prototype_notes !== undefined ? String(req.body.prototype_notes) : String(inn.prototype_notes || '');
    const nextFunding = req.body?.funding_needs_details !== undefined ? String(req.body.funding_needs_details) : String(inn.funding_needs_details || '');
    const nextMfg = req.body?.manufacturing_needs_details !== undefined ? String(req.body.manufacturing_needs_details) : String(inn.manufacturing_needs_details || '');
    const nextSpecs = req.body?.required_specialties !== undefined ? JSON.stringify(safeParseArray(req.body.required_specialties)) : String(inn.required_specialties_json || '[]');
    const nextFundingAmt = req.body?.funding_requested !== undefined ? Number(req.body.funding_requested) : Number(inn.funding_requested || 0);

    db.prepare(
      `UPDATE innovations
       SET stage = ?, prototype_notes = ?, funding_needs_details = ?, manufacturing_needs_details = ?,
           required_specialties_json = ?, funding_requested = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextStage, nextProto, nextFunding, nextMfg, nextSpecs, nextFundingAmt, id);

    db.prepare(
      `INSERT INTO innovation_activity_log (innovation_id, actor_user_id, action, details) VALUES (?, ?, 'PROJECT_UPDATED', ?)`
    ).run(id, req.user!.id, `تحديث مرحلة المشروع إلى (${nextStage})`);

    res.json({ ok: true });
  });

  // 5. Full Collaboration Workspace for an Idea/Project
  router.get('/:id/workspace', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const inn = db
      .prepare(
        `SELECT i.*, u.name as innovator_name, u.barhamtosh_id as innovator_bt_id
         FROM innovations i JOIN users u ON i.innovator_user_id = u.id WHERE i.id = ?`
      )
      .get(id) as Record<string, unknown> | undefined;
    if (!inn) return res.status(404).json({ error: 'الفكرة غير موجودة.' });

    const access = isProjectParticipant(id, req.user?.id, req.user?.role);
    if (inn.privacy_level === 'private' && !access.hasAccess) {
      return res.status(403).json({ error: 'هذه الفكرة محمية بخصوصية سريّة ولا يمكن عرض تفاصيلها إلا للأطراف المصرح لهم.' });
    }

    const requiredSpecs = safeParseArray(inn.required_specialties_json);
    const matchedEngineers = queryMatchedEngineers(requiredSpecs);

    const team = db
      .prepare(
        `SELECT tm.*, u.name as member_name, u.barhamtosh_id as member_bt_id, ap.display_name as profile_name, ap.verification_level
         FROM innovation_team_members tm
         JOIN users u ON tm.user_id = u.id
         LEFT JOIN activity_profiles ap ON tm.profile_id = ap.id
         WHERE tm.innovation_id = ?
         ORDER BY tm.id ASC`
      )
      .all(id);

    // Private collaboration artifacts restricted to participants/admin
    const requests = access.hasAccess
      ? db
          .prepare(
            `SELECT ir.*, u.name as engineer_name, u.barhamtosh_id as engineer_bt_id, ap.display_name as engineer_profile_name
             FROM innovation_requests ir
             JOIN users u ON ir.engineer_user_id = u.id
             JOIN activity_profiles ap ON ir.engineer_profile_id = ap.id
             WHERE ir.innovation_id = ?
             ORDER BY ir.id DESC`
          )
          .all(id)
      : [];

    const tasks = access.hasAccess
      ? db
          .prepare(
            `SELECT t.*, u.name as assignee_name
             FROM innovation_tasks t
             LEFT JOIN users u ON t.assigned_to_user_id = u.id
             WHERE t.innovation_id = ?
             ORDER BY t.id DESC`
          )
          .all(id)
      : [];

    const messages = access.hasAccess
      ? db
          .prepare(
            `SELECT m.*, u.name as sender_name, u.barhamtosh_id as sender_bt_id
             FROM innovation_messages m
             JOIN users u ON m.sender_user_id = u.id
             WHERE m.innovation_id = ?
             ORDER BY m.id ASC`
          )
          .all(id)
      : [];

    const files = access.hasAccess
      ? db
          .prepare(
            `SELECT f.*, u.name as uploader_name
             FROM innovation_files f
             JOIN users u ON f.uploader_user_id = u.id
             WHERE f.innovation_id = ?
             ORDER BY f.id DESC`
          )
          .all(id)
      : [];

    const agreements = access.hasAccess
      ? db
          .prepare(
            `SELECT a.*, u1.name as innovator_name, u2.name as engineer_name
             FROM innovation_agreements a
             JOIN users u1 ON a.innovator_user_id = u1.id
             JOIN users u2 ON a.engineer_user_id = u2.id
             WHERE a.innovation_id = ?
             ORDER BY a.id DESC`
          )
          .all(id)
      : [];

    const activityLog = access.hasAccess
      ? db
          .prepare(
            `SELECT l.*, u.name as actor_name
             FROM innovation_activity_log l
             LEFT JOIN users u ON l.actor_user_id = u.id
             WHERE l.innovation_id = ?
             ORDER BY l.id DESC LIMIT 40`
          )
          .all(id)
      : [];

    res.json({
      innovation: { ...inn, required_specialties: requiredSpecs },
      access,
      matchedEngineers,
      team,
      requests,
      tasks,
      messages,
      files,
      agreements,
      activityLog,
    });
  });

  // 6. Send Consultation / Collaboration Request to Engineer
  router.post('/:id/requests', requireAuth, (req: AuthedRequest, res) => {
    const innovationId = Number(req.params.id);
    const inn = db.prepare(`SELECT * FROM innovations WHERE id = ?`).get(innovationId) as Record<string, unknown> | undefined;
    if (!inn) return res.status(404).json({ error: 'الفكرة غير موجودة.' });
    if (Number(inn.innovator_user_id) !== req.user!.id && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'إرسال طلبات التعاون متاح لصاحب الفكرة فقط.' });
    }

    const {
      engineer_profile_id,
      request_type = 'collaboration',
      message = '',
      proposed_duration = '',
      proposed_cost = 0,
      ip_ownership_acknowledged = false,
      nda_required = true,
    } = req.body || {};

    if (!ip_ownership_acknowledged) {
      return res.status(400).json({ error: 'يجب تأكيد بند حفظ حقوق الملكية الفكرية (عدم انتقال الملكية تلقائيًا) قبل إرسال الطلب.' });
    }

    const engProfile = db
      .prepare(`SELECT id, user_id, display_name FROM activity_profiles WHERE id = ? AND profile_type = 'engineer'`)
      .get(Number(engineer_profile_id)) as { id: number; user_id: number; display_name: string } | undefined;
    if (!engProfile) {
      return res.status(404).json({ error: 'ملف المهندس المحدد غير موجود.' });
    }
    if (engProfile.user_id === req.user!.id) {
      return res.status(400).json({ error: 'لا يمكنك إرسال طلب تعاون لنفسك.' });
    }

    const id = db
      .prepare(
        `INSERT INTO innovation_requests (
          innovation_id, requester_user_id, engineer_profile_id, engineer_user_id,
          request_type, message, proposed_duration, proposed_cost, status, ip_ownership_acknowledged, nda_required
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', 1, ?)`
      )
      .run(
        innovationId,
        req.user!.id,
        engProfile.id,
        engProfile.user_id,
        request_type === 'consultation' ? 'consultation' : 'collaboration',
        String(message).trim(),
        String(proposed_duration).trim(),
        Number(proposed_cost || 0),
        nda_required ? 1 : 0
      ).lastInsertRowid as number;

    db.prepare(
      `INSERT INTO innovation_activity_log (innovation_id, actor_user_id, action, details) VALUES (?, ?, 'REQUEST_SENT', ?)`
    ).run(innovationId, req.user!.id, `إرسال طلب ${request_type === 'consultation' ? 'استشارة' : 'تعاون'} إلى ${engProfile.display_name}`);

    db.prepare(
      `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'innovation_request', ?, ?, 'innovators')`
    ).run(
      engProfile.user_id,
      'طلب تعاون هندسي جديد',
      `تلقيت طلبًا للمشروع "${String(inn.title)}" مع توثيق حقوق الملكية الفكرية.`
    );

    res.status(201).json({ id, status: 'pending' });
  });

  // 7. Engineer Responds: Accept / Reject / Request Details
  router.patch('/requests/:reqId', requireAuth, (req: AuthedRequest, res) => {
    const reqId = Number(req.params.reqId);
    const reqRow = db.prepare(`SELECT * FROM innovation_requests WHERE id = ?`).get(reqId) as Record<string, unknown> | undefined;
    if (!reqRow) return res.status(404).json({ error: 'الطلب غير موجود.' });
    if (Number(reqRow.engineer_user_id) !== req.user!.id && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'الرد على الطلب مقصور على المهندس المدعو فقط.' });
    }

    const action = String(req.body?.action || '');
    const responseNote = String(req.body?.engineer_response || '').trim();
    const proposedDuration = req.body?.proposed_duration !== undefined ? String(req.body.proposed_duration).trim() : String(reqRow.proposed_duration || '');
    const proposedCost = req.body?.proposed_cost !== undefined ? Number(req.body.proposed_cost) : Number(reqRow.proposed_cost || 0);

    const statusMap: Record<string, string> = {
      accept: 'accepted',
      reject: 'rejected',
      request_details: 'details_requested',
    };
    const nextStatus = statusMap[action];
    if (!nextStatus) {
      return res.status(400).json({ error: 'إجراء غير صالح (accept / reject / request_details).' });
    }

    const innId = Number(reqRow.innovation_id);
    const inn = db.prepare(`SELECT * FROM innovations WHERE id = ?`).get(innId) as Record<string, unknown>;

    const trx = db.transaction(() => {
      db.prepare(
        `UPDATE innovation_requests
         SET status = ?, engineer_response = ?, proposed_duration = ?, proposed_cost = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextStatus, responseNote, proposedDuration, proposedCost, reqId);

      if (nextStatus === 'accepted') {
        const engMeta = db
          .prepare(`SELECT specialties_json FROM engineer_profiles_meta WHERE profile_id = ?`)
          .get(Number(reqRow.engineer_profile_id)) as { specialties_json: string } | undefined;
        const engSpecs = engMeta ? safeParseArray(engMeta.specialties_json) : [];
        const specialtyLabel = engSpecs[0] || 'هندسة وتطوير';

        db.prepare(
          `INSERT OR IGNORE INTO innovation_team_members (
            innovation_id, user_id, profile_id, role_title, specialty, agreed_duration, agreed_cost
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          innId,
          Number(reqRow.engineer_user_id),
          Number(reqRow.engineer_profile_id),
          String(reqRow.request_type) === 'consultation' ? 'مستشار هندسي' : 'مهندس مشارك بالفريق',
          specialtyLabel,
          proposedDuration,
          proposedCost
        );

        const existingAg = db
          .prepare(`SELECT id FROM innovation_agreements WHERE request_id = ? LIMIT 1`)
          .get(reqId);
        if (!existingAg) {
          db.prepare(
            `INSERT INTO innovation_agreements (
              innovation_id, request_id, agreement_type, terms_summary,
              innovator_user_id, engineer_user_id, innovator_signed_at, engineer_signed_at
            ) VALUES (?, ?, 'ip_protection', ?, ?, ?, datetime('now'), ?)`
          ).run(
            innId,
            reqId,
            'اتفاقية حماية الملكية الفكرية والسرية: لا تنتقل ملكية الفكرة أو براءتها إلى المهندس أو أي طرف آخر تلقائيًا عند التعاون، وتلتزم الأطراف بالسرية وتحديد المدة والتكلفة المتفق عليها.',
            Number(reqRow.requester_user_id),
            Number(reqRow.engineer_user_id),
            req.body?.accept_ip_terms ? new Date().toISOString() : null
          );
        }
      }

      db.prepare(
        `INSERT INTO innovation_activity_log (innovation_id, actor_user_id, action, details) VALUES (?, ?, ?, ?)`
      ).run(innId, req.user!.id, `REQUEST_${nextStatus.toUpperCase()}`, responseNote || `تم تحديث حالة الطلب إلى ${nextStatus}`);

      db.prepare(
        `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'innovation_update', ?, ?, 'innovators')`
      ).run(
        Number(reqRow.requester_user_id),
        'تحديث على طلب التعاون الهندسي',
        `تم تحديث حالة طلبك لمشروع "${String(inn.title)}" إلى: ${nextStatus}`
      );
    });

    trx();
    res.json({ ok: true, status: nextStatus });
  });

  // 8. Sign IP / NDA Agreement
  router.post('/:id/agreements/sign', requireAuth, (req: AuthedRequest, res) => {
    const innovationId = Number(req.params.id);
    const agreementId = Number(req.body?.agreement_id);
    const ag = db
      .prepare(`SELECT * FROM innovation_agreements WHERE id = ? AND innovation_id = ?`)
      .get(agreementId, innovationId) as Record<string, unknown> | undefined;
    if (!ag) return res.status(404).json({ error: 'الاتفاقية غير موجودة.' });

    const now = new Date().toISOString();
    if (Number(ag.innovator_user_id) === req.user!.id) {
      db.prepare(`UPDATE innovation_agreements SET innovator_signed_at = ? WHERE id = ?`).run(now, agreementId);
    } else if (Number(ag.engineer_user_id) === req.user!.id) {
      db.prepare(`UPDATE innovation_agreements SET engineer_signed_at = ? WHERE id = ?`).run(now, agreementId);
    } else {
      return res.status(403).json({ error: 'التوقيع مقصور على أطراف الاتفاقية فقط.' });
    }

    db.prepare(
      `INSERT INTO innovation_activity_log (innovation_id, actor_user_id, action, details) VALUES (?, ?, 'AGREEMENT_SIGNED', ?)`
    ).run(innovationId, req.user!.id, `توثيق التوقيع الرقمي على اتفاقية الملكية الفكرية #${agreementId}`);

    res.json({ ok: true });
  });

  // 9. Project Tasks
  router.post('/:id/tasks', requireAuth, (req: AuthedRequest, res) => {
    const innovationId = Number(req.params.id);
    const access = isProjectParticipant(innovationId, req.user!.id, req.user!.role);
    if (!access.isOwner && !access.isMember && !access.isAdmin) {
      return res.status(403).json({ error: 'إدارة المهام مقصورة على فريق المشروع.' });
    }
    const title = String(req.body?.title || '').trim();
    if (!title) return res.status(400).json({ error: 'عنوان المهمة مطلوب.' });
    const stage = String(req.body?.stage || 'design');
    const dueDate = req.body?.due_date ? String(req.body.due_date) : null;
    const assignedTo = req.body?.assigned_to_user_id ? Number(req.body.assigned_to_user_id) : null;

    const id = db
      .prepare(
        `INSERT INTO innovation_tasks (innovation_id, title, assigned_to_user_id, stage, status, due_date, created_by_user_id)
         VALUES (?, ?, ?, ?, 'todo', ?, ?)`
      )
      .run(innovationId, title, assignedTo, stage, dueDate, req.user!.id).lastInsertRowid;

    db.prepare(
      `INSERT INTO innovation_activity_log (innovation_id, actor_user_id, action, details) VALUES (?, ?, 'TASK_CREATED', ?)`
    ).run(innovationId, req.user!.id, title);

    res.status(201).json({ id });
  });

  router.patch('/tasks/:taskId', requireAuth, (req: AuthedRequest, res) => {
    const taskId = Number(req.params.taskId);
    const task = db.prepare(`SELECT * FROM innovation_tasks WHERE id = ?`).get(taskId) as Record<string, unknown> | undefined;
    if (!task) return res.status(404).json({ error: 'المهمة غير موجودة.' });
    const access = isProjectParticipant(Number(task.innovation_id), req.user!.id, req.user!.role);
    if (!access.isOwner && !access.isMember && !access.isAdmin) {
      return res.status(403).json({ error: 'صلاحية التعديل مقصورة على أعضاء المشروع.' });
    }
    const status = String(req.body?.status || task.status);
    db.prepare(`UPDATE innovation_tasks SET status = ? WHERE id = ?`).run(status, taskId);
    db.prepare(
      `INSERT INTO innovation_activity_log (innovation_id, actor_user_id, action, details) VALUES (?, ?, 'TASK_STATUS_UPDATED', ?)`
    ).run(Number(task.innovation_id), req.user!.id, `${String(task.title)} -> ${status}`);
    res.json({ ok: true });
  });

  // 10. Project Messages (with WS real-time broadcast)
  router.post('/:id/messages', requireAuth, (req: AuthedRequest, res) => {
    const innovationId = Number(req.params.id);
    const access = isProjectParticipant(innovationId, req.user!.id, req.user!.role);
    if (!access.hasAccess) {
      return res.status(403).json({ error: 'المحادثة مقصورة على صاحب الفكرة والفريق الهندسي.' });
    }
    const body = String(req.body?.body || '').trim();
    if (!body) return res.status(400).json({ error: 'محتوى الرسالة مطلوب.' });

    const id = db
      .prepare(`INSERT INTO innovation_messages (innovation_id, sender_user_id, body) VALUES (?, ?, ?)`)
      .run(innovationId, req.user!.id, body).lastInsertRowid;

    const msgPayload = {
      id,
      innovation_id: innovationId,
      sender_user_id: req.user!.id,
      sender_name: req.user!.name,
      sender_bt_id: req.user!.barhamtosh_id,
      body,
      created_at: new Date().toISOString(),
    };
    broadcastEvent(`innovation:${innovationId}`, 'innovation:message', msgPayload);
    res.status(201).json({ message: msgPayload });
  });

  // 11. Blueprints / Engineering Files Sharing
  router.post('/:id/files', requireAuth, (req: AuthedRequest, res) => {
    const innovationId = Number(req.params.id);
    const access = isProjectParticipant(innovationId, req.user!.id, req.user!.role);
    if (!access.isOwner && !access.isMember && !access.isAdmin) {
      return res.status(403).json({ error: 'مشاركة المخططات مقصورة على فريق المشروع.' });
    }
    const fileName = String(req.body?.file_name || '').trim();
    const fileUrl = sanitizePublicUrl(req.body?.file_url);
    const fileType = String(req.body?.file_type || 'blueprint');
    const note = String(req.body?.note || '').trim();

    if (!fileName || !fileUrl) {
      return res.status(400).json({ error: 'اسم الملف والرابط الآمن مطلوبان.' });
    }

    const id = db
      .prepare(
        `INSERT INTO innovation_files (innovation_id, uploader_user_id, file_name, file_url, file_type, note)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(innovationId, req.user!.id, fileName, fileUrl, fileType, note).lastInsertRowid;

    db.prepare(
      `INSERT INTO innovation_activity_log (innovation_id, actor_user_id, action, details) VALUES (?, ?, 'FILE_SHARED', ?)`
    ).run(innovationId, req.user!.id, fileName);

    res.status(201).json({ id, file_url: fileUrl });
  });

  return router;
}
