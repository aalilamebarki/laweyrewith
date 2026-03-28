import { Router } from "express";
import { db } from "../db.js";
import {
  tasks,
  taskComments,
  legalDeadlines,
  taskAutomationRules,
  cases,
  profiles,
  userRoles,
} from "../../shared/schema.js";
import { eq, and, desc, asc, or, lte, gte, sql, inArray } from "drizzle-orm";
import { resolveOfficeId } from "../lib/resolveOffice.js";
import { dispatchNotification } from "../lib/notificationDispatcher.js";

const router = Router();

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || "";
const SUPABASE_ANON = process.env.VITE_SUPABASE_ANON_KEY || "";

async function verifyUser(authHeader: string | undefined): Promise<{ id: string } | null> {
  if (!authHeader?.startsWith("Bearer ") || !SUPABASE_URL) return null;
  const token = authHeader.slice(7);
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON },
    });
    if (!res.ok) return null;
    const user = await res.json();
    return user?.id ? { id: user.id } : null;
  } catch { return null; }
}

router.get("/", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const officeId = await resolveOfficeId(user.id);
    if (!officeId) return res.status(403).json({ error: "No office found" });
    const { status, assigned_to, priority, case_id } = req.query;

    let conditions: any[] = [eq(tasks.office_id, officeId)];

    if (status && status !== "all") conditions.push(eq(tasks.status, status as string));
    if (assigned_to) conditions.push(eq(tasks.assigned_to, assigned_to as string));
    if (priority) conditions.push(eq(tasks.priority, priority as string));
    if (case_id) conditions.push(eq(tasks.case_id, case_id as string));

    const rows = await db
      .select()
      .from(tasks)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(tasks.created_at))
      .limit(200);

    res.json({ tasks: rows });
  } catch (err: any) {
    console.error("[tasks] GET error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/my", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const rows = await db
      .select()
      .from(tasks)
      .where(
        and(
          eq(tasks.assigned_to, user.id),
          or(
            eq(tasks.status, "new"),
            eq(tasks.status, "in_progress"),
            eq(tasks.status, "overdue")
          )
        )
      )
      .orderBy(asc(tasks.due_date))
      .limit(50);

    res.json({ tasks: rows });
  } catch (err: any) {
    console.error("[tasks/my] error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/stats", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const officeId = await resolveOfficeId(user.id);
    if (!officeId) return res.status(403).json({ error: "No office found" });

    const allTasks = await db
      .select({ status: tasks.status })
      .from(tasks)
      .where(eq(tasks.office_id, officeId));

    const stats = { new: 0, in_progress: 0, completed: 0, overdue: 0, cancelled: 0, total: allTasks.length };
    for (const t of allTasks) {
      if (t.status in stats) (stats as any)[t.status]++;
    }

    res.json(stats);
  } catch (err: any) {
    console.error("[tasks/stats] error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/team-members", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const officeId = await resolveOfficeId(user.id);
    if (!officeId) return res.json({ members: [] });

    const members = await db
      .select({
        user_id: profiles.user_id,
        full_name: profiles.full_name,
        role: userRoles.role,
      })
      .from(profiles)
      .leftJoin(userRoles, eq(profiles.user_id, userRoles.user_id))
      .where(eq(profiles.office_id, officeId));

    res.json({ members });
  } catch (err: any) {
    console.error("[tasks/team-members] error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/deadlines", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const officeId = await resolveOfficeId(user.id);
    if (!officeId) return res.status(403).json({ error: "No office found" });

    const rows = await db
      .select({
        deadline: legalDeadlines,
        case_title: cases.title,
        case_number: cases.case_number,
        court: cases.court,
      })
      .from(legalDeadlines)
      .innerJoin(cases, eq(legalDeadlines.case_id, cases.id))
      .where(eq(legalDeadlines.office_id, officeId))
      .orderBy(asc(legalDeadlines.deadline_date))
      .limit(100);

    res.json({ deadlines: rows });
  } catch (err: any) {
    console.error("[tasks/deadlines] GET error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/deadlines", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const { case_id, deadline_type, notification_date, notes } = req.body;
    if (!case_id || !deadline_type || !notification_date) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    const deadlineDays: Record<string, number> = {
      appeal: 30,
      cassation: 30,
      opposition: 10,
      retrial: 30,
      third_party_opposition: 15,
    };

    const days = deadlineDays[deadline_type] || 30;
    const notifDate = new Date(notification_date);
    const deadlineDate = new Date(notifDate);
    deadlineDate.setDate(deadlineDate.getDate() + days);
    const deadlineDateStr = deadlineDate.toISOString().slice(0, 10);

    const officeId = await resolveOfficeId(user.id);
    if (!officeId) return res.status(403).json({ error: "No office found" });

    const [caseRow] = await db.select({ id: cases.id }).from(cases).where(and(eq(cases.id, case_id), eq(cases.office_id, officeId))).limit(1);
    if (!caseRow) return res.status(400).json({ error: "Case not found in your office" });

    const [created] = await db.insert(legalDeadlines).values({
      case_id,
      deadline_type,
      notification_date,
      deadline_date: deadlineDateStr,
      days_total: days,
      notes: notes || null,
      created_by: user.id,
      office_id: officeId,
    }).returning();

    res.json({ deadline: created });
  } catch (err: any) {
    console.error("[tasks/deadlines] POST error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/deadlines/:id", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const officeId = await resolveOfficeId(user.id);
    if (!officeId) return res.status(403).json({ error: "No office found" });
    const updates: any = { ...req.body, updated_at: new Date() };
    delete updates.id;
    delete updates.created_at;
    delete updates.office_id;

    const conditions = [eq(legalDeadlines.id, req.params.id), eq(legalDeadlines.office_id, officeId)];

    const [updated] = await db
      .update(legalDeadlines)
      .set(updates)
      .where(and(...conditions))
      .returning();

    if (!updated) return res.status(404).json({ error: "Deadline not found" });
    res.json({ deadline: updated });
  } catch (err: any) {
    console.error("[tasks/deadlines] PUT error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/deadlines/:id", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const officeId = await resolveOfficeId(user.id);
    if (!officeId) return res.status(403).json({ error: "No office found" });

    await db.delete(legalDeadlines).where(and(eq(legalDeadlines.id, req.params.id), eq(legalDeadlines.office_id, officeId)));
    res.json({ success: true });
  } catch (err: any) {
    console.error("[tasks/deadlines] DELETE error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/automation-rules", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const officeId = await resolveOfficeId(user.id);
    if (!officeId) return res.status(403).json({ error: "No office found" });

    const rows = await db
      .select()
      .from(taskAutomationRules)
      .where(eq(taskAutomationRules.office_id, officeId))
      .orderBy(desc(taskAutomationRules.created_at));

    res.json({ rules: rows });
  } catch (err: any) {
    console.error("[tasks/automation-rules] GET error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/automation-rules", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const { name, trigger_event, task_title_template, task_description_template, assign_to_role, priority, due_days } = req.body;
    if (!name || !trigger_event || !task_title_template) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    const officeId = await resolveOfficeId(user.id);
    if (!officeId) return res.status(403).json({ error: "No office found" });

    const [created] = await db.insert(taskAutomationRules).values({
      name,
      trigger_event,
      task_title_template,
      task_description_template: task_description_template || null,
      assign_to_role: assign_to_role || null,
      priority: priority || "medium",
      due_days: due_days || 3,
      created_by: user.id,
      office_id: officeId,
    }).returning();

    res.json({ rule: created });
  } catch (err: any) {
    console.error("[tasks/automation-rules] POST error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/automation-rules/:id", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const officeId = await resolveOfficeId(user.id);
    if (!officeId) return res.status(403).json({ error: "No office found" });
    const updates: any = { ...req.body, updated_at: new Date() };
    delete updates.id;
    delete updates.created_at;
    delete updates.office_id;

    const conditions = [eq(taskAutomationRules.id, req.params.id), eq(taskAutomationRules.office_id, officeId)];

    const [updated] = await db
      .update(taskAutomationRules)
      .set(updates)
      .where(and(...conditions))
      .returning();

    if (!updated) return res.status(404).json({ error: "Rule not found" });
    res.json({ rule: updated });
  } catch (err: any) {
    console.error("[tasks/automation-rules] PUT error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/automation-rules/:id", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const officeId = await resolveOfficeId(user.id);
    if (!officeId) return res.status(403).json({ error: "No office found" });

    await db.delete(taskAutomationRules).where(and(eq(taskAutomationRules.id, req.params.id), eq(taskAutomationRules.office_id, officeId)));
    res.json({ success: true });
  } catch (err: any) {
    console.error("[tasks/automation-rules] DELETE error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const { title, description, assigned_to, case_id, due_date, priority } = req.body;
    if (!title) return res.status(400).json({ error: "Title is required" });

    const officeId = await resolveOfficeId(user.id);
    if (!officeId) return res.status(403).json({ error: "No office found" });

    if (case_id) {
      const [caseRow] = await db.select({ id: cases.id }).from(cases).where(and(eq(cases.id, case_id), eq(cases.office_id, officeId))).limit(1);
      if (!caseRow) return res.status(400).json({ error: "Case not found in your office" });
    }
    if (assigned_to) {
      const [member] = await db.select({ user_id: profiles.user_id }).from(profiles).where(and(eq(profiles.user_id, assigned_to), eq(profiles.office_id, officeId))).limit(1);
      if (!member) return res.status(400).json({ error: "Assignee not found in your office" });
    }

    const [created] = await db.insert(tasks).values({
      title,
      description: description || null,
      assigned_to: assigned_to || null,
      case_id: case_id || null,
      due_date: due_date || null,
      priority: priority || "medium",
      created_by: user.id,
      office_id: officeId,
    }).returning();

    if (assigned_to && assigned_to !== user.id) {
      const caseInfo = case_id
        ? await db.select({ title: cases.title }).from(cases).where(eq(cases.id, case_id)).limit(1)
        : [];
      const caseLabel = caseInfo[0]?.title || "";
      const message = `تم إسناد مهمة جديدة إليك: "${title}"${caseLabel ? ` — ملف: ${caseLabel}` : ""}`;

      await dispatchNotification({
        userId: assigned_to,
        caseId: case_id || created.id,
        message,
        type: "case_status_update",
        pushTitle: "مهمة جديدة",
        pushUrl: `/dashboard/tasks`,
        pushTag: `task-assigned-${created.id}`,
      });
    }

    res.json({ task: created });
  } catch (err: any) {
    console.error("[tasks] POST error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/:id", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const officeId = await resolveOfficeId(user.id);
    if (!officeId) return res.status(403).json({ error: "No office found" });
    const { id } = req.params;
    const updates: any = { ...req.body, updated_at: new Date() };

    if (updates.status === "completed" && !updates.completed_at) {
      updates.completed_at = new Date();
    }

    delete updates.id;
    delete updates.created_at;
    delete updates.created_by;
    delete updates.office_id;

    const conditions = [eq(tasks.id, id), eq(tasks.office_id, officeId)];

    const [updated] = await db
      .update(tasks)
      .set(updates)
      .where(and(...conditions))
      .returning();

    if (!updated) return res.status(404).json({ error: "Task not found" });

    res.json({ task: updated });
  } catch (err: any) {
    console.error("[tasks] PUT error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const officeId = await resolveOfficeId(user.id);
    if (!officeId) return res.status(403).json({ error: "No office found" });

    await db.delete(tasks).where(and(eq(tasks.id, req.params.id), eq(tasks.office_id, officeId)));
    res.json({ success: true });
  } catch (err: any) {
    console.error("[tasks] DELETE error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/:id/comments", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const officeId = await resolveOfficeId(user.id);
    if (!officeId) return res.status(403).json({ error: "No office found" });

    const [taskRow] = await db.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.id, req.params.id), eq(tasks.office_id, officeId))).limit(1);
    if (!taskRow) return res.status(404).json({ error: "Task not found" });

    const rows = await db
      .select()
      .from(taskComments)
      .where(eq(taskComments.task_id, req.params.id))
      .orderBy(asc(taskComments.created_at));

    res.json({ comments: rows });
  } catch (err: any) {
    console.error("[tasks/comments] GET error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/:id/comments", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const { content } = req.body;
    if (!content) return res.status(400).json({ error: "Content is required" });

    const officeId = await resolveOfficeId(user.id);
    if (!officeId) return res.status(403).json({ error: "No office found" });

    const [taskRow] = await db.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.id, req.params.id), eq(tasks.office_id, officeId))).limit(1);
    if (!taskRow) return res.status(404).json({ error: "Task not found" });

    const [created] = await db.insert(taskComments).values({
      task_id: req.params.id,
      user_id: user.id,
      content,
      office_id: officeId,
    }).returning();

    res.json({ comment: created });
  } catch (err: any) {
    console.error("[tasks/comments] POST error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

export default router;
