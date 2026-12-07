import React, { useEffect, useState } from 'react';
import {
  CheckCircle2, Cpu, FileCheck2, FolderKanban, Handshake, Lightbulb,
  Lock, MessageSquare, Plus, Search, Send, ShieldCheck, Upload, Users, Wrench
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../lib/api';
import { subscribeRealtimeChannels } from '../lib/wsClient';
import {
  EngineerProfileRecord,
  EngineeringSpecialty,
  InnovationRecord,
  InnovationWorkspace,
  User,
} from '../types';

interface Props {
  user: User | null;
  onOpenAuth: () => void;
}

type HubTab = 'overview' | 'register' | 'my_projects' | 'engineers' | 'workspace' | 'ip_protection';

const STAGES: Array<{ id: string; label: string }> = [
  { id: 'idea', label: 'تسجيل الفكرة' },
  { id: 'feasibility', label: 'دراسة الجدوى' },
  { id: 'design', label: 'التصميم الهندسي' },
  { id: 'prototype', label: 'النموذج الأولي' },
  { id: 'testing', label: 'الاختبارات والجودة' },
  { id: 'manufacturing', label: 'التمويل والتصنيع' },
];

const STAGE_LABEL: Record<string, string> = Object.fromEntries(STAGES.map((s) => [s.id, s.label]));

export const InnovatorsHubModule: React.FC<Props> = ({ user, onOpenAuth }) => {
  const [hubTab, setHubTab] = useState<HubTab>('overview');
  const [specialties, setSpecialties] = useState<EngineeringSpecialty[]>([]);
  const [innovations, setInnovations] = useState<InnovationRecord[]>([]);
  const [engineers, setEngineers] = useState<EngineerProfileRecord[]>([]);
  const [myEngineerRequests, setMyEngineerRequests] = useState<Array<Record<string, unknown>>>([]);
  const [selectedInnId, setSelectedInnId] = useState<number | null>(null);
  const [workspace, setWorkspace] = useState<InnovationWorkspace | null>(null);

  // Filters
  const [stageFilter, setStageFilter] = useState('all');
  const [engSpecFilter, setEngSpecFilter] = useState('all');
  const [engRemoteOnly, setEngRemoteOnly] = useState(false);
  const [engSearch, setEngSearch] = useState('');

  // New Idea Form
  const [invTitle, setInvTitle] = useState('');
  const [invField, setInvField] = useState('الزراعة الذكية والطاقة');
  const [invStage, setInvStage] = useState('idea');
  const [invSummary, setInvSummary] = useState('');
  const [invPrivacy, setInvPrivacy] = useState<'public' | 'private'>('public');
  const [invSpecs, setInvSpecs] = useState<string[]>(['الهندسة الكهربائية والإلكترونية']);
  const [invProtoNotes, setInvProtoNotes] = useState('');
  const [invFundingAmt, setInvFundingAmt] = useState('');
  const [invFundingDetails, setInvFundingDetails] = useState('');
  const [invMfgDetails, setInvMfgDetails] = useState('');
  const [invNdaRequired, setInvNdaRequired] = useState(true);

  // Request Modal to Engineer
  const [reqTargetEng, setReqTargetEng] = useState<EngineerProfileRecord | null>(null);
  const [reqType, setReqType] = useState<'collaboration' | 'consultation'>('collaboration');
  const [reqMsg, setReqMsg] = useState('');
  const [reqDuration, setReqDuration] = useState('4 أسابيع');
  const [reqCost, setReqCost] = useState('2000');
  const [reqIpAck, setReqIpAck] = useState(false);

  // Workspace Actions
  const [taskTitle, setTaskTitle] = useState('');
  const [taskStage, setTaskStage] = useState('design');
  const [chatBody, setChatBody] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileUrl, setFileUrl] = useState('');
  const [fileNote, setFileNote] = useState('');
  const [uploadingFile, setUploadingFile] = useState(false);

  // Engineer Response Map
  const [respNoteMap, setRespNoteMap] = useState<Record<number, string>>({});

  // Admin Add Specialty
  const [newSpecAr, setNewSpecAr] = useState('');
  const [newSpecEn, setNewSpecEn] = useState('');
  const [newSpecDesc, setNewSpecDesc] = useState('');

  const [notice, setNotice] = useState<string | null>(null);

  const loadCore = async () => {
    try {
      const [specRes, innRes] = await Promise.all([
        apiFetch<{ specialties: EngineeringSpecialty[] }>(`/api/innovations/specialties${user?.role === 'admin' ? '?all=1' : ''}`, {}, true),
        apiFetch<{ innovations: InnovationRecord[] }>('/api/innovations', {}, true),
      ]);
      setSpecialties(specRes.specialties || []);
      const list = innRes.innovations || [];
      setInnovations(list);
      if (!selectedInnId && list.length > 0) {
        setSelectedInnId(list[0].id);
      }
      if (user) {
        apiFetch<{ requests: Array<Record<string, unknown>> }>('/api/innovations/my-engineer-requests')
          .then((d) => setMyEngineerRequests(d.requests || []))
          .catch(() => {});
      }
    } catch {
      // ignore offline
    }
  };

  const loadEngineers = async () => {
    try {
      const qs = new URLSearchParams();
      if (engSpecFilter !== 'all') qs.set('specialty', engSpecFilter);
      if (engRemoteOnly) qs.set('remote', '1');
      if (engSearch.trim()) qs.set('q', engSearch.trim());
      if (selectedInnId) qs.set('innovation_id', String(selectedInnId));
      const res = await apiFetch<{ engineers: EngineerProfileRecord[] }>(`/api/innovations/engineers?${qs.toString()}`, {}, true);
      setEngineers(res.engineers || []);
    } catch {
      // ignore
    }
  };

  const loadWorkspace = async (id: number) => {
    try {
      const ws = await apiFetch<InnovationWorkspace>(`/api/innovations/${id}/workspace`, {}, true);
      setWorkspace(ws);
    } catch {
      setWorkspace(null);
    }
  };

  useEffect(() => {
    loadCore();
  }, [user]);

  useEffect(() => {
    loadEngineers();
  }, [engSpecFilter, engRemoteOnly, engSearch, selectedInnId]);

  useEffect(() => {
    if (selectedInnId) {
      loadWorkspace(selectedInnId);
      return subscribeRealtimeChannels([`innovation:${selectedInnId}`], (msg) => {
        if (msg.event === 'innovation:message') {
          loadWorkspace(selectedInnId);
        }
      });
    }
  }, [selectedInnId, user?.id]);

  const toggleRequiredSpec = (name: string) => {
    setInvSpecs((prev) => (prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]));
  };

  const handleFileUpload = async (file: File) => {
    setUploadingFile(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const token = getAuthToken();
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر رفع الملف');
      setFileUrl(data.url);
      if (!fileName) setFileName(file.name);
      setNotice('تم رفع الرسم أو المخطط بنجاح وجاهز للإرفاق.');
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'فشل رفع الملف');
    } finally {
      setUploadingFile(false);
    }
  };

  const openWorkspaceFor = (id: number) => {
    setSelectedInnId(id);
    setHubTab('workspace');
  };

  const myInnovations = user ? innovations.filter((i) => i.innovator_user_id === user.id) : [];
  const filteredInnovations = stageFilter === 'all' ? innovations : innovations.filter((i) => i.stage === stageFilter);

  return (
    <div className="space-y-6">
      {/* Independent Section Internal Navigation */}
      <nav className="flex flex-wrap gap-1.5 rounded-xl border border-amber-200/80 bg-white p-1.5 dark:border-amber-900/40 dark:bg-slate-900">
        {[
          { id: 'overview', label: 'الرئيسية للمركز' },
          { id: 'register', label: 'تسجيل فكرة جديدة' },
          { id: 'my_projects', label: 'أفكاري ومشروعاتي' },
          { id: 'engineers', label: 'البحث عن مهندسين وخبراء' },
          { id: 'workspace', label: 'فرق العمل والتعاون والتطوير' },
          { id: 'ip_protection', label: 'الملكية الفكرية والتمويل والتخصصات' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setHubTab(tab.id as HubTab)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition whitespace-nowrap ${
              hubTab === tab.id
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-amber-50 hover:text-amber-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button onClick={() => setNotice(null)} className="font-bold">×</button>
        </div>
      )}

      {/* 1. OVERVIEW TAB */}
      {hubTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs text-slate-500">الأفكار والمشروعات المسجلة</div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums">{innovations.length}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs text-slate-500">المهندسون والخبراء المعتمدون</div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-amber-600 tabular-nums">{engineers.length}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs text-slate-500">التخصصات الهندسية المتاحة</div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-teal-700 dark:text-teal-400 tabular-nums">{specialties.length}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs text-slate-500">حماية الملكية الفكرية</div>
              <div className="mt-1 text-sm font-bold text-slate-900 dark:text-white">SHA-256 + اتفاقية عدم نقل الملكية</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs dark:border-amber-900/50 dark:bg-amber-950/20">
            <div className="max-w-2xl leading-relaxed text-amber-950 dark:text-amber-200">
              <strong>آلية الربط الذكي وحماية الحقوق:</strong> سجّل فكرتك وحدد التخصصات الهندسية المطلوبة؛ يرشّح لك المركز المهندسين والخبراء المناسبين لتكوين فريق متعدد التخصصات ومتابعة النموذج الأولي دون أن تنتقل ملكية الفكرة تلقائيًا لأي طرف.
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setHubTab('register')}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-amber-600"
              >
                + تسجيل فكرة جديدة
              </button>
              <button
                onClick={() => setHubTab('engineers')}
                className="rounded-lg border border-amber-400 bg-white px-4 py-2 text-xs font-semibold text-amber-900 dark:bg-slate-900 dark:text-amber-300"
              >
                استعراض المهندسين
              </button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {innovations.map((inv) => (
              <div key={inv.id} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-amber-700 dark:text-amber-400">
                      {inv.field} · {STAGE_LABEL[inv.stage] || inv.stage}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
                      <Lock className="h-3 w-3" /> {inv.privacy_level === 'private' ? 'سري' : 'عام'}
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-display text-base font-bold text-slate-900 dark:text-white">{inv.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{inv.summary}</p>
                  {inv.required_specialties.length > 0 && (
                    <div className="mt-2.5 text-[11px] text-slate-500">
                      التخصصات المطلوبة: <span className="font-semibold text-slate-700 dark:text-slate-200">{inv.required_specialties.join(' · ')}</span>
                    </div>
                  )}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <span className="text-slate-500">
                    {inv.innovator_name} · أعضاء الفريق: <strong className="tabular-nums">{inv.team_count ?? 0}</strong>
                  </span>
                  <button
                    onClick={() => openWorkspaceFor(inv.id)}
                    className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-amber-600"
                  >
                    فتح مساحة المشروع والربط الهندسي
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. REGISTER IDEA TAB */}
      {hubTab === 'register' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!user) return onOpenAuth();
            try {
              const res = await apiFetch<{ id: number; ip_hash: string; matchedEngineers: EngineerProfileRecord[] }>('/api/innovations', {
                method: 'POST',
                body: JSON.stringify({
                  title: invTitle,
                  field: invField,
                  stage: invStage,
                  summary: invSummary,
                  privacy_level: invPrivacy,
                  required_specialties: invSpecs,
                  prototype_notes: invProtoNotes,
                  funding_requested: Number(invFundingAmt || 0),
                  funding_needs_details: invFundingDetails,
                  manufacturing_needs_details: invMfgDetails,
                  nda_required: invNdaRequired,
                }),
              });
              setInvTitle('');
              setInvSummary('');
              setInvProtoNotes('');
              setInvFundingDetails('');
              setInvMfgDetails('');
              setNotice(`تم توثيق الفكرة ببصمة IP (${res.ip_hash.slice(0, 14)}...) ورُشّح ${res.matchedEngineers.length} مهندسين مناسبين.`);
              await loadCore();
              openWorkspaceFor(res.id);
            } catch (err: unknown) {
              setNotice(err instanceof Error ? err.message : 'تعذر تسجيل الفكرة');
            }
          }}
          className="grid gap-6 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:grid-cols-12"
        >
          <div className="space-y-4 lg:col-span-7">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold">
              <Lightbulb className="h-5 w-5 text-amber-500" />
              تسجيل فكرة جديدة وتحديد احتياجاتها الهندسية
            </h2>
            <input
              type="text"
              required
              value={invTitle}
              onChange={(e) => setInvTitle(e.target.value)}
              placeholder="عنوان الفكرة أو المشروع الابتكاري"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="text"
                value={invField}
                onChange={(e) => setInvField(e.target.value)}
                placeholder="المجال الرئيسي"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <select
                value={invStage}
                onChange={(e) => setInvStage(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {STAGES.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
              <select
                value={invPrivacy}
                onChange={(e) => setInvPrivacy(e.target.value as 'public' | 'private')}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="public">عرض عام لجذب المهندسين</option>
                <option value="private">سري (محجوب عن العامة)</option>
              </select>
            </div>
            <textarea
              rows={4}
              required
              value={invSummary}
              onChange={(e) => setInvSummary(e.target.value)}
              placeholder="وصف المشكلة التي تحلها الفكرة، آلية العمل، والمطلوب تطويره..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <textarea
                rows={2}
                value={invProtoNotes}
                onChange={(e) => setInvProtoNotes(e.target.value)}
                placeholder="حالة النموذج الأولي (إن وجد)..."
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <textarea
                rows={2}
                value={invMfgDetails}
                onChange={(e) => setInvMfgDetails(e.target.value)}
                placeholder="احتياجات التصنيع والخامات..."
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="number"
                value={invFundingAmt}
                onChange={(e) => setInvFundingAmt(e.target.value)}
                placeholder="التمويل التقديري المطلوب (ج.م)"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                value={invFundingDetails}
                onChange={(e) => setInvFundingDetails(e.target.value)}
                placeholder="تفاصيل استخدام التمويل..."
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input type="checkbox" checked={invNdaRequired} onChange={(e) => setInvNdaRequired(e.target.checked)} />
              إلزام توقيع اتفاقية عدم الإفشاء وحفظ الملكية الفكرية قبل إتاحة التفاصيل للمهندسين
            </label>
          </div>

          <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800 lg:col-span-5 lg:border-t-0 lg:border-r lg:pr-6 lg:pt-0">
            <h3 className="font-display text-sm font-bold">التخصصات الهندسية المطلوبة للدراسة والتنفيذ</h3>
            <p className="text-[11px] text-slate-500">يستخدمها النظام في ترشيح المهندسين والخبراء الأنسب لمشروعك تلقائيًا.</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
              {specialties.map((s) => {
                const selected = invSpecs.includes(s.name_ar);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleRequiredSpec(s.name_ar)}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-start text-xs transition ${
                      selected
                        ? 'border-amber-600 bg-amber-50 font-bold text-amber-950 dark:bg-amber-950/30 dark:text-amber-200'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <span>{s.name_ar}</span>
                    {selected && <CheckCircle2 className="h-3.5 w-3.5 text-amber-600" />}
                  </button>
                );
              })}
            </div>
            <button
              type="submit"
              className="mt-3 w-full rounded-xl bg-slate-900 py-3 text-xs font-bold text-white hover:bg-slate-800 dark:bg-amber-600"
            >
              توثيق الفكرة وترشيح المهندسين المناسبين
            </button>
          </div>
        </form>
      )}

      {/* 3. MY PROJECTS TAB */}
      {hubTab === 'my_projects' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setStageFilter('all')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${stageFilter === 'all' ? 'bg-slate-900 text-white dark:bg-amber-600' : 'border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'}`}
              >
                جميع المراحل
              </button>
              {STAGES.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setStageFilter(s.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${stageFilter === s.id ? 'bg-slate-900 text-white dark:bg-amber-600' : 'border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'}`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            {user && <span className="text-xs text-slate-500">مشروعاتي المسجلة: {myInnovations.length}</span>}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {filteredInnovations.map((inv) => (
              <div key={inv.id} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-amber-700 dark:text-amber-400">{STAGE_LABEL[inv.stage] || inv.stage}</span>
                  <span className="font-mono text-[11px] text-slate-400">IP: {inv.ip_hash.slice(0, 14)}...</span>
                </div>
                <h3 className="mt-1.5 font-display text-base font-bold">{inv.title}</h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{inv.summary}</p>
                {inv.prototype_notes && (
                  <div className="mt-2 rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-950">
                    <strong>النموذج الأولي:</strong> {inv.prototype_notes}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <span className="text-slate-500 tabular-nums">التمويل المطلوب: {Number(inv.funding_requested || 0).toLocaleString()} ج.م</span>
                  <button
                    onClick={() => openWorkspaceFor(inv.id)}
                    className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white dark:bg-amber-600"
                  >
                    إدارة المشروع والتعاون
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. ENGINEERS & EXPERTS TAB */}
      {hubTab === 'engineers' && (
        <div className="space-y-6">
          {/* Incoming requests inbox for Engineers */}
          {user && myEngineerRequests.length > 0 && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-5 dark:border-amber-800 dark:bg-amber-950/20">
              <h2 className="flex items-center gap-2 font-display text-base font-bold">
                <Handshake className="h-4 w-4 text-amber-600" />
                طلبات التعاون والاستشارة الواردة لك كمهندس ({myEngineerRequests.length})
              </h2>
              <div className="mt-3 space-y-3">
                {myEngineerRequests.map((r) => {
                  const id = Number(r.id);
                  return (
                    <div key={id} className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {String(r.innovation_title)} — من {String(r.requester_name)} ({String(r.requester_bt_id)})
                        </span>
                        <span className="font-mono font-semibold text-amber-700 dark:text-amber-400">
                          {String(r.request_type) === 'consultation' ? 'استشارة' : 'تعاون'} · {String(r.status)}
                        </span>
                      </div>
                      <p className="mt-1.5 text-slate-600 dark:text-slate-300">{String(r.message)}</p>
                      <div className="mt-1.5 text-slate-500">
                        المدة المقترحة: {String(r.proposed_duration || 'غير محددة')} · التكلفة المتفق عليها: {Number(r.proposed_cost || 0)} ج.م
                      </div>
                      {String(r.status) === 'pending' || String(r.status) === 'details_requested' ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <input
                            type="text"
                            value={respNoteMap[id] || ''}
                            onChange={(e) => setRespNoteMap({ ...respNoteMap, [id]: e.target.value })}
                            placeholder="ردك أو ملاحظاتك (توضيح أو شروط التعاون)..."
                            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                          />
                          <button
                            onClick={async () => {
                              await apiFetch(`/api/innovations/requests/${id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({
                                  action: 'accept',
                                  engineer_response: respNoteMap[id] || 'موافق على التعاون مع حفظ حقوق الملكية لصاحب الفكرة',
                                  accept_ip_terms: true,
                                }),
                              });
                              setNotice('تم قبول طلب التعاون وإضافتك لفريق المشروع مع توثيق اتفاقية الملكية الفكرية.');
                              loadCore();
                            }}
                            className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white"
                          >
                            قبول وتوقيع الملكية
                          </button>
                          <button
                            onClick={async () => {
                              await apiFetch(`/api/innovations/requests/${id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({
                                  action: 'request_details',
                                  engineer_response: respNoteMap[id] || 'يرجى إرفاق تفاصيل فنية إضافية أو رسومات مبدئية',
                                }),
                              });
                              setNotice('تم إرسال طلب تفاصيل إضافية لصاحب الفكرة.');
                              loadCore();
                            }}
                            className="rounded-lg border border-amber-400 px-3 py-1.5 font-semibold text-amber-800 dark:text-amber-300"
                          >
                            طلب تفاصيل
                          </button>
                          <button
                            onClick={async () => {
                              await apiFetch(`/api/innovations/requests/${id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({
                                  action: 'reject',
                                  engineer_response: respNoteMap[id] || 'غير متاح في الوقت الحالي',
                                }),
                              });
                              setNotice('تم الرد على الطلب بالاعتذار.');
                              loadCore();
                            }}
                            className="rounded-lg border border-red-200 px-3 py-1.5 font-semibold text-red-700"
                          >
                            رفض
                          </button>
                        </div>
                      ) : (
                        Boolean(r.engineer_response) && (
                          <div className="mt-2 rounded bg-slate-50 p-2 text-slate-600 dark:bg-slate-950 dark:text-slate-300">
                            ردك المسجل: {String(r.engineer_response)}
                          </div>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={engSearch}
                onChange={(e) => setEngSearch(e.target.value)}
                placeholder="ابحث بالاسم أو التخصص أو المهارات الهندسية..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-9 pl-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <select
              value={engSpecFilter}
              onChange={(e) => setEngSpecFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="all">كل التخصصات ({specialties.length})</option>
              {specialties.map((s) => (
                <option key={s.id} value={s.name_ar}>{s.name_ar}</option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-xs font-medium">
              <input type="checkbox" checked={engRemoteOnly} onChange={(e) => setEngRemoteOnly(e.target.checked)} />
              يدعم العمل عن بُعد
            </label>
          </div>

          {/* Engineers Directory Grid */}
          <div className="grid gap-4 md:grid-cols-2">
            {engineers.map((eng) => (
              <div key={eng.profile_id} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-teal-700 dark:text-teal-400">
                      {eng.license_number ? `شهادة/ترخيص موثق (${eng.license_number})` : 'مهندس معتمد'}
                    </span>
                    <span className="font-mono font-bold text-amber-600 tabular-nums">
                      ★ {eng.rating_avg.toFixed(1)} ({eng.rating_count})
                    </span>
                  </div>
                  <h3 className="mt-1.5 font-display text-base font-bold text-slate-900 dark:text-white">{eng.display_name}</h3>
                  <div className="mt-1 text-xs text-slate-500">
                    {eng.owner_name} ({eng.barhamtosh_id}) · خبرة {eng.experience_years} سنوات · {eng.service_areas}
                  </div>
                  {eng.match_score > 0 && (
                    <div className="mt-1.5 text-xs font-bold text-amber-700 dark:text-amber-400 tabular-nums">
                      تطابق ذكي {eng.match_score}% مع المشروع المحدد ({eng.matched_specialties.join('، ')})
                    </div>
                  )}
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{eng.past_experience || eng.bio}</p>
                  <div className="mt-2 text-[11px] text-slate-500">
                    <strong>التخصصات:</strong> {eng.specialties.join(' · ')}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    <strong>المؤهلات المحقق منها:</strong> {eng.verified_qualifications}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    <strong>الخدمات:</strong> {eng.services_offered} {eng.remote_available ? '· متاح عن بُعد' : ''}
                  </div>
                  {eng.portfolio.length > 0 && (
                    <div className="mt-2.5 rounded-lg bg-slate-50 p-2.5 text-[11px] dark:bg-slate-950">
                      <div className="font-bold text-slate-700 dark:text-slate-200">نماذج أعمال سابقة:</div>
                      {eng.portfolio.map((pf, idx) => (
                        <div key={idx} className="mt-1 text-slate-600 dark:text-slate-400">
                          • {pf.title} ({pf.year}) — {pf.outcome}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  onClick={() => {
                    if (!user) return onOpenAuth();
                    if (!selectedInnId && myInnovations.length === 0) {
                      setNotice('سجّل فكرتك أولاً من تبويب "تسجيل فكرة جديدة" لإرسال طلب تعاون.');
                      setHubTab('register');
                      return;
                    }
                    setReqTargetEng(eng);
                  }}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-amber-600"
                >
                  <Handshake className="h-4 w-4" />
                  طلب استشارة أو تعاون هندسي
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. COLLABORATION WORKSPACE TAB */}
      {hubTab === 'workspace' && (
        <div className="space-y-6">
          {/* Project selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-xs font-bold">
              <FolderKanban className="h-4 w-4 text-amber-600" />
              <span>مساحة العمل التعاونية للمشروع:</span>
            </div>
            <select
              value={selectedInnId ?? ''}
              onChange={(e) => setSelectedInnId(Number(e.target.value))}
              className="flex-1 max-w-md rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {innovations.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.title} ({STAGE_LABEL[i.stage] || i.stage})
                </option>
              ))}
            </select>
          </div>

          {!workspace ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              اختر مشروعًا من القائمة أو سجّل فكرة جديدة لعرض مساحة التعاون والربط الهندسي.
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left 7 cols: Project Overview, Stage Update, Team, Tasks, Chat, Files */}
              <div className="space-y-6 lg:col-span-7">
                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-amber-700 dark:text-amber-400">
                      {workspace.innovation.field} · {STAGE_LABEL[workspace.innovation.stage] || workspace.innovation.stage}
                    </span>
                    <span className="font-mono text-slate-500">IP: {workspace.innovation.ip_hash.slice(0, 18)}...</span>
                  </div>
                  <h2 className="mt-1.5 font-display text-lg font-extrabold">{workspace.innovation.title}</h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{workspace.innovation.summary}</p>

                  {workspace.innovation.prototype_notes && (
                    <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-950">
                      <strong>النموذج الأولي:</strong> {workspace.innovation.prototype_notes}
                    </div>
                  )}
                  {(workspace.innovation.funding_needs_details || workspace.innovation.manufacturing_needs_details) && (
                    <div className="mt-2 grid gap-2 sm:grid-cols-2 text-xs">
                      {workspace.innovation.funding_needs_details && (
                        <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-950">
                          <strong>التمويل:</strong> {workspace.innovation.funding_needs_details}
                        </div>
                      )}
                      {workspace.innovation.manufacturing_needs_details && (
                        <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-950">
                          <strong>التصنيع:</strong> {workspace.innovation.manufacturing_needs_details}
                        </div>
                      )}
                    </div>
                  )}

                  {workspace.access.isOwner && (
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                      <span className="font-semibold">تحديث المرحلة:</span>
                      {STAGES.map((s) => (
                        <button
                          key={s.id}
                          onClick={async () => {
                            await apiFetch(`/api/innovations/${workspace.innovation.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ stage: s.id }),
                            });
                            setNotice(`تم تحديث مرحلة المشروع إلى ${s.label}`);
                            loadWorkspace(workspace.innovation.id);
                            loadCore();
                          }}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                            workspace.innovation.stage === s.id
                              ? 'bg-amber-600 text-white'
                              : 'border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Multidisciplinary Team */}
                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="flex items-center gap-2 font-display text-sm font-bold">
                    <Users className="h-4 w-4 text-amber-600" />
                    فريق العمل متعدد التخصصات ({workspace.team.length})
                  </h3>
                  <div className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                    {workspace.team.map((m, i) => (
                      <div key={i} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <div>
                          <div className="font-bold">{String(m.member_name)} ({String(m.member_bt_id)})</div>
                          <div className="text-slate-500">{String(m.role_title)} · {String(m.specialty)}</div>
                        </div>
                        <div className="text-end font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          <div>{String(m.agreed_duration || 'حسب الاتفاق')}</div>
                          <div className="tabular-nums">{Number(m.agreed_cost || 0)} ج.م</div>
                        </div>
                      </div>
                    ))}
                    {workspace.team.length === 0 && (
                      <p className="py-3 text-slate-500">لم ينضم مهندسون بعد — أرسل طلب تعاون من القائمة المقابلة.</p>
                    )}
                  </div>
                </div>

                {/* Collaboration Tools (Requires Participant Access) */}
                {workspace.access.hasAccess ? (
                  <>
                    {/* Tasks */}
                    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                      <h3 className="flex items-center gap-2 font-display text-sm font-bold">
                        <Wrench className="h-4 w-4 text-amber-600" />
                        المهام ومتابعة التقدم ({workspace.tasks.length})
                      </h3>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!taskTitle.trim()) return;
                          await apiFetch(`/api/innovations/${workspace.innovation.id}/tasks`, {
                            method: 'POST',
                            body: JSON.stringify({ title: taskTitle, stage: taskStage }),
                          });
                          setTaskTitle('');
                          loadWorkspace(workspace.innovation.id);
                        }}
                        className="mt-3 flex flex-wrap gap-2"
                      >
                        <input
                          type="text"
                          value={taskTitle}
                          onChange={(e) => setTaskTitle(e.target.value)}
                          placeholder="أضف مهمة هندسية أو تنفيذية..."
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <select
                          value={taskStage}
                          onChange={(e) => setTaskStage(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                        >
                          {STAGES.map((s) => (
                            <option key={s.id} value={s.id}>{s.label}</option>
                          ))}
                        </select>
                        <button type="submit" className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white dark:bg-amber-600">
                          <Plus className="h-4 w-4" />
                        </button>
                      </form>
                      <div className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                        {workspace.tasks.map((t) => {
                          const tid = Number(t.id);
                          return (
                            <div key={tid} className="flex items-center justify-between gap-2 py-2">
                              <div>
                                <div className="font-semibold">{String(t.title)}</div>
                                <div className="text-[11px] text-slate-500">{STAGE_LABEL[String(t.stage)] || String(t.stage)}</div>
                              </div>
                              <select
                                value={String(t.status)}
                                onChange={async (e) => {
                                  await apiFetch(`/api/innovations/tasks/${tid}`, {
                                    method: 'PATCH',
                                    body: JSON.stringify({ status: e.target.value }),
                                  });
                                  loadWorkspace(workspace.innovation.id);
                                }}
                                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                              >
                                <option value="todo">قيد الانتظار</option>
                                <option value="in_progress">جاري التنفيذ</option>
                                <option value="review">قيد المراجعة</option>
                                <option value="done">مكتملة</option>
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Files & Blueprints */}
                    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                      <h3 className="flex items-center gap-2 font-display text-sm font-bold">
                        <FileCheck2 className="h-4 w-4 text-amber-600" />
                        الرسومات والمخططات والملفات الهندسية ({workspace.files.length})
                      </h3>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700">
                          <Upload className="h-3.5 w-3.5" />
                          <span>{uploadingFile ? 'جارٍ الرفع...' : 'رفع مخطط أو PDF'}</span>
                          <input
                            type="file"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleFileUpload(f);
                            }}
                          />
                        </label>
                        <input
                          type="text"
                          value={fileName}
                          onChange={(e) => setFileName(e.target.value)}
                          placeholder="اسم المخطط أو الوثيقة"
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <input
                          type="text"
                          value={fileUrl}
                          onChange={(e) => setFileUrl(e.target.value)}
                          placeholder="رابط الملف أو /uploads/..."
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            if (!fileName || !fileUrl) return;
                            await apiFetch(`/api/innovations/${workspace.innovation.id}/files`, {
                              method: 'POST',
                              body: JSON.stringify({ file_name: fileName, file_url: fileUrl, note: fileNote }),
                            });
                            setFileName('');
                            setFileUrl('');
                            setFileNote('');
                            loadWorkspace(workspace.innovation.id);
                          }}
                          className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-amber-600"
                        >
                          إرفاق
                        </button>
                      </div>
                      <div className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                        {workspace.files.map((f, i) => (
                          <div key={i} className="flex items-center justify-between py-2">
                            <span>{String(f.file_name)} — {String(f.uploader_name)}</span>
                            <a href={String(f.file_url)} target="_blank" rel="noreferrer" className="font-semibold text-teal-700 hover:underline dark:text-teal-400">
                              فتح الملف
                            </a>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Project Chat */}
                    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                      <h3 className="flex items-center gap-2 font-display text-sm font-bold">
                        <MessageSquare className="h-4 w-4 text-amber-600" />
                        محادثة المشروع المغلقة ({workspace.messages.length})
                      </h3>
                      <div className="mt-3 max-h-56 space-y-2 overflow-y-auto text-xs">
                        {workspace.messages.map((m, i) => (
                          <div key={i} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950">
                            <div className="flex justify-between text-[11px] text-slate-500">
                              <strong className="text-slate-800 dark:text-slate-200">{String(m.sender_name)}</strong>
                              <span className="font-mono">{String(m.sender_bt_id)}</span>
                            </div>
                            <p className="mt-1 text-slate-700 dark:text-slate-300">{String(m.body)}</p>
                          </div>
                        ))}
                      </div>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!chatBody.trim()) return;
                          await apiFetch(`/api/innovations/${workspace.innovation.id}/messages`, {
                            method: 'POST',
                            body: JSON.stringify({ body: chatBody }),
                          });
                          setChatBody('');
                          loadWorkspace(workspace.innovation.id);
                        }}
                        className="mt-3 flex gap-2"
                      >
                        <input
                          type="text"
                          value={chatBody}
                          onChange={(e) => setChatBody(e.target.value)}
                          placeholder="اكتب رسالة لفريق المشروع..."
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                        <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-amber-600">
                          <Send className="h-4 w-4" />
                        </button>
                      </form>
                    </div>
                  </>
                ) : (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                    محادثات المشروع والمخططات الهندسية والاتفاقيات السرية مقصورة على صاحب الفكرة والفريق الهندسي المنضم فقط.
                  </div>
                )}
              </div>

              {/* Right 5 cols: Smart Matched Engineers, Agreements & Activity Log */}
              <div className="space-y-6 lg:col-span-5">
                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="flex items-center gap-2 font-display text-sm font-bold">
                    <Cpu className="h-4 w-4 text-amber-600" />
                    الربط الذكي: مهندسون مرشحون للفكرة
                  </h3>
                  <div className="mt-3 space-y-3">
                    {workspace.matchedEngineers.map((eng) => (
                      <div key={eng.profile_id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
                        <div className="flex items-center justify-between">
                          <strong className="text-slate-900 dark:text-white">{eng.display_name}</strong>
                          <span className="font-mono font-bold text-amber-600 tabular-nums">
                            {eng.match_score > 0 ? `تطابق ${eng.match_score}%` : `★ ${eng.rating_avg.toFixed(1)}`}
                          </span>
                        </div>
                        <div className="mt-1 text-slate-500">{eng.specialties.slice(0, 3).join(' · ')}</div>
                        {workspace.access.isOwner && (
                          <button
                            onClick={() => setReqTargetEng(eng)}
                            className="mt-2.5 w-full rounded-lg bg-slate-900 py-1.5 text-[11px] font-semibold text-white dark:bg-amber-600"
                          >
                            إرسال طلب تعاون / استشارة
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {workspace.access.hasAccess && (
                  <>
                    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                      <h3 className="flex items-center gap-2 font-display text-sm font-bold">
                        <ShieldCheck className="h-4 w-4 text-emerald-600" />
                        اتفاقيات حفظ الملكية الفكرية والسرية ({workspace.agreements.length})
                      </h3>
                      <div className="mt-3 space-y-3 text-xs">
                        {workspace.agreements.map((ag) => (
                          <div key={Number(ag.id)} className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                            <p className="leading-relaxed text-slate-700 dark:text-slate-300">{String(ag.terms_summary)}</p>
                            <div className="mt-2 flex flex-wrap justify-between gap-2 text-[11px] text-slate-500">
                              <span>المبتكر: {ag.innovator_signed_at ? 'موقّع ✓' : 'بانتظار التوقيع'}</span>
                              <span>المهندس: {ag.engineer_signed_at ? 'موقّع ✓' : 'بانتظار التوقيع'}</span>
                            </div>
                            {((user?.id === Number(ag.innovator_user_id) && !ag.innovator_signed_at) ||
                              (user?.id === Number(ag.engineer_user_id) && !ag.engineer_signed_at)) && (
                              <button
                                onClick={async () => {
                                  await apiFetch(`/api/innovations/${workspace.innovation.id}/agreements/sign`, {
                                    method: 'POST',
                                    body: JSON.stringify({ agreement_id: Number(ag.id) }),
                                  });
                                  setNotice('تم توثيق توقيعك على اتفاقية حفظ الملكية الفكرية.');
                                  loadWorkspace(workspace.innovation.id);
                                }}
                                className="mt-2 rounded-md bg-emerald-700 px-3 py-1 text-[11px] font-semibold text-white"
                              >
                                توثيق التوقيع الآن
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                      <h3 className="font-display text-sm font-bold">سجل التعديلات والموافقات ({workspace.activityLog.length})</h3>
                      <div className="mt-2 max-h-48 divide-y divide-slate-100 overflow-y-auto text-[11px] dark:divide-slate-800">
                        {workspace.activityLog.map((l, i) => (
                          <div key={i} className="py-2">
                            <div className="font-bold text-amber-700 dark:text-amber-400">{String(l.action)}</div>
                            <div className="text-slate-600 dark:text-slate-300">{String(l.details)}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 6. IP PROTECTION, FUNDING & SPECIALTIES MANAGEMENT TAB */}
      {hubTab === 'ip_protection' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-xs leading-relaxed text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <ShieldCheck className="h-5 w-5 text-amber-600" />
              ميثاق حماية الملكية الفكرية في مركز مبتكري برهمتوش
            </h2>
            <p className="mt-1.5">
              توثّق المنصة بصمة زمنية رقمية (SHA-256) لحظة تسجيل كل فكرة، ولا تنتقل ملكية الفكرة أو حقوقها إلى المهندس أو أي طرف متعاون تلقائيًا. تخضع كافة الاستشارات والمخططات لاتفاقيات عدم إفشاء وتحديد صريح للمدة والتكلفة والمهام قبل التنفيذ.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-display text-base font-bold">التخصصات الهندسية المعتمدة بالمركز ({specialties.length})</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {specialties.map((s) => (
                <div key={s.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800">
                  <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                    <span>{s.name_ar}</span>
                    {user?.role === 'admin' && (
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/innovations/specialties/${s.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ is_active: s.is_active === 1 ? false : true }),
                          });
                          loadCore();
                        }}
                        className="text-[11px] font-semibold text-amber-700 hover:underline"
                      >
                        {s.is_active === 1 ? 'تعطيل' : 'تفعيل'}
                      </button>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">{s.description}</p>
                </div>
              ))}
            </div>

            {user?.role === 'admin' && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await apiFetch('/api/innovations/specialties', {
                      method: 'POST',
                      body: JSON.stringify({ name_ar: newSpecAr, name_en: newSpecEn, description: newSpecDesc }),
                    });
                    setNewSpecAr('');
                    setNewSpecEn('');
                    setNewSpecDesc('');
                    setNotice('تمت إضافة التخصص الهندسي الجديد بنجاح.');
                    loadCore();
                  } catch (err: unknown) {
                    setNotice(err instanceof Error ? err.message : 'تعذر إضافة التخصص');
                  }
                }}
                className="mt-5 grid gap-2 border-t border-slate-100 pt-4 dark:border-slate-800 sm:grid-cols-4"
              >
                <input
                  type="text"
                  required
                  value={newSpecAr}
                  onChange={(e) => setNewSpecAr(e.target.value)}
                  placeholder="اسم التخصص الجديد (إدارة)"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={newSpecEn}
                  onChange={(e) => setNewSpecEn(e.target.value)}
                  placeholder="الاسم بالإنجليزية"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={newSpecDesc}
                  onChange={(e) => setNewSpecDesc(e.target.value)}
                  placeholder="وصف التخصص..."
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-amber-600">
                  + إضافة تخصص هندسي
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Consultation / Collaboration Request Modal */}
      {reqTargetEng && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const targetId = selectedInnId || myInnovations[0]?.id;
              if (!targetId) return;
              try {
                await apiFetch(`/api/innovations/${targetId}/requests`, {
                  method: 'POST',
                  body: JSON.stringify({
                    engineer_profile_id: reqTargetEng.profile_id,
                    request_type: reqType,
                    message: reqMsg,
                    proposed_duration: reqDuration,
                    proposed_cost: Number(reqCost || 0),
                    ip_ownership_acknowledged: reqIpAck,
                    nda_required: true,
                  }),
                });
                setReqTargetEng(null);
                setReqMsg('');
                setReqIpAck(false);
                setNotice(`تم إرسال طلب التعاون إلى ${reqTargetEng.display_name} بنجاح.`);
                loadWorkspace(targetId);
              } catch (err: unknown) {
                setNotice(err instanceof Error ? err.message : 'تعذر إرسال الطلب');
              }
            }}
            className="w-full max-w-lg space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="font-display text-base font-bold">طلب تعاون / استشارة — {reqTargetEng.display_name}</h3>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={reqType}
                onChange={(e) => setReqType(e.target.value as 'collaboration' | 'consultation')}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="collaboration">تعاون وتنفيذ</option>
                <option value="consultation">استشارة هندسية</option>
              </select>
              <input
                type="text"
                value={reqDuration}
                onChange={(e) => setReqDuration(e.target.value)}
                placeholder="المدة المتفق عليها"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="number"
                value={reqCost}
                onChange={(e) => setReqCost(e.target.value)}
                placeholder="التكلفة (ج.م)"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <textarea
              rows={3}
              required
              value={reqMsg}
              onChange={(e) => setReqMsg(e.target.value)}
              placeholder="اشرح المطلوب من المهندس أو الخبير..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <label className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-[11px] text-amber-950 dark:bg-amber-950/30 dark:text-amber-200">
              <input
                type="checkbox"
                required
                checked={reqIpAck}
                onChange={(e) => setReqIpAck(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                أقر بتوضيح حقوق الملكية الفكرية: تبقى ملكية الفكرة لصاحبها بالكامل ولا تنتقل إلى المهندس أو أي طرف آخر تلقائيًا، وتخضع المخططات للسرية.
              </span>
            </label>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReqTargetEng(null)}
                className="flex-1 rounded-lg border border-slate-300 py-2 text-xs font-semibold dark:border-slate-700"
              >
                إلغاء
              </button>
              <button type="submit" className="flex-1 rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white dark:bg-amber-600">
                إرسال الطلب وتوثيق الحقوق
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
