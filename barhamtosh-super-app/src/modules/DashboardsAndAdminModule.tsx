import React, { useEffect, useState } from 'react';
import { UserCircle, PlusCircle, Shield, CheckCircle2, LogOut, ClipboardList, Settings, FileText, Search, Newspaper, Bike, Layers } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import { PROFILE_TYPE_LABELS, VERIFICATION_LABELS } from '../lib/i18n';
import { ActivityProfile, CmsHomepageConfig, InvoiceRecord, NavTabId, NewsArticle, User, VerificationLevel } from '../types';
import { InvoicePrintModal } from '../components/InvoicePrintModal';
import { InvoiceVerifyModal } from '../components/InvoiceVerifyModal';
import { DeliveryDownloadCard } from '../components/DeliveryDownloadCard';

interface Props {
  user: User | null;
  profiles: ActivityProfile[];
  activeProfileId: number | null;
  mode: 'account' | 'dashboards' | 'admin';
  onOpenAuth: () => void;
  onLogout: () => void;
  onRefreshAccount: () => void;
  onSwitchProfile: (id: number | null) => void;
  onNavigate: (tab: NavTabId) => void;
}

const ALL_17_DASHBOARDS = [
  'admin', 'health_director', 'doctor', 'pharmacy', 'lab', 'teacher', 'school',
  'merchant', 'store', 'engineer', 'craftsman', 'innovator', 'farmer',
  'driver', 'organization', 'field_team', 'citizen',
];

export const DashboardsAndAdminModule: React.FC<Props> = ({
  user,
  profiles,
  activeProfileId,
  mode,
  onOpenAuth,
  onLogout,
  onRefreshAccount,
  onSwitchProfile,
  onNavigate,
}) => {
  // New Activity Profile Form
  const [newType, setNewType] = useState('store');
  const [newName, setNewName] = useState('');
  const [newSpec, setNewSpec] = useState('');
  const [newStoreCategory, setNewStoreCategory] = useState('سوبرماركت وخضار');
  const [newServiceAreas, setNewServiceAreas] = useState('برهمتوش — الشارع الرئيسي');
  const [newPrepTime, setNewPrepTime] = useState('20');
  const [newDeliveryAvail, setNewDeliveryAvail] = useState(true);
  const [newPickupAvail, setNewPickupAvail] = useState(true);
  const [newHours, setNewHours] = useState('09:00 - 21:00');
  const [newPrice, setNewPrice] = useState('');
  const [newLicense, setNewLicense] = useState('');
  const [isAdultCert, setIsAdultCert] = useState(true);

  // Admin & CMS & Dev Tasks
  const [adminOverview, setAdminOverview] = useState<{
    users: Array<Record<string, unknown>>;
    pendingProfiles: Array<Record<string, unknown>>;
    auditLogs: Array<Record<string, unknown>>;
  }>({ users: [], pendingProfiles: [], auditLogs: [] });
  const [cmsConfig, setCmsConfig] = useState<CmsHomepageConfig | null>(null);
  const [devTasks, setDevTasks] = useState<Array<Record<string, unknown>>>([]);
  const [selectedDashboardRole, setSelectedDashboardRole] = useState<string>('citizen');
  const [adminTab, setAdminTab] = useState<'governance' | 'editorial' | 'invoices_admin' | 'cms' | 'devboard'>('governance');
  const [editorialArticles, setEditorialArticles] = useState<NewsArticle[]>([]);
  const [reviewNoteMap, setReviewNoteMap] = useState<Record<number, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  // Admin Central Invoicing State
  const [invSearch, setInvSearch] = useState('');
  const [invStatus, setInvStatus] = useState('all');
  const [adminInvData, setAdminInvData] = useState<{
    invoices: InvoiceRecord[];
    corrections: Array<Record<string, unknown>>;
    auditLogs: Array<Record<string, unknown>>;
    providers: Array<{ user_id: number; name: string; barhamtosh_id: string; invoicing_enabled: number; tax_registration_number: string }>;
    summary: { totalInvoices: number; totalValue: number; totalCollected: number; totalRemaining: number; cancelledCount: number; overdueCount: number };
  } | null>(null);
  const [seqPrefix, setSeqPrefix] = useState('INV');
  const [globalTaxEnabled, setGlobalTaxEnabled] = useState(false);
  const [globalTaxRate, setGlobalTaxRate] = useState(14);
  const [etaEnv, setEtaEnv] = useState('preprod_sandbox');
  const [adminInvoiceModalId, setAdminInvoiceModalId] = useState<number | null>(null);
  const [adminVerifyToken, setAdminVerifyToken] = useState('');
  const [adminVerifyOpen, setAdminVerifyOpen] = useState(false);

  const loadAdminInvoices = async (qStr = invSearch, stStr = invStatus) => {
    try {
      const qs = new URLSearchParams();
      if (qStr.trim()) qs.set('q', qStr.trim());
      if (stStr !== 'all') qs.set('status', stStr);
      const res = await apiFetch<NonNullable<typeof adminInvData> & { globalSettings?: { tax_enabled: boolean; default_tax_rate: number; eta_environment: string } }>(
        `/api/invoices/admin/all?${qs.toString()}`
      );
      setAdminInvData(res);
      if (res.globalSettings) {
        setGlobalTaxEnabled(Boolean(res.globalSettings.tax_enabled));
        setGlobalTaxRate(Number(res.globalSettings.default_tax_rate ?? 14));
        setEtaEnv(String(res.globalSettings.eta_environment || 'preprod_sandbox'));
      }
    } catch {
      // requires admin
    }
  };

  const loadEditorialArticles = async () => {
    try {
      const res = await apiFetch<{ articles: NewsArticle[] }>('/api/news?status=all');
      setEditorialArticles(res.articles || []);
    } catch {
      // requires admin
    }
  };

  useEffect(() => {
    if (mode === 'admin') {
      apiFetch<typeof adminOverview>('/api/admin/overview')
        .then((d) => setAdminOverview(d))
        .catch(() => {});
      apiFetch<{ config: CmsHomepageConfig }>('/api/cms/homepage')
        .then((d) => setCmsConfig(d.config))
        .catch(() => {});
      apiFetch<{ tasks: Array<Record<string, unknown>> }>('/api/dev-tasks')
        .then((d) => setDevTasks(d.tasks || []))
        .catch(() => {});
      loadAdminInvoices();
      loadEditorialArticles();
    }
  }, [mode, user]);

  if (mode === 'account') {
    if (!user) {
      return (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <UserCircle className="mx-auto h-12 w-12 text-slate-400" />
          <h1 className="mt-3 font-display text-xl font-bold">الحساب الموحد — برهمتوش</h1>
          <p className="mt-1 text-xs text-slate-500">سجل برقم الهاتف ورمز التحقق للحصول على معرف BARHAMTOSH ID فريد وإدارة جميع أنشطتك من مكان واحد.</p>
          <button onClick={onOpenAuth} className="mt-5 rounded-lg bg-slate-900 px-6 py-2.5 text-xs font-semibold text-white dark:bg-teal-700">
            دخول / إنشاء حساب موحد
          </button>
        </div>
      );
    }

    const ver = VERIFICATION_LABELS[user.verification_level];

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <div className="flex items-center gap-2 text-xs">
              <span className="font-mono font-bold text-amber-600">{user.barhamtosh_id}</span>
              <span>·</span>
              <span className={`font-semibold ${ver.tone}`}>{ver.ar}</span>
              <span>·</span>
              <span className="text-slate-500">{PROFILE_TYPE_LABELS[user.role]?.ar || user.role}</span>
            </div>
            <h1 className="mt-1 font-display text-2xl font-extrabold">{user.name}</h1>
            <div className="mt-1 text-xs text-slate-500">@{user.username} · {user.phone}</div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => onNavigate('invoices')}
              className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-teal-700"
            >
              <FileText className="h-4 w-4" /> الفواتير الإلكترونية
            </button>
            <button
              onClick={() => {
                setAuthToken(null);
                onLogout();
              }}
              className="flex items-center gap-1.5 rounded-lg border border-red-200 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-900/50 dark:text-red-300"
            >
              <LogOut className="h-4 w-4" /> تسجيل الخروج
            </button>
          </div>
        </div>

        {notice && (
          <div className="flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const res = await apiFetch<{ storeId?: number | null }>('/api/profiles', {
                  method: 'POST',
                  body: JSON.stringify({
                    profile_type: newType,
                    display_name: newName,
                    specialty: newType === 'store' ? newStoreCategory : newSpec,
                    store_category: newType === 'store' ? newStoreCategory : undefined,
                    service_areas: newServiceAreas,
                    prep_time_min: Number(newPrepTime || 20),
                    delivery_available: newDeliveryAvail,
                    pickup_available: newPickupAvail,
                    hours: newHours,
                    indicative_price: newPrice,
                    license_number: newLicense || null,
                    is_adult_certified: isAdultCert,
                  }),
                });
                setNewName('');
                setNewSpec('');
                setNewPrice('');
                setNewLicense('');
                setNotice(
                  res.storeId
                    ? 'تم تسجيل المتجر وإنشاء واجهته في سوق برهمتوش بنجاح! يمكنك إضافة منتجاتك الآن من قسم السوق.'
                    : 'تم إنشاء ملف النشاط الجديد وربطه بحسابك الموحد.'
                );
                onRefreshAccount();
              } catch (err: unknown) {
                setNotice(err instanceof Error ? err.message : 'تعذر إضافة الملف');
              }
            }}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <PlusCircle className="h-4 w-4 text-teal-600" />
              تسجيل نشاط جديد (متجر، طبيب، صيدلية، حرفي...)
            </h2>
            <p className="text-[11px] text-slate-500">
              اختر نوع النشاط لربطه بحسابك الموحد، وتُفعَّل خانات المتجر تلقائيًا عند التسجيل كمتجر أو سوبرماركت.
            </p>

            {/* Visual Quick-Pick Grid for Common Activity Registrations */}
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'store', label: 'متجر / سوبرماركت' },
                { id: 'doctor', label: 'طبيب / عيادة' },
                { id: 'pharmacy', label: 'صيدلية' },
                { id: 'lab', label: 'معمل تحاليل' },
                { id: 'teacher', label: 'مدرس / تعليم' },
                { id: 'craftsman', label: 'حرفي / فني' },
                { id: 'engineer', label: 'مهندس' },
                { id: 'merchant', label: 'تاجر جملة' },
                { id: 'driver', label: 'سائق / توصيل' },
              ].map((qp) => (
                <button
                  key={qp.id}
                  type="button"
                  onClick={() => setNewType(qp.id)}
                  className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                    newType === qp.id
                      ? 'border-amber-500 bg-amber-50 text-amber-950 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-200'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  {qp.label}
                </button>
              ))}
            </div>

            <select value={newType} onChange={(e) => setNewType(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
              {Object.entries(PROFILE_TYPE_LABELS)
                .filter(([k]) => !['admin', 'health_director', 'citizen'].includes(k))
                .map(([k, v]) => (
                  <option key={k} value={k}>{v.ar}</option>
                ))}
            </select>

            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={newType === 'store' ? 'اسم المتجر أو السوبرماركت التجاري' : 'الاسم التجاري أو المهني'}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />

            {newType === 'store' ? (
              <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900/50 dark:bg-amber-950/20">
                <div className="text-[11px] font-bold text-amber-900 dark:text-amber-300">خانات المتجر وأقسام السوق</div>
                <select
                  value={newStoreCategory}
                  onChange={(e) => setNewStoreCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="سوبرماركت وخضار">السوبرماركت والبقالة والخضار</option>
                  <option value="مطاعم وطعام">مطاعم ومشويات وطعام</option>
                  <option value="صيدليات">صيدليات وعناية</option>
                  <option value="أجهزة ومنزل">أجهزة منزلية وإلكترونيات</option>
                  <option value="ملابس وأحذية">ملابس وأحذية ومفروشات</option>
                  <option value="مستلزمات زراعية وعدد">مستلزمات زراعية وعدد</option>
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={newServiceAreas}
                    onChange={(e) => setNewServiceAreas(e.target.value)}
                    placeholder="عنوان المتجر ببرهمتوش"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="number"
                    min={5}
                    value={newPrepTime}
                    onChange={(e) => setNewPrepTime(e.target.value)}
                    placeholder="زمن التجهيز (دقيقة)"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div className="flex flex-wrap gap-4 text-xs text-slate-700 dark:text-slate-300">
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={newDeliveryAvail} onChange={(e) => setNewDeliveryAvail(e.target.checked)} />
                    توصيل للمنازل
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={newPickupAvail} onChange={(e) => setNewPickupAvail(e.target.checked)} />
                    استلام من المتجر
                  </label>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={newSpec}
                  onChange={(e) => setNewSpec(e.target.value)}
                  placeholder="التخصص الدقيق"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={newServiceAreas}
                  onChange={(e) => setNewServiceAreas(e.target.value)}
                  placeholder="العنوان / نطاق الخدمة"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <input type="text" value={newHours} onChange={(e) => setNewHours(e.target.value)} placeholder="ساعات العمل" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
              <input type="text" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} placeholder="سعر استرشادي / الكشف" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
            </div>
            <input type="text" value={newLicense} onChange={(e) => setNewLicense(e.target.value)} placeholder="رقم الترخيص أو السجل التجاري (اختياري)" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
            {(newType === 'driver' || newType === 'courier') && (
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input type="checkbox" checked={isAdultCert} onChange={(e) => setIsAdultCert(e.target.checked)} />
                أقر بأني بالغ مستوفٍ لشروط العمل والتراخيص القانونية
              </label>
            )}
            <div className="flex gap-2">
              <button type="submit" className="flex-1 rounded-lg bg-slate-900 py-2.5 text-xs font-semibold text-white dark:bg-teal-700">
                {newType === 'store' ? 'تسجيل المتجر في السوق' : 'إنشاء ملف النشاط'}
              </button>
              {newType === 'store' && (
                <button
                  type="button"
                  onClick={() => onNavigate('market')}
                  className="rounded-lg border border-amber-500 px-3 py-2.5 text-xs font-bold text-amber-800 hover:bg-amber-50 dark:text-amber-300"
                >
                  فتح السوق
                </button>
              )}
            </div>
          </form>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-bold">ملفات الأنشطة المرتبطة بحسابي ({profiles.length})</h2>
            <p className="text-xs text-slate-500">كل ملف نشاط مستقل بلوحة تحكمه وصلاحياته لكنه يتبع حسابك الواحد.</p>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {profiles.map((p) => (
                <div key={p.id} className="flex items-center justify-between py-3">
                  <div>
                    <div className="text-sm font-bold">{p.display_name}</div>
                    <div className="text-xs text-slate-500">
                      {PROFILE_TYPE_LABELS[p.profile_type]?.ar || p.profile_type} · {VERIFICATION_LABELS[p.verification_level]?.ar}
                    </div>
                  </div>
                  <button
                    onClick={async () => {
                      await apiFetch('/api/auth/switch-profile', {
                        method: 'POST',
                        body: JSON.stringify({ profileId: p.id }),
                      });
                      onSwitchProfile(p.id);
                      setNotice(`تم التبديل إلى لوحة: ${p.display_name}`);
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      activeProfileId === p.id
                        ? 'bg-teal-700 text-white'
                        : 'border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {activeProfileId === p.id ? 'نشط حاليًا' : 'تفعيل اللوحة'}
                  </button>
                </div>
              ))}
              {profiles.length === 0 && <p className="py-4 text-xs text-slate-500">لا توجد ملفات نشاط إضافية بعد.</p>}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'dashboards') {
    const activeProfile = profiles.find((p) => p.id === activeProfileId);
    const currentRole = selectedDashboardRole || activeProfile?.profile_type || 'citizen';

    const roleRouteMap: Record<string, { desc: string; target: NavTabId; actionLabel: string }> = {
      admin: { desc: 'إدارة المستخدمين، التوثيق، الشكاوى، المحتوى CMS، وسجل التدقيق.', target: 'admin', actionLabel: 'فتح مركز الإدارة' },
      health_director: { desc: 'مراقبة المنشآت الصحية والقوافل الطبية والتنبيهات الصحية المعتمدة.', target: 'health', actionLabel: 'إدارة الخدمات الصحية' },
      doctor: { desc: 'كتابة الوصفات الإلكترونية (روشتتي)، طلب التحاليل، واستقبال حجوزات المرضى.', target: 'health', actionLabel: 'فتح لوحة الطبيب وروشتتي' },
      pharmacy: { desc: 'استقبال الوصفات المعتمدة بموافقة المريض وتوثيق الصرف.', target: 'health', actionLabel: 'فتح طابور الصيدلية' },
      lab: { desc: 'استقبال طلبات تحاليلتي، إدخال النتائج، واعتماد المختص وإصدار PDF.', target: 'health', actionLabel: 'فتح لوحة المعمل' },
      teacher: { desc: 'إدارة الحصص، المجموعات التعليمية، وحجوزات أولياء الأمور.', target: 'services', actionLabel: 'لوحة المدرس' },
      school: { desc: 'نشر أخبار المدرسة والجداول والأنشطة الرسمية.', target: 'community', actionLabel: 'صفحة المدرسة' },
      merchant: { desc: 'إدارة توريدات الجملة والمحاصيل والطلبات.', target: 'market', actionLabel: 'لوحة التاجر' },
      store: { desc: 'إدارة المنتجات، المخزون، الخصومات، والفواتير.', target: 'market', actionLabel: 'لوحة المتجر' },
      engineer: { desc: 'طلبات المعاينة، عروض الأسعار، ومتابعة المشروعات الهندسية.', target: 'services', actionLabel: 'لوحة المهندس' },
      craftsman: { desc: 'طلبات الصيانة وعروض الأسعار وتوثيق الأعمال.', target: 'craftsmen', actionLabel: 'لوحة الحرفي والفني' },
      innovator: { desc: 'إدارة الأفكار المسجلة، مراحل التطوير، والملكية الفكرية.', target: 'innovators', actionLabel: 'مختبر الابتكار' },
      farmer: { desc: 'عرض المحاصيل والأسعار الاسترشادية وطلبات الري.', target: 'services', actionLabel: 'سوق المزارعين' },
      driver: { desc: 'تقديم عروض الأجرة للركاب وإدارة الرحلات النشطة.', target: 'transport', actionLabel: 'لوحة السائق والمندوب' },
      organization: { desc: 'مبادرات التكافل الاجتماعي والتبرعات الشفافة.', target: 'services', actionLabel: 'لوحة الجمعية' },
      field_team: { desc: 'تنفيذ مهام الصيانة المحالة من الشكاوى وتسجيل المصروفات.', target: 'complaints', actionLabel: 'العمليات الميدانية' },
      citizen: { desc: 'متابعة الطلبات، الملف الصحي، المواعيد، والمشاركة المجتمعية.', target: 'orders', actionLabel: 'مركز طلباتي' },
    };

    const meta = roleRouteMap[currentRole] || roleRouteMap.citizen;

    return (
      <div className="space-y-6">
        <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
          <h1 className="font-display text-2xl font-extrabold">نظام تعدد لوحات التحكم (17 لوحة متخصصة)</h1>
          <p className="mt-1 text-xs text-slate-500">كل لوحة تُظهر فقط الوظائف والأدوات الخاصة بصاحب الدور.</p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {ALL_17_DASHBOARDS.map((roleKey) => (
            <button
              key={roleKey}
              onClick={() => setSelectedDashboardRole(roleKey)}
              className={`rounded-xl border p-3 text-start text-xs font-semibold transition ${
                currentRole === roleKey
                  ? 'border-teal-600 bg-slate-900 text-white dark:bg-teal-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {PROFILE_TYPE_LABELS[roleKey]?.ar || roleKey}
            </button>
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs font-semibold text-teal-700 dark:text-teal-400">اللوحة المحددة</div>
          <h2 className="mt-1 font-display text-xl font-bold">{PROFILE_TYPE_LABELS[currentRole]?.ar}</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{meta.desc}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              onClick={() => onNavigate(meta.target)}
              className="rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white dark:bg-teal-700"
            >
              {meta.actionLabel}
            </button>
            <button
              onClick={() => onNavigate('invoices')}
              className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
            >
              <FileText className="h-4 w-4 text-teal-600" />
              نظام الفواتير الإلكترونية
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Admin Center + CMS + Dev Task Board
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold">
            <Shield className="h-6 w-6 text-amber-500" />
            مركز إدارة القرية، CMS، ولوحة المهام البرمجية
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            حوكمة المنصة، مستويات التوثيق، سجل التدقيق، تعديل الصفحة الرئيسية دون كود، ولوحة المهام الهندسية.
          </p>
        </div>

        <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {[
            { id: 'governance', label: 'الإدارة والتوثيق والتدقيق' },
            { id: 'editorial', label: 'التحرير والأخبار' },
            { id: 'invoices_admin', label: 'الفواتير الإلكترونية المركزية' },
            { id: 'cms', label: 'إدارة المحتوى CMS' },
            { id: 'devboard', label: 'خريطة النظام والمهام الهندسية' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setAdminTab(t.id as typeof adminTab);
                if (t.id === 'invoices_admin') loadAdminInvoices();
                if (t.id === 'editorial') loadEditorialArticles();
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                adminTab === t.id
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200">
          {notice}
        </div>
      )}

      {adminTab === 'governance' && (
        (!user || (user.role !== 'admin' && user.role !== 'health_director')) ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            <p className="font-bold">هذا القسم مقصور على مدير المنصة المعتمد فقط.</p>
            <p className="mt-1">التسجيل العادي لا يمنح صلاحيات إدارية؛ استخدم تبويب دخول/تفعيل المدير لتسجيل الدخول بصلاحية الإدارة.</p>
            <button onClick={onOpenAuth} className="mt-3 rounded-lg bg-amber-600 px-4 py-2 font-semibold text-white">
              دخول أو تفعيل مدير المنصة
            </button>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-display text-base font-bold">اعتماد مستويات توثيق ملفات الأنشطة</h2>
              <div className="mt-3 max-h-80 space-y-2 overflow-y-auto text-xs">
                {adminOverview.pendingProfiles.map((p) => (
                  <div key={Number(p.id)} className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
                    <div>
                      <div className="font-bold">{String(p.display_name)}</div>
                      <div className="text-slate-500">
                        {String(p.owner_name)} · {VERIFICATION_LABELS[p.verification_level as VerificationLevel]?.ar}
                      </div>
                    </div>
                    <select
                      value={String(p.verification_level)}
                      onChange={async (e) => {
                        await apiFetch(`/api/admin/profiles/${p.id}/verify`, {
                          method: 'PATCH',
                          body: JSON.stringify({ verification_level: e.target.value }),
                        });
                        setNotice('تم تحديث مستوى التوثيق وتسجيله في سجل التدقيق.');
                        const ov = await apiFetch<typeof adminOverview>('/api/admin/overview');
                        setAdminOverview(ov);
                      }}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      {Object.entries(VERIFICATION_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>{v.ar}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-display text-base font-bold">سجل التدقيق والأمان (Audit Log)</h2>
              <div className="mt-3 max-h-80 divide-y divide-slate-100 overflow-y-auto text-xs dark:divide-slate-800">
                {adminOverview.auditLogs.map((log, i) => (
                  <div key={i} className="py-2">
                    <div className="font-mono font-semibold text-teal-700 dark:text-teal-400">{String(log.action)}</div>
                    <div className="text-slate-500">
                      {String(log.actor_name || 'النظام')} · {String(log.entity_type)} #{String(log.entity_id)} · {String(log.details)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
              <div>
                <h3 className="flex items-center gap-2 font-display text-sm font-bold">
                  <Bike className="h-4 w-4 text-teal-600" />
                  تشغيل أسطول التوصيل المباشر والمندوبين
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  إدارة التوزيع اليدوي للطلبات، ضبط تسعير الكيلومتر والحد الأدنى، ومراقبة المندوبين على الخريطة الحية.
                </p>
              </div>
              <button
                onClick={() => onNavigate('delivery')}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-teal-700"
              >
                فتح لوحة تشغيل التوصيل
              </button>
            </div>
          </div>
        )
      )}

      {adminTab === 'editorial' && (
        (!user || (user.role !== 'admin' && user.role !== 'health_director')) ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            <p className="font-bold">إدارة التحرير وتوثيق المصادر متاحة لهيئة التحرير والإدارة المعتمدة فقط.</p>
            <button onClick={onOpenAuth} className="mt-3 rounded-lg bg-amber-600 px-4 py-2 font-semibold text-white">
              دخول أو تفعيل مدير المنصة
            </button>
          </div>
        ) : (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-display text-base font-bold">
                <Newspaper className="h-4 w-4 text-teal-600" />
                طابور المراجعة التحريرية وتوثيق المصادر ({editorialArticles.length})
              </h2>
              <button onClick={loadEditorialArticles} className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                تحديث القائمة
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {editorialArticles.map((art) => (
                <div key={art.id} className="space-y-2 py-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-900 dark:text-white">{art.title}</div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="font-semibold text-teal-700 dark:text-teal-400">{art.editorial_status}</span>
                      <span>·</span>
                      <span>المصدر: {art.source_name}</span>
                      <span>·</span>
                      <span>{art.source_verified ? 'مصدر موثق' : 'بانتظار التوثيق'}</span>
                    </div>
                  </div>
                  <p className="text-slate-500">{art.summary}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={reviewNoteMap[art.id] || ''}
                      onChange={(e) => setReviewNoteMap({ ...reviewNoteMap, [art.id]: e.target.value })}
                      placeholder="ملاحظة المراجعة التحريرية..."
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      onClick={async () => {
                        await apiFetch(`/api/news/${art.id}/review`, {
                          method: 'PATCH',
                          body: JSON.stringify({
                            editorial_status: 'published',
                            source_verified: true,
                            review_note: reviewNoteMap[art.id] || 'معتمد من هيئة التحرير',
                          }),
                        });
                        setNotice(`تم اعتماد ونشر الخبر: ${art.title}`);
                        loadEditorialArticles();
                      }}
                      className="rounded-lg bg-teal-700 px-3 py-1.5 font-semibold text-white"
                    >
                      اعتماد ونشر
                    </button>
                    <button
                      onClick={async () => {
                        await apiFetch(`/api/news/${art.id}/review`, {
                          method: 'PATCH',
                          body: JSON.stringify({
                            editorial_status: 'published',
                            source_verified: true,
                            is_featured: true,
                          }),
                        });
                        setNotice('تم التثبيت كخبر رئيسي في الصفحة الأولى.');
                        loadEditorialArticles();
                      }}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold dark:border-slate-700"
                    >
                      خبر رئيسي
                    </button>
                    <button
                      onClick={async () => {
                        await apiFetch(`/api/news/${art.id}/review`, {
                          method: 'PATCH',
                          body: JSON.stringify({
                            editorial_status: 'rejected',
                            source_verified: false,
                            review_note: reviewNoteMap[art.id] || 'يرجى إرفاق مصدر موثق',
                          }),
                        });
                        setNotice('تم رفض المادة مع إشعار الكاتب.');
                        loadEditorialArticles();
                      }}
                      className="rounded-lg border border-red-200 px-3 py-1.5 font-semibold text-red-700 dark:border-red-900 dark:text-red-300"
                    >
                      رفض
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )
      )}

      {adminTab === 'cms' && cmsConfig && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <Settings className="h-4 w-4 text-teal-600" />
              إدارة أقسام الصفحة الرئيسية والبانرات دون تعديل الكود
            </h2>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">عنوان البانر الرئيسي</label>
              <input
                type="text"
                value={cmsConfig.heroBannerTitle}
                onChange={(e) => setCmsConfig({ ...cmsConfig, heroBannerTitle: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">النص الفرعي للبانر</label>
              <input
                type="text"
                value={cmsConfig.heroBannerSubtitle}
                onChange={(e) => setCmsConfig({ ...cmsConfig, heroBannerSubtitle: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold">ترتيب وإظهار أقسام الصفحة الرئيسية:</div>
            {cmsConfig.sections.map((sec, idx) => (
              <div key={sec.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800">
                <span>{sec.title}</span>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={sec.visible}
                      onChange={(e) => {
                        const next = [...cmsConfig.sections];
                        next[idx] = { ...sec, visible: e.target.checked };
                        setCmsConfig({ ...cmsConfig, sections: next });
                      }}
                    />
                    ظاهر
                  </label>
                  <input
                    type="number"
                    value={sec.order}
                    onChange={(e) => {
                      const next = [...cmsConfig.sections];
                      next[idx] = { ...sec, order: Number(e.target.value) };
                      setCmsConfig({ ...cmsConfig, sections: next });
                    }}
                    className="w-14 rounded border border-slate-300 px-2 py-1 text-center font-mono dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </div>
            ))}
          </div>

          <button
            onClick={async () => {
              try {
                await apiFetch('/api/cms/homepage', { method: 'PUT', body: JSON.stringify(cmsConfig) });
                setNotice('تم حفظ إعدادات الصفحة الرئيسية في قاعدة البيانات بنجاح.');
              } catch (err: unknown) {
                setNotice(err instanceof Error ? err.message : 'يتطلب صلاحية مدير المنصة');
              }
            }}
            className="rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white dark:bg-teal-700"
          >
            حفظ تغييرات CMS
          </button>
        </div>
      )}

      {adminTab === 'invoices_admin' && (
        (!user || (user.role !== 'admin' && user.role !== 'health_director')) ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center text-xs text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            <p className="font-bold">لوحة الإشراف المركزي للفواتير متاحة لمدير المنصة فقط.</p>
            <button onClick={onOpenAuth} className="mt-3 rounded-lg bg-amber-600 px-4 py-2 font-semibold text-white">
              دخول أو تفعيل مدير المنصة
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {adminInvData && (
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                {[
                  { label: 'إجمالي الفواتير', val: adminInvData.summary.totalInvoices },
                  { label: 'القيمة الإجمالية', val: `${adminInvData.summary.totalValue.toLocaleString()} ج.م` },
                  { label: 'المحصل فعليًا', val: `${adminInvData.summary.totalCollected.toLocaleString()} ج.م` },
                  { label: 'المتبقي المستحق', val: `${adminInvData.summary.totalRemaining.toLocaleString()} ج.م` },
                  { label: 'ملغاة / متأخرة', val: `${adminInvData.summary.cancelledCount} / ${adminInvData.summary.overdueCount}` },
                ].map((k, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <div className="text-[11px] text-slate-500">{k.label}</div>
                    <div className="mt-1 font-mono text-lg font-extrabold tabular-nums">{k.val}</div>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-base font-bold">سجل الفواتير المركزي على مستوى القرية</h2>
                <div className="flex flex-wrap gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={invSearch}
                      onChange={(e) => setInvSearch(e.target.value)}
                      placeholder="رقم الفاتورة / مقدم الخدمة / العميل..."
                      className="rounded-lg border border-slate-300 bg-white pr-8 pl-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <select
                    value={invStatus}
                    onChange={(e) => setInvStatus(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="all">كل الحالات</option>
                    <option value="issued">مستحقة</option>
                    <option value="partially_paid">مدفوعة جزئيًا</option>
                    <option value="paid">مدفوعة</option>
                    <option value="overdue">متأخرة</option>
                    <option value="cancelled">ملغاة</option>
                  </select>
                  <button
                    onClick={() => loadAdminInvoices(invSearch, invStatus)}
                    className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white dark:bg-teal-700"
                  >
                    بحث
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                      <th className="py-2 text-start">رقم الفاتورة</th>
                      <th className="py-2 text-start">مقدم الخدمة</th>
                      <th className="py-2 text-start">العميل</th>
                      <th className="py-2 text-end">الإجمالي</th>
                      <th className="py-2 text-end">المدفوع</th>
                      <th className="py-2 text-start">الحالة</th>
                      <th className="py-2 text-end">عرض</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(adminInvData?.invoices || []).map((inv) => (
                      <tr key={inv.id}>
                        <td className="py-2.5 font-mono font-bold">{inv.invoice_number}</td>
                        <td className="py-2.5">{inv.provider_display_name}</td>
                        <td className="py-2.5">{inv.customer_name}</td>
                        <td className="py-2.5 text-end font-mono font-bold tabular-nums">{Number(inv.total_amount).toLocaleString()} ج.م</td>
                        <td className="py-2.5 text-end font-mono tabular-nums">{Number(inv.paid_amount).toLocaleString()} ج.م</td>
                        <td className="py-2.5 font-semibold">{inv.status}</td>
                        <td className="py-2.5 text-end">
                          <button
                            onClick={() => setAdminInvoiceModalId(inv.id)}
                            className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-semibold dark:border-slate-700"
                          >
                            مراجعة
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Global Numbering & Tax Settings + Provider Permissions */}
            <div className="grid gap-6 lg:grid-cols-2">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch('/api/invoices/settings', {
                    method: 'PUT',
                    body: JSON.stringify({
                      scope: 'global',
                      sequence_prefix: seqPrefix,
                      tax_enabled: globalTaxEnabled,
                      default_tax_rate: globalTaxRate,
                      eta_environment: etaEnv,
                    }),
                  });
                  setNotice('تم تحديث قواعد الترقيم والتسلسل والضرائب المركزية.');
                  loadAdminInvoices();
                }}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <h3 className="font-display text-sm font-bold">إعدادات الترقيم والضرائب وبيئة ETA المركزية</h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">بادئة الترقيم</label>
                    <input type="text" value={seqPrefix} onChange={(e) => setSeqPrefix(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-950" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">نسبة الضريبة الافتراضية (%)</label>
                    <input type="number" min="0" max="25" value={globalTaxRate} onChange={(e) => setGlobalTaxRate(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-950" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">بيئة مصلحة الضرائب ETA</label>
                    <select value={etaEnv} onChange={(e) => setEtaEnv(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                      <option value="preprod_sandbox">PreProd / Sandbox (جاهزية)</option>
                      <option value="production">Production (بوابة الإنتاج)</option>
                    </select>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={globalTaxEnabled} onChange={(e) => setGlobalTaxEnabled(e.target.checked)} />
                  <span>تفعيل الضرائب افتراضيًا لمقدمي الخدمات</span>
                </label>
                <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-teal-700">
                  حفظ قواعد الفوترة المركزية
                </button>
              </form>

              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="font-display text-sm font-bold">صلاحيات مقدمي الخدمات وسجل التصحيحات ({adminInvData?.corrections.length || 0})</h3>
                <div className="mt-3 max-h-56 divide-y divide-slate-100 overflow-y-auto text-xs dark:divide-slate-800">
                  {(adminInvData?.providers || []).map((p) => (
                    <div key={p.user_id} className="flex items-center justify-between py-2">
                      <div>
                        <div className="font-semibold">{p.name}</div>
                        <div className="font-mono text-[11px] text-slate-500">{p.barhamtosh_id} {p.tax_registration_number ? `· ض: ${p.tax_registration_number}` : ''}</div>
                      </div>
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/invoices/admin/providers/${p.user_id}/permission`, {
                            method: 'PATCH',
                            body: JSON.stringify({ provider_invoicing_enabled: p.invoicing_enabled !== 1 }),
                          });
                          setNotice(`تم تحديث صلاحية الفوترة لـ ${p.name}`);
                          loadAdminInvoices();
                        }}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                          p.invoicing_enabled === 1
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800'
                            : 'bg-red-50 text-red-800 border border-red-200 dark:bg-red-950/30 dark:text-red-300 dark:border-red-800'
                        }`}
                      >
                        {p.invoicing_enabled === 1 ? 'مُفعّل (إيقاف)' : 'موقوف (تفعيل)'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <InvoicePrintModal
              invoiceId={adminInvoiceModalId}
              user={user}
              onClose={() => setAdminInvoiceModalId(null)}
              onChanged={() => loadAdminInvoices()}
              onOpenVerify={(tok) => {
                setAdminVerifyToken(tok);
                setAdminVerifyOpen(true);
              }}
            />
            <InvoiceVerifyModal open={adminVerifyOpen} initialToken={adminVerifyToken} onClose={() => setAdminVerifyOpen(false)} />
          </div>
        )
      )}

      {adminTab === 'devboard' && (
        <div className="space-y-6">
          <DeliveryDownloadCard />
          {/* Interactive IA, Sitemap & User Flows Architecture Blueprint */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <Layers className="h-4 w-4 text-teal-600" />
              هندسة المعلومات وخريطة الموقع وتدفقات المستخدم (IA, Sitemap & User Flows)
            </h2>
            <div className="grid gap-3 md:grid-cols-3 text-xs">
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="font-bold text-teal-700 dark:text-teal-400">1. البوابة الإخبارية (الصفحة الافتراضية)</div>
                <p className="mt-1 text-slate-500">
                  أخبار برهمتوش، تنبيهات رسمية عاجلة، قصص المجتمع، توثيق المصادر، المراجعة التحريرية، والوصول السريع للخدمات.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="font-bold text-teal-700 dark:text-teal-400">2. التوصيل المتكامل (Uber-Grade)</div>
                <p className="mt-1 text-slate-500">
                  عميل (خريطة + تقدير المسافة والرسوم + تتبع WebSocket + OTP) ↔ مندوب (توفر + قبول + مراحل + أرباح) ↔ تشغيل إداري، بواجهة API موحدة.
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                <div className="font-bold text-teal-700 dark:text-teal-400">3. التكامل المركزي (صحة + سوق + فواتير)</div>
                <p className="mt-1 text-slate-500">
                  توليد توصيل تلقائي من طلبات السوق أو روشتتي/تحاليلتي مع حماية البيانات الطبية وربط الفواتير الإلكترونية المركزية.
                </p>
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-600 dark:bg-slate-950 dark:text-slate-300">
              Flow 1 (Newsroom): Open App → Default News Portal → Filter/Read + Source Verification → Submit Community News (pending_review) → Editorial Admin Approve & Broadcast (WS)<br />
              Flow 2 (Delivery): Pick Map Pins → /api/delivery/estimate → Create Order + 4-Digit OTP → Live WS Dispatch → Adult Courier Claims/Bids → Live GPS Steps → Verify OTP + Invoice + Rating
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <ClipboardList className="h-4 w-4 text-teal-600" />
              لوحة إدارة المهام البرمجية ومراحل التصنيع (Backlog → Completed & Tested)
            </h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                    <th className="py-2 text-start">الوحدة / المرحلة</th>
                    <th className="py-2 text-start">المهمة وشروط القبول</th>
                    <th className="py-2 text-start">الملفات المتأثرة</th>
                    <th className="py-2 text-start">المسؤول</th>
                    <th className="py-2 text-start">الاختبار</th>
                    <th className="py-2 text-start">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {devTasks.map((t) => (
                    <tr key={Number(t.id)}>
                      <td className="py-2.5 font-bold">{String(t.module_name)}</td>
                      <td className="py-2.5">
                        <div className="font-semibold">{String(t.title)}</div>
                        <div className="text-[11px] text-slate-500">{String(t.acceptance_criteria)}</div>
                      </td>
                      <td className="py-2.5 font-mono text-[11px] text-slate-500">{String(t.affected_files)}</td>
                      <td className="py-2.5">{String(t.owner_name)}</td>
                      <td className="py-2.5 text-teal-700 dark:text-teal-400">{String(t.test_status)}</td>
                      <td className="py-2.5 font-semibold">{String(t.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
