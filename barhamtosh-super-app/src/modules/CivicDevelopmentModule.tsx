import React, { useEffect, useState } from 'react';
import { AlertTriangle, Landmark, Wrench, Building2, CheckCircle2, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { User } from '../types';

interface Props {
  user: User | null;
  mode: 'complaints' | 'fund';
  onOpenAuth: () => void;
}

export const CivicDevelopmentModule: React.FC<Props> = ({ user, mode, onOpenAuth }) => {
  const [complaints, setComplaints] = useState<Array<Record<string, unknown>>>([]);
  const [fieldOps, setFieldOps] = useState<Array<Record<string, unknown>>>([]);
  const [assets, setAssets] = useState<Array<Record<string, unknown>>>([]);
  const [projects, setProjects] = useState<Array<Record<string, unknown>>>([]);

  // Internal section filters
  const [cmpFilter, setCmpFilter] = useState('all');
  const [cmpSearch, setCmpSearch] = useState('');
  const [fundSearch, setFundSearch] = useState('');

  // Forms
  const [cmpCat, setCmpCat] = useState('lighting');
  const [cmpTitle, setCmpTitle] = useState('');
  const [cmpDesc, setCmpDesc] = useState('');
  const [cmpLoc, setCmpLoc] = useState('');

  const [prjTitle, setPrjTitle] = useState('');
  const [prjBudget, setPrjBudget] = useState('');
  const [prjDesc, setPrjDesc] = useState('');
  const [contribMap, setContribMap] = useState<Record<number, string>>({});

  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = () => {
    if (mode === 'complaints') {
      apiFetch<{
        complaints: Array<Record<string, unknown>>;
        fieldOps: Array<Record<string, unknown>>;
        assets: Array<Record<string, unknown>>;
      }>('/api/complaints', {}, true)
        .then((d) => {
          setComplaints(d.complaints || []);
          setFieldOps(d.fieldOps || []);
          setAssets(d.assets || []);
        })
        .catch(() => {});
    } else {
      apiFetch<{ projects: Array<Record<string, unknown>> }>('/api/fund/projects', {}, true)
        .then((d) => setProjects(d.projects || []))
        .catch(() => {});
    }
  };

  useEffect(() => {
    loadAll();
  }, [user, mode]);

  const filteredComplaints = complaints.filter((c) => {
    if (cmpFilter !== 'all' && String(c.category) !== cmpFilter) return false;
    if (cmpSearch.trim()) {
      const hay = `${c.tracking_code} ${c.title} ${c.description} ${c.location_text}`.toLowerCase();
      if (!hay.includes(cmpSearch.trim().toLowerCase())) return false;
    }
    return true;
  });

  const filteredProjects = projects.filter((p) => {
    if (!fundSearch.trim()) return true;
    const hay = `${p.project_code} ${p.title} ${p.description}`.toLowerCase();
    return hay.includes(fundSearch.trim().toLowerCase());
  });

  return (
    <div className="space-y-6">
      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {mode === 'complaints' && (
        <div className="space-y-6">
          {/* Section-internal search & category filter */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all', label: 'الكل' },
                { id: 'lighting', label: 'الإنارة' },
                { id: 'garbage', label: 'النظافة' },
                { id: 'roads', label: 'الطرق' },
                { id: 'water', label: 'المياه' },
                { id: 'sewage', label: 'الصرف' },
                { id: 'electricity', label: 'الكهرباء' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setCmpFilter(cat.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    cmpFilter === cat.id
                      ? 'bg-amber-600 text-white'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={cmpSearch}
                onChange={(e) => setCmpSearch(e.target.value)}
                placeholder="بحث برقم المتابعة أو الموقع..."
                className="h-9 rounded-lg border border-slate-300 bg-white pr-8 pl-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!user) return onOpenAuth();
                const res = await apiFetch<{ tracking_code: string }>('/api/complaints', {
                  method: 'POST',
                  body: JSON.stringify({ category: cmpCat, title: cmpTitle, description: cmpDesc, location_text: cmpLoc }),
                });
                setCmpTitle('');
                setCmpDesc('');
                setCmpLoc('');
                setNotice(`تم تسجيل الشكوى برقم متابعة ${res.tracking_code}`);
                loadAll();
              }}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="flex items-center gap-2 font-display text-base font-bold">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                تقديم شكوى أو اقتراح للقرية
              </h2>
              <p className="text-[11px] text-slate-500">
                توضيح: لا يدعي التطبيق إرسال الشكوى رسميًا إلى جهة حكومية خارجية دون اتفاق وتكامل فعلي؛ يتم التتبع عبر رقم المتابعة والفرق الميدانية.
              </p>
              <select
                value={cmpCat}
                onChange={(e) => setCmpCat(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="lighting">الإنارة</option>
                <option value="garbage">القمامة والنظافة</option>
                <option value="roads">الطرق والحفر</option>
                <option value="sewage">الصرف الصحي</option>
                <option value="water">المياه</option>
                <option value="electricity">الكهرباء</option>
                <option value="encroachment">الإشغالات والمرافق</option>
              </select>
              <input
                type="text"
                required
                value={cmpTitle}
                onChange={(e) => setCmpTitle(e.target.value)}
                placeholder="عنوان المشكلة"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                required
                value={cmpLoc}
                onChange={(e) => setCmpLoc(e.target.value)}
                placeholder="الموقع بالتحديد في برهمتوش"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <textarea
                rows={3}
                required
                value={cmpDesc}
                onChange={(e) => setCmpDesc(e.target.value)}
                placeholder="تفاصيل البلاغ..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <button type="submit" className="w-full rounded-lg bg-slate-900 py-2.5 text-xs font-semibold text-white dark:bg-teal-700">
                إرسال البلاغ وإصدار رقم متابعة
              </button>
            </form>

            <div className="space-y-4 lg:col-span-8">
              {filteredComplaints.map((c) => (
                <div key={Number(c.id)} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-bold text-amber-600">{String(c.tracking_code)}</span>
                    <span className="text-slate-500">{String(c.category)} · {String(c.status)}</span>
                  </div>
                  <h3 className="mt-1.5 font-display text-base font-bold">{String(c.title)}</h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{String(c.description)}</p>
                  <div className="mt-2 text-xs text-slate-500">
                    الموقع: {String(c.location_text)} {c.assigned_team ? `· الفريق: ${String(c.assigned_team)}` : ''}
                  </div>
                  {Boolean(c.resolution_note) && (
                    <div className="mt-2 rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-950">{String(c.resolution_note)}</div>
                  )}
                </div>
              ))}
              {filteredComplaints.length === 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  لا توجد شكاوى مطابقة للبحث أو التصنيف المحدد.
                </div>
              )}
            </div>
          </div>

          {/* Field Operations & Public Assets Registry */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="flex items-center gap-2 font-display text-base font-bold">
                <Wrench className="h-4 w-4 text-teal-600" />
                مركز العمليات الميدانية
              </h3>
              <div className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {fieldOps.map((op, i) => (
                  <div key={i} className="py-3">
                    <div className="flex justify-between font-bold">
                      <span>{String(op.team_name)}</span>
                      <span className="font-mono text-teal-700 dark:text-teal-400 tabular-nums">{Number(op.expense_amount)} ج.م</span>
                    </div>
                    <div className="mt-1 text-slate-500">{String(op.location_text)} · المواد: {String(op.materials_used || 'قيد التحديد')}</div>
                    <div className="mt-1 text-slate-600 dark:text-slate-300">{String(op.report_summary || op.status)}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="flex items-center gap-2 font-display text-base font-bold">
                <Building2 className="h-4 w-4 text-teal-600" />
                سجل الممتلكات والخدمات العامة
              </h3>
              <p className="mt-1 text-[11px] text-slate-500">لا تُضاف بيانات الأصول الحساسة أو تُعدل إلا بتفويض الجهة المختصة.</p>
              <div className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {assets.map((a, i) => (
                  <div key={i} className="py-3">
                    <div className="flex justify-between font-bold">
                      <span>{String(a.name)}</span>
                      <span className="font-mono text-slate-500">{String(a.asset_code)}</span>
                    </div>
                    <div className="mt-1 text-slate-500">
                      {String(a.asset_type)} · {String(a.location_text)} · الحالة: {String(a.condition_status)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {mode === 'fund' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
            <strong>إفصاح قانوني وتنظيمي:</strong> صندوق تنمية برهمتوش هو <strong>صندوق تنمية مجتمعي</strong> وليس بنكًا مصرفيًا، ولا يحتفظ التطبيق بأموال الجمهور دون إطار قانوني وقنوات دفع مرخصة، مع مراجعة فنية ومالية ومجلس أمناء وتدقيق علني للفواتير.
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
              المشروعات التنموية المسجلة: <span className="font-mono tabular-nums">{filteredProjects.length}</span>
            </span>
            <div className="relative">
              <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={fundSearch}
                onChange={(e) => setFundSearch(e.target.value)}
                placeholder="بحث في المشروعات..."
                className="h-9 rounded-lg border border-slate-300 bg-white pr-8 pl-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!user) return onOpenAuth();
                const res = await apiFetch<{ project_code: string }>('/api/fund/projects', {
                  method: 'POST',
                  body: JSON.stringify({ title: prjTitle, target_budget: Number(prjBudget), description: prjDesc }),
                });
                setPrjTitle('');
                setPrjBudget('');
                setPrjDesc('');
                setNotice(`تم تقديم مقترح المشروع ${res.project_code} للمراجعة الفنية والمالية.`);
                loadAll();
              }}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="flex items-center gap-2 font-display text-base font-bold">
                <Landmark className="h-4 w-4 text-teal-600" />
                اقتراح مشروع تنموي جديد
              </h2>
              <input
                type="text"
                required
                value={prjTitle}
                onChange={(e) => setPrjTitle(e.target.value)}
                placeholder="عنوان المشروع المقترح"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="number"
                required
                value={prjBudget}
                onChange={(e) => setPrjBudget(e.target.value)}
                placeholder="الميزانية التقديرية (ج.م)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <textarea
                rows={3}
                required
                value={prjDesc}
                onChange={(e) => setPrjDesc(e.target.value)}
                placeholder="أهداف المشروع والأثر المتوقع..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <button type="submit" className="w-full rounded-lg bg-slate-900 py-2.5 text-xs font-semibold text-white dark:bg-teal-700">
                رفع للمراجعة الفنية والمالية
              </button>
            </form>

            <div className="space-y-4 lg:col-span-8">
              {filteredProjects.map((p) => {
                const id = Number(p.id);
                const target = Number(p.target_budget || 1);
                const raised = Number(p.raised_amount || 0);
                const pct = Math.min(100, Math.round((raised / target) * 100));
                const expenses = (p.expenses as Array<Record<string, unknown>>) || [];
                return (
                  <div key={id} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-bold text-teal-700 dark:text-teal-400">{String(p.project_code)}</span>
                      <span className="text-slate-500">{p.trustee_approved ? 'معتمد من مجلس الأمناء' : 'قيد المراجعة'} · {String(p.status)}</span>
                    </div>
                    <h3 className="mt-1.5 font-display text-base font-bold">{String(p.title)}</h3>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{String(p.description)}</p>

                    <div className="mt-4">
                      <div className="flex justify-between text-xs font-mono tabular-nums">
                        <span>المساهمات: {raised.toLocaleString()} ج.م</span>
                        <span>المستهدف: {target.toLocaleString()} ج.م ({pct}%)</span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div className="h-full bg-teal-600" style={{ width: `${pct}%` }} />
                      </div>
                    </div>

                    {expenses.length > 0 && (
                      <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-950">
                        <div className="font-bold">فواتير المصروفات المعتمدة:</div>
                        {expenses.map((ex, ei) => (
                          <div key={ei} className="mt-1 flex justify-between">
                            <span>{String(ex.title)} ({String(ex.invoice_ref)})</span>
                            <span className="font-mono tabular-nums">{Number(ex.amount).toLocaleString()} ج.م</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="mt-3 flex gap-2">
                      <input
                        type="number"
                        value={contribMap[id] || ''}
                        onChange={(e) => setContribMap({ ...contribMap, [id]: e.target.value })}
                        placeholder="قيمة المساهمة المجتمعية (ج.م)"
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                      <button
                        onClick={async () => {
                          if (!user) return onOpenAuth();
                          const res = await apiFetch<{ receipt_code: string }>(`/api/fund/projects/${id}/contribute`, {
                            method: 'POST',
                            body: JSON.stringify({ amount: Number(contribMap[id] || 100) }),
                          });
                          setContribMap({ ...contribMap, [id]: '' });
                          setNotice(`تم تسجيل مساهمتك بإيصال رقم ${res.receipt_code}`);
                          loadAll();
                        }}
                        className="rounded-lg bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white"
                      >
                        توثيق مساهمة
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
