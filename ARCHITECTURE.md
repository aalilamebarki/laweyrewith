# ARCHITECTURE.md — نِـبـراس - الخبير القانوني | NIBRAS - Elite Juris

> **قواعد الهندسة المعمارية للمشروع. يجب الرجوع إلى هذا الملف قبل إضافة أي ميزة.**
> **Règles d'architecture du projet. À consulter avant d'ajouter toute fonctionnalité.**

---

## 1. هيكل المشروع / Structure du projet

```
Laweyrewith/
├── src/
│   ├── components/
│   │   ├── shared/           ← المكونات المشتركة (استخدمها دائماً بدل إعادة الكتابة)
│   │   ├── cases/            ← مكونات إدارة الملفات
│   │   ├── sessions/         ← مكونات الجلسات
│   │   ├── invoices/         ← مكونات الفواتير
│   │   ├── dashboard/        ← لوحات التحكم حسب الدور
│   │   ├── landing/          ← صفحات التسويق
│   │   └── ui/               ← shadcn/ui - لا تعدّل مباشرة
│   ├── hooks/                ← كل منطق جلب البيانات (useQuery + TanStack)
│   ├── lib/                  ← دوال مساعدة (formatters, generators, exporters)
│   ├── pages/                ← الصفحات
│   │   └── dashboard/        ← صفحات لوحة التحكم
│   └── context/              ← React Context (Language, Auth, Theme)
├── server/                   ← Backend Express.js
└── shared/                   ← أنواع TypeScript مشتركة بين Frontend/Backend
```

---

## 2. المكونات المشتركة (Shared Components)
## Composants partagés — `src/components/shared/`

> **قاعدة ذهبية:** قبل برمجة أي مكون جديد، تحقق أن هذه المكونات لا تفي بالغرض.

### 2.1 StatusBadge — شارة الحالة

**الملف:** `src/components/shared/StatusBadge.tsx`  
**الاستيراد:** `import { CaseStatusBadge, TaskStatusBadge, TaskPriorityBadge, SessionStatusBadge, PaymentMethodBadge } from '@/components/shared'`

| المكون / Composant | الاستخدام / Usage | القيم المقبولة / Valeurs |
|---|---|---|
| `CaseStatusBadge` | حالة ملف القضية | `active`, `closed`, `pending`, `appealed`, `archived`, `won`, `lost`, `suspended` |
| `TaskStatusBadge` | حالة المهمة | `new`, `in_progress`, `completed`, `overdue`, `cancelled`, `done`, `pending` |
| `TaskPriorityBadge` | أولوية المهمة | `urgent`, `high`, `medium`, `low` |
| `SessionStatusBadge` | حالة الجلسة | يأخذ `sessionDate: string` ويحسب تلقائياً |
| `PaymentMethodBadge` | طريقة الدفع | `cash`, `check`, `transfer`, `card` |
| `PAYMENT_METHOD_META` | بيانات الدفع (كـ object) | `{ label, className }` — استورده لمنطق العرض البصري |

```tsx
// ✅ استخدام صحيح
import { CaseStatusBadge, SessionStatusBadge } from '@/components/shared';
<CaseStatusBadge status={case.status} />
<SessionStatusBadge sessionDate="2026-04-10" />

// ❌ محظور — تكرار تعريف الحالات محلياً
const StatusBadge = ({ status }) => { const map = { active: '...' }; ... }
```

### 2.2 EmptyState — الحالة الفارغة

**الملف:** `src/components/shared/EmptyState.tsx`  
**الاستيراد:** `import EmptyState from '@/components/shared/EmptyState'`  
أو: `import { EmptyState } from '@/components/shared'`

```tsx
// ✅ استخدام صحيح
<EmptyState
  icon={FolderOpen}
  title="Aucun dossier"
  description="Créez votre premier dossier pour commencer."
  action={{ label: 'Nouveau dossier', onClick: () => openNew(), icon: Plus }}
/>
```

### 2.3 LoadingState — حالة التحميل

**الملف:** `src/components/shared/LoadingState.tsx`  
**الاستيراد:** `import { LoadingSpinner, TableSkeleton, CardSkeleton } from '@/components/shared'`

```tsx
// ✅ للقوائم
if (loading) return <LoadingSpinner message="جاري التحميل..." />;

// ✅ للجداول
if (loading) return <TableSkeleton rows={8} cols={5} />;

// ✅ للبطاقات
if (loading) return <CardSkeleton count={3} />;
```

### 2.4 ConfirmDialog — نافذة التأكيد

**الملف:** `src/components/shared/ConfirmDialog.tsx`  
**الاستيراد:** `import { ConfirmDialog } from '@/components/shared'`

```tsx
// ✅ استخدام صحيح
const [deleteId, setDeleteId] = useState<string | null>(null);

<ConfirmDialog
  open={!!deleteId}
  onOpenChange={() => setDeleteId(null)}
  title="Supprimer ce dossier ?"
  description="Cette action est irréversible."
  onConfirm={() => handleDelete(deleteId!)}
  isLoading={isDeleting}
/>
```

### 2.5 ActionMenu / QuickActions — قائمة الإجراءات

**الملف:** `src/components/shared/ActionMenu.tsx`  
**الاستيراد:** `import { ActionMenu, QuickActions } from '@/components/shared'`

```tsx
// ✅ استخدام سريع
<QuickActions
  onView={() => navigate(`/dashboard/cases/${id}`)}
  onEdit={() => openEdit(item)}
  onDelete={() => setDeleteId(item.id)}
/>

// ✅ استخدام مخصص
<ActionMenu items={[
  { label: 'Archiver', icon: Archive, onClick: () => archive(id) },
  { label: 'Supprimer', icon: Trash2, onClick: () => setDeleteId(id), variant: 'destructive', separator: true },
]} />
```

### 2.6 SectionCard — بطاقة القسم

**الملف:** `src/components/shared/SectionCard.tsx`  
**الاستيراد:** `import { SectionCard } from '@/components/shared'`

```tsx
// ✅ استخدام صحيح
<SectionCard
  title="Dossiers actifs"
  icon={FolderOpen}
  headerActions={<Button size="sm" onClick={openNew}>Nouveau</Button>}
>
  {children}
</SectionCard>
```

---

## 3. Hooks — منطق جلب البيانات

> **قاعدة:** كل عملية جلب بيانات من السيرفر يجب أن تمر عبر hook في `src/hooks/`. لا تستخدم `fetch()` مباشرة في المكونات.  
> **Règle:** Toute récupération de données doit passer par un hook dans `src/hooks/`. N'utilisez jamais `fetch()` directement dans les composants.

| Hook | المسؤولية / Responsabilité | ملاحظات |
|---|---|---|
| `useCases()` | جلب الملفات مع كاش TanStack Query | يقبل `status`, `withClients` |
| `useCasesPaginated()` | الملفات مع pagination وبحث وفلترة | مُفضَّل للجداول الكبيرة |
| `useClients()` | جلب الموكلين مع كاش | يُعيد invalidate تلقائياً |
| `useSessions()` | جلب الجلسات | يقبل `enabled` للتحميل الكسول |
| `useSessionsPaginated()` | الجلسات مع pagination | للجداول |
| `useInvoices()` | الفواتير والمدفوعات | |
| `useFeeStatements()` | كشوف الأتعاب | |
| `useAccounting()` | قيود المحاسبة | |
| `useFormPersist()` | حفظ مسودات النماذج في localStorage | استخدمه في جميع نماذج الإنشاء |
| `useArchive()` / `useSetCaseCategory()` | أرشفة الملفات | |
| `useMahakimSync()` | مزامنة بوابة محاكم | لا تستخدمه مباشرة في الصفحات |
| `useAuth()` | المصادقة والمستخدم الحالي | |
| `useLicense()` | التحقق من الترخيص والميزات | |

---

## 4. Lib — دوال المساعدة

### 4.1 Formatters — التنسيق

**الملف:** `src/lib/formatters.ts` (الملف الوحيد للتنسيق — لا تكرر)

| الدالة | الاستخدام |
|---|---|
| `formatDateArabic(date)` | تاريخ عربي مختصر |
| `formatDateFull(date)` | تاريخ عربي كامل |
| `formatDateShort(date)` | تاريخ مختصر بدون يوم |
| `formatDateFr(date)` | تاريخ فرنسي |
| `formatCurrency(n)` | `8,000 د.م` |
| `formatCurrencyDecimal(n)` | `8,000.00 د.م` |
| `fmtMoney(n)` | للوثائق بالتنسيق الفرنسي |
| `displayCaseNumber(n)` | عرض رقم الملف بالترتيب الصحيح |
| `formatPhoneMA(phone)` | تنسيق الهاتف المغربي |
| `numberToArabicWords(n)` | تحويل الرقم لكلمات عربية |

### 4.2 API Client

**الملف:** `src/lib/api.ts`

```tsx
import { apiGet, apiPost, apiPut, apiDelete } from '@/lib/api';

// ✅ صحيح
const data = await apiGet('/api/crud/cases');
await apiPost('/api/crud/cases', payload);
await apiPut(`/api/crud/cases/${id}`, payload);
await apiDelete(`/api/crud/cases/${id}`);
```

### 4.3 Document Generators — مولدات الوثائق

| الملف | الاستخدام |
|---|---|
| `lib/generate-invoice-pdf.ts` | PDF الفاتورة |
| `lib/generate-fee-statement-pdf.ts` | PDF كشف الأتعاب |
| `lib/generate-invoice-docx.ts` | Word الفاتورة |
| `lib/export-fee-statement-docx.ts` | Word كشف الأتعاب |
| `lib/generate-request-html.ts` | HTML العرائض القانونية |
| `lib/docx-template-engine.ts` | محرك قوالب Word |

---

## 5. نمط إضافة ميزة جديدة / Pattern d'ajout de fonctionnalité

### مثال: إضافة "معاينة" لأي صفحة

```tsx
// 1. استخدم ConfirmDialog للحذف
import { ConfirmDialog, ActionMenu } from '@/components/shared';

// 2. استخدم ActionMenu للإجراءات
<ActionMenu items={[
  { label: 'Aperçu', icon: Eye, onClick: () => preview(item) },
  { label: 'Modifier', icon: Pencil, onClick: () => edit(item) },
  { label: 'Supprimer', icon: Trash2, onClick: () => setDeleteTarget(item.id), variant: 'destructive', separator: true },
]} />

// 3. أضف ConfirmDialog في نهاية JSX
<ConfirmDialog
  open={!!deleteTarget}
  onOpenChange={() => setDeleteTarget(null)}
  onConfirm={() => deleteItem(deleteTarget!)}
/>
```

### مثال: إضافة "أرشفة" لأي صفحة

```tsx
import { useArchiveCase } from '@/hooks/useArchive';

const { archiveCase, isArchiving } = useArchiveCase();

// ثم في ActionMenu
{ label: 'Archiver', icon: Archive, onClick: () => archiveCase(caseId) }
```

---

## 6. الأداء / Performance

### Global State (TanStack Query)

- **لا تجلب البيانات مرتين**: كل hook يستخدم `queryKey` فريد للكاش.
- **invalidation تلقائية**: كل hook يُعيد الكاش بعد التعديل تلقائياً.
- **lazy loading**: استخدم `enabled: false` لتأجيل الجلب حتى الحاجة.

```tsx
// ✅ Lazy loading
const { sessions } = useSessions({ enabled: viewMode === 'calendar' });

// ✅ تأكد من استخدام الكاش بدلاً من fetch مكرر
const { cases } = useCases({ status: 'active' }); // يُعيد نفس البيانات من الكاش
```

### عمليات الخلفية

- كل عمليات الرفع والتصدير (PDF, DOCX) تعمل بـ `async/await`.
- استخدم `toast.promise()` لإشعار المستخدم أثناء العمليات الطويلة.

```tsx
// ✅ صحيح
toast.promise(uploadDocument(file), {
  loading: 'Téléchargement en cours...',
  success: 'Document uploadé avec succès',
  error: 'Échec du téléchargement',
});
```

---

## 7. RTL/LTR — اتجاه الواجهة

- **العربية:** `dir="rtl"` يُطبَّق تلقائياً على `<html>` من `LanguageContext`
- **الفرنسية:** `dir="ltr"` يُطبَّق تلقائياً
- استخدم Tailwind RTL utilities: `rtl:ml-0 ltr:mr-0` للتوافق
- **البيانات المرسلة للسيرفر:** دائماً بصيغة قياسية (لا تعتمد على الاتجاه)

```tsx
const { dir, lang, t } = useLanguage();
<div dir={dir}> ... </div>
```

---

## 8. الهوية البصرية / Identité visuelle

- **الخط:** IBM Plex Sans Arabic (300–800)
- **الألوان:** متغيرات CSS من `tailwind.config.ts`
- **الأنماط:** `bg-background`, `border-border/40`, `text-foreground`, `text-muted-foreground`
- **الأزرار:** `size="sm"` للجداول، `size="default"` للنماذج
- **الكروت:** `shadow-none border-border/40 bg-background`
- **النمط البصري:** Dark Luxury — منسجم ونظيف بدون ضجيج بصري

---

## 9. قائمة مرجعية سريعة / Checklist rapide

قبل إضافة أي ميزة، تحقق:

```
[ ] هل تحتاج StatusBadge ؟ → استورده من @/components/shared
[ ] هل تحتاج Empty State ؟ → استخدم EmptyState من @/components/shared
[ ] هل تحتاج Loading ؟    → استخدم LoadingSpinner/TableSkeleton من @/components/shared
[ ] هل تحتاج حذف ؟        → استخدم ConfirmDialog من @/components/shared
[ ] هل تحتاج جلب بيانات ؟  → ابحث في src/hooks/ أولاً
[ ] هل تحتاج تنسيق ؟       → ابحث في src/lib/formatters.ts أولاً
[ ] هل النصوص مترجمة ar+fr ؟ → أضفها في LanguageContext.tsx
[ ] هل يعمل في RTL و LTR ؟  → اختبر بتغيير اللغة
[ ] هل البيانات المرسلة للسيرفر قياسية؟ → تحقق من عدم تأثير الاتجاه على القيم
```

---

*آخر تحديث / Dernière mise à jour : Avril 2026*  
*المشروع / Projet : نِـبـراس - الخبير القانوني | NIBRAS - Elite Juris*
