import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, Newspaper } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

const LiveTicker = () => {
  const [current, setCurrent] = useState(0);
  const { t, lang } = useLanguage();

  const bulletins = [
    { text: t('ظهير شريف بتنفيذ قانون المسطرة المدنية الجديد رقم 02.23 وتحديد آجال الاستئناف', 'Dahir portant promulgation du nouveau Code de Procédure Civile n° 02.23'), tag: 'ظهير شريف', ref: 'B.O. 7320' },
    { text: t('محكمة النقض (الغرفة المدنية): عدم سماع دعوى الشفعة بعد انقضاء أجل التقييد الاحتياطي', 'Cour de Cassation : Forclusion du droit de préemption après expiration de la prénotation'), tag: 'قرار نقض', ref: 'N° 458/2025' },
    { text: t('تعديل مقتضيات قانون إحداث المحاكم التجارية فيما يخص مسطرة الأمر بالأداء', 'Modification des compétences des tribunaux de commerce sur l\'injonction de payer'), tag: 'تشريع تجاري', ref: 'Loi 53-95' },
    { text: t('مرسوم وزاري بتنظيم جداول الرسوم القضائية ومصاريف إجراءات التنفيذ الجبري', 'Décret fixant le tarif des taxes judiciaires et droits d\'exécution forcée'), tag: 'مرسوم وزاري', ref: 'D. 2-24-110' },
    { text: t('دورية المجلس الأعلى للسلطة القضائية بشأن تجويد الأحكام ورقمنة سجلات الجلسات', 'Circulaire du CSPJ sur la numérisation des registres d\'audiences'), tag: 'دورية رسمية', ref: 'CSPJ-2026' },
  ];

  useEffect(() => {
    const timer = setInterval(() => setCurrent((prev) => (prev + 1) % bulletins.length), 6000);
    return () => clearInterval(timer);
  }, [bulletins.length]);

  return (
    <div className="border-b border-[#E3DFD6] dark:border-[#2A2E33] bg-[#F6F4EF]/60 dark:bg-[#121416]/60 py-2.5 px-4 md:px-8 font-tabular">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
        
        {/* Gazette badge */}
        <div className="shrink-0 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#1F5A4E] animate-pulse" />
          <span className="text-xs font-semibold text-[#16191D] dark:text-[#ECEEF3] flex items-center gap-1.5">
            <Newspaper className="w-3.5 h-3.5 text-[#A47E35]" />
            <span className="hidden sm:inline">{t('الرصد التشريعي والجريدة الرسمية:', 'Veille Législative:')}</span>
          </span>
        </div>

        {/* Dynamic Bulletin text */}
        <div className="flex-1 overflow-hidden relative h-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={current}
              initial={{ y: 15, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -15, opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="absolute inset-0 flex items-center gap-2.5 text-xs text-[#16191D] dark:text-[#ECEEF3]"
            >
              <span className="bg-[#F0F6F2] dark:bg-[#1F5A4E]/20 text-[#1F5A4E] dark:text-[#98D2C3] border border-[#3D7A55]/30 px-2 py-0.5 rounded-[4px] text-[10px] font-semibold shrink-0">
                {bulletins[current].tag}
              </span>
              <span className="font-mono text-[10px] text-[#A47E35] bg-[#FBF6EE] dark:bg-[#A47E35]/15 px-1.5 py-0.5 rounded-[3px] border border-[#A47E35]/30 shrink-0">
                {bulletins[current].ref}
              </span>
              <span className="truncate text-[12px] text-[#5B6169] dark:text-[#8A929B]">
                {bulletins[current].text}
              </span>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setCurrent((current - 1 + bulletins.length) % bulletins.length)}
            className="w-6 h-6 rounded-[3px] border border-[#E3DFD6] dark:border-[#2A2E33] flex items-center justify-center text-[#5B6169] hover:bg-white dark:hover:bg-[#1A1D20]"
            aria-label="Previous bulletin"
          >
            {lang === 'ar' ? <ChevronRight className="w-3 h-3" /> : <ChevronLeft className="w-3 h-3" />}
          </button>
          <button
            onClick={() => setCurrent((current + 1) % bulletins.length)}
            className="w-6 h-6 rounded-[3px] border border-[#E3DFD6] dark:border-[#2A2E33] flex items-center justify-center text-[#5B6169] hover:bg-white dark:hover:bg-[#1A1D20]"
            aria-label="Next bulletin"
          >
            {lang === 'ar' ? <ChevronLeft className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
          </button>
        </div>

      </div>
    </div>
  );
};

export default LiveTicker;
