import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth, AppRole } from '@/hooks/useAuth';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { UserCog, Plus, Shield, Trash2, Pencil } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';

const ROLE_CONFIG: Record<string, { label: string; color: string; description: string }> = {
  director: { label: 'محامي مدير', color: 'bg-primary/10 text-primary', description: 'صلاحيات كاملة' },
  partner: { label: 'شريك', color: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-400', description: 'صلاحيات الإدارة والملفات' },
  clerk: { label: 'كاتب عام', color: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-400', description: 'الملفات والموكلين والجلسات' },
  trainee: { label: 'محامي متدرب', color: 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-400', description: 'الملفات المسندة والمذكرات' },
  procedures_clerk: { label: 'كاتب إجراءات', color: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-400', description: 'الإجراءات والجلسات فقط' },
  accountant: { label: 'محاسب', color: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400', description: 'المالية والفواتير فقط' },
  content_writer: { label: 'محرر محتوى', color: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400', description: 'المقالات والمحتوى' },
  client: { label: 'موكل', color: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400', description: 'بوابة الموكل' },
};

const ASSIGNABLE_ROLES: AppRole[] = ['partner', 'clerk', 'trainee', 'procedures_clerk', 'accountant', 'content_writer'];

const UserManagement = () => {
  const { user, officeId } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<{ userId: string; roleId: string; currentRole: string } | null>(null);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<AppRole>('clerk');

  const { data: members = [], isLoading } = useQuery({
    queryKey: ['office_members', officeId],
    queryFn: async () => {
      if (!officeId) return [];
      const { data: roles, error } = await supabase
        .from('user_roles')
        .select('id, user_id, role')
        .eq('office_id', officeId);
      if (error) throw error;

      const userIds = [...new Set((roles || []).map(r => r.user_id))];
      if (userIds.length === 0) return [];

      const { data: profiles } = await supabase
        .from('profiles')
        .select('user_id, full_name, phone, avatar_url')
        .in('user_id', userIds);

      const profileMap = new Map((profiles || []).map(p => [p.user_id, p]));

      return (roles || []).map(r => ({
        roleId: r.id,
        userId: r.user_id,
        role: r.role as AppRole,
        fullName: profileMap.get(r.user_id)?.full_name || 'مستخدم',
        phone: profileMap.get(r.user_id)?.phone,
        isCurrentUser: r.user_id === user?.id,
      }));
    },
    enabled: !!officeId,
  });

  const updateRoleMutation = useMutation({
    mutationFn: async ({ roleId, newRole }: { roleId: string; newRole: AppRole }) => {
      const { error } = await supabase
        .from('user_roles')
        .update({ role: newRole })
        .eq('id', roleId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['office_members'] });
      setEditingUser(null);
      toast({ title: 'تم تحديث الدور بنجاح' });
    },
    onError: (error: Error) => {
      toast({ title: 'خطأ في تحديث الدور', description: error.message, variant: 'destructive' });
    },
  });

  const removeUserMutation = useMutation({
    mutationFn: async (roleId: string) => {
      const { error } = await supabase
        .from('user_roles')
        .delete()
        .eq('id', roleId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['office_members'] });
      toast({ title: 'تم إزالة المستخدم من المكتب' });
    },
    onError: (error: Error) => {
      toast({ title: 'خطأ في إزالة المستخدم', description: error.message, variant: 'destructive' });
    },
  });

  const addUserMutation = useMutation({
    mutationFn: async ({ email, password, fullName, role }: { email: string; password: string; fullName: string; role: AppRole }) => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('غير مصرّح');

      const response = await fetch('/api/users/invite', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ email, password, fullName, role }),
      });

      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'فشل في إضافة المستخدم');
      return result;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['office_members'] });
      setAddDialogOpen(false);
      setNewUserEmail('');
      setNewUserName('');
      setNewUserPassword('');
      setNewUserRole('clerk');
      toast({ title: 'تم إضافة المستخدم بنجاح', description: 'سيتم تفعيل الحساب بعد التأكيد' });
    },
    onError: (error: Error) => {
      toast({ title: 'خطأ في إضافة المستخدم', description: error.message, variant: 'destructive' });
    },
  });

  const handleAddUser = () => {
    if (!newUserEmail || !newUserName || !newUserPassword) return;
    addUserMutation.mutate({
      email: newUserEmail,
      password: newUserPassword,
      fullName: newUserName,
      role: newUserRole,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">إدارة المستخدمين</h1>
          <p className="text-muted-foreground text-sm">إدارة حسابات وأدوار فريق العمل</p>
        </div>
        <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
          <DialogTrigger asChild>
            <Button size="sm" className="gap-1.5">
              <Plus className="h-4 w-4" />
              إضافة مستخدم
            </Button>
          </DialogTrigger>
          <DialogContent dir="rtl">
            <DialogHeader>
              <DialogTitle>إضافة مستخدم جديد</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label>الاسم الكامل</Label>
                <Input value={newUserName} onChange={e => setNewUserName(e.target.value)} placeholder="اسم المستخدم" />
              </div>
              <div className="space-y-2">
                <Label>البريد الإلكتروني</Label>
                <Input type="email" value={newUserEmail} onChange={e => setNewUserEmail(e.target.value)} placeholder="email@example.com" dir="ltr" />
              </div>
              <div className="space-y-2">
                <Label>كلمة المرور</Label>
                <Input type="password" value={newUserPassword} onChange={e => setNewUserPassword(e.target.value)} placeholder="كلمة المرور" dir="ltr" />
              </div>
              <div className="space-y-2">
                <Label>الدور</Label>
                <Select value={newUserRole} onValueChange={v => setNewUserRole(v as AppRole)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ASSIGNABLE_ROLES.map(role => (
                      <SelectItem key={role} value={role}>
                        <div className="flex items-center gap-2">
                          <span className={cn('text-xs font-bold px-1.5 py-0.5 rounded-md', ROLE_CONFIG[role]?.color)}>
                            {ROLE_CONFIG[role]?.label}
                          </span>
                          <span className="text-xs text-muted-foreground">{ROLE_CONFIG[role]?.description}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button onClick={handleAddUser} disabled={addUserMutation.isPending || !newUserEmail || !newUserName || !newUserPassword}>
                {addUserMutation.isPending ? 'جاري الإضافة...' : 'إضافة المستخدم'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {ASSIGNABLE_ROLES.map(role => {
          const count = members.filter(m => m.role === role).length;
          const cfg = ROLE_CONFIG[role];
          return (
            <div key={role} className={cn('p-3 rounded-xl border', cfg.color.replace('text-', 'border-').split(' ')[0] + '/30')}>
              <p className="text-2xl font-black text-foreground">{count}</p>
              <p className="text-xs text-muted-foreground">{cfg.label}</p>
            </div>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserCog className="h-5 w-5" />
            أعضاء المكتب ({members.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}
            </div>
          ) : members.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">لا يوجد أعضاء بعد</p>
          ) : (
            <div className="space-y-2">
              {members.map(member => {
                const cfg = ROLE_CONFIG[member.role] || ROLE_CONFIG.clerk;
                const initials = member.fullName.split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2);
                return (
                  <div
                    key={member.roleId}
                    className="flex items-center gap-3 p-3 rounded-xl border border-border/60 hover:bg-accent/30 transition-colors"
                  >
                    <Avatar className="h-10 w-10 shrink-0">
                      <AvatarFallback className="bg-primary/10 text-primary text-sm font-bold">{initials}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">
                        {member.fullName}
                        {member.isCurrentUser && <span className="text-xs text-muted-foreground mr-1">(أنت)</span>}
                      </p>
                      {member.phone && <p className="text-xs text-muted-foreground" dir="ltr">{member.phone}</p>}
                    </div>
                    <Badge variant="secondary" className={cn('text-xs px-2 py-0.5 shrink-0', cfg.color)}>
                      <Shield className="h-3 w-3 ml-1" />
                      {cfg.label}
                    </Badge>
                    {!member.isCurrentUser && member.role !== 'director' && (
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => setEditingUser({ userId: member.userId, roleId: member.roleId, currentRole: member.role })}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:text-destructive"
                          onClick={() => {
                            if (confirm('هل أنت متأكد من إزالة هذا المستخدم من المكتب؟')) {
                              removeUserMutation.mutate(member.roleId);
                            }
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!editingUser} onOpenChange={(open) => !open && setEditingUser(null)}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>تعديل دور المستخدم</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>الدور الجديد</Label>
              <Select value={editingUser?.currentRole} onValueChange={v => setEditingUser(prev => prev ? { ...prev, currentRole: v } : null)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ASSIGNABLE_ROLES.map(role => (
                    <SelectItem key={role} value={role}>
                      <div className="flex items-center gap-2">
                        <span className={cn('text-xs font-bold px-1.5 py-0.5 rounded-md', ROLE_CONFIG[role]?.color)}>
                          {ROLE_CONFIG[role]?.label}
                        </span>
                        <span className="text-xs text-muted-foreground">{ROLE_CONFIG[role]?.description}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button
              onClick={() => {
                if (editingUser) {
                  updateRoleMutation.mutate({ roleId: editingUser.roleId, newRole: editingUser.currentRole as AppRole });
                }
              }}
              disabled={updateRoleMutation.isPending}
            >
              {updateRoleMutation.isPending ? 'جاري التحديث...' : 'حفظ التغييرات'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">دليل الأدوار والصلاحيات</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {Object.entries(ROLE_CONFIG).map(([key, cfg]) => (
              <div key={key} className="flex items-start gap-3 p-3 rounded-xl border border-border/40">
                <div className={cn('text-xs font-bold px-2 py-1 rounded-lg shrink-0 mt-0.5', cfg.color)}>
                  {cfg.label}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">{cfg.description}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default UserManagement;
