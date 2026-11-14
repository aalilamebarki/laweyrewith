import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { LoadingSpinner } from "@/components/shared";
import {
  FileText, Gavel, Search, Send, ChevronDown, X,
  Download, FileSpreadsheet, ShieldCheck, Clock, FileDown,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CaseRequestsTab } from "@/components/cases/CaseRequestsTab";
import { toast } from "@/hooks/use-toast";
import { useLanguage } from '@/context/LanguageContext';
import { displayCaseNumber } from '@/lib/formatters';

interface CaseSummary {
  id: string;
  case_number: string;
  client_name?: string;
  court?: string;
  status: string;
}

interface ApiCase {
  id: string;
  case_number: string;
  court?: string;
  status: string;
  clients?: { full_name?: string };
}

interface RequestSeal {
  id: string;
  case_number: string;
  request_type: string;
  request_label: string;
  client_name: string | null;
  opponents: string | null;
  seal_code: string;
  format: string;
  created_at: string;
}

function mapApiCase(c: ApiCase): CaseSummary {
  return {
    id: c.id,
    case_number: c.case_number ?? "",
    court: c.court,
    status: c.status,
    client_name: c.clients?.full_name,
  };
}

function formatDateBilingual(iso: string, lang: string) {
  try {
    return new Date(iso).toLocaleString(lang === 'ar' ? "ar-MA" : "fr-FR", {
      timeZone: "Africa/Casablanca",
      day: "2-digit", month: "2-digit", year: "numeric",
      hour: "2-digit", minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

const FORMAT_LABEL: Record<string, string> = {
  docx: "Word",
  pdf: "PDF",
};

export default function LegalRequests() {
  const { user } = useAuth();
  const userId = user?.id;
  const { t, lang } = useLanguage();

  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [mobilePickerOpen, setMobilePickerOpen] = useState(false);
  const [exportingXlsx, setExportingXlsx] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [search]);

  const searchParam = debouncedSearch ? `&search=${encodeURIComponent(debouncedSearch)}` : "";

  const { data: cases = [], isLoading } = useQuery<CaseSummary[]>({
    queryKey: ["cases-for-requests", userId, debouncedSearch],
    enabled: !!userId,
    queryFn: async () => {
      const res = await apiGet<{ data: ApiCase[] }>(`/api/crud/cases?status=active${searchParam}`);
      return (res.data ?? []).map(mapApiCase);
    },
    staleTime: 30_000,
  });

  const { data: seals = [], isLoading: sealsLoading } = useQuery<RequestSeal[]>({
    queryKey: ["request-seals", userId],
    enabled: !!userId,
    queryFn: async () => {
      const res = await apiGet<{ seals: RequestSeal[] }>("/api/requests/seals");
      return res.seals ?? [];
    },
    staleTime: 60_000,
  });

  const filtered = debouncedSearch
    ? cases
    : cases.filter((c) => {
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return (
          c.case_number?.toLowerCase().includes(q) ||
          c.client_name?.toLowerCase().includes(q) ||
          c.court?.toLowerCase().includes(q)
        );
      });

  const selectedCase = cases.find((c) => c.id === selectedCaseId);

  function selectCase(id: string) {
    setSelectedCaseId(id);
    setMobilePickerOpen(false);
    setSearch("");
  }

  const badgeLabels = lang === 'ar'
    ? ["التسجيل بالجدول", "تبليغ الحكم", "تنفيذ الحكم", "تقييد تحفظي", "أجل إضافي", "نسخة الحكم"]
    : ["Inscription au rôle", "Notification de jugement", "Exécution de jugement", "Inscription conservatoire", "Délai supplémentaire", "Copie de jugement"];

  async function handleExportXlsx() {
    setExportingXlsx(true);
    try {
      const token = localStorage.getItem("auth_token") || "";
      const res = await fetch("/api/requests/seals/export", {
        headers: { Authorization: token ? `Bearer ${token}` : "" },
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        throw new Error(json?.error || "Échec de l'export");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "registre-requetes.xlsx";
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: t('تم التصدير بنجاح', 'Export réussi'), description: t('تم تحميل سجل الطلبات بصيغة Excel', 'Le registre des requêtes a été téléchargé au format Excel') });
    } catch (err: any) {
      toast({ variant: "destructive", title: t('خطأ في التصدير', "Erreur d'export"), description: err.message });
    } finally {
      setExportingXlsx(false);
    }
  }

  const CaseList = ({ onSelect }: { onSelect: (id: string) => void }) => (
    <div className="space-y-0.5">
      {isLoading ? (
        <LoadingSpinner className="py-8" />
      ) : filtered.length === 0 ? (
        <p className="text-center py-8 text-xs text-muted-foreground">{t('لا يوجد ملف', 'Aucun dossier')}</p>
      ) : (
        filtered.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onSelect(c.id)}
            className={cn(
              "w-full text-start px-3 py-2.5 rounded-lg transition-all duration-150 flex items-center gap-2.5",
              selectedCaseId === c.id ? "bg-primary/10 text-primary" : "hover:bg-muted/60 text-foreground"
            )}
          >
            <Gavel className={cn("h-3.5 w-3.5 shrink-0", selectedCaseId === c.id ? "text-primary" : "text-muted-foreground")} />
            <div className="min-w-0 flex-1 flex items-center gap-2">
              <span className={cn("font-mono text-xs truncate case-number-ltr", selectedCaseId === c.id ? "font-bold" : "font-semibold")}>
                {displayCaseNumber(c.case_number, lang)}
              </span>
              {c.client_name && (
                <span className="text-[11px] text-muted-foreground truncate hidden sm:inline">— {c.client_name}</span>
              )}
            </div>
            {c.court && (
              <span className="text-[10px] text-muted-foreground/60 shrink-0 hidden md:inline">{c.court}</span>
            )}
          </button>
        ))
      )}
    </div>
  );

  return (
    <div>
      <div className="flex items-center gap-3 mb-5">
        <div className="h-9 w-9 rounded-xl bg-amber-500/10 flex items-center justify-center shrink-0">
          <Send className="h-4 w-4 text-amber-500" />
        </div>
        <div className="flex-1 min-w-0">
          <h1 className="text-lg font-bold text-foreground leading-tight">{t('الطلبات القضائية', 'Requêtes juridiques')}</h1>
          <p className="text-xs text-muted-foreground">{t('إنشاء وتحميل الطلبات القضائية بصيغة Word أو PDF', 'Créer et télécharger les requêtes judiciaires en format Word ou PDF')}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="gap-2 shrink-0 border-green-600/30 text-green-700 hover:bg-green-50 dark:hover:bg-green-950/30"
          onClick={handleExportXlsx}
          disabled={exportingXlsx || seals.length === 0}
          title={seals.length === 0 ? t('لا توجد طلبات منشأة حاليا', 'Aucune requête créée') : t('تصدير سجل الطلبات بصيغة Excel', 'Exporter le registre des requêtes au format Excel')}
        >
          {exportingXlsx ? (
            <div className="h-3.5 w-3.5 rounded-full border-2 border-green-600 border-t-transparent animate-spin" />
          ) : (
            <FileSpreadsheet className="h-3.5 w-3.5" />
          )}
          <span className="hidden sm:inline">{t('تصدير Excel', 'Exporter Excel')}</span>
          {seals.length > 0 && (
            <Badge variant="secondary" className="h-4 px-1.5 text-[9px] bg-green-100 text-green-700 dark:bg-green-900/40">
              {seals.length}
            </Badge>
          )}
        </Button>
      </div>

      <div className="lg:hidden mb-4">
        <button
          type="button"
          onClick={() => setMobilePickerOpen(!mobilePickerOpen)}
          className="w-full flex items-center gap-2.5 px-4 py-3 rounded-xl border border-border/60 bg-card text-start transition-colors hover:bg-muted/40"
        >
          <Gavel className="h-4 w-4 text-primary shrink-0" />
          <span className="flex-1 text-sm truncate">
            {selectedCase
              ? <span className="font-mono font-bold case-number-ltr">{displayCaseNumber(selectedCase.case_number, lang)}</span>
              : <span className="text-muted-foreground">{t('اختر ملفا...', 'Choisir un dossier...')}</span>}
          </span>
          <ChevronDown className={cn("h-4 w-4 text-muted-foreground shrink-0 transition-transform", mobilePickerOpen && "rotate-180")} />
        </button>

        {mobilePickerOpen && (
          <div className="mt-1 rounded-xl border border-border/60 bg-card shadow-lg overflow-hidden">
            <div className="p-2.5 border-b border-border/60 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder={t('ابحث برقم الملف أو اسم الموكل...', 'Rechercher par numéro ou client...')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="ps-8 h-8 text-sm"
                  autoFocus
                />
              </div>
              <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => setMobilePickerOpen(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="max-h-64 overflow-y-auto p-1.5">
              <CaseList onSelect={selectCase} />
            </div>
          </div>
        )}
      </div>

      <div className="flex gap-5 items-start">

        <div className="hidden lg:flex w-64 shrink-0 flex-col rounded-xl border border-border/60 bg-card overflow-hidden sticky top-4">
          <div className="p-3 border-b border-border/60 shrink-0">
            <div className="flex items-center gap-2 mb-2.5">
              <Gavel className="h-3.5 w-3.5 text-primary" />
              <span className="text-xs font-bold text-foreground">{t('اختيار الملف', 'Choisir le dossier')}</span>
              <Badge variant="secondary" className="h-4 px-1.5 text-[9px] ms-auto">{cases.length}</Badge>
            </div>
            <div className="relative">
              <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
              <Input
                placeholder={t('بحث...', 'Rechercher...')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="ps-7 h-7 text-xs"
              />
            </div>
          </div>
          <div className="max-h-[65vh] overflow-y-auto p-1.5">
            <CaseList onSelect={selectCase} />
          </div>
        </div>

        <div className="flex-1 min-w-0">
          {!selectedCaseId ? (
            <div className="space-y-5">
              <div className="rounded-xl border border-border/60 bg-card flex flex-col items-center justify-center py-10 gap-4 text-center px-6">
                <div className="h-12 w-12 rounded-2xl bg-amber-500/10 flex items-center justify-center">
                  <FileText className="h-6 w-6 text-amber-500/60" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground mb-1">
                    {cases.length === 0 && !isLoading ? t('لا يوجد ملف نشط', 'Aucun dossier actif') : t('اختر ملفا لإنشاء الطلبات', 'Choisissez un dossier pour créer les requêtes')}
                  </p>
                  <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                    {t('اختر ملفا لعرض الطلبات المتاحة وتحميلها بصيغة Word أو PDF مع البيانات المعبأة مسبقا', 'Sélectionnez un dossier pour afficher les requêtes disponibles et les télécharger en format Word ou PDF avec les données pré-remplies')}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 justify-center mt-1">
                  {badgeLabels.map((label) => (
                    <Badge key={label} variant="secondary" className="text-[10px]">{label}</Badge>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-border/60 bg-card overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-border/60">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-bold text-foreground">{t('سجل الطلبات المنشأة', 'Registre des requêtes créées')}</span>
                    {seals.length > 0 && (
                      <Badge variant="secondary" className="h-4 px-1.5 text-[9px]">{seals.length}</Badge>
                    )}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1.5 text-xs border-green-600/30 text-green-700 hover:bg-green-50 dark:hover:bg-green-950/30"
                    onClick={handleExportXlsx}
                    disabled={exportingXlsx || seals.length === 0}
                  >
                    {exportingXlsx ? (
                      <div className="h-3 w-3 rounded-full border-2 border-green-600 border-t-transparent animate-spin" />
                    ) : (
                      <FileSpreadsheet className="h-3 w-3" />
                    )}
                    {t('تصدير Excel', 'Exporter Excel')}
                  </Button>
                </div>

                {sealsLoading ? (
                  <div className="flex items-center justify-center py-10">
                    <div className="h-5 w-5 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                  </div>
                ) : seals.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-10 gap-2 text-center">
                    <FileDown className="h-8 w-8 text-muted-foreground/30" />
                    <p className="text-xs text-muted-foreground">{t('لا توجد طلبات منشأة حاليا', 'Aucune requête créée pour le moment')}</p>
                    <p className="text-[11px] text-muted-foreground/60">{t('اختر ملفا من القائمة لإنشاء أول طلب', 'Sélectionnez un dossier dans la liste pour créer votre première requête')}</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-border/60 bg-muted/30">
                          <th className="text-start px-4 py-2.5 font-semibold text-muted-foreground">{t('رقم الملف', 'N° de dossier')}</th>
                          <th className="text-start px-3 py-2.5 font-semibold text-muted-foreground">{t('نوع الطلب', 'Type de requête')}</th>
                          <th className="text-start px-3 py-2.5 font-semibold text-muted-foreground hidden sm:table-cell">{t('الموكل', 'Client')}</th>
                          <th className="text-start px-3 py-2.5 font-semibold text-muted-foreground hidden md:table-cell">{t('الصيغة', 'Format')}</th>
                          <th className="text-start px-3 py-2.5 font-semibold text-muted-foreground hidden lg:table-cell">{t('ختم الأمان', 'Sceau de sécurité')}</th>
                          <th className="text-start px-3 py-2.5 font-semibold text-muted-foreground">{t('التاريخ', 'Date')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {seals.map((seal) => (
                          <tr key={seal.id} className="border-b border-border/40 hover:bg-muted/20 transition-colors">
                            <td className="px-4 py-2.5">
                              <span className="font-mono font-bold case-number-ltr text-foreground">{displayCaseNumber(seal.case_number, lang)}</span>
                            </td>
                            <td className="px-3 py-2.5">
                              <span className="text-foreground">{seal.request_label}</span>
                            </td>
                            <td className="px-3 py-2.5 hidden sm:table-cell text-muted-foreground">
                              {seal.client_name || "—"}
                            </td>
                            <td className="px-3 py-2.5 hidden md:table-cell">
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[10px] h-5",
                                  seal.format === "pdf"
                                    ? "border-red-400/40 text-red-600"
                                    : "border-blue-400/40 text-blue-600"
                                )}
                              >
                                {FORMAT_LABEL[seal.format] ?? seal.format}
                              </Badge>
                            </td>
                            <td className="px-3 py-2.5 hidden lg:table-cell">
                              <div className="flex items-center gap-1.5">
                                <ShieldCheck className="h-3 w-3 text-green-600 shrink-0" />
                                <span className="font-mono text-[10px] text-muted-foreground truncate max-w-[120px]">
                                  {seal.seal_code}
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">
                              {formatDateBilingual(seal.created_at, lang)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div>
              <div className="mb-4 flex items-center gap-2.5 p-3 rounded-xl border border-border/60 bg-card">
                <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                  <Gavel className="h-4 w-4 text-primary" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-sm font-bold text-foreground leading-none case-number-ltr">{displayCaseNumber(selectedCase?.case_number, lang)}</p>
                  {selectedCase?.client_name && (
                    <p className="text-xs text-muted-foreground mt-0.5 truncate">{selectedCase.client_name}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {selectedCase?.court && (
                    <Badge variant="outline" className="text-[10px] hidden sm:flex">{selectedCase.court}</Badge>
                  )}
                  <Button variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground lg:hidden" onClick={() => setMobilePickerOpen(true)}>
                    {t('تغيير', 'Changer')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs text-muted-foreground"
                    onClick={() => setSelectedCaseId(null)}
                  >
                    {t('السجل', 'Registre')}
                  </Button>
                </div>
              </div>
              <CaseRequestsTab caseId={selectedCaseId} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
