import { useLanguage } from '@/context/LanguageContext';

export function useDirection() {
  const { dir } = useLanguage();
  const isRTL = dir === 'rtl';

  return {
    dir,
    isRTL,
    sidebarSide: 'left' as const,
    sheetSide: 'left' as const,
  };
}
