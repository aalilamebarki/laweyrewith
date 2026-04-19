export type AppRole = "director" | "partner" | "clerk" | "content_writer" | "client" | "trainee" | "procedures_clerk" | "accountant";
export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type TaskStatus = "new" | "in_progress" | "completed" | "overdue" | "cancelled";
export type CassationChamber = "civil" | "criminal" | "commercial" | "social" | "administrative" | "family";

export interface Office {
  id: string;
  name: string;
  logo_url: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  plan: string;
  created_at: string | null;
  updated_at: string | null;
}

export interface Profile {
  id: string;
  user_id: string;
  full_name: string | null;
  phone: string | null;
  avatar_url: string | null;
  office_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface UserRole {
  id: string;
  user_id: string;
  role: AppRole;
  office_id: string | null;
}

export interface Client {
  id: string;
  user_id: string | null;
  full_name: string;
  full_name_fr: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  cin: string | null;
  notes: string | null;
  office_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface Case {
  id: string;
  title: string;
  case_number: string | null;
  case_type: string | null;
  court: string | null;
  court_level: string;
  status: string;
  description: string | null;
  client_id: string | null;
  assigned_to: string | null;
  opposing_party: string | null;
  opposing_party_address: string | null;
  opposing_party_phone: string | null;
  mahakim_judge: string | null;
  mahakim_department: string | null;
  mahakim_status: string | null;
  mahakim_appellate_court: string | null;
  mahakim_national_number: string | null;
  mahakim_case_type: string | null;
  mahakim_subject: string | null;
  mahakim_registration_date: string | null;
  mahakim_participation_type: string | null;
  last_synced_at: string | null;
  last_sync_result: Record<string, unknown> | null;
  case_category: string | null;
  is_archived: boolean;
  archived_at: string | null;
  archive_ref: string | null;
  joined_to_case_id: string | null;
  office_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export type CaseCategory = "primary" | "notification" | "execution";

export interface CaseOpponent {
  id: string;
  case_id: string;
  name: string;
  party_type: string;
  phone: string | null;
  address: string | null;
  sort_order: number;
  office_id: string | null;
  created_at: string | null;
}

export interface CourtSession {
  id: string;
  case_id: string;
  user_id: string;
  session_date: string;
  session_time: string | null;
  court_room: string | null;
  required_action: string;
  status: string;
  notes: string | null;
  gcal_event_id: string | null;
  office_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface CaseProcedure {
  id: string;
  case_id: string;
  action_type: string;
  action_date: string | null;
  decision: string | null;
  next_session_date: string | null;
  source: string;
  is_manual: boolean;
  conflict_log: Record<string, unknown> | null;
  office_id: string | null;
  created_at: string | null;
}

export interface Notification {
  id: string;
  user_id: string;
  case_id: string;
  session_id: string | null;
  message: string;
  is_read: boolean;
  push_status: string | null;
  push_sent: string | null;
  office_id: string | null;
  created_at: string | null;
}

export interface MahakimSyncJob {
  id: string;
  case_id: string;
  user_id: string;
  case_number: string;
  status: string;
  retry_count: number;
  max_retries: number;
  result_data: Record<string, unknown> | null;
  error_message: string | null;
  request_payload: Record<string, unknown> | null;
  next_session_date: string | null;
  completed_at: string | null;
  office_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface LegalDocument {
  id: string;
  title: string;
  content: string;
  doc_type: string;
  category: string | null;
  source: string | null;
  reference_number: string | null;
  year_issued: number | null;
  signing_date: string | null;
  official_gazette_date: string | null;
  official_gazette_number: string | null;
  decision_date: string | null;
  court_chamber: string | null;
  issuing_authority: string | null;
  subject: string | null;
  pdf_url: string | null;
  local_pdf_path: string | null;
  resource_page_id: number | null;
  embedding: string | null;
  ai_summary: string | null;
  ai_classification: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  created_at: string | null;
}

export interface GeneratedDocument {
  id: string;
  user_id: string;
  title: string;
  doc_type: string;
  content: string | null;
  status: string;
  case_id: string | null;
  client_id: string | null;
  client_name: string | null;
  case_number: string | null;
  court: string | null;
  opposing_party: string | null;
  next_court: string | null;
  opponent_memo: string | null;
  thread_id: string | null;
  parent_id: string | null;
  step_number: number | null;
  metadata: Record<string, unknown> | null;
  office_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface DocumentAttachment {
  id: string;
  document_id: string;
  file_name: string;
  file_path: string;
  file_type: string | null;
  office_id: string | null;
  created_at: string | null;
}

export interface Letterhead {
  id: string;
  user_id: string;
  lawyer_name: string;
  name_fr: string | null;
  title_ar: string | null;
  title_fr: string | null;
  bar_name_ar: string | null;
  bar_name_fr: string | null;
  city: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  header_image_path: string | null;
  footer_image_path: string | null;
  template_path: string | null;
  header_data: Record<string, unknown> | null;
  office_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface Invoice {
  id: string;
  user_id: string;
  invoice_number: string;
  client_id: string | null;
  case_id: string | null;
  fee_statement_id: string | null;
  letterhead_id: string | null;
  amount: string;
  description: string | null;
  status: string;
  payment_method: string | null;
  signature_uuid: string;
  pdf_path: string | null;
  office_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface FeeStatement {
  id: string;
  user_id: string;
  statement_number: string;
  client_id: string | null;
  case_id: string | null;
  letterhead_id: string | null;
  lawyer_fees: string;
  subtotal: string;
  tax_rate: string;
  tax_amount: string;
  total_amount: string;
  notes: string | null;
  status: string;
  power_of_attorney_date: string | null;
  signature_uuid: string;
  pdf_path: string | null;
  office_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface FeeStatementCase {
  id: string;
  fee_statement_id: string;
  case_id: string;
  lawyer_fees: string;
  subtotal: string;
  tax_rate: string;
  tax_amount: string;
  total_amount: string;
  office_id: string | null;
  created_at: string | null;
}

export interface FeeStatementItem {
  id: string;
  fee_statement_id: string;
  case_id: string | null;
  description: string;
  amount: string;
  sort_order: number;
  office_id: string | null;
  created_at: string | null;
}

export interface AccountingCounter {
  id: string;
  user_id: string;
  fiscal_year: number;
  last_invoice_number: number;
  last_fee_statement_number: number;
  office_id: string | null;
}

export interface AccountingEntry {
  id: string;
  user_id: string;
  entry_number: string;
  entry_type: string;
  entry_date: string;
  reference_id: string;
  client_id: string | null;
  amount_ht: string;
  tax_amount: string;
  amount_ttc: string;
  payment_method: string | null;
  description: string | null;
  fiscal_year: number;
  office_id: string | null;
  created_at: string | null;
}

export interface GoogleCalendarToken {
  id: string;
  user_id: string;
  access_token: string;
  refresh_token: string;
  token_expires_at: string;
  calendar_id: string;
  office_id: string | null;
  connected_at: string | null;
  updated_at: string | null;
}

export interface Court {
  id: string;
  name: string;
  city: string;
  court_type: string;
  addressee: string;
  address: string | null;
  created_at: string | null;
}

export interface Article {
  id: string;
  title: string;
  slug: string;
  content: string | null;
  excerpt: string | null;
  cover_image: string | null;
  category: string | null;
  tags: string[] | null;
  status: string;
  author_id: string | null;
  reading_time: number | null;
  seo_title: string | null;
  seo_description: string | null;
  schema_type: string | null;
  published_at: string | null;
  office_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface Comment {
  id: string;
  article_id: string;
  user_id: string;
  parent_id: string | null;
  content: string;
  created_at: string | null;
  updated_at: string | null;
}

export interface ArticleReaction {
  id: string;
  article_id: string;
  user_id: string;
  reaction_type: string;
  created_at: string | null;
}

export interface CommentReaction {
  id: string;
  comment_id: string;
  user_id: string;
  reaction_type: string;
  created_at: string | null;
}

export interface NewsletterSubscriber {
  id: string;
  email: string;
  created_at: string | null;
}

export interface ReferenceDocument {
  id: string;
  user_id: string;
  title: string;
  content: string;
  doc_type: string;
  file_name: string | null;
  office_id: string | null;
  created_at: string | null;
}

export interface RequiredAction {
  id: string;
  user_id: string;
  label: string;
  office_id: string | null;
  created_at: string | null;
}

export interface PushSubscription {
  id: string;
  user_id: string;
  endpoint: string;
  subscription: Record<string, unknown>;
  office_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface SessionReminderSent {
  id: string;
  session_id: string;
  user_id: string;
  reminder_type: string;
  office_id: string | null;
  sent_at: string | null;
}

export interface NotificationPreference {
  id: string;
  user_id: string;
  push_enabled: boolean;
  session_reminder_24h: boolean;
  session_reminder_1h: boolean;
  case_status_updates: boolean;
  new_procedures: boolean;
  gcal_auto_sync: boolean;
  office_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface SiteSetting {
  id: string;
  office_name: string | null;
  office_email: string | null;
  office_phone: string | null;
  office_address: string | null;
  sender_email: string | null;
  sender_name: string | null;
  email_domain: string | null;
  domain_verified: boolean | null;
  notify_signup: boolean | null;
  notify_case: boolean | null;
  notify_reset: boolean | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface DocumentTemplate {
  id: string;
  user_id: string | null;
  name: string;
  category: string;
  description: string | null;
  content: string;
  placeholders: Record<string, unknown> | null;
  court_required: boolean;
  case_number_required: boolean;
  is_builtin: boolean;
  office_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface CassationRuling {
  id: string;
  ruling_number: string | null;
  file_number: string | null;
  ruling_date: string | null;
  chamber: string | null;
  legal_branch: string | null;
  subject: string | null;
  full_text: string | null;
  text_chunks: Record<string, unknown> | null;
  ai_summary: string | null;
  pdf_url: string | null;
  pdf_storage_path: string | null;
  source_url: string | null;
  year: number | null;
  is_ocr: boolean | null;
  metadata: Record<string, unknown> | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface CassationScrapingJob {
  id: string;
  status: string;
  chamber: string | null;
  year: number | null;
  total_found: number;
  total_scraped: number;
  total_failed: number;
  total_ocr: number;
  batch_size: number;
  current_page: number;
  error_log: Record<string, unknown> | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface CassationChunk {
  id: string;
  ruling_id: string;
  chunk_index: number;
  chunk_text: string;
  embedding: string | null;
  chamber: string | null;
  legal_branch: string | null;
  year: number | null;
  created_at: string | null;
}

export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  created_by: string;
  assigned_to: string | null;
  case_id: string | null;
  due_date: string | null;
  completed_at: string | null;
  is_automated: boolean;
  automation_source: string | null;
  office_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface TaskComment {
  id: string;
  task_id: string;
  user_id: string;
  content: string;
  office_id: string | null;
  created_at: string | null;
}

export interface LegalDeadline {
  id: string;
  case_id: string;
  deadline_type: string;
  notification_date: string;
  deadline_date: string;
  days_total: number;
  status: string;
  notes: string | null;
  created_by: string;
  office_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface TaskAutomationRule {
  id: string;
  name: string;
  trigger_event: string;
  task_title_template: string;
  task_description_template: string | null;
  assign_to_role: string | null;
  priority: string;
  due_days: number;
  is_active: boolean;
  office_id: string | null;
  created_by: string;
  created_at: string | null;
  updated_at: string | null;
}

export interface VaultDocument {
  id: string;
  case_id: string;
  office_id: string | null;
  uploaded_by: string;
  uploader_name: string | null;
  title: string;
  category: string;
  file_name: string;
  file_path: string;
  file_type: string;
  file_size: number | null;
  ocr_text: string | null;
  ocr_confidence: number | null;
  ocr_engine: string | null;
  ocr_lang: string | null;
  scanner_source: string | null;
  security_id: string;
  created_at: string | null;
}

export interface CustomRequestTemplate {
  id: string;
  user_id: string;
  name: string;
  recipient_title: string;
  subject: string;
  body_text: string;
  attachments: string[];
  created_at: string | null;
  updated_at: string | null;
}
