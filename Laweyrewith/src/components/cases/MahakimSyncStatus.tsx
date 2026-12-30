/**
 * MahakimSyncStatus — واجهة حالة مزامنة الملف مع بوابة محاكم
 *
 * الحالات المدعومة:
 *  ● queued    → في انتظار ساعات العمل (06:00-19:00 الإثنين-الجمعة)
 *  ● scraping  → جاري الجلب الآن
 *  ● completed → نجح الجلب
 *  ● failed    → فشل مع نوع الخطأ (NETWORK / NOT_FOUND / COURT / UNKNOWN)
 *
 * معالجة الأخطاء:
 *  NETWORK   → "إعادة المحاولة" تلقائيا (الخادم يجدول)
 *  NOT_FOUND → إرشاد لتصحيح رقم الملف
 *  COURT     → إرشاد لتحديث اسم المحكمة
 *  UNKNOWN   → "إعادة المحاولة" يدويا
 */

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Loader2, CheckCircle2, XCircle, RefreshCw,
  ExternalLink, ChevronDown, ChevronUp, Clock, AlertTriangle,
  Building2, FileSearch, ShieldAlert,
} from 'lucide-react';
import { SyncDialog } from './mahakim/SyncDialog';
import type { MahakimSyncStatusProps } from './mahakim/types';
import type { SyncJob, ErrorType } from '@/hooks/useMahakimSync';
import { getFriendlyError } from '@/hooks/useMahakimSync';
import { CASE_CODE_MAP } from '@/lib/court-mapping';
import { formatDistanceToNow } from 'date-fns';
import { ar } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import { toLocalDate } from '@/lib/formatters';

/**
 * هل رمز الملف من نوع جزائي/زجري (2000-4999)؟
 * بوابة محاكم لا تعيد أسماء الأطراف لهذه الرموز.
 */
function isPenalCaseNumber(caseNumber: string): boolean {
  const parts = caseNumber?.split('/');
  if (parts?.length !== 3) return false;
  const code = parseInt(parts[1], 10);
  return !isNaN(code) && code >= 2000 && code <= 4999;
}

/** تسمية نوع الملف الجزائي — يعتمد على الجدول الرسمي لبوابة محاكم */
function getPenalTypeName(caseNumber: string): string {
  const parts = caseNumber?.split('/');
  if (parts?.length !== 3) return 'زجري';
  const codeStr = parts[1].trim();
  // ابحث أولا في الجدول الرسمي الكامل
  const label = CASE_CODE_MAP[codeStr];
  if (label) return label;
  // فولباك: تصنيف حسب المجموعة
  const code = parseInt(codeStr, 10);
  if (code >= 2100 && code <= 2199) return 'جنحي';
  if (code >= 2200 && code <= 2299) return 'جنحي أحداث';
  if (code >= 2300 && code <= 2399) return 'تحقيق';
  if (code >= 2400 && code <= 2499) return 'جنح وحوادث السير';
  if (code >= 2500 && code <= 2599) return 'جنائي متنوع';
  if (code >= 2600 && code <= 2699) return 'جنحي/جنايات';
  if (code >= 2700 && code <= 2799) return 'غرفة المشورة الجنائية';
  if (code >= 2800 && code <= 2899) return 'جنحي استئنافي';
  if (code >= 2900 && code <= 2999) return 'شكاية مباشرة';
  if (code >= 3100 && code <= 3199) return 'شكايات';
  if (code >= 3200 && code <= 3299) return 'محاضر';
  if (code >= 4100 && code <= 4199) return 'تنفيذ زجري';
  return 'زجري';
}

export type { MahakimSyncStatusProps } from './mahakim/types';

const isRecent = (ts: string | null) =>
  ts ? Date.now() - new Date(ts).getTime() < 90_000 : false;

// ── مكون الحالة الرئيسي ───────────────────────────────────────────────────────
export const MahakimSyncStatus = ({
  caseNumber,
  courtName,
  latestJob,
  syncing,
  outsideHours,
  scheduledAfter,
  onSync,
  onForceRetry,
  onOpenPortal,
}: MahakimSyncStatusProps) => {
  const [expanded, setExpanded]           = useState(false);
  const [syncDialogOpen, setSyncDialogOpen] = useState(false);
  const [syncForce, setSyncForce]          = useState(false);

  const openForceDialog = () => { setSyncForce(true);  setSyncDialogOpen(true); };
  const openNormalDialog = () => { setSyncForce(false); setSyncDialogOpen(true); };

  const isActive         = syncing || latestJob?.status === 'scraping' || latestJob?.status === ('running' as any);
  const isQueued         = !syncing && latestJob?.status === 'queued';
  const isCompleted      = latestJob?.status === 'completed';
  const isFailed         = latestJob?.status === 'failed';
  const showRecentSuccess = isCompleted && isRecent(latestJob?.completed_at ?? null);
  const errorType         = latestJob?.error_type as ErrorType | null;

  // هل الملف من النوع الجزائي/الزجري؟ (رمز 2000-4999)
  const isPenal          = isPenalCaseNumber(caseNumber);
  const penalTypeName    = isPenal ? getPenalTypeName(caseNumber) : null;

  return (
    <div className="space-y-2">

      {/* ── جاري الجلب الآن ── */}
      {isActive && (
        <div className="flex items-center gap-2.5 p-3 rounded-lg bg-primary/5 border border-primary/20 animate-pulse">
          <Loader2 className="h-4 w-4 text-primary animate-spin shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-primary">جاري جلب بيانات الملف من بوابة محاكم...</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">يمكنك متابعة عملك — ستظهر النتائج تلقائيا</p>
          </div>
        </div>
      )}

      {/* ── تنبيه: ملف جزائي/زجري — الأطراف غير متاحة في البوابة ── */}
      {isPenal && (
        <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-700">
          <ShieldAlert className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
          <div className="text-xs">
            <p className="font-medium text-slate-700 dark:text-slate-300">
              ملف {penalTypeName} — الأطراف غير متاحة في البوابة
            </p>
            <p className="text-muted-foreground mt-0.5 leading-relaxed">
              بوابة محاكم لا تعرض أسماء الأطراف للملفات الجزائية والزجرية —
              يمكن إدخالها يدويا في تبويب &quot;الأطراف&quot;.
            </p>
            <p className="text-muted-foreground mt-1 leading-relaxed">
              ✓ الجلسات القادمة والإجراءات تجلب تلقائيا من البوابة كالمعتاد.
            </p>
          </div>
        </div>
      )}

      {/* ── في الطابور (خارج ساعات العمل) ── */}
      {isQueued && (
        <QueuedBanner
          scheduledAfter={latestJob?.scheduled_after || scheduledAfter || null}
          onForceRetry={onForceRetry ? openForceDialog : undefined}
        />
      )}

      {/* ── إشعار خارج ساعات العمل (من الاستجابة المباشرة) ── */}
      {outsideHours && !isQueued && !isActive && (
        <OutsideHoursBanner
          scheduledAfter={scheduledAfter}
          onForceRetry={onForceRetry ? openForceDialog : undefined}
        />
      )}

      {/* ── نجاح حديث ── */}
      {showRecentSuccess && (
        <div className="flex items-center gap-2.5 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">تم جلب بيانات الملف بنجاح ✅</p>
            <SyncResultSummary job={latestJob!} />
          </div>
        </div>
      )}

      {/* ── فشل — بحسب نوع الخطأ ── */}
      {isFailed && (
        <FailureBanner
          job={latestJob!}
          errorType={errorType}
          caseNumber={caseNumber}
          courtName={courtName}
          onRetry={openNormalDialog}
          onOpenPortal={onOpenPortal}
        />
      )}

      {/* ── آخر مزامنة ناجحة (مطوية) ── */}
      {isCompleted && !showRecentSuccess && !isActive && (
        <CompletedSummary job={latestJob!} expanded={expanded} onToggle={() => setExpanded(!expanded)} />
      )}

      {/* ── أدوات خفية ── */}
      {!isActive && !isQueued && !outsideHours && !showRecentSuccess && !isFailed && (
        <div className="flex items-center gap-1.5 justify-center flex-wrap">
          <Button
            variant="ghost" size="sm"
            className="h-7 text-[10px] text-muted-foreground hover:text-foreground gap-1"
            onClick={openNormalDialog}
          >
            <RefreshCw className="h-3 w-3" /> إعادة المزامنة
          </Button>
          <span className="text-muted-foreground/30">|</span>
          <Button
            variant="ghost" size="sm"
            className="h-7 text-[10px] text-muted-foreground hover:text-foreground gap-1"
            onClick={onOpenPortal}
          >
            <ExternalLink className="h-3 w-3" /> فتح البوابة
          </Button>
        </div>
      )}

      {/* ── نافذة المزامنة ── */}
      <SyncDialog
        open={syncDialogOpen}
        onOpenChange={setSyncDialogOpen}
        initialCaseNumber={caseNumber}
        courtName={courtName}
        latestJob={latestJob}
        onConfirm={(ac, fic) => {
          if (syncForce && onForceRetry) {
            onForceRetry(caseNumber, ac, fic);
          } else {
            onSync(ac, fic);
          }
        }}
      />
    </div>
  );
};

// ── في الطابور ────────────────────────────────────────────────────────────────
const QueuedBanner = ({
  scheduledAfter,
  onForceRetry,
}: { scheduledAfter: string | null; onForceRetry?: () => void }) => {
  const scheduled = scheduledAfter
    ? new Date(scheduledAfter).toLocaleString('ar-MA', {
        timeZone: 'Africa/Casablanca',
        weekday: 'long',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
      <div className="flex items-start gap-2.5">
        <Clock className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-amber-700 dark:text-amber-400">في انتظار ساعات العمل</p>
          <p className="text-[10px] text-muted-foreground mt-0.5">
            بوابة محاكم متاحة الإثنين-الجمعة 06:00-19:00
            {scheduled && ` — مجدول ${scheduled}`}
          </p>
        </div>
      </div>
      {onForceRetry && (
        <Button
          variant="outline" size="sm"
          className="w-full mt-2 gap-1.5 text-xs h-7 border-amber-300 text-amber-700 hover:bg-amber-100"
          onClick={onForceRetry}
        >
          <RefreshCw className="h-3 w-3" /> محاولة الآن (قد لا تعمل)
        </Button>
      )}
    </div>
  );
};

// ── خارج ساعات العمل ─────────────────────────────────────────────────────────
const OutsideHoursBanner = ({
  scheduledAfter,
  onForceRetry,
}: { scheduledAfter?: string | null; onForceRetry?: () => void }) => {
  const scheduled = scheduledAfter
    ? new Date(scheduledAfter).toLocaleString('ar-MA', {
        timeZone: 'Africa/Casablanca',
        weekday: 'long',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <div className="p-3 rounded-lg bg-muted/50 border border-border">
      <div className="flex items-start gap-2.5">
        <Clock className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
        <div>
          <p className="text-xs font-medium">تم جدولة الجلب تلقائيا</p>
          <p className="text-[10px] text-muted-foreground mt-0.5">
            {scheduled ? `الجلب المجدول: ${scheduled}` : 'سيجلب أول يوم عمل مقبل'}
          </p>
        </div>
      </div>
      {onForceRetry && (
        <Button
          variant="ghost" size="sm"
          className="w-full mt-1.5 gap-1.5 text-[10px] h-6 text-muted-foreground"
          onClick={onForceRetry}
        >
          <RefreshCw className="h-2.5 w-2.5" /> محاولة الآن على كل حال
        </Button>
      )}
    </div>
  );
};

// ── فشل بحسب النوع ────────────────────────────────────────────────────────────
const FailureBanner = ({
  job,
  errorType,
  caseNumber,
  courtName,
  onRetry,
  onOpenPortal,
}: {
  job: SyncJob;
  errorType: ErrorType;
  caseNumber: string;
  courtName?: string | null;
  onRetry: () => void;
  onOpenPortal: () => void;
}) => {
  const friendlyMsg = getFriendlyError(job.error_message, errorType);
  const retryCount  = job.retry_count || 0;

  const isNotFound  = errorType === 'NOT_FOUND';
  const isCourtErr  = errorType === 'COURT';
  const isNetwork   = errorType === 'NETWORK';

  return (
    <div className="space-y-2">
      {/* ── بطاقة الخطأ الرئيسية ── */}
      <div className={cn(
        "flex items-start gap-2.5 p-3 rounded-lg border",
        isCourtErr  && "bg-violet-50 dark:bg-violet-950/30 border-violet-200 dark:border-violet-800",
        isNotFound  && "bg-orange-50 dark:bg-orange-950/30 border-orange-200 dark:border-orange-800",
        isNetwork   && "bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800",
        !isCourtErr && !isNotFound && !isNetwork && "bg-destructive/5 border-destructive/20",
      )}>
        {isCourtErr  && <Building2  className="h-4 w-4 text-violet-600 shrink-0 mt-0.5" />}
        {isNotFound  && <FileSearch className="h-4 w-4 text-orange-600 shrink-0 mt-0.5" />}
        {isNetwork   && <Loader2    className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />}
        {!isCourtErr && !isNotFound && !isNetwork && <XCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />}

        <div className="flex-1 min-w-0">
          <p className={cn(
            "text-xs font-medium",
            isCourtErr && "text-violet-700 dark:text-violet-400",
            isNotFound && "text-orange-700 dark:text-orange-400",
            isNetwork  && "text-blue-700 dark:text-blue-400",
            !isCourtErr && !isNotFound && !isNetwork && "text-destructive",
          )}>
            {isCourtErr  && "⚠️ المحكمة غير معروفة"}
            {isNotFound  && "🔍 الملف غير موجود في بوابة محاكم"}
            {isNetwork   && `🌐 تعذر الاتصال (محاولة ${retryCount}/3)`}
            {!isCourtErr && !isNotFound && !isNetwork && "❌ تعذر جلب البيانات"}
          </p>
          <p className="text-[10px] text-muted-foreground mt-0.5">{friendlyMsg}</p>

          {/* ── إرشادات حسب النوع ── */}
          {isCourtErr && (
            <p className="text-[10px] text-violet-600 dark:text-violet-400 mt-1.5 leading-relaxed">
              💡 تأكد من اختيار محكمة الاستئناف الصحيحة في بيانات الملف، ثم أعد المزامنة.
            </p>
          )}
          {isNotFound && (
            <p className="text-[10px] text-orange-600 dark:text-orange-400 mt-1.5 leading-relaxed">
              💡 تأكد من رقم الملف والسنة. إذا كان الملف جديدا قد لا يظهر فورا في البوابة.
            </p>
          )}
          {isNetwork && retryCount < 3 && (
            <p className="text-[10px] text-blue-600 dark:text-blue-400 mt-1.5">
              🔄 سيعاد المحاولة تلقائيا — لا إجراء مطلوب منك
            </p>
          )}
        </div>
      </div>

      {/* ── أزرار الإجراء حسب نوع الخطأ ── */}
      <div className="flex gap-2">
        {/* إعادة المحاولة — دائما متاح */}
        <Button
          variant="outline" size="sm"
          className="flex-1 gap-1.5 text-xs h-8"
          onClick={onRetry}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {isCourtErr ? "تصحيح وإعادة المزامنة" : isNotFound ? "مزامنة برقم مختلف" : "إعادة المحاولة"}
        </Button>

        {/* فتح البوابة يدويا — للتحقق اليدوي */}
        <Button
          variant="ghost" size="sm"
          className="gap-1.5 text-xs h-8 text-muted-foreground hover:text-foreground px-2.5"
          onClick={onOpenPortal}
          title="فتح بوابة محاكم للتحقق اليدوي"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </Button>
      </div>

      {/* ── تحذير: تجاوز الحد الأقصى للمحاولات ── */}
      {isNetwork && retryCount >= 3 && (
        <div className="flex items-center gap-1.5 p-2 rounded-md bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
          <p className="text-[10px] text-amber-700 dark:text-amber-400">
            تجاوز الحد الأقصى (3 محاولات) — تحقق من اتصال الخادم بالإنترنت
          </p>
        </div>
      )}
    </div>
  );
};

// ── ملخص نتائج ناجحة ──────────────────────────────────────────────────────────
const SyncResultSummary = ({ job }: { job: SyncJob }) => {
  const data  = job.result_data as Record<string, unknown> | null;
  if (!data) return null;

  const items: string[] = [];
  if (data.judge)      items.push(`القاضي: ${data.judge}`);
  if (data.department) items.push(`الشعبة: ${data.department}`);

  return (
    <div className="mt-1 space-y-0.5">
      {job.next_session_date && (
        <p className="text-[10px] text-emerald-600 dark:text-emerald-400">
          📅 الجلسة المقبلة:{' '}
          {toLocalDate(job.next_session_date).toLocaleDateString('ar-MA', {
            weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
          })}
        </p>
      )}
      {items.length > 0 && (
        <p className="text-[10px] text-muted-foreground">{items.join(' · ')}</p>
      )}
    </div>
  );
};

// ── ملخص مزامنة ناجحة مطوي ───────────────────────────────────────────────────
const CompletedSummary = ({
  job, expanded, onToggle,
}: { job: SyncJob; expanded: boolean; onToggle: () => void }) => {
  const data = job.result_data as Record<string, unknown> | null;

  return (
    <button
      onClick={onToggle}
      className={cn(
        "w-full flex items-center gap-2 p-2 rounded-md text-right transition-colors",
        "hover:bg-muted/50 text-muted-foreground",
      )}
    >
      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
      <span className="text-[10px] flex-1 truncate">
        آخر مزامنة:{' '}
        {job.completed_at
          ? formatDistanceToNow(new Date(job.completed_at), { addSuffix: true, locale: ar })
          : '—'}
        {job.next_session_date && ` · جلسة: ${toLocalDate(job.next_session_date).toLocaleDateString('ar-MA', { month: 'short', day: 'numeric' })}`}
      </span>
      {expanded ? <ChevronUp className="h-3 w-3 shrink-0" /> : <ChevronDown className="h-3 w-3 shrink-0" />}

      {expanded && data && (
        <div
          className="w-full pt-1.5 mt-1.5 border-t text-[10px] space-y-0.5"
          onClick={e => e.stopPropagation()}
        >
          {data.court      && <p>🏛️ {data.court as string}</p>}
          {data.judge      && <p>⚖️ {data.judge as string}</p>}
          {data.department && <p>📋 {data.department as string}</p>}
        </div>
      )}
    </button>
  );
};
