import { useState, useCallback, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { getCategoryFromCode, getCodeSubCategory } from '@/lib/court-mapping';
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

function toDisplayFormat(stored: string): string {
  if (!stored) return '';
  const parts = stored.trim().split('/');
  if (parts.length !== 3) return stored;
  const trimmed = parts.map(p => p.trim());
  const allNumeric = trimmed.every(p => /^\d+$/.test(p) || p === '');
  if (!allNumeric) return stored;
  const yearIdx = trimmed.findIndex(p => /^\d{4}$/.test(p) && parseInt(p) >= 2000);
  if (yearIdx === 2) return [trimmed[2], trimmed[1], trimmed[0]].join('/');
  return stored;
}

function toStorageFormat(display: string): string {
  if (!display) return '';
  const parts = display.trim().split('/');
  if (parts.length !== 3) return display;
  const trimmed = parts.map(p => p.trim());
  const allNumeric = trimmed.every(p => /^\d*$/.test(p));
  if (!allNumeric) return display;
  const yearIdx = trimmed.findIndex(p => /^\d{4}$/.test(p) && parseInt(p) >= 2000);
  if (yearIdx === 0) return [trimmed[2], trimmed[1], trimmed[0]].join('/');
  return display;
}

export function CaseNumberInput({ value, onChange, placeholder, autoFocus, showCategory = true, disabled }: CaseNumberInputProps) {
  const [rawInput, setRawInput] = useState(() => toDisplayFormat(value || ''));
  const { t, lang } = useLanguage();
  const isAr = lang === 'ar';

  const defaultPlaceholder = isAr
    ? 'مثال: 2025/1401/1'
    : 'ex : 1/1401/2025';

  useEffect(() => {
    const displayVal = toDisplayFormat(value || '');
    setRawInput(prev => {
      if (toStorageFormat(prev) === (value || '')) return prev;
      return displayVal;
    });
  }, [value]);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    let input = e.target.value;

    input = input.replace(/[^\d/]/g, '');

    const parts = input.split('/');

    if (parts.length > 3) {
      parts.length = 3;
      input = parts.join('/');
    }

    if (parts.length === 1 && parts[0].length === 4) {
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

    const reconstructed = parts.join('/');
    setRawInput(reconstructed);
    onChange(toStorageFormat(reconstructed));
  }, [onChange, rawInput]);

  const parts = rawInput.split('/');
  const code = parts[1] || '';
  const category = code.length === 4 ? getCategoryFromCode(code) : null;
  const subCategory = code.length === 4 ? getCodeSubCategory(code) : '';

  return (
    <div className="space-y-1.5">
      <Input
        value={rawInput}
        onChange={handleChange}
        placeholder={placeholder || defaultPlaceholder}
        className="text-base tracking-wider font-mono"
        dir={isAr ? 'rtl' : 'ltr'}
        style={{
          direction: isAr ? 'rtl' : 'ltr',
          textAlign: isAr ? 'right' : 'left',
        }}
        autoFocus={autoFocus}
        disabled={disabled}
      />
      {showCategory && category && (
        <div className={`text-[10px] text-muted-foreground flex items-center gap-1 flex-wrap ${isAr ? 'justify-end' : 'justify-start'}`}>
          <Badge variant="outline" className="text-[10px] px-1.5 py-0">
            {categoryLabels[category]?.[lang] ?? categoryLabels[category]?.fr}
          </Badge>
          {subCategory && <span className="text-muted-foreground">{subCategory}</span>}
        </div>
      )}
    </div>
  );
}
