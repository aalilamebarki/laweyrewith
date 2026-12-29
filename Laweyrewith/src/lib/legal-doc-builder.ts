/**
 * Legal Document Builder
 *
 * Builds structured AI prompts from wizard data and generates Word (.docx) files
 * for legal documents (مقال افتتاحي، مذكرة، شكاية، ...).
 *
 * Output principles:
 *   - Letterhead is rendered IN THE DOCUMENT BODY (visible in Word mobile)
 *   - Arabic text uses RTL alignment + bidirectional flag
 *   - AI drafts the prose sections (facts/legal basis/prayer); the wizard
 *     fills the structured sections (header, parties, signature) deterministically
 */

import {
  AlignmentType,
  Document,
  HeightRule,
  Packer,
  Paragraph,
  TextRun,
} from 'docx';
import { saveAs } from 'file-saver';
import { apiPost } from '@/lib/api';
import {
  buildHeaderParagraphs,
  buildFooterParagraphs,
  getPageMargins,
  getDefaultFont,
} from '@/lib/reconstruct-letterhead';
import type { LetterheadStructure } from '@/lib/parse-letterhead-structure';

// ── Types ───────────────────────────────────────────────────────────

export type PartyRole = 'against' | 'present';

export interface WizardParty {
  role: PartyRole;
  name: string;
  address: string;
  phone?: string;
  party_type?: 'individual' | 'company';
}

export interface WizardClient {
  id?: string;          // present in case-aware mode → enables "edit" deep-link
  full_name: string;
  address: string;
  phone: string;
  cin?: string;
  email?: string;
}

export interface WizardCase {
  type: string;          // مدنية/تجارية/...
  subject: string;       // عنوان موجز
  facts: string;         // وقائع موجزة (تكتبها بكلامك)
  claims?: string;       // الطلبات (اختياري)
  legal_basis?: string;  // مراجع قانونية إن وجدت
}

export interface WizardCourt {
  name: string;          // مثلا "المحكمة الابتدائية بالرماني"
  level?: string;        // ابتدائية/استئناف/نقض
  city?: string;
}

export interface WizardLetterheadInfo {
  id?: string;
  lawyer_name: string;
  city?: string | null;
  letterhead_structure?: LetterheadStructure | null;
}

export type DocType =
  | 'opening_article'
  | 'response_memo'
  | 'rejoinder_memo'
  | 'civil_claim_memo'
  | 'criminal_defense_memo'
  | 'free_instruction'
  | 'complaint'
  | 'formal_notice';

export interface BuildDocInput {
  doc_type: DocType;
  client: WizardClient;
  parties: WizardParty[];
  case: WizardCase;
  court: WizardCourt;
  letterhead: WizardLetterheadInfo;
  /** When set, the wizard will use the case-aware endpoint that reads
   *  vault docs / previous memos / procedures from the DB. */
  case_id?: string;
  /** Free-form instruction from the lawyer (for free_instruction mode,
   *  or appended for any other mode as extra guidance). */
  user_instruction?: string;
  /** Opponent's memo text (pasted) — used to scope response_memo / rejoinder_memo. */
  opponent_memo?: string;
  /** When true, the backend stores the generated draft in
   *  generated_documents linked to case_id. */
  save_to_case?: boolean;
}

export interface AiDraftedSections {
  facts: string;         // الوقائع
  legal_basis: string;   // الأساس القانوني
  prayer: string;        // الطلبات (لهذه الأسباب)
}

// ── Doc-type labels (Arabic) ────────────────────────────────────────

export const DOC_TYPE_LABEL_AR: Record<DocType, string> = {
  opening_article: 'مقال افتتاحي',
  response_memo: 'مذكرة جوابية',
  rejoinder_memo: 'مذكرة تعقيبية',
  civil_claim_memo: 'مذكرة المطالب المدنية',
  criminal_defense_memo: 'مذكرة دفاع عن متهم',
  free_instruction: 'وثيقة قانونية (تعليمة حرة)',
  complaint: 'شكاية',
  formal_notice: 'إنذار',
};

/** Doc types that use the case-aware backend endpoint when a case_id is set. */
export const CASE_AWARE_DOC_TYPES: DocType[] = [
  'opening_article',
  'response_memo',
  'rejoinder_memo',
  'civil_claim_memo',
  'criminal_defense_memo',
  'free_instruction',
];

// ── AI prompt builder ───────────────────────────────────────────────

/**
 * Build a structured Arabic prompt for the AI to draft the prose sections
 * (facts / legal basis / prayer). Header & parties are NOT delegated to AI —
 * they are deterministic from wizard data.
 */
export function buildAiPrompt(input: BuildDocInput): string {
  const { doc_type, client, parties, case: c, court } = input;
  const docLabel = DOC_TYPE_LABEL_AR[doc_type];

  const against = parties.filter((p) => p.role === 'against');
  const present = parties.filter((p) => p.role === 'present');

  const partyList = (list: WizardParty[]) =>
    list.length === 0
      ? '— لا يوجد —'
      : list
          .map(
            (p, i) =>
              `${i + 1}. ${p.name}${p.address ? ` — ${p.address}` : ''}`
          )
          .join('\n');

  return [
    `أنت محامي مغربي تكتب وثيقة قانونية رسمية باللغة العربية الفصحى الإدارية.`,
    `النوع: ${docLabel}`,
    `المحكمة: ${court.name}${court.level ? ` (${court.level})` : ''}`,
    ``,
    `الموكل (المدعي/الطالب):`,
    `  • الاسم: ${client.full_name}`,
    `  • العنوان: ${client.address}`,
    client.cin ? `  • رقم البطاقة: ${client.cin}` : '',
    ``,
    `ضد:`,
    partyList(against),
    present.length > 0 ? `\nبحضور:\n${partyList(present)}` : '',
    ``,
    `موضوع الدعوى: ${c.subject}`,
    `نوع الدعوى: ${c.type}`,
    ``,
    `الوقائع كما يصفها الموكل (صياغة أولية يجب تنقيحها وصياغتها قانونيا):`,
    c.facts,
    ``,
    c.claims ? `الطلبات الأولية للموكل:\n${c.claims}` : '',
    c.legal_basis ? `\nمراجع قانونية أشار إليها الموكل:\n${c.legal_basis}` : '',
    ``,
    `المطلوب منك: أعد لي الإجابة بصيغة JSON صارمة (بدون أي شرح خارج JSON) بهذا الشكل بالضبط:`,
    `{`,
    `  "facts": "نص الوقائع المصاغ قانونيا بأسلوب احترافي، مرقم بالنقاط (أولا، ثانيا، ثالثا...)، يستعمل الصياغة القانونية المغربية المعتادة",`,
    `  "legal_basis": "الأساس القانوني — استشهد بالفصول والقوانين المغربية ذات الصلة (ق ل ع، ق م م، ق ج، ق م ج...) مع رقم الفصل، مرقم بالنقاط",`,
    `  "prayer": "الطلبات — صياغة دقيقة للطلبات النهائية تبدأ بـ 'حيث إن...' وتنتهي بـ 'لهذه الأسباب يلتمس الموكل من سيادتكم التفضل بـ:' ثم قائمة مرقمة بالطلبات"`,
    `}`,
    ``,
    `قواعد الكتابة:`,
    `- لا تستعمل عبارات مثل "هذا المقال" أو "هذه المذكرة" — اكتب بصيغة الموكل مباشرة.`,
    `- لا تذكر اسم المحامي أو ترويسته (سيضافان تلقائيا).`,
    `- لا تكرر بيانات الأطراف في النص (موجودة في الترويسة).`,
    `- استعمل صيغة الغائب للموكل ("الموكل"، "العارض"، "الطالب").`,
    `- النص العربي فقط، لا فرنسية إلا للأسماء الأجنبية الضرورية.`,
  ]
    .filter(Boolean)
    .join('\n');
}

// ── AI draft fetcher ───────────────────────────────────────────────

interface RagDocResponse {
  // Actual backend field (server/routes/rag.ts → res.json({ document, ... }))
  document?: string;
  // Defensive fallbacks for any future shape changes
  content?: string;
  draft?: string;
  result?: string;
  text?: string;
  message?: string;
}

/**
 * Try to extract a valid JSON object from a noisy AI reply.
 * Walks each '{' and finds the matching '}' (brace balance), then attempts
 * JSON.parse. Returns the first parseable object whose shape looks like
 * AiDraftedSections (has facts/legal_basis/prayer keys), or null.
 */
function extractJsonSections(raw: string): Partial<AiDraftedSections> | null {
  const KEYS = ['facts', 'legal_basis', 'prayer'];
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== '{') continue;
    let depth = 0;
    let inString = false;
    let escape = false;
    for (let j = i; j < raw.length; j++) {
      const ch = raw[j];
      if (escape) { escape = false; continue; }
      if (ch === '\\') { escape = true; continue; }
      if (ch === '"') { inString = !inString; continue; }
      if (inString) continue;
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          const candidate = raw.slice(i, j + 1);
          try {
            const parsed = JSON.parse(candidate);
            if (parsed && typeof parsed === 'object' && KEYS.some((k) => k in parsed)) {
              return parsed as Partial<AiDraftedSections>;
            }
          } catch {
            // try next '{'
          }
          break;
        }
      }
    }
  }
  return null;
}

/**
 * Call the existing /api/rag/generate-doc endpoint in non-streaming mode
 * and parse the JSON response from the AI.
 */
export async function fetchAiDraft(input: BuildDocInput): Promise<AiDraftedSections> {
  const brief = buildAiPrompt(input);
  const docLabel = DOC_TYPE_LABEL_AR[input.doc_type];

  const resp = await apiPost<RagDocResponse>('/api/rag/generate-doc', {
    docType: docLabel,
    brief,
    clientInfo: { name: input.client.full_name, cin: input.client.cin || '' },
    caseDetails: { caseType: input.case.type, court: input.court.name },
  });

  const raw =
    resp?.document ||
    resp?.content ||
    resp?.draft ||
    resp?.result ||
    resp?.text ||
    resp?.message ||
    '';

  if (!raw) {
    throw new Error('لم يتم استلام رد من الذكاء الاصطناعي');
  }

  const parsed = extractJsonSections(raw);
  if (parsed) {
    return {
      facts: (parsed.facts || '').trim(),
      legal_basis: (parsed.legal_basis || '').trim(),
      prayer: (parsed.prayer || '').trim(),
    };
  }

  // Fallback: AI returned prose without JSON envelope — treat as facts
  return {
    facts: raw.trim(),
    legal_basis: '',
    prayer: '',
  };
}

// ── Case-aware draft fetcher ───────────────────────────────────────

export interface CaseAwareContextSummary {
  vault_docs_count: number;
  vault_docs_used: number;
  prev_memos_count: number;
  prev_memos_used: number;
  procedures_count: number;
  opponents_count: number;
  rulings_attached: boolean;
  context_chars: number;
}

interface CaseAwareResponse {
  document?: string;
  contextSummary?: CaseAwareContextSummary;
  saved_id?: string | null;
}

export interface CaseAwareDraftResult extends AiDraftedSections {
  contextSummary?: CaseAwareContextSummary;
  saved_id?: string | null;
  rawContent: string;
}

/**
 * Call the case-aware endpoint that loads vault OCR + previous memos +
 * procedures from the DB and uses doc-type-specific scope rules.
 * Returns parsed JSON sections plus the context summary the backend used.
 */
export async function fetchCaseAwareDraft(input: BuildDocInput): Promise<CaseAwareDraftResult> {
  if (!input.case_id) {
    throw new Error('case_id مطلوب لاستعمال الذكاء الواعي بالملف');
  }

  const resp = await apiPost<CaseAwareResponse>('/api/rag/case-aware-doc', {
    case_id: input.case_id,
    doc_type: input.doc_type,
    user_instruction: input.user_instruction || '',
    opponent_memo: input.opponent_memo || '',
    court: { name: input.court.name, level: input.court.level },
    save_to_case: input.save_to_case ?? true,
  });

  const raw = resp?.document || '';
  if (!raw) throw new Error('لم يتم استلام رد من الذكاء الاصطناعي');

  const parsed = extractJsonSections(raw);
  const sections: AiDraftedSections = parsed
    ? {
        facts: (parsed.facts || '').trim(),
        legal_basis: (parsed.legal_basis || '').trim(),
        prayer: (parsed.prayer || '').trim(),
      }
    : { facts: raw.trim(), legal_basis: '', prayer: '' };

  return {
    ...sections,
    contextSummary: resp?.contextSummary,
    saved_id: resp?.saved_id ?? null,
    rawContent: raw,
  };
}

// ── Word builder ───────────────────────────────────────────────────

const ARABIC_FONT = 'Traditional Arabic';
const FONT_SIZE = 26; // 13pt
const HEADING_SIZE = 32; // 16pt

function arRun(text: string, opts: { bold?: boolean; size?: number } = {}): TextRun {
  return new TextRun({
    text,
    font: ARABIC_FONT,
    size: opts.size ?? FONT_SIZE,
    bold: opts.bold ?? false,
    rightToLeft: true,
  });
}

function arPara(
  text: string,
  opts: { bold?: boolean; size?: number; alignment?: (typeof AlignmentType)[keyof typeof AlignmentType]; spacingBefore?: number; spacingAfter?: number } = {}
): Paragraph {
  return new Paragraph({
    bidirectional: true,
    alignment: opts.alignment ?? AlignmentType.RIGHT,
    spacing: { before: opts.spacingBefore ?? 60, after: opts.spacingAfter ?? 60, line: 360 },
    children: [arRun(text, { bold: opts.bold, size: opts.size })],
  });
}

function multilineParas(text: string): Paragraph[] {
  if (!text || !text.trim()) return [arPara('—')];
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => arPara(line));
}

function partyBlock(parties: WizardParty[], roleLabel: string): Paragraph[] {
  if (parties.length === 0) return [];
  const out: Paragraph[] = [
    arPara(roleLabel, { bold: true, spacingBefore: 200 }),
  ];
  parties.forEach((p, i) => {
    const lines: string[] = [`${i + 1}. ${p.name}`];
    if (p.address) lines.push(`   الساكن(ة) بـ: ${p.address}`);
    if (p.phone) lines.push(`   الهاتف: ${p.phone}`);
    lines.forEach((ln) => out.push(arPara(ln)));
  });
  return out;
}

function todayArabic(): string {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

/**
 * Build & download the Word document for a legal piece.
 */
export async function generateLegalDocx(
  input: BuildDocInput,
  draft: AiDraftedSections
): Promise<void> {
  const docLabel = DOC_TYPE_LABEL_AR[input.doc_type];
  const lh = input.letterhead.letterhead_structure || null;

  const headerParas: Paragraph[] = lh ? buildHeaderParagraphs(lh) : [];
  const footerParas: Paragraph[] = lh ? buildFooterParagraphs(lh) : [];
  const margins = lh
    ? getPageMargins(lh)
    : { top: 1100, right: 1100, bottom: 1100, left: 1100 };
  const fontInfo = lh ? getDefaultFont(lh) : { font: ARABIC_FONT, size: FONT_SIZE };

  const bodyParas: Paragraph[] = [];

  // Letterhead body header (top of doc)
  bodyParas.push(...headerParas);

  // Title block: "إلى السيد رئيس..."
  bodyParas.push(
    arPara(`إلى السيد رئيس ${input.court.name}`, {
      bold: true,
      size: HEADING_SIZE,
      alignment: AlignmentType.CENTER,
      spacingBefore: 240,
      spacingAfter: 120,
    })
  );

  // Doc-type centered title
  bodyParas.push(
    arPara(docLabel, {
      bold: true,
      size: HEADING_SIZE,
      alignment: AlignmentType.CENTER,
      spacingBefore: 60,
      spacingAfter: 240,
    })
  );

  // Client (Petitioner) block
  bodyParas.push(arPara('من طرف:', { bold: true, spacingBefore: 120 }));
  bodyParas.push(arPara(input.client.full_name, { bold: true }));
  if (input.client.address) bodyParas.push(arPara(`الساكن(ة) بـ: ${input.client.address}`));
  if (input.client.phone) bodyParas.push(arPara(`الهاتف: ${input.client.phone}`));
  if (input.client.cin) bodyParas.push(arPara(`الحامل(ة) للبطاقة الوطنية رقم: ${input.client.cin}`));

  // Against block
  const against = input.parties.filter((p) => p.role === 'against');
  const present = input.parties.filter((p) => p.role === 'present');
  bodyParas.push(...partyBlock(against, 'ضد:'));
  bodyParas.push(...partyBlock(present, 'بحضور:'));

  // Subject
  bodyParas.push(
    arPara(`الموضوع: ${input.case.subject}`, {
      bold: true,
      spacingBefore: 240,
      spacingAfter: 120,
    })
  );

  // AI sections
  bodyParas.push(arPara('الوقائع:', { bold: true, spacingBefore: 240, size: HEADING_SIZE }));
  bodyParas.push(...multilineParas(draft.facts));

  if (draft.legal_basis.trim()) {
    bodyParas.push(arPara('الأساس القانوني:', { bold: true, spacingBefore: 240, size: HEADING_SIZE }));
    bodyParas.push(...multilineParas(draft.legal_basis));
  }

  if (draft.prayer.trim()) {
    bodyParas.push(arPara('لهذه الأسباب:', { bold: true, spacingBefore: 240, size: HEADING_SIZE }));
    bodyParas.push(...multilineParas(draft.prayer));
  }

  // Signature
  const sigCity = input.letterhead.city || input.court.city || '';
  bodyParas.push(
    arPara(`حرر بـ ${sigCity || '...'} في ${todayArabic()}`, {
      spacingBefore: 360,
      alignment: AlignmentType.LEFT,
    })
  );
  bodyParas.push(
    arPara(`المحامي: ${input.letterhead.lawyer_name || ''}`, {
      bold: true,
      alignment: AlignmentType.LEFT,
      spacingBefore: 120,
    })
  );

  // Footer paragraphs (if any from letterhead)
  bodyParas.push(...footerParas);

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: fontInfo.font || ARABIC_FONT,
            size: fontInfo.size || FONT_SIZE,
            rightToLeft: true,
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            margin: margins,
          },
        },
        children: bodyParas,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeName = `${docLabel}_${input.client.full_name}_${todayArabic().replace(/\//g, '-')}.docx`;
  saveAs(blob, safeName);
}

// Avoid unused import warning for HeightRule (kept for future table extensions)
void HeightRule;
