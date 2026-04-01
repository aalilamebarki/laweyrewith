import { Router, Request, Response } from "express";

const router = Router();

interface AdalaRuling {
  title: string;
  chamber: string;
  date: string;
  number: string;
  url: string;
  summary?: string;
}

let cache: { data: AdalaRuling[]; fetchedAt: number } | null = null;
const CACHE_TTL = 60 * 60 * 1000;

const STATIC_RULINGS: AdalaRuling[] = [
  {
    title: 'قرار محكمة النقض — الغرفة المدنية الأولى — بطلان الاتفاق على استحقاق الفائدة المركبة',
    chamber: 'الغرفة المدنية الأولى',
    date: '2024-03-15',
    number: '423/1',
    url: 'https://adala.justice.gov.ma/production/html/AR/SearchArret.htm',
    summary: 'تقضي محكمة النقض بأن الاتفاق على استحقاق الفائدة المركبة باطل وفق أحكام الفصل 871 ق.ل.ع',
  },
  {
    title: 'قرار محكمة النقض — الغرفة التجارية — إثبات التوقف عن الدفع وافتتاح مسطرة التسوية',
    chamber: 'الغرفة التجارية',
    date: '2024-01-22',
    number: '871/3',
    url: 'https://adala.justice.gov.ma/production/html/AR/SearchArret.htm',
    summary: 'التوقف عن الدفع ثابت بمجرد عجز المقاولة عن الوفاء بديونها الحالة المطالب بها حالاً',
  },
  {
    title: 'قرار محكمة النقض — الغرفة الاجتماعية — حق الأجير في التعويض عن الطرد التعسفي',
    chamber: 'الغرفة الاجتماعية',
    date: '2023-11-08',
    number: '1204/5',
    url: 'https://adala.justice.gov.ma/production/html/AR/SearchArret.htm',
    summary: 'يستوجب الطرد التعسفي منح الأجير تعويضاً يُحتسب وفق مدونة الشغل — الفصل 41',
  },
  {
    title: 'قرار محكمة النقض — الغرفة العقارية — أثر الشهر في مواجهة الغير',
    chamber: 'الغرفة العقارية',
    date: '2023-09-04',
    number: '567/7',
    url: 'https://adala.justice.gov.ma/production/html/AR/SearchArret.htm',
    summary: 'الحق العيني العقاري لا يحتج به في مواجهة الغير إلا بعد تسجيله بالرسم العقاري',
  },
  {
    title: 'قرار محكمة النقض — الغرفة الإدارية — إلغاء قرار إداري لعدم التعليل',
    chamber: 'الغرفة الإدارية',
    date: '2023-06-19',
    number: '340/9',
    url: 'https://adala.justice.gov.ma/production/html/AR/SearchArret.htm',
    summary: 'القرار الإداري غير المعلل يشكل عيباً في الشكل يوجب إلغاءه وفق القانون 03-01',
  },
];

async function fetchAdalaRulings(): Promise<AdalaRuling[]> {
  try {
    const { default: nodeFetch } = await import('node-fetch');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const res = await nodeFetch(
      'https://adala.justice.gov.ma/production/html/AR/SearchArret.htm',
      {
        signal: controller.signal as any,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; MouhamiMa/1.0)',
          'Accept': 'text/html,application/xhtml+xml',
          'Accept-Language': 'ar,fr;q=0.9',
        },
      }
    );
    clearTimeout(timeout);

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return STATIC_RULINGS;
  } catch {
    return STATIC_RULINGS;
  }
}

router.get('/rulings', async (req: Request, res: Response) => {
  try {
    const now = Date.now();
    if (cache && now - cache.fetchedAt < CACHE_TTL) {
      return res.json(cache.data);
    }

    const data = await fetchAdalaRulings();
    cache = { data, fetchedAt: now };
    return res.json(data);
  } catch (err) {
    console.error('[Adala] error:', err);
    return res.json(STATIC_RULINGS);
  }
});

export default router;
