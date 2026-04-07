import { Router } from "express";
import { generateAIResponse } from "../lib/embeddingService.js";
import { getApiKey } from "../lib/aiProvider.js";

const router = Router();

router.post("/", async (req, res) => {
  const { name } = req.body as { name?: string };
  if (!name?.trim()) return res.status(400).json({ error: "name required" });

  if (!getApiKey()) {
    return res.status(503).json({ error: "خدمة الترجمة غير متاحة حالياً. يرجى إعداد مفتاح API من لوحة التحكم ← إعدادات AI.", code: "AI_UNAVAILABLE" });
  }

  try {
    const system = `أنت مساعد للترجمة والتدويل. مهمتك فقط ترجمة أسماء الأشخاص المغاربة من العربية إلى الفرنسية.
قواعد:
- أعطِ الاسم بحروف لاتينية فرنسية فقط (تهجئة مغربية رسمية حسب ما يظهر في البطاقة الوطنية المغربية).
- لا تضف أي شرح أو نقطة أو علامة ترقيم — فقط الاسم.
- إذا كان الاسم مركباً (عدة كلمات) أعطِه كاملاً.
- أمثلة: حكيمة → Hakima، يوسف → Youssef، الحسين → El Houcine، عبد الله → Abdellah`;

    const raw = await generateAIResponse(system, name.trim(), "");
    const result = raw.split("\n")[0].trim().replace(/[.\u060c،,;]/g, "").trim();
    return res.json({ nameFr: result });
  } catch (err: any) {
    console.error("[translate-name]", err);
    if (err?.message?.includes("not configured") || err?.message?.includes("AI_API_KEY")) {
      return res.status(503).json({ error: "خدمة الترجمة غير متاحة حالياً. يرجى إعداد مفتاح API من لوحة التحكم ← إعدادات AI.", code: "AI_UNAVAILABLE" });
    }
    return res.status(500).json({ error: "translation failed" });
  }
});

export default router;
