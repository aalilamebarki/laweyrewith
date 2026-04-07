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

const CHAMBER_LABELS: Record<string, string> = {
  civil: "مدنية",
  criminal: "جنائية",
  commercial: "تجارية",
  social: "اجتماعية",
  administrative: "إدارية",
  family: "أحوال شخصية",
};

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
  const [searchQuery, setSearchQuery] = useState("");
  const [chamber, setChamber] = useState("");
  const [legalBranch, setLegalBranch] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [totalMatches, setTotalMatches] = useState(0);
  const [consultQuery, setConsultQuery] = useState("");
  const [consultResponse, setConsultResponse] = useState("");
  const [consulting, setConsulting] = useState(false);
  const [selectedResult, setSelectedResult] = useState<SearchResult | null>(null);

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
      if (data.results?.length === 0) {
        toast.info("لم يتم العثور على قرارات مشابهة");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "خطأ في البحث";
      toast.error(msg);
    } finally {
      setSearching(false);
    }
  }, [searchQuery, chamber, legalBranch, yearFilter]);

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
      const msg = err instanceof Error ? err.message : "خطأ في الاستشارة";
      toast.error(msg);
    } finally {
      setConsulting(false);
    }
  }, [consultQuery]);

  return (
    <div className="space-y-6 p-6" dir="rtl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Brain className="h-7 w-7 text-indigo-600" />
            البحث الدلالي في قرارات محكمة النقض
          </h1>
          <p className="text-muted-foreground mt-1">
            ابحث بوصف النازلة وسيجد النظام القرارات الأقرب موضوعاً باستخدام الذكاء الاصطناعي
          </p>
        </div>
      </div>

      <Tabs defaultValue="search" className="space-y-4">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="search" className="flex items-center gap-1">
            <Search className="h-4 w-4" />
            البحث في القرارات
          </TabsTrigger>
          <TabsTrigger value="consult" className="flex items-center gap-1">
            <MessageSquare className="h-4 w-4" />
            استشارة ذكية
          </TabsTrigger>
        </TabsList>

        <TabsContent value="search" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-amber-500" />
                وصف النازلة أو البحث
              </CardTitle>
              <CardDescription>
                اكتب وصفاً للقضية أو المسألة القانونية وسيبحث النظام عن القرارات المشابهة
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Textarea
                placeholder="مثال: نزاع حول فسخ عقد الكراء التجاري بسبب عدم أداء الوجيبة الكرائية..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="min-h-[100px]"
                onKeyDown={(e) => { if (e.key === "Enter" && e.ctrlKey) handleSearch(); }}
              />
              <div className="flex gap-3 flex-wrap items-end">
                <div className="w-48">
                  <label className="text-sm font-medium mb-1 block">الغرفة</label>
                  <Select value={chamber} onValueChange={setChamber}>
                    <SelectTrigger>
                      <SelectValue placeholder="جميع الغرف" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">جميع الغرف</SelectItem>
                      {Object.entries(CHAMBER_LABELS).map(([key, label]) => (
                        <SelectItem key={key} value={key}>{label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="w-48">
                  <label className="text-sm font-medium mb-1 block">الفرع القانوني</label>
                  <Select value={legalBranch} onValueChange={setLegalBranch}>
                    <SelectTrigger>
                      <SelectValue placeholder="جميع الفروع" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">جميع الفروع</SelectItem>
                      <SelectItem value="القانون المدني">القانون المدني</SelectItem>
                      <SelectItem value="القانون الجنائي">القانون الجنائي</SelectItem>
                      <SelectItem value="القانون التجاري">القانون التجاري</SelectItem>
                      <SelectItem value="قانون الشغل">قانون الشغل</SelectItem>
                      <SelectItem value="القانون الإداري">القانون الإداري</SelectItem>
                      <SelectItem value="قانون الأسرة">قانون الأسرة</SelectItem>
                      <SelectItem value="القانون العقاري">القانون العقاري</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="w-32">
                  <label className="text-sm font-medium mb-1 block">السنة</label>
                  <Input
                    type="number"
                    placeholder="الكل"
                    value={yearFilter}
                    onChange={(e) => setYearFilter(e.target.value)}
                  />
                </div>
                <Button onClick={handleSearch} disabled={searching || !searchQuery.trim()}>
                  {searching ? (
                    <><Loader2 className="h-4 w-4 animate-spin ml-2" /> جاري البحث...</>
                  ) : (
                    <><Search className="h-4 w-4 ml-2" /> بحث دلالي</>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>

          {results.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-lg">
                  نتائج البحث ({results.length} من {totalMatches} قرار مطابق)
                </h3>
              </div>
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
                            قرار عدد {result.ruling_number}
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
                        {Math.round(result.similarity * 100)}% تشابه
                      </Badge>
                    </div>

                    {result.ruling_date && (
                      <div className="text-sm text-muted-foreground">
                        التاريخ: {result.ruling_date}
                        {result.file_number && ` | رقم الملف: ${result.file_number}`}
                        {result.legal_branch && ` | ${result.legal_branch}`}
                      </div>
                    )}

                    {result.subject && (
                      <div className="text-sm font-medium">
                        <span className="text-muted-foreground">الموضوع: </span>
                        {result.subject}
                      </div>
                    )}

                    {result.ai_summary && (
                      <div className="bg-muted/50 rounded-lg p-3 text-sm">
                        <span className="font-medium text-indigo-700">الملخص: </span>
                        {result.ai_summary}
                      </div>
                    )}

                    <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm">
                      <span className="font-medium text-amber-800">المقتطف المطابق: </span>
                      {result.matched_text}
                    </div>

                    <div className="flex gap-2">
                      {result.pdf_url && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => window.open(result.pdf_url!, "_blank")}
                        >
                          <FileText className="h-3 w-3 ml-1" />
                          PDF
                        </Button>
                      )}
                      {result.source_url && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => window.open(result.source_url!, "_blank")}
                        >
                          <ExternalLink className="h-3 w-3 ml-1" />
                          المصدر
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedResult(result)}
                      >
                        <BookOpen className="h-3 w-3 ml-1" />
                        تفاصيل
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
                <p>ابدأ البحث بكتابة وصف النازلة أعلاه</p>
                <p className="text-sm mt-2">يمكنك استخدام Ctrl+Enter للبحث السريع</p>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="consult" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-indigo-600" />
                استشارة قانونية ذكية
              </CardTitle>
              <CardDescription>
                اطرح سؤالك القانوني وسيقدم لك النظام استشارة مدعومة بقرارات محكمة النقض
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Textarea
                placeholder="مثال: ما هي حقوق المستأجر عند فسخ عقد الكراء من طرف المالك قبل انتهاء المدة؟"
                value={consultQuery}
                onChange={(e) => setConsultQuery(e.target.value)}
                className="min-h-[120px]"
              />
              <Button onClick={handleConsult} disabled={consulting || !consultQuery.trim()}>
                {consulting ? (
                  <><Loader2 className="h-4 w-4 animate-spin ml-2" /> جاري التحليل...</>
                ) : (
                  <><Send className="h-4 w-4 ml-2" /> طلب استشارة</>
                )}
              </Button>
            </CardContent>
          </Card>

          {consultResponse && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Scale className="h-5 w-5 text-amber-600" />
                  الاستشارة القانونية
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="prose prose-sm max-w-none whitespace-pre-wrap leading-relaxed text-right">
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
                    ? `قرار عدد ${selectedResult.ruling_number}`
                    : "تفاصيل القرار"}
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
                  {Math.round(selectedResult.similarity * 100)}% تشابه
                </Badge>
              </div>
            </CardHeader>
            <ScrollArea className="h-[60vh]">
              <CardContent className="p-6 space-y-4">
                <div className="grid grid-cols-2 gap-4 text-sm">
                  {selectedResult.ruling_date && (
                    <div>
                      <strong>التاريخ:</strong> {selectedResult.ruling_date}
                    </div>
                  )}
                  {selectedResult.file_number && (
                    <div>
                      <strong>رقم الملف:</strong> {selectedResult.file_number}
                    </div>
                  )}
                  {selectedResult.legal_branch && (
                    <div>
                      <strong>الفرع القانوني:</strong> {selectedResult.legal_branch}
                    </div>
                  )}
                  {selectedResult.subject && (
                    <div className="col-span-2">
                      <strong>الموضوع:</strong> {selectedResult.subject}
                    </div>
                  )}
                </div>

                {selectedResult.ai_summary && (
                  <div>
                    <h4 className="font-semibold mb-2">الملخص</h4>
                    <div className="bg-indigo-50 rounded-lg p-4 text-sm">
                      {selectedResult.ai_summary}
                    </div>
                  </div>
                )}

                <div>
                  <h4 className="font-semibold mb-2">المقتطف المطابق</h4>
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
                      <FileText className="h-4 w-4 ml-2" />
                      فتح PDF الأصلي
                    </Button>
                  )}
                  {selectedResult.source_url && (
                    <Button
                      variant="outline"
                      onClick={() => window.open(selectedResult.source_url!, "_blank")}
                    >
                      <ExternalLink className="h-4 w-4 ml-2" />
                      المصدر الأصلي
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
