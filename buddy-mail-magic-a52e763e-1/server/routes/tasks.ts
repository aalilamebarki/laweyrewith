import { Router } from "express";
import { sbGet, sbGetOne, sbInsert, sbUpdate, sbDelete } from "../lib/supabaseAdmin.js";
import { resolveOfficeId } from "../lib/resolveOffice.js";
import { dispatchNotification } from "../lib/notificationDispatcher.js";

const router = Router();

const MISSING_TABLE_WARNED = new Set<string>();
function isMissingTable(err: any): boolean {
  const msg = err?.message || String(err);
  if (msg.includes("PGRST205") || msg.includes("Could not find the table")) {
    const table = msg.match(/table '([^']+)'/)?.[1] || "unknown";
    if (!MISSING_TABLE_WARNED.has(table)) {
      console.warn(`[tasks] ⚠️ Table ${table} not found in Supabase — returning empty results`);
      MISSING_TABLE_WARNED.add(table);
    }
    return true;
  }
  return false;
}

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || "";
const SUPABASE_ANON = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";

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

    let filter = `tasks?select=*&office_id=eq.${officeId}`;
    if (status && status !== "all") filter += `&status=eq.${status}`;
    if (assigned_to) filter += `&assigned_to=eq.${assigned_to}`;
    if (priority) filter += `&priority=eq.${priority}`;
    if (case_id) filter += `&case_id=eq.${case_id}`;
    filter += `&order=created_at.desc&limit=200`;

    const rows = await sbGet(filter);
    res.json({ tasks: rows });
  } catch (err: any) {
    if (isMissingTable(err)) return res.json({ tasks: [] });
    console.error("[tasks] GET error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/my", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const rows = await sbGet(
      `tasks?select=*&assigned_to=eq.${user.id}&status=in.(new,in_progress,overdue)&order=due_date.asc&limit=50`
    );

    res.json({ tasks: rows });
  } catch (err: any) {
    if (isMissingTable(err)) return res.json({ tasks: [] });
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

    const allTasks = await sbGet(
      `tasks?select=status&office_id=eq.${officeId}`
    );

    const stats: Record<string, number> = { new: 0, in_progress: 0, completed: 0, overdue: 0, cancelled: 0, total: allTasks.length };
    for (const t of allTasks) {
      if (t.status in stats) (stats as any)[t.status]++;
    }

    res.json(stats);
  } catch (err: any) {
    if (isMissingTable(err)) return res.json({ new: 0, in_progress: 0, completed: 0, overdue: 0, cancelled: 0, total: 0 });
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

    const profiles = await sbGet(
      `profiles?select=user_id,full_name&office_id=eq.${officeId}`
    );

    const members = [];
    for (const p of profiles) {
      const roleRow = await sbGetOne(
        `user_roles?select=role&user_id=eq.${p.user_id}&limit=1`
      );
      members.push({
        user_id: p.user_id,
        full_name: p.full_name,
        role: roleRow?.role ?? null,
      });
    }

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

    const rows = await sbGet(
      `legal_deadlines?select=*,cases(title,case_number,court)&office_id=eq.${officeId}&order=deadline_date.asc&limit=100`
    );

    const deadlines = rows.map((r: any) => ({
      deadline: { ...r, cases: undefined },
      case_title: r.cases?.title,
      case_number: r.cases?.case_number,
      court: r.cases?.court,
    }));

    res.json({ deadlines });
  } catch (err: any) {
    if (isMissingTable(err)) return res.json({ deadlines: [] });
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

    const caseRow = await sbGetOne(
      `cases?select=id&id=eq.${case_id}&office_id=eq.${officeId}&limit=1`
    );
    if (!caseRow) return res.status(400).json({ error: "Case not found in your office" });

    const created = await sbInsert("legal_deadlines", {
      case_id,
      deadline_type,
      notification_date,
      deadline_date: deadlineDateStr,
      days_total: days,
      notes: notes || null,
      created_by: user.id,
      office_id: officeId,
    });

    res.json({ deadline: created });
  } catch (err: any) {
    if (isMissingTable(err)) return res.status(400).json({ error: "Table legal_deadlines not available" });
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
    const updates: any = { ...req.body, updated_at: new Date().toISOString() };
    delete updates.id;
    delete updates.created_at;
    delete updates.office_id;

    const updated = await sbUpdate(
      `legal_deadlines?id=eq.${req.params.id}&office_id=eq.${officeId}`,
      updates
    );

    if (!updated) return res.status(404).json({ error: "Deadline not found" });
    res.json({ deadline: updated });
  } catch (err: any) {
    if (isMissingTable(err)) return res.status(400).json({ error: "Table legal_deadlines not available" });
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

    await sbDelete(
      `legal_deadlines?id=eq.${req.params.id}&office_id=eq.${officeId}`
    );
    res.json({ success: true });
  } catch (err: any) {
    if (isMissingTable(err)) return res.status(400).json({ error: "Table legal_deadlines not available" });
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

    const rows = await sbGet(
      `task_automation_rules?office_id=eq.${officeId}&order=created_at.desc`
    );

    res.json({ rules: rows });
  } catch (err: any) {
    if (isMissingTable(err)) return res.json({ rules: [] });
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

    const created = await sbInsert("task_automation_rules", {
      name,
      trigger_event,
      task_title_template,
      task_description_template: task_description_template || null,
      assign_to_role: assign_to_role || null,
      priority: priority || "medium",
      due_days: due_days || 3,
      created_by: user.id,
      office_id: officeId,
    });

    res.json({ rule: created });
  } catch (err: any) {
    if (isMissingTable(err)) return res.status(400).json({ error: "Table task_automation_rules not available" });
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
    const updates: any = { ...req.body, updated_at: new Date().toISOString() };
    delete updates.id;
    delete updates.created_at;
    delete updates.office_id;

    const updated = await sbUpdate(
      `task_automation_rules?id=eq.${req.params.id}&office_id=eq.${officeId}`,
      updates
    );

    if (!updated) return res.status(404).json({ error: "Rule not found" });
    res.json({ rule: updated });
  } catch (err: any) {
    if (isMissingTable(err)) return res.status(400).json({ error: "Table task_automation_rules not available" });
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

    await sbDelete(
      `task_automation_rules?id=eq.${req.params.id}&office_id=eq.${officeId}`
    );
    res.json({ success: true });
  } catch (err: any) {
    if (isMissingTable(err)) return res.status(400).json({ error: "Table task_automation_rules not available" });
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
      const caseRow = await sbGetOne(
        `cases?select=id&id=eq.${case_id}&office_id=eq.${officeId}&limit=1`
      );
      if (!caseRow) return res.status(400).json({ error: "Case not found in your office" });
    }
    if (assigned_to) {
      const member = await sbGetOne(
        `profiles?select=user_id&user_id=eq.${assigned_to}&office_id=eq.${officeId}&limit=1`
      );
      if (!member) return res.status(400).json({ error: "Assignee not found in your office" });
    }

    const created = await sbInsert("tasks", {
      title,
      description: description || null,
      assigned_to: assigned_to || null,
      case_id: case_id || null,
      due_date: due_date || null,
      priority: priority || "medium",
      created_by: user.id,
      office_id: officeId,
    });

    if (assigned_to && assigned_to !== user.id && created) {
      const caseInfo = case_id
        ? await sbGetOne(`cases?select=title&id=eq.${case_id}&limit=1`)
        : null;
      const caseLabel = caseInfo?.title || "";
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
    if (isMissingTable(err)) return res.status(400).json({ error: "Table tasks not available" });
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
    const updates: any = { ...req.body, updated_at: new Date().toISOString() };

    if (updates.status === "completed" && !updates.completed_at) {
      updates.completed_at = new Date().toISOString();
    }

    delete updates.id;
    delete updates.created_at;
    delete updates.created_by;
    delete updates.office_id;

    const updated = await sbUpdate(
      `tasks?id=eq.${id}&office_id=eq.${officeId}`,
      updates
    );

    if (!updated) return res.status(404).json({ error: "Task not found" });

    res.json({ task: updated });
  } catch (err: any) {
    if (isMissingTable(err)) return res.status(400).json({ error: "Table tasks not available" });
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

    await sbDelete(
      `tasks?id=eq.${req.params.id}&office_id=eq.${officeId}`
    );
    res.json({ success: true });
  } catch (err: any) {
    if (isMissingTable(err)) return res.status(400).json({ error: "Table tasks not available" });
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

    const taskRow = await sbGetOne(
      `tasks?select=id&id=eq.${req.params.id}&office_id=eq.${officeId}&limit=1`
    );
    if (!taskRow) return res.status(404).json({ error: "Task not found" });

    const rows = await sbGet(
      `task_comments?task_id=eq.${req.params.id}&order=created_at.asc`
    );

    res.json({ comments: rows });
  } catch (err: any) {
    if (isMissingTable(err)) return res.json({ comments: [] });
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

    const taskRow = await sbGetOne(
      `tasks?select=id&id=eq.${req.params.id}&office_id=eq.${officeId}&limit=1`
    );
    if (!taskRow) return res.status(404).json({ error: "Task not found" });

    const created = await sbInsert("task_comments", {
      task_id: req.params.id,
      user_id: user.id,
      content,
      office_id: officeId,
    });

    res.json({ comment: created });
  } catch (err: any) {
    if (isMissingTable(err)) return res.status(400).json({ error: "Table task_comments not available" });
    console.error("[tasks/comments] POST error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

export default router;
