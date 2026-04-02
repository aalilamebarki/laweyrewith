import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import { FileText, Gavel, Search, Send } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { CaseRequestsTab } from "@/components/cases/CaseRequestsTab";

interface CaseSummary {
  id: string;
  case_number: string;
  client_name?: string;
  court?: string;
  status: string;
}

export default function LegalRequests() {
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const { data: cases = [], isLoading } = useQuery<CaseSummary[]>({
    queryKey: ["cases-for-requests"],
    queryFn: async () => {
      const res = await apiGet<{ cases: CaseSummary[] }>("/api/cases?status=active&limit=200");
      return res.cases ?? [];
    },
  });

  const filtered = cases.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.case_number?.toLowerCase().includes(q) ||
      c.client_name?.toLowerCase().includes(q) ||
      c.court?.toLowerCase().includes(q)
    );
  });

  const selectedCase = cases.find((c) => c.id === selectedCaseId);

  return (
    <div dir="rtl">
      {/* ── العنوان ── */}
      <div className="flex items-center gap-3 mb-6">
        <div className="h-10 w-10 rounded-xl bg-amber-500/10 flex items-center justify-center shrink-0">
          <Send className="h-5 w-5 text-amber-500" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-foreground">الطلبات القانونية</h1>
          <p className="text-sm text-muted-foreground">إنشاء وتحميل الطلبات القضائية بصيغة Word</p>
        </div>
      </div>

      <div className="flex gap-5 items-start">

        {/* ── لوحة اختيار الملف ── */}
        <div className="w-64 shrink-0 rounded-xl border border-border/60 bg-card overflow-hidden sticky top-4">
          <div className="p-3 border-b border-border/60">
            <div className="flex items-center gap-2 mb-2.5">
              <Gavel className="h-3.5 w-3.5 text-primary" />
              <span className="text-xs font-bold text-foreground">اختر الملف</span>
              <Badge variant="secondary" className="h-4 px-1.5 text-[9px] mr-auto">
                {cases.length}
              </Badge>
            </div>
            <div className="relative">
              <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-muted-foreground" />
              <Input
                placeholder="بحث..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pr-7 h-7 text-xs"
              />
            </div>
          </div>

          <div className="max-h-[60vh] overflow-y-auto">
            {isLoading ? (
              <div className="flex items-center justify-center py-10">
                <div className="h-4 w-4 rounded-full border-2 border-primary border-t-transparent animate-spin" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-8 text-xs text-muted-foreground px-3">
                لا توجد ملفات
              </div>
            ) : (
              <div className="p-1.5 space-y-0.5">
                {filtered.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setSelectedCaseId(c.id)}
                    className={cn(
                      "w-full text-right px-2.5 py-2 rounded-lg transition-all duration-150 flex items-start gap-2",
                      selectedCaseId === c.id
                        ? "bg-primary/10 text-primary"
                        : "hover:bg-muted/60 text-foreground"
                    )}
                  >
                    <Gavel className={cn(
                      "h-3 w-3 mt-0.5 shrink-0",
                      selectedCaseId === c.id ? "text-primary" : "text-muted-foreground"
                    )} />
                    <div className="min-w-0 flex-1">
                      <p className={cn(
                        "font-mono text-[11px] leading-none mb-0.5 truncate",
                        selectedCaseId === c.id ? "font-bold" : "font-semibold"
                      )}>
                        {c.case_number}
                      </p>
                      {c.client_name && (
                        <p className="text-[10px] text-muted-foreground truncate leading-none">
                          {c.client_name}
                        </p>
                      )}
                      {c.court && (
                        <p className="text-[9px] text-muted-foreground/60 truncate leading-none mt-0.5">
                          {c.court}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ── منطقة الطلبات ── */}
        <div className="flex-1 min-w-0">
          {!selectedCaseId ? (
            <div className="rounded-xl border border-border/60 bg-card flex flex-col items-center justify-center py-20 gap-4 text-center px-8">
              <div className="h-14 w-14 rounded-2xl bg-amber-500/10 flex items-center justify-center">
                <FileText className="h-7 w-7 text-amber-500/60" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground mb-1">اختر ملفاً من القائمة</p>
                <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                  اختر ملفاً لعرض الطلبات القانونية المتاحة وتنزيلها بصيغة Word مع بيانات الملف مُعبَّأة تلقائياً
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 justify-center mt-1">
                {["سجل نيابة", "تبليغ حكم", "تنفيذ حكم", "تقييد احتياطي", "مهلة إضافية", "نسخة حكم"].map((label) => (
                  <Badge key={label} variant="secondary" className="text-[10px]">
                    {label}
                  </Badge>
                ))}
              </div>
            </div>
          ) : (
            <div>
              {selectedCase && (
                <div className="mb-4 flex items-center gap-2.5 p-3 rounded-xl border border-border/60 bg-card">
                  <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                    <Gavel className="h-4 w-4 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-bold text-foreground leading-none">
                      {selectedCase.case_number}
                    </p>
                    {selectedCase.client_name && (
                      <p className="text-xs text-muted-foreground mt-0.5">{selectedCase.client_name}</p>
                    )}
                  </div>
                  {selectedCase.court && (
                    <Badge variant="outline" className="text-[10px] mr-auto shrink-0">
                      {selectedCase.court}
                    </Badge>
                  )}
                </div>
              )}
              <CaseRequestsTab caseId={selectedCaseId} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
