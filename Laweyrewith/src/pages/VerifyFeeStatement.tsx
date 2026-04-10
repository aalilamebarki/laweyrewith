import { useParams, Link } from 'react-router-dom';
import { useState } from 'react';
import { ShieldCheck, ArrowLeft, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

const VerifyFeeStatement = () => {
  const { uuid } = useParams<{ uuid: string }>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const pdfUrl = `/api/fee-statement-pdf/${uuid}`;

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col" dir="ltr">

      {/* Banner */}
      <div className="bg-gradient-to-r from-blue-700 to-blue-900 text-white px-4 py-3 flex items-center justify-between shadow-md">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-full bg-white/20 flex items-center justify-center flex-shrink-0">
            <ShieldCheck className="h-5 w-5 text-white" />
          </div>
          <div>
            <p className="font-bold text-sm">Relevé d'honoraires vérifié numériquement</p>
            <p className="text-xs text-blue-200">Note d'honoraires vérifiée électroniquement</p>
          </div>
        </div>
        <Link to="/">
          <Button variant="ghost" size="sm" className="text-white hover:bg-white/10 gap-1.5 text-xs">
            <ArrowLeft className="h-4 w-4" />
            Accueil
          </Button>
        </Link>
      </div>

      {/* UUID badge */}
      <div className="bg-blue-50 border-b border-blue-100 px-4 py-2 text-center">
        <span className="text-[11px] text-blue-600 font-mono" dir="ltr">{uuid}</span>
        <span className="text-[11px] text-blue-400 ml-2">— Code de vérification unique</span>
      </div>

      {/* PDF iframe */}
      <div className="flex-1 relative">
        {loading && !error && (
          <div className="absolute inset-0 flex items-center justify-center bg-gray-50 z-10">
            <div className="flex flex-col items-center gap-3 text-gray-500">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
              <p className="text-sm">Chargement du relevé d'honoraires…</p>
            </div>
          </div>
        )}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center bg-gray-50">
            <div className="text-center text-gray-500">
              <ShieldCheck className="h-12 w-12 text-red-300 mx-auto mb-3" />
              <p className="font-semibold text-sm">Impossible de charger le relevé d'honoraires</p>
              <p className="text-xs mt-1">Le lien est peut-être invalide ou expiré</p>
            </div>
          </div>
        )}
        <iframe
          src={pdfUrl}
          className="w-full h-full border-0"
          style={{ minHeight: 'calc(100vh - 100px)' }}
          title="Relevé d'honoraires"
          onLoad={() => setLoading(false)}
          onError={() => { setLoading(false); setError(true); }}
        />
      </div>

    </div>
  );
};

export default VerifyFeeStatement;
