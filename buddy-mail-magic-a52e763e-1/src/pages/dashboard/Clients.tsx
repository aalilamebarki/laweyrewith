import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { PaginationBar } from '@/components/ui/pagination-bar';
import { Plus, Search, Pencil, Trash2, FolderOpen, DollarSign, Users, Loader2 } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { formatPhoneMA } from '@/lib/formatters';
import { useInvoices } from '@/hooks/useInvoices';
import { useFeeStatements } from '@/hooks/useFeeStatements';
import { useClientsPaginated, type ClientRecord } from '@/hooks/useClients';
import ClientFinanceSection from '@/components/clients/ClientFinanceSection';
import { useAuth } from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';

const PAGE_SIZE = 20;

interface ClientForm {
  full_name: string;
  full_name_fr: string;
  email: string;
  phone: string;
  cin: string;
  address: string;
  notes: string;
}

const emptyForm: ClientForm = { full_name: '', full_name_fr: '', email: '', phone: '', cin: '', address: '', notes: '' };

const Clients = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  // Pagination & search state
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Debounce search — 300ms
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Reset to page 1 when search changes
  useEffect(() => { setPage(1); }, [debouncedSearch]);

  const { clients, totalCount, pageCount, loading, refetch } = useClientsPaginated({
    page,
    pageSize: PAGE_SIZE,
    search: debouncedSearch,
  });

  // Separate query for case counts per client — only fetches client_id column (grouped client-side)
  const { data: caseCounts = {} } = useQuery<Record<string, number>>({
    queryKey: ['case_counts_by_client', user?.id],
    queryFn: async () => {
      if (!user?.id) return {};
      // Fetch only client_id + assigned_to (the minimal columns needed) so the payload is tiny
      const { data } = await supabase
        .from('cases')
        .select('client_id')
        .eq('assigned_to', user.id)
        .not('client_id', 'is', null);
      const counts: Record<string, number> = {};
      (data || []).forEach((c: { client_id: string | null }) => {
        if (c.client_id) counts[c.client_id] = (counts[c.client_id] || 0) + 1;
      });
      return counts;
    },
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000,
  });

  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [deletingClient, setDeletingClient] = useState<ClientRecord | null>(null);
  const [form, setForm] = useState<ClientForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [translating, setTranslating] = useState(false);
  const autoTranslatedRef = useRef<string>('');

  useEffect(() => {
    const name = form.full_name.trim();
    if (!name || (form.full_name_fr && form.full_name_fr !== autoTranslatedRef.current)) return;
    const timer = setTimeout(async () => {
      if (!name) return;
      setTranslating(true);
      try {
        const { data: sess } = await supabase.auth.getSession();
        const tok = sess?.session?.access_token;
        const hdrs: Record<string, string> = { 'Content-Type': 'application/json' };
        if (tok) hdrs['Authorization'] = `Bearer ${tok}`;
        const res = await fetch('/api/translate-name', {
          method: 'POST',
          headers: hdrs,
          body: JSON.stringify({ name }),
        });
        if (res.ok) {
          const { nameFr } = await res.json();
          if (nameFr) {
            autoTranslatedRef.current = nameFr;
            setForm(f => ({ ...f, full_name_fr: nameFr }));
          }
        }
      } catch { /* silent */ } finally {
        setTranslating(false);
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [form.full_name]);
  const [expandedClient, setExpandedClient] = useState<string | null>(null);
  const { invoices } = useInvoices();
  const { statements } = useFeeStatements();

  const openNew = () => {
    setEditingClient(null);
    setForm(emptyForm);
    autoTranslatedRef.current = '';
    setDialogOpen(true);
  };

  const openEdit = (c: ClientRecord) => {
    setEditingClient(c);
    autoTranslatedRef.current = c.full_name_fr || '';
    setForm({
      full_name: c.full_name || '',
      full_name_fr: c.full_name_fr || '',
      email: c.email || '',
      phone: c.phone || '',
      cin: c.cin || '',
      address: c.address || '',
      notes: c.notes || '',
    });
    setDialogOpen(true);
  };

  const openDelete = (c: ClientRecord) => {
    setDeletingClient(c);
    setDeleteDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.full_name.trim()) {
      toast.error('اسم الموكل مطلوب');
      return;
    }
    if (!form.phone.trim()) {
      toast.error('رقم الهاتف مطلوب');
      return;
    }
    if (!form.address.trim()) {
      toast.error('العنوان مطلوب');
      return;
    }
    setSaving(true);
    try {
      if (editingClient) {
        const { error } = await supabase.from('clients').update({
          full_name: form.full_name.trim(),
          full_name_fr: form.full_name_fr.trim() || null,
          email: form.email.trim() || null,
          phone: formatPhoneMA(form.phone.trim()) || null,
          cin: form.cin.trim() || null,
          address: form.address.trim() || null,
          notes: form.notes.trim() || null,
        }).eq('id', editingClient.id);
        if (error) throw error;
        toast.success('تم تحديث بيانات الموكل');
      } else {
        const { error } = await supabase.from('clients').insert({
          full_name: form.full_name.trim(),
          full_name_fr: form.full_name_fr.trim() || null,
          email: form.email.trim() || null,
          phone: formatPhoneMA(form.phone.trim()) || null,
          cin: form.cin.trim() || null,
          address: form.address.trim() || null,
          notes: form.notes.trim() || null,
          user_id: user!.id,
        });
        if (error) throw error;
        toast.success('تمت إضافة الموكل بنجاح');
      }
      setDialogOpen(false);
      refetch();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'حدث خطأ');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingClient) return;
    try {
      const { error } = await supabase.from('clients').delete().eq('id', deletingClient.id);
      if (error) throw error;
      toast.success('تم حذف الموكل');
      setDeleteDialogOpen(false);
      setDeletingClient(null);
      refetch();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'حدث خطأ أثناء الحذف');
    }
  };

  const updateField = useCallback((field: keyof ClientForm, value: string) => {
    setForm(prev => ({ ...prev, [field]: value }));
  }, []);

  return (
    <div className="space-y-4 md:space-y-5">

      <PageHeader
        title="الموكلين"
        subtitle={debouncedSearch ? `${totalCount} نتيجة` : `${totalCount} موكل`}
        icon={<Users className="h-4 w-4" />}
        actions={
          <Button size="sm" onClick={openNew} className="gap-1.5 h-8 text-xs shadow-sm shadow-primary/20">
            <Plus className="h-3.5 w-3.5" /> موكل جديد
          </Button>
        }
      />

      <div className="relative">
        <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
        <Input
          placeholder="بحث باسم الموكل أو الهاتف أو البريد..."
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          className="pr-9 h-9 text-sm"
          data-testid="input-search-clients"
        />
      </div>

      {/* Mobile: card view */}
      <div className="md:hidden space-y-2.5">
        {loading ? (
          <div className="space-y-2.5">
            {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}
          </div>
        ) : clients.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
            <div className="h-14 w-14 rounded-2xl bg-muted/60 flex items-center justify-center">
              <Users className="h-6 w-6 text-muted-foreground/40" />
            </div>
            <div>
              <p className="font-medium text-muted-foreground">لا يوجد موكلين</p>
              <p className="text-xs text-muted-foreground/60 mt-1">أضف أول موكل للبدء</p>
            </div>
            <Button size="sm" variant="outline" onClick={openNew} className="gap-1.5 h-8 text-xs">
              <Plus className="h-3.5 w-3.5" /> إضافة موكل
            </Button>
          </div>
        ) : (
          <>
            {clients.map((c) => (
              <div key={c.id} className="rounded-xl border border-border/60 bg-card overflow-hidden">
                <div className="flex items-center gap-3 p-3.5">
                  <div className="h-9 w-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 flex items-center justify-center shrink-0 border border-emerald-100/60 dark:border-emerald-900/40">
                    <span className="text-xs font-bold text-emerald-600">{c.full_name.charAt(0)}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-foreground text-sm truncate">{c.full_name}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      {c.phone && <span className="text-[11px] text-muted-foreground" dir="ltr">{c.phone}</span>}
                      <Badge variant="secondary" className="text-[10px] h-4 px-1.5">{caseCounts[c.id] || 0} ملف</Badge>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground" onClick={() => setExpandedClient(expandedClient === c.id ? null : c.id)}>
                      <DollarSign className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground" onClick={() => navigate(`/dashboard/cases?client_id=${c.id}`)}>
                      <FolderOpen className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground" onClick={() => openEdit(c)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7 rounded-lg text-destructive hover:bg-destructive/10" onClick={() => openDelete(c)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
                {expandedClient === c.id && (
                  <div className="px-3.5 pb-3.5 pt-0 border-t border-border/60 mt-0">
                    <div className="pt-3">
                      <ClientFinanceSection clientId={c.id} invoices={invoices} statements={statements} />
                    </div>
                  </div>
                )}
              </div>
            ))}
            <PaginationBar page={page} pageCount={pageCount} totalCount={totalCount} pageSize={PAGE_SIZE} onPageChange={setPage} />
          </>
        )}
      </div>

      {/* Desktop: table view */}
      <Card className="hidden md:block">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>الاسم</TableHead>
                  <TableHead>البريد</TableHead>
                  <TableHead>الهاتف</TableHead>
                  <TableHead>رقم البطاقة</TableHead>
                  <TableHead>الملفات</TableHead>
                  <TableHead>التاريخ</TableHead>
                  <TableHead className="w-28">إجراءات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow><TableCell colSpan={7} className="text-center py-8">جاري التحميل...</TableCell></TableRow>
                ) : clients.length === 0 ? (
                  <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">لا يوجد موكلين</TableCell></TableRow>
                ) : (
                  clients.map((c) => (
                    <>
                      <TableRow key={c.id}>
                        <TableCell className="font-medium">{c.full_name}</TableCell>
                        <TableCell dir="ltr">{c.email}</TableCell>
                        <TableCell dir="ltr">{c.phone}</TableCell>
                        <TableCell dir="ltr">{c.cin}</TableCell>
                        <TableCell>
                          <Button variant="ghost" size="sm" className="gap-1 h-7 text-xs" onClick={() => navigate(`/dashboard/cases?client_id=${c.id}`)}>
                            <FolderOpen className="h-3.5 w-3.5" />
                            {caseCounts[c.id] || 0}
                          </Button>
                        </TableCell>
                        <TableCell>{new Date(c.created_at).toLocaleDateString('ar-MA')}</TableCell>
                        <TableCell>
                          <div className="flex gap-1">
                            <Button
                              variant={expandedClient === c.id ? 'secondary' : 'ghost'}
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => setExpandedClient(expandedClient === c.id ? null : c.id)}
                              title="الحساب المالي"
                            >
                              <DollarSign className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(c)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => openDelete(c)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                      {expandedClient === c.id && (
                        <TableRow key={`${c.id}-finance`}>
                          <TableCell colSpan={7} className="bg-muted/30 p-4">
                            <ClientFinanceSection clientId={c.id} invoices={invoices} statements={statements} />
                          </TableCell>
                        </TableRow>
                      )}
                    </>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          {!loading && clients.length > 0 && (
            <div className="px-4">
              <PaginationBar page={page} pageCount={pageCount} totalCount={totalCount} pageSize={PAGE_SIZE} onPageChange={setPage} />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingClient ? 'تعديل بيانات الموكل' : 'إضافة موكل جديد'}</DialogTitle>
            <DialogDescription>{editingClient ? 'قم بتعديل البيانات ثم اضغط حفظ' : 'أدخل بيانات الموكل الجديد'}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>الاسم الكامل *</Label>
              <Input value={form.full_name} onChange={e => updateField('full_name', e.target.value)} placeholder="الاسم الكامل" />
            </div>
            <div>
              <div className="flex items-center gap-2 mb-1">
                <Label>الاسم بالفرنسية (للوثائق الرسمية)</Label>
                {translating && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
              </div>
              <Input
                value={form.full_name_fr}
                onChange={e => {
                  autoTranslatedRef.current = '';
                  updateField('full_name_fr', e.target.value);
                }}
                placeholder="Nom complet en français — يُملأ تلقائياً"
                dir="ltr"
              />
            </div>
            <div>
              <Label>البريد الإلكتروني</Label>
              <Input value={form.email} onChange={e => updateField('email', e.target.value)} placeholder="email@example.com" dir="ltr" />
            </div>
            <div>
              <Label>الهاتف *</Label>
              <Input value={form.phone} onChange={e => updateField('phone', e.target.value)} placeholder="06..." dir="ltr" />
            </div>
            <div>
              <Label>رقم البطاقة الوطنية</Label>
              <Input value={form.cin} onChange={e => updateField('cin', e.target.value)} placeholder="رقم البطاقة" dir="ltr" />
            </div>
            <div>
              <Label>العنوان *</Label>
              <Input value={form.address} onChange={e => updateField('address', e.target.value)} placeholder="العنوان" />
            </div>
            <div>
              <Label>ملاحظات</Label>
              <Textarea value={form.notes} onChange={e => updateField('notes', e.target.value)} placeholder="ملاحظات..." rows={3} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)}>إلغاء</Button>
            <Button onClick={handleSave} disabled={saving}>{saving ? 'جاري الحفظ...' : 'حفظ'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>حذف الموكل</AlertDialogTitle>
            <AlertDialogDescription>
              هل أنت متأكد من حذف الموكل "{deletingClient?.full_name}"؟ لا يمكن التراجع عن هذا الإجراء.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">حذف</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default Clients;
