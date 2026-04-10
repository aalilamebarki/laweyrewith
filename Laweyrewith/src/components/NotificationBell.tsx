import { useState, useEffect, useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell, CheckCheck, Scale, Calendar, AlertCircle,
  ArrowRight, Inbox, Sparkles, Clock, X,
} from 'lucide-react';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { apiGet, apiPut } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow, isToday, isYesterday, isThisWeek } from 'date-fns';
import { fr } from 'date-fns/locale';
import { cn } from '@/lib/utils';

interface Notification {
  id: string;
  case_id: string;
  session_id: string;
  message: string;
  is_read: boolean;
  created_at: string;
}
type Group = { label: string; items: Notification[] };

const relTime = (s: string) =>
  formatDistanceToNow(new Date(s), { locale: fr, addSuffix: true });

function groupNotifs(ns: Notification[]): Group[] {
  const today: Notification[] = [], yesterday: Notification[] = [],
        week: Notification[]  = [], older: Notification[]    = [];
  for (const n of ns) {
    const d = new Date(n.created_at);
    if (isToday(d))         today.push(n);
    else if (isYesterday(d)) yesterday.push(n);
    else if (isThisWeek(d))  week.push(n);
    else                     older.push(n);
  }
  const out: Group[] = [];
  if (today.length)     out.push({ label: "Aujourd'hui",   items: today });
  if (yesterday.length) out.push({ label: 'Hier',           items: yesterday });
  if (week.length)      out.push({ label: 'Cette semaine',  items: week });
  if (older.length)     out.push({ label: 'Plus ancien',    items: older });
  return out;
}

function notifMeta(msg: string) {
  if (msg.includes('جلسة') || msg.includes('موعد') || msg.includes('audience') || msg.includes('date'))
    return { Icon: Calendar,     gradient: 'from-blue-500 to-cyan-400',    ring: 'ring-blue-200 dark:ring-blue-800',    tag: 'Audience'  };
  if (msg.includes('قضية') || msg.includes('ملف') || msg.includes('dossier') || msg.includes('affaire'))
    return { Icon: Scale,        gradient: 'from-emerald-500 to-teal-400', ring: 'ring-emerald-200 dark:ring-emerald-800', tag: 'Dossier' };
  return   { Icon: AlertCircle,  gradient: 'from-violet-500 to-purple-400',ring: 'ring-violet-200 dark:ring-violet-800', tag: 'Alerte' };
}

/* ═══════════════════════════════════════════════════════════════ */
const NotificationBell = () => {
  const { user }   = useAuth();
  const navigate   = useNavigate();
  const [notifs, setNotifs]     = useState<Notification[]>([]);
  const [open, setOpen]         = useState(false);
  const [loading, setLoading]   = useState(false);

  const loadNotifs = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const { data } = await apiGet<{ data: Notification[] }>('/api/crud/notifications');
      if (data) setNotifs(data);
    } catch { /* ignore */ }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadNotifs();
    const iv = setInterval(loadNotifs, 60_000);
    return () => clearInterval(iv);
  }, [loadNotifs]);

  const unread  = notifs.filter(n => !n.is_read).length;
  const groups  = groupNotifs(notifs);

  const markOne = async (id: string) => {
    await apiPut(`/api/crud/notifications/${id}/read`, {});
    setNotifs(p => p.map(n => n.id === id ? { ...n, is_read: true } : n));
  };
  const markAll = async () => {
    if (!user) return;
    const ids = notifs.filter(n => !n.is_read).map(n => n.id);
    if (!ids.length) return;
    await apiPut('/api/crud/notifications/mark-read', { ids });
    setNotifs(p => p.map(n => ({ ...n, is_read: true })));
  };
  const handleClick = (n: Notification) => {
    markOne(n.id);
    setOpen(false);
    navigate(`/dashboard/cases/${n.case_id}`, { state: { openAddSession: true } });
  };

  /* ── Bell button ── */
  return (
    <>
      <motion.button
        whileTap={{ scale: 0.88 }}
        whileHover={{ scale: 1.1 }}
        onClick={() => setOpen(true)}
        aria-label="Notifications"
        className="relative h-9 w-9 flex items-center justify-center rounded-xl focus:outline-none"
      >
        <motion.div
          animate={unread > 0 ? { rotate: [0, -15, 15, -10, 10, 0] } : {}}
          transition={{ duration: 0.55, repeat: Infinity, repeatDelay: 4 }}
        >
          <Bell className={cn('h-[22px] w-[22px] transition-colors',
            unread > 0 ? 'text-primary fill-primary/15' : 'text-muted-foreground')} />
        </motion.div>
        <AnimatePresence>
          {unread > 0 && (
            <motion.span
              key="badge"
              initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}
              className="absolute -top-1 -right-1 h-[18px] min-w-[18px] px-[3px] rounded-full
                         bg-gradient-to-br from-rose-500 to-pink-600 text-white
                         text-[9px] font-bold flex items-center justify-center
                         shadow ring-2 ring-background"
            >
              {unread > 9 ? '9+' : unread}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>

      {/* ── Sheet drawer ── */}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="right"
          className="p-0 w-full sm:max-w-sm flex flex-col gap-0 overflow-hidden"
          style={{ direction: 'ltr' }}
        >
          <SheetTitle className="sr-only">Notifications</SheetTitle>

          {/* ── Gradient header ── */}
          <div className="relative flex-shrink-0 overflow-hidden px-5 pt-6 pb-4
                          bg-gradient-to-br from-primary/90 via-primary to-indigo-700">
            <div className="pointer-events-none absolute -top-8 -right-8 h-32 w-32 rounded-full bg-white/10 blur-2xl" />
            <div className="pointer-events-none absolute top-2 left-4 h-16 w-16 rounded-full bg-white/10 blur-xl" />

            <div className="relative flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-yellow-300" />
                  <h2 className="text-white font-bold text-lg leading-none">Notifications</h2>
                </div>
                <p className="text-white/60 text-xs mt-1">
                  {unread > 0 ? `${unread} non lu(s)` : 'Tout est à jour ✓'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {unread > 0 && (
                  <button
                    onClick={markAll}
                    className="flex items-center gap-1.5 text-xs bg-white/15 hover:bg-white/25
                               text-white rounded-full px-3 py-1.5 transition-colors"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Tout marquer
                  </button>
                )}
                <button
                  onClick={() => setOpen(false)}
                  className="h-8 w-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
                >
                  <X className="h-4 w-4 text-white" />
                </button>
              </div>
            </div>

            {/* tab pills */}
            <div className="flex gap-2 mt-4">
              <span className="text-xs px-3 py-1 rounded-full font-medium bg-white text-primary">
                Tous ({notifs.length})
              </span>
              <span className="text-xs px-3 py-1 rounded-full font-medium bg-white/20 text-white/80">
                Non lus ({unread})
              </span>
            </div>
          </div>

          {/* ── Scrollable list ── */}
          <div className="flex-1 overflow-y-auto bg-background" style={{ WebkitOverflowScrolling: 'touch' }}>
            {/* Loading shimmer */}
            {loading && notifs.length === 0 && (
              <div className="p-4 space-y-3">
                {[1, 2, 3].map(i => (
                  <div key={i} className="flex gap-3 animate-pulse">
                    <div className="h-12 w-12 rounded-2xl bg-muted flex-shrink-0" />
                    <div className="flex-1 space-y-2 pt-1">
                      <div className="h-3 bg-muted rounded-full w-3/4" />
                      <div className="h-3 bg-muted rounded-full w-1/2" />
                      <div className="h-2.5 bg-muted/60 rounded-full w-1/4" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Empty state */}
            {!loading && notifs.length === 0 && (
              <div className="flex flex-col items-center justify-center py-20 gap-4 px-8 text-center">
                <div className="relative">
                  <div className="h-20 w-20 rounded-3xl bg-gradient-to-br from-primary/20 to-indigo-500/10 flex items-center justify-center">
                    <Inbox className="h-10 w-10 text-primary/50" />
                  </div>
                  <div className="absolute -top-1 -right-1 h-6 w-6 rounded-full bg-gradient-to-br from-yellow-400 to-orange-400 flex items-center justify-center">
                    <Sparkles className="h-3.5 w-3.5 text-white" />
                  </div>
                </div>
                <div>
                  <p className="font-bold text-base">Aucune notification</p>
                  <p className="text-sm text-muted-foreground mt-1">Les alertes d'audiences et de dossiers apparaîtront ici</p>
                </div>
              </div>
            )}

            {/* Notification list */}
            {notifs.length > 0 && (
              <div>
                {groups.map(g => (
                  <div key={g.label}>
                    {/* Group label */}
                    <div className="sticky top-0 z-10 px-4 py-2 flex items-center gap-2
                                    bg-background/95 backdrop-blur-sm border-b border-border/40">
                      <Clock className="h-3 w-3 text-muted-foreground" />
                      <span className="text-[11px] font-semibold text-muted-foreground tracking-wider">
                        {g.label}
                      </span>
                    </div>

                    {/* Cards */}
                    {g.items.map((n, idx) => {
                      const { Icon, gradient, ring, tag } = notifMeta(n.message);
                      return (
                        <button
                          key={n.id}
                          onClick={() => handleClick(n)}
                          style={{ animationDelay: `${idx * 40}ms` }}
                          className={cn(
                            'w-full text-left flex items-start gap-3.5 px-4 py-4',
                            'border-b border-border/50 transition-colors duration-150',
                            'hover:bg-muted/50 active:scale-[0.99] active:bg-muted',
                            'animate-in fade-in slide-in-from-left-2',
                            !n.is_read && 'bg-primary/[0.04]'
                          )}
                        >
                          {/* Icon */}
                          <div className={cn(
                            'relative flex-shrink-0 h-12 w-12 rounded-2xl',
                            'flex items-center justify-center ring-2 shadow-sm',
                            `bg-gradient-to-br ${gradient}`, ring
                          )}>
                            <Icon className="h-[22px] w-[22px] text-white" />
                            {!n.is_read && (
                              <span className="absolute -top-1 -left-1 h-3 w-3 rounded-full bg-rose-500 ring-2 ring-background" />
                            )}
                          </div>

                          {/* Content */}
                          <div className="flex-1 min-w-0">
                            <span className={cn(
                              'inline-block text-[10px] font-bold px-2 py-0.5 rounded-full mb-1 text-white',
                              `bg-gradient-to-r ${gradient}`
                            )}>
                              {tag}
                            </span>
                            <p className={cn(
                              'text-sm leading-snug line-clamp-2',
                              !n.is_read ? 'font-semibold text-foreground' : 'text-foreground/70'
                            )}>
                              {n.message}
                            </p>
                            <p className="text-[11px] text-muted-foreground mt-1.5 flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {relTime(n.created_at)}
                            </p>
                          </div>

                          {/* Arrow */}
                          <ArrowRight className={cn(
                            'h-4 w-4 flex-shrink-0 mt-3',
                            !n.is_read ? 'text-primary' : 'text-muted-foreground/30'
                          )} />
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ── Footer ── */}
          {notifs.length > 0 && (
            <div className="flex-shrink-0 border-t border-border/60 px-5 py-3
                            bg-muted/20 flex items-center justify-between">
              <p className="text-xs text-muted-foreground">{notifs.length} notification(s) au total</p>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <motion.div
                  animate={{ scale: [1, 1.5, 1] }}
                  transition={{ duration: 2, repeat: Infinity }}
                  className="h-1.5 w-1.5 rounded-full bg-emerald-400"
                />
                En direct
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
};

export default NotificationBell;
