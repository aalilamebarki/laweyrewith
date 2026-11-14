import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiGet } from '@/lib/api';
import { CardSkeleton } from '@/components/shared';
import { useAuth } from '@/hooks/useAuth';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  Plus, Scale, Clock, AlertTriangle, CheckCircle2,
  Calendar, Timer, ChevronLeft, Trash2, Shield,
} from 'lucide-react';
import { differenceInDays, format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { ar } from 'date-fns/locale/ar';
import { getAuthToken } from '@/lib/authClient';
import { useLanguage } from '@/context/LanguageContext';
import { displayCaseNumber, formatSessionDate } from '@/lib/formatters';

const API_BASE = '/api/tasks';

function getAuthHeaders() {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${getAuthToken() || ''}`,
  };
}

async function fetchDeadlines() {
  const headers = getAuthHeaders();
  const res = await fetch(`${API_BASE}/deadlines`, { headers });
  const data = await res.json();
  return data.deadlines || [];
}

async function fetchCases() {
  try {
    const res = await apiGet<{ data: { id: string; title: string; case_number: string; court: string }[] }>(
      '/api/crud/cases?limit=200'
    );
    return res?.data || [];
  } catch {
    return [];
  }
}

const LegalDeadlines = () => {
  const { t, lang } = useLanguage();
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [formCaseId, setFormCaseId] = useState('');
  const [formType, setFormType] = useState('appeal');
  const [formNotificationDate, setFormNotificationDate] = useState('');
  const [formNotes, setFormNotes] = useState('');

  const deadlineTypes: Record<string, { label: string; days: number; description: string }> = {
    procedural: { label: t('مهلة إجرائية قضائية', 'Délai procédural judiciaire'), days: 28, description: t('مهلة قضائية للإدلاء بالوثائق أو التقييد الاحتياطي قبل الجلسة', 'Délai accordé par le tribunal avant audience') },
    appeal: { label: t('استئناف', 'Appel'), days: 30, description: t('30 يوما من تاريخ التبليغ', '30 jours à compter de la notification') },
    cassation: { label: t('نقض', 'Cassation'), days: 30, description: t('30 يوما من تاريخ التبليغ', '30 jours à compter de la notification') },
    opposition: { label: t('تعرض', 'Opposition'), days: 10, description: t('10 أيام من تاريخ التبليغ', '10 jours à compter de la notification') },
    retrial: { label: t('إعادة النظر', 'Révision'), days: 30, description: t('30 يوما من تاريخ العلم', '30 jours à compter de la prise de connaissance') },
    third_party_opposition: { label: t('تعرض الغير الخارج عن الخصومة', 'Tierce opposition'), days: 15, description: t('15 يوما', '15 jours') },
    notice: { label: t('إنذار وتبليغ', 'Mise en demeure / Notification'), days: 15, description: t('15 يوما من تاريخ التوصل بالإنذار', '15 jours à compter de la réception de la mise en demeure') },
    conciliation: { label: t('صلح', 'Conciliation'), days: 30, description: t('30 يوما من تاريخ إرسال رسالة الصلح', '30 jours à compter de l\'envoi de la lettre de conciliation') },
  };

  const { data: deadlines = [], isLoading } = useQuery({
    queryKey: ['legal-deadlines'],
    queryFn: fetchDeadlines,
    staleTime: 60_000,
  });

  const { data: casesList = [] } = useQuery({
    queryKey: ['all-cases-deadlines'],
    queryFn: fetchCases,
    staleTime: 5 * 60_000,
  });

  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      const headers = getAuthHeaders();
      const res = await fetch(`${API_BASE}/deadlines`, { method: 'POST', headers, body: JSON.stringify(data) });
      if (!res.ok) throw new Error('Failed');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['legal-deadlines'] });
      setShowCreateDialog(false);
      resetForm();
      toast({ title: t('تم إضافة الأجل القانوني', 'Délai légal ajouté') });
    },
    onError: () => toast({ title: t('خطأ', 'Erreur'), variant: 'destructive' }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const headers = getAuthHeaders();
      await fetch(`${API_BASE}/deadlines/${id}`, { method: 'DELETE', headers });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['legal-deadlines'] });
      toast({ title: t('تم حذف الأجل', 'Délai supprimé') });
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const headers = getAuthHeaders();
      await fetch(`${API_BASE}/deadlines/${id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ status }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['legal-deadlines'] });
      toast({ title: t('تم تحديث الحالة', 'Statut mis à jour') });
    },
  });

  function resetForm() {
    setFormCaseId('');
    setFormType('appeal');
    setFormNotificationDate('');
    setFormNotes('');
  }

  function getDeadlineStatus(deadlineDateStr: string, status: string) {
    if (status === 'completed') return { text: t('تم الطعن', 'Recours exercé'), cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400', icon: CheckCircle2 };
    if (status === 'expired') return { text: t('منتهي', 'Expiré'), cls: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400', icon: AlertTriangle };

    const days = differenceInDays(new Date(deadlineDateStr), new Date());
    if (days < 0) return { text: t('منتهي', 'Expiré'), cls: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400', icon: AlertTriangle };
    if (days <= 3) return { text: lang === 'ar' ? `${days} أيام متبقية` : `${days} jours restants`, cls: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400', icon: AlertTriangle };
    if (days <= 7) return { text: lang === 'ar' ? `${days} أيام` : `${days} jours`, cls: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400', icon: Clock };
    if (days <= 15) return { text: lang === 'ar' ? `${days} يوما` : `${days} jours`, cls: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400', icon: Timer };
    return { text: lang === 'ar' ? `${days} يوما` : `${days} jours`, cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400', icon: Calendar };
  }

  function getProgressPercent(notifDate: string, deadlineDate: string) {
    const total = differenceInDays(new Date(deadlineDate), new Date(notifDate));
    const elapsed = differenceInDays(new Date(), new Date(notifDate));
    if (total <= 0) return 100;
    return Math.min(100, Math.max(0, Math.round((elapsed / total) * 100)));
  }

  const activeDeadlines = deadlines.filter((d: any) => d.deadline.status === 'active');
  const expiredDeadlines = deadlines.filter((d: any) => d.deadline.status === 'expired');
  const completedDeadlines = deadlines.filter((d: any) => d.deadline.status === 'completed');

  const urgentCount = activeDeadlines.filter((d: any) => {
    const days = differenceInDays(new Date(d.deadline.deadline_date), new Date());
    return days <= 7 && days >= 0;
  }).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
            <Shield className="h-5 w-5 text-primary" />
            {t('متابعة الآجال القانونية', 'Suivi des délais légaux')}
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">{t('حساب تلقائي لآجال الطعن مع تنبيهات', 'Calcul automatique des délais de recours avec alertes')}</p>
        </div>
        <Button size="sm" className="gap-1.5 h-8 text-xs" onClick={() => { resetForm(); setShowCreateDialog(true); }}>
          <Plus className="h-3.5 w-3.5" /> {t('أجل جديد', 'Nouveau délai')}
        </Button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          { label: t('آجال نشطة', 'Délais actifs'), count: activeDeadlines.length, color: 'text-blue-600', bg: 'bg-blue-50 dark:bg-blue-950/50', border: 'border-blue-100 dark:border-blue-900/50' },
          { label: t('عاجلة (≤7 أيام)', 'Urgents (≤7 jours)'), count: urgentCount, color: 'text-red-600', bg: 'bg-red-50 dark:bg-red-950/50', border: 'border-red-100 dark:border-red-900/50' },
          { label: t('منتهية', 'Expirés'), count: expiredDeadlines.length, color: 'text-slate-500', bg: 'bg-slate-50 dark:bg-slate-950/50', border: 'border-slate-200 dark:border-slate-800' },
          { label: t('تم الطعن', 'Recours exercé'), count: completedDeadlines.length, color: 'text-emerald-600', bg: 'bg-emerald-50 dark:bg-emerald-950/50', border: 'border-emerald-100 dark:border-emerald-900/50' },
        ].map((s, i) => (
          <div key={i} className={cn('flex items-center gap-2.5 p-3 rounded-xl border', s.bg, s.border)}>
            <p className={cn('text-xl font-black tabular-nums', s.color)}>{s.count}</p>
            <p className="text-[11px] text-muted-foreground">{s.label}</p>
          </div>
        ))}
      </div>

      {isLoading ? (
        <CardSkeleton count={4} />
      ) : (
        <div className="space-y-3">
          {activeDeadlines.length === 0 && expiredDeadlines.length === 0 && completedDeadlines.length === 0 ? (
            <Card className="border-border/60">
              <CardContent className="flex flex-col items-center justify-center py-12 gap-3">
                <Shield className="h-10 w-10 text-muted-foreground/30" />
                <p className="text-sm text-muted-foreground">{t('لا توجد آجال قانونية مسجلة', 'Aucun délai légal enregistré')}</p>
                <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={() => { resetForm(); setShowCreateDialog(true); }}>
                  <Plus className="h-3.5 w-3.5" /> {t('إضافة أجل', 'Ajouter un délai')}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <>
              {activeDeadlines.length > 0 && (
                <div>
                  <p className="text-[11px] font-bold text-muted-foreground/60 uppercase tracking-widest mb-2">{t('آجال نشطة', 'Délais actifs')}</p>
                  <div className="space-y-2">
                    {activeDeadlines
                      .sort((a: any, b: any) => new Date(a.deadline.deadline_date).getTime() - new Date(b.deadline.deadline_date).getTime())
                      .map((row: any) => {
                        const dl = row.deadline;
                        const dType = deadlineTypes[dl.deadline_type] || { label: dl.deadline_type, days: dl.days_total };
                        const statusInfo = getDeadlineStatus(dl.deadline_date, dl.status);
                        const progress = getProgressPercent(dl.notification_date, dl.deadline_date);
                        const daysLeft = differenceInDays(new Date(dl.deadline_date), new Date());
                        const StatusIcon = statusInfo.icon;

                        return (
                          <Card key={dl.id} className="border-border/60 overflow-hidden">
                            <CardContent className="p-4">
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <Scale className="h-4 w-4 text-indigo-500 shrink-0" />
                                    <p className="text-sm font-semibold text-foreground truncate">{row.case_title}</p>
                                    {row.case_number && <span className="text-[10px] text-muted-foreground font-mono case-number-ltr">#{displayCaseNumber(row.case_number, lang)}</span>}
                                  </div>
                                  <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                                    <Badge variant="outline" className="text-[10px]">{dType.label}</Badge>
                                    <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-md flex items-center gap-1', statusInfo.cls)}>
                                      <StatusIcon className="h-3 w-3" />
                                      {statusInfo.text}
                                    </span>
                                    {row.court && <span className="text-[10px] text-muted-foreground">{row.court}</span>}
                                  </div>
                                  <div className="flex items-center gap-4 mt-2 text-[11px] text-muted-foreground">
                                    <span>{t('تاريخ القرار/التبليغ:', 'Date de notification :')} <span className="font-mono">{formatSessionDate(dl.notification_date, lang, 'numeric')}</span></span>
                                    <span>{t('ينتهي في:', 'Expire le :')} <span className="font-mono">{formatSessionDate(dl.deadline_date, lang, 'numeric')}</span></span>
                                    <span>{t('المدة:', 'Durée :')} {lang === 'ar' ? `${dl.days_total} يوما` : `${dl.days_total} jours`}</span>
                                  </div>
                                  {dl.notes && <p className="text-[11px] text-muted-foreground mt-1.5 italic">{dl.notes}</p>}
                                </div>
                                <div className="flex flex-col items-center gap-1 shrink-0">
                                  <div className={cn('text-center min-w-[60px] p-2 rounded-xl', daysLeft <= 3 ? 'bg-red-50 dark:bg-red-950/30' : daysLeft <= 7 ? 'bg-amber-50 dark:bg-amber-950/30' : 'bg-muted/50')}>
                                    <p className={cn('text-2xl font-black tabular-nums leading-none', daysLeft <= 3 ? 'text-red-600' : daysLeft <= 7 ? 'text-amber-600' : 'text-foreground')}>
                                      {Math.max(0, daysLeft)}
                                    </p>
                                    <p className="text-[9px] text-muted-foreground mt-0.5">{t('يوم متبقي', 'jours restants')}</p>
                                  </div>
                                  <div className="flex gap-1 mt-1">
                                    <Button size="sm" variant="ghost" className="h-6 w-6 p-0"
                                      onClick={() => updateStatusMutation.mutate({ id: dl.id, status: 'completed' })}>
                                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                                    </Button>
                                    <Button size="sm" variant="ghost" className="h-6 w-6 p-0"
                                      onClick={() => deleteMutation.mutate(dl.id)}>
                                      <Trash2 className="h-3.5 w-3.5 text-red-500" />
                                    </Button>
                                  </div>
                                </div>
                              </div>
                              <div className="mt-3">
                                <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
                                  <div
                                    className={cn('h-full rounded-full transition-all', progress >= 80 ? 'bg-red-500' : progress >= 50 ? 'bg-amber-500' : 'bg-blue-500')}
                                    style={{ width: `${progress}%` }}
                                  />
                                </div>
                              </div>
                            </CardContent>
                          </Card>
                        );
                      })}
                  </div>
                </div>
              )}

              {(expiredDeadlines.length > 0 || completedDeadlines.length > 0) && (
                <div>
                  <p className="text-[11px] font-bold text-muted-foreground/60 uppercase tracking-widest mb-2">{t('آجال سابقة', 'Délais passés')}</p>
                  <div className="space-y-1.5">
                    {[...expiredDeadlines, ...completedDeadlines].map((row: any) => {
                      const dl = row.deadline;
                      const dType = deadlineTypes[dl.deadline_type] || { label: dl.deadline_type };
                      return (
                        <div key={dl.id} className="flex items-center gap-3 px-3 py-2 rounded-xl border border-border/40 bg-muted/20">
                          <div className={cn('h-2 w-2 rounded-full', dl.status === 'completed' ? 'bg-emerald-500' : 'bg-red-400')} />
                          <p className="text-xs font-medium text-muted-foreground flex-1 truncate">{row.case_title} — {dType.label}</p>
                          <span className="text-[10px] text-muted-foreground font-mono" dir="ltr">{String(dl.deadline_date || '').slice(0, 10)}</span>
                          <Badge variant="outline" className="text-[10px]">{dl.status === 'completed' ? t('تم الطعن', 'Recours exercé') : t('منتهي', 'Expiré')}</Badge>
                          <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={() => deleteMutation.mutate(dl.id)}>
                            <Trash2 className="h-3 w-3 text-muted-foreground" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('إضافة أجل قانوني', 'Ajouter un délai légal')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('الملف القضائي *', 'Dossier judiciaire *')}</label>
              <Select value={formCaseId} onValueChange={setFormCaseId}>
                <SelectTrigger><SelectValue placeholder={t('اختر الملف', 'Choisir le dossier')} /></SelectTrigger>
                <SelectContent>
                  {casesList.map((c: any) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.title} {c.case_number ? `(${displayCaseNumber(c.case_number, lang)})` : ''} {c.court ? `— ${c.court}` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('نوع الأجل *', 'Type de délai *')}</label>
              <Select value={formType} onValueChange={setFormType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(deadlineTypes).map(([key, val]) => (
                    <SelectItem key={key} value={key}>
                      {val.label} ({lang === 'ar' ? `${val.days} يوما` : `${val.days} jours`})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[10px] text-muted-foreground mt-1">
                {deadlineTypes[formType]?.description}
              </p>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('تاريخ التبليغ *', 'Date de notification *')}</label>
              <Input type="date" value={formNotificationDate} onChange={(e) => setFormNotificationDate(e.target.value)} />
              {formNotificationDate && formType && (
                <p className="text-[10px] text-primary mt-1 font-medium">
                  {t('ينتهي الأجل في:', 'Le délai expire le :')} {(() => {
                    const d = new Date(formNotificationDate);
                    d.setDate(d.getDate() + (deadlineTypes[formType]?.days || 30));
                    return d.toISOString().slice(0, 10);
                  })()}
                </p>
              )}
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('ملاحظات', 'Notes')}</label>
              <Textarea value={formNotes} onChange={(e) => setFormNotes(e.target.value)} placeholder={t('ملاحظات إضافية...', 'Notes supplémentaires...')} rows={2} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <DialogClose asChild>
              <Button variant="outline">{t('إلغاء', 'Annuler')}</Button>
            </DialogClose>
            <Button
              onClick={() => createMutation.mutate({
                case_id: formCaseId,
                deadline_type: formType,
                notification_date: formNotificationDate,
                notes: formNotes || null,
              })}
              disabled={!formCaseId || !formNotificationDate}
            >
              {t('حفظ الأجل', 'Enregistrer le délai')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default LegalDeadlines;
