import React, { useState } from 'react';
import { ShieldCheck, Phone, KeyRound, UserPlus, X, MessageCircle, UserRound, LockKeyhole } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import { ActivityProfile, Lang, User } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  adminClaimed: boolean;
  onAuthenticated: (user: User, profiles: ActivityProfile[]) => void;
}

type AuthMode = 'login' | 'register' | 'upgrade' | 'admin';
type AuthStep = 'form' | 'verify';

export const AuthModalV2: React.FC<Props> = ({ open, onClose, lang, adminClaimed, onAuthenticated }) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [step, setStep] = useState<AuthStep>('form');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | ''>('');
  const [code, setCode] = useState('');
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminName, setAdminName] = useState('مدير منصة برهمتوش');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const finishAuth = (result: { token: string; user: User; profiles: ActivityProfile[] }) => {
    setAuthToken(result.token);
    onAuthenticated(result.user, result.profiles || []);
    onClose();
  };

  const submitLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const result = await apiFetch<{ token: string; user: User; profiles: ActivityProfile[] }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ phone, password }),
      });
      finishAuth(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر تسجيل الدخول';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const requestVerification = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/upgrade/request';
      const body = mode === 'register'
        ? { phone, password, name, username, email, age: Number(age), gender }
        : { phone };
      const result = await apiFetch<{ previewOtp?: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setPreviewOtp(result.previewOtp || null);
      if (result.previewOtp) setCode(result.previewOtp);
      setStep('verify');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إرسال رمز واتساب');
    } finally {
      setLoading(false);
    }
  };

  const verifyAndActivate = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const endpoint = mode === 'register' ? '/api/auth/verify-registration' : '/api/auth/upgrade/verify';
      const body = mode === 'register'
        ? { phone, code }
        : { phone, code, password, age: Number(age), gender };
      const result = await apiFetch<{ token: string; user: User; profiles: ActivityProfile[] }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      finishAuth(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فشل التحقق من رمز واتساب');
    } finally {
      setLoading(false);
    }
  };

  const submitAdmin = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const result = await apiFetch<{ token: string; user: User; profiles: ActivityProfile[] }>('/api/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify({ passcode: adminPasscode, name: adminName, phone }),
      });
      finishAuth(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'فشل التحقق من صلاحية الإدارة');
    } finally {
      setLoading(false);
    }
  };

  const changeMode = (next: AuthMode) => {
    setMode(next);
    setStep('form');
    setError(null);
    setCode('');
    setPreviewOtp(null);
  };

  const ar = lang === 'ar';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {ar ? 'الحساب الموحد — برهمتوش' : 'BARHAMTOSH Unified Account'}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {ar ? 'رقم الهاتف وكلمة المرور لجميع خدمات المنصة' : 'One phone account for all platform services'}
            </p>
          </div>
          <button onClick={onClose} aria-label="إغلاق" className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {([
            ['login', ar ? 'تسجيل الدخول' : 'Sign in'],
            ['register', ar ? 'حساب جديد' : 'Create account'],
            ['upgrade', ar ? 'تحديث حساب قديم' : 'Upgrade old account'],
            ['admin', adminClaimed ? (ar ? 'المدير' : 'Admin') : (ar ? 'تفعيل المدير' : 'Admin setup')],
          ] as Array<[AuthMode, string]>).map(([value, label]) => (
            <button key={value} type="button" onClick={() => changeMode(value)}
              className={`rounded-lg px-2 py-2 text-xs font-semibold transition ${mode === value ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white' : 'text-slate-500'}`}>
              {label}
            </button>
          ))}
        </div>

        {error && <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">{error}</div>}

        {mode === 'login' && (
          <form onSubmit={submitLogin} className="mt-5 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">{ar ? 'رقم الهاتف المحمول' : 'Mobile number'}</label>
              <div className="relative">
                <Phone className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                <input type="tel" dir="ltr" value={phone} onChange={e => setPhone(e.target.value)} required placeholder="015xxxxxxxx"
                  className="w-full rounded-lg border border-slate-300 bg-white py-3 pr-10 pl-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">{ar ? 'كلمة المرور السرية' : 'Password'}</label>
              <div className="relative">
                <LockKeyhole className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={8}
                  className="w-full rounded-lg border border-slate-300 bg-white py-3 pr-10 pl-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
              </div>
            </div>
            <button disabled={loading} className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-bold text-white hover:bg-teal-600 disabled:opacity-50">
              <KeyRound className="h-4 w-4" />{loading ? (ar ? 'جارٍ الدخول...' : 'Signing in...') : (ar ? 'دخول إلى برهمتوش' : 'Sign in')}
            </button>
            <p className="text-center text-[11px] text-slate-500">{ar ? 'التحقق عبر واتساب مطلوب عند إنشاء الحساب أو تحديثه، وليس في كل عملية دخول.' : 'WhatsApp verification is required at registration or account upgrade.'}</p>
          </form>
        )}

        {(mode === 'register' || mode === 'upgrade') && step === 'form' && (
          <form onSubmit={requestVerification} className="mt-5 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">{ar ? 'رقم الهاتف المحمول' : 'Mobile number'}</label>
              <input type="tel" dir="ltr" value={phone} onChange={e => setPhone(e.target.value)} required placeholder="015xxxxxxxx"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
            </div>
            {mode === 'register' && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold">{ar ? 'الاسم الكامل' : 'Full name'}</label>
                  <input value={name} onChange={e => setName(e.target.value)} required minLength={2}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">{ar ? 'السن' : 'Age'}</label>
                    <input type="number" min="1" max="120" step="1" value={age} onChange={e => setAge(e.target.value)} required
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">{ar ? 'النوع' : 'Gender'}</label>
                    <select value={gender} onChange={e => setGender(e.target.value as 'male' | 'female' | '')} required
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm dark:border-slate-700 dark:bg-slate-950">
                      <option value="">{ar ? 'اختر النوع' : 'Select'}</option>
                      <option value="male">{ar ? 'ذكر' : 'Male'}</option>
                      <option value="female">{ar ? 'أنثى' : 'Female'}</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">{ar ? 'اسم المستخدم (اختياري)' : 'Username (optional)'}</label>
                    <input dir="ltr" value={username} onChange={e => setUsername(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">{ar ? 'البريد (اختياري)' : 'Email (optional)'}</label>
                    <input type="email" dir="ltr" value={email} onChange={e => setEmail(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
                  </div>
                </div>
              </>
            )}
            {mode === 'upgrade' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">{ar ? 'السن' : 'Age'}</label>
                  <input type="number" min="1" max="120" step="1" value={age} onChange={e => setAge(e.target.value)} required
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">{ar ? 'النوع' : 'Gender'}</label>
                  <select value={gender} onChange={e => setGender(e.target.value as 'male' | 'female' | '')} required
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm dark:border-slate-700 dark:bg-slate-950">
                    <option value="">{ar ? 'اختر النوع' : 'Select'}</option>
                    <option value="male">{ar ? 'ذكر' : 'Male'}</option>
                    <option value="female">{ar ? 'أنثى' : 'Female'}</option>
                  </select>
                </div>
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-semibold">{ar ? 'كلمة المرور السرية (8 أحرف على الأقل)' : 'Password (8+ characters)'}</label>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)} required minLength={8}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
            </div>
            <button disabled={loading} className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-bold text-white hover:bg-teal-600 disabled:opacity-50">
              <MessageCircle className="h-4 w-4" />{loading ? (ar ? 'جارٍ الإرسال...' : 'Sending...') : (ar ? 'إرسال رمز واتساب' : 'Send WhatsApp code')}
            </button>
          </form>
        )}

        {(mode === 'register' || mode === 'upgrade') && step === 'verify' && (
          <form onSubmit={verifyAndActivate} className="mt-5 space-y-4">
            <div className="rounded-lg border border-green-200 bg-green-50 px-3 py-3 text-xs text-green-800 dark:border-green-900 dark:bg-green-950/30 dark:text-green-200">
              {ar ? `أدخل رمز التحقق المرسل إلى واتساب رقم ${phone}` : `Enter the WhatsApp verification code sent to ${phone}`}
            </div>
            {previewOtp && <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">{ar ? 'رمز اختبار آلي فقط:' : 'Automated test code only:'} <strong className="font-mono">{previewOtp}</strong></div>}
            <input type="text" inputMode="numeric" dir="ltr" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\\D/g, '').slice(0, 6))} required
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-4 text-center font-mono text-xl tracking-[0.5em] dark:border-slate-700 dark:bg-slate-950" />
            <div className="flex gap-2">
              <button type="button" onClick={() => setStep('form')} className="rounded-lg border border-slate-300 px-4 py-3 text-xs font-semibold dark:border-slate-700">{ar ? 'رجوع' : 'Back'}</button>
              <button disabled={loading || code.length !== 6} className="flex-1 rounded-lg bg-teal-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">
                {loading ? (ar ? 'جارٍ التحقق...' : 'Verifying...') : (ar ? 'تأكيد وتفعيل الحساب' : 'Verify and activate')}
              </button>
            </div>
          </form>
        )}

        {mode === 'admin' && (
          <form onSubmit={submitAdmin} className="mt-5 space-y-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
              {adminClaimed ? (ar ? 'أدخل رمز الإدارة المعتمد.' : 'Enter the configured admin passcode.') : (ar ? 'تفعيل حساب مدير المنصة لأول مرة.' : 'Initial platform administrator setup.')}
            </div>
            {!adminClaimed && <input value={adminName} onChange={e => setAdminName(e.target.value)} required className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm dark:border-slate-700 dark:bg-slate-950" />}
            <input type="tel" dir="ltr" value={phone} onChange={e => setPhone(e.target.value)} placeholder="015xxxxxxxx" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
            <input type="password" value={adminPasscode} onChange={e => setAdminPasscode(e.target.value)} required minLength={6} placeholder={ar ? 'رمز الإدارة' : 'Admin passcode'}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm dark:border-slate-700 dark:bg-slate-950" />
            <button disabled={loading} className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-amber-600 px-4 text-sm font-bold text-white disabled:opacity-50">
              <ShieldCheck className="h-4 w-4" />{loading ? (ar ? 'جارٍ التحقق...' : 'Checking...') : (ar ? 'دخول الإدارة' : 'Admin sign in')}
            </button>
          </form>
        )}

        <div className="mt-4 text-center text-[10px] text-slate-400">
          <UserRound className="mr-1 inline h-3 w-3" />
          {ar ? 'حساب واحد لجميع خدمات برهمتوش' : 'One account for all BARHAMTOSH services'}
        </div>
      </div>
    </div>
  );
};
