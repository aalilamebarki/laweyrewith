import { Router } from "express";
import { dbSelect, dbSelectOne, dbInsert, dbUpdate, dbDelete, dbQuery } from "../lib/neonDb.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

router.get("/articles", async (req, res) => {
  try {
    const { status, category, slug, limit: lim } = req.query;
    const conditions: string[] = [];
    const params: any[] = [];
    let idx = 1;

    if (status) {
      conditions.push(`status = $${idx++}`);
      params.push(status);
    } else {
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

router.get("/newsletter-subscribers", async (req, res) => {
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
    let sql = `SELECT * FROM notifications WHERE user_id = $1`;
    if (unread_only === "true") sql += ` AND is_read = false`;
    sql += ` ORDER BY created_at DESC LIMIT 50`;
    const rows = await dbSelect(sql, [userId]);
    res.json({ data: rows });
  } catch (err: any) {
    res.status(500).json({ error: "Internal error" });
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
    const today = new Date().toISOString().slice(0, 10);

    const staleThreshold = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
    const [activeCases, totalCases, closedCases, todaySessions, totalProcedures,
           invoiceStats, draftInvoices, paidInvoices, needsAttention] = await Promise.all([
      dbQuery(`SELECT COUNT(*)::int as cnt FROM cases WHERE assigned_to = $1 AND status = 'active'`, [userId]),
      dbQuery(`SELECT COUNT(*)::int as cnt FROM cases WHERE assigned_to = $1`, [userId]),
      dbQuery(`SELECT COUNT(*)::int as cnt FROM cases WHERE assigned_to = $1 AND status = 'closed'`, [userId]),
      dbQuery(`SELECT COUNT(*)::int as cnt FROM court_sessions cs LEFT JOIN cases ca ON ca.id = cs.case_id WHERE cs.session_date = $2 AND (cs.user_id = $1 OR ca.assigned_to = $1)`, [userId, today]),
      dbQuery(`SELECT COUNT(*)::int as cnt FROM case_procedures cp JOIN cases c ON c.id = cp.case_id WHERE c.assigned_to = $1`, [userId]),
      dbQuery(`SELECT COUNT(*)::int as cnt, COALESCE(SUM(amount), 0)::numeric as total FROM invoices WHERE user_id = $1`, [userId]),
      dbQuery(`SELECT COUNT(*)::int as cnt FROM invoices WHERE user_id = $1 AND status = 'draft'`, [userId]),
      dbQuery(`SELECT COALESCE(SUM(amount), 0)::numeric as total FROM invoices WHERE user_id = $1 AND status = 'paid'`, [userId]),
      dbQuery(`SELECT COUNT(*)::int as cnt FROM cases WHERE assigned_to = $1 AND status = 'active' AND (last_synced_at IS NULL OR last_synced_at < $2)`, [userId, staleThreshold]),
    ]);

    res.json({
      activeCases: activeCases.rows[0]?.cnt ?? 0,
      totalCases: totalCases.rows[0]?.cnt ?? 0,
      closedCases: closedCases.rows[0]?.cnt ?? 0,
      todaySessions: todaySessions.rows[0]?.cnt ?? 0,
      totalProcedures: totalProcedures.rows[0]?.cnt ?? 0,
      invoiceCount: invoiceStats.rows[0]?.cnt ?? 0,
      invoiceTotal: Number(invoiceStats.rows[0]?.total ?? 0),
      draftInvoices: draftInvoices.rows[0]?.cnt ?? 0,
      paidTotal: Number(paidInvoices.rows[0]?.total ?? 0),
      needsAttention: needsAttention.rows[0]?.cnt ?? 0,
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
      `SELECT ld.id, ld.deadline_type, ld.deadline_date, ld.status, ld.notes,
        CASE WHEN c.id IS NOT NULL THEN json_build_object('title', c.title, 'case_number', c.case_number) ELSE NULL END as cases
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
