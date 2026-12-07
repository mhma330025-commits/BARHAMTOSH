import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = process.env.BARHAMTOSH_DB_PATH
  ? path.resolve(process.env.BARHAMTOSH_DB_PATH)
  : path.join(DATA_DIR, 'barhamtosh.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      barhamtosh_id TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      email TEXT,
      avatar_url TEXT,
      password_hash TEXT,
      role TEXT NOT NULL DEFAULT 'citizen',
      verification_level TEXT NOT NULL DEFAULT 'phone_verified',
      is_minor INTEGER NOT NULL DEFAULT 0,
      guardian_user_id INTEGER REFERENCES users(id),
      privacy_settings TEXT NOT NULL DEFAULT '{"showPhone":false,"showLocation":false,"postVisibility":"village"}',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS otp_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      phone TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      active_profile_id INTEGER,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS activity_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      profile_type TEXT NOT NULL,
      display_name TEXT NOT NULL,
      specialty TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      service_areas TEXT NOT NULL DEFAULT 'برهمتوش',
      hours TEXT NOT NULL DEFAULT '09:00 - 21:00',
      indicative_price TEXT NOT NULL DEFAULT '',
      verification_level TEXT NOT NULL DEFAULT 'profile_complete',
      license_number TEXT,
      logo_url TEXT,
      is_adult_certified INTEGER NOT NULL DEFAULT 0,
      rating_avg REAL NOT NULL DEFAULT 5.0,
      rating_count INTEGER NOT NULL DEFAULT 0,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'community',
      description TEXT NOT NULL DEFAULT '',
      owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      is_private INTEGER NOT NULL DEFAULT 0,
      members_count INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS group_members (
      group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (group_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      author_profile_id INTEGER REFERENCES activity_profiles(id) ON DELETE SET NULL,
      category TEXT NOT NULL DEFAULT 'community',
      title TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      media_url TEXT,
      media_type TEXT NOT NULL DEFAULT 'none',
      visibility TEXT NOT NULL DEFAULT 'village',
      group_id INTEGER REFERENCES groups(id) ON DELETE CASCADE,
      likes_count INTEGER NOT NULL DEFAULT 0,
      comments_count INTEGER NOT NULL DEFAULT 0,
      report_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS post_likes (
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (post_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS post_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS friendships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      addressee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (requester_id, addressee_id)
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL DEFAULT 'direct',
      title TEXT,
      group_id INTEGER REFERENCES groups(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS conversation_participants (
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      is_typing INTEGER NOT NULL DEFAULT 0,
      last_read_at TEXT,
      PRIMARY KEY (conversation_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      message_type TEXT NOT NULL DEFAULT 'text',
      media_url TEXT,
      reply_to_id INTEGER REFERENCES messages(id) ON DELETE SET NULL,
      ephemeral_once INTEGER NOT NULL DEFAULT 0,
      viewed_by_recipient INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'sent',
      edited_at TEXT,
      deleted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL DEFAULT 'info',
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      link_module TEXT NOT NULL DEFAULT 'home',
      is_urgent INTEGER NOT NULL DEFAULT 0,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      profile_id INTEGER REFERENCES activity_profiles(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT 'برهمتوش',
      prep_time_min INTEGER NOT NULL DEFAULT 20,
      delivery_available INTEGER NOT NULL DEFAULT 1,
      pickup_available INTEGER NOT NULL DEFAULT 1,
      verification_level TEXT NOT NULL DEFAULT 'profile_complete',
      rating_avg REAL NOT NULL DEFAULT 4.8,
      cover_url TEXT,
      is_open INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price REAL NOT NULL,
      discount_price REAL,
      stock INTEGER NOT NULL DEFAULT 10,
      unit TEXT NOT NULL DEFAULT 'قطعة',
      addons_json TEXT NOT NULL DEFAULT '[]',
      image_url TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_code TEXT NOT NULL UNIQUE,
      idempotency_key TEXT UNIQUE,
      buyer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
      items_json TEXT NOT NULL,
      subtotal REAL NOT NULL,
      delivery_fee REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL,
      fulfillment_type TEXT NOT NULL DEFAULT 'delivery',
      delivery_address TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transport_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_code TEXT NOT NULL UNIQUE,
      passenger_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      vehicle_type TEXT NOT NULL DEFAULT 'tuktuk',
      origin TEXT NOT NULL,
      destination TEXT NOT NULL,
      scheduled_at TEXT,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      accepted_bid_id INTEGER,
      accepted_driver_user_id INTEGER REFERENCES users(id),
      agreed_fare REAL,
      fare_locked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS driver_bids (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transport_request_id INTEGER NOT NULL REFERENCES transport_requests(id) ON DELETE CASCADE,
      driver_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      driver_profile_id INTEGER REFERENCES activity_profiles(id),
      proposed_fare REAL NOT NULL,
      eta_minutes INTEGER NOT NULL DEFAULT 5,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS delivery_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      delivery_code TEXT NOT NULL UNIQUE,
      requester_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      category TEXT NOT NULL DEFAULT 'parcel',
      pickup_point TEXT NOT NULL,
      dropoff_point TEXT NOT NULL,
      item_summary TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      accepted_courier_user_id INTEGER REFERENCES users(id),
      agreed_fee REAL,
      pickup_proof TEXT,
      delivery_proof TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS delivery_bids (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      delivery_request_id INTEGER NOT NULL REFERENCES delivery_requests(id) ON DELETE CASCADE,
      courier_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      courier_profile_id INTEGER REFERENCES activity_profiles(id),
      proposed_fee REAL NOT NULL,
      eta_minutes INTEGER NOT NULL DEFAULT 15,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS service_bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_code TEXT NOT NULL UNIQUE,
      client_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider_profile_id INTEGER NOT NULL REFERENCES activity_profiles(id) ON DELETE CASCADE,
      provider_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      module_type TEXT NOT NULL,
      title TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      scheduled_date TEXT NOT NULL,
      guardian_approved INTEGER NOT NULL DEFAULT 1,
      quoted_price REAL,
      status TEXT NOT NULL DEFAULT 'requested',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS prescriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      rx_code TEXT NOT NULL UNIQUE,
      doctor_profile_id INTEGER NOT NULL REFERENCES activity_profiles(id),
      doctor_user_id INTEGER NOT NULL REFERENCES users(id),
      patient_user_id INTEGER NOT NULL REFERENCES users(id),
      patient_barhamtosh_id TEXT NOT NULL,
      diagnosis_encrypted TEXT NOT NULL,
      medications_encrypted TEXT NOT NULL,
      instructions TEXT NOT NULL DEFAULT '',
      shared_pharmacy_profile_id INTEGER REFERENCES activity_profiles(id),
      patient_share_consent INTEGER NOT NULL DEFAULT 0,
      dispensed_by_pharmacy_id INTEGER REFERENCES activity_profiles(id),
      dispensed_at TEXT,
      status TEXT NOT NULL DEFAULT 'issued',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS lab_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      lab_code TEXT NOT NULL UNIQUE,
      doctor_profile_id INTEGER REFERENCES activity_profiles(id),
      patient_user_id INTEGER NOT NULL REFERENCES users(id),
      patient_barhamtosh_id TEXT NOT NULL,
      lab_profile_id INTEGER NOT NULL REFERENCES activity_profiles(id),
      test_categories_json TEXT NOT NULL,
      custom_tests TEXT NOT NULL DEFAULT '',
      sample_status TEXT NOT NULL DEFAULT 'requested',
      results_encrypted TEXT,
      specialist_approved_by TEXT,
      approved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS health_access_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      accessor_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      resource_type TEXT NOT NULL,
      resource_id INTEGER NOT NULL,
      action TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS real_estate_listings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      property_type TEXT NOT NULL,
      listing_type TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      area_sqm REAL NOT NULL DEFAULT 100,
      price REAL NOT NULL,
      location_text TEXT NOT NULL,
      exact_address_approved INTEGER NOT NULL DEFAULT 0,
      image_url TEXT,
      status TEXT NOT NULL DEFAULT 'available',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      job_type TEXT NOT NULL DEFAULT 'full_time',
      description TEXT NOT NULL,
      salary_range TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT 'برهمتوش',
      is_training INTEGER NOT NULL DEFAULT 0,
      report_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS job_applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      applicant_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      cover_note TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'submitted',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS agriculture_listings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      listing_kind TEXT NOT NULL,
      title TEXT NOT NULL,
      crop_or_item TEXT NOT NULL,
      quantity TEXT NOT NULL,
      indicative_price REAL NOT NULL,
      unit TEXT NOT NULL DEFAULT 'طن',
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS innovations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      innovator_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      field TEXT NOT NULL,
      stage TEXT NOT NULL DEFAULT 'idea',
      summary TEXT NOT NULL,
      support_needed TEXT NOT NULL DEFAULT '',
      ip_hash TEXT NOT NULL,
      privacy_level TEXT NOT NULL DEFAULT 'public',
      funding_requested REAL NOT NULL DEFAULT 0,
      mentor_profile_id INTEGER REFERENCES activity_profiles(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS development_fund_projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      target_budget REAL NOT NULL,
      raised_amount REAL NOT NULL DEFAULT 0,
      spent_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'proposed',
      technical_review_note TEXT NOT NULL DEFAULT '',
      financial_review_note TEXT NOT NULL DEFAULT '',
      trustee_approved INTEGER NOT NULL DEFAULT 0,
      before_photo_url TEXT,
      after_photo_url TEXT,
      created_by_user_id INTEGER NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS fund_contributions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES development_fund_projects(id) ON DELETE CASCADE,
      contributor_user_id INTEGER REFERENCES users(id),
      contributor_label TEXT NOT NULL,
      amount REAL NOT NULL,
      payment_channel TEXT NOT NULL DEFAULT 'بوابة دفع مرخصة (قيد التفعيل)',
      receipt_code TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS fund_expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES development_fund_projects(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      amount REAL NOT NULL,
      invoice_ref TEXT NOT NULL,
      approved_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS map_locations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      name TEXT NOT NULL,
      street_or_district TEXT NOT NULL,
      house_number TEXT,
      description TEXT NOT NULL DEFAULT '',
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      owner_user_id INTEGER REFERENCES users(id),
      owner_name_consent INTEGER NOT NULL DEFAULT 0,
      facade_image_url TEXT,
      verification_status TEXT NOT NULL DEFAULT 'pending_review',
      report_wrong_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tracking_code TEXT NOT NULL UNIQUE,
      reporter_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      location_text TEXT NOT NULL,
      lat REAL,
      lng REAL,
      photo_url TEXT,
      status TEXT NOT NULL DEFAULT 'submitted',
      assigned_team TEXT,
      official_forward_note TEXT NOT NULL DEFAULT 'يتم تسجيل الشكوى ومتابعتها عبر الوحدة المحلية والفرق الميدانية وفق الصلاحيات المتاحة.',
      resolution_note TEXT NOT NULL DEFAULT '',
      rating INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS field_operations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      complaint_id INTEGER REFERENCES complaints(id) ON DELETE SET NULL,
      team_name TEXT NOT NULL,
      lead_user_id INTEGER REFERENCES users(id),
      location_text TEXT NOT NULL,
      materials_used TEXT NOT NULL DEFAULT '',
      expense_amount REAL NOT NULL DEFAULT 0,
      started_at TEXT,
      completed_at TEXT,
      report_summary TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'assigned',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS public_assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      asset_code TEXT NOT NULL UNIQUE,
      asset_type TEXT NOT NULL,
      name TEXT NOT NULL,
      location_text TEXT NOT NULL,
      condition_status TEXT NOT NULL DEFAULT 'good',
      last_maintenance_at TEXT,
      notes TEXT NOT NULL DEFAULT '',
      updated_by_user_id INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS events_alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      target_area TEXT NOT NULL DEFAULT 'قرية برهمتوش',
      event_date TEXT NOT NULL,
      source_name TEXT NOT NULL DEFAULT 'إدارة المنصة',
      is_urgent INTEGER NOT NULL DEFAULT 0,
      approved_by_admin INTEGER NOT NULL DEFAULT 1,
      author_user_id INTEGER NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS community_modules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      module_key TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      contact_label TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_by_user_id INTEGER REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reviewer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_type TEXT NOT NULL,
      target_id INTEGER NOT NULL,
      related_order_or_booking_code TEXT,
      quality_score INTEGER NOT NULL DEFAULT 5,
      commitment_score INTEGER NOT NULL DEFAULT 5,
      speed_score INTEGER NOT NULL DEFAULT 5,
      comment TEXT NOT NULL DEFAULT '',
      is_verified_transaction INTEGER NOT NULL DEFAULT 0,
      report_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_code TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      subject TEXT NOT NULL,
      description TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      admin_reply TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS disputes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dispute_code TEXT NOT NULL UNIQUE,
      opener_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      dispute_type TEXT NOT NULL,
      reference_code TEXT NOT NULL,
      summary TEXT NOT NULL,
      evidence_note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'under_review',
      admin_decision TEXT NOT NULL DEFAULT '',
      appeal_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cms_config (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS dev_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      module_name TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      acceptance_criteria TEXT NOT NULL,
      affected_files TEXT NOT NULL,
      owner_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'backlog',
      test_status TEXT NOT NULL DEFAULT 'pending',
      completed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER REFERENCES users(id),
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- ==================== CENTRALIZED ELECTRONIC INVOICING SYSTEM ====================
    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_number TEXT NOT NULL UNIQUE,
      qr_token TEXT NOT NULL UNIQUE,
      provider_user_id INTEGER NOT NULL REFERENCES users(id),
      provider_profile_id INTEGER REFERENCES activity_profiles(id) ON DELETE SET NULL,
      provider_display_name TEXT NOT NULL,
      provider_barhamtosh_id TEXT NOT NULL,
      provider_phone TEXT NOT NULL DEFAULT '',
      provider_address TEXT NOT NULL DEFAULT 'قرية برهمتوش',
      provider_tax_reg_number TEXT NOT NULL DEFAULT '',
      customer_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL DEFAULT '',
      customer_barhamtosh_id TEXT NOT NULL DEFAULT '',
      customer_address TEXT NOT NULL DEFAULT '',
      booking_id INTEGER REFERENCES service_bookings(id) ON DELETE SET NULL,
      order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      service_category TEXT NOT NULL DEFAULT 'service',
      currency TEXT NOT NULL DEFAULT 'EGP',
      subtotal REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      additional_fees REAL NOT NULL DEFAULT 0,
      tax_rate REAL NOT NULL DEFAULT 0,
      tax_amount REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      paid_amount REAL NOT NULL DEFAULT 0,
      remaining_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'draft',
      due_date TEXT,
      issued_at TEXT,
      payment_methods_allowed TEXT NOT NULL DEFAULT '["cash","bank_transfer","e_wallet","in_app_gateway"]',
      tax_classification TEXT NOT NULL DEFAULT 'internal_platform',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invoice_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      item_type TEXT NOT NULL DEFAULT 'service',
      service_name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      quantity REAL NOT NULL DEFAULT 1,
      unit_price REAL NOT NULL DEFAULT 0,
      execution_duration TEXT NOT NULL DEFAULT '',
      line_total REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS invoice_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      receipt_number TEXT NOT NULL UNIQUE,
      amount REAL NOT NULL,
      payment_method TEXT NOT NULL,
      reference_note TEXT NOT NULL DEFAULT '',
      recorded_by_user_id INTEGER NOT NULL REFERENCES users(id),
      paid_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invoice_corrections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      correction_code TEXT NOT NULL UNIQUE,
      correction_type TEXT NOT NULL,
      reason TEXT NOT NULL,
      amount_delta REAL NOT NULL DEFAULT 0,
      created_by_user_id INTEGER NOT NULL REFERENCES users(id),
      approved_by_admin_id INTEGER REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'recorded',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invoice_sequences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      prefix TEXT NOT NULL DEFAULT 'INV',
      year INTEGER NOT NULL UNIQUE,
      current_number INTEGER NOT NULL DEFAULT 0,
      padding INTEGER NOT NULL DEFAULT 4,
      format_template TEXT NOT NULL DEFAULT '{PREFIX}-{YEAR}-{SEQ}'
    );

    CREATE TABLE IF NOT EXISTS invoice_settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      provider_user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      tax_enabled INTEGER NOT NULL DEFAULT 0,
      default_tax_rate REAL NOT NULL DEFAULT 14,
      tax_registration_number TEXT NOT NULL DEFAULT '',
      payment_methods_json TEXT NOT NULL DEFAULT '["cash","bank_transfer","e_wallet","in_app_gateway"]',
      template_theme TEXT NOT NULL DEFAULT 'royal_navy_gold',
      terms_text TEXT NOT NULL DEFAULT 'تُسدد الفاتورة خلال المدة المحددة وفق ضوابط الشفافية المعتمدة في منصة برهمتوش.',
      provider_invoicing_enabled INTEGER NOT NULL DEFAULT 1,
      eta_environment TEXT NOT NULL DEFAULT 'preprod_sandbox',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invoice_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER REFERENCES invoices(id) ON DELETE CASCADE,
      actor_user_id INTEGER REFERENCES users(id),
      action TEXT NOT NULL,
      previous_status TEXT,
      new_status TEXT,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invoice_tax_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL UNIQUE REFERENCES invoices(id) ON DELETE CASCADE,
      tax_authority TEXT NOT NULL DEFAULT 'ETA_EGYPT',
      tax_reg_number TEXT NOT NULL DEFAULT '',
      eta_uuid TEXT,
      submission_status TEXT NOT NULL DEFAULT 'not_submitted',
      digital_signature_status TEXT NOT NULL DEFAULT 'pending_token',
      request_payload_json TEXT NOT NULL DEFAULT '{}',
      response_payload_json TEXT NOT NULL DEFAULT '{}',
      submitted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS invoice_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      recipient_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- ==================== EDITORIAL NEWS PORTAL & COMMUNITY CONTENT ====================
    CREATE TABLE IF NOT EXISTS news_articles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL DEFAULT 'village_news',
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      content TEXT NOT NULL,
      cover_image_url TEXT,
      author_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      editor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      source_name TEXT NOT NULL,
      source_url TEXT,
      source_verified INTEGER NOT NULL DEFAULT 0,
      editorial_status TEXT NOT NULL DEFAULT 'pending_review',
      review_note TEXT NOT NULL DEFAULT '',
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_breaking INTEGER NOT NULL DEFAULT 0,
      views_count INTEGER NOT NULL DEFAULT 0,
      published_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS news_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      article_id INTEGER NOT NULL REFERENCES news_articles(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS news_bookmarks (
      article_id INTEGER NOT NULL REFERENCES news_articles(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (article_id, user_id)
    );

    -- ==================== UBER-GRADE INTEGRATED DELIVERY NETWORK ====================
    CREATE TABLE IF NOT EXISTS courier_live_status (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      is_online INTEGER NOT NULL DEFAULT 0,
      vehicle_type TEXT NOT NULL DEFAULT 'motorcycle',
      current_lat REAL NOT NULL DEFAULT 30.8652,
      current_lng REAL NOT NULL DEFAULT 31.4648,
      heading REAL NOT NULL DEFAULT 0,
      active_delivery_id INTEGER REFERENCES delivery_requests(id) ON DELETE SET NULL,
      rating_avg REAL NOT NULL DEFAULT 5.0,
      rating_count INTEGER NOT NULL DEFAULT 0,
      completed_trips INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS delivery_tracking_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      delivery_id INTEGER NOT NULL REFERENCES delivery_requests(id) ON DELETE CASCADE,
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      event_type TEXT NOT NULL,
      status TEXT NOT NULL,
      lat REAL,
      lng REAL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS delivery_ratings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      delivery_id INTEGER NOT NULL UNIQUE REFERENCES delivery_requests(id) ON DELETE CASCADE,
      rater_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      courier_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      score INTEGER NOT NULL DEFAULT 5,
      tip_amount REAL NOT NULL DEFAULT 0,
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS delivery_pricing_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      base_fee REAL NOT NULL DEFAULT 10,
      per_km_rate REAL NOT NULL DEFAULT 5,
      express_multiplier REAL NOT NULL DEFAULT 1.35,
      min_fee REAL NOT NULL DEFAULT 12,
      avg_speed_kmh REAL NOT NULL DEFAULT 22,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- ==================== INNOVATORS & ENGINEERS COLLABORATION HUB ====================
    CREATE TABLE IF NOT EXISTS engineering_specialties (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name_ar TEXT NOT NULL UNIQUE,
      name_en TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS engineer_profiles_meta (
      profile_id INTEGER PRIMARY KEY REFERENCES activity_profiles(id) ON DELETE CASCADE,
      specialties_json TEXT NOT NULL DEFAULT '[]',
      verified_qualifications TEXT NOT NULL DEFAULT '',
      experience_years INTEGER NOT NULL DEFAULT 1,
      past_experience TEXT NOT NULL DEFAULT '',
      portfolio_json TEXT NOT NULL DEFAULT '[]',
      services_offered TEXT NOT NULL DEFAULT '',
      remote_available INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS innovation_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      innovation_id INTEGER NOT NULL REFERENCES innovations(id) ON DELETE CASCADE,
      requester_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      engineer_profile_id INTEGER NOT NULL REFERENCES activity_profiles(id) ON DELETE CASCADE,
      engineer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      request_type TEXT NOT NULL DEFAULT 'collaboration',
      message TEXT NOT NULL DEFAULT '',
      proposed_duration TEXT NOT NULL DEFAULT '',
      proposed_cost REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      engineer_response TEXT NOT NULL DEFAULT '',
      ip_ownership_acknowledged INTEGER NOT NULL DEFAULT 1,
      nda_required INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS innovation_team_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      innovation_id INTEGER NOT NULL REFERENCES innovations(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      profile_id INTEGER REFERENCES activity_profiles(id) ON DELETE SET NULL,
      role_title TEXT NOT NULL DEFAULT 'مهندس متعاون',
      specialty TEXT NOT NULL DEFAULT '',
      agreed_duration TEXT NOT NULL DEFAULT '',
      agreed_cost REAL NOT NULL DEFAULT 0,
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(innovation_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS innovation_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      innovation_id INTEGER NOT NULL REFERENCES innovations(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      assigned_to_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      stage TEXT NOT NULL DEFAULT 'design',
      status TEXT NOT NULL DEFAULT 'todo',
      due_date TEXT,
      created_by_user_id INTEGER NOT NULL REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS innovation_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      innovation_id INTEGER NOT NULL REFERENCES innovations(id) ON DELETE CASCADE,
      sender_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS innovation_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      innovation_id INTEGER NOT NULL REFERENCES innovations(id) ON DELETE CASCADE,
      uploader_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      file_url TEXT NOT NULL,
      file_type TEXT NOT NULL DEFAULT 'blueprint',
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS innovation_agreements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      innovation_id INTEGER NOT NULL REFERENCES innovations(id) ON DELETE CASCADE,
      request_id INTEGER REFERENCES innovation_requests(id) ON DELETE SET NULL,
      agreement_type TEXT NOT NULL DEFAULT 'ip_protection',
      terms_summary TEXT NOT NULL,
      innovator_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      engineer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      innovator_signed_at TEXT,
      engineer_signed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS innovation_activity_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      innovation_id INTEGER NOT NULL REFERENCES innovations(id) ON DELETE CASCADE,
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- ==================== CRAFTSMEN & SERVICES QUOTES ====================
    CREATE TABLE IF NOT EXISTS service_quotes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL REFERENCES service_bookings(id) ON DELETE CASCADE,
      provider_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount REAL NOT NULL,
      estimated_duration TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Safe idempotent column migration for existing delivery_requests tables
  const cols = db.prepare(`PRAGMA table_info(delivery_requests)`).all() as Array<{ name: string }>;
  const existing = new Set(cols.map((c) => c.name));
  const additions: Array<[string, string]> = [
    ['pickup_lat', 'REAL'],
    ['pickup_lng', 'REAL'],
    ['dropoff_lat', 'REAL'],
    ['dropoff_lng', 'REAL'],
    ['distance_km', 'REAL'],
    ['estimated_minutes', 'INTEGER'],
    ['estimated_fee', 'REAL'],
    ['urgency', "TEXT DEFAULT 'standard'"],
    ['payment_method', "TEXT DEFAULT 'cash'"],
    ['payment_status', "TEXT DEFAULT 'pending'"],
    ['delivery_otp_pin', 'TEXT'],
    ['courier_lat', 'REAL'],
    ['courier_lng', 'REAL'],
    ['recipient_phone_masked', 'TEXT'],
    ['source_module', "TEXT DEFAULT 'direct'"],
    ['source_ref_id', 'INTEGER'],
    ['invoice_id', 'INTEGER'],
    ['rating_score', 'INTEGER'],
    ['started_at', 'TEXT'],
    ['delivered_at', 'TEXT'],
  ];
  for (const [col, def] of additions) {
    if (!existing.has(col)) {
      db.exec(`ALTER TABLE delivery_requests ADD COLUMN ${col} ${def}`);
    }
  }

  // Safe idempotent column migration for innovations table
  const invCols = db.prepare(`PRAGMA table_info(innovations)`).all() as Array<{ name: string }>;
  const invExisting = new Set(invCols.map((c) => c.name));
  const invAdditions: Array<[string, string]> = [
    ['required_specialties_json', "TEXT NOT NULL DEFAULT '[]'"],
    ['prototype_notes', "TEXT NOT NULL DEFAULT ''"],
    ['funding_needs_details', "TEXT NOT NULL DEFAULT ''"],
    ['manufacturing_needs_details', "TEXT NOT NULL DEFAULT ''"],
    ['nda_required', 'INTEGER NOT NULL DEFAULT 1'],
    ['updated_at', 'TEXT'],
  ];
  for (const [col, def] of invAdditions) {
    if (!invExisting.has(col)) {
      db.exec(`ALTER TABLE innovations ADD COLUMN ${col} ${def}`);
    }
  }
}

export function logAudit(
  actorUserId: number | null,
  action: string,
  entityType: string,
  entityId: string | number | bigint,
  details = ''
) {
  db.prepare(
    `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)`
  ).run(actorUserId, action, entityType, String(entityId), details);
}
