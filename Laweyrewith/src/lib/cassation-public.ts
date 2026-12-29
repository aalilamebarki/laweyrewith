/** Types and fetchers for the public Court of Cassation pages (server: server/routes/cassationPublic.ts). */
import { apiPublicGet } from '@/lib/api';

export interface CassationListItem {
  slug: string;
  decision_number: string | null;
  docket_number: string | null;
  date: string | null;
  date_ar: string;
  chamber: string | null;
  title: string;
  excerpt: string;
}

export interface CassationStats {
  available: boolean;
  count: number;
  chambers: { key: string; name: string; count: number }[];
  years: number[];
  attribution?: string;
}

export interface CassationSearchResult {
  available: boolean;
  results: CassationListItem[];
  page: number;
  hasMore: boolean;
  attribution?: string;
}

export interface CassationDecision {
  ruling: CassationListItem & { bench: string | null; year: number | null; text: string; summary: string; citation: string };
  related: CassationListItem[];
  attribution: string;
}

export const fetchCassationStats = () => apiPublicGet<CassationStats>('/api/public/cassation/stats');

export function fetchCassationSearch(p: { q?: string; chamber?: string; year?: string; page?: number }) {
  const qs = new URLSearchParams();
  if (p.q) qs.set('q', p.q);
  if (p.chamber) qs.set('chamber', p.chamber);
  if (p.year) qs.set('year', p.year);
  if (p.page && p.page > 1) qs.set('page', String(p.page));
  return apiPublicGet<CassationSearchResult>(`/api/public/cassation/search?${qs}`);
}

export const fetchCassationDecision = (slug: string) =>
  apiPublicGet<CassationDecision>(`/api/public/cassation/decision/${encodeURIComponent(slug)}`);
