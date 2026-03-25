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

const FeeStatementPreview = () => {
  const { id } = useParams<{ id: string }>();
  const [loading, setLoading] = useState(true);
  const [statement, setStatement] = useState<FeeStatementRecord | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadingDocx, setDownloadingDocx] = useState(false);

  useEffect(() => {
    if (!id) return;
    supabase
      .from('fee_statements')
      .select('*, clients(full_name, cin, phone), cases(title, case_number, court, case_type), letterheads(lawyer_name, name_fr, title_ar, title_fr, bar_name_ar, bar_name_fr, address, city, phone, email), fee_statement_items(*), fee_statement_cases(*, cases(title, case_number, court, case_type))')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => {
        setStatement(data as unknown as FeeStatementRecord);
        setLoading(false);
      });
  }, [id]);

  const handleDownload = async () => {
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

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen" style={{ background: '#f4f1eb' }}>
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin" style={{ color: NAVY }} />
          <span className="text-sm" style={{ color: '#646464' }}>جاري تحميل البيان...</span>
        </div>
      </div>
    );
  }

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

  const lh = statement.letterheads;
  const lawyerName = lh?.lawyer_name || '—';
  const nameFr = lh?.name_fr || '';
  const titleAr = [lh?.title_ar, lh?.bar_name_ar ? `لدى ${lh.bar_name_ar}` : ''].filter(Boolean).join(' ');
  const titleFr = [lh?.title_fr, lh?.bar_name_fr ? `près ${lh.bar_name_fr}` : ''].filter(Boolean).join(' ');
  const city = lh?.city || '';
  const contactParts: string[] = [];
  if (lh?.address) contactParts.push(lh.city ? `${lh.address}، ${lh.city}` : lh.address);
  if (lh?.phone) contactParts.push(`هاتف: ${lh.phone}`);
  if (lh?.email) contactParts.push(lh.email);

  const items = statement.fee_statement_items || [];
  const statementCases = statement.fee_statement_cases || [];
  const firstCase = statementCases[0]?.cases || statement.cases;
  const date = formatDateArabic(statement.created_at, { year: 'numeric', month: 'long', day: 'numeric' });

  const infoRows: { label: string; labelFr: string; value: string }[] = [];
  if (statement.clients?.full_name) infoRows.push({ label: 'الموكل', labelFr: 'Client', value: statement.clients.full_name });
  if (firstCase?.case_number) infoRows.push({ label: 'رقم الملف', labelFr: 'N° Dossier', value: firstCase.case_number });
  if (firstCase?.court) infoRows.push({ label: 'المحكمة', labelFr: 'Tribunal', value: firstCase.court });
  if (firstCase?.case_type) infoRows.push({ label: 'طبيعة النزاع', labelFr: 'Nature', value: firstCase.case_type });
  if (statement.clients?.cin) infoRows.push({ label: 'رقم ب.و', labelFr: 'CIN', value: statement.clients.cin || '' });
  if (statement.power_of_attorney_date) {
    infoRows.push({
      label: 'تاريخ الوكالة',
      labelFr: 'Date de procuration',
      value: formatDateArabic(statement.power_of_attorney_date, { year: 'numeric', month: 'long', day: 'numeric' }),
    });
  }

  const assignedOrphanIds = new Set<string>();
  const caseBlocks = statementCases.length > 0
    ? statementCases.map((sc, idx) => {
        const linkedItems = items.filter(item => item.case_id === sc.case_id);
        const orphanItems = idx === 0
          ? items.filter(item => !item.case_id && !assignedOrphanIds.has(item.id))
          : [];
        orphanItems.forEach(item => assignedOrphanIds.add(item.id));
        return { sc, caseItems: [...linkedItems, ...orphanItems] };
      })
    : [{ sc: null, caseItems: items }];

  return (
    <>
      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { background: white !important; margin: 0 !important; padding: 0 !important; }
          .a4-page { box-shadow: none !important; border-radius: 0 !important; margin: 0 !important; width: 210mm !important; min-height: 297mm !important; }
          .print-page-break { page-break-after: always; }
        }
        @font-face { font-family: 'Amiri'; src: url('/fonts/Amiri-Regular.ttf') format('truetype'); }
        @font-face { font-family: 'IBMPlex'; src: url('/fonts/IBMPlexSansArabic-Regular.ttf') format('truetype'); font-weight: 400; }
        @font-face { font-family: 'IBMPlex'; src: url('/fonts/IBMPlexSansArabic-Bold.ttf') format('truetype'); font-weight: 700; }
        .doc-font { font-family: 'IBMPlex', 'IBM Plex Sans Arabic', sans-serif; }
        .amiri { font-family: 'Amiri', serif; }
        .num { font-variant-numeric: tabular-nums; letter-spacing: 0.02em; }
      `}</style>

      <div className="min-h-screen pb-16 doc-font" style={{ background: 'linear-gradient(160deg, #e9e5dc 0%, #f4f1eb 100%)' }}>

        {/* ── Sticky action bar ── */}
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
              <Button size="sm" onClick={handleDownload} disabled={downloading}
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
                  {/* "الأستاذ" label */}
                  <p className="doc-font" style={{ fontSize: 9, color: GOLD, letterSpacing: '0.08em', marginBottom: 4 }}>
                    {nameFr ? 'الأستاذ  /  Maître' : 'الأستاذ'}
                  </p>
                  {/* Lawyer name */}
                  <h1 className="amiri" style={{ fontSize: 28, color: '#e8d6a8', lineHeight: 1.2, marginBottom: 2 }}>
                    {lawyerName}
                  </h1>
                  {/* French name */}
                  {nameFr && (
                    <p className="doc-font" style={{ fontSize: 10, color: '#c0ccd8', letterSpacing: '0.06em', marginBottom: 4 }}>
                      {nameFr}
                    </p>
                  )}
                  {/* Ornament */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, margin: '4px 0' }}>
                    <span style={{ width: 36, height: 1, background: `linear-gradient(90deg, transparent, ${GOLD})` }} />
                    <span style={{ width: 6, height: 6, border: `1px solid ${GOLD}`, transform: 'rotate(45deg)', display: 'inline-block' }} />
                    <span style={{ width: 36, height: 1, background: `linear-gradient(270deg, transparent, ${GOLD})` }} />
                  </div>
                  {/* Title AR */}
                  {titleAr && (
                    <p className="doc-font" style={{ fontSize: 8.5, color: '#b4c1d0', marginTop: 3 }}>{titleAr}</p>
                  )}
                  {/* Title FR */}
                  {titleFr && (
                    <p className="doc-font" style={{ fontSize: 7, color: '#96a3b3', marginTop: 2 }}>{titleFr}</p>
                  )}
                  {/* Contact */}
                  {contactParts.length > 0 && (
                    <p className="doc-font" style={{ fontSize: 7, color: '#8494a8', marginTop: 4 }}>
                      {contactParts.join('  ·  ')}
                    </p>
                  )}
                </div>
                {/* Gold separator */}
                <div style={{ height: 1, background: GOLD }} />
                <div style={{ height: '0.5px', background: 'rgba(197,160,89,0.35)', marginBottom: -0.5 }} />
              </header>

              {/* ══ DOCUMENT TITLE ══ */}
              <section style={{ textAlign: 'center', padding: '6mm 0 4mm' }}>
                <h2 className="amiri" style={{ fontSize: 22, color: NAVY, marginBottom: 3 }}>
                  بيان الأتعاب والمصاريف
                </h2>
                <p className="doc-font" style={{ fontSize: 8.5, color: '#969696', letterSpacing: '0.12em' }}>
                  Note d'honoraires et frais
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
              </section>

              {/* ══ CLIENT INFO TABLE ══ */}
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
                        <div style={{ flexShrink: 0, width: 120, padding: '4px 12px' }}>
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

              {/* ══ SERVICES TABLES (per case) ══ */}
              {caseBlocks.map((block, blockIdx) => {
                const { sc, caseItems } = block;
                const expTotal = caseItems.reduce((s, i) => s + Number(i.amount), 0);
                const lawyerFees = Number(sc?.lawyer_fees ?? statement.lawyer_fees);
                const subtotal = Number(sc?.subtotal ?? statement.subtotal);
                const taxRate = Number(sc?.tax_rate ?? statement.tax_rate);
                const taxAmount = Number(sc?.tax_amount ?? statement.tax_amount);
                const totalAmount = Number(sc?.total_amount ?? statement.total_amount);

                const summaryRows: { label: string; labelFr: string; value: number; strong?: boolean }[] = [
                  { label: 'الأتعاب المهنية', labelFr: 'Honoraires', value: lawyerFees },
                  { label: 'المصاريف والرسوم', labelFr: 'Frais et débours', value: expTotal },
                  { label: 'المجموع الصافي', labelFr: 'Sous-total HT', value: subtotal, strong: true },
                  ...(taxRate > 0 ? [{ label: `الضريبة (${taxRate}%)`, labelFr: `TVA (${taxRate}%)`, value: taxAmount }] : []),
                  { label: 'المجموع الكلي', labelFr: 'Total TTC', value: totalAmount, strong: true },
                ];

                return (
                  <section key={blockIdx} style={{ marginBottom: '5mm' }}>
                    {/* Multi-case label */}
                    {statementCases.length > 1 && sc && (
                      <div className="doc-font" style={{
                        background: NAVY, color: 'white', fontSize: 8.5,
                        textAlign: 'center', padding: '5px 12px', borderRadius: '3px 3px 0 0',
                      }}>
                        ملف {blockIdx + 1}: {sc.cases?.title || sc.cases?.case_number || '—'}
                      </div>
                    )}

                    {/* Table */}
                    <div style={{ border: `0.5px solid #ddd9d0`, borderRadius: statementCases.length > 1 && sc ? '0 0 3px 3px' : 3, overflow: 'hidden' }}>
                      {/* Header row */}
                      <div className="doc-font" style={{
                        display: 'flex', background: NAVY, color: 'white',
                        fontSize: 8, padding: '6px 12px', fontWeight: 700,
                      }}>
                        <span style={{ flex: 1, textAlign: 'right' }}>بيان الخدمات والمصاريف <span style={{ fontWeight: 400, opacity: 0.6 }}>/ Désignation</span></span>
                        <span className="num" style={{ width: 110, textAlign: 'left' }} dir="ltr">المبلغ (MAD)</span>
                      </div>

                      {/* Item rows */}
                      {caseItems.length === 0 ? (
                        <div className="doc-font" style={{ padding: '10px 12px', textAlign: 'center', fontSize: 9, color: '#969696' }}>
                          لا توجد بنود
                        </div>
                      ) : caseItems.map((item, i) => (
                        <div key={item.id} style={{
                          display: 'flex', alignItems: 'flex-start',
                          background: i % 2 === 0 ? '#faf9f6' : 'white',
                          borderTop: '0.5px solid #eee8e0',
                          padding: '7px 12px',
                          gap: 8,
                        }}>
                          <span className="doc-font" style={{ flex: 1, fontSize: 10, color: '#1e1e1e', textAlign: 'right', lineHeight: 1.5 }}>
                            {item.description || '—'}
                          </span>
                          <span className="doc-font num" style={{ width: 110, fontSize: 10, color: '#3a3a3a', textAlign: 'left' }} dir="ltr">
                            {fmt(Number(item.amount))}
                          </span>
                        </div>
                      ))}

                      {/* Summary rows */}
                      {summaryRows.map((row, ri) => (
                        <div key={ri} style={{
                          display: 'flex', alignItems: 'center',
                          background: row.strong ? '#f0eee8' : 'white',
                          borderTop: `${row.strong ? '1px' : '0.5px'} solid #ddd9d0`,
                          padding: '6px 12px',
                        }}>
                          <span className="doc-font" style={{
                            flex: 1, textAlign: 'right',
                            fontSize: row.strong ? 10 : 8.5,
                            fontWeight: row.strong ? 700 : 400,
                            color: row.strong ? NAVY : '#646464',
                          }}>
                            {row.label}
                            <span style={{ fontSize: 6.5, color: '#b0b0b0', fontWeight: 400, marginRight: 4 }}>
                              {' / '}{row.labelFr}
                            </span>
                          </span>
                          <span className="doc-font num" style={{
                            width: 110, textAlign: 'left',
                            fontSize: row.strong ? 11 : 9.5,
                            fontWeight: row.strong ? 700 : 400,
                            color: row.strong ? NAVY : '#3a3a3a',
                          }} dir="ltr">
                            {fmt(row.value)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}

              {/* ══ GRAND TOTAL CARD ══ */}
              <section style={{ margin: '4mm 0' }}>
                {/* Separator ornament */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <div style={{ flex: 1, height: '0.5px', background: `linear-gradient(90deg, transparent, ${GOLD})` }} />
                  <span style={{ width: 5, height: 5, border: `1px solid ${GOLD}`, transform: 'rotate(45deg)', display: 'inline-block' }} />
                  <div style={{ flex: 1, height: '0.5px', background: `linear-gradient(270deg, transparent, ${GOLD})` }} />
                </div>

                <div style={{
                  background: `linear-gradient(135deg, ${NAVY}, #243550)`,
                  borderRadius: 4,
                  overflow: 'hidden',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 16px', flexWrap: 'wrap', gap: 6 }}>
                    <div>
                      <p className="doc-font" style={{ fontSize: 8, color: GOLD, marginBottom: 2, fontWeight: 700 }}>الواجب أداؤه</p>
                      <p className="doc-font" style={{ fontSize: 6.5, color: 'rgba(255,255,255,0.4)' }}>Net à payer</p>
                    </div>
                    <p className="amiri num" dir="ltr" style={{ fontSize: 24, color: 'white', letterSpacing: '0.02em' }}>
                      {fmt(Number(statement.total_amount))}{' '}
                      <span style={{ fontSize: 13, color: GOLD }}>MAD</span>
                    </p>
                  </div>
                  <div style={{ background: 'rgba(197,160,89,0.1)', borderTop: '0.5px solid rgba(197,160,89,0.2)', padding: '5px 16px' }}>
                    <p className="doc-font" style={{ fontSize: 7.5, color: 'rgba(255,255,255,0.65)' }}>
                      المبلغ بالحروف: {numberToArabicWords(Number(statement.total_amount))}
                    </p>
                  </div>
                </div>
              </section>

              {/* ══ NOTES ══ */}
              <section style={{ margin: '4mm 0 3mm', borderTop: '0.5px solid #e0ddd6', paddingTop: '4mm' }}>
                <p className="doc-font" style={{ fontSize: 7.5, color: '#646464', textAlign: 'center', lineHeight: 1.8, padding: '0 12px' }}>
                  {statement.notes || 'يتم تحديد الأتعاب وفقاً للقوانين المنظمة لمهنة المحاماة بالمغرب وللاتفاق المسبق بين الطرفين.'}
                </p>
              </section>

              {/* ══ DATE & SIGNATURE ══ */}
              <section style={{ marginTop: '8mm' }}>
                <div style={{ textAlign: 'right', marginBottom: '8mm' }}>
                  <p className="doc-font" style={{ fontSize: 8.5, color: '#646464', marginBottom: 4 }}>
                    حرر ب{city || '...'} في:
                  </p>
                  <p className="amiri" style={{ fontSize: 14, color: NAVY }}>{date}</p>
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
