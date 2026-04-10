import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { MoreHorizontal, Pencil, Trash2, Eye, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ActionItem {
  label: string;
  icon?: LucideIcon;
  onClick: () => void;
  variant?: 'default' | 'destructive';
  disabled?: boolean;
  separator?: boolean;
}

interface ActionMenuProps {
  items: ActionItem[];
  triggerClassName?: string;
  align?: 'start' | 'center' | 'end';
}

export const ActionMenu = ({ items, triggerClassName, align = 'end' }: ActionMenuProps) => {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn('h-7 w-7 shrink-0', triggerClassName)}
          onClick={e => e.stopPropagation()}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-44 text-sm">
        {items.map((item, i) => (
          <div key={i}>
            {item.separator && i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem
              onClick={e => { e.stopPropagation(); item.onClick(); }}
              disabled={item.disabled}
              className={cn(
                'gap-2 text-xs cursor-pointer',
                item.variant === 'destructive' && 'text-destructive focus:text-destructive focus:bg-destructive/10'
              )}
            >
              {item.icon && <item.icon className="h-3.5 w-3.5" />}
              {item.label}
            </DropdownMenuItem>
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

interface QuickActionsProps {
  onView?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  viewLabel?: string;
  editLabel?: string;
  deleteLabel?: string;
  className?: string;
}

export const QuickActions = ({
  onView,
  onEdit,
  onDelete,
  viewLabel = 'Voir',
  editLabel = 'Modifier',
  deleteLabel = 'Supprimer',
  className,
}: QuickActionsProps) => {
  const items: ActionItem[] = [
    ...(onView ? [{ label: viewLabel, icon: Eye, onClick: onView }] : []),
    ...(onEdit ? [{ label: editLabel, icon: Pencil, onClick: onEdit }] : []),
    ...(onDelete ? [{ label: deleteLabel, icon: Trash2, onClick: onDelete, variant: 'destructive' as const, separator: !!onEdit || !!onView }] : []),
  ];
  return <ActionMenu items={items} triggerClassName={className} />;
};

export default ActionMenu;
