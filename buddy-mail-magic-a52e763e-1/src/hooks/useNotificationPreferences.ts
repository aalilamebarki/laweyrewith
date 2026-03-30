import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

interface NotificationPrefs {
  push_enabled: boolean;
  session_reminder_24h: boolean;
  session_reminder_1h: boolean;
  case_status_updates: boolean;
  new_procedures: boolean;
  gcal_auto_sync: boolean;
}

const defaults: NotificationPrefs = {
  push_enabled: true,
  session_reminder_24h: true,
  session_reminder_1h: true,
  case_status_updates: true,
  new_procedures: true,
  gcal_auto_sync: true,
};

async function getAuthHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) return { 'Content-Type': 'application/json' };
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export function useNotificationPreferences() {
  const [prefs, setPrefs] = useState<NotificationPrefs>(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const fetchPrefs = useCallback(async () => {
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) { setLoading(false); return; }
      const res = await fetch('/api/push/preferences', { headers });
      if (res.ok) {
        const data = await res.json();
        setPrefs({
          push_enabled: data.push_enabled ?? true,
          session_reminder_24h: data.session_reminder_24h ?? true,
          session_reminder_1h: data.session_reminder_1h ?? true,
          case_status_updates: data.case_status_updates ?? true,
          new_procedures: data.new_procedures ?? true,
          gcal_auto_sync: data.gcal_auto_sync ?? true,
        });
      }
    } catch (err) {
      console.error('[notif-prefs] fetch error:', err);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchPrefs();
  }, [fetchPrefs]);

  const update = useCallback(async (partial: Partial<NotificationPrefs>) => {
    setSaving(true);
    const optimistic = { ...prefs, ...partial };
    setPrefs(optimistic);
    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) { setSaving(false); return; }
      const res = await fetch('/api/push/preferences', {
        method: 'PUT',
        headers,
        body: JSON.stringify(partial),
      });
      if (res.ok) {
        const data = await res.json();
        setPrefs({
          push_enabled: data.push_enabled ?? true,
          session_reminder_24h: data.session_reminder_24h ?? true,
          session_reminder_1h: data.session_reminder_1h ?? true,
          case_status_updates: data.case_status_updates ?? true,
          new_procedures: data.new_procedures ?? true,
          gcal_auto_sync: data.gcal_auto_sync ?? true,
        });
        toast.success('تم حفظ تفضيلات الإشعارات');
      } else {
        setPrefs(prefs);
        toast.error('فشل في حفظ التفضيلات');
      }
    } catch (err) {
      console.error('[notif-prefs] update error:', err);
      setPrefs(prefs);
      toast.error('فشل في حفظ التفضيلات');
    }
    setSaving(false);
  }, [prefs]);

  return { prefs, loading, saving, update, refetch: fetchPrefs };
}
