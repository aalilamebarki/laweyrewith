import { Router } from "express";
import { generateAIResponse } from "../lib/embeddingService.js";
import { getApiKey } from "../lib/aiProvider.js";

const router = Router();

router.post("/", async (req, res) => {
  const { name } = req.body as { name?: string };
  if (!name?.trim()) return res.status(400).json({ error: "name required" });

  if (!getApiKey()) {
    return res.status(503).json({ error: "Service de traduction indisponible. Veuillez configurer la clé API depuis le panneau de contrôle → Paramètres IA.", code: "AI_UNAVAILABLE" });
  }

  try {
    const system = `Tu es un assistant de traduction et d'internationalisation. Ta tâche est uniquement de translittérer les noms de personnes marocaines de l'arabe vers le français.
Règles :
- Donne le nom en caractères latins français uniquement (orthographe marocaine officielle telle qu'elle apparaît sur la carte nationale marocaine).
- N'ajoute aucune explication, point ou ponctuation — juste le nom.
- Si le nom est composé (plusieurs mots), donne-le en entier.
- Exemples : حكيمة → Hakima, يوسف → Youssef, الحسين → El Houcine, عبد الله → Abdellah`;

    const raw = await generateAIResponse(system, name.trim(), "");
    const result = raw.split("\n")[0].trim().replace(/[.\u060c،,;]/g, "").trim();
    return res.json({ nameFr: result });
  } catch (err: any) {
    console.error("[translate-name]", err);
    if (err?.message?.includes("not configured") || err?.message?.includes("AI_API_KEY")) {
      return res.status(503).json({ error: "Service de traduction indisponible. Veuillez configurer la clé API depuis le panneau de contrôle → Paramètres IA.", code: "AI_UNAVAILABLE" });
    }
    return res.status(500).json({ error: "translation failed" });
  }
});

export default router;
