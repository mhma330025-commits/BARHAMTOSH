import React, { useEffect, useState } from 'react';
import { QrCode, CheckCircle2, AlertTriangle, X, ShieldCheck, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';

interface VerifyResult {
  found: boolean;
  is_valid: boolean;
  verification?: {
    invoice_number: string;
    issuer_name: string;
    issuer_bt_id: string;
    issued_at: string;
    total_amount: number;
    currency: string;
    status: string;
    tax_classification: string;
    is_tax_certified: boolean;
    eta_uuid: string | null;
  };
  error?: string;
}

interface Props {
  open: boolean;
  initialToken?: string;
  onClose: () => void;
}

const STATUS_LABELS: Record<string, string> = {
  issued: 'صادرة ومستحقة',
  due: 'مستحقة السداد',
  partially_paid: 'مدفوعة جزئيًا',
  paid: 'مدفوعة بالكامل',
  overdue: 'متأخرة عن الاستحقاق',
  cancelled: 'ملغاة بإشعار رسمي',
};

export const InvoiceVerifyModal: React.FC<Props> = ({ open, initialToken = '', onClose }) => {
  const [query, setQuery] = useState(initialToken);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<VerifyResult | null>(null);

  const runVerify = async (token: string) => {
    const clean = token.trim();
    if (!clean) return;
    setLoading(true);
    try {
      const data = await apiFetch<VerifyResult>(`/api/invoices/verify/${encodeURIComponent(clean)}`);
      setResult(data);
    } catch (err: unknown) {
      setResult({
        found: false,
        is_valid: false,
        error: err instanceof Error ? err.message : 'تعذر التحقق من الفاتورة.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && initialToken) {
      setQuery(initialToken);
      runVerify(initialToken);
    }
  }, [open, initialToken]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm no-print">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-white">
            <QrCode className="h-5 w-5 text-teal-600" />
            التحقق الإلكتروني من صحة الفاتورة (QR)
          </div>
          <button
            onClick={onClose}
            aria-label="إغلاق نافذة التحقق"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runVerify(query);
          }}
          className="mt-4 flex gap-2"
        >
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="أدخل رمز QR أو رقم الفاتورة (مثال: INV-2026-0001)"
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={loading}
            className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-700 whitespace-nowrap shrink-0"
          >
            <Search className="h-3.5 w-3.5" />
            {loading ? 'جارٍ التحقق...' : 'تحقق الآن'}
          </button>
        </form>

        {result && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
            {result.found && result.verification ? (
              <div className="space-y-3 text-xs">
                <div className="flex items-center gap-2 font-bold">
                  {result.is_valid ? (
                    <>
                      <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                      <span className="text-emerald-700 dark:text-emerald-400">فاتورة إلكترونية مسجلة وصالحة</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-5 w-5 text-red-600 shrink-0" />
                      <span className="text-red-700 dark:text-red-400">فاتورة ملغاة وغير سارية</span>
                    </>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <div>
                    <div className="text-slate-500">رقم الفاتورة</div>
                    <div className="mt-0.5 font-mono font-bold text-slate-900 dark:text-white">
                      {result.verification.invoice_number}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">الجهة المُصدرة</div>
                    <div className="mt-0.5 font-semibold text-slate-900 dark:text-white">
                      {result.verification.issuer_name}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">تاريخ الإصدار</div>
                    <div className="mt-0.5 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {String(result.verification.issued_at).slice(0, 10)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">الإجمالي النهائي</div>
                    <div className="mt-0.5 font-mono font-bold text-amber-600 tabular-nums">
                      {Number(result.verification.total_amount).toLocaleString()} {result.verification.currency}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">حالة الفاتورة</div>
                    <div className="mt-0.5 font-semibold">
                      {STATUS_LABELS[result.verification.status] || result.verification.status}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">التصنيف الضريبي</div>
                    <div className="mt-0.5 font-semibold text-teal-700 dark:text-teal-400">
                      {result.verification.is_tax_certified
                        ? 'مستند ضريبي معتمد (ETA)'
                        : 'فاتورة منصة برهمتوش الداخلية'}
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2 border-t border-slate-200 pt-2.5 text-[11px] text-slate-500 dark:border-slate-800">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-teal-600 mt-0.5" />
                  <span>حماية الخصوصية: لا يعرض التحقق العام عبر رمز QR أي بيانات شخصية أو رقم هاتف للعميل.</span>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-400">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{result.error || 'لم يتم العثور على فاتورة مطابقة.'}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
