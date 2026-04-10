import { type LucideIcon } from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface SectionCardProps {
  title?: string;
  description?: string;
  icon?: LucideIcon;
  children: React.ReactNode;
  headerActions?: React.ReactNode;
  className?: string;
  contentClassName?: string;
  noPadding?: boolean;
}

export const SectionCard = ({
  title,
  description,
  icon: Icon,
  children,
  headerActions,
  className,
  contentClassName,
  noPadding = false,
}: SectionCardProps) => {
  const hasHeader = title || headerActions;

  return (
    <Card className={cn('shadow-none border-border/40 bg-background', className)}>
      {hasHeader && (
        <CardHeader className="pb-3 pt-4 px-4 flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {Icon && <Icon className="h-4 w-4 text-primary shrink-0" />}
            <div className="min-w-0">
              {title && <h3 className="text-sm font-semibold text-foreground truncate">{title}</h3>}
              {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
            </div>
          </div>
          {headerActions && (
            <div className="flex items-center gap-2 shrink-0">{headerActions}</div>
          )}
        </CardHeader>
      )}
      <CardContent className={cn(noPadding ? 'p-0' : 'px-4 pb-4', !hasHeader && 'pt-4', contentClassName)}>
        {children}
      </CardContent>
    </Card>
  );
};

export default SectionCard;
