import { db } from './db.ts';
import { encryptSensitiveJson, sha256Hex } from './security.ts';

export function seedIfEmpty() {
  const existingUsers = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (existingUsers.cnt > 0) {
    seedInvoicingDefaults();
    seedNewsAndDeliveryDefaults();
    seedArchitectureAndInnovationsDefaults();
    return;
  }

  const insertUser = db.prepare(`
    INSERT INTO users (barhamtosh_id, phone, username, name, email, role, verification_level, is_minor, privacy_settings)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertProfile = db.prepare(`
    INSERT INTO activity_profiles (
      user_id, profile_type, display_name, specialty, bio, service_areas, hours,
      indicative_price, verification_level, license_number, is_adult_certified, rating_avg, rating_count, metadata_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const trx = db.transaction(() => {
    // 1. Seed community citizens & professionals (NO pre-set admin credentials; admin is claimed via first-run claim or env passcode)
    const u1 = insertUser.run('BT-100025', '+201012345001', 'ahmed_hassan', 'أحمد حسن المحمدي', 'ahmed@barhamtosh.local', 'citizen', 'verified_activity', 0, '{"showPhone":false,"showLocation":false,"postVisibility":"village"}').lastInsertRowid as number;
    const u2 = insertUser.run('BT-100026', '+201012345002', 'dr_mona_clinic', 'د. منى عبد العزيز', 'mona.clinic@barhamtosh.local', 'citizen', 'licensed_verified', 0, '{"showPhone":false,"showLocation":true,"postVisibility":"village"}').lastInsertRowid as number;
    const u3 = insertUser.run('BT-100027', '+201012345003', 'shifa_pharmacy', 'صيدلية الشفاء — برهمتوش', null, 'citizen', 'licensed_verified', 0, '{"showPhone":true,"showLocation":true,"postVisibility":"village"}').lastInsertRowid as number;
    const u4 = insertUser.run('BT-100028', '+201012345004', 'nile_lab', 'معمل النيل للتحاليل الطبية', null, 'citizen', 'licensed_verified', 0, '{"showPhone":true,"showLocation":true,"postVisibility":"village"}').lastInsertRowid as number;
    const u5 = insertUser.run('BT-100029', '+201012345005', 'ustaz_tarek', 'أ. طارق السعيد', null, 'citizen', 'verified_activity', 0, '{"showPhone":false,"showLocation":false,"postVisibility":"village"}').lastInsertRowid as number;
    const u6 = insertUser.run('BT-100030', '+201012345006', 'eng_karim', 'م. كريم عادل', null, 'citizen', 'licensed_verified', 0, '{"showPhone":false,"showLocation":true,"postVisibility":"village"}').lastInsertRowid as number;
    const u7 = insertUser.run('BT-100031', '+201012345007', 'mahmoud_craft', 'محمود السيد (كهرباء وسباكة)', null, 'citizen', 'verified_activity', 0, '{"showPhone":false,"showLocation":false,"postVisibility":"village"}').lastInsertRowid as number;
    const u8 = insertUser.run('BT-100032', '+201012345008', 'khaled_market', 'سوق الخير — خالد إبراهيم', null, 'citizen', 'verified_activity', 0, '{"showPhone":true,"showLocation":true,"postVisibility":"village"}').lastInsertRowid as number;
    const u9 = insertUser.run('BT-100033', '+201012345009', 'saeed_driver', 'سعيد أبو المجد (توصيل ومواصلات)', null, 'citizen', 'verified_activity', 0, '{"showPhone":false,"showLocation":false,"postVisibility":"village"}').lastInsertRowid as number;
    const u10 = insertUser.run('BT-100034', '+201012345010', 'salma_innovator', 'سلمى فتحي (مبتكرة طاقة شمسية)', null, 'citizen', 'profile_complete', 0, '{"showPhone":false,"showLocation":false,"postVisibility":"village"}').lastInsertRowid as number;

    // Activity Profiles across all 17 dashboard types
    const pDoctor = insertProfile.run(u2, 'doctor', 'عيادة د. منى عبد العزيز — باطنة وأطفال', 'طب الأسرة والباطنة', 'كشف ومتابعة أمراض الباطنة والأطفال وإصدار روشتات إلكترونية عبر منصة روشتتي.', 'برهمتوش والقرى المجاورة', '16:00 - 22:00', '150 ج.م كشف', 'licensed_verified', 'MED-DK-4419', 1, 4.9, 64, '{"clinic":"شارع البحر الرئيسي"}').lastInsertRowid as number;
    const pPharmacy = insertProfile.run(u3, 'pharmacy', 'صيدلية الشفاء الحديثة', 'صيدلية', 'استقبال الروشتات الإلكترونية وصرف الأدوية الموثقة مع خدمة التوصيل داخل برهمتوش.', 'برهمتوش بالكامل', '08:00 - 00:00', 'حسب التسعيرة الرسمية', 'licensed_verified', 'PH-DK-8821', 1, 4.8, 112, '{"nightShift":true}').lastInsertRowid as number;
    const pLab = insertProfile.run(u4, 'lab', 'معمل النيل للتحاليل والأشعة', 'تحاليل طبية شاملة', 'استقبال طلبات تحاليلتي وسحب العينات بالمعمل أو منزليًا وإصدار تقارير PDF معتمدة.', 'برهمتوش - السنبلاوين', '08:00 - 21:00', 'بدءًا من 120 ج.م', 'licensed_verified', 'LAB-DK-2091', 1, 4.9, 48, '{"homeSample":true}').lastInsertRowid as number;
    const pTeacher = insertProfile.run(u5, 'teacher', 'أ. طارق السعيد — رياضيات ولغة عربية', 'المرحلة الإعدادية والثانوية', 'تأسيس وشرح الرياضيات مع متابعة واجبات إلكترونية وتقارير دورية لأولياء الأمور.', 'برهمتوش - مدرسة الشهيد', '15:00 - 21:00', '80 ج.م / حصة استرشادية', 'verified_activity', null, 1, 4.9, 39, '{"grades":["الإعدادية","الثانوية"],"guardianRequiredForMinors":true}').lastInsertRowid as number;
    insertProfile.run(u5, 'school', 'مدرسة برهمتوش الإعدادية المشتركة', 'مؤسسة تعليمية', 'الصفحة الرسمية لمتابعة الجداول الدراسية والأنشطة والاجتماعات.', 'برهمتوش', '07:30 - 14:30', 'حكومية مجانية', 'verified_activity', null, 1, 4.7, 25, '{}');
    const pEngineer = insertProfile.run(u6, 'engineer', 'مكتب م. كريم عادل الهندسي', 'عمارة وإنشاءات وتراخيص', 'تصميم معماري وإنشائي، رفع مساحي، وإشراف تنفيذي واستشارات التصالح والتراخيص وفق القانون.', 'برهمتوش ومركز السنبلاوين', '10:00 - 20:00', 'معاينة بدءًا من 300 ج.م', 'licensed_verified', 'ENG-EG-77312', 1, 4.8, 31, '{"services":["تصميم","إشراف","رفع مساحي","استشارات تراخيص"]}').lastInsertRowid as number;
    insertProfile.run(u7, 'craftsman', 'محمود السيد — تأسيس وصيانة كهرباء', 'كهرباء ومنازل ذكية', 'تأسيس شقق، صيانة أعطال طارئة، تركيب لوحات الحماية والطاقة الشمسية.', 'برهمتوش والعزب المجاورة', '08:00 - 22:00', 'معاينة 70 ج.م استرشادية', 'verified_activity', null, 1, 4.8, 52, '{"trade":"كهرباء"}');
    insertProfile.run(u7, 'technician', 'ورشة الدقة لصيانة الأجهزة والتكييف', 'تبريد وتكييف وصيانة أجهزة', 'صيانة الثلاجات والغسالات والتكييفات بضمان حقيقي.', 'برهمتوش', '09:00 - 21:00', 'كشف 100 ج.م', 'verified_activity', null, 1, 4.7, 29, '{"trade":"تبريد وتكييف"}');
    insertProfile.run(u8, 'store', 'سوق الخير للمواد الغذائية والخضار', 'سوبرماركت ومواد غذائية', 'مستلزمات البيت اليومية والخضار الطازج والخبز البلدي.', 'ميدان المسجد الكبير — برهمتوش', '07:00 - 23:30', 'أسعار تنافسية', 'verified_activity', null, 1, 4.8, 88, '{}');
    insertProfile.run(u8, 'merchant', 'توريدات الخير للحبوب والمحاصيل', 'تجارة الجملة والمحاصيل', 'توريد الأرز والقمح والذرة والمستلزمات التموينية.', 'طريق برهمتوش السنبلاوين', '08:00 - 19:00', 'حسب سعر اليوم', 'verified_activity', null, 1, 4.7, 19, '{}');
    insertProfile.run(u9, 'driver', 'سعيد أبو المجد — خطوط المدن وتوصيل', 'سيارة ملاكي وتوكتوك', 'توصيل داخلي ببرهمتوش وخطوط السنبلاوين والمنصورة. السائق يقدم عرض الأجرة قبل تثبيت الرحلة.', 'برهمتوش - السنبلاوين - المنصورة', '06:00 - 23:00', 'يُحدد بالعرض المتفق عليه', 'verified_activity', 'DRV-DK-9912', 1, 4.9, 73, '{"vehicle":"سيارة ملاكي + توكتوك"}');
    insertProfile.run(u9, 'courier', 'مندوب توصيل برهمتوش السريع (بالغ مرخص)', 'توصيل طلبات وصيدليات', 'توصيل طلبات المطاعم والصيدليات والطرود القانونية بإثبات تسليم.', 'برهمتوش', '08:00 - 23:00', 'حسب المسافة والعرض', 'verified_activity', 'LIC-COUR-331', 1, 4.9, 41, '{"adultVerified":true}');
    const pInnovator = insertProfile.run(u10, 'innovator', 'مختبر سلمى للابتكار الريفي', 'طاقة شمسية وزراعة ذكية', 'تطوير وحدات ري ذكية تعمل بالطاقة الشمسية لصغار المزارعين.', 'برهمتوش', '11:00 - 18:00', 'مشروع بحثي', 'profile_complete', null, 1, 5.0, 11, '{}').lastInsertRowid as number;
    insertProfile.run(u1, 'farmer', 'مزرعة الحاج حسن للمحاصيل والخضار', 'زراعة وري', 'إنتاج القمح والأرز والخضروات الموسمية.', 'حوض الشرقي — برهمتوش', '06:00 - 18:00', 'أسعار السوق الاسترشادية', 'profile_complete', null, 1, 4.8, 15, '{}');
    insertProfile.run(u1, 'organization', 'جمعية تنمية برهمتوش الأهلية', 'عمل أهلي وتكافل', 'تنسيق المبادرات الخيرية ودعم الأسر وكبار السن.', 'برهمتوش', '09:00 - 17:00', 'مبادرة مجتمعية', 'verified_activity', 'NGO-DK-512', 1, 4.9, 44, '{}');
    insertProfile.run(u6, 'field_team', 'فريق الصيانة والطوارئ الميداني', 'عمليات ميدانية', 'تنفيذ أعمال الإنارة والنظافة وصيانة المرافق المحالة من مركز الشكاوى.', 'برهمتوش', '08:00 - 20:00', 'تشغيل محلي', 'verified_activity', null, 1, 4.8, 22, '{}');

    // Groups
    const g1 = db.prepare(`INSERT INTO groups (name, category, description, owner_id, members_count) VALUES (?, ?, ?, ?, ?)`).run('أهالي برهمتوش — الحوار العام', 'community', 'منصة التواصل اليومي والأخبار المحلية ومبادرات القرية', u1, 245).lastInsertRowid as number;
    db.prepare(`INSERT INTO groups (name, category, description, owner_id, members_count) VALUES (?, ?, ?, ?, ?)`).run('مغتربو برهمتوش بالخارج', 'expats', 'ربط أبناء برهمتوش في الخارج بأخبار القرية ومبادرات الهدايا والتنمية', u1, 118).lastInsertRowid as number;
    db.prepare(`INSERT INTO groups (name, category, description, owner_id, members_count) VALUES (?, ?, ?, ?, ?)`).run('مجموعة مراجعة الرياضيات — الشهادة الإعدادية', 'study', 'واجبات وملخصات أ. طارق السعيد تحت إشراف أولياء الأمور', u5, 42).lastInsertRowid as number;

    // Community Posts
    db.prepare(`INSERT INTO posts (user_id, category, title, content, media_url, media_type, visibility, group_id, likes_count, comments_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      u1, 'news', 'انطلاق المرحلة التجريبية لتطوير إنارة طريق ترعة برهمتوش',
      'تم اليوم تركيب 18 عمود إنارة موفر للطاقة على امتداد طريق المدخل الشرقي بالتعاون مع المتطوعين وصندوق تنمية برهمتوش، مع تسجيل المواقع في سجل الممتلكات العامة.',
      '/src/assets/images/barhamtosh_hero_panorama_1796603193183.jpg', 'image', 'village', g1, 34, 2
    );
    db.prepare(`INSERT INTO posts (user_id, category, title, content, media_url, media_type, visibility, group_id, likes_count, comments_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      u10, 'community', 'تجربة أول وحدة ري ذكية بالطاقة الشمسية في الحوض الشرقي',
      'أنهينا اختبار النموذج الأولي لمحطة قياس رطوبة التربة وتشغيل الطلمبة بالطاقة الشمسية. نرحب بتعاون المزارعين والمهندسين في مركز الابتكار.',
      '/src/assets/images/barhamtosh_innovation_lab_1796603194030.jpg', 'image', 'village', g1, 27, 1
    );
    db.prepare(`INSERT INTO posts (user_id, category, title, content, media_url, media_type, visibility, group_id, likes_count, comments_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      u2, 'news', 'قافلة الكشف المبكر والضغط والسكر بالوحدة الصحية الجمعة القادمة',
      'تستقبل العيادات المتعاونة والوحدة الصحية أهالي برهمتوش من 9 صباحًا حتى 3 عصرًا لإجراء فحوصات مجانية بالتنسيق مع معمل النيل.',
      '/src/assets/images/barhamtosh_clinic_care_1796603194638.jpg', 'image', 'village', null, 41, 1
    );

    // Stores & Restaurants & Products
    const st1 = db.prepare(`INSERT INTO stores (owner_user_id, name, category, description, address, prep_time_min, verification_level, cover_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      u8, 'سوق الخير — برهمتوش', 'سوبرماركت وخضار', 'منتجات طازجة، ألبان، مخبوزات بلدية، وحبوب ومواد تموينية.', 'ميدان المسجد الكبير', 20, 'verified_activity', '/src/assets/images/barhamtosh_market_showcase_1796603193983.jpg'
    ).lastInsertRowid as number;
    const st2 = db.prepare(`INSERT INTO stores (owner_user_id, name, category, description, address, prep_time_min, verification_level, cover_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      u8, 'مطبخ ومشويات الريف — برهمتوش', 'مطاعم وطعام', 'وجبات ساخنة، مشويات، فطير مشلتت، وطلبات سريعة مع إضافات مخصصة.', 'شارع البحر الرئيسي', 30, 'verified_activity', '/src/assets/images/barhamtosh_market_showcase_1796603193983.jpg'
    ).lastInsertRowid as number;
    const st3 = db.prepare(`INSERT INTO stores (owner_user_id, name, category, description, address, prep_time_min, verification_level, cover_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      u3, 'صيدلية الشفاء الحديثة', 'صيدليات', 'مستلزمات طبية، عناية بالطفل، وفيتامينات معتمدة.', 'شارع المستوصف', 15, 'licensed_verified', '/src/assets/images/barhamtosh_clinic_care_1796603194638.jpg'
    ).lastInsertRowid as number;

    const insProd = db.prepare(`INSERT INTO products (store_id, name, category, description, price, discount_price, stock, unit, addons_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insProd.run(st1, 'سبت خضار طازج (طماطم + خيار + جرجير + بطاطس)', 'خضار وفاكهة', 'قطفة الصباح من مزارع برهمتوش', 85, 75, 40, 'سبت 4 كجم', '[]');
    insProd.run(st1, 'زيت زيتون بكر معصور على البارد 500 مل', 'بقالة', 'تعبئة فاخرة صالحة لهدايا الأهل', 240, null, 25, 'زجاجة', '[]');
    insProd.run(st1, 'خبز بلدي وأسمر طازج (10 أرغفة)', 'مخبوزات', 'مخبوز صباحًا', 25, null, 80, 'ربطة', '[]');
    insProd.run(st2, 'فطير مشلتت بالسمن البلدي (حجم عائلي)', 'مطاعم', 'مخبوز على الطريقة الريفية الأصيلة', 160, 145, 20, 'فطيرة', '["عسل نحل (+25 ج.م)","جبنة قديمة (+20 ج.م)","قشطة بلدي (+30 ج.م)"]');
    insProd.run(st2, 'وجبة كفتة ومشويات ريفية مع أرز وسلطات', 'مطاعم', 'تجهيز فوري خلال 25 دقيقة', 195, null, 30, 'وجبة', '["طحينة إضافية (+10 ج.م)","خبز محمص (+10 ج.م)"]');
    insProd.run(st3, 'جهاز قياس ضغط رقمي منزلي معتمد', 'أجهزة طبية', 'ضمان سنتين وشاشة واضحة لكبار السن', 950, 890, 8, 'جهاز', '[]');

    // Transport Request with Driver Bid (strictly driver-determined fare!)
    const tr1 = db.prepare(`INSERT INTO transport_requests (request_code, passenger_user_id, vehicle_type, origin, destination, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
      'TRP-2041', u1, 'car', 'مدخل برهمتوش الشرقي', 'محطة السنبلاوين', 'راكبان مع حقيبة سفر', 'open'
    ).lastInsertRowid as number;
    db.prepare(`INSERT INTO driver_bids (transport_request_id, driver_user_id, proposed_fare, eta_minutes, note) VALUES (?, ?, ?, ?, ?)`).run(
      tr1, u9, 65, 6, 'سيارة مكيفة جاهزة عند الموقف — الأجرة المقترحة 65 ج.م'
    );

    // Sample Roshetty Prescription (AES-256-GCM Encrypted clinical details) & Tahalilty Lab Request
    db.prepare(`
      INSERT INTO prescriptions (rx_code, doctor_profile_id, doctor_user_id, patient_user_id, patient_barhamtosh_id, diagnosis_encrypted, medications_encrypted, instructions, shared_pharmacy_profile_id, patient_share_consent, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'RX-80112', pDoctor, u2, u1, 'BT-100025',
      encryptSensitiveJson({ diagnosis: 'التهاب بسيط بالحلق وإجهاد موسمي', notes: 'متابعة خلال 5 أيام عند الحاجة' }),
      encryptSensitiveJson([
        { name: 'باراسيتامول 500 مجم', dosage: 'قرص كل 8 ساعات عند اللزوم', duration: '5 أيام' },
        { name: 'فيتامين سي وزنك', dosage: 'قرص واحد بعد الغداء يوميًا', duration: '14 يومًا' }
      ]),
      'شرب سوائل دافئة والراحة التامة', pPharmacy, 1, 'shared_with_pharmacy'
    );

    db.prepare(`
      INSERT INTO lab_requests (lab_code, doctor_profile_id, patient_user_id, patient_barhamtosh_id, lab_profile_id, test_categories_json, custom_tests, sample_status, results_encrypted, specialist_approved_by, approved_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'LAB-30510', pDoctor, u1, 'BT-100025', pLab,
      JSON.stringify(['صورة دم كاملة (CBC)', 'سكر صائم (FBS)', 'وظائف كبد وكلى']),
      'فيتامين د عند اللزوم',
      'verified',
      encryptSensitiveJson([
        { test: 'الهيموجلوبين (Hb)', value: '14.2', unit: 'g/dL', range: '13.5 - 17.5', flag: 'طبيعي' },
        { test: 'سكر صائم (FBS)', value: '92', unit: 'mg/dL', range: '70 - 100', flag: 'طبيعي' },
        { test: 'ALT / AST', value: '24 / 21', unit: 'U/L', range: 'حتى 40', flag: 'طبيعي' }
      ]),
      'د. هشام نصر — أخصائي التحاليل الطبية',
      new Date().toISOString()
    );

    // Map Locations around Barhamtosh (30.8652, 31.4648)
    const insMap = db.prepare(`INSERT INTO map_locations (category, name, street_or_district, house_number, description, lat, lng, owner_user_id, owner_name_consent, verification_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insMap.run('mosque', 'المسجد الكبير ببرهمتوش', 'ميدان المسجد الكبير', null, 'المسجد المركزي وساحة المناسبات بالقرية', 30.8652, 31.4648, null, 0, 'verified');
    insMap.run('school', 'مدرسة برهمتوش الإعدادية المشتركة', 'شارع المدارس', null, 'المجمع التعليمي الإعدادي', 30.8669, 31.4629, u5, 1, 'verified');
    insMap.run('clinic', 'الوحدة الصحية وعيادة د. منى', 'شارع المستوصف', '12', 'خدمات الرعاية الصحية الأولية والباطنة', 30.8641, 31.4662, u2, 1, 'verified');
    insMap.run('pharmacy', 'صيدلية الشفاء الحديثة', 'شارع المستوصف', '14', 'صرف روشتتي ومستلزمات طبية', 30.8639, 31.4666, u3, 1, 'verified');
    insMap.run('shop', 'سوق الخير للمواد الغذائية', 'ميدان المسجد الكبير', '4', 'متجر بقالة وخضار وتوصيل منزلي', 30.8655, 31.4651, u8, 1, 'verified');
    insMap.run('home', 'منزل عائلة المحمدي (مسجل بموافقة المالك)', 'حارة النخيل الشرقية', '22', 'نقطة استدلال سكنية لتسهيل التوصيل والطوارئ', 30.8647, 31.4637, u1, 1, 'verified');
    insMap.run('utility', 'موقف سيارات السنبلاوين والمنصورة', 'المدخل الشرقي على الترعة', null, 'نقطة تجمع المواصلات والخطوط الخارجية', 30.8661, 31.4682, null, 0, 'verified');

    // Complaints & Field Operations
    const cmp1 = db.prepare(`INSERT INTO complaints (tracking_code, reporter_user_id, category, title, description, location_text, lat, lng, status, assigned_team, resolution_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      'CMP-1042', u1, 'lighting', 'عطل في كشافين بطريق المدرسة الإعدادية',
      'إظلام جزئي بالقرب من بوابة المدرسة مساءً مما يؤثر على حركة الطلاب والأهالي.',
      'شارع المدارس — أمام البوابة الشرقية', 30.8667, 31.4631, 'in_progress', 'فريق الصيانة والطوارئ الميداني', 'تمت المعاينة وجارٍ استبدال الكشافات'
    ).lastInsertRowid as number;
    db.prepare(`INSERT INTO field_operations (complaint_id, team_name, lead_user_id, location_text, materials_used, expense_amount, started_at, report_summary, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      cmp1, 'فريق الصيانة والطوارئ الميداني', u6, 'شارع المدارس', '2 كشاف LED 100W + كابل عزل', 850, new Date().toISOString(), 'تركيب الكشاف الأول وجارٍ اختبار التوصيل', 'active'
    );

    // Public Assets
    db.prepare(`INSERT INTO public_assets (asset_code, asset_type, name, location_text, condition_status, last_maintenance_at, notes, updated_by_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      'AST-LGT-018', 'أعمدة إنارة', 'خط إنارة المدخل الشرقي (18 عمود LED)', 'طريق الترعة — المدخل الشرقي', 'good', '2026-11-28', 'تمت المراجعة الدورية بدون أعطال', u6
    );
    db.prepare(`INSERT INTO public_assets (asset_code, asset_type, name, location_text, condition_status, last_maintenance_at, notes, updated_by_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      'AST-FAC-003', 'مرفق عام', 'مركز شباب وملاعب برهمتوش', 'القطاع الغربي', 'needs_maintenance', '2026-10-12', 'يحتاج صيانة جزئية لسور الملعب الخماسي', u6
    );

    // Development Fund (Community Fund - NOT a bank)
    const prj1 = db.prepare(`
      INSERT INTO development_fund_projects (project_code, title, category, description, target_budget, raised_amount, spent_amount, status, technical_review_note, financial_review_note, trustee_approved, created_by_user_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'FND-2026-01', 'إنارة وتأمين طريق المدارس بالطاقة الشمسية', 'البنية التحتية',
      'تركيب 12 وحدة إنارة شمسية مستقلة لتأمين مرور الطلاب والمشاة ليلاً. صندوق تنمية برهمتوش صندوق مجتمعي للتكافل التنموي وليس بنكًا مصرفيًا.',
      45000, 31500, 18200, 'in_execution',
      'اعتماد المقايسة الفنية بواسطة م. كريم عادل',
      'مراجعة عروض الأسعار والفواتير بواسطة اللجنة المالية',
      1, u6
    ).lastInsertRowid as number;
    db.prepare(`INSERT INTO fund_contributions (project_id, contributor_user_id, contributor_label, amount, receipt_code) VALUES (?, ?, ?, ?, ?)`).run(
      prj1, u1, 'مساهمة مجتمعية — أهالي الحارة الشرقية', 15000, 'RCP-9001'
    );
    db.prepare(`INSERT INTO fund_contributions (project_id, contributor_user_id, contributor_label, amount, receipt_code) VALUES (?, ?, ?, ?, ?)`).run(
      prj1, u8, 'مشاركة مغتربي برهمتوش', 16500, 'RCP-9002'
    );
    db.prepare(`INSERT INTO fund_expenses (project_id, title, amount, invoice_ref, approved_by) VALUES (?, ?, ?, ?, ?)`).run(
      prj1, 'شراء 6 وحدات كشاف شمسي مع أعمدة التثبيت (دفعة أولى)', 18200, 'INV-SOL-412', 'اللجنة المالية ومجلس الأمناء'
    );

    // Events & Verified Alerts
    const insEvent = db.prepare(`INSERT INTO events_alerts (kind, title, body, target_area, event_date, source_name, is_urgent, approved_by_admin, author_user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    insEvent.run('health_campaign', 'قافلة الكشف المبكر بالوحدة الصحية', 'فحص ضغط وسكر وصحة الأسرة مجانًا يوم الجمعة من 9 صباحًا.', 'قرية برهمتوش', '2026-12-11', 'إدارة الخدمات الصحية', 0, 1, u2);
    insEvent.run('weather', 'تنبيه طقس موثق: شبورة مائية صباحية على طرق الدقهلية', 'يرجى توخي الحذر على طريق برهمتوش — السنبلاوين من 5 فجرًا حتى 8 صباحًا (المصدر: الهيئة العامة للأرصاد الجوية).', 'طريق برهمتوش — السنبلاوين', '2026-12-07', 'الهيئة العامة للأرصاد (معتمد إداريًا)', 1, 1, u1);
    insEvent.run('sports', 'بطولة دوري مراكز الشباب — برهمتوش', 'مباراة الافتتاح بين فريق شباب برهمتوش وفريق طوخ الأقلام الساعة 4 عصرًا.', 'مركز شباب برهمتوش', '2026-12-12', 'قسم الرياضة والشباب', 0, 1, u1);

    // Real Estate, Jobs, Agriculture, Innovations, Community Modules (Daily Services, Takaful, Lost & Found, Sports, Expats, Radio/Archive, Investment, Elderly)
    db.prepare(`INSERT INTO real_estate_listings (owner_user_id, property_type, listing_type, title, description, area_sqm, price, location_text, exact_address_approved) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      u1, 'apartment', 'rent', 'شقة تشطيب حديث للإيجار العائلي — 3 غرف', 'دور ثانٍ علوي، واجهة بحرية، عداد كهرباء ومياه مستقل، قريبة من المدارس.', 135, 3200, 'منطقة المدارس — برهمتوش (العنوان التفصيلي بعد طلب المعاينة)', 0
    );
    db.prepare(`INSERT INTO real_estate_listings (owner_user_id, property_type, listing_type, title, description, area_sqm, price, location_text, exact_address_approved) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      u6, 'land', 'sale', 'قطعة أرض بناء مسجلة بواجهة 12 متر', 'مراجعة هندسية كاملة متوفرة عبر مركز المهندسين، شوارع مرصوفة.', 180, 950000, 'الامتداد الشرقي — برهمتوش', 1
    );

    db.prepare(`INSERT INTO jobs (employer_user_id, title, category, job_type, description, salary_range, location, is_training) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      u8, 'مساعد مبيعات وتجهيز طلبات (دوام كامل)', 'تجارة ومبيعات', 'full_time', 'العمل في سوق الخير لتنظيم المخزون وتجهيز طلبات المنصة.', '4,500 - 5,500 ج.م', 'ميدان المسجد الكبير — برهمتوش', 0
    );
    db.prepare(`INSERT INTO jobs (employer_user_id, title, category, job_type, description, salary_range, location, is_training) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      u6, 'تدريب عملي لطلاب وخريجي الهندسة المدنية والعمارة', 'هندسة وتدريب', 'training', 'تدريب ميداني على الرفع المساحي ومراجعة الرسومات الإنشائية.', 'تدريب معتمد + مكافأة انتقال', 'مكتب م. كريم — برهمتوش', 1
    );

    db.prepare(`INSERT INTO agriculture_listings (user_id, listing_kind, title, crop_or_item, quantity, indicative_price, unit, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      u1, 'crop_sale', 'أرز شعير رفيع عالي الجودة — حصاد الموسم', 'أرز شعير', '8 طن', 16500, 'طن', 'سعر استرشادي قابل للتفاوض المباشر مع التجار'
    );
    db.prepare(`INSERT INTO agriculture_listings (user_id, listing_kind, title, crop_or_item, quantity, indicative_price, unit, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      u7, 'irrigation_service', 'تجهيز وصيانة شبكات الري بالتنقيط والطلمبات الشمسية', 'خدمات ري', 'حسب المساحة', 1200, 'معاينة وتركيب', 'تنفيذ فوري في جميع أحواض برهمتوش'
    );

    db.prepare(`INSERT INTO innovations (innovator_user_id, title, field, stage, summary, support_needed, ip_hash, privacy_level, funding_requested, mentor_profile_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      u10, 'وحدة تحكم ذكية للري بالطاقة الشمسية عبر حساسات الرطوبة', 'الزراعة الذكية والطاقة', 'prototype',
      'جهاز منخفض التكلفة يقلل هدر مياه الري بنسبة 35% ويعمل بدون شبكة كهرباء.', 'تمويل تجريبي لـ 5 وحدات + إشراف هندسي كهربائي',
      sha256Hex('solar-irrigation-barhamtosh-2026'), 'public', 25000, pEngineer
    );

    const insMod = db.prepare(`INSERT INTO community_modules (module_key, title, subtitle, details, contact_label, metadata_json, created_by_user_id) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    insMod.run('daily_services', 'مكتب خدمات برهمتوش الرقمي (اتصالات وفواتير)', 'شحن رصيد وإنترنت وفواتير عبر مزودي الدفع المرخصين', 'متاح من 9 صباحًا حتى 10 مساءً. لا ينفذ التطبيق الدفع بنفسه إلا عبر مزود مرخص.', 'ميدان المسجد الكبير', '{"provider":"فوري / أمان المعتمد محليًا"}', u8);
    insMod.run('takaful', 'مبادرة سلة الغذاء الشهرية للأسر المستحقة', 'جمعية تنمية برهمتوش الأهلية', 'توثيق شفاف للتبرعات العينية والمالية مع حفظ سرية بيانات الأسر المستفيدة بالكامل.', 'تواصل عبر نظام التكافل السري', '{"beneficiaryPrivacy":"protected"}', u1);
    insMod.run('lost_found', 'مفقود: مفاتيح سيارة ومعها ميدالية جلدية بنية', 'ميدان المسجد الكبير — صباح اليوم', 'يرجى التواصل عبر نظام المحادثة المحمي دون كشف رقم الهاتف.', 'تواصل محمي داخل التطبيق', '{"type":"lost"}', u1);
    insMod.run('sports', 'بطولة برهمتوش الشتوية لكرة القدم (تحت 20 سنة)', 'مركز شباب برهمتوش — كل جمعة وسبت', 'التسجيل بموافقة ولي الأمر لمن هم دون 18 عامًا مع الفحص الرياضي الأساسي.', 'إدارة الشباب والرياضة', '{"ageLimit":"15-20"}', u1);
    insMod.run('expats', 'برنامج هدايا المغتربين للأهل في برهمتوش', 'إرسال هدايا ومستلزمات عبر متاجر القرية الموثقة', 'يتيح لأبناء برهمتوش بالخارج طلب هدايا أو مواد غذائية تصل للأهل مع إثبات تسليم مصور.', 'متاجر برهمتوش الموثقة', '{"region":"الدقهلية - الخارج"}', u8);
    insMod.run('radio_archive', 'إذاعة برهمتوش المحلية وأرشيف صور الستينيات', 'نشرة صوتية أسبوعية + أرشيف تاريخي موثق', 'توثيق تاريخ العمدية والمدرسة الأولى وطاحونة برهمتوش بمراجعة حقوق النشر.', 'لجنة التراث والإذاعة', '{"duration":"12 دقيقة"}', u5);
    insMod.run('investment', 'فرصة شراكة: وحدة تجفيف وتعبئة خضروات مجففة', 'مشروع إنتاجي صغير للشباب والمزارعين', 'دراسة جدوى أولية متاحة للمراجعة الفنية والمالية مع مركز الفرص.', 'مركز الفرص والاستثمار', '{"estimatedCapital":"180,000 ج.م"}', u6);
    insMod.run('elderly', 'خدمة الرعاية المنزلية وتوصيل الأدوية لكبار السن وذوي الإعاقة', 'فريق متطوعي الرعاية والتأهيل', 'زيارات منزلية مجدولة ومساعدة في الوصول والاحتياجات الطبية بالتنسيق مع العيادة.', 'أولوية قصوى — طلب فوري', '{"accessibility":"wheelchair_friendly"}', u2);
    insMod.run('volunteers', 'حملة تشجير مدخل برهمتوش وطلاء أسوار المدارس', 'بنك المتطوعين — 28 متطوعًا مسجلًا', 'ساعات تطوع موثقة وتوزيع فرق العمل حسب التخصص.', 'بنك المتطوعين', '{"hoursLogged":142}', u1);

    // Support Ticket & Dispute & Reviews
    db.prepare(`INSERT INTO support_tickets (ticket_code, user_id, category, subject, description, status, admin_reply) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
      'TKT-401', u1, 'استفسار توثيق', 'كيفية رفع شهادة مزاولة المهنة لتفعيل شارة التوثيق', 'أرغب في معرفة المستندات المطلوبة لترقية ملف النشاط.', 'resolved', 'يتم رفع صورة الترخيص من تبويب (حسابي > ملفات النشاط) وتتم مراجعتها خلال 24 ساعة.'
    );
    db.prepare(`INSERT INTO disputes (dispute_code, opener_user_id, dispute_type, reference_code, summary, evidence_note, status, admin_decision) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
      'DSP-202', u1, 'order_delivery', 'ORD-SAMPLE-1', 'تأخر توصيل طلب 40 دقيقة عن الوقت المتوقع', 'تم إرفاق توقيت الطلب والمحادثة', 'resolved', 'تم تعويض العميل بإعفاء من رسوم التوصيل وتنبيه المندوب إداريًا (لا يبت التطبيق في نزاعات قانونية رسمية).'
    );

    // CMS Dynamic Configuration (Editable from Admin without code changes)
    const defaultHomepageConfig = {
      heroBannerTitle: 'برهمتوش في منصة رقمية واحدة',
      heroBannerSubtitle: 'الخدمات اليومية، السوق المحلي، الصحة، المواصلات، الخريطة التفاعلية، وتنمية القرية بهوية رقمية موحدة.',
      announcements: [
        'قافلة الكشف المبكر بالوحدة الصحية يوم الجمعة من 9 صباحًا حتى 3 عصرًا.',
        'تسجيل المنازل على خريطة برهمتوش متاح مجانًا وبموافقة المالك.'
      ],
      sections: [
        { id: 'weather', title: 'الطقس والتنبيهات الموثوقة', visible: true, order: 1 },
        { id: 'quick_services', title: 'الخدمات الأكثر استخدامًا', visible: true, order: 2 },
        { id: 'mini_map', title: 'خريطة برهمتوش المصغرة', visible: true, order: 3 },
        { id: 'news_events', title: 'أخبار القرية والمناسبات القادمة', visible: true, order: 4 },
        { id: 'market_offers', title: 'المتاجر والعروض المحلية', visible: true, order: 5 },
        { id: 'pros_transport', title: 'المدرسون والحرفيون والمواصلات', visible: true, order: 6 },
        { id: 'health_initiatives', title: 'مركز الصحة والمبادرات', visible: true, order: 7 }
      ],
      faqs: [
        { q: 'ما هو BARHAMTOSH ID وكيف أستخدمه؟', a: 'هو معرف رقمي فريد مثل BT-100025 يتيح البحث عنك واستلام الروشتات والتحاليل وحجز الخدمات دون كشف رقم هاتفك.' },
        { q: 'كيف يتم تحديد أجرة التوصيل والمواصلات؟', a: 'السائق أو المندوب هو من يحدد ويقترح الأجرة، ويقبل العميل أو يرفض، وبعد الموافقة يُثبّت السعر ولا يتغير إلا بموافقة الطرفين.' },
        { q: 'هل بياناتي الصحية (روشتتي وتحاليلتي) مرئية في المجتمع؟', a: 'لا إطلاقًا؛ البيانات الصحية مشفرة ومنفصلة تمامًا ولا تظهر في الملف الاجتماعي، وتتم مشاركتها فقط بموافقتك الصريحة.' }
      ]
    };
    db.prepare(`INSERT INTO cms_config (key, value_json) VALUES (?, ?)`).run('homepage', JSON.stringify(defaultHomepageConfig));

    // Internal Dev Task Management Board (Section 10)
    const insTask = db.prepare(`INSERT INTO dev_tasks (module_name, title, description, acceptance_criteria, affected_files, owner_name, status, test_status, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const nowIso = new Date().toISOString();
    insTask.run('المرحلة 1: الأساس والأمان', 'الحساب الموحد + OTP + BARHAMTOSH ID + RBAC', 'تسجيل موحد برقم الهاتف ورمز التحقق وتوليد معرف فريد وصلاحيات دقيقة.', 'نجاح التسجيل والتحقق ورفض منح صلاحيات رسمية تلقائيًا.', 'server/db.ts, server/security.ts, server/routes.ts', 'فريق النواة', 'completed', 'passed', nowIso);
    insTask.run('المرحلة 2: المجتمع والمحادثات', 'المنشورات والقصص والمجموعات والشات الفوري', 'منشورات نصية ومصورة وتفاعلات ومحادثات مع ردود وإرسال ملفات ورسائل تختفي مرة واحدة.', 'عمل الإعجاب والتعليق والمراسلة والخصوصية.', 'server/routes.ts, src/modules/CommunityModule.tsx', 'فريق التواصل', 'completed', 'passed', nowIso);
    insTask.run('المرحلة 3: الخدمات المهنية', 'المدرسون والحرفيون والمهندسون والوظائف', 'دليل شامل مع حجوزات وتقديم عروض أسعار وحماية القُصّر.', 'نجاح الحجز وعرض التنبيه القانوني للتراخيص الهندسية.', 'src/modules/ServicesModule.tsx', 'فريق الخدمات', 'completed', 'passed', nowIso);
    insTask.run('المرحلة 4: التجارة والحركة', 'السوق والمطاعم والمواصلات وشبكة التوصيل', 'متاجر وسلة وفواتير + تسعير المواصلات بعروض السائقين وتثبيت السعر.', 'رفض أي تغيير أحادي للأجرة بعد التثبيت والتحقق من أهلية المندوب.', 'src/modules/MarketTransportModule.tsx', 'فريق التجارة', 'completed', 'passed', nowIso);
    insTask.run('المرحلة 5: الصحة (روشتتي وتحاليلتي)', 'وصفة إلكترونية وتقارير معامل مشفرة وطباعة PDF', 'تشفير AES-256-GCM وفصل تام عن الملف الاجتماعي وسجل وصول.', 'منع الوصول غير المصرح به وإصدار تقرير قابل للطباعة PDF.', 'src/modules/HealthModule.tsx', 'فريق الصحة', 'completed', 'passed', nowIso);
    insTask.run('المرحلة 6: القرية والتنمية والخرائط', 'خريطة برهمتوش وسجل المنازل والشكاوى وصندوق التنمية', 'خريطة Leaflet تفاعلية وإضافة منزل بموافقة المالك والشفافية.', 'حفظ الإحداثيات وتتبع الشكاوى وتدقيق صندوق التنمية.', 'src/modules/VillageMapModule.tsx', 'فريق التنمية', 'completed', 'passed', nowIso);
    insTask.run('المرحلة 7: المساعد الذكي والإدارة', 'مساعد برهمتوش الذكي + CMS + 17 لوحة تحكم', 'مساعد يعتمد على بيانات المنصة فقط مع لوحات متخصصة واختبارات شاملة.', 'اختبار جميع الحالات الناجحة والفاشلة وتوافق البناء.', 'server/ai.ts, src/modules/AdminDashboardsModule.tsx', 'فريق الذكاء والإدارة', 'completed', 'passed', nowIso);
  });

  trx();
  seedInvoicingDefaults();
  seedNewsAndDeliveryDefaults();
  seedArchitectureAndInnovationsDefaults();
}

export function seedInvoicingDefaults() {
  const seqCount = (db.prepare('SELECT COUNT(*) as cnt FROM invoice_sequences').get() as { cnt: number }).cnt;
  if (seqCount > 0) return;

  const year = new Date().getFullYear();
  db.prepare(`INSERT INTO invoice_sequences (prefix, year, current_number, padding, format_template) VALUES (?, ?, ?, ?, ?)`).run(
    'INV',
    year,
    3,
    4,
    '{PREFIX}-{YEAR}-{SEQ}'
  );

  // Global admin default settings row (provider_user_id IS NULL)
  db.prepare(`
    INSERT INTO invoice_settings (provider_user_id, tax_enabled, default_tax_rate, tax_registration_number, payment_methods_json, template_theme, terms_text, provider_invoicing_enabled, eta_environment)
    VALUES (NULL, 0, 14, '', ?, 'royal_navy_gold', ?, 1, 'preprod_sandbox')
  `).run(
    JSON.stringify(['cash', 'bank_transfer', 'e_wallet', 'in_app_gateway']),
    'تسري هذه الفاتورة الإلكترونية ضمن معاملات منصة برهمتوش، ويُرجى مطابقة رمز التحقق QR قبل السداد.'
  );

  const uCustomer = db.prepare(`SELECT id, barhamtosh_id, name, phone FROM users WHERE barhamtosh_id = 'BT-100025'`).get() as
    | { id: number; barhamtosh_id: string; name: string; phone: string }
    | undefined;
  const uCraft = db.prepare(`SELECT id, barhamtosh_id, name, phone FROM users WHERE barhamtosh_id = 'BT-100031'`).get() as
    | { id: number; barhamtosh_id: string; name: string; phone: string }
    | undefined;
  const uEng = db.prepare(`SELECT id, barhamtosh_id, name, phone FROM users WHERE barhamtosh_id = 'BT-100030'`).get() as
    | { id: number; barhamtosh_id: string; name: string; phone: string }
    | undefined;

  if (!uCustomer || !uCraft || !uEng) return;

  const craftProfile = db.prepare(`SELECT id, display_name, service_areas FROM activity_profiles WHERE user_id = ? LIMIT 1`).get(uCraft.id) as
    | { id: number; display_name: string; service_areas: string }
    | undefined;
  const engProfile = db.prepare(`SELECT id, display_name, service_areas FROM activity_profiles WHERE user_id = ? LIMIT 1`).get(uEng.id) as
    | { id: number; display_name: string; service_areas: string }
    | undefined;

  const trx = db.transaction(() => {
    const insInv = db.prepare(`
      INSERT INTO invoices (
        invoice_number, qr_token, provider_user_id, provider_profile_id, provider_display_name, provider_barhamtosh_id,
        provider_phone, provider_address, provider_tax_reg_number,
        customer_user_id, customer_name, customer_phone, customer_barhamtosh_id, customer_address,
        service_category, subtotal, discount_amount, additional_fees, tax_rate, tax_amount, total_amount,
        paid_amount, remaining_amount, status, due_date, issued_at, tax_classification, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insItem = db.prepare(`
      INSERT INTO invoice_items (invoice_id, item_type, service_name, description, quantity, unit_price, execution_duration, line_total)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insPay = db.prepare(`
      INSERT INTO invoice_payments (invoice_id, receipt_number, amount, payment_method, reference_note, recorded_by_user_id, paid_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const insAudit = db.prepare(`
      INSERT INTO invoice_audit_logs (invoice_id, actor_user_id, action, previous_status, new_status, details)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const insTax = db.prepare(`
      INSERT INTO invoice_tax_records (invoice_id, tax_authority, tax_reg_number, submission_status, digital_signature_status)
      VALUES (?, 'ETA_EGYPT', '', 'not_submitted', 'pending_token')
    `);

    const nowIso = new Date().toISOString();
    const nextWeek = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 2 * 86400_000).toISOString().slice(0, 10);

    // 1. Paid invoice (Mahmoud Craft -> Ahmed Citizen)
    const inv1 = insInv.run(
      `INV-${year}-0001`, sha256Hex(`QR-INV-${year}-0001`).slice(0, 24),
      uCraft.id, craftProfile?.id ?? null, craftProfile?.display_name || uCraft.name, uCraft.barhamtosh_id,
      uCraft.phone, craftProfile?.service_areas || 'برهمتوش', '',
      uCustomer.id, uCustomer.name, uCustomer.phone, uCustomer.barhamtosh_id, 'حارة النخيل الشرقية — برهمتوش',
      'صيانة كهربائية', 650, 50, 0, 0, 0, 600, 600, 0, 'paid', nextWeek, nowIso, 'internal_platform', 'تمت الصيانة والتشغيل بالكامل'
    ).lastInsertRowid as number;
    insItem.run(inv1, 'service', 'تركيب لوحة حماية كهربائية 12 خط', 'شامل قواطع أمان أوتوماتيك', 1, 500, '3 ساعات', 500);
    insItem.run(inv1, 'manual', 'أسلاك وملحقات تثبيت إضافية', 'خامات مساعدة', 1, 150, 'مع التركيب', 150);
    insPay.run(inv1, `PAY-${year}-0001`, 600, 'cash', 'استلام نقدي كامل بعد التشغيل', uCraft.id, nowIso);
    insAudit.run(inv1, uCraft.id, 'INVOICE_ISSUED_AND_PAID', 'draft', 'paid', 'إصدار وتحصيل كامل');
    insTax.run(inv1);

    // 2. Partially Paid invoice (Eng Karim -> Ahmed Citizen)
    const inv2 = insInv.run(
      `INV-${year}-0002`, sha256Hex(`QR-INV-${year}-0002`).slice(0, 24),
      uEng.id, engProfile?.id ?? null, engProfile?.display_name || uEng.name, uEng.barhamtosh_id,
      uEng.phone, engProfile?.service_areas || 'برهمتوش', 'TX-312-998-401',
      uCustomer.id, uCustomer.name, uCustomer.phone, uCustomer.barhamtosh_id, 'برهمتوش',
      'استشارة وهندسة', 2500, 0, 200, 0, 0, 2700, 1200, 1500, 'partially_paid', nextWeek, nowIso, 'internal_platform', 'دفعة مقدمة والباقي عند تسليم اللوحات'
    ).lastInsertRowid as number;
    insItem.run(inv2, 'service', 'رفع مساحي وتصميم معماري مبدئي', 'قطع أرض سكنية 180 م²', 1, 2500, '5 أيام عمل', 2500);
    insPay.run(inv2, `PAY-${year}-0002`, 1200, 'bank_transfer', 'تحويل بنكي دفعة أولى', uEng.id, nowIso);
    insAudit.run(inv2, uEng.id, 'INVOICE_PARTIAL_PAYMENT', 'issued', 'partially_paid', 'تحصيل 1200 ج.م من 2700 ج.م');
    insTax.run(inv2);

    // 3. Overdue invoice (Mahmoud Craft -> Ahmed Citizen)
    const inv3 = insInv.run(
      `INV-${year}-0003`, sha256Hex(`QR-INV-${year}-0003`).slice(0, 24),
      uCraft.id, craftProfile?.id ?? null, craftProfile?.display_name || uCraft.name, uCraft.barhamtosh_id,
      uCraft.phone, craftProfile?.service_areas || 'برهمتوش', '',
      uCustomer.id, uCustomer.name, uCustomer.phone, uCustomer.barhamtosh_id, 'حارة النخيل الشرقية — برهمتوش',
      'سباكة وصيانة', 420, 0, 30, 0, 0, 450, 0, 450, 'overdue', yesterday, nowIso, 'internal_platform', 'يرجى السداد خلال أقرب وقت'
    ).lastInsertRowid as number;
    insItem.run(inv3, 'service', 'صيانة خط مياه رئيسي وتغيير محبس', 'مراجعة ضغط الخط', 1, 420, 'ساعتان', 420);
    insAudit.run(inv3, uCraft.id, 'INVOICE_ISSUED', 'draft', 'issued', 'فاتورة مستحقة متجاوزة الموعد');
    insTax.run(inv3);

    db.prepare(`INSERT INTO dev_tasks (module_name, title, description, acceptance_criteria, affected_files, owner_name, status, test_status, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      'المرحلة 8: الفواتير الإلكترونية المركزية',
      'نظام الفواتير الإلكترونية لمقدمي الخدمات والعملاء والإدارة وETA',
      'وحدة فواتير مركزية بـ 9 جداول، ترقيم تسلسلي، تحصيل جزئي وكلي، تحقق QR خاص، إشعارات تصحيح، وتكامل استعدادي مع الضرائب.',
      'اجتياز جميع اختبارات الإصدار والتحصيل والخصوصية وتوافق التصميم والطباعة.',
      'server/invoices.ts, server/db.ts, src/modules/InvoicingModule.tsx',
      'فريق المالية والمنصة',
      'completed',
      'passed',
      nowIso
    );
  });

  trx();
}

export function seedNewsAndDeliveryDefaults() {
  // 1. Ensure default delivery pricing config row
  db.prepare(`
    INSERT OR IGNORE INTO delivery_pricing_config (id, base_fee, per_km_rate, express_multiplier, min_fee, avg_speed_kmh)
    VALUES (1, 10, 5, 1.35, 12, 22)
  `).run();

  const uCitizen = db.prepare(`SELECT id FROM users WHERE barhamtosh_id = 'BT-100025'`).get() as { id: number } | undefined;
  const uDoctor = db.prepare(`SELECT id FROM users WHERE barhamtosh_id = 'BT-100026'`).get() as { id: number } | undefined;
  const uEng = db.prepare(`SELECT id FROM users WHERE barhamtosh_id = 'BT-100030'`).get() as { id: number } | undefined;
  const uStore = db.prepare(`SELECT id FROM users WHERE barhamtosh_id = 'BT-100032'`).get() as { id: number } | undefined;
  const uDriver = db.prepare(`SELECT id FROM users WHERE barhamtosh_id = 'BT-100033'`).get() as { id: number } | undefined;
  const uInnovator = db.prepare(`SELECT id FROM users WHERE barhamtosh_id = 'BT-100034'`).get() as { id: number } | undefined;

  if (!uCitizen || !uDriver) return;

  // 2. Seed courier live status for adult-certified courier
  db.prepare(`
    INSERT OR IGNORE INTO courier_live_status (user_id, is_online, vehicle_type, current_lat, current_lng, heading, rating_avg, rating_count, completed_trips)
    VALUES (?, 1, 'motorcycle', 30.8654, 31.4650, 45, 4.9, 41, 41)
  `).run(uDriver.id);

  // 3. Seed sample news articles if empty
  const newsCount = (db.prepare(`SELECT COUNT(*) as cnt FROM news_articles`).get() as { cnt: number }).cnt;
  if (newsCount === 0) {
    const insNews = db.prepare(`
      INSERT INTO news_articles (
        slug, category, title, summary, content, cover_image_url,
        author_user_id, editor_user_id, source_name, source_url, source_verified,
        editorial_status, is_featured, is_breaking, views_count, published_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const nowIso = new Date().toISOString();

    insNews.run(
      'eastern-canal-solar-lighting-phase-1',
      'village_news',
      'انطلاق المرحلة الثانية لتطوير إنارة طريق ترعة برهمتوش بالطاقة الشمسية',
      'تركيب 18 عمود إنارة LED موفر للطاقة على امتداد المدخل الشرقي بالتعاون مع صندوق تنمية برهمتوش والفرق الميدانية.',
      'أعلنت اللجنة الميدانية وصندوق تنمية برهمتوش عن استكمال تركيب الدفعة الأولى من أعمدة الإنارة الشمسية على طريق المدخل الشرقي وطريق المدارس، مع توثيق إحداثيات كل عمود في سجل الممتلكات العامة على الخريطة التفاعلية للقرية. وأوضح المهندس المشرف كريم عادل أن المرحلة الثانية ستشمل محيط الوحدة الصحية ومدخل الحارة الشرقية خلال الأسبوع المقبل بمتابعة مالية وفنية معلنة في لوحة الشفافية.',
      '/src/assets/images/barhamtosh_hero_panorama_1796603193183.jpg',
      uEng?.id ?? uCitizen.id,
      uEng?.id ?? uCitizen.id,
      'صندوق تنمية برهمتوش واللجنة الميدانية',
      'https://barhamtosh.local/sources/fund-fnd-2026-01',
      1,
      'published',
      1,
      0,
      342,
      nowIso
    );

    insNews.run(
      'morning-fog-official-weather-alert',
      'official_alerts',
      'تنبيه مروري وجوي موثق: شبورة مائية كثيفة على طريق برهمتوش – السنبلاوين فجرًا',
      'يرجى من السائقين ومندوبي التوصيل تهدئة السرعة بين الخامسة والثامنة صباحًا مع تشغيل أضواء الضباب.',
      'وفق النشرة الصادرة عن الهيئة العامة للأرصاد الجوية والمعتمدة إداريًا عبر غرفة متابعة برهمتوش، تتكون شبورة مائية صباحية كثيفة على الطرق الزراعية المؤدية إلى السنبلاوين والمنصورة. نوصي السائقين ومندوبي التوصيل بالالتزام بالسرعات الآمنة ومضاعفة مسافة الأمان حتى انقشاع الشبورة.',
      null,
      uCitizen.id,
      uCitizen.id,
      'الهيئة العامة للأرصاد الجوية (اعتماد إداري)',
      'https://ema.gov.eg',
      1,
      'published',
      0,
      1,
      518,
      nowIso
    );

    insNews.run(
      'health-caravan-friday-primary-care',
      'services_utilities',
      'قافلة الكشف المبكر عن الضغط والسكري بالوحدة الصحية ببرهمتوش الجمعة القادمة',
      'فحوصات مجانية بالتعاون مع عيادة د. منى عبد العزيز ومعمل النيل للتحاليل الطبية من التاسعة صباحًا.',
      'تستقبل الوحدة الصحية ببرهمتوش أهالي القرية والعزب المجاورة يوم الجمعة من الساعة 9:00 صباحًا وحتى 3:00 عصرًا لإجراء فحوصات الضغط والسكر وصحة الأسرة مجانًا. ويمكن للمواطنين استلام نتائج الفحوصات إلكترونيًا عبر تبويب تحاليلتي المشفر برقم BARHAMTOSH ID دون الحاجة للانتظار.',
      '/src/assets/images/barhamtosh_clinic_care_1796603194638.jpg',
      uDoctor?.id ?? uCitizen.id,
      uDoctor?.id ?? uCitizen.id,
      'إدارة الخدمات الصحية — برهمتوش',
      null,
      1,
      'published',
      0,
      0,
      275,
      nowIso
    );

    insNews.run(
      'solar-smart-irrigation-youth-story',
      'community_stories',
      'قصة من برهمتوش: سلمى فتحي تطور وحدة ري ذكية بالطاقة الشمسية لخدمة صغار المزارعين',
      'نموذج تجريبي يخفض استهلاك مياه الري بنسبة 35% ويعمل دون اتصال مباشر بشبكة الكهرباء.',
      'بدأت سلمى فتحي مشروعها داخل مركز مبتكري برهمتوش لتصميم حساس رطوبة منخفض التكلفة يرتبط بمضخة شمسية صغيرة في الحوض الشرقي. تم توثيق البصمة الزمنية للفكرة وحصل المشروع على توجيه هندسي من أبناء القرية لتوسيع التجربة على 5 حقول تجريبية.',
      '/src/assets/images/barhamtosh_innovation_lab_1796603194030.jpg',
      uInnovator?.id ?? uCitizen.id,
      uEng?.id ?? uCitizen.id,
      'مركز مبتكري برهمتوش — حوار موثق',
      null,
      1,
      'published',
      0,
      0,
      189,
      nowIso
    );

    insNews.run(
      'sooq-alkhair-harvest-offers',
      'verified_ads',
      'إعلان موثق: عروض الخضار الطازج والخبز البلدي مع توصيل مباشر خلال 15 دقيقة',
      'سوق الخير يطلق خدمة التوصيل الفوري بالتعاون مع مندوبي برهمتوش المعتمدين وبرمز استلام آمن.',
      'يوفر سوق الخير بميدان المسجد الكبير سلة خضار طازجة يوميًا من مزارع برهمتوش مع إمكانية التتبع المباشر لمندوب التوصيل وإصدار فاتورة إلكترونية موثقة عبر المنصة.',
      '/src/assets/images/barhamtosh_market_showcase_1796603193983.jpg',
      uStore?.id ?? uCitizen.id,
      uEng?.id ?? uCitizen.id,
      'سوق الخير — نشاط تجاري موثق',
      null,
      1,
      'published',
      0,
      0,
      144,
      nowIso
    );

    insNews.run(
      'youth-winter-football-tournament',
      'events',
      'بطولة برهمتوش الشتوية لكرة القدم بمركز الشباب — فتح باب تسجيل الفرق',
      'تقام المباريات كل جمعة وسبت تحت إشراف قسم الشباب والرياضة وبموافقة ولي الأمر للناشئين.',
      'أعلن مركز شباب برهمتوش عن جدول بطولة الشتاء لفرق الأحياء والعزب، مع توفير فرق إسعاف أولي ومتطوعين لتنظيم الحضور الجماهيري.',
      null,
      uCitizen.id,
      null,
      'مركز شباب برهمتوش',
      null,
      0,
      'pending_review',
      0,
      0,
      0,
      null
    );
  }

  // 4. Seed sample Uber-grade delivery requests if none exist
  const dlvCount = (db.prepare(`SELECT COUNT(*) as cnt FROM delivery_requests`).get() as { cnt: number }).cnt;
  if (dlvCount === 0) {
    const insDlv = db.prepare(`
      INSERT INTO delivery_requests (
        delivery_code, requester_user_id, category, pickup_point, dropoff_point, item_summary,
        status, accepted_courier_user_id, agreed_fee, pickup_lat, pickup_lng, dropoff_lat, dropoff_lng,
        distance_km, estimated_minutes, estimated_fee, payment_method, payment_status, delivery_otp_pin,
        courier_lat, courier_lng, source_module, rating_score, started_at, delivered_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const d1 = insDlv.run(
      'DLV-904120', uCitizen.id, 'pharmacy',
      'صيدلية الشفاء الحديثة — شارع المستوصف',
      'منزل عائلة المحمدي — حارة النخيل الشرقية',
      'صرف روشتة طبية ومستلزمات رعاية منزلية',
      'in_transit', uDriver.id, 16,
      30.8639, 31.4666, 30.8647, 31.4637,
      0.3, 4, 16, 'cash', 'pending', '4829',
      30.8644, 31.4651, 'pharmacy', null, new Date().toISOString(), null
    ).lastInsertRowid as number;

    db.prepare(`UPDATE courier_live_status SET active_delivery_id = ? WHERE user_id = ?`).run(d1, uDriver.id);

    const insEvt = db.prepare(`
      INSERT INTO delivery_tracking_events (delivery_id, actor_user_id, event_type, status, lat, lng, note)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insEvt.run(d1, uCitizen.id, 'created', 'open', 30.8639, 31.4666, 'تم إنشاء طلب التوصيل وحساب المسافة والرسوم');
    insEvt.run(d1, uDriver.id, 'assigned', 'assigned', 30.8654, 31.4650, 'قبل المندوب سعيد أبو المجد الطلب');
    insEvt.run(d1, uDriver.id, 'picked_up', 'picked_up', 30.8639, 31.4666, 'تم استلام الطلب من الصيدلية');
    insEvt.run(d1, uDriver.id, 'in_transit', 'in_transit', 30.8644, 31.4651, 'المندوب في الطريق إلى نقطة التسليم');

    // Also seed one open dispatch for quick pickup testing
    const d2 = insDlv.run(
      'DLV-904125', uCitizen.id, 'grocery',
      'سوق الخير — ميدان المسجد الكبير',
      'مدرسة برهمتوش الإعدادية المشتركة — شارع المدارس',
      'سبت خضار طازج + خبز بلدي طازج',
      'open', null, null,
      30.8655, 31.4651, 30.8669, 31.4629,
      0.26, 4, 12, 'cash', 'pending', '7315',
      null, null, 'market', null, null, null
    ).lastInsertRowid as number;
    insEvt.run(d2, uCitizen.id, 'created', 'open', 30.8655, 31.4651, 'طلب مفتوح بانتظار قبول المندوبين');
  }

  // 5. Seed Phase 9 Dev Task if absent
  const p9Exists = db.prepare(`SELECT id FROM dev_tasks WHERE module_name LIKE 'المرحلة 9%' LIMIT 1`).get();
  if (!p9Exists) {
    db.prepare(
      `INSERT INTO dev_tasks (module_name, title, description, acceptance_criteria, affected_files, owner_name, status, test_status, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'المرحلة 9: البوابة الإخبارية والتوصيل المتكامل',
      'هندسة المعلومات + الصفحة الإخبارية الافتراضية + نظام التوصيل Uber-Grade وWebSocket',
      'اعتماد الصفحة الإخبارية كصفحة بداية بمراجعة تحريرية ومصادر موثقة، وبناء نظام توصيل متكامل (عميل / مندوب / إدارة تشغيل) بربط API موحد وتتبع حي.',
      'اجتياز اختبارات التحرير والرقابة والتوصيل ورمز OTP والتقييم وإعادة التوزيع وبث WebSocket.',
      'docs/BARHAMTOSH_ARCHITECTURE_BLUEPRINT.md, server/news.ts, server/delivery.ts, server/ws.ts, src/modules/HomeModule.tsx, src/modules/DeliveryUberModule.tsx',
      'فريق المعمارية والتنقل',
      'completed',
      'passed',
      new Date().toISOString()
    );
  }
}

export function seedArchitectureAndInnovationsDefaults() {
  // 1. Seed all 11 mandatory engineering specialties
  const specCount = (db.prepare(`SELECT COUNT(*) as cnt FROM engineering_specialties`).get() as { cnt: number }).cnt;
  if (specCount === 0) {
    const insSpec = db.prepare(
      `INSERT INTO engineering_specialties (name_ar, name_en, description, is_active, sort_order) VALUES (?, ?, ?, 1, ?)`
    );
    const specs: Array<[string, string, string]> = [
      ['الهندسة الميكانيكية', 'Mechanical Engineering', 'تصميم الأجزاء الميكانيكية، الآلات، أنظمة الحركة، والمعدات الزراعية والصناعية.'],
      ['الهندسة الكهربائية والإلكترونية', 'Electrical & Electronics', 'تصميم الدوائر الإلكترونية، الحساسات، وحدات التحكم، وأنظمة الطاقة.'],
      ['هندسة البرمجيات', 'Software Engineering', 'تطوير التطبيقات والأنظمة السحابية والبرمجيات المدمجة.'],
      ['الذكاء الاصطناعي', 'Artificial Intelligence', 'تحليل البيانات، الرؤية الحاسوبية، والتنبؤ الذكي للمشروعات.'],
      ['الاتصالات والشبكات', 'Telecommunications & Networks', 'إنترنت الأشياء (IoT)، شبكات الاستشعار، والاتصال اللاسلكي.'],
      ['الهندسة المدنية والمعمارية', 'Civil & Architectural Engineering', 'التصميم المعماري، الإنشاءات، والبنية التحتية والرفع المساحي.'],
      ['الطاقة والبيئة', 'Energy & Environment', 'الطاقة الشمسية والمتجددة، معالجة المياه، والاستدامة البيئية.'],
      ['التصميم الصناعي', 'Industrial Design', 'تطوير الشكل الخارجي للمنتجات وتجربة الاستخدام وقابلية التصنيع.'],
      ['التصنيع والنماذج الأولية', 'Manufacturing & Prototyping', 'تنفيذ النماذج الأولية CAD/CAM، الطباعة ثلاثية الأبعاد، وخطوط الإنتاج.'],
      ['الاختبارات والجودة', 'Testing & Quality Assurance', 'اختبارات التحمل والسلامة والمعايرة ومطابقة المواصفات القياسية.'],
      ['دراسة الجدوى والتسويق الصناعي', 'Feasibility & Industrial Marketing', 'تحليل التكلفة، التسعير الصناعي، وخطة طرح المنتج بالأسواق.'],
    ];
    specs.forEach(([ar, en, desc], idx) => insSpec.run(ar, en, desc, idx + 1));
  }

  // 2. Ensure second engineer user + profile exist for multi-discipline matching
  let uEng2 = db.prepare(`SELECT id FROM users WHERE phone = '+201012345011'`).get() as { id: number } | undefined;
  if (!uEng2) {
    const id = db
      .prepare(
        `INSERT INTO users (barhamtosh_id, phone, username, name, email, role, verification_level, is_minor)
         VALUES ('BT-100035', '+201012345011', 'eng_sara_ai', 'م. سارة محمود', 'sara.eng@barhamtosh.local', 'citizen', 'licensed_verified', 0)`
      )
      .run().lastInsertRowid as number;
    uEng2 = { id };
  }

  const pEng2Existing = db
    .prepare(`SELECT id FROM activity_profiles WHERE user_id = ? AND profile_type = 'engineer' LIMIT 1`)
    .get(uEng2.id) as { id: number } | undefined;

  let pEng2Id = pEng2Existing?.id;
  if (!pEng2Id) {
    pEng2Id = db
      .prepare(
        `INSERT INTO activity_profiles (
          user_id, profile_type, display_name, specialty, bio, service_areas, hours,
          indicative_price, verification_level, license_number, is_adult_certified, rating_avg, rating_count, metadata_json
        ) VALUES (?, 'engineer', ?, ?, ?, ?, ?, ?, 'licensed_verified', 'ENG-EG-88420', 1, 4.9, 27, ?)`
      )
      .run(
        uEng2.id,
        'م. سارة محمود — هندسة البرمجيات والإلكترونيات والطاقة',
        'الهندسة الكهربائية والإلكترونية وهندسة البرمجيات',
        'تصميم الأنظمة المدمجة وإنترنت الأشياء والبرمجيات الذكية للنماذج الأولية والمشروعات الناشئة.',
        'برهمتوش · السنبلاوين · عن بُعد',
        '10:00 - 21:00',
        'استشارة أولى مجانية / مشاريع بالاتفاق',
        JSON.stringify({ remote: true })
      ).lastInsertRowid as number;
  }

  const pEng1 = db
    .prepare(`SELECT id, user_id FROM activity_profiles WHERE profile_type = 'engineer' AND user_id != ? LIMIT 1`)
    .get(uEng2.id) as { id: number; user_id: number } | undefined;

  // 3. Seed engineer_profiles_meta
  if (pEng1) {
    db.prepare(
      `INSERT OR IGNORE INTO engineer_profiles_meta (
        profile_id, specialties_json, verified_qualifications, experience_years, past_experience, portfolio_json, services_offered, remote_available
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      pEng1.id,
      JSON.stringify(['الهندسة المدنية والمعمارية', 'الطاقة والبيئة', 'التصنيع والنماذج الأولية', 'دراسة الجدوى والتسويق الصناعي']),
      'بكالوريوس الهندسة — نقابة المهندسين المصرية (ترخيص ENG-EG-77312)',
      9,
      'الإشراف على 14 مشروعًا للبنية التحتية والإنارة الشمسية والنماذج الميدانية بالدقهلية.',
      JSON.stringify([
        { title: 'مشروع إنارة طريق المدارس بالطاقة الشمسية', year: '2026', outcome: 'تنفيذ 12 وحدة مستقلة' },
        { title: 'تخطيط وحدة تجفيف وتعبئة زراعية', year: '2025', outcome: 'رفع الجدوى الفنية بنسبة 30%' },
      ]),
      'مراجعة هندسية · تصميم نماذج أولية · رفع مساحي · دراسة جدوى فنية',
      1
    );
  }

  db.prepare(
    `INSERT OR IGNORE INTO engineer_profiles_meta (
      profile_id, specialties_json, verified_qualifications, experience_years, past_experience, portfolio_json, services_offered, remote_available
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    pEng2Id,
    JSON.stringify(['الهندسة الكهربائية والإلكترونية', 'هندسة البرمجيات', 'الذكاء الاصطناعي', 'الاتصالات والشبكات', 'الاختبارات والجودة']),
    'ماجستير الأنظمة المدمجة والذكاء الاصطناعي — مهندس استشاري معتمد',
    7,
    'تطوير متحكمات الري الذكية وأنظمة مراقبة التربة وحلول البرمجيات الصناعية.',
    JSON.stringify([
      { title: 'متحكم رطوبة التربة IoT للمزارع الصغيرة', year: '2026', outcome: 'توفير 35% من استهلاك المياه' },
      { title: 'منصة اختبار جودة الدوائر الإلكترونية', year: '2025', outcome: 'تقليل الأعطال الميدانية 42%' },
    ]),
    'تصميم دوائر إلكترونية · برمجة متحكمات · ذكاء اصطناعي · اختبارات الجودة',
    1
  );

  // 4. Enrich seeded innovation with required specialties & sample collaboration workspace
  const inn = db.prepare(`SELECT id, innovator_user_id FROM innovations ORDER BY id ASC LIMIT 1`).get() as
    | { id: number; innovator_user_id: number }
    | undefined;
  if (inn) {
    db.prepare(
      `UPDATE innovations
       SET required_specialties_json = ?,
           prototype_notes = COALESCE(NULLIF(prototype_notes, ''), ?),
           funding_needs_details = COALESCE(NULLIF(funding_needs_details, ''), ?),
           manufacturing_needs_details = COALESCE(NULLIF(manufacturing_needs_details, ''), ?)
       WHERE id = ? AND required_specialties_json = '[]'`
    ).run(
      JSON.stringify(['الهندسة الكهربائية والإلكترونية', 'الطاقة والبيئة', 'التصنيع والنماذج الأولية']),
      'تم تجميع وحدة القياس الأولية بحساس رطوبة مقاوم للأملاح ولوح شمسي 40 واط.',
      'مطلوب 25,000 ج.م لتصنيع 5 نماذج اختبار ميدانية شاملة البطاريات والصناديق المعزولة.',
      'تصنيع حاوية مقاومة للرطوبة (ABS) ولوحة مطبوعة PCB عبر ورشة تصنيع نماذج أولية.',
      inn.id
    );

    const reqCount = (db.prepare(`SELECT COUNT(*) as cnt FROM innovation_requests WHERE innovation_id = ?`).get(inn.id) as { cnt: number }).cnt;
    if (reqCount === 0 && pEng1) {
      const reqId = db
        .prepare(
          `INSERT INTO innovation_requests (
            innovation_id, requester_user_id, engineer_profile_id, engineer_user_id, request_type,
            message, proposed_duration, proposed_cost, status, engineer_response, ip_ownership_acknowledged, nda_required
          ) VALUES (?, ?, ?, ?, 'collaboration', ?, '4 أسابيع', 2500, 'accepted', ?, 1, 1)`
        )
        .run(
          inn.id,
          inn.innovator_user_id,
          pEng1.id,
          pEng1.user_id,
          'نحتاج مراجعة تصميم لوح الطاقة الشمسية والحاوية الخارجية للنموذج الأولي.',
          'تمت الموافقة على التعاون الفني مع احترام كامل حقوق الملكية الفكرية لصاحبة الفكرة.',
        ).lastInsertRowid as number;

      db.prepare(
        `INSERT OR IGNORE INTO innovation_team_members (innovation_id, user_id, profile_id, role_title, specialty, agreed_duration, agreed_cost)
         VALUES (?, ?, ?, 'مهندس استشاري رئيسي', 'الطاقة والبيئة', '4 أسابيع', 2500)`
      ).run(inn.id, pEng1.user_id, pEng1.id);

      db.prepare(
        `INSERT INTO innovation_agreements (
          innovation_id, request_id, agreement_type, terms_summary, innovator_user_id, engineer_user_id, innovator_signed_at, engineer_signed_at
        ) VALUES (?, ?, 'ip_protection', ?, ?, ?, datetime('now'), datetime('now'))`
      ).run(
        inn.id,
        reqId,
        'اتفاقية عدم إفشاء وحفظ حقوق الملكية الفكرية: تبقى ملكية الفكرة وجميع حقوقها لصاحب الفكرة بالكامل ولا تنتقل إلى المهندس أو أي طرف آخر تلقائيًا.',
        inn.innovator_user_id,
        pEng1.user_id
      );

      db.prepare(
        `INSERT INTO innovation_tasks (innovation_id, title, assigned_to_user_id, stage, status, due_date, created_by_user_id)
         VALUES (?, ?, ?, 'prototype', 'in_progress', '2026-12-20', ?)`
      ).run(inn.id, 'مراجعة مخطط التوصيل الشمسي وحماية العزل المائي', pEng1.user_id, inn.innovator_user_id);

      db.prepare(
        `INSERT INTO innovation_messages (innovation_id, sender_user_id, body)
         VALUES (?, ?, ?)`
      ).run(inn.id, inn.innovator_user_id, 'مرحبًا م. كريم، تم رفع مواصفات حساس الرطوبة للبدء في مراجعة الدائرة.');

      db.prepare(
        `INSERT INTO innovation_activity_log (innovation_id, actor_user_id, action, details)
         VALUES (?, ?, 'AGREEMENT_SIGNED', 'توقيع اتفاقية حفظ الملكية الفكرية والسرية قبل بدء التعاون الهندسي')`
      ).run(inn.id, inn.innovator_user_id);
    }
  }

  // 5. Seed sample craftsman service booking + quote if none exist
  const sbCount = (db.prepare(`SELECT COUNT(*) as cnt FROM service_bookings WHERE module_type IN ('craftsman', 'technician')`).get() as { cnt: number }).cnt;
  if (sbCount === 0) {
    const uCitizen = db.prepare(`SELECT id FROM users WHERE barhamtosh_id = 'BT-100025'`).get() as { id: number } | undefined;
    const craftProf = db.prepare(`SELECT id, user_id FROM activity_profiles WHERE profile_type = 'craftsman' LIMIT 1`).get() as
      | { id: number; user_id: number }
      | undefined;
    if (uCitizen && craftProf) {
      const bId = db
        .prepare(
          `INSERT INTO service_bookings (booking_code, client_user_id, provider_profile_id, provider_user_id, module_type, title, details, scheduled_date, guardian_approved, quoted_price, status)
           VALUES ('SRV-5102', ?, ?, ?, 'craftsman', 'فحص لوحة التوزيع الكهربائية وإضافة قاطع حماية', 'المنزل بالحارة الشرقية — الدور الثاني', '2026-12-09', 1, 220, 'quoted')`
        )
        .run(uCitizen.id, craftProf.id, craftProf.user_id).lastInsertRowid as number;
      db.prepare(
        `INSERT INTO service_quotes (booking_id, provider_user_id, amount, estimated_duration, notes, status)
         VALUES (?, ?, 220, 'ساعتان عمل', 'تشمل المعاينة والتركيب والاختبار — الخامات حسب الفاتورة', 'pending')`
      ).run(bId, craftProf.user_id);
    }
  }

  // 6. Seed Amazon-style Department Stores & Supermarket/Electronics/Home/Fashion products if fewer than 4 stores exist
  const storeCount = (db.prepare(`SELECT COUNT(*) as cnt FROM stores`).get() as { cnt: number }).cnt;
  if (storeCount <= 3) {
    const ownerMerchant = db.prepare(`SELECT id FROM users WHERE barhamtosh_id = 'BT-100032'`).get() as { id: number } | undefined;
    const ownerEng = db.prepare(`SELECT id FROM users WHERE barhamtosh_id = 'BT-100030'`).get() as { id: number } | undefined;
    const fallbackOwner = db.prepare(`SELECT id FROM users ORDER BY id ASC LIMIT 1`).get() as { id: number } | undefined;
    const uStoreA = ownerMerchant?.id ?? fallbackOwner?.id;
    const uStoreB = ownerEng?.id ?? fallbackOwner?.id;

    if (uStoreA && uStoreB) {
      const insStore = db.prepare(
        `INSERT INTO stores (owner_user_id, name, category, description, address, prep_time_min, verification_level, rating_avg, cover_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const insProduct = db.prepare(
        `INSERT INTO products (store_id, name, category, description, price, discount_price, stock, unit, addons_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      const stHyper = insStore.run(
        uStoreA,
        'هايبر برهمتوش — السوبرماركت الشامل',
        'سوبرماركت وخضار',
        'جميع احتياجات البيت اليومية من البقالة والألبان والأرز والزيوت والمنظفات بتوصيل سريع.',
        'شارع الترعة الرئيسي — برهمتوش',
        20,
        'verified_activity',
        4.9,
        '/src/assets/images/barhamtosh_market_showcase_1796603193983.jpg'
      ).lastInsertRowid as number;
      insProduct.run(stHyper, 'أرز مصري فاخر حبة عريضة (5 كجم)', 'بقالة', 'أرز أبيض نقي محصول الموسم معبأ بعناية', 210, 185, 45, 'شكارة 5 كجم', '[]');
      insProduct.run(stHyper, 'زيت ذرة نقي للطبخ والقلي (1 لتر)', 'بقالة', 'عبوة عائلية صافية 100%', 115, 98, 60, 'زجاجة', '[]');
      insProduct.run(stHyper, 'جبنة بيضاء طبيعية كاملة الدسم (1 كجم)', 'ألبان وأجبان', 'منتج ألبان طازج من مزارع الدقهلية', 95, null, 30, 'علبة 1 كجم', '[]');
      insProduct.run(stHyper, 'شاي أحمر خرز فاخر (250 جم)', 'مشروبات', 'نكهة قوية ومغلف محكم', 68, 59, 55, 'عبوة', '[]');

      const stElectro = insStore.run(
        uStoreB,
        'مركز النيل للأجهزة المنزلية والإلكترونيات',
        'أجهزة ومنزل',
        'أجهزة كهربائية منزلية، إضاءة موفرة، شواحن وإكسسوارات هواتف بضمان محلي.',
        'ميدان المحطة — برهمتوش',
        25,
        'licensed_verified',
        4.8,
        '/src/assets/images/barhamtosh_hero_panorama_1796603193183.jpg'
      ).lastInsertRowid as number;
      insProduct.run(stElectro, 'غلاية مياه ستانلس ستيل 1.7 لتر (1800 وات)', 'أجهزة كهربائية', 'فصل تلقائي عند الغليان وقاعدة دوارة 360 درجة', 640, 549, 14, 'جهاز', '[]');
      insProduct.run(stElectro, 'كشاف ومصباح طوارئ LED قابل للشحن', 'إضاءة وطاقة', 'يعمل حتى 8 ساعات متواصلة عند انقطاع الكهرباء', 290, 245, 22, 'قطعة', '[]');
      insProduct.run(stElectro, 'شاحن سريع Type-C بقدرة 25 وات + كابل', 'إلكترونيات وهواتف', 'شحن آمن وسريع متوافق مع معظم الهواتف', 195, null, 35, 'طقم', '[]');
      insProduct.run(stElectro, 'خلاط منزلي 500 وات مع مطحنتين', 'أجهزة كهربائية', 'وعاء غير قابل للكسر وضمان سنة من المركز', 1450, 1290, 9, 'جهاز', '[]');

      const stFashion = insStore.run(
        uStoreA,
        'دار القرية للأزياء والمفروشات',
        'ملابس وأحذية',
        'مفروشات قطن مصري وملابس منزلية وأحذية يومية لجميع أفراد الأسرة.',
        'شارع السوق القديم — برهمتوش',
        30,
        'verified_activity',
        4.7,
        '/src/assets/images/barhamtosh_market_showcase_1796603193983.jpg'
      ).lastInsertRowid as number;
      insProduct.run(stFashion, 'طقم ملاءات قطن مصري 100% (4 قطع)', 'مفروشات', 'قطن مصري ناعم وثابت الألوان مقاس كبير', 520, 440, 18, 'طقم', '[]');
      insProduct.run(stFashion, 'حذاء رياضي مريح للمشي اليومي', 'أحذية', 'نعل مرن خفيف الوزن متوفر بمقاسات متعددة', 650, 560, 16, 'زوج', '[]');

      const stTools = insStore.run(
        uStoreB,
        'متجر برهمتوش للعدد ومستلزمات الزراعة',
        'مستلزمات زراعية وعدد',
        'عدد صيانة منزلية، لمبات توفير، ومستلزمات الحدائق والري الخفيف.',
        'الطريق الزراعي — برهمتوش',
        25,
        'verified_activity',
        4.8,
        '/src/assets/images/barhamtosh_innovation_lab_1796603194030.jpg'
      ).lastInsertRowid as number;
      insProduct.run(stTools, 'حقيبة عدة ومفكات صيانة منزلية 24 قطعة', 'عدد وأدوات', 'صلب مقاوم للصدأ للاستخدام المنزلي والورش', 430, 375, 20, 'حقيبة', '[]');
      insProduct.run(stTools, 'عبوة 4 لمبات LED موفرة 18 وات (إضاءة بيضاء)', 'إضاءة وكهرباء', 'توفير حتى 80% من استهلاك الكهرباء', 220, 180, 40, 'عبوة 4 قطع', '[]');
    }
  }
}



