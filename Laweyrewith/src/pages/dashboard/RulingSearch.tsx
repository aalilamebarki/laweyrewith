import { useState, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Search, Scale, FileText, Loader2, Sparkles, Brain,
  ExternalLink, Download, BookOpen, MessageSquare, Send
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getAuthToken } from '@/lib/authClient';
import { useLanguage } from '@/context/LanguageContext';

interface SearchResult {
  ruling_id: string;
  similarity: number;
  matched_text: string;
  ruling_number: string | null;
  file_number: string | null;
  ruling_date: string | null;
  chamber: string | null;
  legal_branch: string | null;
  subject: string | null;
  ai_summary: string | null;
  year: number | null;
  pdf_url: string | null;
  source_url: string | null;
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

export default function RulingSearch() {
  const { t, lang } = useLanguage();
  const [searchQuery, setSearchQuery] = useState("");
  const [chamber, setChamber] = useState("");
  const [legalBranch, setLegalBranch] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [totalMatches, setTotalMatches] = useState(0);
  const [attribution, setAttribution] = useState<string | null>(null);
  const [consultQuery, setConsultQuery] = useState("");
  const [consultResponse, setConsultResponse] = useState("");
  const [consulting, setConsulting] = useState(false);
  const [selectedResult, setSelectedResult] = useState<SearchResult | null>(null);

  const CHAMBER_LABELS: Record<string, string> = {
    civil: t('مدنية', 'Civile'),
    criminal: t('جنائية', 'Pénale'),
    commercial: t('تجارية', 'Commerciale'),
    social: t('اجتماعية', 'Sociale'),
    administrative: t('إدارية', 'Administrative'),
    family: t('أحوال شخصية', 'Statut personnel'),
  };

  const handleSearch = useCallback(async () => {
    if (!searchQuery.trim()) return;
    setSearching(true);
    setResults([]);
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/rag/search", {
        method: "POST",
        headers,
        body: JSON.stringify({
          query: searchQuery,
          chamber: chamber && chamber !== "all" ? chamber : undefined,
          legalBranch: legalBranch && legalBranch !== "all" ? legalBranch : undefined,
          year: yearFilter ? parseInt(yearFilter) : undefined,
          limit: 15,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setResults(data.results || []);
      setTotalMatches(data.totalMatches || 0);
      setAttribution(data.attribution || null);
      if (data.results?.length === 0) {
        toast.info(t('لم يتم العثور على قرارات مماثلة', 'Aucun arrêt similaire trouvé'));
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('خطأ في البحث', 'Erreur de recherche');
      toast.error(msg);
    } finally {
      setSearching(false);
    }
  }, [searchQuery, chamber, legalBranch, yearFilter, t]);

  const handleConsult = useCallback(async () => {
    if (!consultQuery.trim()) return;
    setConsulting(true);
    setConsultResponse("");
    try {
      const headers = await authHeaders();
      const res = await fetch("/api/rag/consult", {
        method: "POST",
        headers,
        body: JSON.stringify({ query: consultQuery }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setConsultResponse(data.response || "");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('خطأ في الاستشارة', 'Erreur de consultation');
      toast.error(msg);
    } finally {
      setConsulting(false);
    }
  }, [consultQuery, t]);

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Brain className="h-7 w-7 text-indigo-600" />
            {t('البحث الدلالي في قرارات النقض', 'Recherche sémantique dans les arrêts de cassation')}
          </h1>
          <p className="text-muted-foreground mt-1">
            {t('صف القضية وسيجد النظام أكثر القرارات صلة بفضل الذكاء الاصطناعي', "Décrivez l'affaire et le système trouvera les arrêts les plus pertinents grâce à l'intelligence artificielle")}
          </p>
        </div>
      </div>

      <Tabs defaultValue="search" className="space-y-4">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="search" className="flex items-center gap-1">
            <Search className="h-4 w-4" />
            {t('البحث في القرارات', 'Rechercher dans les arrêts')}
          </TabsTrigger>
          <TabsTrigger value="consult" className="flex items-center gap-1">
            <MessageSquare className="h-4 w-4" />
            {t('استشارة ذكية', 'Consultation intelligente')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="search" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-amber-500" />
                {t('وصف القضية أو البحث', "Description de l'affaire ou recherche")}
              </CardTitle>
              <CardDescription>
                {t('صف القضية أو المسألة القانونية وسيبحث النظام عن القرارات المماثلة', "Décrivez l'affaire ou la question juridique et le système recherchera les arrêts similaires")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Textarea
                placeholder={t('مثال: نزاع حول فسخ عقد إيجار تجاري لعدم دفع الكراء...', "Exemple : Litige concernant la résiliation d'un bail commercial pour défaut de paiement du loyer...")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="min-h-[100px]"
                onKeyDown={(e) => { if (e.key === "Enter" && e.ctrlKey) handleSearch(); }}
              />
              <div className="flex gap-3 flex-wrap items-end">
                <div className="w-48">
                  <label className="text-sm font-medium mb-1 block">{t('الغرفة', 'Chambre')}</label>
                  <Select value={chamber} onValueChange={setChamber}>
                    <SelectTrigger>
                      <SelectValue placeholder={t('كل الغرف', 'Toutes les chambres')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{t('كل الغرف', 'Toutes les chambres')}</SelectItem>
                      {Object.entries(CHAMBER_LABELS).map(([key, label]) => (
                        <SelectItem key={key} value={key}>{label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="w-48">
                  <label className="text-sm font-medium mb-1 block">{t('الفرع القانوني', 'Branche juridique')}</label>
                  <Select value={legalBranch} onValueChange={setLegalBranch}>
                    <SelectTrigger>
                      <SelectValue placeholder={t('كل الفروع', 'Toutes les branches')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{t('كل الفروع', 'Toutes les branches')}</SelectItem>
                      <SelectItem value="القانون المدني">{t('القانون المدني', 'Droit civil')}</SelectItem>
                      <SelectItem value="القانون الجنائي">{t('القانون الجنائي', 'Droit pénal')}</SelectItem>
                      <SelectItem value="القانون التجاري">{t('القانون التجاري', 'Droit commercial')}</SelectItem>
                      <SelectItem value="قانون الشغل">{t('قانون الشغل', 'Droit du travail')}</SelectItem>
                      <SelectItem value="القانون الإداري">{t('القانون الإداري', 'Droit administratif')}</SelectItem>
                      <SelectItem value="قانون الأسرة">{t('قانون الأسرة', 'Droit de la famille')}</SelectItem>
                      <SelectItem value="القانون العقاري">{t('القانون العقاري', 'Droit immobilier')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="w-32">
                  <label className="text-sm font-medium mb-1 block">{t('السنة', 'Année')}</label>
                  <Input
                    type="number"
                    placeholder={t('الكل', 'Toutes')}
                    value={yearFilter}
                    onChange={(e) => setYearFilter(e.target.value)}
                  />
                </div>
                <Button onClick={handleSearch} disabled={searching || !searchQuery.trim()}>
                  {searching ? (
                    <><Loader2 className="h-4 w-4 animate-spin me-2" /> {t('جاري البحث...', 'Recherche en cours...')}</>
                  ) : (
                    <><Search className="h-4 w-4 me-2" /> {t('بحث دلالي', 'Recherche sémantique')}</>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>

          {results.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-lg">
                  {t('النتائج', 'Résultats')} ({results.length} {t('من', 'sur')} {totalMatches} {t('قرار(ات) مطابق(ة)', 'arrêt(s) correspondant(s)')})
                </h3>
              </div>
              {attribution && (
                <p className="text-xs text-muted-foreground">
                  {t(attribution, 'Source : portail de la Cour de cassation (juriscassation.cspj.ma), via le jeu de données OpenDataMoroccanLaw – licence CC-BY-4.0')}
                </p>
              )}
              {results.map((result, idx) => (
                <Card key={result.ruling_id} className="hover:shadow-md transition-shadow">
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant="outline" className="text-lg font-bold">
                          #{idx + 1}
                        </Badge>
                        {result.ruling_number && (
                          <Badge variant="secondary">
                            {t('قرار رقم', 'Arrêt n°')} {result.ruling_number}
                          </Badge>
                        )}
                        {result.chamber && (
                          <Badge className={CHAMBER_COLORS[result.chamber] || "bg-gray-100 text-gray-800"}>
                            {CHAMBER_LABELS[result.chamber] || result.chamber}
                          </Badge>
                        )}
                        {result.year && (
                          <Badge variant="outline">{result.year}</Badge>
                        )}
                      </div>
                      <Badge
                        variant="default"
                        className={`${
                          result.similarity >= 0.7
                            ? "bg-green-600"
                            : result.similarity >= 0.5
                            ? "bg-amber-600"
                            : "bg-gray-600"
                        }`}
                      >
                        {Math.round(result.similarity * 100)}% {t('تشابه', 'similitude')}
                      </Badge>
                    </div>

                    {result.ruling_date && (
                      <div className="text-sm text-muted-foreground">
                        {t('التاريخ', 'Date')} : {result.ruling_date}
                        {result.file_number && ` | ${t('رقم الملف', 'N° de dossier')} : ${result.file_number}`}
                        {result.legal_branch && ` | ${result.legal_branch}`}
                      </div>
                    )}

                    {result.subject && (
                      <div className="text-sm font-medium">
                        <span className="text-muted-foreground">{t('الموضوع', 'Objet')} : </span>
                        {result.subject}
                      </div>
                    )}

                    {result.ai_summary && (
                      <div className="bg-muted/50 rounded-lg p-3 text-sm">
                        <span className="font-medium text-indigo-700">{t('الملخص', 'Résumé')} : </span>
                        {result.ai_summary}
                      </div>
                    )}

                    <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm">
                      <span className="font-medium text-amber-800">{t('المقتطف المطابق', 'Extrait correspondant')} : </span>
                      {result.matched_text}
                    </div>

                    <div className="flex gap-2">
                      {result.pdf_url && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => window.open(result.pdf_url!, "_blank")}
                        >
                          <FileText className="h-3 w-3 me-1" />
                          PDF
                        </Button>
                      )}
                      {result.source_url && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => window.open(result.source_url!, "_blank")}
                        >
                          <ExternalLink className="h-3 w-3 me-1" />
                          {t('المصدر', 'Source')}
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedResult(result)}
                      >
                        <BookOpen className="h-3 w-3 me-1" />
                        {t('التفاصيل', 'Détails')}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {!searching && results.length === 0 && searchQuery && (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">
                <Scale className="h-12 w-12 mx-auto mb-4 opacity-30" />
                <p>{t('ابدأ البحث بوصف القضية أعلاه', "Commencez la recherche en décrivant l'affaire ci-dessus")}</p>
                <p className="text-sm mt-2">{t('يمكنك استخدام Ctrl+Enter للبحث السريع', 'Vous pouvez utiliser Ctrl+Entrée pour une recherche rapide')}</p>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="consult" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-indigo-600" />
                {t('استشارة قانونية ذكية', 'Consultation juridique intelligente')}
              </CardTitle>
              <CardDescription>
                {t('اطرح سؤالك القانوني وسيقدم النظام استشارة مدعومة بقرارات محكمة النقض', 'Posez votre question juridique et le système fournira une consultation appuyée par les arrêts de la Cour de cassation')}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Textarea
                placeholder={t('مثال: ما هي حقوق المكتري في حالة فسخ عقد الإيجار...', "Exemple : Quels sont les droits du locataire en cas de résiliation du bail par le propriétaire avant l'expiration du terme ?")}
                value={consultQuery}
                onChange={(e) => setConsultQuery(e.target.value)}
                className="min-h-[120px]"
              />
              <Button onClick={handleConsult} disabled={consulting || !consultQuery.trim()}>
                {consulting ? (
                  <><Loader2 className="h-4 w-4 animate-spin me-2" /> {t('جاري التحليل...', 'Analyse en cours...')}</>
                ) : (
                  <><Send className="h-4 w-4 me-2" /> {t('طلب استشارة', 'Demander une consultation')}</>
                )}
              </Button>
            </CardContent>
          </Card>

          {consultResponse && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Scale className="h-5 w-5 text-amber-600" />
                  {t('استشارة قانونية', 'Consultation juridique')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="prose prose-sm max-w-none whitespace-pre-wrap leading-relaxed text-start">
                  {consultResponse}
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {selectedResult && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
          onClick={() => setSelectedResult(null)}
        >
          <Card
            className="w-full max-w-3xl max-h-[80vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <CardHeader className="border-b">
              <div className="flex items-center justify-between">
                <CardTitle>
                  {selectedResult.ruling_number
                    ? `${t('قرار رقم', 'Arrêt n°')} ${selectedResult.ruling_number}`
                    : t('تفاصيل القرار', "Détails de l'arrêt")}
                </CardTitle>
                <Button variant="ghost" size="sm" onClick={() => setSelectedResult(null)}>
                  ×
                </Button>
              </div>
              <div className="flex gap-2 flex-wrap mt-2">
                {selectedResult.chamber && (
                  <Badge className={CHAMBER_COLORS[selectedResult.chamber] || ""}>
                    {CHAMBER_LABELS[selectedResult.chamber] || selectedResult.chamber}
                  </Badge>
                )}
                {selectedResult.year && <Badge variant="secondary">{selectedResult.year}</Badge>}
                <Badge
                  className={
                    selectedResult.similarity >= 0.7
                      ? "bg-green-600"
                      : "bg-amber-600"
                  }
                >
                  {Math.round(selectedResult.similarity * 100)}% {t('تشابه', 'similitude')}
                </Badge>
              </div>
            </CardHeader>
            <ScrollArea className="h-[60vh]">
              <CardContent className="p-6 space-y-4">
                <div className="grid grid-cols-2 gap-4 text-sm">
                  {selectedResult.ruling_date && (
                    <div>
                      <strong>{t('التاريخ', 'Date')} :</strong> {selectedResult.ruling_date}
                    </div>
                  )}
                  {selectedResult.file_number && (
                    <div>
                      <strong>{t('رقم الملف', 'N° de dossier')} :</strong> {selectedResult.file_number}
                    </div>
                  )}
                  {selectedResult.legal_branch && (
                    <div>
                      <strong>{t('الفرع القانوني', 'Branche juridique')} :</strong> {selectedResult.legal_branch}
                    </div>
                  )}
                  {selectedResult.subject && (
                    <div className="col-span-2">
                      <strong>{t('الموضوع', 'Objet')} :</strong> {selectedResult.subject}
                    </div>
                  )}
                </div>

                {selectedResult.ai_summary && (
                  <div>
                    <h4 className="font-semibold mb-2">{t('الملخص', 'Résumé')}</h4>
                    <div className="bg-indigo-50 rounded-lg p-4 text-sm">
                      {selectedResult.ai_summary}
                    </div>
                  </div>
                )}

                <div>
                  <h4 className="font-semibold mb-2">{t('المقتطف المطابق', 'Extrait correspondant')}</h4>
                  <div className="bg-amber-50 rounded-lg p-4 text-sm whitespace-pre-wrap">
                    {selectedResult.matched_text}
                  </div>
                </div>

                <div className="flex gap-2">
                  {selectedResult.pdf_url && (
                    <Button
                      variant="outline"
                      onClick={() => window.open(selectedResult.pdf_url!, "_blank")}
                    >
                      <FileText className="h-4 w-4 me-2" />
                      {t('فتح ملف PDF الأصلي', 'Ouvrir le PDF original')}
                    </Button>
                  )}
                  {selectedResult.source_url && (
                    <Button
                      variant="outline"
                      onClick={() => window.open(selectedResult.source_url!, "_blank")}
                    >
                      <ExternalLink className="h-4 w-4 me-2" />
                      {t('المصدر الأصلي', 'Source originale')}
                    </Button>
                  )}
                </div>
              </CardContent>
            </ScrollArea>
          </Card>
        </div>
      )}
    </div>
  );
}
