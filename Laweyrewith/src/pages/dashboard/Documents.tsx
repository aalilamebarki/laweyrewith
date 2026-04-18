import { useEffect, useMemo, useState, lazy, Suspense } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useLanguage } from '@/context/LanguageContext';
import { Sparkles, BookOpen, Loader2 } from 'lucide-react';
import { usePageTitle } from '@/context/PageTitleContext';

const DocumentTemplates = lazy(() => import('./DocumentTemplates'));
const DocumentGenerator = lazy(() => import('./DocumentGenerator'));

type TabKey = 'templates' | 'ai';

const VALID_TABS: TabKey[] = ['templates', 'ai'];

function resolveTabFromPath(pathname: string, search: URLSearchParams): TabKey {
  const fromQuery = search.get('tab');
  if (fromQuery && VALID_TABS.includes(fromQuery as TabKey)) return fromQuery as TabKey;
  if (pathname.includes('document-generator')) return 'ai';
  if (pathname.includes('document-templates')) return 'templates';
  return 'templates';
}

export default function Documents() {
  const { t, lang } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { setPageTitle } = usePageTitle();

  const initialTab = useMemo(
    () => resolveTabFromPath(location.pathname, searchParams),
    [location.pathname, searchParams]
  );
  const [activeTab, setActiveTab] = useState<TabKey>(initialTab);

  useEffect(() => {
    setActiveTab(resolveTabFromPath(location.pathname, searchParams));
  }, [location.pathname, searchParams]);

  useEffect(() => {
    setPageTitle(t('nav.documents'));
    return () => setPageTitle(null);
  }, [setPageTitle, t, lang]);

  const handleTabChange = (val: string) => {
    const next = (VALID_TABS.includes(val as TabKey) ? val : 'templates') as TabKey;
    setActiveTab(next);
    const sp = new URLSearchParams(searchParams);
    sp.set('tab', next);
    setSearchParams(sp, { replace: true });
    if (location.pathname !== '/dashboard/documents') {
      navigate(`/dashboard/documents?tab=${next}`, { replace: true });
    }
  };

  return (
    <div className="flex flex-col h-full">
      <Tabs value={activeTab} onValueChange={handleTabChange} className="flex flex-col h-full">
        <div className="px-4 pt-3 pb-0 border-b bg-background sticky top-0 z-10">
          <TabsList className="grid w-full max-w-md grid-cols-2" data-testid="documents-tabs">
            <TabsTrigger value="templates" className="gap-2" data-testid="tab-templates">
              <BookOpen className="h-4 w-4" />
              {t('documents.tab.templates')}
            </TabsTrigger>
            <TabsTrigger value="ai" className="gap-2" data-testid="tab-ai">
              <Sparkles className="h-4 w-4" />
              {t('documents.tab.ai')}
            </TabsTrigger>
          </TabsList>
        </div>

        <div className="flex-1 overflow-auto">
          <TabsContent value="templates" className="m-0 h-full focus-visible:outline-none">
            <Suspense
              fallback={
                <div className="flex items-center justify-center h-64">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              }
            >
              {activeTab === 'templates' && <DocumentTemplates />}
            </Suspense>
          </TabsContent>

          <TabsContent value="ai" className="m-0 h-full focus-visible:outline-none">
            <Suspense
              fallback={
                <div className="flex items-center justify-center h-64">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              }
            >
              {activeTab === 'ai' && <DocumentGenerator />}
            </Suspense>
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
