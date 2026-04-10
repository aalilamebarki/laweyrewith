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
    'flex flex-col sm:flex-row sm:items-center justify-between gap-4 page-enter',
    compact ? 'mb-4' : 'mb-6',
    className
  )}>
    <div className="min-w-0">
      <div className="flex items-center gap-2.5">
        {icon && (
          <span className="text-primary shrink-0">{icon}</span>
        )}
        <h1 className={cn(
          'font-bold text-foreground tracking-tight',
          compact ? 'text-lg' : 'text-2xl'
        )}>
          {title}
        </h1>
      </div>
      {subtitle && (
        <p className="text-sm text-muted-foreground mt-1">{subtitle}</p>
      )}
    </div>

    {actions && (
      <div className="flex items-center gap-2 shrink-0 flex-wrap">
        {actions}
      </div>
    )}
  </div>
);

export default PageHeader;
