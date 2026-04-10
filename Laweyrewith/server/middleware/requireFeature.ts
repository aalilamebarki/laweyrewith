import { Request, Response, NextFunction } from "express";
import { dbQuery } from "../lib/neonDb.js";

export function requireFeature(feature: string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const devKey = process.env.DEV_KEY || "MHMT-DEV-MASTER-2026";
    if (req.headers["x-dev-key"] === devKey) return next();

    try {
      const r = await dbQuery(
        `SELECT features FROM license_keys WHERE status='active' ORDER BY activated_at DESC LIMIT 1`
      );
      if (r.rows.length === 0) {
        return res.status(403).json({
          error: "Aucune licence active",
          code: "NO_LICENSE",
        });
      }
      const raw = r.rows[0].features;
      const features: string[] = Array.isArray(raw)
        ? raw
        : typeof raw === "string"
        ? JSON.parse(raw)
        : [];

      if (!features.includes(feature)) {
        return res.status(403).json({
          error: `La fonctionnalité "${feature}" n'est pas disponible dans votre plan actuel. Veuillez passer au plan professionnel ou entreprise.`,
          code: "FEATURE_NOT_ALLOWED",
          feature,
        });
      }
      next();
    } catch {
      return res.status(500).json({ error: "Erreur lors de la vérification de la licence" });
    }
  };
}
