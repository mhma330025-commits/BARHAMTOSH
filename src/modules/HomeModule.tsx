import React, { useEffect, useMemo, useState } from 'react';
import {
  CloudSun, ShoppingBag, Car, Stethoscope, MapPin, Briefcase, Landmark,
  Sparkles, AlertTriangle, Users, SlidersHorizontal, ArrowLeft, Newspaper,
  Bookmark, MessageSquare, Plus, Search, CheckCircle2, ShieldCheck, ExternalLink,
  Bike, X, Send, Hammer, Lightbulb, Info
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { subscribeRealtimeChannels } from '../lib/wsClient';
import { CmsHomepageConfig, Lang, NavTabId, NewsArticle, User } from '../types';

interface Props {
  lang: Lang;
  user: User | null;
  weakNetMode: boolean;
  onNavigate: (tab: NavTabId) => void;
  onOpenAuth: () => void;
}

const DEFAULT_SHORTCUTS: NavTabId[] = ['delivery', 'market', 'craftsmen', 'innovators', 'services', 'health', 'map', 'complaints', 'fund', 'invoices'];

const NEWS_CATEGORIES: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'كل الأخبار' },
  { id: 'village_news', label: 'أخبار برهمتوش' },
  { id: 'official_alerts', label: 'تنبيهات رسمية' },
  { id: 'services_utilities', label: 'الخدمات والمرافق' },
  { id: 'events', label: 'المناسبات' },
  { id: 'community_stories', label: 'قصص المجتمع' },
  { id: 'verified_ads', label: 'إعلانات موثقة' },
];

const CATEGORY_LABELS: Record<string, string> = {
  village_news: 'أخبار برهمتوش',
  official_alerts: 'تنبيه رسمي',
  services_utilities: 'الخدمات والمرافق',
  events: 'المناسبات',
  community_stories: 'قصص المجتمع',
  verified_ads: 'إعلان موثق',
};

export const HomeModule: React.FC<Props> = ({ lang, user, weakNetMode, onNavigate, onOpenAuth }) => {
  const [cms, setCms] = useState<CmsHomepageConfig | null>(null);
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [events, setEvents] = useState<Array<Record<string, unknown>>>([]);
  const [stores, setStores] = useState<Array<Record<string, unknown>>>([]);
  const [profiles, setProfiles] = useState<Array<Record<string, unknown>>>([]);
  const [newsCategory, setNewsCategory] = useState('all');
  const [newsSearch, setNewsSearch] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  // Article Reader Modal
  const [readingId, setReadingId] = useState<number | null>(null);
  const [readingArticle, setReadingArticle] = useState<NewsArticle | null>(null);
  const [readingComments, setReadingComments] = useState<Array<Record<string, unknown>>>([]);
  const [commentText, setCommentText] = useState('');

  // Submit News Modal
  const [submitOpen, setSubmitOpen] = useState(false);
  const [subCategory, setSubCategory] = useState('village_news');
  const [subTitle, setSubTitle] = useState('');
  const [subSummary, setSubSummary] = useState('');
  const [subContent, setSubContent] = useState('');
  const [subSource, setSubSource] = useState('');
  const [subSourceUrl, setSubSourceUrl] = useState('');
  const [subPublishNow, setSubPublishNow] = useState(false);

  const [pinnedShortcuts, setPinnedShortcuts] = useState<NavTabId[]>(() => {
    try {
      const saved = localStorage.getItem('barhamtosh_home_shortcuts');
      return saved ? JSON.parse(saved) : DEFAULT_SHORTCUTS;
    } catch {
      return DEFAULT_SHORTCUTS;
    }
  });
  const [customizing, setCustomizing] = useState(false);

  const loadNews = () => {
    const qs = new URLSearchParams();
    if (newsCategory !== 'all') qs.set('category', newsCategory);
    if (newsSearch.trim()) qs.set('q', newsSearch.trim());
    apiFetch<{ articles: NewsArticle[] }>(`/api/news?${qs.toString()}`, {}, true)
      .then((d) => setArticles(d.articles || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadNews();
  }, [newsCategory, user]);

  useEffect(() => {
    apiFetch<{ config: CmsHomepageConfig }>('/api/cms/homepage', {}, true)
      .then((d) => setCms(d.config))
      .catch(() => {});
    apiFetch<{ events: Array<Record<string, unknown>> }>('/api/events', {}, true)
      .then((d) => setEvents(d.events || []))
      .catch(() => {});
    apiFetch<{ stores: Array<Record<string, unknown>> }>('/api/stores', {}, true)
      .then((d) => setStores(d.stores || []))
      .catch(() => {});
    apiFetch<{ profiles: Array<Record<string, unknown>> }>('/api/profiles', {}, true)
      .then((d) => setProfiles(d.profiles || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (weakNetMode) return;
    return subscribeRealtimeChannels(['news:feed'], (msg) => {
      if (msg.event === 'news:published') {
        loadNews();
      }
    });
  }, [weakNetMode, newsCategory]);

  const openArticle = async (id: number) => {
    setReadingId(id);
    try {
      const res = await apiFetch<{ article: NewsArticle; comments: Array<Record<string, unknown>> }>(`/api/news/${id}`, {}, true);
      setReadingArticle(res.article);
      setReadingComments(res.comments || []);
    } catch {
      setReadingId(null);
    }
  };

  const toggleBookmark = async (id: number, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!user) return onOpenAuth();
    const res = await apiFetch<{ bookmarked: boolean }>(`/api/news/${id}/bookmark`, { method: 'POST' });
    setArticles((prev) => prev.map((a) => (a.id === id ? { ...a, bookmarkedByMe: res.bookmarked } : a)));
    if (readingArticle?.id === id) {
      setReadingArticle({ ...readingArticle, bookmarkedByMe: res.bookmarked });
    }
  };

  const allShortcuts: Array<{ id: NavTabId; title: string; sub: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'delivery', title: 'التوصيل المباشر', sub: 'طلب وتتبع فوري كأوبر', icon: Bike },
    { id: 'market', title: 'السوق والمطاعم', sub: 'متاجر القرية والطلب الفوري', icon: ShoppingBag },
    { id: 'craftsmen', title: 'الحرفيون والفنيون', sub: '16 حرفة · عروض أسعار وتقييمات', icon: Hammer },
    { id: 'innovators', title: 'المبتكرون والمهندسون', sub: 'تسجيل الأفكار والربط الهندسي', icon: Lightbulb },
    { id: 'services', title: 'التعليم والهندسة والفرص', sub: 'مدرسون · هندسة · عقارات · زراعة', icon: Briefcase },
    { id: 'transport', title: 'المواصلات', sub: 'عروض السائقين وتثبيت السعر', icon: Car },
    { id: 'health', title: 'الصحة وروشتتي', sub: 'أطباء · صيدليات · تحاليلتي', icon: Stethoscope },
    { id: 'map', title: 'خريطة برهمتوش', sub: 'المعالم وسجل المنازل', icon: MapPin },
    { id: 'complaints', title: 'الشكاوى والميدان', sub: 'متابعة المرافق والإنارة', icon: AlertTriangle },
    { id: 'fund', title: 'صندوق التنمية', sub: 'مشروعات القرية والشفافية', icon: Landmark },
    { id: 'invoices', title: 'الفواتير الإلكترونية', sub: 'إدارة وتحصيل وتحقق QR', icon: Newspaper },
    { id: 'assistant', title: 'المساعد الذكي', sub: 'إرشاد من بيانات المنصة', icon: Sparkles },
    { id: 'community', title: 'ساحة المجتمع', sub: 'منشورات ومجموعات القرية', icon: Users },
    { id: 'about', title: 'عن برهمتوش', sub: 'معلومات التطبيق — About BARHAMTOSH', icon: Info },
  ];

  const toggleShortcut = (id: NavTabId) => {
    const next = pinnedShortcuts.includes(id)
      ? pinnedShortcuts.filter((x) => x !== id)
      : [...pinnedShortcuts, id];
    setPinnedShortcuts(next);
    try {
      localStorage.setItem('barhamtosh_home_shortcuts', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const breakingArticle = useMemo(() => articles.find((a) => a.is_breaking === 1), [articles]);
  const leadArticle = useMemo(
    () => articles.find((a) => a.is_featured === 1) || articles[0] || null,
    [articles]
  );
  const secondaryArticles = useMemo(
    () => articles.filter((a) => !leadArticle || a.id !== leadArticle.id),
    [articles, leadArticle]
  );

  const urgentWeather = events.find((e) => e.kind === 'weather' || e.is_urgent === 1);
  const orderedSections = (cms?.sections || [])
    .filter((s) => s.visible)
    .sort((a, b) => a.order - b.order);

  return (
    <div className="space-y-7">
      {/* Breaking Official Alert Strip (Only when admin-verified breaking alert exists) */}
      {breakingArticle && (
        <button
          onClick={() => openArticle(breakingArticle.id)}
          className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-start text-xs text-amber-950 transition hover:border-amber-500 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="font-bold">تنبيه رسمي عاجل:</span>
            <span className="font-semibold">{breakingArticle.title}</span>
          </div>
          <span className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
            المصدر: {breakingArticle.source_name} · قراءة التفاصيل ←
          </span>
        </button>
      )}

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button onClick={() => setNotice(null)} className="text-teal-700 dark:text-teal-300">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Newsroom Masthead & Controls */}
      <section className="space-y-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-teal-700 dark:text-teal-400">
              <Newspaper className="h-4 w-4" />
              <span>{lang === 'ar' ? 'بوابة أخبار برهمتوش الموثقة' : 'BARHAMTOSH Verified Newsroom'}</span>
              <span>·</span>
              <span>قرية برهمتوش — الدقهلية</span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white md:text-3xl">
              {cms?.heroBannerTitle || 'جريدة ومنصة برهمتوش اليومية'}
            </h1>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {user
                ? `مرحبًا ${user.name} (${user.barhamtosh_id}) — الأخبار الموثقة، التنبيهات الرسمية، والتوصيل والخدمات من نقطة بداية واحدة.`
                : 'جميع أخبار القرية، التنبيهات الرسمية الموثقة بالمصادر، والوصول السريع إلى التوصيل والسوق والخدمات الصحية.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadNews();
              }}
              className="relative"
            >
              <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={newsSearch}
                onChange={(e) => setNewsSearch(e.target.value)}
                placeholder="ابحث في الأخبار والمصادر..."
                className="h-9 rounded-lg border border-slate-200 bg-white pr-8 pl-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </form>
            <button
              onClick={() => {
                if (!user) return onOpenAuth();
                setSubmitOpen(true);
              }}
              className="flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-teal-700 dark:hover:bg-teal-600 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              إرسال خبر / إعلان للمراجعة
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {NEWS_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setNewsCategory(cat.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                newsCategory === cat.id
                  ? 'bg-slate-900 text-white dark:bg-teal-700'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </section>

      {/* Primary Newsroom Grid: 8-col Featured Story + 4-col Village Briefing & Quick Dispatch */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          {leadArticle ? (
            <article
              onClick={() => openArticle(leadArticle.id)}
              className="group cursor-pointer overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:border-teal-600/50 dark:border-slate-800 dark:bg-slate-900"
            >
              {!weakNetMode && (
                <div className="relative h-64 w-full overflow-hidden bg-[#0F172A] sm:h-72">
                  <img
                    src={
                      leadArticle.cover_image_url ||
                      '/src/assets/images/barhamtosh_hero_panorama_1796603193183.jpg'
                    }
                    alt={leadArticle.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover opacity-85 transition duration-300 group-hover:scale-[1.02]"
                  />
                </div>
              )}
              <div className="p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-teal-700 dark:text-teal-400">
                      {CATEGORY_LABELS[leadArticle.category] || leadArticle.category}
                    </span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                      {leadArticle.source_verified === 1 && (
                        <ShieldCheck className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                      )}
                      المصدر: {leadArticle.source_name}
                    </span>
                    <span>·</span>
                    <span className="tabular-nums">
                      {(leadArticle.published_at || leadArticle.created_at).slice(0, 10)}
                    </span>
                  </div>
                  <button
                    onClick={(e) => toggleBookmark(leadArticle.id, e)}
                    aria-label="حفظ الخبر"
                    className={`flex items-center gap-1 text-xs font-semibold ${
                      leadArticle.bookmarkedByMe ? 'text-amber-600' : 'text-slate-400 hover:text-slate-700'
                    }`}
                  >
                    <Bookmark className="h-4 w-4" />
                  </button>
                </div>

                <h2 className="mt-2.5 font-display text-xl font-extrabold leading-snug text-slate-900 dark:text-white md:text-2xl">
                  {leadArticle.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {leadArticle.summary}
                </p>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <div className="flex items-center gap-3 text-slate-500 tabular-nums">
                    <span>بقلم: {leadArticle.author_name || 'هيئة التحرير'}</span>
                    <span>·</span>
                    <span>{leadArticle.views_count} قراءة</span>
                    <span>·</span>
                    <span>{leadArticle.comments_count || 0} تعليق</span>
                  </div>
                  <span className="inline-flex items-center gap-1 font-bold text-teal-700 dark:text-teal-400">
                    قراءة الخبر والمصادر <ArrowLeft className="h-3.5 w-3.5" />
                  </span>
                </div>
              </div>
            </article>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              لا توجد أخبار مطابقة لهذا التصنيف حاليًا.
            </div>
          )}
        </div>

        {/* Right 4-Col Village Briefing Sidebar */}
        <aside className="space-y-4 lg:col-span-4">
          {/* Weather & Verified Alerts Card */}
          <div className="rounded-2xl border border-slate-200 bg-[#0F172A] p-5 text-white dark:border-slate-800">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span className="flex items-center gap-1.5 font-semibold text-amber-300">
                <CloudSun className="h-4 w-4" />
                الطقس والتنبيهات الموثوقة
              </span>
              <span className="font-mono font-bold tabular-nums">22°C</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-200">
              {urgentWeather
                ? `${urgentWeather.title}: ${urgentWeather.body}`
                : 'طقس مستقر نسبيًا على الدقهلية وبرهمتوش — تابع التنبيهات المعتمدة عند صدورها.'}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {!user ? (
                <button
                  onClick={onOpenAuth}
                  className="rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400"
                >
                  دخول / حساب موحد
                </button>
              ) : (
                <button
                  onClick={() => onNavigate('orders')}
                  className="rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-teal-500"
                >
                  طلباتي وتقويمي
                </button>
              )}
              <button
                onClick={() => onNavigate('transparency')}
                className="rounded-lg border border-white/20 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                مؤشرات القرية
              </button>
            </div>
          </div>

          {/* Live Uber-Grade Delivery Quick Launch Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900 dark:text-white">
                <Bike className="h-4 w-4 text-teal-600" />
                نظام التوصيل المباشر
              </h3>
              <span className="text-[11px] font-semibold text-teal-700 dark:text-teal-400">خريطة وتتبع حي</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              احسب المسافة وزمن الوصول والتكلفة فورًا على خريطة برهمتوش، وتابع المندوب خطوة بخطوة برمز تسليم آمن.
            </p>
            <button
              onClick={() => onNavigate('delivery')}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-teal-700"
            >
              <Bike className="h-4 w-4" />
              افتح نظام التوصيل الآن
            </button>
          </div>

          {/* Upcoming Village Events Compact Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
              <h3 className="font-display text-sm font-bold">مناسبات وتنبيهات القرية</h3>
              <button onClick={() => onNavigate('orders')} className="text-[11px] font-semibold text-teal-700 dark:text-teal-400">
                التقويم
              </button>
            </div>
            <div className="mt-2.5 divide-y divide-slate-100 dark:divide-slate-800">
              {events.slice(0, 3).map((e, i) => (
                <div key={i} className="py-2.5">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">{String(e.title)}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {String(e.event_date)} · {String(e.source_name)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </section>

      {/* Secondary News Grid (3 columns) */}
      {secondaryArticles.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              أحدث الأخبار والملفات المجتمعية
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">{articles.length} مادة منشورة وموثقة</span>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {secondaryArticles.map((art) => (
              <article
                key={art.id}
                onClick={() => openArticle(art.id)}
                className="flex cursor-pointer flex-col justify-between overflow-hidden rounded-xl border border-slate-200 bg-white transition hover:border-teal-600/50 dark:border-slate-800 dark:bg-slate-900"
              >
                <div>
                  {!weakNetMode && art.cover_image_url && (
                    <img
                      src={art.cover_image_url}
                      alt={art.title}
                      referrerPolicy="no-referrer"
                      className="h-40 w-full object-cover"
                    />
                  )}
                  <div className="p-4">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="font-bold text-teal-700 dark:text-teal-400">
                        {CATEGORY_LABELS[art.category] || art.category}
                      </span>
                      <span className="tabular-nums">{(art.published_at || art.created_at).slice(0, 10)}</span>
                    </div>
                    <h3 className="mt-1.5 font-display text-sm font-bold leading-snug text-slate-900 dark:text-white">
                      {art.title}
                    </h3>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {art.summary}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-[11px] text-slate-500 dark:border-slate-800">
                  <span className="inline-flex items-center gap-1 truncate">
                    {art.source_verified === 1 && <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-teal-600" />}
                    {art.source_name}
                  </span>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span>{art.comments_count || 0} تعليق</span>
                    <button
                      onClick={(e) => toggleBookmark(art.id, e)}
                      aria-label="حفظ"
                      className={art.bookmarkedByMe ? 'text-amber-600' : 'text-slate-400 hover:text-slate-700'}
                    >
                      <Bookmark className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Quick Village Service Dock (Customizable) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            الخدمات والوصول السريع في برهمتوش
          </h2>
          <button
            onClick={() => setCustomizing(!customizing)}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {customizing ? 'حفظ الاختصارات' : 'تخصيص الاختصارات'}
          </button>
        </div>

        {customizing && (
          <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            {allShortcuts.map((s) => (
              <button
                key={s.id}
                onClick={() => toggleShortcut(s.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  pinnedShortcuts.includes(s.id)
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {pinnedShortcuts.includes(s.id) ? '✓ ' : '+ '}
                {s.title}
              </button>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {allShortcuts
            .filter((s) => pinnedShortcuts.includes(s.id))
            .map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className="group flex flex-col items-start rounded-xl border border-slate-200 bg-white p-4 text-start transition hover:border-teal-600/50 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-900 transition group-hover:bg-teal-700 group-hover:text-white dark:bg-slate-800 dark:text-amber-300">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="mt-3 text-sm font-bold text-slate-900 dark:text-white">{item.title}</div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{item.sub}</div>
                </button>
              );
            })}
        </div>
      </section>

      {/* Remaining CMS-Ordered Sections (Market, Map, Pros) */}
      {orderedSections.map((section) => {
        if (section.id === 'market_offers') {
          return (
            <section key={section.id} className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">المتاجر والعروض المحلية</h2>
                <button onClick={() => onNavigate('market')} className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                  دخول سوق برهمتوش
                </button>
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                {stores.slice(0, 3).map((st, idx) => (
                  <button
                    key={idx}
                    onClick={() => onNavigate('market')}
                    className="overflow-hidden rounded-xl border border-slate-200 bg-white text-start transition hover:border-teal-600/50 dark:border-slate-800 dark:bg-slate-900"
                  >
                    {!weakNetMode && (
                      <img
                        src={String(st.cover_url || '/src/assets/images/barhamtosh_market_showcase_1796603193983.jpg')}
                        alt={String(st.name)}
                        referrerPolicy="no-referrer"
                        className="h-36 w-full object-cover"
                      />
                    )}
                    <div className="p-4">
                      <div className="text-sm font-bold text-slate-900 dark:text-white">{String(st.name)}</div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {String(st.category)} · {String(st.address)} · تجهيز {String(st.prep_time_min)} د
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          );
        }

        if (section.id === 'mini_map') {
          return (
            <section
              key={section.id}
              className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 md:flex-row md:items-center dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <h3 className="font-display text-base font-bold">خريطة برهمتوش التفاعلية وسجل المنازل</h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  استكشف الشوارع والحارات والعيادات والمساجد والمدارس، أو سجّل منزلك مجانًا لتسهيل التوصيل والطوارئ مع حماية الخصوصية.
                </p>
              </div>
              <button
                onClick={() => onNavigate('map')}
                className="flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-700 whitespace-nowrap shrink-0"
              >
                <MapPin className="h-4 w-4" />
                فتح الخريطة الكاملة
              </button>
            </section>
          );
        }

        if (section.id === 'pros_transport') {
          return (
            <section key={section.id} className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold">المدرسون والحرفيون والمهندسون</h3>
                  <div className="flex items-center gap-3">
                    <button onClick={() => onNavigate('craftsmen')} className="text-xs font-semibold text-orange-700 dark:text-orange-400">
                      دليل الحرفيين
                    </button>
                    <button onClick={() => onNavigate('services')} className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                      عرض الدليل
                    </button>
                  </div>
                </div>
                <div className="mt-3 space-y-2.5">
                  {profiles.slice(0, 4).map((p, idx) => (
                    <div key={idx} className="flex items-center justify-between border-b border-slate-100 pb-2 last:border-0 dark:border-slate-800">
                      <div>
                        <div className="text-sm font-semibold">{String(p.display_name)}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {String(p.specialty)} · {String(p.service_areas)}
                        </div>
                      </div>
                      <span className="font-mono text-xs font-semibold text-amber-600 tabular-nums">
                        ★ {Number(p.rating_avg || 5).toFixed(1)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <h3 className="font-display text-base font-bold">المواصلات والتوصيل السريع</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    اختر بين التوصيل المباشر بحساب المسافة والتتبع الحي على الخريطة، أو رحلات الركاب بتسعير السائق وتثبيت الأجرة.
                  </p>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    onClick={() => onNavigate('delivery')}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-teal-700"
                  >
                    طلب توصيل مباشر
                  </button>
                  <button
                    onClick={() => onNavigate('transport')}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                  >
                    المواصلات والرحلات
                  </button>
                </div>
              </div>
            </section>
          );
        }

        return null;
      })}

      {/* Compact Platform Info Entrance */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <Info className="h-4 w-4 text-amber-600" />
          <div className="text-xs">
            <span className="font-bold text-slate-900 dark:text-white">معلومات التطبيق — About BARHAMTOSH</span>
            <span className="mx-2 text-slate-400">·</span>
            <span className="text-slate-500 dark:text-slate-400">معايير المنظومة المستقلة والهوية البصرية الرسمية.</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/project-export/download"
            download="barhamtosh-super-app-complete.zip"
            className="rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 transition hover:bg-amber-400"
          >
            تنزيل حزمة المشروع (.ZIP)
          </a>
          <button
            onClick={() => onNavigate('about')}
            className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            فتح صفحة معلومات التطبيق
          </button>
        </div>
      </section>

      {/* Full Article Reader & Comments Modal */}
      {readingId !== null && readingArticle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-bold text-teal-700 dark:text-teal-400">
                    {CATEGORY_LABELS[readingArticle.category] || readingArticle.category}
                  </span>
                  <span>·</span>
                  <span>{(readingArticle.published_at || readingArticle.created_at).slice(0, 10)}</span>
                  <span>·</span>
                  <span className="tabular-nums">{readingArticle.views_count} مشاهدة</span>
                </div>
                <h2 className="mt-1.5 font-display text-xl font-extrabold text-slate-900 dark:text-white">
                  {readingArticle.title}
                </h2>
              </div>
              <button
                onClick={() => {
                  setReadingId(null);
                  setReadingArticle(null);
                }}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!weakNetMode && readingArticle.cover_image_url && (
              <img
                src={readingArticle.cover_image_url}
                alt={readingArticle.title}
                referrerPolicy="no-referrer"
                className="mt-4 h-56 w-full rounded-xl object-cover"
              />
            )}

            {/* Source Attribution Box */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-950">
              <div className="flex items-center gap-2">
                <ShieldCheck className={`h-4 w-4 ${readingArticle.source_verified ? 'text-teal-600' : 'text-slate-400'}`} />
                <div>
                  <span className="font-bold">المصدر الموثق: </span>
                  <span>{readingArticle.source_name}</span>
                  {readingArticle.editor_name && (
                    <span className="text-slate-500"> · مراجعة التحرير: {readingArticle.editor_name}</span>
                  )}
                </div>
              </div>
              {readingArticle.source_url && (
                <a
                  href={readingArticle.source_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:underline dark:text-teal-400"
                >
                  رابط المصدر <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            <div className="mt-4 space-y-3 text-sm leading-loose text-slate-700 dark:text-slate-200">
              <p className="font-semibold text-slate-900 dark:text-white">{readingArticle.summary}</p>
              <p className="whitespace-pre-line">{readingArticle.content}</p>
            </div>

            {/* Comments Section */}
            <div className="mt-6 border-t border-slate-200 pt-4 dark:border-slate-800">
              <h3 className="flex items-center gap-2 font-display text-sm font-bold">
                <MessageSquare className="h-4 w-4 text-teal-600" />
                تعليقات القراء ({readingComments.length})
              </h3>
              <div className="mt-3 space-y-2.5">
                {readingComments.map((c, idx) => (
                  <div key={idx} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-bold text-slate-800 dark:text-slate-200">{String(c.author_name)}</span>
                      <span className="font-mono">{String(c.author_bt_id)}</span>
                    </div>
                    <p className="mt-1 text-slate-700 dark:text-slate-300">{String(c.content)}</p>
                  </div>
                ))}
                {readingComments.length === 0 && (
                  <p className="text-xs text-slate-500">لا توجد تعليقات بعد. كن أول من يشارك برأيه.</p>
                )}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!user) return onOpenAuth();
                  if (!commentText.trim()) return;
                  await apiFetch(`/api/news/${readingArticle.id}/comments`, {
                    method: 'POST',
                    body: JSON.stringify({ content: commentText }),
                  });
                  setCommentText('');
                  openArticle(readingArticle.id);
                  loadNews();
                }}
                className="mt-3 flex gap-2"
              >
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="أضف تعليقًا محترمًا..."
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  className="flex items-center gap-1 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-teal-700"
                >
                  <Send className="h-3.5 w-3.5" /> إرسال
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Submit News / Community Announcement Modal */}
      {submitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const res = await apiFetch<{ editorial_status: string }>('/api/news', {
                  method: 'POST',
                  body: JSON.stringify({
                    category: subCategory,
                    title: subTitle,
                    summary: subSummary,
                    content: subContent,
                    source_name: subSource,
                    source_url: subSourceUrl || null,
                    publish_now: subPublishNow,
                  }),
                });
                setSubmitOpen(false);
                setSubTitle('');
                setSubSummary('');
                setSubContent('');
                setSubSource('');
                setSubSourceUrl('');
                setNotice(
                  res.editorial_status === 'published'
                    ? 'تم نشر الخبر الموثق فورًا في البوابة الإخبارية.'
                    : 'تم استلام الخبر وإرساله إلى طابور المراجعة التحريرية للتحقق من المصدر قبل النشر.'
                );
                loadNews();
              } catch (err: unknown) {
                setNotice(err instanceof Error ? err.message : 'تعذر إرسال الخبر');
              }
            }}
            className="w-full max-w-lg space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="font-display text-base font-bold">إرسال خبر أو إعلان مجتمعي للمراجعة التحريرية</h3>
              <button type="button" onClick={() => setSubmitOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              تلتزم بوابة برهمتوش بتوثيق المصادر؛ تُراجع مساهمات الأهالي من هيئة التحرير قبل النشر.
            </p>
            <select
              value={subCategory}
              onChange={(e) => setSubCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {NEWS_CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
            <input
              type="text"
              required
              minLength={5}
              value={subTitle}
              onChange={(e) => setSubTitle(e.target.value)}
              placeholder="عنوان الخبر أو الإعلان"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              value={subSummary}
              onChange={(e) => setSubSummary(e.target.value)}
              placeholder="ملخص سريع (سطر واحد)"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <textarea
              required
              minLength={15}
              rows={4}
              value={subContent}
              onChange={(e) => setSubContent(e.target.value)}
              placeholder="نص الخبر والتفاصيل الكاملة..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                required
                value={subSource}
                onChange={(e) => setSubSource(e.target.value)}
                placeholder="اسم المصدر الموثق (إلزامي)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="url"
                value={subSourceUrl}
                onChange={(e) => setSubSourceUrl(e.target.value)}
                placeholder="رابط المصدر (اختياري)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            {(user?.role === 'admin' || user?.role === 'health_director') && (
              <label className="flex items-center gap-2 text-xs font-medium">
                <input type="checkbox" checked={subPublishNow} onChange={(e) => setSubPublishNow(e.target.checked)} />
                نشر مباشر بالصلاحية الإدارية
              </label>
            )}
            <button
              type="submit"
              className="w-full rounded-lg bg-slate-900 py-2.5 text-xs font-semibold text-white dark:bg-teal-700"
            >
              إرسال الخبر للمراجعة
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
