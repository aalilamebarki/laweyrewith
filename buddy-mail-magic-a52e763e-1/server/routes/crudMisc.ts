import { Router } from "express";
import { dbSelect, dbSelectOne, dbInsert, dbUpdate, dbDelete, dbQuery } from "../lib/neonDb.js";
import { requireAuth } from "../middleware/auth.js";
import { execFile } from "child_process";
import { promisify } from "util";
import fsSync from "fs";
import fs from "fs/promises";
import path from "path";
import os from "os";
import { fileURLToPath } from "url";
const execFileAsync = promisify(execFile);
const __dirnameM = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_ROOT = path.resolve(__dirnameM, "../../uploads");

const router = Router();

/* ── Migration: إضافة عمود faq إن لم يكن موجوداً ── */
(async () => {
  try {
    await dbQuery(
      `ALTER TABLE articles ADD COLUMN IF NOT EXISTS faq JSONB DEFAULT '[]'::jsonb`
    );
    console.log("[migration] articles.faq column ensured ✓");
  } catch (err: any) {
    console.warn("[migration] faq column:", err.message);
  }
})();

/* ── Migration: إنشاء جدول case_links + أعمدة تصنيف الملفات المرتبطة ── */
(async () => {
  try {
    await dbQuery(`
      CREATE TABLE IF NOT EXISTS case_links (
        id             UUID        DEFAULT gen_random_uuid() PRIMARY KEY,
        case_id        TEXT        NOT NULL,
        linked_case_id TEXT        NOT NULL,
        created_at     TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(case_id, linked_case_id)
      )
    `);
    // إضافة link_type إن لم يكن موجوداً (نوع الرابط: تنفيذ / تبليغ / استئناف / عام)
    await dbQuery(`ALTER TABLE case_links ADD COLUMN IF NOT EXISTS link_type TEXT DEFAULT 'عام'`);
    // إضافة case_category لجدول الملفات (موضوعي / تبليغي / تنفيذي / استئنافي)
    await dbQuery(`ALTER TABLE cases ADD COLUMN IF NOT EXISTS case_category TEXT DEFAULT 'موضوعي'`);
    // إضافة last_related_check لتتبع آخر فحص للملفات المرتبطة
    await dbQuery(`ALTER TABLE cases ADD COLUMN IF NOT EXISTS last_related_check TIMESTAMPTZ`);
    console.log("[migration] case_links + case_category + last_related_check ensured ✓");
  } catch (err: any) {
    console.warn("[migration] case_links:", err.message);
  }
})();

/* ── Migration: إضافة عمود internal_ref للمرجع الداخلي لكل ملف ── */
(async () => {
  try {
    await dbQuery(`ALTER TABLE cases ADD COLUMN IF NOT EXISTS internal_ref TEXT`);
    console.log("[migration] cases.internal_ref column ensured ✓");
  } catch (err: any) {
    console.warn("[migration] internal_ref column:", err.message);
  }
})();

/* ── Migration: إضافة عمود fax لجدول الترويسات ── */
(async () => {
  try {
    await dbQuery(`ALTER TABLE letterheads ADD COLUMN IF NOT EXISTS fax TEXT`);
    console.log("[migration] letterheads.fax column ensured ✓");
  } catch (err: any) {
    console.warn("[migration] letterheads.fax column:", err.message);
  }
})();

/* ── Migration: تعيين template_path للترويسات التي لا تملك ملفاً ── */
(async () => {
  try {
    const FALLBACK_FILE = "lountit_youssef_letterhead.docx";
    const UPLOADS_LH = path.resolve(__dirnameM, "../../uploads/letterhead-templates");
    const fallbackPath = path.join(UPLOADS_LH, FALLBACK_FILE);
    if (!fsSync.existsSync(fallbackPath)) return; // لا يوجد ملف احتياطي محلي

    const rows = await dbSelect<any>(`SELECT id, template_path FROM letterheads`, []);
    let fixed = 0;
    for (const lh of rows) {
      const tp = lh.template_path as string | null;
      const hasValidFile = tp
        ? fsSync.existsSync(path.join(UPLOADS_LH, path.basename(tp)))
        : false;
      if (!hasValidFile) {
        await dbQuery(`UPDATE letterheads SET template_path = $1 WHERE id = $2`, [FALLBACK_FILE, lh.id]);
        fixed++;
      }
    }
    if (fixed > 0) console.log(`[migration] letterheads.template_path repaired for ${fixed} record(s) ✓`);
  } catch (err: any) {
    console.warn("[migration] letterheads.template_path repair:", err.message);
  }
})();

/* ── ISR: إخطار Next.js بتحديث فوري للمقال ── */
async function revalidateBlog(slug?: string) {
  const BLOG_URL  = process.env.BLOG_URL  || "http://localhost:3002";
  const SECRET    = process.env.REVALIDATE_SECRET || "mahama-revalidate-2025";
  try {
    const res = await fetch(`${BLOG_URL}/api/revalidate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret: SECRET, slug }),
      signal: AbortSignal.timeout(5000),
    });
    const json = await res.json();
    console.log(`[ISR] revalidate${slug ? " /blog/" + slug : " /blog"} →`, json.revalidated);
  } catch (err: any) {
    console.warn("[ISR] revalidate failed (non-blocking):", err.message);
  }
}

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

/* ── POST /articles — إنشاء مقال جديد ── */
router.post("/articles", requireAuth, async (req, res) => {
  try {
    const {
      title, slug, content, excerpt, cover_image, status = "draft",
      category, tags, reading_time, seo_title, seo_description,
      schema_type = "Article", faq, published_at,
    } = req.body;

    if (!title || !slug) return res.status(400).json({ error: "title and slug are required" });

    const existing = await dbSelectOne(`SELECT id FROM articles WHERE slug = $1`, [slug]);
    if (existing) return res.status(409).json({ error: "slug already exists" });

    const now = new Date().toISOString();
    const pub  = status === "published" ? (published_at || now) : null;

    const row = await dbInsert("articles", {
      title, slug, content, excerpt, cover_image,
      status, category,
      tags: Array.isArray(tags) ? tags : [],
      reading_time: reading_time || 5,
      seo_title: seo_title || title,
      seo_description: seo_description || excerpt,
      schema_type,
      faq: faq || [],
      published_at: pub,
      created_at: now,
      updated_at: now,
    });

    if (status === "published") revalidateBlog(slug);
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/articles POST]", err.message);
    res.status(500).json({ error: err.message });
  }
});

/* ── PUT /articles/:id — تعديل مقال ── */
router.put("/articles/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await dbSelectOne(
      `SELECT * FROM articles WHERE id = $1 OR slug = $1`, [id]
    );
    if (!existing) return res.status(404).json({ error: "Not found" });

    const {
      title, slug, content, excerpt, cover_image, status,
      category, tags, reading_time, seo_title, seo_description,
      schema_type, faq, published_at,
    } = req.body;

    const wasPublished = existing.status === "published";
    const willPublish  = status === "published";

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (title         !== undefined) updates.title           = title;
    if (slug          !== undefined) updates.slug            = slug;
    if (content       !== undefined) updates.content         = content;
    if (excerpt       !== undefined) updates.excerpt         = excerpt;
    if (cover_image   !== undefined) updates.cover_image     = cover_image;
    if (status        !== undefined) updates.status          = status;
    if (category      !== undefined) updates.category        = category;
    if (tags          !== undefined) updates.tags            = Array.isArray(tags) ? tags : [];
    if (reading_time  !== undefined) updates.reading_time    = reading_time;
    if (seo_title     !== undefined) updates.seo_title       = seo_title;
    if (seo_description !== undefined) updates.seo_description = seo_description;
    if (schema_type   !== undefined) updates.schema_type     = schema_type;
    if (faq           !== undefined) updates.faq             = faq;
    if (willPublish && !wasPublished) updates.published_at   = published_at || new Date().toISOString();

    const row = await dbUpdate("articles", updates, "id = $1", [existing.id]);
    const targetSlug = (slug || existing.slug) as string;
    if (willPublish || wasPublished) revalidateBlog(targetSlug);

    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/articles PUT]", err.message);
    res.status(500).json({ error: err.message });
  }
});

/* ── DELETE /articles/:id — حذف مقال ── */
router.delete("/articles/:id", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await dbSelectOne(`SELECT slug, status FROM articles WHERE id = $1`, [id]);
    if (!existing) return res.status(404).json({ error: "Not found" });

    await dbDelete("articles", "id = $1", [id]);
    if (existing.status === "published") revalidateBlog();
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud/articles DELETE]", err.message);
    res.status(500).json({ error: err.message });
  }
});

/* ── POST /articles/:id/revalidate — تحديث فوري يدوي ── */
router.post("/articles/:id/revalidate", requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const article = await dbSelectOne(`SELECT slug FROM articles WHERE id = $1`, [id]);
    if (!article) return res.status(404).json({ error: "Not found" });
    await revalidateBlog(article.slug as string);
    res.json({ success: true, slug: article.slug });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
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
      const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const safeIds = ids.filter((id: any) => typeof id === "string" && (uuidRe.test(id) || /^\d+$/.test(id)));
      if (safeIds.length === 0) return res.json({ success: true });
      const placeholders = safeIds.map((_: any, i: number) => `$${i + 2}`).join(",");
      await dbQuery(
        `UPDATE notifications SET is_read = true WHERE user_id = $1 AND id IN (${placeholders})`,
        [userId, ...safeIds]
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
      dbQuery(`SELECT COUNT(*)::int as cnt FROM court_sessions WHERE user_id = $1 AND session_date = $2`, [userId, today]),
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
    const userId = req.user!.userId;
    const { status, gte, lte } = req.query;
    const conditions: string[] = [`ld.user_id = $1`];
    const params: any[] = [userId];
    let idx = 2;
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

// ═══════════════════════════════════════════════════════════════
// CRUD: الملفات المرتبطة (case_links)
// ═══════════════════════════════════════════════════════════════

/* GET /api/crud/case-links?case_id=:id
   يُعيد كل الملفات المرتبطة بالملف المحدد (في الاتجاهين) */
router.get("/case-links", requireAuth, async (req, res) => {
  const { case_id } = req.query as { case_id?: string };
  if (!case_id) return res.status(400).json({ error: "case_id مطلوب" });
  try {
    const result = await dbQuery(`
      SELECT
        cl.id,
        cl.case_id,
        cl.linked_case_id,
        cl.created_at,
        COALESCE(cl.link_type, 'عام')  AS link_type,
        c.title          AS linked_title,
        c.case_number    AS linked_case_number,
        c.court          AS linked_court,
        c.status         AS linked_status,
        c.mahakim_status AS linked_mahakim_status,
        c.last_synced_at AS linked_last_synced_at,
        COALESCE(c.case_category, 'موضوعي') AS linked_case_category
      FROM case_links cl
      JOIN cases c ON c.id = cl.linked_case_id
      WHERE cl.case_id = $1
      UNION ALL
      SELECT
        cl.id,
        cl.linked_case_id AS case_id,
        cl.case_id        AS linked_case_id,
        cl.created_at,
        COALESCE(cl.link_type, 'عام')  AS link_type,
        c.title           AS linked_title,
        c.case_number     AS linked_case_number,
        c.court           AS linked_court,
        c.status          AS linked_status,
        c.mahakim_status  AS linked_mahakim_status,
        c.last_synced_at  AS linked_last_synced_at,
        COALESCE(c.case_category, 'موضوعي') AS linked_case_category
      FROM case_links cl
      JOIN cases c ON c.id = cl.case_id
      WHERE cl.linked_case_id = $1
      ORDER BY created_at DESC
    `, [case_id]);
    res.json({ data: result.rows });
  } catch (err: any) {
    console.error("[case-links GET]", err.message);
    res.status(500).json({ error: err.message });
  }
});

/* POST /api/crud/case-links — ربط ملفين ببعضهما */
router.post("/case-links", requireAuth, async (req, res) => {
  const { case_id, linked_case_id } = req.body;
  if (!case_id || !linked_case_id) return res.status(400).json({ error: "case_id و linked_case_id مطلوبان" });
  if (case_id === linked_case_id) return res.status(400).json({ error: "لا يمكن ربط الملف بنفسه" });
  try {
    const existing = await dbSelect(
      "SELECT id FROM case_links WHERE (case_id=$1 AND linked_case_id=$2) OR (case_id=$2 AND linked_case_id=$1)",
      [case_id, linked_case_id]
    );
    if (existing.length > 0) return res.status(409).json({ error: "الملفان مرتبطان بالفعل" });
    const row = await dbInsert("case_links", { case_id, linked_case_id });
    res.json({ data: row });
  } catch (err: any) {
    console.error("[case-links POST]", err.message);
    res.status(500).json({ error: err.message });
  }
});

/* DELETE /api/crud/case-links/:id — فك الربط */
router.delete("/case-links/:id", requireAuth, async (req, res) => {
  const { id } = req.params;
  try {
    await dbDelete("case_links", { id });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[case-links DELETE]", err.message);
    res.status(500).json({ error: err.message });
  }
});

/* ═══════════════════════════════════════════════════════
   أرشيف وثائق الملف  (case_archive_docs)
   ═══════════════════════════════════════════════════════ */

/* ── Migration ── */
(async () => {
  try {
    await dbQuery(`
      CREATE TABLE IF NOT EXISTS case_archive_docs (
        id            UUID        DEFAULT gen_random_uuid() PRIMARY KEY,
        case_id       TEXT        NOT NULL,
        user_id       TEXT        NOT NULL,
        title         TEXT        NOT NULL,
        doc_type      TEXT        NOT NULL DEFAULT 'أخرى',
        file_path     TEXT        NOT NULL,
        original_name TEXT        NOT NULL,
        mime_type     TEXT,
        created_at    TIMESTAMPTZ DEFAULT NOW()
      )
    `);
    console.log("[migration] case_archive_docs table ensured ✓");
  } catch (err: any) {
    console.warn("[migration] case_archive_docs:", err.message);
  }
})();

/* GET /api/crud/case-archive-docs?case_id=X */
router.get("/case-archive-docs", requireAuth, async (req, res) => {
  const userId = req.user!.userId;
  const { case_id } = req.query;
  if (!case_id) return res.status(400).json({ error: "case_id required" });
  try {
    const rows = await dbSelect(
      `SELECT * FROM case_archive_docs
       WHERE case_id = $1 AND user_id = $2
       ORDER BY
         CASE doc_type WHEN 'مقال' THEN 0 WHEN 'مذكرة' THEN 1 ELSE 2 END,
         created_at ASC`,
      [case_id, userId]
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[case-archive-docs GET]", err.message);
    res.status(500).json({ error: err.message });
  }
});

/* POST /api/crud/case-archive-docs */
router.post("/case-archive-docs", requireAuth, async (req, res) => {
  const userId = req.user!.userId;
  const { case_id, title, doc_type, file_path, original_name, mime_type } = req.body;
  if (!case_id || !title || !file_path || !original_name) {
    return res.status(400).json({ error: "case_id, title, file_path, original_name required" });
  }
  try {
    const row = await dbInsert("case_archive_docs", {
      case_id, user_id: userId, title,
      doc_type: doc_type || 'أخرى',
      file_path, original_name, mime_type: mime_type || null,
    });
    res.json({ data: row });
  } catch (err: any) {
    console.error("[case-archive-docs POST]", err.message);
    res.status(500).json({ error: err.message });
  }
});

/* DELETE /api/crud/case-archive-docs/:id */
router.delete("/case-archive-docs/:id", requireAuth, async (req, res) => {
  const userId = req.user!.userId;
  const { id } = req.params;
  try {
    const doc = await dbSelectOne(
      `SELECT file_path FROM case_archive_docs WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );
    if (!doc) return res.status(404).json({ error: "Not found" });
    const absPath = path.resolve(UPLOADS_ROOT, doc.file_path);
    if (absPath.startsWith(UPLOADS_ROOT) && fsSync.existsSync(absPath)) {
      fsSync.unlinkSync(absPath);
    }
    await dbDelete("case_archive_docs", { id, user_id: userId });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[case-archive-docs DELETE]", err.message);
    res.status(500).json({ error: err.message });
  }
});

/* GET /api/crud/case-archive-docs/preview?path=bucket/filename
   — يخدم الملف مباشرة أو يحوّل Word → PDF عند الطلب */
router.get("/case-archive-docs/preview", requireAuth, async (req, res) => {
  const filePath = (req.query.path as string || "").replace(/\.\.\//g, "");
  if (!filePath) return res.status(400).json({ error: "path required" });

  const absPath = path.resolve(UPLOADS_ROOT, filePath);
  if (!absPath.startsWith(UPLOADS_ROOT) || !fsSync.existsSync(absPath)) {
    return res.status(404).json({ error: "File not found" });
  }

  const ext = path.extname(absPath).toLowerCase();
  const isWord = [".doc", ".docx"].includes(ext);

  if (!isWord) {
    return res.sendFile(absPath);
  }

  /* تحويل Word → PDF باستخدام LibreOffice */
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "arch-pdf-")).catch(() => os.tmpdir());
  try {
    await execFileAsync(
      process.env.LIBREOFFICE_BIN || "libreoffice",
      ["--headless", "--convert-to", "pdf", "--outdir", tmpDir, absPath],
      { timeout: 30_000 }
    );
    const pdfPath = path.join(tmpDir, path.basename(absPath).replace(/\.(doc|docx)$/i, ".pdf"));
    const pdfBuf = await fs.readFile(pdfPath);
    res.set({ "Content-Type": "application/pdf", "Content-Disposition": "inline" });
    res.send(pdfBuf);
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  } catch (err: any) {
    console.error("[case-archive-docs/preview]", err.message);
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    res.status(500).json({ error: "PDF conversion failed" });
  }
});

export default router;
