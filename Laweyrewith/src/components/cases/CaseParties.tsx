import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Textarea } from '@/components/ui/textarea';
import { Scale, Plus, Pencil, Trash2, Phone, MapPin, Star, UserCheck, UserPlus, Search, ChevronDown, ChevronUp, Building2, UserX, Loader2, ShieldCheck, Users, Swords, X, CheckCheck } from 'lucide-react';
import { apiGet, apiPost, apiPut, apiDelete } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { arabicAndThoseWith } from '@/lib/formatters';
import { useLanguage } from '@/context/LanguageContext';

export type Party = {
  id: string;
  case_id: string;
  name: string;
  party_type: 'plaintiff' | 'defendant' | 'lawyer' | 'intervener' | 'joined_party' | 'other' | 'accused' | 'civil_party' | 'accused_civil_party';
  role_label?: string | null;
  phone?: string | null;
  address?: string | null;
  sort_order: number;
  lawyer_role?: 'client' | 'opponent' | 'joined_party_by_lawyer' | null;
};

type Client = {
  id: string;
  full_name: string;
  phone?: string | null;
  email?: string | null;
  cin?: string | null;
  address?: string | null;
};

type Preset = {
  name: string;
  type: Party['party_type'];
  category: string;
};

interface Props {
  caseId: string;
  caseNumber?: string;
  caseType?: string;
  parties: Party[];
  onRefresh: () => void;
  clientName?: string;
  clientRole?: string;
  currentClientId?: string;
  onClientPartyIdsChange?: (ids: Set<string>, allParties: Party[]) => void;
}

// ═══════════════════════════════════════════════════════
// صفات الأطراف — المدنية
// ═══════════════════════════════════════════════════════
export const PARTY_TYPES = [
  { value: 'plaintiff',          label: 'مدعي / طالب',               icon: '🔵', color: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300' },
  { value: 'defendant',          label: 'مدعى عليه / مستأنف عليه',   icon: '🔴', color: 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-300' },
  { value: 'joined_party',       label: 'مدخل في الدعوى',            icon: '🟠', color: 'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-900/30 dark:text-orange-300' },
  { value: 'intervener',         label: 'متدخل اختياري',              icon: '🟡', color: 'bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-300' },
  { value: 'lawyer',             label: 'محامي الطرف الآخر',          icon: '⚖️', color: 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-900/30 dark:text-purple-300' },
  { value: 'other',              label: 'طرف آخر',                    icon: '⬜', color: 'bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-800 dark:text-gray-300' },
];

// ═══════════════════════════════════════════════════════
// صفات الأطراف — الجنائية والجنحية
// ═══════════════════════════════════════════════════════
export const CRIMINAL_PARTY_TYPES = [
  { value: 'accused',            label: 'متهم',                        icon: '🔴', color: 'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-300' },
  { value: 'civil_party',        label: 'مطالب بالحق المدني',           icon: '🔵', color: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300' },
  { value: 'accused_civil_party',label: 'متهم ومطالب بالحق المدني',     icon: '🟣', color: 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-900/30 dark:text-purple-300' },
  { value: 'joined_party',       label: 'مدخل في الدعوى',              icon: '🟠', color: 'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-900/30 dark:text-orange-300' },
  { value: 'intervener',         label: 'متدخل اختياري',                icon: '🟡', color: 'bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-300' },
  { value: 'lawyer',             label: 'محامي الطرف الآخر',            icon: '⚖️', color: 'bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-800 dark:text-gray-300' },
  { value: 'other',              label: 'طرف آخر',                      icon: '⬜', color: 'bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-800 dark:text-gray-300' },
];

// كل أنواع الأطراف (للعرض)
const ALL_PARTY_TYPES = [...PARTY_TYPES, ...CRIMINAL_PARTY_TYPES.filter(t => !PARTY_TYPES.find(p => p.value === t.value))];

// هل الملف جنائي أو جنحي؟
function isCriminalCase(caseType?: string): boolean {
  if (!caseType) return false;
  const t = caseType.trim();
  return t.includes('جنائي') || t.includes('جنح') || t.includes('pénal') || t.toLowerCase().includes('penal');
}

// قائمة الصفات المناسبة حسب نوع الملف
function getActivePartyTypes(caseType?: string): typeof PARTY_TYPES {
  return isCriminalCase(caseType) ? CRIMINAL_PARTY_TYPES : PARTY_TYPES;
}

// تسميات خاصة بأنواع الملفات (رمز الملف → صفة الطرف → تسمية مخصصة)
const CODE_PARTY_LABELS: Record<string, Partial<Record<string, string>>> = {
  '1403': { plaintiff: 'طالب التحفيظ', defendant: 'متعرض' },
  '1453': { plaintiff: 'طالب التحفيظ', defendant: 'متعرض' }, // الاستئنافي
};

// استخراج الرمز من رقم الملف (رقم/رمز/سنة)
function extractCode(caseNumber?: string): string {
  if (!caseNumber) return '';
  const parts = caseNumber.trim().split('/');
  return parts.length === 3 ? parts[1] : '';
}

// صفة الطرف مع مراعاة التسميات الخاصة بالملف
function getPartyTypeLabel(type: string, caseCode?: string): string {
  if (caseCode && CODE_PARTY_LABELS[caseCode]?.[type]) {
    return CODE_PARTY_LABELS[caseCode][type]!;
  }
  return ALL_PARTY_TYPES.find(t => t.value === type)?.label || type;
}

const getPartyType = (type: string) => ALL_PARTY_TYPES.find(t => t.value === type) || ALL_PARTY_TYPES.find(t => t.value === 'other')!;

// ═══════════════════════════════════════════════════════
// قائمة الأطراف المؤسسية الشائعة في المحاكم المغربية
// ═══════════════════════════════════════════════════════
const PARTY_PRESETS: Preset[] = [
  // ── الجهات القضائية والنيابة ──
  { name: 'النيابة العامة',                                  type: 'joined_party', category: 'قضاء' },
  { name: 'الوكيل القضائي للمملكة',                          type: 'joined_party', category: 'قضاء' },
  { name: 'قاضي شؤون الأسرة',                               type: 'joined_party', category: 'قضاء' },
  { name: 'قاضي شؤون القاصرين',                             type: 'joined_party', category: 'قضاء' },
  { name: 'قاضي التوثيق',                                   type: 'joined_party', category: 'قضاء' },
  { name: 'قاضي تنفيذ الأحكام',                             type: 'joined_party', category: 'قضاء' },
  { name: 'قاضي الأسرة المكلف بالزواج',                    type: 'joined_party', category: 'قضاء' },
  { name: 'النيابة العامة لدى محكمة الاستئناف',             type: 'joined_party', category: 'قضاء' },
  { name: 'النيابة العامة لدى محكمة النقض',                 type: 'joined_party', category: 'قضاء' },

  // ── الدولة والوزارات ──
  { name: 'الدولة المغربية في شخص رئيس الحكومة',            type: 'defendant',    category: 'دولة' },
  { name: 'الدولة المغربية في شخص وزير المالية',             type: 'defendant',    category: 'دولة' },
  { name: 'الدولة المغربية في شخص وزير العدل',              type: 'defendant',    category: 'دولة' },
  { name: 'الدولة المغربية في شخص وزير الداخلية',            type: 'defendant',    category: 'دولة' },
  { name: 'الدولة المغربية في شخص وزير التعمير والإسكان',    type: 'defendant',    category: 'دولة' },
  { name: 'الدولة المغربية في شخص وزير الفلاحة',             type: 'defendant',    category: 'دولة' },
  { name: 'الدولة المغربية في شخص وزير التربية الوطنية',     type: 'defendant',    category: 'دولة' },
  { name: 'الدولة المغربية في شخص وزير الصحة',              type: 'defendant',    category: 'دولة' },
  { name: 'الدولة المغربية في شخص وزير النقل',              type: 'defendant',    category: 'دولة' },
  { name: 'الدولة في شخص وزير الأوقاف والشؤون الإسلامية',   type: 'defendant',    category: 'دولة' },
  { name: 'الدولة المغربية في شخص وزارة الاقتصاد والمالية', type: 'defendant',    category: 'دولة' },
  { name: 'إدارة الضرائب',                                  type: 'defendant',    category: 'دولة' },
  { name: 'إدارة الجمارك والضرائب غير المباشرة',             type: 'defendant',    category: 'دولة' },
  { name: 'الخزينة العامة للمملكة',                          type: 'joined_party', category: 'دولة' },
  { name: 'الملك الخاص للدولة',                             type: 'defendant',    category: 'دولة' },
  { name: 'أملاك الدولة',                                   type: 'defendant',    category: 'دولة' },
  { name: 'الأوقاف',                                        type: 'defendant',    category: 'دولة' },
  { name: 'صندوق التقاعد',                                  type: 'defendant',    category: 'دولة' },
  { name: 'الصندوق الوطني للضمان الاجتماعي (CNSS)',         type: 'joined_party', category: 'دولة' },
  { name: 'صندوق الإيداع والتدبير (CDG)',                   type: 'joined_party', category: 'دولة' },

  // ── المحافظون على الأملاك العقارية ──
  { name: 'المحافظ على الأملاك العقارية بالرباط',            type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بالدار البيضاء',     type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بفاس',               type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بمراكش',             type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بطنجة',              type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بمكناس',             type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بأكادير',            type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بوجدة',              type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بالقنيطرة',          type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بسطات',              type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بالجديدة',           type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بتطوان',             type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بالصخيرات-تمارة',   type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بالعرائش',           type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بالحسيمة',           type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بالناظور',           type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية ببني ملال',          type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بخريبكة',            type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بالرحامنة',          type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بتارودانت',          type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بورززات',            type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بزاكورة',            type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بكلميم',             type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بالعيون',            type: 'joined_party', category: 'محافظة عقارية' },
  { name: 'المحافظ على الأملاك العقارية بالداخلة',           type: 'joined_party', category: 'محافظة عقارية' },

  // ── الجماعات الترابية ──
  { name: 'المجلس الجماعي لمدينة الدار البيضاء',            type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'المجلس الجماعي لمدينة الرباط',                    type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'المجلس الجماعي لمدينة فاس',                       type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'المجلس الجماعي لمدينة مراكش',                     type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'المجلس الجماعي لمدينة طنجة',                      type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'المجلس الجماعي لمدينة أكادير',                    type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'المجلس الجماعي لمدينة مكناس',                     type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'المجلس الجماعي لمدينة وجدة',                      type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'المجلس الجماعي لمدينة تطوان',                     type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'مجلس جهة الدار البيضاء-سطات',                    type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'مجلس جهة الرباط-سلا-القنيطرة',                   type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'مجلس جهة مراكش-آسفي',                            type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'مجلس جهة فاس-مكناس',                             type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'مجلس جهة طنجة-تطوان-الحسيمة',                   type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'مجلس جهة سوس-ماسة',                              type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'مجلس جهة بني ملال-خنيفرة',                       type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'مجلس جهة درعة-تافيلالت',                         type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'مجلس جهة الشرق',                                  type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'مجلس جهة كلميم-واد نون',                         type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'مجلس جهة العيون-الساقية الحمراء',                type: 'defendant',    category: 'جماعة ترابية' },
  { name: 'مجلس جهة الداخلة-واد الذهب',                    type: 'defendant',    category: 'جماعة ترابية' },

  // ── شركات التأمين ──
  { name: 'شركة أكسا للتأمين المغرب (AXA)',                 type: 'joined_party', category: 'تأمين' },
  { name: 'شركة الرويال المغربية للتأمين (RMA)',             type: 'joined_party', category: 'تأمين' },
  { name: 'شركة وفا للتأمين',                               type: 'joined_party', category: 'تأمين' },
  { name: 'شركة أتلانتا للتأمين',                           type: 'joined_party', category: 'تأمين' },
  { name: 'شركة سهام للتأمين',                              type: 'joined_party', category: 'تأمين' },
  { name: 'شركة أليانز المغرب',                             type: 'joined_party', category: 'تأمين' },
  { name: 'شركة الصناعة الوطنية للتأمين سعادة (CNIA Saada)', type: 'joined_party', category: 'تأمين' },
  { name: 'شركة سناد للتأمين',                              type: 'joined_party', category: 'تأمين' },
  { name: 'التعاضدية الفلاحية المغربية للتأمين (MAMDA)',     type: 'joined_party', category: 'تأمين' },
  { name: 'التعاضدية المركزية المغربية للتأمين (MCMA)',      type: 'joined_party', category: 'تأمين' },
  { name: 'شركة المغربية للحياة',                           type: 'joined_party', category: 'تأمين' },
  { name: 'شركة أتلانتا سعادة للتأمين على الحياة',          type: 'joined_party', category: 'تأمين' },
  { name: 'شركة سانلام المغرب للتأمين',                    type: 'joined_party', category: 'تأمين' },
  { name: 'تعاضدية الموظفين العامة (MGPAP)',                type: 'joined_party', category: 'تأمين' },
  { name: 'تعاضدية التعليم الوطني',                         type: 'joined_party', category: 'تأمين' },
  { name: 'التعاضدية العامة للتعاون العمالي (MUTAC)',        type: 'joined_party', category: 'تأمين' },
  { name: 'التعاضدية الوطنية للضمان الاجتماعي',             type: 'joined_party', category: 'تأمين' },
  { name: 'شركة اتحادية للتأمين والإعادة',                  type: 'joined_party', category: 'تأمين' },
  { name: 'شركة هولديكوم للتأمين (MTI Assurance)',          type: 'joined_party', category: 'تأمين' },
  { name: 'شركة كوفاس المغرب (Coface Maroc)',               type: 'joined_party', category: 'تأمين' },
  { name: 'شركة يوروب أسيستانس المغرب',                    type: 'joined_party', category: 'تأمين' },
  { name: 'شركة الضمان للتأمين',                            type: 'joined_party', category: 'تأمين' },
  { name: 'صندوق ضمان حوادث السيارات (FGAO)',               type: 'joined_party', category: 'تأمين' },
  { name: 'الصندوق المشترك للتعويض عن حوادث السير',         type: 'joined_party', category: 'تأمين' },

  // ── مؤسسات عمومية ──
  { name: 'المكتب الوطني للكهرباء والماء الصالح للشرب (ONEE)', type: 'defendant', category: 'مؤسسة عمومية' },
  { name: 'المكتب الوطني للسكك الحديدية (ONCF)',             type: 'defendant',    category: 'مؤسسة عمومية' },
  { name: 'المكتب الشريف للفوسفاط (OCP)',                    type: 'defendant',    category: 'مؤسسة عمومية' },
  { name: 'شركة الاتصالات المغربية (IAM / Maroc Telecom)',   type: 'defendant',    category: 'مؤسسة عمومية' },
  { name: 'الشركة الوطنية للطرق السيارة بالمغرب (ADM)',      type: 'defendant',    category: 'مؤسسة عمومية' },
  { name: 'المكتب الوطني للمطارات (ONDA)',                   type: 'defendant',    category: 'مؤسسة عمومية' },
  { name: 'الخطوط الجوية الملكية المغربية (RAM)',             type: 'defendant',    category: 'مؤسسة عمومية' },
  { name: 'البريد المغربي - بريد بنك',                       type: 'defendant',    category: 'مؤسسة عمومية' },
  { name: 'بنك المغرب',                                      type: 'defendant',    category: 'مؤسسة عمومية' },
  { name: 'الوكالة الوطنية للمحافظة العقارية والمسح العقاري', type: 'joined_party', category: 'مؤسسة عمومية' },
  { name: 'المديرية العامة للأمن الوطني (DGSN)',              type: 'defendant',    category: 'مؤسسة عمومية' },
  { name: 'القوات المسلحة الملكية',                          type: 'defendant',    category: 'مؤسسة عمومية' },
  { name: 'الدرك الملكي',                                    type: 'defendant',    category: 'مؤسسة عمومية' },
  { name: 'الوقاية المدنية',                                 type: 'defendant',    category: 'مؤسسة عمومية' },
  { name: 'إدارة السجون وإعادة الإدماج',                     type: 'defendant',    category: 'مؤسسة عمومية' },
  { name: 'وكالة التنمية الاجتماعية',                        type: 'defendant',    category: 'مؤسسة عمومية' },
  { name: 'الصندوق الوطني لمنظمات الاحتياط الاجتماعي (CNOPS)', type: 'joined_party', category: 'مؤسسة عمومية' },
];

const PRESET_CATEGORIES = ['الكل', 'قضاء', 'دولة', 'محافظة عقارية', 'جماعة ترابية', 'تأمين', 'مؤسسة عمومية'];

// ═══════════════════════════════════════════════════════
// مكون CaseParties
// ═══════════════════════════════════════════════════════
const CaseParties = ({ caseId, caseNumber, caseType, parties, onRefresh, clientName, clientRole, currentClientId, onClientPartyIdsChange }: Props) => {
  const { t } = useLanguage();
  const caseCode = extractCode(caseNumber);
  const criminal = isCriminalCase(caseType);
  const activePartyTypes = getActivePartyTypes(caseType);
  const { user } = useAuth();

  const [userClients, setUserClients] = useState<Client[]>([]);
  const [clientPartyIds, setClientPartyIds] = useState<Set<string>>(new Set());

  // حوار الإضافة/التعديل
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingParty, setEditingParty] = useState<Party | null>(null);
  const [saving, setSaving] = useState(false);
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState<string>('defendant');
  const [formPhone, setFormPhone] = useState('');
  const [formAddress, setFormAddress] = useState('');

  // البحث في القوائم المحددة مسبقا
  const [presetSearch, setPresetSearch] = useState('');
  const [presetCategory, setPresetCategory] = useState('الكل');
  const [showPresets, setShowPresets] = useState(false);

  // قائمة الأطراف المؤقتة (الإضافة المتعددة)
  type PendingParty = { name: string; type: string; phone: string; address: string };
  const [pendingParties, setPendingParties] = useState<PendingParty[]>([]);
  const [batchSavingPending, setBatchSavingPending] = useState(false);

  // حوار الموكل
  const [clientDialogOpen, setClientDialogOpen] = useState(false);
  const [clientDialogStage, setClientDialogStage] = useState<'search' | 'found' | 'create'>('search');
  const [selectedPartyForClient, setSelectedPartyForClient] = useState<Party | null>(null);
  const [matchedClient, setMatchedClient] = useState<Client | null>(null);
  const [clientFormName, setClientFormName] = useState('');
  const [clientFormPhone, setClientFormPhone] = useState('');
  const [clientFormCin, setClientFormCin] = useState('');
  const [clientFormAddress, setClientFormAddress] = useState('');
  const [savingClient, setSavingClient] = useState(false);
  const [showClientDropdown, setShowClientDropdown] = useState(false);
  const clientNameInputRef = useRef<HTMLDivElement>(null);

  // اقتراح موكل مطابق
  const [suggestedMatch, setSuggestedMatch] = useState<{ party: Party; client: Client } | null>(null);
  const [suggestionDismissed, setSuggestionDismissed] = useState(false);
  const [assigningSuggestion, setAssigningSuggestion] = useState(false);

  // ── تعديل بيانات الموكل مباشرة من تبويب الأطراف ──
  const [inlineClientEditOpen, setInlineClientEditOpen] = useState(false);
  const [inlineClientEditForm, setInlineClientEditForm] = useState({
    full_name: '', full_name_fr: '', phone: '', email: '', cin: '', address: '', notes: '',
  });
  const [inlineClientEditSaving, setInlineClientEditSaving] = useState(false);

  // ── إلغاء تعيين طرف كموكل ──
  const [unlinkClientConfirm, setUnlinkClientConfirm] = useState(false);
  const [partyToUnlink, setPartyToUnlink] = useState<Party | null>(null);

  // ── وضع التحديد المتعدد ──
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchSaving, setBatchSaving] = useState(false);

  // ── بحث داخل الأطراف المجلوبة ──
  const [partiesSearch, setPartiesSearch] = useState('');

  // ── جلب موكلي المستخدم ──
  const loadClients = useCallback(async () => {
    if (!user) return;
    try {
      const { data } = await apiGet<{ data: Client[] }>('/api/crud/clients');
      if (!data) return;
      setUserClients(data as Client[]);
    } catch { /* ignore */ }
  }, [user]);

  useEffect(() => { loadClients(); }, [loadClients]);

  useEffect(() => {
    const ids = new Set<string>();
    let firstMatch: { party: Party; client: Client } | null = null;

    parties.forEach(p => {
      // مطابقة مرنة: تقبل اختلاف ترتيب الكلمات وتختلف نسبة ≥ 75%
      const matched = userClients.find(c => tokenSimilarity(c.full_name, p.name) >= 0.75);
      if (matched) {
        ids.add(p.id);
        if (!firstMatch) firstMatch = { party: p, client: matched };
      }
    });

    setClientPartyIds(ids);
    onClientPartyIdsChange?.(ids, parties);

    // اقتراح: إذا وجد موكل مطابق ولم يعين بعد → اعرض تنبيها للمستخدم
    if (firstMatch && !currentClientId) {
      setSuggestedMatch(firstMatch);
      setSuggestionDismissed(false);
    } else {
      setSuggestedMatch(null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parties, userClients]);

  const isClient = (p: Party) => clientPartyIds.has(p.id);

  // ── فلترة القوائم المحددة مسبقا ──
  const filteredPresets = useMemo(() => {
    const q = presetSearch.trim();
    return PARTY_PRESETS.filter(p =>
      (presetCategory === 'الكل' || p.category === presetCategory) &&
      (!q || p.name.includes(q))
    ).slice(0, 20);
  }, [presetSearch, presetCategory]);

  // ── بحث ذكي في الموكلين: مطابقة بالكلمات بغض النظر عن الترتيب ──
  const SIMILARITY_THRESHOLD = 0.3; // 30% من الكلمات مشتركة كحد أدنى للظهور

  const clientSearchMatches = useMemo(() => {
    if (clientFormName.trim().length < 2) return [];
    const normQuery = normalize(clientFormName);
    const queryWords = normQuery.split(' ').filter(w => w.length >= 2);
    if (queryWords.length === 0) return [];

    const results = userClients
      .map(c => {
        const normName = normalize(c.full_name);
        // 1) احتواء كامل للنص
        if (normQuery && normName &&
            (normQuery.includes(normName) || normName.includes(normQuery))) {
          return { client: c, score: 1.0 };
        }
        // 2) بحث كلمة بكلمة مع دعم المطابقة الجزئية
        const nameWords = normName.split(' ').filter(w => w.length >= 2);
        let matched = 0;
        for (const qw of queryWords) {
          const hit = nameWords.some(nw =>
            nw === qw ||
            (nw.length >= 3 && qw.length >= 3 && (nw.includes(qw) || qw.includes(nw)))
          );
          if (hit) matched++;
        }
        const score = matched / queryWords.length;
        return { client: c, score };
      })
      .filter(({ score }) => score >= SIMILARITY_THRESHOLD)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map(({ client, score }) => ({ ...client, _score: score }));

    const firstClient = userClients[0];
    console.log('[clientSearchMatches]', {
      query: clientFormName,
      normQuery,
      queryWords,
      userClientsCount: userClients.length,
      matchCount: results.length,
      ...(firstClient ? {
        firstClient: firstClient.full_name,
        firstClientNorm: normalize(firstClient.full_name),
        // كودات Unicode للحروف الأولى لكشف أي اختلاف خفي
        queryCharCodes: [...clientFormName.slice(0, 6)].map(c => c.charCodeAt(0).toString(16)),
        clientCharCodes: [...firstClient.full_name.slice(0, 6)].map(c => c.charCodeAt(0).toString(16)),
      } : {}),
    });
    return results;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientFormName, userClients]);

  // ── إظهار dropdown تلقائيا دائما عند فتح الديالوج أو تحديث النتائج ──
  useEffect(() => {
    if (clientDialogOpen && clientDialogStage === 'create') {
      setShowClientDropdown(true);
    }
  }, [clientSearchMatches, clientDialogOpen, clientDialogStage]);

  // ── إغلاق dropdown عند النقر خارجه ──
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (clientNameInputRef.current && !clientNameInputRef.current.contains(e.target as Node)) {
        setShowClientDropdown(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // ── فتح حوار إضافة طرف ──
  const openAdd = () => {
    setEditingParty(null);
    setFormName('');
    setFormType(criminal ? 'accused' : 'defendant');
    setFormPhone('');
    setFormAddress('');
    setPresetSearch('');
    setPresetCategory('الكل');
    setShowPresets(false);
    setPendingParties([]);
    setDialogOpen(true);
  };

  const openEdit = (p: Party) => {
    setEditingParty(p);
    setFormName(p.name);
    setFormType(p.party_type);
    setFormPhone(p.phone || '');
    setFormAddress(p.address || '');
    setShowPresets(false);
    setDialogOpen(true);
  };

  const selectPreset = (preset: Preset) => {
    setFormName(preset.name);
    setFormType(preset.type);
    setShowPresets(false);
  };

  const handleSave = async () => {
    if (!formName.trim()) { toast.error('اسم الطرف مطلوب'); return; }
    setSaving(true);
    try {
      if (editingParty) {
        await apiPut(`/api/crud/case-opponents/${editingParty.id}`, {
          name: formName.trim(), party_type: formType,
          phone: formPhone.trim() || null, address: formAddress.trim() || null,
        });
        toast.success('تم تعديل بيانات الطرف');
        setDialogOpen(false);
        onRefresh();
      }
    } catch (err: unknown) { toast.error((err as any).message || 'خطأ في الحفظ'); }
    setSaving(false);
  };

  // ── إضافة الطرف إلى القائمة المؤقتة ──
  const addToPending = () => {
    if (!formName.trim()) { toast.error('اسم الطرف مطلوب'); return; }
    setPendingParties(prev => [...prev, {
      name: formName.trim(), type: formType,
      phone: formPhone.trim(), address: formAddress.trim(),
    }]);
    setFormName('');
    setFormPhone('');
    setFormAddress('');
    setFormType(criminal ? 'accused' : 'defendant');
    toast.success('أضيف الطرف إلى القائمة المؤقتة');
  };

  // ── حذف طرف من القائمة المؤقتة ──
  const removeFromPending = (idx: number) => {
    setPendingParties(prev => prev.filter((_, i) => i !== idx));
  };

  // ── حفظ جميع الأطراف المؤقتة ──
  const saveAllPending = async () => {
    if (pendingParties.length === 0) { toast.error('القائمة فارغة'); return; }
    setBatchSavingPending(true);
    try {
      await Promise.all(pendingParties.map((p, i) =>
        apiPost('/api/crud/case-opponents', {
          case_id: caseId, name: p.name, party_type: p.type,
          phone: p.phone || null, address: p.address || null,
          sort_order: parties.length + i,
        })
      ));
      toast.success(`تم إضافة ${pendingParties.length} طرف بنجاح`);
      setPendingParties([]);
      setDialogOpen(false);
      onRefresh();
    } catch (err: unknown) { toast.error((err as any).message || 'خطأ في الحفظ'); }
    setBatchSavingPending(false);
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`هل تريد حذف "${name}"؟`)) return;
    try { await apiDelete(`/api/crud/case-opponents/${id}`); } catch { toast.error('خطأ في الحذف'); return; }
    toast.success('تم حذف الطرف');
    onRefresh();
  };

  // ── تعيين كموكل ──
  const openClientDialog = (party: Party) => {
    const trimmedName = party.name.trim();
    setSelectedPartyForClient(party);
    setClientFormName(trimmedName);
    setClientFormPhone(party.phone || '');
    setClientFormCin('');
    setClientFormAddress(party.address || '');

    // دائما افتح في مرحلة 'create' — المطابقة تحدث تلقائيا عبر clientSearchMatches useMemo
    setMatchedClient(null);
    setClientDialogStage('create');
    setShowClientDropdown(true);
    setClientDialogOpen(true);
  };

  /**
   * تطبيع الاسم العربي:
   * 1. حذف التشكيل وتوحيد أشكال الحروف
   * 2. فصل الجسيمات المتصلة: بنمحمد→بن محمد، ابنعلي→ابن علي، بنشريف→بن شريف
   */
  function normalizeAr(s: string): string {
    let t = s
      .normalize('NFKC')
      // eslint-disable-next-line no-misleading-character-class
      .replace(/[\u064B-\u065F\u0640\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED]/gu, '')
      .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627')   // أإآ → ا
      .replace(/[\u0649\u0620\u06CC]/g, '\u064A')          // ى   → ي
      .replace(/\u0629/g, '\u0647')                         // ة   → ه
      .replace(/[\u0624\u0626]/g, '')                       // ؤئ  → حذف
      .replace(/\u0621/g, '')                               // ء   → حذف
      .trim()
      .toLowerCase();

    // فصل الجسيمات المتصلة بالكلمة التالية مباشرة
    // مثال: بنمحمد → بن محمد ، ابنشريف → ابن شريف
    const ATTACHED = ['بنت', 'بن', 'ابن', 'ابو', 'ابي', 'ام'];
    for (const p of ATTACHED) {
      // الجسيم متبوعا بحرف عربي (بدون مسافة)
      t = t.replace(new RegExp(`${p}(?=[\\u0600-\\u06FF])`, 'g'), `${p} `);
    }

    return t.replace(/\s+/g, ' ').trim();
  }

  /**
   * استخراج الكلمات الجوهرية من الاسم (بعد حذف الجسيمات والكلمات القصيرة)
   */
  function nameTokens(s: string): string[] {
    const STOP = new Set([
      'بن', 'بنت', 'ابن', 'ابو', 'ابي', 'ام',
      'و', 'من', 'في', 'على', 'عن', 'ال', 'ال',
    ]);
    return normalizeAr(s)
      .split(/\s+/)
      .filter(w => w.length > 1 && !STOP.has(w));
  }

  /**
   * مطابقة ذكية بين اسمين — مقاومة لـ:
   * - اختلاف الترتيب (محمد الغالي = الغالي محمد)
   * - الجسيمات المتصلة (بنمحمد = بن محمد)
   * - الاسم المختصر (علي بن محمد ⊂ علي بن محمد بن شريف)
   *
   * يعيد نسبة تشابه بين 0 و1.
   */
  function tokenSimilarity(a: string, b: string): number {
    const tokA = nameTokens(a);
    const tokB = nameTokens(b);
    if (tokA.length === 0 || tokB.length === 0) return 0;

    // الاسم الأقصر يجب أن تكون معظم كلماته موجودة في الأطول
    const shorter = tokA.length <= tokB.length ? tokA : tokB;
    const longer  = tokA.length <= tokB.length ? tokB : tokA;

    let matched = 0;
    const usedLonger = new Set<number>();

    for (const sw of shorter) {
      // بحث عن أفضل مطابقة في الأطول
      let bestScore = 0;
      let bestIdx   = -1;
      for (let i = 0; i < longer.length; i++) {
        if (usedLonger.has(i)) continue;
        const lw = longer[i];
        let score = 0;
        if (sw === lw) {
          score = 1.0;                                         // مطابقة تامة
        } else if (sw.length >= 3 && lw.length >= 3 &&
                   (lw.includes(sw) || sw.includes(lw))) {
          // احتواء جزئي: الكلمة الأقصر داخل الأطول (مثل: شريف ⊂ الشريف)
          score = Math.min(sw.length, lw.length) / Math.max(sw.length, lw.length);
          score *= 0.85;
        }
        if (score > bestScore) { bestScore = score; bestIdx = i; }
      }
      if (bestIdx >= 0 && bestScore >= 0.7) {
        matched += bestScore;
        usedLonger.add(bestIdx);
      }
    }

    return matched / shorter.length;
  }

  // normalize مبسطة للتوافق مع الاستدعاءات الأخرى
  function normalize(s: string): string { return normalizeAr(s); }

  /**
   * يبني عنوان الملف من اسم الموكل الرئيسي.
   * "ومن معه/ها" تضاف فقط إذا كان عدد موكلي الطرف أكثر من واحد.
   */
  function buildClientTitle(primaryClientName: string, totalClientCount: number): string {
    if (!primaryClientName.trim()) return '';
    if (totalClientCount <= 1) return primaryClientName.trim();
    return `${primaryClientName.trim()} ${arabicAndThoseWith(primaryClientName.trim())}`;
  }

  function buildOpposingLabel(allParties: Party[], clientIds: Set<string>): string {
    // الصفة القانونية للموكل المعين
    const clientParty = allParties.find(p => clientIds.has(p.id));
    const clientType = clientParty?.party_type;
    // الصفة المقابلة: إذا كان الموكل مدعى عليه → الخصم مدعي، والعكس
    const opposingType: Party['party_type'] = clientType === 'plaintiff' ? 'defendant' : 'plaintiff';
    const opponents = allParties.filter(p => p.party_type === opposingType && p.name.trim());
    if (opponents.length === 0) return '';
    if (opponents.length === 1) return opponents[0].name.trim();
    const firstName = opponents[0].name.trim().split(' ').slice(0, 2).join(' ');
    return firstName + ' ' + arabicAndThoseWith(firstName);
  }

  // ── تعيين الموكل المقترح من قاعدة البيانات عند موافقة المستخدم ──
  const handleAssignSuggestedClient = async () => {
    if (!suggestedMatch) return;
    setAssigningSuggestion(true);
    try {
      const { client, party } = suggestedMatch;
      const newIds = new Set([...clientPartyIds, party.id]);
      const opposingLabel = buildOpposingLabel(parties, newIds);
      const caseTitle = buildClientTitle(client.full_name, newIds.size);
      await apiPut(`/api/crud/cases/${caseId}`, {
        client_id: client.id,
        ...(opposingLabel ? { opposing_party: opposingLabel } : {}),
        ...(caseTitle ? { title: caseTitle } : {}),
      });
      toast.success(`تم تعيين "${client.full_name}" كموكل للملف`);
      setSuggestedMatch(null);
      setSuggestionDismissed(true);
      await loadClients();
      onRefresh();
    } catch (err: unknown) {
      toast.error(err.message || 'خطأ في تعيين الموكل');
    }
    setAssigningSuggestion(false);
  };

  // ── فتح نافذة تعديل بيانات الموكل من تبويب الأطراف ──
  const openInlineClientEdit = async () => {
    if (!currentClientId) return;
    try {
      const res = await apiGet<{ data: any }>(`/api/crud/clients/${currentClientId}`);
      const c = res.data || {};
      setInlineClientEditForm({
        full_name:    c.full_name    || '',
        full_name_fr: c.full_name_fr || '',
        phone:        c.phone        || '',
        email:        c.email        || '',
        cin:          c.cin          || '',
        address:      c.address      || '',
        notes:        c.notes        || '',
      });
      setInlineClientEditOpen(true);
    } catch { toast.error('خطأ في جلب بيانات الموكل'); }
  };

  const saveInlineClientEdit = async () => {
    if (!inlineClientEditForm.full_name.trim()) { toast.error('الاسم مطلوب'); return; }
    setInlineClientEditSaving(true);
    try {
      await apiPut(`/api/crud/clients/${currentClientId}`, inlineClientEditForm);
      toast.success('تم تحديث بيانات الموكل');
      setInlineClientEditOpen(false);
      await loadClients();
      onRefresh();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'خطأ في التحديث');
    } finally {
      setInlineClientEditSaving(false);
    }
  };

  // ── إلغاء تعيين طرف كموكل (client_id → null) ──
  const confirmUnlinkClient = (p: Party) => {
    setPartyToUnlink(p);
    setUnlinkClientConfirm(true);
  };

  const doUnlinkClient = async () => {
    try {
      await apiPut(`/api/crud/cases/${caseId}`, { client_id: null });
      toast.success(`تم إلغاء تعيين "${partyToUnlink?.name}" كموكل للملف`);
      setUnlinkClientConfirm(false);
      setPartyToUnlink(null);
      await loadClients();
      onRefresh();
    } catch { toast.error('خطأ في إلغاء الموكل'); }
  };

  const toggleSelection = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === parties.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(parties.map(p => p.id)));
    }
  };

  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  };

  const batchAssignRole = async (role: 'client' | 'opponent' | 'joined_party_by_lawyer') => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBatchSaving(true);
    try {
      if (role === 'client') {
        // نظام الربط الذكي: إنشاء سجلات الموكلين تلقائيا مع منع التكرار
        const result = await apiPut<{
          success: boolean;
          assigned: number;
          skipped: number;
          created_clients: number;
          linked_clients: number;
          skipped_names: string[];
        }>('/api/crud/case-opponents/batch-link-clients', { ids, case_id: caseId });

        const parts: string[] = [];
        if (result.assigned > 0) parts.push(`${result.assigned} موكل`);
        if (result.created_clients > 0) parts.push(`${result.created_clients} سجل جديد في قاعدة الموكلين`);
        if (result.linked_clients > 0) parts.push(`${result.linked_clients} مرتبط بسجل موجود`);

        if (result.assigned === 0 && result.skipped > 0) {
          toast.warning(`جميع الأطراف المحددة (${result.skipped}) موجودون مسبقا كموكلين في هذا الملف`);
        } else if (parts.length > 0) {
          toast.success(
            `✓ تم تعيين ${parts.join(' | ')}` +
            (result.skipped > 0 ? ` · تجاهل ${result.skipped} مكرر` : '')
          );
        }
      } else {
        // للخصوم والمدخلين: مسار مباشر
        const labels: Record<string, string> = {
          opponent: 'خصوم',
          joined_party_by_lawyer: 'مدخلين في الدعوى',
        };
        await apiPut('/api/crud/case-opponents/batch-role', { ids, lawyer_role: role });
        toast.success(`تم تعيين ${ids.length} طرف كـ${labels[role]}`);
      }
      exitSelectionMode();
      onRefresh();
    } catch (err: any) {
      toast.error(err?.message || 'خطأ في تعيين الأدوار');
    }
    setBatchSaving(false);
  };

  const batchClearRole = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBatchSaving(true);
    try {
      await apiPut('/api/crud/case-opponents/batch-role', { ids, lawyer_role: null });
      toast.success(`تم إزالة التصنيف عن ${ids.length} طرف`);
      exitSelectionMode();
      onRefresh();
    } catch (err: any) {
      toast.error(err?.message || 'خطأ في إزالة التصنيف');
    }
    setBatchSaving(false);
  };

  const handleLinkExistingClient = async () => {
    if (!matchedClient || !selectedPartyForClient) return;
    setSavingClient(true);
    try {
      const newIds = new Set([...clientPartyIds, selectedPartyForClient.id]);
      const opposingLabel = buildOpposingLabel(parties, newIds);
      const caseTitle = buildClientTitle(matchedClient.full_name, newIds.size);
      await apiPut(`/api/crud/cases/${caseId}`, {
        client_id: matchedClient.id,
        ...(opposingLabel ? { opposing_party: opposingLabel } : {}),
        ...(caseTitle ? { title: caseTitle } : {}),
      });
      // تحديث هاتف/عنوان الطرف (غير حرج — قد يكون ID قديما بعد مزامنة محاكم)
      if (!selectedPartyForClient.phone && matchedClient.phone || !selectedPartyForClient.address && matchedClient.address) {
        apiPut(`/api/crud/case-opponents/${selectedPartyForClient.id}`, {
          phone: selectedPartyForClient.phone || matchedClient.phone || null,
          address: selectedPartyForClient.address || matchedClient.address || null,
        }).catch(() => { /* ID منتهي الصلاحية — لا بأس */ });
      }
      toast.success(`تم ربط "${matchedClient.full_name}" بالملف كموكل`);
      setClientDialogOpen(false);
      await loadClients(); onRefresh();
    } catch (err: unknown) { toast.error(err.message || 'خطأ في الربط'); }
    setSavingClient(false);
  };

  // ── اختيار موكل من نتائج البحث → حفظ فوري بدون شاشة تأكيد ──
  const selectClientFromDropdown = async (client: Client) => {
    if (!selectedPartyForClient) return;
    setShowClientDropdown(false);
    setSavingClient(true);
    try {
      const newIds = new Set([...clientPartyIds, selectedPartyForClient.id]);
      const opposingLabel = buildOpposingLabel(parties, newIds);
      const caseTitle = buildClientTitle(client.full_name, newIds.size);
      await apiPut(`/api/crud/cases/${caseId}`, {
        client_id: client.id,
        ...(opposingLabel ? { opposing_party: opposingLabel } : {}),
        ...(caseTitle ? { title: caseTitle } : {}),
      });
      // تحديث هاتف/عنوان الطرف (غير حرج — قد يكون ID قديما بعد مزامنة محاكم)
      if ((!selectedPartyForClient.phone && client.phone) || (!selectedPartyForClient.address && client.address)) {
        apiPut(`/api/crud/case-opponents/${selectedPartyForClient.id}`, {
          phone: selectedPartyForClient.phone || client.phone || null,
          address: selectedPartyForClient.address || client.address || null,
        }).catch(() => { /* ID منتهي الصلاحية — لا بأس */ });
      }
      toast.success(`✓ تم تعيين "${client.full_name}" كموكل للملف`);
      setClientDialogOpen(false);
      await loadClients();
      onRefresh();
    } catch (err: unknown) {
      toast.error(err.message || 'خطأ في تعيين الموكل');
    }
    setSavingClient(false);
  };

  const handleSaveAsClient = async () => {
    if (!clientFormName.trim()) { toast.error('اسم الموكل مطلوب'); return; }
    if (!selectedPartyForClient) return;

    // ── حماية من التكرار: إذا وجد موكل بنفس الاسم أو قريب منه → امنع الحفظ ──
    const normInput = normalize(clientFormName);
    const exactOrStrong = userClients.find(c => {
      const n = normalize(c.full_name);
      return n === normInput || n.includes(normInput) || normInput.includes(n);
    });
    if (exactOrStrong) {
      toast.error(`الموكل "${exactOrStrong.full_name}" موجود مسبقا — اختره من القائمة أعلاه`, { duration: 4000 });
      setShowClientDropdown(true);
      return;
    }

    setSavingClient(true);
    try {
      const { data: newClient } = await apiPost<{ data: { id: string } }>('/api/crud/clients', {
        full_name: clientFormName.trim(),
        phone: clientFormPhone.trim() || null,
        cin: clientFormCin.trim() || null,
        address: clientFormAddress.trim() || null,
      });
      const newIds = new Set([...clientPartyIds, selectedPartyForClient.id]);
      const opposingLabel = buildOpposingLabel(parties, newIds);
      const caseTitle = buildClientTitle(clientFormName.trim(), newIds.size);
      await apiPut(`/api/crud/cases/${caseId}`, {
        client_id: newClient.id,
        ...(opposingLabel ? { opposing_party: opposingLabel } : {}),
        ...(caseTitle ? { title: caseTitle } : {}),
      });
      // تحديث هاتف/عنوان الطرف (غير حرج — قد يكون ID قديما بعد مزامنة محاكم)
      if (!selectedPartyForClient.phone && clientFormPhone.trim() || !selectedPartyForClient.address && clientFormAddress.trim()) {
        apiPut(`/api/crud/case-opponents/${selectedPartyForClient.id}`, {
          phone: clientFormPhone.trim() || selectedPartyForClient.phone || null,
          address: clientFormAddress.trim() || selectedPartyForClient.address || null,
        }).catch(() => { /* ID منتهي الصلاحية — لا بأس */ });
      }
      toast.success(`تم حفظ "${clientFormName.trim()}" كموكل بنجاح`);
      setClientDialogOpen(false);
      await loadClients(); onRefresh();
    } catch (err: unknown) { toast.error(err.message || 'خطأ في حفظ الموكل'); }
    setSavingClient(false);
  };

  const searchQuery = partiesSearch.trim();
  const filteredParties = searchQuery
    ? parties.filter(p => p.name.includes(searchQuery))
    : parties;

  const grouped = PARTY_TYPES.reduce((acc, type) => {
    const group = filteredParties.filter(p => p.party_type === type.value);
    if (group.length > 0) acc.push({ type, members: group });
    return acc;
  }, [] as { type: typeof PARTY_TYPES[0]; members: Party[] }[]);

  const assignedClients = parties.filter(p => isClient(p));

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-row items-center justify-between">
            <CardTitle className="text-base flex items-center gap-2">
              <Scale className="h-4 w-4" />
              أطراف القضية
              <Badge variant="outline" className="text-xs font-normal">{parties.length} طرف</Badge>
            </CardTitle>
            <div className="flex items-center gap-2">
              {parties.length >= 2 && !selectionMode && (
                <Button size="sm" variant="outline" onClick={() => setSelectionMode(true)} className="gap-1 text-xs">
                  <CheckCheck className="h-3.5 w-3.5" /> تحديد
                </Button>
              )}
              {selectionMode && (
                <Button size="sm" variant="ghost" onClick={exitSelectionMode} className="gap-1 text-xs text-muted-foreground">
                  <X className="h-3.5 w-3.5" /> إلغاء التحديد
                </Button>
              )}
              <Button size="sm" onClick={openAdd} className="gap-1">
                <Plus className="h-4 w-4" /> إضافة طرف
              </Button>
            </div>
          </div>
          {parties.length >= 5 && (
            <div className="relative mt-2">
              <Search className="absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                className="ps-9 h-9 text-sm"
                placeholder={t(`ابحث في ${parties.length} طرف...`, `Rechercher parmi ${parties.length} parties...`)}
                value={partiesSearch}
                onChange={e => setPartiesSearch(e.target.value)}
              />
              {partiesSearch && (
                <button
                  onClick={() => setPartiesSearch('')}
                  className="absolute end-2.5 top-2 text-muted-foreground hover:text-foreground text-lg leading-none"
                  title="مسح البحث"
                >×</button>
              )}
            </div>
          )}
        </CardHeader>
        <CardContent>
          {/* ── بانر اقتراح الموكل ── */}
          {suggestedMatch && !suggestionDismissed && !currentClientId && (
            <div className="mb-4 p-3 rounded-lg border-2 border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                    <UserCheck className="h-4 w-4 shrink-0" />
                    تم العثور على موكل مطابق في قاعدة بياناتك
                  </p>
                  <p className="mt-1 text-sm text-amber-700 dark:text-amber-400 font-medium">
                    {suggestedMatch.client.full_name}
                  </p>
                  {suggestedMatch.client.phone && (
                    <p className="text-xs text-amber-600 dark:text-amber-500 font-mono mt-0.5" dir="ltr">
                      {suggestedMatch.client.phone}
                    </p>
                  )}
                  <p className="text-xs text-amber-600 dark:text-amber-500 mt-1">
                    طرف في الملف: <span className="font-medium">{suggestedMatch.party.name}</span>
                  </p>
                </div>
                <button
                  onClick={() => { setSuggestionDismissed(true); }}
                  className="text-amber-400 hover:text-amber-700 text-lg leading-none shrink-0 mt-0.5"
                  title="تجاهل"
                >×</button>
              </div>
              <div className="flex gap-2 mt-3">
                <Button
                  size="sm"
                  className="gap-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs h-8"
                  disabled={assigningSuggestion}
                  onClick={handleAssignSuggestedClient}
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  {assigningSuggestion ? 'جاري التعيين...' : 'تعيين كموكل للملف'}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-xs h-8 text-amber-700"
                  onClick={() => setSuggestionDismissed(true)}
                >
                  تجاهل
                </Button>
              </div>
            </div>
          )}

          {parties.length === 0 ? (
            <div className="text-center py-8 space-y-2">
              <Scale className="h-8 w-8 text-muted-foreground/30 mx-auto" />
              <p className="text-sm text-muted-foreground">لم يتم استيراد أطراف القضية بعد</p>
              <p className="text-xs text-muted-foreground">ستظهر الأطراف تلقائيا عند المزامنة مع بوابة محاكم، أو يمكنك إضافتها يدويا</p>
            </div>
          ) : grouped.length === 0 && searchQuery ? (
            <div className="text-center py-8 space-y-2">
              <Search className="h-8 w-8 text-muted-foreground/30 mx-auto" />
              <p className="text-sm text-muted-foreground">لا توجد نتائج لـ "{searchQuery}"</p>
              <button onClick={() => setPartiesSearch('')} className="text-xs text-primary hover:underline">مسح البحث</button>
            </div>
          ) : (
            <div className="space-y-4">
              {searchQuery && (
                <p className="text-xs text-muted-foreground">
                  {filteredParties.length} نتيجة من أصل {parties.length} طرف
                </p>
              )}
              {grouped.map(({ type, members }) => (
                <div key={type.value}>
                  <p className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1">
                    <span>{type.icon}</span> {getPartyTypeLabel(type.value, caseCode)} ({members.length})
                  </p>
                  <div className="space-y-2">
                    {members.map(p => {
                      const isPartyClient = isClient(p);
                      const isSelected = selectedIds.has(p.id);
                      const highlightName = (name: string) => {
                        if (!searchQuery) return <span>{name}</span>;
                        const idx = name.indexOf(searchQuery);
                        if (idx === -1) return <span>{name}</span>;
                        return (
                          <span>
                            {name.slice(0, idx)}
                            <mark className="bg-yellow-200 dark:bg-yellow-700 rounded px-0.5">{name.slice(idx, idx + searchQuery.length)}</mark>
                            {name.slice(idx + searchQuery.length)}
                          </span>
                        );
                      };
                      const lawyerRoleBadge = p.lawyer_role ? (
                        <Badge variant="outline" className={cn("text-[10px] px-1.5 py-0 border", {
                          'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-700': p.lawyer_role === 'client',
                          'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-900/30 dark:text-rose-300 dark:border-rose-700': p.lawyer_role === 'opponent',
                          'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-900/30 dark:text-sky-300 dark:border-sky-700': p.lawyer_role === 'joined_party_by_lawyer',
                        })}>
                          {p.lawyer_role === 'client' ? 'موكلي' : p.lawyer_role === 'opponent' ? 'خصم' : 'مدخل'}
                        </Badge>
                      ) : null;
                      const selectionCheckbox = selectionMode ? (
                        <div
                          className={cn(
                            "flex items-center justify-center h-5 w-5 rounded border-2 shrink-0 cursor-pointer transition-colors mt-0.5",
                            isSelected
                              ? "bg-primary border-primary text-primary-foreground"
                              : "border-muted-foreground/40 hover:border-primary"
                          )}
                          onClick={(e) => { e.stopPropagation(); toggleSelection(p.id); }}
                        >
                          {isSelected && <CheckCheck className="h-3 w-3" />}
                        </div>
                      ) : null;
                      return isPartyClient ? (
                        <div
                          key={p.id}
                          className={cn(
                            "rounded-lg border-2 overflow-hidden transition-colors",
                            selectionMode && isSelected
                              ? "border-primary bg-primary/5"
                              : "border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-950/40"
                          )}
                          onClick={selectionMode ? () => toggleSelection(p.id) : undefined}
                          style={selectionMode ? { cursor: 'pointer' } : undefined}
                        >
                          <div className="flex items-center justify-between px-3 py-1.5 bg-amber-100 dark:bg-amber-900/50 border-b border-amber-300 dark:border-amber-700">
                            <div className="flex items-center gap-1.5">
                              {selectionCheckbox}
                              <ShieldCheck className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                              <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300 uppercase tracking-wide">موكلي في هذا الملف</span>
                            </div>
                            {!selectionMode && (
                              <div className="flex items-center gap-0.5">
                                <Button
                                  variant="ghost" size="sm"
                                  className="h-6 px-1.5 text-[10px] gap-1 text-amber-700 hover:text-amber-900 hover:bg-amber-200 dark:text-amber-300 dark:hover:bg-amber-800"
                                  title="تعديل بيانات الموكل"
                                  onClick={openInlineClientEdit}
                                >
                                  <Pencil className="h-3 w-3" />
                                  <span>تعديل</span>
                                </Button>
                                <Button
                                  variant="ghost" size="sm"
                                  className="h-6 px-1.5 text-[10px] gap-1 text-red-500 hover:text-red-700 hover:bg-red-100 dark:hover:bg-red-900/30"
                                  title="إلغاء تعيينه كموكل"
                                  onClick={() => confirmUnlinkClient(p)}
                                >
                                  <UserX className="h-3 w-3" />
                                  <span>إلغاء</span>
                                </Button>
                              </div>
                            )}
                          </div>
                          <div className="flex items-start justify-between p-3 gap-2">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <Star className="h-4 w-4 text-amber-500 fill-amber-400 shrink-0" />
                                <p className="font-semibold text-sm text-amber-900 dark:text-amber-100">{highlightName(p.name)}</p>
                                <Badge variant="outline" className={cn("text-[10px] px-1.5 py-0", type.color)}>
                                  {p.role_label || getPartyTypeLabel(type.value, caseCode)}
                                </Badge>
                                {lawyerRoleBadge}
                              </div>
                              {(p.phone || p.address) && (
                                <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-amber-700 dark:text-amber-400">
                                  {p.phone && <span className="flex items-center gap-1"><Phone className="h-3 w-3" /><span dir="ltr">{p.phone}</span></span>}
                                  {p.address && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" /> {p.address}</span>}
                                </div>
                              )}
                            </div>
                            {!selectionMode && (
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-amber-600 hover:text-amber-800 hover:bg-amber-100 dark:hover:bg-amber-800" title="تعديل سجل الطرف" onClick={() => openEdit(p)}>
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div
                          key={p.id}
                          className={cn(
                            "flex items-start justify-between p-3 rounded-lg border gap-2 transition-colors",
                            selectionMode && isSelected
                              ? "border-primary bg-primary/5"
                              : "hover:bg-muted/30"
                          )}
                          onClick={selectionMode ? () => toggleSelection(p.id) : undefined}
                          style={selectionMode ? { cursor: 'pointer' } : undefined}
                        >
                          {selectionCheckbox}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-medium text-sm">{highlightName(p.name)}</p>
                              <Badge variant="outline" className={cn("text-[10px] px-1.5 py-0", type.color)}>{p.role_label || getPartyTypeLabel(type.value, caseCode)}</Badge>
                              {lawyerRoleBadge}
                            </div>
                            {(p.phone || p.address) && (
                              <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
                                {p.phone && <span className="flex items-center gap-1"><Phone className="h-3 w-3" /><span dir="ltr">{p.phone}</span></span>}
                                {p.address && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" /> {p.address}</span>}
                              </div>
                            )}
                          </div>
                          {!selectionMode && (
                            <div className="flex items-center gap-1 shrink-0">
                              <Button variant="ghost" size="sm"
                                className="h-7 px-2 text-[10px] gap-1 text-amber-600 hover:text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-900/20"
                                onClick={() => openClientDialog(p)} title="تعيين كموكل">
                                <UserCheck className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">موكل</span>
                              </Button>
                              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(p)}>
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => handleDelete(p.id, p.name)}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
          {selectionMode && selectedIds.size > 0 && (
            <div className="mt-4 p-3 rounded-lg border-2 border-primary/30 bg-primary/5 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-primary" />
                  تم تحديد {selectedIds.size} طرف
                </p>
                <div className="flex items-center gap-1">
                  <Button
                    size="sm" variant="ghost"
                    className="h-7 text-xs gap-1"
                    onClick={toggleSelectAll}
                  >
                    {selectedIds.size === parties.length ? 'إلغاء تحديد الكل' : 'تحديد الكل'}
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-8"
                  disabled={batchSaving}
                  onClick={() => batchAssignRole('client')}
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  {batchSaving ? 'جاري الحفظ...' : 'تعيين كموكلين'}
                </Button>
                <Button
                  size="sm"
                  className="gap-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs h-8"
                  disabled={batchSaving}
                  onClick={() => batchAssignRole('opponent')}
                >
                  <Swords className="h-3.5 w-3.5" />
                  {batchSaving ? 'جاري الحفظ...' : 'تعيين كخصوم'}
                </Button>
                <Button
                  size="sm"
                  className="gap-1.5 bg-sky-600 hover:bg-sky-700 text-white text-xs h-8"
                  disabled={batchSaving}
                  onClick={() => batchAssignRole('joined_party_by_lawyer')}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {batchSaving ? 'جاري الحفظ...' : 'تعيين كمدخلين في الدعوى'}
                </Button>
                {parties.some(p => selectedIds.has(p.id) && p.lawyer_role) && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5 text-xs h-8 text-muted-foreground"
                    disabled={batchSaving}
                    onClick={batchClearRole}
                  >
                    <X className="h-3.5 w-3.5" />
                    إزالة التصنيف
                  </Button>
                )}
              </div>
            </div>
          )}

          {selectionMode && selectedIds.size === 0 && (
            <p className="mt-3 text-xs text-muted-foreground text-center">
              اضغط على الأطراف لتحديدهم، ثم اختر الإجراء المطلوب
            </p>
          )}
        </CardContent>
      </Card>

      {/* ══ حوار إضافة / تعديل طرف ══ */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingParty ? 'تعديل بيانات الطرف' : 'إضافة طرف جديد'}</DialogTitle>
          </DialogHeader>

          {/* ── اختيار من القائمة المحددة (إضافة جديدة فقط) ── */}
          {!editingParty && (
            <div className="border rounded-lg overflow-hidden">
              <button
                className="w-full flex items-center justify-between p-3 bg-muted/40 hover:bg-muted/60 text-sm font-medium transition-colors"
                onClick={() => setShowPresets(v => !v)}
              >
                <span className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-primary" />
                  اختيار من قائمة الأطراف الشائعة
                </span>
                {showPresets ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>

              {showPresets && (
                <div className="p-3 space-y-2 border-t">
                  {/* بحث */}
                  <div className="relative">
                    <Search className="absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      className="ps-8 h-8 text-sm"
                      placeholder={t("ابحث عن طرف... (مثال: تأمين، محافظ، دولة)", "Rechercher une partie... (ex. : assurance, conservateur, État)")}
                      value={presetSearch}
                      onChange={e => setPresetSearch(e.target.value)}
                    />
                  </div>

                  {/* تصنيفات */}
                  <div className="flex gap-1 flex-wrap">
                    {PRESET_CATEGORIES.map(cat => (
                      <button
                        key={cat}
                        onClick={() => setPresetCategory(cat)}
                        className={cn(
                          "px-2 py-0.5 rounded text-[11px] border transition-colors",
                          cat === presetCategory
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background hover:bg-muted border-border"
                        )}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  {/* نتائج */}
                  <div className="max-h-48 overflow-y-auto space-y-1">
                    {filteredPresets.length === 0 ? (
                      <p className="text-xs text-muted-foreground text-center py-3">لا توجد نتائج — يمكنك الإدخال يدويا أدناه</p>
                    ) : (
                      filteredPresets.map((preset, i) => (
                        <button
                          key={i}
                          onClick={() => selectPreset(preset)}
                          className="w-full text-right px-3 py-2 rounded-md text-sm hover:bg-primary/10 hover:text-primary border border-transparent hover:border-primary/20 transition-colors flex items-start justify-between gap-2"
                        >
                          <span className="font-medium leading-tight">{preset.name}</span>
                          <span className={cn(
                            "text-[10px] px-1.5 py-0.5 rounded border shrink-0 mt-0.5",
                            getPartyType(preset.type).color
                          )}>
                            {getPartyTypeLabel(preset.type, caseCode)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── القائمة المؤقتة (الأطراف المنتظرة للحفظ) ── */}
          {!editingParty && pendingParties.length > 0 && (
            <div className="border rounded-lg p-3 space-y-2 bg-muted/20">
              <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" />
                قائمة الأطراف المؤقتة ({pendingParties.length})
              </p>
              <div className="space-y-1.5">
                {pendingParties.map((p, i) => {
                  const pt = getPartyType(p.type);
                  return (
                    <div key={i} className="flex items-center justify-between gap-2 bg-background rounded-md border px-2 py-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <Badge variant="outline" className={cn('text-[10px] px-1.5 shrink-0', pt.color)}>{pt.label}</Badge>
                        <span className="text-sm truncate">{p.name}</span>
                      </div>
                      <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0 text-destructive hover:text-destructive" onClick={() => removeFromPending(i)}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── نموذج الإدخال ── */}
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>صفة الطرف *</Label>
              <Select value={formType} onValueChange={setFormType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {activePartyTypes.map(t => (
                    <SelectItem key={t.value} value={t.value}>{t.icon} {getPartyTypeLabel(t.value, caseCode)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {formType === 'joined_party' && (
                <p className="text-[11px] text-muted-foreground bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800 rounded px-2 py-1">
                  ⚖️ المدخل في الدعوى: طرف تتم مطالبته بالانضمام للدعوى جبرا (شركات التأمين، الوكيل القضائي، المحافظون العقاريون...)
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label>الاسم الكامل *</Label>
              <Input value={formName} onChange={e => setFormName(e.target.value)} placeholder={t("أدخل اسم الطرف أو الجهة...", "Nom de la partie ou de l'organisme...")} autoFocus />
            </div>
            <div className="space-y-2">
              <Label>رقم الهاتف</Label>
              <Input value={formPhone} onChange={e => setFormPhone(e.target.value)} placeholder="0600000000" dir="ltr" />
            </div>
            <div className="space-y-2">
              <Label>العنوان</Label>
              <Input value={formAddress} onChange={e => setFormAddress(e.target.value)} placeholder={t("العنوان...", "Adresse...")} />
            </div>
          </div>

          {editingParty ? (
            <DialogFooter>
              <Button variant="outline" onClick={() => setDialogOpen(false)}>إلغاء</Button>
              <Button onClick={handleSave} disabled={saving || !formName.trim()}>
                {saving ? 'جاري الحفظ...' : 'تعديل'}
              </Button>
            </DialogFooter>
          ) : (
            <DialogFooter className="flex-col sm:flex-row gap-2">
              <Button variant="outline" className="sm:ml-auto" onClick={() => { setPendingParties([]); setDialogOpen(false); }}>إلغاء</Button>
              <Button
                variant="outline"
                onClick={addToPending}
                disabled={!formName.trim()}
                className="gap-1.5"
              >
                <Plus className="h-4 w-4" />
                إضافة إلى القائمة
              </Button>
              <Button
                onClick={saveAllPending}
                disabled={batchSavingPending || pendingParties.length === 0}
                className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
              >
                <CheckCheck className="h-4 w-4" />
                {batchSavingPending ? 'جاري الحفظ...' : pendingParties.length > 0 ? `حفظ الجميع (${pendingParties.length})` : 'حفظ الجميع'}
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      {/* ══ حوار تعيين الموكل ══ */}
      <Dialog open={clientDialogOpen} onOpenChange={setClientDialogOpen}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-yellow-500" />
              {clientDialogStage === 'found' ? 'موكل موجود في القائمة' : 'تعيين كموكل وحفظه'}
            </DialogTitle>
          </DialogHeader>

          {selectedPartyForClient && (
            <div className="mb-2 p-2 rounded bg-muted/40 text-xs text-muted-foreground">
              <span className="font-medium">{selectedPartyForClient.name}</span>
              {' — '}{getPartyTypeLabel(selectedPartyForClient.party_type, caseCode)}
              {' ← ضد: '}
              <span className="font-medium text-foreground">
                {buildOpposingLabel(parties, new Set([...clientPartyIds, selectedPartyForClient.id])) || '(غير محدد)'}
              </span>
            </div>
          )}

          {clientDialogStage === 'found' && matchedClient && (
            <div className="space-y-4">
              <div className="p-4 rounded-lg border-2 border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-900/20 space-y-2">
                <div className="flex items-center gap-2">
                  <Search className="h-4 w-4 text-green-600" />
                  <p className="text-sm font-semibold text-green-800 dark:text-green-300">تم العثور على موكل بنفس الاسم</p>
                </div>
                <div className="space-y-1 text-sm">
                  <p className="font-medium">{matchedClient.full_name}</p>
                  {matchedClient.phone && <p className="text-muted-foreground flex items-center gap-1"><Phone className="h-3 w-3" /> {matchedClient.phone}</p>}
                  {matchedClient.cin && <p className="text-muted-foreground">ب.و: {matchedClient.cin}</p>}
                  {matchedClient.address && <p className="text-muted-foreground flex items-center gap-1"><MapPin className="h-3 w-3" /> {matchedClient.address}</p>}
                </div>
              </div>
              <p className="text-sm text-center text-muted-foreground">هل هذا هو الموكل؟</p>
              <div className="flex flex-col gap-2">
                <Button className="w-full gap-1.5 bg-green-600 hover:bg-green-700" onClick={handleLinkExistingClient} disabled={savingClient}>
                  <UserCheck className="h-4 w-4" />
                  {savingClient ? 'جاري الربط...' : 'نعم، ربط هذا الموكل بالملف'}
                </Button>
                <Button variant="outline" className="w-full gap-1.5" onClick={() => setClientDialogStage('create')} disabled={savingClient}>
                  <UserPlus className="h-4 w-4" /> لا، إنشاء سجل موكل جديد
                </Button>
                <Button variant="ghost" className="w-full text-muted-foreground" onClick={() => setClientDialogOpen(false)} disabled={savingClient}>إلغاء</Button>
              </div>
            </div>
          )}

          {clientDialogStage === 'create' && (
            <div className="space-y-3">
              {matchedClient && (
                <div className="p-2 rounded bg-yellow-50 border border-yellow-200 text-xs text-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-300">
                  ⚠️ سيتم إنشاء سجل موكل جديد منفصل عن الموكل الموجود بنفس الاسم
                </div>
              )}
              <div className="space-y-1.5">
                <Label>الاسم الكامل *</Label>
                <div ref={clientNameInputRef}>
                  <Input
                    value={clientFormName}
                    autoFocus
                    placeholder={t("اسم الموكل... (سيظهر اقتراح إن وجد)", "Nom du client... (une suggestion s'affichera s'il existe)")}
                    onChange={e => {
                      setClientFormName(e.target.value);
                      setShowClientDropdown(true);
                    }}
                    onFocus={() => { if (clientFormName.length >= 2) setShowClientDropdown(true); }}
                  />
                </div>
                {/* ── تشخيص ── */}
                {clientFormName.trim().length >= 2 && (
                  <div className={cn(
                    'rounded px-2 py-1.5 text-xs border',
                    userClients.length === 0
                      ? 'bg-red-50 border-red-200 text-red-700'
                      : clientSearchMatches.length > 0
                        ? 'bg-green-50 border-green-200 text-green-700'
                        : 'bg-orange-50 border-orange-200 text-orange-700'
                  )}>
                    <span className="font-bold">
                      {userClients.length === 0
                        ? `⚠ 0 موكل محمل — تعذر جلب القائمة`
                        : clientSearchMatches.length > 0
                          ? `✓ ${userClients.length} موكل | ${clientSearchMatches.length} نتيجة — اختر من القائمة`
                          : `${userClients.length} موكل محمل | 0 نتيجة — الاسم غير مطابق`
                      }
                    </span>
                  </div>
                )}
                {clientSearchMatches.length > 0 && (
                  <div className="border rounded-lg overflow-hidden">
                    <div className="px-3 py-1.5 bg-muted/50 border-b flex items-center gap-1.5">
                      {savingClient
                        ? <div className="h-3 w-3 rounded-full border border-primary border-t-transparent animate-spin" />
                        : <Search className="h-3 w-3 text-muted-foreground" />
                      }
                      <p className="text-[11px] text-muted-foreground font-medium">
                        {savingClient ? 'جاري التعيين...' : `موكلون موجودون في قاعدة البيانات (${clientSearchMatches.length})`}
                      </p>
                    </div>
                    <div className="max-h-44 overflow-y-auto">
                        {clientSearchMatches.map(c => {
                          // تمييز الكلمات المطابقة (تامة أو جزئية)
                          const queryTokens = normalize(clientFormName).split(' ').filter(t => t.length > 1);
                          const nameWords = c.full_name.split(' ');
                          const score = (c as typeof c & { _score?: number })._score ?? 0;
                          const pct = Math.round(score * 100);
                          const badgeColor = score >= 0.8
                            ? 'bg-green-100 text-green-700 border-green-200'
                            : score >= 0.5
                              ? 'bg-yellow-100 text-yellow-700 border-yellow-200'
                              : 'bg-orange-100 text-orange-700 border-orange-200';

                          return (
                            <button
                              key={c.id}
                              disabled={savingClient}
                              onMouseDown={e => { e.preventDefault(); void selectClientFromDropdown(c); }}
                              className="w-full text-right px-3 py-2.5 hover:bg-primary/8 transition-colors border-b border-border/50 last:border-0 flex items-start gap-3 disabled:opacity-50 disabled:cursor-wait"
                            >
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium leading-tight">
                                  {nameWords.map((word, i) => {
                                    const normWord = normalize(word);
                                    const isMatch = queryTokens.some(qt =>
                                      qt === normWord ||
                                      (qt.length >= 3 && normWord.length >= 3 && (normWord.includes(qt) || qt.includes(normWord)))
                                    );
                                    return (
                                      <span key={i}>
                                        {isMatch
                                          ? <mark className="bg-yellow-200 dark:bg-yellow-800 rounded px-0.5 not-italic">{word}</mark>
                                          : word}
                                        {i < nameWords.length - 1 ? ' ' : ''}
                                      </span>
                                    );
                                  })}
                                </p>
                                <div className="flex gap-3 mt-0.5 text-[11px] text-muted-foreground">
                                  {c.phone && <span className="flex items-center gap-0.5"><Phone className="h-2.5 w-2.5" />{c.phone}</span>}
                                  {c.cin && <span>ب.و: {c.cin}</span>}
                                </div>
                              </div>
                              <div className="shrink-0 mt-0.5 flex flex-col items-end gap-1">
                                <Badge className={cn('text-[10px] px-1.5 py-0', badgeColor)}>
                                  {pct}% تشابه
                                </Badge>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                      <div className="px-3 py-1.5 bg-muted/30 border-t flex items-center justify-between">
                        <p className="text-[11px] text-muted-foreground">اختر لربطه، أو تجاهل لإنشاء موكل جديد</p>
                        <p className="text-[10px] text-muted-foreground/60">البحث بالكلمات — الترتيب غير مهم</p>
                      </div>
                    </div>
                  )}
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
                <Input value={clientFormAddress} onChange={e => setClientFormAddress(e.target.value)} placeholder={t("العنوان...", "Adresse...")} />
              </div>
              {clientSearchMatches.length > 0 && (
                <p className="text-[11px] text-amber-600 bg-amber-50 border border-amber-200 rounded px-2 py-1.5 text-center">
                  ⚠️ اختر من القائمة أعلاه لتفادي التكرار — الزر أدناه لإنشاء موكل جديد فقط
                </p>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={() => setClientDialogOpen(false)} disabled={savingClient}>إلغاء</Button>
                <Button
                  onClick={handleSaveAsClient}
                  disabled={savingClient || !clientFormName.trim()}
                  variant={clientSearchMatches.length > 0 ? 'outline' : 'default'}
                  className="gap-1.5"
                >
                  <UserPlus className="h-4 w-4" />
                  {savingClient ? 'جاري الحفظ...' : 'حفظ كموكل جديد'}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ══════════════════════════════════════════════════════
          Dialog: تعديل بيانات الموكل من تبويب الأطراف
          ══════════════════════════════════════════════════════ */}
      <Dialog open={inlineClientEditOpen} onOpenChange={setInlineClientEditOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-amber-500" />
              تعديل بيانات الموكل
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label>الاسم الكامل <span className="text-destructive">*</span></Label>
              <Input
                value={inlineClientEditForm.full_name}
                onChange={e => setInlineClientEditForm(f => ({ ...f, full_name: e.target.value }))}
                placeholder={t("محمد بن أحمد...", "Mohammed Ben Ahmed...")}
              />
            </div>
            <div className="space-y-1.5">
              <Label>الاسم بالفرنسية</Label>
              <Input
                value={inlineClientEditForm.full_name_fr}
                onChange={e => setInlineClientEditForm(f => ({ ...f, full_name_fr: e.target.value }))}
                placeholder="Mohammed Ben Ahmed..."
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>الهاتف</Label>
                <Input
                  value={inlineClientEditForm.phone}
                  onChange={e => setInlineClientEditForm(f => ({ ...f, phone: e.target.value }))}
                  placeholder="0600000000" dir="ltr" className="text-start font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label>رقم البطاقة (CIN)</Label>
                <Input
                  value={inlineClientEditForm.cin}
                  onChange={e => setInlineClientEditForm(f => ({ ...f, cin: e.target.value }))}
                  placeholder="AB123456" dir="ltr" className="text-start font-mono"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>البريد الإلكتروني</Label>
              <Input
                value={inlineClientEditForm.email}
                onChange={e => setInlineClientEditForm(f => ({ ...f, email: e.target.value }))}
                placeholder="example@mail.com" type="email" dir="ltr" className="text-start font-mono text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label>العنوان</Label>
              <Input
                value={inlineClientEditForm.address}
                onChange={e => setInlineClientEditForm(f => ({ ...f, address: e.target.value }))}
                placeholder={t("حي..., مدينة...", "Quartier..., ville...")}
              />
            </div>
            <div className="space-y-1.5">
              <Label>ملاحظات</Label>
              <Textarea
                value={inlineClientEditForm.notes}
                onChange={e => setInlineClientEditForm(f => ({ ...f, notes: e.target.value }))}
                placeholder={t("ملاحظات إضافية...", "Notes supplémentaires...")} rows={2}
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setInlineClientEditOpen(false)} disabled={inlineClientEditSaving}>
              إلغاء
            </Button>
            <Button onClick={saveInlineClientEdit} disabled={inlineClientEditSaving} className="gap-1.5">
              {inlineClientEditSaving
                ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />جاري الحفظ...</>
                : 'حفظ التعديلات'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ══════════════════════════════════════════════════════
          AlertDialog: تأكيد إلغاء تعيين الطرف كموكل
          ══════════════════════════════════════════════════════ */}
      <AlertDialog open={unlinkClientConfirm} onOpenChange={setUnlinkClientConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <UserX className="h-5 w-5 text-destructive" />
              إلغاء تعيين الموكل
            </AlertDialogTitle>
            <AlertDialogDescription>
              هل تريد إلغاء تعيين <strong>{partyToUnlink?.name}</strong> كموكل لهذا الملف؟
              <br />
              <span className="text-xs text-muted-foreground">
                لن تحذف بياناته من قائمة الموكلين — ستزال الرابطة بينه وبين هذا الملف فقط.
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
            <AlertDialogAction
              onClick={doUnlinkClient}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              نعم، إلغاء التعيين
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </>
  );
};

export default CaseParties;
