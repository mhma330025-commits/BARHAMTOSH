import {
  AlertTriangle, BarChart3, Bike, Briefcase, CalendarCheck, Car, FileText,
  Hammer, Home, Info, Landmark, LayoutDashboard, LifeBuoy, Lightbulb,
  MapPin, MessageSquare, Shield, ShoppingBag, Sparkles, Stethoscope, UserCircle, Users,
} from 'lucide-react';
import type React from 'react';
import { NavTabId } from '../types';

export interface SectionMeta {
  id: NavTabId;
  titleAr: string;
  titleEn: string;
  subtitleAr: string;
  icon: React.ComponentType<{ className?: string }>;
  accentText: string;
  accentBg: string;
  accentBorder: string;
  permissionsNoteAr: string;
}

export const SECTION_REGISTRY: Record<NavTabId, SectionMeta> = {
  home: {
    id: 'home',
    titleAr: 'بوابة أخبار برهمتوش والرئيسية',
    titleEn: 'BARHAMTOSH News & Home',
    subtitleAr: 'الصفحة الافتراضية الموحدة للأخبار الموثقة ومداخل الأقسام المستقلة.',
    icon: Home,
    accentText: 'text-teal-700 dark:text-teal-400',
    accentBg: 'bg-teal-50 dark:bg-teal-950/40',
    accentBorder: 'border-teal-200 dark:border-teal-800',
    permissionsNoteAr: 'القراءة متاحة للجميع، والنشر العاجل والموثق مقصور على هيئة التحرير والإدارة.',
  },
  innovators: {
    id: 'innovators',
    titleAr: 'مركز تنمية المبتكرين والمخترعين',
    titleEn: 'Innovators & Engineers Hub',
    subtitleAr: 'منصة مستقلة لتسجيل الأفكار وحماية الملكية الفكرية والربط الذكي بالمهندسين والخبراء.',
    icon: Lightbulb,
    accentText: 'text-amber-700 dark:text-amber-400',
    accentBg: 'bg-amber-50 dark:bg-amber-950/30',
    accentBorder: 'border-amber-200 dark:border-amber-800',
    permissionsNoteAr: 'تبقى الملكية الفكرية لصاحب الفكرة بالكامل؛ لا يدخل المهندسون مساحة العمل الخاصة إلا بطلب وقبول صريح.',
  },
  craftsmen: {
    id: 'craftsmen',
    titleAr: 'دليل الحرفيين والفنيين',
    titleEn: 'Craftsmen & Technicians Directory',
    subtitleAr: 'تصنيفات الحرف (16 تخصصًا)، ملفات الفنيين، طلبات الصيانة، عروض الأسعار، والتقييمات.',
    icon: Hammer,
    accentText: 'text-orange-700 dark:text-orange-400',
    accentBg: 'bg-orange-50 dark:bg-orange-950/30',
    accentBorder: 'border-orange-200 dark:border-orange-800',
    permissionsNoteAr: 'الحرفي يقدم عرض السعر والمدة الزمنية، والعميل يعتمد العرض ويقيّم الخدمة بعد الإنجاز.',
  },
  delivery: {
    id: 'delivery',
    titleAr: 'قسم التوصيل المتكامل',
    titleEn: 'Direct Delivery Network',
    subtitleAr: 'تحديد نقاط الاستلام والتسليم، تقدير التكلفة والوقت، التتبع المباشر عبر الخريطة، ورمز التسليم.',
    icon: Bike,
    accentText: 'text-emerald-700 dark:text-emerald-400',
    accentBg: 'bg-emerald-50 dark:bg-emerald-950/30',
    accentBorder: 'border-emerald-200 dark:border-emerald-800',
    permissionsNoteAr: 'العمل كمندوب مقصور على البالغين المستوفين للشروط؛ رمز التسليم OTP خاص بالعميل فقط.',
  },
  market: {
    id: 'market',
    titleAr: 'السوق والمتاجر والمطاعم',
    titleEn: 'Local Market & Stores',
    subtitleAr: 'استعراض متاجر برهمتوش، المنتجات والعروض، السلة الموحدة، وطلب التوصيل أو الاستلام.',
    icon: ShoppingBag,
    accentText: 'text-rose-700 dark:text-rose-400',
    accentBg: 'bg-rose-50 dark:bg-rose-950/30',
    accentBorder: 'border-rose-200 dark:border-rose-800',
    permissionsNoteAr: 'الطلبات محمية بمفتاح عدم التكرار وتصدر بها فواتير إلكترونية تلقائية عند الطلب.',
  },
  transport: {
    id: 'transport',
    titleAr: 'قسم المواصلات وتنقلات القرية',
    titleEn: 'Village Transport',
    subtitleAr: 'نشر طلب رحلة، استقبال عروض السائقين، وتثبيت الأجرة المتفق عليها.',
    icon: Car,
    accentText: 'text-sky-700 dark:text-sky-400',
    accentBg: 'bg-sky-50 dark:bg-sky-950/30',
    accentBorder: 'border-sky-200 dark:border-sky-800',
    permissionsNoteAr: 'السائق يحدد الأجرة المقترحة ويُمنع تعديلها أحاديًا بعد اعتماد الراكب.',
  },
  services: {
    id: 'services',
    titleAr: 'دليل التعليم والهندسة والزراعة والفرص',
    titleEn: 'Education, Engineering & Services',
    subtitleAr: 'المدرسون والمدارس، المكاتب الهندسية، العقارات، الزراعة، الوظائف، وبرامج القرية.',
    icon: Briefcase,
    accentText: 'text-indigo-700 dark:text-indigo-400',
    accentBg: 'bg-indigo-50 dark:bg-indigo-950/30',
    accentBorder: 'border-indigo-200 dark:border-indigo-800',
    permissionsNoteAr: 'حجز الدروس للطلاب القُصّر يتطلب موافقة ولي الأمر؛ الاستشارات الهندسية لا تحل محل التراخيص الرسمية.',
  },
  health: {
    id: 'health',
    titleAr: 'المنظومة الصحية — روشتتي وتحاليلتي',
    titleEn: 'Health Suite',
    subtitleAr: 'العيادات، الصيدليات، المعامل، الوصفات الإلكترونية المشفرة ونتائج التحاليل.',
    icon: Stethoscope,
    accentText: 'text-cyan-700 dark:text-cyan-400',
    accentBg: 'bg-cyan-50 dark:bg-cyan-950/30',
    accentBorder: 'border-cyan-200 dark:border-cyan-800',
    permissionsNoteAr: 'البيانات الصحية مشفرة ومفصولة تمامًا عن الملف الاجتماعي ولا تُشارك إلا بموافقة المريض.',
  },
  map: {
    id: 'map',
    titleAr: 'خريطة برهمتوش التفاعلية وسجل المنازل',
    titleEn: 'Interactive Village Map',
    subtitleAr: 'تصفح المعالم والمرافق والعيادات وتسجيل المنازل لتسهيل الوصول والطوارئ.',
    icon: MapPin,
    accentText: 'text-teal-700 dark:text-teal-400',
    accentBg: 'bg-teal-50 dark:bg-teal-950/30',
    accentBorder: 'border-teal-200 dark:border-teal-800',
    permissionsNoteAr: 'إظهار اسم المالك على الخريطة اختياري ويخضع لموافقته الصريحة.',
  },
  complaints: {
    id: 'complaints',
    titleAr: 'قسم الشكاوى والعمليات الميدانية',
    titleEn: 'Complaints & Field Operations',
    subtitleAr: 'تقديم البلاغات، متابعة فرق الصيانة الميدانية، وسجل الممتلكات والمرافق العامة.',
    icon: AlertTriangle,
    accentText: 'text-amber-700 dark:text-amber-400',
    accentBg: 'bg-amber-50 dark:bg-amber-950/30',
    accentBorder: 'border-amber-200 dark:border-amber-800',
    permissionsNoteAr: 'تعديل سجل الأصول العامة مقصور على الجهات المفوضة والإدارة.',
  },
  fund: {
    id: 'fund',
    titleAr: 'صندوق تنمية برهمتوش (صندوق مجتمعي)',
    titleEn: 'Barhamtosh Development Fund',
    subtitleAr: 'مقترحات المشروعات، المراجعات الفنية والمالية، المساهمات المجتمعية، وتدقيق المصروفات.',
    icon: Landmark,
    accentText: 'text-emerald-700 dark:text-emerald-400',
    accentBg: 'bg-emerald-50 dark:bg-emerald-950/30',
    accentBorder: 'border-emerald-200 dark:border-emerald-800',
    permissionsNoteAr: 'صندوق تنمية مجتمعي يخضع لمجلس الأمناء والمراجعة العلنية وليس بنكًا مصرفيًا.',
  },
  invoices: {
    id: 'invoices',
    titleAr: 'نظام الفواتير الإلكترونية المركزي',
    titleEn: 'Centralized E-Invoicing',
    subtitleAr: 'إصدار الفواتير، متابعة التحصيل والمدفوعات، التحقق عبر QR، والتقارير.',
    icon: FileText,
    accentText: 'text-slate-800 dark:text-slate-200',
    accentBg: 'bg-slate-100 dark:bg-slate-800/60',
    accentBorder: 'border-slate-300 dark:border-slate-700',
    permissionsNoteAr: 'الفواتير الصادرة محمية ضد الحذف وتُعدل فقط عبر إشعارات تصحيح موثقة.',
  },
  community: {
    id: 'community',
    titleAr: 'ساحة المجتمع والمجموعات',
    titleEn: 'Village Community',
    subtitleAr: 'حوارات أهالي برهمتوش، المبادرات، المجموعات الدراسية ومجموعات المغتربين.',
    icon: Users,
    accentText: 'text-teal-700 dark:text-teal-400',
    accentBg: 'bg-teal-50 dark:bg-teal-950/30',
    accentBorder: 'border-teal-200 dark:border-teal-800',
    permissionsNoteAr: 'النشر متاح للأعضاء المسجلين مع حماية أرقام الهواتف والبيانات الصحية.',
  },
  messages: {
    id: 'messages',
    titleAr: 'مركز المحادثات المحمية',
    titleEn: 'Protected Messaging',
    subtitleAr: 'المراسلات المباشرة باستخدام BARHAMTOSH ID دون كشف رقم الهاتف.',
    icon: MessageSquare,
    accentText: 'text-blue-700 dark:text-blue-400',
    accentBg: 'bg-blue-50 dark:bg-blue-950/30',
    accentBorder: 'border-blue-200 dark:border-blue-800',
    permissionsNoteAr: 'المحادثات محصورة بين أطرافها ولا تُكشف أرقام الهواتف افتراضيًا.',
  },
  orders: {
    id: 'orders',
    titleAr: 'مركز طلباتي والتقويم الموحد',
    titleEn: 'My Orders & Calendar',
    subtitleAr: 'متابعة كافة طلباتك وحجوزاتك وفواتيرك ومواعيد القرية من شاشة واحدة.',
    icon: CalendarCheck,
    accentText: 'text-teal-700 dark:text-teal-400',
    accentBg: 'bg-teal-50 dark:bg-teal-950/30',
    accentBorder: 'border-teal-200 dark:border-teal-800',
    permissionsNoteAr: 'يعرض طلبات المستخدم المسجل فقط بصورة خاصة ومؤمنة.',
  },
  assistant: {
    id: 'assistant',
    titleAr: 'المساعد الذكي لبرهمتوش',
    titleEn: 'Smart Village Assistant',
    subtitleAr: 'توجيه الخدمات وتلخيص الأخبار وصياغة الطلبات اعتمادًا على بيانات المنصة.',
    icon: Sparkles,
    accentText: 'text-amber-700 dark:text-amber-400',
    accentBg: 'bg-amber-50 dark:bg-amber-950/30',
    accentBorder: 'border-amber-200 dark:border-amber-800',
    permissionsNoteAr: 'يعتمد على البيانات الحقيقية للمنصة دون اختراع أسعار أو نصائح طبية.',
  },
  transparency: {
    id: 'transparency',
    titleAr: 'مركز الشفافية ومؤشرات القرية',
    titleEn: 'Transparency Center',
    subtitleAr: 'مؤشرات مجمعة للأداء ومصروفات المشروعات المجتمعية المعلنة.',
    icon: BarChart3,
    accentText: 'text-teal-700 dark:text-teal-400',
    accentBg: 'bg-teal-50 dark:bg-teal-950/30',
    accentBorder: 'border-teal-200 dark:border-teal-800',
    permissionsNoteAr: 'جميع المؤشرات مجمعة ولا تكشف أي بيانات مالية أو شخصية للأفراد.',
  },
  support: {
    id: 'support',
    titleAr: 'الدعم الفني والنزاعات',
    titleEn: 'Support & Disputes',
    subtitleAr: 'فتح التذاكر الفنية ومراجعة النزاعات وتوثيق الأدلة.',
    icon: LifeBuoy,
    accentText: 'text-slate-700 dark:text-slate-300',
    accentBg: 'bg-slate-100 dark:bg-slate-800/60',
    accentBorder: 'border-slate-300 dark:border-slate-700',
    permissionsNoteAr: 'تخضع التذاكر والنزاعات للمراجعة الإدارية الموثقة.',
  },
  dashboards: {
    id: 'dashboards',
    titleAr: 'لوحات الأنشطة المتخصصة',
    titleEn: 'Activity Dashboards',
    subtitleAr: 'تبديل مباشر إلى لوحة النشاط المخصصة حسب الدور المهني.',
    icon: LayoutDashboard,
    accentText: 'text-indigo-700 dark:text-indigo-400',
    accentBg: 'bg-indigo-50 dark:bg-indigo-950/30',
    accentBorder: 'border-indigo-200 dark:border-indigo-800',
    permissionsNoteAr: 'تعمل كل لوحة بصلاحيات ملف النشاط المرتبط بالحساب الموحد.',
  },
  account: {
    id: 'account',
    titleAr: 'الحساب الموحد وBARHAMTOSH ID',
    titleEn: 'Unified Account',
    subtitleAr: 'إدارة الحساب الشخصي، ملفات الأنشطة المرتبطة، والخصوصية.',
    icon: UserCircle,
    accentText: 'text-teal-700 dark:text-teal-400',
    accentBg: 'bg-teal-50 dark:bg-teal-950/30',
    accentBorder: 'border-teal-200 dark:border-teal-800',
    permissionsNoteAr: 'حساب واحد موحد للمستخدم مع إمكانية ربط ملفات أنشطة متعددة.',
  },
  about: {
    id: 'about',
    titleAr: 'معلومات التطبيق — About BARHAMTOSH',
    titleEn: 'About BARHAMTOSH',
    subtitleAr: 'نبذة عن منظومة برهمتوش الرقمية، معايير التشغيل المستقلة، والهوية البصرية.',
    icon: Info,
    accentText: 'text-amber-700 dark:text-amber-400',
    accentBg: 'bg-amber-50 dark:bg-amber-950/30',
    accentBorder: 'border-amber-200 dark:border-amber-800',
    permissionsNoteAr: 'صفحة تعريفية مفتوحة للجميع حول منصة برهمتوش ومعاييرها.',
  },
  admin: {
    id: 'admin',
    titleAr: 'لوحة الإدارة المركزية',
    titleEn: 'Central Admin Console',
    subtitleAr: 'إدارة التوثيق، المراجعة التحريرية، الفواتير، إعدادات الأقسام، وسجل التدقيق.',
    icon: Shield,
    accentText: 'text-red-700 dark:text-red-400',
    accentBg: 'bg-red-50 dark:bg-red-950/30',
    accentBorder: 'border-red-200 dark:border-red-800',
    permissionsNoteAr: 'مقصورة بالكامل على مدير المنصة المعتمد.',
  },
};

export function resolveSectionFromUrl(): NavTabId | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const s = params.get('section');
    if (s && s in SECTION_REGISTRY) return s as NavTabId;
    if (s === 'news') return 'home';
    const hash = window.location.hash.replace(/^#\/?/, '').trim();
    if (hash && hash in SECTION_REGISTRY) return hash as NavTabId;
    if (hash === 'news') return 'home';
  } catch {
    // ignore
  }
  return null;
}
