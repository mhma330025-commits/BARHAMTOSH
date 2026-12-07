import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Printer, X, CheckCircle2, CreditCard, FileWarning, Send, MessageSquare,
  QrCode, ShieldAlert, FileCheck2, Landmark
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  InvoiceCorrectionRecord,
  InvoiceItemRecord,
  InvoicePaymentRecord,
  InvoiceRecord,
  InvoiceTaxRecord,
  User,
} from '../types';

interface Props {
  invoiceId: number | null;
  user: User | null;
  onClose: () => void;
  onChanged: () => void;
  onOpenVerify: (token: string) => void;
  onOpenChatWithProvider?: (btId: string) => void;
}

const STATUS_META: Record<string, { ar: string; en: string; cls: string }> = {
  draft: { ar: 'مسودة', en: 'Draft', cls: 'text-slate-600 dark:text-slate-400' },
  issued: { ar: 'صادرة ومستحقة', en: 'Issued / Due', cls: 'text-amber-700 dark:text-amber-400' },
  due: { ar: 'مستحقة السداد', en: 'Due', cls: 'text-amber-700 dark:text-amber-400' },
  partially_paid: { ar: 'مدفوعة جزئيًا', en: 'Partially Paid', cls: 'text-sky-700 dark:text-sky-400' },
  paid: { ar: 'مدفوعة بالكامل', en: 'Paid in Full', cls: 'text-emerald-700 dark:text-emerald-400' },
  overdue: { ar: 'متأخرة عن الموعد', en: 'Overdue', cls: 'text-red-700 dark:text-red-400' },
  cancelled: { ar: 'ملغاة بإشعار رسمي', en: 'Cancelled', cls: 'text-red-700 dark:text-red-400' },
};

const METHOD_LABELS: Record<string, { ar: string; en: string }> = {
  cash: { ar: 'نقدي (كاش)', en: 'Cash' },
  bank_transfer: { ar: 'تحويل بنكي / إنستاباي', en: 'Bank Transfer / InstaPay' },
  e_wallet: { ar: 'محفظة إلكترونية', en: 'E-Wallet' },
  in_app_gateway: { ar: 'بوابة دفع إلكترونية مرخصة', en: 'Licensed Online Gateway' },
};

export const InvoicePrintModal: React.FC<Props> = ({
  invoiceId,
  user,
  onClose,
  onChanged,
  onOpenVerify,
  onOpenChatWithProvider,
}) => {
  const [loading, setLoading] = useState(false);
  const [invoice, setInvoice] = useState<InvoiceRecord | null>(null);
  const [items, setItems] = useState<InvoiceItemRecord[]>([]);
  const [payments, setPayments] = useState<InvoicePaymentRecord[]>([]);
  const [corrections, setCorrections] = useState<InvoiceCorrectionRecord[]>([]);
  const [taxRecord, setTaxRecord] = useState<InvoiceTaxRecord | null>(null);
  const [termsText, setTermsText] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [invLang, setInvLang] = useState<'ar' | 'en'>('ar');
  const [notice, setNotice] = useState<string | null>(null);

  // Action forms
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'bank_transfer' | 'e_wallet' | 'in_app_gateway'>('cash');
  const [payNote, setPayNote] = useState('');

  const [corrType, setCorrType] = useState<'credit_note' | 'debit_note' | 'cancellation'>('credit_note');
  const [corrReason, setCorrReason] = useState('');
  const [corrDelta, setCorrDelta] = useState('');
  const [showCorrForm, setShowCorrForm] = useState(false);

  const [disputeSummary, setDisputeSummary] = useState('');
  const [showDisputeForm, setShowDisputeForm] = useState(false);

  const loadDetail = async (id: number) => {
    setLoading(true);
    try {
      const data = await apiFetch<{
        invoice: InvoiceRecord;
        items: InvoiceItemRecord[];
        payments: InvoicePaymentRecord[];
        corrections: InvoiceCorrectionRecord[];
        taxRecord: InvoiceTaxRecord | null;
        termsText: string;
      }>(`/api/invoices/${id}`);
      setInvoice(data.invoice);
      setItems(data.items || []);
      setPayments(data.payments || []);
      setCorrections(data.corrections || []);
      setTaxRecord(data.taxRecord || null);
      setTermsText(data.termsText || '');
      setPayAmount(String(data.invoice.remaining_amount > 0 ? data.invoice.remaining_amount : ''));

      const verifyUrl = `${window.location.origin}/?verify_qr=${encodeURIComponent(data.invoice.qr_token)}`;
      const qr = await QRCode.toDataURL(verifyUrl, { width: 180, margin: 1 });
      setQrDataUrl(qr);
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'تعذر تحميل الفاتورة.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (invoiceId) {
      setNotice(null);
      setShowCorrForm(false);
      setShowDisputeForm(false);
      loadDetail(invoiceId);
    }
  }, [invoiceId]);

  if (!invoiceId) return null;

  const isProvider = Boolean(user && invoice && (user.id === invoice.provider_user_id || user.role === 'admin'));
  const isCustomer = Boolean(
    user &&
      invoice &&
      (user.id === invoice.customer_user_id ||
        (invoice.customer_barhamtosh_id && invoice.customer_barhamtosh_id.toUpperCase() === user.barhamtosh_id.toUpperCase()))
  );
  const st = STATUS_META[invoice?.status || 'issued'] || STATUS_META.issued;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/70 p-2 sm:p-6 backdrop-blur-sm">
      <div className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Top Action Bar (hidden when printing) */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800 no-print">
          <div className="flex items-center gap-2">
            <span className="font-display text-sm font-bold">معاينة الفاتورة الإلكترونية</span>
            {invoice && (
              <span className="font-mono text-xs text-amber-600 dark:text-amber-400">{invoice.invoice_number}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setInvLang(invLang === 'ar' ? 'en' : 'ar')}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              {invLang === 'ar' ? 'English View' : 'عرض عربي'}
            </button>
            {invoice && invoice.status !== 'draft' && (
              <button
                onClick={() => onOpenVerify(invoice.qr_token)}
                className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-slate-100 dark:border-slate-700 dark:text-teal-400 whitespace-nowrap"
              >
                <QrCode className="h-3.5 w-3.5" />
                فحص QR
              </button>
            )}
            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-700 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              طباعة / تنزيل PDF
            </button>
            <button
              onClick={onClose}
              aria-label="إغلاق"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {notice && (
          <div className="mx-5 mt-3 flex items-center gap-2 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200 no-print">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {loading || !invoice ? (
          <div className="p-10 text-center text-xs text-slate-500">جارٍ تحميل بيانات الفاتورة...</div>
        ) : (
          <div className="p-5 sm:p-8">
            {/* Printable Sheet */}
            <div dir={invLang === 'ar' ? 'rtl' : 'ltr'} className="print-only-sheet space-y-6">
              {/* Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-5 dark:border-slate-700">
                <div className="flex items-center gap-3">
                  <img
                    src="/src/assets/images/barhamtosh_emblem_icon_1796603194628.jpg"
                    alt="BARHAMTOSH"
                    referrerPolicy="no-referrer"
                    className="h-14 w-14 rounded-xl object-cover border border-amber-500/40"
                  />
                  <div>
                    <div className="font-display text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                      {invLang === 'ar' ? 'فاتورة إلكترونية — برهمتوش' : 'ELECTRONIC INVOICE — BARHAMTOSH'}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {invLang === 'ar'
                        ? 'منظومة برهمتوش الرقمية · قرية برهمتوش · السنبلاوين · الدقهلية'
                        : 'Barhamtosh Digital Ecosystem · El-Sinbillawin · Dakahlia, Egypt'}
                    </div>
                  </div>
                </div>

                <div className="text-end">
                  <div className="font-mono text-lg font-extrabold text-slate-900 dark:text-white">
                    {invoice.invoice_number}
                  </div>
                  <div className={`mt-1 text-xs font-bold ${st.cls}`}>
                    {invLang === 'ar' ? st.ar : st.en}
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                    {invLang === 'ar' ? 'تاريخ الإصدار:' : 'Issued:'}{' '}
                    {(invoice.issued_at || invoice.created_at).slice(0, 16).replace('T', ' ')}
                  </div>
                  {invoice.due_date && (
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {invLang === 'ar' ? 'تاريخ الاستحقاق:' : 'Due Date:'} {invoice.due_date}
                    </div>
                  )}
                </div>
              </div>

              {/* Explicit Tax Classification Notice (Compliance Rule §12.5 & §15) */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950">
                <div className="flex items-center gap-2">
                  {invoice.tax_classification === 'eta_certified' ? (
                    <FileCheck2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  ) : (
                    <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
                  )}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {invoice.tax_classification === 'eta_certified'
                      ? invLang === 'ar'
                        ? 'مستند ضريبي معتمد إلكترونيًا من مصلحة الضرائب المصرية (ETA)'
                        : 'Officially Certified ETA Tax Document'
                      : invLang === 'ar'
                      ? 'فاتورة منصة برهمتوش الداخلية الموثقة — ليست مستندًا ضريبيًا معتمدًا من مصلحة الضرائب حتى الآن'
                      : 'Internal BARHAMTOSH Platform Invoice — Not Yet ETA Tax-Certified'}
                  </span>
                </div>
                {taxRecord?.eta_uuid && (
                  <span className="font-mono text-[11px] text-slate-500">ETA UUID: {taxRecord.eta_uuid}</span>
                )}
              </div>

              {/* Provider & Customer Info */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-4 text-xs dark:border-slate-800">
                  <div className="font-bold text-teal-700 dark:text-teal-400">
                    {invLang === 'ar' ? 'بيانات مقدم الخدمة (المُصدر)' : 'Service Provider (Issuer)'}
                  </div>
                  <div className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">
                    {invoice.provider_display_name}
                  </div>
                  <div className="mt-1 space-y-0.5 text-slate-600 dark:text-slate-300">
                    <div>
                      BARHAMTOSH ID: <span className="font-mono font-semibold">{invoice.provider_barhamtosh_id}</span>
                    </div>
                    <div>{invLang === 'ar' ? 'العنوان:' : 'Address:'} {invoice.provider_address}</div>
                    {invoice.provider_phone && (
                      <div>{invLang === 'ar' ? 'الهاتف:' : 'Phone:'} <span className="font-mono">{invoice.provider_phone}</span></div>
                    )}
                    {invoice.provider_tax_reg_number && (
                      <div>
                        {invLang === 'ar' ? 'الرقم الضريبي:' : 'Tax Reg. No:'}{' '}
                        <span className="font-mono font-semibold">{invoice.provider_tax_reg_number}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 p-4 text-xs dark:border-slate-800">
                  <div className="font-bold text-amber-700 dark:text-amber-400">
                    {invLang === 'ar' ? 'بيانات العميل (المستلم)' : 'Customer (Recipient)'}
                  </div>
                  <div className="mt-1.5 text-sm font-bold text-slate-900 dark:text-white">
                    {invoice.customer_name}
                  </div>
                  <div className="mt-1 space-y-0.5 text-slate-600 dark:text-slate-300">
                    {invoice.customer_barhamtosh_id && (
                      <div>
                        BARHAMTOSH ID: <span className="font-mono font-semibold">{invoice.customer_barhamtosh_id}</span>
                      </div>
                    )}
                    {invoice.customer_phone && (
                      <div>{invLang === 'ar' ? 'الهاتف:' : 'Phone:'} <span className="font-mono">{invoice.customer_phone}</span></div>
                    )}
                    {invoice.customer_address && (
                      <div>{invLang === 'ar' ? 'العنوان:' : 'Address:'} {invoice.customer_address}</div>
                    )}
                    <div>{invLang === 'ar' ? 'تصنيف الخدمة:' : 'Category:'} {invoice.service_category}</div>
                  </div>
                </div>
              </div>

              {/* Line Items Table */}
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <tr>
                      <th className="px-3 py-2.5 text-start">#</th>
                      <th className="px-3 py-2.5 text-start">{invLang === 'ar' ? 'الخدمة / البند' : 'Service / Item'}</th>
                      <th className="px-3 py-2.5 text-start">{invLang === 'ar' ? 'مدة التنفيذ' : 'Duration'}</th>
                      <th className="px-3 py-2.5 text-end">{invLang === 'ar' ? 'الكمية' : 'Qty'}</th>
                      <th className="px-3 py-2.5 text-end">{invLang === 'ar' ? 'سعر الوحدة' : 'Unit Price'}</th>
                      <th className="px-3 py-2.5 text-end">{invLang === 'ar' ? 'الإجمالي' : 'Total'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {items.map((it, idx) => (
                      <tr key={it.id}>
                        <td className="px-3 py-2.5 font-mono text-slate-500 tabular-nums">{idx + 1}</td>
                        <td className="px-3 py-2.5">
                          <div className="font-bold text-slate-900 dark:text-white">{it.service_name}</div>
                          {it.description && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">{it.description}</div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">
                          {it.execution_duration || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-end font-mono tabular-nums">{it.quantity}</td>
                        <td className="px-3 py-2.5 text-end font-mono tabular-nums">
                          {Number(it.unit_price).toLocaleString()} {invoice.currency}
                        </td>
                        <td className="px-3 py-2.5 text-end font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                          {Number(it.line_total).toLocaleString()} {invoice.currency}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Financial Summary + QR Verification */}
              <div className="grid gap-6 sm:grid-cols-12 items-start">
                <div className="flex items-center gap-4 rounded-xl border border-slate-200 p-4 sm:col-span-6 dark:border-slate-800">
                  {qrDataUrl && (
                    <img
                      src={qrDataUrl}
                      alt="Invoice QR Code"
                      className="h-28 w-28 rounded-lg border border-slate-200 bg-white p-1 shrink-0"
                    />
                  )}
                  <div className="text-xs space-y-1">
                    <div className="font-bold text-slate-900 dark:text-white">
                      {invLang === 'ar' ? 'التحقق الرقمي السريع عبر QR' : 'Instant QR Verification'}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400">
                      {invLang === 'ar'
                        ? 'امسح الرمز للتحقق من رقم الفاتورة والمُصدر والقيمة والحالة دون كشف بيانات العميل الخاصة.'
                        : 'Scan to verify invoice number, issuer, amount, and status without exposing private customer data.'}
                    </div>
                    <div className="font-mono text-[11px] text-teal-700 dark:text-teal-400 break-all">
                      Token: {invoice.qr_token}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 p-4 text-xs space-y-2 sm:col-span-6 dark:border-slate-800">
                  <div className="flex justify-between">
                    <span className="text-slate-500">{invLang === 'ar' ? 'إجمالي الخدمات' : 'Subtotal'}</span>
                    <span className="font-mono font-semibold tabular-nums">
                      {Number(invoice.subtotal).toLocaleString()} {invoice.currency}
                    </span>
                  </div>
                  {invoice.discount_amount > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>{invLang === 'ar' ? 'الخصم' : 'Discount'}</span>
                      <span className="font-mono tabular-nums">
                        - {Number(invoice.discount_amount).toLocaleString()} {invoice.currency}
                      </span>
                    </div>
                  )}
                  {invoice.additional_fees > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">{invLang === 'ar' ? 'رسوم إضافية' : 'Additional Fees'}</span>
                      <span className="font-mono tabular-nums">
                        + {Number(invoice.additional_fees).toLocaleString()} {invoice.currency}
                      </span>
                    </div>
                  )}
                  {invoice.tax_amount > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">
                        {invLang === 'ar' ? `الضريبة (${invoice.tax_rate}%)` : `Tax (${invoice.tax_rate}%)`}
                      </span>
                      <span className="font-mono tabular-nums">
                        + {Number(invoice.tax_amount).toLocaleString()} {invoice.currency}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-extrabold text-slate-900 dark:border-slate-800 dark:text-white">
                    <span>{invLang === 'ar' ? 'الإجمالي النهائي' : 'Grand Total'}</span>
                    <span className="font-mono text-amber-600 tabular-nums">
                      {Number(invoice.total_amount).toLocaleString()} {invoice.currency}
                    </span>
                  </div>
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>{invLang === 'ar' ? 'المبلغ المدفوع' : 'Amount Paid'}</span>
                    <span className="font-mono font-bold tabular-nums">
                      {Number(invoice.paid_amount).toLocaleString()} {invoice.currency}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-900 dark:text-white">
                    <span>{invLang === 'ar' ? 'المبلغ المتبقي' : 'Remaining Balance'}</span>
                    <span className="font-mono tabular-nums">
                      {Number(invoice.remaining_amount).toLocaleString()} {invoice.currency}
                    </span>
                  </div>
                </div>
              </div>

              {/* Payment Receipts & Corrections */}
              {(payments.length > 0 || corrections.length > 0) && (
                <div className="grid gap-4 sm:grid-cols-2 text-xs">
                  {payments.length > 0 && (
                    <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {invLang === 'ar' ? 'سجل المدفوعات وإيصالات التحصيل' : 'Payment Receipts'}
                      </div>
                      <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                        {payments.map((p) => (
                          <div key={p.id} className="flex items-center justify-between py-2">
                            <div>
                              <div className="font-mono font-bold text-teal-700 dark:text-teal-400">{p.receipt_number}</div>
                              <div className="text-[11px] text-slate-500">
                                {METHOD_LABELS[p.payment_method]?.[invLang] || p.payment_method} · {p.paid_at.slice(0, 10)}
                              </div>
                              {p.reference_note && <div className="text-[11px] text-slate-500">{p.reference_note}</div>}
                            </div>
                            <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {Number(p.amount).toLocaleString()} {invoice.currency}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {corrections.length > 0 && (
                    <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                      <div className="font-bold text-red-700 dark:text-red-400">
                        {invLang === 'ar' ? 'إشعارات التصحيح والإلغاء الموثقة' : 'Documented Corrections / Notes'}
                      </div>
                      <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                        {corrections.map((c) => (
                          <div key={c.id} className="py-2">
                            <div className="flex justify-between font-mono font-bold">
                              <span>{c.correction_code}</span>
                              <span>{c.correction_type}</span>
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300">{c.reason}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {(invoice.notes || termsText) && (
                <div className="border-t border-slate-200 pt-3 text-[11px] text-slate-500 dark:border-slate-800">
                  {invoice.notes && <div>ملاحظات الفاتورة: {invoice.notes}</div>}
                  {termsText && <div className="mt-1">الشروط: {termsText}</div>}
                </div>
              )}
            </div>

            {/* Interactive Actions Below Print Sheet (Hidden on Print) */}
            <div className="mt-6 space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800 no-print">
              <div className="flex flex-wrap gap-2">
                {isProvider && invoice.status === 'draft' && (
                  <button
                    onClick={async () => {
                      const res = await apiFetch<{ invoice: InvoiceRecord }>(`/api/invoices/${invoice.id}/issue`, { method: 'POST' });
                      setNotice(`تم إصدار الفاتورة برقم متسلسل ${res.invoice.invoice_number} وإشعار العميل.`);
                      await loadDetail(invoice.id);
                      onChanged();
                    }}
                    className="flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-600"
                  >
                    <Send className="h-3.5 w-3.5" /> إصدار المسودة رسميًا الآن
                  </button>
                )}

                {isProvider && invoice.status !== 'draft' && invoice.status !== 'cancelled' && (
                  <>
                    <button
                      onClick={() => setShowCorrForm(!showCorrForm)}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
                    >
                      <FileWarning className="h-3.5 w-3.5 text-amber-600" />
                      إصدار إشعار تصحيح / إلغاء
                    </button>
                    <button
                      onClick={async () => {
                        const res = await apiFetch<{ message: string }>(`/api/invoices/${invoice.id}/eta-prepare`, {
                          method: 'POST',
                        });
                        setNotice(res.message);
                        await loadDetail(invoice.id);
                      }}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
                    >
                      <Landmark className="h-3.5 w-3.5 text-teal-600" />
                      تجهيز حزمة الضرائب المصرية (ETA)
                    </button>
                  </>
                )}

                {isCustomer && invoice.status !== 'draft' && (
                  <>
                    {onOpenChatWithProvider && (
                      <button
                        onClick={() => onOpenChatWithProvider(invoice.provider_barhamtosh_id)}
                        className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200"
                      >
                        <MessageSquare className="h-3.5 w-3.5 text-teal-600" />
                        مراسلة مقدم الخدمة
                      </button>
                    )}
                    <button
                      onClick={() => setShowDisputeForm(!showDisputeForm)}
                      className="flex items-center gap-1.5 rounded-lg border border-amber-300 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300"
                    >
                      <FileWarning className="h-3.5 w-3.5" />
                      الاعتراض / فتح شكوى على الفاتورة
                    </button>
                  </>
                )}
              </div>

              {/* Record Payment Panel for Provider */}
              {isProvider && invoice.status !== 'draft' && invoice.status !== 'cancelled' && invoice.remaining_amount > 0 && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      const res = await apiFetch<{ receipt_number: string }>(`/api/invoices/${invoice.id}/payments`, {
                        method: 'POST',
                        body: JSON.stringify({
                          amount: Number(payAmount),
                          payment_method: payMethod,
                          reference_note: payNote,
                        }),
                      });
                      setNotice(`تم تسجيل الدفعة وإصدار إيصال رقم ${res.receipt_number}`);
                      setPayNote('');
                      await loadDetail(invoice.id);
                      onChanged();
                    } catch (err: unknown) {
                      setNotice(err instanceof Error ? err.message : 'تعذر تسجيل الدفعة');
                    }
                  }}
                  className="grid gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-950"
                >
                  <div className="sm:col-span-4 flex items-center gap-2 text-xs font-bold">
                    <CreditCard className="h-4 w-4 text-teal-600" />
                    تسجيل دفعة مالية جديدة (كلي أو جزئي — المتبقي {Number(invoice.remaining_amount).toLocaleString()} ج.م)
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={invoice.remaining_amount}
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    placeholder="قيمة الدفعة (ج.م)"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono tabular-nums dark:border-slate-700 dark:bg-slate-900"
                  />
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="cash">نقدي (كاش)</option>
                    <option value="bank_transfer">تحويل بنكي / إنستاباي</option>
                    <option value="e_wallet">محفظة إلكترونية</option>
                    <option value="in_app_gateway">بوابة دفع إلكترونية مرخصة</option>
                  </select>
                  <input
                    type="text"
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    placeholder="مرجع الإيصال أو ملاحظة الدفع"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-700">
                    تسجيل التحصيل
                  </button>
                </form>
              )}

              {/* Documented Correction / Cancellation Form */}
              {showCorrForm && isProvider && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      const res = await apiFetch<{ correction_code: string }>(`/api/invoices/${invoice.id}/corrections`, {
                        method: 'POST',
                        body: JSON.stringify({
                          correction_type: corrType,
                          reason: corrReason,
                          amount_delta: corrType === 'cancellation' ? 0 : Number(corrDelta || 0),
                        }),
                      });
                      setNotice(`تم تسجيل الإشعار الموثق برقم ${res.correction_code}`);
                      setCorrReason('');
                      setCorrDelta('');
                      setShowCorrForm(false);
                      await loadDetail(invoice.id);
                      onChanged();
                    } catch (err: unknown) {
                      setNotice(err instanceof Error ? err.message : 'تعذر تسجيل التصحيح');
                    }
                  }}
                  className="grid gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-4 sm:grid-cols-4 dark:border-amber-900 dark:bg-amber-950/30"
                >
                  <select
                    value={corrType}
                    onChange={(e) => setCorrType(e.target.value as typeof corrType)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="credit_note">إشعار دائن (تخفيض مستحقات)</option>
                    <option value="debit_note">إشعار مدين (إضافة مستحقات)</option>
                    <option value="cancellation">إلغاء الفاتورة رسميًا بالسبب</option>
                  </select>
                  {corrType !== 'cancellation' && (
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={corrDelta}
                      onChange={(e) => setCorrDelta(e.target.value)}
                      placeholder="قيمة التعديل (ج.م)"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono tabular-nums dark:border-slate-700 dark:bg-slate-900"
                    />
                  )}
                  <input
                    type="text"
                    required
                    value={corrReason}
                    onChange={(e) => setCorrReason(e.target.value)}
                    placeholder="سبب التصحيح أو الإلغاء (إلزامي للتدقيق)"
                    className={`rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900 ${
                      corrType === 'cancellation' ? 'sm:col-span-2' : ''
                    }`}
                  />
                  <button type="submit" className="rounded-lg bg-amber-700 px-4 py-2 text-xs font-semibold text-white">
                    تثبيت الإشعار الموثق
                  </button>
                </form>
              )}

              {/* Customer Dispute Form */}
              {showDisputeForm && isCustomer && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      const res = await apiFetch<{ dispute_code: string }>(`/api/invoices/${invoice.id}/dispute`, {
                        method: 'POST',
                        body: JSON.stringify({ summary: disputeSummary }),
                      });
                      setNotice(`تم تسجيل اعتراضك على الفاتورة برقم متابعة ${res.dispute_code}`);
                      setDisputeSummary('');
                      setShowDisputeForm(false);
                    } catch (err: unknown) {
                      setNotice(err instanceof Error ? err.message : 'تعذر تسجيل الاعتراض');
                    }
                  }}
                  className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/30"
                >
                  <input
                    type="text"
                    required
                    value={disputeSummary}
                    onChange={(e) => setDisputeSummary(e.target.value)}
                    placeholder="اشرح سبب اعتراضك على بنود أو قيمة الفاتورة..."
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button type="submit" className="rounded-lg bg-amber-700 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap">
                    إرسال الاعتراض
                  </button>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
