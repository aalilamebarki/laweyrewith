import { useState, useCallback, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { getCategoryFromCode, getCodeSubCategory, parseCaseNumber } from '@/lib/court-mapping';
import { displayCaseNumber, normalizeCaseNumberForStorage } from '@/lib/formatters';
import { useLanguage } from '@/context/LanguageContext';

const categoryLabels: Record<string, { ar: string; fr: string }> = {
  civil: { ar: 'مدني / جنائي / أسري', fr: 'Civil / Pénal / Familial' },
  commercial: { ar: 'تجاري', fr: 'Commercial' },
  administrative: { ar: 'إداري', fr: 'Administratif' },
};

interface CaseNumberInputProps {
  value: string;
  onChange: (composite: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  showCategory?: boolean;
  disabled?: boolean;
}

export function CaseNumberInput({
  value,
  onChange,
  placeholder,
  autoFocus,
  showCategory = true,
  disabled,
}: CaseNumberInputProps) {
  const { lang } = useLanguage();
  const isAr = lang === 'ar';

  const [rawInput, setRawInput] = useState(() => (value ? displayCaseNumber(value, lang) : ''));

  const defaultPlaceholder = isAr
    ? '2026/1402/93'
    : '93/1402/2026';

  useEffect(() => {
    if (!value) {
      setRawInput('');
      return;
    }
    const currentNormalized = normalizeCaseNumberForStorage(rawInput);
    const incomingNormalized = normalizeCaseNumberForStorage(value);
    if (currentNormalized !== incomingNormalized) {
      setRawInput(displayCaseNumber(value, lang));
    }
  }, [value, lang]);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    let input = e.target.value.replace(/[^\d/]/g, '');

    const parts = input.split('/');
    if (parts.length > 3) {
      parts.length = 3;
      input = parts.join('/');
    }

    if (isAr) {
      if (parts.length === 1 && parts[0].length === 4 && !input.endsWith('/')) {
        const prevParts = rawInput.split('/');
        if (prevParts.length === 1 && prevParts[0].length === 3) {
          input = input + '/';
          parts.push('');
        }
      }
      if (parts.length === 2 && parts[1].length === 4 && !input.endsWith('/')) {
        const prevParts = rawInput.split('/');
        if (prevParts.length === 2 && prevParts[1].length === 3) {
          input = input + '/';
        }
      }
      if (parts.length >= 1) parts[0] = parts[0].slice(0, 4);
      if (parts.length >= 2) parts[1] = parts[1].slice(0, 4);
    } else {
      if (parts.length >= 2) parts[1] = parts[1].slice(0, 4);
      if (parts.length >= 3) parts[2] = parts[2].slice(0, 4);
    }

    const reconstructed = parts.join('/');
    setRawInput(reconstructed);

    const normalized = normalizeCaseNumberForStorage(reconstructed);
    onChange(normalized);
  }, [onChange, rawInput, isAr]);

  const parsed = parseCaseNumber(rawInput);
  const code = parsed?.code || '';
  const category = code.length === 4 ? getCategoryFromCode(code) : null;
  const subCategory = code.length === 4 ? getCodeSubCategory(code) : '';

  return (
    <div className="space-y-1.5">
      <Input
        value={rawInput}
        onChange={handleChange}
        placeholder={placeholder || defaultPlaceholder}
        className="text-base tracking-wider font-mono text-left"
        dir="ltr"
        autoFocus={autoFocus}
        disabled={disabled}
      />
      <div className="flex items-center justify-between text-[11px] text-muted-foreground px-0.5">
        <span className="font-mono text-[10px]">
          {isAr
            ? 'الترتيب: [السنة] / [الرمز] / [رقم الملف على اليمين]'
            : 'Ordre : [N° dossier] / [Code] / [Année]'}
        </span>
        {showCategory && category && (
          <div className="flex items-center gap-1">
            <Badge variant="outline" className="text-[10px] px-1.5 py-0">
              {categoryLabels[category]?.[lang] ?? categoryLabels[category]?.fr}
            </Badge>
            {subCategory && <span className="text-muted-foreground truncate max-w-[120px]">{subCategory}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
