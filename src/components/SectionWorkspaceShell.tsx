import React, { useEffect, useState } from 'react';
import { ArrowRight, Bell, Check, ClipboardList, Link2, Settings, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { SECTION_REGISTRY } from '../lib/sections';
import { NavTabId, User } from '../types';

interface SectionWorkspaceShellProps {
  sectionId: NavTabId;
  user: User | null;
  onBackHome: () => void;
  children: React.ReactNode;
}

export const SectionWorkspaceShell: React.FC<SectionWorkspaceShellProps> = ({
  sectionId,
  user,
  onBackHome,
  children,
}) => {
  const meta = SECTION_REGISTRY[sectionId];
  const Icon = meta.icon;

  const [drawerMode, setDrawerMode] = useState<'notifications' | 'logs' | 'settings' | null>(null);
  const [sectionNotifs, setSectionNotifs] = useState<Array<Record<string, unknown>>>([]);
  const [sectionLogs, setSectionLogs] = useState<Array<Record<string, unknown>>>([]);
  const [copiedLink, setCopiedLink] = useState(false);

  const loadSectionFeed = async () => {
    try {
      const res = await apiFetch<{
        notifications: Array<Record<string, unknown>>;
        logs: Array<Record<string, unknown>>;
      }>(`/api/sections/${sectionId}/feed`, {}, true);
      setSectionNotifs(res.notifications || []);
      setSectionLogs(res.logs || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (drawerMode === 'notifications' || drawerMode === 'logs') {
      loadSectionFeed();
    }
  }, [drawerMode, sectionId, user?.id]);

  const directUrl = `${window.location.origin}/?section=${sectionId}`;

  const handleCopyDirectLink = async () => {
    try {
      await navigator.clipboard.writeText(directUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-5">
      {/* Independent Section Header Bar */}
      <header className={`rounded-2xl border bg-white p-4 dark:bg-slate-900 ${meta.accentBorder}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${meta.accentBg} ${meta.accentBorder} ${meta.accentText}`}>
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <button
                  onClick={onBackHome}
                  className="inline-flex items-center gap-1 font-bold text-slate-700 hover:text-teal-700 dark:text-slate-200 dark:hover:text-teal-400"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                  العودة إلى الرئيسية
                </button>
                <span aria-hidden="true">/</span>
                <span className={meta.accentText}>{meta.titleEn}</span>
              </div>
              <h1 className="mt-0.5 font-display text-xl font-extrabold text-slate-900 dark:text-white md:text-2xl">
                {meta.titleAr}
              </h1>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{meta.subtitleAr}</p>
            </div>
          </div>

          {/* Section-Scoped Tools: Direct Link, Section Notifications, Section Activity Log, Section Permissions */}
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              onClick={handleCopyDirectLink}
              title="نسخ الرابط المباشر للقسم"
              className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Link2 className="h-3.5 w-3.5" />}
              <span>{copiedLink ? 'تم نسخ الرابط' : 'رابط القسم'}</span>
            </button>

            <button
              onClick={() => setDrawerMode(drawerMode === 'notifications' ? null : 'notifications')}
              className={`flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition whitespace-nowrap ${
                drawerMode === 'notifications'
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-teal-600 dark:bg-teal-700'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Bell className="h-3.5 w-3.5" />
              <span>إشعارات القسم</span>
            </button>

            <button
              onClick={() => setDrawerMode(drawerMode === 'logs' ? null : 'logs')}
              className={`flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition whitespace-nowrap ${
                drawerMode === 'logs'
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-teal-600 dark:bg-teal-700'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <ClipboardList className="h-3.5 w-3.5" />
              <span>سجل العمليات</span>
            </button>

            <button
              onClick={() => setDrawerMode(drawerMode === 'settings' ? null : 'settings')}
              className={`flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition whitespace-nowrap ${
                drawerMode === 'settings'
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-teal-600 dark:bg-teal-700'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
              <span>صلاحيات القسم</span>
            </button>
          </div>
        </div>

        {/* Section-Scoped Inline Panel (Notifications / Activity Log / Settings & Permissions) */}
        {drawerMode && (
          <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">
            <div className="flex items-center justify-between pb-2">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {drawerMode === 'notifications' && `إشعارات قسم: ${meta.titleAr}`}
                {drawerMode === 'logs' && `سجل عمليات قسم: ${meta.titleAr}`}
                {drawerMode === 'settings' && `إعدادات وصلاحيات قسم: ${meta.titleAr}`}
              </h2>
              <button
                onClick={() => setDrawerMode(null)}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {drawerMode === 'notifications' && (
              <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto text-xs dark:divide-slate-800">
                {!user ? (
                  <p className="py-3 text-slate-500">سجّل الدخول لعرض الإشعارات المرتبطة بهذا القسم.</p>
                ) : sectionNotifs.length === 0 ? (
                  <p className="py-3 text-slate-500">لا توجد إشعارات خاصة بهذا القسم حاليًا.</p>
                ) : (
                  sectionNotifs.map((n, i) => (
                    <div key={i} className="py-2.5">
                      <div className="font-bold text-slate-900 dark:text-white">{String(n.title)}</div>
                      <div className="mt-0.5 text-slate-600 dark:text-slate-300">{String(n.body)}</div>
                    </div>
                  ))
                )}
              </div>
            )}

            {drawerMode === 'logs' && (
              <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto text-xs dark:divide-slate-800">
                {!user ? (
                  <p className="py-3 text-slate-500">سجّل الدخول لاستعراض سجل عملياتك في هذا القسم.</p>
                ) : sectionLogs.length === 0 ? (
                  <p className="py-3 text-slate-500">لا توجد عمليات مسجلة لك في هذا القسم بعد.</p>
                ) : (
                  sectionLogs.map((l, i) => (
                    <div key={i} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <div>
                        <span className="font-mono font-bold text-teal-700 dark:text-teal-400">{String(l.action)}</span>
                        <span className="mx-1.5 text-slate-400">·</span>
                        <span className="text-slate-700 dark:text-slate-200">{String(l.details || l.entity_id)}</span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {String(l.created_at).slice(0, 16)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {drawerMode === 'settings' && (
              <div className="grid gap-3 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-950 sm:grid-cols-2">
                <div>
                  <div className="font-bold text-slate-800 dark:text-slate-200">سياسة الصلاحيات</div>
                  <p className="mt-1 leading-relaxed text-slate-600 dark:text-slate-400">{meta.permissionsNoteAr}</p>
                </div>
                <div>
                  <div className="font-bold text-slate-800 dark:text-slate-200">المسار المباشر للقسم</div>
                  <div className="mt-1 font-mono text-[11px] text-teal-700 dark:text-teal-400" dir="ltr">
                    /?section={sectionId}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    صلاحيتك الحالية: {user ? `${user.name} (${user.barhamtosh_id})` : 'زائر — قراءة عامة فقط'}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </header>

      {/* Strict Section Content Slot */}
      <div>{children}</div>
    </div>
  );
};
