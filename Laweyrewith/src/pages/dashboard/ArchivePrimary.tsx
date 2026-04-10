import { useState, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Search, Gavel } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import ArchiveCaseTable from '@/components/archive/ArchiveCaseTable';
import { useArchiveCases, useArchiveStats } from '@/hooks/useArchive';

const ArchivePrimary = () => {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => { setPage(1); }, [debouncedSearch]);

  const { cases, totalCount, pageCount, loading } = useArchiveCases({
    category: 'primary',
    search: debouncedSearch,
    page,
  });

  const { data: stats } = useArchiveStats();

  return (
    <div className="page-enter">
      <PageHeader
        title="Dossiers de première instance"
        subtitle={`Affaires en phase initiale${stats?.primary_count ? ` — ${stats.primary_count} dossier(s)` : ''}`}
        icon={<Gavel className="h-5 w-5" />}
        actions={
          <div className="relative w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Rechercher par nom ou numéro..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-9 h-9 text-sm"
            />
          </div>
        }
      />

      <ArchiveCaseTable
        cases={cases}
        totalCount={totalCount}
        pageCount={pageCount}
        page={page}
        onPageChange={setPage}
        loading={loading}
        showArchiveButton
        emptyMessage="Aucun dossier de première instance pour le moment"
        emptyIcon={<Gavel className="h-10 w-10 text-muted-foreground/30" />}
      />
    </div>
  );
};

export default ArchivePrimary;
