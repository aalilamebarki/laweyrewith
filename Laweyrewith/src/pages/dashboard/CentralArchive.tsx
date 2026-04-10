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

const categoryOptions = [
  { value: 'all', label: 'Tous' },
  { value: 'primary', label: 'Première instance' },
  { value: 'notification', label: 'Notification' },
  { value: 'execution', label: 'Exécution' },
];

const CentralArchive = () => {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput), 300);
    return () => clearTimeout(t);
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
      toast.success('Rapport téléchargé');
    } catch {
      toast.error('Erreur lors de l\'exportation du rapport');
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
        title="Archive centrale"
        subtitle={`Tous les dossiers archivés${stats?.archived_count ? ` — ${stats.archived_count} dossier(s)` : ''}`}
        icon={<Archive className="h-5 w-5" />}
        actions={
          <Button
            onClick={handleExport}
            disabled={exporting}
            variant="outline"
            className="gap-2 h-9 text-sm"
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
            Exporter Excel
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-3 mb-5">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Rechercher par nom, numéro ou référence..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-9 h-9 text-sm"
          />
        </div>

        <Select value={yearFilter} onValueChange={setYearFilter}>
          <SelectTrigger className="w-36 h-9 text-sm">
            <SelectValue placeholder="Année" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toutes les années</SelectItem>
            {years.map(y => (
              <SelectItem key={y} value={String(y)}>{y}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="w-36 h-9 text-sm">
            <SelectValue placeholder="Type" />
          </SelectTrigger>
          <SelectContent>
            {categoryOptions.map(o => (
              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9 gap-1 text-xs text-muted-foreground">
            <X className="h-3 w-3" /> Effacer
          </Button>
        )}
      </div>

      {stats && !loading && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
          {[
            { label: 'Première instance', count: stats.primary_count, color: 'text-blue-600' },
            { label: 'Notification', count: stats.notification_count, color: 'text-amber-600' },
            { label: 'Exécution', count: stats.execution_count, color: 'text-emerald-600' },
            { label: 'Archivé', count: stats.archived_count, color: 'text-violet-600' },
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
              Archives {y}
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
        emptyMessage="Aucun dossier archivé pour le moment"
        emptyIcon={<Archive className="h-10 w-10 text-muted-foreground/30" />}
      />
    </div>
  );
};

export default CentralArchive;
