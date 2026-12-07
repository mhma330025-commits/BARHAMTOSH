/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useEffect, useRef, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { AppShell } from './components/AppShell';
import { AuthModal } from './components/AuthModal';
import { SectionWorkspaceShell } from './components/SectionWorkspaceShell';
import { UnifiedSearchModal } from './components/UnifiedSearchModal';
import { apiFetch } from './lib/api';
import { resolveSectionFromUrl } from './lib/sections';
import { ActivityProfile, Lang, NavTabId, ThemeMode, User } from './types';
import { HomeModule } from './modules/HomeModule';
import { CommunityMessagesModule } from './modules/CommunityMessagesModule';
import { ServicesDirectoryModule } from './modules/ServicesDirectoryModule';
import { MarketTransportModule } from './modules/MarketTransportModule';
import { HealthSuiteModule } from './modules/HealthSuiteModule';
import { VillageMapModule } from './modules/VillageMapModule';
import { CivicDevelopmentModule } from './modules/CivicDevelopmentModule';
import { AssistantAndHubModule } from './modules/AssistantAndHubModule';
import { DashboardsAndAdminModule } from './modules/DashboardsAndAdminModule';
import { InvoicingModule } from './modules/InvoicingModule';
import { DeliveryUberModule } from './modules/DeliveryUberModule';
import { InnovatorsHubModule } from './modules/InnovatorsHubModule';
import { CraftsmenDirectoryModule } from './modules/CraftsmenDirectoryModule';
import { AboutBarhamtoshModule } from './modules/AboutBarhamtoshModule';

function getInitialNavigationState(): { tab: NavTabId; verifyQr: string } {
  const params = new URLSearchParams(window.location.search);
  const qr = params.get('verify_qr') || '';
  if (qr) {
    return { tab: 'invoices', verifyQr: qr };
  }
  const fromUrl = resolveSectionFromUrl();
  return { tab: fromUrl || 'home', verifyQr: '' };
}

export default function App() {
  const initialNav = getInitialNavigationState();
  const [lang, setLang] = useState<Lang>('ar');
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [weakNetMode, setWeakNetMode] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTabId>(initialNav.tab);
  const homeScrollYRef = useRef<number>(0);

  const [user, setUser] = useState<User | null>(null);
  const [profiles, setProfiles] = useState<ActivityProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<number | null>(null);
  const [adminClaimed, setAdminClaimed] = useState(false);

  const [authRoute, setAuthRoute] = useState<'login' | 'register' | null>(() => {
    const path = window.location.pathname.replace(/\/+$/, '');
    return path.endsWith('/register') ? 'register' : path.endsWith('/login') ? 'login' : null;
  });
  const defaultReturnPath = window.location.pathname.startsWith('/BARHAMTOSH') ? '/BARHAMTOSH/' : '/';
  const requestedReturnTo = new URLSearchParams(window.location.search).get('returnTo') || defaultReturnPath;
  const loginReturnToRef = useRef(requestedReturnTo.startsWith('/') && !requestedReturnTo.startsWith('//') && !requestedReturnTo.includes('/login') ? requestedReturnTo : '/');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<Array<Record<string, unknown>>>([]);
  const [initialVerifyQr] = useState(initialNav.verifyQr);

  const navigateToSection = (nextTab: NavTabId, pushUrl = true) => {
    if (activeTab === 'home' && nextTab !== 'home') {
      homeScrollYRef.current = window.scrollY;
    }

    setActiveTab(nextTab);

    if (pushUrl) {
      const targetUrl = nextTab === 'home' ? '/' : `/?section=${encodeURIComponent(nextTab)}`;
      try {
        window.history.pushState({ section: nextTab }, '', targetUrl);
      } catch {
        // ignore history restrictions
      }
    }

    if (nextTab === 'home') {
      requestAnimationFrame(() => {
        window.scrollTo({ top: homeScrollYRef.current, behavior: 'auto' });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const handleBackHome = () => navigateToSection('home');

  const appBasePath = window.location.pathname.startsWith('/BARHAMTOSH') ? '/BARHAMTOSH/' : '/';
  const openLogin = () => {
    if (!authRoute) loginReturnToRef.current = window.location.pathname + window.location.search;
    const loginUrl = appBasePath + 'login?returnTo=' + encodeURIComponent(loginReturnToRef.current || appBasePath);
    window.history.pushState({ page: 'login' }, '', loginUrl);
    setAuthRoute('login');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };
  const switchAuthRoute = (route: 'login' | 'register') => {
    const url = appBasePath + route + '?returnTo=' + encodeURIComponent(loginReturnToRef.current || appBasePath);
    window.history.pushState({ page: route }, '', url);
    setAuthRoute(route);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };
  const closeLogin = () => {
    const target = loginReturnToRef.current || appBasePath;
    window.history.replaceState({}, '', target);
    setAuthRoute(null);
    setActiveTab(resolveSectionFromUrl() || 'home');
  };

  useEffect(() => {
    const onPopState = () => {
      const currentPath = window.location.pathname.replace(/\/+$/, '');
      setAuthRoute(currentPath.endsWith('/register') ? 'register' : currentPath.endsWith('/login') ? 'login' : null);
      const resolved = resolveSectionFromUrl() || 'home';
      setActiveTab(resolved);
      if (resolved === 'home') {
        requestAnimationFrame(() => {
          window.scrollTo({ top: homeScrollYRef.current, behavior: 'auto' });
        });
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    apiFetch<{ adminClaimed: boolean }>('/api/health')
      .then((d) => setAdminClaimed(Boolean(d.adminClaimed)))
      .catch(() => {});
  }, []);

  const refreshAccount = () => {
    apiFetch<{ user: User; profiles: ActivityProfile[]; activeProfileId: number | null }>('/api/auth/me')
      .then((d) => {
        setUser(d.user);
        setProfiles(d.profiles || []);
        setActiveProfileId(d.activeProfileId);
      })
      .catch(() => {});
    apiFetch<{ notifications: Array<Record<string, unknown>> }>('/api/notifications')
      .then((d) => setNotifications(d.notifications || []))
      .catch(() => {});
  };

  useEffect(() => {
    if (!user) return;
    const loadNotifs = () => {
      apiFetch<{ notifications: Array<Record<string, unknown>> }>('/api/notifications')
        .then((d) => setNotifications(d.notifications || []))
        .catch(() => {});
    };
    loadNotifs();
    const timer = setInterval(loadNotifs, 10000);
    return () => clearInterval(timer);
  }, [user]);

  const unreadCount = notifications.filter((n) => Number(n.is_read) === 0).length;

  const renderSectionContent = () => {
    if (activeTab === 'community' || activeTab === 'messages') {
      return (
        <CommunityMessagesModule
          user={user}
          initialSubTab={activeTab === 'messages' ? 'messages' : 'feed'}
          onOpenAuth={openLogin}
        />
      );
    }

    if (activeTab === 'services') {
      return <ServicesDirectoryModule user={user} onOpenAuth={openLogin} />;
    }

    if (activeTab === 'craftsmen') {
      return <CraftsmenDirectoryModule user={user} onOpenAuth={openLogin} />;
    }

    if (activeTab === 'innovators') {
      return <InnovatorsHubModule user={user} onOpenAuth={openLogin} />;
    }

    if (activeTab === 'market' || activeTab === 'transport') {
      return (
        <MarketTransportModule
          user={user}
          mode={activeTab}
          onOpenAuth={openLogin}
        />
      );
    }

    if (activeTab === 'delivery') {
      return (
        <DeliveryUberModule
          user={user}
          onOpenAuth={openLogin}
          onNavigate={navigateToSection}
        />
      );
    }

    if (activeTab === 'health') {
      return <HealthSuiteModule user={user} profiles={profiles} onOpenAuth={openLogin} />;
    }

    if (activeTab === 'map') {
      return <VillageMapModule user={user} onOpenAuth={openLogin} />;
    }

    if (activeTab === 'complaints' || activeTab === 'fund') {
      return (
        <CivicDevelopmentModule
          user={user}
          mode={activeTab}
          onOpenAuth={openLogin}
        />
      );
    }

    if (
      activeTab === 'assistant' ||
      activeTab === 'orders' ||
      activeTab === 'transparency' ||
      activeTab === 'support'
    ) {
      return (
        <AssistantAndHubModule
          user={user}
          mode={activeTab}
          onOpenAuth={openLogin}
          onNavigate={navigateToSection}
        />
      );
    }

    if (activeTab === 'invoices') {
      return (
        <InvoicingModule
          user={user}
          profiles={profiles}
          initialVerifyToken={initialVerifyQr}
          onOpenAuth={openLogin}
          onNavigate={navigateToSection}
        />
      );
    }

    if (activeTab === 'about') {
      return <AboutBarhamtoshModule />;
    }

    if (activeTab === 'account' || activeTab === 'dashboards' || activeTab === 'admin') {
      return (
        <DashboardsAndAdminModule
          user={user}
          profiles={profiles}
          activeProfileId={activeProfileId}
          mode={activeTab}
          onOpenAuth={openLogin}
          onLogout={() => {
            setUser(null);
            setProfiles([]);
            setActiveProfileId(null);
          }}
          onRefreshAccount={refreshAccount}
          onSwitchProfile={setActiveProfileId}
          onNavigate={navigateToSection}
        />
      );
    }

    return null;
  };

  if (authRoute) {
    return (
      <AuthModal
        open
        standalone
        flow={authRoute}
        onSwitchFlow={switchAuthRoute}
        onClose={closeLogin}
        lang={lang}
        adminClaimed={adminClaimed}
        onAuthenticated={(u, profs) => {
          setUser(u);
          setProfiles(profs);
          if (u.role === 'admin') setAdminClaimed(true);
        }}
      />
    );
  }

  return (
    <AppShell
      lang={lang}
      onToggleLang={() => setLang(lang === 'ar' ? 'en' : 'ar')}
      theme={theme}
      onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      weakNetMode={weakNetMode}
      onToggleWeakNet={() => setWeakNetMode(!weakNetMode)}
      activeTab={activeTab}
      onSelectTab={navigateToSection}
      user={user}
      unreadNotifications={unreadCount}
      onOpenSearch={() => setSearchOpen(true)}
      onOpenAuth={openLogin}
      onOpenNotifications={() => setNotifOpen(true)}
    >
      {activeTab === 'home' ? (
        <HomeModule
          lang={lang}
          user={user}
          weakNetMode={weakNetMode}
          onNavigate={navigateToSection}
          onOpenAuth={openLogin}
        />
      ) : (
        <SectionWorkspaceShell sectionId={activeTab} user={user} onBackHome={handleBackHome}>
          {renderSectionContent()}
        </SectionWorkspaceShell>
      )}


      <UnifiedSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={navigateToSection}
      />

      {notifOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-end bg-slate-950/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="flex items-center gap-2 font-display text-base font-bold">
                <Bell className="h-4 w-4 text-teal-600" />
                الإشعارات والتنبيهات
              </h3>
              <div className="flex items-center gap-2">
                <button
                  onClick={async () => {
                    await apiFetch('/api/notifications/read-all', { method: 'POST' });
                    refreshAccount();
                  }}
                  className="text-xs font-semibold text-teal-700 dark:text-teal-400"
                >
                  تحديد الكل كمقروء
                </button>
                <button
                  onClick={() => setNotifOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="mt-3 max-h-[65vh] divide-y divide-slate-100 overflow-y-auto text-xs dark:divide-slate-800">
              {notifications.map((n, i) => (
                <button
                  key={i}
                  onClick={() => {
                    navigateToSection((n.link_module as NavTabId) || 'home');
                    setNotifOpen(false);
                  }}
                  className={`flex w-full flex-col items-start py-3 text-start ${
                    Number(n.is_read) === 0 ? 'font-semibold' : 'opacity-75'
                  }`}
                >
                  <div>{String(n.title)}</div>
                  <div className="mt-0.5 text-slate-500">{String(n.body)}</div>
                </button>
              ))}
              {notifications.length === 0 && <p className="py-6 text-center text-slate-500">لا توجد إشعارات جديدة.</p>}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
