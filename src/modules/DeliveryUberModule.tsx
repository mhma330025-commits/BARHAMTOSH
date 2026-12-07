import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Bike, MapPin, Navigation, ShieldCheck, Clock, Star, CheckCircle2,
  AlertTriangle, Package, FileText, Radio, Sliders, RefreshCw, KeyRound
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { subscribeRealtimeChannels } from '../lib/wsClient';
import { CourierLiveRecord, DeliveryQuote, DeliveryRequestRecord, NavTabId, User } from '../types';

interface Props {
  user: User | null;
  onOpenAuth: () => void;
  onNavigate?: (tab: NavTabId) => void;
}

const VILLAGE_CENTER: [number, number] = [30.8652, 31.4648];

const STATUS_AR: Record<string, string> = {
  open: 'بانتظار المندوب',
  assigned: 'تم تعيين المندوب',
  accepted: 'تم القبول',
  en_route_pickup: 'في الطريق للاستلام',
  picked_up: 'تم الاستلام من المرسل',
  in_transit: 'في الطريق للعميل',
  arrived: 'وصل لنقطة التسليم',
  delivered: 'تم التسليم بنجاح',
  cancelled: 'ملغي',
};

const QUICK_LANDMARKS = [
  { name: 'سوق الخير — ميدان المسجد الكبير', lat: 30.8655, lng: 31.4651 },
  { name: 'صيدلية الشفاء الحديثة — شارع المستوصف', lat: 30.8639, lng: 31.4666 },
  { name: 'مدرسة برهمتوش الإعدادية — شارع المدارس', lat: 30.8669, lng: 31.4629 },
  { name: 'منزل عائلة المحمدي — حارة النخيل الشرقية', lat: 30.8647, lng: 31.4637 },
  { name: 'موقف السنبلاوين والمنصورة — المدخل الشرقي', lat: 30.8661, lng: 31.4682 },
];

export const DeliveryUberModule: React.FC<Props> = ({ user, onOpenAuth, onNavigate }) => {
  const [viewMode, setViewMode] = useState<'customer' | 'courier' | 'ops'>('customer');
  const [deliveries, setDeliveries] = useState<DeliveryRequestRecord[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [activeDelivery, setActiveDelivery] = useState<DeliveryRequestRecord | null>(null);
  const [liveCouriers, setLiveCouriers] = useState<CourierLiveRecord[]>([]);
  const [myCourierStats, setMyCourierStats] = useState<{
    total_earnings: number;
    completed_count: number;
    total_tips: number;
    status: CourierLiveRecord | null;
  } | null>(null);

  // Customer Order Builder State
  const [category, setCategory] = useState('pharmacy');
  const [urgency, setUrgency] = useState<'standard' | 'express'>('standard');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'e_wallet' | 'bank_transfer'>('cash');
  const [pickupPoint, setPickupPoint] = useState(QUICK_LANDMARKS[1].name);
  const [pickupLat, setPickupLat] = useState(QUICK_LANDMARKS[1].lat);
  const [pickupLng, setPickupLng] = useState(QUICK_LANDMARKS[1].lng);
  const [dropoffPoint, setDropoffPoint] = useState(QUICK_LANDMARKS[3].name);
  const [dropoffLat, setDropoffLat] = useState(QUICK_LANDMARKS[3].lat);
  const [dropoffLng, setDropoffLng] = useState(QUICK_LANDMARKS[3].lng);
  const [itemSummary, setItemSummary] = useState('');
  const [mapClickMode, setMapClickMode] = useState<'pickup' | 'dropoff' | 'courier_gps'>('dropoff');
  const [quote, setQuote] = useState<DeliveryQuote | null>(null);

  // Customer Rating & Complaint State
  const [rateScore, setRateScore] = useState(5);
  const [rateTip, setRateTip] = useState('0');
  const [rateComment, setRateComment] = useState('');
  const [complaintText, setComplaintText] = useState('');

  // Courier Actions State
  const [bidFeeMap, setBidFeeMap] = useState<Record<number, string>>({});
  const [otpInputMap, setOtpInputMap] = useState<Record<number, string>>({});
  const [issueInvoiceOnDeliver, setIssueInvoiceOnDeliver] = useState(true);

  // Admin Fleet Ops State
  const [opsData, setOpsData] = useState<{
    pricing: { base_fee: number; per_km_rate: number; express_multiplier: number; min_fee: number; avg_speed_kmh: number };
    couriers: Array<Record<string, unknown>>;
    activeDeliveries: DeliveryRequestRecord[];
    disputes: Array<Record<string, unknown>>;
    stats: { totalDeliveries: number; activeCount: number; deliveredCount: number; onlineCouriers: number };
  } | null>(null);
  const [reassignMap, setReassignMap] = useState<Record<number, string>>({});

  const [notice, setNotice] = useState<string | null>(null);

  // Leaflet Map Refs
  const mapRef = useRef<HTMLDivElement | null>(null);
  const mapInst = useRef<L.Map | null>(null);
  const layerGroup = useRef<L.LayerGroup | null>(null);

  const loadAll = async () => {
    try {
      const [dlvRes, courRes] = await Promise.all([
        apiFetch<{ deliveries: DeliveryRequestRecord[] }>('/api/delivery/requests', {}, true),
        apiFetch<{ couriers: CourierLiveRecord[]; myCourierStats: typeof myCourierStats }>('/api/delivery/couriers/live', {}, true),
      ]);
      const list = dlvRes.deliveries || [];
      setDeliveries(list);
      setLiveCouriers(courRes.couriers || []);
      setMyCourierStats(courRes.myCourierStats || null);

      const targetId = selectedId || list[0]?.id || null;
      if (targetId) {
        setSelectedId(targetId);
        const det = await apiFetch<{ delivery: DeliveryRequestRecord }>(`/api/delivery/requests/${targetId}`, {}, true);
        setActiveDelivery(det.delivery);
      }
    } catch {
      // ignore offline
    }
  };

  const loadOps = async () => {
    if (!user || (user.role !== 'admin' && user.role !== 'health_director')) return;
    try {
      const res = await apiFetch<NonNullable<typeof opsData>>('/api/delivery/admin/ops');
      setOpsData(res);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadAll();
  }, [user]);

  useEffect(() => {
    if (viewMode === 'ops') {
      loadOps();
    }
  }, [viewMode, user]);

  // Estimate Quote automatically whenever coordinates / category / urgency change
  useEffect(() => {
    apiFetch<DeliveryQuote>('/api/delivery/estimate', {
      method: 'POST',
      body: JSON.stringify({
        pickup_lat: pickupLat,
        pickup_lng: pickupLng,
        dropoff_lat: dropoffLat,
        dropoff_lng: dropoffLng,
        urgency,
        category,
      }),
    })
      .then((q) => setQuote(q))
      .catch(() => {});
  }, [pickupLat, pickupLng, dropoffLat, dropoffLng, urgency, category]);

  // Real-time WebSocket subscriptions
  useEffect(() => {
    const channels = ['fleet:ops'];
    if (selectedId) channels.push(`delivery:${selectedId}`);
    return subscribeRealtimeChannels(channels, (msg) => {
      if (msg.event === 'delivery:location' && msg.payload) {
        const lat = Number(msg.payload.lat);
        const lng = Number(msg.payload.lng);
        setActiveDelivery((prev) =>
          prev && prev.id === Number(msg.payload?.deliveryId)
            ? { ...prev, courier_lat: lat, courier_lng: lng }
            : prev
        );
      } else if (msg.event === 'delivery:status' || msg.event === 'delivery:new_request' || msg.event === 'courier:location') {
        loadAll();
        if (viewMode === 'ops') loadOps();
      }
    });
  }, [selectedId, viewMode]);

  // Initialize Leaflet Map
  useEffect(() => {
    if (!mapRef.current || mapInst.current) return;
    const map = L.map(mapRef.current, { center: VILLAGE_CENTER, zoom: 16 });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap · برهمتوش',
      maxZoom: 19,
    }).addTo(map);
    const group = L.layerGroup().addTo(map);
    mapInst.current = map;
    layerGroup.current = group;

    setTimeout(() => map.invalidateSize(), 200);

    return () => {
      map.remove();
      mapInst.current = null;
      layerGroup.current = null;
    };
  }, []);

  // Attach map click handler based on active mode
  useEffect(() => {
    const map = mapInst.current;
    if (!map) return;
    const handler = async (e: L.LeafletMouseEvent) => {
      const lat = Number(e.latlng.lat.toFixed(6));
      const lng = Number(e.latlng.lng.toFixed(6));
      if (viewMode === 'courier' || mapClickMode === 'courier_gps') {
        if (!user) return onOpenAuth();
        try {
          await apiFetch('/api/delivery/courier/status', {
            method: 'PATCH',
            body: JSON.stringify({ is_online: true, current_lat: lat, current_lng: lng }),
          });
          setNotice(`تم بث موقعك المباشر الجديد (${lat}, ${lng}) للعملاء ولوحة التشغيل.`);
          loadAll();
        } catch (err: unknown) {
          setNotice(err instanceof Error ? err.message : 'يتطلب ملف مندوب بالغ مرخص');
        }
        return;
      }
      if (mapClickMode === 'pickup') {
        setPickupLat(lat);
        setPickupLng(lng);
        setPickupPoint(`نقطة استلام محددة على الخريطة (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
      } else {
        setDropoffLat(lat);
        setDropoffLng(lng);
        setDropoffPoint(`نقطة تسليم محددة على الخريطة (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
      }
    };
    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [viewMode, mapClickMode, user]);

  // Render map pins & live route
  useEffect(() => {
    const group = layerGroup.current;
    if (!group) return;
    group.clearLayers();

    // Draw Pickup/Dropoff for either active tracked delivery or customer builder
    const pLat = activeDelivery?.pickup_lat ?? pickupLat;
    const pLng = activeDelivery?.pickup_lng ?? pickupLng;
    const dLat = activeDelivery?.dropoff_lat ?? dropoffLat;
    const dLng = activeDelivery?.dropoff_lng ?? dropoffLng;

    L.circleMarker([pLat, pLng], {
      radius: 9,
      color: '#0F766E',
      fillColor: '#14B8A6',
      fillOpacity: 0.9,
      weight: 2,
    })
      .bindPopup(`<strong>نقطة الاستلام</strong><br/>${activeDelivery?.pickup_point || pickupPoint}`)
      .addTo(group);

    L.circleMarker([dLat, dLng], {
      radius: 9,
      color: '#B45309',
      fillColor: '#F59E0B',
      fillOpacity: 0.9,
      weight: 2,
    })
      .bindPopup(`<strong>نقطة التسليم</strong><br/>${activeDelivery?.dropoff_point || dropoffPoint}`)
      .addTo(group);

    L.polyline(
      [
        [pLat, pLng],
        [dLat, dLng],
      ],
      { color: '#0F766E', weight: 3, dashArray: '6 6' }
    ).addTo(group);

    // Draw online couriers
    liveCouriers.forEach((c) => {
      if (!c.current_lat || !c.current_lng) return;
      L.circleMarker([c.current_lat, c.current_lng], {
        radius: 8,
        color: '#0F172A',
        fillColor: '#38BDF8',
        fillOpacity: 0.95,
        weight: 2,
      })
        .bindPopup(`<strong>مندوب: ${c.name}</strong><br/>تقييم: ★ ${Number(c.rating_avg).toFixed(1)}`)
        .addTo(group);
    });

    // Active assigned courier location override
    if (activeDelivery?.courier_lat && activeDelivery?.courier_lng) {
      L.circleMarker([activeDelivery.courier_lat, activeDelivery.courier_lng], {
        radius: 11,
        color: '#FFFFFF',
        fillColor: '#0F172A',
        fillOpacity: 1,
        weight: 3,
      })
        .bindPopup(`<strong>موقع المندوب الحالي</strong><br/>${activeDelivery.courier_name || 'مندوب برهمتوش'}`)
        .addTo(group);
    }
  }, [activeDelivery, pickupLat, pickupLng, dropoffLat, dropoffLng, liveCouriers, pickupPoint, dropoffPoint]);

  const selectDelivery = async (id: number) => {
    setSelectedId(id);
    try {
      const res = await apiFetch<{ delivery: DeliveryRequestRecord }>(`/api/delivery/requests/${id}`, {}, true);
      setActiveDelivery(res.delivery);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Role View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-teal-700 dark:text-teal-400">
            <Bike className="h-4 w-4" />
            <span>منظومة برهمتوش الذكية للتوصيل المباشر</span>
            <span>·</span>
            <span>تتبع لحظي WebSocket</span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-extrabold text-slate-900 dark:text-white">
            التوصيل المباشر والتتبع الحي
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            حساب تلقائي للمسافة وزمن الوصول والتكلفة · رمز تسليم سري (OTP) · للمندوبين البالغين المرخصين فقط.
          </p>
        </div>

        <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {[
            { id: 'customer', label: 'واجهة العميل (طلب وتتبع)' },
            { id: 'courier', label: 'واجهة المندوب (تشغيل وأرباح)' },
            { id: 'ops', label: 'لوحة التشغيل الإدارية' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setViewMode(tab.id as typeof viewMode)}
              className={`min-h-[40px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                viewMode === tab.id
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button onClick={() => setNotice(null)} className="text-[11px] font-bold">إغلاق</button>
        </div>
      )}

      {/* Main Split Workspace: Left Controls (5 cols) + Right Live Map & Tracker (7 cols) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT CONTROL PANEL */}
        <div className="space-y-5 lg:col-span-5">
          {viewMode === 'customer' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!user) return onOpenAuth();
                try {
                  const res = await apiFetch<{ id: number; delivery_code: string; delivery_otp_pin: string }>('/api/delivery/requests', {
                    method: 'POST',
                    body: JSON.stringify({
                      category,
                      urgency,
                      payment_method: paymentMethod,
                      pickup_point: pickupPoint,
                      dropoff_point: dropoffPoint,
                      pickup_lat: pickupLat,
                      pickup_lng: pickupLng,
                      dropoff_lat: dropoffLat,
                      dropoff_lng: dropoffLng,
                      item_summary: itemSummary,
                    }),
                  });
                  setItemSummary('');
                  setNotice(`تم إنشاء طلب التوصيل ${res.delivery_code} · رمز التسليم السري الخاص بك: ${res.delivery_otp_pin}`);
                  await loadAll();
                  await selectDelivery(res.id);
                } catch (err: unknown) {
                  setNotice(err instanceof Error ? err.message : 'تعذر إنشاء طلب التوصيل');
                }
              }}
              className="space-y-3.5 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-display text-base font-bold">
                  <Package className="h-4 w-4 text-teal-600" />
                  إنشاء طلب توصيل جديد
                </h2>
                <div className="flex gap-1 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setMapClickMode('pickup')}
                    className={`rounded px-2 py-1 font-semibold ${mapClickMode === 'pickup' ? 'bg-teal-700 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}
                  >
                    نقر: استلام
                  </button>
                  <button
                    type="button"
                    onClick={() => setMapClickMode('dropoff')}
                    className={`rounded px-2 py-1 font-semibold ${mapClickMode === 'dropoff' ? 'bg-amber-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}
                  >
                    نقر: تسليم
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="pharmacy">صيدلية / دواء</option>
                  <option value="restaurant">مطعم / وجبة</option>
                  <option value="grocery">سوبرماركت وخضار</option>
                  <option value="bakery">مخبز</option>
                  <option value="parcel">طرد ومستندات</option>
                </select>
                <select
                  value={urgency}
                  onChange={(e) => setUrgency(e.target.value as 'standard' | 'express')}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="standard">توصيل عادي</option>
                  <option value="express">توصيل مستعجل (Express)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-slate-500">نقطة الاستلام (أو انقر على الخريطة):</label>
                <select
                  onChange={(e) => {
                    const lm = QUICK_LANDMARKS.find((l) => l.name === e.target.value);
                    if (lm) {
                      setPickupPoint(lm.name);
                      setPickupLat(lm.lat);
                      setPickupLng(lm.lng);
                    }
                  }}
                  value={QUICK_LANDMARKS.some((l) => l.name === pickupPoint) ? pickupPoint : ''}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">اختر معلمًا سريعًا للاستلام...</option>
                  {QUICK_LANDMARKS.map((l) => (
                    <option key={l.name} value={l.name}>{l.name}</option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={pickupPoint}
                  onChange={(e) => setPickupPoint(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-slate-500">نقطة التسليم (أو انقر على الخريطة):</label>
                <select
                  onChange={(e) => {
                    const lm = QUICK_LANDMARKS.find((l) => l.name === e.target.value);
                    if (lm) {
                      setDropoffPoint(lm.name);
                      setDropoffLat(lm.lat);
                      setDropoffLng(lm.lng);
                    }
                  }}
                  value={QUICK_LANDMARKS.some((l) => l.name === dropoffPoint) ? dropoffPoint : ''}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="">اختر معلمًا سريعًا للتسليم...</option>
                  {QUICK_LANDMARKS.map((l) => (
                    <option key={l.name} value={l.name}>{l.name}</option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={dropoffPoint}
                  onChange={(e) => setDropoffPoint(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <input
                type="text"
                required
                value={itemSummary}
                onChange={(e) => setItemSummary(e.target.value)}
                placeholder="وصف الشحنة أو الطلب (مثال: طلب أدوية / كرتونة فاكهة)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />

              {/* Transparent Server Quote Breakdown */}
              {quote && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950">
                  <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                    <span>التقدير المحسوب بالمسافة</span>
                    <span className="font-mono text-base text-teal-700 dark:text-teal-400 tabular-nums">
                      {quote.estimated_fee} ج.م
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
                    <span>المسافة: {quote.distance_km} كم</span>
                    <span>الوقت المتوقع: ~{quote.estimated_minutes} دقيقة</span>
                    <span>أساسي {quote.breakdown.base_fee} + مسافة {quote.breakdown.distance_fee}</span>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-600 dark:text-slate-300">وسيلة الدفع:</span>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="cash">نقدي عند التسليم</option>
                  <option value="e_wallet">محفظة إلكترونية</option>
                  <option value="bank_transfer">تحويل بنكي</option>
                </select>
              </div>

              <button
                type="submit"
                className="min-h-[44px] w-full rounded-xl bg-slate-900 py-3 text-xs font-bold text-white transition hover:bg-slate-800 dark:bg-teal-700"
              >
                تأكيد وطلب المندوب الآن
              </button>
            </form>
          )}

          {viewMode === 'courier' && (
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-display text-base font-bold">
                  <Radio className="h-4 w-4 text-teal-600" />
                  لوحة المندوب الميداني
                </h2>
                <button
                  onClick={async () => {
                    if (!user) return onOpenAuth();
                    const currentlyOnline = myCourierStats?.status?.is_online === 1;
                    try {
                      await apiFetch('/api/delivery/courier/status', {
                        method: 'PATCH',
                        body: JSON.stringify({ is_online: !currentlyOnline }),
                      });
                      setNotice(!currentlyOnline ? 'أنت متاح الآن لاستقبال طلبات التوصيل وبث الموقع.' : 'تم إيقاف استقبال الطلبات.');
                      loadAll();
                    } catch (err: unknown) {
                      setNotice(err instanceof Error ? err.message : 'التوصيل مقصور على حسابات المندوبين البالغين المرخصين');
                    }
                  }}
                  className={`rounded-lg px-3.5 py-2 text-xs font-bold text-white ${
                    myCourierStats?.status?.is_online === 1 ? 'bg-teal-700' : 'bg-slate-700'
                  }`}
                >
                  {myCourierStats?.status?.is_online === 1 ? 'متاح الآن (إيقاف)' : 'تفعيل التوفر (Online)'}
                </button>
              </div>

              <p className="text-[11px] leading-relaxed text-slate-500">
                انقر على أي نقطة في خريطة برهمتوش لتحديث موقعك الحي فورًا، أو اقبل أحد الطلبات المفتوحة بالأسفل. يُشترط ملف مندوب بالغ مرخص.
              </p>

              {myCourierStats && (
                <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-center dark:border-slate-800 dark:bg-slate-950">
                  <div>
                    <div className="text-[11px] text-slate-500">رحلات منجزة</div>
                    <div className="font-mono text-base font-extrabold tabular-nums">{myCourierStats.completed_count}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">أرباح التوصيل</div>
                    <div className="font-mono text-base font-extrabold text-teal-700 dark:text-teal-400 tabular-nums">
                      {myCourierStats.total_earnings} ج.م
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500">الإكراميات</div>
                    <div className="font-mono text-base font-extrabold text-amber-600 tabular-nums">
                      {myCourierStats.total_tips} ج.م
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="text-xs font-bold">الطلبات المتاحة للتوصيل ({deliveries.filter((d) => d.status === 'open').length})</div>
                {deliveries
                  .filter((d) => d.status === 'open')
                  .map((d) => (
                    <div key={d.id} className="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-teal-700 dark:text-teal-400">{d.delivery_code}</span>
                        <span className="font-mono font-bold tabular-nums">{d.estimated_fee || 15} ج.م · {d.distance_km || 0.5} كم</span>
                      </div>
                      <div className="mt-1 font-semibold">{d.item_summary}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        من: {d.pickup_point} ← إلى: {d.dropoff_point}
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <button
                          onClick={async () => {
                            if (!user) return onOpenAuth();
                            try {
                              await apiFetch(`/api/delivery/requests/${d.id}/claim`, { method: 'POST' });
                              setNotice(`تم التقاط الطلب ${d.delivery_code} — توجه الآن لنقطة الاستلام.`);
                              await loadAll();
                              await selectDelivery(d.id);
                            } catch (err: unknown) {
                              setNotice(err instanceof Error ? err.message : 'تعذر التقاط الطلب');
                            }
                          }}
                          className="rounded-lg bg-teal-700 px-3 py-1.5 text-[11px] font-bold text-white"
                        >
                          قبول وتنفيذ فوري ({d.estimated_fee || 15} ج.م)
                        </button>
                        <div className="flex flex-1 gap-1">
                          <input
                            type="number"
                            value={bidFeeMap[d.id] || ''}
                            onChange={(e) => setBidFeeMap({ ...bidFeeMap, [d.id]: e.target.value })}
                            placeholder="عرض آخر"
                            className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                          />
                          <button
                            onClick={async () => {
                              if (!user) return onOpenAuth();
                              try {
                                await apiFetch(`/api/delivery/requests/${d.id}/bid`, {
                                  method: 'POST',
                                  body: JSON.stringify({ proposed_fee: Number(bidFeeMap[d.id]) }),
                                });
                                setBidFeeMap({ ...bidFeeMap, [d.id]: '' });
                                setNotice('تم إرسال عرض التوصيل للعميل.');
                                loadAll();
                              } catch (err: unknown) {
                                setNotice(err instanceof Error ? err.message : 'تعذر تقديم العرض');
                              }
                            }}
                            className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-semibold dark:border-slate-700"
                          >
                            إرسال عرض
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {viewMode === 'ops' && (
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-display text-base font-bold">
                  <Sliders className="h-4 w-4 text-amber-600" />
                  لوحة تشغيل الأسطول والتسعير
                </h2>
                <button onClick={loadOps} className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                  <RefreshCw className="inline h-3.5 w-3.5" /> تحديث
                </button>
              </div>

              {!user || (user.role !== 'admin' && user.role !== 'health_director') ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                  لوحة التحكم الإدارية في التوزيع والتسعير مخصصة لإدارة المنصة المعتمدة.
                  <button onClick={onOpenAuth} className="mt-2 block rounded-lg bg-amber-600 px-3 py-1.5 font-bold text-white">
                    دخول مدير المنصة
                  </button>
                </div>
              ) : opsData ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-2.5 text-center">
                    <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">طلبات نشطة الآن</div>
                      <div className="font-mono text-lg font-extrabold text-teal-700 tabular-nums">{opsData.stats.activeCount}</div>
                    </div>
                    <div className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800">
                      <div className="text-[11px] text-slate-500">مندوبون متصلون</div>
                      <div className="font-mono text-lg font-extrabold text-amber-600 tabular-nums">{opsData.stats.onlineCouriers}</div>
                    </div>
                  </div>

                  {/* Pricing Config Editor */}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await apiFetch('/api/delivery/admin/pricing', {
                        method: 'PUT',
                        body: JSON.stringify(opsData.pricing),
                      });
                      setNotice('تم تحديث معادلة تسعير التوصيل على مستوى المنصة.');
                      loadOps();
                    }}
                    className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="font-bold">ضبط قواعد تسعير التوصيل</div>
                    <div className="grid grid-cols-3 gap-2">
                      <label className="block">
                        <span className="text-[10px] text-slate-500">الفتح (ج.م)</span>
                        <input
                          type="number"
                          value={opsData.pricing.base_fee}
                          onChange={(e) => setOpsData({ ...opsData, pricing: { ...opsData.pricing, base_fee: Number(e.target.value) } })}
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono dark:border-slate-700 dark:bg-slate-900"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] text-slate-500">سعر الكيلومتر</span>
                        <input
                          type="number"
                          value={opsData.pricing.per_km_rate}
                          onChange={(e) => setOpsData({ ...opsData, pricing: { ...opsData.pricing, per_km_rate: Number(e.target.value) } })}
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono dark:border-slate-700 dark:bg-slate-900"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] text-slate-500">الحد الأدنى</span>
                        <input
                          type="number"
                          value={opsData.pricing.min_fee}
                          onChange={(e) => setOpsData({ ...opsData, pricing: { ...opsData.pricing, min_fee: Number(e.target.value) } })}
                          className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono dark:border-slate-700 dark:bg-slate-900"
                        />
                      </label>
                    </div>
                    <button type="submit" className="w-full rounded-lg bg-slate-900 py-1.5 font-semibold text-white dark:bg-teal-700">
                      حفظ التسعير
                    </button>
                  </form>

                  {/* Manual Dispatch Reassignment */}
                  <div className="space-y-2">
                    <div className="text-xs font-bold">التوزيع اليدوي وإعادة الإسناد</div>
                    {opsData.activeDeliveries.slice(0, 5).map((d) => (
                      <div key={d.id} className="rounded-lg border border-slate-200 p-2.5 text-[11px] dark:border-slate-800">
                        <div className="flex items-center justify-between font-bold">
                          <span className="font-mono">{d.delivery_code}</span>
                          <span>{STATUS_AR[d.status] || d.status}</span>
                        </div>
                        <div className="mt-0.5 text-slate-500">{d.pickup_point} ← {d.dropoff_point}</div>
                        <div className="mt-2 flex gap-1.5">
                          <select
                            value={reassignMap[d.id] || ''}
                            onChange={(e) => setReassignMap({ ...reassignMap, [d.id]: e.target.value })}
                            className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
                          >
                            <option value="">اختر مندوبًا معتمدًا...</option>
                            {opsData.couriers.map((c) => (
                              <option key={Number(c.user_id)} value={Number(c.user_id)}>
                                {String(c.name)} ({Number(c.is_online) === 1 ? 'متصل' : 'غير متصل'})
                              </option>
                            ))}
                          </select>
                          <button
                            onClick={async () => {
                              if (!reassignMap[d.id]) return;
                              await apiFetch('/api/delivery/admin/reassign', {
                                method: 'PATCH',
                                body: JSON.stringify({ delivery_id: d.id, courier_user_id: Number(reassignMap[d.id]) }),
                              });
                              setNotice(`تم إسناد الطلب ${d.delivery_code} إداريًا.`);
                              loadOps();
                              loadAll();
                            }}
                            className="rounded bg-amber-600 px-2.5 py-1 font-bold text-white"
                          >
                            توزيع
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {/* Deliveries Selector List */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-display text-sm font-bold">الطلبات النشطة والسابقة ({deliveries.length})</h3>
            <div className="mt-2.5 max-h-64 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
              {deliveries.map((d) => (
                <button
                  key={d.id}
                  onClick={() => selectDelivery(d.id)}
                  className={`flex w-full items-center justify-between py-2.5 text-start text-xs transition ${
                    selectedId === d.id ? 'font-bold text-teal-700 dark:text-teal-400' : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="truncate">
                    <span className="font-mono">{d.delivery_code}</span> · {d.item_summary}
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-500">{STATUS_AR[d.status] || d.status}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT PANEL: LIVE LEAFLET MAP + ACTIVE ORDER TRACKING CARD */}
        <div className="space-y-5 lg:col-span-7">
          {/* Interactive Map */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 text-xs dark:border-slate-800">
              <div className="flex items-center gap-2 font-bold">
                <Navigation className="h-4 w-4 text-teal-600" />
                <span>خريطة التتبع الحية — برهمتوش</span>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-500">
                <span>● استلام</span>
                <span>● تسليم</span>
                <span>● مندوبون متصلون ({liveCouriers.length})</span>
              </div>
            </div>
            <div ref={mapRef} className="h-[340px] w-full" />
          </div>

          {/* Active Tracked Delivery Detail Card */}
          {activeDelivery && (
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-teal-700 dark:text-teal-400">{activeDelivery.delivery_code}</span>
                    <span>·</span>
                    <span className="font-semibold">{STATUS_AR[activeDelivery.status] || activeDelivery.status}</span>
                    {activeDelivery.source_module && activeDelivery.source_module !== 'direct' && (
                      <>
                        <span>·</span>
                        <span className="text-slate-500">مصدر موحد: {activeDelivery.source_module}</span>
                      </>
                    )}
                  </div>
                  <h3 className="mt-1 font-display text-base font-bold">{activeDelivery.item_summary}</h3>
                  <div className="mt-1 text-xs text-slate-500">
                    <MapPin className="inline h-3.5 w-3.5 text-teal-600" /> من: {activeDelivery.pickup_point} ← إلى: {activeDelivery.dropoff_point}
                  </div>
                </div>
                <div className="text-end text-xs tabular-nums">
                  <div className="font-mono text-lg font-extrabold text-slate-900 dark:text-white">
                    {activeDelivery.agreed_fee ?? activeDelivery.estimated_fee ?? 15} ج.م
                  </div>
                  <div className="text-[11px] text-slate-500">
                    <Clock className="inline h-3 w-3" /> {activeDelivery.distance_km || 0.5} كم · ~{activeDelivery.estimated_minutes || 6} د
                  </div>
                </div>
              </div>

              {/* Delivery OTP PIN for Requester */}
              {activeDelivery.delivery_otp_pin && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-amber-600" />
                    <span>رمز الاستلام السري الخاص بك (لا تسلمه للمندوب إلا عند استلام الشحنة):</span>
                  </div>
                  <span className="font-mono text-base font-extrabold tracking-widest tabular-nums">
                    {activeDelivery.delivery_otp_pin}
                  </span>
                </div>
              )}

              {/* Courier Bids awaiting Customer Acceptance */}
              {activeDelivery.status === 'open' && (activeDelivery.bids?.length || 0) > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-bold">عروض المندوبين المرخصين:</div>
                  {activeDelivery.bids!.map((b, i) => (
                    <div key={i} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-950">
                      <span>{String(b.courier_name)} · {Number(b.proposed_fee)} ج.م · {Number(b.eta_minutes)} دقيقة</span>
                      {user && user.id === activeDelivery.requester_user_id && (
                        <button
                          onClick={async () => {
                            await apiFetch(`/api/delivery/requests/${activeDelivery.id}/accept`, {
                              method: 'POST',
                              body: JSON.stringify({ bid_id: b.id }),
                            });
                            setNotice('تم قبول المندوب وتثبيت رسوم التوصيل.');
                            loadAll();
                          }}
                          className="rounded-lg bg-teal-700 px-3 py-1 font-bold text-white"
                        >
                          قبول وتثبيت
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Courier Mission Progression Controls */}
              {user &&
                (user.id === activeDelivery.accepted_courier_user_id || user.role === 'admin') &&
                !['open', 'delivered', 'cancelled'].includes(activeDelivery.status) && (
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                    <div className="text-xs font-bold">تحديث مرحلة التوصيل الميدانية:</div>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { st: 'en_route_pickup', label: 'في الطريق للاستلام' },
                        { st: 'picked_up', label: 'تم الاستلام من المرسل' },
                        { st: 'in_transit', label: 'في الطريق للعميل' },
                        { st: 'arrived', label: 'وصلت لنقطة التسليم' },
                      ].map((step) => (
                        <button
                          key={step.st}
                          onClick={async () => {
                            try {
                              await apiFetch(`/api/delivery/requests/${activeDelivery.id}/progress`, {
                                method: 'PATCH',
                                body: JSON.stringify({ status: step.st }),
                              });
                              setNotice(`تم تحديث الحالة إلى: ${step.label}`);
                              loadAll();
                            } catch (err: unknown) {
                              setNotice(err instanceof Error ? err.message : 'تعذر التحديث');
                            }
                          }}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                            activeDelivery.status === step.st
                              ? 'bg-teal-700 text-white'
                              : 'border border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                          }`}
                        >
                          {step.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                      <input
                        type="text"
                        maxLength={4}
                        value={otpInputMap[activeDelivery.id] || ''}
                        onChange={(e) => setOtpInputMap({ ...otpInputMap, [activeDelivery.id]: e.target.value })}
                        placeholder="أدخل رمز العميل (4 أرقام)"
                        className="w-44 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                      <label className="flex items-center gap-1.5 text-xs">
                        <input
                          type="checkbox"
                          checked={issueInvoiceOnDeliver}
                          onChange={(e) => setIssueInvoiceOnDeliver(e.target.checked)}
                        />
                        إصدار فاتورة إلكترونية وتحصيل
                      </label>
                      <button
                        onClick={async () => {
                          try {
                            const res = await apiFetch<{ invoice_id: number | null }>(
                              `/api/delivery/requests/${activeDelivery.id}/progress`,
                              {
                                method: 'PATCH',
                                body: JSON.stringify({
                                  status: 'delivered',
                                  otp_pin: otpInputMap[activeDelivery.id] || '',
                                  mark_paid: true,
                                  issue_invoice: issueInvoiceOnDeliver,
                                }),
                              }
                            );
                            setNotice(
                              res.invoice_id
                                ? 'تم تأكيد التسليم برمز OTP وإصدار الفاتورة الإلكترونية!'
                                : 'تم تأكيد التسليم بنجاح!'
                            );
                            loadAll();
                          } catch (err: unknown) {
                            setNotice(err instanceof Error ? err.message : 'رمز التسليم غير مطابق');
                          }
                        }}
                        className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white dark:bg-teal-700"
                      >
                        تأكيد التسليم النهائي
                      </button>
                    </div>
                  </div>
                )}

              {/* Post-Delivery Invoice Link & Customer Rating */}
              {activeDelivery.invoice_id && onNavigate && (
                <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs dark:border-teal-900 dark:bg-teal-950/30">
                  <span className="flex items-center gap-2 font-semibold">
                    <FileText className="h-4 w-4 text-teal-700" />
                    مرتبط بفاتورة إلكترونية مركزية موثقة
                  </span>
                  <button
                    onClick={() => onNavigate('invoices')}
                    className="font-bold text-teal-800 hover:underline dark:text-teal-300"
                  >
                    عرض الفاتورة ←
                  </button>
                </div>
              )}

              {activeDelivery.status === 'delivered' &&
                user?.id === activeDelivery.requester_user_id &&
                !activeDelivery.rating && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await apiFetch(`/api/delivery/requests/${activeDelivery.id}/rate`, {
                        method: 'POST',
                        body: JSON.stringify({
                          score: rateScore,
                          tip_amount: Number(rateTip || 0),
                          comment: rateComment,
                        }),
                      });
                      setNotice('شكرًا لك — تم حفظ تقييم المندوب.');
                      loadAll();
                    }}
                    className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="flex items-center gap-2 font-bold">
                      <Star className="h-4 w-4 text-amber-500" />
                      قيّم تجربة التوصيل والمندوب
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <select
                        value={rateScore}
                        onChange={(e) => setRateScore(Number(e.target.value))}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900"
                      >
                        <option value={5}>5 نجوم — ممتاز</option>
                        <option value={4}>4 نجوم — جيد جدًا</option>
                        <option value={3}>3 نجوم — مقبول</option>
                        <option value={2}>نجمتان</option>
                        <option value={1}>نجمة واحدة</option>
                      </select>
                      <input
                        type="number"
                        min="0"
                        value={rateTip}
                        onChange={(e) => setRateTip(e.target.value)}
                        placeholder="إكرامية (ج.م)"
                        className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900"
                      />
                      <input
                        type="text"
                        value={rateComment}
                        onChange={(e) => setRateComment(e.target.value)}
                        placeholder="ملاحظة عن الالتزام والسرعة"
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900"
                      />
                      <button type="submit" className="rounded-lg bg-amber-600 px-3.5 py-1.5 font-bold text-white">
                        إرسال التقييم
                      </button>
                    </div>
                  </form>
                )}

              {/* Tracking Events Timeline */}
              {(activeDelivery.tracking_events?.length || 0) > 0 && (
                <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <ShieldCheck className="h-4 w-4 text-teal-600" />
                    السجل الزمني الموثق للتوصيل
                  </div>
                  <div className="space-y-1.5 text-xs">
                    {activeDelivery.tracking_events!.map((ev) => (
                      <div key={ev.id} className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                        <span>{ev.note}</span>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">{ev.created_at.slice(11, 16)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Delivery Complaint / Dispute Trigger */}
              {user && (user.id === activeDelivery.requester_user_id || user.id === activeDelivery.accepted_courier_user_id) && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!complaintText.trim()) return;
                    const res = await apiFetch<{ dispute_code: string }>(`/api/delivery/requests/${activeDelivery.id}/complaint`, {
                      method: 'POST',
                      body: JSON.stringify({ summary: complaintText }),
                    });
                    setComplaintText('');
                    setNotice(`تم تسجيل الشكوى/النزاع برقم ${res.dispute_code} وإحالتها لإدارة التشغيل.`);
                  }}
                  className="flex gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800"
                >
                  <AlertTriangle className="mt-2 h-4 w-4 shrink-0 text-amber-600" />
                  <input
                    type="text"
                    value={complaintText}
                    onChange={(e) => setComplaintText(e.target.value)}
                    placeholder="تقديم شكوى أو الإبلاغ عن مشكلة في هذا التوصيل..."
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button type="submit" className="rounded-lg border border-amber-300 px-3 py-1.5 font-semibold text-amber-800 dark:border-amber-800 dark:text-amber-300">
                    فتح شكوى
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
