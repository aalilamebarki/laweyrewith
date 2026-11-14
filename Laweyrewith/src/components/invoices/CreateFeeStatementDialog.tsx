import { storageFrom } from '@/lib/storageClient';
import { getAuthToken } from '@/lib/authClient';
import { useState, useEffect } from 'react';
import { useFormPersist } from '@/hooks/useFormPersist';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Loader2, FileText, Plus, Trash2, X, ChevronDown, ChevronUp, Eye, ArrowRight } from 'lucide-react';
import CreateCaseDialog from '@/components/cases/CreateCaseDialog';
import { apiPut } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useClients } from '@/hooks/useClients';
import { useCases } from '@/hooks/useCases';
import { useLetterheadOptions } from '@/hooks/useInvoices';
import { formatDateArabic, displayCaseNumber, formatAmount, formatAmountDecimal } from '@/lib/formatters';
import type { FeeStatementRecord } from '@/hooks/useFeeStatements';
import { useLanguage } from '@/context/LanguageContext';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
  editData?: FeeStatementRecord | null;
}

interface ExpenseItem {
  description: string;
  amount: string;
}

interface CaseBlock {
  caseId: string;
  lawyerFees: string;
  taxRate: string;
  items: ExpenseItem[];
  collapsed: boolean;
}

const DEFAULT_TAX_RATE = '10';

const CreateFeeStatementDialog = ({ open, onOpenChange, onCreated, editData }: Props) => {
  const { t, lang } = useLanguage();
  const { user } = useAuth();
  const { toast } = useToast();
  const { clients } = useClients();
  const { cases, refetch: refetchCases } = useCases({ withClients: false });
  const letterheads = useLetterheadOptions();

  const currency = lang === 'ar' ? 'د' : 'DH';
  const currencyFull = lang === 'ar' ? 'درهم' : 'DH';

  const COMMON_EXPENSES = [
    t('مقال افتتاحي', 'Requête introductive'),
    t('رسوم التسجيل', 'Frais d\'enregistrement'),
    t('مصاريف التنفيذ', 'Frais d\'exécution'),
    t('رسوم الخبرة', 'Frais d\'expertise'),
    t('مصاريف التبليغ', 'Frais de notification'),
    t('رسوم الاستئناف', 'Frais d\'appel'),
    t('واجبات الدمغة', 'Droits de timbre'),
    t('مصاريف النقل', 'Frais de transport'),
  ];

  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState<'form' | 'preview'>('form');
  const [form, setForm] = useState({
    clientId: '',
    letterheadId: '',
    powerOfAttorneyDate: '',
    notes: '',
  });
  const [caseBlocks, setCaseBlocks] = useState<CaseBlock[]>([]);
  const [caseSelectValue, setCaseSelectValue] = useState('');
  const [showNewCase, setShowNewCase] = useState(false);

  const isEdit = !!editData;

  const draft = useFormPersist<{ form: typeof form; caseBlocks: CaseBlock[] }>('draft-create-fee-statement');

  useEffect(() => {
    if (!open || isEdit) return;
    const saved = draft.get();
    if (saved) {
      setForm(saved.form);
      setCaseBlocks(saved.caseBlocks);
    }
  }, [open]);

  useEffect(() => {
    if (!open || isEdit) return;
    draft.save({ form, caseBlocks });
  }, [form, caseBlocks, open]);

  useEffect(() => {
    if (!form.letterheadId && letterheads.length > 0 && !isEdit) {
      setForm(prev => ({ ...prev, letterheadId: letterheads[0].id }));
    }
  }, [letterheads, form.letterheadId, isEdit]);

  useEffect(() => {
    if (editData && open) {
      setForm({
        clientId: editData.client_id || '',
        letterheadId: editData.letterhead_id || '',
        powerOfAttorneyDate: editData.power_of_attorney_date || '',
        notes: editData.notes || '',
      });

      if (editData.fee_statement_cases && editData.fee_statement_cases.length > 0) {
        const blocks: CaseBlock[] = editData.fee_statement_cases.map(fc => {
          const caseItems = (editData.fee_statement_items || [])
            .filter(i => i.case_id === fc.case_id)
            .sort((a, b) => a.sort_order - b.sort_order)
            .map(i => ({ description: i.description, amount: String(i.amount) }));
          return {
            caseId: fc.case_id,
            lawyerFees: String(fc.lawyer_fees || editData.lawyer_fees || ''),
            taxRate: String(fc.tax_rate ?? editData.tax_rate ?? DEFAULT_TAX_RATE),
            items: caseItems.length > 0 ? caseItems : [{ description: '', amount: '' }],
            collapsed: false,
          };
        });
        setCaseBlocks(blocks);
      } else if (editData.case_id) {
        const caseItems = (editData.fee_statement_items || [])
          .sort((a, b) => a.sort_order - b.sort_order)
          .map(i => ({ description: i.description, amount: String(i.amount) }));
        setCaseBlocks([{
          caseId: editData.case_id,
          lawyerFees: String(editData.lawyer_fees || ''),
          taxRate: String(editData.tax_rate ?? DEFAULT_TAX_RATE),
          items: caseItems.length > 0 ? caseItems : [{ description: '', amount: '' }],
          collapsed: false,
        }]);
      }
    } else if (!open) {
      setForm({ clientId: '', letterheadId: '', powerOfAttorneyDate: '', notes: '' });
      setCaseBlocks([]);
      setStep('form');
    }
  }, [editData, open]);

  const update = (field: string, value: string) => setForm(prev => ({ ...prev, [field]: value }));

  const addCase = (caseId: string) => {
    if (!caseId || caseBlocks.some(b => b.caseId === caseId)) return;
    const caseItem = cases.find(c => c.id === caseId);
    if (!caseItem?.case_number) {
      toast({ title: t('هذا الملف لا يحتوي على رقم ملف', 'Ce dossier n\'a pas de numéro de dossier'), variant: 'destructive' });
      return;
    }
    setCaseBlocks(prev => [...prev, {
      caseId,
      lawyerFees: '',
      taxRate: DEFAULT_TAX_RATE,
      items: [{ description: '', amount: '' }],
      collapsed: false,
    }]);
    setCaseSelectValue('');
  };

  const removeCase = (caseId: string) => {
    setCaseBlocks(prev => prev.filter(b => b.caseId !== caseId));
  };

  const updateCaseBlock = (caseId: string, field: keyof CaseBlock, value: unknown) => {
    setCaseBlocks(prev => prev.map(b => b.caseId === caseId ? { ...b, [field]: value } : b));
  };

  const updateCaseItem = (caseId: string, idx: number, field: keyof ExpenseItem, value: string) => {
    setCaseBlocks(prev => prev.map(b => {
      if (b.caseId !== caseId) return b;
      const newItems = b.items.map((item, i) => i === idx ? { ...item, [field]: value } : item);
      return { ...b, items: newItems };
    }));
  };

  const addCaseItem = (caseId: string) => {
    setCaseBlocks(prev => prev.map(b => {
      if (b.caseId !== caseId) return b;
      return { ...b, items: [...b.items, { description: '', amount: '' }] };
    }));
  };

  const removeCaseItem = (caseId: string, idx: number) => {
    setCaseBlocks(prev => prev.map(b => {
      if (b.caseId !== caseId || b.items.length <= 1) return b;
      return { ...b, items: b.items.filter((_, i) => i !== idx) };
    }));
  };

  const addCommonExpense = (caseId: string, desc: string) => {
    setCaseBlocks(prev => prev.map(b => {
      if (b.caseId !== caseId) return b;
      const emptyIdx = b.items.findIndex(i => !i.description);
      if (emptyIdx >= 0) {
        const newItems = b.items.map((item, i) => i === emptyIdx ? { ...item, description: desc } : item);
        return { ...b, items: newItems };
      }
      return { ...b, items: [...b.items, { description: desc, amount: '' }] };
    }));
  };

  const toggleCollapse = (caseId: string) => {
    setCaseBlocks(prev => prev.map(b => b.caseId === caseId ? { ...b, collapsed: !b.collapsed } : b));
  };

  const handleCaseCreatedFromDialog = async (caseId: string) => {
    await refetchCases();
    setCaseBlocks(prev => [...prev, {
      caseId,
      lawyerFees: '',
      taxRate: DEFAULT_TAX_RATE,
      items: [{ description: '', amount: '' }],
      collapsed: false,
    }]);
    setShowNewCase(false);
  };

  const filteredCases = form.clientId ? cases.filter(c => c.client_id === form.clientId) : cases;
  const selectedCaseIds = caseBlocks.map(b => b.caseId);
  const availableCases = filteredCases.filter(c => !selectedCaseIds.includes(c.id));
  const selectedCasesData = cases.filter(c => selectedCaseIds.includes(c.id));

  const caseCalcs = caseBlocks.map(b => {
    const expensesTotal = b.items.reduce((s, i) => s + (parseFloat(i.amount) || 0), 0);
    const lawyerFees = parseFloat(b.lawyerFees) || 0;
    const taxRate = parseFloat(b.taxRate) || 0;
    const subtotal = expensesTotal + lawyerFees;
    const taxAmount = subtotal * taxRate / 100;
    const totalAmount = subtotal + taxAmount;
    return { caseId: b.caseId, expensesTotal, lawyerFees, taxRate, subtotal, taxAmount, totalAmount };
  });

  const grandTotal = {
    subtotal: caseCalcs.reduce((s, c) => s + c.subtotal, 0),
    taxAmount: caseCalcs.reduce((s, c) => s + c.taxAmount, 0),
    totalAmount: caseCalcs.reduce((s, c) => s + c.totalAmount, 0),
    lawyerFees: caseCalcs.reduce((s, c) => s + c.lawyerFees, 0),
  };

  const canSubmit = form.clientId && caseBlocks.length > 0 && !saving;

  const handleSubmit = async () => {
    if (!user || !canSubmit) return;
    const hasContent = caseBlocks.some(b =>
      b.lawyerFees || b.items.some(i => i.description && i.amount)
    );
    if (!hasContent) {
      toast({ title: t('يرجى إضافة مصاريف أو أتعاب لملف واحد على الأقل', 'Veuillez ajouter des frais ou honoraires pour au moins un dossier'), variant: 'destructive' });
      return;
    }

    const missingNumber = selectedCasesData.find(c => !c.case_number);
    if (missingNumber) {
      toast({ title: lang === 'ar' ? `الملف "${missingNumber.title}" لا يحتوي على رقم ملف` : `Le dossier "${missingNumber.title}" n'a pas de numéro`, variant: 'destructive' });
      return;
    }

    setSaving(true);
    try {
      const now = new Date();
      const client = clients.find(c => c.id === form.clientId);
      const letterhead = letterheads.find(l => l.id === form.letterheadId);

      const jwt = getAuthToken() || '';

      const feesOnlyTax = caseCalcs.reduce((s, c) => s + (c.lawyerFees * c.taxRate / 100), 0);
      const feesOnlyTTC = grandTotal.lawyerFees + feesOnlyTax;

      const feeStatementPayload = {
        client_id: form.clientId || null,
        case_id: caseBlocks[0]?.caseId || null,
        letterhead_id: form.letterheadId || null,
        power_of_attorney_date: form.powerOfAttorneyDate || null,
        lawyer_fees: grandTotal.lawyerFees,
        tax_rate: caseCalcs[0]?.taxRate || 10,
        tax_amount: grandTotal.taxAmount,
        subtotal: grandTotal.subtotal,
        total_amount: grandTotal.totalAmount,
        notes: form.notes || null,
      };

      const casesPayload = caseBlocks.map(block => {
        const calc = caseCalcs.find(c => c.caseId === block.caseId)!;
        return {
          case_id: block.caseId,
          lawyer_fees: calc.lawyerFees,
          tax_rate: calc.taxRate,
          tax_amount: calc.taxAmount,
          subtotal: calc.subtotal,
          total_amount: calc.totalAmount,
        };
      });

      const itemsPayload = caseBlocks.flatMap(block =>
        block.items
          .filter(i => i.description && parseFloat(i.amount) > 0)
          .map((item, idx) => ({
            case_id: block.caseId,
            description: item.description,
            amount: parseFloat(item.amount),
            sort_order: idx,
          }))
      );

      const accountingEntryPayload = {
        client_id: form.clientId || null,
        description: `بيان الأتعاب والمصاريف — ${client?.full_name || ''} — ${selectedCasesData.map(c => c.case_number).join(', ')}`,
        amount_ht: grandTotal.lawyerFees,
        tax_amount: feesOnlyTax,
        amount_ttc: feesOnlyTTC,
      };

      const saveRes = await fetch('/api/fee-statement-save', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${jwt}`,
        },
        body: JSON.stringify({
          isEdit,
          stmtId: isEdit ? editData.id : undefined,
          signatureUuid: isEdit ? editData.signature_uuid : undefined,
          statementNumber: isEdit ? editData.statement_number : undefined,
          feeStatement: feeStatementPayload,
          cases: casesPayload,
          items: itemsPayload,
          accountingEntry: accountingEntryPayload,
        }),
      });

      if (!saveRes.ok) {
        const err = await saveRes.json().catch(() => ({ error: lang === 'ar' ? 'خطأ في الخادم' : 'Erreur serveur' }));
        throw new Error(err.error || t('فشل حفظ البيان', 'Échec de l\'enregistrement'));
      }

      const { stmtId, signatureUuid, statementNumber } = await saveRes.json() as {
        stmtId: string;
        signatureUuid: string;
        statementNumber: string;
      };

      const recordForHtml = {
        id: stmtId,
        user_id: user.id,
        client_id: form.clientId || null,
        case_id: caseBlocks[0]?.caseId || null,
        letterhead_id: form.letterheadId || null,
        statement_number: statementNumber,
        power_of_attorney_date: form.powerOfAttorneyDate || null,
        lawyer_fees: grandTotal.lawyerFees,
        tax_rate: caseCalcs[0]?.taxRate || 10,
        tax_amount: grandTotal.taxAmount,
        subtotal: grandTotal.subtotal,
        total_amount: grandTotal.totalAmount,
        notes: form.notes || null,
        status: 'issued',
        signature_uuid: signatureUuid,
        pdf_path: null,
        created_at: now.toISOString(),
        clients: client ? { full_name: client.full_name, cin: client.cin ?? null, phone: client.phone ?? null } : null,
        cases: caseBlocks.length === 1 ? (() => {
          const c = cases.find(ca => ca.id === caseBlocks[0].caseId);
          return c ? { title: c.title, case_number: c.case_number ?? null, court: c.court ?? null, case_type: c.case_type ?? null } : null;
        })() : null,
        letterheads: letterhead ? {
          lawyer_name: letterhead.lawyer_name,
          name_fr: letterhead.name_fr ?? null,
          title_ar: letterhead.title_ar ?? null,
          title_fr: letterhead.title_fr ?? null,
          bar_name_ar: letterhead.bar_name_ar ?? null,
          bar_name_fr: letterhead.bar_name_fr ?? null,
          address: letterhead.address ?? null,
          city: letterhead.city ?? null,
          phone: letterhead.phone ?? null,
          email: letterhead.email ?? null,
        } : null,
        fee_statement_items: caseBlocks.flatMap((block, bi) =>
          block.items
            .filter(i => i.description && parseFloat(i.amount) > 0)
            .map((item, idx) => ({
              id: `tmp-${bi}-${idx}`,
              fee_statement_id: stmtId,
              case_id: block.caseId,
              description: item.description,
              amount: parseFloat(item.amount),
              sort_order: idx,
            }))
        ),
        fee_statement_cases: caseBlocks.map(block => {
          const calc = caseCalcs.find(c => c.caseId === block.caseId)!;
          const caseData = cases.find(c => c.id === block.caseId);
          return {
            id: `tmp-${block.caseId}`,
            fee_statement_id: stmtId,
            case_id: block.caseId,
            lawyer_fees: calc.lawyerFees,
            tax_rate: calc.taxRate,
            tax_amount: calc.taxAmount,
            subtotal: calc.subtotal,
            total_amount: calc.totalAmount,
            cases: caseData ? {
              title: caseData.title,
              case_number: caseData.case_number ?? null,
              court: caseData.court ?? null,
              case_type: caseData.case_type ?? null,
            } : null,
          };
        }),
      };

      const { generateFeeStatementHtml } = await import('@/lib/generate-fee-statement-html');
      const html = await generateFeeStatementHtml(recordForHtml as never);
      const fsPdfToken = getAuthToken();
      const htmlRes = await fetch('/api/html-to-pdf', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
        },
        body: JSON.stringify({ html }),
      });
      if (!htmlRes.ok) throw new Error(t('فشل تحويل HTML إلى PDF', 'Échec de la conversion HTML en PDF'));
      const pdfBlob = await htmlRes.blob();

      const pdfPath = `${user.id}/fee-statements/${stmtId}.pdf`;
      if (isEdit) {
        await storageFrom('invoices').remove([pdfPath]);
      }
      const { error: uploadError } = await storageFrom('invoices').upload(pdfPath, pdfBlob, { contentType: 'application/pdf', upsert: true });
      if (uploadError) throw uploadError;

      await apiPut(`/api/crud/fee-statements/${stmtId}`, { pdf_path: pdfPath });

      toast({ title: isEdit ? t('تم تحديث البيان بنجاح', 'Relevé mis à jour avec succès') : t('تم إنشاء بيان الأتعاب بنجاح', 'Relevé d\'honoraires créé avec succès'), variant: 'success' });
      if (!isEdit) draft.clear();
      onOpenChange(false);
      onCreated();
    } catch (e: unknown) {
      toast({ title: t('خطأ', 'Erreur'), description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleShowPreview = () => {
    const hasContent = caseBlocks.some(b =>
      b.lawyerFees || b.items.some(i => i.description && i.amount)
    );
    if (!hasContent) {
      toast({ title: t('يرجى إضافة مصاريف أو أتعاب لملف واحد على الأقل', 'Veuillez ajouter des frais ou honoraires pour au moins un dossier'), variant: 'destructive' });
      return;
    }
    const missingNumber = selectedCasesData.find(c => !c.case_number);
    if (missingNumber) {
      toast({ title: lang === 'ar' ? `الملف "${missingNumber.title}" لا يحتوي على رقم ملف` : `Le dossier "${missingNumber.title}" n'a pas de numéro`, variant: 'destructive' });
      return;
    }
    setStep('preview');
  };

  const client = clients.find(c => c.id === form.clientId);
  const letterhead = letterheads.find(l => l.id === form.letterheadId);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <div>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              {step === 'preview' ? t('معاينة البيان', 'Aperçu du relevé') : isEdit ? t('تعديل بيان الأتعاب', 'Modifier le relevé d\'honoraires') : t('بيان الأتعاب والمصاريف جديد', 'Nouveau relevé d\'honoraires et frais')}
            </DialogTitle>
          </DialogHeader>

        {step === 'preview' ? (
          <div className="space-y-4">
            <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{t('الموكل', 'Client')}</span>
                <span className="font-semibold">{client?.full_name || '—'}</span>
              </div>
              {form.powerOfAttorneyDate && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{t('تاريخ التوكيل', 'Date de la procuration')}</span>
                  <span>{formatDateArabic(form.powerOfAttorneyDate, { year: 'numeric', month: 'long', day: 'numeric' })}</span>
                </div>
              )}
              {letterhead && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">{t('الترويسة', 'En-tête')}</span>
                  <span>{letterhead.lawyer_name}</span>
                </div>
              )}
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">{t('عدد الملفات', 'Nombre de dossiers')}</span>
                <Badge variant="outline">{caseBlocks.length}</Badge>
              </div>
            </div>

            {caseBlocks.map((block, blockIdx) => {
              const caseInfo = cases.find(c => c.id === block.caseId);
              const calc = caseCalcs[blockIdx];
              const validItems = block.items.filter(i => i.description && parseFloat(i.amount) > 0);
              return (
                <Card key={block.caseId} className="border-primary/20">
                  <div className="px-3 py-2 bg-muted/30 rounded-t-lg flex items-center gap-2">
                    <Badge variant="outline" className="text-[10px] bg-primary/10 text-primary">{t('ملف', 'Dossier')} {blockIdx + 1}</Badge>
                    <span className="text-xs font-semibold">{caseInfo?.title} — <span className="font-mono case-number-ltr">{displayCaseNumber(caseInfo?.case_number, lang)}</span></span>
                    {caseInfo?.court && <span className="text-[10px] text-muted-foreground ms-auto">({caseInfo.court})</span>}
                  </div>
                  <CardContent className="pt-3 space-y-2">
                    {validItems.length > 0 && (
                      <div className="space-y-1">
                        <p className="text-[10px] font-semibold text-muted-foreground">{t('المصاريف القضائية', 'Frais judiciaires')}</p>
                        {validItems.map((item, idx) => (
                          <div key={idx} className="flex justify-between text-xs">
                            <span>{item.description}</span>
                            <span className="font-medium">{formatAmount(parseFloat(item.amount))} {currency}</span>
                          </div>
                        ))}
                        <div className="flex justify-between text-xs border-t border-dashed pt-1">
                          <span className="text-muted-foreground">{t('مجموع المصاريف', 'Total des frais')}</span>
                          <span className="font-bold">{formatAmount(calc.expensesTotal)} {currency}</span>
                        </div>
                      </div>
                    )}

                    {calc.lawyerFees > 0 && (
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">{t('أتعاب المحامي', 'Honoraires de l\'avocat')}</span>
                        <span className="font-bold">{formatAmount(calc.lawyerFees)} {currency}</span>
                      </div>
                    )}

                    <Separator />

                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">{t('المجموع قبل الضريبة (HT)', 'Total hors taxe (HT)')}</span>
                      <span className="font-semibold">{formatAmountDecimal(calc.subtotal)} {currency}</span>
                    </div>
                    <div className="flex justify-between text-xs">
                      <span className="text-muted-foreground">TVA ({calc.taxRate}%)</span>
                      <span className="font-semibold text-destructive">{formatAmountDecimal(calc.taxAmount)} {currency}</span>
                    </div>
                    <div className="flex justify-between text-sm font-bold text-primary">
                      <span>{t('المجموع الكلي (TTC)', 'Total TTC')}</span>
                      <span>{formatAmountDecimal(calc.totalAmount)} {currency}</span>
                    </div>
                  </CardContent>
                </Card>
              );
            })}

            {caseBlocks.length > 1 && (
              <div className="rounded-lg border-2 border-primary/30 bg-primary/5 p-3 space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">{t('مجموع الأتعاب والمصاريف HT', 'Total honoraires et frais HT')}</span>
                  <span className="font-bold">{formatAmountDecimal(grandTotal.subtotal)} {currency}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">{t('مجموع TVA', 'Total TVA')}</span>
                  <span className="font-bold text-destructive">{formatAmountDecimal(grandTotal.taxAmount)} {currency}</span>
                </div>
                <div className="flex justify-between text-sm border-t pt-1.5">
                  <span className="font-bold">{t('المبلغ الإجمالي TTC', 'Montant total TTC')}</span>
                  <span className="font-bold text-primary text-base">{formatAmountDecimal(grandTotal.totalAmount)} {currency}</span>
                </div>
              </div>
            )}

            {form.notes && (
              <div className="text-xs text-muted-foreground rounded-lg border p-2">
                <span className="font-semibold">{t('ملاحظات', 'Notes')}:</span> {form.notes}
              </div>
            )}

            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setStep('form')} className="flex-1 gap-1.5">
                <ArrowRight className="h-4 w-4" /> {t('تعديل', 'Modifier')}
              </Button>
              <Button onClick={handleSubmit} disabled={saving} className="flex-1 gap-1.5">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
                {saving ? t('جاري الحفظ...', 'Enregistrement...') : t('تأكيد وإصدار PDF', 'Confirmer et générer PDF')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">{t('الموكل', 'Client')} *</Label>
                <SearchableSelect
                  options={clients.map(c => ({ value: c.id, label: c.full_name, sublabel: c.phone || c.email || undefined }))}
                  value={form.clientId}
                  onValueChange={v => update('clientId', v)}
                  placeholder={t('اختر', 'Choisir')}
                  searchPlaceholder={t('ابحث باسم الموكل...', 'Rechercher par nom du client...')}
                  triggerClassName="text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">{t('الترويسة', 'En-tête')}</Label>
                <SearchableSelect
                  options={letterheads.map(l => ({ value: l.id, label: l.lawyer_name }))}
                  value={form.letterheadId}
                  onValueChange={v => update('letterheadId', v)}
                  placeholder={t('اختر', 'Choisir')}
                  searchPlaceholder={t('ابحث باسم المحامي...', 'Rechercher par nom de l\'avocat...')}
                  triggerClassName="text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">{t('تاريخ التوكيل', 'Date de la procuration')}</Label>
              <Input
                type="date"
                value={form.powerOfAttorneyDate}
                onChange={e => update('powerOfAttorneyDate', e.target.value)}
                className="text-sm"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">{t('الملفات * (يجب أن تحتوي على رقم ملف)', 'Dossiers * (doivent contenir un numéro)')}</Label>
              <div className="flex gap-2">
                <div className="flex-1">
                  <SearchableSelect
                    options={availableCases.map(c => ({
                      value: c.id,
                      label: c.title,
                      sublabel: c.case_number ? `${t('ملف', 'Dossier')}: ${displayCaseNumber(c.case_number, lang)}` : lang === 'ar' ? '⚠️ بدون رقم' : '⚠️ Sans numéro',
                    }))}
                    value={caseSelectValue}
                    onValueChange={addCase}
                    placeholder={t('اختر ملفا لإضافته', 'Choisir un dossier à ajouter')}
                    searchPlaceholder={t('ابحث بعنوان الملف أو رقمه...', 'Rechercher par titre ou numéro...')}
                    triggerClassName="text-sm"
                  />
                </div>
                <Button type="button" variant="outline" size="sm" className="shrink-0 gap-1 text-xs" onClick={() => setShowNewCase(v => !v)}>
                  <Plus className="h-3.5 w-3.5" /> {t('ملف جديد', 'Nouveau dossier')}
                </Button>
              </div>
              {caseBlocks.length === 0 && !showNewCase && (
                <p className="text-[10px] text-destructive">{t('يرجى اختيار ملف واحد على الأقل', 'Veuillez sélectionner au moins un dossier')}</p>
              )}

              <CreateCaseDialog
                open={showNewCase}
                onOpenChange={setShowNewCase}
                onCreated={handleCaseCreatedFromDialog}
                preselectedClientId={form.clientId || undefined}
              />
            </div>

            {caseBlocks.map((block, blockIdx) => {
              const caseInfo = cases.find(c => c.id === block.caseId);
              const calc = caseCalcs[blockIdx];
              return (
                <Card key={block.caseId} className="border-primary/20">
                  <div
                    className="flex items-center justify-between px-3 py-2 cursor-pointer bg-muted/30 rounded-t-lg"
                    onClick={() => toggleCollapse(block.caseId)}
                  >
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <Badge variant="outline" className="text-[10px] shrink-0 bg-primary/10 text-primary">
                        {t('ملف', 'Dossier')} {blockIdx + 1}
                      </Badge>
                      <span className="text-xs font-semibold truncate">
                        {caseInfo?.title} — <span className="font-mono case-number-ltr">{displayCaseNumber(caseInfo?.case_number, lang)}</span>
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-bold text-primary">
                        {formatAmountDecimal(calc?.totalAmount)} {currency}
                      </span>
                      <button
                        onClick={e => { e.stopPropagation(); removeCase(block.caseId); }}
                        className="hover:text-destructive"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                      {block.collapsed ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
                    </div>
                  </div>

                  {!block.collapsed && (
                    <CardContent className="pt-3 space-y-3">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <Label className="text-xs font-semibold">{t('المصاريف القضائية', 'Frais judiciaires')}</Label>
                          <Button type="button" variant="ghost" size="sm" onClick={() => addCaseItem(block.caseId)} className="h-6 text-[10px] gap-1">
                            <Plus className="h-3 w-3" /> {t('إضافة سطر', 'Ajouter une ligne')}
                          </Button>
                        </div>

                        <div className="flex flex-wrap gap-1">
                          {COMMON_EXPENSES.map(exp => (
                            <Button
                              key={exp}
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-5 text-[9px] px-1.5"
                              onClick={() => addCommonExpense(block.caseId, exp)}
                            >
                              {exp}
                            </Button>
                          ))}
                        </div>

                        <div className="space-y-1.5 max-h-36 overflow-y-auto">
                          {block.items.map((item, idx) => (
                            <div key={idx} className="flex gap-2 items-center">
                              <Input
                                placeholder={t('البيان', 'Description')}
                                value={item.description}
                                onChange={e => updateCaseItem(block.caseId, idx, 'description', e.target.value)}
                                className="text-xs flex-1 h-8"
                              />
                              <Input
                                type="number"
                                placeholder={t('المبلغ', 'Montant')}
                                min="0"
                                step="0.01"
                                value={item.amount}
                                onChange={e => updateCaseItem(block.caseId, idx, 'amount', e.target.value)}
                                className="text-xs w-20 h-8"
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0 text-destructive"
                                onClick={() => removeCaseItem(block.caseId, idx)}
                                disabled={block.items.length <= 1}
                              >
                                <Trash2 className="h-3 w-3" />
                              </Button>
                            </div>
                          ))}
                        </div>

                        <div className="text-[10px] text-muted-foreground">
                          {t('مجموع المصاريف', 'Total des frais')}: <span className="font-bold text-foreground">
                            {formatAmount(calc?.expensesTotal || 0)} {currencyFull}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-2">
                        <div className="space-y-1">
                          <Label className="text-[10px]">{t('أتعاب المحامي (درهم)', 'Honoraires (DH)')}</Label>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="0.00"
                            value={block.lawyerFees}
                            onChange={e => updateCaseBlock(block.caseId, 'lawyerFees', e.target.value)}
                            className="text-xs h-8"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px]">TVA (%)</Label>
                          <Input
                            type="number"
                            min="0"
                            max="100"
                            step="1"
                            placeholder="10"
                            value={block.taxRate}
                            onChange={e => updateCaseBlock(block.caseId, 'taxRate', e.target.value)}
                            className="text-xs h-8"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px]">{t('مبلغ TVA', 'Montant TVA')}</Label>
                          <div className="h-8 flex items-center justify-center rounded-md border bg-muted/30 text-xs text-destructive font-semibold">
                            {formatAmountDecimal(calc?.taxAmount || 0)} {currency}
                          </div>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px]">{t('المجموع الكلي', 'Total TTC')}</Label>
                          <div className="h-8 flex items-center justify-center rounded-md border bg-primary/10 text-xs font-bold text-primary">
                            {formatAmountDecimal(calc?.totalAmount || 0)} {currency}
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  )}
                </Card>
              );
            })}

            {caseBlocks.length > 0 && (
              <div className="rounded-lg border-2 border-primary/30 bg-primary/5 p-3 space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">{t('مجموع الأتعاب والمصاريف HT', 'Total honoraires et frais HT')}</span>
                  <span className="font-bold">{formatAmountDecimal(grandTotal.subtotal)} {currency}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">{t('مجموع TVA', 'Total TVA')}</span>
                  <span className="font-bold text-destructive">{formatAmountDecimal(grandTotal.taxAmount)} {currency}</span>
                </div>
                <div className="flex justify-between text-sm border-t pt-1.5">
                  <span className="font-bold">{t('المبلغ الإجمالي TTC', 'Montant total TTC')}</span>
                  <span className="font-bold text-primary text-base">{formatAmountDecimal(grandTotal.totalAmount)} {currency}</span>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs">{t('ملاحظات', 'Notes')}</Label>
              <Textarea
                placeholder={t('ملاحظات إضافية...', 'Notes supplémentaires...')}
                value={form.notes}
                onChange={e => update('notes', e.target.value)}
                rows={2}
                className="text-sm"
              />
            </div>

            <Button onClick={handleShowPreview} disabled={!canSubmit} className="w-full gap-2">
              <Eye className="h-4 w-4" /> {t('معاينة البيان قبل الإصدار', 'Aperçu du relevé avant émission')}
            </Button>
          </div>
        )}
      </div>
      </DialogContent>
    </Dialog>
  );
};

export default CreateFeeStatementDialog;
