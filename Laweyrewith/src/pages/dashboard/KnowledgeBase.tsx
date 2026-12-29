import { useState, useEffect, useRef } from 'react';
import { useLanguage } from '@/context/LanguageContext';
import { Link } from 'react-router-dom';
import { apiGet } from '@/lib/api';
import { LoadingSpinner } from '@/components/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import { BookOpen, Plus, Upload, Search, FileText, Scale, Database, Globe, Loader2, Gavel, ScrollText, FileCheck, Building2, Eye, Download, Play, Square, Zap, HardDrive, RefreshCw } from 'lucide-react';
import { Progress } from '@/components/ui/progress';

async function invokeFunction(name: string, opts?: { body?: any }) {
  const token = localStorage.getItem('auth_token');
  try {
    const res = await fetch(`/api/rag/functions/${name}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: opts?.body ? JSON.stringify(opts.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { data: null, error: new Error(data.error || 'Function not available') };
    return { data, error: null };
  } catch (err: any) {
    return { data: null, error: err };
  }
}


interface LegalDocument {
  id: string;
  title: string;
  content: string;
  doc_type: string;
  category: string | null;
  source: string | null;
  reference_number: string | null;
  court_chamber: string | null;
  decision_date: string | null;
  created_at: string;
  metadata: unknown;
  pdf_url: string | null;
  local_pdf_path: string | null;
  year_issued: number | null;
  official_gazette_number: string | null;
  issuing_authority: string | null;
}

const DOC_TYPES = [
  { value: 'law', label: 'قانون', icon: FileText },
  { value: 'dahir', label: 'ظهير شريف', icon: ScrollText },
  { value: 'decree', label: 'مرسوم', icon: FileCheck },
  { value: 'organic_law', label: 'قانون تنظيمي', icon: Building2 },
  { value: 'circular', label: 'دورية / منشور', icon: FileText },
  { value: 'convention', label: 'اتفاقية', icon: Globe },
  { value: 'decision', label: 'قرار وزاري', icon: Gavel },
  { value: 'ruling', label: 'قرار محكمة النقض', icon: Scale },
  { value: 'doctrine', label: 'فقه / شرح', icon: BookOpen },
];

const LEGISLATION_TYPES = ['law', 'dahir', 'decree', 'organic_law', 'circular', 'convention', 'decision'];
const RULING_TYPE = 'ruling';

const CATEGORIES = [
  'القانون المدني', 'القانون الجنائي', 'مدونة الأسرة', 'القانون التجاري',
  'قانون الشغل', 'القانون العقاري', 'القانون الإداري', 'المسطرة المدنية',
  'المسطرة الجنائية', 'قانون الكراء', 'القانون المالي والضريبي', 'أخرى',
];

const COURT_CHAMBERS = [
  'الغرفة المدنية', 'الغرفة الجنائية', 'الغرفة التجارية',
  'الغرفة الاجتماعية', 'الغرفة الإدارية', 'غرفة الأحوال الشخصية والميراث', 'جميع الغرف',
];

type LogEntry = {
  time: string;
  message: string;
  type: 'info' | 'success' | 'error' | 'warning';
};

const KnowledgeBase = () => {
  const { t, lang } = useLanguage();
  const [activeTab, setActiveTab] = useState('legislation');
  const [documents, setDocuments] = useState<LegalDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterSubType, setFilterSubType] = useState<string>('all');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [filterChamber, setFilterChamber] = useState<string>('all');
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Stats
  const [stats, setStats] = useState<Record<string, number>>({});

  // Single document form
  const [form, setForm] = useState({
    title: '', content: '', doc_type: 'law', category: '', source: '',
    reference_number: '', court_chamber: '', decision_date: '',
  });

  // Scraping state
  const [scrapeDialogOpen, setScrapeDialogOpen] = useState(false);
  const [scraping, setScraping] = useState(false);
  const [scrapeStep, setScrapeStep] = useState<'idle' | 'mapping' | 'scraping' | 'done'>('idle');
  const [discoveredUrls, setDiscoveredUrls] = useState<string[]>([]);
  const [scrapeProgress, setScrapeProgress] = useState(0);
  const [scrapeResults, setScrapeResults] = useState<unknown[]>([]);
  const [scrapeUrl, setScrapeUrl] = useState('https://juriscassation.cspj.ma');

  // Auto-ingest state
  const [autoIngestOpen, setAutoIngestOpen] = useState(false);
  const [autoIngesting, setAutoIngesting] = useState(false);
  const [autoIngestSource, setAutoIngestSource] = useState<'sgg' | 'cassation'>('sgg');
  const [autoIngestLog, setAutoIngestLog] = useState<string[]>([]);
  const [autoIngestProgress, setAutoIngestProgress] = useState(0);
  const [autoIngestDocs, setAutoIngestDocs] = useState(0);

  // SGG Archive scraper state
  const [sggDialogOpen, setSggDialogOpen] = useState(false);
  const [sggScraping, setSggScraping] = useState(false);
  const [sggStep, setSggStep] = useState<'idle' | 'discovering' | 'scraping' | 'done'>('idle');
  const [sggNewUrls, setSggNewUrls] = useState<string[]>([]);
  const [sggProgress, setSggProgress] = useState(0);
  const [sggLog, setSggLog] = useState<string[]>([]);
  const [sggStats, setSggStats] = useState({ found: 0, new: 0, alreadyScraped: 0 });
  const [sggTotalIngested, setSggTotalIngested] = useState(0);

  // Adala PDF scraper state
  const [adalaDialogOpen, setAdalaDialogOpen] = useState(false);
  const [adalaScraping, setAdalaScraping] = useState(false);
  const [adalaStep, setAdalaStep] = useState<'idle' | 'loading' | 'checking' | 'scraping' | 'done'>('idle');
  const [adalaAllUrls, setAdalaAllUrls] = useState<string[]>([]);
  const [adalaNewUrls, setAdalaNewUrls] = useState<string[]>([]);
  const [adalaProgress, setAdalaProgress] = useState(0);
  const [adalaLog, setAdalaLog] = useState<string[]>([]);
  const [adalaStats, setAdalaStats] = useState({ total: 0, existing: 0, newCount: 0 });
  const [adalaTotalIngested, setAdalaTotalIngested] = useState(0);

  // PDF Download state
  const [pdfDownloading, setPdfDownloading] = useState(false);
  const [pdfDownloadLog, setPdfDownloadLog] = useState<string[]>([]);
  const [pdfDownloadDialogOpen, setPdfDownloadDialogOpen] = useState(false);

  // Firecrawl scraper state (merged from LegalScraper)
  const [fcScraping, setFcScraping] = useState(false);
  const [fcStartPage, setFcStartPage] = useState(1);
  const [fcEndPage, setFcEndPage] = useState(1070);
  const [fcBatchSize, setFcBatchSize] = useState(5);
  const [fcCurrentPage, setFcCurrentPage] = useState(0);
  const [fcLogs, setFcLogs] = useState<LogEntry[]>([]);
  const fcStopRef = useRef(false);
  const fcLogsEndRef = useRef<HTMLDivElement>(null);
  const [fcStats, setFcStats] = useState<{ totalDocs: number; withLocalPdf: number; lastPage: number } | null>(null);

  const addFcLog = (message: string, type: LogEntry['type'] = 'info') => {
    const time = new Date().toLocaleTimeString('ar-MA');
    setFcLogs(prev => [...prev.slice(-100), { time, message, type }]);
  };

  const fetchFcStats = async () => {
    try {
      const res = await apiGet<{ data: Record<string, number> }>('/api/crud/legal-documents-stats');
      const s = res.data;
      const total = s.total || 0;
      const withPdf = s.withLocalPdf || 0;
      const lastPage = s.lastPage || 0;
      setFcStats({ totalDocs: total, withLocalPdf: withPdf, lastPage });
      if (lastPage > 0) setFcStartPage(lastPage + 1);
    } catch (e) {
      console.error('Failed to fetch FC stats:', e);
    }
  };

  useEffect(() => { fcLogsEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [fcLogs]);

  const startFcScraping = async () => {
    setFcScraping(true);
    fcStopRef.current = false;
    addFcLog(`🚀 بدء الجلب من صفحة ${fcStartPage} إلى ${fcEndPage} (دفعات من ${fcBatchSize})`, 'info');
    let currentStart = fcStartPage;
    while (currentStart <= fcEndPage && !fcStopRef.current) {
      setFcCurrentPage(currentStart);
      addFcLog(`📄 جلب الصفحات ${currentStart} - ${Math.min(currentStart + fcBatchSize - 1, fcEndPage)}...`);
      try {
        const { data, error } = await invokeFunction('firecrawl-legal-scraper', {
          body: { action: 'batch_scrape', start_page: currentStart, end_page: fcEndPage, batch_size: fcBatchSize },
        });
        if (error) { addFcLog(`❌ خطأ: ${error.message}`, 'error'); await new Promise(r => setTimeout(r, 5000)); continue; }
        if (data?.results) {
          for (const r of data.results) {
            if (r.status === 'done') addFcLog(`✅ صفحة ${r.page_id}: وجد ${r.found} رابط، حفظ ${r.saved}`, 'success');
            else if (r.status === 'skipped') addFcLog(`⏭️ صفحة ${r.page_id}: تم جلبها مسبقا`, 'warning');
            else if (r.status === 'firecrawl_error') addFcLog(`⚠️ صفحة ${r.page_id}: خطأ Firecrawl (${r.code})`, 'error');
            else addFcLog(`⚠️ صفحة ${r.page_id}: ${r.status}`, 'warning');
          }
        }
        currentStart = data?.next_start || currentStart + fcBatchSize;
        if (!fcStopRef.current && currentStart <= fcEndPage) await new Promise(r => setTimeout(r, 2000));
      } catch (e: unknown) {
        addFcLog(`❌ خطأ غير متوقع: ${e.message}`, 'error');
        await new Promise(r => setTimeout(r, 5000));
        currentStart += fcBatchSize;
      }
    }
    if (fcStopRef.current) addFcLog('⏹️ تم إيقاف الجلب', 'warning');
    else addFcLog('🎉 اكتمل الجلب!', 'success');
    setFcScraping(false);
    fetchFcStats();
    fetchStats();
  };

  const stopFcScraping = () => { fcStopRef.current = true; addFcLog('⏳ جاري الإيقاف...', 'warning'); };

  const testFcSinglePage = async () => {
    addFcLog(`🧪 اختبار صفحة ${fcStartPage}...`);
    try {
      const { data, error } = await invokeFunction('firecrawl-legal-scraper', {
        body: { action: 'scrape_page', page_id: fcStartPage },
      });
      if (error) addFcLog(`❌ خطأ: ${error.message}`, 'error');
      else if (data?.skipped) addFcLog(`⏭️ الصفحة مجلوبة مسبقا`, 'warning');
      else {
        addFcLog(`✅ نتيجة: ${data?.count || 0} وثيقة`, 'success');
        if (data?.results) for (const r of data.results) addFcLog(`   ${r.status} - ${r.title}`, r.status.includes('✅') ? 'success' : 'info');
      }
    } catch (e: unknown) { addFcLog(`❌ ${e.message}`, 'error'); }
  };

  const fcProgress = fcCurrentPage > 0 ? ((fcCurrentPage - fcStartPage) / (fcEndPage - fcStartPage + 1)) * 100 : 0;

  const handleDownloadPdfs = async () => {
    setPdfDownloading(true);
    setPdfDownloadLog([]);
    let totalDownloaded = 0;
    let totalFailed = 0;
    const maxRounds = 20;
    for (let round = 0; round < maxRounds; round++) {
      try {
        const { data, error } = await invokeFunction('download-legal-pdfs', { body: { batch_size: 5 } });
        if (error) throw error;
        if (!data || data.downloaded === 0) { setPdfDownloadLog(prev => [...prev, '✅ تم تحميل جميع الوثائق المتاحة']); break; }
        totalDownloaded += data.downloaded;
        totalFailed += data.failed;
        setPdfDownloadLog(prev => [...prev, `📥 الدفعة ${round + 1}: تحميل ${data.downloaded}، فشل ${data.failed}`]);
      } catch (e: unknown) { setPdfDownloadLog(prev => [...prev, `❌ خطأ: ${e.message}`]); break; }
    }
    setPdfDownloadLog(prev => [...prev, `📊 الإجمالي: ${totalDownloaded} محمل، ${totalFailed} فشل`]);
    setPdfDownloading(false);
    if (totalDownloaded > 0) toast.success(`تم تحميل ${totalDownloaded} ملف PDF`);
  };

  const fetchStats = async () => {
    try {
      const res = await apiGet<{ data: Record<string, number> }>('/api/crud/legal-documents-stats');
      setStats(res.data || {});
    } catch (e) {
      console.error('Failed to fetch stats:', e);
    }
  };

  const fetchDocuments = async () => {
    if (activeTab === 'tools') return;
    setLoading(true);
    const isLegislation = activeTab === 'legislation';
    
    try {
      const params = new URLSearchParams();
      params.set('limit', '100');
      
      if (isLegislation) {
        if (filterSubType !== 'all') params.set('doc_type', filterSubType);
      } else {
        params.set('doc_type', RULING_TYPE);
      }
      if (filterCategory !== 'all') params.set('category', filterCategory);
      if (searchQuery.trim()) params.set('search', searchQuery);

      const res = await apiGet<{ data: LegalDocument[] }>(`/api/crud/legal-documents?${params.toString()}`);
      let docs = res.data || [];
      
      if (isLegislation && filterSubType === 'all') {
        docs = docs.filter(d => LEGISLATION_TYPES.includes(d.doc_type));
      }
      if (!isLegislation && filterChamber !== 'all') {
        docs = docs.filter(d => d.court_chamber === filterChamber);
      }
      
      setDocuments(docs);
    } catch {
      toast.error('خطأ في تحميل المستندات');
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchDocuments();
    fetchStats();
  }, [activeTab, filterSubType, filterCategory, filterChamber, searchQuery]);

  useEffect(() => {
    if (activeTab === 'tools') fetchFcStats();
  }, [activeTab]);

  const handleAddDocument = async () => {
    if (!form.title.trim() || !form.content.trim()) { toast.error('العنوان والمحتوى مطلوبان'); return; }
    setSubmitting(true);
    try {
      const { error } = await invokeFunction('legal-knowledge', {
        body: {
          action: 'ingest',
          documents: [{
            title: form.title, content: form.content, doc_type: form.doc_type,
            category: form.category || null, source: form.source || null,
            reference_number: form.reference_number || null,
            court_chamber: form.court_chamber || null, decision_date: form.decision_date || null,
          }],
        },
      });
      if (error) throw error;
      toast.success('تم إضافة المستند بنجاح');
      setForm({ title: '', content: '', doc_type: 'law', category: '', source: '', reference_number: '', court_chamber: '', decision_date: '' });
      setAddDialogOpen(false);
      fetchDocuments();
      fetchStats();
    } catch { toast.error('خطأ في إضافة المستند'); }
    setSubmitting(false);
  };

  // Scraping handlers
  const handleMapWebsite = async () => {
    setScraping(true); setScrapeStep('mapping'); setScrapeResults([]); setDiscoveredUrls([]);
    try {
      const { data, error } = await invokeFunction('scrape-rulings', { body: { action: 'map', url: scrapeUrl, limit: 500 } });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'فشل في اكتشاف الروابط');
      const urls = (data.links || []).filter((u: string) => u.includes('juriscassation') || u.includes('adala') || u.includes('decision') || u.includes('arret'));
      setDiscoveredUrls(urls); setScrapeStep('idle');
      toast.success(`تم اكتشاف ${urls.length} رابط`);
    } catch (e: unknown) { toast.error(e.message); setScrapeStep('idle'); }
    setScraping(false);
  };

  const handleScrapeUrls = async () => {
    if (discoveredUrls.length === 0) { toast.error('لا توجد روابط لجلبها'); return; }
    setScraping(true); setScrapeStep('scraping'); setScrapeProgress(0);
    const allResults: unknown[] = []; const batchSize = 10; const total = discoveredUrls.length;
    for (let i = 0; i < total; i += batchSize) {
      const batch = discoveredUrls.slice(i, i + batchSize);
      try {
        const { data, error } = await invokeFunction('scrape-rulings', { body: { action: 'batch', urls: batch } });
        if (!error && data?.results) allResults.push(...data.results);
      } catch (e) { console.error('Batch error:', e); }
      setScrapeProgress(Math.round(((i + batch.length) / total) * 100));
      setScrapeResults([...allResults]);
    }
    setScrapeStep('done'); setScraping(false);
    toast.success(`تم جلب ${allResults.filter(r => r.success).length} قرار من أصل ${total} رابط`);
    fetchDocuments(); fetchStats();
  };

  const handleAutoIngest = async () => {
    setAutoIngesting(true); setAutoIngestLog([]); setAutoIngestDocs(0); setAutoIngestProgress(0);
    const sourceNames: Record<string, string> = { sgg: 'الجريدة الرسمية', cassation: 'محكمة النقض' };
    const { data: statusData } = await invokeFunction('auto-ingest', { body: { action: 'status' } });
    const totalSearches = statusData?.sources?.[autoIngestSource]?.total || 20;
    setAutoIngestLog(prev => [...prev, `🔍 بدء الجلب من ${sourceNames[autoIngestSource]}...`]);
    let nextIndex = 0; let remaining = 1; let totalDocsAdded = 0; let completed = 0;
    while (remaining > 0) {
      try {
        const { data, error } = await invokeFunction('auto-ingest', { body: { action: 'batch_search', source: autoIngestSource, start_index: nextIndex, count: 2 } });
        if (error) { setAutoIngestLog(prev => [...prev, `❌ خطأ: ${error.message}`]); break; }
        if (data?.ingested?.length > 0) {
          for (const doc of data.ingested) {
            const typeLabel = DOC_TYPES.find(t => t.value === doc.doc_type)?.label || doc.doc_type;
            setAutoIngestLog(prev => [...prev, `✅ [${typeLabel}] ${doc.title} (${doc.chunks} أجزاء)`]);
          }
          totalDocsAdded += data.documentsAdded || 0; setAutoIngestDocs(totalDocsAdded);
        } else { setAutoIngestLog(prev => [...prev, `📄 تم فحص ${data?.processed || 0} استعلامات - لا جديد`]); }
        remaining = data?.remaining ?? 0; nextIndex = data?.nextIndex ?? nextIndex + 2;
        completed += data?.processed || 0; setAutoIngestProgress(Math.round((completed / Math.max(totalSearches, 1)) * 100));
        await new Promise(r => setTimeout(r, 500));
      } catch (err: unknown) { setAutoIngestLog(prev => [...prev, `❌ خطأ: ${err.message}`]); break; }
    }
    setAutoIngestLog(prev => [...prev, `🎉 تم الانتهاء! أضيف ${totalDocsAdded} مستند جديد`]);
    setAutoIngesting(false); fetchDocuments(); fetchStats();
    toast.success(`تم إضافة ${totalDocsAdded} مستند جديد`);
  };

  // SGG Archive Scraper
  const handleSggDiscover = async () => {
    setSggScraping(true); setSggStep('discovering');
    setSggLog(['🔍 جاري اكتشاف صفحات القوانين من الأمانة العامة للحكومة...']);
    setSggNewUrls([]); setSggTotalIngested(0);
    try {
      const { data, error } = await invokeFunction('scrape-sgg-laws', { body: { action: 'discover', base_url: 'https://www.sgg.gov.ma' } });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || 'فشل الاكتشاف');
      setSggNewUrls(data.urls || []);
      setSggStats({ found: data.lawLinks || 0, new: data.newLinks || 0, alreadyScraped: data.alreadyScraped || 0 });
      setSggLog(prev => [...prev, `📊 إجمالي الروابط: ${data.totalFound}`, `📄 روابط القوانين: ${data.lawLinks}`, `✅ تم جلبها مسبقا: ${data.alreadyScraped}`, `🆕 روابط جديدة: ${data.newLinks}`]);
      setSggStep('idle');
      if (data.newLinks === 0) toast.info('جميع القوانين المتوفرة تم جلبها مسبقا');
      else toast.success(`تم اكتشاف ${data.newLinks} قانون جديد`);
    } catch (e: unknown) { toast.error(e.message); setSggLog(prev => [...prev, `❌ خطأ: ${e.message}`]); setSggStep('idle'); }
    setSggScraping(false);
  };

  const handleSggScrapeAll = async () => {
    if (sggNewUrls.length === 0) { toast.error('لا توجد روابط جديدة'); return; }
    setSggScraping(true); setSggStep('scraping'); setSggProgress(0);
    setSggLog(prev => [...prev, `🚀 بدء جلب ${sggNewUrls.length} قانون...`]);
    let totalIngested = 0; const batchSize = 10; const total = sggNewUrls.length; let processedCount = 0;
    for (let i = 0; i < total; i += batchSize) {
      const batch = sggNewUrls.slice(i, i + batchSize);
      try {
        const { data, error } = await invokeFunction('scrape-sgg-laws', { body: { action: 'scrape_batch', urls_to_scrape: batch } });
        if (error) { setSggLog(prev => [...prev, `❌ خطأ في الدفعة: ${error.message}`]); continue; }
        if (data?.results) {
          for (const r of data.results) {
            if (r.success) { const typeLabel = DOC_TYPES.find(t => t.value === r.doc_type)?.label || r.doc_type || 'نص'; setSggLog(prev => [...prev, `✅ [${typeLabel}] ${r.title} [${r.category}] (${r.ingested} أجزاء)`]); }
            else if (r.skipped) setSggLog(prev => [...prev, `⏭️ موجود مسبقا`]);
            else setSggLog(prev => [...prev, `⚠️ ${r.error}`]);
          }
          totalIngested += data.totalIngested || 0; setSggTotalIngested(totalIngested);
        }
        processedCount += batch.length; setSggProgress(Math.round((processedCount / total) * 100));
      } catch (err: unknown) { setSggLog(prev => [...prev, `❌ خطأ: ${err.message}`]); }
    }
    setSggStep('done'); setSggScraping(false);
    setSggLog(prev => [...prev, `🎉 انتهى الجلب! تم إضافة ${totalIngested} جزء قانوني جديد`]);
    toast.success(`تم إضافة ${totalIngested} جزء قانوني`);
    fetchDocuments(); fetchStats();
  };

  // Adala PDF Scraper
  const handleAdalaLoadAndCheck = async () => {
    setAdalaScraping(true); setAdalaStep('loading');
    setAdalaLog(['📂 جاري تحميل قائمة روابط PDF من بوابة عدالة...']);
    setAdalaAllUrls([]); setAdalaNewUrls([]); setAdalaTotalIngested(0);
    try {
      const resp = await fetch('/data/adala_pdf_links.txt');
      if (!resp.ok) throw new Error('فشل تحميل ملف الروابط');
      const text = await resp.text();
      const urls: string[] = [];
      for (const line of text.split('\n')) {
        const match = line.match(/الرابط:\s*(https?:\/\/[^\s]+)/);
        if (match) urls.push(match[1].trim());
      }
      setAdalaAllUrls(urls);
      setAdalaLog(prev => [...prev, `📊 تم العثور على ${urls.length} رابط PDF`]);
      setAdalaStep('checking');
      setAdalaLog(prev => [...prev, '🔍 جاري فحص الروابط الموجودة مسبقا...']);
      const cleanedUrls = urls.map(u => u.split('#')[0]);
      const CHUNK = 200; const allNew: string[] = []; let existingCount = 0;
      for (let i = 0; i < urls.length; i += CHUNK) {
        const batchClean = cleanedUrls.slice(i, i + CHUNK);
        const batchOriginal = urls.slice(i, i + CHUNK);
        const { data, error } = await invokeFunction('scrape-adala-pdfs', { body: { action: 'check_existing', pdf_urls: batchClean } });
        if (error) throw error;
        const existingSet = new Set(batchClean.filter((_, idx) => !data.newUrls.includes(batchClean[idx])));
        for (let j = 0; j < batchClean.length; j++) {
          if (!existingSet.has(batchClean[j])) allNew.push(batchOriginal[j]);
          else existingCount++;
        }
      }
      setAdalaNewUrls(allNew);
      setAdalaStats({ total: urls.length, existing: existingCount, newCount: allNew.length });
      setAdalaLog(prev => [...prev, `📊 إجمالي الروابط: ${urls.length}`, `✅ موجود مسبقا: ${existingCount}`, `🆕 روابط جديدة: ${allNew.length}`]);
      setAdalaStep('idle');
      if (allNew.length === 0) toast.info('جميع روابط PDF تم جلبها مسبقا');
      else toast.success(`تم اكتشاف ${allNew.length} رابط PDF جديد`);
    } catch (e: unknown) { toast.error(e.message); setAdalaLog(prev => [...prev, `❌ خطأ: ${e.message}`]); setAdalaStep('idle'); }
    setAdalaScraping(false);
  };

  const handleAdalaScrapeAll = async () => {
    if (adalaNewUrls.length === 0) { toast.error('لا توجد روابط جديدة'); return; }
    setAdalaScraping(true); setAdalaStep('scraping'); setAdalaProgress(0);
    setAdalaLog(prev => [...prev, `🚀 بدء جلب ${adalaNewUrls.length} ملف PDF...`]);
    let totalIngested = 0; const batchSize = 3; const total = adalaNewUrls.length; let processedCount = 0;
    for (let i = 0; i < total; i += batchSize) {
      const batch = adalaNewUrls.slice(i, i + batchSize);
      try {
        const { data, error } = await invokeFunction('scrape-adala-pdfs', { body: { action: 'scrape_batch', pdf_urls: batch, batch_size: batchSize } });
        if (error) { setAdalaLog(prev => [...prev, `❌ خطأ في الدفعة: ${error.message}`]); continue; }
        if (data?.results) {
          for (const r of data.results) {
            if (r.success) setAdalaLog(prev => [...prev, `✅ [${r.docType}] ${r.title} (${r.ingested} أجزاء) [${r.category}]`]);
            else setAdalaLog(prev => [...prev, `⚠️ ${r.title}: ${r.error}`]);
          }
          totalIngested += data.totalIngested || 0; setAdalaTotalIngested(totalIngested);
        }
        processedCount += batch.length; setAdalaProgress(Math.round((processedCount / total) * 100));
      } catch (err: unknown) { setAdalaLog(prev => [...prev, `❌ خطأ: ${err.message}`]); }
    }
    setAdalaStep('done'); setAdalaScraping(false);
    setAdalaLog(prev => [...prev, `🎉 انتهى الجلب! تم إضافة ${totalIngested} جزء قانوني جديد`]);
    toast.success(`تم إضافة ${totalIngested} جزء قانوني من بوابة عدالة`);
    fetchDocuments(); fetchStats();
  };

  const getTypeLabel = (type: string) => DOC_TYPES.find(t => t.value === type)?.label || type;

  const getTypeBadgeVariant = (type: string) => {
    switch (type) {
      case 'ruling': return 'bg-primary/10 text-primary border-primary/20';
      case 'law': return 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20';
      case 'dahir': return 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20';
      case 'decree': return 'bg-green-500/10 text-green-700 dark:text-green-300 border-green-500/20';
      case 'organic_law': return 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/20';
      case 'circular': return 'bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/20';
      case 'convention': return 'bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/20';
      case 'decision': return 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20';
      default: return 'bg-muted text-muted-foreground';
    }
  };

  const legislationCount = LEGISLATION_TYPES.reduce((sum, t) => sum + (stats[t] || 0), 0);
  const rulingsCount = stats.ruling || 0;

  const formatTitle = (doc: LegalDocument) => {
    let title = doc.title;
    if (title === 'نص قانوني' || title === 'قرار محكمة النقض' || title === 'مستند قانوني') {
      const contentStart = doc.content.replace(/\s+/g, ' ').trim().slice(0, 120);
      if (contentStart.length > 10) title = contentStart + '...';
    }
    return title;
  };

  const getYear = (doc: LegalDocument) => {
    if (doc.year_issued) return String(doc.year_issued);
    if (doc.decision_date) return new Date(doc.decision_date).getFullYear().toString();
    return new Date(doc.created_at).getFullYear().toString();
  };

  const renderDocumentsList = (docs: LegalDocument[], isRulings: boolean) => {
    if (loading) return <LoadingSpinner message="جاري التحميل..." className="py-8" />;
    if (docs.length === 0) return (
      <div className="p-12 text-center space-y-3">
        <BookOpen className="h-12 w-12 text-muted-foreground/30 mx-auto" />
        <p className="text-muted-foreground">لا توجد مستندات</p>
      </div>
    );

    return (
      <>
        {/* Desktop Table */}
        <div className="hidden sm:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-right">النوع</TableHead>
                <TableHead className="text-right">العنوان</TableHead>
                <TableHead className="text-right w-28">{isRulings ? 'رقم القرار' : 'المرجع'}</TableHead>
                <TableHead className="text-right w-20">السنة</TableHead>
                {isRulings && <TableHead className="text-right w-32">الغرفة</TableHead>}
                <TableHead className="text-right w-32">التصنيف</TableHead>
                <TableHead className="text-center w-16">عرض</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {docs.map(doc => {
                const TypeIcon = DOC_TYPES.find(t => t.value === doc.doc_type)?.icon || FileText;
                return (
                  <TableRow key={doc.id}>
                    <TableCell>
                      <Badge variant="secondary" className={`text-xs gap-1 ${getTypeBadgeVariant(doc.doc_type)}`}>
                        <TypeIcon className="h-3 w-3" />
                        {getTypeLabel(doc.doc_type)}
                      </Badge>
                    </TableCell>
                    <TableCell className="font-medium">
                      <span className="line-clamp-2 text-sm">{formatTitle(doc)}</span>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{doc.reference_number || '-'}</TableCell>
                    <TableCell className="text-sm font-medium text-foreground">{getYear(doc)}</TableCell>
                    {isRulings && <TableCell className="text-sm text-muted-foreground">{doc.court_chamber || '-'}</TableCell>}
                    <TableCell className="text-sm text-muted-foreground">{doc.category || '-'}</TableCell>
                    <TableCell className="text-center">
                      <Link to={`/documents/${doc.id}`}>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-primary hover:text-primary hover:bg-primary/10">
                          <Eye className="h-4 w-4" />
                        </Button>
                      </Link>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        {/* Mobile Cards */}
        <div className="sm:hidden divide-y divide-border">
          {docs.map(doc => {
            const TypeIcon = DOC_TYPES.find(t => t.value === doc.doc_type)?.icon || FileText;
            return (
              <div key={doc.id} className="p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 mb-1">
                      <Badge variant="secondary" className={`text-[10px] shrink-0 gap-0.5 ${getTypeBadgeVariant(doc.doc_type)}`}>
                        <TypeIcon className="h-2.5 w-2.5" />
                        {getTypeLabel(doc.doc_type)}
                      </Badge>
                      <span className="text-xs font-bold text-foreground">{getYear(doc)}</span>
                    </div>
                    <p className="text-sm font-medium line-clamp-2">{formatTitle(doc)}</p>
                  </div>
                  <Link to={`/documents/${doc.id}`}>
                    <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-primary hover:bg-primary/10">
                      <Eye className="h-4 w-4" />
                    </Button>
                  </Link>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                  {doc.reference_number && <span>📋 {doc.reference_number}</span>}
                  {doc.category && <span>📂 {doc.category}</span>}
                  {isRulings && doc.court_chamber && <span>🏛️ {doc.court_chamber}</span>}
                </div>
              </div>
            );
          })}
        </div>
      </>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-foreground flex items-center gap-2">
          <BookOpen className="h-5 w-5 sm:h-6 sm:w-6 text-primary" />
          قاعدة المعرفة القانونية
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground mt-1">
          النصوص القانونية وقرارات محكمة النقض — التصفح والجلب من المصادر الرسمية
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-3 sm:p-4 flex items-center gap-2 sm:gap-3">
            <Database className="h-6 w-6 sm:h-8 sm:w-8 text-primary shrink-0" />
            <div className="min-w-0">
              <p className="text-lg sm:text-2xl font-bold text-foreground">{stats.total || 0}</p>
              <p className="text-[10px] sm:text-xs text-muted-foreground">إجمالي المستندات</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 sm:p-4 flex items-center gap-2 sm:gap-3">
            <FileText className="h-6 w-6 sm:h-8 sm:w-8 text-blue-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-lg sm:text-2xl font-bold text-foreground">{legislationCount}</p>
              <p className="text-[10px] sm:text-xs text-muted-foreground">تشريعات</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 sm:p-4 flex items-center gap-2 sm:gap-3">
            <Scale className="h-6 w-6 sm:h-8 sm:w-8 text-primary shrink-0" />
            <div className="min-w-0">
              <p className="text-lg sm:text-2xl font-bold text-foreground">{rulingsCount}</p>
              <p className="text-[10px] sm:text-xs text-muted-foreground">اجتهادات قضائية</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-3 sm:p-4">
            <div className="grid grid-cols-2 gap-1 text-[10px]">
              {DOC_TYPES.filter(t => (stats[t.value] || 0) > 0).slice(0, 4).map(t => (
                <div key={t.value} className="flex justify-between">
                  <span className="text-muted-foreground truncate">{t.label}</span>
                  <span className="font-bold text-foreground">{stats[t.value] || 0}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="w-full grid grid-cols-3">
          <TabsTrigger value="legislation" className="gap-1.5 text-xs sm:text-sm">
            <FileText className="h-4 w-4" />
            التشريعات ({legislationCount})
          </TabsTrigger>
          <TabsTrigger value="rulings" className="gap-1.5 text-xs sm:text-sm">
            <Scale className="h-4 w-4" />
            الاجتهادات ({rulingsCount})
          </TabsTrigger>
          <TabsTrigger value="tools" className="gap-1.5 text-xs sm:text-sm">
            <Download className="h-4 w-4" />
            أدوات الجلب
          </TabsTrigger>
        </TabsList>

        {/* Legislation Tab */}
        <TabsContent value="legislation" className="space-y-4 mt-4">
          <Card>
            <CardContent className="p-3 sm:p-4">
              <div className="flex flex-col gap-3">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input placeholder={t("بحث في التشريعات...", "Rechercher dans la législation...")} value={searchQuery} onChange={e => setSearchQuery(e.target.value)} className="ps-9 text-sm" />
                  </div>
                  <Select value={filterSubType} onValueChange={setFilterSubType}>
                    <SelectTrigger className="w-28 sm:w-40 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">جميع الأنواع</SelectItem>
                      {DOC_TYPES.filter(t => LEGISLATION_TYPES.includes(t.value)).map(t => (
                        <SelectItem key={t.value} value={t.value}>{t.label} ({stats[t.value] || 0})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={filterCategory} onValueChange={setFilterCategory}>
                    <SelectTrigger className="w-28 sm:w-36 text-sm hidden sm:flex"><SelectValue placeholder={t("التصنيف", "Catégorie")} /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">كل التصنيفات</SelectItem>
                      {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
                  <DialogTrigger asChild>
                    <Button size="sm" className="gap-1 text-xs w-fit"><Plus className="h-3.5 w-3.5" /> إضافة مستند</Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader><DialogTitle>إضافة مستند قانوني</DialogTitle></DialogHeader>
                    <div className="space-y-4 mt-4">
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label>نوع المستند *</Label>
                          <Select value={form.doc_type} onValueChange={v => setForm(f => ({ ...f, doc_type: v }))}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>{DOC_TYPES.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <Label>التصنيف</Label>
                          <Select value={form.category} onValueChange={v => setForm(f => ({ ...f, category: v }))}>
                            <SelectTrigger><SelectValue placeholder={t("اختر التصنيف", "Choisir la catégorie")} /></SelectTrigger>
                            <SelectContent>{CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label>العنوان *</Label>
                        <Input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder={t("مثال: قانون رقم 31.08 المتعلق بحماية المستهلك", "Ex. : loi n° 31-08 relative à la protection du consommateur")} />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1"><Label>رقم المرجع</Label><Input value={form.reference_number} onChange={e => setForm(f => ({ ...f, reference_number: e.target.value }))} placeholder="31.08" /></div>
                        <div className="space-y-1"><Label>تاريخ الصدور</Label><Input type="date" value={form.decision_date} onChange={e => setForm(f => ({ ...f, decision_date: e.target.value }))} /></div>
                      </div>
                      {form.doc_type === 'ruling' && (
                        <div className="space-y-1">
                          <Label>الغرفة</Label>
                          <Select value={form.court_chamber} onValueChange={v => setForm(f => ({ ...f, court_chamber: v }))}>
                            <SelectTrigger><SelectValue placeholder={t("الغرفة", "Chambre")} /></SelectTrigger>
                            <SelectContent>{COURT_CHAMBERS.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                          </Select>
                        </div>
                      )}
                      <div className="space-y-1"><Label>المصدر</Label><Input value={form.source} onChange={e => setForm(f => ({ ...f, source: e.target.value }))} placeholder={t("مثال: الجريدة الرسمية عدد 7050", "Ex. : Bulletin officiel n° 7050")} /></div>
                      <div className="space-y-1"><Label>المحتوى *</Label><Textarea value={form.content} onChange={e => setForm(f => ({ ...f, content: e.target.value }))} placeholder={t("الصق هنا النص القانوني كاملا...", "Collez ici le texte juridique complet...")} rows={12} /></div>
                      <Button onClick={handleAddDocument} disabled={submitting} className="w-full">{submitting ? 'جاري الإضافة...' : 'إضافة المستند'}</Button>
                    </div>
                  </DialogContent>
                </Dialog>
              </div>
            </CardContent>
          </Card>
          <Card><CardContent className="p-0">{renderDocumentsList(documents, false)}</CardContent></Card>
        </TabsContent>

        {/* Rulings Tab */}
        <TabsContent value="rulings" className="space-y-4 mt-4">
          <Card>
            <CardContent className="p-3 sm:p-4">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input placeholder={t("بحث في القرارات القضائية...", "Rechercher dans la jurisprudence...")} value={searchQuery} onChange={e => setSearchQuery(e.target.value)} className="ps-9 text-sm" />
                </div>
                <Select value={filterChamber} onValueChange={setFilterChamber}>
                  <SelectTrigger className="w-32 sm:w-44 text-sm"><SelectValue placeholder={t("الغرفة", "Chambre")} /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">جميع الغرف</SelectItem>
                    {COURT_CHAMBERS.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={filterCategory} onValueChange={setFilterCategory}>
                  <SelectTrigger className="w-28 sm:w-36 text-sm hidden sm:flex"><SelectValue placeholder={t("التصنيف", "Catégorie")} /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">كل التصنيفات</SelectItem>
                    {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>
          <Card><CardContent className="p-0">{renderDocumentsList(documents, true)}</CardContent></Card>
        </TabsContent>

        {/* Tools Tab — All scraping tools consolidated */}
        <TabsContent value="tools" className="space-y-4 mt-4">
          {/* Firecrawl Stats */}
          {fcStats && (
            <div className="grid grid-cols-3 gap-3">
              <Card><CardContent className="p-3 text-center">
                <Database className="h-5 w-5 mx-auto mb-1 text-primary" />
                <div className="text-2xl font-bold text-primary">{fcStats.totalDocs}</div>
                <div className="text-xs text-muted-foreground">إجمالي الوثائق</div>
              </CardContent></Card>
              <Card><CardContent className="p-3 text-center">
                <HardDrive className="h-5 w-5 mx-auto mb-1 text-green-600" />
                <div className="text-2xl font-bold text-green-600">{fcStats.withLocalPdf}</div>
                <div className="text-xs text-muted-foreground">مع PDF محلي</div>
              </CardContent></Card>
              <Card><CardContent className="p-3 text-center">
                <Zap className="h-5 w-5 mx-auto mb-1 text-amber-600" />
                <div className="text-2xl font-bold text-amber-600">{fcStats.lastPage}</div>
                <div className="text-xs text-muted-foreground">آخر صفحة مجلوبة</div>
              </CardContent></Card>
            </div>
          )}

          {/* Firecrawl Scraper */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <Zap className="h-4 w-4 text-amber-500" />
                جلب وثائق بوابة عدالة (Firecrawl)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-xs text-muted-foreground">من صفحة</label>
                  <Input type="number" min={1} max={1070} value={fcStartPage} onChange={e => setFcStartPage(Number(e.target.value))} disabled={fcScraping} />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground">إلى صفحة</label>
                  <Input type="number" min={1} max={1070} value={fcEndPage} onChange={e => setFcEndPage(Number(e.target.value))} disabled={fcScraping} />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground">حجم الدفعة</label>
                  <Input type="number" min={1} max={10} value={fcBatchSize} onChange={e => setFcBatchSize(Number(e.target.value))} disabled={fcScraping} />
                </div>
              </div>
              {fcScraping && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>صفحة {fcCurrentPage} من {fcEndPage}</span>
                    <span>{Math.round(fcProgress)}%</span>
                  </div>
                  <Progress value={fcProgress} className="h-2" />
                </div>
              )}
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={testFcSinglePage} disabled={fcScraping}>🧪 اختبار صفحة</Button>
                {!fcScraping ? (
                  <Button size="sm" onClick={startFcScraping} className="flex-1"><Play className="h-4 w-4 ms-1" /> بدء الجلب</Button>
                ) : (
                  <Button size="sm" variant="destructive" onClick={stopFcScraping} className="flex-1"><Square className="h-4 w-4 ms-1" /> إيقاف</Button>
                )}
              </div>
              {fcLogs.length > 0 && (
                <div className="bg-muted rounded-md p-2 max-h-48 overflow-y-auto text-xs font-mono space-y-1">
                  {fcLogs.map((log, i) => (
                    <div key={i} className={log.type === 'error' ? 'text-destructive' : log.type === 'success' ? 'text-green-600 dark:text-green-400' : log.type === 'warning' ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground'}>
                      <span className="text-muted-foreground/60">[{log.time}]</span> {log.message}
                    </div>
                  ))}
                  <div ref={fcLogsEndRef} />
                </div>
              )}
            </CardContent>
          </Card>

          {/* Other Scraping Tools */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Auto Ingest */}
            <Card className="cursor-pointer hover:border-primary/40 transition-colors" onClick={() => setAutoIngestOpen(true)}>
              <CardContent className="p-4 flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-green-500/10 flex items-center justify-center shrink-0"><Database className="h-5 w-5 text-green-600" /></div>
                <div>
                  <h3 className="font-semibold text-sm">جلب شامل</h3>
                  <p className="text-xs text-muted-foreground">الجريدة الرسمية ومحكمة النقض</p>
                </div>
              </CardContent>
            </Card>

            {/* SGG Archive */}
            <Card className="cursor-pointer hover:border-primary/40 transition-colors" onClick={() => setSggDialogOpen(true)}>
              <CardContent className="p-4 flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-amber-500/10 flex items-center justify-center shrink-0"><FileText className="h-5 w-5 text-amber-600" /></div>
                <div>
                  <h3 className="font-semibold text-sm">أرشيف SGG</h3>
                  <p className="text-xs text-muted-foreground">الأمانة العامة للحكومة</p>
                </div>
              </CardContent>
            </Card>

            {/* Adala Portal */}
            <Card className="cursor-pointer hover:border-primary/40 transition-colors" onClick={() => setAdalaDialogOpen(true)}>
              <CardContent className="p-4 flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-blue-500/10 flex items-center justify-center shrink-0"><Scale className="h-5 w-5 text-blue-600" /></div>
                <div>
                  <h3 className="font-semibold text-sm">بوابة عدالة PDF</h3>
                  <p className="text-xs text-muted-foreground">أكثر من 7500 ملف PDF</p>
                </div>
              </CardContent>
            </Card>

            {/* Rulings Scraper */}
            <Card className="cursor-pointer hover:border-primary/40 transition-colors" onClick={() => setScrapeDialogOpen(true)}>
              <CardContent className="p-4 flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0"><Gavel className="h-5 w-5 text-primary" /></div>
                <div>
                  <h3 className="font-semibold text-sm">جلب قرارات النقض</h3>
                  <p className="text-xs text-muted-foreground">من موقع محكمة النقض</p>
                </div>
              </CardContent>
            </Card>

            {/* Download PDFs locally */}
            <Card className="cursor-pointer hover:border-primary/40 transition-colors" onClick={() => setPdfDownloadDialogOpen(true)}>
              <CardContent className="p-4 flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-emerald-500/10 flex items-center justify-center shrink-0"><Download className="h-5 w-5 text-emerald-600" /></div>
                <div>
                  <h3 className="font-semibold text-sm">تحميل PDF محليا</h3>
                  <p className="text-xs text-muted-foreground">حفظ الملفات الخارجية محليا</p>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* All Dialogs */}
          {/* Auto Ingest Dialog */}
          <Dialog open={autoIngestOpen} onOpenChange={setAutoIngestOpen}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader><DialogTitle className="flex items-center gap-2"><Database className="h-5 w-5 text-green-600" /> جلب شامل من المصادر الرسمية</DialogTitle></DialogHeader>
              <div className="space-y-4 mt-4">
                <p className="text-sm text-muted-foreground">يجلب فقط النصوص القانونية ذات الصلة.</p>
                <div className="space-y-2">
                  <Label>اختر المصدر</Label>
                  <div className="grid grid-cols-1 gap-2">
                    {[
                      { value: 'sgg' as const, icon: FileText, name: 'الجريدة الرسمية', desc: 'القوانين والظهائر والمراسيم والدوريات' },
                      { value: 'cassation' as const, icon: Scale, name: 'محكمة النقض', desc: 'اجتهادات وقرارات محكمة النقض' },
                    ].map(s => (
                      <Button key={s.value} variant={autoIngestSource === s.value ? 'default' : 'outline'} size="sm" className="justify-start gap-2 h-auto py-3" onClick={() => setAutoIngestSource(s.value)} disabled={autoIngesting}>
                        <s.icon className="h-4 w-4 shrink-0" />
                        <div className="text-right"><div className="font-medium">{s.name}</div><div className="text-xs opacity-70">{s.desc}</div></div>
                      </Button>
                    ))}
                  </div>
                </div>
                <Button onClick={handleAutoIngest} disabled={autoIngesting} className="w-full gap-2 bg-green-600 hover:bg-green-700">
                  {autoIngesting ? <><Loader2 className="h-4 w-4 animate-spin" /> جاري الجلب...</> : <><Database className="h-4 w-4" /> ابدأ الجلب</>}
                </Button>
                {autoIngesting && <div className="space-y-1"><Progress value={autoIngestProgress} className="h-2" /><div className="flex justify-between text-xs text-muted-foreground"><span>{autoIngestProgress}%</span><span>{autoIngestDocs} مستند جديد</span></div></div>}
                {autoIngestLog.length > 0 && <div className="bg-muted/50 rounded-lg p-3 space-y-1 max-h-60 overflow-y-auto">{autoIngestLog.map((log, i) => <p key={i} className="text-xs">{log}</p>)}</div>}
              </div>
            </DialogContent>
          </Dialog>

          {/* SGG Archive Dialog */}
          <Dialog open={sggDialogOpen} onOpenChange={setSggDialogOpen}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader><DialogTitle className="flex items-center gap-2"><FileText className="h-5 w-5 text-amber-600" /> جلب من أرشيف الأمانة العامة للحكومة</DialogTitle></DialogHeader>
              <div className="space-y-4 mt-4">
                <p className="text-sm text-muted-foreground">يكتشف جميع صفحات القوانين ويجلبها مع تصنيف تلقائي.</p>
                <div className="border rounded-lg p-4 space-y-3">
                  <h3 className="font-semibold text-sm">1. اكتشاف الصفحات</h3>
                  <Button onClick={handleSggDiscover} disabled={sggScraping} variant="outline" className="w-full gap-2">
                    {sggStep === 'discovering' ? <><Loader2 className="h-4 w-4 animate-spin" /> جاري الاكتشاف...</> : <><Search className="h-4 w-4" /> اكتشاف صفحات القوانين</>}
                  </Button>
                  {sggStats.found > 0 && <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-muted/50 rounded p-2"><p className="text-lg font-bold">{sggStats.found}</p><p className="text-[10px] text-muted-foreground">رابط قانوني</p></div>
                    <div className="bg-muted/50 rounded p-2"><p className="text-lg font-bold text-primary">{sggStats.new}</p><p className="text-[10px] text-muted-foreground">جديد</p></div>
                    <div className="bg-muted/50 rounded p-2"><p className="text-lg font-bold text-muted-foreground">{sggStats.alreadyScraped}</p><p className="text-[10px] text-muted-foreground">موجود مسبقا</p></div>
                  </div>}
                </div>
                {sggNewUrls.length > 0 && <div className="border rounded-lg p-4 space-y-3">
                  <h3 className="font-semibold text-sm">2. جلب ({sggNewUrls.length} صفحة جديدة)</h3>
                  <Button onClick={handleSggScrapeAll} disabled={sggScraping} className="w-full gap-2 bg-amber-600 hover:bg-amber-700">
                    {sggStep === 'scraping' ? <><Loader2 className="h-4 w-4 animate-spin" /> جاري الجلب...</> : <><Database className="h-4 w-4" /> جلب كل القوانين الجديدة</>}
                  </Button>
                </div>}
                {sggStep === 'scraping' && <div className="space-y-1"><Progress value={sggProgress} className="h-2" /><div className="flex justify-between text-xs text-muted-foreground"><span>{sggProgress}%</span><span>{sggTotalIngested} جزء جديد</span></div></div>}
                {sggLog.length > 0 && <div className="bg-muted/50 rounded-lg p-3 space-y-1 max-h-60 overflow-y-auto">{sggLog.map((log, i) => <p key={i} className="text-xs">{log}</p>)}</div>}
              </div>
            </DialogContent>
          </Dialog>

          {/* Adala Portal Dialog */}
          <Dialog open={adalaDialogOpen} onOpenChange={setAdalaDialogOpen}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader><DialogTitle className="flex items-center gap-2"><Scale className="h-5 w-5 text-blue-600" /> جلب ملفات PDF من بوابة عدالة</DialogTitle></DialogHeader>
              <div className="space-y-4 mt-4">
                <p className="text-sm text-muted-foreground">يجلب أكثر من 7500 ملف PDF قانوني مباشرة من بوابة عدالة.</p>
                <div className="border rounded-lg p-4 space-y-3">
                  <h3 className="font-semibold text-sm">1. تحميل الروابط وفحص الموجود</h3>
                  <Button onClick={handleAdalaLoadAndCheck} disabled={adalaScraping} variant="outline" className="w-full gap-2">
                    {(adalaStep === 'loading' || adalaStep === 'checking') ? <><Loader2 className="h-4 w-4 animate-spin" /> {adalaStep === 'loading' ? 'جاري تحميل الروابط...' : 'جاري الفحص...'}</> : <><Search className="h-4 w-4" /> تحميل وفحص روابط PDF</>}
                  </Button>
                  {adalaStats.total > 0 && <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-muted/50 rounded p-2"><p className="text-lg font-bold">{adalaStats.total}</p><p className="text-[10px] text-muted-foreground">إجمالي PDF</p></div>
                    <div className="bg-muted/50 rounded p-2"><p className="text-lg font-bold text-primary">{adalaStats.newCount}</p><p className="text-[10px] text-muted-foreground">جديد</p></div>
                    <div className="bg-muted/50 rounded p-2"><p className="text-lg font-bold text-muted-foreground">{adalaStats.existing}</p><p className="text-[10px] text-muted-foreground">موجود مسبقا</p></div>
                  </div>}
                </div>
                {adalaNewUrls.length > 0 && <div className="border rounded-lg p-4 space-y-3">
                  <h3 className="font-semibold text-sm">2. جلب ({adalaNewUrls.length} ملف PDF جديد)</h3>
                  <Button onClick={handleAdalaScrapeAll} disabled={adalaScraping} className="w-full gap-2 bg-blue-600 hover:bg-blue-700">
                    {adalaStep === 'scraping' ? <><Loader2 className="h-4 w-4 animate-spin" /> جاري الجلب...</> : <><Database className="h-4 w-4" /> جلب كل ملفات PDF الجديدة</>}
                  </Button>
                </div>}
                {adalaStep === 'scraping' && <div className="space-y-1"><Progress value={adalaProgress} className="h-2" /><div className="flex justify-between text-xs text-muted-foreground"><span>{adalaProgress}%</span><span>{adalaTotalIngested} جزء جديد</span></div></div>}
                {adalaLog.length > 0 && <div className="bg-muted/50 rounded-lg p-3 space-y-1 max-h-60 overflow-y-auto">{adalaLog.map((log, i) => <p key={i} className="text-xs">{log}</p>)}</div>}
              </div>
            </DialogContent>
          </Dialog>

          {/* Rulings Scraper Dialog */}
          <Dialog open={scrapeDialogOpen} onOpenChange={setScrapeDialogOpen}>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader><DialogTitle className="flex items-center gap-2"><Scale className="h-5 w-5 text-primary" /> جلب قرارات محكمة النقض</DialogTitle></DialogHeader>
              <div className="space-y-4 mt-4">
                <p className="text-sm text-muted-foreground">يتم جلب القرارات مع استخراج: رقم القرار، رقم الملف، الغرفة، التاريخ، الموضوع تلقائيا.</p>
                <div className="space-y-2"><Label>المصدر</Label><Input value={scrapeUrl} onChange={e => setScrapeUrl(e.target.value)} placeholder="https://..." dir="ltr" /></div>
                <Button onClick={handleMapWebsite} disabled={scraping} variant="outline" className="w-full gap-2">
                  {scrapeStep === 'mapping' ? <><Loader2 className="h-4 w-4 animate-spin" /> جاري الاكتشاف...</> : <><Search className="h-4 w-4" /> اكتشاف روابط القرارات</>}
                </Button>
                {discoveredUrls.length > 0 && <>
                  <div className="bg-muted/50 rounded-lg p-3 space-y-2"><p className="text-sm font-medium">تم اكتشاف {discoveredUrls.length} رابط</p><div className="max-h-32 overflow-y-auto text-xs text-muted-foreground space-y-1">{discoveredUrls.slice(0, 20).map((u, i) => <div key={i} className="truncate" dir="ltr">{u}</div>)}</div></div>
                  <Button onClick={handleScrapeUrls} disabled={scraping} className="w-full gap-2">{scrapeStep === 'scraping' ? <><Loader2 className="h-4 w-4 animate-spin" /> جاري الجلب...</> : <>جلب كل القرارات ({discoveredUrls.length})</>}</Button>
                  {scrapeStep === 'scraping' && <div className="space-y-1"><Progress value={scrapeProgress} className="h-2" /><p className="text-xs text-muted-foreground text-center">{scrapeProgress}%</p></div>}
                </>}
                {scrapeResults.length > 0 && <div className="bg-muted/50 rounded-lg p-3 space-y-1"><p className="text-sm font-medium">النتائج: {scrapeResults.filter(r => r.success).length} ناجح من {scrapeResults.length}</p><div className="max-h-40 overflow-y-auto text-xs space-y-1">{scrapeResults.map((r, i) => <div key={i} className={r.success ? 'text-green-600' : 'text-destructive'}>{r.success ? '✅' : '❌'} {r.title || r.url} {r.success && `(${r.ingested} أجزاء)`}</div>)}</div></div>}
              </div>
            </DialogContent>
          </Dialog>

          {/* PDF Download Dialog */}
          <Dialog open={pdfDownloadDialogOpen} onOpenChange={setPdfDownloadDialogOpen}>
            <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
              <DialogHeader><DialogTitle className="flex items-center gap-2"><Download className="h-5 w-5 text-emerald-600" /> تحميل ملفات PDF وحفظها</DialogTitle></DialogHeader>
              <div className="space-y-4 mt-4">
                <p className="text-sm text-muted-foreground">يقوم بتحميل ملفات PDF من المصادر الخارجية وحفظها محليا.</p>
                <Button onClick={handleDownloadPdfs} disabled={pdfDownloading} className="w-full gap-2 bg-emerald-600 hover:bg-emerald-700">
                  {pdfDownloading ? <><Loader2 className="h-4 w-4 animate-spin" /> جاري التحميل...</> : <><Download className="h-4 w-4" /> بدء تحميل PDF</>}
                </Button>
                {pdfDownloadLog.length > 0 && <div className="bg-muted/50 rounded-lg p-3 max-h-60 overflow-y-auto space-y-1">{pdfDownloadLog.map((log, i) => <p key={i} className="text-xs font-mono text-muted-foreground">{log}</p>)}</div>}
              </div>
            </DialogContent>
          </Dialog>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default KnowledgeBase;
