import { getAuthToken } from '@/lib/authClient';
import { useState, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import {
  ChevronsUpDown, Check, Download, Loader2,
  AlertCircle, Scale, CheckCircle2, Clock,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { apiPost } from '@/lib/api';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { CaseNumberInput } from '@/components/cases/CaseNumberInput';
import { getCategoryFromCode, CASE_CODE_MAP, buildFlatCourtList, COURT_HIERARCHY, type FlatCourtEntry } from '@/lib/court-mapping';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: (caseId: string) => void;
}

type Phase = 'idle' | 'saving' | 'done';

function resolveScraperCourts(entry: FlatCourtEntry): { appealCourt: string; firstInstanceCourt?: string } {
  if (entry.level === 'ابتدائية' && entry.appellateIdx >= 0) {
    const appellate = COURT_HIERARCHY[entry.appellateIdx];
    return {
      appealCourt: appellate?.portalLabel || entry.portalLabel,
      firstInstanceCourt: entry.portalLabel,
    };
  }
  if (entry.level === 'استئناف') return { appealCourt: entry.portalLabel };
  return { appealCourt: entry.portalLabel };
}

function getCategoryLabel(code: string): string {
  if (!code || code.length < 2) return '';
  const cat = getCategoryFromCode(code);
  if (cat === 'commercial') return 'تجاري';
  if (cat === 'administrative') return 'إداري';
  const prefix = code.substring(0, 2);
  if (['21', '22', '23', '24', '25', '26', '27', '28', '29', '31', '32', '41'].includes(prefix)) return 'جنائي';
  if (['16'].includes(prefix)) return 'أسري';
  if (['15'].includes(prefix)) return 'شغل';
  if (['14'].includes(prefix)) return 'عقاري';
  return 'مدني';
}

const ImportCaseDialog = ({ open, onOpenChange, onImported }: Props) => {
  const { user } = useAuth();

  const [caseNumberRaw, setCaseNumberRaw] = useState('');
  const [courtPopoverOpen, setCourtPopoverOpen] = useState(false);
  const [courtSearchTerm, setCourtSearchTerm] = useState('');
  const [selectedCourt, setSelectedCourt] = useState<FlatCourtEntry | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [savedCaseId, setSavedCaseId] = useState<string | null>(null);

  const parts = useMemo(() => {
    const p = caseNumberRaw.split('/');
    return { numero: p[0]?.trim() || '', code: p[1]?.trim() || '', annee: p[2]?.trim() || '' };
  }, [caseNumberRaw]);

  const isValidNumber = parts.numero && parts.code.length === 4 && parts.annee.length === 4;

  const flatCourtList = useMemo(() => {
    let list = buildFlatCourtList(parts.code.length === 4 ? parts.code : undefined);
    if (courtSearchTerm) {
      const q = courtSearchTerm.toLowerCase();
      list = list.filter(c =>
        c.label.toLowerCase().includes(q) ||
        c.portalLabel.toLowerCase().includes(q) ||
        (c.parentLabel || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [parts.code, courtSearchTerm]);

  const handleReset = () => {
    setPhase('idle');
    setErrorMessage('');
    setSavedCaseId(null);
  };

  const handleClose = () => {
    if (phase === 'saving') return;
    setCaseNumberRaw('');
    setSelectedCourt(null);
    setCourtSearchTerm('');
    handleReset();
    onOpenChange(false);
  };

  const handleQuickImport = async () => {
    if (!isValidNumber || !selectedCourt || !user?.id) return;
    setPhase('saving');
    setErrorMessage('');

    try {
      const { appealCourt, firstInstanceCourt } = resolveScraperCourts(selectedCourt);
      const isFirstInstance = selectedCourt.level === 'ابتدائية';
      const caseNumber = caseNumberRaw.trim();

      let caseId: string;
      try {
        const { data: caseData } = await apiPost('/api/crud/cases', {
          title: `ملف ${caseNumber} - ${selectedCourt.label}`,
          court: selectedCourt.label,
          court_level: isFirstInstance ? 'first_instance' : 'appellate',
          case_number: caseNumber,
          case_type: CASE_CODE_MAP[parts.code] || getCategoryLabel(parts.code),
          status: 'active',
        });
        if (!caseData?.id) {
          setErrorMessage('Échec de l\'enregistrement du dossier : erreur indéterminée');
          setPhase('idle');
          return;
        }
        caseId = caseData.id;
      } catch (saveErr: any) {
        setErrorMessage('Échec de l\'enregistrement : ' + (saveErr.message || 'erreur indéterminée'));
        setPhase('idle');
        return;
      }
      setSavedCaseId(caseId);

      const accessToken = getAuthToken();

      if (!accessToken) {
        console.warn('[quick-import] no access token — skipping background sync');
        setPhase('done');
        toast.success('Dossier enregistré avec succès', { duration: 3000 });
        return;
      }
      fetch('/api/mahakim/quick-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          caseId,
          caseNumber,
          appealCourt,
          firstInstanceCourt,
          userId: user.id,
          accessToken,
        }),
      }).catch(err => {
        console.warn('[quick-import] background trigger failed:', err.message);
      });

      setPhase('done');

      toast.success('✅ Dossier enregistré — récupération des données depuis le portail Mahakim en arrière-plan', {
        description: 'Vous pouvez continuer à travailler normalement. Les parties du dossier apparaîtront une fois la récupération terminée.',
        duration: 8000,
      });

      setTimeout(() => {
        onImported(caseId);
        handleClose();
      }, 1200);

    } catch (err: unknown) {
      setErrorMessage('Erreur inattendue : ' + (err.message || ''));
      setPhase('idle');
    }
  };

  const canImport = isValidNumber && !!selectedCourt && phase === 'idle';

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) handleClose(); else onOpenChange(v); }}>
      <DialogContent className="max-w-lg" dir="ltr">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Download className="h-5 w-5 text-primary" />
            Importer un dossier depuis le portail Mahakim
          </DialogTitle>
          <DialogDescription className="text-xs">
            {phase === 'idle' && 'Saisissez le numéro du dossier et le tribunal — l\'enregistrement sera immédiat et la récupération se fera en arrière-plan'}
            {phase === 'saving' && 'Enregistrement du dossier dans la base de données...'}
            {phase === 'done' && 'Dossier enregistré avec succès — récupération en cours en arrière-plan'}
          </DialogDescription>
        </DialogHeader>

        {phase === 'done' ? (
          <div className="flex flex-col items-center justify-center py-8 gap-3 text-center">
            <div className="rounded-full bg-emerald-100 dark:bg-emerald-900/30 p-4">
              <CheckCircle2 className="h-10 w-10 text-emerald-600 dark:text-emerald-400" />
            </div>
            <h3 className="font-semibold text-base">Dossier enregistré !</h3>
            <p className="text-sm text-muted-foreground max-w-xs">
              Le dossier est sauvegardé dans la base de données. Le scraper récupère les parties et les audiences depuis le portail Mahakim en arrière-plan.
            </p>
            <div className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-md px-3 py-2">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>Une fois la récupération terminée, ouvrez le dossier pour identifier les parties que vous représentez</span>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Numéro du dossier * <span className="text-xs text-muted-foreground">(numéro/code/année)</span></Label>
              <CaseNumberInput value={caseNumberRaw} onChange={setCaseNumberRaw} disabled={phase === 'saving'} />
              {isValidNumber && (
                <p className="text-[10px] text-emerald-600 flex items-center gap-1">
                  <Check className="h-3 w-3" /> Format valide — {getCategoryLabel(parts.code) || 'مدني'}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Tribunal * <span className="text-xs text-muted-foreground">(première instance / appel)</span></Label>
              <Popover open={courtPopoverOpen} onOpenChange={setCourtPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    disabled={phase === 'saving'}
                    className="w-full justify-between font-normal"
                  >
                    <div className="flex flex-col items-start min-w-0">
                      <span className="truncate">{selectedCourt?.label || 'Sélectionner le tribunal...'}</span>
                      {selectedCourt?.parentLabel && (
                        <span className="text-[10px] text-muted-foreground truncate">Rattaché à {selectedCourt.parentLabel}</span>
                      )}
                    </div>
                    <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50 ml-auto" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  className="w-[--radix-popover-trigger-width] p-0"
                  align="start"
                  side="bottom"
                  avoidCollisions={false}
                  sideOffset={4}
                >
                  <Command shouldFilter={false}>
                    <CommandInput placeholder="Rechercher un tribunal..." value={courtSearchTerm} onValueChange={setCourtSearchTerm} />
                    <CommandList className="max-h-[220px] overflow-y-auto">
                      <CommandEmpty>Aucun résultat</CommandEmpty>
                      <CommandGroup>
                        {flatCourtList.map((entry, i) => (
                          <CommandItem
                            key={`${entry.label}-${i}`}
                            value={entry.label}
                            onSelect={() => { setSelectedCourt(entry); setCourtPopoverOpen(false); setCourtSearchTerm(''); }}
                            className={entry.level === 'ابتدائية' ? 'pl-6' : ''}
                          >
                            <Check className={cn("mr-2 h-4 w-4", selectedCourt?.label === entry.label ? "opacity-100" : "opacity-0")} />
                            <div>
                              <span>{entry.label}</span>
                              {entry.parentLabel && <span className="text-xs text-muted-foreground ml-2">({entry.parentLabel})</span>}
                            </div>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>

              {selectedCourt && (
                <p className="text-[10px] text-muted-foreground">
                  {selectedCourt.level === 'ابتدائية'
                    ? `🔍 Recherche dans le tribunal de première instance ${selectedCourt.label} sous ${selectedCourt.parentLabel}`
                    : selectedCourt.level === 'استئناف'
                    ? '🔍 Recherche directe dans la cour d\'appel'
                    : '🔍 Recherche dans la Cour de cassation'}
                </p>
              )}
            </div>

            <div className="rounded-md border bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 p-3 text-xs text-blue-700 dark:text-blue-400 space-y-1.5">
              <div className="flex items-start gap-2">
                <Scale className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-medium">Comment fonctionne l'importation rapide ?</p>
                  <ul className="space-y-0.5 opacity-80 list-none">
                    <li>① Le dossier est enregistré instantanément dans la base de données (&lt;2 secondes)</li>
                    <li>② Le scraper commence à récupérer les parties et les audiences en arrière-plan</li>
                    <li>③ Vous pouvez fermer la page — la récupération continue jusqu'à son achèvement</li>
                    <li>④ Une fois terminée, ouvrez le dossier pour identifier vos clients</li>
                  </ul>
                </div>
              </div>
            </div>

            {errorMessage && (
              <Alert variant="destructive">
                <AlertTitle>Échec de l'enregistrement</AlertTitle>
                <AlertDescription>{errorMessage}</AlertDescription>
              </Alert>
            )}

            {phase === 'saving' && (
              <div className="flex flex-col items-center gap-2 py-3">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                <p className="text-sm text-muted-foreground">Enregistrement du dossier en cours...</p>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="gap-2">
          {phase === 'idle' && (
            <>
              <Button variant="outline" onClick={handleClose}>Annuler</Button>
              <Button
                onClick={handleQuickImport}
                disabled={!canImport}
                className="gap-2"
                data-testid="button-quick-import"
              >
                <Download className="h-4 w-4" />
                Importer le dossier
              </Button>
            </>
          )}
          {phase === 'saving' && (
            <Button disabled className="gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Enregistrement en cours...
            </Button>
          )}
          {phase === 'done' && (
            <Button variant="outline" onClick={handleClose}>Fermer</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ImportCaseDialog;
