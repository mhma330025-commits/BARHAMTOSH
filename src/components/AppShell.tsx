import React, { useEffect, useState } from 'react';
import {
  Home, Briefcase, MapPin, Users, UserCircle, MessageSquare, ShoppingBag, Car,
  Stethoscope, AlertTriangle, Landmark, Lightbulb, Sparkles, CalendarCheck,
  LayoutDashboard, BarChart3, LifeBuoy, Shield, Search, Bell, Sun, Moon,
  Languages, Wifi, WifiOff, Download, PanelRightClose, PanelRightOpen, RefreshCw, FileText, Bike, Hammer, Info, Menu, X
} from 'lucide-react';
import { Lang, NavTabId, ThemeMode, User } from '../types';
import { t } from '../lib/i18n';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA';
import { flushOfflineQueue, getOfflineQueue } from '../lib/api';

interface AppShellProps {
  lang: Lang;
  onToggleLang: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  weakNetMode: boolean;
  onToggleWeakNet: () => void;
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  user: User | null;
  unreadNotifications: number;
  onOpenSearch: () => void;
  onOpenAuth: () => void;
  onOpenNotifications: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  lang,
  onToggleLang,
  theme,
  onToggleTheme,
  weakNetMode,
  onToggleWeakNet,
  activeTab,
  onSelectTab,
  user,
  unreadNotifications,
  onOpenSearch,
  onOpenAuth,
  onOpenNotifications,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [showIosModal, setShowIosModal] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  // Treat the mobile section sheet as a modal and support keyboard dismissal.
  useEffect(() => {
    if (!showMobileMenu) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowMobileMenu(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showMobileMenu]);
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const queuedCount = getOfflineQueue().length;
  const copy = t(lang);

  const navItems: Array<{ id: NavTabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: copy.nav.home, icon: Home },
    { id: 'services', label: copy.nav.services, icon: Briefcase },
    { id: 'craftsmen', label: copy.nav.craftsmen, icon: Hammer },
    { id: 'market', label: copy.nav.market, icon: ShoppingBag },
    { id: 'transport', label: copy.nav.transport, icon: Car },
    { id: 'delivery', label: copy.nav.delivery, icon: Bike },
    { id: 'health', label: copy.nav.health, icon: Stethoscope },
    { id: 'map', label: copy.nav.map, icon: MapPin },
    { id: 'community', label: copy.nav.community, icon: Users },
    { id: 'messages', label: copy.nav.messages, icon: MessageSquare },
    { id: 'complaints', label: copy.nav.complaints, icon: AlertTriangle },
    { id: 'fund', label: copy.nav.fund, icon: Landmark },
    { id: 'innovators', label: copy.nav.innovators, icon: Lightbulb },
    { id: 'assistant', label: copy.nav.assistant, icon: Sparkles },
    { id: 'orders', label: copy.nav.orders, icon: CalendarCheck },
    { id: 'invoices', label: copy.nav.invoices, icon: FileText },
    { id: 'dashboards', label: copy.nav.dashboards, icon: LayoutDashboard },
    { id: 'transparency', label: copy.nav.transparency, icon: BarChart3 },
    { id: 'support', label: copy.nav.support, icon: LifeBuoy },
    { id: 'account', label: copy.nav.account, icon: UserCircle },
    { id: 'about', label: copy.nav.about, icon: Info },
    { id: 'admin', label: copy.nav.admin, icon: Shield },
  ];

  const mobileTabs: Array<{ id: NavTabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: copy.nav.home, icon: Home },
    { id: 'services', label: copy.nav.services, icon: Briefcase },
    { id: 'map', label: copy.nav.map, icon: MapPin },
    { id: 'community', label: copy.nav.community, icon: Users },
    { id: 'account', label: copy.nav.account, icon: UserCircle },
  ];

  const handleSyncQueue = async () => {
    const count = await flushOfflineQueue();
    setSyncMessage(count > 0 ? `تمت مزامنة ${count} طلبات معلقة` : 'لا توجد طلبات جاهزة للمزامنة');
    setTimeout(() => setSyncMessage(null), 3000);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#0B111B] dark:text-slate-100">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`fixed top-0 bottom-0 z-30 hidden border-slate-200 bg-white transition-all duration-200 dark:border-slate-800 dark:bg-[#0F172A] lg:flex lg:flex-col ${
          lang === 'ar' ? 'right-0 border-l' : 'left-0 border-r'
        } ${collapsed ? 'w-[76px]' : 'w-64'}`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
          {!collapsed && (
            <button onClick={() => onSelectTab('home')} className="flex items-center gap-2.5 text-start">
              <img
                src="/src/assets/images/barhamtosh_emblem_icon_1796603194628.jpg"
                alt="شعار برهمتوش"
                referrerPolicy="no-referrer"
                className="h-9 w-9 rounded-lg object-cover"
              />
              <div>
                <div className="font-display text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {copy.brand}
                </div>
                <div className="text-[10px] font-medium tracking-wider text-amber-600 dark:text-amber-400">
                  {copy.brandSub}
                </div>
              </div>
            </button>
          )}
          <button
            onClick={() => setCollapsed(!collapsed)}
            aria-label="طي أو توسيع القائمة الجانبية"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            {collapsed ? <PanelRightOpen className="h-5 w-5" /> : <PanelRightClose className="h-5 w-5" />}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                title={item.label}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-teal-600 dark:text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {!collapsed && (
          <div className="border-t border-slate-200 p-3 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <div className="flex items-center justify-between">
              <span>{isOnline ? copy.online : copy.offline}</span>
              <span className="font-mono text-amber-600 dark:text-amber-400">Dakahlia</span>
            </div>
          </div>
        )}
      </aside>

      {/* Main Content Wrapper */}
      <div
        className={`flex min-h-screen flex-col transition-all duration-200 ${
          lang === 'ar' ? (collapsed ? 'lg:pr-[76px]' : 'lg:pr-64') : collapsed ? 'lg:pl-[76px]' : 'lg:pl-64'
        }`}
      >
        {/* Clean 3-Zone Top Header Bar */}
        <header className="sticky top-0 z-20 flex h-14 min-w-0 items-center justify-between gap-1.5 border-b border-slate-200 bg-white/95 px-2 backdrop-blur-md dark:border-slate-800 dark:bg-[#0F172A]/95 sm:gap-3 sm:px-4 lg:h-16 lg:px-6 no-print">
          {/* Zone 1: Mobile Brand Mark */}
          <div className="flex min-w-0 items-center gap-1.5 shrink-0 lg:hidden">
            <img
              src="/src/assets/images/barhamtosh_emblem_icon_1796603194628.jpg"
              alt="برهمتوش"
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-lg object-cover"
            />
            <span className="max-w-[74px] truncate font-display text-sm font-extrabold text-slate-900 dark:text-white whitespace-nowrap sm:max-w-none sm:text-base">
              {copy.brand}
            </span>
          </div>

          {/* Zone 2: Unified Search Trigger */}
          <button
            onClick={onOpenSearch}
            className="flex h-9 min-w-0 flex-1 max-w-xl items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2 text-[11px] text-slate-500 transition hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 sm:h-10 sm:gap-2.5 sm:px-3 sm:text-xs"
          >
            <Search className="h-4 w-4 shrink-0 text-teal-600" />
            <span className="truncate">{copy.searchPlaceholder}</span>
          </button>

          {/* Zone 3: Controls + Primary Account Action */}
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
            <button
              onClick={onToggleWeakNet}
              title={copy.weakNet}
              className={`hidden sm:flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition ${
                weakNetMode
                  ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {isOnline && !weakNetMode ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
              <span className="hidden xl:inline whitespace-nowrap">{weakNetMode ? 'إنترنت ضعيف' : 'شبكة عادية'}</span>
            </button>

            <button
              onClick={onToggleLang}
              aria-label="تبديل اللغة"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Languages className="h-4 w-4" />
            </button>

            <button
              onClick={onToggleTheme}
              aria-label="تبديل الوضع الليلي والنهاري"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>

            <a
              href="/api/project-export/download"
              download="barhamtosh-super-app-complete.zip"
              title="تنزيل حزمة المشروع كاملة (.ZIP)"
              className="hidden sm:inline-flex h-10 items-center gap-1.5 rounded-lg bg-amber-500 px-3 text-xs font-extrabold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>تنزيل ZIP</span>
            </a>

            {!isInstalled && (isInstallable || isIOS) && (
              <button
                onClick={() => (isInstallable ? install() : setShowIosModal(true))}
                className="hidden md:flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="h-4 w-4" />
                تثبيت التطبيق
              </button>
            )}

            {user && (
              <button
                onClick={onOpenNotifications}
                aria-label="الإشعارات"
                className="relative flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifications > 0 && (
                  <span className="absolute top-1.5 right-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-600 px-1 text-[10px] font-bold text-white tabular-nums">
                    {unreadNotifications}
                  </span>
                )}
              </button>
            )}

            {user ? (
              <button
                onClick={() => onSelectTab('account')}
                className="flex h-10 items-center gap-2 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-700 dark:hover:bg-teal-600 whitespace-nowrap shrink-0"
              >
                <span className="max-w-[100px] truncate">{user.name}</span>
                <span className="hidden sm:inline font-mono text-[11px] text-amber-300">{user.barhamtosh_id}</span>
              </button>
            ) : (
              <button
                onClick={onOpenAuth}
                className="h-10 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
              >
                {copy.signIn}
              </button>
            )}
          </div>
        </header>

        {/* Connectivity & Offline Queue Strip */}
        {(!isOnline || weakNetMode || queuedCount > 0 || syncMessage) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200 no-print">
            <span>
              {!isOnline
                ? 'أنت غير متصل بالإنترنت حاليًا — يتم عرض البيانات المخزنة مؤقتًا وحفظ طلباتك لإرسالها فور عودة الاتصال.'
                : weakNetMode
                ? 'وضع الإنترنت الضعيف مفعّل — تم تقليل الوسائط وحفظ المسودات تلقائيًا.'
                : syncMessage || `توجد ${queuedCount} طلبات محفوظة بانتظار المزامنة.`}
            </span>
            {queuedCount > 0 && isOnline && (
              <button
                onClick={handleSyncQueue}
                className="flex items-center gap-1 rounded-md bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white"
              >
                <RefreshCw className="h-3 w-3" />
                مزامنة الآن ({queuedCount})
              </button>
            )}
          </div>
        )}

        {/* Main Workspace Viewport */}
        <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-3 py-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-4 sm:py-5 lg:px-6 lg:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Tab Bar (5 core items, <= 15% height cap) */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 grid h-[calc(4rem+env(safe-area-inset-bottom))] grid-cols-6 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md dark:border-slate-800 dark:bg-[#0F172A]/95 lg:hidden no-print">
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onSelectTab(tab.id)}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                active ? 'text-teal-700 dark:text-teal-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
        <button type="button" onClick={() => setShowMobileMenu(true)} aria-label="فتح جميع أقسام برهمتوش" aria-expanded={showMobileMenu} aria-haspopup="dialog" className={`flex min-h-[44px] flex-col items-center justify-center gap-1 text-[11px] font-medium ${!mobileTabs.some((tab) => tab.id === activeTab) ? "text-teal-700 dark:text-teal-400" : "text-slate-500 dark:text-slate-400"}`}>
          <Menu className="h-5 w-5" />
          <span>المزيد</span>
        </button>
      </nav>

      {showMobileMenu && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="جميع أقسام برهمتوش">
          <button className="absolute inset-0 bg-slate-950/55 backdrop-blur-sm" onClick={() => setShowMobileMenu(false)} aria-label="إغلاق القائمة" />
          <section className="absolute inset-x-0 bottom-0 max-h-[min(85dvh,760px)] overscroll-contain overflow-y-auto rounded-t-3xl border-t border-slate-200 bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl dark:border-slate-700 dark:bg-[#0F172A]">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-base font-extrabold">جميع أقسام برهمتوش</h2>
              <button onClick={() => setShowMobileMenu(false)} className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="إغلاق"><X className="h-5 w-5" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button key={item.id} aria-current={active ? "page" : undefined} onClick={() => { onSelectTab(item.id); setShowMobileMenu(false); }} className={`flex min-h-12 min-w-0 items-center gap-2 rounded-xl border px-3 py-3 text-start text-xs font-semibold transition ${active ? 'border-teal-600 bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300' : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'}`}>
                    <Icon className="h-4 w-4 shrink-0" /><span className="min-w-0 truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* iOS Install Instructions Modal */}
      {showIosModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-bold">تثبيت تطبيق برهمتوش على iPhone / iPad</h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              1. اضغط على زر <strong>المشاركة (Share)</strong> في شريط متصفح Safari.<br />
              2. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
            </p>
            <button
              onClick={() => setShowIosModal(false)}
              className="mt-4 w-full rounded-lg bg-slate-900 py-2.5 text-xs font-semibold text-white dark:bg-teal-600"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
