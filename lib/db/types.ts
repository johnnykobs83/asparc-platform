/**
 * Domain types – mirror supabase/migrations/0001_init.sql exactly.
 * Timestamps are ISO strings, money is integer cents (AUD).
 */

export type Uuid = string;
export type Iso = string;

export const LEAD_STAGES = [
  'new_enquiry',
  'contacted',
  'qualified',
  'booking_requested',
  'converted',
  'not_proceeding',
] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export const LEAD_STAGE_LABELS: Record<LeadStage, string> = {
  new_enquiry: 'New Enquiry',
  contacted: 'Contacted',
  qualified: 'Qualified',
  booking_requested: 'Booking Requested',
  converted: 'Converted',
  not_proceeding: 'Not Proceeding',
};

export const LEAD_TYPES = [
  'general',
  'sports_performance',
  'academy',
  'rehabilitation',
  'massage',
  'testing',
  'club_partnership',
  'booking',
  'complaint',
] as const;
export type LeadType = (typeof LEAD_TYPES)[number];

export const LEAD_TYPE_LABELS: Record<LeadType, string> = {
  general: 'General enquiry',
  sports_performance: 'Sports performance',
  academy: 'Performance Academy',
  rehabilitation: 'Rehabilitation / return to performance',
  massage: 'Remedial massage',
  testing: 'Performance testing',
  club_partnership: 'Club partnership',
  booking: 'Booking request',
  complaint: 'Complaint / feedback',
};

export const LEAD_SOURCES = [
  'website_chat',
  'contact_form',
  'academy_form',
  'booking_form',
  'club_form',
  'massage_form',
  'whatsapp',
  'instagram',
  'facebook',
  'phone',
  'walk_in',
  'referral',
  'other',
] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  website_chat: 'Website chat',
  contact_form: 'Contact form',
  academy_form: 'Academy form',
  booking_form: 'Booking form',
  club_form: 'Club partnership form',
  massage_form: 'Massage enquiry form',
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  facebook: 'Facebook',
  phone: 'Phone',
  walk_in: 'Walk-in',
  referral: 'Referral',
  other: 'Other',
};

export const AGE_GROUPS = ['8-10', '11-13', '14-16', '16-18'] as const;
export type AgeGroup = (typeof AGE_GROUPS)[number];

export type Channel = 'website' | 'whatsapp' | 'instagram' | 'facebook';
export type ContactMethod = 'email' | 'phone' | 'sms' | 'whatsapp';
export type Role = 'owner' | 'manager' | 'staff';
export type SyncStatus = 'not_configured' | 'pending' | 'synced' | 'failed';

export interface Customer {
  id: Uuid;
  full_name: string;
  email: string | null;
  phone: string | null;
  preferred_contact: ContactMethod | null;
  is_guardian: boolean;
  consent_contact: boolean;
  consent_contact_at: Iso | null;
  consent_marketing: boolean;
  consent_marketing_at: Iso | null;
  source: LeadSource;
  hubspot_contact_id: string | null;
  /** Client record details (migration 000009). Contact details only – never health information. */
  date_of_birth?: string | null;
  address?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  sport?: string | null;
  club?: string | null;
  /** Marketing (migration 000019): when they last unsubscribed from news emails, and opting out of review requests. */
  marketing_unsubscribed_at?: Iso | null;
  review_opt_out?: boolean;
  /** Where an imported client came from, e.g. "cliniko:7148078" (migration 000028). */
  external_ref?: string | null;
  /** Client categories, e.g. ["Body Tune"] (migration 000029). */
  tags?: string[];
  created_at: Iso;
  updated_at: Iso;
}

export interface Conversation {
  id: Uuid;
  channel: Channel;
  visitor_id: string;
  customer_id: Uuid | null;
  lead_id: Uuid | null;
  status: 'open' | 'escalated' | 'closed';
  needs_attention: boolean;
  attention_reason: string | null;
  ai_mode: 'openai' | 'guided';
  message_count: number;
  summary: string | null;
  state: Record<string, unknown>;
  last_message_at: Iso | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface Message {
  id: Uuid;
  conversation_id: Uuid;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  tool_name: string | null;
  metadata: Record<string, unknown>;
  created_at: Iso;
}

export interface Lead {
  id: Uuid;
  customer_id: Uuid;
  conversation_id: Uuid | null;
  lead_type: LeadType;
  source: LeadSource;
  service_interest: string | null;
  athlete_age_group: AgeGroup | null;
  stage: LeadStage;
  qualification_score: number;
  is_qualified: boolean;
  priority: 'high' | 'normal' | 'low';
  needs_attention: boolean;
  attention_reason: string | null;
  enquiry_details: string | null;
  follow_up_status: 'pending' | 'in_progress' | 'done';
  follow_up_due: Iso | null;
  assigned_to: Uuid | null;
  hubspot_deal_id: string | null;
  hubspot_sync_status: SyncStatus;
  hubspot_synced_at: Iso | null;
  /** Where they came from – tracked link, ad click or UTM tags (migration 000019). */
  attribution?: Attribution | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface LeadEvent {
  id: Uuid;
  lead_id: Uuid;
  event_type: 'created' | 'stage_changed' | 'note' | 'follow_up' | 'crm_sync' | 'enquiry' | 'assigned';
  detail: Record<string, unknown>;
  actor: string;
  created_at: Iso;
}

export interface Service {
  id: Uuid;
  slug: string;
  name: string;
  category: 'performance' | 'academy' | 'rehabilitation' | 'recovery' | 'testing';
  summary: string;
  duration_minutes: number | null;
  price_cents: number | null;
  price_unit: string | null;
  price_status: 'draft' | 'approved' | 'on_enquiry';
  availability: 'available' | 'pending_confirmation' | 'unavailable';
  bookable: boolean;
  payment_link_url: string | null;
  is_public: boolean;
  sort_order: number;
  /** Usual price, shown crossed out beside the offer price. Null when not on special. */
  standard_price_cents?: number | null;
  /** Short badge text for a special, e.g. "Introductory offer". */
  offer_label?: string | null;
  /** Conditions shown under the offer price, e.g. "For the first 10 athletes". */
  offer_terms?: string | null;
  /** Promote this service across the website and in ASPARC AI. */
  is_featured?: boolean;
  created_at: Iso;
  updated_at: Iso;
}

export interface KnowledgeItem {
  id: Uuid;
  key: string;
  category: 'business' | 'hours' | 'faq' | 'policy' | 'ai_rule' | 'settings';
  title: string;
  content: string;
  data: Record<string, unknown>;
  status: 'draft' | 'approved' | 'archived';
  is_public: boolean;
  updated_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export type NotificationType =
  | 'qualified_lead'
  | 'academy_enquiry'
  | 'club_partnership'
  | 'complaint'
  | 'unresolved_question'
  | 'booking_request'
  | 'payment_confirmation'
  | 'escalation'
  | 'daily_summary'
  | 'integration_error';

export interface Notification {
  id: Uuid;
  type: NotificationType;
  title: string;
  body: string;
  severity: 'info' | 'important' | 'urgent';
  link_path: string | null;
  lead_id: Uuid | null;
  conversation_id: Uuid | null;
  read_at: Iso | null;
  email_status: 'not_configured' | 'pending' | 'sent' | 'failed' | 'not_required';
  email_error: string | null;
  created_at: Iso;
}

export interface IntegrationLog {
  id: Uuid;
  integration: 'hubspot' | 'resend' | 'openai' | 'stripe' | 'cliniko' | 'whatsapp' | 'messenger';
  action: string;
  status: 'success' | 'error' | 'skipped';
  entity_type: string | null;
  entity_id: Uuid | null;
  detail: Record<string, unknown>;
  error: string | null;
  created_at: Iso;
}

export interface BookingRequest {
  id: Uuid;
  customer_id: Uuid;
  lead_id: Uuid | null;
  service_id: Uuid | null;
  service_name: string;
  preferred_days: string | null;
  preferred_times: string | null;
  notes: string | null;
  status: 'requested' | 'in_progress' | 'confirmed_by_staff' | 'declined' | 'cancelled';
  external_ref: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface AcademyRegistration {
  id: Uuid;
  guardian_customer_id: Uuid;
  lead_id: Uuid | null;
  athlete_first_name: string;
  athlete_last_name: string | null;
  athlete_age_group: AgeGroup;
  athlete_age: number | null;
  club_or_school: string | null;
  program_term: string | null;
  status: 'enquiry' | 'registration_submitted' | 'waitlist' | 'offered' | 'enrolled' | 'withdrawn';
  guardian_consent: boolean;
  guardian_consent_at: Iso | null;
  payment_status: 'not_requested' | 'link_sent' | 'paid' | 'refunded';
  created_at: Iso;
  updated_at: Iso;
}

export interface Payment {
  id: Uuid;
  customer_id: Uuid | null;
  provider: 'stripe' | 'bank_transfer';
  provider_ref: string;
  description: string | null;
  amount_cents: number;
  currency: string;
  status: 'succeeded' | 'refunded' | 'failed' | 'pending';
  paid_at: Iso | null;
  /** Which service was bought, from the Stripe Payment Link's metadata. */
  service_slug?: string | null;
  /** GST included in amount_cents. */
  tax_cents?: number | null;
  /** Refunded or credited so far (partial refunds, invoice credit notes). */
  refunded_cents?: number;
  created_at: Iso;
}

/** A bank transfer / PayID payment the client said they'd make (amounts over $200 – no card fees). */
export interface BankTransfer {
  id: Uuid;
  /** What the client puts in the transfer description, e.g. ASP-7KQ3MX. */
  reference: string;
  academy_enrolment_id: Uuid | null;
  service_id: Uuid | null;
  service_slug: string | null;
  customer_id: Uuid | null;
  payer_name: string;
  payer_email: string | null;
  payer_phone: string | null;
  description: string;
  amount_cents: number;
  status: 'awaiting' | 'received' | 'cancelled';
  due_at: Iso;
  received_at: Iso | null;
  received_by: string | null;
  payment_id: Uuid | null;
  note: string | null;
  created_at: Iso;
  updated_at: Iso;
}

/** What a payment actually brought in: nothing unless it succeeded, less any partial refund or credit. */
export function netCents(p: Pick<Payment, 'status' | 'amount_cents' | 'refunded_cents'>): number {
  return p.status === 'succeeded' ? Math.max(0, p.amount_cents - (p.refunded_cents ?? 0)) : 0;
}

export interface DailySummary {
  id: Uuid;
  summary_date: string; // YYYY-MM-DD (Melbourne)
  timezone: string;
  data: Record<string, unknown>;
  email_status: Notification['email_status'];
  created_at: Iso;
}

export interface AdminUser {
  id: Uuid;
  email: string;
  full_name: string | null;
  role: Role;
  active: boolean;
  password_hash: string | null; // local backend only; Supabase Auth holds passwords in production
  last_login_at: Iso | null;
  created_at: Iso;
  updated_at: Iso;
}

/** Weekly working hours: keys '0'–'6' (0 = Sunday), minutes from midnight in Melbourne local time. */
export type WeeklyHours = Record<string, { start: number; end: number }[]>;

export interface Practitioner {
  id: Uuid;
  name: string;
  title: string | null;
  service_ids: Uuid[];
  weekly_hours: WeeklyHours;
  buffer_minutes: number;
  active: boolean;
  /** The same person in the staff planner – lets them see health forms for their own clients. */
  staff_member_id?: Uuid | null;
  /** Shades their bookings on the calendar (#RRGGBB). Null = picked automatically. */
  colour?: string | null;
  created_at: Iso;
  updated_at: Iso;
}

/** Time off for a practitioner – or the whole clinic when practitioner_id is null (migration 000024). */
export const TIME_OFF_REASONS = ['leave', 'sick', 'training', 'personal', 'public_holiday', 'other'] as const;
export const TIME_OFF_LABELS: Record<(typeof TIME_OFF_REASONS)[number], string> = {
  leave: 'Annual leave',
  sick: 'Sick',
  training: 'Training / course',
  personal: 'Personal',
  public_holiday: 'Public holiday / clinic closed',
  other: 'Other',
};
export interface PractitionerTimeOff {
  id: Uuid;
  practitioner_id: Uuid | null;
  starts_at: Iso;
  ends_at: Iso;
  all_day: boolean;
  reason: (typeof TIME_OFF_REASONS)[number];
  note: string | null;
  created_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface Appointment {
  id: Uuid;
  practitioner_id: Uuid;
  service_id: Uuid | null;
  service_name: string;
  customer_id: Uuid;
  starts_at: Iso;
  ends_at: Iso;
  /** ends_at plus the practitioner's buffer – the range that may not overlap another booking. */
  blocked_until: Iso;
  /** Bookings made together as one repeating booking share this id (migration 000010). */
  series_id?: Uuid | null;
  status: 'confirmed' | 'cancelled' | 'completed' | 'no_show';
  notes: string | null;
  cancel_reason: string | null;
  /** The service's list price when booked (null when priced on enquiry). Absent until migration 000004 is applied. */
  price_cents?: number | null;
  /** Price after a staff discount or adjustment; null means the list price applies. */
  final_price_cents?: number | null;
  price_note?: string | null;
  source: string;
  /** Where an online booking came from, and the offer code used (migration 000019). */
  attribution?: Attribution | null;
  promo_code?: string | null;
  /** How and when the client paid (staff mark it; migration 000026). Null = not paid yet. */
  paid_cents?: number | null;
  paid_method?: PayMethod | null;
  paid_at?: Iso | null;
  paid_by?: string | null;
  created_at: Iso;
  updated_at: Iso;
}

/** How money came in: cash or card in the clinic, online (Stripe), or a bank transfer / PayID. */
export const PAY_METHODS = ['cash', 'card', 'online', 'bank_transfer'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];
export const PAY_METHOD_LABELS: Record<PayMethod, string> = { cash: 'Cash', card: 'Card', online: 'Online', bank_transfer: 'Bank transfer' };

/** Where revenue comes from, for the revenue reports. */
export const REVENUE_AREAS = ['clinic', 'academy', 'clubs', 'other'] as const;
export type RevenueArea = (typeof REVENUE_AREAS)[number];
export const REVENUE_AREA_LABELS: Record<RevenueArea, string> = { clinic: 'Clinic bookings', academy: 'Academy', clubs: 'Clubs', other: 'Other work' };

/** One-off income with no booking, invoice or online payment behind it (migration 000026). */
export interface OtherIncome {
  id: Uuid;
  received_on: string; // YYYY-MM-DD
  area: RevenueArea;
  method: PayMethod;
  amount_cents: number;
  description: string;
  created_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

// ------------------------------------------------------------------ staff planner
export const JOB_TYPES = ['club_session', 'testing', 'academy', 'one_to_one', 'massage_clinic', 'match_day', 'admin', 'other'] as const;
export type JobType = (typeof JOB_TYPES)[number];
export const JOB_TYPE_LABELS: Record<JobType, string> = {
  club_session: 'Club session',
  testing: 'Testing',
  academy: 'Academy',
  one_to_one: '1:1 sessions',
  massage_clinic: 'Massage clinic',
  match_day: 'Match day',
  admin: 'Admin',
  other: 'Other',
};
export const LOCATION_KINDS = ['asparc', 'club', 'school', 'client_site', 'other'] as const;
export const LEAVE_REASONS = ['leave', 'unavailable', 'sick', 'other'] as const;

export interface AcademySession {
  id: Uuid;
  group_key: 'foundation' | 'athletic' | 'performance';
  /** 1 = Monday … 7 = Sunday */
  weekday: number;
  start_minutes: number;
  end_minutes: number;
  capacity: number;
  location: string;
  active: boolean;
  created_at: Iso;
  updated_at: Iso;
}

export interface AcademyEnrolment {
  id: Uuid;
  customer_id: Uuid;
  athlete_name: string;
  athlete_dob: string;
  group_key: AcademySession['group_key'];
  package: 'term_1x' | 'term_2x' | 'annual' | 'casual';
  session_ids: Uuid[];
  casual_date: string | null;
  term_label: string;
  status: 'awaiting_payment' | 'confirmed' | 'waitlist' | 'cancelled';
  price_cents: number | null;
  paid_at: Iso | null;
  payment_ref: string | null;
  club: string | null;
  parent_note: string | null;
  staff_note: string | null;
  guardian_consent: boolean;
  consent_marketing: boolean;
  source: string;
  created_at: Iso;
  updated_at: Iso;
}

export interface ClientNote {
  id: Uuid;
  customer_id: Uuid;
  author_id: Uuid | null;
  author_name: string | null;
  body: string;
  created_at: Iso;
}

export const INTAKE_REVIEW = ['not_needed', 'needs_review', 'cleared', 'not_cleared'] as const;
export type IntakeReview = (typeof INTAKE_REVIEW)[number];

/** The pre-visit form. Contains HEALTH INFORMATION – see lib/clients/access.ts for who may read it. */
export interface IntakeForm {
  id: Uuid;
  customer_id: Uuid;
  status: 'sent' | 'submitted' | 'cancelled';
  sent_at: Iso;
  sent_by: string | null;
  sent_to: string | null;
  reason: 'first_booking' | 'yearly_recheck' | 'manual';
  expires_at: Iso;
  submitted_at: Iso | null;
  for_whom: 'self' | 'child' | null;
  athlete_name: string | null;
  athlete_dob: string | null;
  details: Record<string, unknown>;
  screening: Record<string, unknown>;
  health: Record<string, unknown>;
  screening_flags: number;
  review_status: IntakeReview;
  reviewed_by: string | null;
  reviewed_at: Iso | null;
  review_note: string | null;
  consent_health: boolean;
  consent_risk: boolean;
  consent_marketing: boolean;
  signature_name: string | null;
  valid_until: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface StaffMember {
  id: Uuid;
  full_name: string;
  email: string | null;
  phone: string | null;
  role_title: string | null;
  employment_type: 'employee' | 'contractor';
  admin_user_id: Uuid | null;
  /** Secret for the personal calendar feed. Never sent to the browser except to its owner or a manager. */
  calendar_token: string;
  active: boolean;
  created_at: Iso;
  updated_at: Iso;
}

export interface WorkLocation {
  id: Uuid;
  name: string;
  kind: (typeof LOCATION_KINDS)[number];
  address: string | null;
  access_notes: string | null;
  colour: string;
  client_id: Uuid | null;
  active: boolean;
  created_at: Iso;
  updated_at: Iso;
}

export interface PlannerJob {
  id: Uuid;
  title: string;
  job_type: JobType;
  location_id: Uuid;
  client_id: Uuid | null;
  starts_at: Iso;
  ends_at: Iso;
  notes: string | null;
  status: 'scheduled' | 'cancelled';
  /** Jobs added together (several days and/or repeating weekly) share a series. Absent until migration 000008. */
  series_id?: Uuid | null;
  created_by: Uuid | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface PlannerAssignment {
  id: Uuid;
  job_id: Uuid;
  staff_id: Uuid;
  covering_for_staff_id: Uuid | null;
  cover_reason: string | null;
  acknowledged_at: Iso | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface PlannerWeek {
  id: Uuid;
  week_start: string; // YYYY-MM-DD, a Monday
  published_at: Iso | null;
  published_by: Uuid | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface PlannerChange {
  id: Uuid;
  week_start: string;
  staff_id: Uuid;
  job_id: Uuid | null;
  summary: string;
  notified_at: Iso | null;
  created_at: Iso;
}

export interface StaffLeave {
  id: Uuid;
  staff_id: Uuid;
  start_date: string;
  end_date: string;
  reason: (typeof LEAVE_REASONS)[number];
  created_at: Iso;
}

export interface StaffReminder {
  id: Uuid;
  staff_id: Uuid;
  kind: 'week' | 'update' | 'day_before';
  ref: string;
  status: 'sent' | 'not_configured' | 'no_email' | 'failed';
  created_at: Iso;
}

// ------------------------------------------------------------------ client billing (owner only)
export const CLIENT_KINDS = ['club', 'school', 'association', 'corporate', 'individual', 'other'] as const;
export const BILLING_MODELS = ['monthly_retainer', 'per_session', 'per_athlete', 'term_fee', 'fixed_project'] as const;
export type BillingModel = (typeof BILLING_MODELS)[number];
export const BILLING_MODEL_LABELS: Record<BillingModel, string> = {
  monthly_retainer: 'Monthly retainer',
  per_session: 'Per session',
  per_athlete: 'Per athlete',
  term_fee: 'Term fee',
  fixed_project: 'Fixed project',
};

export interface Client {
  id: Uuid;
  name: string;
  kind: (typeof CLIENT_KINDS)[number];
  abn: string | null;
  contact_name: string | null;
  billing_email: string | null;
  phone: string | null;
  stripe_customer_id: string | null;
  status: 'prospect' | 'active' | 'paused' | 'ended';
  notes: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface ClientAgreement {
  id: Uuid;
  client_id: Uuid;
  title: string;
  billing_model: BillingModel;
  rate_cents: number;
  agreed_value_cents: number | null;
  start_date: string;
  end_date: string | null;
  payment_terms_days: number;
  inclusions: string | null;
  status: 'proposed' | 'active' | 'ended';
  created_at: Iso;
  updated_at: Iso;
}

export interface ClientInvoice {
  id: Uuid;
  client_id: Uuid;
  agreement_id: Uuid | null;
  number: string;
  issued_on: string;
  due_on: string;
  amount_cents: number;
  gst_cents: number;
  amount_paid_cents: number;
  paid_on: string | null;
  method: 'stripe' | 'bank_transfer' | 'cash' | 'other' | null;
  status: 'open' | 'paid' | 'void';
  stripe_invoice_id: string | null;
  hosted_invoice_url: string | null;
  notes: string | null;
  created_at: Iso;
  updated_at: Iso;
}

/** A person who can sign in to the Members area (/members). Never a staff account. */
export interface Member {
  id: Uuid;
  email: string;
  full_name: string;
  club: string | null;
  team: string | null;
  /** A parent/guardian account for an under-18 player (athlete_name). */
  is_guardian: boolean;
  athlete_name: string | null;
  access_hub: boolean;
  access_warmup: boolean;
  access_downloads: boolean;
  access_biomech: boolean;
  /** Training IQ: the client's training program in the Members area (migration 000027). */
  access_training?: boolean;
  /** The client record this login belongs to (migration 000027). */
  customer_id?: Uuid | null;
  /** Switched off by staff = no access, effective immediately. */
  active: boolean;
  password_hash: string | null;
  password_set_at: Iso | null;
  /** Id of the one link currently allowed to set the password. */
  invite_nonce: string | null;
  invite_expires_at: Iso | null;
  invited_at: Iso | null;
  invited_by: string | null;
  last_login_at: Iso | null;
  login_count: number;
  notes: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface MovementAnalysis {
  id: Uuid;
  customer_id: Uuid | null;
  athlete_name: string;
  athlete_email: string | null;
  movement: 'squat' | 'run' | 'land' | 'slsq' | 'hinge' | 'jump' | 'djump' | 'sprint' | 'posture' | 'custom';
  view: 'side' | 'front';
  duration_s: number;
  quality: number;
  summary: Record<string, unknown>;
  moments: unknown[];
  rubric: Record<string, unknown>;
  narrative: Record<string, unknown>;
  score: number | null;
  band: string;
  offer_service_id: Uuid | null;
  storage_consent: boolean;
  video_path: string | null;
  pdf_path: string | null;
  thumb_path: string | null;
  share_nonce: string | null;
  share_expires_at: Iso | null;
  emailed_at: Iso | null;
  viewed_at: Iso | null;
  opted_in_at: Iso | null;
  opt_in_choice: 'program' | 'book' | 'paid' | null;
  /** The report (testing session) this test belongs to (migration 000018). */
  report_id: Uuid | null;
  created_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

/** One report per testing session: several tests for one athlete, one link, one PDF. */
export interface MovementReport {
  id: Uuid;
  customer_id: Uuid | null;
  athlete_name: string;
  athlete_email: string | null;
  status: 'draft' | 'ready';
  narrative: Record<string, unknown>;
  /** The suggested program, seen only by staff. */
  program: unknown[];
  /** What a practitioner chose to share with the athlete (null until shared). */
  program_shared: unknown[] | null;
  program_shared_at: Iso | null;
  program_shared_by: string | null;
  offer_service_id: Uuid | null;
  storage_consent: boolean;
  pdf_path: string | null;
  thumb_path: string | null;
  share_nonce: string | null;
  share_expires_at: Iso | null;
  emailed_at: Iso | null;
  viewed_at: Iso | null;
  opted_in_at: Iso | null;
  opt_in_choice: 'program' | 'book' | 'paid' | null;
  created_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

// ------------------------------------------------------------------ marketing (migration 000019)
/** Where a visitor came from, kept for 30 days in a first-party cookie. */
export interface Attribution {
  source: string;
  medium: string | null;
  campaign: string | null;
  /** Tracked link slug (asparc.com.au/go/<slug>) when they came through one. */
  link: string | null;
  /** An ad click id was present (gclid = Google Ads, fbclid = Meta). The id itself is not kept. */
  click: 'gclid' | 'fbclid' | null;
  landing: string | null;
  at: Iso;
}

/** Anonymous website activity (migration 000030): no IP, cookie or browser details. */
export const SITE_EVENT_KINDS = ['view', 'book_click', 'call_click', 'email_click', 'link_click'] as const;
export type SiteEventKind = (typeof SITE_EVENT_KINDS)[number];
export interface SiteEvent {
  id: Uuid;
  created_at: Iso;
  kind: SiteEventKind;
  path: string;
  source: string;
  device: 'mobile' | 'tablet' | 'desktop';
  /** First page view of the day on that device. */
  visitor: boolean;
}

export interface MarketingLink {
  id: Uuid;
  slug: string;
  name: string;
  channel: string;
  campaign: string | null;
  destination: string;
  clicks: number;
  last_clicked_at: Iso | null;
  active: boolean;
  created_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface PromoCode {
  id: Uuid;
  code: string;
  description: string;
  discount_type: 'percent' | 'amount';
  /** Percent (1–100) or cents. */
  discount_value: number;
  /** Service slugs it applies to; empty = every service with a price. */
  service_slugs: string[];
  starts_on: string | null;
  ends_on: string | null;
  max_uses: number | null;
  uses: number;
  first_visit_only: boolean;
  campaign: string | null;
  active: boolean;
  /** Shown in the website's booking bar (migration 000021). */
  show_on_site?: boolean;
  created_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface EmailCampaign {
  id: Uuid;
  name: string;
  subject: string;
  preheader: string | null;
  heading: string;
  body: string;
  cta_label: string | null;
  cta_url: string | null;
  status: 'draft' | 'sending' | 'sent';
  recipients: number;
  sent_count: number;
  failed_count: number;
  test_sent_at: Iso | null;
  started_at: Iso | null;
  sent_at: Iso | null;
  sent_by: string | null;
  /** When the campaign bot asked Johnny to approve it (migration 000020). */
  approval_requested_at?: Iso | null;
  created_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface EmailSend {
  id: Uuid;
  campaign_id: Uuid;
  customer_id: Uuid | null;
  email: string;
  status: 'queued' | 'sent' | 'failed' | 'skipped';
  provider_id: string | null;
  error: string | null;
  sent_at: Iso | null;
  created_at: Iso;
}

export interface ReviewRequest {
  id: Uuid;
  customer_id: Uuid;
  appointment_id: Uuid | null;
  email: string;
  status: 'sent' | 'failed' | 'skipped';
  error: string | null;
  sent_at: Iso | null;
  created_by: string | null;
  created_at: Iso;
}

export const SOCIAL_CHANNELS = ['instagram', 'facebook', 'google', 'tiktok', 'other'] as const;
export const SOCIAL_FORMATS = ['reel', 'carousel', 'image', 'story', 'post'] as const;
export const SOCIAL_STATUSES = ['idea', 'draft', 'ready', 'posted'] as const;
export interface SocialPost {
  id: Uuid;
  post_date: string;
  channel: (typeof SOCIAL_CHANNELS)[number];
  format: (typeof SOCIAL_FORMATS)[number];
  title: string;
  caption: string;
  hashtags: string;
  status: (typeof SOCIAL_STATUSES)[number];
  media_url: string | null;
  link_id: Uuid | null;
  posted_url: string | null;
  notes: string | null;
  /** Campaign bot (migration 000020). */
  media_path?: string | null;
  bot_drafted_at?: Iso | null;
  approved_at?: Iso | null;
  approved_by?: string | null;
  pack_sent_at?: Iso | null;
  published_at?: Iso | null;
  publish_error?: string | null;
  created_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface AdSpend {
  id: Uuid;
  /** Monday of the week (Melbourne). */
  week_start: string;
  channel: 'google_ads' | 'meta_ads';
  amount_cents: number;
  entered_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface BotEvent {
  id: Uuid;
  kind: 'run' | 'draft' | 'pack' | 'publish' | 'report' | 'alert' | 'approval_request' | 'error';
  dedupe_key: string | null;
  summary: string;
  detail: Record<string, unknown>;
  created_at: Iso;
}

// ------------------------------------------------------------------ performance testing (migration 000022)
export interface PerfTeam {
  id: Uuid;
  name: string;
  age_group: string | null;
  season: string | null;
  colour: string;
  /** Secret part of the team's sign-up link (null = no link made yet). */
  signup_token: string | null;
  signup_open: boolean;
  notes: string | null;
  created_at: Iso;
  updated_at: Iso;
}
// ------------------------------------------------------------------ Training IQ (training)

export const EXERCISE_CATEGORIES = ['resistance', 'running', 'conditioning', 'plyometric', 'mobility_rehab'] as const;
export type ExerciseCategory = (typeof EXERCISE_CATEGORIES)[number];
export const EXERCISE_CATEGORY_LABELS: Record<ExerciseCategory, string> = {
  resistance: 'Resistance',
  running: 'Running & speed',
  conditioning: 'Conditioning',
  plyometric: 'Plyometrics',
  mobility_rehab: 'Mobility & rehab',
};

export interface ExerciseMedia {
  kind: 'image' | 'video';
  /** Path in private storage (training/exercises/<id>/<file>). */
  path: string;
  stage: 'start' | 'mid' | 'finish' | null;
  caption: string | null;
}

export interface Exercise {
  id: Uuid;
  slug: string;
  name: string;
  category: ExerciseCategory;
  subtype: string | null;
  primary_muscle: string | null;
  secondary_muscles: string[];
  equipment: string[];
  description: string | null;
  instructions: string[];
  cues: string[];
  /** Default prescription when added to a session (see lib/training/prescription.ts). */
  defaults: Record<string, unknown>;
  media: ExerciseMedia[];
  /** Built-in original ASPARC illustration key (lib/training/illustrations.ts). */
  illustration: string | null;
  is_custom: boolean;
  archived: boolean;
  created_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface TrainingGroup {
  id: Uuid;
  name: string;
  description: string | null;
  customer_ids: Uuid[];
  archived: boolean;
  created_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface TrainingSession {
  id: Uuid;
  name: string;
  description: string | null;
  /** Blocks of prescribed items (lib/training/prescription.ts → Block). */
  blocks: unknown[];
  is_template: boolean;
  archived: boolean;
  created_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface TrainingProgram {
  id: Uuid;
  name: string;
  description: string | null;
  goals: string[];
  weeks: number;
  /** Days, phases and activity targets (lib/training/programs.ts → ProgramStructure). */
  structure: Record<string, unknown>;
  is_template: boolean;
  template_id: Uuid | null;
  archived: boolean;
  created_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface TrainingAssignment {
  id: Uuid;
  program_id: Uuid;
  customer_id: Uuid;
  athlete_name: string | null;
  group_kind: 'academy' | 'perf_team' | 'training_group' | null;
  group_ref: string | null;
  start_date: string;
  status: 'active' | 'paused' | 'completed' | 'cancelled';
  coach: string | null;
  profile: Record<string, unknown>;
  created_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface WorkoutLog {
  id: Uuid;
  assignment_id: Uuid | null;
  customer_id: Uuid;
  day_key: string | null;
  week: number | null;
  performed_on: string;
  title: string | null;
  entries: unknown[];
  session_rpe: number | null;
  duration_min: number | null;
  notes: string | null;
  logged_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export const ACTIVITY_KINDS = ['steps', 'treadmill', 'rowing', 'bike', 'walk', 'mobility', 'other'] as const;
export interface ActivityLog {
  id: Uuid;
  customer_id: Uuid;
  assignment_id: Uuid | null;
  performed_on: string;
  kind: (typeof ACTIVITY_KINDS)[number];
  steps: number | null;
  duration_min: number | null;
  distance_m: number | null;
  incline_pct: number | null;
  rpe: number | null;
  notes: string | null;
  logged_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface NutritionTarget {
  id: Uuid;
  customer_id: Uuid;
  effective_from: string;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  notes: string | null;
  set_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export const MEASUREMENT_FIELDS = ['weight_kg', 'height_cm', 'chest_cm', 'waist_cm', 'shoulders_cm', 'arm_left_cm', 'arm_right_cm', 'thigh_left_cm', 'thigh_right_cm', 'body_fat_pct'] as const;
export type MeasurementField = (typeof MEASUREMENT_FIELDS)[number];
export interface BodyMeasurement extends Partial<Record<MeasurementField, number | null>> {
  id: Uuid;
  customer_id: Uuid;
  measured_on: string;
  notes: string | null;
  recorded_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface PerfAthlete {
  id: Uuid;
  customer_id: Uuid;
  team_id: Uuid | null;
  /** Needed to pick the right norms. */
  sex: 'M' | 'F' | null;
  position: string | null;
  dominant_leg: 'left' | 'right' | 'both' | null;
  squad_number: number | null;
  status: 'active' | 'injured' | 'inactive';
  notes: string | null;
  created_at: Iso;
  updated_at: Iso;
}
export interface PerfSession {
  id: Uuid;
  name: string;
  team_id: Uuid | null;
  /** YYYY-MM-DD */
  date: string;
  status: 'draft' | 'in_progress' | 'completed';
  location: string | null;
  surface: string | null;
  conditions: string | null;
  tester: string | null;
  tests: string[];
  /** customer ids */
  athlete_ids: string[];
  notes: string | null;
  created_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}
export interface PerfResult {
  id: Uuid;
  session_id: Uuid;
  customer_id: Uuid;
  test_key: string;
  value: number;
  trials: number[];
  extra: Record<string, unknown> | null;
  status: 'completed' | 'invalid';
  pain_flag: boolean;
  notes: string | null;
  created_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}
/** A test staff built in the dashboard. Results use test_key = key (or key_left / key_right). */
export interface PerfCustomTest {
  id: Uuid;
  key: string;
  name: string;
  short: string;
  domain: 'speed' | 'power' | 'agility' | 'fitness' | 'mobility' | 'strength' | 'body';
  unit: string;
  higher: boolean;
  dp: number;
  min_value: number;
  max_value: number;
  trials: 'best' | 'none';
  bilateral: boolean;
  /** { type: 'abs' | 'pct', value, source? } */
  noise: Record<string, unknown>;
  /** Benchmarks: cut-offs or percentile tables, each with its basis and source. */
  norms: unknown[];
  protocol: Record<string, unknown>;
  why: string | null;
  exercises: string[];
  status: 'active' | 'archived';
  created_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}
export interface PerfReport {
  id: Uuid;
  session_id: Uuid;
  customer_id: Uuid | null;
  athlete_name: string;
  athlete_email: string | null;
  status: 'draft' | 'ready';
  evaluation: Record<string, unknown>;
  narrative: Record<string, unknown>;
  /** The suggested program, seen only by staff. */
  program: unknown[];
  program_shared: unknown[] | null;
  program_shared_at: Iso | null;
  program_shared_by: string | null;
  /** Services (programs with a payment link) offered on the athlete's report. */
  offer_service_ids: string[];
  share_nonce: string | null;
  share_expires_at: Iso | null;
  emailed_at: Iso | null;
  viewed_at: Iso | null;
  opted_in_at: Iso | null;
  opt_in_choice: 'program' | 'book' | 'buy' | null;
  purchase_service_id: Uuid | null;
  purchase_clicked_at: Iso | null;
  created_by: string | null;
  created_at: Iso;
  updated_at: Iso;
}

export interface Tables {
  practitioner_time_off: PractitionerTimeOff;
  bank_transfers: BankTransfer;
  other_income: OtherIncome;
  exercises: Exercise;
  training_groups: TrainingGroup;
  training_sessions: TrainingSession;
  training_programs: TrainingProgram;
  training_assignments: TrainingAssignment;
  workout_logs: WorkoutLog;
  activity_logs: ActivityLog;
  nutrition_targets: NutritionTarget;
  body_measurements: BodyMeasurement;
  customers: Customer;
  academy_sessions: AcademySession;
  academy_enrolments: AcademyEnrolment;
  client_notes: ClientNote;
  intake_forms: IntakeForm;
  conversations: Conversation;
  messages: Message;
  leads: Lead;
  lead_events: LeadEvent;
  services: Service;
  knowledge_base: KnowledgeItem;
  notifications: Notification;
  integration_logs: IntegrationLog;
  booking_requests: BookingRequest;
  academy_registrations: AcademyRegistration;
  payments: Payment;
  daily_summaries: DailySummary;
  admin_users: AdminUser;
  practitioners: Practitioner;
  appointments: Appointment;
  staff_members: StaffMember;
  work_locations: WorkLocation;
  planner_jobs: PlannerJob;
  planner_assignments: PlannerAssignment;
  planner_weeks: PlannerWeek;
  planner_changes: PlannerChange;
  staff_leave: StaffLeave;
  staff_reminders: StaffReminder;
  clients: Client;
  client_agreements: ClientAgreement;
  client_invoices: ClientInvoice;
  members: Member;
  movement_analyses: MovementAnalysis;
  movement_reports: MovementReport;
  marketing_links: MarketingLink;
  site_events: SiteEvent;
  promo_codes: PromoCode;
  email_campaigns: EmailCampaign;
  email_sends: EmailSend;
  review_requests: ReviewRequest;
  social_posts: SocialPost;
  ad_spend: AdSpend;
  bot_events: BotEvent;
  perf_teams: PerfTeam;
  perf_athletes: PerfAthlete;
  perf_sessions: PerfSession;
  perf_results: PerfResult;
  perf_reports: PerfReport;
  perf_custom_tests: PerfCustomTest;
}
export type TableName = keyof Tables;
