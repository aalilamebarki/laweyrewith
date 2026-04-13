import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/context/LanguageContext';

const CASE_STATUS_STYLES: Record<string, string> = {
  active:    'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800',
  closed:    'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/60 dark:text-slate-400 dark:border-slate-700',
  pending:   'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800',
  appealed:  'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800',
  archived:  'bg-neutral-100 text-neutral-500 border-neutral-200 dark:bg-neutral-800/60 dark:text-neutral-400 dark:border-neutral-700',
  won:       'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800',
  lost:      'bg-red-100 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-800',
  suspended: 'bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-400 dark:border-orange-800',
};

const CASE_STATUS_LABELS: Record<string, { ar: string; fr: string }> = {
  active:    { ar: 'نشيط',    fr: 'Actif' },
  closed:    { ar: 'مغلق',    fr: 'Clôturé' },
  pending:   { ar: 'معلق',    fr: 'En attente' },
  appealed:  { ar: 'استئناف',  fr: 'Appel' },
  archived:  { ar: 'مؤرشف',   fr: 'Archivé' },
  won:       { ar: 'رابح',    fr: 'Gagnée' },
  lost:      { ar: 'خاسر',    fr: 'Perdue' },
  suspended: { ar: 'موقوف',   fr: 'Suspendue' },
};

export const CaseStatusBadge = ({ status, className }: { status: string; className?: string }) => {
  const { language } = useLanguage();
  const style = CASE_STATUS_STYLES[status] || 'bg-muted text-muted-foreground border-border';
  const labels = CASE_STATUS_LABELS[status];
  const label = labels ? (language === 'ar' ? labels.ar : labels.fr) : status;
  return (
    <Badge variant="outline" className={cn('text-[11px] font-medium border', style, className)}>
      {label}
    </Badge>
  );
};

const TASK_STATUS_STYLES: Record<string, string> = {
  new:         'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800',
  in_progress: 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800',
  completed:   'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800',
  overdue:     'bg-red-100 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-800',
  cancelled:   'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
  done:        'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800',
  pending:     'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800',
};

const TASK_STATUS_LABELS: Record<string, { ar: string; fr: string }> = {
  new:         { ar: 'جديدة',     fr: 'Nouvelle' },
  in_progress: { ar: 'جارية',     fr: 'En cours' },
  completed:   { ar: 'مكتملة',    fr: 'Terminée' },
  overdue:     { ar: 'متأخرة',    fr: 'En retard' },
  cancelled:   { ar: 'ملغاة',     fr: 'Annulée' },
  done:        { ar: 'منجزة',     fr: 'Effectuée' },
  pending:     { ar: 'معلقة',     fr: 'En attente' },
};

export const TaskStatusBadge = ({ status, className }: { status: string; className?: string }) => {
  const { language } = useLanguage();
  const style = TASK_STATUS_STYLES[status] || 'bg-muted text-muted-foreground border-border';
  const labels = TASK_STATUS_LABELS[status];
  const label = labels ? (language === 'ar' ? labels.ar : labels.fr) : status;
  return (
    <Badge variant="outline" className={cn('text-[11px] font-medium border', style, className)}>
      {label}
    </Badge>
  );
};

const TASK_PRIORITY_STYLES: Record<string, string> = {
  urgent: 'bg-red-100 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-800',
  high:   'bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-400 dark:border-orange-800',
  medium: 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800',
  low:    'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
};

const TASK_PRIORITY_LABELS: Record<string, { ar: string; fr: string }> = {
  urgent: { ar: 'عاجلة',   fr: 'Urgent' },
  high:   { ar: 'عالية',   fr: 'Haute' },
  medium: { ar: 'متوسطة',  fr: 'Moyenne' },
  low:    { ar: 'منخفضة',  fr: 'Basse' },
};

export const TaskPriorityBadge = ({ priority, className }: { priority: string; className?: string }) => {
  const { language } = useLanguage();
  const style = TASK_PRIORITY_STYLES[priority] || 'bg-muted text-muted-foreground border-border';
  const labels = TASK_PRIORITY_LABELS[priority];
  const label = labels ? (language === 'ar' ? labels.ar : labels.fr) : priority;
  return (
    <Badge variant="outline" className={cn('text-[11px] font-medium border', style, className)}>
      {label}
    </Badge>
  );
};

const SESSION_STATUS_STYLES: Record<string, string> = {
  today:    'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800',
  upcoming: 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800',
  past:     'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
};

const SESSION_STATUS_LABELS: Record<string, { ar: string; fr: string }> = {
  today:    { ar: 'اليوم',    fr: "Aujourd'hui" },
  upcoming: { ar: 'قادمة',    fr: 'À venir' },
  past:     { ar: 'ماضية',    fr: 'Passée' },
};

export const SessionStatusBadge = ({ sessionDate, className }: { sessionDate: string; className?: string }) => {
  const { language } = useLanguage();
  const today = new Date().toISOString().split('T')[0];
  const type: 'today' | 'upcoming' | 'past' =
    sessionDate === today ? 'today' : sessionDate > today ? 'upcoming' : 'past';
  const style = SESSION_STATUS_STYLES[type];
  const labels = SESSION_STATUS_LABELS[type];
  const label = labels ? (language === 'ar' ? labels.ar : labels.fr) : type;
  return (
    <Badge variant="outline" className={cn('text-[11px] font-medium border', style, className)}>
      {label}
    </Badge>
  );
};

export const PAYMENT_METHOD_META: Record<string, { label: string; className: string }> = {
  cash:     { label: 'Espèces',           className: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-800' },
  check:    { label: 'Chèque',            className: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800' },
  transfer: { label: 'Virement bancaire', className: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-900/30 dark:text-violet-400 dark:border-violet-800' },
  card:     { label: 'Carte bancaire',    className: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-800' },
};

const PAYMENT_METHOD_LABELS: Record<string, { ar: string; fr: string }> = {
  cash:     { ar: 'نقداً',          fr: 'Espèces' },
  check:    { ar: 'شيك',           fr: 'Chèque' },
  transfer: { ar: 'تحويل بنكي',    fr: 'Virement bancaire' },
  card:     { ar: 'بطاقة بنكية',   fr: 'Carte bancaire' },
};

export const PaymentMethodBadge = ({ method, className }: { method: string; className?: string }) => {
  const { language } = useLanguage();
  const m = PAYMENT_METHOD_META[method] || { label: method || '—', className: 'bg-muted text-muted-foreground border-border' };
  const labels = PAYMENT_METHOD_LABELS[method];
  const label = labels ? (language === 'ar' ? labels.ar : labels.fr) : (method || '—');
  return (
    <Badge variant="outline" className={cn('text-[11px] font-medium border', m.className, className)}>
      {label}
    </Badge>
  );
};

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
