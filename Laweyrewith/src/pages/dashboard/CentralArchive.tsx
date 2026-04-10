import { useState, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, Archive, Download, FileSpreadsheet, Loader2, X } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import ArchiveCaseTable from '@/components/archive/ArchiveCaseTable';
import { useCentralArchive, useArchiveYears, useArchiveStats, downloadArchiveExport } from '@/hooks/useArchive';
import { toast } from 'sonner';
import { useLanguage } from '@/context/LanguageContext';

const CentralArchive = () => {
  const { t } = useLanguage();
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => { setPage(1); }, [debouncedSearch, yearFilter, categoryFilter]);

  const { cases, totalCount, pageCount, loading } = useCentralArchive({
    year: yearFilter === 'all' ? '' : yearFilter,
    category: categoryFilter === 'all' ? '' : categoryFilter,
    search: debouncedSearch,
    page,
  });

  const { data: years = [] } = useArchiveYears();
  const { data: stats } = useArchiveStats();

  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadArchiveExport((yearFilter === 'all' ? '' : yearFilter) || undefined, (categoryFilter === 'all' ? '' : categoryFilter) || undefined);
      toast.success(t('archivePage.exportSuccess'));
    } catch {
      toast.error(t('archivePage.exportError'));
    }
    setExporting(false);
  };

  const clearFilters = () => {
    setSearchInput('');
    setYearFilter('all');
    setCategoryFilter('all');
  };

  const hasFilters = searchInput || yearFilter !== 'all' || categoryFilter !== 'all';

  return (
    <div className="page-enter">
      <PageHeader
        title={t('archivePage.centralTitle')}
        subtitle={`${t('archivePage.centralSubtitle')}${stats?.archived_count ? ` — ${stats.archived_count} ${t('archivePage.cases')}` : ''}`}
        icon={<Archive className="h-5 w-5" />}
        actions={
          <Button
            onClick={handleExport}
            disabled={exporting}
            variant="outline"
            className="gap-2 h-9 text-sm"
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
            {t('archivePage.exportExcel')}
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-3 mb-5">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={t('archivePage.search')}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="ps-9 h-9 text-sm"
          />
        </div>

        <Select value={yearFilter} onValueChange={setYearFilter}>
          <SelectTrigger className="w-36 h-9 text-sm">
            <SelectValue placeholder={t('archivePage.yearPlaceholder')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('archivePage.allYears')}</SelectItem>
            {years.map(y => (
              <SelectItem key={y} value={String(y)}>{y}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="w-36 h-9 text-sm">
            <SelectValue placeholder={t('archivePage.typePlaceholder')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('archivePage.allCategories')}</SelectItem>
            <SelectItem value="primary">{t('category.primary')}</SelectItem>
            <SelectItem value="notification">{t('category.notification')}</SelectItem>
            <SelectItem value="execution">{t('category.execution')}</SelectItem>
          </SelectContent>
        </Select>

        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9 gap-1 text-xs text-muted-foreground">
            <X className="h-3 w-3" /> {t('archivePage.clearFilters')}
          </Button>
        )}
      </div>

      {stats && !loading && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
          {[
            { label: t('category.primary'), count: stats.primary_count, color: 'text-blue-600' },
            { label: t('category.notification'), count: stats.notification_count, color: 'text-amber-600' },
            { label: t('category.execution'), count: stats.execution_count, color: 'text-emerald-600' },
            { label: t('status.archived'), count: stats.archived_count, color: 'text-violet-600' },
          ].map((s, i) => (
            <div key={i} className="bg-background rounded-xl border border-border/40 px-4 py-3">
              <p className="text-xs text-muted-foreground">{s.label}</p>
              <p className={`text-2xl font-bold tabular-nums ${s.color}`}>{s.count}</p>
            </div>
          ))}
        </div>
      )}

      {years.length > 0 && !yearFilter && (
        <div className="flex flex-wrap gap-2 mb-4">
          {years.map(y => (
            <button
              key={y}
              onClick={() => setYearFilter(String(y))}
              className="px-3 py-1.5 rounded-lg border border-border/40 bg-background text-sm hover:bg-muted/40 hover:border-border transition-colors"
            >
              {t('archivePage.archivesYear')} {y}
            </button>
          ))}
        </div>
      )}

      <ArchiveCaseTable
        cases={cases}
        totalCount={totalCount}
        pageCount={pageCount}
        page={page}
        onPageChange={setPage}
        loading={loading}
        showArchiveButton={false}
        showUnarchiveButton
        showArchiveRef
        emptyMessage={t('archivePage.emptyCentral')}
        emptyIcon={<Archive className="h-10 w-10 text-muted-foreground/30" />}
      />
    </div>
  );
};

export default CentralArchive;
