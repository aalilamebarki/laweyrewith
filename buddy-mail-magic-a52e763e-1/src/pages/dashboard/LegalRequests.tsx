import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { FileText, Gavel, Search, Send, ChevronDown, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CaseRequestsTab } from "@/components/cases/CaseRequestsTab";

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

function mapApiCase(c: ApiCase): CaseSummary {
  return {
    id: c.id,
    case_number: c.case_number ?? "",
    court: c.court,
    status: c.status,
    client_name: c.clients?.full_name,
  };
}

export default function LegalRequests() {
  const { user } = useAuth();
  const userId = user?.id;

  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [mobilePickerOpen, setMobilePickerOpen] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // debounce: انتظر 350ms قبل إرسال البحث للسيرفر
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [search]);

  const searchParam = debouncedSearch
    ? `&search=${encodeURIComponent(debouncedSearch)}`
    : "";

  const { data: cases = [], isLoading } = useQuery<CaseSummary[]>({
    queryKey: ["cases-for-requests", userId, debouncedSearch],
    enabled: !!userId,
    queryFn: async () => {
      const res = await apiGet<{ data: ApiCase[] }>(`/api/crud/cases?status=active${searchParam}`);
      return (res.data ?? []).map(mapApiCase);
    },
    staleTime: 30_000,
  });

  // فلترة محلية فورية فوق نتائج السيرفر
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

  const CaseList = ({ onSelect }: { onSelect: (id: string) => void }) => (
    <div className="space-y-0.5">
      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <div className="h-4 w-4 rounded-full border-2 border-primary border-t-transparent animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-center py-8 text-xs text-muted-foreground">لا توجد ملفات</p>
      ) : (
        filtered.map((c) => (
          <button
            key={c.id}
            onClick={() => onSelect(c.id)}
            className={cn(
              "w-full text-right px-3 py-2.5 rounded-lg transition-all duration-150 flex items-center gap-2.5",
              selectedCaseId === c.id
                ? "bg-primary/10 text-primary"
                : "hover:bg-muted/60 text-foreground"
            )}
          >
            <Gavel className={cn(
              "h-3.5 w-3.5 shrink-0",
              selectedCaseId === c.id ? "text-primary" : "text-muted-foreground"
            )} />
            <div className="min-w-0 flex-1 flex items-center gap-2">
              <span className={cn(
                "font-mono text-xs truncate",
                selectedCaseId === c.id ? "font-bold" : "font-semibold"
              )}>
                {c.case_number}
              </span>
              {c.client_name && (
                <span className="text-[11px] text-muted-foreground truncate hidden sm:inline">
                  — {c.client_name}
                </span>
              )}
            </div>
            {c.court && (
              <span className="text-[10px] text-muted-foreground/60 shrink-0 hidden md:inline">
                {c.court}
              </span>
            )}
          </button>
        ))
      )}
    </div>
  );

  return (
    <div dir="rtl">

      {/* ── العنوان ── */}
      <div className="flex items-center gap-3 mb-5">
        <div className="h-9 w-9 rounded-xl bg-amber-500/10 flex items-center justify-center shrink-0">
          <Send className="h-4.5 w-4.5 text-amber-500" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-foreground leading-tight">الطلبات القانونية</h1>
          <p className="text-xs text-muted-foreground">إنشاء وتحميل الطلبات القضائية بصيغة Word</p>
        </div>
      </div>

      {/* ── منتقي الملف على الهاتف ── */}
      <div className="lg:hidden mb-4">
        <button
          onClick={() => setMobilePickerOpen(!mobilePickerOpen)}
          className="w-full flex items-center gap-2.5 px-4 py-3 rounded-xl border border-border/60 bg-card text-right transition-colors hover:bg-muted/40"
        >
          <Gavel className="h-4 w-4 text-primary shrink-0" />
          <span className="flex-1 text-sm truncate">
            {selectedCase
              ? <span className="font-mono font-bold">{selectedCase.case_number}</span>
              : <span className="text-muted-foreground">اختر ملفاً...</span>
            }
          </span>
          <ChevronDown className={cn(
            "h-4 w-4 text-muted-foreground shrink-0 transition-transform",
            mobilePickerOpen && "rotate-180"
          )} />
        </button>

        {/* القائمة المنسدلة على الهاتف */}
        {mobilePickerOpen && (
          <div className="mt-1 rounded-xl border border-border/60 bg-card shadow-lg overflow-hidden">
            <div className="p-2.5 border-b border-border/60 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="بحث بالرقم أو الموكل..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pr-8 h-8 text-sm"
                  autoFocus
                />
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0"
                onClick={() => setMobilePickerOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="max-h-64 overflow-y-auto p-1.5">
              <CaseList onSelect={selectCase} />
            </div>
          </div>
        )}
      </div>

      {/* ── التخطيط الرئيسي ── */}
      <div className="flex gap-5 items-start">

        {/* ── لوحة الملفات — مخفية على الهاتف، ظاهرة على lg+ ── */}
        <div className="hidden lg:flex w-64 shrink-0 flex-col rounded-xl border border-border/60 bg-card overflow-hidden sticky top-4">
          <div className="p-3 border-b border-border/60 shrink-0">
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
          <div className="max-h-[65vh] overflow-y-auto p-1.5">
            <CaseList onSelect={selectCase} />
          </div>
        </div>

        {/* ── منطقة الطلبات ── */}
        <div className="flex-1 min-w-0">
          {!selectedCaseId ? (
            <div className="rounded-xl border border-border/60 bg-card flex flex-col items-center justify-center py-16 gap-4 text-center px-6">
              <div className="h-12 w-12 rounded-2xl bg-amber-500/10 flex items-center justify-center">
                <FileText className="h-6 w-6 text-amber-500/60" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground mb-1">
                  {cases.length === 0 && !isLoading
                    ? "لا توجد ملفات نشطة"
                    : "اختر ملفاً لإنشاء الطلبات"
                  }
                </p>
                <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                  اختر ملفاً لعرض الطلبات المتاحة وتنزيلها بصيغة Word مع بيانات الملف مُعبَّأة تلقائياً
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
              {/* شريط معلومات الملف المختار */}
              <div className="mb-4 flex items-center gap-2.5 p-3 rounded-xl border border-border/60 bg-card">
                <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                  <Gavel className="h-4 w-4 text-primary" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-sm font-bold text-foreground leading-none">
                    {selectedCase?.case_number}
                  </p>
                  {selectedCase?.client_name && (
                    <p className="text-xs text-muted-foreground mt-0.5 truncate">{selectedCase.client_name}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {selectedCase?.court && (
                    <Badge variant="outline" className="text-[10px] hidden sm:flex">
                      {selectedCase.court}
                    </Badge>
                  )}
                  {/* زر تغيير الملف على الهاتف */}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs text-muted-foreground lg:hidden"
                    onClick={() => setMobilePickerOpen(true)}
                  >
                    تغيير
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
