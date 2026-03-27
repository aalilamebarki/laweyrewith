import { useState, useEffect, useCallback, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell, CheckCheck, Scale, Calendar, AlertCircle,
  ArrowLeft, Inbox, Sparkles, Clock, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow, isToday, isYesterday, isThisWeek } from 'date-fns';
import { ar } from 'date-fns/locale';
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

/* ─── helpers ─── */
const relTime = (s: string) =>
  formatDistanceToNow(new Date(s), { locale: ar, addSuffix: true });

function group(ns: Notification[]): Group[] {
  const b: Record<string, Notification[]> = { today: [], yesterday: [], week: [], older: [] };
  for (const n of ns) {
    const d = new Date(n.created_at);
    if (isToday(d))      b.today.push(n);
    else if (isYesterday(d)) b.yesterday.push(n);
    else if (isThisWeek(d))  b.week.push(n);
    else                     b.older.push(n);
  }
  const labels: [string, string][] = [['today','اليوم'],['yesterday','أمس'],['week','هذا الأسبوع'],['older','أقدم']];
  return labels.filter(([k]) => b[k].length).map(([k, label]) => ({ label, items: b[k] }));
}

function notifMeta(msg: string): {
  Icon: React.ElementType;
  gradient: string;
  ring: string;
  tag: string;
} {
  const m = msg;
  if (m.includes('جلسة') || m.includes('موعد'))
    return { Icon: Calendar, gradient: 'from-blue-500 to-cyan-400',   ring: 'ring-blue-200 dark:ring-blue-800',   tag: 'جلسة' };
  if (m.includes('قضية') || m.includes('ملف'))
    return { Icon: Scale,    gradient: 'from-emerald-500 to-teal-400', ring: 'ring-emerald-200 dark:ring-emerald-800', tag: 'قضية' };
  return       { Icon: AlertCircle, gradient: 'from-violet-500 to-purple-400', ring: 'ring-violet-200 dark:ring-violet-800', tag: 'تنبيه' };
}

/* ─── animations ─── */
const backdropV = {
  hidden: { opacity: 0 },
  show:   { opacity: 1, transition: { duration: 0.22 } },
  exit:   { opacity: 0, transition: { duration: 0.18 } },
};
const panelV = {
  hidden: { x: '100%', opacity: 0 },
  show:   { x: 0, opacity: 1, transition: { type: 'spring', stiffness: 340, damping: 32 } },
  exit:   { x: '100%', opacity: 0, transition: { duration: 0.22, ease: 'easeIn' } },
};
const listV = {
  show: { transition: { staggerChildren: 0.055, delayChildren: 0.12 } },
};
const itemV = {
  hidden: { opacity: 0, y: 18, scale: 0.97 },
  show:   { opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 380, damping: 28 } },
};

/* ════════════════════════════════════════════════════════════ */
const NotificationBell = () => {
  const { user } = useAuth();
  const navigate  = useNavigate();
  const [notifs, setNotifs]   = useState<Notification[]>([]);
  const [open, setOpen]       = useState(false);
  const [loading, setLoading] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  /* fetch */
  const fetch = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data } = await supabase
      .from('notifications').select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50);
    if (data) setNotifs(data as Notification[]);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    fetch();
    const iv = setInterval(fetch, 60_000);
    return () => clearInterval(iv);
  }, [fetch]);

  /* realtime */
  useEffect(() => {
    if (!user) return;
    const ch = supabase.channel('notifs-rt')
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'notifications',
        filter: `user_id=eq.${user.id}`,
      }, p => setNotifs(prev => [p.new as Notification, ...prev]))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user]);

  /* close on outside click */
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  /* lock body scroll */
  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  const unread = notifs.filter(n => !n.is_read).length;

  const markOne = async (id: string) => {
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
    setNotifs(p => p.map(n => n.id === id ? { ...n, is_read: true } : n));
  };
  const markAll = async () => {
    if (!user) return;
    const ids = notifs.filter(n => !n.is_read).map(n => n.id);
    if (!ids.length) return;
    await supabase.from('notifications').update({ is_read: true }).in('id', ids);
    setNotifs(p => p.map(n => ({ ...n, is_read: true })));
  };
  const handleClick = (n: Notification) => {
    markOne(n.id);
    setOpen(false);
    navigate(`/dashboard/cases/${n.case_id}`, { state: { openAddSession: true } });
  };

  const groups = group(notifs);

  /* ── bell button ── */
  return (
    <>
      <motion.button
        whileTap={{ scale: 0.88 }}
        whileHover={{ scale: 1.08 }}
        onClick={() => setOpen(true)}
        aria-label="الإشعارات"
        className="relative h-9 w-9 flex items-center justify-center rounded-xl focus:outline-none"
      >
        <motion.div
          animate={unread > 0 ? { rotate: [0, -15, 15, -10, 10, 0] } : {}}
          transition={{ duration: 0.5, repeat: Infinity, repeatDelay: 4 }}
        >
          <Bell className={cn('h-[22px] w-[22px] transition-colors',
            unread > 0 ? 'text-primary fill-primary/20' : 'text-muted-foreground')} />
        </motion.div>

        <AnimatePresence>
          {unread > 0 && (
            <motion.span
              key="badge"
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0, opacity: 0 }}
              className="absolute -top-1 -right-1 h-[18px] min-w-[18px] px-[3px] rounded-full
                         bg-gradient-to-br from-rose-500 to-pink-500 text-white
                         text-[9px] font-bold flex items-center justify-center
                         shadow-md ring-2 ring-background"
            >
              {unread > 9 ? '9+' : unread}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>

      {/* ── Panel ── */}
      <AnimatePresence>
        {open && (
          <>
            {/* backdrop */}
            <motion.div
              key="backdrop"
              variants={backdropV} initial="hidden" animate="show" exit="exit"
              className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px]"
            />

            {/* panel */}
            <motion.div
              key="panel"
              ref={panelRef}
              variants={panelV} initial="hidden" animate="show" exit="exit"
              className="fixed top-0 right-0 bottom-0 z-50 flex flex-col w-full sm:w-[390px]
                         bg-background shadow-2xl"
              style={{ direction: 'rtl' }}
            >
              {/* ── gradient header ── */}
              <div className="relative overflow-hidden flex-shrink-0 px-5 pt-6 pb-4
                              bg-gradient-to-bl from-primary/90 via-primary to-indigo-700">
                {/* decorative blobs */}
                <div className="pointer-events-none absolute -top-8 -left-8 h-32 w-32 rounded-full bg-white/10 blur-2xl" />
                <div className="pointer-events-none absolute top-4 right-0 h-20 w-20 rounded-full bg-white/10 blur-xl" />

                <div className="relative flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-yellow-300" />
                      <h2 className="text-white font-bold text-lg leading-none">الإشعارات</h2>
                    </div>
                    <p className="text-white/60 text-xs mt-1">
                      {unread > 0 ? `${unread} إشعار غير مقروء` : 'كل شيء محدَّث ✓'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {unread > 0 && (
                      <motion.button
                        whileTap={{ scale: 0.92 }}
                        onClick={markAll}
                        className="flex items-center gap-1.5 text-xs bg-white/15 hover:bg-white/25
                                   text-white rounded-full px-3 py-1.5 transition-colors"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        تعليم الكل
                      </motion.button>
                    )}
                    <motion.button
                      whileTap={{ scale: 0.88 }}
                      onClick={() => setOpen(false)}
                      className="h-8 w-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors"
                    >
                      <X className="h-4 w-4 text-white" />
                    </motion.button>
                  </div>
                </div>

                {/* tab pills */}
                <div className="flex gap-2 mt-4">
                  {[
                    { label: `الكل (${notifs.length})`, active: true },
                    { label: `غير مقروء (${unread})`, active: false },
                  ].map(t => (
                    <span key={t.label} className={cn(
                      'text-xs px-3 py-1 rounded-full font-medium transition-colors cursor-default',
                      t.active
                        ? 'bg-white text-primary'
                        : 'bg-white/20 text-white/80'
                    )}>
                      {t.label}
                    </span>
                  ))}
                </div>
              </div>

              {/* ── list ── */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain bg-background">
                {loading && notifs.length === 0 ? (
                  /* shimmer skeleton */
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
                ) : notifs.length === 0 ? (
                  /* empty state */
                  <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0, transition: { delay: 0.2 } }}
                    className="flex flex-col items-center justify-center h-full gap-4 px-8 pb-16 text-center"
                  >
                    <div className="relative">
                      <div className="h-20 w-20 rounded-3xl bg-gradient-to-br from-primary/20 to-indigo-500/10
                                      flex items-center justify-center">
                        <Inbox className="h-10 w-10 text-primary/50" />
                      </div>
                      <div className="absolute -top-1 -right-1 h-6 w-6 rounded-full bg-gradient-to-br
                                      from-yellow-400 to-orange-400 flex items-center justify-center">
                        <Sparkles className="h-3.5 w-3.5 text-white" />
                      </div>
                    </div>
                    <div>
                      <p className="font-bold text-base text-foreground">لا توجد إشعارات</p>
                      <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
                        ستصلك تنبيهات الجلسات والقضايا هنا فور وقوعها
                      </p>
                    </div>
                  </motion.div>
                ) : (
                  <div>
                    {groups.map(g => (
                      <div key={g.label}>
                        {/* group header */}
                        <div className="sticky top-0 z-10 px-4 py-2 flex items-center gap-2
                                        bg-background/90 backdrop-blur-md border-b border-border/40">
                          <Clock className="h-3 w-3 text-muted-foreground" />
                          <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">
                            {g.label}
                          </span>
                        </div>

                        {/* cards */}
                        {g.items.map((n, idx) => {
                          const { Icon, gradient, ring, tag } = notifMeta(n.message);
                          return (
                            <motion.button
                              key={n.id}
                              initial={{ opacity: 0, y: 12 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: idx * 0.045, duration: 0.28, ease: 'easeOut' }}
                              whileTap={{ scale: 0.98 }}
                              onClick={() => handleClick(n)}
                              className={cn(
                                'w-full text-right flex items-start gap-3.5 px-4 py-4 border-b border-border/50 transition-colors hover:bg-muted/40',
                                !n.is_read && 'bg-primary/[0.035]'
                              )}
                            >
                              {/* icon */}
                              <div className={cn(
                                'relative flex-shrink-0 h-12 w-12 rounded-2xl flex items-center justify-center',
                                `bg-gradient-to-br ${gradient}`,
                                'ring-2', ring, 'shadow-sm'
                              )}>
                                <Icon className="h-5.5 w-5.5 text-white h-[22px] w-[22px]" />
                                {!n.is_read && (
                                  <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full
                                                   bg-rose-500 ring-2 ring-background" />
                                )}
                              </div>

                              {/* content */}
                              <div className="flex-1 min-w-0">
                                {/* tag */}
                                <span className={cn(
                                  'inline-block text-[10px] font-bold px-2 py-0.5 rounded-full mb-1',
                                  `bg-gradient-to-r ${gradient} text-white`
                                )}>
                                  {tag}
                                </span>
                                <p className={cn(
                                  'text-sm leading-snug line-clamp-2',
                                  !n.is_read ? 'font-semibold text-foreground' : 'text-foreground/75 font-normal'
                                )}>
                                  {n.message}
                                </p>
                                <p className="text-[11px] text-muted-foreground mt-1.5 flex items-center gap-1">
                                  <Clock className="h-3 w-3 inline" />
                                  {relTime(n.created_at)}
                                </p>
                              </div>

                              {/* arrow */}
                              <ArrowLeft className={cn(
                                'h-4 w-4 flex-shrink-0 mt-3 transition-colors',
                                !n.is_read ? 'text-primary' : 'text-muted-foreground/30'
                              )} />
                            </motion.button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* ── footer ── */}
              {notifs.length > 0 && (
                <div className="flex-shrink-0 border-t border-border/60 px-5 py-3
                                bg-muted/30 backdrop-blur-sm flex items-center justify-between">
                  <p className="text-xs text-muted-foreground">
                    {notifs.length} إشعار إجمالاً
                  </p>
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <motion.div
                      animate={{ scale: [1, 1.4, 1] }}
                      transition={{ duration: 2, repeat: Infinity }}
                      className="h-1.5 w-1.5 rounded-full bg-emerald-400"
                    />
                    مباشر
                  </div>
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
};

export default NotificationBell;
