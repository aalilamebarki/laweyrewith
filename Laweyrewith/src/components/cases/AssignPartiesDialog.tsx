import { getAuthToken } from '@/lib/authClient';
import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Loader2, Users, CheckCircle2, AlertCircle, UserPlus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { apiGet, apiPost, apiPut } from '@/lib/api';
import { toast } from 'sonner';
import { useLanguage } from '@/context/LanguageContext';

interface Party {
  id: string;
  name: string;
  party_type: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  caseId: string;
  caseTitle?: string;
  onAssigned?: () => void;
}

const AssignPartiesDialog = ({ open, onOpenChange, caseId, caseTitle, onAssigned }: Props) => {
  const { user } = useAuth();
  const { t, lang } = useLanguage();

  const PARTY_TYPE_LABELS: Record<string, { ar: string; fr: string; color: string }> = {
    plaintiff:         { ar: 'مدعي',         fr: 'Demandeur',         color: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400' },
    defendant:         { ar: 'مدعى عليه',    fr: 'Défendeur',         color: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400' },
    appellant:         { ar: 'مستأنف',       fr: 'Appelant',          color: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400' },
    respondent:        { ar: 'مستأنف عليه',  fr: 'Intimé',            color: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400' },
    applicant:         { ar: 'طالب',         fr: 'Requérant',         color: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400' },
    petitioner:        { ar: 'عارض',         fr: 'Pétitionnaire',     color: 'bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-400' },
    intervenor:        { ar: 'متدخل',        fr: 'Intervenant',       color: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400' },
    public_prosecutor: { ar: 'النيابة العامة', fr: 'Ministère public', color: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400' },
  };

  const [parties, setParties] = useState<Party[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [done, setDone] = useState(false);
  const [scrapeStatus, setScrapeStatus] = useState<'pending' | 'running' | 'done' | 'failed' | null>(null);

  useEffect(() => {
    if (!open || !caseId) return;
    setLoading(true);
    setDone(false);
    setSelected(new Set());
    setScrapeStatus(null);

    const loadData = async () => {
      try {
        const tok = getAuthToken();
        const hdrs: Record<string, string> = {};
        if (tok) hdrs['Authorization'] = `Bearer ${tok}`;
        const jobRes = await fetch(`/api/mahakim/case/${caseId}/latest-job`, { headers: hdrs });
        if (jobRes.ok) {
          const job = await jobRes.json();
          if (job) setScrapeStatus(job.status as unknown);
        }
      } catch { /* ignored */ }

      try {
        const { data } = await apiGet(`/api/crud/case-opponents?case_id=${caseId}`);
        setParties(data || []);
      } catch {
        setParties([]);
      }
      setLoading(false);
    };

    loadData();
  }, [open, caseId]);

  const toggleParty = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selected.size === parties.length) setSelected(new Set());
    else setSelected(new Set(parties.map(p => p.id)));
  };

  const handleAssign = async () => {
    if (selected.size === 0 || !user?.id) return;
    setSaving(true);

    try {
      const chosenParties = parties.filter(p => selected.has(p.id));
      const createdIds: string[] = [];

      for (const party of chosenParties) {
        try {
          const { data: clientData } = await apiPost('/api/crud/clients', { full_name: party.name.trim() });
          if (clientData?.id) {
            createdIds.push(clientData.id);
          }
        } catch { /* skip failed */ }
      }

      if (createdIds.length === 0) {
        toast.error(t('فشل إنشاء بطاقات الموكلين', 'Échec de la création des fiches clients'));
        setSaving(false);
        return;
      }

      const firstClientId = createdIds[0];
      const firstPartyName = chosenParties[0]?.name || '';

      await apiPut(`/api/crud/cases/${caseId}`, { client_id: firstClientId });

      const otherParty = parties.find(p => !selected.has(p.id));
      if (otherParty) {
        await apiPut(`/api/crud/cases/${caseId}`, { opposing_party: otherParty.name });
      }

      toast.success(
        lang === 'ar'
          ? `✅ ${createdIds.length === 1 ? firstPartyName : `${createdIds.length} موكلين`} تم تعيينهم للملف`
          : `✅ ${createdIds.length === 1 ? firstPartyName : `${createdIds.length} clients`} assigné(s) au dossier`,
        { duration: 5000 }
      );

      setDone(true);
      onAssigned?.();

      setTimeout(() => {
        onOpenChange(false);
      }, 1500);

    } catch (err: unknown) {
      toast.error(t('خطأ أثناء تعيين الموكلين: ', 'Erreur lors de l\'assignation des clients : ') + (err.message || ''));
    } finally {
      setSaving(false);
    }
  };

  const isStillScraping = scrapeStatus === 'running' || scrapeStatus === 'pending';

  return (
    <Dialog open={open} onOpenChange={v => { if (!saving) onOpenChange(v); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Users className="h-5 w-5 text-primary" />
            {t('تحديد الأطراف الموكلة', 'Identifier les parties clientes')}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {caseTitle && <span className="font-medium text-foreground">{caseTitle} — </span>}
            {t('اختر الأطراف التي تمثلها لإضافتهم تلقائياً كموكلين', 'Sélectionnez les parties que vous représentez pour les ajouter automatiquement comme clients')}
          </DialogDescription>
        </DialogHeader>

        {done ? (
          <div className="flex flex-col items-center justify-center py-8 gap-3">
            <CheckCircle2 className="h-12 w-12 text-emerald-500" />
            <p className="font-semibold">{t('تم تعيين الموكلين بنجاح', 'Clients assignés avec succès')}</p>
          </div>
        ) : loading ? (
          <div className="flex flex-col items-center gap-3 py-8">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">{t('جاري تحميل الأطراف...', 'Chargement des parties...')}</p>
          </div>
        ) : (
          <div className="space-y-4">
            {isStillScraping && (
              <div className="flex items-start gap-2 rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 p-3 text-sm text-amber-700 dark:text-amber-400">
                <Loader2 className="h-4 w-4 animate-spin shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium">{t('جاري الجلب', 'Récupération en cours')}</p>
                  <p className="text-xs opacity-80 mt-0.5">{t('قد لا تكون جميع الأطراف قد وصلت بعد — يمكنك الانتظار أو المتابعة بما هو متاح', 'Toutes les parties ne sont peut-être pas encore chargées — vous pouvez attendre ou continuer avec ce qui est disponible')}</p>
                </div>
              </div>
            )}

            {parties.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-6 text-center">
                {scrapeStatus === 'failed' ? (
                  <>
                    <AlertCircle className="h-10 w-10 text-destructive opacity-60" />
                    <p className="font-medium text-sm">{t('فشل جلب الأطراف من البوابة', 'Échec de la récupération des parties depuis le portail')}</p>
                    <p className="text-xs text-muted-foreground">{t('يمكنك إضافة الموكلين يدوياً من صفحة الموكلين', 'Vous pouvez ajouter les clients manuellement depuis la page clients')}</p>
                  </>
                ) : (
                  <>
                    <Loader2 className="h-10 w-10 text-primary opacity-40 animate-spin" />
                    <p className="font-medium text-sm">
                      {isStillScraping ? t('جاري الجلب — لم تصل الأطراف بعد', 'Récupération en cours — les parties ne sont pas encore arrivées') : t('لا توجد أطراف مسجلة لهذا الملف', 'Aucune partie enregistrée pour ce dossier')}
                    </p>
                    <p className="text-xs text-muted-foreground">{t('انتظر انتهاء الجلب ثم أعد فتح هذه النافذة', 'Attendez la fin de la récupération puis rouvrez cette fenêtre')}</p>
                  </>
                )}
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <UserPlus className="h-4 w-4 text-primary" />
                      <p className="text-sm font-semibold">{parties.length} {t('طرف(أطراف) في الملف', 'partie(s) dans le dossier')}</p>
                    </div>
                    <Button variant="ghost" size="sm" className="text-xs h-7 px-2" onClick={toggleAll}>
                      {selected.size === parties.length ? t('إلغاء تحديد الكل', 'Tout désélectionner') : t('تحديد الكل', 'Tout sélectionner')}
                    </Button>
                  </div>

                  <ScrollArea className="max-h-64 rounded-md border">
                    <div className="divide-y">
                      {parties.map(party => {
                        const meta = PARTY_TYPE_LABELS[party.party_type];
                        const isSelected = selected.has(party.id);
                        return (
                          <label
                            key={party.id}
                            className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-accent/50 transition-colors ${isSelected ? 'bg-primary/5' : ''}`}
                          >
                            <Checkbox
                              checked={isSelected}
                              onCheckedChange={() => toggleParty(party.id)}
                            />
                            <div className="flex-1 min-w-0">
                              <p className="font-medium text-sm truncate">{party.name}</p>
                            </div>
                            {meta && (
                              <Badge variant="secondary" className={`text-[10px] px-1.5 py-0 ${meta.color}`}>
                                {lang === 'ar' ? meta.ar : meta.fr}
                              </Badge>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </ScrollArea>

                  {selected.size > 0 && (
                    <p className="text-xs text-primary font-medium">
                      ✅ {selected.size} {t('طرف(أطراف) محددة — سيتم إنشاء بطاقات الموكلين', 'partie(s) sélectionnée(s) — leurs fiches clients seront créées')}
                    </p>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {!done && (
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              {parties.length === 0 ? t('إغلاق', 'Fermer') : t('إلغاء', 'Annuler')}
            </Button>
            {parties.length > 0 && (
              <Button
                onClick={handleAssign}
                disabled={selected.size === 0 || saving}
                className="gap-2"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                {saving ? t('جاري التعيين...', 'Assignation en cours...') : `${t('تعيين', 'Assigner')} ${selected.size > 0 ? `(${selected.size})` : ''}`}
              </Button>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default AssignPartiesDialog;
