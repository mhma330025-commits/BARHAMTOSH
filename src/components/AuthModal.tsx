import React, { useEffect, useState } from 'react';
import { ShieldCheck, Phone, KeyRound, UserPlus, X } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import { ActivityProfile, Lang, User } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  adminClaimed: boolean;
  onAuthenticated: (user: User, profiles: ActivityProfile[]) => void;
  standalone?: boolean;
  flow?: 'login' | 'register';
  onSwitchFlow?: (flow: 'login' | 'register') => void;
}

export const AuthModal: React.FC<Props> = ({ open, onClose, lang, adminClaimed, onAuthenticated, standalone = false, flow = 'login', onSwitchFlow }) => {
  const [mode, setMode] = useState<'otp' | 'admin'>('otp');
  const [step, setStep] = useState<'phone' | 'verify'>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);
  const [isExisting, setIsExisting] = useState(true);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [isMinor, setIsMinor] = useState(false);

  // Admin Claim / Passcode
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminName, setAdminName] = useState('مدير منصة برهمتوش');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setStep('phone');
    setCode('');
    setPreviewOtp(null);
    setError(null);
    setName('');
    setUsername('');
    setEmail('');
  }, [flow]);

  if (!open) return null;

  const requestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        phone: string;
        isExistingUser: boolean;
        previewOtp?: string;
      }>('/api/auth/request-otp', {
        method: 'POST',
        body: JSON.stringify({ phone }),
      });
      if (flow === 'register' && res.isExistingUser) {
        setError('هذا الرقم لديه حساب بالفعل. انتقل إلى صفحة تسجيل الدخول.');
        return;
      }
      if (flow === 'login' && !res.isExistingUser) {
        setError('هذا الرقم غير مسجل. انتقل إلى صفحة إنشاء حساب جديد.');
        return;
      }
      setIsExisting(res.isExistingUser);
      setPreviewOtp(res.previewOtp || null);
      if (res.previewOtp) setCode(res.previewOtp);
      setStep('verify');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال رمز التحقق');
    } finally {
      setLoading(false);
    }
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: User; profiles: ActivityProfile[] }>('/api/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ phone, code, name, username, email, isMinor }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.profiles);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'فشل التحقق');
    } finally {
      setLoading(false);
    }
  };

  const submitAdminClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: User; profiles: ActivityProfile[] }>('/api/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify({ passcode: adminPasscode, name: adminName, phone }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.profiles);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'فشل التحقق من صلاحية الإدارة');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className={standalone ? "min-h-screen w-full bg-slate-100 px-4 py-8 dark:bg-[#080E17] sm:py-12" : "fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"}>
      <div className={standalone ? "mx-auto my-4 w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:p-8" : "w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"}>
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {flow === 'register' ? (lang === 'ar' ? 'إنشاء حساب جديد' : 'Create your account') : (lang === 'ar' ? 'تسجيل الدخول — برهمتوش' : 'Sign in — Barhamtosh')}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {flow === 'register' ? (lang === 'ar' ? 'أنشئ حسابك الموحد للوصول إلى خدمات برهمتوش' : 'Create one account for all Barhamtosh services') : (lang === 'ar' ? 'ادخل إلى حسابك الموحد في برهمتوش' : 'Access your unified Barhamtosh account')}
            </p>
          </div>
          {standalone ? (
            <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-xs font-semibold text-teal-700 hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-slate-800">العودة للموقع</button>
          ) : (
            <button onClick={onClose} aria-label="إغلاق" className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {flow === 'login' && <div className="mt-4 flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => {
              setMode('otp');
              setError(null);
            }}
            className={`flex-1 rounded-md py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'otp'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {lang === 'ar' ? 'دخول / تسجيل برقم الهاتف' : 'Phone + OTP'}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('admin');
              setError(null);
            }}
            className={`flex-1 rounded-md py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'admin'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {adminClaimed
              ? lang === 'ar'
                ? 'دخول مدير المنصة'
                : 'Admin Sign In'
              : lang === 'ar'
              ? 'تفعيل المدير الأول'
              : 'Claim Initial Admin'}
          </button>
        </div>}

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        {mode === 'otp' && step === 'phone' && (
          <>
          <form onSubmit={requestOtp} className="mt-4 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {lang === 'ar' ? 'رقم الهاتف (مصري أو دولي)' : 'Phone Number (Egyptian or International)'}
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute top-3 right-3 h-4 w-4 text-slate-400" />
                <input
                  type="tel"
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="01012345001 or +2010..."
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-10 pl-3 text-sm tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              <KeyRound className="h-4 w-4" />
              {loading ? 'جارٍ الإرسال...' : flow === 'register' ? (lang === 'ar' ? 'متابعة إنشاء الحساب' : 'Continue registration') : (lang === 'ar' ? 'إرسال رمز الدخول' : 'Send sign-in code')}
            </button>
          </form>
          <p className="text-center text-xs text-slate-500 dark:text-slate-400">
            {flow === 'register' ? 'لديك حساب بالفعل؟' : 'ليس لديك حساب؟'}{' '}
            <button type="button" onClick={() => onSwitchFlow?.(flow === 'register' ? 'login' : 'register')} className="font-semibold text-teal-700 hover:underline dark:text-teal-300">
              {flow === 'register' ? 'تسجيل الدخول' : 'إنشاء حساب جديد'}
            </button>
          </p>
          </>
        )}

        {mode === 'otp' && step === 'verify' && (
          <>
          <form onSubmit={verifyOtp} className="mt-4 space-y-3">
            {previewOtp && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                رمز التحقق المؤقت للمعاينة: <strong className="font-mono tabular-nums">{previewOtp}</strong>
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                رمز التحقق (6 أرقام)
              </label>
              <input
                type="text"
                dir="ltr"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-center font-mono text-base tracking-widest text-slate-900 focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>

            {!isExisting && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    الاسم الكامل
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    placeholder="مثال: محمد إبراهيم السيد"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      اسم مستخدم (اختياري)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="mohamed_bt"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      البريد الإلكتروني (اختياري)
                    </label>
                    <input
                      type="email"
                      dir="ltr"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={isMinor}
                    onChange={(e) => setIsMinor(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-teal-600"
                  />
                  حساب طالب/قاصر (تُطبق ضوابط حماية البيانات وإشراف ولي الأمر)
                </label>
              </>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStep('phone')}
                className="rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                رجوع
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-600 disabled:opacity-50"
              >
                <UserPlus className="h-4 w-4" />
                {loading ? 'جارٍ التحقق...' : isExisting ? 'تأكيد الدخول' : 'إنشاء الحساب وتوليد BARHAMTOSH ID'}
              </button>
            </div>
          </form>
          <p className="text-center text-xs text-slate-500 dark:text-slate-400">
            {flow === 'register' ? 'لديك حساب بالفعل؟' : 'ليس لديك حساب؟'}{' '}
            <button type="button" onClick={() => onSwitchFlow?.(flow === 'register' ? 'login' : 'register')} className="font-semibold text-teal-700 hover:underline dark:text-teal-300">
              {flow === 'register' ? 'تسجيل الدخول' : 'إنشاء حساب جديد'}
            </button>
          </p>
          </>
        )}

        {mode === 'admin' && (
          <form onSubmit={submitAdminClaim} className="mt-4 space-y-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
              {adminClaimed
                ? 'تم إعداد حساب مدير المنصة مسبقًا. أدخل كلمة المرور المعتمدة للدخول.'
                : 'الإعداد الأولي للمنصة: يمكنك تعيين كلمة مرور مدير المنصة الأول لمرة واحدة فقط، وتُقفل هذه الخطوة تلقائيًا بعد التفعيل.'}
            </div>
            {!adminClaimed && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  اسم مدير المنصة
                </label>
                <input
                  type="text"
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                كلمة مرور / رمز الإدارة (6 أحرف فأكثر)
              </label>
              <input
                type="password"
                dir="ltr"
                value={adminPasscode}
                onChange={(e) => setAdminPasscode(e.target.value)}
                required
                minLength={6}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-amber-600 px-4 text-sm font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {loading ? 'جارٍ التحقق...' : adminClaimed ? 'دخول لوحة الإدارة' : 'تفعيل حساب مدير المنصة'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
};
