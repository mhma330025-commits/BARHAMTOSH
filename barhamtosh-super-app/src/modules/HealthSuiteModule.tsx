import React, { useEffect, useState } from 'react';
import { Stethoscope, FileText, FlaskConical, ShieldAlert, Printer, Share2, Lock, CheckCircle2, Bike } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { ActivityProfile, User } from '../types';

interface Props {
  user: User | null;
  profiles: ActivityProfile[];
  onOpenAuth: () => void;
}

const LAB_TEMPLATES = [
  'صورة دم كاملة (CBC)',
  'وظائف كبد (ALT / AST / Bilirubin)',
  'وظائف كلى (Urea / Creatinine)',
  'سكر صائم وتراكمي (FBS / HbA1c)',
  'ملف الدهون (Cholesterol / TG)',
  'هرمونات الغدة الدرقية (TSH / FT3 / FT4)',
  'مناعة وفيروسات (HCV / HBV / CRP)',
  'مزرعة وحساسية (Culture & Sensitivity)',
];

export const HealthSuiteModule: React.FC<Props> = ({ user, profiles, onOpenAuth }) => {
  const [subTab, setSubTab] = useState<'directory' | 'roshetty' | 'tahalilty' | 'healthfile'>('directory');
  const [healthProfs, setHealthProfs] = useState<ActivityProfile[]>([]);
  const [prescriptions, setPrescriptions] = useState<Array<Record<string, unknown>>>([]);
  const [labs, setLabs] = useState<Array<Record<string, unknown>>>([]);
  const [accessLogs, setAccessLogs] = useState<Array<Record<string, unknown>>>([]);
  const [pharmacyOrders, setPharmacyOrders] = useState<Array<Record<string, unknown>>>([]);
  const [printableItem, setPrintableItem] = useState<{ kind: 'rx' | 'lab'; data: Record<string, unknown> } | null>(null);

  // Doctor Rx Form
  const [rxPatientLookup, setRxPatientLookup] = useState('BT-100025');
  const [rxDiagnosis, setRxDiagnosis] = useState('');
  const [rxMedName, setRxMedName] = useState('');
  const [rxMedDose, setRxMedDose] = useState('');
  const [rxMedDuration, setRxMedDuration] = useState('5 أيام');
  const [rxInstructions, setRxInstructions] = useState('');
  const [sharePharmacyIdMap, setSharePharmacyIdMap] = useState<Record<number, string>>({});

  // Lab Form
  const [labPatientLookup, setLabPatientLookup] = useState('BT-100025');
  const [selectedLabId, setSelectedLabId] = useState('');
  const [selectedTests, setSelectedTests] = useState<string[]>(['صورة دم كاملة (CBC)']);
  const [customTests, setCustomTests] = useState('');

  // Lab Results Entry
  const [labResultTextMap, setLabResultTextMap] = useState<Record<number, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const isDoctor = profiles.some((p) => p.profile_type === 'doctor');
  const isPharmacy = profiles.some((p) => p.profile_type === 'pharmacy');
  const isLab = profiles.some((p) => p.profile_type === 'lab');

  const loadData = () => {
    apiFetch<{ profiles: ActivityProfile[] }>('/api/profiles', {}, true)
      .then((d) => {
        const list = (d.profiles || []).filter((p) => ['doctor', 'pharmacy', 'lab'].includes(p.profile_type));
        setHealthProfs(list);
        const firstLab = list.find((p) => p.profile_type === 'lab');
        if (firstLab && !selectedLabId) setSelectedLabId(String(firstLab.id));
      })
      .catch(() => {});

    if (user) {
      apiFetch<{
        prescriptions: Array<Record<string, unknown>>;
        labs: Array<Record<string, unknown>>;
        accessLogs: Array<Record<string, unknown>>;
        pharmacyOrders: Array<Record<string, unknown>>;
      }>('/api/health/my-file')
        .then((d) => {
          setPrescriptions(d.prescriptions || []);
          setLabs(d.labs || []);
          setAccessLogs(d.accessLogs || []);
          setPharmacyOrders(d.pharmacyOrders || []);
        })
        .catch(() => {});
    }
  };

  useEffect(() => {
    loadData();
  }, [user]);

  const pharmacies = healthProfs.filter((p) => p.profile_type === 'pharmacy');
  const labsList = healthProfs.filter((p) => p.profile_type === 'lab');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800 no-print">
        <div>
          <h1 className="font-display text-2xl font-extrabold">المنظومة الصحية — روشتتي وتحاليلتي والملف الصحي</h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            جميع البيانات الصحية مشفرة ومنفصلة تمامًا عن الملف الاجتماعي ولا تُشارك إلا بموافقتك.
          </p>
        </div>

        <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {[
            { id: 'directory', label: 'الأطباء والصيدليات والمعامل' },
            { id: 'roshetty', label: 'روشتتي (الوصفات)' },
            { id: 'tahalilty', label: 'تحاليلتي (المعامل)' },
            { id: 'healthfile', label: 'ملفي الصحي وسجل الوصول' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                subTab === t.id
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
        <div className="flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200 no-print">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {subTab === 'directory' && (
        <div className="space-y-6 no-print">
          <div className="grid gap-4 rounded-xl border border-red-200 bg-red-50/70 p-4 sm:grid-cols-3 dark:border-red-900/50 dark:bg-red-950/20">
            <div className="flex items-center gap-2.5 text-xs">
              <ShieldAlert className="h-5 w-5 text-red-600 shrink-0" />
              <div>
                <div className="font-bold text-red-900 dark:text-red-200">طوارئ الإسعاف المصرية</div>
                <div className="font-mono text-sm font-bold text-red-700 dark:text-red-300 tabular-nums">123</div>
              </div>
            </div>
            <div className="text-xs">
              <div className="font-bold text-slate-900 dark:text-white">الوحدة الصحية ببرهمتوش</div>
              <div className="text-slate-600 dark:text-slate-300">رعاية أولية وتطعيمات · يوميًا 8 ص - 2 م</div>
            </div>
            <div className="text-xs">
              <div className="font-bold text-slate-900 dark:text-white">مستشفى السنبلاوين العام (أقرب طوارئ)</div>
              <div className="text-slate-600 dark:text-slate-300">استقبال طوارئ على مدار 24 ساعة</div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {healthProfs.map((hp) => (
              <div key={hp.id} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-teal-700 dark:text-teal-400">
                    {hp.profile_type === 'doctor' ? 'عيادة طبيب' : hp.profile_type === 'pharmacy' ? 'صيدلية' : 'معمل تحاليل'}
                  </span>
                  {hp.license_number && <span className="font-mono text-[11px] text-amber-600">ترخيص: {hp.license_number}</span>}
                </div>
                <h3 className="mt-2 font-display text-base font-bold">{hp.display_name}</h3>
                <p className="mt-1 text-xs text-slate-500">{hp.specialty} · {hp.hours}</p>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{hp.bio}</p>
                <button
                  onClick={async () => {
                    if (!user) return onOpenAuth();
                    const res = await apiFetch<{ booking_code: string }>('/api/bookings', {
                      method: 'POST',
                      body: JSON.stringify({
                        provider_profile_id: hp.id,
                        module_type: hp.profile_type,
                        title: `حجز موعد لدى ${hp.display_name}`,
                        scheduled_date: new Date().toISOString().slice(0, 10),
                      }),
                    });
                    setNotice(`تم حجز الموعد برقم ${res.booking_code}`);
                  }}
                  className="mt-4 w-full rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white dark:bg-teal-700"
                >
                  حجز موعد فوري
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'roshetty' && (
        <div className="grid gap-6 lg:grid-cols-12 no-print">
          {!user ? (
            <div className="col-span-12 rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
              <p className="text-sm">سجل الدخول لعرض وصفات روشتتي الخاصة بك أو إصدار وصفة (للأطباء).</p>
              <button onClick={onOpenAuth} className="mt-3 rounded-lg bg-teal-700 px-5 py-2 text-xs font-semibold text-white">
                تسجيل الدخول
              </button>
            </div>
          ) : (
            <>
              {isDoctor && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      const res = await apiFetch<{ rx_code: string }>('/api/health/prescriptions', {
                        method: 'POST',
                        body: JSON.stringify({
                          patient_lookup: rxPatientLookup,
                          diagnosis: rxDiagnosis,
                          medications: [{ name: rxMedName, dosage: rxMedDose, duration: rxMedDuration }],
                          instructions: rxInstructions,
                        }),
                      });
                      setRxDiagnosis('');
                      setRxMedName('');
                      setRxMedDose('');
                      setRxInstructions('');
                      setNotice(`تم إصدار وتشفير الوصفة الطبية ${res.rx_code} وإرسالها للمريض.`);
                      loadData();
                    } catch (err: unknown) {
                      setNotice(err instanceof Error ? err.message : 'تعذر إصدار الروشتة');
                    }
                  }}
                  className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <h2 className="flex items-center gap-2 font-display text-base font-bold">
                    <FileText className="h-4 w-4 text-teal-600" />
                    كتابة وصفة إلكترونية (لوحة الطبيب)
                  </h2>
                  <input type="text" required value={rxPatientLookup} onChange={(e) => setRxPatientLookup(e.target.value)} placeholder="هاتف المريض أو BARHAMTOSH ID (مثل BT-100025)" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  <input type="text" required value={rxDiagnosis} onChange={(e) => setRxDiagnosis(e.target.value)} placeholder="التشخيص المبدئي" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  <input type="text" required value={rxMedName} onChange={(e) => setRxMedName(e.target.value)} placeholder="اسم الدواء والتركيز" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  <div className="grid grid-cols-2 gap-2">
                    <input type="text" required value={rxMedDose} onChange={(e) => setRxMedDose(e.target.value)} placeholder="الجرعة (مثل كل 8 ساعات)" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
                    <input type="text" value={rxMedDuration} onChange={(e) => setRxMedDuration(e.target.value)} placeholder="المدة" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  </div>
                  <textarea rows={2} value={rxInstructions} onChange={(e) => setRxInstructions(e.target.value)} placeholder="تعليمات الطبيب للمريض..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
                  <button type="submit" className="w-full rounded-lg bg-teal-700 py-2.5 text-xs font-semibold text-white">
                    إصدار وتشفير الروشتة
                  </button>
                </form>
              )}

              <div className={`space-y-4 ${isDoctor ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
                {prescriptions.map((rx) => {
                  const id = Number(rx.id);
                  const meds = (rx.medications as Array<{ name: string; dosage: string; duration: string }>) || [];
                  const diag = rx.diagnosis as { diagnosis?: string; notes?: string };
                  return (
                    <div key={id} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                        <div>
                          <span className="font-mono text-xs font-bold text-teal-700 dark:text-teal-400">{String(rx.rx_code)}</span>
                          <span className="mx-2 text-xs text-slate-400">·</span>
                          <span className="text-sm font-bold">{String(rx.doctor_name)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => {
                              setPrintableItem({ kind: 'rx', data: rx });
                              setTimeout(() => window.print(), 150);
                            }}
                            className="flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            إصدار / طباعة PDF
                          </button>
                        </div>
                      </div>
                      <div className="mt-3 text-xs text-slate-500">التشخيص: {diag?.diagnosis || 'محمي'}</div>
                      <ul className="mt-2 space-y-1.5 text-xs">
                        {meds.map((m, mi) => (
                          <li key={mi} className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-950">
                            <strong>{m.name}</strong> — {m.dosage} ({m.duration})
                          </li>
                        ))}
                      </ul>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                        <span className="text-slate-500">الحالة: {String(rx.status)} {rx.pharmacy_name ? `· ${String(rx.pharmacy_name)}` : ''}</span>
                        {Number(rx.patient_user_id) === user.id && pharmacies.length > 0 && (
                          <div className="flex gap-2">
                            <select
                              value={sharePharmacyIdMap[id] || String(pharmacies[0].id)}
                              onChange={(e) => setSharePharmacyIdMap({ ...sharePharmacyIdMap, [id]: e.target.value })}
                              className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                            >
                              {pharmacies.map((ph) => (
                                <option key={ph.id} value={ph.id}>{ph.display_name}</option>
                              ))}
                            </select>
                            <button
                              onClick={async () => {
                                const phId = Number(sharePharmacyIdMap[id] || pharmacies[0].id);
                                await apiFetch(`/api/health/prescriptions/${id}/share`, {
                                  method: 'POST',
                                  body: JSON.stringify({ pharmacy_profile_id: phId }),
                                });
                                setNotice('تمت مشاركة الروشتة مع الصيدلية بموافقتك.');
                                loadData();
                              }}
                              className="flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1 text-white"
                            >
                              <Share2 className="h-3.5 w-3.5" /> مشاركة مع الصيدلية
                            </button>
                            {rx.status === 'shared_with_pharmacy' && (
                              <button
                                onClick={async () => {
                                  const res = await apiFetch<{ delivery_code: string; delivery_otp_pin: string }>('/api/delivery/from-health', {
                                    method: 'POST',
                                    body: JSON.stringify({
                                      source_type: 'pharmacy',
                                      reference_code: rx.rx_code,
                                      pickup_point: rx.pharmacy_name || 'صيدلية الشفاء الحديثة — برهمتوش',
                                      dropoff_point: 'عنوان المريض المسجل ببرهمتوش',
                                    }),
                                  });
                                  setNotice(`تم إنشاء طلب توصيل طبي محمي ${res.delivery_code} (رمز الاستلام: ${res.delivery_otp_pin}) دون كشف التشخيص.`);
                                }}
                                className="flex items-center gap-1 rounded-lg border border-teal-600 px-3 py-1 font-semibold text-teal-700 hover:bg-teal-50 dark:text-teal-300"
                              >
                                <Bike className="h-3.5 w-3.5" /> طلب توصيل للدواء
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {isPharmacy && pharmacyOrders.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-5 dark:border-amber-900 dark:bg-amber-950/20">
                    <h3 className="font-display text-base font-bold">الروشتات الواردة للصيدلية (بموافقة المرضى)</h3>
                    <div className="mt-3 space-y-2">
                      {pharmacyOrders.map((po) => (
                        <div key={Number(po.id)} className="flex items-center justify-between rounded-lg bg-white p-3 text-xs dark:bg-slate-900">
                          <div>
                            <strong>{String(po.rx_code)}</strong> — {String(po.patient_name)} ({String(po.patient_barhamtosh_id)})
                          </div>
                          {po.status !== 'dispensed' ? (
                            <button
                              onClick={async () => {
                                await apiFetch(`/api/health/prescriptions/${po.id}/dispense`, { method: 'POST' });
                                setNotice(`تم توثيق صرف الوصفة ${String(po.rx_code)}.`);
                                loadData();
                              }}
                              className="rounded-lg bg-teal-700 px-3 py-1 text-white"
                            >
                              توثيق الصرف
                            </button>
                          ) : (
                            <span className="font-semibold text-teal-700">تم الصرف ✓</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {subTab === 'tahalilty' && (
        <div className="grid gap-6 lg:grid-cols-12 no-print">
          {!user ? (
            <div className="col-span-12 rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
              <p className="text-sm">سجل الدخول لطلب التحاليل أو استعراض نتائج المعمل المعتمدة.</p>
              <button onClick={onOpenAuth} className="mt-3 rounded-lg bg-teal-700 px-5 py-2 text-xs font-semibold text-white">تسجيل الدخول</button>
            </div>
          ) : (
            <>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiFetch<{ lab_code: string }>('/api/health/labs', {
                    method: 'POST',
                    body: JSON.stringify({
                      patient_lookup: labPatientLookup || user.barhamtosh_id,
                      lab_profile_id: Number(selectedLabId),
                      test_categories: selectedTests,
                      custom_tests: customTests,
                    }),
                  });
                  setNotice(`تم إرسال طلب التحاليل ${res.lab_code} إلى المعمل.`);
                  loadData();
                }}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
              >
                <h2 className="flex items-center gap-2 font-display text-base font-bold">
                  <FlaskConical className="h-4 w-4 text-teal-600" />
                  طلب تحاليل إلكتروني (تحاليلتي)
                </h2>
                <input type="text" value={labPatientLookup} onChange={(e) => setLabPatientLookup(e.target.value)} placeholder="معرف المريض BT-ID أو الهاتف" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
                <select value={selectedLabId} onChange={(e) => setSelectedLabId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950">
                  {labsList.map((lb) => (
                    <option key={lb.id} value={lb.id}>{lb.display_name}</option>
                  ))}
                </select>
                <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                  {LAB_TEMPLATES.map((tpl) => (
                    <label key={tpl} className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={selectedTests.includes(tpl)}
                        onChange={() =>
                          setSelectedTests(
                            selectedTests.includes(tpl) ? selectedTests.filter((x) => x !== tpl) : [...selectedTests, tpl]
                          )
                        }
                      />
                      <span>{tpl}</span>
                    </label>
                  ))}
                </div>
                <input type="text" value={customTests} onChange={(e) => setCustomTests(e.target.value)} placeholder="تحاليل مخصصة إضافية..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950" />
                <button type="submit" className="w-full rounded-lg bg-slate-900 py-2.5 text-xs font-semibold text-white dark:bg-teal-700">
                  إرسال الطلب للمعمل
                </button>
              </form>

              <div className="space-y-4 lg:col-span-7">
                {labs.map((lb) => {
                  const id = Number(lb.id);
                  const tests = (lb.test_categories as string[]) || [];
                  const results = (lb.results as Array<{ test: string; value: string; unit: string; range: string; flag: string }>) || null;
                  return (
                    <div key={id} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                        <div>
                          <span className="font-mono text-xs font-bold text-teal-700 dark:text-teal-400">{String(lb.lab_code)}</span>
                          <span className="mx-2 text-xs text-slate-400">·</span>
                          <span className="text-sm font-bold">{String(lb.lab_name)}</span>
                        </div>
                        {results && (
                          <button
                            onClick={() => {
                              setPrintableItem({ kind: 'lab', data: lb });
                              setTimeout(() => window.print(), 150);
                            }}
                            className="flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold dark:border-slate-700"
                          >
                            <Printer className="h-3.5 w-3.5" /> تقرير PDF
                          </button>
                        )}
                      </div>
                      <div className="mt-2 text-xs text-slate-500">التحاليل المطلوبة: {tests.join(' · ')}</div>
                      {results ? (
                        <div className="mt-3 overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                                <th className="py-1.5 text-start">التحليل</th>
                                <th className="py-1.5 text-start">النتيجة</th>
                                <th className="py-1.5 text-start">المدى الطبيعي</th>
                                <th className="py-1.5 text-start">التقييم</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                              {results.map((r, ri) => (
                                <tr key={ri}>
                                  <td className="py-2 font-medium">{r.test}</td>
                                  <td className="py-2 font-mono font-bold tabular-nums">{r.value} {r.unit}</td>
                                  <td className="py-2 font-mono text-slate-500 tabular-nums">{r.range}</td>
                                  <td className="py-2 text-teal-700 dark:text-teal-400">{r.flag}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          <div className="mt-2 text-[11px] text-slate-500">اعتماد المختص: {String(lb.specialist_approved_by)}</div>
                        </div>
                      ) : (
                        <div className="mt-3 text-xs text-amber-600">الحالة: {String(lb.sample_status)}</div>
                      )}

                      {isLab && !results && (
                        <div className="mt-3 flex gap-2">
                          <input
                            type="text"
                            value={labResultTextMap[id] || ''}
                            onChange={(e) => setLabResultTextMap({ ...labResultTextMap, [id]: e.target.value })}
                            placeholder="أدخل نتيجة سريعة (مثال: طبيعي - 13.8 g/dL)"
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                          />
                          <button
                            onClick={async () => {
                              await apiFetch(`/api/health/labs/${id}/results`, {
                                method: 'POST',
                                body: JSON.stringify({
                                  results: [{ test: tests[0] || 'التحليل', value: labResultTextMap[id] || 'طبيعي', unit: '', range: 'مرجعي', flag: 'معتمد' }],
                                  specialist_approved_by: user.name,
                                }),
                              });
                              loadData();
                            }}
                            className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            اعتماد وإصدار
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {subTab === 'healthfile' && (
        <div className="space-y-4 no-print">
          <div className="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50/70 p-4 text-xs text-teal-950 dark:border-teal-900 dark:bg-teal-950/30 dark:text-teal-200">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              ملفك الصحي مشفر بالكامل بتقنية AES-256-GCM ومنفصل عن المجتمع. أي عملية قراءة أو مشاركة تُسجل في سجل الوصول أدناه.
            </span>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-bold">سجل الوصول إلى المعلومات الطبية</h2>
            {!user ? (
              <p className="mt-2 text-xs text-slate-500">سجل الدخول لعرض سجل الوصول.</p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {accessLogs.map((log, i) => (
                  <div key={i} className="flex items-center justify-between py-2">
                    <span>
                      <strong>{String(log.accessor_name)}</strong> ({String(log.accessor_bt_id)}) — {String(log.action)} ({String(log.resource_type)} #{String(log.resource_id)})
                    </span>
                    <span className="font-mono text-slate-400 tabular-nums">{String(log.created_at).slice(0, 16)}</span>
                  </div>
                ))}
                {accessLogs.length === 0 && <p className="py-3 text-slate-500">لا توجد سجلات وصول بعد.</p>}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Printable PDF Sheet for Roshetty or Tahalilty */}
      {printableItem && (
        <div className="hidden print-only-sheet rounded-xl border border-slate-300 bg-white p-8 text-slate-900">
          <div className="flex items-center justify-between border-b-2 border-slate-900 pb-4">
            <div>
              <h2 className="text-xl font-extrabold">منظومة برهمتوش الصحية — BARHAMTOSH HEALTH</h2>
              <p className="text-xs text-slate-600">
                {printableItem.kind === 'rx' ? 'وصفة طبية إلكترونية معتمدة (روشتتي)' : 'تقرير نتائج تحاليل طبية (تحاليلتي)'}
              </p>
            </div>
            <div className="text-left font-mono text-xs">
              <div>Code: {String(printableItem.data.rx_code || printableItem.data.lab_code)}</div>
              <div>Patient ID: {String(printableItem.data.patient_barhamtosh_id)}</div>
            </div>
          </div>
          <div className="mt-6 space-y-3 text-sm">
            {printableItem.kind === 'rx' ? (
              <>
                <div><strong>الطبيب:</strong> {String(printableItem.data.doctor_name)} ({String(printableItem.data.doctor_license || 'مرخص')})</div>
                <div><strong>الأدوية:</strong></div>
                <ul className="list-disc pr-5">
                  {((printableItem.data.medications as Array<{ name: string; dosage: string; duration: string }>) || []).map((m, i) => (
                    <li key={i}>{m.name} — {m.dosage} ({m.duration})</li>
                  ))}
                </ul>
                <div><strong>التعليمات:</strong> {String(printableItem.data.instructions)}</div>
              </>
            ) : (
              <>
                <div><strong>المعمل:</strong> {String(printableItem.data.lab_name)} ({String(printableItem.data.lab_license || 'معتمد')})</div>
                <div><strong>اعتماد المختص:</strong> {String(printableItem.data.specialist_approved_by)}</div>
                <table className="mt-3 w-full border border-slate-300 text-xs">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border p-2 text-start">التحليل</th>
                      <th className="border p-2 text-start">النتيجة</th>
                      <th className="border p-2 text-start">المدى المرجعي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {((printableItem.data.results as Array<{ test: string; value: string; unit: string; range: string }>) || []).map((r, i) => (
                      <tr key={i}>
                        <td className="border p-2">{r.test}</td>
                        <td className="border p-2 font-mono">{r.value} {r.unit}</td>
                        <td className="border p-2 font-mono">{r.range}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
