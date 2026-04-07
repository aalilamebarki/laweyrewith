import { useState, useEffect } from "react";

export type LicensePlan = "starter" | "professional" | "enterprise" | null;

export interface LicenseStatus {
  active: boolean;
  plan: LicensePlan;
  holder_name?: string;
  expires_at?: string;
  days_left?: number | null;
  features: string[];
  loading: boolean;
}

const FEATURE_DEFAULTS: Record<string, string[]> = {
  starter: [
    "cases", "clients", "billing", "documents", "updates",
    "tasks", "sessions", "deadlines", "letterheads", "users",
  ],
  professional: [
    "cases", "clients", "billing", "documents", "updates",
    "tasks", "sessions", "deadlines", "letterheads", "users",
    "reports", "analytics", "ai", "articles", "newsletter",
    "seo", "audit", "cassation",
  ],
  enterprise: [
    "cases", "clients", "billing", "documents", "updates",
    "tasks", "sessions", "deadlines", "letterheads", "users",
    "reports", "analytics", "ai", "articles", "newsletter",
    "seo", "audit", "cassation",
  ],
};

let cachedStatus: LicenseStatus | null = null;
let cacheTime = 0;
const CACHE_TTL = 5 * 60 * 1000;

export function useLicense(): LicenseStatus & { hasFeature: (f: string) => boolean } {
  const [status, setStatus] = useState<LicenseStatus>(() =>
    cachedStatus ?? { active: false, plan: null, features: [], loading: true }
  );

  useEffect(() => {
    if (cachedStatus && Date.now() - cacheTime < CACHE_TTL) {
      setStatus(cachedStatus);
      return;
    }
    fetch("/api/license/status")
      .then((r) => r.json())
      .then((data) => {
        const raw: string[] = Array.isArray(data.features) ? data.features : [];
        const plan = (data.plan as LicensePlan) ?? null;
        const features =
          raw.length > 0 ? raw : plan ? (FEATURE_DEFAULTS[plan] ?? []) : [];

        const result: LicenseStatus = {
          active: !!data.active,
          plan,
          holder_name: data.holder_name,
          expires_at: data.expires_at,
          days_left: data.days_left ?? null,
          features,
          loading: false,
        };
        cachedStatus = result;
        cacheTime = Date.now();
        setStatus(result);
      })
      .catch(() => {
        const fallback: LicenseStatus = {
          active: false,
          plan: null,
          features: [],
          loading: false,
        };
        setStatus(fallback);
      });
  }, []);

  const hasFeature = (f: string) => status.features.includes(f);

  return { ...status, hasFeature };
}
