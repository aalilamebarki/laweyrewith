import { useState, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Search, Bell } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import ArchiveCaseTable from '@/components/archive/ArchiveCaseTable';
import { useArchiveCases, useArchiveStats } from '@/hooks/useArchive';
import { useLanguage } from '@/context/LanguageContext';

const ArchiveNotification = () => {
  const { t } = useLanguage();
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => { setPage(1); }, [debouncedSearch]);

  const { cases, totalCount, pageCount, loading } = useArchiveCases({
    category: 'notification',
    search: debouncedSearch,
    page,
  });

  const { data: stats } = useArchiveStats();

  return (
    <div className="page-enter">
      <PageHeader
        title={t('archivePage.notificationTitle')}
        subtitle={`${t('archivePage.notificationSubtitle')}${stats?.notification_count ? ` — ${stats.notification_count} ${t('archivePage.cases')}` : ''}`}
        icon={<Bell className="h-5 w-5" />}
        actions={
          <div className="relative w-64">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={t('archivePage.search')}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="ps-9 h-9 text-sm"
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
        emptyMessage={t('archivePage.emptyNotification')}
        emptyIcon={<Bell className="h-10 w-10 text-muted-foreground/30" />}
      />
    </div>
  );
};

export default ArchiveNotification;
