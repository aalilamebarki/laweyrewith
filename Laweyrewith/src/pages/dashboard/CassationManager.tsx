import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Scale, Play, Square, RefreshCw, Search, FileText,
  Download, AlertCircle, CheckCircle, Clock, Database,
  BarChart3, Loader2, Wifi, WifiOff, Eye
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getAuthToken } from '@/lib/authClient';
import { useLanguage } from '@/context/LanguageContext';

interface Stats {
  total: number;
  ocrCount: number;
  chamberStats: Array<{ chamber: string; count: number }>;
  yearStats: Array<{ year: number | null; count: number }>;
  recentJobs: any[];
  isRunning: boolean;
  currentProgress: any;
}

interface Ruling {
  id: string;
  ruling_number: string | null;
  file_number: string | null;
  ruling_date: string | null;
  chamber: string | null;
  subject: string | null;
  year: number | null;
  is_ocr: boolean;
  source_url: string | null;
  pdf_url: string | null;
  created_at: string;
}

const CHAMBER_COLORS: Record<string, string> = {
  civil: "bg-blue-100 text-blue-800",
  criminal: "bg-red-100 text-red-800",
  commercial: "bg-green-100 text-green-800",
  social: "bg-purple-100 text-purple-800",
  administrative: "bg-orange-100 text-orange-800",
  family: "bg-pink-100 text-pink-800",
};

async function authHeaders(): Promise<HeadersInit> {
  const data = { session: { access_token: getAuthToken() } };
  const token = data.session?.access_token;
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export default function CassationManager() {
  const { t, lang } = useLanguage();
  const [stats, setStats] = useState<Stats | null>(null);
  const [rulings, setRulings] = useState<Ruling[]>([]);
  const [loading, setLoading] = useState(true);
  const [scraping, setScraping] = useState(false);
  const [testing, setTesting] = useState(false);
  const [search, setSearch] = useState("");
  const [chamberFilter, setChamberFilter] = useState<string>("");
  const [yearFilter, setYearFilter] = useState<string>("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [batchSize, setBatchSize] = useState(50);
  const [progress, setProgress] = useState<any>(null);
  const [selectedRuling, setSelectedRuling] = useState<any>(null);

  const CHAMBER_LABELS: Record<string, string> = {
    civil: t("مدنية", "Civile"),
    criminal: t("جنائية", "Pénale"),
    commercial: t("تجارية", "Commerciale"),
    social: t("اجتماعية", "Sociale"),
    administrative: t("إدارية", "Administrative"),
    family: t("أحوال شخصية", "Statut personnel"),
    "غير محدد": t("غير محددة", "Non définie"),
  };

  const fetchStats = useCallback(async () => {
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/cassation/stats", { headers });
      const data = await res.json();
      setStats(data);
      if (data.isRunning) {
        setScraping(true);
        setProgress(data.currentProgress);
      }
    } catch (err) {
      console.error("Failed to fetch stats:", err);
    }
  }, []);

  const fetchRulings = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "20",
      });
      if (chamberFilter) params.set("chamber", chamberFilter);
      if (yearFilter) params.set("year", yearFilter);
      if (search) params.set("search", search);

      const headers = await authHeaders();
      const res = await fetch(`/api/cassation/rulings?${params}`, { headers });
      const data = await res.json();
      setRulings(data.rulings || []);
      setTotalPages(data.pagination?.totalPages || 1);
    } catch (err) {
      console.error("Failed to fetch rulings:", err);
    } finally {
      setLoading(false);
    }
  }, [page, chamberFilter, yearFilter, search]);

  useEffect(() => {
    fetchStats();
    fetchRulings();
  }, [fetchStats, fetchRulings]);

  useEffect(() => {
    if (!scraping) return;
    const interval = setInterval(async () => {
      try {
        const headers = await authHeaders();
        const res = await fetch("/api/cassation/progress", { headers });
        const data = await res.json();
        if (data.isRunning) {
          setProgress(data.progress);
        } else {
          setScraping(false);
          setProgress(null);
          fetchStats();
          fetchRulings();
        }
      } catch {}
    }, 3000);
    return () => clearInterval(interval);
  }, [scraping, fetchStats, fetchRulings]);

  const handleTestConnection = async () => {
    setTesting(true);
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/cassation/test-connection", { method: "POST", headers });
      const data = await res.json();
      if (data.success) {
        toast.success(t(
          `اتصال ناجح — ${data.title} — ${data.linksFound} رابط مكتشف`,
          `Connexion réussie — ${data.title} — ${data.linksFound} lien(s) découvert(s)`
        ));
      } else {
        toast.error(t(`فشل الاتصال: ${data.error}`, `Échec de connexion : ${data.error}`));
      }
    } catch (err: any) {
      toast.error(t("خطأ في الاتصال", "Erreur de connexion"));
    } finally {
      setTesting(false);
    }
  };

  const handleStartScraping = async () => {
    try {
      const body: any = { batchSize };
      if (chamberFilter) body.chamber = chamberFilter;
      if (yearFilter) body.year = parseInt(yearFilter);

      const headers = await authHeaders();
      const res = await fetch("/api/cassation/start", {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.ok) {
        setScraping(true);
        toast.success(t("بدأت عملية الجمع", "Collecte démarrée"));
      } else {
        toast.error(data.error || t("فشل بدء عملية الجمع", "Échec du démarrage de la collecte"));
      }
    } catch (err: any) {
      toast.error(t("خطأ أثناء بدء الجمع", "Erreur lors du démarrage de la collecte"));
    }
  };

  const handleStopScraping = async () => {
    try {
      const headers = await authHeaders();
      await fetch("/api/cassation/stop", { method: "POST", headers });
      toast.info(t("جاري إيقاف الجمع...", "Arrêt de la collecte en cours..."));
    } catch {
      toast.error(t("خطأ أثناء الإيقاف", "Erreur lors de l'arrêt"));
    }
  };

  const handleRetryJob = async (jobId: string) => {
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/cassation/retry/${jobId}`, {
        method: "POST",
        headers,
      });
      const data = await res.json();
      if (res.ok) {
        setScraping(true);
        toast.success(t(
          `بدأت محاولة جديدة — ${data.failedCount} قرار(ات)`,
          `Nouvelle tentative démarrée — ${data.failedCount} arrêt(s)`
        ));
        fetchStats();
      } else {
        toast.error(data.error || data.message || t("فشل المحاولة الجديدة", "Échec de la nouvelle tentative"));
      }
    } catch {
      toast.error(t("خطأ أثناء المحاولة الجديدة", "Erreur lors de la nouvelle tentative"));
    }
  };

  const handleResumeJob = async (jobId: string) => {
    try {
      const body: Record<string, unknown> = { batchSize, resumeFromJobId: jobId };
      if (chamberFilter) body.chamber = chamberFilter;
      if (yearFilter) body.year = parseInt(yearFilter);

      const headers = await authHeaders();
      const res = await fetch("/api/cassation/start", {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (res.ok) {
        setScraping(true);
        toast.success(t("استئناف الجمع", "Reprise de la collecte"));
      } else {
        toast.error(data.error || t("فشل الاستئناف", "Échec de la reprise"));
      }
    } catch {
      toast.error(t("خطأ أثناء الاستئناف", "Erreur lors de la reprise"));
    }
  };

  const handleViewRuling = async (id: string) => {
    try {
      const headers = await authHeaders();
      const res = await fetch(`/api/cassation/rulings/${id}`, { headers });
      const data = await res.json();
      setSelectedRuling(data);
    } catch {
      toast.error(t("خطأ أثناء تحميل القرار", "Erreur lors du chargement de l'arrêt"));
    }
  };

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Scale className="h-7 w-7 text-amber-600" />
            {t("قرارات محكمة النقض", "Arrêts de la Cour de cassation")}
          </h1>
          <p className="text-muted-foreground mt-1">
            {t("جمع وإدارة قرارات محكمة النقض من juriscassation.cspj.ma", "Collecte et gestion des arrêts de la Cour de cassation depuis juriscassation.cspj.ma")}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={handleTestConnection} disabled={testing}>
            {testing ? <Loader2 className="h-4 w-4 animate-spin me-2" /> : <Wifi className="h-4 w-4 me-2" />}
            {t("اختبار الاتصال", "Tester la connexion")}
          </Button>
          <Button variant="outline" onClick={() => { fetchStats(); fetchRulings(); }}>
            <RefreshCw className="h-4 w-4 me-2" />
            {t("تحديث", "Actualiser")}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{t("إجمالي القرارات", "Total des arrêts")}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-blue-600">{stats?.total ?? 0}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{t("قرارات OCR", "Arrêts OCR")}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-amber-600">{stats?.ocrCount ?? 0}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{t("الغرف المغطاة", "Chambres couvertes")}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-green-600">
              {stats?.chamberStats?.length ?? 0}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>{t("حالة الجمع", "État de la collecte")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Badge variant={scraping ? "default" : "secondary"} className="text-sm">
              {scraping ? (
                <><Loader2 className="h-3 w-3 animate-spin me-1" /> {t("قيد التنفيذ", "En cours")}</>
              ) : (
                <><CheckCircle className="h-3 w-3 me-1" /> {t("متوقف", "Arrêté")}</>
              )}
            </Badge>
          </CardContent>
        </Card>
      </div>

      {scraping && progress && (
        <Card className="border-blue-200 bg-blue-50/50">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center gap-2">
              <Loader2 className="h-5 w-5 animate-spin text-blue-600" />
              {t("جاري الجمع...", "Collecte en cours...")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex justify-between text-sm">
              <span>{progress.scraped} {t("تم جمعها من", "collecté(s) sur")} {progress.totalFound}</span>
              <span>{t("فشل", "Échecs")} : {progress.failed} | OCR : {progress.ocrCount}</span>
            </div>
            <Progress
              value={progress.totalFound > 0 ? (progress.scraped / progress.totalFound) * 100 : 0}
              className="h-2"
            />
            <Button variant="destructive" size="sm" onClick={handleStopScraping}>
              <Square className="h-4 w-4 me-2" />
              {t("إيقاف الجمع", "Arrêter la collecte")}
            </Button>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="rulings" className="space-y-4">
        <TabsList>
          <TabsTrigger value="rulings">
            <FileText className="h-4 w-4 me-2" />
            {t("القرارات", "Arrêts")}
          </TabsTrigger>
          <TabsTrigger value="scrape">
            <Download className="h-4 w-4 me-2" />
            {t("الجمع", "Collecte")}
          </TabsTrigger>
          <TabsTrigger value="stats">
            <BarChart3 className="h-4 w-4 me-2" />
            {t("الإحصائيات", "Statistiques")}
          </TabsTrigger>
          <TabsTrigger value="jobs">
            <Clock className="h-4 w-4 me-2" />
            {t("سجل العمليات", "Historique des opérations")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="rulings" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{t("البحث والتصفية", "Recherche et filtrage")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-3">
                <div className="flex-1 min-w-[200px]">
                  <Input
                    placeholder={t("البحث في القرارات...", "Rechercher dans les arrêts...")}
                    value={search}
                    onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                    className="w-full"
                  />
                </div>
                <Select value={chamberFilter} onValueChange={(v) => { setChamberFilter(v === "all" ? "" : v); setPage(1); }}>
                  <SelectTrigger className="w-[180px]">
                    <SelectValue placeholder={t("الغرفة", "Chambre")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{t("كل الغرف", "Toutes les chambres")}</SelectItem>
                    <SelectItem value="civil">{t("مدنية", "Civile")}</SelectItem>
                    <SelectItem value="criminal">{t("جنائية", "Pénale")}</SelectItem>
                    <SelectItem value="commercial">{t("تجارية", "Commerciale")}</SelectItem>
                    <SelectItem value="social">{t("اجتماعية", "Sociale")}</SelectItem>
                    <SelectItem value="administrative">{t("إدارية", "Administrative")}</SelectItem>
                    <SelectItem value="family">{t("أحوال شخصية", "Statut personnel")}</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  type="number"
                  placeholder={t("السنة", "Année")}
                  value={yearFilter}
                  onChange={(e) => { setYearFilter(e.target.value); setPage(1); }}
                  className="w-[120px]"
                />
                <Button variant="outline" onClick={fetchRulings}>
                  <Search className="h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>

          {loading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : rulings.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">
                <Database className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p className="text-lg">{t("لا توجد قرارات", "Aucun arrêt disponible")}</p>
                <p className="text-sm mt-2">{t("ابدأ عملية جمع لتعبئة قاعدة البيانات", "Démarrez une collecte pour alimenter la base de données")}</p>
              </CardContent>
            </Card>
          ) : (
            <>
              <div className="space-y-2">
                {rulings.map((ruling) => (
                  <Card key={ruling.id} className="hover:shadow-md transition-shadow">
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between">
                        <div className="flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            {ruling.ruling_number && (
                              <span className="font-semibold">{t("قرار رقم", "Arrêt n°")} {ruling.ruling_number}</span>
                            )}
                            {ruling.chamber && (
                              <Badge className={CHAMBER_COLORS[ruling.chamber] || "bg-gray-100 text-gray-800"}>
                                {CHAMBER_LABELS[ruling.chamber] || ruling.chamber}
                              </Badge>
                            )}
                            {ruling.is_ocr && (
                              <Badge variant="outline" className="text-xs">OCR</Badge>
                            )}
                            {ruling.year && (
                              <Badge variant="secondary">{ruling.year}</Badge>
                            )}
                          </div>
                          {ruling.subject && (
                            <p className="text-sm text-muted-foreground line-clamp-2">
                              {ruling.subject}
                            </p>
                          )}
                          <div className="flex items-center gap-4 text-xs text-muted-foreground">
                            {ruling.ruling_date && <span>{t("التاريخ", "Date")} : {ruling.ruling_date}</span>}
                            {ruling.file_number && <span>{t("الملف", "Dossier")} : {ruling.file_number}</span>}
                          </div>
                        </div>
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleViewRuling(ruling.id)}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          {ruling.pdf_url && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => window.open(ruling.pdf_url!, "_blank")}
                                >
                                  <FileText className="h-4 w-4" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>{t("فتح PDF", "Ouvrir le PDF")}</TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>

              {totalPages > 1 && (
                <div className="flex justify-center gap-2 mt-4">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    {t("السابق", "Précédent")}
                  </Button>
                  <span className="flex items-center text-sm text-muted-foreground">
                    {page} / {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    {t("التالي", "Suivant")}
                  </Button>
                </div>
              )}
            </>
          )}
        </TabsContent>

        <TabsContent value="scrape" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{t("بدء عملية جمع جديدة", "Démarrer une nouvelle collecte")}</CardTitle>
              <CardDescription>
                {t("جمع القرارات من البوابة الرسمية", "Collecter les arrêts de la Cour de cassation depuis le portail officiel")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="text-sm font-medium mb-1 block">{t("الغرفة (اختياري)", "Chambre (optionnel)")}</label>
                  <Select value={chamberFilter} onValueChange={(v) => setChamberFilter(v === "all" ? "" : v)}>
                    <SelectTrigger>
                      <SelectValue placeholder={t("كل الغرف", "Toutes les chambres")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{t("كل الغرف", "Toutes les chambres")}</SelectItem>
                      <SelectItem value="civil">{t("مدنية", "Civile")}</SelectItem>
                      <SelectItem value="criminal">{t("جنائية", "Pénale")}</SelectItem>
                      <SelectItem value="commercial">{t("تجارية", "Commerciale")}</SelectItem>
                      <SelectItem value="social">{t("اجتماعية", "Sociale")}</SelectItem>
                      <SelectItem value="administrative">{t("إدارية", "Administrative")}</SelectItem>
                      <SelectItem value="family">{t("أحوال شخصية", "Statut personnel")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-sm font-medium mb-1 block">{t("السنة (اختياري)", "Année (optionnel)")}</label>
                  <Input
                    type="number"
                    placeholder={t("مثال: 2024", "Ex : 2024")}
                    value={yearFilter}
                    onChange={(e) => setYearFilter(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-sm font-medium mb-1 block">{t("حجم الدفعة", "Taille du lot")}</label>
                  <Input
                    type="number"
                    value={batchSize}
                    onChange={(e) => setBatchSize(Math.min(100, Math.max(1, parseInt(e.target.value) || 50)))}
                    min={1}
                    max={100}
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <Button onClick={handleStartScraping} disabled={scraping}>
                  {scraping ? (
                    <><Loader2 className="h-4 w-4 animate-spin me-2" /> {t("جاري الجمع...", "Collecte en cours...")}</>
                  ) : (
                    <><Play className="h-4 w-4 me-2" /> {t("بدء الجمع", "Démarrer la collecte")}</>
                  )}
                </Button>
                {scraping && (
                  <Button variant="destructive" onClick={handleStopScraping}>
                    <Square className="h-4 w-4 me-2" /> {t("إيقاف", "Arrêter")}
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("ملاحظات مهمة", "Notes importantes")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              <p>• {t("يتم الجمع تدريجياً مع فترات توقف عشوائية بين الطلبات", "La collecte s'effectue progressivement avec des pauses aléatoires entre les requêtes")}</p>
              <p>• {t("الحد الأقصى لكل دفعة هو 100 قرار لتجنب الحظر", "Le maximum par lot est de 100 arrêts pour éviter le blocage")}</p>
              <p>• {t("يتم استخراج النصوص تلقائياً من ملفات PDF", "Les textes sont extraits automatiquement des fichiers PDF")}</p>
              <p>• {t("القرارات الممسوحة ضوئياً (صور) تُصنَّف كـ OCR", "Les arrêts numérisés (images) sont classés comme OCR")}</p>
              <p>• {t("يمكن إعادة محاولة القرارات الفاشلة لاحقاً", "Les arrêts en échec peuvent être retentés ultérieurement")}</p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="stats" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle>{t("التوزيع حسب الغرفة", "Répartition par chambre")}</CardTitle>
              </CardHeader>
              <CardContent>
                {stats?.chamberStats && stats.chamberStats.length > 0 ? (
                  <div className="space-y-3">
                    {stats.chamberStats.map((item) => (
                      <div key={item.chamber} className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Badge className={CHAMBER_COLORS[item.chamber] || "bg-gray-100 text-gray-800"}>
                            {CHAMBER_LABELS[item.chamber] || item.chamber}
                          </Badge>
                        </div>
                        <span className="font-semibold">{item.count}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-muted-foreground text-center py-4">{t("لا توجد بيانات", "Aucune donnée")}</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{t("التوزيع حسب السنة", "Répartition par année")}</CardTitle>
              </CardHeader>
              <CardContent>
                {stats?.yearStats && stats.yearStats.length > 0 ? (
                  <ScrollArea className="h-[300px]">
                    <div className="space-y-2">
                      {stats.yearStats.map((item) => (
                        <div key={item.year} className="flex items-center justify-between">
                          <span>{item.year || t("غير محددة", "Non définie")}</span>
                          <Badge variant="secondary">{item.count}</Badge>
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                ) : (
                  <p className="text-muted-foreground text-center py-4">{t("لا توجد بيانات", "Aucune donnée")}</p>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="jobs" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{t("سجل عمليات الجمع", "Historique des opérations de collecte")}</CardTitle>
            </CardHeader>
            <CardContent>
              {stats?.recentJobs && stats.recentJobs.length > 0 ? (
                <div className="space-y-3">
                  {stats.recentJobs.map((job: any) => (
                    <div key={job.id} className="border rounded-lg p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          {job.status === "completed" && <CheckCircle className="h-4 w-4 text-green-500" />}
                          {job.status === "failed" && <AlertCircle className="h-4 w-4 text-red-500" />}
                          {job.status === "running" && <Loader2 className="h-4 w-4 animate-spin text-blue-500" />}
                          {job.status === "stopped" && <Square className="h-4 w-4 text-amber-500" />}
                          <Badge variant={
                            job.status === "completed" ? "default" :
                            job.status === "failed" ? "destructive" :
                            job.status === "running" ? "default" : "secondary"
                          }>
                            {job.status === "completed" ? t("مكتمل", "Terminé") :
                             job.status === "failed" ? t("فشل", "Échoué") :
                             job.status === "running" ? t("قيد التنفيذ", "En cours") :
                             job.status === "stopped" ? t("متوقف", "Arrêté") : job.status}
                          </Badge>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {job.created_at ? new Date(job.created_at).toLocaleString(lang === 'ar' ? 'ar-MA' : 'fr-FR') : ""}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-2 text-sm">
                        <div>
                          <span className="text-muted-foreground">{t("المكتشفة", "Découverts")} : </span>
                          <span className="font-medium">{job.total_found ?? 0}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">{t("المجموعة", "Collectés")} : </span>
                          <span className="font-medium text-green-600">{job.total_scraped ?? 0}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">{t("الفاشلة", "Échecs")} : </span>
                          <span className="font-medium text-red-600">{job.total_failed ?? 0}</span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">OCR : </span>
                          <span className="font-medium text-amber-600">{job.total_ocr ?? 0}</span>
                        </div>
                      </div>
                      {job.chamber && (
                        <div className="text-xs text-muted-foreground">
                          {t("الغرفة", "Chambre")} : {CHAMBER_LABELS[job.chamber] || job.chamber}
                          {job.year ? ` | ${t("السنة", "Année")} : ${job.year}` : ""}
                        </div>
                      )}
                      {job.status !== "running" && (
                        <div className="flex gap-2 mt-2">
                          {(job.total_failed > 0 || (job.error_log && job.error_log.length > 0)) && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleRetryJob(job.id)}
                              disabled={scraping}
                            >
                              <RefreshCw className="h-3 w-3 me-1" />
                              {t("إعادة المحاولة", "Réessayer")} ({job.total_failed || job.error_log?.length || 0} {t("فاشلة", "en échec")})
                            </Button>
                          )}
                          {(job.status === "stopped" || job.status === "failed") && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleResumeJob(job.id)}
                              disabled={scraping}
                            >
                              <Play className="h-3 w-3 me-1" />
                              {t("استئناف من الصفحة", "Reprendre depuis la page")} {job.current_page || 1}
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground text-center py-8">{t("لا توجد عمليات سابقة", "Aucune opération précédente")}</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {selectedRuling && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setSelectedRuling(null)}>
          <Card className="w-full max-w-4xl max-h-[80vh] overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <CardHeader className="border-b">
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg">
                  {selectedRuling.ruling_number ? `${t("قرار رقم", "Arrêt n°")} ${selectedRuling.ruling_number}` : t("تفاصيل القرار", "Détails de l'arrêt")}
                </CardTitle>
                <Button variant="ghost" size="sm" onClick={() => setSelectedRuling(null)}>×</Button>
              </div>
              <div className="flex gap-2 flex-wrap mt-2">
                {selectedRuling.chamber && (
                  <Badge className={CHAMBER_COLORS[selectedRuling.chamber] || ""}>
                    {CHAMBER_LABELS[selectedRuling.chamber] || selectedRuling.chamber}
                  </Badge>
                )}
                {selectedRuling.year && <Badge variant="secondary">{selectedRuling.year}</Badge>}
                {selectedRuling.is_ocr && <Badge variant="outline">OCR</Badge>}
              </div>
            </CardHeader>
            <ScrollArea className="h-[60vh]">
              <CardContent className="p-6 space-y-4">
                <div className="grid grid-cols-2 gap-4 text-sm">
                  {selectedRuling.file_number && (
                    <div><strong>{t("رقم الملف", "N° de dossier")} :</strong> {selectedRuling.file_number}</div>
                  )}
                  {selectedRuling.ruling_date && (
                    <div><strong>{t("التاريخ", "Date")} :</strong> {selectedRuling.ruling_date}</div>
                  )}
                  {selectedRuling.legal_branch && (
                    <div><strong>{t("الفرع القانوني", "Branche juridique")} :</strong> {selectedRuling.legal_branch}</div>
                  )}
                  {selectedRuling.subject && (
                    <div className="col-span-2"><strong>{t("الموضوع", "Objet")} :</strong> {selectedRuling.subject}</div>
                  )}
                </div>
                {selectedRuling.full_text && (
                  <div>
                    <h4 className="font-semibold mb-2">{t("النص الكامل", "Texte intégral")}</h4>
                    <div className="bg-muted/50 rounded-lg p-4 text-sm whitespace-pre-wrap leading-relaxed max-h-[400px] overflow-y-auto">
                      {selectedRuling.full_text}
                    </div>
                  </div>
                )}
                {selectedRuling.pdf_url && (
                  <Button variant="outline" onClick={() => window.open(selectedRuling.pdf_url, "_blank")}>
                    <FileText className="h-4 w-4 me-2" />
                    {t("فتح ملف PDF الأصلي", "Ouvrir le PDF original")}
                  </Button>
                )}
              </CardContent>
            </ScrollArea>
          </Card>
        </div>
      )}
    </div>
  );
}
