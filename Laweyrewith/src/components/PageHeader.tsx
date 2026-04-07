import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  compact?: boolean;
}

const PageHeader = ({ title, subtitle, icon, actions, className, compact = false }: PageHeaderProps) => (
  <div className={cn(
    'flex flex-col sm:flex-row sm:items-center justify-between gap-3',
    compact ? 'mb-4' : 'mb-5',
    className
  )}>
    <div className="flex items-center gap-3 min-w-0">
      {icon && (
        <div className="h-9 w-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0 text-primary">
          {icon}
        </div>
      )}
      <div className="min-w-0">
        <h1 className={cn('font-bold text-foreground tracking-tight truncate', compact ? 'text-base' : 'text-xl')}>
          {title}
        </h1>
        {subtitle && (
          <p className="text-xs text-muted-foreground mt-0.5 truncate">{subtitle}</p>
        )}
      </div>
    </div>

    {actions && (
      <div className="flex items-center gap-2 shrink-0 flex-wrap">
        {actions}
      </div>
    )}
  </div>
);

export default PageHeader;
