import { useEffect, useState } from 'react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, AlertTriangle } from 'lucide-react';
import { apiPut } from '@/lib/api';
import { formatPhoneMA } from '@/lib/formatters';
import type { WizardClient } from '@/lib/legal-doc-builder';
import { useLanguage } from '@/context/LanguageContext';

interface ClientQuickEditModalProps {
  open: boolean;
  clientId: string;
  initial: WizardClient;
  onClose: () => void;
  onSaved: (updated: WizardClient) => void;
}

export default function ClientQuickEditModal({
  open, clientId, initial, onClose, onSaved,
}: ClientQuickEditModalProps) {
  const { t } = useLanguage();
  const [form, setForm] = useState<WizardClient>(initial);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [duplicateName, setDuplicateName] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setForm(initial);
      setErrorMsg(null);
      setDuplicateName(null);
    }
  }, [open, initial]);

  const update = (patch: Partial<WizardClient>) =>
    setForm((f) => ({ ...f, ...patch }));

  const handleSave = async () => {
    setErrorMsg(null);
    setDuplicateName(null);
    if (!form.full_name.trim()) {
      setErrorMsg('اسم الموكل مطلوب');
      return;
    }
    if (!form.phone.trim()) {
      setErrorMsg('رقم الهاتف مطلوب');
      return;
    }
    if (!form.address.trim()) {
      setErrorMsg('العنوان مطلوب');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        full_name: form.full_name.trim(),
        phone: formatPhoneMA(form.phone.trim()) || null,
        address: form.address.trim() || null,
        cin: (form.cin || '').trim() || null,
        email: (form.email || '').trim() || null,
      };
      const res = await apiPut<{ data: any }>(`/api/crud/clients/${clientId}`, payload);
      const row = res?.data || {};
      onSaved({
        id: row.id || clientId,
        full_name: row.full_name ?? payload.full_name,
        phone: row.phone ?? payload.phone ?? '',
        address: row.address ?? payload.address ?? '',
        cin: row.cin ?? payload.cin ?? '',
        email: row.email ?? payload.email ?? '',
      });
      onClose();
    } catch (err: any) {
      if (err?.status === 409) {
        const existing = err?.body?.existing_client;
        setDuplicateName(existing?.full_name || null);
        setErrorMsg(err?.body?.error || 'يوجد موكل آخر بنفس الهاتف أو البطاقة الوطنية');
      } else {
        setErrorMsg(err?.message || 'تعذر حفظ التعديلات');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v && !saving) onClose(); }}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>تعديل بيانات الموكل</DialogTitle>
          <DialogDescription>
            عدل المعلومات ثم احفظ — ستحدث بيانات الموكل في الملف مباشرة.
          </DialogDescription>
        </DialogHeader>

        {errorMsg && (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0" />
            <div>
              <p>{errorMsg}</p>
              {duplicateName && (
                <p className="text-xs mt-1 opacity-80">الموكل المتعارض: {duplicateName}</p>
              )}
            </div>
          </div>
        )}

        <div className="space-y-3">
          <div>
            <Label>الاسم الكامل *</Label>
            <Input
              value={form.full_name}
              onChange={(e) => update({ full_name: e.target.value })}
              data-testid="quickedit-client-name"
            />
          </div>
          <div>
            <Label>رقم الهاتف *</Label>
            <Input
              value={form.phone}
              onChange={(e) => update({ phone: e.target.value })}
              dir="ltr"
              placeholder="06XXXXXXXX"
              data-testid="quickedit-client-phone"
            />
          </div>
          <div>
            <Label>العنوان *</Label>
            <Textarea
              value={form.address}
              onChange={(e) => update({ address: e.target.value })}
              rows={2}
              data-testid="quickedit-client-address"
            />
          </div>
          <div>
            <Label>البطاقة الوطنية (CIN)</Label>
            <Input
              value={form.cin || ''}
              onChange={(e) => update({ cin: e.target.value })}
              dir="ltr"
              placeholder={t("اختياري", "Optionnel")}
              data-testid="quickedit-client-cin"
            />
          </div>
          <div>
            <Label>البريد الإلكتروني</Label>
            <Input
              value={form.email || ''}
              onChange={(e) => update({ email: e.target.value })}
              dir="ltr"
              type="email"
              placeholder={t("اختياري", "Optionnel")}
              data-testid="quickedit-client-email"
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>إلغاء</Button>
          <Button onClick={handleSave} disabled={saving} data-testid="quickedit-client-save">
            {saving ? (<><Loader2 className="h-4 w-4 animate-spin ml-2" /> جاري الحفظ...</>) : 'حفظ'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
