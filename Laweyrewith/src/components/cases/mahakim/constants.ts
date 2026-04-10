import { Clock, Loader2, CheckCircle2, XCircle } from 'lucide-react';
import { createElement } from 'react';
import type { StatusConfig } from './types';

export const STATUS_CONFIG: Record<string, StatusConfig> = {
  pending: {
    label: 'En attente',
    icon: createElement(Clock, { className: 'h-3.5 w-3.5' }),
    color: 'text-amber-600',
  },
  scraping: {
    label: 'Récupération en cours...',
    icon: createElement(Loader2, { className: 'h-3.5 w-3.5 animate-spin' }),
    color: 'text-blue-600',
  },
  completed: {
    label: 'Terminé',
    icon: createElement(CheckCircle2, { className: 'h-3.5 w-3.5' }),
    color: 'text-emerald-600',
  },
  failed: {
    label: 'Échoué',
    icon: createElement(XCircle, { className: 'h-3.5 w-3.5' }),
    color: 'text-destructive',
  },
};
