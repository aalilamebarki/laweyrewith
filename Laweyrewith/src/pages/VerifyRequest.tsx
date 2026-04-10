import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Loader2, ShieldCheck, ShieldX, FileText, Calendar, Users, Hash } from 'lucide-react';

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

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <Loader2 className="h-10 w-10 animate-spin text-gray-600" />
      </div>
    );
  }

  if (!seal) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50 gap-4 p-6" dir="rtl">
        <div className="h-24 w-24 rounded-full bg-red-50 border-2 border-red-200 flex items-center justify-center">
          <ShieldX className="h-12 w-12 text-red-500" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900 mt-2">مستند غير موثّق</h1>
        <p className="text-sm text-gray-500 text-center max-w-md">
          لم يتم العثور على أي سجل مطابق لهذا الكود الأمني في قاعدة البيانات.
          <br />
          قد يكون المستند مزوّراً أو غير صادر عبر النظام.
        </p>
        <div className="mt-4 px-4 py-2 bg-gray-100 rounded-lg border">
          <code className="text-xs text-gray-500 font-mono break-all">{sealCode}</code>
        </div>
      </div>
    );
  }

  const createdDate = new Date(seal.created_at).toLocaleDateString('ar-MA', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Casablanca',
  });

  return (
    <div className="flex flex-col items-center min-h-screen bg-gray-50 p-4" dir="rtl">
      <div className="w-full max-w-lg mt-8">

        <div className="bg-white rounded-xl border-2 border-green-200 shadow-sm overflow-hidden">
          <div className="bg-gray-900 px-6 py-4 flex items-center gap-3">
            <div className="h-10 w-10 rounded-full bg-green-500/20 flex items-center justify-center shrink-0">
              <ShieldCheck className="h-5 w-5 text-green-400" />
            </div>
            <div>
              <p className="text-white font-bold text-lg leading-tight">مستند موثّق ✓</p>
              <p className="text-gray-400 text-xs">تم التحقق من صحة هذا المستند بنجاح</p>
            </div>
          </div>

          <div className="p-6 space-y-4">
            <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-lg border">
              <FileText className="h-5 w-5 text-gray-600 mt-0.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-gray-500">نوع الطلب</p>
                <p className="text-sm font-semibold text-gray-900">{seal.request_label}</p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-lg border">
              <Hash className="h-5 w-5 text-gray-600 mt-0.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-gray-500">رقم الملف</p>
                <p className="text-sm font-semibold text-gray-900">{seal.case_number}</p>
              </div>
            </div>

            {seal.client_name && (
              <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-lg border">
                <Users className="h-5 w-5 text-gray-600 mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-gray-500">الموكّل</p>
                  <p className="text-sm font-semibold text-gray-900">{seal.client_name}</p>
                </div>
              </div>
            )}

            {seal.opponents && (
              <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-lg border">
                <Users className="h-5 w-5 text-gray-600 mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-gray-500">الخصوم</p>
                  <p className="text-sm font-semibold text-gray-900">{seal.opponents}</p>
                </div>
              </div>
            )}

            <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-lg border">
              <Calendar className="h-5 w-5 text-gray-600 mt-0.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs text-gray-500">تاريخ الإصدار</p>
                <p className="text-sm font-semibold text-gray-900">{createdDate}</p>
              </div>
            </div>
          </div>

          <div className="border-t px-6 py-4 bg-gray-50">
            <p className="text-xs text-gray-500 text-center mb-2">الختم الأمني</p>
            <div className="bg-white border rounded-lg p-3 text-center">
              <code className="text-xs font-mono text-gray-700 break-all tracking-wider">{seal.seal_code}</code>
            </div>
          </div>
        </div>

        <p className="text-center text-xs text-gray-400 mt-6">
          محاماة ذكية — نظام التحقق من المستندات
        </p>
      </div>
    </div>
  );
};

export default VerifyRequest;
