import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  FilePlus, FolderOpen, FileSignature, ArrowRight, Search, Loader2,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { usePageTitle } from '@/context/PageTitleContext';
import { useToast } from '@/hooks/use-toast';
import { apiGet } from '@/lib/api';
import { inferCourtLevel } from '@/lib/court-mapping';
import DocumentWizard, { type PrefillData } from '@/components/documents/DocumentWizard';
import type { Case, Client, CaseOpponent } from '@shared/schema';

type Mode = 'menu' | 'pre_filing' | 'existing_case' | 'wizard';

export default function Documents() {
  const { t, lang } = useLanguage();
  const { setPageTitle } = usePageTitle();
  const { toast } = useToast();

  const [mode, setMode] = useState<Mode>('menu');
  const [prefill, setPrefill] = useState<PrefillData | null>(null);

  // Existing-case path state
  const [search, setSearch] = useState('');
  const [searching, setSearching] = useState(false);
  const [caseResults, setCaseResults] = useState<Case[]>([]);
  const [loadingCase, setLoadingCase] = useState(false);

  useEffect(() => {
    setPageTitle(t('nav.documents'));
    return () => setPageTitle(null);
  }, [setPageTitle, t, lang]);

  // ── Search cases ──────────────────────────────────────────────

  const runSearch = async () => {
    if (!search.trim()) {
      toast({ title: 'اكتب نص بحث (رقم الملف، اسم الموكل...)', variant: 'destructive' });
      return;
    }
    setSearching(true);
    try {
      const res = await apiGet<{ data: Case[] }>(
        `/api/crud/cases?search=${encodeURIComponent(search.trim())}&pageSize=20&page=1`
      );
      setCaseResults(res.data || []);
      if (!res.data || res.data.length === 0) {
        toast({ title: 'لم يتم العثور على نتائج' });
      }
    } catch (err: any) {
      toast({
        title: 'فشل البحث',
        description: err?.message || 'خطأ غير معروف',
        variant: 'destructive',
      });
    } finally {
      setSearching(false);
    }
  };

  // ── Load case + dependencies and open wizard ──────────────────

  const loadCaseIntoWizard = async (c: Case) => {
    setLoadingCase(true);
    try {
      const [clientRes, opponentsRes] = await Promise.all([
        c.client_id
          ? apiGet<{ data: Client } | Client>(`/api/crud/clients/${c.client_id}`).catch(() => null)
          : Promise.resolve(null),
        apiGet<{ data: CaseOpponent[] } | CaseOpponent[]>(
          `/api/crud/case-opponents?case_id=${c.id}`
        ).catch(() => ({ data: [] as CaseOpponent[] })),
      ]);

      const client: Client | null = clientRes
        ? ('data' in (clientRes as any) ? (clientRes as any).data : (clientRes as any))
        : null;

      const opponents: CaseOpponent[] = Array.isArray(opponentsRes)
        ? opponentsRes
        : (opponentsRes && Array.isArray((opponentsRes as any).data)
            ? (opponentsRes as any).data
            : []);

      const data: PrefillData = {
        caseId: c.id,
        client: client
          ? {
              id: (client as any).id,
              full_name: (client as any).full_name || '',
              address: (client as any).address || '',
              phone: (client as any).phone || '',
              cin: (client as any).cin || '',
              email: (client as any).email || '',
            }
          : undefined,
        case: {
          type: c.case_type || c.mahakim_case_type || 'مدنية',
          subject: c.title || c.mahakim_subject || '',
          facts: c.description || '',
          claims: '',
          legal_basis: '',
        },
        court: {
          name: c.court || c.mahakim_appellate_court || '',
          // Prefer the stored level; if missing, infer it from the court name
          // so legacy cases (with null court_level) don't silently default to "ابتدائية".
          level:
            c.court_level ||
            inferCourtLevel(c.court || c.mahakim_appellate_court || '') ||
            'ابتدائية',
          city: '',
        },
        parties: opponents.length > 0
          ? opponents.map((o) => ({
              role: 'against' as const,
              name: o.name,
              address: o.address || '',
              phone: o.phone || '',
              party_type: o.party_type === 'company' ? ('company' as const) : ('individual' as const),
            }))
          : c.opposing_party
            ? [
                {
                  role: 'against' as const,
                  name: c.opposing_party,
                  address: c.opposing_party_address || '',
                  phone: c.opposing_party_phone || '',
                  party_type: 'individual' as const,
                },
              ]
            : [],
      };

      setPrefill(data);
      setMode('wizard');
    } catch (err: any) {
      toast({
        title: 'تعذر تحميل بيانات الملف',
        description: err?.message || '',
        variant: 'destructive',
      });
    } finally {
      setLoadingCase(false);
    }
  };

  // ── Wizard exit ───────────────────────────────────────────────

  const closeWizard = () => {
    setMode('menu');
    setPrefill(null);
    setCaseResults([]);
    setSearch('');
  };

  // ── Render ────────────────────────────────────────────────────

  if (mode === 'wizard') {
    return (
      <div className="h-full overflow-auto">
        <DocumentWizard prefill={prefill} onClose={closeWizard} />
      </div>
    );
  }

  if (mode === 'existing_case') {
    return (
      <div className="max-w-4xl mx-auto p-4 md:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <FolderOpen className="h-5 w-5" /> اختر ملفا موجودا
          </h2>
          <Button variant="ghost" onClick={() => setMode('menu')}>← رجوع</Button>
        </div>

        <Card>
          <CardContent className="p-4 space-y-3">
            <Label>ابحث برقم الملف، عنوان القضية، أو اسم الموكل</Label>
            <div className="flex gap-2">
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && runSearch()}
                placeholder={t("مثال: 4/2120/2026 أو محمد بنعلي", "Ex. : 4/2120/2026 ou Mohammed Benali")}
                data-testid="input-case-search"
              />
              <Button onClick={runSearch} disabled={searching} data-testid="btn-search-cases">
                {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              </Button>
            </div>
          </CardContent>
        </Card>

        {caseResults.length > 0 && (
          <div className="space-y-2">
            {caseResults.map((c) => (
              <Card
                key={c.id}
                className="hover:border-primary cursor-pointer transition-colors"
                onClick={() => !loadingCase && loadCaseIntoWizard(c)}
                data-testid={`case-result-${c.id}`}
              >
                <CardContent className="p-4 flex items-center justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold truncate">{c.title}</p>
                    <p className="text-sm text-muted-foreground truncate">
                      {c.case_number ? `رقم: ${c.case_number}` : 'بدون رقم'}
                      {c.court ? ` — ${c.court}` : ''}
                    </p>
                    {c.case_type && (
                      <Badge variant="outline" className="mt-1">{c.case_type}</Badge>
                    )}
                  </div>
                  {loadingCase ? (
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground flex-shrink-0" />
                  ) : (
                    <ArrowRight className="h-5 w-5 text-muted-foreground flex-shrink-0" />
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    );
  }

  // mode === 'menu'
  return (
    <div className="max-w-5xl mx-auto p-4 md:p-8 space-y-6">
      <div className="text-center space-y-2">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-sm font-medium">
          <FileSignature className="h-4 w-4" />
          صياغة وتحرير المستندات والعقود
        </div>
        <h1 className="text-2xl md:text-3xl font-bold">من أين نبدأ؟</h1>
        <p className="text-muted-foreground">
          اختر الطريقة المناسبة لتحرير وصياغة مستندك القانوني
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Card 1: Existing case */}
        <Card
          className="cursor-pointer hover:border-primary hover:shadow-lg transition-all group"
          onClick={() => setMode('existing_case')}
          data-testid="card-existing-case"
        >
          <CardHeader>
            <div className="h-12 w-12 rounded-lg bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
              <FolderOpen className="h-6 w-6" />
            </div>
            <CardTitle>من ملف موجود</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              اختر ملفا مفتوحا في النظام، وسيتم تعبئة بيانات الموكل والأطراف والمحكمة تلقائيا.
            </p>
            <ul className="text-xs text-muted-foreground space-y-1 list-disc pr-4">
              <li>تعبئة تلقائية لكل البيانات</li>
              <li>تعديل الحقول قبل التوليد إن لزم</li>
              <li>الحفاظ على اتساق المعطيات</li>
            </ul>
            <Button variant="outline" className="w-full mt-2 group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
              ابدأ من ملف <ArrowRight className="h-4 w-4 mr-2" />
            </Button>
          </CardContent>
        </Card>

        {/* Card 2: Pre-filing */}
        <Card
          className="cursor-pointer hover:border-primary hover:shadow-lg transition-all group"
          onClick={() => {
            setPrefill(null);
            setMode('wizard');
          }}
          data-testid="card-pre-filing"
        >
          <CardHeader>
            <div className="h-12 w-12 rounded-lg bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 flex items-center justify-center mb-3 group-hover:scale-110 transition-transform">
              <FilePlus className="h-6 w-6" />
            </div>
            <CardTitle>إجراء قبلي (ملف جديد)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              لم تفتح ملفا بعد؟ ابدأ بالأسئلة وسنجمع معك بيانات الموكل والأطراف خطوة بخطوة.
            </p>
            <ul className="text-xs text-muted-foreground space-y-1 list-disc pr-4">
              <li>أسئلة منظمة ومرتبة</li>
              <li>صياغة قانونية احترافية وفق المعايير القضائية المغربية</li>
              <li>ملف Word جاهز للإيداع</li>
            </ul>
            <Button variant="outline" className="w-full mt-2 group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
              ابدأ من الصفر <ArrowRight className="h-4 w-4 mr-2" />
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card className="bg-muted/30 border-dashed">
        <CardContent className="p-4 text-sm text-muted-foreground flex items-start gap-3">
          <FileSignature className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-medium text-foreground mb-1">كيف يعمل النظام؟</p>
            <p>
              تجيب على أسئلة منظمة (الموكل، الموضوع، الأطراف، المحكمة)، ثم يدمج النظام
              ما كتبته في قوالب قانونية مغربية احترافية مع الأساس القانوني والطلبات.
              النتيجة ملف Word جاهز يحمل ترويستك.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
