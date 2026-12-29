import { storageFrom } from '@/lib/storageClient';
import { getAuthToken } from '@/lib/authClient';
import { useState, useMemo, useEffect } from 'react';

import { useFormPersist } from '@/hooks/useFormPersist';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { Loader2, Receipt, Eye, ArrowRight, Plus, AlertCircle } from 'lucide-react';
import { apiGet, apiPost, apiPut } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useClients } from '@/hooks/useClients';
import { useCases } from '@/hooks/useCases';
import { useLetterheadOptions, useInvoices } from '@/hooks/useInvoices';
import { useFeeStatements } from '@/hooks/useFeeStatements';
import { formatDateArabic, displayCaseNumber, formatAmount } from '@/lib/formatters';
import CreateCaseDialog from '@/components/cases/CreateCaseDialog';
import { useLanguage } from '@/context/LanguageContext';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}

const CreateInvoiceDialog = ({ open, onOpenChange, onCreated }: Props) => {
  const { t, lang } = useLanguage();
  const { user } = useAuth();
  const { toast } = useToast();
  const { clients } = useClients();
  const { cases, refetch: refetchCases } = useCases({ withClients: false });
  const letterheads = useLetterheadOptions();
  const { invoices: allInvoices } = useInvoices();
  const { statements } = useFeeStatements();
  const [showCaseDialog, setShowCaseDialog] = useState(false);

  const currency = lang === 'ar' ? 'د.م' : 'DH';
  const currencyFull = lang === 'ar' ? 'درهم' : 'DH';

  const PAYMENT_METHODS = [
    { value: 'cash', label: t('نقدا', 'Espèces') },
    { value: 'check', label: t('شيك', 'Chèque') },
    { value: 'transfer', label: t('تحويل بنكي', 'Virement bancaire') },
    { value: 'card', label: t('بطاقة بنكية', 'Carte bancaire') },
  ];

  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState<'form' | 'preview'>('form');
  const [form, setForm] = useState({
    clientId: '',
    caseId: '',
    letterheadId: '',
    feeStatementId: '',
    amount: '',
    description: '',
    paymentMethod: 'cash',
  });

  const draft = useFormPersist<typeof form>('draft-create-invoice');

  useEffect(() => {
    if (!open) return;
    const saved = draft.get();
    if (saved) setForm(saved);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    draft.save(form);
  }, [form, open]);

  const update = (field: string, value: string) => setForm(prev => ({ ...prev, [field]: value }));

  const filteredCases = form.clientId
    ? cases.filter(c => c.client_id === form.clientId)
    : cases;

  const clientStatements = useMemo(() => {
    if (!form.clientId) return [];
    return statements.filter(s => s.client_id === form.clientId);
  }, [form.clientId, statements]);

  const selectedStatementInfo = useMemo(() => {
    if (!form.feeStatementId) return null;
    const stmt = statements.find(s => s.id === form.feeStatementId);
    if (!stmt) return null;

    const paidSoFar = allInvoices
      .filter(inv => inv.fee_statement_id === form.feeStatementId)
      .reduce((sum, inv) => sum + Number(inv.amount), 0);

    const totalAmount = Number(stmt.total_amount);
    const remaining = Math.max(0, totalAmount - paidSoFar);
    const progress = totalAmount > 0 ? Math.min(100, Math.round((paidSoFar / totalAmount) * 100)) : 0;

    return { stmt, totalAmount, paidSoFar, remaining, progress };
  }, [form.feeStatementId, statements, allInvoices]);

  const client = clients.find(c => c.id === form.clientId);
  const caseItem = cases.find(c => c.id === form.caseId);
  const letterhead = letterheads.find(l => l.id === form.letterheadId);
  const amount = parseFloat(form.amount) || 0;
  const paymentLabel = PAYMENT_METHODS.find(m => m.value === form.paymentMethod)?.label || form.paymentMethod;

  const canSubmit = form.clientId && form.letterheadId && form.amount && amount > 0;

  const clientOptions = clients.map(c => ({
    value: c.id,
    label: c.full_name,
    sublabel: c.phone || c.email || undefined,
  }));

  const caseOptions = filteredCases.map(c => ({
    value: c.id,
    label: c.title,
    sublabel: c.case_number ? `${t('ملف', 'Dossier')}: ${displayCaseNumber(c.case_number, lang)}` : undefined,
  }));

  const letterheadOptions = letterheads.map(l => ({
    value: l.id,
    label: l.lawyer_name,
  }));

  const feeStatementOptions = useMemo(() => {
    return clientStatements.map(s => {
      const paidSoFar = allInvoices
        .filter(inv => inv.fee_statement_id === s.id)
        .reduce((sum, inv) => sum + Number(inv.amount), 0);
      const remaining = Math.max(0, Number(s.total_amount) - paidSoFar);
      return {
        value: s.id,
        label: s.statement_number,
        sublabel: remaining > 0
          ? `${t('متبقي', 'Restant')}: ${formatAmount(remaining)} ${currency}`
          : t('✅ مؤدى بالكامل', '✅ Entièrement payé'),
      };
    });
  }, [clientStatements, allInvoices]);

  const handleFeeStatementChange = (v: string) => {
    update('feeStatementId', v);
    if (v) {
      const stmt = statements.find(s => s.id === v);
      if (stmt) {
        const paidSoFar = allInvoices
          .filter(inv => inv.fee_statement_id === v)
          .reduce((sum, inv) => sum + Number(inv.amount), 0);
        const remaining = Math.max(0, Number(stmt.total_amount) - paidSoFar);
        if (remaining > 0) {
          update('amount', String(remaining));
        }
        if (stmt.case_id && !form.caseId) {
          update('caseId', stmt.case_id);
        }
      }
    }
  };

  const handleClientChange = (v: string) => {
    setForm(prev => ({ ...prev, clientId: v, feeStatementId: '', caseId: '' }));
  };

  const handleShowPreview = () => {
    if (!canSubmit) return;
    setStep('preview');
  };

  const handleSubmit = async () => {
    if (!user || !canSubmit) return;

    setSaving(true);
    try {
      if (isNaN(amount) || amount <= 0) {
        toast({ title: t('يرجى إدخال مبلغ صحيح', 'Veuillez saisir un montant valide'), variant: 'destructive' });
        setSaving(false);
        return;
      }

      const now = new Date();

      const { data: invoice } = await apiPost<{ data: { id: string; signature_uuid: string; invoice_number?: string } }>('/api/crud/invoices', {
        client_id: form.clientId || null,
        case_id: form.caseId || null,
        letterhead_id: form.letterheadId || null,
        fee_statement_id: form.feeStatementId || null,
        amount,
        description: form.description || null,
        payment_method: form.paymentMethod,
      });

      await apiPost('/api/crud/accounting-entries', {
        entry_number: invoice.invoice_number ?? '',
        entry_type: 'invoice',
        reference_id: invoice.id,
        client_id: form.clientId || null,
        description: form.description || `وصل أداء أتعاب — ${client?.full_name || ''}`,
        amount_ht: amount,
        tax_amount: 0,
        amount_ttc: amount,
        payment_method: form.paymentMethod,
      });

      const { data: fullInvoice } = await apiGet<{ data: any }>(`/api/crud/invoices/${invoice.id}`);

      let savedPdfPath: string | null = null;

      if (fullInvoice) {
        try {
          const { generateReceiptHtml } = await import('@/lib/generate-receipt-html');
          const html = await generateReceiptHtml(fullInvoice as unknown as import('@/hooks/useInvoices').InvoiceRecord);

          const token = getAuthToken();
          const res = await fetch('/api/html-to-pdf', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({ html }),
          });

          if (res.ok) {
            const pdfBlob = await res.blob();
            const pdfPath = `${user.id}/${invoice.id}.pdf`;
            const { error: uploadError } = await storageFrom('invoices')
              .upload(pdfPath, pdfBlob, { contentType: 'application/pdf', upsert: true });
            if (!uploadError) {
              await apiPut(`/api/crud/invoices/${invoice.id}`, { pdf_path: pdfPath });
              savedPdfPath = pdfPath;
            }
          }
        } catch {
        }
      }

      try {
        const { computeSecuritySeal } = await import('@/lib/generate-receipt-html');
        const seal = await computeSecuritySeal({
          invoice_number: invoice.invoice_number ?? '',
          amount,
          signature_uuid: invoice.signature_uuid,
          created_at: now.toISOString(),
        });

        const fi = fullInvoice as Record<string, unknown> | null;
        const clientRel  = fi?.clients as Record<string, string> | null;
        const caseRel    = fi?.cases   as Record<string, string> | null;
        const lhRel      = fi?.letterheads as Record<string, string> | null;

        await apiPost('/api/crud/invoice-receipts-audit', {
          invoice_id:         invoice.id,
          invoice_number:     invoice.invoice_number ?? '',
          signature_uuid:     invoice.signature_uuid,
          security_seal:      seal,
          amount,
          client_name_ar:     clientRel?.full_name    ?? client?.full_name    ?? null,
          client_name_fr:     clientRel?.full_name_fr ?? null,
          client_cin:         clientRel?.cin           ?? null,
          lawyer_name:        lhRel?.lawyer_name       ?? null,
          payment_method:     form.paymentMethod,
          case_number:        caseRel?.case_number     ?? null,
          pdf_path:           savedPdfPath,
          issued_by_user_id:  user.id,
          issued_at:          now.toISOString(),
          user_agent:         typeof navigator !== 'undefined' ? navigator.userAgent : null,
        });
      } catch {
      }

      toast({ title: t('تم إنشاء الوصل بنجاح', 'Reçu créé avec succès'), variant: 'success' });
      draft.clear();
      setForm({ clientId: '', caseId: '', letterheadId: '', feeStatementId: '', amount: '', description: '', paymentMethod: 'cash' });
      setStep('form');
      onOpenChange(false);
      onCreated();
    } catch (e: unknown) {
      toast({ title: t('خطأ', 'Erreur'), description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleOpenChange = (v: boolean) => {
    if (!v) setStep('form');
    onOpenChange(v);
  };

  return (
    <>
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Receipt className="h-5 w-5 text-primary" />
            {step === 'preview' ? t('معاينة الوصل', 'Aperçu du reçu') : t('وصل أداء جديد', 'Nouveau reçu de paiement')}
          </DialogTitle>
        </DialogHeader>

        {step === 'preview' ? (
          <div className="space-y-4">
            <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{t('الموكل', 'Client')}</span>
                <span className="font-semibold">{client?.full_name || '—'}</span>
              </div>
              {caseItem && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{t('الملف', 'Dossier')}</span>
                  <span>{caseItem.title} {caseItem.case_number ? <span className="font-mono case-number-ltr">({displayCaseNumber(caseItem.case_number, lang)})</span> : ''}</span>
                </div>
              )}
              {selectedStatementInfo && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{t('بيان الأتعاب', 'Relevé d\'honoraires')}</span>
                  <span>{selectedStatementInfo.stmt.statement_number}</span>
                </div>
              )}
              {letterhead && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{t('الترويسة', 'En-tête')}</span>
                  <span>{letterhead.lawyer_name}</span>
                </div>
              )}
            </div>

            {selectedStatementInfo && (
              <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">{t('المتفق عليه', 'Montant convenu')}</span>
                  <span className="font-medium">{formatAmount(selectedStatementInfo.totalAmount)} {currency}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">{t('المدفوع سابقا', 'Déjà payé')}</span>
                  <span className="font-medium">{formatAmount(selectedStatementInfo.paidSoFar)} {currency}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">{t('هذا الوصل', 'Ce reçu')}</span>
                  <span className="font-bold text-primary">{formatAmount(amount)} {currency}</span>
                </div>
                <Separator />
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">{t('المتبقي بعد هذا الوصل', 'Restant après ce reçu')}</span>
                  <span className="font-bold">
                    {formatAmount(Math.max(0, selectedStatementInfo.remaining - amount))} {currency}
                  </span>
                </div>
              </div>
            )}

            <Separator />

            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{t('المبلغ', 'Montant')}</span>
                <span className="text-lg font-bold text-primary">{formatAmount(amount)} {currencyFull}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{t('طريقة الأداء', 'Mode de paiement')}</span>
                <span className="font-medium">{paymentLabel}</span>
              </div>
              {form.description && (
                <div className="text-xs text-muted-foreground rounded-lg border p-2">
                  <span className="font-semibold">{t('البيان', 'Description')}:</span> {form.description}
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setStep('form')} className="flex-1 gap-1.5">
                <ArrowRight className="h-4 w-4" /> {t('تعديل', 'Modifier')}
              </Button>
              <Button onClick={handleSubmit} disabled={saving} className="flex-1 gap-1.5">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Receipt className="h-4 w-4" />}
                {saving ? t('جاري الإنشاء...', 'Création en cours...') : t('تأكيد وإصدار PDF', 'Confirmer et générer PDF')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{t('الموكل', 'Client')} *</Label>
              <SearchableSelect
                options={clientOptions}
                value={form.clientId}
                onValueChange={handleClientChange}
                placeholder={t('اختر الموكل', 'Choisir le client')}
                searchPlaceholder={t('ابحث باسم الموكل...', 'Rechercher par nom du client...')}
              />
            </div>

            {form.clientId && clientStatements.length > 0 && (
              <div className="space-y-2">
                <Label className="flex items-center gap-1.5">
                  {t('ربط ببيان أتعاب', 'Lier à un relevé d\'honoraires')}
                  <Badge variant="outline" className="text-[10px] font-normal">{t('اختياري', 'Optionnel')}</Badge>
                </Label>
                <SearchableSelect
                  options={[
                    { value: '__none__', label: t('بدون ربط', 'Sans liaison') },
                    ...feeStatementOptions,
                  ]}
                  value={form.feeStatementId || '__none__'}
                  onValueChange={v => handleFeeStatementChange(v === '__none__' ? '' : v)}
                  placeholder={t('اختر بيان أتعاب', 'Choisir un relevé')}
                  searchPlaceholder={t('ابحث برقم البيان...', 'Rechercher par numéro...')}
                />

                {selectedStatementInfo && (
                  <div className="rounded-lg border bg-muted/30 p-2.5 space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">{t('المتفق عليه', 'Convenu')}</span>
                      <span className="font-medium">{formatAmount(selectedStatementInfo.totalAmount)} {currency}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">{t('المدفوع', 'Payé')}</span>
                      <span className="font-medium text-primary">{formatAmount(selectedStatementInfo.paidSoFar)} {currency}</span>
                    </div>
                    <Progress value={selectedStatementInfo.progress} className="h-2" />
                    <div className="flex justify-between items-center">
                      <span className="text-[10px] text-muted-foreground">{selectedStatementInfo.progress}% {t('مؤدى', 'payé')}</span>
                      <span className="text-xs font-bold">
                        {t('متبقي', 'Restant')}: {formatAmount(selectedStatementInfo.remaining)} {currency}
                      </span>
                    </div>
                    {selectedStatementInfo.remaining === 0 && (
                      <div className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                        <AlertCircle className="h-3 w-3" />
                        {t('هذا البيان مؤدى بالكامل', 'Ce relevé est entièrement payé')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2">
              <Label>{t('الملف (اختياري)', 'Dossier (optionnel)')}</Label>
              <div className="flex gap-2">
                <div className="flex-1">
                  <SearchableSelect
                    options={caseOptions}
                    value={form.caseId}
                    onValueChange={v => update('caseId', v)}
                    placeholder={t('ربط بملف', 'Lier à un dossier')}
                    searchPlaceholder={t('ابحث بعنوان الملف أو رقمه...', 'Rechercher par titre ou numéro...')}
                  />
                </div>
                <Button type="button" variant="outline" size="icon" className="shrink-0" onClick={() => setShowCaseDialog(true)} title={t('ملف جديد', 'Nouveau dossier')}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <Label>{t('الترويسة', 'En-tête')} *</Label>
              <SearchableSelect
                options={letterheadOptions}
                value={form.letterheadId}
                onValueChange={v => update('letterheadId', v)}
                placeholder={t('اختر الترويسة', 'Choisir l\'en-tête')}
                searchPlaceholder={t('ابحث باسم المحامي...', 'Rechercher par nom de l\'avocat...')}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>{t('المبلغ (درهم)', 'Montant (DH)')} *</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={form.amount}
                  onChange={e => update('amount', e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label>{t('طريقة الأداء', 'Mode de paiement')}</Label>
                <Select value={form.paymentMethod} onValueChange={v => update('paymentMethod', v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PAYMENT_METHODS.map(m => (
                      <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>{t('البيان', 'Description')}</Label>
              <Textarea
                placeholder={t('تفاصيل الأداء...', 'Détails du paiement...')}
                value={form.description}
                onChange={e => update('description', e.target.value)}
                rows={2}
              />
            </div>

            <Button onClick={handleShowPreview} disabled={!canSubmit} className="w-full gap-2">
              <Eye className="h-4 w-4" /> {t('معاينة الوصل قبل الإصدار', 'Aperçu du reçu avant émission')}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
    <CreateCaseDialog
      open={showCaseDialog}
      onOpenChange={setShowCaseDialog}
      onCreated={(caseId) => {
        refetchCases();
        update('caseId', caseId);
      }}
      preselectedClientId={form.clientId || undefined}
    />
    </>
  );
};

export default CreateInvoiceDialog;
