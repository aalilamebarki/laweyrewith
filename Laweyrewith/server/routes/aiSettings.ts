import { Router, Request, Response } from "express";
import { requireAuth } from "../middleware/auth.js";
import { dbSelect } from "../lib/neonDb.js";
import {
  getProviderType,
  getApiKey,
  getProviderConfig,
  getProviderDefaults,
  updateEnvVar,
  removeEnvVar,
  testApiKey,
  AIProviderType,
} from "../lib/aiProvider.js";

const router = Router();

const ADMIN_ROLES = ["director"];

async function requireDirector(req: Request, res: Response, next: Function) {
  const userId = req.user?.userId;
  if (!userId) return res.status(401).json({ error: "Unauthorized" });
  try {
    const roles = await dbSelect(
      "SELECT role FROM user_roles WHERE user_id=$1",
      [userId]
    );
    if (!roles.some((r: any) => ADMIN_ROLES.includes(r.role))) {
      return res.status(403).json({ error: "Director access required" });
    }
    next();
  } catch {
    return res.status(500).json({ error: "Permission check failed" });
  }
}

router.use(requireAuth);

router.get("/status", requireDirector, async (_req: Request, res: Response) => {
  try {
    const config = getProviderConfig();
    const hasKey = config.apiKey.length > 0;
    const maskedKey = hasKey
      ? config.apiKey.slice(0, 8) + "••••••••" + config.apiKey.slice(-4)
      : "";

    let connectionStatus: "connected" | "error" | "no_key" = "no_key";
    let errorMessage = "";

    if (hasKey) {
      const result = await testApiKey(config.provider, config.apiKey);
      connectionStatus = result.valid ? "connected" : "error";
      errorMessage = result.valid ? "" : result.message;
    } else {
      errorMessage = "مفتاح API غير مُعيَّن — يرجى إضافته لتفعيل الذكاء الاصطناعي";
    }

    const providerLabels: Record<AIProviderType, string> = {
      gemini: "Google Gemini",
      openai: "OpenAI",
    };

    res.json({
      provider: config.provider,
      providerLabel: providerLabels[config.provider],
      chatModel: config.chatModel,
      embeddingModel: config.embeddingModel,
      hasKey,
      maskedKey,
      connectionStatus,
      errorMessage,
      availableProviders: [
        { id: "gemini", label: "Google Gemini", chatModel: "gemini-2.5-pro", embeddingModel: "text-embedding-004" },
        { id: "openai", label: "OpenAI", chatModel: "gpt-4o", embeddingModel: "text-embedding-3-small" },
      ],
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/test-key", requireDirector, async (req: Request, res: Response) => {
  try {
    const { apiKey, provider } = req.body;
    if (!apiKey || typeof apiKey !== "string" || apiKey.trim().length < 10) {
      return res.status(400).json({ error: "مفتاح API غير صالح" });
    }
    const providerType: AIProviderType = provider === "openai" ? "openai" : "gemini";
    const result = await testApiKey(providerType, apiKey.trim());
    res.json(result);
  } catch (err: any) {
    res.json({ valid: false, message: `خطأ: ${err.message}` });
  }
});

router.post("/update-key", requireDirector, async (req: Request, res: Response) => {
  try {
    const { apiKey, provider } = req.body;
    if (!apiKey || typeof apiKey !== "string" || apiKey.trim().length < 10) {
      return res.status(400).json({ error: "مفتاح API غير صالح" });
    }

    const trimmedKey = apiKey.trim();
    const providerType: AIProviderType = provider === "openai" ? "openai" : "gemini";

    updateEnvVar("AI_API_KEY", trimmedKey);
    updateEnvVar("AI_PROVIDER", providerType);

    if (process.env.LOVABLE_API_KEY) {
      removeEnvVar("LOVABLE_API_KEY");
    }

    const defaults = getProviderDefaults(providerType);

    res.json({
      success: true,
      message: `تم حفظ المفتاح وتفعيل ${providerType === "gemini" ? "Google Gemini" : "OpenAI"} بنجاح — الذكاء الاصطناعي جاهز`,
      provider: providerType,
      chatModel: defaults.chatModel,
      embeddingModel: defaults.embeddingModel,
    });
  } catch (err: any) {
    res.status(500).json({ error: `فشل حفظ المفتاح: ${err.message}` });
  }
});

router.delete("/remove-key", requireDirector, async (_req: Request, res: Response) => {
  try {
    removeEnvVar("AI_API_KEY");
    removeEnvVar("AI_PROVIDER");
    removeEnvVar("LOVABLE_API_KEY");
    res.json({ success: true, message: "تم حذف المفتاح بنجاح — خدمات الذكاء الاصطناعي معطلة" });
  } catch (err: any) {
    res.status(500).json({ error: `فشل حذف المفتاح: ${err.message}` });
  }
});

export default router;
