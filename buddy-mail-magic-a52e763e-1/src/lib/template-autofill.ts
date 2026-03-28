export interface AutofillData {
  clientName?: string;
  clientAddress?: string;
  clientCin?: string;
  clientPhone?: string;
  clientEmail?: string;
  opposingParty?: string;
  opposingAddress?: string;
  court?: string;
  caseNumber?: string;
  caseType?: string;
  caseSubject?: string;
  judgeName?: string;
  sessionDate?: string;
  lawyerName?: string;
  date?: string;
}

export function autofillTemplate(templateContent: string, data: AutofillData): string {
  const today = data.date || new Date().toLocaleDateString('ar-MA', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const replacements: Record<string, string> = {
    '{{CLIENT_NAME}}': data.clientName || '[...]',
    '{{CLIENT_ADDRESS}}': data.clientAddress || '[...]',
    '{{CLIENT_CIN}}': data.clientCin || '[...]',
    '{{CLIENT_PHONE}}': data.clientPhone || '[...]',
    '{{CLIENT_EMAIL}}': data.clientEmail || '[...]',
    '{{OPPOSING_PARTY}}': data.opposingParty || '[...]',
    '{{OPPOSING_ADDRESS}}': data.opposingAddress || '[...]',
    '{{COURT}}': data.court || '[...]',
    '{{CASE_NUMBER}}': data.caseNumber || '[...]',
    '{{CASE_TYPE}}': data.caseType || '[...]',
    '{{CASE_SUBJECT}}': data.caseSubject || '[...]',
    '{{JUDGE_NAME}}': data.judgeName || '[...]',
    '{{SESSION_DATE}}': data.sessionDate || '[...]',
    '{{LAWYER_NAME}}': data.lawyerName || '[...]',
    '{{DATE}}': today,
  };

  let result = templateContent;
  for (const [placeholder, value] of Object.entries(replacements)) {
    result = result.split(placeholder).join(value);
  }

  return result;
}

export function extractUnfilledPlaceholders(content: string): string[] {
  const matches = content.match(/\[\.{3}\]/g);
  return matches || [];
}

export function countFilledFields(templateContent: string, filledContent: string): { filled: number; total: number } {
  const placeholderRegex = /\{\{[A-Z_]+\}\}/g;
  const allPlaceholders = templateContent.match(placeholderRegex) || [];
  const uniquePlaceholders = [...new Set(allPlaceholders)];
  const remaining = filledContent.match(/\[\.{3}\]/g) || [];
  return {
    filled: uniquePlaceholders.length - remaining.length,
    total: uniquePlaceholders.length,
  };
}
