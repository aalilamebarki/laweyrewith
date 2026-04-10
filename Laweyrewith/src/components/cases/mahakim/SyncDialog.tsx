import { useState, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { RefreshCw, CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import { resolvePortalCourts } from '@/lib/court-mapping';
import { CaseNumberInput } from '@/components/cases/CaseNumberInput';
import type { SyncJob } from '@/hooks/useMahakimSync';

interface SyncDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialCaseNumber: string;
  courtName?: string | null;
  latestJob: SyncJob | null;
  onConfirm: (appealCourt: string, firstInstanceCourt?: string) => void;
}

export const SyncDialog = ({
  open,
  onOpenChange,
  initialCaseNumber,
  courtName,
  latestJob,
  onConfirm,
}: SyncDialogProps) => {
  const [caseNumRaw, setCaseNumRaw] = useState(initialCaseNumber);

  const handleOpenChange = (isOpen: boolean) => {
    if (isOpen) setCaseNumRaw(initialCaseNumber || '');
    onOpenChange(isOpen);
  };

  const parsedCode = useMemo(() => (caseNumRaw.split('/')[1] || ''), [caseNumRaw]);
  const resolved = useMemo(() => resolvePortalCourts(courtName, parsedCode), [courtName, parsedCode]);

  const isFormValid = useMemo(() => {
    const parts = caseNumRaw.split('/');
    return parts.length === 3 &&
      parts[0].trim() !== '' &&
      parts[1].trim().length === 4 && /^\d{4}$/.test(parts[1].trim()) &&
      parts[2].trim().length === 4 && /^\d{4}$/.test(parts[2].trim()) &&
      resolved.appealPortalLabel !== null;
  }, [caseNumRaw, resolved.appealPortalLabel]);

  const handleConfirm = () => {
    if (!isFormValid || !resolved.appealPortalLabel) return;
    onConfirm(resolved.appealPortalLabel, resolved.primaryPortalLabel || undefined);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md" dir="ltr">
        <DialogHeader>
          <DialogTitle>Synchroniser le dossier depuis le portail Mahakim</DialogTitle>
          <DialogDescription>Vérifiez le numéro du dossier avant la synchronisation</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label className="font-medium">Numéro du dossier *</Label>
            <CaseNumberInput
              value={caseNumRaw}
              onChange={setCaseNumRaw}
              autoFocus
              showCategory={false}
            />
          </div>

          <CourtResolutionStatus resolved={resolved} courtName={courtName} />

          {latestJob?.status === 'failed' && (
            <p className="text-[10px] text-amber-600 bg-amber-50 dark:bg-amber-950/30 rounded p-2">
              💡 La tentative précédente a échoué — un fournisseur alternatif sera essayé automatiquement
            </p>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button onClick={handleConfirm} disabled={!isFormValid} className="gap-2">
            <RefreshCw className="h-4 w-4" />
            Lancer la synchronisation
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const CourtResolutionStatus = ({ resolved, courtName }: { resolved: ReturnType<typeof resolvePortalCourts>; courtName?: string | null }) => {
  if (resolved.appealPortalLabel) {
    return (
      <div className="flex items-start gap-2 p-2.5 rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs">
          <p className="font-medium text-emerald-700 dark:text-emerald-400">Tribunal identifié automatiquement</p>
          <p className="text-muted-foreground">
            Cour d'appel : <span className="font-semibold">{resolved.appealLabel}</span>
          </p>
          {resolved.primaryLabel && (
            <p className="text-muted-foreground">
              Tribunal de première instance : <span className="font-semibold">{resolved.primaryLabel}</span>
            </p>
          )}
        </div>
      </div>
    );
  }

  if (courtName) {
    return (
      <div className="flex items-start gap-2 p-2.5 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
        <div className="text-xs">
          <p className="font-medium text-amber-700 dark:text-amber-400">Tribunal non reconnu</p>
          <p className="text-muted-foreground">Le tribunal enregistré "{courtName}" n'existe pas dans la carte des tribunaux.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2 p-2.5 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
      <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
      <p className="text-xs text-amber-700 dark:text-amber-400">Veuillez d'abord définir le tribunal dans les données du dossier.</p>
    </div>
  );
};
