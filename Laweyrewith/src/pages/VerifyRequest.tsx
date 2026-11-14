import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Loader2, ShieldCheck, ShieldX, FileText, Calendar, Users, Hash, Download } from 'lucide-react';
import { generateRequestHtml, type RequestHtmlData } from '@/lib/generate-request-html';
import { displayCaseNumber } from '@/lib/formatters';

interface SealData {
  id: string;
  case_number: string;
  request_type: string;
  request_label: string;
  client_name: string | null;
  opponents: string | null;
  seal_code: string;
  format: string;
  created_at: string;
}

const VerifyRequest = () => {
  const { sealCode } = useParams<{ sealCode: string }>();
  const [loading, setLoading] = useState(true);
  const [seal, setSeal] = useState<SealData | null>(null);
  const [downloadingDocx, setDownloadingDocx] = useState(false);
  const [docxAvailable, setDocxAvailable] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    if (!sealCode) return;
    fetch(`/api/verify-seal/${encodeURIComponent(sealCode)}`)
      .then(r => r.json())
      .then(data => {
        setSeal(data.verified ? data.seal : null);
        setLoading(false);
      })
      .catch(() => {
        setSeal(null);
        setLoading(false);
      });
  }, [sealCode]);

  // Probe whether a Word copy can be regenerated for this seal (only for seals
  // saved after migration 0016 — older ones won't have request_data).
  useEffect(() => {
    if (!sealCode || !seal) return;
    let cancelled = false;
    fetch(`/api/requests-public/data/${encodeURIComponent(sealCode)}`, { method: 'HEAD' })
      .then(r => { if (!cancelled) setDocxAvailable(r.ok); })
      .catch(() => { if (!cancelled) setDocxAvailable(false); });
    return () => { cancelled = true; };
  }, [sealCode, seal]);

  const handleDownloadDocx = async () => {
    if (!sealCode || downloadingDocx) return;
    setDownloadingDocx(true);
    setDownloadError(null);
    try {
      const dataRes = await fetch(`/api/requests-public/data/${encodeURIComponent(sealCode)}`);
      if (!dataRes.ok) {
        const j = await dataRes.json().catch(() => null);
        throw new Error(j?.error || 'Impossible de charger les données');
      }
      const { data } = await dataRes.json() as { data: RequestHtmlData };

      const html = await generateRequestHtml({ ...data, wordMode: true });

      const docxRes = await fetch(`/api/requests-public/docx/${encodeURIComponent(sealCode)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ html }),
      });
      if (!docxRes.ok) {
        const j = await docxRes.json().catch(() => null);
        throw new Error(j?.error || 'La conversion Word a échoué');
      }

      const blob = await docxRes.blob();
      const safeLabel = (seal?.request_label || 'request').replace(/[/\\:*?"<>|]/g, '-');
      const safeNum   = (seal?.case_number   || '').replace(/[/\\:*?"<>|]/g, '-');
      const filename  = safeNum ? `${safeLabel} — ${safeNum}.docx` : `${safeLabel}.docx`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('[VerifyRequest] docx download failed', err);
      setDownloadError(err instanceof Error ? err.message : 'Le téléchargement a échoué');
    } finally {
      setDownloadingDocx(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <Loader2 className="h-10 w-10 animate-spin text-gray-600" />
      </div>
    );
  }

  if (!seal) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50 gap-4 p-6" dir="ltr">
        <div className="h-24 w-24 rounded-full bg-red-50 border-2 border-red-200 flex items-center justify-center">
          <ShieldX className="h-12 w-12 text-red-500" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900 mt-2">Document non vérifié</h1>
        <p className="text-sm text-gray-500 text-center max-w-md">
          Aucun enregistrement correspondant à ce code de sécurité n'a été trouvé dans la base de données.
          <br />
          Le document peut être falsifié ou non émis via le système.
        </p>
        <div className="mt-4 px-4 py-2 bg-gray-100 rounded-lg border">
          <code className="text-xs text-gray-500 font-mono break-all">{sealCode}</code>
        </div>
      </div>
    );
  }

  const createdDate = new Date(seal.created_at).toLocaleDateString('fr-MA', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Casablanca',
  });

  return (
    <div className="flex flex-col items-center min-h-screen bg-gray-50 p-4" dir="ltr">
      <div className="w-full max-w-lg mt-8">

        <div className="bg-white rounded-xl border-2 border-green-200 shadow-sm overflow-hidden">
          <div className="bg-gray-900 px-6 py-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-green-500/20 flex items-center justify-center shrink-0">
              <ShieldCheck className="h-5 w-5 text-green-400" />
            </div>
            <div>
              <p className="text-white font-bold text-lg leading-tight">Document vérifié ✓</p>
              <p className="text-gray-400 text-xs">L'authenticité de ce document a été vérifiée avec succès</p>
            </div>
          </div>

          <div className="p-6 space-y-4">
            <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-lg border">
              <FileText className="h-5 w-5 text-gray-600 mt-0.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-gray-500">Type de demande</p>
                <p className="text-sm font-semibold text-gray-900">{seal.request_label}</p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-lg border">
              <Hash className="h-5 w-5 text-gray-600 mt-0.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-gray-500">N° de dossier</p>
                <p className="text-sm font-semibold text-gray-900">{displayCaseNumber(seal.case_number, 'fr')}</p>
              </div>
            </div>

            {seal.client_name && (
              <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-lg border">
                <Users className="h-5 w-5 text-gray-600 mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-gray-500">Client</p>
                  <p className="text-sm font-semibold text-gray-900">{seal.client_name}</p>
                </div>
              </div>
            )}

            {seal.opponents && (
              <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-lg border">
                <Users className="h-5 w-5 text-gray-600 mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-gray-500">Adversaires</p>
                  <p className="text-sm font-semibold text-gray-900">{seal.opponents}</p>
                </div>
              </div>
            )}

            <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-lg border">
              <Calendar className="h-5 w-5 text-gray-600 mt-0.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-gray-500">Date d'émission</p>
                <p className="text-sm font-semibold text-gray-900">{createdDate}</p>
              </div>
            </div>
          </div>

          <div className="border-t px-6 py-4 bg-gray-50">
            <p className="text-xs text-gray-500 text-center mb-2">Cachet de sécurité</p>
            <div className="bg-white border rounded-lg p-3 text-center">
              <code className="text-xs font-mono text-gray-700 break-all tracking-wider">{seal.seal_code}</code>
            </div>
            {docxAvailable && (
              <div className="flex items-center justify-center mt-3">
                <button
                  type="button"
                  onClick={handleDownloadDocx}
                  disabled={downloadingDocx}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-white border border-sky-200 text-sky-700 hover:bg-sky-100 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                >
                  {downloadingDocx
                    ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    : <Download className="h-3.5 w-3.5" />} Télécharger Word
                </button>
              </div>
            )}
            {downloadError && (
              <p className="text-[11px] text-red-500 text-center mt-2">{downloadError}</p>
            )}
          </div>
        </div>

        <p className="text-center text-xs text-gray-400 mt-6">
          NIBRAS - Elite Juris — Système de vérification de documents
        </p>
      </div>
    </div>
  );
};

export default VerifyRequest;
