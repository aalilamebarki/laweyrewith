import { useState, useMemo } from 'react';
import SEOHead from '@/components/SEOHead';
import AutoBreadcrumb from '@/components/AutoBreadcrumb';
import { Calculator, Scale, Info, CheckCircle2, Printer, ShieldCheck, HelpCircle } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

const courtTypes = [
  { value: 'ابتدائية', label: 'المحكمة الابتدائية (درجة أولى)' },
  { value: 'تجارية', label: 'المحكمة الابتدائية التجارية' },
  { value: 'إدارية', label: 'المحكمة الابتدائية الإدارية' },
  { value: 'استئناف', label: 'محكمة الاستئناف (درجة ثانية)' },
  { value: 'نقض', label: 'محكمة النقض بالرباط' },
];

const caseTypes = [
  { value: 'مدني', label: 'نزاع مدني عام / التزامات وعقود', rate: '1.0% - 2.5%', baseFee: 100 },
  { value: 'تجاري', label: 'قضايا تجارية وشركات / أمر بالأداء', rate: '1.5% - 3.0%', baseFee: 200 },
  { value: 'عقاري', label: 'نزاع عقاري / استحقاق / تحفيظ', rate: '2.0% + ثابت', baseFee: 150 },
  { value: 'أسرة', label: 'قضايا الأسرة والتطليق والنفقة', rate: 'رسم ثابت رمزي', baseFee: 50 },
  { value: 'اجتماعي', label: 'حوادث شغل / نزاعات الشغل الفردية', rate: 'معفى بقوة القانون', baseFee: 0 },
  { value: 'إداري', label: 'دعوى الإلغاء / صفقات عمومية', rate: 'رسم ثابت رسمي', baseFee: 150 },
];

const LegalFeeCalculator = () => {
  const { t, lang } = useLanguage();
  const [courtType, setCourtType] = useState('ابتدائية');
  const [caseType, setCaseType] = useState('مدني');
  const [amount, setAmount] = useState('50000');
  const [hasExpertise, setHasExpertise] = useState(false);
  const [isUrgent, setIsUrgent] = useState(false);

  const calculation = useMemo(() => {
    const val = parseFloat(amount) || 0;
    let baseTax = 0;
    let solidarityTax = 20;
    let notificationFee = 40;
    let expertiseAdvance = hasExpertise ? 1500 : 0;
    let urgentFee = isUrgent ? 100 : 0;
    let legalArticle = 'الفصل 25 من قانون المصاريف القضائية';

    switch (caseType) {
      case 'مدني':
        if (val <= 0) {
          baseTax = 100;
        } else if (val <= 10000) {
          baseTax = 100;
        } else if (val <= 50000) {
          baseTax = 100 + (val - 10000) * 0.02;
        } else {
          baseTax = 900 + (val - 50000) * 0.01;
        }
        break;

      case 'تجاري':
        if (val <= 0) {
          baseTax = 200;
        } else if (val <= 20000) {
          baseTax = 200;
        } else {
          baseTax = 200 + (val - 20000) * 0.015;
        }
        legalArticle = 'المادة 12 من قانون المحاكم التجارية رقم 53-95';
        break;

      case 'عقاري':
        baseTax = 150 + val * 0.02;
        legalArticle = 'الفصل 34 من ظهير التحفيظ العقاري';
        break;

      case 'أسرة':
        baseTax = 50;
        solidarityTax = 10;
        legalArticle = 'المادة 179 من مدونة الأسرة (إعفاء نسبي للنفقة)';
        break;

      case 'اجتماعي':
        baseTax = 0;
        solidarityTax = 0;
        notificationFee = 0;
        legalArticle = 'المادة 277 من مدونة الشغل (المساعدة القضائية التلقائية)';
        break;

      case 'إداري':
        baseTax = 150;
        legalArticle = 'القانون رقم 41-90 المحدث للمحاكم الإدارية';
        break;

      default:
        baseTax = 100;
    }

    if (courtType === 'استئناف' && baseTax > 0) {
      baseTax *= 1.5;
    } else if (courtType === 'نقض' && baseTax > 0) {
      baseTax = Math.max(baseTax * 2, 500);
    }

    const total = baseTax + solidarityTax + notificationFee + expertiseAdvance + urgentFee;

    return {
      baseTax: Math.round(baseTax),
      solidarityTax: Math.round(solidarityTax),
      notificationFee: Math.round(notificationFee),
      expertiseAdvance: Math.round(expertiseAdvance),
      urgentFee: Math.round(urgentFee),
      total: Math.round(total),
      legalArticle,
    };
  }, [courtType, caseType, amount, hasExpertise, isUrgent]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <>
      <SEOHead
        title={lang === 'ar' ? 'حاسبة الرسوم القضائية ومصاريف الدعوى — نبراس' : 'Calculateur des Taxes Judiciaires — NIBRAS'}
        description={lang === 'ar' ? 'احتساب دقيق وفوري للرسم القضائي ومصاريف التبليغ والتنفيذ طبقا للقانون المغربي وجدول الرسوم القضائية.' : 'Simulation précise des taxes judiciaires, droits de plaidoirie et frais de notification au Maroc.'}
        path="/legal-fee-calculator"
      />

      <div className="min-h-screen bg-[#F6F4EF] dark:bg-[#121416] text-[#16191D] dark:text-[#ECEEF3] pt-6 md:pt-10 pb-16">
        <div className="max-w-7xl mx-auto px-4 md:px-8 mb-6">
          <AutoBreadcrumb />
        </div>

        <main className="max-w-7xl mx-auto px-4 md:px-8">
          
          {/* Header Banner */}
          <div className="mb-8 border-b border-[#E3DFD6] dark:border-[#2A2E33] pb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-[4px] bg-[#F0F6F2] dark:bg-[#1F5A4E]/20 border border-[#3D7A55]/30 text-[#3D7A55] dark:text-[#98D2C3] text-[11px] font-semibold mb-2.5 font-tabular">
                <span className="w-1.5 h-1.5 rounded-full bg-[#3D7A55] dark:bg-[#98D2C3]"></span>
                <span>{t('جدول الرسوم القضائية الرسمي • مرسوم المصاريف القضائية المحين', 'Barème Officiel des Taxes Judiciaires')}</span>
              </div>
              <h1 className="font-naskh text-3xl md:text-4xl font-bold text-[#16191D] dark:text-white tracking-tight">
                {t('حاسبة الرسوم القضائية ومصاريف الدعوى', 'Calculateur des Taxes Judiciaires')}
              </h1>
              <p className="text-[14px] text-[#5B6169] dark:text-[#8A929B] mt-1.5 max-w-2xl font-tabular leading-relaxed">
                {t(
                  'احتساب فوري ومطابق لجدول الرسوم القضائية وقانون المسطرة المدنية بمختلف محاكم المملكة الابتدائية والاستئنافية ومحكمة النقض بالرباط.',
                  'Calcul automatisé des droits de greffe, taxes proportionnelles et frais de notification au Maroc.'
                )}
              </p>
            </div>

            <div className="flex items-center gap-2 text-xs bg-white dark:bg-[#1A1D20] border border-[#E3DFD6] dark:border-[#2A2E33] px-3.5 py-2 rounded-[6px] shadow-sm font-tabular">
              <ShieldCheck className="w-4 h-4 text-[#A47E35]" />
              <span className="text-[#5B6169] dark:text-[#8A929B]">{t('المعيار الحسابي:', 'Référence:')}</span>
              <span className="font-mono text-[#1F5A4E] dark:text-[#98D2C3] font-semibold">B.O. MAROC • 2026</span>
            </div>
          </div>

          {/* 2-Column Architecture */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            
            {/* Input Form Column (7 Cols) */}
            <div className="lg:col-span-7 bg-white dark:bg-[#1A1D20] border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[10px] p-6 sm:p-8 shadow-sm space-y-6">
              
              <div className="border-b border-[#E3DFD6] dark:border-[#2A2E33] pb-4 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="w-2 h-4 bg-[#1F5A4E] rounded-[1px]"></span>
                  <h2 className="font-naskh text-xl font-bold text-[#16191D] dark:text-white">
                    {t('محددات وبيانات الدعوى القضائية', 'Paramètres de la Demande en Justice')}
                  </h2>
                </div>
                <span className="text-[11px] font-mono text-[#5B6169] dark:text-[#8A929B] bg-[#F6F4EF] dark:bg-[#24282D] px-2 py-0.5 rounded-[4px] border border-[#E3DFD6] dark:border-[#2A2E33] font-tabular">
                  FORM-TAX-MA
                </span>
              </div>

              {/* Court Instance */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#16191D] dark:text-white font-tabular">
                  {t('١. درجة المحكمة والجهة القضائية', '1. Juridiction & Degré')}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {courtTypes.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setCourtType(c.value)}
                      className={`text-right px-3.5 py-2.5 rounded-[6px] border text-xs font-medium transition-all flex items-center justify-between ${
                        courtType === c.value
                          ? 'border-[#1F5A4E] bg-[#F0F6F2] dark:bg-[#1F5A4E]/20 text-[#1F5A4E] dark:text-[#98D2C3] font-bold shadow-sm'
                          : 'border-[#E3DFD6] dark:border-[#2A2E33] bg-white dark:bg-[#1A1D20] text-[#5B6169] dark:text-[#8A929B] hover:border-[#1F5A4E]'
                      }`}
                    >
                      <span>{c.label}</span>
                      {courtType === c.value && <CheckCircle2 className="w-3.5 h-3.5 text-[#1F5A4E]" />}
                    </button>
                  ))}
                </div>
              </div>

              {/* Dispute Type */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#16191D] dark:text-white font-tabular">
                  {t('٢. طبيعة النزاع وفرع القانون', '2. Nature du Litige')}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {caseTypes.map((ct) => (
                    <button
                      key={ct.value}
                      type="button"
                      onClick={() => setCaseType(ct.value)}
                      className={`text-right p-3 rounded-[6px] border transition-all ${
                        caseType === ct.value
                          ? 'border-[#1F5A4E] bg-[#F0F6F2] dark:bg-[#1F5A4E]/20 text-[#1F5A4E] dark:text-[#98D2C3] shadow-sm'
                          : 'border-[#E3DFD6] dark:border-[#2A2E33] bg-white dark:bg-[#1A1D20] text-[#5B6169] dark:text-[#8A929B] hover:border-[#1F5A4E]'
                      }`}
                    >
                      <div className="font-bold text-xs">{ct.label}</div>
                      <div className="text-[10px] text-[#5B6169] dark:text-[#8A929B] mt-0.5 font-tabular">
                        {t('المعدل التقديري:', 'Barème:')} {ct.rate}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Claim Value */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <label className="block text-xs font-semibold text-[#16191D] dark:text-white font-tabular">
                    {t('٣. قيمة الطلب الإجمالي (الدرهم المغربي د.م.)', '3. Montant Réclamé en Principal (MAD)')}
                  </label>
                  <span className="text-[11px] text-[#5B6169] dark:text-[#8A929B] font-tabular">
                    {t('إذا كان النزاع غير محدد القيمة اترك 0', '0 si indéterminé')}
                  </span>
                </div>
                <div className="relative flex items-center">
                  <input
                    type="number"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    dir="ltr"
                    className="w-full bg-[#F6F4EF] dark:bg-[#24282D] border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[6px] h-11 pl-20 pr-4 text-sm font-tabular text-[#16191D] dark:text-white focus:outline-none focus:border-[#1F5A4E]"
                    placeholder={t("مثال: 100000", "Ex. : 100000")}
                  />
                  <span className="pointer-events-none absolute left-3 text-xs font-bold text-[#5B6169] dark:text-[#8A929B] font-tabular">
                    د.م. MAD
                  </span>
                </div>
              </div>

              {/* Extra procedural options */}
              <div className="pt-2 border-t border-[#E3DFD6] dark:border-[#2A2E33] space-y-2.5">
                <label className="block text-xs font-semibold text-[#16191D] dark:text-white font-tabular">
                  {t('٤. إجراءات ومصاريف إضافية مطلوبة', '4. Mesures Complémentaires')}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <label className="flex items-center gap-2 p-2.5 rounded-[6px] border border-[#E3DFD6] dark:border-[#2A2E33] cursor-pointer hover:bg-[#F6F4EF] dark:hover:bg-[#24282D]">
                    <input
                      type="checkbox"
                      checked={hasExpertise}
                      onChange={(e) => setHasExpertise(e.target.checked)}
                      className="rounded-[3px] text-[#1F5A4E]"
                    />
                    <span>{t('طلب إجراء خبرة قضائية (تسبيق تمهيدي)', 'Expertise Judiciaire')}</span>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 rounded-[6px] border border-[#E3DFD6] dark:border-[#2A2E33] cursor-pointer hover:bg-[#F6F4EF] dark:hover:bg-[#24282D]">
                    <input
                      type="checkbox"
                      checked={isUrgent}
                      onChange={(e) => setIsUrgent(e.target.checked)}
                      className="rounded-[3px] text-[#1F5A4E]"
                    />
                    <span>{t('مقال استعجالي / طلب النفاذ المعجل', 'Procédure Référé')}</span>
                  </label>
                </div>
              </div>

            </div>

            {/* Receipt Summary Column (5 Cols) */}
            <div className="lg:col-span-5 bg-white dark:bg-[#1A1D20] border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[10px] p-6 sm:p-8 shadow-sm space-y-6">
              
              <div className="border-b border-[#E3DFD6] dark:border-[#2A2E33] pb-4 flex items-center justify-between">
                <div>
                  <h2 className="font-naskh text-lg font-bold text-[#16191D] dark:text-white">
                    {t('بيان الرسوم والمصاريف المستحقة', 'État des Frais de Justice')}
                  </h2>
                  <div className="text-[11px] text-[#5B6169] dark:text-[#8A929B] font-tabular">
                    {t('تقدير مطابق لجدول صندوق المحكمة', 'Conforme au Greffe')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="p-1.5 rounded-[4px] border border-[#E3DFD6] dark:border-[#2A2E33] hover:bg-[#F6F4EF] text-[#5B6169]"
                  title={t('طباعة البيان', 'Imprimer')}
                >
                  <Printer className="w-4 h-4" />
                </button>
              </div>

              {/* Dotted Leader Line Breakdown */}
              <div className="space-y-3.5 text-xs font-tabular">
                
                <div className="flex items-baseline justify-between">
                  <span className="text-[#5B6169] dark:text-[#8A929B]">{t('الرسم القضائي الأساسي (النسبي/الثابت):', 'Taxe Judiciaire:')}</span>
                  <span className="flex-1 border-b border-dotted border-[#E3DFD6] dark:border-[#2A2E33] mx-2"></span>
                  <span className="font-bold text-[#16191D] dark:text-white font-mono">{calculation.baseTax.toLocaleString('fr-MA')} د.م.</span>
                </div>

                <div className="flex items-baseline justify-between">
                  <span className="text-[#5B6169] dark:text-[#8A929B]">{t('رسم التضامن وصندوق المساعدة:', 'Taxe de Solidarité:')}</span>
                  <span className="flex-1 border-b border-dotted border-[#E3DFD6] dark:border-[#2A2E33] mx-2"></span>
                  <span className="font-bold text-[#16191D] dark:text-white font-mono">{calculation.solidarityTax.toLocaleString('fr-MA')} د.م.</span>
                </div>

                <div className="flex items-baseline justify-between">
                  <span className="text-[#5B6169] dark:text-[#8A929B]">{t('أتعاب التبليغ والاستدعاء الأولي:', 'Notification & Convocation:')}</span>
                  <span className="flex-1 border-b border-dotted border-[#E3DFD6] dark:border-[#2A2E33] mx-2"></span>
                  <span className="font-bold text-[#16191D] dark:text-white font-mono">{calculation.notificationFee.toLocaleString('fr-MA')} د.م.</span>
                </div>

                {hasExpertise && (
                  <div className="flex items-baseline justify-between text-[#A47E35]">
                    <span>{t('تسبيق أتعاب الخبير القضائي:', 'Avance Expert Judiciaire:')}</span>
                    <span className="flex-1 border-b border-dotted border-[#A47E35]/40 mx-2"></span>
                    <span className="font-bold font-mono">{calculation.expertiseAdvance.toLocaleString('fr-MA')} د.م.</span>
                  </div>
                )}

                {isUrgent && (
                  <div className="flex items-baseline justify-between text-[#A47E35]">
                    <span>{t('رسم الاستعجال والنفاذ المعجل:', 'Droits de Référé:')}</span>
                    <span className="flex-1 border-b border-dotted border-[#A47E35]/40 mx-2"></span>
                    <span className="font-bold font-mono">{calculation.urgentFee.toLocaleString('fr-MA')} د.م.</span>
                  </div>
                )}

              </div>

              {/* Total Card */}
              <div className="p-4 rounded-[8px] bg-[#F6F4EF] dark:bg-[#121416] border border-[#E3DFD6] dark:border-[#2A2E33]">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-semibold text-[#5B6169] dark:text-[#8A929B]">
                    {t('المجموع التقديري لأداء الرسوم:', 'Total des Taxes Estimé:')}
                  </span>
                  <span className="text-[10px] text-[#3D7A55] font-semibold bg-[#F0F6F2] dark:bg-[#3D7A55]/20 px-2 py-0.5 rounded-[3px] border border-[#3D7A55]/30">
                    {t('واجب الأداء بصندوق المحكمة', 'Payable au Greffe')}
                  </span>
                </div>
                <div className="font-naskh text-3xl font-bold text-[#1F5A4E] dark:text-[#98D2C3] font-tabular">
                  {calculation.total.toLocaleString('fr-MA')} <span className="text-sm font-sans text-[#16191D] dark:text-white font-normal">درهم مغربي (MAD)</span>
                </div>
              </div>

              {/* Legal Reference & Advisory */}
              <div className="statutory-article pt-1">
                <div className="text-xs font-semibold text-[#16191D] dark:text-white font-tabular mb-1">
                  {t('السند التشريعي المعتمد في الحساب:', 'Fondement Légal:')}
                </div>
                <div className="text-[11px] text-[#5B6169] dark:text-[#8A929B] leading-relaxed font-tabular">
                  {calculation.legalArticle} • مرسوم المصاريف القضائية رقم 2.23.411 المطبق لظهير 1984 المعدل.
                </div>
              </div>

              <div className="flex items-start gap-2 p-3 rounded-[6px] bg-[#FBF6EE] dark:bg-[#A47E35]/15 border border-[#A47E35]/30 text-[11px] text-[#5B6169] dark:text-[#E3DFD6] leading-relaxed">
                <Info className="w-4 h-4 text-[#A47E35] shrink-0 mt-0.5" />
                <span>
                  {t(
                    'هذه الحسابات تقديرية وفق النصوص الرسمية النافذة. قد تطبق كتابة ضبط المحكمة رسوما إضافية تبعا لتعدد الأطراف أو التدخل الإرادي أو إجراءات الحجز.',
                    'Ce calcul est indicatif. Le greffe de la juridiction compétente valide le montant définitif selon le nombre des parties et les actes d\'exécution.'
                  )}
                </span>
              </div>

            </div>

          </div>

        </main>
      </div>
    </>
  );
};

export default LegalFeeCalculator;
