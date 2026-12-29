import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Bookmark, Copy, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '@/context/LanguageContext';
import { displayCaseNumber } from '@/lib/formatters';

interface BookmarkletButtonProps {
  caseNumber: string;
}

function buildBookmarkletCode(caseNumber: string): string {
  const appUrl = window.location.origin;
  return `javascript:void((function(){
  if(!location.hostname.includes('mahakim.ma')){alert('⚠️ Ouvrez d\\'abord le site mahakim.ma');return;}
  var caseNumber='${caseNumber}';
  var endpoint='${appUrl}/api/mahakim/bookmarklet';
  var labels={};var rows=document.querySelectorAll('table tr, .detail-row, .info-row, div.row');
  rows.forEach(function(r){
    var cells=r.querySelectorAll('td,th,span,label,div');
    if(cells.length>=2){var k=cells[0].textContent.trim();var v=cells[1].textContent.trim();if(k&&v)labels[k]=v;}
  });
  var caseInfo={};
  var map={'القاضي':'judge','الشعبة':'department','المحكمة':'court','الحالة':'status',
    'المدعي':'plaintiff','المدعى عليه':'defendant','الجلسة المقبلة':'next_hearing'};
  for(var ar in map){for(var lbl in labels){if(lbl.includes(ar)){caseInfo[map[ar]]=labels[lbl];}}}
  var procedures=[];
  var procTables=document.querySelectorAll('table');
  procTables.forEach(function(tbl){
    var hdr=tbl.querySelector('thead,tr:first-child');
    if(!hdr||!hdr.textContent.includes('الإجراء'))return;
    tbl.querySelectorAll('tbody tr, tr:not(:first-child)').forEach(function(tr){
      var tds=tr.querySelectorAll('td');
      if(tds.length>=2){
        procedures.push({action_date:tds[0]?tds[0].textContent.trim():'',
          action_type:tds[1]?tds[1].textContent.trim():'',
          decision:tds[2]?tds[2].textContent.trim():'',
          next_session_date:tds[3]?tds[3].textContent.trim():''});
      }
    });
  });
  var body=JSON.stringify({caseNumber:caseNumber,caseInfo:caseInfo,procedures:procedures,allLabels:labels,rawText:document.body.innerText.substring(0,8000)});
  var status=document.createElement('div');
  status.style.cssText='position:fixed;top:10px;right:10px;z-index:99999;background:#1e40af;color:white;padding:12px 20px;border-radius:8px;font-family:Arial;font-size:14px;direction:ltr;box-shadow:0 4px 12px rgba(0,0,0,0.3)';
  status.textContent='⏳ Envoi des données en cours...';
  document.body.appendChild(status);
  fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:body})
  .then(function(r){return r.json()})
  .then(function(d){
    if(d.success){status.style.background='#059669';status.textContent='✅ '+d.message;}
    else{status.style.background='#dc2626';status.textContent='❌ '+(d.error||'Erreur');}
    setTimeout(function(){status.remove()},5000);
  })
  .catch(function(e){status.style.background='#dc2626';status.textContent='❌ Erreur de connexion';setTimeout(function(){status.remove()},5000);});
  })())`;
}

export const BookmarkletButton = ({ caseNumber }: BookmarkletButtonProps) => {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const { t, lang } = useLanguage();

  const bookmarkletCode = buildBookmarkletCode(caseNumber);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(bookmarkletCode);
      setCopied(true);
      toast.success(t('تم نسخ الكود — الصقه كرابط في مفضلة جديدة', 'Code copié — collez-le comme URL dans un nouveau favori'));
      setTimeout(() => setCopied(false), 3000);
    } catch {
      toast.error(t('فشل النسخ — حاول يدويا', 'Échec de la copie — essayez manuellement'));
    }
  };

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="h-7 text-[10px] text-muted-foreground hover:text-foreground gap-1"
        onClick={() => setDialogOpen(true)}
      >
        <Bookmark className="h-3 w-3" />
        Bookmarklet
      </Button>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Bookmark className="h-5 w-5 text-primary" />
              {t('استرجاع البيانات عبر Bookmarklet', 'Récupérer les données via Bookmarklet')}
            </DialogTitle>
            <DialogDescription>
              {t('أداة مجانية تعمل مباشرة من متصفحك — لا حاجة لأي خدمة خارجية', 'Outil gratuit qui fonctionne directement depuis votre navigateur — aucun service externe nécessaire')}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <h4 className="text-sm font-semibold">{t('كيفية الاستخدام؟', 'Comment l\'utiliser ?')}</h4>
              <ol className="text-xs text-muted-foreground space-y-2 list-decimal list-inside">
                <li>{t('اسحب الزر الأزرق أدناه إلى شريط المفضلة في متصفحك', 'Glissez le bouton bleu ci-dessous vers la barre de favoris de votre navigateur')}</li>
                <li>
                  {t('افتح', 'Ouvrez le')} <a href="https://www.mahakim.ma/#/suivi/dossier-suivi" target="_blank" rel="noopener" className="text-primary underline">{t('بوابة محاكم', 'portail Mahakim')}</a> {t('وابحث عن ملفك', 'et recherchez votre dossier')}
                </li>
                <li>{t('عندما تظهر بيانات الملف، انقر على المفضلة التي أضفتها', 'Lorsque les données du dossier apparaissent, cliquez sur le favori que vous avez ajouté')}</li>
                <li>{t('سيتم إرسال البيانات تلقائيا وستظهر رسالة تأكيد ✅', 'Les données seront envoyées automatiquement et un message de confirmation apparaîtra ✅')}</li>
              </ol>
            </div>

            <div className="flex flex-col items-center gap-3 p-4 rounded-lg bg-muted/50 border border-border">
              <p className="text-[10px] text-muted-foreground">⬇️ {t('اسحب هذا الزر نحو شريط المفضلة', 'Glissez ce bouton vers la barre de favoris')}</p>
              <a
                href={bookmarkletCode}
                onClick={(e) => e.preventDefault()}
                draggable
                className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium shadow-md hover:bg-primary/90 cursor-grab active:cursor-grabbing select-none"
              >
                <Bookmark className="h-4 w-4" />
                {t('استرجاع الملف', 'Récupérer dossier')} {caseNumber}
              </a>
              <p className="text-[10px] text-muted-foreground">
                {t('أو انسخ الكود يدويا وأنشئ مفضلة جديدة بهذا الرابط', 'Ou copiez le code manuellement et créez un nouveau favori avec cette URL')}
              </p>
            </div>

            <Button
              variant="outline"
              size="sm"
              className="w-full gap-2 text-xs"
              onClick={handleCopy}
            >
              {copied ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? t('تم النسخ ✅', 'Copié ✅') : t('نسخ كود Bookmarklet', 'Copier le code du Bookmarklet')}
            </Button>

            <p className="text-[10px] text-muted-foreground bg-amber-50 dark:bg-amber-950/30 rounded p-2">
              💡 {t('رقم الملف المدمج:', 'Numéro de dossier intégré :')} <strong className="case-number-ltr">{displayCaseNumber(caseNumber, lang)}</strong> — {t('سيبحث تلقائيا عن هذا الملف في قاعدة البيانات', 'recherchera automatiquement ce dossier dans la base de données')}
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};
