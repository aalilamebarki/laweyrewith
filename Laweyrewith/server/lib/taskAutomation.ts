import { dbSelect, dbInsert } from "./neonDb.js";
import { resolveOfficeId } from "./resolveOffice.js";
import { dispatchNotification } from "./notificationDispatcher.js";

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

async function findUserByRole(officeId: string, role: string): Promise<string | null> {
  const rows = await dbSelect(
    "SELECT user_id FROM user_roles WHERE office_id=$1 AND role=$2 LIMIT 1",
    [officeId, role]
  );
  return rows[0]?.user_id ?? null;
}

function applyTemplate(template: string, vars: Record<string, string>): string {
  let result = template;
  for (const [key, value] of Object.entries(vars)) {
    result = result.replace(new RegExp(`\\{\\{${key}\\}\\}`, "g"), value || "");
  }
  return result;
}

export type AutomationEvent = "new_session" | "mahakim_update" | "new_case" | "status_change";

interface AutomationContext {
  event: AutomationEvent;
  userId: string;
  caseId: string;
  caseTitle?: string;
  caseNumber?: string;
  court?: string;
  sessionDate?: string;
  newStatus?: string;
}

export async function runAutomation(ctx: AutomationContext): Promise<number> {
  try {
    const officeId = await resolveOfficeId(ctx.userId);
    if (!officeId) return 0;

    const rules = await dbSelect(
      "SELECT * FROM task_automation_rules WHERE office_id=$1 AND trigger_event=$2 AND is_active=true",
      [officeId, ctx.event]
    );

    if (rules.length === 0) return 0;

    const templateVars: Record<string, string> = {
      case_title: ctx.caseTitle || "",
      case_number: ctx.caseNumber || "",
      court: ctx.court || "",
      session_date: ctx.sessionDate || "",
      new_status: ctx.newStatus || "",
    };

    let created = 0;

    for (const rule of rules) {
      try {
        const title = applyTemplate(rule.task_title_template, templateVars);
        const description = rule.task_description_template
          ? applyTemplate(rule.task_description_template, templateVars)
          : null;

        let assignTo: string | null = null;
        if (rule.assign_to_role) {
          assignTo = await findUserByRole(officeId, rule.assign_to_role);
        }

        const today = new Date().toISOString().slice(0, 10);
        const dueDate = addDays(today, rule.due_days);

        const task = await dbInsert("tasks", {
          title,
          description,
          assigned_to: assignTo,
          case_id: ctx.caseId,
          due_date: dueDate,
          priority: rule.priority,
          created_by: ctx.userId,
          is_automated: true,
          automation_source: rule.name,
          office_id: officeId,
        });

        if (assignTo && task) {
          const message = `Tâche automatique : "${title}"${ctx.caseTitle ? ` — Dossier : ${ctx.caseTitle}` : ""}`;
          await dispatchNotification({
            userId: assignTo,
            caseId: ctx.caseId,
            message,
            type: "case_status_update",
            pushTitle: "⚡ Nouvelle tâche automatique",
            pushUrl: `/dashboard/tasks`,
            pushTag: `auto-task-${task.id}`,
          });
        }

        created++;
      } catch (err) {
        console.error(`[automation] Error applying rule ${rule.name}:`, (err as Error).message);
      }
    }

    return created;
  } catch (err) {
    console.error("[automation] Error:", (err as Error).message);
    return 0;
  }
}
