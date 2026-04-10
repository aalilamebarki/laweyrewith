import express from "express";
import { dbSelect, dbInsert, dbDelete, dbUpdate } from "../lib/neonDb.js";
import type { CustomRequestTemplate } from "../../shared/schema.js";

const router = express.Router();

router.get("/", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const rows = await dbSelect<CustomRequestTemplate>(
      `SELECT * FROM custom_request_templates WHERE user_id = $1 ORDER BY name ASC`,
      [userId]
    );
    res.json(rows);
  } catch (err: any) {
    console.error("[custom-templates] list error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

router.post("/", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { name, recipient_title, subject, body_text, attachments } = req.body;
    if (!name?.trim() || !recipient_title?.trim() || !subject?.trim()) {
      return res.status(400).json({ error: "Le nom, le destinataire et le sujet sont obligatoires" });
    }
    const row = await dbInsert<CustomRequestTemplate>("custom_request_templates", {
      user_id: userId,
      name: name.trim(),
      recipient_title: recipient_title.trim(),
      subject: subject.trim(),
      body_text: (body_text || "").trim(),
      attachments: JSON.stringify(attachments || []),
    });
    res.json(row);
  } catch (err: any) {
    console.error("[custom-templates] create error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

router.put("/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { id } = req.params;
    const { name, recipient_title, subject, body_text, attachments } = req.body;
    const data: Record<string, any> = { updated_at: new Date().toISOString() };
    if (name !== undefined) data.name = name.trim();
    if (recipient_title !== undefined) data.recipient_title = recipient_title.trim();
    if (subject !== undefined) data.subject = subject.trim();
    if (body_text !== undefined) data.body_text = body_text.trim();
    if (attachments !== undefined) data.attachments = JSON.stringify(attachments);
    const rows = await dbUpdate<CustomRequestTemplate>(
      "custom_request_templates",
      { id, user_id: userId },
      data
    );
    if (rows.length === 0) return res.status(404).json({ error: "Modèle non trouvé" });
    res.json(rows[0]);
  } catch (err: any) {
    console.error("[custom-templates] update error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const count = await dbDelete("custom_request_templates", { id: req.params.id, user_id: userId });
    if (count === 0) return res.status(404).json({ error: "Modèle non trouvé" });
    res.json({ ok: true });
  } catch (err: any) {
    console.error("[custom-templates] delete error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

export default router;
