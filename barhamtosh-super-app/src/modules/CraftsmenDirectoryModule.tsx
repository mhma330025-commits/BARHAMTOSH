import React, { useEffect, useState } from 'react';
import { CalendarPlus, CheckCircle2, Hammer, Search, Star, Wrench } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { VERIFICATION_LABELS } from '../lib/i18n';
import { ActivityProfile, User, VerificationLevel } from '../types';

interface Props {
  user: User | null;
  onOpenAuth: () => void;
}

type CraftTab = 'categories' | 'directory' | 'requests' | 'reviews';

const CRAFT_CATEGORIES: Array<{ name: string; subSpecialties: string[] }> = [
  { name: 'كهرباء', subSpecialties: ['تأسيس شقق', 'لوحات حماية', 'طاقة شمسية', 'أعطال طارئة'] },
  { name: 'سباكة', subSpecialties: ['تأسيس مواسير', 'صيانة محابس ومواتير', 'سخانات'] },
  { name: 'نجارة', subSpecialties: ['أبواب وشبابيك', 'أثاث ومطابخ', 'ترميم خشب'] },
  { name: 'نقاشة', subSpecialties: ['دهانات حديثة', 'معجون وتأسيس', 'ديكورات'] },
  { name: 'تبريد وتكييف', subSpecialties: ['صيانة تكييفات', 'شحن فريون', 'ثلاجات وغسالات'] },
  { name: 'حدادة', subSpecialties: ['أبواب وبوابات', 'أسوار وشبابيك حديد', 'لحام'] },
  { name: 'ألوميتال', subSpecialties: ['شبابيك عازلة', 'مطابخ ألوميتال', 'صيانة'] },
  { name: 'سيراميك', subSpecialties: ['تركيب أرضيات', 'حوائط ورخام', 'عزل مائي'] },
  { name: 'بناء ومحارة وترميم', subSpecialties: ['بناء طوب', 'محارة', 'ترميمات'] },
  { name: 'صيانة الأجهزة', subSpecialties: ['غسالات أوتوماتيك', 'بوتاجازات', 'أجهزة منزلية'] },
  { name: 'صيانة السيارات', subSpecialties: ['ميكانيكا', 'كهرباء سيارات', 'فحص أعطال'] },
  { name: 'صيانة الهواتف', subSpecialties: ['شاشات وبطاريات', 'سوفت وير', 'صيانة لوحات'] },
  { name: 'الشبكات والدش', subSpecialties: ['راوتر وإنترنت', 'تركيب دش مركزي', 'كاميرات'] },
  { name: 'التنجيد والمفروشات', subSpecialties: ['تنجيد أنتريهات', 'ستائر', 'تجديد مراتب'] },
  { name: 'خدمات الزراعة والري', subSpecialties: ['طلمبات ومواتير ري', 'شبكات تنقيط', 'صيانة جرارات'] },
  { name: 'النظافة', subSpecialties: ['تنظيف منازل', 'تعقيم خزانات', 'تنظيف واجهات'] },
];

export const CraftsmenDirectoryModule: React.FC<Props> = ({ user, onOpenAuth }) => {
  const [tab, setTab] = useState<CraftTab>('categories');
  const [profiles, setProfiles] = useState<ActivityProfile[]>([]);
  const [bookings, setBookings] = useState<Array<Record<string, unknown>>>([]);
  const [reviews, setReviews] = useState<Array<Record<string, unknown>>>([]);

  // Filters
  const [selectedCraft, setSelectedCraft] = useState('all');
  const [searchQ, setSearchQ] = useState('');

  // Service Request Modal
  const [targetTech, setTargetTech] = useState<ActivityProfile | null>(null);
  const [reqTitle, setReqTitle] = useState('');
  const [reqDetails, setReqDetails] = useState('');
  const [reqDate, setReqDate] = useState(new Date().toISOString().slice(0, 10));

  // Quote Form Map (for provider)
  const [quoteAmtMap, setQuoteAmtMap] = useState<Record<number, string>>({});
  const [quoteDurMap, setQuoteDurMap] = useState<Record<number, string>>({});
  const [quoteNoteMap, setQuoteNoteMap] = useState<Record<number, string>>({});

  // Review Form Map (for client)
  const [revScoreMap, setRevScoreMap] = useState<Record<number, number>>({});
  const [revTextMap, setRevTextMap] = useState<Record<number, string>>({});

  const [notice, setNotice] = useState<string | null>(null);

  const loadData = async () => {
    try {
      const [profRes, revRes] = await Promise.all([
        apiFetch<{ profiles: ActivityProfile[] }>('/api/profiles', {}, true),
        apiFetch<{ reviews: Array<Record<string, unknown>> }>('/api/reviews', {}, true),
      ]);
      const craftsmenOnly = (profRes.profiles || []).filter(
        (p) => p.profile_type === 'craftsman' || p.profile_type === 'technician'
      );
      setProfiles(craftsmenOnly);
      setReviews(revRes.reviews || []);

      if (user) {
        const bRes = await apiFetch<{ bookings: Array<Record<string, unknown>> }>(
          '/api/bookings?module_type=craftsman,technician'
        );
        setBookings(bRes.bookings || []);
      }
    } catch {
      // ignore offline
    }
  };

  useEffect(() => {
    loadData();
  }, [user]);

  const filteredTechs = profiles.filter((p) => {
    const hay = `${p.display_name} ${p.specialty} ${p.bio} ${p.service_areas}`.toLowerCase();
    if (selectedCraft !== 'all' && !hay.includes(selectedCraft.toLowerCase())) return false;
    if (searchQ.trim() && !hay.includes(searchQ.trim().toLowerCase())) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Dedicated Craftsmen Internal Navigation */}
      <nav className="flex flex-wrap gap-1.5 rounded-xl border border-orange-200/80 bg-white p-1.5 dark:border-orange-900/40 dark:bg-slate-900">
        {[
          { id: 'categories', label: 'تصنيفات الحرف والتخصصات الفرعية' },
          { id: 'directory', label: 'ملفات الفنيين والبحث عن فني' },
          { id: 'requests', label: 'طلبات الخدمة وعروض الأسعار' },
          { id: 'reviews', label: 'تقييمات العملاء وسجل الطلبات' },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id as CraftTab)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition whitespace-nowrap ${
              tab === item.id
                ? 'bg-orange-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-orange-50 hover:text-orange-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-orange-300 bg-orange-50 px-4 py-2.5 text-xs text-orange-950 dark:border-orange-800 dark:bg-orange-950/30 dark:text-orange-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button onClick={() => setNotice(null)} className="font-bold">×</button>
        </div>
      )}

      {/* 1. CRAFT CATEGORIES & SUB-SPECIALTIES */}
      {tab === 'categories' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {CRAFT_CATEGORIES.map((cat) => (
            <button
              key={cat.name}
              onClick={() => {
                setSelectedCraft(cat.name);
                setTab('directory');
              }}
              className="flex flex-col items-start rounded-xl border border-slate-200 bg-white p-4 text-start transition hover:border-orange-400 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-2 font-display text-sm font-bold text-slate-900 dark:text-white">
                <Hammer className="h-4 w-4 text-orange-600" />
                <span>{cat.name}</span>
              </div>
              <div className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                {cat.subSpecialties.join(' · ')}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* 2. TECHNICIANS DIRECTORY & SEARCH */}
      {tab === 'directory' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="ابحث عن فني كهرباء، سباكة، تكييف، نجارة..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-9 pl-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <select
              value={selectedCraft}
              onChange={(e) => setSelectedCraft(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="all">جميع الحرف (16 تخصصًا)</option>
              {CRAFT_CATEGORIES.map((c) => (
                <option key={c.name} value={c.name}>{c.name}</option>
              ))}
            </select>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredTechs.map((p) => {
              const ver = VERIFICATION_LABELS[(p.verification_level || 'profile_complete') as VerificationLevel];
              return (
                <div key={p.id} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <span className={`font-semibold ${ver.tone}`}>{ver.ar}</span>
                      <span className="font-mono font-bold text-amber-600 tabular-nums">
                        ★ {Number(p.rating_avg || 5).toFixed(1)} ({p.rating_count})
                      </span>
                    </div>
                    <h3 className="mt-2 font-display text-base font-bold text-slate-900 dark:text-white">{p.display_name}</h3>
                    <div className="mt-1 text-xs text-slate-500">{p.specialty} · {p.service_areas}</div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{p.bio}</p>
                    <div className="mt-3 text-xs text-slate-500">
                      المواعيد: {p.hours} · السعر الاسترشادي: {p.indicative_price || 'حسب المعاينة'}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      if (!user) return onOpenAuth();
                      setTargetTech(p);
                    }}
                    className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-orange-600"
                  >
                    <CalendarPlus className="h-4 w-4" />
                    طلب خدمة / عرض سعر
                  </button>
                </div>
              );
            })}
            {filteredTechs.length === 0 && (
              <div className="col-span-full rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                لا يوجد فنيون مطابقون لهذا التخصص حاليًا — جرّب إزالة الفلتر أو استعرض جميع الحرف.
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. SERVICE REQUESTS & PRICE QUOTES */}
      {tab === 'requests' && (
        <div className="space-y-4">
          {!user ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-600 dark:text-slate-300">سجّل الدخول لإدارة طلبات الصيانة وعروض الأسعار مع الفنيين.</p>
              <button onClick={onOpenAuth} className="mt-3 rounded-lg bg-orange-600 px-5 py-2 text-xs font-semibold text-white">
                تسجيل الدخول
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {bookings.map((b) => {
                const bid = Number(b.id);
                const isProvider = Number(b.provider_user_id) === user.id;
                const isClient = Number(b.client_user_id) === user.id;
                const quotes = (b.quotes as Array<Record<string, unknown>>) || [];
                return (
                  <div key={bid} className="rounded-xl border border-slate-200 bg-white p-5 text-xs dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-orange-700 dark:text-orange-400">
                        {String(b.booking_code)} · {String(b.status)}
                      </span>
                      <span className="text-slate-500">الموعد: {String(b.scheduled_date)}</span>
                    </div>
                    <h3 className="mt-1.5 font-display text-base font-bold">{String(b.title)}</h3>
                    <div className="mt-1 text-slate-500">
                      الفني: {String(b.provider_name)} · العميل: {String(b.client_name)}
                    </div>
                    <p className="mt-1.5 text-slate-600 dark:text-slate-300">{String(b.details)}</p>

                    {/* Quotes List */}
                    {quotes.length > 0 && (
                      <div className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-950">
                        <div className="font-bold">عروض الأسعار المقدمة:</div>
                        {quotes.map((q) => (
                          <div key={Number(q.id)} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 first:border-0 first:pt-0 dark:border-slate-800">
                            <div>
                              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                {Number(q.amount)} ج.م
                              </span>
                              {Boolean(q.estimated_duration) && <span className="mx-1.5">· {String(q.estimated_duration)}</span>}
                              {Boolean(q.notes) && <span className="text-slate-500">— {String(q.notes)}</span>}
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-500">{String(q.status)}</span>
                              {isClient && String(q.status) === 'pending' && (
                                <button
                                  onClick={async () => {
                                    await apiFetch(`/api/bookings/quotes/${Number(q.id)}/accept`, { method: 'PATCH' });
                                    setNotice(`تم اعتماد عرض السعر (${Number(q.amount)} ج.م) وتأكيد الطلب.`);
                                    loadData();
                                  }}
                                  className="rounded-md bg-emerald-700 px-3 py-1 font-semibold text-white"
                                >
                                  قبول العرض
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Provider sends quote */}
                    {isProvider && (
                      <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                        <input
                          type="number"
                          value={quoteAmtMap[bid] || ''}
                          onChange={(e) => setQuoteAmtMap({ ...quoteAmtMap, [bid]: e.target.value })}
                          placeholder="السعر المقترح (ج.م)"
                          className="w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <input
                          type="text"
                          value={quoteDurMap[bid] || ''}
                          onChange={(e) => setQuoteDurMap({ ...quoteDurMap, [bid]: e.target.value })}
                          placeholder="مدة التنفيذ"
                          className="w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <input
                          type="text"
                          value={quoteNoteMap[bid] || ''}
                          onChange={(e) => setQuoteNoteMap({ ...quoteNoteMap, [bid]: e.target.value })}
                          placeholder="ملاحظات الخامات والضمان..."
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <button
                          onClick={async () => {
                            await apiFetch(`/api/bookings/${bid}/quotes`, {
                              method: 'POST',
                              body: JSON.stringify({
                                amount: Number(quoteAmtMap[bid] || 0),
                                estimated_duration: quoteDurMap[bid] || '',
                                notes: quoteNoteMap[bid] || '',
                              }),
                            });
                            setNotice('تم إرسال عرض السعر للعميل.');
                            loadData();
                          }}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white dark:bg-orange-600"
                        >
                          إرسال عرض سعر
                        </button>
                      </div>
                    )}

                    {/* Client submits rating */}
                    {isClient && String(b.status) === 'confirmed' && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                        <select
                          value={revScoreMap[bid] || 5}
                          onChange={(e) => setRevScoreMap({ ...revScoreMap, [bid]: Number(e.target.value) })}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        >
                          {[5, 4, 3, 2, 1].map((n) => (
                            <option key={n} value={n}>تقييم {n} نجوم</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={revTextMap[bid] || ''}
                          onChange={(e) => setRevTextMap({ ...revTextMap, [bid]: e.target.value })}
                          placeholder="اكتب تقييمك لجودة الخدمة..."
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <button
                          onClick={async () => {
                            await apiFetch(`/api/bookings/${bid}/review`, {
                              method: 'POST',
                              body: JSON.stringify({
                                quality_score: revScoreMap[bid] || 5,
                                comment: revTextMap[bid] || 'خدمة ممتازة ومواعيد منضبطة',
                              }),
                            });
                            setNotice('تم اعتماد تقييمك وإغلاق الطلب بنجاح.');
                            loadData();
                          }}
                          className="rounded-lg bg-orange-600 px-3 py-1.5 font-semibold text-white"
                        >
                          إتمام وتقييم الفني
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              {bookings.length === 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  لا توجد طلبات صيانة بعد — اختر فنيًا من "ملفات الفنيين" لإرسال أول طلب.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 4. REVIEWS & HISTORY */}
      {tab === 'reviews' && (
        <div className="space-y-3">
          {reviews.map((r, idx) => (
            <div key={idx} className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900 dark:text-white">
                  {String(r.provider_name || 'مقدم خدمة')} — تقييم من {String(r.reviewer_name)}
                </span>
                <span className="inline-flex items-center gap-1 font-mono font-bold text-amber-600 tabular-nums">
                  <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                  {Number(r.quality_score || 5).toFixed(1)}
                </span>
              </div>
              <p className="mt-1.5 text-slate-600 dark:text-slate-300">{String(r.comment)}</p>
            </div>
          ))}
          {reviews.length === 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              لم تُسجل تقييمات عملاء بعد.
            </div>
          )}
        </div>
      )}

      {/* Request Service Modal */}
      {targetTech && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const res = await apiFetch<{ booking_code: string }>('/api/bookings', {
                  method: 'POST',
                  body: JSON.stringify({
                    provider_profile_id: targetTech.id,
                    module_type: targetTech.profile_type,
                    title: reqTitle,
                    details: reqDetails,
                    scheduled_date: reqDate,
                    guardian_approved: true,
                  }),
                });
                setTargetTech(null);
                setReqTitle('');
                setReqDetails('');
                setNotice(`تم إرسال طلب الخدمة برقم ${res.booking_code} وسيصلك عرض السعر من الفني.`);
                loadData();
                setTab('requests');
              } catch (err: unknown) {
                setNotice(err instanceof Error ? err.message : 'تعذر إرسال الطلب');
              }
            }}
            className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="flex items-center gap-2 font-display text-base font-bold">
              <Wrench className="h-4 w-4 text-orange-600" />
              طلب خدمة من: {targetTech.display_name}
            </h3>
            <input
              type="text"
              required
              value={reqTitle}
              onChange={(e) => setReqTitle(e.target.value)}
              placeholder="نوع العطل أو الخدمة المطلوبة"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="date"
              required
              value={reqDate}
              onChange={(e) => setReqDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <textarea
              rows={3}
              value={reqDetails}
              onChange={(e) => setReqDetails(e.target.value)}
              placeholder="العنوان التقريبي وتفاصيل المشكلة..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTargetTech(null)}
                className="flex-1 rounded-lg border border-slate-300 py-2 text-xs font-semibold dark:border-slate-700"
              >
                إلغاء
              </button>
              <button type="submit" className="flex-1 rounded-lg bg-orange-600 py-2 text-xs font-semibold text-white">
                تأكيد إرسال الطلب
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
