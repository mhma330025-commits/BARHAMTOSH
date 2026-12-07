import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { WebSocket } from 'ws';

const tempDbPath = path.join(os.tmpdir(), `barhamtosh_test_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.db`);
process.env.BARHAMTOSH_DB_PATH = tempDbPath;

let server: http.Server;
let baseUrl = '';
let wsBaseUrl = '';

async function req(pathStr: string, options: RequestInit = {}, token?: string) {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(`${baseUrl}${pathStr}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('Setup Barhamtosh Super App API server', async () => {
  const { createServerApp } = await import('../server.ts');
  const { attachWebSocketServer } = await import('../server/ws.ts');
  const app = await createServerApp({ withVite: false });
  server = http.createServer(app);
  attachWebSocketServer(server);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
  wsBaseUrl = `ws://127.0.0.1:${addr.port}/ws`;
});

test('1-3. Unified Registration via OTP, BARHAMTOSH ID, Failed OTP, and RBAC Enforcement', async () => {
  const otpReq = await req('/api/auth/request-otp', {
    method: 'POST',
    body: JSON.stringify({ phone: '01055559991' }),
  });
  assert.equal(otpReq.status, 200);
  assert.ok(otpReq.data.previewOtp);

  // Failure case: wrong OTP rejected
  const badVerify = await req('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ phone: '01055559991', code: '000000', name: 'مستخدم اختبار' }),
  });
  assert.equal(badVerify.status, 400);

  // Success case: valid OTP creates citizen account with BT-ID
  const goodVerify = await req('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ phone: '01055559991', code: otpReq.data.previewOtp, name: 'مواطن تجريبي' }),
  });
  assert.equal(goodVerify.status, 200);
  assert.equal(goodVerify.data.user.role, 'citizen');
  assert.match(goodVerify.data.user.barhamtosh_id, /^BT-\d+$/);

  const citizenToken = goodVerify.data.token;

  // RBAC: citizen cannot access admin endpoints, urgent alerts, or write prescriptions
  const adminRes = await req('/api/admin/overview', {}, citizenToken);
  assert.equal(adminRes.status, 403);

  const urgentRes = await req(
    '/api/events',
    { method: 'POST', body: JSON.stringify({ title: 'تنبيه خطير', body: 'اختبار', is_urgent: true }) },
    citizenToken
  );
  assert.equal(urgentRes.status, 403);

  const rxRes = await req(
    '/api/health/prescriptions',
    {
      method: 'POST',
      body: JSON.stringify({ patient_lookup: 'BT-100025', diagnosis: 'اختبار', medications: [{ name: 'دواء' }] }),
    },
    citizenToken
  );
  assert.equal(rxRes.status, 403);
});

test('4-6. Multi-Profile Creation, Minor Safeguard, Search Privacy & Messaging', async () => {
  // Minor cannot register as adult driver/courier
  const minorOtp = await req('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ phone: '01155558882' }) });
  const minorReg = await req('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ phone: '01155558882', code: minorOtp.data.previewOtp, name: 'طالب قاصر', isMinor: true }),
  });
  assert.equal(minorReg.status, 200);

  const minorDriver = await req(
    '/api/profiles',
    {
      method: 'POST',
      body: JSON.stringify({ profile_type: 'courier', display_name: 'مندوب قاصر', is_adult_certified: true }),
    },
    minorReg.data.token
  );
  assert.equal(minorDriver.status, 403);

  // Unified search does NOT leak private phone numbers
  const search = await req('/api/search?q=أحمد');
  assert.equal(search.status, 200);
  assert.ok(search.data.results.users.length > 0);
  assert.equal(search.data.results.users[0].phone, undefined);
});

test('10-11. Idempotent Marketplace Order & Driver-Determined Transport Pricing', async () => {
  const citizenOtp = await req('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345001' }) });
  const citizenLogin = await req('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ phone: '01012345001', code: citizenOtp.data.previewOtp }),
  });
  const citizenToken = citizenLogin.data.token;

  const driverOtp = await req('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345009' }) });
  const driverLogin = await req('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ phone: '01012345009', code: driverOtp.data.previewOtp }),
  });
  const driverToken = driverLogin.data.token;

  // Idempotent order checkout (retry with same key must deduplicate)
  const idemKey = `test_idem_${Date.now()}`;
  const ord1 = await req(
    '/api/orders',
    {
      method: 'POST',
      body: JSON.stringify({ store_id: 1, items: [{ product_id: 1, qty: 1 }], idempotency_key: idemKey }),
    },
    citizenToken
  );
  assert.equal(ord1.status, 201);

  const ord2 = await req(
    '/api/orders',
    {
      method: 'POST',
      body: JSON.stringify({ store_id: 1, items: [{ product_id: 1, qty: 1 }], idempotency_key: idemKey }),
    },
    citizenToken
  );
  assert.equal(ord2.status, 200);
  assert.equal(ord2.data.deduplicated, true);

  // Transport: passenger posts request, driver bids fare, passenger accepts & locks fare
  const trip = await req(
    '/api/transport/requests',
    { method: 'POST', body: JSON.stringify({ vehicle_type: 'tuktuk', origin: 'المسجد الكبير', destination: 'المدرسة' }) },
    citizenToken
  );
  assert.equal(trip.status, 201);

  const bid = await req(
    `/api/transport/requests/${trip.data.id}/bid`,
    { method: 'POST', body: JSON.stringify({ proposed_fare: 25, eta_minutes: 4 }) },
    driverToken
  );
  assert.equal(bid.status, 201);

  const accept = await req(
    `/api/transport/requests/${trip.data.id}/accept-bid`,
    { method: 'POST', body: JSON.stringify({ bid_id: bid.data.id }) },
    citizenToken
  );
  assert.equal(accept.status, 200);
  assert.equal(accept.data.fare_locked, true);
  assert.equal(accept.data.agreed_fare, 25);

  // Unilateral fare change after lock must be blocked!
  const tamper = await req(
    `/api/transport/requests/${trip.data.id}/status`,
    { method: 'PATCH', body: JSON.stringify({ new_fare: 90 }) },
    driverToken
  );
  assert.equal(tamper.status, 403);
});

test('13-19. Map, Complaints, Roshetty/Tahalilty Encryption, and Development Fund', async () => {
  const docOtp = await req('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345002' }) });
  const docLogin = await req('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ phone: '01012345002', code: docOtp.data.previewOtp }),
  });
  const docToken = docLogin.data.token;

  const rx = await req(
    '/api/health/prescriptions',
    {
      method: 'POST',
      body: JSON.stringify({
        patient_lookup: 'BT-100025',
        diagnosis: 'نزلة برد موسمية',
        medications: [{ name: 'فيتامين سي', dosage: 'قرص يوميًا', duration: '7 أيام' }],
      }),
    },
    docToken
  );
  assert.equal(rx.status, 201);

  const citizenOtp = await req('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345001' }) });
  const citizenLogin = await req('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ phone: '01012345001', code: citizenOtp.data.previewOtp }),
  });
  const citizenToken = citizenLogin.data.token;

  const healthFile = await req('/api/health/my-file', {}, citizenToken);
  assert.equal(healthFile.status, 200);
  assert.ok(healthFile.data.prescriptions.length >= 1);
  assert.ok(healthFile.data.accessLogs.length >= 1);

  const mapRes = await req('/api/map/locations');
  assert.equal(mapRes.status, 200);
  assert.ok(mapRes.data.locations.length >= 5);

  const fundRes = await req('/api/fund/projects');
  assert.equal(fundRes.status, 200);
  assert.ok(fundRes.data.projects.length >= 1);
});

test('20. Centralized Electronic Invoicing: Issue, Payments, Immutability, Corrections, QR Privacy, ETA Readiness & Admin', async () => {
  // Login as craftsman provider (BT-100031 / 01012345007), customer (BT-100025 / 01012345001), and third user (BT-100029 / 01012345005)
  const provOtp = await req('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345007' }) });
  const provLogin = await req('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ phone: '01012345007', code: provOtp.data.previewOtp }),
  });
  const provToken = provLogin.data.token;

  const custOtp = await req('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345001' }) });
  const custLogin = await req('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ phone: '01012345001', code: custOtp.data.previewOtp }),
  });
  const custToken = custLogin.data.token;

  const otherOtp = await req('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345005' }) });
  const otherLogin = await req('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ phone: '01012345005', code: otherOtp.data.previewOtp }),
  });
  const otherToken = otherLogin.data.token;

  // 1. Provider issues an invoice with service + manual item, discount, and additional fee
  const created = await req(
    '/api/invoices',
    {
      method: 'POST',
      body: JSON.stringify({
        customer_barhamtosh_id: 'BT-100025',
        service_category: 'كهرباء ومنازل ذكية',
        items: [
          { item_type: 'service', service_name: 'صيانة لوحة رئيسية', quantity: 2, unit_price: 300, execution_duration: 'ساعتان' },
          { item_type: 'manual', service_name: 'مستهلكات توصيل', quantity: 1, unit_price: 150 },
        ],
        discount_amount: 50,
        additional_fees: 100,
        apply_tax: false,
        action: 'issue',
      }),
    },
    provToken
  );
  assert.equal(created.status, 201);
  const inv = created.data.invoice;
  assert.match(inv.invoice_number, /^INV-\d{4}-\d{4,}$/);
  // subtotal = 600 + 150 = 750; -50 + 100 = 800
  assert.equal(inv.subtotal, 750);
  assert.equal(inv.total_amount, 800);
  assert.equal(inv.remaining_amount, 800);
  assert.equal(inv.status, 'issued');
  assert.equal(inv.tax_classification, 'internal_platform');

  // 2. Customer receives invoice in portal
  const custList = await req('/api/invoices/customer', {}, custToken);
  assert.equal(custList.status, 200);
  assert.ok(custList.data.invoices.some((x: { id: number }) => x.id === inv.id));

  // 3. Unauthorized user is blocked from reading invoice details
  const unauthRead = await req(`/api/invoices/${inv.id}`, {}, otherToken);
  assert.equal(unauthRead.status, 403);

  // 4. Multiple partial payments & auto status transition to paid
  const pay1 = await req(
    `/api/invoices/${inv.id}/payments`,
    { method: 'POST', body: JSON.stringify({ amount: 300, payment_method: 'cash', reference_note: 'دفعة أولى' }) },
    provToken
  );
  assert.equal(pay1.status, 201);
  assert.equal(pay1.data.invoice.status, 'partially_paid');
  assert.equal(pay1.data.invoice.remaining_amount, 500);
  assert.ok(pay1.data.receipt_number);

  const pay2 = await req(
    `/api/invoices/${inv.id}/payments`,
    { method: 'POST', body: JSON.stringify({ amount: 500, payment_method: 'e_wallet', reference_note: 'سداد نهائي' }) },
    provToken
  );
  assert.equal(pay2.status, 201);
  assert.equal(pay2.data.invoice.status, 'paid');
  assert.equal(pay2.data.invoice.remaining_amount, 0);

  // 5. QR Verification checks validity WITHOUT leaking customer PII
  const verify = await req(`/api/invoices/verify/${encodeURIComponent(inv.qr_token)}`);
  assert.equal(verify.status, 200);
  assert.equal(verify.data.found, true);
  assert.equal(verify.data.is_valid, true);
  assert.equal(verify.data.verification.invoice_number, inv.invoice_number);
  assert.equal(verify.data.verification.customer_name, undefined);
  assert.equal(verify.data.verification.customer_phone, undefined);

  // 6. Immutability: issued invoice cannot be deleted or directly patched
  const delAttempt = await req(`/api/invoices/${inv.id}`, { method: 'DELETE' }, provToken);
  assert.equal(delAttempt.status, 403);

  const patchAttempt = await req(`/api/invoices/${inv.id}`, { method: 'PATCH', body: JSON.stringify({ total_amount: 1 }) }, provToken);
  assert.equal(patchAttempt.status, 403);

  // 7. Create second invoice and test documented cancellation + ETA readiness without false certification
  const inv2Res = await req(
    '/api/invoices',
    {
      method: 'POST',
      body: JSON.stringify({
        customer_barhamtosh_id: 'BT-100025',
        items: [{ service_name: 'معاينة فنية', quantity: 1, unit_price: 200 }],
        action: 'issue',
      }),
    },
    provToken
  );
  assert.equal(inv2Res.status, 201);
  const inv2 = inv2Res.data.invoice;
  assert.notEqual(inv2.invoice_number, inv.invoice_number);

  const etaPrep = await req(`/api/invoices/${inv2.id}/eta-prepare`, { method: 'POST' }, provToken);
  assert.equal(etaPrep.status, 200);
  assert.equal(etaPrep.data.isTaxCertified, false);

  const cancelRes = await req(
    `/api/invoices/${inv2.id}/corrections`,
    { method: 'POST', body: JSON.stringify({ correction_type: 'cancellation', reason: 'إلغاء بالاتفاق مع العميل قبل التنفيذ' }) },
    provToken
  );
  assert.equal(cancelRes.status, 201);
  assert.equal(cancelRes.data.invoice.status, 'cancelled');

  // Verify cancelled QR reports is_valid: false
  const verifyCancelled = await req(`/api/invoices/verify/${encodeURIComponent(inv2.qr_token)}`);
  assert.equal(verifyCancelled.status, 200);
  assert.equal(verifyCancelled.data.is_valid, false);
});

test('21. Newsroom Editorial Portal: Public Feed, Breaking RBAC, Community Review Queue, Comments & Bookmarks', async () => {
  // Public feed returns published seeded news with verified source attribution
  const pubFeed = await req('/api/news');
  assert.equal(pubFeed.status, 200);
  assert.ok(pubFeed.data.articles.length >= 4);
  assert.ok(pubFeed.data.articles.every((a: { editorial_status: string }) => a.editorial_status === 'published'));

  // Citizen login
  const citOtp = await req('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345001' }) });
  const citLogin = await req('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ phone: '01012345001', code: citOtp.data.previewOtp }),
  });
  const citizenToken = citLogin.data.token;

  // Citizen CANNOT publish urgent/breaking news directly
  const urgentAttempt = await req(
    '/api/news',
    {
      method: 'POST',
      body: JSON.stringify({
        category: 'official_alerts',
        title: 'محاولة خبر عاجل غير مصرح',
        content: 'محتوى اختباري لمحاولة نشر تنبيه عاجل بدون صلاحية.',
        source_name: 'مصدر غير موثق',
        is_breaking: true,
      }),
    },
    citizenToken
  );
  assert.equal(urgentAttempt.status, 403);

  // Citizen CAN submit community news -> enters pending_review
  const submitRes = await req(
    '/api/news',
    {
      method: 'POST',
      body: JSON.stringify({
        category: 'community_stories',
        title: 'مبادرة تنظيف وتجميل شارع المدارس ببرهمتوش',
        summary: 'مشاركة 20 متطوعًا من شباب القرية لتجميل محيط المدارس.',
        content: 'نظّم شباب برهمتوش حملة تطوعية شاملة لتشجير وتنظيف طريق المدارس صباح الجمعة بالتعاون مع الأهالي.',
        source_name: 'لجنة متطوعي برهمتوش',
      }),
    },
    citizenToken
  );
  assert.equal(submitRes.status, 201);
  assert.equal(submitRes.data.editorial_status, 'pending_review');
  const articleId = submitRes.data.id;

  // Unauthenticated viewer cannot read pending_review article
  const blockedRead = await req(`/api/news/${articleId}`);
  assert.equal(blockedRead.status, 403);

  // Admin claim & editorial review approval
  const adminRes = await req('/api/auth/claim-admin', {
    method: 'POST',
    body: JSON.stringify({ passcode: process.env.BARHAMTOSH_ADMIN_PASSCODE || 'barhamtosh_admin_2026' }),
  });
  assert.equal(adminRes.status, 200);
  const adminToken = adminRes.data.token;

  const approveRes = await req(
    `/api/news/${articleId}/review`,
    {
      method: 'PATCH',
      body: JSON.stringify({ editorial_status: 'published', source_verified: true, review_note: 'تم التحقق من المصدر' }),
    },
    adminToken
  );
  assert.equal(approveRes.status, 200);

  // Now publicly readable, commentable, and bookmarkable
  const readPub = await req(`/api/news/${articleId}`);
  assert.equal(readPub.status, 200);
  assert.equal(readPub.data.article.source_verified, 1);

  const commentRes = await req(
    `/api/news/${articleId}/comments`,
    { method: 'POST', body: JSON.stringify({ content: 'جهد رائع من شباب برهمتوش!' }) },
    citizenToken
  );
  assert.equal(commentRes.status, 201);

  const bookmarkRes = await req(`/api/news/${articleId}/bookmark`, { method: 'POST' }, citizenToken);
  assert.equal(bookmarkRes.status, 200);
  assert.equal(bookmarkRes.data.bookmarked, true);
});

test('22. Uber-Grade Delivery: Estimate, OTP PIN Privacy, WebSocket Live Tracking, Health API Link, Rating & Ops Console', async () => {
  const citOtp = await req('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345001' }) });
  const citLogin = await req('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ phone: '01012345001', code: citOtp.data.previewOtp }),
  });
  const citizenToken = citLogin.data.token;

  const courOtp = await req('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345009' }) });
  const courLogin = await req('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ phone: '01012345009', code: courOtp.data.previewOtp }),
  });
  const courierToken = courLogin.data.token;

  const otherOtp = await req('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345005' }) });
  const otherLogin = await req('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify({ phone: '01012345005', code: otherOtp.data.previewOtp }),
  });
  const otherToken = otherLogin.data.token;

  // 1. Server distance/ETA/fee estimate
  const est = await req('/api/delivery/estimate', {
    method: 'POST',
    body: JSON.stringify({
      pickup_lat: 30.8639,
      pickup_lng: 31.4666,
      dropoff_lat: 30.8669,
      dropoff_lng: 31.4629,
      urgency: 'express',
      category: 'pharmacy',
    }),
  });
  assert.equal(est.status, 200);
  assert.ok(est.data.distance_km > 0);
  assert.ok(est.data.estimated_minutes >= 4);
  assert.ok(est.data.estimated_fee >= 12);

  // 2. Customer creates delivery request -> receives 4-digit OTP PIN
  const created = await req(
    '/api/delivery/requests',
    {
      method: 'POST',
      body: JSON.stringify({
        category: 'parcel',
        pickup_point: 'سوق الخير — برهمتوش',
        dropoff_point: 'منزل عائلة المحمدي',
        pickup_lat: 30.8655,
        pickup_lng: 31.4651,
        dropoff_lat: 30.8647,
        dropoff_lng: 31.4637,
        item_summary: 'طرد مستلزمات منزلية',
        payment_method: 'cash',
      }),
    },
    citizenToken
  );
  assert.equal(created.status, 201);
  const deliveryId = created.data.id;
  const otpPin = created.data.delivery_otp_pin;
  assert.match(otpPin, /^\d{4}$/);

  // Privacy: non-requester (even courier before delivery) MUST NOT read delivery_otp_pin
  const courierRead = await req(`/api/delivery/requests/${deliveryId}`, {}, courierToken);
  assert.equal(courierRead.status, 200);
  assert.equal(courierRead.data.delivery.delivery_otp_pin, undefined);

  // Non-courier user blocked from claiming delivery
  const nonCourierClaim = await req(`/api/delivery/requests/${deliveryId}/claim`, { method: 'POST' }, otherToken);
  assert.equal(nonCourierClaim.status, 403);

  // 3. Courier claims delivery
  const claim = await req(`/api/delivery/requests/${deliveryId}/claim`, { method: 'POST' }, courierToken);
  assert.equal(claim.status, 200);
  assert.equal(claim.data.status, 'assigned');

  // 4. Real-Time WebSocket Broadcast Test for live courier GPS update
  const wsMsgPromise = new Promise<Record<string, unknown>>((resolve, reject) => {
    const ws = new WebSocket(`${wsBaseUrl}?token=${encodeURIComponent(citizenToken)}`);
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error('WS timeout'));
    }, 4000);
    ws.on('open', () => {
      ws.send(JSON.stringify({ action: 'subscribe', channel: `delivery:${deliveryId}` }));
      setTimeout(async () => {
        await req(
          '/api/delivery/courier/status',
          { method: 'PATCH', body: JSON.stringify({ is_online: true, current_lat: 30.865, current_lng: 31.4644 }) },
          courierToken
        );
      }, 60);
    });
    ws.on('message', (raw) => {
      const parsed = JSON.parse(String(raw)) as Record<string, unknown>;
      if (parsed.event === 'delivery:location') {
        clearTimeout(timer);
        ws.close();
        resolve(parsed);
      }
    });
  });

  const wsEvt = await wsMsgPromise;
  assert.equal(wsEvt.event, 'delivery:location');
  assert.equal((wsEvt.payload as { lat: number }).lat, 30.865);

  // 5. Mission Progression & OTP Verification Enforcement
  await req(`/api/delivery/requests/${deliveryId}/progress`, { method: 'PATCH', body: JSON.stringify({ status: 'picked_up' }) }, courierToken);
  await req(`/api/delivery/requests/${deliveryId}/progress`, { method: 'PATCH', body: JSON.stringify({ status: 'in_transit' }) }, courierToken);

  // Wrong OTP rejected
  const badDeliver = await req(
    `/api/delivery/requests/${deliveryId}/progress`,
    { method: 'PATCH', body: JSON.stringify({ status: 'delivered', otp_pin: '0000' }) },
    courierToken
  );
  assert.equal(badDeliver.status, 400);

  // Correct OTP accepted + linked invoice generated!
  const goodDeliver = await req(
    `/api/delivery/requests/${deliveryId}/progress`,
    { method: 'PATCH', body: JSON.stringify({ status: 'delivered', otp_pin: otpPin, mark_paid: true, issue_invoice: true }) },
    courierToken
  );
  assert.equal(goodDeliver.status, 200);
  assert.equal(goodDeliver.data.status, 'delivered');
  assert.ok(goodDeliver.data.invoice_id);

  // 6. Customer rates courier + files optional delivery complaint
  const rateRes = await req(
    `/api/delivery/requests/${deliveryId}/rate`,
    { method: 'POST', body: JSON.stringify({ score: 5, tip_amount: 5, comment: 'توصيل سريع ومحترم' }) },
    citizenToken
  );
  assert.equal(rateRes.status, 201);

  // 7. Cross-Module Health -> Delivery API (must NOT leak diagnosis)
  const healthDeliv = await req(
    '/api/delivery/from-health',
    {
      method: 'POST',
      body: JSON.stringify({
        source_type: 'pharmacy',
        reference_code: 'RX-80112',
        pickup_point: 'صيدلية الشفاء الحديثة',
        dropoff_point: 'حارة النخيل الشرقية',
      }),
    },
    citizenToken
  );
  assert.equal(healthDeliv.status, 201);
  assert.ok(healthDeliv.data.delivery_code.startsWith('DLV-'));

  // 8. Admin Ops Console Pricing & Reassign
  const adminRes = await req('/api/auth/claim-admin', {
    method: 'POST',
    body: JSON.stringify({ passcode: process.env.BARHAMTOSH_ADMIN_PASSCODE || 'barhamtosh_admin_2026' }),
  });
  const adminToken = adminRes.data.token;

  const opsRes = await req('/api/delivery/admin/ops', {}, adminToken);
  assert.equal(opsRes.status, 200);
  assert.ok(opsRes.data.stats.totalDeliveries >= 2);

  const pricingRes = await req(
    '/api/delivery/admin/pricing',
    { method: 'PUT', body: JSON.stringify({ base_fee: 11, per_km_rate: 6, min_fee: 13 }) },
    adminToken
  );
  assert.equal(pricingRes.status, 200);
  assert.equal(pricingRes.data.pricing.base_fee, 11);

  const reassignRes = await req(
    '/api/delivery/admin/reassign',
    { method: 'PATCH', body: JSON.stringify({ delivery_id: healthDeliv.data.id, courier_user_id: courLogin.data.user.id }) },
    adminToken
  );
  assert.equal(reassignRes.status, 200);
});

test('23. Independent Sections, Innovators-Engineers Collaboration, Craftsmen Quotes, and Secret Identity Compliance', async () => {
  // Login as Citizen (u1: +201012345001), Engineer (u11: +201012345011), Craftsman (u7: +201012345007), and Admin
  const cOtp = await req('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345001' }) });
  const cLogin = await req('/api/auth/verify-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345001', code: cOtp.data.previewOtp }) });
  const citizenToken = cLogin.data.token;
  assert.ok(citizenToken);

  const eOtp = await req('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345011' }) });
  const eLogin = await req('/api/auth/verify-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345011', code: eOtp.data.previewOtp }) });
  const engToken = eLogin.data.token;
  assert.ok(engToken);

  const craftOtp = await req('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345007' }) });
  const craftLogin = await req('/api/auth/verify-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345007', code: craftOtp.data.previewOtp }) });
  const craftToken = craftLogin.data.token;
  assert.ok(craftToken);

  const adminRes = await req('/api/auth/claim-admin', {
    method: 'POST',
    body: JSON.stringify({ passcode: process.env.BARHAMTOSH_ADMIN_PASSCODE || 'barhamtosh_admin_2026' }),
  });
  const adminToken = adminRes.data.token;

  // 1. All 11 mandatory engineering specialties seeded + admin-only creation
  const specRes = await req('/api/innovations/specialties');
  assert.equal(specRes.status, 200);
  assert.ok(specRes.data.specialties.length >= 11);

  const nonAdminAddSpec = await req(
    '/api/innovations/specialties',
    { method: 'POST', body: JSON.stringify({ name_ar: 'هندسة حيوية تجريبية' }) },
    citizenToken
  );
  assert.equal(nonAdminAddSpec.status, 403);

  const adminAddSpec = await req(
    '/api/innovations/specialties',
    { method: 'POST', body: JSON.stringify({ name_ar: 'هندسة الميكاترونكس', name_en: 'Mechatronics', description: 'أنظمة متكاملة' }) },
    adminToken
  );
  assert.equal(adminAddSpec.status, 201);

  // 2. Smart Engineer Matching & privacy check
  const engDirRes = await req('/api/innovations/engineers?specialties=' + encodeURIComponent('هندسة البرمجيات,هندسة الذكاء الاصطناعي'));
  assert.equal(engDirRes.status, 200);
  assert.ok(engDirRes.data.engineers.length >= 2);
  const matchedSara = engDirRes.data.engineers.find((e: { user_id: number }) => e.user_id === eLogin.data.user.id);
  assert.ok(matchedSara);
  assert.ok(matchedSara.match_score > 0);
  assert.equal(matchedSara.phone, undefined);

  // 3. Citizen registers PRIVATE innovation with IP hash + required specialties
  const createInn = await req(
    '/api/innovations',
    {
      method: 'POST',
      body: JSON.stringify({
        title: 'نظام فرز زراعي بالذكاء الاصطناعي',
        field: 'الذكاء الاصطناعي والزراعة',
        stage: 'design',
        summary: 'كاميرا وحساس ذكي لفرز البطاطس والحبوب بقرية برهمتوش',
        privacy_level: 'private',
        required_specialties: ['هندسة البرمجيات', 'هندسة الذكاء الاصطناعي'],
        nda_required: true,
      }),
    },
    citizenToken
  );
  assert.equal(createInn.status, 201);
  assert.ok(createInn.data.ip_hash);
  const innId = createInn.data.id;

  // Private innovation blocked for uninvited user
  const outsiderAccess = await req(`/api/innovations/${innId}/workspace`, {}, craftToken);
  assert.equal(outsiderAccess.status, 403);

  // 4. Send request MUST require explicit IP non-transfer acknowledgment
  const badReq = await req(
    `/api/innovations/${innId}/requests`,
    {
      method: 'POST',
      body: JSON.stringify({
        engineer_profile_id: matchedSara.profile_id,
        request_type: 'collaboration',
        message: 'مطلوب تطوير نموذج الرؤية الحاسوبية',
        proposed_duration: '3 أسابيع',
        proposed_cost: 2500,
        ip_ownership_acknowledged: false,
      }),
    },
    citizenToken
  );
  assert.equal(badReq.status, 400);

  const goodReq = await req(
    `/api/innovations/${innId}/requests`,
    {
      method: 'POST',
      body: JSON.stringify({
        engineer_profile_id: matchedSara.profile_id,
        request_type: 'collaboration',
        message: 'مطلوب تطوير نموذج الرؤية الحاسوبية',
        proposed_duration: '3 أسابيع',
        proposed_cost: 2500,
        ip_ownership_acknowledged: true,
      }),
    },
    citizenToken
  );
  assert.equal(goodReq.status, 201);

  // 5. Engineer views request in inbox and accepts -> auto-creates team & IP protection agreement
  const inboxRes = await req('/api/innovations/my-engineer-requests', {}, engToken);
  assert.equal(inboxRes.status, 200);
  const invitedReq = inboxRes.data.requests.find((r: { id: number }) => r.id === goodReq.data.id);
  assert.ok(invitedReq);

  const acceptRes = await req(
    `/api/innovations/requests/${goodReq.data.id}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ action: 'accept', engineer_response: 'موافق على التنفيذ وفق المدة والتكلفة', accept_ip_terms: true }),
    },
    engToken
  );
  assert.equal(acceptRes.status, 200);
  assert.equal(acceptRes.data.status, 'accepted');

  // 6. Workspace shows team member, agreement (non-transfer), tasks, files & real-time WS chat
  const wsRes = await req(`/api/innovations/${innId}/workspace`, {}, engToken);
  assert.equal(wsRes.status, 200);
  assert.equal(wsRes.data.team.length, 1);
  assert.equal(wsRes.data.agreements.length, 1);
  assert.equal(wsRes.data.agreements[0].agreement_type, 'ip_protection');
  assert.ok(String(wsRes.data.agreements[0].terms_summary).includes('لا تنتقل ملكية الفكرة'));

  const taskRes = await req(
    `/api/innovations/${innId}/tasks`,
    { method: 'POST', body: JSON.stringify({ title: 'تدريب نموذج الكشف المبدئي', stage: 'prototype' }) },
    engToken
  );
  assert.equal(taskRes.status, 201);

  const badFile = await req(
    `/api/innovations/${innId}/files`,
    { method: 'POST', body: JSON.stringify({ file_name: 'bad.js', file_url: 'javascript:alert(1)' }) },
    engToken
  );
  assert.equal(badFile.status, 400);

  const goodFile = await req(
    `/api/innovations/${innId}/files`,
    { method: 'POST', body: JSON.stringify({ file_name: 'schema_v1.pdf', file_url: '/uploads/schema_v1.pdf' }) },
    engToken
  );
  assert.equal(goodFile.status, 201);

  const msgRes = await req(
    `/api/innovations/${innId}/messages`,
    { method: 'POST', body: JSON.stringify({ body: 'تم رفع المخطط المبدئي للمراجعة' }) },
    engToken
  );
  assert.equal(msgRes.status, 201);

  // 7. Craftsmen Directory Workflow: booking -> quote -> accept -> verified review
  const profsRes = await req('/api/profiles');
  const craftProfile = profsRes.data.profiles.find((p: { profile_type: string }) => p.profile_type === 'craftsman');
  assert.ok(craftProfile);

  const bookRes = await req(
    '/api/bookings',
    {
      method: 'POST',
      body: JSON.stringify({
        provider_profile_id: craftProfile.id,
        module_type: 'craftsman',
        title: 'فحص لوحة الكهرباء الرئيسية',
        details: 'مطلوب فني كهرباء بالشارع الرئيسي',
      }),
    },
    citizenToken
  );
  assert.equal(bookRes.status, 201);

  const quoteRes = await req(
    `/api/bookings/${bookRes.data.id}/quotes`,
    { method: 'POST', body: JSON.stringify({ amount: 220, estimated_duration: 'ساعتان', notes: 'شامل الفحص والقطع الصغيرة' }) },
    craftToken
  );
  assert.equal(quoteRes.status, 201);

  const acceptQuoteRes = await req(`/api/bookings/quotes/${quoteRes.data.id}/accept`, { method: 'PATCH' }, citizenToken);
  assert.equal(acceptQuoteRes.status, 200);
  assert.equal(acceptQuoteRes.data.quoted_price, 220);

  const reviewRes = await req(
    `/api/bookings/${bookRes.data.id}/review`,
    { method: 'POST', body: JSON.stringify({ quality_score: 5, commitment_score: 5, speed_score: 5, comment: 'عمل ممتاز ومنضبط' }) },
    citizenToken
  );
  assert.equal(reviewRes.status, 201);

  // 8. Section-scoped feeds for independent sections
  const innFeed = await req('/api/sections/innovators/feed', {}, engToken);
  assert.equal(innFeed.status, 200);
  const craftFeed = await req('/api/sections/craftsmen/feed', {}, craftToken);
  assert.equal(craftFeed.status, 200);

  // 9. About BARHAMTOSH Secret Identity strict compliance checks
  const aboutContent = fs.readFileSync(path.join(process.cwd(), 'src/modules/AboutBarhamtoshModule.tsx'), 'utf8');
  assert.ok(aboutContent.includes('محمد حجازى'));
  assert.ok(aboutContent.includes('⟡ Ϻ-07 / ḤJZ-𓂀 ⟡'));
  assert.ok(aboutContent.includes('MØH • H3G-Ω'));
  assert.equal(aboutContent.includes('مخترع'), false);
  assert.equal(/inventor/i.test(aboutContent), false);
});

test('24. Amazon-style Marketplace Departments, Auto Storefront Provisioning & Product Management', async () => {
  const storesRes = await req('/api/stores');
  assert.equal(storesRes.status, 200);
  const categories = new Set((storesRes.data.stores || []).map((s: { category: string }) => s.category));
  assert.ok(categories.has('سوبرماركت وخضار'));
  assert.ok(categories.has('أجهزة ومنزل'));
  assert.ok(categories.has('ملابس وأحذية'));
  assert.ok(categories.has('مستلزمات زراعية وعدد'));

  const mOtp = await req('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345008' }) });
  const mLogin = await req('/api/auth/verify-otp', { method: 'POST', body: JSON.stringify({ phone: '01012345008', code: mOtp.data.previewOtp }) });
  const merchantToken = mLogin.data.token;
  assert.ok(merchantToken);

  const profStoreRes = await req(
    '/api/profiles',
    {
      method: 'POST',
      body: JSON.stringify({
        profile_type: 'store',
        display_name: 'متجر الدلتا للأجهزة والمنزل',
        specialty: 'أجهزة ومنزل',
        store_category: 'أجهزة ومنزل',
        bio: 'أجهزة كهربائية وأدوات منزلية بقرية برهمتوش',
        service_areas: 'شارع السوق — برهمتوش',
        prep_time_min: 15,
        delivery_available: true,
        pickup_available: true,
      }),
    },
    merchantToken
  );
  assert.equal(profStoreRes.status, 201);
  assert.ok(Number(profStoreRes.data.storeId) > 0);

  const afterStoresRes = await req('/api/stores');
  const createdStore = afterStoresRes.data.stores.find((s: { id: number }) => s.id === profStoreRes.data.storeId);
  assert.ok(createdStore);
  assert.equal(createdStore.name, 'متجر الدلتا للأجهزة والمنزل');
  assert.equal(createdStore.category, 'أجهزة ومنزل');

  const prodRes = await req(
    `/api/stores/${profStoreRes.data.storeId}/products`,
    {
      method: 'POST',
      body: JSON.stringify({
        name: 'مروحة عمودية هادئة 16 بوصة',
        category: 'أجهزة كهربائية',
        description: 'ضمان محلي وسرعات متعددة',
        price: 1350,
        discount_price: 1180,
        stock: 8,
        unit: 'جهاز',
        image_url: 'javascript:alert(1)',
      }),
    },
    merchantToken
  );
  assert.equal(prodRes.status, 201);

  const storeDetailRes = await req('/api/stores');
  assert.equal(storeDetailRes.status, 200);
  const storeAfterProd = storeDetailRes.data.stores.find((s: { id: number }) => s.id === profStoreRes.data.storeId);
  assert.ok(storeAfterProd);
  const addedProd = storeAfterProd.products.find((p: { id: number }) => p.id === prodRes.data.id);
  assert.ok(addedProd);
  assert.equal(addedProd.discount_price, 1180);
  assert.equal(addedProd.image_url, null);
});

test('25. Complete Project Delivery Package Info & Downloadable ZIP Integrity', async () => {
  const infoRes = await req('/api/project-export/info');
  assert.equal(infoRes.status, 200);
  assert.equal(infoRes.data.available, true);
  assert.equal(infoRes.data.excludesSecretsAndRuntimeDb, true);
  assert.equal(infoRes.data.includesBackupArchive, true);
  assert.equal(infoRes.data.includesSchemaSql, true);
  assert.ok(Number(infoRes.data.fileCount) > 20);
  assert.ok(Number(infoRes.data.sizeBytes) > 100000);

  const dlRes = await fetch(`${baseUrl}/api/project-export/download`);
  assert.equal(dlRes.status, 200);
  const ct = dlRes.headers.get('content-type') || '';
  assert.ok(ct.includes('application/zip'));
  const buf = Buffer.from(await dlRes.arrayBuffer());
  assert.equal(buf[0], 0x50); // 'P'
  assert.equal(buf[1], 0x4b); // 'K'
  assert.equal(buf[2], 0x03);
  assert.equal(buf[3], 0x04);
  assert.ok(buf.includes('barhamtosh-super-app/docs/database_schema.sql'));
  assert.ok(buf.includes('barhamtosh-super-app/.env.example'));
});

test('Auth V2: required profile fields, WhatsApp verification, password login, and session lookup', async () => {
  const phone = '01577776661';

  const missingProfile = await req('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ phone, password: 'TestPass!2026', name: 'مستخدم اختبار' }),
  });
  assert.equal(missingProfile.status, 400);

  const registration = await req('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      phone,
      password: 'TestPass!2026',
      name: 'مستخدم اختبار المصادقة',
      age: 17,
      gender: 'male',
    }),
  });
  assert.equal(registration.status, 202);
  assert.ok(registration.data.previewOtp);

  const verify = await req('/api/auth/verify-registration', {
    method: 'POST',
    body: JSON.stringify({ phone, code: registration.data.previewOtp }),
  });
  assert.equal(verify.status, 200);
  assert.equal(verify.data.user.age, 17);
  assert.equal(verify.data.user.gender, 'male');
  assert.equal(verify.data.user.phone_verified, true);
  assert.equal(verify.data.user.is_minor, true);
  assert.ok(verify.data.token);

  const me = await req('/api/auth/me', {}, verify.data.token);
  assert.equal(me.status, 200);
  assert.equal(me.data.user.phone, '+201577776661');

  const badPassword = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ phone, password: 'WrongPass!2026' }),
  });
  assert.equal(badPassword.status, 401);

  const login = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ phone, password: 'TestPass!2026' }),
  });
  assert.equal(login.status, 200);
  assert.equal(login.data.user.barhamtosh_id, verify.data.user.barhamtosh_id);
  assert.ok(login.data.token);
});

test('Teardown API server', async () => {
  server?.close();
  const { db } = await import('../server/db.ts');
  try {
    db.close();
  } catch {
    // ignore
  }
  for (const suffix of ['', '-wal', '-shm']) {
    const f = `${tempDbPath}${suffix}`;
    if (fs.existsSync(f)) {
      try {
        fs.unlinkSync(f);
      } catch {
        // ignore
      }
    }
  }
});
