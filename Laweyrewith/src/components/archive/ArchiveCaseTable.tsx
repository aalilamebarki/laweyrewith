import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { PaginationBar } from '@/components/ui/pagination-bar';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator
} from '@/components/ui/dropdown-menu';
import { Archive, ArchiveRestore, FolderOpen, MoreHorizontal, Copy, CheckCircle2 } from 'lucide-react';
import { useArchiveCase, useUnarchiveCase, type CaseCategory } from '@/hooks/useArchive';
import { formatDateShort } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { useLanguage } from '@/context/LanguageContext';

interface CaseRow {
  id: string;
  title: string;
  case_number: string | null;
  case_type: string | null;
  court: string | null;
  status: string;
  case_category: string | null;
  is_archived: boolean;
  archived_at: string | null;
  archive_ref: string | null;
  opposing_party: string | null;
  created_at: string | null;
  clients: { full_name: string; phone: string | null } | null;
}

interface ArchiveCaseTableProps {
  cases: CaseRow[];
  totalCount: number;
  pageCount: number;
  page: number;
  onPageChange: (p: number) => void;
  loading: boolean;
  showArchiveButton?: boolean;
  showUnarchiveButton?: boolean;
  showArchiveRef?: boolean;
  emptyMessage: string;
  emptyIcon: React.ReactNode;
}

const STATUS_CLS: Record<string, string> = {
  active:   'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800',
  closed:   'bg-slate-50 text-slate-600 border-slate-200 dark:bg-slate-800/40 dark:text-slate-400 dark:border-slate-700',
  pending:  'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800',
  appealed: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/30 dark:text-blue-400 dark:border-blue-800',
  archived: 'bg-neutral-50 text-neutral-500 border-neutral-200 dark:bg-neutral-800/40 dark:text-neutral-400 dark:border-neutral-700',
};

const STATUS_KEYS: Record<string, string> = {
  active: 'status.active',
  closed: 'status.closed',
  pending: 'status.pending',
  appealed: 'status.appealed',
  archived: 'status.archived',
};

const ArchiveCaseTable = ({
  cases, totalCount, pageCount, page, onPageChange,
  loading, showArchiveButton = true, showUnarchiveButton = false,
  showArchiveRef = false, emptyMessage, emptyIcon,
}: ArchiveCaseTableProps) => {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const archiveMutation = useArchiveCase();
  const unarchiveMutation = useUnarchiveCase();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [confirmType, setConfirmType] = useState<'archive' | 'unarchive'>('archive');

  const handleConfirm = () => {
    if (!confirmId) return;
    if (confirmType === 'archive') archiveMutation.mutate(confirmId);
    else unarchiveMutation.mutate(confirmId);
    setConfirmId(null);
  };

  const copyRef = (ref: string) => {
    navigator.clipboard.writeText(ref);
    toast.success(t('archive.refCopied'));
  };

  if (loading) {
    return (
      <div className="space-y-2">
        {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
      </div>
    );
  }

  if (cases.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
        {emptyIcon}
        <p className="text-sm text-muted-foreground">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <>
      <div className="rounded-xl border border-border/40 bg-background overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent border-border/40">
              <TableHead className="text-start text-xs font-semibold text-muted-foreground w-[180px]">{t('archive.case')}</TableHead>
              <TableHead className="text-start text-xs font-semibold text-muted-foreground">{t('archive.client')}</TableHead>
              <TableHead className="text-start text-xs font-semibold text-muted-foreground hidden md:table-cell">{t('archive.court')}</TableHead>
              <TableHead className="text-start text-xs font-semibold text-muted-foreground hidden md:table-cell">{t('archive.opposingParty')}</TableHead>
              <TableHead className="text-start text-xs font-semibold text-muted-foreground hidden sm:table-cell">{t('archive.status')}</TableHead>
              {showArchiveRef && (
                <TableHead className="text-start text-xs font-semibold text-muted-foreground hidden lg:table-cell">{t('archive.archiveRef')}</TableHead>
              )}
              <TableHead className="text-start text-xs font-semibold text-muted-foreground w-[60px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {cases.map((c, i) => {
              const statusKey = STATUS_KEYS[c.status];
              const statusLabel = statusKey ? t(statusKey) : c.status;
              const statusCls = STATUS_CLS[c.status] ?? 'bg-muted text-muted-foreground border-border';
              return (
                <TableRow
                  key={c.id}
                  className={cn(
                    'cursor-pointer transition-colors border-border/30',
                    i % 2 === 0 ? 'bg-background' : 'bg-muted/20',
                    'hover:bg-muted/40'
                  )}
                  onClick={() => navigate(`/dashboard/cases/${c.id}`)}
                >
                  <TableCell className="py-3">
                    <div>
                      <p className="text-sm font-medium text-foreground truncate max-w-[180px]">{c.title || '—'}</p>
                      {c.case_number && (
                        <p className="text-[11px] text-muted-foreground mt-0.5 case-number-rtl">{c.case_number}</p>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="py-3">
                    <span className="text-sm text-foreground">{c.clients?.full_name ?? '—'}</span>
                  </TableCell>
                  <TableCell className="py-3 hidden md:table-cell">
                    <span className="text-sm text-muted-foreground truncate max-w-[140px] block">{c.court ?? '—'}</span>
                  </TableCell>
                  <TableCell className="py-3 hidden md:table-cell">
                    <span className="text-sm text-muted-foreground truncate max-w-[120px] block">{c.opposing_party ?? '—'}</span>
                  </TableCell>
                  <TableCell className="py-3 hidden sm:table-cell">
                    <Badge variant="outline" className={cn('text-[10px] font-medium border', statusCls)}>
                      {statusLabel}
                    </Badge>
                  </TableCell>
                  {showArchiveRef && (
                    <TableCell className="py-3 hidden lg:table-cell">
                      {c.archive_ref ? (
                        <button
                          onClick={(e) => { e.stopPropagation(); copyRef(c.archive_ref!); }}
                          className="flex items-center gap-1 text-xs font-mono text-primary hover:underline"
                        >
                          <Copy className="h-3 w-3" />
                          {c.archive_ref}
                        </button>
                      ) : '—'}
                    </TableCell>
                  )}
                  <TableCell className="py-3">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                        <Button variant="ghost" size="icon" className="h-8 w-8">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start" className="w-48">
                        <DropdownMenuItem onClick={(e) => { e.stopPropagation(); navigate(`/dashboard/cases/${c.id}`); }}>
                          <FolderOpen className="h-4 w-4 me-2" />
                          {t('archive.openCase')}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {showArchiveButton && (
                          <DropdownMenuItem
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmType('archive');
                              setConfirmId(c.id);
                            }}
                            className="text-amber-600"
                          >
                            <Archive className="h-4 w-4 me-2" />
                            {t('archive.sendToArchive')}
                          </DropdownMenuItem>
                        )}
                        {showUnarchiveButton && (
                          <DropdownMenuItem
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmType('unarchive');
                              setConfirmId(c.id);
                            }}
                            className="text-blue-600"
                          >
                            <ArchiveRestore className="h-4 w-4 me-2" />
                            {t('archive.unarchive')}
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {pageCount > 1 && (
        <div className="mt-4">
          <PaginationBar currentPage={page} totalPages={pageCount} onPageChange={onPageChange} />
        </div>
      )}

      <div className="text-xs text-muted-foreground mt-2">
        {t('archive.totalCases').replace('{count}', String(totalCount))}
      </div>

      <AlertDialog open={!!confirmId} onOpenChange={(v) => !v && setConfirmId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmType === 'archive' ? t('archive.confirmArchive') : t('archive.confirmUnarchive')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmType === 'archive' ? t('archive.archiveDesc') : t('archive.unarchiveDesc')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('archive.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirm}>
              {confirmType === 'archive' ? t('archive.archiveAction') : t('archive.restoreAction')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default ArchiveCaseTable;
