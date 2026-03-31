import { Router } from "express";
import { dbSelect, dbSelectOne, dbInsert, dbUpdate, dbDelete } from "../lib/neonDb.js";
import { resolveOfficeId } from "../lib/resolveOffice.js";
import { dispatchNotification } from "../lib/notificationDispatcher.js";

const router = Router();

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

    const conditions: string[] = ["office_id=$1"];
    const params: any[] = [officeId];
    let idx = 2;

    if (status && status !== "all") { conditions.push(`status=$${idx++}`); params.push(status); }
    if (assigned_to) { conditions.push(`assigned_to=$${idx++}`); params.push(assigned_to); }
    if (priority) { conditions.push(`priority=$${idx++}`); params.push(priority); }
    if (case_id) { conditions.push(`case_id=$${idx++}`); params.push(case_id); }

    const rows = await dbSelect(
      `SELECT * FROM tasks WHERE ${conditions.join(" AND ")} ORDER BY created_at DESC LIMIT 200`,
      params
    );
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

    const rows = await dbSelect(
      "SELECT * FROM tasks WHERE assigned_to=$1 AND status IN ('new','in_progress','overdue') ORDER BY due_date ASC LIMIT 50",
      [user.id]
    );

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

    const allTasks = await dbSelect(
      "SELECT status FROM tasks WHERE office_id=$1",
      [officeId]
    );

    const stats: Record<string, number> = { new: 0, in_progress: 0, completed: 0, overdue: 0, cancelled: 0, total: allTasks.length };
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

    const profiles = await dbSelect(
      "SELECT user_id, full_name FROM profiles WHERE office_id=$1",
      [officeId]
    );

    const members = [];
    for (const p of profiles) {
      const roleRow = await dbSelectOne(
        "SELECT role FROM user_roles WHERE user_id=$1 LIMIT 1",
        [p.user_id]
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

    const rows = await dbSelect(
      `SELECT ld.*, c.title AS case_title, c.case_number, c.court
       FROM legal_deadlines ld
       LEFT JOIN cases c ON c.id = ld.case_id
       WHERE ld.office_id=$1
       ORDER BY ld.deadline_date ASC LIMIT 100`,
      [officeId]
    );

    const deadlines = rows.map((r: any) => ({
      deadline: { ...r, case_title: undefined, case_number: undefined, court: undefined },
      case_title: r.case_title,
      case_number: r.case_number,
      court: r.court,
    }));

    res.json({ deadlines });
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

    const caseRow = await dbSelectOne(
      "SELECT id FROM cases WHERE id=$1 AND office_id=$2 LIMIT 1",
      [case_id, officeId]
    );
    if (!caseRow) return res.status(400).json({ error: "Case not found in your office" });

    const created = await dbInsert("legal_deadlines", {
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

    const rows = await dbUpdate("legal_deadlines", { id: req.params.id, office_id: officeId }, updates);
    if (!rows.length) return res.status(404).json({ error: "Deadline not found" });
    res.json({ deadline: rows[0] });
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

    await dbDelete("legal_deadlines", { id: req.params.id, office_id: officeId });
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

    const rows = await dbSelect(
      "SELECT * FROM task_automation_rules WHERE office_id=$1 ORDER BY created_at DESC",
      [officeId]
    );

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

    const created = await dbInsert("task_automation_rules", {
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

    const rows = await dbUpdate("task_automation_rules", { id: req.params.id, office_id: officeId }, updates);
    if (!rows.length) return res.status(404).json({ error: "Rule not found" });
    res.json({ rule: rows[0] });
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

    await dbDelete("task_automation_rules", { id: req.params.id, office_id: officeId });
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
      const caseRow = await dbSelectOne(
        "SELECT id FROM cases WHERE id=$1 AND office_id=$2 LIMIT 1",
        [case_id, officeId]
      );
      if (!caseRow) return res.status(400).json({ error: "Case not found in your office" });
    }
    if (assigned_to) {
      const member = await dbSelectOne(
        "SELECT user_id FROM profiles WHERE user_id=$1 AND office_id=$2 LIMIT 1",
        [assigned_to, officeId]
      );
      if (!member) return res.status(400).json({ error: "Assignee not found in your office" });
    }

    const created = await dbInsert("tasks", {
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
        ? await dbSelectOne("SELECT title FROM cases WHERE id=$1 LIMIT 1", [case_id])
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

    const rows = await dbUpdate("tasks", { id, office_id: officeId }, updates);
    if (!rows.length) return res.status(404).json({ error: "Task not found" });

    res.json({ task: rows[0] });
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

    await dbDelete("tasks", { id: req.params.id, office_id: officeId });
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

    const taskRow = await dbSelectOne(
      "SELECT id FROM tasks WHERE id=$1 AND office_id=$2 LIMIT 1",
      [req.params.id, officeId]
    );
    if (!taskRow) return res.status(404).json({ error: "Task not found" });

    const rows = await dbSelect(
      "SELECT * FROM task_comments WHERE task_id=$1 ORDER BY created_at ASC",
      [req.params.id]
    );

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

    const taskRow = await dbSelectOne(
      "SELECT id FROM tasks WHERE id=$1 AND office_id=$2 LIMIT 1",
      [req.params.id, officeId]
    );
    if (!taskRow) return res.status(404).json({ error: "Task not found" });

    const created = await dbInsert("task_comments", {
      task_id: req.params.id,
      user_id: user.id,
      content,
      office_id: officeId,
    });

    res.json({ comment: created });
  } catch (err: any) {
    console.error("[tasks/comments] POST error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

export default router;
