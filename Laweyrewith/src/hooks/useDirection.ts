import { useLanguage } from '@/context/LanguageContext';

export function useDirection() {
  const { dir } = useLanguage();
  const isRTL = dir === 'rtl';

  return {
    dir,
    isRTL,
    sidebarSide: (isRTL ? 'right' : 'left') as 'right' | 'left',
    sheetSide: (isRTL ? 'right' : 'left') as 'right' | 'left',
  };
}
