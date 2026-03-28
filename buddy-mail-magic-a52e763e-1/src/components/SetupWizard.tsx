import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import {
  Building2,
  Image as ImageIcon,
  Users,
  Gavel,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  X,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface Props {
  open: boolean;
  onClose: () => void;
  onDismiss: () => void;
}

const TOTAL_STEPS = 4;

const STEP_META = [
  { title: 'بيانات المكتب', description: 'أدخل المعلومات الأساسية لمكتبك', icon: Building2 },
  { title: 'شعار المكتب', description: 'أضف رابط شعار المكتب لتظهر في المستندات', icon: ImageIcon },
  { title: 'دعوة الفريق', description: 'ابدأ بتكوين فريق العمل', icon: Users },
  { title: 'أول ملف', description: 'أنشئ أول ملف قضية', icon: Gavel },
];

function getStorageKey(userId: string) {
  return `setup_wizard_done_${userId}`;
}

export function markWizardDone(userId: string) {
  localStorage.setItem(getStorageKey(userId), '1');
}

export function isWizardDone(userId: string): boolean {
  return localStorage.getItem(getStorageKey(userId)) === '1';
}

const SetupWizard = ({ open, onClose, onDismiss }: Props) => {
  const { officeId, user } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [completed, setCompleted] = useState(false);

  const [officeName, setOfficeName] = useState('');
  const [officePhone, setOfficePhone] = useState('');
  const [officeAddress, setOfficeAddress] = useState('');
  const [officeEmail, setOfficeEmail] = useState('');
  const [officeLogo, setOfficeLogo] = useState('');

  const progressPct = completed ? 100 : Math.round(((step + 1) / TOTAL_STEPS) * 100);

  const handleDismiss = () => {
    if (user?.id) markWizardDone(user.id);
    onDismiss();
  };

  const saveStep1 = async (): Promise<boolean> => {
    if (!officeId) return true;
    if (!officeName.trim()) { toast.error('يرجى إدخال اسم المكتب'); return false; }
    setSaving(true);
    try {
      const { error } = await supabase
        .from('offices')
        .update({ name: officeName, phone: officePhone, address: officeAddress, email: officeEmail })
        .eq('id', officeId);
      if (error) throw error;
      toast.success('تم حفظ بيانات المكتب');
      return true;
    } catch {
      toast.error('حدث خطأ في الحفظ، حاول مجدداً');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const saveStep2 = async (): Promise<boolean> => {
    if (!officeId || !officeLogo.trim()) return true;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('offices')
        .update({ logo_url: officeLogo })
        .eq('id', officeId);
      if (error) throw error;
      toast.success('تم حفظ الشعار');
      return true;
    } catch {
      toast.error('حدث خطأ في الحفظ');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleNext = async () => {
    let ok = true;
    if (step === 0) ok = await saveStep1();
    else if (step === 1) ok = await saveStep2();

    if (!ok) return;

    if (step < TOTAL_STEPS - 1) {
      setStep(s => s + 1);
    } else {
      if (user?.id) markWizardDone(user.id);
      setCompleted(true);
    }
  };

  const handleGoToCases = () => {
    if (user?.id) markWizardDone(user.id);
    onClose();
    navigate('/dashboard/cases');
  };

  const handleFinish = () => {
    if (user?.id) markWizardDone(user.id);
    onClose();
  };

  const StepIcon = STEP_META[step]?.icon ?? Building2;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) handleDismiss(); }}>
      <DialogContent
        className="max-w-lg w-full p-0 gap-0 overflow-hidden rounded-2xl"
        dir="rtl"
      >
        {/* Header */}
        <DialogHeader className="px-6 pt-6 pb-0">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center">
                {completed
                  ? <CheckCircle2 className="h-5 w-5 text-green-600" />
                  : <StepIcon className="h-5 w-5 text-primary" />
                }
              </div>
              <div>
                <DialogTitle className="text-base font-semibold leading-tight">
                  {completed ? 'مرحباً بك في محاماة ذكية!' : STEP_META[step]?.title}
                </DialogTitle>
                <DialogDescription className="text-xs mt-0.5">
                  {completed ? 'اكتملت جميع خطوات الإعداد بنجاح' : STEP_META[step]?.description}
                </DialogDescription>
              </div>
            </div>
            <button
              onClick={handleDismiss}
              className="text-muted-foreground hover:text-foreground transition-colors shrink-0 mt-1"
              aria-label="تخطي الإعداد"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Progress bar */}
          {!completed && (
            <div className="mt-4">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] text-muted-foreground">
                  الخطوة {step + 1} من {TOTAL_STEPS}
                </span>
                <span className="text-[11px] text-muted-foreground">{progressPct}%</span>
              </div>
              <Progress value={progressPct} className="h-1.5" />
              <div className="flex gap-1.5 mt-3">
                {STEP_META.map((s, i) => {
                  const Icon = s.icon;
                  return (
                    <div
                      key={s.title}
                      className={cn(
                        'flex-1 flex flex-col items-center gap-1 py-1.5 rounded-lg transition-colors',
                        i === step ? 'bg-primary/10' : i < step ? 'bg-muted/60' : 'opacity-40'
                      )}
                    >
                      <Icon className={cn('h-3.5 w-3.5', i <= step ? 'text-primary' : 'text-muted-foreground')} />
                      <span className="text-[9px] text-center leading-tight hidden sm:block text-muted-foreground">
                        {s.title}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </DialogHeader>

        {/* Body */}
        <div className="px-6 py-5 space-y-4">
          {completed ? (
            <CompletedStep
              onGoToCases={handleGoToCases}
              onFinish={handleFinish}
            />
          ) : step === 0 ? (
            <Step1
              officeName={officeName}
              setOfficeName={setOfficeName}
              officePhone={officePhone}
              setOfficePhone={setOfficePhone}
              officeAddress={officeAddress}
              setOfficeAddress={setOfficeAddress}
              officeEmail={officeEmail}
              setOfficeEmail={setOfficeEmail}
            />
          ) : step === 1 ? (
            <Step2
              officeLogo={officeLogo}
              setOfficeLogo={setOfficeLogo}
            />
          ) : step === 2 ? (
            <Step3 onNavigate={path => { if (user?.id) markWizardDone(user.id); onClose(); navigate(path); }} />
          ) : (
            <Step4 onNavigate={path => { if (user?.id) markWizardDone(user.id); onClose(); navigate(path); }} />
          )}
        </div>

        {/* Footer */}
        {!completed && (
          <div className="px-6 pb-6 flex items-center justify-between gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleDismiss}
              className="text-xs text-muted-foreground"
            >
              تخطي الإعداد الآن
            </Button>
            <div className="flex gap-2">
              {step > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setStep(s => s - 1)}
                  disabled={saving}
                  className="gap-1.5"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  السابق
                </Button>
              )}
              <Button
                size="sm"
                onClick={handleNext}
                disabled={saving}
                className="gap-1.5"
              >
                {saving ? 'جاري الحفظ...' : step === TOTAL_STEPS - 1 ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    إنهاء الإعداد
                  </>
                ) : (
                  <>
                    التالي
                    <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

interface Step1Props {
  officeName: string; setOfficeName: (v: string) => void;
  officePhone: string; setOfficePhone: (v: string) => void;
  officeAddress: string; setOfficeAddress: (v: string) => void;
  officeEmail: string; setOfficeEmail: (v: string) => void;
}

const Step1 = ({ officeName, setOfficeName, officePhone, setOfficePhone, officeAddress, setOfficeAddress, officeEmail, setOfficeEmail }: Step1Props) => (
  <div className="space-y-3">
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="space-y-1.5">
        <Label className="text-xs">اسم المكتب <span className="text-destructive">*</span></Label>
        <Input
          placeholder="مكتب المحاماة"
          value={officeName}
          onChange={e => setOfficeName(e.target.value)}
          className="h-8 text-sm"
        />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">رقم الهاتف</Label>
        <Input
          placeholder="+212..."
          dir="ltr"
          value={officePhone}
          onChange={e => setOfficePhone(e.target.value)}
          className="h-8 text-sm"
        />
      </div>
    </div>
    <div className="space-y-1.5">
      <Label className="text-xs">العنوان</Label>
      <Input
        placeholder="العنوان الكامل للمكتب"
        value={officeAddress}
        onChange={e => setOfficeAddress(e.target.value)}
        className="h-8 text-sm"
      />
    </div>
    <div className="space-y-1.5">
      <Label className="text-xs">البريد الإلكتروني للمكتب</Label>
      <Input
        placeholder="office@example.com"
        dir="ltr"
        value={officeEmail}
        onChange={e => setOfficeEmail(e.target.value)}
        className="h-8 text-sm"
      />
    </div>
  </div>
);

interface Step2Props {
  officeLogo: string;
  setOfficeLogo: (v: string) => void;
}

const Step2 = ({ officeLogo, setOfficeLogo }: Step2Props) => (
  <div className="space-y-4">
    <div className="space-y-1.5">
      <Label className="text-xs">رابط الشعار (URL)</Label>
      <Input
        placeholder="https://example.com/logo.png"
        dir="ltr"
        value={officeLogo}
        onChange={e => setOfficeLogo(e.target.value)}
        className="h-8 text-sm"
      />
      <p className="text-[11px] text-muted-foreground">
        يظهر الشعار في رأس المستندات والعقود المُولَّدة. يمكنك تخطي هذه الخطوة والإضافة لاحقاً من الإعدادات.
      </p>
    </div>
    {officeLogo && (
      <div className="rounded-lg border bg-muted/30 p-3 flex items-center justify-center">
        <img
          src={officeLogo}
          alt="معاينة الشعار"
          className="max-h-20 max-w-full object-contain"
          onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }}
        />
      </div>
    )}
    {!officeLogo && (
      <div className="rounded-lg border border-dashed bg-muted/20 p-6 flex flex-col items-center gap-2 text-center">
        <ImageIcon className="h-8 w-8 text-muted-foreground/40" />
        <p className="text-xs text-muted-foreground">معاينة الشعار ستظهر هنا</p>
      </div>
    )}
  </div>
);

interface Step3Props { onNavigate: (path: string) => void; }

const Step3 = ({ onNavigate }: Step3Props) => (
  <div className="space-y-4">
    <div className="rounded-xl bg-muted/40 border p-4 space-y-3">
      <div className="flex items-start gap-3">
        <div className="h-8 w-8 rounded-lg bg-blue-500/10 flex items-center justify-center shrink-0">
          <Users className="h-4 w-4 text-blue-600" />
        </div>
        <div>
          <p className="text-sm font-medium">أضف أعضاء الفريق</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            يمكنك دعوة المحامين والمساعدين والكتّاب من صفحة الفريق. لكل عضو دور محدد يحدد ما يمكنه رؤيته وتعديله.
          </p>
        </div>
      </div>
    </div>

    <div className="space-y-2">
      {[
        { role: 'شريك', desc: 'صلاحيات واسعة للملفات والموكلين' },
        { role: 'محامٍ/كاتب', desc: 'إدارة الملفات والجلسات' },
        { role: 'محامٍ متدرب', desc: 'عرض الملفات المسنَدة إليه' },
        { role: 'كاتب إجراءات', desc: 'متابعة المآل والجلسات' },
      ].map(item => (
        <div key={item.role} className="flex items-center gap-3 text-sm">
          <div className="h-1.5 w-1.5 rounded-full bg-primary/60 shrink-0" />
          <span className="font-medium">{item.role}</span>
          <span className="text-muted-foreground text-xs">—</span>
          <span className="text-muted-foreground text-xs">{item.desc}</span>
        </div>
      ))}
    </div>

    <Button
      variant="outline"
      size="sm"
      onClick={() => onNavigate('/dashboard/users')}
      className="gap-2 w-full"
    >
      <ExternalLink className="h-3.5 w-3.5" />
      الانتقال إلى صفحة الفريق الآن
    </Button>
  </div>
);

interface Step4Props { onNavigate: (path: string) => void; }

const Step4 = ({ onNavigate }: Step4Props) => (
  <div className="space-y-4">
    <div className="rounded-xl bg-muted/40 border p-4 space-y-3">
      <div className="flex items-start gap-3">
        <div className="h-8 w-8 rounded-lg bg-green-500/10 flex items-center justify-center shrink-0">
          <Gavel className="h-4 w-4 text-green-600" />
        </div>
        <div>
          <p className="text-sm font-medium">ابدأ بإضافة أول ملف قضية</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            أنشئ أول قضية في مكتبك وأضف بياناتها: رقم القضية، المحكمة، الطرف الأول والثاني، والمواعيد.
          </p>
        </div>
      </div>
    </div>

    <div className="space-y-2">
      {[
        'رقم الملف ومحكمة الاختصاص',
        'بيانات الموكل وطرف الخصومة',
        'تاريخ أول جلسة',
        'المستندات المرفقة',
      ].map(item => (
        <div key={item} className="flex items-center gap-2 text-xs text-muted-foreground">
          <CheckCircle2 className="h-3.5 w-3.5 text-green-500 shrink-0" />
          {item}
        </div>
      ))}
    </div>

    <Button
      variant="outline"
      size="sm"
      onClick={() => onNavigate('/dashboard/cases')}
      className="gap-2 w-full"
    >
      <ExternalLink className="h-3.5 w-3.5" />
      الانتقال إلى صفحة الملفات الآن
    </Button>
  </div>
);

interface CompletedStepProps {
  onGoToCases: () => void;
  onFinish: () => void;
}

const CompletedStep = ({ onGoToCases, onFinish }: CompletedStepProps) => (
  <div className="space-y-5 text-center py-2">
    <div className="flex items-center justify-center">
      <div className="h-16 w-16 rounded-full bg-green-500/10 flex items-center justify-center">
        <Sparkles className="h-8 w-8 text-green-600" />
      </div>
    </div>
    <div className="space-y-2">
      <p className="text-base font-semibold">مكتبك جاهز للعمل!</p>
      <p className="text-sm text-muted-foreground">
        اكتملت جميع خطوات الإعداد. يمكنك الآن البدء باستخدام النظام بالكامل.
      </p>
    </div>
    <div className="flex flex-col sm:flex-row gap-2 justify-center">
      <Button onClick={onGoToCases} className="gap-2">
        <Gavel className="h-4 w-4" />
        إنشاء أول ملف
      </Button>
      <Button variant="outline" onClick={onFinish}>
        الذهاب للوحة التحكم
      </Button>
    </div>
  </div>
);

export default SetupWizard;
