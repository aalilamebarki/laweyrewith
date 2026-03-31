--
-- PostgreSQL database dump
--

\restrict sjjfk0ZONbMu9gfu4LjRc7JQHSQjJefGAliJeUUo3hX2vRz5A2yHMIBW1LBmJs2

-- Dumped from database version 17.6
-- Dumped by pg_dump version 17.9

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: app_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.app_role AS ENUM (
    'director',
    'partner',
    'clerk',
    'content_writer',
    'client'
);


--
-- Name: count_embedded_rulings(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.count_embedded_rulings() RETURNS integer
    LANGUAGE sql
    AS $$
  SELECT COUNT(DISTINCT ruling_id)::int FROM cassation_chunks;
$$;


--
-- Name: has_role(uuid, public.app_role); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role
  )
$$;


--
-- Name: match_cassation_chunks(text, double precision, integer, text, integer, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.match_cassation_chunks(query_embedding text, match_threshold double precision DEFAULT 0.3, match_count integer DEFAULT 45, filter_chamber text DEFAULT NULL::text, filter_year integer DEFAULT NULL::integer, filter_ruling_id uuid DEFAULT NULL::uuid) RETURNS TABLE(id uuid, ruling_id uuid, chunk_index integer, content text, similarity double precision)
    LANGUAGE plpgsql
    AS $$
BEGIN
  RETURN QUERY
  SELECT
    cc.id,
    cc.ruling_id,
    cc.chunk_index,
    cc.content,
    1 - (cc.embedding <=> query_embedding::vector) AS similarity
  FROM cassation_chunks cc
  JOIN cassation_rulings cr ON cr.id = cc.ruling_id
  WHERE 1=1
    AND (filter_chamber IS NULL OR cr.chamber = filter_chamber)
    AND (filter_year IS NULL OR cr.year = filter_year)
    AND (filter_ruling_id IS NULL OR cc.ruling_id = filter_ruling_id)
    AND 1 - (cc.embedding <=> query_embedding::vector) > match_threshold
  ORDER BY similarity DESC
  LIMIT match_count;
END;
$$;


--
-- Name: next_accounting_number(uuid, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.next_accounting_number(_user_id uuid, _type text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  _year INTEGER := EXTRACT(YEAR FROM now());
  _next INTEGER;
  _prefix TEXT;
BEGIN
  -- Upsert counter row
  INSERT INTO public.accounting_counters (user_id, fiscal_year)
  VALUES (_user_id, _year)
  ON CONFLICT (user_id, fiscal_year) DO NOTHING;

  IF _type = 'invoice' THEN
    UPDATE public.accounting_counters
    SET last_invoice_number = last_invoice_number + 1
    WHERE user_id = _user_id AND fiscal_year = _year
    RETURNING last_invoice_number INTO _next;
    _prefix := 'REC';
  ELSE
    UPDATE public.accounting_counters
    SET last_fee_statement_number = last_fee_statement_number + 1
    WHERE user_id = _user_id AND fiscal_year = _year
    RETURNING last_fee_statement_number INTO _next;
    _prefix := 'HON';
  END IF;

  RETURN _prefix || '-' || _year || '/' || LPAD(_next::TEXT, 4, '0');
END;
$$;


--
-- Name: search_legal_documents(extensions.vector, double precision, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.search_legal_documents(query_embedding extensions.vector, match_threshold double precision DEFAULT 0.5, match_count integer DEFAULT 5) RETURNS TABLE(id uuid, title text, content text, source text, doc_type text, category text, reference_number text, similarity double precision)
    LANGUAGE sql STABLE
    AS $$
  SELECT
    ld.id,
    ld.title,
    ld.content,
    ld.source,
    ld.doc_type,
    ld.category,
    ld.reference_number,
    1 - (ld.embedding <=> query_embedding) AS similarity
  FROM public.legal_documents ld
  WHERE 1 - (ld.embedding <=> query_embedding) > match_threshold
  ORDER BY ld.embedding <=> query_embedding
  LIMIT match_count;
$$;


--
-- Name: trigger_auto_sync_mahakim(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.trigger_auto_sync_mahakim() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  _job_id uuid := gen_random_uuid();
  _parts text[];
  _recent_count integer;
BEGIN
  IF NEW.case_number IS NULL OR NEW.case_number = '' THEN RETURN NEW; END IF;
  
  IF TG_OP = 'UPDATE' THEN
    IF OLD.case_number = NEW.case_number THEN RETURN NEW; END IF;
    
    DELETE FROM public.case_procedures WHERE case_id = NEW.id AND source = 'mahakim' AND is_manual = false;
    DELETE FROM public.court_sessions WHERE case_id = NEW.id AND notes = 'تم الجلب تلقائياً من بوابة محاكم';
    
    UPDATE public.cases SET 
      mahakim_judge = NULL, 
      mahakim_department = NULL, 
      mahakim_status = NULL,
      last_synced_at = NULL,
      last_sync_result = NULL
    WHERE id = NEW.id;
  END IF;
  
  _parts := string_to_array(NEW.case_number, '/');
  IF array_length(_parts, 1) < 3 THEN RETURN NEW; END IF;
  
  SELECT count(*) INTO _recent_count
  FROM public.mahakim_sync_jobs
  WHERE case_id = NEW.id
    AND created_at > (now() - interval '60 seconds')
    AND status IN ('pending', 'scraping');
  
  IF _recent_count > 0 THEN
    RETURN NEW;
  END IF;
  
  INSERT INTO public.mahakim_sync_jobs (id, case_id, user_id, case_number, status)
  VALUES (_job_id, NEW.id, COALESCE(NEW.assigned_to, auth.uid(), '00000000-0000-0000-0000-000000000000'), NEW.case_number, 'pending');
  
  PERFORM net.http_post(
    url := 'https://kebtjgedbwqrdqdjoqze.supabase.co/functions/v1/fetch-dossier',
    headers := '{"Content-Type": "application/json", "Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtlYnRqZ2VkYndxcmRxZGpvcXplIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM0NTEwOTAsImV4cCI6MjA4OTAyNzA5MH0.ugsWCQHTjhGW1Re1QUfpCM64u5CT66wnGQ4GfmHi9PU", "apikey": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtlYnRqZ2VkYndxcmRxZGpvcXplIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM0NTEwOTAsImV4cCI6MjA4OTAyNzA5MH0.ugsWCQHTjhGW1Re1QUfpCM64u5CT66wnGQ4GfmHi9PU"}'::jsonb,
    body := jsonb_build_object(
      'action', 'submitSyncJob',
      'jobId', _job_id::text,
      'caseId', NEW.id::text,
      'userId', COALESCE(NEW.assigned_to, auth.uid())::text,
      'caseNumber', NEW.case_number
    )
  );
  
  RETURN NEW;
END;
$$;


--
-- Name: update_updated_at_column(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.update_updated_at_column() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: accounting_counters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.accounting_counters (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    fiscal_year integer NOT NULL,
    last_invoice_number integer DEFAULT 0 NOT NULL,
    last_fee_statement_number integer DEFAULT 0 NOT NULL
);


--
-- Name: accounting_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.accounting_entries (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    entry_number text NOT NULL,
    fiscal_year integer DEFAULT EXTRACT(year FROM now()) NOT NULL,
    entry_type text NOT NULL,
    reference_id uuid NOT NULL,
    client_id uuid,
    description text,
    amount_ht numeric DEFAULT 0 NOT NULL,
    tax_amount numeric DEFAULT 0 NOT NULL,
    amount_ttc numeric DEFAULT 0 NOT NULL,
    payment_method text,
    entry_date date DEFAULT CURRENT_DATE NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: article_reactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.article_reactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    article_id uuid NOT NULL,
    user_id uuid NOT NULL,
    reaction_type text DEFAULT 'like'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: articles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.articles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    slug text NOT NULL,
    content text,
    excerpt text,
    cover_image text,
    author_id uuid,
    status text DEFAULT 'draft'::text NOT NULL,
    published_at timestamp with time zone,
    seo_title text,
    seo_description text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    category text DEFAULT 'عام'::text,
    tags text[] DEFAULT '{}'::text[],
    reading_time integer DEFAULT 5,
    schema_type text DEFAULT 'Article'::text
);


--
-- Name: case_opponents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.case_opponents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    case_id uuid NOT NULL,
    name text NOT NULL,
    address text,
    phone text,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    party_type text DEFAULT 'opponent'::text NOT NULL
);


--
-- Name: case_procedures; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.case_procedures (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    case_id uuid NOT NULL,
    action_date text,
    action_type text NOT NULL,
    decision text,
    next_session_date text,
    source text DEFAULT 'mahakim'::text NOT NULL,
    is_manual boolean DEFAULT false NOT NULL,
    conflict_log jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: cases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    case_number text DEFAULT ''::text,
    title text NOT NULL,
    description text,
    status text DEFAULT 'active'::text NOT NULL,
    case_type text,
    court text,
    client_id uuid,
    assigned_to uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    opposing_party text,
    opposing_party_address text,
    court_level text DEFAULT 'ابتدائية'::text NOT NULL,
    opposing_party_phone text,
    last_synced_at timestamp with time zone,
    last_sync_result jsonb,
    mahakim_status text,
    mahakim_judge text,
    mahakim_department text,
    mahakim_appellate_court text
);


--
-- Name: cassation_chunks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cassation_chunks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ruling_id uuid NOT NULL,
    chunk_index integer DEFAULT 0 NOT NULL,
    content text NOT NULL,
    embedding extensions.vector(768),
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: cassation_rulings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cassation_rulings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    ruling_number text,
    chamber text,
    year integer,
    date date,
    subject text,
    parties text,
    source text,
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: clients; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clients (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    full_name text NOT NULL,
    email text,
    phone text,
    address text,
    notes text,
    user_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    cin text
);


--
-- Name: comment_reactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.comment_reactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    comment_id uuid NOT NULL,
    user_id uuid NOT NULL,
    reaction_type text DEFAULT 'like'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: comments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.comments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    article_id uuid NOT NULL,
    user_id uuid NOT NULL,
    parent_id uuid,
    content text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: court_sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.court_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    case_id uuid NOT NULL,
    session_date date NOT NULL,
    notes text,
    status text DEFAULT 'scheduled'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    user_id uuid NOT NULL,
    required_action text DEFAULT ''::text NOT NULL,
    session_time text,
    court_room text,
    gcal_event_id text
);


--
-- Name: courts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.courts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    court_type text DEFAULT 'ابتدائية'::text NOT NULL,
    city text NOT NULL,
    address text,
    addressee text DEFAULT 'السيد رئيس المحكمة'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: document_attachments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.document_attachments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    document_id uuid NOT NULL,
    file_name text NOT NULL,
    file_path text NOT NULL,
    file_type text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: fee_statement_cases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fee_statement_cases (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fee_statement_id uuid NOT NULL,
    case_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    lawyer_fees numeric DEFAULT 0 NOT NULL,
    tax_rate numeric DEFAULT 10 NOT NULL,
    tax_amount numeric DEFAULT 0 NOT NULL,
    subtotal numeric DEFAULT 0 NOT NULL,
    total_amount numeric DEFAULT 0 NOT NULL
);


--
-- Name: fee_statement_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fee_statement_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    fee_statement_id uuid NOT NULL,
    description text NOT NULL,
    amount numeric DEFAULT 0 NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    case_id uuid
);


--
-- Name: fee_statements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.fee_statements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    client_id uuid,
    case_id uuid,
    letterhead_id uuid,
    statement_number text NOT NULL,
    power_of_attorney_date date,
    lawyer_fees numeric DEFAULT 0 NOT NULL,
    tax_rate numeric DEFAULT 10 NOT NULL,
    tax_amount numeric DEFAULT 0 NOT NULL,
    subtotal numeric DEFAULT 0 NOT NULL,
    total_amount numeric DEFAULT 0 NOT NULL,
    notes text,
    status text DEFAULT 'draft'::text NOT NULL,
    signature_uuid uuid DEFAULT gen_random_uuid() NOT NULL,
    pdf_path text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: generated_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.generated_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    client_id uuid,
    case_id uuid,
    doc_type text NOT NULL,
    title text NOT NULL,
    content text,
    court text,
    next_court text,
    case_number text,
    opposing_party text,
    client_name text,
    status text DEFAULT 'draft'::text NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    parent_id uuid,
    step_number integer DEFAULT 1,
    thread_id uuid,
    opponent_memo text
);


--
-- Name: google_calendar_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.google_calendar_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    access_token text NOT NULL,
    refresh_token text NOT NULL,
    token_expires_at timestamp with time zone NOT NULL,
    calendar_id text DEFAULT 'primary'::text NOT NULL,
    connected_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: invoice_number_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.invoice_number_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: invoice_receipts_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoice_receipts_audit (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_id uuid,
    invoice_number text NOT NULL,
    signature_uuid text,
    security_seal text,
    amount numeric NOT NULL,
    client_name_ar text,
    client_name_fr text,
    client_cin text,
    lawyer_name text,
    payment_method text,
    case_number text,
    pdf_path text,
    issued_by_user_id uuid NOT NULL,
    issued_at timestamp with time zone DEFAULT now() NOT NULL,
    user_agent text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: invoices; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invoices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    client_id uuid,
    case_id uuid,
    letterhead_id uuid,
    invoice_number text NOT NULL,
    amount numeric(12,2) DEFAULT 0 NOT NULL,
    description text,
    payment_method text DEFAULT 'cash'::text,
    signature_uuid uuid DEFAULT gen_random_uuid() NOT NULL,
    pdf_path text,
    status text DEFAULT 'paid'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    fee_statement_id uuid
);


--
-- Name: legal_deadlines; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.legal_deadlines (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    office_id uuid NOT NULL,
    case_id uuid,
    deadline_type text NOT NULL,
    deadline_date date NOT NULL,
    notification_date date,
    days_total integer,
    status text DEFAULT 'active'::text NOT NULL,
    notes text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: legal_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.legal_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    title text NOT NULL,
    content text NOT NULL,
    source text,
    doc_type text DEFAULT 'law'::text NOT NULL,
    category text,
    reference_number text,
    court_chamber text,
    decision_date date,
    embedding extensions.vector(768),
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    local_pdf_path text,
    year_issued integer,
    official_gazette_number text,
    official_gazette_date date,
    signing_date date,
    issuing_authority text,
    subject text,
    resource_page_id integer,
    pdf_url text,
    ai_summary text,
    ai_classification jsonb DEFAULT '{}'::jsonb
);


--
-- Name: letterheads; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.letterheads (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    lawyer_name text NOT NULL,
    header_image_path text,
    footer_image_path text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    template_path text,
    name_fr text,
    title_ar text DEFAULT 'محام'::text,
    title_fr text DEFAULT 'AVOCAT'::text,
    bar_name_ar text,
    bar_name_fr text,
    city text DEFAULT 'الرباط'::text,
    address text,
    email text,
    phone text,
    header_data jsonb DEFAULT '{}'::jsonb
);


--
-- Name: mahakim_sync_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.mahakim_sync_jobs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    case_id uuid NOT NULL,
    user_id uuid NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    case_number text NOT NULL,
    request_payload jsonb DEFAULT '{}'::jsonb,
    result_data jsonb,
    error_message text,
    next_session_date date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    retry_count integer DEFAULT 0 NOT NULL,
    max_retries integer DEFAULT 2 NOT NULL
);


--
-- Name: newsletter_subscribers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.newsletter_subscribers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    case_id uuid NOT NULL,
    session_id uuid,
    message text NOT NULL,
    is_read boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    push_status text DEFAULT 'pending'::text,
    push_sent timestamp with time zone
);


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profiles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    full_name text,
    phone text,
    avatar_url text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: push_subscriptions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.push_subscriptions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    endpoint text NOT NULL,
    keys jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: reference_documents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reference_documents (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    title text NOT NULL,
    doc_type text DEFAULT 'عام'::text NOT NULL,
    content text NOT NULL,
    file_name text,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: required_actions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.required_actions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    label text NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: site_settings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.site_settings (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    office_name text,
    office_address text,
    office_phone text,
    office_email text,
    sender_email text,
    sender_name text,
    email_domain text,
    domain_verified boolean DEFAULT false,
    notify_reset boolean DEFAULT true,
    notify_signup boolean DEFAULT true,
    notify_case boolean DEFAULT true,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: task_automation_rules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.task_automation_rules (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    office_id uuid NOT NULL,
    name text NOT NULL,
    trigger_event text NOT NULL,
    task_title_template text NOT NULL,
    task_description_template text,
    assign_to_role text,
    priority text DEFAULT 'medium'::text,
    due_days integer DEFAULT 3,
    is_active boolean DEFAULT true,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: task_comments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.task_comments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    task_id uuid NOT NULL,
    user_id uuid NOT NULL,
    content text NOT NULL,
    created_at timestamp with time zone DEFAULT now()
);


--
-- Name: tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    office_id uuid NOT NULL,
    title text NOT NULL,
    description text,
    status text DEFAULT 'new'::text NOT NULL,
    priority text DEFAULT 'medium'::text NOT NULL,
    assigned_to uuid,
    created_by uuid,
    case_id uuid,
    due_date date,
    is_automated boolean DEFAULT false,
    automation_source text,
    comments_count integer DEFAULT 0,
    created_at timestamp with time zone DEFAULT now(),
    updated_at timestamp with time zone DEFAULT now()
);


--
-- Name: user_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    role public.app_role NOT NULL
);


--
-- Name: accounting_counters accounting_counters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounting_counters
    ADD CONSTRAINT accounting_counters_pkey PRIMARY KEY (id);


--
-- Name: accounting_counters accounting_counters_user_id_fiscal_year_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounting_counters
    ADD CONSTRAINT accounting_counters_user_id_fiscal_year_key UNIQUE (user_id, fiscal_year);


--
-- Name: accounting_entries accounting_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounting_entries
    ADD CONSTRAINT accounting_entries_pkey PRIMARY KEY (id);


--
-- Name: article_reactions article_reactions_article_id_user_id_reaction_type_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.article_reactions
    ADD CONSTRAINT article_reactions_article_id_user_id_reaction_type_key UNIQUE (article_id, user_id, reaction_type);


--
-- Name: article_reactions article_reactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.article_reactions
    ADD CONSTRAINT article_reactions_pkey PRIMARY KEY (id);


--
-- Name: articles articles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.articles
    ADD CONSTRAINT articles_pkey PRIMARY KEY (id);


--
-- Name: articles articles_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.articles
    ADD CONSTRAINT articles_slug_key UNIQUE (slug);


--
-- Name: case_opponents case_opponents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.case_opponents
    ADD CONSTRAINT case_opponents_pkey PRIMARY KEY (id);


--
-- Name: case_procedures case_procedures_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.case_procedures
    ADD CONSTRAINT case_procedures_pkey PRIMARY KEY (id);


--
-- Name: cases cases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cases
    ADD CONSTRAINT cases_pkey PRIMARY KEY (id);


--
-- Name: cassation_chunks cassation_chunks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cassation_chunks
    ADD CONSTRAINT cassation_chunks_pkey PRIMARY KEY (id);


--
-- Name: cassation_rulings cassation_rulings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cassation_rulings
    ADD CONSTRAINT cassation_rulings_pkey PRIMARY KEY (id);


--
-- Name: clients clients_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clients
    ADD CONSTRAINT clients_pkey PRIMARY KEY (id);


--
-- Name: comment_reactions comment_reactions_comment_id_user_id_reaction_type_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comment_reactions
    ADD CONSTRAINT comment_reactions_comment_id_user_id_reaction_type_key UNIQUE (comment_id, user_id, reaction_type);


--
-- Name: comment_reactions comment_reactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comment_reactions
    ADD CONSTRAINT comment_reactions_pkey PRIMARY KEY (id);


--
-- Name: comments comments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comments
    ADD CONSTRAINT comments_pkey PRIMARY KEY (id);


--
-- Name: court_sessions court_sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.court_sessions
    ADD CONSTRAINT court_sessions_pkey PRIMARY KEY (id);


--
-- Name: courts courts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.courts
    ADD CONSTRAINT courts_pkey PRIMARY KEY (id);


--
-- Name: document_attachments document_attachments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_attachments
    ADD CONSTRAINT document_attachments_pkey PRIMARY KEY (id);


--
-- Name: fee_statement_cases fee_statement_cases_fee_statement_id_case_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_statement_cases
    ADD CONSTRAINT fee_statement_cases_fee_statement_id_case_id_key UNIQUE (fee_statement_id, case_id);


--
-- Name: fee_statement_cases fee_statement_cases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_statement_cases
    ADD CONSTRAINT fee_statement_cases_pkey PRIMARY KEY (id);


--
-- Name: fee_statement_items fee_statement_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_statement_items
    ADD CONSTRAINT fee_statement_items_pkey PRIMARY KEY (id);


--
-- Name: fee_statements fee_statements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_statements
    ADD CONSTRAINT fee_statements_pkey PRIMARY KEY (id);


--
-- Name: generated_documents generated_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.generated_documents
    ADD CONSTRAINT generated_documents_pkey PRIMARY KEY (id);


--
-- Name: google_calendar_tokens google_calendar_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.google_calendar_tokens
    ADD CONSTRAINT google_calendar_tokens_pkey PRIMARY KEY (id);


--
-- Name: google_calendar_tokens google_calendar_tokens_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.google_calendar_tokens
    ADD CONSTRAINT google_calendar_tokens_user_id_key UNIQUE (user_id);


--
-- Name: google_calendar_tokens google_calendar_tokens_user_id_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.google_calendar_tokens
    ADD CONSTRAINT google_calendar_tokens_user_id_unique UNIQUE (user_id);


--
-- Name: invoice_receipts_audit invoice_receipts_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_receipts_audit
    ADD CONSTRAINT invoice_receipts_audit_pkey PRIMARY KEY (id);


--
-- Name: invoices invoices_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_pkey PRIMARY KEY (id);


--
-- Name: legal_deadlines legal_deadlines_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.legal_deadlines
    ADD CONSTRAINT legal_deadlines_pkey PRIMARY KEY (id);


--
-- Name: legal_documents legal_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.legal_documents
    ADD CONSTRAINT legal_documents_pkey PRIMARY KEY (id);


--
-- Name: letterheads letterheads_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.letterheads
    ADD CONSTRAINT letterheads_pkey PRIMARY KEY (id);


--
-- Name: mahakim_sync_jobs mahakim_sync_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mahakim_sync_jobs
    ADD CONSTRAINT mahakim_sync_jobs_pkey PRIMARY KEY (id);


--
-- Name: newsletter_subscribers newsletter_subscribers_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.newsletter_subscribers
    ADD CONSTRAINT newsletter_subscribers_email_key UNIQUE (email);


--
-- Name: newsletter_subscribers newsletter_subscribers_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.newsletter_subscribers
    ADD CONSTRAINT newsletter_subscribers_pkey PRIMARY KEY (id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);


--
-- Name: profiles profiles_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_user_id_key UNIQUE (user_id);


--
-- Name: push_subscriptions push_subscriptions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.push_subscriptions
    ADD CONSTRAINT push_subscriptions_pkey PRIMARY KEY (id);


--
-- Name: reference_documents reference_documents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reference_documents
    ADD CONSTRAINT reference_documents_pkey PRIMARY KEY (id);


--
-- Name: required_actions required_actions_label_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.required_actions
    ADD CONSTRAINT required_actions_label_key UNIQUE (label);


--
-- Name: required_actions required_actions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.required_actions
    ADD CONSTRAINT required_actions_pkey PRIMARY KEY (id);


--
-- Name: site_settings site_settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.site_settings
    ADD CONSTRAINT site_settings_pkey PRIMARY KEY (id);


--
-- Name: task_automation_rules task_automation_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_automation_rules
    ADD CONSTRAINT task_automation_rules_pkey PRIMARY KEY (id);


--
-- Name: task_comments task_comments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_comments
    ADD CONSTRAINT task_comments_pkey PRIMARY KEY (id);


--
-- Name: tasks tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_user_id_role_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_role_key UNIQUE (user_id, role);


--
-- Name: idx_accounting_entries_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_accounting_entries_type ON public.accounting_entries USING btree (entry_type);


--
-- Name: idx_accounting_entries_user_year; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_accounting_entries_user_year ON public.accounting_entries USING btree (user_id, fiscal_year);


--
-- Name: idx_audit_invoice_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_invoice_id ON public.invoice_receipts_audit USING btree (invoice_id);


--
-- Name: idx_audit_issued_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_issued_at ON public.invoice_receipts_audit USING btree (issued_at DESC);


--
-- Name: idx_audit_issued_by_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_issued_by_user_id ON public.invoice_receipts_audit USING btree (issued_by_user_id);


--
-- Name: idx_audit_signature_uuid; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_signature_uuid ON public.invoice_receipts_audit USING btree (signature_uuid);


--
-- Name: idx_case_procedures_case_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_case_procedures_case_id ON public.case_procedures USING btree (case_id);


--
-- Name: idx_cassation_chunks_embedding; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cassation_chunks_embedding ON public.cassation_chunks USING ivfflat (embedding extensions.vector_cosine_ops) WITH (lists='100');


--
-- Name: idx_cassation_chunks_ruling; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cassation_chunks_ruling ON public.cassation_chunks USING btree (ruling_id);


--
-- Name: idx_invoices_fee_statement_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_invoices_fee_statement_id ON public.invoices USING btree (fee_statement_id);


--
-- Name: idx_legal_deadlines_deadline_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_legal_deadlines_deadline_date ON public.legal_deadlines USING btree (deadline_date);


--
-- Name: idx_legal_deadlines_office_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_legal_deadlines_office_id ON public.legal_deadlines USING btree (office_id);


--
-- Name: idx_legal_documents_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_legal_documents_category ON public.legal_documents USING btree (category);


--
-- Name: idx_legal_documents_doc_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_legal_documents_doc_type ON public.legal_documents USING btree (doc_type);


--
-- Name: idx_legal_documents_resource_page; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_legal_documents_resource_page ON public.legal_documents USING btree (resource_page_id);


--
-- Name: idx_legal_documents_unique_title_source; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_legal_documents_unique_title_source ON public.legal_documents USING btree (title, COALESCE(source, ''::text));


--
-- Name: idx_legal_documents_year; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_legal_documents_year ON public.legal_documents USING btree (year_issued);


--
-- Name: idx_mahakim_sync_jobs_case_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_mahakim_sync_jobs_case_id ON public.mahakim_sync_jobs USING btree (case_id);


--
-- Name: idx_mahakim_sync_jobs_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_mahakim_sync_jobs_status ON public.mahakim_sync_jobs USING btree (status);


--
-- Name: idx_task_automation_rules_office_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_task_automation_rules_office_id ON public.task_automation_rules USING btree (office_id);


--
-- Name: idx_task_comments_task_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_task_comments_task_id ON public.task_comments USING btree (task_id);


--
-- Name: idx_tasks_assigned_to; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_assigned_to ON public.tasks USING btree (assigned_to);


--
-- Name: idx_tasks_case_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_case_id ON public.tasks USING btree (case_id);


--
-- Name: idx_tasks_due_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_due_date ON public.tasks USING btree (due_date);


--
-- Name: idx_tasks_office_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_office_id ON public.tasks USING btree (office_id);


--
-- Name: idx_tasks_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_tasks_status ON public.tasks USING btree (status);


--
-- Name: legal_documents_embedding_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX legal_documents_embedding_idx ON public.legal_documents USING ivfflat (embedding extensions.vector_cosine_ops) WITH (lists='100');


--
-- Name: cases auto_sync_mahakim_on_case; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auto_sync_mahakim_on_case AFTER INSERT OR UPDATE OF case_number ON public.cases FOR EACH ROW EXECUTE FUNCTION public.trigger_auto_sync_mahakim();


--
-- Name: cases auto_sync_mahakim_on_insert; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auto_sync_mahakim_on_insert AFTER INSERT ON public.cases FOR EACH ROW EXECUTE FUNCTION public.trigger_auto_sync_mahakim();

ALTER TABLE public.cases DISABLE TRIGGER auto_sync_mahakim_on_insert;


--
-- Name: cases auto_sync_mahakim_on_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER auto_sync_mahakim_on_update AFTER UPDATE OF case_number ON public.cases FOR EACH ROW EXECUTE FUNCTION public.trigger_auto_sync_mahakim();

ALTER TABLE public.cases DISABLE TRIGGER auto_sync_mahakim_on_update;


--
-- Name: cases trg_auto_sync_mahakim; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_auto_sync_mahakim AFTER INSERT OR UPDATE OF case_number ON public.cases FOR EACH ROW EXECUTE FUNCTION public.trigger_auto_sync_mahakim();


--
-- Name: articles update_articles_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_articles_updated_at BEFORE UPDATE ON public.articles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: cases update_cases_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_cases_updated_at BEFORE UPDATE ON public.cases FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: clients update_clients_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_clients_updated_at BEFORE UPDATE ON public.clients FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: comments update_comments_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_comments_updated_at BEFORE UPDATE ON public.comments FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: fee_statements update_fee_statements_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_fee_statements_updated_at BEFORE UPDATE ON public.fee_statements FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: generated_documents update_generated_documents_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_generated_documents_updated_at BEFORE UPDATE ON public.generated_documents FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: invoices update_invoices_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_invoices_updated_at BEFORE UPDATE ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: legal_deadlines update_legal_deadlines_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_legal_deadlines_updated_at BEFORE UPDATE ON public.legal_deadlines FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: profiles update_profiles_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: task_automation_rules update_task_automation_rules_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_task_automation_rules_updated_at BEFORE UPDATE ON public.task_automation_rules FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: tasks update_tasks_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER update_tasks_updated_at BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


--
-- Name: accounting_entries accounting_entries_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounting_entries
    ADD CONSTRAINT accounting_entries_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id);


--
-- Name: article_reactions article_reactions_article_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.article_reactions
    ADD CONSTRAINT article_reactions_article_id_fkey FOREIGN KEY (article_id) REFERENCES public.articles(id) ON DELETE CASCADE;


--
-- Name: article_reactions article_reactions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.article_reactions
    ADD CONSTRAINT article_reactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: case_opponents case_opponents_case_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.case_opponents
    ADD CONSTRAINT case_opponents_case_id_fkey FOREIGN KEY (case_id) REFERENCES public.cases(id) ON DELETE CASCADE;


--
-- Name: case_procedures case_procedures_case_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.case_procedures
    ADD CONSTRAINT case_procedures_case_id_fkey FOREIGN KEY (case_id) REFERENCES public.cases(id) ON DELETE CASCADE;


--
-- Name: cases cases_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cases
    ADD CONSTRAINT cases_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE CASCADE;


--
-- Name: cassation_chunks cassation_chunks_ruling_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cassation_chunks
    ADD CONSTRAINT cassation_chunks_ruling_id_fkey FOREIGN KEY (ruling_id) REFERENCES public.cassation_rulings(id) ON DELETE CASCADE;


--
-- Name: comment_reactions comment_reactions_comment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comment_reactions
    ADD CONSTRAINT comment_reactions_comment_id_fkey FOREIGN KEY (comment_id) REFERENCES public.comments(id) ON DELETE CASCADE;


--
-- Name: comment_reactions comment_reactions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comment_reactions
    ADD CONSTRAINT comment_reactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: comments comments_article_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comments
    ADD CONSTRAINT comments_article_id_fkey FOREIGN KEY (article_id) REFERENCES public.articles(id) ON DELETE CASCADE;


--
-- Name: comments comments_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comments
    ADD CONSTRAINT comments_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.comments(id) ON DELETE CASCADE;


--
-- Name: comments comments_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comments
    ADD CONSTRAINT comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: court_sessions court_sessions_case_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.court_sessions
    ADD CONSTRAINT court_sessions_case_id_fkey FOREIGN KEY (case_id) REFERENCES public.cases(id) ON DELETE CASCADE;


--
-- Name: document_attachments document_attachments_document_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.document_attachments
    ADD CONSTRAINT document_attachments_document_id_fkey FOREIGN KEY (document_id) REFERENCES public.generated_documents(id) ON DELETE CASCADE;


--
-- Name: fee_statement_cases fee_statement_cases_case_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_statement_cases
    ADD CONSTRAINT fee_statement_cases_case_id_fkey FOREIGN KEY (case_id) REFERENCES public.cases(id) ON DELETE CASCADE;


--
-- Name: fee_statement_cases fee_statement_cases_fee_statement_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_statement_cases
    ADD CONSTRAINT fee_statement_cases_fee_statement_id_fkey FOREIGN KEY (fee_statement_id) REFERENCES public.fee_statements(id) ON DELETE CASCADE;


--
-- Name: fee_statement_items fee_statement_items_case_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_statement_items
    ADD CONSTRAINT fee_statement_items_case_id_fkey FOREIGN KEY (case_id) REFERENCES public.cases(id) ON DELETE SET NULL;


--
-- Name: fee_statement_items fee_statement_items_fee_statement_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_statement_items
    ADD CONSTRAINT fee_statement_items_fee_statement_id_fkey FOREIGN KEY (fee_statement_id) REFERENCES public.fee_statements(id) ON DELETE CASCADE;


--
-- Name: fee_statements fee_statements_case_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_statements
    ADD CONSTRAINT fee_statements_case_id_fkey FOREIGN KEY (case_id) REFERENCES public.cases(id) ON DELETE SET NULL;


--
-- Name: fee_statements fee_statements_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_statements
    ADD CONSTRAINT fee_statements_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id);


--
-- Name: fee_statements fee_statements_letterhead_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.fee_statements
    ADD CONSTRAINT fee_statements_letterhead_id_fkey FOREIGN KEY (letterhead_id) REFERENCES public.letterheads(id) ON DELETE SET NULL;


--
-- Name: generated_documents generated_documents_case_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.generated_documents
    ADD CONSTRAINT generated_documents_case_id_fkey FOREIGN KEY (case_id) REFERENCES public.cases(id) ON DELETE CASCADE;


--
-- Name: generated_documents generated_documents_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.generated_documents
    ADD CONSTRAINT generated_documents_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE CASCADE;


--
-- Name: generated_documents generated_documents_parent_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.generated_documents
    ADD CONSTRAINT generated_documents_parent_id_fkey FOREIGN KEY (parent_id) REFERENCES public.generated_documents(id) ON DELETE SET NULL;


--
-- Name: google_calendar_tokens google_calendar_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.google_calendar_tokens
    ADD CONSTRAINT google_calendar_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: invoice_receipts_audit invoice_receipts_audit_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoice_receipts_audit
    ADD CONSTRAINT invoice_receipts_audit_invoice_id_fkey FOREIGN KEY (invoice_id) REFERENCES public.invoices(id) ON DELETE SET NULL;


--
-- Name: invoices invoices_case_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_case_id_fkey FOREIGN KEY (case_id) REFERENCES public.cases(id) ON DELETE SET NULL;


--
-- Name: invoices invoices_client_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_client_id_fkey FOREIGN KEY (client_id) REFERENCES public.clients(id) ON DELETE SET NULL;


--
-- Name: invoices invoices_fee_statement_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_fee_statement_id_fkey FOREIGN KEY (fee_statement_id) REFERENCES public.fee_statements(id) ON DELETE SET NULL;


--
-- Name: invoices invoices_letterhead_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_letterhead_id_fkey FOREIGN KEY (letterhead_id) REFERENCES public.letterheads(id) ON DELETE SET NULL;


--
-- Name: legal_deadlines legal_deadlines_case_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.legal_deadlines
    ADD CONSTRAINT legal_deadlines_case_id_fkey FOREIGN KEY (case_id) REFERENCES public.cases(id) ON DELETE CASCADE;


--
-- Name: mahakim_sync_jobs mahakim_sync_jobs_case_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.mahakim_sync_jobs
    ADD CONSTRAINT mahakim_sync_jobs_case_id_fkey FOREIGN KEY (case_id) REFERENCES public.cases(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_case_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_case_id_fkey FOREIGN KEY (case_id) REFERENCES public.cases(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_session_id_fkey FOREIGN KEY (session_id) REFERENCES public.court_sessions(id) ON DELETE CASCADE;


--
-- Name: reference_documents reference_documents_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reference_documents
    ADD CONSTRAINT reference_documents_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: task_comments task_comments_task_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.task_comments
    ADD CONSTRAINT task_comments_task_id_fkey FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE CASCADE;


--
-- Name: tasks tasks_case_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_case_id_fkey FOREIGN KEY (case_id) REFERENCES public.cases(id) ON DELETE SET NULL;


--
-- Name: cassation_chunks Allow authenticated all on cassation_chunks; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow authenticated all on cassation_chunks" ON public.cassation_chunks TO authenticated USING (true) WITH CHECK (true);


--
-- Name: cassation_rulings Allow authenticated all on cassation_rulings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow authenticated all on cassation_rulings" ON public.cassation_rulings TO authenticated USING (true) WITH CHECK (true);


--
-- Name: mahakim_sync_jobs Allow authenticated all on mahakim_sync_jobs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow authenticated all on mahakim_sync_jobs" ON public.mahakim_sync_jobs TO authenticated USING (true) WITH CHECK (true);


--
-- Name: notifications Allow authenticated all on notifications; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow authenticated all on notifications" ON public.notifications TO authenticated USING (true) WITH CHECK (true);


--
-- Name: push_subscriptions Allow authenticated all on push_subscriptions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow authenticated all on push_subscriptions" ON public.push_subscriptions TO authenticated USING (true) WITH CHECK (true);


--
-- Name: mahakim_sync_jobs Allow service role to update sync jobs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Allow service role to update sync jobs" ON public.mahakim_sync_jobs FOR UPDATE USING (true);


--
-- Name: courts Anyone can read courts; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read courts" ON public.courts FOR SELECT USING (true);


--
-- Name: legal_documents Anyone can read legal documents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can read legal documents" ON public.legal_documents FOR SELECT USING (true);


--
-- Name: newsletter_subscribers Anyone can subscribe; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can subscribe" ON public.newsletter_subscribers FOR INSERT WITH CHECK (true);


--
-- Name: fee_statements Anyone can verify fee statements; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can verify fee statements" ON public.fee_statements FOR SELECT USING (true);


--
-- Name: article_reactions Anyone can view article reactions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can view article reactions" ON public.article_reactions FOR SELECT USING (true);


--
-- Name: comment_reactions Anyone can view comment reactions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can view comment reactions" ON public.comment_reactions FOR SELECT USING (true);


--
-- Name: comments Anyone can view comments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can view comments" ON public.comments FOR SELECT USING (true);


--
-- Name: fee_statement_cases Anyone can view fee statement cases; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can view fee statement cases" ON public.fee_statement_cases FOR SELECT USING (true);


--
-- Name: fee_statement_items Anyone can view fee statement items; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can view fee statement items" ON public.fee_statement_items FOR SELECT USING (true);


--
-- Name: articles Anyone can view published articles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Anyone can view published articles" ON public.articles FOR SELECT USING ((status = 'published'::text));


--
-- Name: case_opponents Authenticated users can delete case opponents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can delete case opponents" ON public.case_opponents FOR DELETE TO authenticated USING (true);


--
-- Name: case_procedures Authenticated users can delete case procedures; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can delete case procedures" ON public.case_procedures FOR DELETE TO authenticated USING (true);


--
-- Name: cases Authenticated users can delete cases; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can delete cases" ON public.cases FOR DELETE TO authenticated USING (true);


--
-- Name: clients Authenticated users can delete clients; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can delete clients" ON public.clients FOR DELETE TO authenticated USING (true);


--
-- Name: court_sessions Authenticated users can delete court sessions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can delete court sessions" ON public.court_sessions FOR DELETE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: legal_deadlines Authenticated users can delete deadlines; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can delete deadlines" ON public.legal_deadlines FOR DELETE TO authenticated USING (true);


--
-- Name: tasks Authenticated users can delete tasks; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can delete tasks" ON public.tasks FOR DELETE TO authenticated USING (true);


--
-- Name: article_reactions Authenticated users can insert article reactions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can insert article reactions" ON public.article_reactions FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));


--
-- Name: case_opponents Authenticated users can insert case opponents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can insert case opponents" ON public.case_opponents FOR INSERT TO authenticated WITH CHECK (true);


--
-- Name: case_procedures Authenticated users can insert case procedures; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can insert case procedures" ON public.case_procedures FOR INSERT TO authenticated WITH CHECK (true);


--
-- Name: cases Authenticated users can insert cases; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can insert cases" ON public.cases FOR INSERT TO authenticated WITH CHECK (true);


--
-- Name: clients Authenticated users can insert clients; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can insert clients" ON public.clients FOR INSERT TO authenticated WITH CHECK (true);


--
-- Name: comments Authenticated users can insert comments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can insert comments" ON public.comments FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));


--
-- Name: court_sessions Authenticated users can insert court sessions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can insert court sessions" ON public.court_sessions FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));


--
-- Name: legal_deadlines Authenticated users can insert deadlines; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can insert deadlines" ON public.legal_deadlines FOR INSERT TO authenticated WITH CHECK (true);


--
-- Name: legal_documents Authenticated users can insert legal documents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can insert legal documents" ON public.legal_documents FOR INSERT TO authenticated WITH CHECK (true);


--
-- Name: letterheads Authenticated users can insert letterheads; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can insert letterheads" ON public.letterheads FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));


--
-- Name: comment_reactions Authenticated users can insert reactions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can insert reactions" ON public.comment_reactions FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));


--
-- Name: required_actions Authenticated users can insert required actions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can insert required actions" ON public.required_actions FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));


--
-- Name: task_comments Authenticated users can insert task comments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can insert task comments" ON public.task_comments FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));


--
-- Name: tasks Authenticated users can insert tasks; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can insert tasks" ON public.tasks FOR INSERT TO authenticated WITH CHECK (true);


--
-- Name: articles Authenticated users can manage articles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can manage articles" ON public.articles TO authenticated USING (true) WITH CHECK (true);


--
-- Name: task_automation_rules Authenticated users can manage automation rules; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can manage automation rules" ON public.task_automation_rules TO authenticated USING (true) WITH CHECK (true);


--
-- Name: site_settings Authenticated users can read settings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can read settings" ON public.site_settings FOR SELECT TO authenticated USING (true);


--
-- Name: case_opponents Authenticated users can update case opponents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can update case opponents" ON public.case_opponents FOR UPDATE TO authenticated USING (true);


--
-- Name: case_procedures Authenticated users can update case procedures; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can update case procedures" ON public.case_procedures FOR UPDATE TO authenticated USING (true);


--
-- Name: cases Authenticated users can update cases; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can update cases" ON public.cases FOR UPDATE TO authenticated USING (true);


--
-- Name: clients Authenticated users can update clients; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can update clients" ON public.clients FOR UPDATE TO authenticated USING (true);


--
-- Name: court_sessions Authenticated users can update court sessions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can update court sessions" ON public.court_sessions FOR UPDATE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: legal_deadlines Authenticated users can update deadlines; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can update deadlines" ON public.legal_deadlines FOR UPDATE TO authenticated USING (true);


--
-- Name: legal_documents Authenticated users can update legal documents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can update legal documents" ON public.legal_documents FOR UPDATE TO authenticated USING (true) WITH CHECK (true);


--
-- Name: tasks Authenticated users can update tasks; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can update tasks" ON public.tasks FOR UPDATE TO authenticated USING (true);


--
-- Name: task_automation_rules Authenticated users can view automation rules; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can view automation rules" ON public.task_automation_rules FOR SELECT TO authenticated USING (true);


--
-- Name: case_opponents Authenticated users can view case opponents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can view case opponents" ON public.case_opponents FOR SELECT TO authenticated USING (true);


--
-- Name: case_procedures Authenticated users can view case procedures; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can view case procedures" ON public.case_procedures FOR SELECT TO authenticated USING (true);


--
-- Name: cases Authenticated users can view cases; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can view cases" ON public.cases FOR SELECT TO authenticated USING (true);


--
-- Name: clients Authenticated users can view clients; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can view clients" ON public.clients FOR SELECT TO authenticated USING (true);


--
-- Name: court_sessions Authenticated users can view court sessions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can view court sessions" ON public.court_sessions FOR SELECT TO authenticated USING (true);


--
-- Name: legal_deadlines Authenticated users can view deadlines; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can view deadlines" ON public.legal_deadlines FOR SELECT TO authenticated USING (true);


--
-- Name: letterheads Authenticated users can view letterheads; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can view letterheads" ON public.letterheads FOR SELECT TO authenticated USING (true);


--
-- Name: required_actions Authenticated users can view required actions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can view required actions" ON public.required_actions FOR SELECT TO authenticated USING (true);


--
-- Name: newsletter_subscribers Authenticated users can view subscribers; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can view subscribers" ON public.newsletter_subscribers FOR SELECT TO authenticated USING (true);


--
-- Name: task_comments Authenticated users can view task comments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can view task comments" ON public.task_comments FOR SELECT TO authenticated USING (true);


--
-- Name: tasks Authenticated users can view tasks; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Authenticated users can view tasks" ON public.tasks FOR SELECT TO authenticated USING (true);


--
-- Name: courts Directors can manage courts; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Directors can manage courts" ON public.courts TO authenticated USING (public.has_role(auth.uid(), 'director'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'director'::public.app_role));


--
-- Name: site_settings Directors can manage settings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Directors can manage settings" ON public.site_settings TO authenticated USING (public.has_role(auth.uid(), 'director'::public.app_role)) WITH CHECK (public.has_role(auth.uid(), 'director'::public.app_role));


--
-- Name: generated_documents Directors can view all documents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Directors can view all documents" ON public.generated_documents FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'director'::public.app_role));


--
-- Name: mahakim_sync_jobs Users can create own sync jobs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can create own sync jobs" ON public.mahakim_sync_jobs FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));


--
-- Name: fee_statements Users can create their own fee statements; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can create their own fee statements" ON public.fee_statements FOR INSERT WITH CHECK ((auth.uid() = user_id));


--
-- Name: invoices Users can create their own invoices; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can create their own invoices" ON public.invoices FOR INSERT WITH CHECK ((auth.uid() = user_id));


--
-- Name: accounting_entries Users can delete own accounting entries; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own accounting entries" ON public.accounting_entries FOR DELETE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: article_reactions Users can delete own article reactions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own article reactions" ON public.article_reactions FOR DELETE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: document_attachments Users can delete own attachments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own attachments" ON public.document_attachments FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.generated_documents
  WHERE ((generated_documents.id = document_attachments.document_id) AND (generated_documents.user_id = auth.uid())))));


--
-- Name: comments Users can delete own comments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own comments" ON public.comments FOR DELETE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: generated_documents Users can delete own documents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own documents" ON public.generated_documents FOR DELETE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: letterheads Users can delete own letterheads; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own letterheads" ON public.letterheads FOR DELETE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: comment_reactions Users can delete own reactions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own reactions" ON public.comment_reactions FOR DELETE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: task_comments Users can delete own task comments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own task comments" ON public.task_comments FOR DELETE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: google_calendar_tokens Users can delete own tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete own tokens" ON public.google_calendar_tokens FOR DELETE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: fee_statements Users can delete their own fee statements; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete their own fee statements" ON public.fee_statements FOR DELETE USING ((auth.uid() = user_id));


--
-- Name: invoices Users can delete their own invoices; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can delete their own invoices" ON public.invoices FOR DELETE USING ((auth.uid() = user_id));


--
-- Name: document_attachments Users can insert attachments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert attachments" ON public.document_attachments FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM public.generated_documents
  WHERE ((generated_documents.id = document_attachments.document_id) AND (generated_documents.user_id = auth.uid())))));


--
-- Name: accounting_entries Users can insert own accounting entries; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own accounting entries" ON public.accounting_entries FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));


--
-- Name: generated_documents Users can insert own documents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own documents" ON public.generated_documents FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));


--
-- Name: google_calendar_tokens Users can insert own tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert own tokens" ON public.google_calendar_tokens FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));


--
-- Name: profiles Users can insert their own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can insert their own profile" ON public.profiles FOR INSERT WITH CHECK ((auth.uid() = user_id));


--
-- Name: fee_statement_items Users can manage items of own statements; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage items of own statements" ON public.fee_statement_items TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.fee_statements fs
  WHERE ((fs.id = fee_statement_items.fee_statement_id) AND (fs.user_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.fee_statements fs
  WHERE ((fs.id = fee_statement_items.fee_statement_id) AND (fs.user_id = auth.uid())))));


--
-- Name: accounting_counters Users can manage own counters; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage own counters" ON public.accounting_counters TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));


--
-- Name: reference_documents Users can manage own reference docs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage own reference docs" ON public.reference_documents TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));


--
-- Name: fee_statement_cases Users can manage own statement cases; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can manage own statement cases" ON public.fee_statement_cases TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.fee_statements fs
  WHERE ((fs.id = fee_statement_cases.fee_statement_id) AND (fs.user_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.fee_statements fs
  WHERE ((fs.id = fee_statement_cases.fee_statement_id) AND (fs.user_id = auth.uid())))));


--
-- Name: comments Users can update own comments; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own comments" ON public.comments FOR UPDATE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: generated_documents Users can update own documents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own documents" ON public.generated_documents FOR UPDATE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: letterheads Users can update own letterheads; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own letterheads" ON public.letterheads FOR UPDATE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: google_calendar_tokens Users can update own tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update own tokens" ON public.google_calendar_tokens FOR UPDATE TO authenticated USING ((auth.uid() = user_id));


--
-- Name: fee_statements Users can update their own fee statements; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update their own fee statements" ON public.fee_statements FOR UPDATE USING ((auth.uid() = user_id));


--
-- Name: invoices Users can update their own invoices; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update their own invoices" ON public.invoices FOR UPDATE USING ((auth.uid() = user_id));


--
-- Name: profiles Users can update their own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can update their own profile" ON public.profiles FOR UPDATE USING ((auth.uid() = user_id));


--
-- Name: document_attachments Users can view attachments of own documents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view attachments of own documents" ON public.document_attachments FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM public.generated_documents
  WHERE ((generated_documents.id = document_attachments.document_id) AND (generated_documents.user_id = auth.uid())))));


--
-- Name: accounting_entries Users can view own accounting entries; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own accounting entries" ON public.accounting_entries FOR SELECT TO authenticated USING ((auth.uid() = user_id));


--
-- Name: generated_documents Users can view own documents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own documents" ON public.generated_documents FOR SELECT TO authenticated USING ((auth.uid() = user_id));


--
-- Name: mahakim_sync_jobs Users can view own sync jobs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own sync jobs" ON public.mahakim_sync_jobs FOR SELECT TO authenticated USING ((auth.uid() = user_id));


--
-- Name: google_calendar_tokens Users can view own tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view own tokens" ON public.google_calendar_tokens FOR SELECT TO authenticated USING ((auth.uid() = user_id));


--
-- Name: fee_statements Users can view their own fee statements; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view their own fee statements" ON public.fee_statements FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: invoices Users can view their own invoices; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view their own invoices" ON public.invoices FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: profiles Users can view their own profile; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view their own profile" ON public.profiles FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: user_roles Users can view their own roles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY "Users can view their own roles" ON public.user_roles FOR SELECT USING ((auth.uid() = user_id));


--
-- Name: accounting_counters; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.accounting_counters ENABLE ROW LEVEL SECURITY;

--
-- Name: accounting_entries; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.accounting_entries ENABLE ROW LEVEL SECURITY;

--
-- Name: article_reactions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.article_reactions ENABLE ROW LEVEL SECURITY;

--
-- Name: articles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;

--
-- Name: invoice_receipts_audit audit_insert_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY audit_insert_own ON public.invoice_receipts_audit FOR INSERT TO authenticated WITH CHECK ((issued_by_user_id = auth.uid()));


--
-- Name: invoice_receipts_audit audit_select_own; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY audit_select_own ON public.invoice_receipts_audit FOR SELECT TO authenticated USING ((issued_by_user_id = auth.uid()));


--
-- Name: case_opponents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.case_opponents ENABLE ROW LEVEL SECURITY;

--
-- Name: case_procedures; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.case_procedures ENABLE ROW LEVEL SECURITY;

--
-- Name: cases; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cases ENABLE ROW LEVEL SECURITY;

--
-- Name: cassation_chunks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cassation_chunks ENABLE ROW LEVEL SECURITY;

--
-- Name: cassation_rulings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cassation_rulings ENABLE ROW LEVEL SECURITY;

--
-- Name: clients; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;

--
-- Name: comment_reactions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.comment_reactions ENABLE ROW LEVEL SECURITY;

--
-- Name: comments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;

--
-- Name: court_sessions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.court_sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: courts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.courts ENABLE ROW LEVEL SECURITY;

--
-- Name: document_attachments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.document_attachments ENABLE ROW LEVEL SECURITY;

--
-- Name: fee_statement_cases; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fee_statement_cases ENABLE ROW LEVEL SECURITY;

--
-- Name: fee_statement_items; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fee_statement_items ENABLE ROW LEVEL SECURITY;

--
-- Name: fee_statements; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.fee_statements ENABLE ROW LEVEL SECURITY;

--
-- Name: generated_documents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.generated_documents ENABLE ROW LEVEL SECURITY;

--
-- Name: google_calendar_tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.google_calendar_tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: invoice_receipts_audit; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.invoice_receipts_audit ENABLE ROW LEVEL SECURITY;

--
-- Name: invoices; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

--
-- Name: legal_deadlines; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.legal_deadlines ENABLE ROW LEVEL SECURITY;

--
-- Name: legal_documents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.legal_documents ENABLE ROW LEVEL SECURITY;

--
-- Name: letterheads; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.letterheads ENABLE ROW LEVEL SECURITY;

--
-- Name: mahakim_sync_jobs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.mahakim_sync_jobs ENABLE ROW LEVEL SECURITY;

--
-- Name: newsletter_subscribers; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;

--
-- Name: notifications; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: push_subscriptions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

--
-- Name: reference_documents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.reference_documents ENABLE ROW LEVEL SECURITY;

--
-- Name: required_actions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.required_actions ENABLE ROW LEVEL SECURITY;

--
-- Name: site_settings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;

--
-- Name: task_automation_rules; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.task_automation_rules ENABLE ROW LEVEL SECURITY;

--
-- Name: task_comments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;

--
-- Name: tasks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

--
-- Name: user_roles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--

\unrestrict sjjfk0ZONbMu9gfu4LjRc7JQHSQjJefGAliJeUUo3hX2vRz5A2yHMIBW1LBmJs2

