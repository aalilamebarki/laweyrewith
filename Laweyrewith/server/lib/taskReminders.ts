import { dbSelect, dbUpdate } from "./neonDb.js";
import { dispatchNotification } from "./notificationDispatcher.js";

function getTodayStr(): string {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Casablanca",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(now);
}

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d + days);
  const yy = String(dt.getFullYear());
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export async function runTaskReminders(): Promise<{ overdue: number; reminders: number }> {
  const today = getTodayStr();
  const tomorrow = addDays(today, 1);
  let overdue = 0;
  let reminders = 0;

  try {
    const overdueTasks = await dbSelect(
      "SELECT * FROM tasks WHERE status IN ('new','in_progress') AND due_date <= $1",
      [today]
    );

    for (const task of overdueTasks) {
      if (task.status !== "overdue") {
        await dbUpdate("tasks", { id: task.id }, {
          status: "overdue",
          updated_at: new Date().toISOString(),
        });
        overdue++;

        if (task.assigned_to) {
          await dispatchNotification({
            userId: task.assigned_to,
            caseId: task.case_id || task.id,
            message: `مهمة متأخرة: "${task.title}" — انتهى الموعد النهائي`,
            type: "case_status_update",
            pushTitle: "⚠️ Tâche en retard",
            pushUrl: `/dashboard/tasks`,
            pushTag: `task-overdue-${task.id}`,
          });
        }

        if (task.created_by && task.created_by !== task.assigned_to) {
          await dispatchNotification({
            userId: task.created_by,
            caseId: task.case_id || task.id,
            message: `المهمة "${task.title}" المسندة لم تُنجز في الموعد`,
            type: "case_status_update",
            pushTitle: "⚠️ Tâche en retard",
            pushUrl: `/dashboard/tasks`,
            pushTag: `task-overdue-creator-${task.id}`,
          });
        }
      }
    }

    const dueTomorrowTasks = await dbSelect(
      "SELECT * FROM tasks WHERE status IN ('new','in_progress') AND due_date = $1",
      [tomorrow]
    );

    for (const task of dueTomorrowTasks) {
      if (task.assigned_to) {
        await dispatchNotification({
          userId: task.assigned_to,
          caseId: task.case_id || task.id,
          message: `تذكير: المهمة "${task.title}" تنتهي غداً`,
          type: "case_status_update",
          pushTitle: "⏰ مهمة تنتهي غداً",
          pushUrl: `/dashboard/tasks`,
          pushTag: `task-due-tomorrow-${task.id}`,
        });
        reminders++;
      }
    }
  } catch (err) {
    console.error("[task-reminders] Error:", (err as Error).message);
  }

  try {
    const activeDeadlines = await dbSelect(
      `SELECT ld.*, c.title AS case_title
       FROM legal_deadlines ld
       LEFT JOIN cases c ON c.id = ld.case_id
       WHERE ld.status = 'active'`
    );

    for (const dl of activeDeadlines) {
      const caseTitle = dl.case_title || "";
      const daysLeft = Math.ceil(
        (new Date(dl.deadline_date).getTime() - new Date(today).getTime()) / (1000 * 60 * 60 * 24)
      );

      if (daysLeft < 0) {
        await dbUpdate("legal_deadlines", { id: dl.id }, {
          status: "expired",
          updated_at: new Date().toISOString(),
        });

        await dispatchNotification({
          userId: dl.created_by,
          caseId: dl.case_id,
          message: `انتهى أجل "${deadlineLabel(dl.deadline_type)}" للملف "${caseTitle}"`,
          type: "case_status_update",
          pushTitle: "🚨 أجل قانوني منتهي",
          pushUrl: `/dashboard/legal-deadlines`,
          pushTag: `deadline-expired-${dl.id}`,
        });
      } else if (daysLeft <= 3 && daysLeft >= 0) {
        await dispatchNotification({
          userId: dl.created_by,
          caseId: dl.case_id,
          message: `تحذير: أجل "${deadlineLabel(dl.deadline_type)}" للملف "${caseTitle}" ينتهي بعد ${daysLeft} يوم`,
          type: "case_status_update",
          pushTitle: "⚠️ أجل قانوني وشيك",
          pushUrl: `/dashboard/legal-deadlines`,
          pushTag: `deadline-warning-${dl.id}-${today}`,
        });
        reminders++;
      }
    }
  } catch (err) {
    console.error("[task-reminders] Deadline check error:", (err as Error).message);
  }

  return { overdue, reminders };
}

function deadlineLabel(type: string): string {
  const labels: Record<string, string> = {
    appeal: "الاستئناف",
    cassation: "النقض",
    opposition: "التعرض",
    retrial: "إعادة المحاكمة",
    third_party_opposition: "تعرض الغير الخارج عن الخصومة",
    notice: "الإنذار",
    conciliation: "الصلح",
  };
  return labels[type] || type;
}
