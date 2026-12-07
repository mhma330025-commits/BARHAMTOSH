import express, { RequestHandler } from 'express';
import { db, logAudit } from './db.ts';
import { broadcastEvent } from './ws.ts';
import { sha256Hex } from './security.ts';
import type { AuthedRequest } from './routes.ts';

interface DeliveryRouterDeps {
  requireAuth: RequestHandler;
  requireAdmin: RequestHandler;
}

const DEFAULT_LAT = 30.8652;
const DEFAULT_LNG = 31.4648;

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.max(0.2, Number((R * c).toFixed(2)));
}

export function getPricingConfig() {
  const row = db.prepare(`SELECT * FROM delivery_pricing_config WHERE id = 1`).get() as
    | { base_fee: number; per_km_rate: number; express_multiplier: number; min_fee: number; avg_speed_kmh: number }
    | undefined;
  return (
    row || {
      base_fee: 10,
      per_km_rate: 5,
      express_multiplier: 1.35,
      min_fee: 12,
      avg_speed_kmh: 22,
    }
  );
}

export function calculateDeliveryQuote(opts: {
  pickupLat?: number | null;
  pickupLng?: number | null;
  dropoffLat?: number | null;
  dropoffLng?: number | null;
  urgency?: string;
  category?: string;
}) {
  const cfg = getPricingConfig();
  const pLat = Number.isFinite(Number(opts.pickupLat)) ? Number(opts.pickupLat) : DEFAULT_LAT;
  const pLng = Number.isFinite(Number(opts.pickupLng)) ? Number(opts.pickupLng) : DEFAULT_LNG;
  const dLat = Number.isFinite(Number(opts.dropoffLat)) ? Number(opts.dropoffLat) : DEFAULT_LAT + 0.004;
  const dLng = Number.isFinite(Number(opts.dropoffLng)) ? Number(opts.dropoffLng) : DEFAULT_LNG - 0.004;

  const distanceKm = haversineKm(pLat, pLng, dLat, dLng);
  const urgencyFactor = opts.urgency === 'express' ? cfg.express_multiplier : 1;
  const categoryAddon = opts.category === 'pharmacy' ? 2 : 0;
  const rawDistanceFee = Number((distanceKm * cfg.per_km_rate).toFixed(2));
  const rawTotal = (cfg.base_fee + rawDistanceFee + categoryAddon) * urgencyFactor;
  const estimatedFee = Math.max(cfg.min_fee, Math.round(rawTotal));
  const travelMinutes = Math.ceil((distanceKm / Math.max(10, cfg.avg_speed_kmh)) * 60);
  const estimatedMinutes = Math.max(4, travelMinutes + (opts.urgency === 'express' ? 2 : 5));

  return {
    pickup_lat: pLat,
    pickup_lng: pLng,
    dropoff_lat: dLat,
    dropoff_lng: dLng,
    distance_km: distanceKm,
    estimated_minutes: estimatedMinutes,
    estimated_fee: estimatedFee,
    breakdown: {
      base_fee: cfg.base_fee,
      distance_fee: rawDistanceFee,
      category_addon: categoryAddon,
      urgency_multiplier: urgencyFactor,
      min_fee: cfg.min_fee,
    },
  };
}

function getAdultCourierProfile(userId: number) {
  return db
    .prepare(`SELECT id, display_name FROM activity_profiles WHERE user_id = ? AND profile_type = 'courier' AND is_adult_certified = 1 LIMIT 1`)
    .get(userId) as { id: number; display_name: string } | undefined;
}

function generateDeliveryPin(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function formatDeliveryForViewer(row: Record<string, unknown>, viewer?: { id: number; role: string }) {
  const isRequester = viewer && Number(row.requester_user_id) === viewer.id;
  const isCourier = viewer && Number(row.accepted_courier_user_id) === viewer.id;
  const isAdmin = viewer && (viewer.role === 'admin' || viewer.role === 'health_director');

  const trackingEvents = db
    .prepare(
      `SELECT dte.*, u.name as actor_name
       FROM delivery_tracking_events dte
       LEFT JOIN users u ON dte.actor_user_id = u.id
       WHERE dte.delivery_id = ?
       ORDER BY dte.id ASC`
    )
    .all(row.id);

  const bids = db
    .prepare(
      `SELECT db.*, u.name as courier_name, u.barhamtosh_id as courier_bt_id
       FROM delivery_bids db JOIN users u ON db.courier_user_id = u.id
       WHERE db.delivery_request_id = ? ORDER BY db.id DESC`
    )
    .all(row.id);

  const rating = db.prepare(`SELECT * FROM delivery_ratings WHERE delivery_id = ?`).get(row.id) || null;

  // Mask OTP PIN unless viewer is requester or admin! (Couriers must ask the customer at dropoff!)
  const safePin = isRequester || isAdmin ? row.delivery_otp_pin : undefined;
  // Hide live courier coordinates once delivered/cancelled unless admin
  const activeStage = ['assigned', 'accepted', 'en_route_pickup', 'picked_up', 'in_transit', 'arrived'].includes(
    String(row.status)
  );
  const canSeeCourierCoords = (isRequester || isCourier || isAdmin) && activeStage;

  return {
    ...row,
    delivery_otp_pin: safePin,
    has_otp_pin: Boolean(row.delivery_otp_pin),
    courier_lat: canSeeCourierCoords ? row.courier_lat : null,
    courier_lng: canSeeCourierCoords ? row.courier_lng : null,
    bids,
    tracking_events: trackingEvents,
    rating,
  };
}

export function createDeliveryRouter({ requireAuth, requireAdmin }: DeliveryRouterDeps) {
  const router = express.Router();

  // Server-side fare, distance & ETA estimator
  router.post('/estimate', (req, res) => {
    const { pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, urgency = 'standard', category = 'parcel' } = req.body || {};
    res.json(
      calculateDeliveryQuote({
        pickupLat: pickup_lat,
        pickupLng: pickup_lng,
        dropoffLat: dropoff_lat,
        dropoffLng: dropoff_lng,
        urgency,
        category,
      })
    );
  });

  // List deliveries (enriched & privacy-filtered)
  router.get('/requests', (req: AuthedRequest, res) => {
    const statusFilter = req.query.status ? String(req.query.status) : null;
    const mine = req.query.mine === '1';

    let sql = `
      SELECT dr.*,
             req_u.name as requester_name, req_u.barhamtosh_id as requester_bt_id,
             cour_u.name as courier_name, cour_u.barhamtosh_id as courier_bt_id,
             cls.rating_avg as courier_rating, cls.vehicle_type as courier_vehicle
      FROM delivery_requests dr
      JOIN users req_u ON dr.requester_user_id = req_u.id
      LEFT JOIN users cour_u ON dr.accepted_courier_user_id = cour_u.id
      LEFT JOIN courier_live_status cls ON dr.accepted_courier_user_id = cls.user_id
      WHERE 1=1
    `;
    const params: unknown[] = [];

    if (mine && req.user) {
      sql += ` AND (dr.requester_user_id = ? OR dr.accepted_courier_user_id = ?)`;
      params.push(req.user.id, req.user.id);
    }
    if (statusFilter && statusFilter !== 'all') {
      sql += ` AND dr.status = ?`;
      params.push(statusFilter);
    }

    sql += ` ORDER BY dr.id DESC LIMIT 40`;
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    const viewer = req.user ? { id: req.user.id, role: req.user.role } : undefined;
    res.json({
      deliveries: rows.map((r) => formatDeliveryForViewer(r, viewer)),
    });
  });

  // Single delivery detail with full tracking timeline
  router.get('/requests/:id', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const row = db
      .prepare(
        `SELECT dr.*,
                req_u.name as requester_name, req_u.barhamtosh_id as requester_bt_id,
                cour_u.name as courier_name, cour_u.barhamtosh_id as courier_bt_id,
                cls.rating_avg as courier_rating, cls.vehicle_type as courier_vehicle
         FROM delivery_requests dr
         JOIN users req_u ON dr.requester_user_id = req_u.id
         LEFT JOIN users cour_u ON dr.accepted_courier_user_id = cour_u.id
         LEFT JOIN courier_live_status cls ON dr.accepted_courier_user_id = cls.user_id
         WHERE dr.id = ?`
      )
      .get(id) as Record<string, unknown> | undefined;

    if (!row) return res.status(404).json({ error: 'طلب التوصيل غير موجود.' });
    const viewer = req.user ? { id: req.user.id, role: req.user.role } : undefined;
    res.json({ delivery: formatDeliveryForViewer(row, viewer) });
  });

  // Create Uber-grade delivery request (calculates distance, ETA, fee breakdown & 4-digit OTP PIN)
  router.post('/requests', requireAuth, (req: AuthedRequest, res) => {
    const {
      category = 'parcel',
      pickup_point,
      dropoff_point,
      item_summary,
      pickup_lat,
      pickup_lng,
      dropoff_lat,
      dropoff_lng,
      urgency = 'standard',
      payment_method = 'cash',
      source_module = 'direct',
      source_ref_id = null,
    } = req.body || {};

    if (!pickup_point || !dropoff_point || !item_summary) {
      return res.status(400).json({ error: 'بيانات الاستلام والتسليم ومحتوى الشحنة مطلوبة.' });
    }

    const quote = calculateDeliveryQuote({
      pickupLat: pickup_lat,
      pickupLng: pickup_lng,
      dropoffLat: dropoff_lat,
      dropoffLng: dropoff_lng,
      urgency,
      category,
    });

    const code = `DLV-${Date.now().toString().slice(-6)}`;
    const otpPin = generateDeliveryPin();

    const id = db
      .prepare(
        `INSERT INTO delivery_requests (
          delivery_code, requester_user_id, category, pickup_point, dropoff_point, item_summary,
          pickup_lat, pickup_lng, dropoff_lat, dropoff_lng,
          distance_km, estimated_minutes, estimated_fee, urgency,
          payment_method, payment_status, delivery_otp_pin, source_module, source_ref_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
      )
      .run(
        code,
        req.user!.id,
        category,
        String(pickup_point).trim(),
        String(dropoff_point).trim(),
        String(item_summary).trim(),
        quote.pickup_lat,
        quote.pickup_lng,
        quote.dropoff_lat,
        quote.dropoff_lng,
        quote.distance_km,
        quote.estimated_minutes,
        quote.estimated_fee,
        urgency,
        payment_method,
        otpPin,
        source_module,
        source_ref_id ? Number(source_ref_id) : null
      ).lastInsertRowid as number;

    db.prepare(
      `INSERT INTO delivery_tracking_events (delivery_id, actor_user_id, event_type, status, lat, lng, note)
       VALUES (?, ?, 'created', 'open', ?, ?, ?)`
    ).run(id, req.user!.id, quote.pickup_lat, quote.pickup_lng, `تم إنشاء الطلب (${quote.distance_km} كم · التقدير ${quote.estimated_fee} ج.م)`);

    broadcastEvent('fleet:ops', 'delivery:new_request', {
      id,
      delivery_code: code,
      category,
      pickup_point,
      dropoff_point,
      distance_km: quote.distance_km,
      estimated_fee: quote.estimated_fee,
    });

    res.status(201).json({
      id,
      delivery_code: code,
      delivery_otp_pin: otpPin,
      quote,
    });
  });

  // Cross-module endpoint: create delivery directly from Health (Roshetty / Tahalilty) without leaking diagnosis!
  router.post('/from-health', requireAuth, (req: AuthedRequest, res) => {
    const { source_type, reference_code, pickup_point, dropoff_point } = req.body || {};
    if (!reference_code || !dropoff_point) {
      return res.status(400).json({ error: 'رقم المرجع الطبي وعنوان التسليم مطلوبان.' });
    }
    const quote = calculateDeliveryQuote({
      pickupLat: 30.8639,
      pickupLng: 31.4666,
      dropoffLat: 30.8647,
      dropoffLng: 31.4637,
      category: 'pharmacy',
      urgency: 'express',
    });
    const code = `DLV-${Date.now().toString().slice(-6)}`;
    const otpPin = generateDeliveryPin();
    const safeSummary =
      source_type === 'lab'
        ? `توصيل مستلزمات أو تقرير معمل معتمد (${String(reference_code).trim()}) — بيانات طبية محمية`
        : `توصيل طلب صيدلية مغلف لروشتة (${String(reference_code).trim()}) — خصوصية طبية محفوظة`;

    const id = db
      .prepare(
        `INSERT INTO delivery_requests (
          delivery_code, requester_user_id, category, pickup_point, dropoff_point, item_summary,
          pickup_lat, pickup_lng, dropoff_lat, dropoff_lng,
          distance_km, estimated_minutes, estimated_fee, urgency, payment_method,
          delivery_otp_pin, source_module
        ) VALUES (?, ?, 'pharmacy', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'express', 'cash', ?, ?)`
      )
      .run(
        code,
        req.user!.id,
        String(pickup_point || 'صيدلية الشفاء الحديثة — برهمتوش').trim(),
        String(dropoff_point).trim(),
        safeSummary,
        quote.pickup_lat,
        quote.pickup_lng,
        quote.dropoff_lat,
        quote.dropoff_lng,
        quote.distance_km,
        quote.estimated_minutes,
        quote.estimated_fee,
        otpPin,
        source_type === 'lab' ? 'lab' : 'pharmacy'
      ).lastInsertRowid as number;

    db.prepare(
      `INSERT INTO delivery_tracking_events (delivery_id, actor_user_id, event_type, status, lat, lng, note)
       VALUES (?, ?, 'created', 'open', ?, ?, 'طلب توصيل مرتبط بالمنظومة الصحية (بيانات سرية)')`
    ).run(id, req.user!.id, quote.pickup_lat, quote.pickup_lng);

    broadcastEvent('fleet:ops', 'delivery:new_request', { id, delivery_code: code, category: 'pharmacy' });
    res.status(201).json({ id, delivery_code: code, delivery_otp_pin: otpPin, quote });
  });

  // Courier submits a delivery fee bid (Adult-certified couriers only!)
  router.post('/requests/:id/bid', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (req.user!.is_minor === 1) {
      return res.status(403).json({ error: 'لا يُسمح للقُصّر بتنفيذ التوصيل أو قيادة المركبات.' });
    }
    const courierProfile = getAdultCourierProfile(req.user!.id);
    if (!courierProfile && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'التوصيل مقصور على المندوبين البالغين المستوفين لشروط العمل والتراخيص.' });
    }
    const reqRow = db.prepare(`SELECT id, status, requester_user_id, delivery_code FROM delivery_requests WHERE id = ?`).get(id) as
      | { id: number; status: string; requester_user_id: number; delivery_code: string }
      | undefined;
    if (!reqRow || reqRow.status !== 'open') {
      return res.status(400).json({ error: 'الطلب غير متاح لتقديم العروض حاليًا.' });
    }
    const proposedFee = Number(req.body?.proposed_fee);
    if (!Number.isFinite(proposedFee) || proposedFee <= 0) {
      return res.status(400).json({ error: 'أجرة التوصيل مطلوبة.' });
    }
    const bidId = db
      .prepare(
        `INSERT INTO delivery_bids (delivery_request_id, courier_user_id, courier_profile_id, proposed_fee, eta_minutes)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(id, req.user!.id, courierProfile?.id ?? null, proposedFee, Number(req.body?.eta_minutes || 10)).lastInsertRowid;

    db.prepare(
      `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'delivery', 'عرض توصيل جديد', ?, 'delivery')`
    ).run(reqRow.requester_user_id, `عرض مندوب للطلب ${reqRow.delivery_code} بقيمة ${proposedFee} ج.م`);

    broadcastEvent(`delivery:${id}`, 'delivery:bid', { deliveryId: id, proposed_fee: proposedFee });
    res.status(201).json({ ok: true, id: Number(bidId) });
  });

  // Requester accepts a courier bid
  router.post('/requests/:id/accept', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const bidId = Number(req.body?.bid_id);
    const d = db.prepare(`SELECT * FROM delivery_requests WHERE id = ?`).get(id) as
      | { id: number; requester_user_id: number; delivery_code: string; status: string }
      | undefined;
    if (!d || d.requester_user_id !== req.user!.id) return res.status(403).json({ error: 'غير مصرح.' });
    if (d.status !== 'open') return res.status(400).json({ error: 'تم إسناد هذا الطلب مسبقًا.' });

    const bid = db.prepare(`SELECT * FROM delivery_bids WHERE id = ? AND delivery_request_id = ?`).get(bidId, id) as
      | { id: number; courier_user_id: number; proposed_fee: number }
      | undefined;
    if (!bid) return res.status(404).json({ error: 'العرض غير موجود.' });

    const courierLoc = db.prepare(`SELECT current_lat, current_lng FROM courier_live_status WHERE user_id = ?`).get(bid.courier_user_id) as
      | { current_lat: number; current_lng: number }
      | undefined;

    db.prepare(
      `UPDATE delivery_requests
       SET status = 'assigned', accepted_courier_user_id = ?, agreed_fee = ?,
           courier_lat = ?, courier_lng = ?, started_at = datetime('now')
       WHERE id = ?`
    ).run(bid.courier_user_id, bid.proposed_fee, courierLoc?.current_lat ?? DEFAULT_LAT, courierLoc?.current_lng ?? DEFAULT_LNG, id);

    db.prepare(`UPDATE delivery_bids SET status = 'accepted' WHERE id = ?`).run(bid.id);
    db.prepare(`UPDATE courier_live_status SET active_delivery_id = ? WHERE user_id = ?`).run(id, bid.courier_user_id);

    db.prepare(
      `INSERT INTO delivery_tracking_events (delivery_id, actor_user_id, event_type, status, lat, lng, note)
       VALUES (?, ?, 'assigned', 'assigned', ?, ?, ?)`
    ).run(id, req.user!.id, courierLoc?.current_lat ?? DEFAULT_LAT, courierLoc?.current_lng ?? DEFAULT_LNG, `تم اختيار المندوب بأجرة ${bid.proposed_fee} ج.م`);

    broadcastEvent(`delivery:${id}`, 'delivery:status', { id, status: 'assigned', courier_user_id: bid.courier_user_id });
    broadcastEvent('fleet:ops', 'delivery:status', { id, status: 'assigned', courier_user_id: bid.courier_user_id });

    res.json({ ok: true, status: 'assigned', agreed_fee: bid.proposed_fee });
  });

  // Courier instant-claims an open delivery at calculated estimated_fee
  router.post('/requests/:id/claim', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    if (req.user!.is_minor === 1) {
      return res.status(403).json({ error: 'لا يُسمح للقُصّر بتنفيذ التوصيل.' });
    }
    const courierProfile = getAdultCourierProfile(req.user!.id);
    if (!courierProfile && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'التوصيل مقصور على المندوبين البالغين المرخصين.' });
    }

    const d = db.prepare(`SELECT * FROM delivery_requests WHERE id = ?`).get(id) as
      | { id: number; status: string; estimated_fee: number | null; requester_user_id: number; delivery_code: string }
      | undefined;
    if (!d) return res.status(404).json({ error: 'الطلب غير موجود.' });
    if (d.status !== 'open') return res.status(400).json({ error: 'تم التقاط هذا الطلب بالفعل.' });

    const agreedFee = d.estimated_fee ?? 15;
    const courierLoc = db.prepare(`SELECT current_lat, current_lng FROM courier_live_status WHERE user_id = ?`).get(req.user!.id) as
      | { current_lat: number; current_lng: number }
      | undefined;

    db.prepare(
      `INSERT OR IGNORE INTO courier_live_status (user_id, is_online, current_lat, current_lng) VALUES (?, 1, ?, ?)`
    ).run(req.user!.id, DEFAULT_LAT, DEFAULT_LNG);

    db.prepare(
      `UPDATE delivery_requests
       SET status = 'assigned', accepted_courier_user_id = ?, agreed_fee = ?,
           courier_lat = ?, courier_lng = ?, started_at = datetime('now')
       WHERE id = ?`
    ).run(req.user!.id, agreedFee, courierLoc?.current_lat ?? DEFAULT_LAT, courierLoc?.current_lng ?? DEFAULT_LNG, id);

    db.prepare(`UPDATE courier_live_status SET active_delivery_id = ?, is_online = 1 WHERE user_id = ?`).run(id, req.user!.id);
    db.prepare(
      `INSERT INTO delivery_tracking_events (delivery_id, actor_user_id, event_type, status, lat, lng, note)
       VALUES (?, ?, 'assigned', 'assigned', ?, ?, ?)`
    ).run(id, req.user!.id, courierLoc?.current_lat ?? DEFAULT_LAT, courierLoc?.current_lng ?? DEFAULT_LNG, `قبل المندوب ${req.user!.name} تنفيذ التوصيل (${agreedFee} ج.م)`);

    db.prepare(
      `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'delivery', 'تم تعيين مندوب لطلبك', ?, 'delivery')`
    ).run(d.requester_user_id, `المندوب ${req.user!.name} في طريقه لتنفيذ الطلب ${d.delivery_code}`);

    broadcastEvent(`delivery:${id}`, 'delivery:status', { id, status: 'assigned', courier_user_id: req.user!.id });
    broadcastEvent('fleet:ops', 'delivery:status', { id, status: 'assigned', courier_user_id: req.user!.id });

    res.json({ ok: true, status: 'assigned', agreed_fee: agreedFee });
  });

  // Courier live shift toggle & GPS coordinates broadcast
  router.patch('/courier/status', requireAuth, (req: AuthedRequest, res) => {
    if (req.user!.is_minor === 1) {
      return res.status(403).json({ error: 'لا يُسمح للقُصّر بالعمل كمندوبين.' });
    }
    const courierProfile = getAdultCourierProfile(req.user!.id);
    if (!courierProfile && req.user!.role !== 'admin') {
      return res.status(403).json({ error: 'يتطلب امتلاك ملف مندوب بالغ مرخص.' });
    }

    const { is_online, vehicle_type, current_lat, current_lng, heading = 0 } = req.body || {};
    const existing = db.prepare(`SELECT * FROM courier_live_status WHERE user_id = ?`).get(req.user!.id) as
      | { is_online: number; vehicle_type: string; current_lat: number; current_lng: number; active_delivery_id: number | null }
      | undefined;

    const nextOnline = is_online !== undefined ? (is_online ? 1 : 0) : existing?.is_online ?? 1;
    const nextVehicle = vehicle_type || existing?.vehicle_type || 'motorcycle';
    const nextLat = Number.isFinite(Number(current_lat)) ? Number(current_lat) : existing?.current_lat ?? DEFAULT_LAT;
    const nextLng = Number.isFinite(Number(current_lng)) ? Number(current_lng) : existing?.current_lng ?? DEFAULT_LNG;

    db.prepare(
      `INSERT INTO courier_live_status (user_id, is_online, vehicle_type, current_lat, current_lng, heading, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(user_id) DO UPDATE SET
         is_online = excluded.is_online,
         vehicle_type = excluded.vehicle_type,
         current_lat = excluded.current_lat,
         current_lng = excluded.current_lng,
         heading = excluded.heading,
         updated_at = datetime('now')`
    ).run(req.user!.id, nextOnline, nextVehicle, nextLat, nextLng, Number(heading));

    if (existing?.active_delivery_id) {
      db.prepare(`UPDATE delivery_requests SET courier_lat = ?, courier_lng = ? WHERE id = ?`).run(
        nextLat,
        nextLng,
        existing.active_delivery_id
      );
      broadcastEvent(`delivery:${existing.active_delivery_id}`, 'delivery:location', {
        deliveryId: existing.active_delivery_id,
        courier_user_id: req.user!.id,
        lat: nextLat,
        lng: nextLng,
        heading: Number(heading),
      });
    }

    broadcastEvent('fleet:ops', 'courier:location', {
      courier_user_id: req.user!.id,
      is_online: nextOnline === 1,
      lat: nextLat,
      lng: nextLng,
    });

    res.json({ ok: true, is_online: nextOnline === 1, lat: nextLat, lng: nextLng });
  });

  // Live online couriers + courier dashboard stats
  router.get('/couriers/live', (req: AuthedRequest, res) => {
    const couriers = db
      .prepare(
        `SELECT cls.user_id, cls.is_online, cls.vehicle_type, cls.current_lat, cls.current_lng,
                cls.heading, cls.active_delivery_id, cls.rating_avg, cls.rating_count, cls.completed_trips,
                cls.updated_at, u.name, u.barhamtosh_id
         FROM courier_live_status cls
         JOIN users u ON cls.user_id = u.id
         WHERE cls.is_online = 1 OR cls.user_id = ?`
      )
      .all(req.user?.id ?? -1);

    let myCourierStats = null;
    if (req.user) {
      const earningsRow = db
        .prepare(
          `SELECT COALESCE(SUM(agreed_fee), 0) as total_earnings, COUNT(*) as completed_count
           FROM delivery_requests
           WHERE accepted_courier_user_id = ? AND status = 'delivered'`
        )
        .get(req.user.id) as { total_earnings: number; completed_count: number };
      const tipsRow = db
        .prepare(`SELECT COALESCE(SUM(tip_amount), 0) as total_tips FROM delivery_ratings WHERE courier_user_id = ?`)
        .get(req.user.id) as { total_tips: number };
      myCourierStats = {
        ...earningsRow,
        total_tips: tipsRow.total_tips,
        status: db.prepare(`SELECT * FROM courier_live_status WHERE user_id = ?`).get(req.user.id) || null,
      };
    }

    res.json({ couriers, myCourierStats });
  });

  // Step-by-step delivery mission progression + OTP PIN verification & optional invoice linking
  router.patch('/requests/:id/progress', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const {
      status,
      note = '',
      proof_note = '',
      otp_pin = '',
      lat,
      lng,
      mark_paid = false,
      issue_invoice = false,
    } = req.body || {};

    const allowedStatuses = ['en_route_pickup', 'picked_up', 'in_transit', 'arrived', 'delivered', 'cancelled'];
    if (!allowedStatuses.includes(String(status))) {
      return res.status(400).json({ error: 'حالة التوصيل المطلوبة غير صالحة.' });
    }

    const d = db.prepare(`SELECT * FROM delivery_requests WHERE id = ?`).get(id) as
      | {
          id: number;
          delivery_code: string;
          requester_user_id: number;
          accepted_courier_user_id: number | null;
          delivery_otp_pin: string | null;
          agreed_fee: number | null;
          estimated_fee: number | null;
          item_summary: string;
          pickup_point: string;
          dropoff_point: string;
          courier_lat: number | null;
          courier_lng: number | null;
          order_id: number | null;
          invoice_id: number | null;
        }
      | undefined;

    if (!d) return res.status(404).json({ error: 'الطلب غير موجود.' });
    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'health_director';
    const isAssignedCourier = d.accepted_courier_user_id === req.user!.id;
    const isRequesterCancelling = status === 'cancelled' && d.requester_user_id === req.user!.id;

    if (!isAssignedCourier && !isAdmin && !isRequesterCancelling) {
      return res.status(403).json({ error: 'غير مصرح بتحديث مرحلة هذا التوصيل.' });
    }

    // Verify 4-digit OTP PIN on delivery completion (unless admin overrides)
    if (status === 'delivered' && d.delivery_otp_pin && !isAdmin) {
      if (String(otp_pin).trim() !== String(d.delivery_otp_pin).trim()) {
        return res.status(400).json({ error: 'رمز التسليم السري (OTP) غير مطابق — اطلبه من العميل لتأكيد الاستلام.' });
      }
    }

    const nextLat = Number.isFinite(Number(lat)) ? Number(lat) : d.courier_lat ?? DEFAULT_LAT;
    const nextLng = Number.isFinite(Number(lng)) ? Number(lng) : d.courier_lng ?? DEFAULT_LNG;

    const trx = db.transaction(() => {
      let createdInvoiceId = d.invoice_id;
      const finalFee = d.agreed_fee ?? d.estimated_fee ?? 15;

      if (status === 'picked_up') {
        db.prepare(`UPDATE delivery_requests SET pickup_proof = COALESCE(?, pickup_proof) WHERE id = ?`).run(
          proof_note || 'تم توثيق الاستلام من المرسل',
          id
        );
      }

      if (status === 'delivered') {
        db.prepare(
          `UPDATE delivery_requests
           SET delivery_proof = COALESCE(?, delivery_proof),
               payment_status = CASE WHEN ? = 1 THEN 'paid' ELSE payment_status END,
               delivered_at = datetime('now')
           WHERE id = ?`
        ).run(proof_note || `توثيق تسليم برمز OTP (${otp_pin || 'ADMIN'})`, mark_paid ? 1 : 0, id);

        if (d.accepted_courier_user_id) {
          db.prepare(
            `UPDATE courier_live_status
             SET completed_trips = completed_trips + 1, active_delivery_id = NULL, updated_at = datetime('now')
             WHERE user_id = ?`
          ).run(d.accepted_courier_user_id);
        }

        if (d.order_id) {
          db.prepare(`UPDATE orders SET status = 'completed' WHERE id = ?`).run(d.order_id);
        }

        // Optional centralized E-Invoice creation on delivery completion
        if (issue_invoice && !d.invoice_id && d.accepted_courier_user_id) {
          const courier = db.prepare(`SELECT id, name, barhamtosh_id, phone FROM users WHERE id = ?`).get(d.accepted_courier_user_id) as
            | { id: number; name: string; barhamtosh_id: string; phone: string }
            | undefined;
          const cust = db.prepare(`SELECT id, name, barhamtosh_id, phone FROM users WHERE id = ?`).get(d.requester_user_id) as
            | { id: number; name: string; barhamtosh_id: string; phone: string }
            | undefined;
          if (courier && cust) {
            const year = new Date().getFullYear();
            db.prepare(`INSERT OR IGNORE INTO invoice_sequences (prefix, year, current_number, padding) VALUES ('INV', ?, 0, 4)`).run(year);
            db.prepare(`UPDATE invoice_sequences SET current_number = current_number + 1 WHERE year = ?`).run(year);
            const seq = db.prepare(`SELECT prefix, current_number, padding FROM invoice_sequences WHERE year = ?`).get(year) as {
              prefix: string;
              current_number: number;
              padding: number;
            };
            const invNum = `${seq.prefix}-${year}-${String(seq.current_number).padStart(seq.padding, '0')}`;
            const qrToken = sha256Hex(`${invNum}:${courier.id}:${Date.now()}`).slice(0, 24);
            const paidAmt = mark_paid ? finalFee : 0;
            const remAmt = Math.max(0, finalFee - paidAmt);
            const invStatus = paidAmt >= finalFee ? 'paid' : 'issued';

            const invId = db
              .prepare(
                `INSERT INTO invoices (
                  invoice_number, qr_token, provider_user_id, provider_display_name, provider_barhamtosh_id, provider_phone,
                  customer_user_id, customer_name, customer_phone, customer_barhamtosh_id, customer_address,
                  order_id, service_category, subtotal, total_amount, paid_amount, remaining_amount, status, issued_at, notes
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'توصيل مباشر', ?, ?, ?, ?, ?, datetime('now'), ?)`
              )
              .run(
                invNum,
                qrToken,
                courier.id,
                courier.name,
                courier.barhamtosh_id,
                courier.phone,
                cust.id,
                cust.name,
                cust.phone,
                cust.barhamtosh_id,
                d.dropoff_point,
                d.order_id,
                finalFee,
                finalFee,
                paidAmt,
                remAmt,
                invStatus,
                `فاتورة توصيل الطلب ${d.delivery_code}`
              ).lastInsertRowid as number;

            db.prepare(
              `INSERT INTO invoice_items (invoice_id, item_type, service_name, description, quantity, unit_price, line_total)
               VALUES (?, 'service', ?, ?, 1, ?, ?)`
            ).run(invId, `توصيل: ${d.delivery_code}`, `${d.pickup_point} ← ${d.dropoff_point}`, finalFee, finalFee);
            db.prepare(`UPDATE delivery_requests SET invoice_id = ? WHERE id = ?`).run(invId, id);
            createdInvoiceId = invId;
          }
        }
      }

      if (status === 'cancelled' && d.accepted_courier_user_id) {
        db.prepare(`UPDATE courier_live_status SET active_delivery_id = NULL WHERE user_id = ? AND active_delivery_id = ?`).run(
          d.accepted_courier_user_id,
          id
        );
      }

      db.prepare(`UPDATE delivery_requests SET status = ?, courier_lat = ?, courier_lng = ? WHERE id = ?`).run(
        status,
        nextLat,
        nextLng,
        id
      );

      db.prepare(
        `INSERT INTO delivery_tracking_events (delivery_id, actor_user_id, event_type, status, lat, lng, note)
         VALUES (?, ?, 'progress', ?, ?, ?, ?)`
      ).run(id, req.user!.id, status, nextLat, nextLng, note || `تحديث المرحلة إلى: ${status}`);

      db.prepare(
        `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'delivery', 'تحديث حالة التوصيل', ?, 'delivery')`
      ).run(d.requester_user_id, `الطلب ${d.delivery_code}: ${status}`);

      return createdInvoiceId;
    });

    const invoiceId = trx();

    broadcastEvent(`delivery:${id}`, 'delivery:status', { id, status, lat: nextLat, lng: nextLng, invoice_id: invoiceId });
    broadcastEvent('fleet:ops', 'delivery:status', { id, status, lat: nextLat, lng: nextLng });

    res.json({ ok: true, status, invoice_id: invoiceId });
  });

  // Backwards-compatible proof endpoint
  router.patch('/requests/:id/proof', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { pickup_proof, delivery_proof, status } = req.body || {};
    const d = db.prepare(`SELECT accepted_courier_user_id FROM delivery_requests WHERE id = ?`).get(id) as
      | { accepted_courier_user_id: number | null }
      | undefined;
    if (!d || (d.accepted_courier_user_id !== req.user!.id && req.user!.role !== 'admin')) {
      return res.status(403).json({ error: 'غير مصرح.' });
    }
    db.prepare(
      `UPDATE delivery_requests SET pickup_proof = COALESCE(?, pickup_proof), delivery_proof = COALESCE(?, delivery_proof), status = COALESCE(?, status) WHERE id = ?`
    ).run(pickup_proof || null, delivery_proof || null, status || null, id);
    res.json({ ok: true });
  });

  // Customer rates courier & leaves optional tip
  router.post('/requests/:id/rate', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const score = Math.min(5, Math.max(1, Number(req.body?.score || 5)));
    const tipAmount = Math.max(0, Number(req.body?.tip_amount || 0));
    const comment = String(req.body?.comment || '').trim();

    const d = db.prepare(`SELECT * FROM delivery_requests WHERE id = ?`).get(id) as
      | { id: number; requester_user_id: number; accepted_courier_user_id: number | null; status: string }
      | undefined;
    if (!d || d.requester_user_id !== req.user!.id) {
      return res.status(403).json({ error: 'صاحب الطلب فقط يمكنه تقييم التوصيل.' });
    }
    if (d.status !== 'delivered' || !d.accepted_courier_user_id) {
      return res.status(400).json({ error: 'يُتاح التقييم بعد إتمام التسليم.' });
    }

    const existing = db.prepare(`SELECT id FROM delivery_ratings WHERE delivery_id = ?`).get(id);
    if (existing) {
      return res.status(400).json({ error: 'تم تقييم هذا التوصيل مسبقًا.' });
    }

    db.prepare(
      `INSERT INTO delivery_ratings (delivery_id, rater_user_id, courier_user_id, score, tip_amount, comment)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, req.user!.id, d.accepted_courier_user_id, score, tipAmount, comment);

    db.prepare(`UPDATE delivery_requests SET rating_score = ? WHERE id = ?`).run(score, id);

    const stats = db
      .prepare(`SELECT AVG(score) as avg_score, COUNT(*) as cnt FROM delivery_ratings WHERE courier_user_id = ?`)
      .get(d.accepted_courier_user_id) as { avg_score: number; cnt: number };

    db.prepare(`UPDATE courier_live_status SET rating_avg = ?, rating_count = ? WHERE user_id = ?`).run(
      Number((stats.avg_score || 5).toFixed(2)),
      stats.cnt,
      d.accepted_courier_user_id
    );

    res.status(201).json({ ok: true, rating_avg: Number((stats.avg_score || 5).toFixed(2)) });
  });

  // Customer / Courier delivery complaint / dispute
  router.post('/requests/:id/complaint', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const { summary, category = 'delivery_issue' } = req.body || {};
    if (!summary || String(summary).trim().length < 5) {
      return res.status(400).json({ error: 'يرجى توضيح تفاصيل الشكوى.' });
    }
    const d = db.prepare(`SELECT * FROM delivery_requests WHERE id = ?`).get(id) as
      | { id: number; delivery_code: string; requester_user_id: number; accepted_courier_user_id: number | null; dropoff_point: string }
      | undefined;
    if (!d || (d.requester_user_id !== req.user!.id && d.accepted_courier_user_id !== req.user!.id && req.user!.role !== 'admin')) {
      return res.status(403).json({ error: 'غير مصرح بفتح شكوى على هذا الطلب.' });
    }
    const dspCode = `DSP-${Date.now().toString().slice(-5)}`;
    const cmpCode = `CMP-${Date.now().toString().slice(-5)}`;

    db.prepare(
      `INSERT INTO disputes (dispute_code, opener_user_id, dispute_type, reference_code, summary, evidence_note)
       VALUES (?, ?, 'order_delivery', ?, ?, ?)`
    ).run(dspCode, req.user!.id, d.delivery_code, String(summary).trim(), `فئة الشكوى: ${category}`);

    db.prepare(
      `INSERT INTO complaints (tracking_code, reporter_user_id, category, title, description, location_text)
       VALUES (?, ?, 'delivery', ?, ?, ?)`
    ).run(cmpCode, req.user!.id, `شكوى توصيل: ${d.delivery_code}`, String(summary).trim(), d.dropoff_point);

    db.prepare(
      `INSERT INTO delivery_tracking_events (delivery_id, actor_user_id, event_type, status, note)
       VALUES (?, ?, 'complaint', 'disputed', ?)`
    ).run(id, req.user!.id, `تم فتح شكوى/نزاع (${dspCode}): ${String(summary).trim()}`);

    res.status(201).json({ ok: true, dispute_code: dspCode, complaint_code: cmpCode });
  });

  // ==================== ADMIN OPERATIONS CONSOLE ====================
  router.get('/admin/ops', requireAdmin, (_req, res) => {
    const pricing = getPricingConfig();
    const couriers = db
      .prepare(
        `SELECT ap.id as profile_id, ap.user_id, ap.display_name, ap.license_number, ap.verification_level, ap.is_adult_certified,
                u.name, u.barhamtosh_id,
                COALESCE(cls.is_online, 0) as is_online, cls.vehicle_type, cls.current_lat, cls.current_lng,
                cls.active_delivery_id, COALESCE(cls.rating_avg, ap.rating_avg) as rating_avg, COALESCE(cls.completed_trips, 0) as completed_trips
         FROM activity_profiles ap
         JOIN users u ON ap.user_id = u.id
         LEFT JOIN courier_live_status cls ON ap.user_id = cls.user_id
         WHERE ap.profile_type = 'courier'`
      )
      .all();

    const activeDeliveries = db
      .prepare(
        `SELECT dr.*, req_u.name as requester_name, cour_u.name as courier_name
         FROM delivery_requests dr
         JOIN users req_u ON dr.requester_user_id = req_u.id
         LEFT JOIN users cour_u ON dr.accepted_courier_user_id = cour_u.id
         ORDER BY dr.id DESC LIMIT 50`
      )
      .all();

    const disputes = db
      .prepare(`SELECT * FROM disputes WHERE dispute_type = 'order_delivery' ORDER BY id DESC LIMIT 20`)
      .all();

    const stats = {
      totalDeliveries: (db.prepare(`SELECT COUNT(*) as c FROM delivery_requests`).get() as { c: number }).c,
      activeCount: (db.prepare(`SELECT COUNT(*) as c FROM delivery_requests WHERE status IN ('open','assigned','accepted','en_route_pickup','picked_up','in_transit','arrived')`).get() as { c: number }).c,
      deliveredCount: (db.prepare(`SELECT COUNT(*) as c FROM delivery_requests WHERE status = 'delivered'`).get() as { c: number }).c,
      onlineCouriers: (db.prepare(`SELECT COUNT(*) as c FROM courier_live_status WHERE is_online = 1`).get() as { c: number }).c,
    };

    res.json({ pricing, couriers, activeDeliveries, disputes, stats });
  });

  // Admin dispatch / reassign courier to delivery
  router.patch('/admin/reassign', requireAdmin, (req: AuthedRequest, res) => {
    const deliveryId = Number(req.body?.delivery_id);
    const courierUserId = Number(req.body?.courier_user_id);
    const agreedFee = req.body?.agreed_fee !== undefined ? Number(req.body.agreed_fee) : undefined;

    const d = db.prepare(`SELECT * FROM delivery_requests WHERE id = ?`).get(deliveryId) as
      | { id: number; estimated_fee: number | null; delivery_code: string; requester_user_id: number }
      | undefined;
    if (!d) return res.status(404).json({ error: 'الطلب غير موجود.' });

    const courier = db.prepare(`SELECT id, name, is_minor FROM users WHERE id = ?`).get(courierUserId) as
      | { id: number; name: string; is_minor: number }
      | undefined;
    const profile = courier ? getAdultCourierProfile(courier.id) : undefined;
    if (!courier || courier.is_minor === 1 || !profile) {
      return res.status(400).json({ error: 'يجب اختيار مندوب بالغ مرخص ومعتمد.' });
    }

    const courierLoc = db.prepare(`SELECT current_lat, current_lng FROM courier_live_status WHERE user_id = ?`).get(courier.id) as
      | { current_lat: number; current_lng: number }
      | undefined;

    const nextFee = agreedFee && agreedFee > 0 ? agreedFee : d.estimated_fee ?? 15;
    db.prepare(
      `UPDATE delivery_requests
       SET accepted_courier_user_id = ?, status = 'assigned', agreed_fee = ?,
           courier_lat = ?, courier_lng = ?, started_at = COALESCE(started_at, datetime('now'))
       WHERE id = ?`
    ).run(courier.id, nextFee, courierLoc?.current_lat ?? DEFAULT_LAT, courierLoc?.current_lng ?? DEFAULT_LNG, deliveryId);

    db.prepare(
      `INSERT INTO courier_live_status (user_id, is_online, active_delivery_id, current_lat, current_lng)
       VALUES (?, 1, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET active_delivery_id = excluded.active_delivery_id, is_online = 1`
    ).run(courier.id, deliveryId, courierLoc?.current_lat ?? DEFAULT_LAT, courierLoc?.current_lng ?? DEFAULT_LNG);

    db.prepare(
      `INSERT INTO delivery_tracking_events (delivery_id, actor_user_id, event_type, status, note)
       VALUES (?, ?, 'admin_reassigned', 'assigned', ?)`
    ).run(deliveryId, req.user!.id, `إسناد إداري إلى المندوب ${courier.name}`);

    logAudit(req.user!.id, 'DELIVERY_REASSIGNED', 'delivery_requests', deliveryId, `courier=${courier.id}`);
    broadcastEvent(`delivery:${deliveryId}`, 'delivery:status', { id: deliveryId, status: 'assigned', courier_user_id: courier.id });
    broadcastEvent('fleet:ops', 'delivery:status', { id: deliveryId, status: 'assigned', courier_user_id: courier.id });

    res.json({ ok: true, assigned_courier: courier.name, agreed_fee: nextFee });
  });

  // Admin pricing configuration
  router.put('/admin/pricing', requireAdmin, (req: AuthedRequest, res) => {
    const { base_fee, per_km_rate, express_multiplier, min_fee, avg_speed_kmh } = req.body || {};
    const current = getPricingConfig();
    db.prepare(
      `INSERT INTO delivery_pricing_config (id, base_fee, per_km_rate, express_multiplier, min_fee, avg_speed_kmh, updated_at)
       VALUES (1, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET
         base_fee = excluded.base_fee,
         per_km_rate = excluded.per_km_rate,
         express_multiplier = excluded.express_multiplier,
         min_fee = excluded.min_fee,
         avg_speed_kmh = excluded.avg_speed_kmh,
         updated_at = datetime('now')`
    ).run(
      Number(base_fee ?? current.base_fee),
      Number(per_km_rate ?? current.per_km_rate),
      Number(express_multiplier ?? current.express_multiplier),
      Number(min_fee ?? current.min_fee),
      Number(avg_speed_kmh ?? current.avg_speed_kmh)
    );
    logAudit(req.user!.id, 'DELIVERY_PRICING_UPDATED', 'delivery_pricing_config', 1);
    res.json({ ok: true, pricing: getPricingConfig() });
  });

  return router;
}
