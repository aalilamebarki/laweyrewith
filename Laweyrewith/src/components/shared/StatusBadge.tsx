import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

// ─── Case Status ─────────────────────────────────────────────────────────────

const CASE_STATUS_MAP: Record<string, { label: string; className: string }> = {
  active:   { label: 'Actif',      className: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800' },
  closed:   { label: 'Clôturé',    className: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/60 dark:text-slate-400 dark:border-slate-700' },
  pending:  { label: 'En attente', className: 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800' },
  appealed: { label: 'Appel',      className: 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800' },
  archived: { label: 'Archivé',    className: 'bg-neutral-100 text-neutral-500 border-neutral-200 dark:bg-neutral-800/60 dark:text-neutral-400 dark:border-neutral-700' },
  won:      { label: 'Gagnée',     className: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800' },
  lost:     { label: 'Perdue',     className: 'bg-red-100 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-800' },
  suspended:{ label: 'Suspendue',  className: 'bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-400 dark:border-orange-800' },
};

export const CaseStatusBadge = ({ status, className }: { status: string; className?: string }) => {
  const s = CASE_STATUS_MAP[status] || { label: status, className: 'bg-muted text-muted-foreground border-border' };
  return (
    <Badge variant="outline" className={cn('text-[11px] font-medium border', s.className, className)}>
      {s.label}
    </Badge>
  );
};

// ─── Task Status ──────────────────────────────────────────────────────────────

const TASK_STATUS_MAP: Record<string, { label: string; className: string }> = {
  new:         { label: 'Nouvelle',    className: 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800' },
  in_progress: { label: 'En cours',   className: 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800' },
  completed:   { label: 'Terminée',   className: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800' },
  overdue:     { label: 'En retard',  className: 'bg-red-100 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-800' },
  cancelled:   { label: 'Annulée',    className: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700' },
  done:        { label: 'Effectuée',  className: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800' },
  pending:     { label: 'En attente', className: 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800' },
};

export const TaskStatusBadge = ({ status, className }: { status: string; className?: string }) => {
  const s = TASK_STATUS_MAP[status] || { label: status, className: 'bg-muted text-muted-foreground border-border' };
  return (
    <Badge variant="outline" className={cn('text-[11px] font-medium border', s.className, className)}>
      {s.label}
    </Badge>
  );
};

// ─── Task Priority ────────────────────────────────────────────────────────────

const TASK_PRIORITY_MAP: Record<string, { label: string; className: string }> = {
  urgent: { label: 'Urgent',  className: 'bg-red-100 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-800' },
  high:   { label: 'Haute',   className: 'bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-400 dark:border-orange-800' },
  medium: { label: 'Moyenne', className: 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800' },
  low:    { label: 'Basse',   className: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700' },
};

export const TaskPriorityBadge = ({ priority, className }: { priority: string; className?: string }) => {
  const p = TASK_PRIORITY_MAP[priority] || { label: priority, className: 'bg-muted text-muted-foreground border-border' };
  return (
    <Badge variant="outline" className={cn('text-[11px] font-medium border', p.className, className)}>
      {p.label}
    </Badge>
  );
};

// ─── Session Status ───────────────────────────────────────────────────────────

const SESSION_STATUS_MAP: Record<'today' | 'upcoming' | 'past', { label: string; className: string }> = {
  today:    { label: "Aujourd'hui", className: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800' },
  upcoming: { label: 'À venir',     className: 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800' },
  past:     { label: 'Passée',      className: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700' },
};

export const SessionStatusBadge = ({ sessionDate, className }: { sessionDate: string; className?: string }) => {
  const today = new Date().toISOString().split('T')[0];
  const type: 'today' | 'upcoming' | 'past' =
    sessionDate === today ? 'today' : sessionDate > today ? 'upcoming' : 'past';
  const s = SESSION_STATUS_MAP[type];
  return (
    <Badge variant="outline" className={cn('text-[11px] font-medium border', s.className, className)}>
      {s.label}
    </Badge>
  );
};

// ─── Payment Method ───────────────────────────────────────────────────────────

export const PAYMENT_METHOD_META: Record<string, { label: string; className: string }> = {
  cash:     { label: 'Espèces',           className: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-800' },
  check:    { label: 'Chèque',            className: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800' },
  transfer: { label: 'Virement bancaire', className: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-900/30 dark:text-violet-400 dark:border-violet-800' },
  card:     { label: 'Carte bancaire',    className: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-800' },
};

export const PaymentMethodBadge = ({ method, className }: { method: string; className?: string }) => {
  const m = PAYMENT_METHOD_META[method] || { label: method || '—', className: 'bg-muted text-muted-foreground border-border' };
  return (
    <Badge variant="outline" className={cn('text-[11px] font-medium border', m.className, className)}>
      {m.label}
    </Badge>
  );
};

// ─── Generic Status Badge ─────────────────────────────────────────────────────

export const GenericStatusBadge = ({
  label,
  className,
}: {
  label: string;
  className?: string;
}) => (
  <Badge variant="outline" className={cn('text-[11px] font-medium border bg-muted text-muted-foreground border-border', className)}>
    {label}
  </Badge>
);
