import { useState, useEffect, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { ArrowRight, Eye, FileText, Loader2, Scale } from 'lucide-react';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { useClients } from '@/hooks/useClients';
import { useCases } from '@/hooks/useCases';
import { useLetterheadOptions } from '@/hooks/useInvoices';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/hooks/use-toast';
import { apiPost } from '@/lib/api';
import { storageFrom } from '@/lib/storageClient';
import { useAuth } from '@/hooks/useAuth';
import { displayCaseNumber } from '@/lib/formatters';
import type { LiquidationStatementRecord } from '@/hooks/useLiquidationStatements';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
  editStatement?: LiquidationStatementRecord | null;
}

const fmt = (n: number) => isFinite(n) ? n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0,00';

const CreateLiquidationDialog = ({ open, onOpenChange, onSaved, editStatement }: Props) => {
  const { t, lang } = useLanguage();
  const { toast } = useToast();
  const { user } = useAuth();
  const { clients } = useClients();
  const { cases } = useCases({ withClients: true });
  const letterheads = useLetterheadOptions();

  const [step, setStep] = useState<'form' | 'preview'>('form');
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);

  const tt = (ar: string, fr: string) => lang === 'ar' ? ar : fr;

  const [form, setForm] = useState({
    clientId: '',
    caseId: '',
    letterheadId: '',
    officeReference: '',
    executionFileNumber: '',
    lawyerFees: '',
    courtFees: '',
    travelFees: '',
    taxRate: '10',
    depositAmount: '',
    bankAccountSpecial: '',
    bankAccountGeneral: '',
    signatoryName: '',
    signatoryCin: '',
    notes: '',
  });

  // Hydrate from edit record
  useEffect(() => {
    if (!open) return;
    if (editStatement) {
      setForm({
        clientId:            editStatement.client_id || '',
        caseId:              editStatement.case_id   || '',
        letterheadId:        editStatement.letterhead_id || '',
        officeReference:     editStatement.office_reference || '',
        executionFileNumber: editStatement.execution_file_number || '',
        lawyerFees:          String(editStatement.lawyer_fees   ?? ''),
        courtFees:           String(editStatement.court_fees    ?? ''),
        travelFees:          String(editStatement.travel_fees   ?? ''),
        taxRate:             String(editStatement.tax_rate      ?? '10'),
        depositAmount:       String(editStatement.deposit_amount ?? ''),
        bankAccountSpecial:  editStatement.bank_account_special  || '',
        bankAccountGeneral:  editStatement.bank_account_general || '',
        signatoryName:       editStatement.signatory_name || '',
        signatoryCin:        editStatement.signatory_cin  || '',
        notes:               editStatement.notes || '',
      });
    } else {
      // sensible defaults: pre-select first letterhead
      setForm(f => ({
        ...f,
        letterheadId: f.letterheadId || letterheads[0]?.id || '',
      }));
    }
    setStep('form');
  }, [open, editStatement, letterheads]);

  const update = (key: keyof typeof form, value: string) => setForm(f => ({ ...f, [key]: value }));

  // Filter cases by selected client
  const availableCases = useMemo(() => {
    if (!form.clientId) return cases;
    return cases.filter(c => c.client_id === form.clientId);
  }, [cases, form.clientId]);

  // Live calculations
  const calc = useMemo(() => {
    const lawyer = parseFloat(form.lawyerFees) || 0;
    const court  = parseFloat(form.courtFees)  || 0;
    const travel = parseFloat(form.travelFees) || 0;
    const rate   = parseFloat(form.taxRate)    || 0;
    const deposit = parseFloat(form.depositAmount) || 0;

    const subtotal   = lawyer + court + travel;
    const taxAmount  = +(subtotal * rate / 100).toFixed(2);
    const total      = +(subtotal + taxAmount).toFixed(2);
    const balance    = +(deposit - total).toFixed(2);

    return { lawyer, court, travel, rate, deposit, subtotal, taxAmount, total, balance };
  }, [form]);

  const canSubmit = !!form.clientId && (calc.lawyer > 0 || calc.court > 0 || calc.travel > 0);

  const handleSubmit = async () => {
    if (!canSubmit || !user?.id) return;
    setSaving(true);
    try {
      // Build the liquidation payload
      const liquidation = {
        client_id:             form.clientId || null,
        case_id:               form.caseId || null,
        letterhead_id:         form.letterheadId || null,
        office_reference:      form.officeReference || null,
        execution_file_number: form.executionFileNumber || null,
        lawyer_fees:           calc.lawyer,
        court_fees:            calc.court,
        travel_fees:           calc.travel,
        tax_rate:              calc.rate,
        tax_amount:            calc.taxAmount,
        total_amount:          calc.total,
        deposit_amount:        calc.deposit,
        balance_to_client:     calc.balance,
        bank_account_special:  form.bankAccountSpecial || null,
        bank_account_general:  form.bankAccountGeneral || null,
        signatory_name:        form.signatoryName || null,
        signatory_cin:         form.signatoryCin  || null,
        notes:                 form.notes || null,
      };

      const body = editStatement
        ? { isEdit: true,
            stmtId: editStatement.id,
            signatureUuid: editStatement.signature_uuid,
            statementNumber: editStatement.statement_number,
            liquidation }
        : { isEdit: false, liquidation };

      const saveRes = await apiPost<{ stmtId: string; signatureUuid: string; statementNumber: string }>(
        '/api/liquidation-save',
        body,
      );

      // Build a record for HTML generation
      const selectedClient = clients.find(c => c.id === form.clientId) || null;
      const selectedCase   = cases.find(c => c.id === form.caseId)     || null;
      const selectedLh     = letterheads.find(l => l.id === form.letterheadId) || null;

      const fullRecord: LiquidationStatementRecord = {
        id:             saveRes.stmtId,
        user_id:        user.id,
        client_id:      form.clientId || null,
        case_id:        form.caseId || null,
        letterhead_id:  form.letterheadId || null,
        statement_number: saveRes.statementNumber,
        signature_uuid:   saveRes.signatureUuid,
        office_reference: form.officeReference || null,
        execution_file_number: form.executionFileNumber || null,
        lawyer_fees:    calc.lawyer,
        court_fees:     calc.court,
        travel_fees:    calc.travel,
        tax_rate:       calc.rate,
        tax_amount:     calc.taxAmount,
        total_amount:   calc.total,
        deposit_amount: calc.deposit,
        balance_to_client: calc.balance,
        bank_account_special: form.bankAccountSpecial || null,
        bank_account_general: form.bankAccountGeneral || null,
        signatory_name: form.signatoryName || null,
        signatory_cin:  form.signatoryCin  || null,
        pdf_path:       null,
        status:         'issued',
        notes:          form.notes || null,
        created_at:     new Date().toISOString(),
        clients: selectedClient
          ? { full_name: selectedClient.full_name, cin: selectedClient.cin, phone: selectedClient.phone }
          : null,
        cases: selectedCase
          ? { title: selectedCase.title, case_number: selectedCase.case_number, court: selectedCase.court, case_type: selectedCase.case_type }
          : null,
        letterheads: selectedLh
          ? { lawyer_name: selectedLh.lawyer_name, name_fr: selectedLh.name_fr,
              title_ar: selectedLh.title_ar, title_fr: selectedLh.title_fr,
              bar_name_ar: selectedLh.bar_name_ar, bar_name_fr: selectedLh.bar_name_fr,
              address: selectedLh.address, city: selectedLh.city,
              phone: selectedLh.phone, email: selectedLh.email,
              header_data: selectedLh.header_data, template_path: selectedLh.template_path }
          : null,
      };

      // Generate HTML → PDF → upload → patch pdf_path
      const { generateLiquidationHtml } = await import('@/lib/generate-liquidation-html');
      const html = await generateLiquidationHtml(fullRecord);

      const pdfRes = await fetch('/api/html-to-pdf', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('auth_token') || ''}`,
        },
        body: JSON.stringify({ html }),
      });
      if (!pdfRes.ok) throw new Error('PDF generation failed');
      const pdfBlob = await pdfRes.blob();

      const fileName = `${user.id}/liquidation-statements/${saveRes.stmtId}.pdf`;
      const uploadRes = await storageFrom('invoices').upload(fileName, pdfBlob);
      if (uploadRes.error) throw new Error(uploadRes.error.message || 'Upload failed');

      // Persist pdf_path on the record
      const pdfPath = uploadRes.data?.path || fileName;
      await fetch(`/api/crud/liquidation-statements/${saveRes.stmtId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('auth_token') || ''}`,
        },
        body: JSON.stringify({ pdf_path: pdfPath }),
      });

      // Trigger download for the user
      const url = URL.createObjectURL(pdfBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `bayan-tasfiya-${saveRes.statementNumber}.pdf`;
      a.click();
      URL.revokeObjectURL(url);

      toast({
        title: tt('تم إنشاء بيان التصفية', 'État de liquidation créé'),
        description: tt(`الرقم: ${saveRes.statementNumber}`, `N° : ${saveRes.statementNumber}`),
      });
      onSaved();
      onOpenChange(false);
    } catch (e: unknown) {
      toast({
        title: tt('خطأ أثناء الحفظ', 'Erreur lors de l\'enregistrement'),
        description: String(e instanceof Error ? e.message : e),
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleShowPreview = () => {
    if (!canSubmit) return;
    setStep('preview');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Scale className="h-5 w-5 text-primary" />
            {editStatement
              ? tt('تعديل بيان التصفية', 'Modifier l\'état de liquidation')
              : tt('بيان تصفية جديد', 'Nouvel état de liquidation')}
          </DialogTitle>
          <DialogDescription>
            {tt('املأ تفاصيل التصفية لإنشاء وثيقة PDF رسمية', 'Renseignez les détails pour générer un PDF officiel')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {step === 'preview' ? (
            <div className="space-y-4">
              <Card>
                <CardContent className="pt-4 space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground">{tt('الموكل', 'Client')}</span>
                    <span className="font-semibold">{clients.find(c => c.id === form.clientId)?.full_name || '—'}</span>
                  </div>
                  {form.executionFileNumber && (
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">{tt('رقم الملف التنفيذي', 'N° dossier exécution')}</span>
                      <span className="font-mono">{form.executionFileNumber}</span>
                    </div>
                  )}
                  <Separator />
                  <div className="flex justify-between text-xs"><span className="text-muted-foreground">{tt('أتعاب الدفاع', 'Honoraires')}</span><span>{fmt(calc.lawyer)} MAD</span></div>
                  <div className="flex justify-between text-xs"><span className="text-muted-foreground">{tt('المصاريف القضائية', 'Frais judiciaires')}</span><span>{fmt(calc.court)} MAD</span></div>
                  <div className="flex justify-between text-xs"><span className="text-muted-foreground">{tt('مصاريف التنقلات', 'Déplacements')}</span><span>{fmt(calc.travel)} MAD</span></div>
                  <div className="flex justify-between text-xs"><span className="text-muted-foreground">TVA ({calc.rate}%)</span><span className="text-destructive">{fmt(calc.taxAmount)} MAD</span></div>
                  <Separator />
                  <div className="flex justify-between text-sm font-bold"><span>{tt('المجموع', 'Total')}</span><span className="text-primary">{fmt(calc.total)} MAD</span></div>
                  <div className="flex justify-between text-xs"><span className="text-muted-foreground">{tt('مبلغ الوديعة', 'Dépôt')}</span><span>{fmt(calc.deposit)} MAD</span></div>
                  <div className="flex justify-between text-base font-bold border-t pt-2">
                    <span>{tt('المتبقي للموكل', 'Solde au client')}</span>
                    <span className={calc.balance < 0 ? 'text-destructive' : 'text-primary'}>{fmt(calc.balance)} MAD</span>
                  </div>
                </CardContent>
              </Card>

              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setStep('form')} className="flex-1 gap-1.5">
                  <ArrowRight className="h-4 w-4" /> {tt('تعديل', 'Modifier')}
                </Button>
                <Button onClick={handleSubmit} disabled={saving} className="flex-1 gap-1.5">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
                  {saving ? tt('جاري الحفظ...', 'Enregistrement...') : tt('تأكيد وإصدار PDF', 'Confirmer et générer PDF')}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Top: client / letterhead / case */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">{tt('الموكل', 'Client')} *</Label>
                  <SearchableSelect
                    options={clients.map(c => ({ value: c.id, label: c.full_name, sublabel: c.cin || c.phone || undefined }))}
                    value={form.clientId}
                    onValueChange={v => { update('clientId', v); update('caseId', ''); }}
                    placeholder={tt('اختر', 'Choisir')}
                    searchPlaceholder={tt('ابحث...', 'Rechercher...')}
                    triggerClassName="text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">{tt('الترويسة', 'En-tête')}</Label>
                  <SearchableSelect
                    options={letterheads.map(l => ({ value: l.id, label: l.lawyer_name }))}
                    value={form.letterheadId}
                    onValueChange={v => update('letterheadId', v)}
                    placeholder={tt('اختر', 'Choisir')}
                    searchPlaceholder={tt('ابحث...', 'Rechercher...')}
                    triggerClassName="text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">{tt('الملف', 'Dossier')}</Label>
                  <SearchableSelect
                    options={availableCases.map(c => ({
                      value: c.id,
                      label: c.title,
                      sublabel: c.case_number ? displayCaseNumber(c.case_number, isAr ? 'ar' : 'fr') : undefined,
                    }))}
                    value={form.caseId}
                    onValueChange={v => {
                      update('caseId', v);
                      const c = availableCases.find(x => x.id === v);
                      if (c && !form.executionFileNumber && c.case_number) {
                        update('executionFileNumber', c.case_number);
                      }
                    }}
                    placeholder={tt('اختر ملفا (اختياري)', 'Choisir un dossier (optionnel)')}
                    searchPlaceholder={tt('ابحث...', 'Rechercher...')}
                    triggerClassName="text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">{tt('رقم الملف التنفيذي', 'N° dossier exécution')}</Label>
                  <Input value={form.executionFileNumber} onChange={e => update('executionFileNumber', e.target.value)} className="text-sm" />
                  {(() => {
                    const c = availableCases.find(x => x.id === form.caseId);
                    return c?.case_type ? (
                      <p className="text-[10px] text-muted-foreground">
                        {tt('نوع القضية', 'Type de dossier')} : <span className="font-semibold text-foreground">{c.case_type}</span>
                      </p>
                    ) : null;
                  })()}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">{tt('مرجع المكتب', 'Réf. cabinet')}</Label>
                <Input value={form.officeReference} onChange={e => update('officeReference', e.target.value)} placeholder={tt('يستخدم الرقم التسلسلي إن ترك فارغا', 'Le numéro séquentiel sera utilisé si vide')} className="text-sm" />
              </div>

              {/* Amounts */}
              <Card className="border-primary/20">
                <CardContent className="pt-3 space-y-3">
                  <div className="text-xs font-semibold text-foreground">{tt('المبالغ', 'Montants')} (MAD)</div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[10px]">{tt('أتعاب الدفاع', 'Honoraires')}</Label>
                      <Input type="number" min="0" step="0.01" value={form.lawyerFees} onChange={e => update('lawyerFees', e.target.value)} placeholder="0.00" className="text-xs h-8" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">{tt('المصاريف القضائية', 'Frais judiciaires')}</Label>
                      <Input type="number" min="0" step="0.01" value={form.courtFees} onChange={e => update('courtFees', e.target.value)} placeholder="0.00" className="text-xs h-8" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">{tt('مصاريف التنقلات', 'Déplacements')}</Label>
                      <Input type="number" min="0" step="0.01" value={form.travelFees} onChange={e => update('travelFees', e.target.value)} placeholder="0.00" className="text-xs h-8" />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[10px]">TVA (%)</Label>
                      <Input type="number" min="0" max="100" step="1" value={form.taxRate} onChange={e => update('taxRate', e.target.value)} placeholder="20" className="text-xs h-8" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">{tt('مبلغ TVA', 'Montant TVA')}</Label>
                      <div className="h-8 flex items-center justify-center rounded-md border bg-muted/30 text-xs text-destructive font-semibold">{fmt(calc.taxAmount)}</div>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">{tt('المجموع', 'Total')}</Label>
                      <div className="h-8 flex items-center justify-center rounded-md border bg-primary/10 text-xs font-bold text-primary">{fmt(calc.total)}</div>
                    </div>
                  </div>
                  <Separator />
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[10px]">{tt('مبلغ الوديعة المسلمة من الموكل', 'Dépôt reçu du client')}</Label>
                      <Input type="number" min="0" step="0.01" value={form.depositAmount} onChange={e => update('depositAmount', e.target.value)} placeholder="0.00" className="text-xs h-8" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">{tt('المتبقي للموكل', 'Solde au client')}</Label>
                      <div className={`h-8 flex items-center justify-center rounded-md border text-xs font-bold ${calc.balance < 0 ? 'bg-destructive/10 text-destructive' : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'}`}>
                        {fmt(calc.balance)}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Bank info */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">{tt('الحساب البنكي العام للمكتب', 'Compte bancaire général (cabinet)')}</Label>
                  <Input value={form.bankAccountGeneral} onChange={e => update('bankAccountGeneral', e.target.value)} className="text-sm font-mono" dir="ltr" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">{tt('الحساب الخاص بالموكل (CARPA)', 'Compte spécial client (CARPA)')}</Label>
                  <Input value={form.bankAccountSpecial} onChange={e => update('bankAccountSpecial', e.target.value)} className="text-sm font-mono" dir="ltr" />
                </div>
              </div>

              {/* Signatory (اتفاق إشهاد) */}
              <Card className="bg-muted/30">
                <CardContent className="pt-3 space-y-2">
                  <div className="text-xs font-semibold">{tt('بيانات الإشهاد (الموكل)', 'Attestation (client)')}</div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[10px]">{tt('الاسم الكامل للموقع', 'Nom complet du signataire')}</Label>
                      <Input value={form.signatoryName} onChange={e => update('signatoryName', e.target.value)} className="text-xs h-8" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">{tt('رقم بطاقة التعريف', 'CIN')}</Label>
                      <Input value={form.signatoryCin} onChange={e => update('signatoryCin', e.target.value)} className="text-xs h-8 font-mono" dir="ltr" />
                    </div>
                  </div>
                </CardContent>
              </Card>

              <div className="space-y-1.5">
                <Label className="text-xs">{tt('ملاحظات', 'Notes')}</Label>
                <Textarea value={form.notes} onChange={e => update('notes', e.target.value)} rows={2} className="text-sm" />
              </div>

              <Button onClick={handleShowPreview} disabled={!canSubmit || previewing} className="w-full gap-2">
                <Eye className="h-4 w-4" /> {tt('معاينة قبل الإصدار', 'Aperçu avant émission')}
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default CreateLiquidationDialog;
