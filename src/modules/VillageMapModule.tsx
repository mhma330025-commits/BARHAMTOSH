import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { MapPin, Navigation, Home, AlertOctagon, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { User } from '../types';

interface Props {
  user: User | null;
  onOpenAuth: () => void;
}

const BARHAMTOSH_CENTER: [number, number] = [30.8652, 31.4648];

const CATEGORY_LABELS: Record<string, string> = {
  all: 'الكل',
  home: 'منازل مسجلة',
  shop: 'متاجر',
  clinic: 'عيادات',
  pharmacy: 'صيدليات',
  school: 'مدارس',
  mosque: 'مساجد',
  utility: 'مرافق ومواقف',
  workshop: 'ورش',
};

export const VillageMapModule: React.FC<Props> = ({ user, onOpenAuth }) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const [locations, setLocations] = useState<Array<Record<string, unknown>>>([]);
  const [filterCat, setFilterCat] = useState('all');
  const [selectedLoc, setSelectedLoc] = useState<Record<string, unknown> | null>(null);

  // Add House / Landmark Form
  const [cat, setCat] = useState('home');
  const [name, setName] = useState('');
  const [street, setStreet] = useState('');
  const [houseNo, setHouseNo] = useState('');
  const [desc, setDesc] = useState('');
  const [lat, setLat] = useState('30.8652');
  const [lng, setLng] = useState('31.4648');
  const [ownerConsent, setOwnerConsent] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadLocations = () => {
    apiFetch<{ locations: Array<Record<string, unknown>> }>('/api/map/locations', {}, true)
      .then((d) => setLocations(d.locations || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadLocations();
  }, []);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current, { center: BARHAMTOSH_CENTER, zoom: 16 });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      setLat(e.latlng.lat.toFixed(6));
      setLng(e.latlng.lng.toFixed(6));
    });

    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = layer;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    const visible = locations.filter((l) => filterCat === 'all' || l.category === filterCat);

    visible.forEach((loc) => {
      const marker = L.circleMarker([Number(loc.lat), Number(loc.lng)], {
        radius: 9,
        fillColor: loc.category === 'home' ? '#D97706' : loc.category === 'clinic' ? '#DC2626' : '#0F766E',
        color: '#FFFFFF',
        weight: 2,
        opacity: 1,
        fillOpacity: 0.9,
      });
      marker.bindTooltip(`${String(loc.name)} (${String(loc.street_or_district)})`);
      marker.on('click', () => setSelectedLoc(loc));
      marker.addTo(layer);
    });
  }, [locations, filterCat]);

  const submitLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onOpenAuth();
    try {
      await apiFetch('/api/map/locations', {
        method: 'POST',
        body: JSON.stringify({
          category: cat,
          name,
          street_or_district: street,
          house_number: houseNo || null,
          description: desc,
          lat: Number(lat),
          lng: Number(lng),
          owner_name_consent: ownerConsent,
        }),
      });
      setName('');
      setStreet('');
      setHouseNo('');
      setDesc('');
      setNotice('تم تسجيل الموقع مجانًا وإضافته لمراجعة الخريطة.');
      loadLocations();
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'تعذر الحفظ');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-extrabold">خريطة برهمتوش التفاعلية وسجل المنازل</h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            اضغط على أي نقطة بالخريطة لتحديد الإحداثيات وإضافة منزل مجانًا أو معلم — مع حماية أسماء الملاك وأرقام الهواتف.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setFilterCat(k)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                filterCat === k
                  ? 'bg-slate-900 text-white dark:bg-teal-700'
                  : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <div
            ref={mapContainerRef}
            className="h-[440px] w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800"
          />

          {selectedLoc && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div>
                <div className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                  {CATEGORY_LABELS[String(selectedLoc.category)] || String(selectedLoc.category)} · {String(selectedLoc.street_or_district)}
                </div>
                <h3 className="font-display text-base font-bold">{String(selectedLoc.name)}</h3>
                <p className="text-xs text-slate-500">
                  {selectedLoc.house_number ? `رقم المنزل: ${String(selectedLoc.house_number)} · ` : ''}
                  {selectedLoc.owner_display_name ? `المالك (بموافقته): ${String(selectedLoc.owner_display_name)}` : 'بيانات المالك محمية بالخصوصية'}
                </p>
              </div>
              <div className="flex gap-2">
                <a
                  href={`https://www.openstreetmap.org/directions?to=${selectedLoc.lat},${selectedLoc.lng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white dark:bg-teal-700"
                >
                  <Navigation className="h-3.5 w-3.5" /> الاتجاهات
                </a>
                <button
                  onClick={async () => {
                    if (!user) return onOpenAuth();
                    await apiFetch(`/api/map/locations/${selectedLoc.id}/report-wrong`, { method: 'POST' });
                    setNotice('تم تسجيل بلاغ مراجعة الموقع.');
                  }}
                  className="flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300"
                >
                  <AlertOctagon className="h-3.5 w-3.5" /> إبلاغ خطأ
                </button>
              </div>
            </div>
          )}
        </div>

        <form onSubmit={submitLocation} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="flex items-center gap-2 font-display text-base font-bold">
            <Home className="h-4 w-4 text-teal-600" />
            إضافة منزل مجانًا أو معلم على الخريطة
          </h2>
          <select value={cat} onChange={(e) => setCat(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
            <option value="home">منزل (تسجيل مجاني)</option>
            <option value="shop">محل تجاري</option>
            <option value="workshop">ورشة</option>
            <option value="clinic">عيادة</option>
            <option value="pharmacy">صيدلية</option>
            <option value="school">مدرسة</option>
            <option value="mosque">مسجد</option>
            <option value="utility">مرفق / معلم</option>
          </select>
          <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="الاسم أو وصف النقطة" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
          <input type="text" required value={street} onChange={(e) => setStreet(e.target.value)} placeholder="الشارع أو الحارة أو المنطقة" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
          <input type="text" value={houseNo} onChange={(e) => setHouseNo(e.target.value)} placeholder="رقم المنزل (اختياري)" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
          <div className="grid grid-cols-2 gap-2">
            <input type="text" dir="ltr" value={lat} onChange={(e) => setLat(e.target.value)} className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
            <input type="text" dir="ltr" value={lng} onChange={(e) => setLng(e.target.value)} className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950" />
          </div>
          <p className="text-[11px] text-slate-400">اضغط على أي مكان في الخريطة لتحديث الإحداثيات تلقائيًا.</p>
          <textarea rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="وصف علامة مميزة قريبة..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={ownerConsent} onChange={(e) => setOwnerConsent(e.target.checked)} />
            أوافق على إظهار اسم المالك على نقطة المنزل (محمي افتراضيًا)
          </label>
          <button type="submit" className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 py-2.5 text-xs font-semibold text-white dark:bg-teal-700">
            <MapPin className="h-4 w-4" /> حفظ الموقع على الخريطة
          </button>
        </form>
      </div>
    </div>
  );
};
