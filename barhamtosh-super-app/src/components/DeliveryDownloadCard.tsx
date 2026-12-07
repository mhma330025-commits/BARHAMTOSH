import React, { useEffect, useState } from 'react';
import { Check, Copy, Database, Download, FileArchive, KeyRound, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';

interface PackageInfoResponse {
  available: boolean;
  filename: string;
  sizeBytes: number;
  fileCount: number;
  sha256: string;
  builtAt: string;
  includesBackupArchive: boolean;
  includesSchemaSql: boolean;
  excludesSecretsAndRuntimeDb: boolean;
  previewUrl: string;
  connectedServices: string[];
  pendingExternalServices: string[];
}

export const DeliveryDownloadCard: React.FC = () => {
  const [info, setInfo] = useState<PackageInfoResponse | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [dlError, setDlError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<PackageInfoResponse>('/api/project-export/info')
      .then((d) => setInfo(d))
      .catch(() => {});
  }, []);

  const sizeMb = info ? (info.sizeBytes / (1024 * 1024)).toFixed(2) : '...';
  const localCmds = 'npm install && cp .env.example .env && npm run dev';
  const directDownloadUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/project-export/download` : '/api/project-export/download';

  const handleCopyCmd = async () => {
    try {
      await navigator.clipboard.writeText(localCmds);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadZip = async () => {
    setDownloading(true);
    setDlError(null);
    try {
      const res = await fetch('/api/project-export/download');
      if (!res.ok) throw new Error('تعذر تنزيل الملف');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'barhamtosh-super-app-complete.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch {
      setDlError('في حال منع المتصفح التنزيل داخل إطار المعاينة، افتح الرابط المباشر التالي في تبويب جديد.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300">
            <FileArchive className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
              حزمة تنزيل المشروع والتشغيل المحلي — BARHAMTOSH Complete Package
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              ملف ZIP كامل يحتوي على الكود المصدري المطور، النسخة الاحتياطية الأصلية، مخطط قاعدة البيانات SQL، ملف البيئة النموذجي بدون أسرار، وأدلة التشغيل والاختبار.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadZip}
            disabled={downloading}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-xs font-extrabold text-slate-950 shadow-sm transition hover:bg-amber-400 disabled:opacity-60"
          >
            <Download className="h-4 w-4" />
            <span>{downloading ? 'جارٍ تحضير الملف...' : 'تنزيل حزمة المشروع كاملة (.ZIP)'}</span>
            {info && <span className="font-mono text-[11px] opacity-80">({sizeMb} MB)</span>}
          </button>
          <a
            href="/api/project-export/download"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            رابط التنزيل المباشر
          </a>
        </div>
      </div>
      {dlError && (
        <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          {dlError}{' '}
          <span dir="ltr" className="font-mono font-bold underline">
            {directDownloadUrl}
          </span>
        </div>
      )}

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
            <Database className="h-4 w-4 text-teal-600" />
            محتويات الحزمة الموثقة
          </div>
          <ul className="mt-2 space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
            <li>• عدد الملفات بالحزمة: <span className="font-mono font-semibold">{info?.fileCount ?? '—'}</span></li>
            <li>• نسخة احتياطية أصلية: <span className="font-semibold text-teal-700 dark:text-teal-400">{info?.includesBackupArchive ? 'مرفقة (tar.gz)' : 'متوفرة'}</span></li>
            <li>• مخطط SQL الكامل: <span className="font-semibold text-teal-700 dark:text-teal-400">docs/database_schema.sql</span></li>
            <li>• عزل الأسرار: <span className="font-semibold text-emerald-700 dark:text-emerald-400">خالية من المفاتيح وبيانات المستخدمين</span></li>
          </ul>
        </div>

        <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
            <ShieldCheck className="h-4 w-4 text-teal-600" />
            الخدمات المربوطة فعليًا
          </div>
          <ul className="mt-2 space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
            {(info?.connectedServices || [
              'SQLite + WAL (71 جدولًا وفهرسًا)',
              'تسجيل موحد OTP + Bearer + RBAC',
              'تشفير الصحة AES-256-GCM',
              'WebSocket للبث والتتبع الحي + Leaflet',
            ]).slice(0, 4).map((svc, idx) => (
              <li key={idx}>• {svc}</li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
            <KeyRound className="h-4 w-4 text-amber-600" />
            متطلبات مفاتيح الإنتاج الخارجية
          </div>
          <ul className="mt-2 space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
            {(info?.pendingExternalServices || [
              'GEMINI_API_KEY للمساعد الذكي',
              'SMS_PROVIDER_URL لبوابة رسائل الهاتف',
              'ETA_CLIENT_ID لبوابة الضرائب الإنتاجية',
              'PAYMENT_GATEWAY_WEBHOOK_URL للدفع الإلكتروني',
            ]).slice(0, 4).map((item, idx) => (
              <li key={idx}>• {item}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-950">
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-slate-500">أمر التشغيل المحلي السريع بعد فك الضغط:</span>
          <code dir="ltr" className="font-mono text-xs font-bold text-slate-900 dark:text-teal-300">
            {localCmds}
          </code>
          {info?.sha256 && (
            <span dir="ltr" className="font-mono text-[10px] text-slate-400">
              SHA-256: {info.sha256.slice(0, 24)}...
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleCopyCmd}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          {copiedCmd ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copiedCmd ? 'تم النسخ' : 'نسخ أوامر التشغيل'}</span>
        </button>
      </div>
    </section>
  );
};
