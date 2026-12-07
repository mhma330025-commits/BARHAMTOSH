import React, { useEffect, useState } from 'react';
import { CalendarPlus, AlertCircle, CheckCircle2, Flag } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { VERIFICATION_LABELS } from '../lib/i18n';
import { ActivityProfile, User, VerificationLevel } from '../types';

interface Props {
  user: User | null;
  onOpenAuth: () => void;
}

type DirTab =
  | 'teachers'
  | 'engineers'
  | 'realestate'
  | 'agriculture'
  | 'jobs'
  | 'village_programs';

const VILLAGE_PROGRAMS: Array<{ key: string; label: string; note: string }> = [
  { key: 'daily_services', label: 'الخدمات اليومية والفواتير', note: 'لا ينفذ التطبيق دفعًا إلكترونيًا إلا عبر مزود مرخص.' },
  { key: 'takaful', label: 'التكافل الاجتماعي', note: 'سرية تامة لبيانات الأسر المستفيدة وتقارير شفافية.' },
  { key: 'lost_found', label: 'المفقودات والمعثورات', note: 'تواصل محمي داخل التطبيق دون كشف رقم الهاتف.' },
  { key: 'sports', label: 'الرياضة والشباب', note: 'التسجيل وفق ضوابط العمر والسلامة.' },
  { key: 'expats', label: 'المغتربون وهدايا الأهل', note: 'هدايا عبر متاجر القرية الموثقة.' },
  { key: 'radio_archive', label: 'إذاعة برهمتوش والأرشيف', note: 'مراجعة حقوق النشر والموافقة قبل النشر.' },
  { key: 'investment', label: 'الفرص والاستثمار', note: 'فرص شراكة ومشروعات صغيرة موثقة.' },
  { key: 'volunteers', label: 'بنك المتطوعين', note: 'تسجيل المهارات وساعات المشاركة.' },
  { key: 'elderly', label: 'كبار السن وذوو الإعاقة', note: 'خدمات منزلية مؤهلة وأولوية في الوصول.' },
];

export const ServicesDirectoryModule: React.FC<Props> = ({ user, onOpenAuth }) => {
  const [tab, setTab] = useState<DirTab>('teachers');
  const [profiles, setProfiles] = useState<ActivityProfile[]>([]);
  const [realEstate, setRealEstate] = useState<Array<Record<string, unknown>>>([]);
  const [jobs, setJobs] = useState<Array<Record<string, unknown>>>([]);
  const [agri, setAgri] = useState<Array<Record<string, unknown>>>([]);
  const [programKey, setProgramKey] = useState('daily_services');
  const [programsData, setProgramsData] = useState<Array<Record<string, unknown>>>([]);

  // Booking Modal State
  const [bookingTarget, setBookingTarget] = useState<ActivityProfile | null>(null);
  const [bookTitle, setBookTitle] = useState('');
  const [bookDate, setBookDate] = useState(new Date().toISOString().slice(0, 10));
  const [bookDetails, setBookDetails] = useState('');
  const [guardianApproved, setGuardianApproved] = useState(true);

  // Add Item Forms
  const [newTitle, setNewTitle] = useState('');
  const [newSub, setNewSub] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadAll = () => {
    apiFetch<{ profiles: ActivityProfile[] }>('/api/profiles', {}, true)
      .then((d) => setProfiles(d.profiles || []))
      .catch(() => {});
    apiFetch<{ listings: Array<Record<string, unknown>> }>('/api/real-estate', {}, true)
      .then((d) => setRealEstate(d.listings || []))
      .catch(() => {});
    apiFetch<{ jobs: Array<Record<string, unknown>> }>('/api/jobs', {}, true)
      .then((d) => setJobs(d.jobs || []))
      .catch(() => {});
    apiFetch<{ listings: Array<Record<string, unknown>> }>('/api/agriculture', {}, true)
      .then((d) => setAgri(d.listings || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (tab === 'village_programs') {
      apiFetch<{ items: Array<Record<string, unknown>> }>(`/api/community-modules?key=${programKey}`, {}, true)
        .then((d) => setProgramsData(d.items || []))
        .catch(() => {});
    }
  }, [tab, programKey]);

  const filteredProfiles = profiles.filter((p) => {
    if (tab === 'teachers') return p.profile_type === 'teacher' || p.profile_type === 'school';
    if (tab === 'engineers') return p.profile_type === 'engineer';
    return false;
  });

  const submitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onOpenAuth();
    if (!bookingTarget) return;
    try {
      const res = await apiFetch<{ booking_code: string }>('/api/bookings', {
        method: 'POST',
        body: JSON.stringify({
          provider_profile_id: bookingTarget.id,
          module_type: bookingTarget.profile_type,
          title: bookTitle || `طلب خدمة من ${bookingTarget.display_name}`,
          details: bookDetails,
          scheduled_date: bookDate,
          guardian_approved: guardianApproved,
        }),
      });
      setBookingTarget(null);
      setBookTitle('');
      setBookDetails('');
      setFeedback(`تم تسجيل الحجز بنجاح برقم متابعة ${res.booking_code}`);
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : 'تعذر الحجز');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h2 className="font-display text-lg font-bold">دليل التعليم والهندسة والعقارات والزراعة وبرامج القرية</h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            المدرسون، المكاتب الهندسية، العقارات، الزراعة، الوظائف، وبرامج القرية المتخصصة.
          </p>
        </div>

        <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {[
            { id: 'teachers', label: 'المدرسون والمدارس' },
            { id: 'engineers', label: 'المهندسون والتراخيص' },
            { id: 'realestate', label: 'العقارات والأراضي' },
            { id: 'agriculture', label: 'الزراعة والمزارعون' },
            { id: 'jobs', label: 'الوظائف والتدريب' },
            { id: 'village_programs', label: 'برامج القرية (9 أقسام)' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as DirTab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                tab === t.id
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {tab === 'engineers' && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            تنويه تنظيمي: يقدم مركز المهندسين استشارات هندسية وتصميمًا وإشرافًا ورفعًا مساحيًا واستشارات للتراخيص والتصالح، ولا يُصدر التطبيق تراخيص رسمية ولا يحل محل الجهات المختصة أو المهندسين المرخصين.
          </span>
        </div>
      )}

      {(tab === 'teachers' || tab === 'engineers') && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredProfiles.map((p) => {
            const ver = VERIFICATION_LABELS[(p.verification_level || 'profile_complete') as VerificationLevel];
            return (
              <div key={p.id} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className={`font-semibold ${ver.tone}`}>{ver.ar}</span>
                    <span className="font-mono text-amber-600 tabular-nums">★ {Number(p.rating_avg || 5).toFixed(1)}</span>
                  </div>
                  <h3 className="mt-2 font-display text-base font-bold text-slate-900 dark:text-white">
                    {p.display_name}
                  </h3>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {p.specialty} · {p.service_areas}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{p.bio}</p>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>المواعيد: {p.hours}</span>
                    <span aria-hidden="true">·</span>
                    <span>{p.indicative_price || 'حسب المعاينة'}</span>
                  </div>
                </div>
                <button
                  onClick={() => setBookingTarget(p)}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-700"
                >
                  <CalendarPlus className="h-4 w-4" />
                  {tab === 'teachers' ? 'حجز درس / متابعة' : 'طلب معاينة أو استشارة'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'realestate' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!user) return onOpenAuth();
              await apiFetch('/api/real-estate', {
                method: 'POST',
                body: JSON.stringify({
                  property_type: 'apartment',
                  listing_type: 'rent',
                  title: newTitle,
                  location_text: newSub || 'برهمتوش',
                  price: Number(newPrice || 3000),
                  description: 'إعلان عقاري مسجل عبر منصة برهمتوش',
                }),
              });
              setNewTitle('');
              setNewSub('');
              setNewPrice('');
              loadAll();
              setFeedback('تم نشر العقار بنجاح.');
            }}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="font-display text-base font-bold">إضافة عقار أو أرض</h2>
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="مثال: منزل دورين أو قطعة أرض"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              value={newSub}
              onChange={(e) => setNewSub(e.target.value)}
              placeholder="الموقع التقريبي (بموافقة المالك)"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="number"
              required
              value={newPrice}
              onChange={(e) => setNewPrice(e.target.value)}
              placeholder="السعر بالجنيه"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white dark:bg-teal-700">
              نشر العقار
            </button>
          </form>

          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-8">
            {realEstate.map((r, i) => (
              <div key={i} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                  {String(r.listing_type) === 'sale' ? 'للبيع' : 'للإيجار'} · {Number(r.area_sqm)} م²
                </div>
                <h3 className="mt-1 font-display text-base font-bold">{String(r.title)}</h3>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">{String(r.description)}</p>
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <span className="font-mono font-bold text-amber-600 tabular-nums">{Number(r.price).toLocaleString()} ج.م</span>
                  <span className="text-slate-500">{String(r.location_text)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'agriculture' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!user) return onOpenAuth();
              await apiFetch('/api/agriculture', {
                method: 'POST',
                body: JSON.stringify({
                  listing_kind: 'crop_sale',
                  title: newTitle,
                  crop_or_item: newSub || 'محصول زراعي',
                  quantity: '1 طن',
                  indicative_price: Number(newPrice || 10000),
                }),
              });
              setNewTitle('');
              setNewSub('');
              setNewPrice('');
              loadAll();
              setFeedback('تمت إضافة العرض الزراعي.');
            }}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="font-display text-base font-bold">إضافة محصول أو خدمة ري</h2>
            <input type="text" required value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="عنوان العرض (مثال: أرز شعير)" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
            <input type="text" value={newSub} onChange={(e) => setNewSub(e.target.value)} placeholder="نوع المحصول أو المعدة" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
            <input type="number" required value={newPrice} onChange={(e) => setNewPrice(e.target.value)} placeholder="السعر الاسترشادي" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
            <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white dark:bg-teal-700">إضافة لسوق المزارعين</button>
          </form>

          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-8">
            {agri.map((a, i) => (
              <div key={i} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-xs text-teal-700 dark:text-teal-400">{String(a.crop_or_item)} · {String(a.quantity)}</div>
                <h3 className="mt-1 font-display text-base font-bold">{String(a.title)}</h3>
                <p className="mt-1 text-xs text-slate-500">{String(a.notes)}</p>
                <div className="mt-3 font-mono text-sm font-bold text-amber-600 tabular-nums">
                  {Number(a.indicative_price).toLocaleString()} ج.م / {String(a.unit)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'jobs' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!user) return onOpenAuth();
              await apiFetch('/api/jobs', {
                method: 'POST',
                body: JSON.stringify({
                  title: newTitle,
                  category: 'فرص محلية',
                  description: newSub || 'فرصة عمل في برهمتوش',
                  salary_range: newPrice || 'يُحدد بالمقابلة',
                }),
              });
              setNewTitle('');
              setNewSub('');
              setNewPrice('');
              loadAll();
              setFeedback('تم نشر فرصة العمل.');
            }}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="font-display text-base font-bold">إعلان وظيفة أو تدريب محلي</h2>
            <input type="text" required value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="المسمى الوظيفي" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
            <textarea rows={3} value={newSub} onChange={(e) => setNewSub(e.target.value)} placeholder="المهام والشروط..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
            <input type="text" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} placeholder="نطاق الراتب الاسترشادي" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
            <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white dark:bg-teal-700">نشر الوظيفة</button>
          </form>

          <div className="space-y-3 lg:col-span-8">
            {jobs.map((j) => (
              <div key={Number(j.id)} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs text-teal-700 dark:text-teal-400">
                      {j.is_training ? 'تدريب مهني' : 'وظيفة'} · {String(j.category)} · {String(j.location)}
                    </div>
                    <h3 className="mt-1 font-display text-base font-bold">{String(j.title)}</h3>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{String(j.description)}</p>
                    <div className="mt-2 text-xs font-semibold text-amber-600">{String(j.salary_range)}</div>
                  </div>
                  <div className="flex flex-col gap-2 shrink-0">
                    <button
                      onClick={async () => {
                        if (!user) return onOpenAuth();
                        await apiFetch(`/api/jobs/${j.id}/apply`, { method: 'POST', body: JSON.stringify({ cover_note: 'تقديم عبر برهمتوش' }) });
                        setFeedback(`تم إرسال طلبك على وظيفة: ${String(j.title)}`);
                      }}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-teal-700"
                    >
                      تقديم الآن
                    </button>
                    <button
                      onClick={async () => {
                        if (!user) return onOpenAuth();
                        await apiFetch(`/api/jobs/${j.id}/report`, { method: 'POST' });
                        setFeedback('تم الإبلاغ عن الإعلان للمراجعة.');
                      }}
                      className="flex items-center justify-center gap-1 text-[11px] text-slate-400 hover:text-red-600"
                    >
                      <Flag className="h-3 w-3" /> إبلاغ
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'village_programs' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-1.5 lg:col-span-4">
            {VILLAGE_PROGRAMS.map((vp) => (
              <button
                key={vp.key}
                onClick={() => setProgramKey(vp.key)}
                className={`flex w-full flex-col items-start rounded-xl border p-3 text-start transition ${
                  programKey === vp.key
                    ? 'border-teal-600 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/30'
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <div className="text-xs font-bold">{vp.label}</div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{vp.note}</div>
              </button>
            ))}
          </div>

          <div className="space-y-4 lg:col-span-8">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!user) return onOpenAuth();
                await apiFetch('/api/community-modules', {
                  method: 'POST',
                  body: JSON.stringify({
                    module_key: programKey,
                    title: newTitle,
                    subtitle: newSub,
                    details: newPrice,
                  }),
                });
                setNewTitle('');
                setNewSub('');
                setNewPrice('');
                const d = await apiFetch<{ items: Array<Record<string, unknown>> }>(`/api/community-modules?key=${programKey}`);
                setProgramsData(d.items || []);
                setFeedback('تمت الإضافة بنجاح.');
              }}
              className="grid gap-2 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <input type="text" required value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="عنوان المشاركة / الطلب" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
              <input type="text" value={newSub} onChange={(e) => setNewSub(e.target.value)} placeholder="تفصيل مختصر" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
              <input type="text" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} placeholder="الوصف الكامل" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
              <button type="submit" className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white dark:bg-teal-700">إضافة للقسم</button>
            </form>

            {programsData.map((item, idx) => (
              <div key={idx} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-xs font-semibold text-teal-700 dark:text-teal-400">{String(item.subtitle)}</div>
                <h3 className="mt-1 font-display text-base font-bold">{String(item.title)}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{String(item.details)}</p>
                <div className="mt-3 text-[11px] text-slate-500">التواصل: {String(item.contact_label)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Booking Modal */}
      {bookingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <form onSubmit={submitBooking} className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-display text-base font-bold">طلب حجز / معاينة — {bookingTarget.display_name}</h3>
            <input
              type="text"
              value={bookTitle}
              onChange={(e) => setBookTitle(e.target.value)}
              placeholder="موضوع الطلب أو الخدمة"
              required
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="date"
              value={bookDate}
              onChange={(e) => setBookDate(e.target.value)}
              required
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <textarea
              rows={3}
              value={bookDetails}
              onChange={(e) => setBookDetails(e.target.value)}
              placeholder="تفاصيل الموقع أو المطلوب..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            {bookingTarget.profile_type === 'teacher' && (
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={guardianApproved}
                  onChange={(e) => setGuardianApproved(e.target.checked)}
                />
                تأكيد إشراف وموافقة ولي الأمر (إلزامي للطلاب القُصّر)
              </label>
            )}
            <div className="flex gap-2 pt-2">
              <button type="button" onClick={() => setBookingTarget(null)} className="flex-1 rounded-lg border border-slate-300 py-2 text-xs dark:border-slate-700">
                إلغاء
              </button>
              <button type="submit" className="flex-1 rounded-lg bg-teal-700 py-2 text-xs font-semibold text-white">
                تأكيد الطلب
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
