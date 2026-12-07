export type Lang = 'ar' | 'en';
export type ThemeMode = 'light' | 'dark';

export type VerificationLevel =
  | 'phone_verified'
  | 'profile_complete'
  | 'docs_pending'
  | 'verified_activity'
  | 'licensed_verified';

export interface User {
  id: number;
  barhamtosh_id: string;
  username: string;
  name: string;
  avatar_url?: string | null;
  role: 'citizen' | 'admin' | 'health_director';
  verification_level: VerificationLevel;
  is_minor: boolean;
  phone?: string;
  age?: number | null;
  gender?: 'male' | 'female' | null;
  phone_verified?: boolean;
  email?: string | null;
  privacy_settings?: {
    showPhone: boolean;
    showLocation: boolean;
    postVisibility: string;
  };
}

export interface ActivityProfile {
  id: number;
  user_id: number;
  profile_type: string;
  display_name: string;
  specialty: string;
  bio: string;
  service_areas: string;
  hours: string;
  indicative_price: string;
  verification_level: VerificationLevel;
  license_number?: string | null;
  is_adult_certified: number;
  rating_avg: number;
  rating_count: number;
  barhamtosh_id?: string;
  owner_name?: string;
}

export type NavTabId =
  | 'home'
  | 'services'
  | 'craftsmen'
  | 'map'
  | 'community'
  | 'account'
  | 'messages'
  | 'market'
  | 'transport'
  | 'delivery'
  | 'health'
  | 'complaints'
  | 'fund'
  | 'innovators'
  | 'assistant'
  | 'orders'
  | 'invoices'
  | 'dashboards'
  | 'transparency'
  | 'support'
  | 'about'
  | 'admin';

export interface EngineeringSpecialty {
  id: number;
  name_ar: string;
  name_en: string;
  description: string;
  is_active: number;
  sort_order: number;
}

export interface EngineerProfileRecord {
  profile_id: number;
  user_id: number;
  display_name: string;
  owner_name: string;
  barhamtosh_id: string;
  specialty: string;
  specialties: string[];
  matched_specialties: string[];
  match_score: number;
  bio: string;
  service_areas: string;
  hours: string;
  indicative_price: string;
  verification_level: string;
  license_number?: string | null;
  verified_qualifications: string;
  experience_years: number;
  past_experience: string;
  portfolio: Array<{ title: string; year: string; outcome: string }>;
  services_offered: string;
  remote_available: boolean;
  rating_avg: number;
  rating_count: number;
}

export interface InnovationRecord {
  id: number;
  innovator_user_id: number;
  innovator_name: string;
  innovator_bt_id: string;
  title: string;
  field: string;
  stage: string;
  summary: string;
  support_needed: string;
  ip_hash: string;
  privacy_level: 'public' | 'private';
  funding_requested: number;
  required_specialties: string[];
  prototype_notes?: string;
  funding_needs_details?: string;
  manufacturing_needs_details?: string;
  nda_required?: number;
  team_count?: number;
  pending_requests_count?: number;
  created_at: string;
}

export interface InnovationWorkspace {
  innovation: InnovationRecord;
  access: {
    isOwner: boolean;
    isMember: boolean;
    isInvitedEngineer: boolean;
    isAdmin: boolean;
    hasAccess: boolean;
  };
  matchedEngineers: EngineerProfileRecord[];
  team: Array<Record<string, unknown>>;
  requests: Array<Record<string, unknown>>;
  tasks: Array<Record<string, unknown>>;
  messages: Array<Record<string, unknown>>;
  files: Array<Record<string, unknown>>;
  agreements: Array<Record<string, unknown>>;
  activityLog: Array<Record<string, unknown>>;
}

export interface NewsArticle {
  id: number;
  slug: string;
  category: 'village_news' | 'official_alerts' | 'services_utilities' | 'events' | 'community_stories' | 'verified_ads';
  title: string;
  summary: string;
  content: string;
  cover_image_url?: string | null;
  author_user_id: number;
  author_name?: string;
  author_bt_id?: string;
  editor_name?: string | null;
  source_name: string;
  source_url?: string | null;
  source_verified: number;
  editorial_status: 'draft' | 'pending_review' | 'published' | 'rejected' | 'archived';
  review_note?: string;
  is_featured: number;
  is_breaking: number;
  views_count: number;
  comments_count?: number;
  bookmarkedByMe?: boolean;
  published_at?: string | null;
  created_at: string;
}

export interface DeliveryQuote {
  pickup_lat: number;
  pickup_lng: number;
  dropoff_lat: number;
  dropoff_lng: number;
  distance_km: number;
  estimated_minutes: number;
  estimated_fee: number;
  breakdown: {
    base_fee: number;
    distance_fee: number;
    category_addon: number;
    urgency_multiplier: number;
    min_fee: number;
  };
}

export interface DeliveryRequestRecord {
  id: number;
  delivery_code: string;
  requester_user_id: number;
  requester_name?: string;
  requester_bt_id?: string;
  order_id?: number | null;
  category: string;
  pickup_point: string;
  dropoff_point: string;
  item_summary: string;
  status: string;
  accepted_courier_user_id?: number | null;
  courier_name?: string | null;
  courier_bt_id?: string | null;
  courier_rating?: number | null;
  courier_vehicle?: string | null;
  agreed_fee?: number | null;
  estimated_fee?: number | null;
  distance_km?: number | null;
  estimated_minutes?: number | null;
  urgency?: string;
  payment_method?: string;
  payment_status?: string;
  delivery_otp_pin?: string;
  has_otp_pin?: boolean;
  pickup_lat?: number | null;
  pickup_lng?: number | null;
  dropoff_lat?: number | null;
  dropoff_lng?: number | null;
  courier_lat?: number | null;
  courier_lng?: number | null;
  pickup_proof?: string | null;
  delivery_proof?: string | null;
  source_module?: string;
  invoice_id?: number | null;
  rating_score?: number | null;
  created_at: string;
  bids?: Array<Record<string, unknown>>;
  tracking_events?: Array<{
    id: number;
    event_type: string;
    status: string;
    lat?: number | null;
    lng?: number | null;
    note: string;
    actor_name?: string;
    created_at: string;
  }>;
  rating?: { score: number; tip_amount: number; comment: string } | null;
}

export interface CourierLiveRecord {
  user_id: number;
  name: string;
  barhamtosh_id: string;
  is_online: number;
  vehicle_type: string;
  current_lat: number;
  current_lng: number;
  heading: number;
  active_delivery_id: number | null;
  rating_avg: number;
  rating_count: number;
  completed_trips: number;
}

export interface CmsHomepageConfig {
  heroBannerTitle: string;
  heroBannerSubtitle: string;
  announcements: string[];
  sections: Array<{
    id: string;
    title: string;
    visible: boolean;
    order: number;
  }>;
  faqs: Array<{ q: string; a: string }>;
}

export type InvoiceStatus =
  | 'draft'
  | 'issued'
  | 'due'
  | 'partially_paid'
  | 'paid'
  | 'overdue'
  | 'cancelled';

export interface InvoiceRecord {
  id: number;
  invoice_number: string;
  qr_token: string;
  provider_user_id: number;
  provider_profile_id: number | null;
  provider_display_name: string;
  provider_barhamtosh_id: string;
  provider_phone: string;
  provider_address: string;
  provider_tax_reg_number: string;
  customer_user_id: number | null;
  customer_name: string;
  customer_phone: string;
  customer_barhamtosh_id: string;
  customer_address: string;
  booking_id: number | null;
  order_id: number | null;
  service_category: string;
  currency: string;
  subtotal: number;
  discount_amount: number;
  additional_fees: number;
  tax_rate: number;
  tax_amount: number;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  status: InvoiceStatus;
  due_date: string | null;
  issued_at: string | null;
  payment_methods_allowed: string;
  tax_classification: 'internal_platform' | 'eta_certified';
  notes: string;
  created_at: string;
  updated_at: string;
  eta_status?: string;
  eta_uuid?: string | null;
}

export interface InvoiceItemRecord {
  id: number;
  invoice_id: number;
  item_type: 'service' | 'manual';
  service_name: string;
  description: string;
  quantity: number;
  unit_price: number;
  execution_duration: string;
  line_total: number;
}

export interface InvoicePaymentRecord {
  id: number;
  invoice_id: number;
  receipt_number: string;
  amount: number;
  payment_method: 'cash' | 'bank_transfer' | 'e_wallet' | 'in_app_gateway';
  reference_note: string;
  recorded_by_user_id: number;
  recorded_by_name?: string;
  paid_at: string;
}

export interface InvoiceCorrectionRecord {
  id: number;
  invoice_id: number;
  correction_code: string;
  correction_type: 'credit_note' | 'debit_note' | 'cancellation' | 'amount_adjustment';
  reason: string;
  amount_delta: number;
  created_by_user_id: number;
  created_by_name?: string;
  status: string;
  created_at: string;
}

export interface InvoiceTaxRecord {
  id: number;
  invoice_id: number;
  tax_authority: string;
  tax_reg_number: string;
  eta_uuid: string | null;
  submission_status: string;
  digital_signature_status: string;
  request_payload_json: string;
  response_payload_json: string;
  submitted_at: string | null;
}

