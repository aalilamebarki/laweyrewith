import { useState, useEffect, useCallback } from 'react';
import { Bell, CheckCheck, Scale, Calendar, AlertCircle, ChevronLeft, Inbox } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Badge } from '@/components/ui/badge';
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

function relativeTime(dateStr: string) {
  const d = new Date(dateStr);
  return formatDistanceToNow(d, { locale: ar, addSuffix: true });
}

function groupNotifications(notifications: Notification[]): Group[] {
  const groups: Record<string, Notification[]> = {
    today: [],
    yesterday: [],
    week: [],
    older: [],
  };
  for (const n of notifications) {
    const d = new Date(n.created_at);
    if (isToday(d)) groups.today.push(n);
    else if (isYesterday(d)) groups.yesterday.push(n);
    else if (isThisWeek(d)) groups.week.push(n);
    else groups.older.push(n);
  }
  const result: Group[] = [];
  if (groups.today.length)     result.push({ label: 'اليوم', items: groups.today });
  if (groups.yesterday.length) result.push({ label: 'أمس', items: groups.yesterday });
  if (groups.week.length)      result.push({ label: 'هذا الأسبوع', items: groups.week });
  if (groups.older.length)     result.push({ label: 'أقدم', items: groups.older });
  return result;
}

function notifIcon(message: string) {
  const lower = message.toLowerCase();
  if (lower.includes('جلسة') || lower.includes('موعد')) return Calendar;
  if (lower.includes('قضية') || lower.includes('ملف')) return Scale;
  return AlertCircle;
}

function notifAccent(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('جلسة') || lower.includes('موعد')) return 'bg-blue-100 text-blue-600 dark:bg-blue-900/40 dark:text-blue-400';
  if (lower.includes('قضية') || lower.includes('ملف')) return 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-400';
  return 'bg-amber-100 text-amber-600 dark:bg-amber-900/40 dark:text-amber-400';
}

const NotificationBell = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);

  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50);
    if (data) setNotifications(data as Notification[]);
  }, [user]);

  useEffect(() => {
    fetchNotifications();
    const iv = setInterval(fetchNotifications, 60000);
    return () => clearInterval(iv);
  }, [fetchNotifications]);

  // Realtime subscription
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel('notifications-rt')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${user.id}`,
      }, (payload) => {
        setNotifications(prev => [payload.new as Notification, ...prev]);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user]);

  const unreadCount = notifications.filter(n => !n.is_read).length;

  const markAsRead = async (id: string) => {
    await supabase.from('notifications').update({ is_read: true }).eq('id', id);
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: true } : n));
  };

  const markAllRead = async () => {
    if (!user) return;
    const unreadIds = notifications.filter(n => !n.is_read).map(n => n.id);
    if (!unreadIds.length) return;
    await supabase.from('notifications').update({ is_read: true }).in('id', unreadIds);
    setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
  };

  const handleClick = (notif: Notification) => {
    markAsRead(notif.id);
    setOpen(false);
    navigate(`/dashboard/cases/${notif.case_id}`, { state: { openAddSession: true } });
  };

  const groups = groupNotifications(notifications);

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        className="relative"
        onClick={() => setOpen(true)}
        aria-label="الإشعارات"
      >
        <Bell className={cn('h-5 w-5 transition-all', unreadCount > 0 && 'fill-current text-primary')} />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 h-4 w-4 rounded-full bg-destructive flex items-center justify-center text-[9px] font-bold text-white shadow-sm ring-2 ring-background animate-pulse">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </Button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="right"
          className="p-0 flex flex-col w-full sm:max-w-sm"
          style={{ direction: 'rtl' }}
        >
          {/* ── رأس اللوحة ── */}
          <SheetHeader className="px-4 pt-5 pb-3 border-b border-border flex-shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SheetTitle className="text-base font-bold">الإشعارات</SheetTitle>
                {unreadCount > 0 && (
                  <Badge className="h-5 px-1.5 text-[11px] bg-destructive text-white rounded-full">
                    {unreadCount}
                  </Badge>
                )}
              </div>
              {unreadCount > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-xs h-7 text-primary gap-1"
                  onClick={markAllRead}
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  تعليم الكل كمقروء
                </Button>
              )}
            </div>
            {/* شريط الفلاتر */}
            <div className="flex gap-2 mt-2">
              {['الكل', 'غير مقروء'].map((tab, i) => (
                <span
                  key={tab}
                  className={cn(
                    'text-xs px-3 py-1 rounded-full cursor-default font-medium',
                    i === 0
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground'
                  )}
                >
                  {tab}
                </span>
              ))}
            </div>
          </SheetHeader>

          {/* ── القائمة القابلة للتمرير ── */}
          <div className="flex-1 overflow-y-auto overscroll-contain">
            {notifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-64 gap-3 text-muted-foreground">
                <div className="h-14 w-14 rounded-full bg-muted flex items-center justify-center">
                  <Inbox className="h-7 w-7 opacity-50" />
                </div>
                <p className="text-sm font-medium">لا توجد إشعارات</p>
                <p className="text-xs opacity-60">ستظهر هنا عند وصول تنبيهات جديدة</p>
              </div>
            ) : (
              groups.map(group => (
                <div key={group.label}>
                  {/* عنوان المجموعة */}
                  <div className="px-4 py-2 sticky top-0 bg-background/95 backdrop-blur-sm z-10">
                    <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
                      {group.label}
                    </span>
                  </div>

                  {/* بطاقات الإشعارات */}
                  {group.items.map(notif => {
                    const Icon = notifIcon(notif.message);
                    const accent = notifAccent(notif.message);
                    return (
                      <button
                        key={notif.id}
                        onClick={() => handleClick(notif)}
                        className={cn(
                          'w-full text-right flex items-start gap-3 px-4 py-3.5 border-b border-border/60',
                          'hover:bg-muted/40 active:bg-muted/70 transition-colors',
                          !notif.is_read && 'bg-primary/[0.04]'
                        )}
                      >
                        {/* أيقونة الإشعار */}
                        <div className={cn('h-10 w-10 rounded-full flex-shrink-0 flex items-center justify-center mt-0.5', accent)}>
                          <Icon className="h-5 w-5" />
                        </div>

                        {/* المحتوى */}
                        <div className="flex-1 min-w-0">
                          <p className={cn(
                            'text-sm leading-snug line-clamp-2',
                            !notif.is_read ? 'font-semibold text-foreground' : 'text-foreground/80'
                          )}>
                            {notif.message}
                          </p>
                          <p className="text-xs text-muted-foreground mt-1">
                            {relativeTime(notif.created_at)}
                          </p>
                        </div>

                        {/* مؤشر غير مقروء */}
                        <div className="flex flex-col items-center gap-1.5 flex-shrink-0 pt-1">
                          {!notif.is_read && (
                            <span className="h-2.5 w-2.5 rounded-full bg-primary block" />
                          )}
                          <ChevronLeft className="h-4 w-4 text-muted-foreground/50 mt-1" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          {/* ── تذييل ── */}
          {notifications.length > 0 && (
            <div className="border-t border-border px-4 py-3 flex-shrink-0 bg-muted/30">
              <p className="text-center text-xs text-muted-foreground">
                {notifications.length} إشعار — آخر تحديث منذ لحظات
              </p>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
};

export default NotificationBell;
