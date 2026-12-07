import React, { useEffect, useState } from 'react';
import { Search, X, ArrowUpLeft } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { NavTabId } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: NavTabId) => void;
}

interface SearchResults {
  users?: Array<{ id: number; barhamtosh_id: string; name: string; username: string }>;
  profiles?: Array<{ id: number; profile_type: string; display_name: string; specialty: string }>;
  stores?: Array<{ id: number; name: string; category: string }>;
  products?: Array<{ id: number; name: string; price: number; store_name: string }>;
  jobs?: Array<{ id: number; title: string; category: string }>;
  realEstate?: Array<{ id: number; title: string; price: number }>;
  posts?: Array<{ id: number; title: string; content: string }>;
  events?: Array<{ id: number; title: string; event_date: string }>;
  locations?: Array<{ id: number; name: string; street_or_district: string }>;
  news?: Array<{ id: number; title: string; source_name: string }>;
}

export const UnifiedSearchModal: React.FC<Props> = ({ open, onClose, onNavigate }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResults>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setResults({});
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await apiFetch<{ results: SearchResults }>(`/api/search?q=${encodeURIComponent(query)}`);
        setResults(res.results || {});
      } catch {
        setResults({});
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [query, open]);

  if (!open) return null;

  const groups: Array<{ title: string; tab: NavTabId; items: Array<{ label: string; sub: string }> }> = (
    [
      {
        title: 'الأخبار والتنبيهات الموثقة',
        tab: 'home' as NavTabId,
        items: (results.news || []).map((n) => ({ label: n.title, sub: `المصدر: ${n.source_name}` })),
      },
      {
        title: 'الأشخاص (دون كشف أرقام الهواتف)',
        tab: 'community' as NavTabId,
        items: (results.users || []).map((u) => ({ label: u.name, sub: `${u.barhamtosh_id} · @${u.username}` })),
      },
      {
        title: 'الحرفيون والفنيون',
        tab: 'craftsmen' as NavTabId,
        items: (results.profiles || [])
          .filter((p) => p.profile_type === 'craftsman' || p.profile_type === 'technician')
          .map((p) => ({ label: p.display_name, sub: p.specialty })),
      },
      {
        title: 'الأطباء والمدرسون والمهندسون',
        tab: 'services' as NavTabId,
        items: (results.profiles || [])
          .filter((p) => p.profile_type !== 'craftsman' && p.profile_type !== 'technician')
          .map((p) => ({ label: p.display_name, sub: p.specialty })),
      },
      {
        title: 'المتاجر والمنتجات',
        tab: 'market' as NavTabId,
        items: [
          ...(results.stores || []).map((s) => ({ label: s.name, sub: s.category })),
          ...(results.products || []).map((p) => ({ label: p.name, sub: `${p.store_name} · ${p.price} ج.م` })),
        ],
      },
      {
        title: 'الخريطة والمواقع',
        tab: 'map' as NavTabId,
        items: (results.locations || []).map((l) => ({ label: l.name, sub: l.street_or_district })),
      },
      {
        title: 'الوظائف والعقارات والمناسبات والمنشورات',
        tab: 'services' as NavTabId,
        items: [
          ...(results.jobs || []).map((j) => ({ label: j.title, sub: j.category })),
          ...(results.realEstate || []).map((r) => ({ label: r.title, sub: `${r.price} ج.م` })),
          ...(results.events || []).map((e) => ({ label: e.title, sub: e.event_date })),
          ...(results.posts || []).map((p) => ({ label: p.title || p.content.slice(0, 40), sub: 'منشور مجتمعي' })),
        ],
      },
    ]
  ).filter((g) => g.items.length > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/65 p-4 pt-16 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <Search className="h-5 w-5 shrink-0 text-teal-600" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث في برهمتوش: اسم، خدمة، BT-100025، متجر، موقع..."
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
          />
          <button
            onClick={onClose}
            aria-label="إغلاق البحث"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-4">
          {loading && <p className="py-6 text-center text-xs text-slate-500">جارٍ البحث الموحد...</p>}
          {!loading && query.trim().length < 2 && (
            <p className="py-6 text-center text-xs text-slate-500">
              اكتب حرفين على الأقل للبحث الموحد عبر الأشخاص، المتاجر، المدرسين، الأطباء، العقارات، والخريطة.
            </p>
          )}
          {!loading && query.trim().length >= 2 && groups.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-500">لا توجد نتائج مطابقة لـ "{query}"</p>
          )}
          <div className="space-y-4">
            {groups.map((g) => (
              <div key={g.title}>
                <h4 className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">{g.title}</h4>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {g.items.map((item, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        onNavigate(g.tab);
                        onClose();
                      }}
                      className="flex w-full items-center justify-between px-3.5 py-2.5 text-start transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    >
                      <div>
                        <div className="text-sm font-medium text-slate-900 dark:text-white">{item.label}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{item.sub}</div>
                      </div>
                      <ArrowUpLeft className="h-4 w-4 text-slate-400" />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
