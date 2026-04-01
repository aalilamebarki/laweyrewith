import { useState, useCallback, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { getCategoryFromCode, getCodeSubCategory } from '@/lib/court-mapping';

const categoryLabels: Record<string, string> = {
  civil: 'مدني / جنائي / أسري',
  commercial: 'تجاري',
  administrative: 'إداري',
};

interface CaseNumberInputProps {
  value: string; // composite "numero/code/annee"
  onChange: (composite: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  showCategory?: boolean;
}

/**
 * حقل إدخال رقم الملف — يقرأ ويُكتب من اليمين إلى اليسار.
 * الترتيب: رقم الملف / الرمز (4 أرقام) / السنة
 * مثال: 764/2601/2026
 */
export function CaseNumberInput({ value, onChange, placeholder, autoFocus, showCategory = true }: CaseNumberInputProps) {
  const [rawInput, setRawInput] = useState(value || '');

  useEffect(() => {
    setRawInput(value || '');
  }, [value]);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    let input = e.target.value;

    // أرقام وشَرطات مائلة فقط
    input = input.replace(/[^\d/]/g, '');

    const parts = input.split('/');

    // حد أقصى 3 أجزاء
    if (parts.length > 3) {
      parts.length = 3;
      input = parts.join('/');
    }

    // إدراج "/" تلقائياً بعد الرمز (4 أرقام في الجزء الثاني)
    if (parts.length === 2 && parts[1].length === 4 && !input.endsWith('/')) {
      const prevParts = rawInput.split('/');
      if (prevParts.length === 2 && prevParts[1].length === 3) {
        input = input + '/';
      }
    }

    // الرمز: 4 أرقام كحد أقصى — السنة: 4 أرقام كحد أقصى
    if (parts.length >= 2) parts[1] = parts[1].slice(0, 4);
    if (parts.length >= 3) parts[2] = parts[2].slice(0, 4);

    const reconstructed = parts.join('/');
    setRawInput(reconstructed);
    onChange(reconstructed);
  }, [onChange, rawInput]);

  const parts = rawInput.split('/');
  const code = parts[1] || '';
  const category = code.length === 4 ? getCategoryFromCode(code) : null;
  const subCategory = code.length === 4 ? getCodeSubCategory(code) : '';

  return (
    <div className="space-y-1.5">
      <div className="relative">
        <Input
          value={rawInput}
          onChange={handleChange}
          placeholder={placeholder || ''}
          className="text-right text-base tracking-wider font-mono"
          dir="rtl"
          style={{ direction: 'rtl', textAlign: 'right', unicodeBidi: 'plaintext' }}
          autoFocus={autoFocus}
        />
        {!rawInput && (
          <div
            className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground md:text-base font-mono"
            dir="rtl"
          >
            <span>رقم/رمز/سنة — مثال: 41/1201/2025</span>
          </div>
        )}
      </div>
      {showCategory && category && (
        <div className="text-[10px] text-muted-foreground flex items-center gap-1 flex-wrap" dir="rtl">
          <Badge variant="outline" className="text-[10px] px-1.5 py-0">{categoryLabels[category]}</Badge>
          {subCategory && <span className="text-muted-foreground">— {subCategory}</span>}
        </div>
      )}
    </div>
  );
}
