import { Router } from "express";
import { dbSelect, dbSelectOne, dbInsert, dbUpdate, dbDelete, dbQuery } from "../lib/neonDb.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

// Public check of a receipt from its QR code (no login). Moved here from crudFinancial, which is mounted
// behind requireAuth, so the QR page always failed.
router.get("/verify-invoice/:uuid", async (req, res) => {
  try {
    const { uuid } = req.params;
    if (!uuid || !/^[0-9a-f-]{36}$/i.test(uuid)) {
      return res.status(400).json({ error: "رمز غير صالح" });
    }
    const row = await dbSelectOne(
      `SELECT i.invoice_number, i.amount, i.payment_method, i.created_at, i.status, i.pdf_path,
        CASE WHEN cl.id IS NOT NULL THEN json_build_object('full_name', cl.full_name) ELSE NULL END as clients,
        CASE WHEN lh.id IS NOT NULL THEN json_build_object('lawyer_name', lh.lawyer_name) ELSE NULL END as letterheads
       FROM invoices i
       LEFT JOIN clients cl ON cl.id = i.client_id
       LEFT JOIN letterheads lh ON lh.id = i.letterhead_id
       WHERE i.signature_uuid = $1
       LIMIT 1`,
      [uuid]
    );
    if (!row) return res.status(404).json({ error: "الوصل غير موجود" });
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/verify-invoice]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/articles", async (req, res) => {
  try {
    const { status, category, slug, limit: lim } = req.query;
    const conditions: string[] = [];
    const params: any[] = [];
    let idx = 1;

    // only published articles are public; drafts are not listed here (see the authenticated routes)
    if (status && status !== "published") {
      return res.json({ data: [] });
    }
    {
      conditions.push(`status = 'published'`);
    }
    if (category) { conditions.push(`category = $${idx++}`); params.push(category); }
    if (slug) {
      conditions.push(`slug = $${idx++}`);
      params.push(slug);
      const where = conditions.join(" AND ");
      const row = await dbSelectOne(`SELECT * FROM articles WHERE ${where}`, params);
      return res.json({ data: row ? [row] : [] });
    }

    const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
    const limitVal = lim ? Math.min(parseInt(lim as string, 10), 500) : 100;
    params.push(limitVal);

    const rows = await dbSelect(
      `SELECT * FROM articles ${where} ORDER BY published_at DESC NULLS LAST, created_at DESC LIMIT $${idx}`,
      params
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud/articles]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/articles/:id", async (req, res) => {
  try {
    const id = req.params.id;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    const row = isUuid
      ? await dbSelectOne(`SELECT * FROM articles WHERE id = $1 AND status = 'published'`, [id])
      : await dbSelectOne(`SELECT * FROM articles WHERE slug = $1 AND status = 'published'`, [id]);
    if (!row) return res.status(404).json({ error: "Not found" });
    res.json({ data: row });
  } catch (err: any) {
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/newsletter-subscribers", requireAuth, async (req, res) => {
  if (!["director", "content_writer", "admin"].includes(req.user!.role || "")) return res.status(403).json({ error: "Forbidden" });
  try {
    const rows = await dbSelect(`SELECT * FROM newsletter_subscribers ORDER BY created_at DESC LIMIT 500`);
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud/newsletter-subscribers GET]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/newsletter-subscribers", async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: "email required" });
    const row = await dbInsert("newsletter_subscribers", { email });
    res.json({ data: row });
  } catch (err: any) {
    if (err.code === '23505') {
      return res.json({ data: { email }, duplicate: true });
    }
    console.error("[crud/newsletter-subscribers POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/comments", async (req, res) => {
  try {
    const { article_id } = req.query;
    if (!article_id) return res.status(400).json({ error: "article_id required" });
    const rows = await dbSelect(
      `SELECT c.*, json_build_object('full_name', p.full_name, 'avatar_url', p.avatar_url) as profiles
       FROM comments c
       LEFT JOIN profiles p ON p.user_id = c.user_id
       WHERE c.article_id = $1
       ORDER BY c.created_at ASC`,
      [article_id]
    );
    const reactions = await dbSelect(
      `SELECT cr.* FROM comment_reactions cr
       JOIN comments co ON co.id = cr.comment_id
       WHERE co.article_id = $1`,
      [article_id]
    );
    res.json({ data: rows, reactions });
  } catch (err: any) {
    console.error("[crud/comments]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/comments", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const data = { ...req.body, user_id: userId };
    delete data.id;
    const row = await dbInsert("comments", data);
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/comments POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/comments/:id", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const data = { ...req.body };
    delete data.id;
    delete data.user_id;
    const rows = await dbUpdate("comments", { id: req.params.id, user_id: userId }, data);
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/comments/:id", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const count = await dbDelete("comments", { id: req.params.id, user_id: userId });
    if (count === 0) return res.status(404).json({ error: "Not found" });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/comment-reactions", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const data = { ...req.body, user_id: userId };
    delete data.id;
    const row = await dbInsert("comment_reactions", data);
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/comment-reactions POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/comment-reactions", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { comment_id } = req.query;
    if (!comment_id) return res.status(400).json({ error: "comment_id required" });
    await dbQuery(`DELETE FROM comment_reactions WHERE comment_id = $1 AND user_id = $2`, [comment_id, userId]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/notifications", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { unread_only } = req.query;
    let sql = `
      SELECT n.*, c.case_number, c.title AS case_title, c.court
      FROM notifications n
      LEFT JOIN cases c ON c.id = n.case_id
      WHERE n.user_id = $1
    `;
    if (unread_only === "true") sql += ` AND n.is_read = false`;
    sql += ` ORDER BY n.created_at DESC LIMIT 100`;
    const rows = await dbSelect(sql, [userId]);
    res.json({ data: rows });
  } catch (err: any) {
    try {
      const userId = req.user!.userId;
      const rows = await dbSelect(
        `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100`,
        [userId]
      );
      res.json({ data: rows });
    } catch {
      res.status(500).json({ error: "Internal error" });
    }
  }
});

router.put("/notifications/:id/read", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    await dbUpdate("notifications", { id: req.params.id, user_id: userId }, { is_read: true });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/notifications/:id/unread", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    await dbUpdate("notifications", { id: req.params.id, user_id: userId }, { is_read: false });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/notifications/mark-read", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { ids } = req.body;
    if (Array.isArray(ids) && ids.length > 0) {
      const placeholders = ids.map((_: any, i: number) => `$${i + 2}`).join(",");
      await dbQuery(
        `UPDATE notifications SET is_read = true WHERE user_id = $1 AND id IN (${placeholders})`,
        [userId, ...ids]
      );
    } else {
      await dbQuery(`UPDATE notifications SET is_read = true WHERE user_id = $1`, [userId]);
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/notifications/clear-read", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    await dbQuery(`DELETE FROM notifications WHERE user_id = $1 AND is_read = true`, [userId]);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/notifications/:id", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    await dbDelete("notifications", { id: req.params.id, user_id: userId });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: "Internal error" });
  }
});

async function handleSyncRealNotifications(req: any, res: any) {
  try {
    const userId = req.user!.userId;
    const officeId = req.user!.officeId || null;

    // 1. تنظيف أي إشعارات تجريبية قديمة غير حقيقية
    await dbQuery(
      `DELETE FROM notifications
       WHERE user_id = $1
         AND (message LIKE '%شركة الأطلس%' OR message LIKE '%حكم تمهيدي بإجراء خبرة حسابية%')`,
      [userId]
    );

    // 2. جلب الملفات الحقيقية للمكتب أو المستخدم
    const officeCases = officeId
      ? await dbSelect<any>(
          `SELECT id, title, case_number, court, assigned_to, office_id, mahakim_judge, mahakim_subject
           FROM cases
           WHERE (office_id = $1 OR assigned_to = $2) AND (is_archived IS NOT TRUE)
           ORDER BY updated_at DESC`,
          [officeId, userId]
        )
      : await dbSelect<any>(
          `SELECT id, title, case_number, court, assigned_to, office_id, mahakim_judge, mahakim_subject
           FROM cases
           WHERE assigned_to = $1 AND (is_archived IS NOT TRUE)
           ORDER BY updated_at DESC`,
          [userId]
        );

    const todayStr = new Date().toISOString().slice(0, 10);

    // 3. استخلاص الجلسات والآجال الإجرائية تلقائيا من إجراءات محاكم الحقيقية إن لم تكن مسجلة بعد
    for (const c of officeCases) {
      const procs = await dbSelect<any>(
        `SELECT id, action_type, action_date::text as action_date, decision, next_session_date::text as next_session_date
         FROM case_procedures
         WHERE case_id = $1
         ORDER BY action_date DESC NULLS LAST, created_at DESC`,
        [c.id]
      );

      for (const p of procs) {
        if (p.next_session_date) {
          const sDate = String(p.next_session_date).slice(0, 10);
          if (/^\d{4}-\d{2}-\d{2}$/.test(sDate)) {
            const existingSession = await dbSelectOne<any>(
              `SELECT id FROM court_sessions WHERE case_id = $1 AND session_date = $2 LIMIT 1`,
              [c.id, sDate]
            );
            if (!existingSession) {
              const isFuture = sDate >= todayStr;
              await dbInsert("court_sessions", {
                case_id: c.id,
                user_id: c.assigned_to || userId,
                ...(officeId ? { office_id: officeId } : {}),
                session_date: sDate,
                session_time: "10:00",
                court_room: "قاعة الجلسات",
                required_action: p.decision || p.action_type || "حضور الجلسة",
                status: isFuture ? "scheduled" : "completed",
                notes: `${p.action_type || "إجراء قضائي"}${p.decision ? ` — القرار: ${p.decision}` : ""}`,
              }).catch(() => {});
            }
          }
        }

        // إذا كان القرار يتضمن مهلة أو إنذار وتاريخ جلسة مقبلة، نسجله في الآجال القانونية إن لم يكن موجودا
        const formatArCaseNum = (raw?: string | null) => {
          if (!raw) return "";
          const parts = String(raw).trim().split("/");
          if (parts.length === 3 && /^\d{4}$/.test(parts[2].trim())) {
            return `${parts[2].trim()}/${parts[1].trim()}/${parts[0].trim()}`;
          }
          return String(raw).trim();
        };
        if (p.decision && (p.decision.includes("مهلة") || p.decision.includes("اندار") || p.decision.includes("إنذار")) && p.next_session_date && p.action_date) {
          const notifDate = String(p.action_date).slice(0, 10);
          const dlDate = String(p.next_session_date).slice(0, 10);
          if (/^\d{4}-\d{2}-\d{2}$/.test(notifDate) && /^\d{4}-\d{2}-\d{2}$/.test(dlDate)) {
            const existingDl = await dbSelectOne<any>(
              `SELECT id FROM legal_deadlines WHERE case_id = $1 AND deadline_date = $2 LIMIT 1`,
              [c.id, dlDate]
            );
            if (!existingDl) {
              const daysDiff = Math.max(1, Math.round((new Date(dlDate).getTime() - new Date(notifDate).getTime()) / 86400000));
              await dbInsert("legal_deadlines", {
                office_id: officeId || c.office_id,
                case_id: c.id,
                deadline_type: p.decision.includes("اندار") || p.decision.includes("إنذار") ? "notice" : "procedural",
                notification_date: notifDate,
                deadline_date: dlDate,
                days_total: daysDiff,
                status: dlDate >= todayStr ? "active" : "completed",
                notes: `${p.decision} (في الملف ${formatArCaseNum(c.case_number) || c.title})`,
                created_by: userId,
              }).catch(() => {});
            }
          }
        }
      }
    }

    const toArCaseNum = (raw?: string | null) => {
      if (!raw) return "";
      const parts = String(raw).trim().split("/");
      if (parts.length === 3 && /^\d{4}$/.test(parts[2].trim())) {
        return `${parts[2].trim()}/${parts[1].trim()}/${parts[0].trim()}`;
      }
      return String(raw).trim();
    };

    const toArDate = (isoStr?: string | null) => {
      if (!isoStr) return "";
      const parts = String(isoStr).slice(0, 10).split("-");
      if (parts.length === 3 && parts[0].length === 4) {
        return `${parts[2]}/${parts[1]}/${parts[0]}`;
      }
      return String(isoStr).slice(0, 10);
    };

    // 4. قراءة السجلات الحقيقية من قاعدة البيانات لتوليد إشعارات حقيقية غير مكررة
    const existingNotifs = await dbSelect<any>(
      `SELECT message FROM notifications WHERE user_id = $1`,
      [userId]
    );
    const existingMessages = new Set(existingNotifs.map((n: any) => String(n.message).trim()));

    const candidateNotifs: Array<{ message: string; case_id: string | null; session_id?: string | null }> = [];

    // أ) الآجال القانونية النشطة
    const activeDeadlines = officeId
      ? await dbSelect<any>(
          `SELECT ld.*, c.title as case_title, c.case_number, c.court
           FROM legal_deadlines ld
           LEFT JOIN cases c ON c.id = ld.case_id
           WHERE ld.office_id = $1 AND ld.status = 'active'
           ORDER BY ld.deadline_date ASC LIMIT 5`,
          [officeId]
        )
      : await dbSelect<any>(
          `SELECT ld.*, c.title as case_title, c.case_number, c.court
           FROM legal_deadlines ld
           LEFT JOIN cases c ON c.id = ld.case_id
           WHERE ld.created_by = $1 AND ld.status = 'active'
           ORDER BY ld.deadline_date ASC LIMIT 5`,
          [userId]
        );

    for (const dl of activeDeadlines) {
      const dDate = toArDate(dl.deadline_date);
      const cNum = toArCaseNum(dl.case_number) || dl.case_title || "";
      const courtStr = dl.court ? ` — ${dl.court}` : "";
      candidateNotifs.push({
        case_id: dl.case_id || null,
        message: `أجل إجرائي نشط: ${dl.notes || dl.deadline_type} في الملف ${cNum} ينتهي بتاريخ ${dDate}${courtStr}`,
      });
    }

    // ب) الجلسات المبرمجة القادمة
    const upcomingSessions = await dbSelect<any>(
      `SELECT cs.id, cs.case_id, cs.session_date::text as session_date, cs.session_time::text as session_time,
              cs.required_action, cs.notes, c.case_number, c.title as case_title, c.court, c.mahakim_judge
       FROM court_sessions cs
       LEFT JOIN cases c ON c.id = cs.case_id
       WHERE cs.status = 'scheduled' AND (cs.office_id = $1 OR cs.user_id = $2 OR c.assigned_to = $2)
       ORDER BY cs.session_date ASC LIMIT 5`,
      [officeId, userId]
    );

    for (const s of upcomingSessions) {
      const sDate = toArDate(s.session_date);
      const sTime = s.session_time ? String(s.session_time).slice(0, 5) : "10:00";
      const judgeStr = s.mahakim_judge ? ` (القاضي المقرر: ${s.mahakim_judge})` : "";
      candidateNotifs.push({
        case_id: s.case_id || null,
        session_id: s.id,
        message: `جلسة مقبلة: ${sDate} الساعة ${sTime} — ملف ${toArCaseNum(s.case_number) || s.case_title} بـ ${s.court || "المحكمة"}${judgeStr}`,
      });
    }

    // ج) آخر إجراءات بوابة محاكم المسجلة
    const latestProcs = await dbSelect<any>(
      `SELECT cp.case_id, cp.action_type, cp.action_date::text as action_date, cp.decision,
              cp.next_session_date::text as next_session_date, c.case_number, c.title as case_title
       FROM case_procedures cp
       JOIN cases c ON c.id = cp.case_id
       WHERE c.office_id = $1 OR c.assigned_to = $2
       ORDER BY cp.action_date DESC NULLS LAST, cp.created_at DESC LIMIT 2`,
      [officeId, userId]
    );

    for (const p of latestProcs) {
      const nextStr = p.next_session_date ? ` بجلسة ${toArDate(p.next_session_date)}` : "";
      const decStr = p.decision ? ` — القرار: ${p.decision}` : "";
      candidateNotifs.push({
        case_id: p.case_id,
        message: `مزامنة محاكم في الملف ${toArCaseNum(p.case_number) || p.case_title}: ${p.action_type}${nextStr}${decStr}`,
      });
    }

    // د) المهام النشطة غير المكتملة
    if (officeId) {
      const activeTasks = await dbSelect<any>(
        `SELECT t.title, t.case_id, c.case_number
         FROM tasks t
         LEFT JOIN cases c ON c.id = t.case_id
         WHERE t.office_id = $1 AND t.status IN ('new', 'in_progress', 'overdue')
         ORDER BY t.due_date ASC NULLS LAST LIMIT 2`,
        [officeId]
      );
      for (const t of activeTasks) {
        candidateNotifs.push({
          case_id: t.case_id || null,
          message: `مهمة مسندة: ${t.title}${t.case_number ? ` — ملف ${toArCaseNum(t.case_number)}` : ""}`,
        });
      }
    }

    // هـ) الفواتير المسودة وبيانات الأتعاب غير المحصلة
    const draftInvs = await dbSelect<any>(
      `SELECT invoice_number, amount, case_id FROM invoices
       WHERE (office_id = $1 OR user_id = $2) AND status != 'paid'
       ORDER BY created_at DESC LIMIT 1`,
      [officeId, userId]
    );
    const draftFs = await dbSelect<any>(
      `SELECT statement_number, total_amount, case_id FROM fee_statements
       WHERE (office_id = $1 OR user_id = $2) AND status != 'paid'
       ORDER BY created_at DESC LIMIT 1`,
      [officeId, userId]
    );
    if (draftInvs.length > 0 || draftFs.length > 0) {
      const invPart = draftInvs[0] ? `الفاتورة رقم ${draftInvs[0].invoice_number} (${Number(draftInvs[0].amount)} درهم)` : "";
      const fsPart = draftFs[0] ? `بيان الأتعاب رقم ${draftFs[0].statement_number} (${Number(draftFs[0].total_amount)} درهم)` : "";
      const joined = [invPart, fsPart].filter(Boolean).join(" و");
      candidateNotifs.push({
        case_id: draftInvs[0]?.case_id || draftFs[0]?.case_id || officeCases[0]?.id || null,
        message: `إشعار مالي ومحاسبي: ${joined} بانتظار التحصيل`,
      });
    }

    const inserted = [];
    for (const item of candidateNotifs) {
      const cleanMsg = item.message.replace(/[\u064B-\u065F\u0670]/g, "").trim();
      if (existingMessages.has(cleanMsg)) continue;
      existingMessages.add(cleanMsg);
      const payload: Record<string, any> = {
        user_id: userId,
        message: cleanMsg,
        is_read: false,
      };
      if (item.case_id) payload.case_id = item.case_id;
      if (item.session_id) payload.session_id = item.session_id;
      if (officeId) payload.office_id = officeId;
      try {
        const row = await dbInsert("notifications", payload);
        if (row) inserted.push(row);
      } catch {
        delete payload.office_id;
        delete payload.session_id;
        const row = await dbInsert("notifications", payload).catch(() => null);
        if (row) inserted.push(row);
      }
    }

    res.json({ success: true, count: inserted.length, data: inserted });
  } catch (err: any) {
    console.error("[notifications/sync-real]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
}

router.post("/notifications/sync-real", requireAuth, handleSyncRealNotifications);
router.post("/notifications/seed-role-demo", requireAuth, handleSyncRealNotifications);

router.get("/required-actions", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const rows = await dbSelect(
      `SELECT * FROM required_actions WHERE user_id = $1 ORDER BY label`,
      [userId]
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud/required-actions GET]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/required-actions", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const data = { ...req.body, user_id: userId };
    delete data.id;
    const row = await dbInsert("required_actions", data);
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/required-actions POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/profiles/me", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const row = await dbSelectOne(`SELECT * FROM profiles WHERE user_id = $1`, [userId]);
    res.json({ data: row });
  } catch (err: any) {
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/profiles/me", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const data = { ...req.body };
    delete data.id;
    delete data.user_id;
    const existing = await dbSelectOne(`SELECT id FROM profiles WHERE user_id = $1`, [userId]);
    if (existing) {
      const rows = await dbUpdate("profiles", { user_id: userId }, data);
      res.json({ data: rows[0] });
    } else {
      const row = await dbInsert("profiles", { ...data, user_id: userId });
      res.json({ data: row });
    }
  } catch (err: any) {
    console.error("[crud/profiles PUT]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/user-roles/me", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const row = await dbSelectOne(`SELECT * FROM user_roles WHERE user_id = $1 LIMIT 1`, [userId]);
    res.json({ data: row });
  } catch (err: any) {
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/offices/me", requireAuth, async (req, res) => {
  try {
    const officeId = req.user!.officeId;
    if (!officeId) return res.json({ data: null });
    const row = await dbSelectOne(`SELECT * FROM offices WHERE id = $1`, [officeId]);
    res.json({ data: row });
  } catch (err: any) {
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/offices/me", requireAuth, async (req, res) => {
  try {
    if (!["director", "partner", "admin"].includes(req.user!.role || "")) {
      return res.status(403).json({ error: "Forbidden" });
    }
    const officeId = req.user!.officeId;
    if (!officeId) {
      const data = { ...req.body };
      delete data.id;
      const office = await dbInsert("offices", data);
      if (office) {
        await dbUpdate("profiles", { user_id: req.user!.userId }, { office_id: (office as any).id });
      }
      return res.json({ data: office });
    }
    const data = { ...req.body };
    delete data.id;
    const rows = await dbUpdate("offices", { id: officeId }, data);
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud/offices PUT]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/dashboard-stats", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const officeId = req.user!.officeId || null;
    const today = new Date().toISOString().slice(0, 10);
    const inSevenDays = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
    const staleThreshold = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();

    const caseScope = officeId
      ? `(c.office_id = $1 OR c.assigned_to = $2)`
      : `c.assigned_to = $1`;
    const caseParams = officeId ? [officeId, userId] : [userId];

    const finScope = officeId
      ? `(office_id = $1 OR user_id = $2)`
      : `user_id = $1`;
    const finParams = officeId ? [officeId, userId] : [userId];

    const [
      activeCasesRes,
      newCasesMonthRes,
      totalCasesRes,
      closedCasesRes,
      clientsRes,
      todaySessionsRes,
      weekSessionsRes,
      upcomingSessionsCountRes,
      completedSessionsCountRes,
      totalProceduresRes,
      invoiceStatsRes,
      draftInvoicesRes,
      paidInvoicesRes,
      feeStatementsRes,
      needsAttentionRes,
      activeDeadlinesRes,
      urgentDeadlinesRes,
      monthlyInvoicesRes,
      monthlyFeeStatementsRes,
      sessionsListRes,
      deadlinesListRes,
      recentProceduresRes,
      tasksListRes,
      lastSyncedRes,
    ] = await Promise.all([
      dbQuery(`SELECT COUNT(*)::int as cnt FROM cases c WHERE ${caseScope} AND c.status = 'active' AND (c.is_archived IS NOT TRUE)`, caseParams),
      dbQuery(
        officeId
          ? `SELECT COUNT(*)::int as cnt FROM cases c WHERE (c.office_id = $1 OR c.assigned_to = $2) AND c.created_at >= $3 AND (c.is_archived IS NOT TRUE)`
          : `SELECT COUNT(*)::int as cnt FROM cases c WHERE c.assigned_to = $1 AND c.created_at >= $2 AND (c.is_archived IS NOT TRUE)`,
        officeId ? [officeId, userId, startOfMonth] : [userId, startOfMonth]
      ),
      dbQuery(`SELECT COUNT(*)::int as cnt FROM cases c WHERE ${caseScope} AND (c.is_archived IS NOT TRUE)`, caseParams),
      dbQuery(`SELECT COUNT(*)::int as cnt FROM cases c WHERE ${caseScope} AND c.status = 'closed'`, caseParams),
      dbQuery(
        officeId
          ? `SELECT COUNT(*)::int as cnt FROM clients WHERE user_id IN (SELECT user_id FROM user_roles WHERE office_id = $1 UNION SELECT $2)`
          : `SELECT COUNT(*)::int as cnt FROM clients WHERE user_id = $1`,
        officeId ? [officeId, userId] : [userId]
      ),
      dbQuery(
        officeId
          ? `SELECT COUNT(*)::int as cnt FROM court_sessions cs LEFT JOIN cases c ON c.id = cs.case_id WHERE cs.session_date = $3 AND (cs.office_id = $1 OR cs.user_id = $2 OR c.assigned_to = $2)`
          : `SELECT COUNT(*)::int as cnt FROM court_sessions cs LEFT JOIN cases c ON c.id = cs.case_id WHERE cs.session_date = $2 AND (cs.user_id = $1 OR c.assigned_to = $1)`,
        officeId ? [officeId, userId, today] : [userId, today]
      ),
      dbQuery(
        officeId
          ? `SELECT COUNT(*)::int as cnt FROM court_sessions cs LEFT JOIN cases c ON c.id = cs.case_id WHERE cs.session_date >= $3 AND cs.session_date <= $4 AND (cs.office_id = $1 OR cs.user_id = $2 OR c.assigned_to = $2)`
          : `SELECT COUNT(*)::int as cnt FROM court_sessions cs LEFT JOIN cases c ON c.id = cs.case_id WHERE cs.session_date >= $2 AND cs.session_date <= $3 AND (cs.user_id = $1 OR c.assigned_to = $1)`,
        officeId ? [officeId, userId, today, inSevenDays] : [userId, today, inSevenDays]
      ),
      dbQuery(
        officeId
          ? `SELECT COUNT(*)::int as cnt FROM court_sessions cs LEFT JOIN cases c ON c.id = cs.case_id WHERE cs.status = 'scheduled' AND (cs.office_id = $1 OR cs.user_id = $2 OR c.assigned_to = $2)`
          : `SELECT COUNT(*)::int as cnt FROM court_sessions cs LEFT JOIN cases c ON c.id = cs.case_id WHERE cs.status = 'scheduled' AND (cs.user_id = $1 OR c.assigned_to = $1)`,
        caseParams
      ),
      dbQuery(
        officeId
          ? `SELECT COUNT(*)::int as cnt FROM court_sessions cs LEFT JOIN cases c ON c.id = cs.case_id WHERE cs.status != 'scheduled' AND (cs.office_id = $1 OR cs.user_id = $2 OR c.assigned_to = $2)`
          : `SELECT COUNT(*)::int as cnt FROM court_sessions cs LEFT JOIN cases c ON c.id = cs.case_id WHERE cs.status != 'scheduled' AND (cs.user_id = $1 OR c.assigned_to = $1)`,
        caseParams
      ),
      dbQuery(`SELECT COUNT(*)::int as cnt FROM case_procedures cp JOIN cases c ON c.id = cp.case_id WHERE ${caseScope}`, caseParams),
      dbQuery(`SELECT COUNT(*)::int as cnt, COALESCE(SUM(amount), 0)::numeric as total FROM invoices WHERE ${finScope}`, finParams),
      dbQuery(`SELECT COUNT(*)::int as cnt, COALESCE(SUM(amount), 0)::numeric as total FROM invoices WHERE ${finScope} AND status != 'paid'`, finParams),
      dbQuery(`SELECT COALESCE(SUM(amount), 0)::numeric as total FROM invoices WHERE ${finScope} AND status = 'paid'`, finParams),
      dbQuery(`SELECT COUNT(*)::int as cnt, COALESCE(SUM(total_amount), 0)::numeric as total, COALESCE(SUM(CASE WHEN status = 'paid' THEN total_amount ELSE 0 END), 0)::numeric as paid_total FROM fee_statements WHERE ${finScope}`, finParams),
      dbQuery(
        officeId
          ? `SELECT COUNT(*)::int as cnt FROM cases c WHERE (c.office_id = $1 OR c.assigned_to = $2) AND c.status = 'active' AND (c.last_synced_at IS NULL OR c.last_synced_at < $3)`
          : `SELECT COUNT(*)::int as cnt FROM cases c WHERE c.assigned_to = $1 AND c.status = 'active' AND (c.last_synced_at IS NULL OR c.last_synced_at < $2)`,
        officeId ? [officeId, userId, staleThreshold] : [userId, staleThreshold]
      ),
      dbQuery(
        officeId
          ? `SELECT COUNT(*)::int as cnt FROM legal_deadlines WHERE office_id = $1 AND status = 'active'`
          : `SELECT COUNT(*)::int as cnt FROM legal_deadlines WHERE created_by = $1 AND status = 'active'`,
        [officeId || userId]
      ),
      dbQuery(
        officeId
          ? `SELECT COUNT(*)::int as cnt FROM legal_deadlines WHERE office_id = $1 AND status = 'active' AND deadline_date <= $2`
          : `SELECT COUNT(*)::int as cnt FROM legal_deadlines WHERE created_by = $1 AND status = 'active' AND deadline_date <= $2`,
        [officeId || userId, inSevenDays]
      ),
      dbQuery(
        `SELECT EXTRACT(MONTH FROM created_at)::int AS month_num,
                COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0)::numeric AS paid,
                COALESCE(SUM(amount), 0)::numeric AS invoiced
         FROM invoices
         WHERE ${finScope}
         GROUP BY month_num`,
        finParams
      ),
      dbQuery(
        `SELECT EXTRACT(MONTH FROM created_at)::int AS month_num,
                COALESCE(SUM(CASE WHEN status = 'paid' THEN total_amount ELSE 0 END), 0)::numeric AS paid,
                COALESCE(SUM(total_amount), 0)::numeric AS invoiced
         FROM fee_statements
         WHERE ${finScope}
         GROUP BY month_num`,
        finParams
      ),
      dbQuery(
        `SELECT cs.id, cs.case_id, cs.session_date::text as session_date, cs.session_time::text as session_time,
                cs.court_room, cs.required_action, cs.status, cs.notes,
                c.title as case_title, c.case_number, c.court, c.mahakim_judge, c.mahakim_subject, c.mahakim_department,
                cl.full_name as client_name
         FROM court_sessions cs
         LEFT JOIN cases c ON c.id = cs.case_id
         LEFT JOIN clients cl ON cl.id = c.client_id
         WHERE ${officeId ? `(cs.office_id = $1 OR cs.user_id = $2 OR c.assigned_to = $2)` : `(cs.user_id = $1 OR c.assigned_to = $1)`}
         ORDER BY CASE WHEN cs.status = 'scheduled' THEN 0 ELSE 1 END, cs.session_date DESC
         LIMIT 6`,
        caseParams
      ),
      dbQuery(
        `SELECT ld.id, ld.case_id, ld.deadline_type, ld.notification_date::text as notification_date,
                ld.deadline_date::text as deadline_date, ld.days_total, ld.status, ld.notes,
                c.title as case_title, c.case_number, c.court
         FROM legal_deadlines ld
         LEFT JOIN cases c ON c.id = ld.case_id
         WHERE ${officeId ? `ld.office_id = $1` : `ld.created_by = $1`}
         ORDER BY CASE WHEN ld.status = 'active' THEN 0 ELSE 1 END, ld.deadline_date ASC
         LIMIT 5`,
        [officeId || userId]
      ),
      dbQuery(
        `SELECT cp.id, cp.case_id, cp.action_type, cp.action_date::text as action_date,
                cp.decision, cp.next_session_date::text as next_session_date, cp.source, cp.created_at,
                c.case_number, c.title as case_title, c.court, c.last_synced_at
         FROM case_procedures cp
         JOIN cases c ON c.id = cp.case_id
         WHERE ${caseScope}
         ORDER BY cp.action_date DESC NULLS LAST, cp.created_at DESC
         LIMIT 5`,
        caseParams
      ),
      dbQuery(
        `SELECT t.id, t.title, t.description, t.status, t.priority, t.due_date::text as due_date,
                t.case_id, c.case_number, c.title as case_title, p.full_name as assignee_name
         FROM tasks t
         LEFT JOIN cases c ON c.id = t.case_id
         LEFT JOIN profiles p ON p.user_id = t.assigned_to
         WHERE ${officeId ? `t.office_id = $1` : `t.assigned_to = $1`}
         ORDER BY CASE WHEN t.status = 'completed' THEN 1 ELSE 0 END, t.due_date ASC NULLS LAST, t.created_at DESC
         LIMIT 6`,
        [officeId || userId]
      ),
      dbQuery(`SELECT MAX(c.last_synced_at) as last_synced_at FROM cases c WHERE ${caseScope}`, caseParams),
    ]);

    const invoiceTotal = Number(invoiceStatsRes.rows[0]?.total ?? 0);
    const paidInvoicesTotal = Number(paidInvoicesRes.rows[0]?.total ?? 0);
    const unpaidInvoicesTotal = Number(draftInvoicesRes.rows[0]?.total ?? 0);
    const feeStatementsTotal = Number(feeStatementsRes.rows[0]?.total ?? 0);
    const feeStatementsPaid = Number(feeStatementsRes.rows[0]?.paid_total ?? 0);

    const totalBilled = invoiceTotal + feeStatementsTotal;
    const totalCollected = paidInvoicesTotal + feeStatementsPaid;
    const totalOutstanding = unpaidInvoicesTotal + Math.max(0, feeStatementsTotal - feeStatementsPaid);
    const collectionRate = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 1000) / 10 : 0;

    // بناء السلسلة الشهرية الحقيقية (1..12)
    const monthMap: Record<number, { paid: number; invoiced: number }> = {};
    for (let m = 1; m <= 12; m++) {
      monthMap[m] = { paid: 0, invoiced: 0 };
    }
    for (const r of monthlyInvoicesRes.rows) {
      const m = Number(r.month_num);
      if (monthMap[m]) {
        monthMap[m].paid += Number(r.paid ?? 0);
        monthMap[m].invoiced += Number(r.invoiced ?? 0);
      }
    }
    for (const r of monthlyFeeStatementsRes.rows) {
      const m = Number(r.month_num);
      if (monthMap[m]) {
        monthMap[m].paid += Number(r.paid ?? 0);
        monthMap[m].invoiced += Number(r.invoiced ?? 0);
      }
    }
    const monthlyBilling = Array.from({ length: 12 }, (_, i) => ({
      month: i + 1,
      paid: monthMap[i + 1].paid,
      invoiced: monthMap[i + 1].invoiced,
    }));

    res.json({
      activeCases: activeCasesRes.rows[0]?.cnt ?? 0,
      newCasesThisMonth: newCasesMonthRes.rows[0]?.cnt ?? 0,
      totalCases: totalCasesRes.rows[0]?.cnt ?? 0,
      closedCases: closedCasesRes.rows[0]?.cnt ?? 0,
      clientsCount: clientsRes.rows[0]?.cnt ?? 0,
      todaySessions: todaySessionsRes.rows[0]?.cnt ?? 0,
      weekSessions: weekSessionsRes.rows[0]?.cnt ?? 0,
      upcomingSessionsCount: upcomingSessionsCountRes.rows[0]?.cnt ?? 0,
      completedSessionsCount: completedSessionsCountRes.rows[0]?.cnt ?? 0,
      totalProcedures: totalProceduresRes.rows[0]?.cnt ?? 0,
      activeDeadlines: activeDeadlinesRes.rows[0]?.cnt ?? 0,
      urgentDeadlinesCount: urgentDeadlinesRes.rows[0]?.cnt ?? 0,
      invoiceCount: invoiceStatsRes.rows[0]?.cnt ?? 0,
      invoiceTotal,
      draftInvoices: draftInvoicesRes.rows[0]?.cnt ?? 0,
      paidTotal: totalCollected,
      unpaidInvoicesTotal,
      feeStatementsCount: feeStatementsRes.rows[0]?.cnt ?? 0,
      feeStatementsTotal,
      totalBilled,
      totalOutstanding,
      collectionRate,
      needsAttention: needsAttentionRes.rows[0]?.cnt ?? 0,
      monthlyBilling,
      sessions: sessionsListRes.rows,
      deadlines: deadlinesListRes.rows,
      recentProcedures: recentProceduresRes.rows,
      tasks: tasksListRes.rows,
      lastSyncedAt: lastSyncedRes.rows[0]?.last_synced_at ?? null,
    });
  } catch (err: any) {
    console.error("[crud/dashboard-stats]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/mahakim-sync-jobs", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { case_id, status, gte } = req.query;
    const conditions: string[] = [`user_id = $1`];
    const params: any[] = [userId];
    let idx = 2;
    if (case_id) { conditions.push(`case_id = $${idx++}`); params.push(case_id); }
    if (status) { conditions.push(`status = $${idx++}`); params.push(status); }
    if (gte) { conditions.push(`created_at >= $${idx++}`); params.push(gte); }
    const where = conditions.join(" AND ");
    const rows = await dbSelect(
      `SELECT * FROM mahakim_sync_jobs WHERE ${where} ORDER BY created_at DESC LIMIT 500`,
      params
    );
    res.json({ data: rows });
  } catch (err: any) {
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/notification-preferences", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const row = await dbSelectOne(
      `SELECT * FROM notification_preferences WHERE user_id = $1`,
      [userId]
    );
    res.json({ data: row });
  } catch (err: any) {
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/notification-preferences", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const data = { ...req.body };
    delete data.id;
    delete data.user_id;
    const existing = await dbSelectOne(`SELECT id FROM notification_preferences WHERE user_id = $1`, [userId]);
    if (existing) {
      const rows = await dbUpdate("notification_preferences", { user_id: userId }, data);
      res.json({ data: rows[0] });
    } else {
      const row = await dbInsert("notification_preferences", { ...data, user_id: userId });
      res.json({ data: row });
    }
  } catch (err: any) {
    console.error("[crud/notification-preferences PUT]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/google-calendar-tokens", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const row = await dbSelectOne(
      `SELECT id, user_id, calendar_id, connected_at, updated_at FROM google_calendar_tokens WHERE user_id = $1`,
      [userId]
    );
    res.json({ data: row });
  } catch (err: any) {
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/google-calendar-tokens", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    await dbQuery(`DELETE FROM google_calendar_tokens WHERE user_id = $1`, [userId]);
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud/google-calendar-tokens DELETE]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/user-roles", requireAuth, async (req, res) => {
  try {
    const { office_id } = req.query;
    if (!office_id) return res.status(400).json({ error: "office_id required" });
    const userOfficeId = req.user!.officeId;
    if (office_id !== userOfficeId) return res.status(403).json({ error: "Forbidden" });
    const rows = await dbSelect(`SELECT id, user_id, role FROM user_roles WHERE office_id = $1`, [office_id]);
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud/user-roles GET]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/user-roles/:id", requireAuth, async (req, res) => {
  try {
    const officeId = req.user!.officeId;
    const callerRole = req.user!.role;
    if (!officeId) return res.status(403).json({ error: "Forbidden" });
    if (callerRole !== 'director') return res.status(403).json({ error: "Only directors can update roles" });
    const data = { ...req.body };
    delete data.id;
    delete data.user_id;
    delete data.office_id;
    const rows = await dbUpdate("user_roles", { id: req.params.id, office_id: officeId }, data);
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud/user-roles PUT]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/user-roles/:id", requireAuth, async (req, res) => {
  try {
    const officeId = req.user!.officeId;
    const callerId = req.user!.userId;
    const callerRole = req.user!.role;
    if (!officeId) return res.status(403).json({ error: "Forbidden" });
    if (callerRole !== 'director') return res.status(403).json({ error: "Only directors can remove users" });
    const target = await dbSelectOne(
      `SELECT user_id, role FROM user_roles WHERE id = $1 AND office_id = $2`,
      [req.params.id, officeId]
    );
    if (!target) return res.status(404).json({ error: "Not found" });
    if ((target as { user_id: string }).user_id === callerId) {
      return res.status(400).json({ error: "Cannot remove yourself" });
    }
    const count = await dbDelete("user_roles", { id: req.params.id, office_id: officeId });
    if (count === 0) return res.status(404).json({ error: "Not found" });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud/user-roles DELETE]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/profiles", requireAuth, async (req, res) => {
  try {
    const officeId = req.user!.officeId;
    const userId = req.user!.userId;
    const userIds = req.query.user_ids;
    if (!userIds) return res.status(400).json({ error: "user_ids required" });
    const ids = Array.isArray(userIds) ? userIds as string[] : (userIds as string).split(",");
    if (ids.length === 0) return res.json({ data: [] });

    if (officeId) {
      const teamMembers = await dbSelect(
        `SELECT user_id FROM user_roles WHERE office_id = $1`,
        [officeId]
      );
      const teamSet = new Set((teamMembers as any[]).map((m: any) => m.user_id));
      teamSet.add(userId);
      const filteredIds = ids.filter(id => teamSet.has(id));
      if (filteredIds.length === 0) return res.json({ data: [] });

      const placeholders = filteredIds.map((_: string, i: number) => `$${i + 1}`).join(",");
      const rows = await dbSelect(
        `SELECT user_id, full_name, phone, avatar_url FROM profiles WHERE user_id IN (${placeholders})`,
        filteredIds
      );
      res.json({ data: rows });
    } else {
      const rows = await dbSelect(
        `SELECT user_id, full_name, phone, avatar_url FROM profiles WHERE user_id = $1`,
        [userId]
      );
      res.json({ data: rows });
    }
  } catch (err: any) {
    console.error("[crud/profiles GET]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/legal-deadlines", requireAuth, async (req, res) => {
  try {
    const { userId, officeId } = req.user!;
    const { status, gte, lte } = req.query;
    const conditions: string[] = [];
    const params: any[] = [];
    let idx = 1;
    if (officeId) {
      conditions.push(`ld.office_id = $${idx++}`);
      params.push(officeId);
    } else {
      conditions.push(`ld.created_by = $${idx++}`);
      params.push(userId);
    }
    if (status) { conditions.push(`ld.status = $${idx++}`); params.push(status); }
    if (gte) { conditions.push(`ld.deadline_date >= $${idx++}`); params.push(gte); }
    if (lte) { conditions.push(`ld.deadline_date <= $${idx++}`); params.push(lte); }
    const where = "WHERE " + conditions.join(" AND ");
    const rows = await dbSelect(
      `SELECT ld.id, ld.case_id, ld.deadline_type, ld.notification_date::text as notification_date, ld.deadline_date::text as deadline_date, ld.days_total, ld.status, ld.notes,
        CASE WHEN c.id IS NOT NULL THEN json_build_object('title', c.title, 'case_number', c.case_number, 'court', c.court) ELSE NULL END as cases
       FROM legal_deadlines ld
       LEFT JOIN cases c ON c.id = ld.case_id
       ${where}
       ORDER BY ld.deadline_date ASC
       LIMIT 50`,
      params
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud/legal-deadlines GET]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/activity/team", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const officeId = req.user!.officeId;
    const teamFilter = officeId
      ? `SELECT user_id FROM user_roles WHERE office_id = $1`
      : null;
    const scopeParam = officeId ? [officeId] : [userId];

    const [sessions, cases, clients] = await Promise.all([
      officeId
        ? dbSelect(
            `SELECT cs.id, cs.user_id, cs.updated_at,
              json_build_object('title', ca.title, 'case_number', ca.case_number) as cases
             FROM court_sessions cs
             LEFT JOIN cases ca ON ca.id = cs.case_id
             WHERE cs.user_id IN (${teamFilter})
             ORDER BY cs.updated_at DESC LIMIT 5`,
            scopeParam
          )
        : dbSelect(
            `SELECT cs.id, cs.user_id, cs.updated_at,
              json_build_object('title', ca.title, 'case_number', ca.case_number) as cases
             FROM court_sessions cs
             LEFT JOIN cases ca ON ca.id = cs.case_id
             WHERE cs.user_id = $1
             ORDER BY cs.updated_at DESC LIMIT 5`,
            [userId]
          ),
      dbSelect(
        `SELECT c.id, c.title, c.case_number, c.updated_at,
          CASE WHEN cl.id IS NOT NULL THEN json_build_object('full_name', cl.full_name) ELSE NULL END as clients
         FROM cases c LEFT JOIN clients cl ON cl.id = c.client_id
         WHERE c.assigned_to = $1
         ORDER BY c.updated_at DESC LIMIT 5`,
        [userId]
      ),
      dbSelect(
        `SELECT id, full_name, created_at FROM clients WHERE user_id = $1 ORDER BY created_at DESC LIMIT 3`,
        [userId]
      ),
    ]);
    const sessionUserIds = [...new Set((sessions as any[]).map(s => s.user_id).filter(Boolean))];
    let profileMap: Record<string, string> = {};
    if (sessionUserIds.length > 0) {
      const placeholders = sessionUserIds.map((_: string, i: number) => `$${i + 1}`).join(",");
      const profiles = await dbSelect(
        `SELECT user_id, full_name FROM profiles WHERE user_id IN (${placeholders})`,
        sessionUserIds
      );
      for (const p of profiles as any[]) {
        profileMap[p.user_id] = p.full_name ?? 'عضو الفريق';
      }
    }
    res.json({ sessions, cases, clients, profileMap });
  } catch (err: any) {
    console.error("[crud/activity/team]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/site-settings", requireAuth, async (req, res) => {
  try {
    const row = await dbSelectOne(`SELECT * FROM site_settings LIMIT 1`);
    res.json({ data: row });
  } catch (err: any) {
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/site-settings", requireAuth, async (req, res) => {
  try {
    const userId = req.user!.userId;
    const role = await dbSelectOne(`SELECT role FROM user_roles WHERE user_id = $1`, [userId]);
    if (!role || !['admin', 'director'].includes((role as any).role)) {
      return res.status(403).json({ error: "Forbidden — admin or director role required" });
    }
    const data = { ...req.body };
    delete data.id;
    const existing = await dbSelectOne(`SELECT id FROM site_settings LIMIT 1`);
    if (existing) {
      const rows = await dbUpdate("site_settings", { id: (existing as any).id }, data);
      res.json({ data: rows[0] });
    } else {
      const row = await dbInsert("site_settings", data);
      res.json({ data: row });
    }
  } catch (err: any) {
    console.error("[crud/site-settings PUT]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/me", requireAuth, async (req, res) => {
  try {
    res.json({
      role: req.user!.role ?? null,
      office_id: req.user!.officeId ?? null,
    });
  } catch (err: any) {
    console.error("[crud/me]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

// ─── الطلبات القانونية ────────────────────────────────────────────────────────
router.get("/legal-requests", requireAuth, async (req, res) => {
  try {
    const { userId, officeId } = req.user!;
    const { status, request_type, case_id } = req.query;
    const conditions: string[] = [];
    const params: any[] = [];
    let idx = 1;
    if (officeId) {
      conditions.push(`lr.office_id = $${idx++}`); params.push(officeId);
    } else {
      conditions.push(`lr.created_by = $${idx++}`); params.push(userId);
    }
    if (status && status !== 'all') { conditions.push(`lr.status = $${idx++}`); params.push(status); }
    if (request_type && request_type !== 'all') { conditions.push(`lr.request_type = $${idx++}`); params.push(request_type); }
    if (case_id) { conditions.push(`lr.case_id = $${idx++}`); params.push(case_id); }
    const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
    const rows = await dbSelect(
      `SELECT lr.*,
        CASE WHEN c.id IS NOT NULL THEN json_build_object('title', c.title, 'case_number', c.case_number, 'court', c.court) ELSE NULL END as case_info,
        CASE WHEN cl.id IS NOT NULL THEN json_build_object('full_name', cl.full_name) ELSE NULL END as client_info
       FROM legal_requests lr
       LEFT JOIN cases c ON c.id = lr.case_id
       LEFT JOIN clients cl ON cl.id = c.client_id
       ${where}
       ORDER BY lr.created_at DESC LIMIT 200`,
      params
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud/legal-requests GET]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/legal-requests", requireAuth, async (req, res) => {
  try {
    const { userId, officeId } = req.user!;
    const { request_type, case_id, description, priority, due_date, notes, recipient, court, judgment_date, judgment_number } = req.body;
    if (!request_type) return res.status(400).json({ error: "request_type مطلوب" });
    const row = await dbInsert("legal_requests", {
      office_id: officeId || null,
      case_id: case_id || null,
      created_by: userId,
      request_type,
      description: description || null,
      status: 'pending',
      priority: priority || 'normal',
      due_date: due_date || null,
      notes: notes || null,
    });
    res.status(201).json({ data: row });
  } catch (err: any) {
    console.error("[crud/legal-requests POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/legal-requests/:id", requireAuth, async (req, res) => {
  try {
    const { officeId, userId } = req.user!;
    const allowed = ['status', 'description', 'priority', 'due_date', 'notes', 'completed_at', 'case_id', 'request_type'];
    const updates: Record<string, any> = {};
    for (const k of allowed) { if (req.body[k] !== undefined) updates[k] = req.body[k]; }
    if (updates.status === 'completed' && !updates.completed_at) updates.completed_at = new Date().toISOString();
    const filter = officeId ? { id: req.params.id, office_id: officeId } : { id: req.params.id, created_by: userId };
    const rows = await dbUpdate("legal_requests", filter, updates);
    if (!rows?.length) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud/legal-requests PUT]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/legal-requests/:id", requireAuth, async (req, res) => {
  try {
    const { officeId, userId } = req.user!;
    const filter = officeId ? { id: req.params.id, office_id: officeId } : { id: req.params.id, created_by: userId };
    await dbDelete("legal_requests", filter);
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud/legal-requests DELETE]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

export default router;
