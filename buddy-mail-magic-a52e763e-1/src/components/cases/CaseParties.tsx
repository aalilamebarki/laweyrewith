import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Scale, Plus, Pencil, Trash2, Phone, MapPin, Star, UserCheck, UserPlus, Search } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

export type Party = {
  id: string;
  case_id: string;
  name: string;
  party_type: 'plaintiff' | 'defendant' | 'lawyer' | 'intervener' | 'other';
  phone?: string | null;
  address?: string | null;
  sort_order: number;
};

type Client = {
  id: string;
  full_name: string;
  phone?: string | null;
  email?: string | null;
  cin?: string | null;
  address?: string | null;
};

interface Props {
  caseId: string;
  parties: Party[];
  onRefresh: () => void;
  clientName?: string;
  clientRole?: string;
  currentClientId?: string;
}

const PARTY_TYPES = [
  { value: 'plaintiff', label: 'مدعٍ / طالب', icon: '🔵', color: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300' },
  { value: 'defendant', label: 'مدعى عليه / مستأنف عليه', icon: '🔴', color: 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-300' },
  { value: 'lawyer', label: 'محامي الطرف الآخر', icon: '⚖️', color: 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-900/30 dark:text-purple-300' },
  { value: 'intervener', label: 'متدخل', icon: '🟡', color: 'bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-300' },
  { value: 'other', label: 'طرف آخر', icon: '⬜', color: 'bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-800 dark:text-gray-300' },
];

const getPartyType = (type: string) => PARTY_TYPES.find(t => t.value === type) || PARTY_TYPES[4];

function normalize(s: string) {
  return s.trim().replace(/\s+/g, ' ').toLowerCase();
}

function buildOpposingLabel(parties: Party[], clientPartyIds: Set<string>): string {
  const opponents = parties.filter(p => !clientPartyIds.has(p.id) && p.name.trim());
  if (opponents.length === 0) return '';
  if (opponents.length === 1) return opponents[0].name.trim();
  const firstName = opponents[0].name.trim().split(' ').slice(0, 2).join(' ');
  return firstName + ' ومن معه';
}

const CaseParties = ({ caseId, parties, onRefresh, clientName, clientRole, currentClientId }: Props) => {
  const { user } = useAuth();

  // قائمة موكلي المستخدم
  const [userClients, setUserClients] = useState<Client[]>([]);
  // IDs الأطراف المعيّنة كموكلين في هذا الملف
  const [clientPartyIds, setClientPartyIds] = useState<Set<string>>(new Set());

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingParty, setEditingParty] = useState<Party | null>(null);
  const [saving, setSaving] = useState(false);
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState<string>('defendant');
  const [formPhone, setFormPhone] = useState('');
  const [formAddress, setFormAddress] = useState('');

  // حوار تعيين الموكل — ثلاث مراحل: search | found | create
  const [clientDialogOpen, setClientDialogOpen] = useState(false);
  const [clientDialogStage, setClientDialogStage] = useState<'search' | 'found' | 'create'>('search');
  const [selectedPartyForClient, setSelectedPartyForClient] = useState<Party | null>(null);
  const [matchedClient, setMatchedClient] = useState<Client | null>(null);
  const [clientFormName, setClientFormName] = useState('');
  const [clientFormPhone, setClientFormPhone] = useState('');
  const [clientFormCin, setClientFormCin] = useState('');
  const [clientFormAddress, setClientFormAddress] = useState('');
  const [savingClient, setSavingClient] = useState(false);

  // ── جلب قائمة الموكلين من Supabase ──
  const loadClients = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('clients')
      .select('id, full_name, phone, email, cin, address')
      .eq('user_id', user.id);
    if (data) setUserClients(data as Client[]);
  }, [user]);

  useEffect(() => { loadClients(); }, [loadClients]);

  // ── حساب الأطراف الموكلين: أي طرف اسمه يطابق موكلاً في القائمة ──
  useEffect(() => {
    const ids = new Set<string>();
    parties.forEach(p => {
      const found = userClients.some(c => normalize(c.full_name) === normalize(p.name));
      if (found) ids.add(p.id);
    });
    setClientPartyIds(ids);
  }, [parties, userClients]);

  const isClient = (p: Party) => clientPartyIds.has(p.id);

  // ── فتح حوار تعديل / إضافة طرف ──
  const openAdd = () => {
    setEditingParty(null);
    setFormName('');
    setFormType('defendant');
    setFormPhone('');
    setFormAddress('');
    setDialogOpen(true);
  };

  const openEdit = (p: Party) => {
    setEditingParty(p);
    setFormName(p.name);
    setFormType(p.party_type);
    setFormPhone(p.phone || '');
    setFormAddress(p.address || '');
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!formName.trim()) { toast.error('اسم الطرف مطلوب'); return; }
    setSaving(true);
    try {
      if (editingParty) {
        const { error } = await supabase.from('case_opponents').update({
          name: formName.trim(),
          party_type: formType,
          phone: formPhone.trim() || null,
          address: formAddress.trim() || null,
        }).eq('id', editingParty.id);
        if (error) throw error;
        toast.success('تم تعديل بيانات الطرف');
      } else {
        const { error } = await supabase.from('case_opponents').insert({
          case_id: caseId,
          name: formName.trim(),
          party_type: formType,
          phone: formPhone.trim() || null,
          address: formAddress.trim() || null,
          sort_order: parties.length,
        });
        if (error) throw error;
        toast.success('تم إضافة الطرف بنجاح');
      }
      setDialogOpen(false);
      onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'خطأ في الحفظ');
    }
    setSaving(false);
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`هل تريد حذف "${name}"؟`)) return;
    const { error } = await supabase.from('case_opponents').delete().eq('id', id);
    if (error) { toast.error('خطأ في الحذف'); return; }
    toast.success('تم حذف الطرف');
    onRefresh();
  };

  // ── فتح حوار "تعيين كموكل" مع التحقق من الوجود المسبق ──
  const openClientDialog = (party: Party) => {
    setSelectedPartyForClient(party);
    setClientFormName(party.name.trim());
    setClientFormPhone(party.phone || '');
    setClientFormCin('');
    setClientFormAddress(party.address || '');

    // بحث في قائمة الموكلين المحملة
    const existing = userClients.find(c => normalize(c.full_name) === normalize(party.name));
    if (existing) {
      setMatchedClient(existing);
      setClientDialogStage('found');
    } else {
      setMatchedClient(null);
      setClientDialogStage('create');
    }
    setClientDialogOpen(true);
  };

  // ── ربط موكل موجود بالملف ──
  const handleLinkExistingClient = async () => {
    if (!matchedClient || !selectedPartyForClient) return;
    setSavingClient(true);
    try {
      const newClientPartyIds = new Set(clientPartyIds);
      newClientPartyIds.add(selectedPartyForClient.id);
      const opposingLabel = buildOpposingLabel(parties, newClientPartyIds);

      const { error } = await supabase.from('cases').update({
        client_id: matchedClient.id,
        ...(opposingLabel ? { opposing_party: opposingLabel } : {}),
      }).eq('id', caseId);
      if (error) throw error;

      // تحديث بيانات الطرف من بيانات الموكل (هاتف / عنوان) إذا كانت ناقصة
      const needsUpdate =
        (!selectedPartyForClient.phone && matchedClient.phone) ||
        (!selectedPartyForClient.address && matchedClient.address);
      if (needsUpdate) {
        await supabase.from('case_opponents').update({
          phone: selectedPartyForClient.phone || matchedClient.phone || null,
          address: selectedPartyForClient.address || matchedClient.address || null,
        }).eq('id', selectedPartyForClient.id);
      }

      toast.success(`تم ربط "${matchedClient.full_name}" بالملف كموكل`);
      setClientDialogOpen(false);
      await loadClients();
      onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'خطأ في الربط');
    }
    setSavingClient(false);
  };

  // ── إنشاء موكل جديد وربطه ──
  const handleSaveAsClient = async () => {
    if (!clientFormName.trim()) { toast.error('اسم الموكل مطلوب'); return; }
    if (!selectedPartyForClient) return;
    setSavingClient(true);
    try {
      const { data: newClient, error: clientErr } = await supabase
        .from('clients')
        .insert({
          full_name: clientFormName.trim(),
          phone: clientFormPhone.trim() || null,
          cin: clientFormCin.trim() || null,
          address: clientFormAddress.trim() || null,
          user_id: user?.id ?? null,
        })
        .select('id')
        .single();
      if (clientErr) throw clientErr;

      const newClientPartyIds = new Set(clientPartyIds);
      newClientPartyIds.add(selectedPartyForClient.id);
      const opposingLabel = buildOpposingLabel(parties, newClientPartyIds);

      const { error: caseErr } = await supabase.from('cases').update({
        client_id: newClient.id,
        ...(opposingLabel ? { opposing_party: opposingLabel } : {}),
      }).eq('id', caseId);
      if (caseErr) throw caseErr;

      // تحديث بيانات الطرف بالبيانات المدخلة إن كانت مختلفة
      const needsUpdate =
        (!selectedPartyForClient.phone && clientFormPhone.trim()) ||
        (!selectedPartyForClient.address && clientFormAddress.trim());
      if (needsUpdate) {
        await supabase.from('case_opponents').update({
          phone: clientFormPhone.trim() || selectedPartyForClient.phone || null,
          address: clientFormAddress.trim() || selectedPartyForClient.address || null,
        }).eq('id', selectedPartyForClient.id);
      }

      toast.success(`تم حفظ "${clientFormName.trim()}" كموكل بنجاح`);
      setClientDialogOpen(false);
      await loadClients();
      onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'خطأ في حفظ الموكل');
    }
    setSavingClient(false);
  };

  const grouped = PARTY_TYPES.reduce((acc, type) => {
    const group = parties.filter(p => p.party_type === type.value);
    if (group.length > 0) acc.push({ type, members: group });
    return acc;
  }, [] as { type: typeof PARTY_TYPES[0]; members: Party[] }[]);

  // الموكلون المحددون في هذا الملف (للعرض في البطاقة العلوية)
  const assignedClients = parties.filter(p => isClient(p));

  return (
    <>
      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <Scale className="h-4 w-4" />
            أطراف القضية
            <Badge variant="outline" className="text-xs font-normal">{parties.length} طرف</Badge>
          </CardTitle>
          <Button size="sm" onClick={openAdd} className="gap-1">
            <Plus className="h-4 w-4" /> إضافة طرف
          </Button>
        </CardHeader>
        <CardContent>
          {/* بطاقة الموكلين المحددين */}
          {assignedClients.length > 0 && (
            <div className="mb-3 p-3 rounded-lg border-2 border-primary/20 bg-primary/5 space-y-1">
              {assignedClients.map(p => (
                <div key={p.id} className="flex items-center gap-2 flex-wrap">
                  <Badge className="text-xs bg-primary text-primary-foreground">
                    {p.party_type === 'plaintiff' ? '🔵 موكلي — مدعٍ / طالب' :
                     p.party_type === 'defendant' ? '🔴 موكلي — مدعى عليه' :
                     '⭐ الموكل'}
                  </Badge>
                  <p className="font-semibold text-sm text-foreground">{p.name}</p>
                </div>
              ))}
            </div>
          )}

          {parties.length === 0 ? (
            <div className="text-center py-8 space-y-2">
              <Scale className="h-8 w-8 text-muted-foreground/30 mx-auto" />
              <p className="text-sm text-muted-foreground">لم يتم استيراد أطراف القضية بعد</p>
              <p className="text-xs text-muted-foreground">
                ستظهر الأطراف تلقائياً عند المزامنة مع بوابة محاكم، أو يمكنك إضافتها يدوياً
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {grouped.map(({ type, members }) => (
                <div key={type.value}>
                  <p className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1">
                    <span>{type.icon}</span> {type.label} ({members.length})
                  </p>
                  <div className="space-y-2">
                    {members.map(p => {
                      const isPartyClient = isClient(p);
                      return (
                        <div key={p.id} className={cn(
                          "flex items-start justify-between p-3 rounded-lg border gap-2",
                          "hover:bg-muted/30 transition-colors",
                          isPartyClient && "border-primary/40 bg-primary/5"
                        )}>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              {isPartyClient && (
                                <Star className="h-3.5 w-3.5 text-yellow-500 fill-yellow-400 shrink-0" />
                              )}
                              <p className="font-medium text-sm">{p.name}</p>
                              <Badge variant="outline" className={cn("text-[10px] px-1.5 py-0", type.color)}>
                                {type.label}
                              </Badge>
                              {isPartyClient && (
                                <Badge className="text-[10px] px-1.5 py-0 bg-primary/10 text-primary border-primary/20">
                                  موكلي
                                </Badge>
                              )}
                            </div>
                            {(p.phone || p.address) && (
                              <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
                                {p.phone && (
                                  <span className="flex items-center gap-1">
                                    <Phone className="h-3 w-3" /> {p.phone}
                                  </span>
                                )}
                                {p.address && (
                                  <span className="flex items-center gap-1">
                                    <MapPin className="h-3 w-3" /> {p.address}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {!isPartyClient && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-[10px] gap-1 text-yellow-600 hover:text-yellow-700 hover:bg-yellow-50 dark:hover:bg-yellow-900/20"
                                onClick={() => openClientDialog(p)}
                                title="تعيين كموكل"
                              >
                                <UserCheck className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">موكل</span>
                              </Button>
                            )}
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(p)}>
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => handleDelete(p.id, p.name)}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── حوار تعديل / إضافة طرف ── */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle>{editingParty ? 'تعديل بيانات الطرف' : 'إضافة طرف جديد'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>صفة الطرف *</Label>
              <Select value={formType} onValueChange={setFormType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PARTY_TYPES.map(t => (
                    <SelectItem key={t.value} value={t.value}>{t.icon} {t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>الاسم الكامل *</Label>
              <Input value={formName} onChange={e => setFormName(e.target.value)} placeholder="أدخل اسم الطرف..." autoFocus />
            </div>
            <div className="space-y-2">
              <Label>رقم الهاتف</Label>
              <Input value={formPhone} onChange={e => setFormPhone(e.target.value)} placeholder="0600000000" dir="ltr" />
            </div>
            <div className="space-y-2">
              <Label>العنوان</Label>
              <Input value={formAddress} onChange={e => setFormAddress(e.target.value)} placeholder="العنوان..." />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>إلغاء</Button>
            <Button onClick={handleSave} disabled={saving || !formName.trim()}>
              {saving ? 'جاري الحفظ...' : editingParty ? 'تعديل' : 'إضافة'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── حوار تعيين الموكل ── */}
      <Dialog open={clientDialogOpen} onOpenChange={setClientDialogOpen}>
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-yellow-500" />
              {clientDialogStage === 'found' ? 'موكل موجود في القائمة' : 'تعيين كموكل وحفظه'}
            </DialogTitle>
          </DialogHeader>

          {selectedPartyForClient && (
            <div className="mb-2 p-2 rounded bg-muted/40 text-xs text-muted-foreground">
              <span className="font-medium">{selectedPartyForClient.name}</span>
              {' — '}
              {getPartyType(selectedPartyForClient.party_type).label}
              {' ← ضد: '}
              <span className="font-medium text-foreground">
                {buildOpposingLabel(parties, new Set([...clientPartyIds, selectedPartyForClient.id])) || '(غير محدد)'}
              </span>
            </div>
          )}

          {/* ── المرحلة: موكل موجود ── */}
          {clientDialogStage === 'found' && matchedClient && (
            <div className="space-y-4">
              <div className="p-4 rounded-lg border-2 border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-900/20 space-y-2">
                <div className="flex items-center gap-2">
                  <Search className="h-4 w-4 text-green-600" />
                  <p className="text-sm font-semibold text-green-800 dark:text-green-300">
                    تم العثور على موكل بنفس الاسم
                  </p>
                </div>
                <div className="space-y-1 text-sm">
                  <p className="font-medium">{matchedClient.full_name}</p>
                  {matchedClient.phone && (
                    <p className="text-muted-foreground flex items-center gap-1">
                      <Phone className="h-3 w-3" /> {matchedClient.phone}
                    </p>
                  )}
                  {matchedClient.cin && (
                    <p className="text-muted-foreground">ب.و: {matchedClient.cin}</p>
                  )}
                  {matchedClient.address && (
                    <p className="text-muted-foreground flex items-center gap-1">
                      <MapPin className="h-3 w-3" /> {matchedClient.address}
                    </p>
                  )}
                </div>
              </div>
              <p className="text-sm text-center text-muted-foreground">
                هل هذا هو الموكل؟ أم تريد إنشاء سجل جديد؟
              </p>
              <div className="flex flex-col gap-2">
                <Button
                  className="w-full gap-1.5 bg-green-600 hover:bg-green-700"
                  onClick={handleLinkExistingClient}
                  disabled={savingClient}
                >
                  <UserCheck className="h-4 w-4" />
                  {savingClient ? 'جاري الربط...' : 'نعم، ربط هذا الموكل بالملف'}
                </Button>
                <Button
                  variant="outline"
                  className="w-full gap-1.5"
                  onClick={() => setClientDialogStage('create')}
                  disabled={savingClient}
                >
                  <UserPlus className="h-4 w-4" />
                  لا، إنشاء سجل موكل جديد
                </Button>
                <Button
                  variant="ghost"
                  className="w-full text-muted-foreground"
                  onClick={() => setClientDialogOpen(false)}
                  disabled={savingClient}
                >
                  إلغاء
                </Button>
              </div>
            </div>
          )}

          {/* ── المرحلة: إنشاء موكل جديد ── */}
          {clientDialogStage === 'create' && (
            <div className="space-y-3">
              {matchedClient && (
                <div className="p-2 rounded bg-yellow-50 border border-yellow-200 text-xs text-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-300">
                  ⚠️ سيتم إنشاء سجل موكل جديد منفصل عن الموكل الموجود بنفس الاسم
                </div>
              )}
              <div className="space-y-1.5">
                <Label>الاسم الكامل *</Label>
                <Input value={clientFormName} onChange={e => setClientFormName(e.target.value)} placeholder="اسم الموكل..." autoFocus />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>رقم الهاتف</Label>
                  <Input value={clientFormPhone} onChange={e => setClientFormPhone(e.target.value)} placeholder="0600000000" dir="ltr" />
                </div>
                <div className="space-y-1.5">
                  <Label>رقم البطاقة الوطنية</Label>
                  <Input value={clientFormCin} onChange={e => setClientFormCin(e.target.value)} placeholder="A123456" dir="ltr" />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>العنوان</Label>
                <Input value={clientFormAddress} onChange={e => setClientFormAddress(e.target.value)} placeholder="العنوان..." />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setClientDialogOpen(false)} disabled={savingClient}>إلغاء</Button>
                <Button onClick={handleSaveAsClient} disabled={savingClient || !clientFormName.trim()} className="gap-1.5">
                  <UserPlus className="h-4 w-4" />
                  {savingClient ? 'جاري الحفظ...' : 'حفظ كموكل جديد'}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};

export default CaseParties;
