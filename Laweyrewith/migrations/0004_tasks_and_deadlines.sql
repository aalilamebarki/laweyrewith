-- ===================================================
-- Migration: إنشاء جداول المهام والمواعيد القانونية
-- ===================================================

-- جدول المهام
CREATE TABLE IF NOT EXISTS "tasks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "office_id" uuid NOT NULL,
  "title" text NOT NULL,
  "description" text,
  "status" text NOT NULL DEFAULT 'new',
  "priority" text NOT NULL DEFAULT 'medium',
  "assigned_to" uuid,
  "created_by" uuid,
  "case_id" uuid REFERENCES "cases"("id") ON DELETE SET NULL,
  "due_date" date,
  "is_automated" boolean DEFAULT false,
  "automation_source" text,
  "comments_count" integer DEFAULT 0,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now()
);

-- جدول المواعيد القانونية
CREATE TABLE IF NOT EXISTS "legal_deadlines" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "office_id" uuid NOT NULL,
  "case_id" uuid REFERENCES "cases"("id") ON DELETE CASCADE,
  "deadline_type" text NOT NULL,
  "deadline_date" date NOT NULL,
  "notification_date" date,
  "days_total" integer,
  "status" text NOT NULL DEFAULT 'active',
  "notes" text,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now()
);

-- جدول قواعد الأتمتة للمهام
CREATE TABLE IF NOT EXISTS "task_automation_rules" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "office_id" uuid NOT NULL,
  "name" text NOT NULL,
  "trigger_event" text NOT NULL,
  "task_title_template" text NOT NULL,
  "task_description_template" text,
  "assign_to_role" text,
  "priority" text DEFAULT 'medium',
  "due_days" integer DEFAULT 3,
  "is_active" boolean DEFAULT true,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now()
);

-- جدول تعليقات المهام
CREATE TABLE IF NOT EXISTS "task_comments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "task_id" uuid NOT NULL REFERENCES "tasks"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL,
  "content" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now()
);

-- فهارس للأداء
CREATE INDEX IF NOT EXISTS idx_tasks_office_id ON tasks(office_id);
CREATE INDEX IF NOT EXISTS idx_tasks_case_id ON tasks(case_id);
CREATE INDEX IF NOT EXISTS idx_tasks_assigned_to ON tasks(assigned_to);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_legal_deadlines_office_id ON legal_deadlines(office_id);
CREATE INDEX IF NOT EXISTS idx_legal_deadlines_deadline_date ON legal_deadlines(deadline_date);
CREATE INDEX IF NOT EXISTS idx_task_automation_rules_office_id ON task_automation_rules(office_id);
CREATE INDEX IF NOT EXISTS idx_task_comments_task_id ON task_comments(task_id);
