import { Loader2 } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

interface LoadingStateProps {
  message?: string;
  className?: string;
}

export const LoadingSpinner = ({ message, className }: LoadingStateProps) => (
  <div className={cn('flex flex-col items-center justify-center py-16 gap-3', className)}>
    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground/50" />
    {message && <p className="text-sm text-muted-foreground">{message}</p>}
  </div>
);

interface TableSkeletonProps {
  rows?: number;
  cols?: number;
  className?: string;
}

export const TableSkeleton = ({ rows = 5, cols = 5, className }: TableSkeletonProps) => (
  <div className={cn('space-y-2', className)}>
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="flex gap-3">
        {Array.from({ length: cols }).map((_, j) => (
          <Skeleton key={j} className="h-8 flex-1 rounded-md" />
        ))}
      </div>
    ))}
  </div>
);

interface CardSkeletonProps {
  count?: number;
  className?: string;
}

export const CardSkeleton = ({ count = 3, className }: CardSkeletonProps) => (
  <div className={cn('grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4', className)}>
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="p-4 border border-border/40 rounded-lg space-y-3">
        <Skeleton className="h-4 w-2/3 rounded" />
        <Skeleton className="h-3 w-full rounded" />
        <Skeleton className="h-3 w-1/2 rounded" />
      </div>
    ))}
  </div>
);

export default LoadingSpinner;
