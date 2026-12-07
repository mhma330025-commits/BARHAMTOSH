import { GoogleGenAI } from '@google/genai';
import { db } from './db.ts';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function gatherPlatformGroundingContext(query: string) {
  const q = `%${query.trim()}%`;
  const profiles = db
    .prepare(
      `SELECT profile_type, display_name, specialty, service_areas, hours, indicative_price, verification_level
       FROM activity_profiles
       WHERE display_name LIKE ? OR specialty LIKE ? OR bio LIKE ?
       LIMIT 12`
    )
    .all(q, q, q) as Array<Record<string, unknown>>;

  const allProsSample =
    profiles.length > 0
      ? profiles
      : (db
          .prepare(
            `SELECT profile_type, display_name, specialty, service_areas, hours, indicative_price, verification_level
             FROM activity_profiles LIMIT 14`
          )
          .all() as Array<Record<string, unknown>>);

  const stores = db
    .prepare(`SELECT name, category, address, prep_time_min, is_open FROM stores LIMIT 10`)
    .all();

  const products = db
    .prepare(
      `SELECT p.name, p.category, p.price, p.discount_price, p.unit, s.name as store_name
       FROM products p JOIN stores s ON p.store_id = s.id
       WHERE p.is_active = 1 LIMIT 15`
    )
    .all();

  const events = db
    .prepare(
      `SELECT kind, title, body, target_area, event_date, source_name, is_urgent
       FROM events_alerts WHERE approved_by_admin = 1 ORDER BY id DESC LIMIT 8`
    )
    .all();

  const metrics = {
    usersCount: (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c,
    storesCount: (db.prepare('SELECT COUNT(*) as c FROM stores').get() as { c: number }).c,
    profilesCount: (db.prepare('SELECT COUNT(*) as c FROM activity_profiles').get() as { c: number }).c,
    complaintsOpen: (db.prepare("SELECT COUNT(*) as c FROM complaints WHERE status != 'resolved'").get() as { c: number }).c,
    projectsCount: (db.prepare('SELECT COUNT(*) as c FROM development_fund_projects').get() as { c: number }).c,
  };

  return {
    professionals: allProsSample,
    stores,
    products,
    events,
    metrics,
  };
}

export async function runBarhamtoshAssistant(params: {
  message: string;
  taskType?: 'assistant' | 'translate' | 'draft_ad' | 'draft_complaint' | 'admin_report' | 'summarize_news';
  targetLang?: 'ar' | 'en';
  userRole?: string;
}) {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('GEMINI_API_KEY_NOT_CONFIGURED');
  }

  const context = gatherPlatformGroundingContext(params.message);

  const systemInstruction = `أنت "المساعد الذكي لبرهمتوش" داخل منصة BARHAMTOSH SUPER APP لقرية برهمتوش (الدقهلية، مصر).
قواعد صارمة لا يجوز مخالفتها:
1. اعتمد في إجاباتك فقط على بيانات المنصة الحقيقية المرفقة لك في السياق وعلى إرشادات استخدام المنصة.
2. إذا لم تتوفر معلومة محددة في البيانات المرفقة (مثل سعر غير مذكور أو نتيجة تحليل أو قرار حكومي رسمي)، صرّح بوضوح أن المعلومة غير متوفرة حاليًا في قاعدة البيانات ولا تخترع أسعارًا أو نتائج أو قرارات رسمية.
3. لا تقدم تشخيصًا طبيًا قاطعًا أو وصفة علاجية؛ وجّه المستخدم لاستشارة طبيب معتمد أو استخدام قسم (الخدمات الصحية / روشتتي).
4. أجب بلغة عربية واضحة ومنظمة (أو بالإنجليزية إذا طلب المستخدم الترجمة أو التحدث بالإنجليزية).
5. عند الإشارة إلى قسم داخل المنصة، اذكر اسمه بوضوح لمساعدة المستخدم على الانتقال إليه.

بيانات المنصة الحقيقية الحالية:
${JSON.stringify(context)}`;

  let prompt = params.message;
  if (params.taskType === 'translate') {
    const dest = params.targetLang === 'en' ? 'English' : 'Arabic';
    prompt = `Translate the following text accurately to ${dest}, preserving meaning and tone:\n\n${params.message}`;
  } else if (params.taskType === 'draft_ad') {
    prompt = `اكتب وصفًا احترافيًا وواضحًا لإعلان محلي في منصة برهمتوش بناءً على المعطيات التالية دون اختراع أسعار لم يذكرها المستخدم:\n${params.message}`;
  } else if (params.taskType === 'draft_complaint') {
    prompt = `ساعد المستخدم في صياغة شكوى منظمة وواضحة لمركز الشكاوى والوحدة المحلية في برهمتوش تتضمن وصف المشكلة والموقع والأولوية دون اختراع وقائع:\n${params.message}`;
  } else if (params.taskType === 'admin_report') {
    prompt = `بصفتك محلل تشغيل لمنصة برهمتوش، لخص مؤشرات التشغيل الحقيقية المرفقة في السياق وأعطِ توصيات عملية لإدارة القرية:\n${params.message}`;
  } else if (params.taskType === 'summarize_news') {
    prompt = `لخص آخر أخبار ومناسبات برهمتوش الموثقة في السياق بشكل موجز ومنظم:\n${params.message}`;
  }

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction,
    },
  });

  return {
    reply: response.text ?? 'تعذر توليد رد في الوقت الحالي.',
    groundedItemsCount:
      context.professionals.length + context.stores.length + context.events.length,
  };
}
