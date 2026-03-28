import { db } from "../db.js";
import {
  tasks,
  taskAutomationRules,
  cases,
  profiles,
  userRoles,
} from "../../shared/schema.js";
import { eq, and } from "drizzle-orm";
import { resolveOfficeId } from "./resolveOffice.js";
import { dispatchNotification } from "./notificationDispatcher.js";

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

async function findUserByRole(officeId: string, role: string): Promise<string | null> {
  const rows = await db
    .select({ user_id: userRoles.user_id })
    .from(userRoles)
    .where(
      and(
        eq(userRoles.office_id, officeId),
        eq(userRoles.role, role as any)
      )
    )
    .limit(1);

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

    const rules = await db
      .select()
      .from(taskAutomationRules)
      .where(
        and(
          eq(taskAutomationRules.office_id, officeId),
          eq(taskAutomationRules.trigger_event, ctx.event),
          eq(taskAutomationRules.is_active, true)
        )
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

        const [task] = await db.insert(tasks).values({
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
        }).returning();

        if (assignTo) {
          const message = `مهمة تلقائية: "${title}"${ctx.caseTitle ? ` — ملف: ${ctx.caseTitle}` : ""}`;
          await dispatchNotification({
            userId: assignTo,
            caseId: ctx.caseId,
            message,
            type: "case_status_update",
            pushTitle: "⚡ مهمة تلقائية جديدة",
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
