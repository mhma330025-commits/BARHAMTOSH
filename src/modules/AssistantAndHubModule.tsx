import React, { useEffect, useState } from 'react';
import { Sparkles, CalendarCheck, BarChart3, LifeBuoy, Send, Scale } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { User, NavTabId } from '../types';

interface Props {
  user: User | null;
  mode: 'assistant' | 'orders' | 'transparency' | 'support';
  onOpenAuth: () => void;
  onNavigate?: (tab: NavTabId) => void;
}

export const AssistantAndHubModule: React.FC<Props> = ({ user, mode, onOpenAuth, onNavigate }) => {
  // AI Assistant
  const [aiInput, setAiInput] = useState('');
  const [aiTaskType, setAiTaskType] = useState<'assistant' | 'summarize_news' | 'draft_ad' | 'draft_complaint' | 'translate' | 'admin_report'>('assistant');
  const [aiHistory, setAiHistory] = useState<Array<{ role: 'user' | 'ai'; text: string }>>([]);
  const [aiLoading, setAiLoading] = useState(false);

  // My Requests & Calendar
  const [myData, setMyData] = useState<Record<string, Array<Record<string, unknown>>>>({});
  const [events, setEvents] = useState<Array<Record<string, unknown>>>([]);

  // Transparency & Metrics
  const [transparency, setTransparency] = useState<Record<string, unknown> | null>(null);
  const [metrics, setMetrics] = useState<Record<string, number>>({});

  // Support & Disputes
  const [tickets, setTickets] = useState<Array<Record<string, unknown>>>([]);
  const [disputes, setDisputes] = useState<Array<Record<string, unknown>>>([]);
  const [tktSubject, setTktSubject] = useState('');
  const [tktDesc, setTktDesc] = useState('');
  const [dspRef, setDspRef] = useState('');
  const [dspSummary, setDspSummary] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (mode === 'orders') {
      apiFetch<{ events: Array<Record<string, unknown>> }>('/api/events', {}, true)
        .then((d) => setEvents(d.events || []))
        .catch(() => {});
      if (user) {
        apiFetch<Record<string, Array<Record<string, unknown>>>>('/api/my-requests')
          .then((d) => setMyData(d))
          .catch(() => {});
      }
    }
    if (mode === 'transparency') {
      apiFetch<Record<string, unknown>>('/api/transparency', {}, true)
        .then((d) => setTransparency(d))
        .catch(() => {});
      apiFetch<Record<string, number>>('/api/metrics', {}, true)
        .then((d) => setMetrics(d))
        .catch(() => {});
    }
    if (mode === 'support' && user) {
      apiFetch<{ tickets: Array<Record<string, unknown>>; disputes: Array<Record<string, unknown>> }>('/api/support/tickets')
        .then((d) => {
          setTickets(d.tickets || []);
          setDisputes(d.disputes || []);
        })
        .catch(() => {});
    }
  }, [mode, user]);

  const sendAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiInput.trim()) return;
    const msg = aiInput.trim();
    setAiHistory((h) => [...h, { role: 'user', text: msg }]);
    setAiInput('');
    setAiLoading(true);
    try {
      const res = await apiFetch<{ reply: string }>('/api/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({ message: msg, taskType: aiTaskType, targetLang: 'en' }),
      });
      setAiHistory((h) => [...h, { role: 'ai', text: res.reply }]);
    } catch (err: unknown) {
      setAiHistory((h) => [
        ...h,
        { role: 'ai', text: err instanceof Error ? err.message : 'تعذر الاتصال بالمساعد الذكي.' },
      ]);
    } finally {
      setAiLoading(false);
    }
  };

  if (mode === 'assistant') {
    return (
      <div className="space-y-5">
        <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
          <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold">
            <Sparkles className="h-6 w-6 text-amber-500" />
            المساعد الذكي لبرهمتوش
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            يجيب من بيانات المنصة الحقيقية والمصادر الموثوقة فقط، ويصرح عند عدم توفر المعلومة دون اختراع أسعار أو نتائج طبية أو قرارات رسمية.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'assistant', label: 'بحث وتوجيه خدمات' },
            { id: 'summarize_news', label: 'تلخيص الأخبار' },
            { id: 'draft_ad', label: 'صياغة وصف إعلان' },
            { id: 'draft_complaint', label: 'صياغة شكوى' },
            { id: 'translate', label: 'ترجمة عربي/إنجليزي' },
            { id: 'admin_report', label: 'تحليل مؤشرات التشغيل' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setAiTaskType(t.id as typeof aiTaskType)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                aiTaskType === t.id
                  ? 'bg-slate-900 text-white dark:bg-teal-700'
                  : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex min-h-[380px] flex-col rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex-1 space-y-3 overflow-y-auto pb-4">
            {aiHistory.length === 0 && (
              <div className="py-10 text-center text-xs text-slate-500">
                اسألني مثلًا: "أريد كهربائيًا أو طبيب باطنة في برهمتوش" أو "لخّص آخر أحداث القرية" أو "ساعدني في صياغة شكوى إنارة".
              </div>
            )}
            {aiHistory.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-start' : 'justify-end'}`}>
                <div
                  className={`max-w-[85%] whitespace-pre-wrap rounded-xl px-4 py-3 text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-slate-900 text-white dark:bg-teal-700'
                      : 'border border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {aiLoading && <div className="text-xs text-slate-500">جارٍ تحليل بيانات المنصة وإعداد الرد...</div>}
          </div>

          <form onSubmit={sendAi} className="flex gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <input
              type="text"
              value={aiInput}
              onChange={(e) => setAiInput(e.target.value)}
              placeholder="اكتب طلبك للمساعد الذكي..."
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              disabled={aiLoading}
              className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-teal-700"
            >
              <Send className="h-4 w-4" />
              إرسال
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (mode === 'orders') {
    return (
      <div className="space-y-6">
        <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
          <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold">
            <CalendarCheck className="h-6 w-6 text-teal-600" />
            مركز متابعة طلباتي والتقويم الموحد
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            جميع طلبات الشراء، المواصلات، التوصيل، الحجوزات، التحاليل، والشكاوى ومواعيد القرية في مكان واحد.
          </p>
        </div>

        {!user ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
            <p className="text-sm">سجل الدخول لمتابعة طلباتك ومواعيدك الخاصة.</p>
            <button onClick={onOpenAuth} className="mt-3 rounded-lg bg-teal-700 px-5 py-2 text-xs font-semibold text-white">تسجيل الدخول</button>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              {[
                { title: 'الفواتير الإلكترونية الواردة', rows: myData.invoices || [], codeKey: 'invoice_number', subKey: 'provider_display_name' },
                { title: 'طلبات الشراء', rows: myData.orders || [], codeKey: 'order_code', subKey: 'store_name' },
                { title: 'رحلات المواصلات', rows: myData.transport || [], codeKey: 'request_code', subKey: 'destination' },
                { title: 'حجوزات الخدمات والدروس والعيادات', rows: myData.bookings || [], codeKey: 'booking_code', subKey: 'provider_name' },
                { title: 'الشكاوى المرفوعة', rows: myData.complaints || [], codeKey: 'tracking_code', subKey: 'title' },
              ].map((sec) => (
                <div key={sec.title} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-bold">{sec.title}</h2>
                    {sec.codeKey === 'invoice_number' && onNavigate && (
                      <button
                        onClick={() => onNavigate('invoices')}
                        className="text-[11px] font-semibold text-teal-700 hover:underline dark:text-teal-400"
                      >
                        فتح مركز الفواتير
                      </button>
                    )}
                  </div>
                  <div className="mt-2 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                    {sec.rows.map((r, i) => (
                      <div key={i} className="flex items-center justify-between py-2">
                        <span>
                          <strong className="font-mono text-teal-700 dark:text-teal-400">{String(r[sec.codeKey])}</strong> · {String(r[sec.subKey] || '')}
                        </span>
                        <span className="text-slate-500">{String(r.status)}</span>
                      </div>
                    ))}
                    {sec.rows.length === 0 && <p className="py-2 text-slate-400">لا توجد عناصر مسجلة.</p>}
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-display text-base font-bold">التقويم الموحد لمواعيد القرية وحجوزاتك</h2>
              <div className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {(myData.bookings || []).map((b, i) => (
                  <div key={`b_${i}`} className="py-2.5">
                    <div className="font-mono text-amber-600">{String(b.scheduled_date)}</div>
                    <div className="font-bold">{String(b.title)} — {String(b.provider_name)}</div>
                  </div>
                ))}
                {events.map((ev, i) => (
                  <div key={`e_${i}`} className="py-2.5">
                    <div className="font-mono text-teal-700 dark:text-teal-400">{String(ev.event_date)} · {String(ev.target_area)}</div>
                    <div className="font-bold">{String(ev.title)}</div>
                    <div className="text-slate-500">{String(ev.body)}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'transparency') {
    const indicators = (transparency?.indicators as Record<string, unknown>) || {};
    const fundProjects = (transparency?.projects as Array<Record<string, unknown>>) || [];
    return (
      <div className="space-y-6">
        <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
          <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold">
            <BarChart3 className="h-6 w-6 text-teal-600" />
            مركز الشفافية ولوحة مؤشرات القرية
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            مؤشرات مجمعة بدون كشف أي بيانات مالية أو شخصية للأفراد · المصدر: {String(indicators.dataSource || 'منصة برهمتوش')}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            { label: 'المستخدمون النشطون', val: metrics.activeUsers ?? 0 },
            { label: 'المتاجر المسجلة', val: metrics.registeredStores ?? 0 },
            { label: 'الخدمات المهنية المنشورة', val: metrics.publishedServices ?? 0 },
            { label: 'الطلبات المكتملة', val: metrics.completedOrders ?? 0 },
            { label: 'الشكاوى المسجلة', val: metrics.complaintsCount ?? 0 },
            { label: 'نسبة إنجاز الشكاوى', val: `${Number(indicators.resolutionRate ?? 100)}%` },
            { label: 'المبادرات المجتمعية', val: metrics.initiativesCount ?? 0 },
            { label: 'نقاط الخريطة والمنازل', val: metrics.mapPinsCount ?? 0 },
          ].map((k, i) => (
            <div key={i} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs text-slate-500 dark:text-slate-400">{k.label}</div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">{k.val}</div>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="font-display text-base font-bold">تقرير الشفافية المالي للمشروعات المعلنة</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <th className="py-2 text-start">الرمز</th>
                  <th className="py-2 text-start">المشروع</th>
                  <th className="py-2 text-start">الميزانية المعلنة</th>
                  <th className="py-2 text-start">المساهمات</th>
                  <th className="py-2 text-start">المصروف الموثق</th>
                  <th className="py-2 text-start">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {fundProjects.map((p, i) => (
                  <tr key={i}>
                    <td className="py-2.5 font-mono font-bold">{String(p.project_code)}</td>
                    <td className="py-2.5">{String(p.title)}</td>
                    <td className="py-2.5 font-mono tabular-nums">{Number(p.target_budget).toLocaleString()} ج.م</td>
                    <td className="py-2.5 font-mono tabular-nums">{Number(p.raised_amount).toLocaleString()} ج.م</td>
                    <td className="py-2.5 font-mono tabular-nums">{Number(p.spent_amount).toLocaleString()} ج.م</td>
                    <td className="py-2.5 text-teal-700 dark:text-teal-400">{String(p.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // Support & Disputes Mode
  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold">
          <LifeBuoy className="h-6 w-6 text-teal-600" />
          مركز المساعدة، التذاكر الفنية، والنزاعات والحقوق
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          توضيح: مركز النزاعات ينظم المراجعة الإدارية وتوثيق الأدلة بين أطراف الخدمة، ولا يقرر مسائل قانونية أو حقوقًا رسمية نيابة عن الجهات القضائية.
        </p>
      </div>

      {notice && (
        <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200">
          {notice}
        </div>
      )}

      {!user ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm">سجل الدخول لفتح تذكرة دعم أو متابعة نزاع.</p>
          <button onClick={onOpenAuth} className="mt-3 rounded-lg bg-teal-700 px-5 py-2 text-xs font-semibold text-white">تسجيل الدخول</button>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-bold">فتح تذكرة دعم فني</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiFetch<{ ticket_code: string }>('/api/support/tickets', {
                  method: 'POST',
                  body: JSON.stringify({ category: 'دعم فني', subject: tktSubject, description: tktDesc }),
                });
                setTktSubject('');
                setTktDesc('');
                setNotice(`تم فتح التذكرة ${res.ticket_code}`);
                const d = await apiFetch<{ tickets: Array<Record<string, unknown>>; disputes: Array<Record<string, unknown>> }>('/api/support/tickets');
                setTickets(d.tickets || []);
              }}
              className="space-y-2.5"
            >
              <input type="text" required value={tktSubject} onChange={(e) => setTktSubject(e.target.value)} placeholder="عنوان المشكلة أو الاستفسار" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
              <textarea rows={2} required value={tktDesc} onChange={(e) => setTktDesc(e.target.value)} placeholder="التفاصيل..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
              <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-teal-700">إرسال التذكرة</button>
            </form>
            <div className="divide-y divide-slate-100 pt-2 text-xs dark:divide-slate-800">
              {tickets.map((t, i) => (
                <div key={i} className="py-2.5">
                  <div className="font-bold"><span className="font-mono text-teal-700">{String(t.ticket_code)}</span> · {String(t.subject)}</div>
                  <div className="text-slate-500">الحالة: {String(t.status)} {t.admin_reply ? `— الرد: ${String(t.admin_reply)}` : ''}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <Scale className="h-4 w-4 text-amber-600" />
              مركز النزاعات والمراجعة الإدارية
            </h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiFetch<{ dispute_code: string }>('/api/disputes', {
                  method: 'POST',
                  body: JSON.stringify({ dispute_type: 'service', reference_code: dspRef, summary: dspSummary }),
                });
                setDspRef('');
                setDspSummary('');
                setNotice(`تم تسجيل طلب المراجعة ${res.dispute_code}`);
                const d = await apiFetch<{ tickets: Array<Record<string, unknown>>; disputes: Array<Record<string, unknown>> }>('/api/support/tickets');
                setDisputes(d.disputes || []);
              }}
              className="space-y-2.5"
            >
              <input type="text" required value={dspRef} onChange={(e) => setDspRef(e.target.value)} placeholder="رقم الطلب أو الرحلة (مثال: ORD-1022 أو TRP-2041)" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
              <textarea rows={2} required value={dspSummary} onChange={(e) => setDspSummary(e.target.value)} placeholder="ملخص النزاع والمرفقات..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
              <button type="submit" className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white">رفع للمراجعة الإدارية</button>
            </form>
            <div className="divide-y divide-slate-100 pt-2 text-xs dark:divide-slate-800">
              {disputes.map((d, i) => (
                <div key={i} className="py-2.5">
                  <div className="font-bold"><span className="font-mono text-amber-600">{String(d.dispute_code)}</span> · {String(d.reference_code)}</div>
                  <div className="text-slate-600 dark:text-slate-300">{String(d.summary)}</div>
                  {Boolean(d.admin_decision) && <div className="mt-1 text-teal-700 dark:text-teal-400">القرار الإداري: {String(d.admin_decision)}</div>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
