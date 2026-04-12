import { useState, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RefreshCw, Download, CheckCircle, XCircle, Loader2, Shield, Clock, ArrowUpCircle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  available: boolean;
  changelog?: string;
  features?: string[];
  date?: string;
  error?: string;
}

interface ApplyResult {
  started: boolean;
  message: string;
  note?: string;
}

async function fetchJson<T>(url: string): Promise<T> {
  const token = localStorage.getItem("token");
  const res = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`خطأ ${res.status}`);
  return res.json();
}

async function postJson<T>(url: string): Promise<T> {
  const token = localStorage.getItem("token");
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error((data as any)?.error || `خطأ ${res.status}`);
  }
  return res.json();
}

export default function UpdateChecker() {
  const { toast } = useToast();
  const [applying, setApplying] = useState(false);

  const {
    data: updateInfo,
    isLoading,
    refetch,
    isFetching,
  } = useQuery<UpdateInfo>({
    queryKey: ["/api/updates/check"],
    queryFn: () => fetchJson("/api/updates/check"),
    staleTime: 5 * 60 * 1000, // 5 دقائق
    retry: 1,
  });

  const applyMutation = useMutation({
    mutationFn: () => postJson<ApplyResult>("/api/updates/apply"),
    onSuccess: (data) => {
      setApplying(true);
      toast({
        title: "🚀 جاري التحديث",
        description: data.message,
      });
      // بعد 15 ثانية، أعد تحميل الصفحة (السيرفر سيكون قد أعاد التشغيل)
      setTimeout(() => {
        window.location.reload();
      }, 15000);
    },
    onError: (error: Error) => {
      toast({
        title: "❌ فشل التحديث",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleCheck = useCallback(() => {
    refetch();
    toast({ title: "🔍 جاري فحص التحديثات..." });
  }, [refetch, toast]);

  const handleApply = useCallback(() => {
    if (window.confirm("هل تريد تطبيق التحديث الآن؟ سيتم إعادة تشغيل السيرفر.")) {
      applyMutation.mutate();
    }
  }, [applyMutation]);

  return (
    <Card className="border-border/50">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ArrowUpCircle className="h-5 w-5 text-primary" />
            <CardTitle className="text-base">التحديثات</CardTitle>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleCheck}
            disabled={isFetching || applying}
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          </Button>
        </div>
        {updateInfo && (
          <CardDescription className="text-xs">
            الإصدار الحالي: <strong>{updateInfo.currentVersion}</strong>
          </CardDescription>
        )}
      </CardHeader>

      <CardContent className="space-y-3">
        {isLoading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            جاري الفحص...
          </div>
        ) : updateInfo?.error ? (
          <div className="flex items-center gap-2 text-sm text-yellow-500">
            <XCircle className="h-4 w-4" />
            {updateInfo.error}
          </div>
        ) : updateInfo?.available ? (
          <>
            <div className="flex items-center gap-2">
              <Badge variant="default" className="bg-green-600 text-white">
                تحديث متاح
              </Badge>
              <span className="text-sm font-bold text-green-600">
                v{updateInfo.latestVersion}
              </span>
            </div>

            {updateInfo.changelog && (
              <p className="text-xs text-muted-foreground leading-relaxed border-r-2 border-primary/30 pr-2">
                {updateInfo.changelog}
              </p>
            )}

            {updateInfo.features && updateInfo.features.length > 0 && (
              <div className="space-y-1">
                {updateInfo.features.map((f, i) => (
                  <div key={i} className="flex items-center gap-1 text-xs text-muted-foreground">
                    <CheckCircle className="h-3 w-3 text-green-500 flex-shrink-0" />
                    {f}
                  </div>
                ))}
              </div>
            )}

            {updateInfo.date && (
              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="h-3 w-3" />
                {updateInfo.date}
              </div>
            )}

            <Button
              className="w-full"
              size="sm"
              onClick={handleApply}
              disabled={applyMutation.isPending || applying}
            >
              {applying ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin ml-1" />
                  جاري التحديث — سيتم إعادة التشغيل...
                </>
              ) : applyMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin ml-1" />
                  إرسال أمر التحديث...
                </>
              ) : (
                <>
                  <Download className="h-4 w-4 ml-1" />
                  تحديث الآن إلى v{updateInfo.latestVersion}
                </>
              )}
            </Button>
          </>
        ) : (
          <div className="flex items-center gap-2 text-sm text-green-600 py-1">
            <Shield className="h-4 w-4" />
            النظام محدّث — أحدث إصدار
          </div>
        )}
      </CardContent>
    </Card>
  );
}
