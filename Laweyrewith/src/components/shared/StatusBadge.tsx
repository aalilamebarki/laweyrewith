import { cn } from '@/lib/utils';
import { useLanguage } from '@/context/LanguageContext';

const CASE_STATUS_STYLES: Record<string, string> = {
  active:    'bg-[#F0F6F2] text-[#3D7A55] border-[#3D7A55]/30 dark:bg-[#1F5A4E]/20 dark:text-[#98D2C3] dark:border-[#3D7A55]/40',
  closed:    'bg-[#ECEEF3] text-[#5B6169] border-[#E3DFD6] dark:bg-[#24282D] dark:text-[#8A929B] dark:border-[#2A2E33]',
  pending:   'bg-[#FBF6EE] text-[#B7832F] border-[#B7832F]/30 dark:bg-[#A47E35]/20 dark:text-[#FFDEA8] dark:border-[#B7832F]/40',
  appealed:  'bg-[#EFF4F8] text-[#3F6A8A] border-[#3F6A8A]/30 dark:bg-[#3F6A8A]/20 dark:text-[#A8C8E4] dark:border-[#3F6A8A]/40',
  archived:  'bg-[#ECEEF3] text-[#5B6169] border-[#E3DFD6] dark:bg-[#24282D] dark:text-[#8A929B] dark:border-[#2A2E33]',
  won:       'bg-[#F0F6F2] text-[#3D7A55] border-[#3D7A55]/30 dark:bg-[#1F5A4E]/20 dark:text-[#98D2C3] dark:border-[#3D7A55]/40',
  lost:      'bg-[#FAF0EF] text-[#A8443B] border-[#A8443B]/30 dark:bg-[#A8443B]/20 dark:text-[#FFDAD6] dark:border-[#A8443B]/40',
  suspended: 'bg-[#FBF6EE] text-[#B7832F] border-[#B7832F]/30 dark:bg-[#A47E35]/20 dark:text-[#FFDEA8] dark:border-[#B7832F]/40',
};

const CASE_STATUS_LABELS: Record<string, { ar: string; fr: string }> = {
  active:    { ar: 'نافذ / جاري',  fr: 'En cours' },
  closed:    { ar: 'مغلق',         fr: 'Clôturé' },
  pending:   { ar: 'قيد المراجعة', fr: 'En attente' },
  appealed:  { ar: 'مستأنف',       fr: 'Appel interjeté' },
  archived:  { ar: 'مؤرشف',        fr: 'Archivé' },
  won:       { ar: 'حكم مكتسب',    fr: 'Gagnée' },
  lost:      { ar: 'مرفوض',        fr: 'Rejetée' },
  suspended: { ar: 'موقوف مؤقتا', fr: 'Suspendue' },
};

export const CaseStatusBadge = ({ status, className }: { status: string; className?: string }) => {
  const { lang } = useLanguage();
  const style = CASE_STATUS_STYLES[status] || 'bg-[#ECEEF3] text-[#5B6169] border-[#E3DFD6]';
  const labels = CASE_STATUS_LABELS[status];
  const label = labels ? (lang === 'ar' ? labels.ar : labels.fr) : status;
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-semibold border tracking-wide uppercase font-tabular', style, className)}>
      {label}
    </span>
  );
};

const TASK_STATUS_STYLES: Record<string, string> = {
  new:         'bg-[#EFF4F8] text-[#3F6A8A] border-[#3F6A8A]/30 dark:bg-[#3F6A8A]/20 dark:text-[#A8C8E4]',
  in_progress: 'bg-[#FBF6EE] text-[#B7832F] border-[#B7832F]/30 dark:bg-[#A47E35]/20 dark:text-[#FFDEA8]',
  completed:   'bg-[#F0F6F2] text-[#3D7A55] border-[#3D7A55]/30 dark:bg-[#1F5A4E]/20 dark:text-[#98D2C3]',
  overdue:     'bg-[#FAF0EF] text-[#A8443B] border-[#A8443B]/30 dark:bg-[#A8443B]/20 dark:text-[#FFDAD6]',
  cancelled:   'bg-[#ECEEF3] text-[#5B6169] border-[#E3DFD6] dark:bg-[#24282D] dark:text-[#8A929B]',
  done:        'bg-[#F0F6F2] text-[#3D7A55] border-[#3D7A55]/30 dark:bg-[#1F5A4E]/20 dark:text-[#98D2C3]',
  pending:     'bg-[#FBF6EE] text-[#B7832F] border-[#B7832F]/30 dark:bg-[#A47E35]/20 dark:text-[#FFDEA8]',
};

const TASK_STATUS_LABELS: Record<string, { ar: string; fr: string }> = {
  new:         { ar: 'جديدة',     fr: 'Nouvelle' },
  in_progress: { ar: 'قيد الإجراء', fr: 'En cours' },
  completed:   { ar: 'مكتملة',    fr: 'Terminée' },
  overdue:     { ar: 'تجاوز الأجل', fr: 'Échue' },
  cancelled:   { ar: 'ملغاة',     fr: 'Annulée' },
  done:        { ar: 'منجزة',     fr: 'Effectuée' },
  pending:     { ar: 'معلقة',     fr: 'En attente' },
};

export const TaskStatusBadge = ({ status, className }: { status: string; className?: string }) => {
  const { lang } = useLanguage();
  const style = TASK_STATUS_STYLES[status] || 'bg-[#ECEEF3] text-[#5B6169] border-[#E3DFD6]';
  const labels = TASK_STATUS_LABELS[status];
  const label = labels ? (lang === 'ar' ? labels.ar : labels.fr) : status;
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-semibold border tracking-wide uppercase font-tabular', style, className)}>
      {label}
    </span>
  );
};

const TASK_PRIORITY_STYLES: Record<string, string> = {
  urgent: 'bg-[#FAF0EF] text-[#A8443B] border-[#A8443B]/30',
  high:   'bg-[#FBF6EE] text-[#B7832F] border-[#B7832F]/30',
  medium: 'bg-[#EFF4F8] text-[#3F6A8A] border-[#3F6A8A]/30',
  low:    'bg-[#ECEEF3] text-[#5B6169] border-[#E3DFD6]',
};

const TASK_PRIORITY_LABELS: Record<string, { ar: string; fr: string }> = {
  urgent: { ar: 'استعجالي', fr: 'Urgent' },
  high:   { ar: 'أولوية قصوى', fr: 'Haute' },
  medium: { ar: 'عادية',   fr: 'Moyenne' },
  low:    { ar: 'إجرائية', fr: 'Basse' },
};

export const TaskPriorityBadge = ({ priority, className }: { priority: string; className?: string }) => {
  const { lang } = useLanguage();
  const style = TASK_PRIORITY_STYLES[priority] || 'bg-[#ECEEF3] text-[#5B6169] border-[#E3DFD6]';
  const labels = TASK_PRIORITY_LABELS[priority];
  const label = labels ? (lang === 'ar' ? labels.ar : labels.fr) : priority;
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-semibold border tracking-wide uppercase font-tabular', style, className)}>
      {label}
    </span>
  );
};

const SESSION_STATUS_STYLES: Record<string, string> = {
  today:    'bg-[#FAF0EF] text-[#A8443B] border-[#A8443B]/30',
  upcoming: 'bg-[#F0F6F2] text-[#3D7A55] border-[#3D7A55]/30',
  past:     'bg-[#ECEEF3] text-[#5B6169] border-[#E3DFD6]',
};

const SESSION_STATUS_LABELS: Record<string, { ar: string; fr: string }> = {
  today:    { ar: 'جلسة اليوم', fr: "Aujourd'hui" },
  upcoming: { ar: 'جلسة قادمة', fr: 'À venir' },
  past:     { ar: 'جلسة سابقة', fr: 'Passée' },
};

export const SessionStatusBadge = ({ sessionDate, className }: { sessionDate: string; className?: string }) => {
  const { lang } = useLanguage();
  const today = new Date().toISOString().slice(0, 10);
  const key = sessionDate === today ? 'today' : sessionDate > today ? 'upcoming' : 'past';
  const style = SESSION_STATUS_STYLES[key];
  const label = lang === 'ar' ? SESSION_STATUS_LABELS[key].ar : SESSION_STATUS_LABELS[key].fr;
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-semibold border tracking-wide uppercase font-tabular', style, className)}>
      {label}
    </span>
  );
};

export const PAYMENT_METHOD_META: Record<string, { label: { ar: string; fr: string }; className: string }> = {
  cash:     { label: { ar: 'نقدا',       fr: 'Espèces' },   className: 'bg-[#F0F6F2] text-[#3D7A55] border-[#3D7A55]/30' },
  check:    { label: { ar: 'شيك بنكي',   fr: 'Chèque' },    className: 'bg-[#EFF4F8] text-[#3F6A8A] border-[#3F6A8A]/30' },
  transfer: { label: { ar: 'تحويل بنكي', fr: 'Virement' },  className: 'bg-[#FBF6EE] text-[#B7832F] border-[#B7832F]/30' },
  card:     { label: { ar: 'بطاقة مصرفية', fr: 'Carte' },     className: 'bg-[#ECEEF3] text-[#5B6169] border-[#E3DFD6]' },
};

export const PaymentMethodBadge = ({ method, className }: { method: string; className?: string }) => {
  const { lang } = useLanguage();
  const meta = PAYMENT_METHOD_META[method] || { label: { ar: method, fr: method }, className: 'bg-[#ECEEF3] text-[#5B6169] border-[#E3DFD6]' };
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-semibold border tracking-wide uppercase font-tabular', meta.className, className)}>
      {lang === 'ar' ? meta.label.ar : meta.label.fr}
    </span>
  );
};

export const GenericStatusBadge = ({
  label,
  variant = 'default',
  className,
}: {
  label: string;
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info';
  className?: string;
}) => {
  const styles: Record<string, string> = {
    default: 'bg-[#ECEEF3] text-[#5B6169] border-[#E3DFD6] dark:bg-[#24282D] dark:text-[#8A929B]',
    success: 'bg-[#F0F6F2] text-[#3D7A55] border-[#3D7A55]/30 dark:bg-[#1F5A4E]/20 dark:text-[#98D2C3]',
    warning: 'bg-[#FBF6EE] text-[#B7832F] border-[#B7832F]/30 dark:bg-[#A47E35]/20 dark:text-[#FFDEA8]',
    danger:  'bg-[#FAF0EF] text-[#A8443B] border-[#A8443B]/30 dark:bg-[#A8443B]/20 dark:text-[#FFDAD6]',
    info:    'bg-[#EFF4F8] text-[#3F6A8A] border-[#3F6A8A]/30 dark:bg-[#3F6A8A]/20 dark:text-[#A8C8E4]',
  };
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded-[4px] text-[11px] font-semibold border tracking-wide uppercase font-tabular', styles[variant] || styles.default, className)}>
      {label}
    </span>
  );
};

