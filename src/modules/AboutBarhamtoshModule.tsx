import React, { useState } from 'react';
import { Check, Copy, Eye, EyeOff, ShieldCheck, Layers, Compass, Sparkles } from 'lucide-react';
import { DeliveryDownloadCard } from '../components/DeliveryDownloadCard';

const CIPHER_PRIMARY = '⟡ Ϻ-07 / ḤJZ-𓂀 ⟡';
const CIPHER_SECONDARY = 'MØH • H3G-Ω';
const ORIGINAL_NAME = 'محمد حجازى';

export const AboutBarhamtoshModule: React.FC = () => {
  const [revealed, setRevealed] = useState(false);
  const [symbolOnly, setSymbolOnly] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopyCipher = async () => {
    try {
      await navigator.clipboard.writeText(`${CIPHER_PRIMARY} | ${CIPHER_SECONDARY}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleToggleReveal = () => {
    if (symbolOnly) {
      setSymbolOnly(false);
      setRevealed(true);
    } else {
      setRevealed((prev) => !prev);
    }
  };

  const showDecodedName = revealed && !symbolOnly;

  return (
    <div className="space-y-8">
      {/* Platform Overview Card — Preserving Official BARHAMTOSH Identity */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 pb-5 dark:border-slate-800">
          <img
            src="/src/assets/images/barhamtosh_emblem_icon_1796603194628.jpg"
            alt="شعار منصة برهمتوش"
            referrerPolicy="no-referrer"
            className="h-14 w-14 rounded-2xl border border-slate-200 object-cover dark:border-slate-700"
          />
          <div>
            <div className="text-xs font-semibold tracking-wide text-teal-700 dark:text-teal-400">
              BARHAMTOSH DIGITAL VILLAGE ECOSYSTEM
            </div>
            <h2 className="mt-0.5 font-display text-2xl font-extrabold text-slate-900 dark:text-white">
              منصة برهمتوش — BARHAMTOSH
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              منظومة رقمية موحدة لخدمة قرية برهمتوش بمحافظة الدقهلية عبر أقسام متخصصة ومستقلة.
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
              <Layers className="h-4 w-4 text-teal-600" />
              أقسام مستقلة ومتخصصة
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              يعمل كل قسم داخل المنصة بواجهة مستقلة ومسار تنقل خاص وإشعاراته وصلاحياته دون تداخل مع الأقسام الأخرى.
            </p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
              <ShieldCheck className="h-4 w-4 text-teal-600" />
              هوية موحدة وخصوصية مضمونة
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              معرف BARHAMTOSH ID يربط أنشطة المستخدم في حساب واحد مع فصل كامل للبيانات الصحية والمالية والخاصة.
            </p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
              <Compass className="h-4 w-4 text-teal-600" />
              معايير تشغيل موثقة
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              مصادر إخبارية موثقة، فواتير إلكترونية مركزية، خرائط تفاعلية، ودعم كامل للعمل على الشبكات الضعيفة.
            </p>
          </div>
        </div>
      </section>

      <DeliveryDownloadCard />

      {/* Independent Secret Identity Emblem — Deep Black & Aged Gold Egyptian-Inspired Geometry */}
      <section
        aria-label="الهوية الرمزية المستقلة"
        className="relative overflow-hidden rounded-3xl border border-[#A68420]/45 bg-[#060608] px-6 py-10 text-center shadow-2xl md:px-10 md:py-12"
      >
        {/* Subtle Ancient Egyptian-Inspired Geometric Hairlines */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 320"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
          preserveAspectRatio="xMidYMid slice"
        >
          <defs>
            <linearGradient id="goldHairline" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#8C6B18" stopOpacity="0.1" />
              <stop offset="50%" stopColor="#D4AF37" stopOpacity="0.8" />
              <stop offset="100%" stopColor="#8C6B18" stopOpacity="0.1" />
            </linearGradient>
          </defs>
          <rect x="24" y="20" width="752" height="280" rx="18" fill="none" stroke="url(#goldHairline)" strokeWidth="1" />
          <line x1="60" y1="54" x2="740" y2="54" stroke="url(#goldHairline)" strokeWidth="0.7" />
          <line x1="60" y1="266" x2="740" y2="266" stroke="url(#goldHairline)" strokeWidth="0.7" />
          <polygon points="400,28 424,54 400,80 376,54" fill="none" stroke="#D4AF37" strokeWidth="1" />
          <polygon points="400,240 424,266 400,292 376,266" fill="none" stroke="#D4AF37" strokeWidth="1" />
          <path d="M120 160 L230 160 M570 160 L680 160" stroke="url(#goldHairline)" strokeWidth="0.9" />
          <path d="M160 132 L215 160 L160 188 M640 132 L585 160 L640 188" fill="none" stroke="#C59B27" strokeWidth="0.8" />
          <circle cx="400" cy="160" r="108" fill="none" stroke="url(#goldHairline)" strokeWidth="0.8" strokeDasharray="3 6" />
        </svg>

        <div className="relative z-10 mx-auto max-w-xl space-y-6">
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.22em] text-[#C59B27] uppercase">
            <Sparkles className="h-3.5 w-3.5 text-[#D4AF37]" />
            <span>الهوية البصرية الرمزية</span>
          </div>

          {/* Clickable Emblem & Encoded Symbols */}
          <button
            type="button"
            onClick={handleToggleReveal}
            aria-expanded={showDecodedName}
            className="group mx-auto block w-full max-w-md rounded-2xl border border-[#D4AF37]/40 bg-gradient-to-b from-[#11100C] to-[#08080A] px-6 py-7 transition duration-300 hover:border-[#D4AF37]/80 focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/60"
          >
            {/* Custom Geometric Emblem SVG */}
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full border border-[#D4AF37]/50 bg-[#0B0A07] transition group-hover:scale-105">
              <svg viewBox="0 0 64 64" className="h-10 w-10 text-[#D4AF37]" aria-hidden="true">
                <polygon
                  points="32,4 58,32 32,60 6,32"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                />
                <circle cx="32" cy="32" r="11" fill="none" stroke="currentColor" strokeWidth="1.4" />
                <path
                  d="M17 32 Q32 20 47 32 Q32 44 17 32 Z"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                />
                <circle cx="32" cy="32" r="3" fill="currentColor" />
              </svg>
            </div>

            <div
              dir="ltr"
              className="font-mono text-lg font-bold tracking-widest text-[#E6C969] sm:text-xl"
            >
              {CIPHER_PRIMARY}
            </div>

            <div
              dir="ltr"
              className="mt-2 font-mono text-xs font-semibold tracking-[0.28em] text-[#A68420]"
            >
              {CIPHER_SECONDARY}
            </div>

            {/* Decoded Name Slot — ONLY the exact name without any title, prefix, or suffix */}
            {showDecodedName && (
              <div className="mt-5 border-t border-[#D4AF37]/25 pt-4">
                <div className="font-display text-2xl font-extrabold tracking-wide text-[#F3DC8A]">
                  {ORIGINAL_NAME}
                </div>
              </div>
            )}
          </button>

          {/* Clean Action Controls */}
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyCipher}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/45 bg-[#12100B] px-4 py-2 text-xs font-semibold text-[#E6C969] transition hover:border-[#D4AF37] hover:bg-[#1B170F]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'تم نسخ الرمز المشفر' : 'نسخ الرمز المشفر'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (symbolOnly) {
                  setSymbolOnly(false);
                } else {
                  setSymbolOnly(true);
                  setRevealed(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/25 bg-transparent px-4 py-2 text-xs font-semibold text-[#C59B27] transition hover:border-[#D4AF37]/60 hover:text-[#E6C969]"
            >
              {symbolOnly ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              <span>{symbolOnly ? 'السماح بالإظهار عند النقر' : 'عرض الرمز وحده'}</span>
            </button>
          </div>

          <p className="text-[11px] leading-relaxed text-[#9A8547]">
            اضغط على الشعار لإظهار الاسم أو إخفائه. هذا الرمز تصميم بصري مبدئي للأحرف الأولى وليس نظام تشفير أمني.
          </p>
        </div>
      </section>
    </div>
  );
};
