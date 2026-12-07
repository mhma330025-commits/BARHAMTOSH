import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FileText, PlusCircle, Download, CheckCircle2, QrCode, Settings,
  BarChart3, Trash2, Eye, Search, Shield, ReceiptText
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { ActivityProfile, InvoiceRecord, NavTabId, User } from '../types';
import { InvoicePrintModal } from '../components/InvoicePrintModal';
import { InvoiceVerifyModal } from '../components/InvoiceVerifyModal';

interface Props {
  user: User | null;
  profiles: ActivityProfile[];
  initialPortal?: 'provider' | 'customer';
  initialVerifyToken?: string;
  onOpenAuth: () => void;
  onNavigate?: (tab: NavTabId) => void;
}

interface DraftLineItem {
  item_type: 'service' | 'manual';
  service_name: string;
  description: string;
  quantity: number;
  unit_price: number;
  execution_duration: string;
}

interface ProviderAnalytics {
  totalInvoiced: number;
  totalCollected: number;
  totalRemaining: number;
  invoiceCount: number;
  averageValue: number;
  overdueCount: number;
  cancelledCount: number;
  draftCount: number;
  monthlyRevenue: Array<{ month: string; invoiced: number; collected: number; count: number }>;
  serviceCategories: string[];
}

const STATUS_AR: Record<string, { label: string; cls: string }> = {
  draft: { label: 'مسودة', cls: 'text-slate-600 dark:text-slate-400' },
  issued: { label: 'مستحقة', cls: 'text-amber-700 dark:text-amber-400' },
  due: { label: 'مستحقة', cls: 'text-amber-700 dark:text-amber-400' },
  partially_paid: { label: 'مدفوعة جزئيًا', cls: 'text-sky-700 dark:text-sky-400' },
  paid: { label: 'مدفوعة', cls: 'text-emerald-700 dark:text-emerald-400' },
  overdue: { label: 'متأخرة', cls: 'text-red-700 dark:text-red-400' },
  cancelled: { label: 'ملغاة', cls: 'text-red-700 dark:text-red-400' },
};

export const InvoicingModule: React.FC<Props> = ({
  user,
  profiles,
  initialPortal,
  initialVerifyToken = '',
  onOpenAuth,
  onNavigate,
}) => {
  const defaultPortal = initialPortal || (profiles.length > 0 ? 'provider' : 'customer');
  const [portal, setPortal] = useState<'provider' | 'customer'>(defaultPortal);
  const [providerTab, setProviderTab] = useState<'list' | 'create' | 'reports' | 'settings'>('list');

  // Data state
  const [providerInvoices, setProviderInvoices] = useState<InvoiceRecord[]>([]);
  const [analytics, setAnalytics] = useState<ProviderAnalytics | null>(null);
  const [customerInvoices, setCustomerInvoices] = useState<InvoiceRecord[]>([]);
  const [custSummary, setCustSummary] = useState<{ totalDue: number; totalPaid: number; count: number }>({
    totalDue: 0,
    totalPaid: 0,
    count: 0,
  });
  const [unreadCount, setUnreadCount] = useState(0);

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [serviceFilter, setServiceFilter] = useState('all');

  // Settings & Context
  const [myProfiles, setMyProfiles] = useState<ActivityProfile[]>([]);
  const [recentBookings, setRecentBookings] = useState<Array<Record<string, unknown>>>([]);
  const [recentOrders, setRecentOrders] = useState<Array<Record<string, unknown>>>([]);
  const [taxRegNo, setTaxRegNo] = useState('');
  const [taxEnabled, setTaxEnabled] = useState(false);
  const [taxRate, setTaxRate] = useState(14);
  const [paymentMethods, setPaymentMethods] = useState<string[]>(['cash', 'bank_transfer', 'e_wallet']);
  const [termsText, setTermsText] = useState('');
  const [templateTheme, setTemplateTheme] = useState('royal_navy_gold');

  // Create Invoice Form
  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const [custLookupInput, setCustLookupInput] = useState('');
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custBtId, setCustBtId] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [serviceCategory, setServiceCategory] = useState('خدمة مهنية');
  const [linkedBookingId, setLinkedBookingId] = useState<string>('');
  const [linkedOrderId, setLinkedOrderId] = useState<string>('');
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10));
  const [discountAmount, setDiscountAmount] = useState('0');
  const [additionalFees, setAdditionalFees] = useState('0');
  const [applyTax, setApplyTax] = useState(false);
  const [notes, setNotes] = useState('');
  const [collectNow, setCollectNow] = useState(false);
  const [initPayAmount, setInitPayAmount] = useState('');
  const [initPayMethod, setInitPayMethod] = useState<'cash' | 'bank_transfer' | 'e_wallet'>('cash');
  const [items, setItems] = useState<DraftLineItem[]>([
    { item_type: 'service', service_name: '', description: '', quantity: 1, unit_price: 0, execution_duration: '' },
  ]);

  // Modals & notices
  const [openInvoiceId, setOpenInvoiceId] = useState<number | null>(null);
  const [verifyModalOpen, setVerifyModalOpen] = useState(Boolean(initialVerifyToken));
  const [verifyTokenInit, setVerifyTokenInit] = useState(initialVerifyToken);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (initialVerifyToken) {
      setVerifyTokenInit(initialVerifyToken);
      setVerifyModalOpen(true);
    }
  }, [initialVerifyToken]);

  const loadContextAndData = useCallback(async () => {
    if (!user) return;
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);
      if (customerSearch.trim()) params.set('customer', customerSearch.trim());
      if (serviceFilter !== 'all') params.set('serviceType', serviceFilter);

      const [provRes, custRes, setRes] = await Promise.all([
        apiFetch<{ invoices: InvoiceRecord[]; analytics: ProviderAnalytics }>(`/api/invoices/provider?${params.toString()}`),
        apiFetch<{ invoices: InvoiceRecord[]; unreadNotifications: Array<unknown>; summary: typeof custSummary }>(
          `/api/invoices/customer${statusFilter !== 'all' ? `?status=${statusFilter}` : ''}`
        ),
        apiFetch<{
          settings: {
            tax_enabled: boolean;
            default_tax_rate: number;
            tax_registration_number: string;
            payment_methods: string[];
            template_theme: string;
            terms_text: string;
          };
          myProfiles: ActivityProfile[];
          recentBookings: Array<Record<string, unknown>>;
          recentOrders: Array<Record<string, unknown>>;
        }>('/api/invoices/settings'),
      ]);

      setProviderInvoices(provRes.invoices || []);
      setAnalytics(provRes.analytics || null);
      setCustomerInvoices(custRes.invoices || []);
      setCustSummary(custRes.summary || { totalDue: 0, totalPaid: 0, count: 0 });
      setUnreadCount((custRes.unreadNotifications || []).length);

      setMyProfiles(setRes.myProfiles || []);
      if (setRes.myProfiles?.length && !selectedProfileId) {
        setSelectedProfileId(String(setRes.myProfiles[0].id));
      }
      setRecentBookings(setRes.recentBookings || []);
      setRecentOrders(setRes.recentOrders || []);
      setTaxRegNo(setRes.settings.tax_registration_number || '');
      setTaxEnabled(Boolean(setRes.settings.tax_enabled));
      setTaxRate(Number(setRes.settings.default_tax_rate ?? 14));
      setPaymentMethods(setRes.settings.payment_methods || ['cash', 'bank_transfer', 'e_wallet']);
      setTemplateTheme(setRes.settings.template_theme || 'royal_navy_gold');
      setTermsText(setRes.settings.terms_text || '');
    } catch {
      // keep smooth state
    }
  }, [user, statusFilter, fromDate, toDate, customerSearch, serviceFilter, selectedProfileId]);

  useEffect(() => {
    loadContextAndData();
  }, [loadContextAndData]);

  // Live visual preview totals (re-verified authoritatively by backend upon save/issue!)
  const calc = useMemo(() => {
    const subtotal = items.reduce((s, it) => s + Number(it.quantity || 0) * Number(it.unit_price || 0), 0);
    const add = Math.max(0, Number(additionalFees || 0));
    const disc = Math.max(0, Math.min(subtotal + add, Number(discountAmount || 0)));
    const base = Math.max(0, subtotal - disc + add);
    const canTax = applyTax && (taxEnabled || taxRegNo.trim().length >= 6);
    const tRate = canTax ? Math.max(0, Math.min(25, Number(taxRate || 0))) : 0;
    const taxAmt = Math.round(base * (tRate / 100) * 100) / 100;
    const total = Math.round((base + taxAmt) * 100) / 100;
    const paid = collectNow ? Math.min(total, Math.max(0, Number(initPayAmount || 0))) : 0;
    const remaining = Math.max(0, Math.round((total - paid) * 100) / 100);
    return { subtotal, add, disc, tRate, taxAmt, total, paid, remaining };
  }, [items, discountAmount, additionalFees, applyTax, taxEnabled, taxRegNo, taxRate, collectNow, initPayAmount]);

  const handleLookupCustomer = async () => {
    if (!custLookupInput.trim()) return;
    try {
      const res = await apiFetch<{ customer: { name: string; barhamtosh_id: string; phone: string } }>(
        `/api/invoices/lookup-customer?q=${encodeURIComponent(custLookupInput.trim())}`
      );
      setCustName(res.customer.name);
      setCustBtId(res.customer.barhamtosh_id);
      if (res.customer.phone && !res.customer.phone.includes('*')) {
        setCustPhone(res.customer.phone);
      }
      setNotice(`تم ربط العميل: ${res.customer.name} (${res.customer.barhamtosh_id})`);
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'لم يتم العثور على العميل');
    }
  };

  const handleSubmitInvoice = async (action: 'issue' | 'draft') => {
    try {
      const payload = {
        provider_profile_id: selectedProfileId ? Number(selectedProfileId) : null,
        customer_barhamtosh_id: custBtId,
        customer_phone: custPhone,
        customer_name: custName,
        customer_address: custAddress,
        booking_id: linkedBookingId ? Number(linkedBookingId) : null,
        order_id: linkedOrderId ? Number(linkedOrderId) : null,
        service_category: serviceCategory,
        items,
        discount_amount: Number(discountAmount || 0),
        additional_fees: Number(additionalFees || 0),
        apply_tax: applyTax,
        tax_rate: taxRate,
        due_date: dueDate || null,
        notes,
        action,
        initial_payment:
          action === 'issue' && collectNow && Number(initPayAmount) > 0
            ? { amount: Number(initPayAmount), payment_method: initPayMethod, reference_note: 'تحصيل عند الإصدار' }
            : undefined,
      };
      const res = await apiFetch<{ invoice: InvoiceRecord }>('/api/invoices', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setNotice(
        action === 'draft'
          ? `تم حفظ المسودة ${res.invoice.invoice_number}`
          : `تم إصدار الفاتورة ${res.invoice.invoice_number} وإشعار العميل تلقائيًا.`
      );
      setItems([{ item_type: 'service', service_name: '', description: '', quantity: 1, unit_price: 0, execution_duration: '' }]);
      setCustName('');
      setCustBtId('');
      setCustPhone('');
      setNotes('');
      setCollectNow(false);
      setInitPayAmount('');
      setProviderTab('list');
      setOpenInvoiceId(res.invoice.id);
      loadContextAndData();
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'تعذر حفظ الفاتورة');
    }
  };

  const exportCsv = () => {
    const headers = ['رقم الفاتورة', 'العميل', 'المعرف', 'التاريخ', 'الإجمالي', 'المدفوع', 'المتبقي', 'الحالة'];
    const rows = providerInvoices.map((inv) => [
      inv.invoice_number,
      `"${inv.customer_name.replace(/"/g, '""')}"`,
      inv.customer_barhamtosh_id || '',
      (inv.issued_at || inv.created_at).slice(0, 10),
      inv.total_amount,
      inv.paid_amount,
      inv.remaining_amount,
      STATUS_AR[inv.status]?.label || inv.status,
    ]);
    const csv = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `barhamtosh-invoices-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const startChatWithProvider = async (btId: string) => {
    try {
      await apiFetch('/api/messages/start', { method: 'POST', body: JSON.stringify({ barhamtosh_id: btId }) });
      setOpenInvoiceId(null);
      if (onNavigate) onNavigate('messages');
    } catch {
      setNotice('تعذر فتح المحادثة مع مقدم الخدمة.');
    }
  };

  if (!user) {
    return (
      <div className="space-y-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <ReceiptText className="mx-auto h-12 w-12 text-teal-600" />
          <h1 className="mt-3 font-display text-2xl font-extrabold">نظام الفواتير الإلكترونية المركزي — برهمتوش</h1>
          <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-slate-500">
            إصدار فواتير احترافية لخدمات القرية، متابعة المدفوعات الجزئية والكلية، التحقق السريع برمز QR، وتصدير PDF موثق.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              onClick={onOpenAuth}
              className="rounded-lg bg-slate-900 px-6 py-2.5 text-xs font-semibold text-white dark:bg-teal-700"
            >
              دخول / تسجيل موحد لإدارة الفواتير
            </button>
            <button
              onClick={() => {
                setVerifyTokenInit('');
                setVerifyModalOpen(true);
              }}
              className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-5 py-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              <QrCode className="h-4 w-4 text-teal-600" />
              التحقق من فاتورة برمز QR
            </button>
          </div>
        </div>
        <InvoiceVerifyModal open={verifyModalOpen} initialToken={verifyTokenInit} onClose={() => setVerifyModalOpen(false)} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Top Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="flex items-center gap-2 font-display text-2xl font-extrabold">
            <FileText className="h-6 w-6 text-amber-600" />
            الفواتير الإلكترونية المركزية
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            وحدة مركزية موحدة لمقدمي الخدمات والعملاء · ترقيم تسلسلي · إيصالات تحصيل · تحقق QR
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              onClick={() => setPortal('provider')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                portal === 'provider'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              بوابة مقدم الخدمة ({providerInvoices.length})
            </button>
            <button
              onClick={() => setPortal('customer')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                portal === 'customer'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              فواتيري كعميل ({customerInvoices.length})
              {unreadCount > 0 ? ` · ${unreadCount} جديد` : ''}
            </button>
          </div>

          <button
            onClick={() => {
              setVerifyTokenInit('');
              setVerifyModalOpen(true);
            }}
            className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <QrCode className="h-4 w-4 text-teal-600" />
            فحص QR
          </button>

          {user.role === 'admin' && onNavigate && (
            <button
              onClick={() => onNavigate('admin')}
              className="flex items-center gap-1.5 rounded-lg border border-amber-300 px-3.5 py-2 text-xs font-semibold text-amber-800 dark:border-amber-800 dark:text-amber-300 whitespace-nowrap"
            >
              <Shield className="h-4 w-4" />
              إشراف الإدارة
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button onClick={() => setNotice(null)} className="text-[11px] font-semibold underline">
            إخفاء
          </button>
        </div>
      )}

      {/* ==================== PROVIDER PORTAL ==================== */}
      {portal === 'provider' && (
        <div className="space-y-5">
          {/* Provider Sub-navigation */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              {[
                { id: 'list', label: 'جميع الفواتير والمتابعة' },
                { id: 'create', label: 'إنشاء فاتورة جديدة' },
                { id: 'reports', label: 'تقارير الإيرادات' },
                { id: 'settings', label: 'إعدادات الفواتير والضرائب' },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setProviderTab(t.id as typeof providerTab)}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                    providerTab === t.id
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {providerTab === 'list' && (
              <button
                onClick={() => setProviderTab('create')}
                className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-700 whitespace-nowrap"
              >
                <PlusCircle className="h-4 w-4" />
                إصدار فاتورة إلكترونية
              </button>
            )}
          </div>

          {/* KPI Strip */}
          {analytics && (
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
              {[
                { label: 'إجمالي الفواتير المصدرة', val: `${analytics.totalInvoiced.toLocaleString()} ج.م` },
                { label: 'المبالغ المحصلة فعليًا', val: `${analytics.totalCollected.toLocaleString()} ج.م` },
                { label: 'المبالغ المتبقية مستحقة', val: `${analytics.totalRemaining.toLocaleString()} ج.م` },
                { label: 'عدد الفواتير / متوسط القيمة', val: `${analytics.invoiceCount} · ${analytics.averageValue.toLocaleString()} ج.م` },
                { label: 'فواتير متأخرة عن السداد', val: String(analytics.overdueCount) },
              ].map((k, idx) => (
                <div key={idx} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{k.label}</div>
                  <div className="mt-1 font-mono text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">{k.val}</div>
                </div>
              ))}
            </div>
          )}

          {/* 1. LIST & FILTERS */}
          {providerTab === 'list' && (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              {/* Status filter chips + search */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'all', label: 'الكل' },
                    { id: 'paid', label: 'المدفوعة' },
                    { id: 'issued', label: 'المستحقة' },
                    { id: 'partially_paid', label: 'مدفوعة جزئيًا' },
                    { id: 'overdue', label: 'المتأخرة' },
                    { id: 'cancelled', label: 'الملغاة' },
                    { id: 'draft', label: 'المسودات' },
                  ].map((s) => (
                    <button
                      key={s.id}
                      onClick={() => setStatusFilter(s.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                        statusFilter === s.id
                          ? 'bg-slate-900 text-white dark:bg-teal-700'
                          : 'border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="عميل أو رقم فاتورة..."
                      className="rounded-lg border border-slate-300 bg-white pr-8 pl-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    aria-label="من تاريخ"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    aria-label="إلى تاريخ"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  {analytics?.serviceCategories && analytics.serviceCategories.length > 0 && (
                    <select
                      value={serviceFilter}
                      onChange={(e) => setServiceFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="all">كل أنواع الخدمات</option>
                      {analytics.serviceCategories.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {providerInvoices.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  <p>لا توجد فواتير مطابقة لمعايير البحث الحالية.</p>
                  <button
                    onClick={() => setProviderTab('create')}
                    className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-teal-700"
                  >
                    إنشاء أول فاتورة إلكترونية
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                        <th className="py-2.5 text-start">رقم الفاتورة</th>
                        <th className="py-2.5 text-start">العميل</th>
                        <th className="py-2.5 text-start">الخدمة والتاريخ</th>
                        <th className="py-2.5 text-end">الإجمالي</th>
                        <th className="py-2.5 text-end">المدفوع</th>
                        <th className="py-2.5 text-end">المتبقي</th>
                        <th className="py-2.5 text-start">الحالة</th>
                        <th className="py-2.5 text-end">إجراء</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {providerInvoices.map((inv) => {
                        const meta = STATUS_AR[inv.status] || STATUS_AR.issued;
                        return (
                          <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                            <td className="py-3 font-mono font-bold text-slate-900 dark:text-white">{inv.invoice_number}</td>
                            <td className="py-3">
                              <div className="font-semibold">{inv.customer_name}</div>
                              {inv.customer_barhamtosh_id && (
                                <div className="font-mono text-[11px] text-slate-500">{inv.customer_barhamtosh_id}</div>
                              )}
                            </td>
                            <td className="py-3 text-slate-600 dark:text-slate-300">
                              {inv.service_category} · {(inv.issued_at || inv.created_at).slice(0, 10)}
                            </td>
                            <td className="py-3 text-end font-mono font-bold tabular-nums">
                              {Number(inv.total_amount).toLocaleString()} ج.م
                            </td>
                            <td className="py-3 text-end font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {Number(inv.paid_amount).toLocaleString()} ج.م
                            </td>
                            <td className="py-3 text-end font-mono font-semibold tabular-nums">
                              {Number(inv.remaining_amount).toLocaleString()} ج.م
                            </td>
                            <td className={`py-3 font-semibold ${meta.cls}`}>{meta.label}</td>
                            <td className="py-3 text-end">
                              <button
                                onClick={() => setOpenInvoiceId(inv.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 whitespace-nowrap"
                              >
                                <Eye className="h-3.5 w-3.5 text-teal-600" />
                                عرض / تحصيل / PDF
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 2. CREATE NEW INVOICE */}
          {providerTab === 'create' && (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
                <h2 className="font-display text-lg font-bold">إنشاء فاتورة إلكترونية جديدة</h2>

                {/* Provider Activity & Linked Request */}
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">ملف مقدم الخدمة</label>
                    <select
                      value={selectedProfileId}
                      onChange={(e) => setSelectedProfileId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      {myProfiles.map((p) => (
                        <option key={p.id} value={p.id}>{p.display_name}</option>
                      ))}
                      {myProfiles.length === 0 && <option value="">الحساب الموحد ({user.name})</option>}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">ربط بحجز خدمة (اختياري)</label>
                    <select
                      value={linkedBookingId}
                      onChange={(e) => {
                        setLinkedBookingId(e.target.value);
                        const b = recentBookings.find((x) => String(x.id) === e.target.value);
                        if (b) {
                          setCustName(String(b.client_name));
                          setCustBtId(String(b.client_bt_id));
                          setItems([
                            {
                              item_type: 'service',
                              service_name: String(b.title),
                              description: `مرتبط بحجز ${String(b.booking_code)}`,
                              quantity: 1,
                              unit_price: Number(b.quoted_price || 0),
                              execution_duration: String(b.scheduled_date || ''),
                            },
                          ]);
                        }
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="">بدون ربط بحجز</option>
                      {recentBookings.map((b) => (
                        <option key={Number(b.id)} value={String(b.id)}>
                          {String(b.booking_code)} — {String(b.client_name)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">ربط بطلب متجر (اختياري)</label>
                    <select
                      value={linkedOrderId}
                      onChange={(e) => {
                        setLinkedOrderId(e.target.value);
                        const o = recentOrders.find((x) => String(x.id) === e.target.value);
                        if (o) {
                          setCustName(String(o.buyer_name));
                          setCustBtId(String(o.buyer_bt_id));
                          setItems([
                            {
                              item_type: 'service',
                              service_name: `فاتورة طلب ${String(o.order_code)} — ${String(o.store_name)}`,
                              description: 'توريد منتجات وطلب عبر السوق المحلي',
                              quantity: 1,
                              unit_price: Number(o.total || 0),
                              execution_duration: 'تسليم فوري',
                            },
                          ]);
                        }
                      }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="">بدون ربط بطلب</option>
                      {recentOrders.map((o) => (
                        <option key={Number(o.id)} value={String(o.id)}>
                          {String(o.order_code)} — {String(o.buyer_name)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* First: Customer Info & Lookup */}
                <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div className="text-xs font-bold text-teal-700 dark:text-teal-400">أولاً: بيانات العميل</div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={custLookupInput}
                      onChange={(e) => setCustLookupInput(e.target.value)}
                      placeholder="ابحث بـ BARHAMTOSH ID (مثل BT-100025) أو رقم الهاتف لتعبئة بيانات العميل تلقائيًا"
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      onClick={handleLookupCustomer}
                      className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-teal-700 whitespace-nowrap"
                    >
                      جلب بيانات العميل
                    </button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <input
                      type="text"
                      required
                      value={custName}
                      onChange={(e) => setCustName(e.target.value)}
                      placeholder="اسم العميل *"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <input
                      type="text"
                      value={custBtId}
                      onChange={(e) => setCustBtId(e.target.value)}
                      placeholder="BARHAMTOSH ID"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-slate-950"
                    />
                    <input
                      type="text"
                      value={custPhone}
                      onChange={(e) => setCustPhone(e.target.value)}
                      placeholder="رقم الهاتف"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-slate-950"
                    />
                    <input
                      type="text"
                      value={custAddress}
                      onChange={(e) => setCustAddress(e.target.value)}
                      placeholder="العنوان (عند الحاجة)"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                </div>

                {/* Second: Services & Manual Line Items */}
                <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-teal-700 dark:text-teal-400">ثانيًا: تفاصيل الخدمات والبنود</div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setItems([
                            ...items,
                            { item_type: 'service', service_name: '', description: '', quantity: 1, unit_price: 0, execution_duration: '' },
                          ])
                        }
                        className="rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-semibold dark:border-slate-700"
                      >
                        + خدمة جديدة
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setItems([
                            ...items,
                            { item_type: 'manual', service_name: '', description: 'بند يدوي إضافي', quantity: 1, unit_price: 0, execution_duration: '' },
                          ])
                        }
                        className="rounded-lg border border-amber-300 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:border-amber-800 dark:text-amber-300"
                      >
                        + بند يدوي
                      </button>
                    </div>
                  </div>

                  {items.map((it, idx) => (
                    <div key={idx} className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-12 dark:border-slate-800 dark:bg-slate-950">
                      <div className="sm:col-span-4">
                        <input
                          type="text"
                          required
                          value={it.service_name}
                          onChange={(e) => {
                            const next = [...items];
                            next[idx].service_name = e.target.value;
                            setItems(next);
                          }}
                          placeholder={it.item_type === 'manual' ? 'اسم البند اليدوي *' : 'اسم الخدمة *'}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <input
                          type="text"
                          value={it.description}
                          onChange={(e) => {
                            const next = [...items];
                            next[idx].description = e.target.value;
                            setItems(next);
                          }}
                          placeholder="وصف تفصيلي للعمل"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <input
                          type="text"
                          value={it.execution_duration}
                          onChange={(e) => {
                            const next = [...items];
                            next[idx].execution_duration = e.target.value;
                            setItems(next);
                          }}
                          placeholder="مدة التنفيذ"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <input
                          type="number"
                          min="0.1"
                          step="0.1"
                          value={it.quantity}
                          onChange={(e) => {
                            const next = [...items];
                            next[idx].quantity = Number(e.target.value);
                            setItems(next);
                          }}
                          placeholder="الكمية"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-mono tabular-nums dark:border-slate-700 dark:bg-slate-900"
                        />
                      </div>
                      <div className="sm:col-span-2 flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={it.unit_price}
                          onChange={(e) => {
                            const next = [...items];
                            next[idx].unit_price = Number(e.target.value);
                            setItems(next);
                          }}
                          placeholder="سعر الوحدة"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs font-mono tabular-nums dark:border-slate-700 dark:bg-slate-900"
                        />
                        {items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setItems(items.filter((_, i) => i !== idx))}
                            aria-label="حذف البند"
                            className="p-1.5 text-red-500 hover:bg-red-50 rounded dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Third: Extras, Discount, Tax & Notes */}
                <div className="grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4 dark:border-slate-800">
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">تصنيف الخدمة</label>
                    <input
                      type="text"
                      value={serviceCategory}
                      onChange={(e) => setServiceCategory(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">الخصم (ج.م)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={discountAmount}
                      onChange={(e) => setDiscountAmount(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono tabular-nums dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">رسوم إضافية (ج.م)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={additionalFees}
                      onChange={(e) => setAdditionalFees(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono tabular-nums dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">تاريخ الاستحقاق</label>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-5 text-xs">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={applyTax}
                      disabled={!taxEnabled && taxRegNo.trim().length < 6}
                      onChange={(e) => setApplyTax(e.target.checked)}
                    />
                    <span>
                      تطبيق ضريبة القيمة المضافة ({taxRate}%)
                      {!taxEnabled && taxRegNo.trim().length < 6 && ' — يتطلب رقمًا ضريبيًا أو تفعيلًا إداريًا'}
                    </span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={collectNow} onChange={(e) => setCollectNow(e.target.checked)} />
                    <span>تسجيل دفعة محصلة عند الإصدار</span>
                  </label>
                </div>

                {collectNow && (
                  <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950">
                    <input
                      type="number"
                      min="0"
                      max={calc.total}
                      step="0.01"
                      value={initPayAmount}
                      onChange={(e) => setInitPayAmount(e.target.value)}
                      placeholder="المبلغ المحصل الآن (ج.م)"
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono tabular-nums dark:border-slate-700 dark:bg-slate-900"
                    />
                    <select
                      value={initPayMethod}
                      onChange={(e) => setInitPayMethod(e.target.value as typeof initPayMethod)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      <option value="cash">نقدي (كاش)</option>
                      <option value="bank_transfer">تحويل بنكي</option>
                      <option value="e_wallet">محفظة إلكترونية</option>
                    </select>
                  </div>
                )}

                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="ملاحظات إضافية تظهر أسفل الفاتورة..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              {/* Financial Live Preview Sidebar */}
              <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900 h-fit">
                <h3 className="font-display text-base font-bold">الملخص المالي التلقائي</h3>
                <p className="text-[11px] text-slate-500">
                  تُحسب جميع الإجماليات والضرائب تلقائيًا وتُراجع في الخادم لمنع أي تلاعب بالأسعار.
                </p>

                <div className="space-y-2.5 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <div className="flex justify-between">
                    <span className="text-slate-500">إجمالي الخدمات</span>
                    <span className="font-mono font-semibold tabular-nums">{calc.subtotal.toLocaleString()} ج.م</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>الخصم</span>
                    <span className="font-mono tabular-nums">- {calc.disc.toLocaleString()} ج.م</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">الرسوم الإضافية</span>
                    <span className="font-mono tabular-nums">+ {calc.add.toLocaleString()} ج.م</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">الضريبة ({calc.tRate}%)</span>
                    <span className="font-mono tabular-nums">+ {calc.taxAmt.toLocaleString()} ج.م</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-2.5 text-sm font-extrabold text-slate-900 dark:border-slate-800 dark:text-white">
                    <span>الإجمالي النهائي</span>
                    <span className="font-mono text-amber-600 tabular-nums">{calc.total.toLocaleString()} ج.م</span>
                  </div>
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>المدفوع</span>
                    <span className="font-mono tabular-nums">{calc.paid.toLocaleString()} ج.م</span>
                  </div>
                  <div className="flex justify-between font-bold">
                    <span>المتبقي</span>
                    <span className="font-mono tabular-nums">{calc.remaining.toLocaleString()} ج.م</span>
                  </div>
                </div>

                <div className="space-y-2 pt-3">
                  <button
                    type="button"
                    onClick={() => handleSubmitInvoice('issue')}
                    className="w-full rounded-lg bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-700"
                  >
                    إصدار الفاتورة وإرسالها للعميل
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSubmitInvoice('draft')}
                    className="w-full rounded-lg border border-slate-300 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    حفظ كمسودة للمراجعة
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 3. REVENUE REPORTS & MONTHLY CHART */}
          {providerTab === 'reports' && analytics && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <h2 className="flex items-center gap-2 font-display text-base font-bold">
                    <BarChart3 className="h-5 w-5 text-teal-600" />
                    تقارير الإيرادات والتحصيل الشهري
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">مقارنة الفواتير المصدرة مع المبالغ المحصلة فعليًا وتصدير كشف الحساب CSV.</p>
                </div>
                <button
                  onClick={exportCsv}
                  className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-teal-700"
                >
                  <Download className="h-4 w-4" />
                  تصدير التقرير المالي (CSV)
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="font-display text-sm font-bold">التوزيع الشهري للإيرادات والتحصيل</h3>
                {analytics.monthlyRevenue.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-500">لا توجد بيانات فواتير مصدرة لعرض الرسم البياني بعد.</p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {analytics.monthlyRevenue.map((m) => {
                      const maxVal = Math.max(...analytics.monthlyRevenue.map((x) => x.invoiced), 1);
                      const wInv = Math.round((m.invoiced / maxVal) * 100);
                      const wCol = Math.round((m.collected / maxVal) * 100);
                      return (
                        <div key={m.month} className="space-y-1 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-bold">{m.month} ({m.count} فاتورة)</span>
                            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              مصدر: {m.invoiced.toLocaleString()} ج.م · محصل: {m.collected.toLocaleString()} ج.م
                            </span>
                          </div>
                          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                            <div className="h-full bg-amber-500/40" style={{ width: `${wInv}%` }}>
                              <div className="h-full bg-teal-600" style={{ width: `${m.invoiced > 0 ? Math.round((wCol / wInv) * 100) : 0}%` }} />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 4. PROVIDER INVOICE & TAX SETTINGS */}
          {providerTab === 'settings' && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch('/api/invoices/settings', {
                    method: 'PUT',
                    body: JSON.stringify({
                      scope: 'provider',
                      tax_registration_number: taxRegNo,
                      tax_enabled: taxEnabled,
                      default_tax_rate: taxRate,
                      payment_methods: paymentMethods,
                      template_theme: templateTheme,
                      terms_text: termsText,
                    }),
                  });
                  setNotice('تم حفظ إعدادات الفواتير والتسجيل الضريبي لمقدم الخدمة بنجاح.');
                  loadContextAndData();
                } catch (err: unknown) {
                  setNotice(err instanceof Error ? err.message : 'تعذر حفظ الإعدادات');
                }
              }}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <h2 className="flex items-center gap-2 font-display text-base font-bold">
                <Settings className="h-4 w-4 text-teal-600" />
                إعدادات الفواتير والملف الضريبي لمقدم الخدمة
              </h2>
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">رقم التسجيل الضريبي (إن وجد)</label>
                  <input
                    type="text"
                    value={taxRegNo}
                    onChange={(e) => setTaxRegNo(e.target.value)}
                    placeholder="مثال: 312-998-401"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">نسبة الضريبة الافتراضية (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="25"
                    step="0.5"
                    value={taxRate}
                    onChange={(e) => setTaxRate(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">نمط قالب الفاتورة</label>
                  <select
                    value={templateTheme}
                    onChange={(e) => setTemplateTheme(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="royal_navy_gold">هوية برهمتوش الملكية (Navy & Gold)</option>
                    <option value="slate_teal">تصميم كلاسيكي حديث (Graphite & Teal)</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={taxEnabled} onChange={(e) => setTaxEnabled(e.target.checked)} />
                <span>تفعيل احتساب الضريبة اختياريًا على الفواتير (يتطلب رقم تسجيل ضريبي صحيحًا من 6 أرقام فأكثر)</span>
              </label>

              <div>
                <div className="mb-1.5 text-xs font-medium">طرق الدفع المتاحة للعملاء</div>
                <div className="flex flex-wrap gap-4 text-xs">
                  {[
                    { id: 'cash', label: 'نقدي (كاش)' },
                    { id: 'bank_transfer', label: 'تحويل بنكي / إنستاباي' },
                    { id: 'e_wallet', label: 'محفظة إلكترونية' },
                    { id: 'in_app_gateway', label: 'بوابة دفع مرخصة' },
                  ].map((m) => (
                    <label key={m.id} className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={paymentMethods.includes(m.id)}
                        onChange={(e) =>
                          setPaymentMethods(
                            e.target.checked
                              ? [...paymentMethods, m.id]
                              : paymentMethods.filter((x) => x !== m.id)
                          )
                        }
                      />
                      {m.label}
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">الشروط والأحكام أسفل الفواتير</label>
                <textarea
                  rows={2}
                  value={termsText}
                  onChange={(e) => setTermsText(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>

              <button type="submit" className="rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white dark:bg-teal-700">
                حفظ إعدادات الفواتير
              </button>
            </form>
          )}
        </div>
      )}

      {/* ==================== CUSTOMER PORTAL ==================== */}
      {portal === 'customer' && (
        <div className="space-y-5">
          <div className="grid grid-cols-3 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs text-slate-500">فواتير مستلمة</div>
              <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums">{custSummary.count}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs text-slate-500">إجمالي ما تم سداده</div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {custSummary.totalPaid.toLocaleString()} ج.م
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs text-slate-500">رصيد مستحق للدفع</div>
              <div className="mt-1 font-mono text-2xl font-extrabold text-amber-600 tabular-nums">
                {custSummary.totalDue.toLocaleString()} ج.م
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-bold">الفواتير الإلكترونية الواردة لحسابك ({user.barhamtosh_id})</h2>
            {customerInvoices.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">لا توجد فواتير صادرة باسمك حاليًا.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                      <th className="py-2 text-start">رقم الفاتورة</th>
                      <th className="py-2 text-start">مقدم الخدمة</th>
                      <th className="py-2 text-start">التاريخ</th>
                      <th className="py-2 text-end">الإجمالي</th>
                      <th className="py-2 text-end">المتبقي</th>
                      <th className="py-2 text-start">الحالة</th>
                      <th className="py-2 text-end">الإجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {customerInvoices.map((inv) => {
                      const meta = STATUS_AR[inv.status] || STATUS_AR.issued;
                      return (
                        <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="py-3 font-mono font-bold">{inv.invoice_number}</td>
                          <td className="py-3 font-semibold">{inv.provider_display_name}</td>
                          <td className="py-3 font-mono text-slate-500 tabular-nums">{(inv.issued_at || inv.created_at).slice(0, 10)}</td>
                          <td className="py-3 text-end font-mono font-bold tabular-nums">{Number(inv.total_amount).toLocaleString()} ج.م</td>
                          <td className="py-3 text-end font-mono tabular-nums">{Number(inv.remaining_amount).toLocaleString()} ج.م</td>
                          <td className={`py-3 font-semibold ${meta.cls}`}>{meta.label}</td>
                          <td className="py-3 text-end">
                            <button
                              onClick={() => setOpenInvoiceId(inv.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white dark:bg-teal-700 whitespace-nowrap"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              عرض وطباعة PDF
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Printable Invoice Viewer Modal & QR Verification Modal */}
      <InvoicePrintModal
        invoiceId={openInvoiceId}
        user={user}
        onClose={() => setOpenInvoiceId(null)}
        onChanged={loadContextAndData}
        onOpenVerify={(token) => {
          setVerifyTokenInit(token);
          setVerifyModalOpen(true);
        }}
        onOpenChatWithProvider={startChatWithProvider}
      />

      <InvoiceVerifyModal
        open={verifyModalOpen}
        initialToken={verifyTokenInit}
        onClose={() => setVerifyModalOpen(false)}
      />
    </div>
  );
};
