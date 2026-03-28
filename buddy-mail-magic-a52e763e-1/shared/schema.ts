import { pgTable, text, uuid, boolean, integer, numeric, timestamp, jsonb, pgEnum, customType } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const vector = customType<{ data: string; driverData: string }>({
  dataType() {
    return "vector(768)";
  },
  toDriver(value: string): string {
    return value;
  },
  fromDriver(value: string): string {
    return value;
  },
});

export const appRoleEnum = pgEnum("app_role", ["director", "partner", "clerk", "content_writer", "client", "trainee", "procedures_clerk", "accountant"]);

export const offices = pgTable("offices", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull().default("مكتب محاماة جديد"),
  logo_url: text("logo_url"),
  address: text("address"),
  phone: text("phone"),
  email: text("email"),
  plan: text("plan").notNull().default("free"),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull(),
  full_name: text("full_name"),
  phone: text("phone"),
  avatar_url: text("avatar_url"),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const userRoles = pgTable("user_roles", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull(),
  role: appRoleEnum("role").notNull(),
  office_id: uuid("office_id").references(() => offices.id),
});

export const clients = pgTable("clients", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id"),
  full_name: text("full_name").notNull(),
  full_name_fr: text("full_name_fr"),
  phone: text("phone"),
  email: text("email"),
  address: text("address"),
  cin: text("cin"),
  notes: text("notes"),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const cases = pgTable("cases", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  title: text("title").notNull(),
  case_number: text("case_number"),
  case_type: text("case_type"),
  court: text("court"),
  court_level: text("court_level").default("first_instance").notNull(),
  status: text("status").default("active").notNull(),
  description: text("description"),
  client_id: uuid("client_id").references(() => clients.id),
  assigned_to: uuid("assigned_to"),
  opposing_party: text("opposing_party"),
  opposing_party_address: text("opposing_party_address"),
  opposing_party_phone: text("opposing_party_phone"),
  mahakim_judge: text("mahakim_judge"),
  mahakim_department: text("mahakim_department"),
  mahakim_status: text("mahakim_status"),
  mahakim_appellate_court: text("mahakim_appellate_court"),
  mahakim_national_number: text("mahakim_national_number"),
  mahakim_case_type: text("mahakim_case_type"),
  mahakim_subject: text("mahakim_subject"),
  mahakim_registration_date: text("mahakim_registration_date"),
  mahakim_participation_type: text("mahakim_participation_type"),
  last_synced_at: timestamp("last_synced_at", { withTimezone: true }),
  last_sync_result: jsonb("last_sync_result"),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const caseOpponents = pgTable("case_opponents", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  case_id: uuid("case_id").notNull().references(() => cases.id),
  name: text("name").notNull(),
  party_type: text("party_type").default("defendant").notNull(),
  phone: text("phone"),
  address: text("address"),
  sort_order: integer("sort_order").default(0).notNull(),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const courtSessions = pgTable("court_sessions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  case_id: uuid("case_id").notNull().references(() => cases.id),
  user_id: uuid("user_id").notNull(),
  session_date: text("session_date").notNull(),
  session_time: text("session_time"),
  court_room: text("court_room"),
  required_action: text("required_action").default("attend").notNull(),
  status: text("status").default("scheduled").notNull(),
  notes: text("notes"),
  gcal_event_id: text("gcal_event_id"),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const caseProcedures = pgTable("case_procedures", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  case_id: uuid("case_id").notNull().references(() => cases.id),
  action_type: text("action_type").notNull(),
  action_date: text("action_date"),
  decision: text("decision"),
  next_session_date: text("next_session_date"),
  source: text("source").default("manual").notNull(),
  is_manual: boolean("is_manual").default(true).notNull(),
  conflict_log: jsonb("conflict_log"),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull(),
  case_id: uuid("case_id").notNull().references(() => cases.id),
  session_id: uuid("session_id").references(() => courtSessions.id),
  message: text("message").notNull(),
  is_read: boolean("is_read").default(false).notNull(),
  push_status: text("push_status").default("pending"),
  push_sent: timestamp("push_sent", { withTimezone: true }),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const mahakim_sync_jobs = pgTable("mahakim_sync_jobs", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  case_id: uuid("case_id").notNull(),
  user_id: uuid("user_id").notNull(),
  case_number: text("case_number").notNull(),
  status: text("status").default("pending").notNull(),
  retry_count: integer("retry_count").default(0).notNull(),
  max_retries: integer("max_retries").default(3).notNull(),
  result_data: jsonb("result_data"),
  error_message: text("error_message"),
  request_payload: jsonb("request_payload"),
  next_session_date: text("next_session_date"),
  completed_at: timestamp("completed_at", { withTimezone: true }),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const legalDocuments = pgTable("legal_documents", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  title: text("title").notNull(),
  content: text("content").notNull(),
  doc_type: text("doc_type").default("law").notNull(),
  category: text("category"),
  source: text("source"),
  reference_number: text("reference_number"),
  year_issued: integer("year_issued"),
  signing_date: text("signing_date"),
  official_gazette_date: text("official_gazette_date"),
  official_gazette_number: text("official_gazette_number"),
  decision_date: text("decision_date"),
  court_chamber: text("court_chamber"),
  issuing_authority: text("issuing_authority"),
  subject: text("subject"),
  pdf_url: text("pdf_url"),
  local_pdf_path: text("local_pdf_path"),
  resource_page_id: integer("resource_page_id"),
  embedding: text("embedding"),
  ai_summary: text("ai_summary"),
  ai_classification: jsonb("ai_classification"),
  metadata: jsonb("metadata"),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const generatedDocuments = pgTable("generated_documents", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull(),
  title: text("title").notNull(),
  doc_type: text("doc_type").notNull(),
  content: text("content"),
  status: text("status").default("draft").notNull(),
  case_id: uuid("case_id").references(() => cases.id),
  client_id: uuid("client_id").references(() => clients.id),
  client_name: text("client_name"),
  case_number: text("case_number"),
  court: text("court"),
  opposing_party: text("opposing_party"),
  next_court: text("next_court"),
  opponent_memo: text("opponent_memo"),
  thread_id: text("thread_id"),
  parent_id: uuid("parent_id"),
  step_number: integer("step_number"),
  metadata: jsonb("metadata"),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const documentAttachments = pgTable("document_attachments", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  document_id: uuid("document_id").notNull().references(() => generatedDocuments.id),
  file_name: text("file_name").notNull(),
  file_path: text("file_path").notNull(),
  file_type: text("file_type"),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const letterheads = pgTable("letterheads", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull(),
  lawyer_name: text("lawyer_name").notNull(),
  name_fr: text("name_fr"),
  title_ar: text("title_ar"),
  title_fr: text("title_fr"),
  bar_name_ar: text("bar_name_ar"),
  bar_name_fr: text("bar_name_fr"),
  city: text("city"),
  address: text("address"),
  phone: text("phone"),
  email: text("email"),
  header_image_path: text("header_image_path"),
  footer_image_path: text("footer_image_path"),
  template_path: text("template_path"),
  header_data: jsonb("header_data"),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const invoices = pgTable("invoices", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull(),
  invoice_number: text("invoice_number").notNull(),
  client_id: uuid("client_id").references(() => clients.id),
  case_id: uuid("case_id").references(() => cases.id),
  fee_statement_id: uuid("fee_statement_id"),
  letterhead_id: uuid("letterhead_id").references(() => letterheads.id),
  amount: numeric("amount", { precision: 12, scale: 2 }).default("0").notNull(),
  description: text("description"),
  status: text("status").default("draft").notNull(),
  payment_method: text("payment_method"),
  signature_uuid: uuid("signature_uuid").default(sql`gen_random_uuid()`).notNull(),
  pdf_path: text("pdf_path"),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const feeStatements = pgTable("fee_statements", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull(),
  statement_number: text("statement_number").notNull(),
  client_id: uuid("client_id").references(() => clients.id),
  case_id: uuid("case_id").references(() => cases.id),
  letterhead_id: uuid("letterhead_id").references(() => letterheads.id),
  lawyer_fees: numeric("lawyer_fees", { precision: 12, scale: 2 }).default("0").notNull(),
  subtotal: numeric("subtotal", { precision: 12, scale: 2 }).default("0").notNull(),
  tax_rate: numeric("tax_rate", { precision: 5, scale: 2 }).default("0").notNull(),
  tax_amount: numeric("tax_amount", { precision: 12, scale: 2 }).default("0").notNull(),
  total_amount: numeric("total_amount", { precision: 12, scale: 2 }).default("0").notNull(),
  notes: text("notes"),
  status: text("status").default("draft").notNull(),
  power_of_attorney_date: text("power_of_attorney_date"),
  signature_uuid: uuid("signature_uuid").default(sql`gen_random_uuid()`).notNull(),
  pdf_path: text("pdf_path"),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const feeStatementCases = pgTable("fee_statement_cases", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  fee_statement_id: uuid("fee_statement_id").notNull().references(() => feeStatements.id),
  case_id: uuid("case_id").notNull().references(() => cases.id),
  lawyer_fees: numeric("lawyer_fees", { precision: 12, scale: 2 }).default("0").notNull(),
  subtotal: numeric("subtotal", { precision: 12, scale: 2 }).default("0").notNull(),
  tax_rate: numeric("tax_rate", { precision: 5, scale: 2 }).default("0").notNull(),
  tax_amount: numeric("tax_amount", { precision: 12, scale: 2 }).default("0").notNull(),
  total_amount: numeric("total_amount", { precision: 12, scale: 2 }).default("0").notNull(),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const feeStatementItems = pgTable("fee_statement_items", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  fee_statement_id: uuid("fee_statement_id").notNull().references(() => feeStatements.id),
  case_id: uuid("case_id").references(() => cases.id),
  description: text("description").notNull(),
  amount: numeric("amount", { precision: 12, scale: 2 }).default("0").notNull(),
  sort_order: integer("sort_order").default(0).notNull(),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const accountingCounters = pgTable("accounting_counters", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull(),
  fiscal_year: integer("fiscal_year").notNull(),
  last_invoice_number: integer("last_invoice_number").default(0).notNull(),
  last_fee_statement_number: integer("last_fee_statement_number").default(0).notNull(),
  office_id: uuid("office_id").references(() => offices.id),
});

export const accountingEntries = pgTable("accounting_entries", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull(),
  entry_number: text("entry_number").notNull(),
  entry_type: text("entry_type").notNull(),
  entry_date: text("entry_date").default(sql`CURRENT_DATE`).notNull(),
  reference_id: uuid("reference_id").notNull(),
  client_id: uuid("client_id").references(() => clients.id),
  amount_ht: numeric("amount_ht", { precision: 12, scale: 2 }).default("0").notNull(),
  tax_amount: numeric("tax_amount", { precision: 12, scale: 2 }).default("0").notNull(),
  amount_ttc: numeric("amount_ttc", { precision: 12, scale: 2 }).default("0").notNull(),
  payment_method: text("payment_method"),
  description: text("description"),
  fiscal_year: integer("fiscal_year").default(sql`EXTRACT(YEAR FROM CURRENT_DATE)`).notNull(),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const googleCalendarTokens = pgTable("google_calendar_tokens", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull(),
  access_token: text("access_token").notNull(),
  refresh_token: text("refresh_token").notNull(),
  token_expires_at: text("token_expires_at").notNull(),
  calendar_id: text("calendar_id").default("primary").notNull(),
  office_id: uuid("office_id").references(() => offices.id),
  connected_at: timestamp("connected_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const courts = pgTable("courts", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  city: text("city").notNull(),
  court_type: text("court_type").default("first_instance").notNull(),
  addressee: text("addressee").default("").notNull(),
  address: text("address"),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const articles = pgTable("articles", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  title: text("title").notNull(),
  slug: text("slug").notNull(),
  content: text("content"),
  excerpt: text("excerpt"),
  cover_image: text("cover_image"),
  category: text("category"),
  tags: text("tags").array(),
  status: text("status").default("draft").notNull(),
  author_id: uuid("author_id"),
  reading_time: integer("reading_time"),
  seo_title: text("seo_title"),
  seo_description: text("seo_description"),
  schema_type: text("schema_type"),
  published_at: timestamp("published_at", { withTimezone: true }),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const comments = pgTable("comments", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  article_id: uuid("article_id").notNull().references(() => articles.id),
  user_id: uuid("user_id").notNull(),
  parent_id: uuid("parent_id"),
  content: text("content").notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const articleReactions = pgTable("article_reactions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  article_id: uuid("article_id").notNull().references(() => articles.id),
  user_id: uuid("user_id").notNull(),
  reaction_type: text("reaction_type").default("like").notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const commentReactions = pgTable("comment_reactions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  comment_id: uuid("comment_id").notNull().references(() => comments.id),
  user_id: uuid("user_id").notNull(),
  reaction_type: text("reaction_type").default("like").notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const newsletterSubscribers = pgTable("newsletter_subscribers", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  email: text("email").notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const referenceDocuments = pgTable("reference_documents", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull(),
  title: text("title").notNull(),
  content: text("content").notNull(),
  doc_type: text("doc_type").default("reference").notNull(),
  file_name: text("file_name"),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }),
});

export const requiredActions = pgTable("required_actions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull(),
  label: text("label").notNull(),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const pushSubscriptions = pgTable("push_subscriptions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull(),
  endpoint: text("endpoint").notNull(),
  subscription: jsonb("subscription").notNull(),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
}, (table) => ({
  userEndpointUnique: sql`UNIQUE(${table.user_id}, ${table.endpoint})`,
}));

export const sessionRemindersSent = pgTable("session_reminders_sent", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  session_id: uuid("session_id").notNull().references(() => courtSessions.id),
  user_id: uuid("user_id").notNull(),
  reminder_type: text("reminder_type").notNull(),
  office_id: uuid("office_id").references(() => offices.id),
  sent_at: timestamp("sent_at", { withTimezone: true }).defaultNow(),
});

export const notificationPreferences = pgTable("notification_preferences", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id").notNull(),
  push_enabled: boolean("push_enabled").default(true).notNull(),
  session_reminder_24h: boolean("session_reminder_24h").default(true).notNull(),
  session_reminder_1h: boolean("session_reminder_1h").default(true).notNull(),
  case_status_updates: boolean("case_status_updates").default(true).notNull(),
  new_procedures: boolean("new_procedures").default(true).notNull(),
  gcal_auto_sync: boolean("gcal_auto_sync").default(true).notNull(),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const siteSettings = pgTable("site_settings", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  office_name: text("office_name"),
  office_email: text("office_email"),
  office_phone: text("office_phone"),
  office_address: text("office_address"),
  sender_email: text("sender_email"),
  sender_name: text("sender_name"),
  email_domain: text("email_domain"),
  domain_verified: boolean("domain_verified"),
  notify_signup: boolean("notify_signup"),
  notify_case: boolean("notify_case"),
  notify_reset: boolean("notify_reset"),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const cassationChamberEnum = pgEnum("cassation_chamber", [
  "civil", "criminal", "commercial", "social", "administrative", "family"
]);

export const documentTemplates = pgTable("document_templates", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  user_id: uuid("user_id"),
  name: text("name").notNull(),
  category: text("category").notNull(),
  description: text("description"),
  content: text("content").notNull(),
  placeholders: jsonb("placeholders"),
  court_required: boolean("court_required").default(false).notNull(),
  case_number_required: boolean("case_number_required").default(false).notNull(),
  is_builtin: boolean("is_builtin").default(false).notNull(),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const cassationRulings = pgTable("cassation_rulings", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  ruling_number: text("ruling_number"),
  file_number: text("file_number"),
  ruling_date: text("ruling_date"),
  chamber: text("chamber"),
  legal_branch: text("legal_branch"),
  subject: text("subject"),
  full_text: text("full_text"),
  text_chunks: jsonb("text_chunks"),
  ai_summary: text("ai_summary"),
  pdf_url: text("pdf_url"),
  pdf_storage_path: text("pdf_storage_path"),
  source_url: text("source_url"),
  year: integer("year"),
  is_ocr: boolean("is_ocr").default(false),
  metadata: jsonb("metadata"),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const cassationScrapingJobs = pgTable("cassation_scraping_jobs", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  status: text("status").default("pending").notNull(),
  chamber: text("chamber"),
  year: integer("year"),
  total_found: integer("total_found").default(0),
  total_scraped: integer("total_scraped").default(0),
  total_failed: integer("total_failed").default(0),
  total_ocr: integer("total_ocr").default(0),
  batch_size: integer("batch_size").default(50),
  current_page: integer("current_page").default(1),
  error_log: jsonb("error_log"),
  started_at: timestamp("started_at", { withTimezone: true }),
  completed_at: timestamp("completed_at", { withTimezone: true }),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const cassationChunks = pgTable("cassation_chunks", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  ruling_id: uuid("ruling_id").notNull().references(() => cassationRulings.id, { onDelete: "cascade" }),
  chunk_index: integer("chunk_index").notNull(),
  chunk_text: text("chunk_text").notNull(),
  embedding: vector("embedding"),
  chamber: text("chamber"),
  legal_branch: text("legal_branch"),
  year: integer("year"),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const taskPriorityEnum = pgEnum("task_priority", ["low", "medium", "high", "urgent"]);
export const taskStatusEnum = pgEnum("task_status", ["new", "in_progress", "completed", "overdue", "cancelled"]);

export const tasks = pgTable("tasks", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  title: text("title").notNull(),
  description: text("description"),
  status: text("status").default("new").notNull(),
  priority: text("priority").default("medium").notNull(),
  created_by: uuid("created_by").notNull(),
  assigned_to: uuid("assigned_to"),
  case_id: uuid("case_id").references(() => cases.id),
  due_date: text("due_date"),
  completed_at: timestamp("completed_at", { withTimezone: true }),
  is_automated: boolean("is_automated").default(false).notNull(),
  automation_source: text("automation_source"),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const taskComments = pgTable("task_comments", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  task_id: uuid("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  user_id: uuid("user_id").notNull(),
  content: text("content").notNull(),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const legalDeadlines = pgTable("legal_deadlines", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  case_id: uuid("case_id").notNull().references(() => cases.id),
  deadline_type: text("deadline_type").notNull(),
  notification_date: text("notification_date").notNull(),
  deadline_date: text("deadline_date").notNull(),
  days_total: integer("days_total").notNull(),
  status: text("status").default("active").notNull(),
  notes: text("notes"),
  created_by: uuid("created_by").notNull(),
  office_id: uuid("office_id").references(() => offices.id),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const taskAutomationRules = pgTable("task_automation_rules", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  trigger_event: text("trigger_event").notNull(),
  task_title_template: text("task_title_template").notNull(),
  task_description_template: text("task_description_template"),
  assign_to_role: text("assign_to_role"),
  priority: text("priority").default("medium").notNull(),
  due_days: integer("due_days").default(3).notNull(),
  is_active: boolean("is_active").default(true).notNull(),
  office_id: uuid("office_id").references(() => offices.id),
  created_by: uuid("created_by").notNull(),
  created_at: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});
