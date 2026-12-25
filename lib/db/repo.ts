import type { TableName, Tables } from './types';

export type Row<T extends TableName> = Tables[T];

export interface ListOptions<T extends TableName> {
  /** Equality filters */
  eq?: Partial<Record<keyof Row<T>, string | number | boolean | null>>;
  /** created_at >= since (ISO) */
  since?: string;
  /** created_at < until (ISO) */
  until?: string;
  /** Range on another column: column >= gte and column < lt (ISO timestamps or YYYY-MM-DD dates). */
  range?: { column: keyof Row<T>; gte?: string; lt?: string };
  orderBy?: keyof Row<T>;
  ascending?: boolean;
  limit?: number;
}

/**
 * Minimal persistence contract used by every domain service.
 * Two implementations: Supabase (PostgREST over fetch) and Local (JSON / memory).
 * Keeping it this small means domain logic is tested once and runs on both.
 */
export interface Repo {
  readonly kind: 'supabase' | 'local';
  insert<T extends TableName>(table: T, row: Partial<Row<T>>): Promise<Row<T>>;
  /** Inserts several rows in one request (every row must have the same keys). */
  insertMany<T extends TableName>(table: T, rows: Partial<Row<T>>[]): Promise<Row<T>[]>;
  update<T extends TableName>(table: T, id: string, patch: Partial<Row<T>>): Promise<Row<T> | null>;
  get<T extends TableName>(table: T, id: string): Promise<Row<T> | null>;
  findOne<T extends TableName>(table: T, eq: ListOptions<T>['eq']): Promise<Row<T> | null>;
  list<T extends TableName>(table: T, opts?: ListOptions<T>): Promise<Row<T>[]>;
  count<T extends TableName>(table: T, opts?: Omit<ListOptions<T>, 'limit' | 'orderBy'>): Promise<number>;
  remove<T extends TableName>(table: T, id: string): Promise<void>;
}

/** Column defaults applied by the local store (Postgres applies its own). */
export const DEFAULTS: { [K in TableName]?: Partial<Tables[K]> } = {
  customers: {
    phone: null,
    email: null,
    preferred_contact: null,
    is_guardian: false,
    consent_contact: false,
    consent_contact_at: null,
    consent_marketing: false,
    consent_marketing_at: null,
    source: 'other',
    hubspot_contact_id: null,
    date_of_birth: null,
    address: null,
    emergency_contact_name: null,
    emergency_contact_phone: null,
    external_ref: null,
    tags: [],
    sport: null,
    club: null,
  },
  conversations: {
    channel: 'website',
    customer_id: null,
    lead_id: null,
    status: 'open',
    needs_attention: false,
    attention_reason: null,
    ai_mode: 'guided',
    message_count: 0,
    summary: null,
    state: {},
    last_message_at: null,
  },
  messages: { tool_name: null, metadata: {} },
  leads: {
    conversation_id: null,
    lead_type: 'general',
    source: 'other',
    service_interest: null,
    athlete_age_group: null,
    stage: 'new_enquiry',
    qualification_score: 0,
    is_qualified: false,
    priority: 'normal',
    needs_attention: false,
    attention_reason: null,
    enquiry_details: null,
    follow_up_status: 'pending',
    follow_up_due: null,
    assigned_to: null,
    hubspot_deal_id: null,
    hubspot_sync_status: 'not_configured',
    hubspot_synced_at: null,
  },
  lead_events: { detail: {}, actor: 'system' },
  services: {
    summary: '',
    duration_minutes: null,
    price_cents: null,
    price_unit: null,
    price_status: 'on_enquiry',
    availability: 'pending_confirmation',
    bookable: false,
    payment_link_url: null,
    is_public: true,
    sort_order: 0,
    standard_price_cents: null,
    offer_label: null,
    offer_terms: null,
    is_featured: false,
  },
  knowledge_base: { content: '', data: {}, status: 'draft', is_public: true, updated_by: null },
  notifications: {
    body: '',
    severity: 'info',
    link_path: null,
    lead_id: null,
    conversation_id: null,
    read_at: null,
    email_status: 'not_required',
    email_error: null,
  },
  integration_logs: { entity_type: null, entity_id: null, detail: {}, error: null },
  booking_requests: {
    lead_id: null,
    service_id: null,
    preferred_days: null,
    preferred_times: null,
    notes: null,
    status: 'requested',
    external_ref: null,
  },
  academy_registrations: {
    lead_id: null,
    athlete_last_name: null,
    athlete_age: null,
    club_or_school: null,
    program_term: null,
    status: 'enquiry',
    guardian_consent: false,
    guardian_consent_at: null,
    payment_status: 'not_requested',
  },
  payments: { customer_id: null, provider: 'stripe', description: null, currency: 'aud', paid_at: null, service_slug: null, tax_cents: null, refunded_cents: 0 },
  daily_summaries: { timezone: 'Australia/Melbourne', email_status: 'not_required' },
  admin_users: { full_name: null, role: 'staff', active: true, password_hash: null, last_login_at: null },
  practitioners: { title: null, service_ids: [], weekly_hours: {}, buffer_minutes: 0, active: true, staff_member_id: null, colour: null },
  client_notes: { author_id: null, author_name: null },
  academy_sessions: { capacity: 12, location: '104/12 Ormond Blvd, Bundoora', active: true },
  academy_enrolments: { session_ids: [], casual_date: null, term_label: 'Term 1 2027', status: 'awaiting_payment', price_cents: null, paid_at: null, payment_ref: null, club: null, parent_note: null, staff_note: null, consent_marketing: false, source: 'website' },
  intake_forms: {
    status: 'sent', sent_by: null, sent_to: null, reason: 'manual', submitted_at: null, for_whom: null, athlete_name: null, athlete_dob: null,
    details: {}, screening: {}, health: {}, screening_flags: 0, review_status: 'not_needed', reviewed_by: null, reviewed_at: null, review_note: null,
    consent_health: false, consent_risk: false, consent_marketing: false, signature_name: null, valid_until: null,
  },
  staff_members: { email: null, phone: null, role_title: null, employment_type: 'employee', admin_user_id: null, active: true },
  work_locations: { kind: 'other', address: null, access_notes: null, colour: '#14519C', client_id: null, active: true },
  planner_jobs: { job_type: 'other', client_id: null, notes: null, status: 'scheduled', series_id: null, created_by: null },
  planner_assignments: { covering_for_staff_id: null, cover_reason: null, acknowledged_at: null },
  planner_weeks: { published_at: null, published_by: null },
  planner_changes: { job_id: null, notified_at: null },
  staff_leave: { reason: 'leave' },
  clients: { kind: 'club', abn: null, contact_name: null, billing_email: null, phone: null, stripe_customer_id: null, status: 'active', notes: null },
  client_agreements: { agreed_value_cents: null, end_date: null, payment_terms_days: 14, inclusions: null, status: 'active' },
  client_invoices: { agreement_id: null, gst_cents: 0, amount_paid_cents: 0, paid_on: null, method: null, status: 'open', stripe_invoice_id: null, hosted_invoice_url: null, notes: null },
  practitioner_time_off: { practitioner_id: null, all_day: true, reason: 'leave', note: null, created_by: null },
  other_income: { created_by: null },
  exercises: { subtype: null, primary_muscle: null, secondary_muscles: [], equipment: [], description: null, instructions: [], cues: [], defaults: {}, media: [], illustration: null, is_custom: false, archived: false, created_by: null },
  training_groups: { description: null, customer_ids: [], archived: false, created_by: null },
  training_sessions: { description: null, blocks: [], is_template: true, archived: false, created_by: null },
  training_programs: { description: null, goals: [], weeks: 12, structure: {}, is_template: true, template_id: null, archived: false, created_by: null },
  training_assignments: { athlete_name: null, group_kind: null, group_ref: null, status: 'active', coach: null, profile: {}, created_by: null },
  workout_logs: { assignment_id: null, day_key: null, week: null, title: null, entries: [], session_rpe: null, duration_min: null, notes: null, logged_by: null },
  activity_logs: { assignment_id: null, steps: null, duration_min: null, distance_m: null, incline_pct: null, rpe: null, notes: null, logged_by: null },
  nutrition_targets: { calories: null, protein_g: null, carbs_g: null, fat_g: null, notes: null, set_by: null },
  body_measurements: { weight_kg: null, height_cm: null, chest_cm: null, waist_cm: null, shoulders_cm: null, arm_left_cm: null, arm_right_cm: null, thigh_left_cm: null, thigh_right_cm: null, body_fat_pct: null, notes: null, recorded_by: null },
  bank_transfers: { academy_enrolment_id: null, service_id: null, service_slug: null, customer_id: null, payer_email: null, payer_phone: null, status: 'awaiting', received_at: null, received_by: null, payment_id: null, note: null },
  appointments: { service_id: null, status: 'confirmed', notes: null, cancel_reason: null, source: 'website', price_cents: null, final_price_cents: null, price_note: null, series_id: null, paid_cents: null, paid_method: null, paid_at: null, paid_by: null },
  movement_analyses: {
    customer_id: null, athlete_email: null, duration_s: 0, quality: 0, summary: {}, moments: [], rubric: {}, narrative: {}, score: null, band: 'Not rated',
    offer_service_id: null, storage_consent: false, video_path: null, pdf_path: null, thumb_path: null, share_nonce: null, share_expires_at: null,
    emailed_at: null, viewed_at: null, opted_in_at: null, opt_in_choice: null, report_id: null, created_by: null,
  },
  movement_reports: {
    customer_id: null, athlete_email: null, status: 'draft', narrative: {}, program: [], program_shared: null, program_shared_at: null, program_shared_by: null,
    offer_service_id: null, storage_consent: false, pdf_path: null, thumb_path: null, share_nonce: null, share_expires_at: null,
    emailed_at: null, viewed_at: null, opted_in_at: null, opt_in_choice: null, created_by: null,
  },
  marketing_links: { campaign: null, clicks: 0, last_clicked_at: null, active: true, created_by: null },
  site_events: { source: 'Direct', device: 'desktop', visitor: false },
  promo_codes: { service_slugs: [], starts_on: null, ends_on: null, max_uses: null, uses: 0, first_visit_only: false, campaign: null, active: true, created_by: null },
  email_campaigns: { preheader: null, cta_label: null, cta_url: null, status: 'draft', recipients: 0, sent_count: 0, failed_count: 0, test_sent_at: null, started_at: null, sent_at: null, sent_by: null, created_by: null },
  email_sends: { customer_id: null, status: 'queued', provider_id: null, error: null, sent_at: null },
  review_requests: { appointment_id: null, error: null, sent_at: null, created_by: null },
  social_posts: { caption: '', hashtags: '', status: 'idea', media_url: null, link_id: null, posted_url: null, notes: null, created_by: null },
  ad_spend: { entered_by: null },
  bot_events: { dedupe_key: null, detail: {} },
  perf_teams: { age_group: null, season: null, colour: '#14519C', signup_token: null, signup_open: false, notes: null },
  perf_athletes: { team_id: null, sex: null, position: null, dominant_leg: null, squad_number: null, status: 'active', notes: null },
  perf_sessions: { team_id: null, status: 'draft', location: null, surface: null, conditions: null, tester: null, tests: [], athlete_ids: [], notes: null, created_by: null },
  perf_results: { trials: [], extra: null, status: 'completed', pain_flag: false, notes: null, created_by: null },
  perf_custom_tests: { higher: true, dp: 1, trials: 'best', bilateral: false, noise: {}, norms: [], protocol: {}, why: null, exercises: [], status: 'active', created_by: null },
  perf_reports: {
    customer_id: null, athlete_email: null, status: 'draft', evaluation: {}, narrative: {}, program: [], program_shared: null, program_shared_at: null, program_shared_by: null,
    offer_service_ids: [], share_nonce: null, share_expires_at: null, emailed_at: null, viewed_at: null, opted_in_at: null, opt_in_choice: null,
    purchase_service_id: null, purchase_clicked_at: null, created_by: null,
  },
  members: {
    club: null, team: null, is_guardian: false, athlete_name: null, access_hub: true, access_warmup: true, access_downloads: true, access_biomech: true, active: true,
    password_hash: null, password_set_at: null, invite_nonce: null, invite_expires_at: null, invited_at: null, invited_by: null, last_login_at: null, login_count: 0, notes: null,
    access_training: false, customer_id: null,
  },
};

/** Tables with an updated_at column. */
export const HAS_UPDATED_AT: ReadonlySet<TableName> = new Set<TableName>([
  'admin_users',
  'customers',
  'movement_analyses',
  'movement_reports',
  'conversations',
  'leads',
  'services',
  'knowledge_base',
  'booking_requests',
  'academy_registrations',
  'practitioners',
  'appointments',
  'practitioner_time_off',
  'bank_transfers',
  'other_income',
  'exercises',
  'training_groups',
  'training_sessions',
  'training_programs',
  'training_assignments',
  'workout_logs',
  'activity_logs',
  'nutrition_targets',
  'body_measurements',
  'staff_members',
  'work_locations',
  'planner_jobs',
  'planner_assignments',
  'planner_weeks',
  'clients',
  'client_agreements',
  'client_invoices',
  'intake_forms',
  'academy_sessions',
  'academy_enrolments',
  'members',
  'marketing_links',
  'promo_codes',
  'email_campaigns',
  'social_posts',
  'ad_spend',
  'perf_teams',
  'perf_athletes',
  'perf_sessions',
  'perf_results',
  'perf_reports',
  'perf_custom_tests',
]);
