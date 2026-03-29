/**
 * FeeStatementPreview.tsx
 * معاينة بيان الأتعاب — نفس تصميم InvoicePreview.tsx حرفياً
 * (NAVY/GOLD، A4، شريط أدوات ثابت، خط IBMPlex + Amiri)
 */

import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Loader2, ArrowRight, Download, Printer, FileText, FileDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatDateArabic, numberToArabicWords } from '@/lib/formatters';
import type { FeeStatementRecord } from '@/hooks/useFeeStatements';

const fmt = (n: number) =>
  n.toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const NAVY = '#1a2a44';
const GOLD = '#c5a059';

const SELECT = '*, clients(full_name, cin, phone), cases(title, case_number, court, case_type), letterheads(lawyer_name, name_fr, title_ar, title_fr, bar_name_ar, bar_name_fr, address, city, phone, email, header_data, template_path), fee_statement_items(*), fee_statement_cases(*, cases(title, case_number, court, case_type))';

/* ── French date ─────────────────────────────────────── */
function dateFr(d: string): string {
  try { return new Date(d).toLocaleDateString('fr-MA', { year: 'numeric', month: 'long', day: 'numeric' }); }
  catch { return d; }
}

/* ─────────────────────────────────────────────────────── */
const FeeStatementPreview = () => {
  const { id } = useParams<{ id: string }>();
  const [loading, setLoading]               = useState(true);
  const [statement, setStatement]           = useState<FeeStatementRecord | null>(null);
  const [downloading, setDownloading]       = useState(false);
  const [downloadingDocx, setDownloadingDocx] = useState(false);

  useEffect(() => {
    if (!id) return;
    supabase
      .from('fee_statements')
      .select(SELECT)
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => {
        setStatement(data as unknown as FeeStatementRecord);
        setLoading(false);
      });
  }, [id]);

  const handleDownloadPdf = async () => {
    if (!statement) return;
    setDownloading(true);
    try {
      const { downloadFeeStatementPdf } = await import('@/lib/dynamic-pdf-downloads');
      await downloadFeeStatementPdf(statement);
    } finally { setDownloading(false); }
  };

  const handleDownloadDocx = async () => {
    if (!statement) return;
    setDownloadingDocx(true);
    try {
      const { exportFeeStatementDocx } = await import('@/lib/export-fee-statement-docx');
      await exportFeeStatementDocx(statement);
    } finally { setDownloadingDocx(false); }
  };

  /* ── Loading ── */
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen" style={{ background: '#f4f1eb' }}>
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin" style={{ color: NAVY }} />
          <span className="text-sm" style={{ color: '#646464' }}>جاري تحميل بيان الأتعاب...</span>
        </div>
      </div>
    );
  }

  /* ── Not found ── */
  if (!statement) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4" dir="rtl" style={{ background: '#f4f1eb' }}>
        <FileText className="h-16 w-16 opacity-20" style={{ color: NAVY }} />
        <p className="text-lg font-medium" style={{ color: NAVY }}>بيان الأتعاب غير موجود</p>
        <Link to="/dashboard/billing" className="text-sm underline" style={{ color: GOLD }}>
          العودة للفوترة
        </Link>
      </div>
    );
  }

  /* ── Data extraction ── */
  const lh          = statement.letterheads;
  const lawyerName  = lh?.lawyer_name || '—';
  const nameFr      = lh?.name_fr     || '';
  const titleAr     = [lh?.title_ar, lh?.bar_name_ar ? `لدى ${lh.bar_name_ar}` : ''].filter(Boolean).join(' ');
  const titleFr     = [lh?.title_fr, lh?.bar_name_fr ? `près ${lh.bar_name_fr}` : ''].filter(Boolean).join(' ');
  const city        = lh?.city || '';

  const contactParts: string[] = [];
  if (lh?.address) contactParts.push(lh.city ? `${lh.address}، ${lh.city}` : lh.address);
  if (lh?.phone)   contactParts.push(`هاتف: ${lh.phone}`);
  if (lh?.email)   contactParts.push(lh.email);

  const dateAr  = formatDateArabic(statement.created_at, { year: 'numeric', month: 'long', day: 'numeric' });
  const dateFrStr = dateFr(statement.created_at);

  const clientName    = statement.clients?.full_name || '—';
  const totalAmount   = Number(statement.total_amount  || 0);
  const lawyerFeesHT  = Number(statement.lawyer_fees   || 0);
  const taxAmount     = Number(statement.tax_amount     || 0);
  const taxRate       = Number(statement.tax_rate       || 0);

  const allItems      = statement.fee_statement_items ?? [];
  const totalExpenses = allItems.reduce((s, i) => s + Number(i.amount), 0);

  const hasCaseBlocks = (statement.fee_statement_cases?.length ?? 0) > 0;
  const caseCount     = statement.fee_statement_cases?.length || (statement.case_id ? 1 : 0);

  /* ── Info table rows ── */
  const infoRows: { label: string; labelFr: string; value: string }[] = [];
  infoRows.push({ label: 'الموكل', labelFr: 'Client', value: clientName });
  if (statement.clients?.cin)           infoRows.push({ label: 'بطاقة التعريف', labelFr: 'CIN',               value: statement.clients.cin });
  if (statement.power_of_attorney_date) infoRows.push({ label: 'تاريخ الوكالة', labelFr: 'Date de procuration', value: formatDateArabic(statement.power_of_attorney_date, { year: 'numeric', month: 'long', day: 'numeric' }) });
  if (caseCount > 1)                    infoRows.push({ label: 'عدد الملفات',   labelFr: 'Nombre de dossiers', value: String(caseCount) });

  const firstCase = hasCaseBlocks ? statement.fee_statement_cases![0].cases : statement.cases;
  if (!hasCaseBlocks || caseCount === 1) {
    if (firstCase?.case_number) infoRows.push({ label: 'رقم الملف',   labelFr: 'N° Dossier', value: firstCase.case_number });
    if (firstCase?.court)       infoRows.push({ label: 'المحكمة',      labelFr: 'Tribunal',    value: firstCase.court });
    if (firstCase?.case_type)   infoRows.push({ label: 'طبيعة النزاع', labelFr: 'Nature',      value: firstCase.case_type });
  }

  /* ── Legal text ── */
  const legalText = `يشهد الأستاذ ${lawyerName}${city ? ` بهيئة المحامين بـ${city}` : ''} بأنه تقدّم بخدماته القانونية إلى السيد(ة) ${clientName}، وأن مبلغ الأتعاب والمصاريف القضائية المستحقة يبلغ ${fmt(totalAmount)} درهماً مغربياً (${numberToArabicWords(totalAmount)})، ويُعتبر هذا البيان سنداً نهائياً بهذا المبلغ.`;

  return (
    <>
      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { background: white !important; margin: 0 !important; padding: 0 !important; }
          .a4-page { box-shadow: none !important; border-radius: 0 !important; margin: 0 !important; width: 210mm !important; min-height: 297mm !important; }
        }
        @font-face { font-family: 'Amiri'; src: url('/fonts/Amiri-Regular.ttf') format('truetype'); }
        @font-face { font-family: 'IBMPlex'; src: url('/fonts/IBMPlexSansArabic-Regular.ttf') format('truetype'); font-weight: 400; }
        @font-face { font-family: 'IBMPlex'; src: url('/fonts/IBMPlexSansArabic-Bold.ttf') format('truetype'); font-weight: 700; }
        .doc-font { font-family: 'IBMPlex', 'IBM Plex Sans Arabic', sans-serif; }
        .amiri { font-family: 'Amiri', serif; }
        .num { font-variant-numeric: tabular-nums; }
      `}</style>

      <div className="min-h-screen pb-16 doc-font" style={{ background: 'linear-gradient(160deg, #e9e5dc 0%, #f4f1eb 100%)' }}>

        {/* ── Sticky action bar — identical to InvoicePreview ── */}
        <div className="no-print sticky top-0 z-50 backdrop-blur-md border-b"
          style={{ background: 'rgba(26,42,68,0.94)', borderColor: 'rgba(197,160,89,0.25)' }}>
          <div className="max-w-[210mm] mx-auto px-4 py-2.5 flex items-center justify-between" dir="rtl">
            <Link to="/dashboard/billing"
              className="text-sm flex items-center gap-2 transition-opacity hover:opacity-75"
              style={{ color: GOLD }}>
              <ArrowRight className="h-4 w-4" />
              العودة للفوترة
            </Link>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => window.print()}
                className="gap-1.5 text-white/80 hover:text-white hover:bg-white/10">
                <Printer className="h-3.5 w-3.5" /> طباعة
              </Button>
              <Button variant="ghost" size="sm" onClick={handleDownloadDocx} disabled={downloadingDocx}
                className="gap-1.5 text-white/80 hover:text-white hover:bg-white/10">
                {downloadingDocx ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
                Word
              </Button>
              <Button size="sm" onClick={handleDownloadPdf} disabled={downloading}
                className="gap-1.5 font-medium"
                style={{ backgroundColor: GOLD, color: NAVY }}>
                {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                PDF
              </Button>
            </div>
          </div>
        </div>

        {/* ── A4 page ── */}
        <div className="max-w-[210mm] mx-auto mt-8 px-2 sm:px-0">
          <div className="a4-page bg-white relative" dir="rtl"
            style={{
              minHeight: '297mm',
              boxShadow: '0 20px 60px rgba(26,42,68,0.18), 0 4px 16px rgba(0,0,0,0.06)',
            }}>

            {/* Outer frame (navy) */}
            <div className="absolute pointer-events-none"
              style={{ inset: '8mm', border: `1px solid ${NAVY}` }} />
            {/* Inner frame (gold) */}
            <div className="absolute pointer-events-none"
              style={{ inset: '10.5mm', border: `0.5px solid ${GOLD}` }} />

            {/* Content */}
            <div className="relative" style={{ padding: '12mm 14mm 10mm' }}>

              {/* ══ HEADER — navy band ══ */}
              <header style={{ background: NAVY, marginInline: '-2mm', padding: '0 8mm 0' }}>
                <div style={{ paddingTop: '5mm', paddingBottom: '4mm', textAlign: 'center' }}>
                  <p className="doc-font" style={{ fontSize: 9, color: GOLD, letterSpacing: '0.08em', marginBottom: 4 }}>
                    {nameFr ? 'الأستاذ  /  Maître' : 'الأستاذ'}
                  </p>
                  <h1 className="amiri" style={{ fontSize: 28, color: '#e8d6a8', lineHeight: 1.2, marginBottom: 2 }}>
                    {lawyerName}
                  </h1>
                  {nameFr && (
                    <p className="doc-font" style={{ fontSize: 10, color: '#c0ccd8', letterSpacing: '0.06em', marginBottom: 4 }}>
                      {nameFr}
                    </p>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, margin: '4px 0' }}>
                    <span style={{ width: 36, height: 1, background: `linear-gradient(90deg, transparent, ${GOLD})` }} />
                    <span style={{ width: 6, height: 6, border: `1px solid ${GOLD}`, transform: 'rotate(45deg)', display: 'inline-block' }} />
                    <span style={{ width: 36, height: 1, background: `linear-gradient(270deg, transparent, ${GOLD})` }} />
                  </div>
                  {titleAr && (
                    <p className="doc-font" style={{ fontSize: 8.5, color: '#b4c1d0', marginTop: 3 }}>{titleAr}</p>
                  )}
                  {titleFr && (
                    <p className="doc-font" style={{ fontSize: 7, color: '#96a3b3', marginTop: 2 }}>{titleFr}</p>
                  )}
                  {contactParts.length > 0 && (
                    <p className="doc-font" style={{ fontSize: 7, color: '#8494a8', marginTop: 4 }}>
                      {contactParts.join('  ·  ')}
                    </p>
                  )}
                </div>
                <div style={{ height: 1, background: GOLD }} />
                <div style={{ height: '0.5px', background: 'rgba(197,160,89,0.35)', marginBottom: -0.5 }} />
              </header>

              {/* ══ DOCUMENT TITLE ══ */}
              <section style={{ textAlign: 'center', padding: '6mm 0 4mm' }}>
                <h2 className="amiri" style={{ fontSize: 22, color: NAVY, marginBottom: 3 }}>
                  بيان الأتعاب
                </h2>
                <p className="doc-font" style={{ fontSize: 8.5, color: '#969696', letterSpacing: '0.12em' }}>
                  Note d'honoraires et de débours
                </p>
                {/* Statement number */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8 }}>
                  <span style={{ width: 24, height: '0.5px', background: GOLD }} />
                  <span className="doc-font num" style={{
                    fontSize: 7.5, color: '#646464', padding: '2px 10px',
                    background: '#f8f6f0', border: `0.5px solid ${GOLD}`, borderRadius: 3,
                  }} dir="ltr">
                    {statement.statement_number}
                  </span>
                  <span style={{ width: 24, height: '0.5px', background: GOLD }} />
                </div>
                {/* Date */}
                <p className="doc-font" style={{ fontSize: 8, color: '#969696', marginTop: 6 }}>
                  {city ? `${city}، ` : ''}{dateAr}
                  {dateFrStr && <span style={{ color: '#b0b0b0', marginRight: 6, direction: 'ltr', display: 'inline-block' }}>— {dateFrStr}</span>}
                </p>
              </section>

              {/* ══ INFO TABLE ══ */}
              {infoRows.length > 0 && (
                <section style={{ marginBottom: '5mm' }}>
                  <div style={{ border: `0.5px solid #ddd9d0`, borderRadius: 3, overflow: 'hidden' }}>
                    {infoRows.map((row, i) => (
                      <div key={i} style={{
                        display: 'flex', alignItems: 'center',
                        minHeight: 34,
                        background: i % 2 === 0 ? '#faf9f6' : 'white',
                        borderBottom: i < infoRows.length - 1 ? '0.5px solid #ddd9d0' : 'none',
                        borderRight: `3px solid ${GOLD}`,
                      }}>
                        <div style={{ flexShrink: 0, width: 130, padding: '4px 12px' }}>
                          <span className="doc-font" style={{ fontSize: 7.5, color: GOLD, display: 'block', fontWeight: 700 }}>
                            {row.label}
                          </span>
                          <span className="doc-font" style={{ fontSize: 6, color: '#b0b0b0', display: 'block' }}>
                            {row.labelFr}
                          </span>
                        </div>
                        <span className="doc-font" style={{ fontSize: 11, color: '#1e1e1e', padding: '4px 8px' }}>
                          {row.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* ══ CASES DETAIL (multi-case) ══ */}
              {hasCaseBlocks && (
                <section style={{ marginBottom: '5mm' }}>
                  <div style={{ border: `0.5px solid #ddd9d0`, borderRadius: 3, overflow: 'hidden' }}>

                    {/* Table header */}
                    <div style={{
                      display: 'flex', background: NAVY, padding: '5px 12px',
                    }}>
                      <span className="doc-font" style={{ flex: '1 1 50%', fontSize: 7.5, color: GOLD, fontWeight: 700 }}>الملف / Dossier</span>
                      <span className="doc-font" style={{ flex: '0 0 25%', fontSize: 7.5, color: GOLD, fontWeight: 700, textAlign: 'left', direction: 'ltr' }}>الأتعاب HT</span>
                      <span className="doc-font" style={{ flex: '0 0 25%', fontSize: 7.5, color: GOLD, fontWeight: 700, textAlign: 'left', direction: 'ltr' }}>المصاريف</span>
                    </div>

                    {statement.fee_statement_cases!.map((fc, idx) => {
                      const fcItems    = allItems.filter(i => i.case_id === fc.case_id);
                      const fcExpenses = fcItems.reduce((s, i) => s + Number(i.amount), 0);
                      const fcFees     = Number(fc.lawyer_fees);
                      const bg         = idx % 2 === 0 ? '#faf9f6' : 'white';
                      return (
                        <div key={fc.id}>
                          {/* Case header row */}
                          <div style={{
                            display: 'flex', alignItems: 'center',
                            background: '#f0ede6', padding: '5px 12px',
                            borderBottom: '0.5px solid #ddd9d0',
                            borderRight: `3px solid ${GOLD}`,
                          }}>
                            <span className="doc-font" style={{ flex: '1 1 50%', fontSize: 8, fontWeight: 700, color: NAVY }}>
                              {fc.cases?.case_number && <span dir="ltr" style={{ marginLeft: 6 }}>[{fc.cases.case_number}]</span>}
                              {fc.cases?.title && <span>{fc.cases.title}</span>}
                            </span>
                            <span className="doc-font" style={{ flex: '1', fontSize: 7, color: '#969696', direction: 'ltr' }}>
                              {fc.cases?.court}
                            </span>
                          </div>
                          {/* Lawyer fees row */}
                          <div style={{
                            display: 'flex', alignItems: 'center',
                            background: bg, padding: '4px 12px',
                            borderBottom: '0.5px solid #eee9e0',
                          }}>
                            <span className="doc-font" style={{ flex: '1 1 50%', fontSize: 7.5, color: '#1e1e1e' }}>
                              أتعاب المحاماة HT{' '}
                              <span style={{ color: '#b0b0b0', fontSize: 6.5 }}>Honoraires d'avocat</span>
                            </span>
                            <span className="doc-font num" style={{ flex: '0 0 25%', fontSize: 8, color: fcFees > 0 ? '#1e1e1e' : '#c0c0c0', direction: 'ltr' }}>
                              {fcFees > 0 ? fmt(fcFees) : '—'}
                            </span>
                            <span className="doc-font" style={{ flex: '0 0 25%', fontSize: 8, color: '#c0c0c0', direction: 'ltr' }}>—</span>
                          </div>
                          {/* Expense items */}
                          {fcItems.map((item, ii) => (
                            <div key={item.id} style={{
                              display: 'flex', alignItems: 'center',
                              background: ii % 2 === 0 ? '#fdfcfa' : '#f6f3ee',
                              padding: '3px 12px 3px 18px',
                              borderBottom: '0.5px solid #eee9e0',
                            }}>
                              <span className="doc-font" style={{ flex: '1 1 50%', fontSize: 7, color: '#646464' }}>
                                <span style={{ color: GOLD, marginLeft: 4 }}>·</span> {item.description}
                              </span>
                              <span className="doc-font" style={{ flex: '0 0 25%', fontSize: 7, color: '#c0c0c0', direction: 'ltr' }}>—</span>
                              <span className="doc-font num" style={{ flex: '0 0 25%', fontSize: 7, color: '#646464', direction: 'ltr' }}>
                                {fmt(Number(item.amount))}
                              </span>
                            </div>
                          ))}
                          {/* Subtotal */}
                          <div style={{
                            display: 'flex', alignItems: 'center',
                            background: '#f0ede6', padding: '4px 12px',
                            borderBottom: '0.5px solid #ddd9d0',
                          }}>
                            <span className="doc-font" style={{ flex: '1 1 50%', fontSize: 7.5, fontWeight: 700, color: NAVY }}>
                              إجمالي الملف <span style={{ fontWeight: 400, color: '#969696', fontSize: 6.5 }}>Sous-total</span>
                            </span>
                            <span className="doc-font num" style={{ flex: '0 0 25%', fontSize: 8, fontWeight: 700, color: NAVY, direction: 'ltr' }}>
                              {fmt(fcFees)}
                            </span>
                            <span className="doc-font num" style={{ flex: '0 0 25%', fontSize: 8, fontWeight: 700, color: NAVY, direction: 'ltr' }}>
                              {fmt(fcExpenses)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* ══ ITEMS (single-case / no case blocks) ══ */}
              {!hasCaseBlocks && allItems.length > 0 && (
                <section style={{ marginBottom: '5mm' }}>
                  <div style={{ border: `0.5px solid #ddd9d0`, borderRadius: 3, overflow: 'hidden' }}>
                    <div style={{ background: NAVY, padding: '5px 12px', display: 'flex' }}>
                      <span className="doc-font" style={{ flex: 1, fontSize: 7.5, color: GOLD, fontWeight: 700 }}>البيان / Désignation</span>
                      <span className="doc-font" style={{ fontSize: 7.5, color: GOLD, fontWeight: 700, direction: 'ltr' }}>المبلغ</span>
                    </div>
                    {lawyerFeesHT > 0 && (
                      <div style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        background: '#faf9f6', padding: '5px 12px',
                        borderBottom: '0.5px solid #eee9e0', borderRight: `3px solid ${GOLD}`,
                      }}>
                        <span className="doc-font" style={{ fontSize: 8, color: '#1e1e1e' }}>
                          أتعاب المحاماة HT <span style={{ color: '#b0b0b0', fontSize: 6.5 }}>Honoraires d'avocat</span>
                        </span>
                        <span className="doc-font num" style={{ fontSize: 9, color: '#1e1e1e', direction: 'ltr' }}>
                          {fmt(lawyerFeesHT)}
                        </span>
                      </div>
                    )}
                    {allItems.map((item, i) => (
                      <div key={item.id} style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        background: i % 2 === 0 ? 'white' : '#faf9f6',
                        padding: '4px 12px',
                        borderBottom: i < allItems.length - 1 ? '0.5px solid #eee9e0' : 'none',
                        borderRight: `3px solid ${GOLD}`,
                      }}>
                        <span className="doc-font" style={{ fontSize: 8, color: '#1e1e1e' }}>
                          <span style={{ color: GOLD, marginLeft: 4 }}>·</span> {item.description}
                        </span>
                        <span className="doc-font num" style={{ fontSize: 9, color: '#1e1e1e', direction: 'ltr' }}>
                          {fmt(Number(item.amount))}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* ══ FINANCIAL SUMMARY CARD ══ */}
              <section style={{ margin: '5mm 0 4mm' }}>
                <div style={{
                  background: `linear-gradient(135deg, ${NAVY}, #243550)`,
                  borderRadius: 4, overflow: 'hidden',
                }}>

                  {/* Sub-rows: HT + Expenses + TVA */}
                  <div style={{ display: 'flex', flexDirection: 'column', padding: '8px 16px 4px', gap: 4 }}>

                    {lawyerFeesHT > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className="doc-font" style={{ fontSize: 8, color: 'rgba(255,255,255,0.55)' }}>
                          الأتعاب HT <span style={{ fontSize: 6.5 }}>Honoraires HT</span>
                        </span>
                        <span className="doc-font num" style={{ fontSize: 9, color: 'rgba(255,255,255,0.75)', direction: 'ltr' }}>
                          {fmt(lawyerFeesHT)} MAD
                        </span>
                      </div>
                    )}

                    {totalExpenses > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className="doc-font" style={{ fontSize: 8, color: 'rgba(255,255,255,0.55)' }}>
                          المصاريف القضائية <span style={{ fontSize: 6.5 }}>Débours</span>
                        </span>
                        <span className="doc-font num" style={{ fontSize: 9, color: 'rgba(255,255,255,0.75)', direction: 'ltr' }}>
                          {fmt(totalExpenses)} MAD
                        </span>
                      </div>
                    )}

                    {taxAmount > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className="doc-font" style={{ fontSize: 8, color: 'rgba(255,255,255,0.45)' }}>
                          TVA {taxRate}%
                        </span>
                        <span className="doc-font num" style={{ fontSize: 9, color: 'rgba(255,255,255,0.55)', direction: 'ltr' }}>
                          {fmt(taxAmount)} MAD
                        </span>
                      </div>
                    )}

                  </div>

                  {/* Total TTC */}
                  <div style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '10px 16px', flexWrap: 'wrap', gap: 6,
                    borderTop: '0.5px solid rgba(197,160,89,0.3)',
                  }}>
                    <div>
                      <p className="doc-font" style={{ fontSize: 8, color: GOLD, marginBottom: 2, fontWeight: 700 }}>المجموع الإجمالي TTC</p>
                      <p className="doc-font" style={{ fontSize: 6.5, color: 'rgba(255,255,255,0.4)' }}>Total toutes taxes comprises</p>
                    </div>
                    <p className="amiri num" dir="ltr" style={{ fontSize: 28, color: 'white' }}>
                      {fmt(totalAmount)}{' '}
                      <span style={{ fontSize: 14, color: GOLD }}>MAD</span>
                    </p>
                  </div>

                  {/* Amount in words */}
                  <div style={{ background: 'rgba(197,160,89,0.1)', borderTop: '0.5px solid rgba(197,160,89,0.2)', padding: '5px 16px' }}>
                    <p className="doc-font" style={{ fontSize: 7.5, color: 'rgba(255,255,255,0.65)' }}>
                      المبلغ بالحروف: {numberToArabicWords(totalAmount)}
                    </p>
                  </div>
                </div>
              </section>

              {/* ══ NOTES ══ */}
              {statement.notes && (
                <section style={{ margin: '4mm 0', borderTop: '0.5px solid #e8e4dc', paddingTop: '3mm' }}>
                  <div style={{
                    background: '#faf9f6', border: `0.5px solid #ddd9d0`,
                    borderRight: `3px solid ${GOLD}`, borderRadius: 3, padding: '6px 12px',
                  }}>
                    <p className="doc-font" style={{ fontSize: 7.5, color: '#969696', marginBottom: 2 }}>ملاحظات / Notes</p>
                    <p className="doc-font" style={{ fontSize: 9, color: '#1e1e1e', lineHeight: 1.7 }}>{statement.notes}</p>
                  </div>
                </section>
              )}

              {/* ══ LEGAL STATEMENT ══ */}
              <section style={{ margin: '4mm 0 5mm' }}>
                <div style={{
                  background: '#faf9f6',
                  border: `0.5px solid #ddd9d0`,
                  borderRight: `3px solid ${GOLD}`,
                  borderRadius: 3,
                  padding: '8px 12px',
                }}>
                  <p className="doc-font" style={{ fontSize: 9, color: '#1e1e1e', lineHeight: 1.9, textAlign: 'right' }}>
                    {legalText}
                  </p>
                </div>
              </section>

              {/* ══ DATE & SIGNATURE ══ */}
              <section style={{ marginTop: '8mm' }}>
                <div style={{ textAlign: 'right', marginBottom: '8mm' }}>
                  <p className="doc-font" style={{ fontSize: 8.5, color: '#646464', marginBottom: 4 }}>
                    حرر ب{city || '...'} في:
                  </p>
                  <p className="amiri" style={{ fontSize: 14, color: NAVY }}>{dateAr}</p>
                </div>

                <div style={{ textAlign: 'center' }}>
                  <p className="doc-font" style={{ fontSize: 10, fontWeight: 700, color: NAVY, marginBottom: 2 }}>التوقيع والختم</p>
                  <p className="doc-font" style={{ fontSize: 7, color: '#969696', marginBottom: 10 }}>Signature et cachet</p>
                  <div style={{
                    width: 180, height: 80, margin: '0 auto',
                    background: '#faf9f6',
                    border: `1px dashed ${GOLD}`,
                    borderRadius: 3,
                  }} />
                </div>
              </section>

              {/* ══ FOOTER ══ */}
              <footer style={{ position: 'absolute', bottom: '10mm', left: '14mm', right: '14mm', textAlign: 'center' }}>
                <div style={{ height: '0.5px', background: `linear-gradient(90deg, transparent, ${GOLD}, transparent)`, marginBottom: 4 }} />
                <p className="doc-font" style={{ fontSize: 6.5, color: '#b0b0b0' }}>
                  وثيقة صادرة إلكترونياً — Document généré électroniquement
                </p>
              </footer>

            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default FeeStatementPreview;
