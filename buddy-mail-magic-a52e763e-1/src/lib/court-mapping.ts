/**
 * ══════════════════════════════════════════════════════════════════
 * Moroccan Judicial Hierarchy — Court Mapping
 * 
 * Strict mapping of Appellate Courts → Primary Courts following
 * the real Mahakim.ma portal structure.
 * ══════════════════════════════════════════════════════════════════
 */

export type CourtCategory = 'civil' | 'commercial' | 'administrative';

export interface CourtGeo {
  lat: number;
  lng: number;
  address: string;
  city: string;
  postalCode?: string;
  phone?: string;
}

export interface PrimaryCourt extends CourtGeo {
  label: string;
  portalLabel: string;
}

export interface AppellateCourt extends CourtGeo {
  label: string;
  portalLabel: string;
  category: CourtCategory;
  primaryCourts: PrimaryCourt[];
}

/* ── Code prefix → category mapping ── 
 * Based on official Mahakim.ma codification:
 * 11xx-17xx: مدني ابتدائي (رئاسة، مدني، أكرية، عقار، اجتماعي، أحوال شخصية، قرب)
 * 21xx-29xx: زجري (جنحي، أحداث، تحقيق، سير، استئنافي جنحي، شكاية مباشرة)
 * 31xx-32xx: شكايات ومحاضر
 * 41xx: تنفيذ زجري
 * 61xx-68xx: تنفيذات وتبليغات مدنية
 * 71xx: محاكم إدارية ابتدائية
 * 72xx: محاكم استئناف إدارية
 * 73xx-76xx: تبليغات وتنفيذات إدارية
 * 81xx: تجاري - مؤسسة الرئيس (استعجالي)
 * 82xx: تجاري - شعبة الموضوع
 * 83xx: تجاري - صعوبات المقاولة
 * 84xx: تجاري - تبليغات
 * 85xx: تجاري - تنفيذات
 */
const COMMERCIAL_PREFIXES = ['81', '82', '83', '84', '85'];
const ADMINISTRATIVE_PREFIXES = ['71', '72', '73', '74', '75', '76'];

/**
 * Determines court category from a 4-digit case code.
 * Commercial: 81xx-85xx
 * Administrative: 71xx-76xx
 * Civil/Penal/Family: everything else (11xx-68xx)
 */
export function getCategoryFromCode(code: string): CourtCategory {
  if (!code || code.length < 2) return 'civil';
  const prefix = code.substring(0, 2);
  if (COMMERCIAL_PREFIXES.includes(prefix)) return 'commercial';
  if (ADMINISTRATIVE_PREFIXES.includes(prefix)) return 'administrative';
  return 'civil';
}

/**
 * Determines if a code represents an appellate-level case at a primary court.
 * E.g. 1251 = مدني مستأنف, 2801 = جنحي مستأنف
 * These are heard at the primary court but in its appellate capacity.
 */
export function isAppellateLevelCode(code: string): boolean {
  if (!code || code.length !== 4) return false;
  const num = parseInt(code);
  // Civil appellate at primary: 12xx (1220+), 13xx (1351+), 14xx (1451+), 15xx (1551+), 16xx (1651+)
  if (num >= 1220 && num <= 1258) return true;
  if (num >= 1351 && num <= 1353) return true;
  if (num >= 1451 && num <= 1456) return true;
  if (num >= 1551 && num <= 1555) return true;
  if (num >= 1651 && num <= 1653) return true;
  // Criminal appellate at primary: 28xx
  if (num >= 2801 && num <= 2824) return true;
  // Commercial appellate codes: 82xx (8223-8232)
  if (num >= 8223 && num <= 8232) return true;
  return false;
}

/**
 * Get detailed sub-category label for a case code.
 */
export function getCodeSubCategory(code: string): string {
  if (!code || code.length !== 4) return '';
  const prefix = code.substring(0, 2);
  switch (prefix) {
    case '11': return 'مؤسسة الرئيس وغرفة المشورة';
    case '12': return parseInt(code) >= 1220 ? 'المدني المستأنف' : 'المدني';
    case '13': return parseInt(code) >= 1351 ? 'الأكرية المستأنفة' : 'الأكرية';
    case '14': return parseInt(code) >= 1451 ? 'العقار المستأنف' : 'العقار';
    case '15': return parseInt(code) >= 1551 ? 'الاجتماعي المستأنف' : 'الاجتماعي';
    case '16': return 'الأحوال الشخصية / قضاء الأسرة';
    case '17': return 'قضاء القرب';
    case '21': return 'الجنحي العادي والتلبسي';
    case '22': return 'الجنحي أحداث';
    case '23': return 'التحقيق';
    case '24': return 'جنح وحوادث السير';
    case '28': return 'الجنحي الاستئنافي';
    case '29': return 'شكاية مباشرة';
    case '31': return 'الشكايات';
    case '32': return 'المحاضر';
    case '41': return 'التنفيذ الزجري';
    case '61': case '62': case '63': return 'تنفيذات مدنية';
    case '64': case '65': case '66': case '67': case '68': return 'تبليغات';
    case '71': return 'المحاكم الإدارية';
    case '72': return 'محاكم الاستئناف الإدارية';
    case '73': case '74': return 'تبليغات وتنفيذات إدارية ابتدائية';
    case '75': case '76': return 'تبليغات وتنفيذات إدارية استئنافية';
    case '81': return 'الاستعجالي التجاري (مؤسسة الرئيس)';
    case '82': return 'شعبة الموضوع التجاري';
    case '83': return 'صعوبات المقاولة';
    case '84': return 'تبليغات تجارية';
    case '85': return 'تنفيذات تجارية';
    default: return '';
  }
}


/* ══════════════════════════════════════════════════════════════════
   FULL COURT HIERARCHY
   ══════════════════════════════════════════════════════════════════ */

export const COURT_HIERARCHY: AppellateCourt[] = [
  // ═══════════════════════════════════════════════════════════
  // CIVIL / STANDARD APPELLATE COURTS (22)
  // ═══════════════════════════════════════════════════════════
  {
    label: 'محكمة الاستئناف بالرباط',
    portalLabel: 'الرباط',
    category: 'civil',
    lat: 34.0209, lng: -6.8369, address: 'شارع النخيل، حسان، الرباط', city: 'الرباط', postalCode: '10000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بالرباط', portalLabel: 'الرباط', lat: 34.0195, lng: -6.8350, address: 'شارع محمد الخامس، الرباط', city: 'الرباط', postalCode: '10000' },
      { label: 'المحكمة الابتدائية بتمارة', portalLabel: 'تمارة', lat: 33.9277, lng: -6.9142, address: 'شارع محمد الخامس، تمارة', city: 'تمارة', postalCode: '12000' },
      { label: 'المحكمة الابتدائية بسلا', portalLabel: 'سلا', lat: 34.0531, lng: -6.8136, address: 'شارع الحسن الثاني، سلا', city: 'سلا', postalCode: '11000' },
      { label: 'المحكمة الابتدائية بالخميسات', portalLabel: 'الخميسات', lat: 33.8154, lng: -6.0661, address: 'شارع محمد الخامس، الخميسات', city: 'الخميسات', postalCode: '15000' },
      { label: 'المحكمة الابتدائية بتيفلت', portalLabel: 'تيفلت', lat: 33.8929, lng: -6.3073, address: 'المحكمة الابتدائية، تيفلت', city: 'تيفلت', postalCode: '15200' },
      { label: 'المحكمة الابتدائية بالرماني', portalLabel: 'الرماني', lat: 33.5374, lng: -6.5803, address: 'المحكمة الابتدائية، الرماني', city: 'الرماني', postalCode: '15300' },
      { label: 'قسم قضاء الأسرة بالرباط', portalLabel: 'قسم قضاء الأسرة بالرباط', lat: 34.0180, lng: -6.8340, address: 'شارع النخيل، الرباط', city: 'الرباط', postalCode: '10000' },
      { label: 'قسم قضاء الأسرة بسلا', portalLabel: 'قسم قضاء الأسرة بسلا', lat: 34.0510, lng: -6.8120, address: 'شارع الحسن الثاني، سلا', city: 'سلا', postalCode: '11000' },
      { label: 'قسم قضاء الأسرة بالخميسات', portalLabel: 'قسم قضاء الأسرة بالخميسات', lat: 33.8140, lng: -6.0650, address: 'شارع محمد الخامس، الخميسات', city: 'الخميسات', postalCode: '15000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بالقنيطرة',
    portalLabel: 'القنيطرة',
    category: 'civil',
    lat: 34.2610, lng: -6.5802, address: 'شارع محمد الخامس، القنيطرة', city: 'القنيطرة', postalCode: '14000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بالقنيطرة', portalLabel: 'القنيطرة', lat: 34.2620, lng: -6.5810, address: 'شارع محمد الخامس، القنيطرة', city: 'القنيطرة', postalCode: '14000' },
      { label: 'المحكمة الابتدائية بسيدي قاسم', portalLabel: 'سيدي قاسم', lat: 34.2267, lng: -5.7085, address: 'شارع الاستقلال، سيدي قاسم', city: 'سيدي قاسم', postalCode: '14200' },
      { label: 'المحكمة الابتدائية بمشرع بلقصيري', portalLabel: 'مشرع بلقصيري', lat: 34.5689, lng: -5.9554, address: 'المحكمة الابتدائية، مشرع بلقصيري', city: 'مشرع بلقصيري', postalCode: '14400' },
      { label: 'المحكمة الابتدائية بسيدي سليمان', portalLabel: 'سيدي سليمان', lat: 34.2269, lng: -6.0485, address: 'المحكمة الابتدائية، سيدي سليمان', city: 'سيدي سليمان', postalCode: '14100' },
      { label: 'المحكمة الابتدائية بسوق أربعاء الغرب', portalLabel: 'سوق أربعاء الغرب', lat: 34.4907, lng: -6.3730, address: 'المحكمة الابتدائية، سوق أربعاء الغرب', city: 'سوق أربعاء الغرب', postalCode: '14300' },
      { label: 'قسم قضاء الأسرة بالقنيطرة', portalLabel: 'قسم قضاء الأسرة بالقنيطرة', lat: 34.2615, lng: -6.5808, address: 'شارع محمد الخامس، القنيطرة', city: 'القنيطرة', postalCode: '14000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بالدار البيضاء',
    portalLabel: 'الدار البيضاء',
    category: 'civil',
    lat: 33.5886, lng: -7.6114, address: 'شارع النقيب محمد بنعبد السلام، الدار البيضاء', city: 'الدار البيضاء', postalCode: '20000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية المدنية بالدار البيضاء', portalLabel: 'المدنية بالدار البيضاء', lat: 33.5890, lng: -7.6118, address: 'شارع النقيب محمد بنعبد السلام، الدار البيضاء', city: 'الدار البيضاء', postalCode: '20000' },
      { label: 'المحكمة الابتدائية الزجرية بالدار البيضاء', portalLabel: 'الزجرية بالدار البيضاء', lat: 33.5731, lng: -7.5898, address: 'حي المحمدي، عين السبع، الدار البيضاء', city: 'الدار البيضاء', postalCode: '20300' },
      { label: 'المحكمة الاجتماعية بالدار البيضاء', portalLabel: 'الاجتماعية بالدار البيضاء', lat: 33.5880, lng: -7.6100, address: 'شارع النقيب محمد بنعبد السلام، الدار البيضاء', city: 'الدار البيضاء', postalCode: '20000' },
      { label: 'المحكمة الابتدائية بالمحمدية', portalLabel: 'المحمدية', lat: 33.6866, lng: -7.3830, address: 'شارع محمد الخامس، المحمدية', city: 'المحمدية', postalCode: '28800' },
      { label: 'المحكمة الابتدائية ببنسليمان', portalLabel: 'بنسليمان', lat: 33.6141, lng: -7.1134, address: 'المحكمة الابتدائية، بنسليمان', city: 'بنسليمان', postalCode: '28600' },
      { label: 'المحكمة الابتدائية ببوزنيقة', portalLabel: 'بوزنيقة', lat: 33.7893, lng: -7.1598, address: 'المحكمة الابتدائية، بوزنيقة', city: 'بوزنيقة', postalCode: '28100' },
      { label: 'قسم قضاء الأسرة بالدار البيضاء', portalLabel: 'قسم قضاء الأسرة بالدار البيضاء', lat: 33.5895, lng: -7.6120, address: 'شارع النقيب محمد بنعبد السلام، الدار البيضاء', city: 'الدار البيضاء', postalCode: '20000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بالجديدة',
    portalLabel: 'الجديدة',
    category: 'civil',
    lat: 33.2316, lng: -8.5007, address: 'شارع محمد الخامس، الجديدة', city: 'الجديدة', postalCode: '24000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بالجديدة', portalLabel: 'الجديدة', lat: 33.2320, lng: -8.5010, address: 'شارع محمد الخامس، الجديدة', city: 'الجديدة', postalCode: '24000' },
      { label: 'المحكمة الابتدائية بسيدي بنور', portalLabel: 'سيدي بنور', lat: 33.0596, lng: -8.4279, address: 'المحكمة الابتدائية، سيدي بنور', city: 'سيدي بنور', postalCode: '24350' },
      { label: 'قسم قضاء الأسرة بالجديدة', portalLabel: 'قسم قضاء الأسرة بالجديدة', lat: 33.2310, lng: -8.5000, address: 'شارع محمد الخامس، الجديدة', city: 'الجديدة', postalCode: '24000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بفاس',
    portalLabel: 'فاس',
    category: 'civil',
    lat: 34.0346, lng: -5.0083, address: 'شارع الحرية، فاس الجديد', city: 'فاس', postalCode: '30000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بفاس', portalLabel: 'فاس', lat: 34.0340, lng: -5.0070, address: 'شارع الحرية، فاس', city: 'فاس', postalCode: '30000' },
      { label: 'المحكمة الابتدائية بتاونات', portalLabel: 'تاونات', lat: 34.5367, lng: -4.6400, address: 'المحكمة الابتدائية، تاونات', city: 'تاونات', postalCode: '31000' },
      { label: 'المحكمة الابتدائية بصفرو', portalLabel: 'صفرو', lat: 33.8312, lng: -4.8341, address: 'المحكمة الابتدائية، صفرو', city: 'صفرو', postalCode: '31200' },
      { label: 'المحكمة الابتدائية ببولمان', portalLabel: 'بولمان', lat: 33.3625, lng: -4.7304, address: 'المحكمة الابتدائية، بولمان', city: 'بولمان', postalCode: '33000' },
      { label: 'قسم قضاء الأسرة بفاس', portalLabel: 'قسم قضاء الأسرة بفاس', lat: 34.0350, lng: -5.0090, address: 'شارع الحرية، فاس', city: 'فاس', postalCode: '30000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بتازة',
    portalLabel: 'تازة',
    category: 'civil',
    lat: 34.2099, lng: -4.0103, address: 'المحكمة الاستئنافية، تازة', city: 'تازة', postalCode: '35000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بتازة', portalLabel: 'تازة', lat: 34.2095, lng: -4.0100, address: 'المحكمة الابتدائية، تازة', city: 'تازة', postalCode: '35000' },
      { label: 'المحكمة الابتدائية بجرسيف', portalLabel: 'جرسيف', lat: 34.3100, lng: -3.3500, address: 'المحكمة الابتدائية، جرسيف', city: 'جرسيف', postalCode: '34200' },
      { label: 'قسم قضاء الأسرة بتازة', portalLabel: 'قسم قضاء الأسرة بتازة', lat: 34.2100, lng: -4.0110, address: 'المحكمة الابتدائية، تازة', city: 'تازة', postalCode: '35000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بمراكش',
    portalLabel: 'مراكش',
    category: 'civil',
    lat: 31.6295, lng: -7.9811, address: 'ساحة الحرية، جليز، مراكش', city: 'مراكش', postalCode: '40000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بمراكش', portalLabel: 'مراكش', lat: 31.6300, lng: -7.9815, address: 'ساحة الحرية، جليز، مراكش', city: 'مراكش', postalCode: '40000' },
      { label: 'المحكمة الابتدائية بتحناوت', portalLabel: 'تحناوت', lat: 31.3586, lng: -7.8370, address: 'المحكمة الابتدائية، تحناوت', city: 'تحناوت', postalCode: '42050' },
      { label: 'المحكمة الابتدائية بشيشاوة', portalLabel: 'شيشاوة', lat: 31.5430, lng: -8.7665, address: 'المحكمة الابتدائية، شيشاوة', city: 'شيشاوة', postalCode: '41400' },
      { label: 'المحكمة الابتدائية بامنتانوت', portalLabel: 'امنتانوت', lat: 31.1830, lng: -9.0070, address: 'المحكمة الابتدائية، امنتانوت', city: 'امنتانوت', postalCode: '43100' },
      { label: 'المحكمة الابتدائية بقلعة السراغنة', portalLabel: 'قلعة السراغنة', lat: 32.0510, lng: -7.4086, address: 'المحكمة الابتدائية، قلعة السراغنة', city: 'قلعة السراغنة', postalCode: '43800' },
      { label: 'المحكمة الابتدائية بابن جرير', portalLabel: 'ابن جرير', lat: 32.2303, lng: -7.9875, address: 'المحكمة الابتدائية، ابن جرير', city: 'ابن جرير', postalCode: '43150' },
      { label: 'قسم قضاء الأسرة بمراكش', portalLabel: 'قسم قضاء الأسرة بمراكش', lat: 31.6290, lng: -7.9800, address: 'ساحة الحرية، مراكش', city: 'مراكش', postalCode: '40000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بورزازات',
    portalLabel: 'ورزازات',
    category: 'civil',
    lat: 30.9200, lng: -6.9035, address: 'شارع محمد الخامس، ورزازات', city: 'ورزازات', postalCode: '45000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بورزازات', portalLabel: 'ورزازات', lat: 30.9195, lng: -6.9030, address: 'شارع محمد الخامس، ورزازات', city: 'ورزازات', postalCode: '45000' },
      { label: 'المحكمة الابتدائية بزاكورة', portalLabel: 'زاكورة', lat: 30.3272, lng: -5.8383, address: 'المحكمة الابتدائية، زاكورة', city: 'زاكورة', postalCode: '47900' },
      { label: 'المحكمة الابتدائية بتنغير', portalLabel: 'تنغير', lat: 31.5148, lng: -5.5303, address: 'المحكمة الابتدائية، تنغير', city: 'تنغير', postalCode: '45800' },
      { label: 'قسم قضاء الأسرة بورزازات', portalLabel: 'قسم قضاء الأسرة بورزازات', lat: 30.9205, lng: -6.9040, address: 'شارع محمد الخامس، ورزازات', city: 'ورزازات', postalCode: '45000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بآسفي',
    portalLabel: 'آسفي',
    category: 'civil',
    lat: 32.2994, lng: -9.2372, address: 'شارع الحرية، آسفي', city: 'آسفي', postalCode: '46000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بآسفي', portalLabel: 'آسفي', lat: 32.2990, lng: -9.2370, address: 'شارع الحرية، آسفي', city: 'آسفي', postalCode: '46000' },
      { label: 'المحكمة الابتدائية باليوسفية', portalLabel: 'اليوسفية', lat: 32.2464, lng: -8.5290, address: 'المحكمة الابتدائية، اليوسفية', city: 'اليوسفية', postalCode: '46300' },
      { label: 'المحكمة الابتدائية بالصويرة', portalLabel: 'الصويرة', lat: 31.5085, lng: -9.7595, address: 'المحكمة الابتدائية، الصويرة', city: 'الصويرة', postalCode: '44000' },
      { label: 'قسم قضاء الأسرة بآسفي', portalLabel: 'قسم قضاء الأسرة بآسفي', lat: 32.2998, lng: -9.2375, address: 'شارع الحرية، آسفي', city: 'آسفي', postalCode: '46000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بمكناس',
    portalLabel: 'مكناس',
    category: 'civil',
    lat: 33.8935, lng: -5.5473, address: 'شارع الحسن الثاني، مكناس', city: 'مكناس', postalCode: '50000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بمكناس', portalLabel: 'مكناس', lat: 33.8930, lng: -5.5470, address: 'شارع الحسن الثاني، مكناس', city: 'مكناس', postalCode: '50000' },
      { label: 'المحكمة الابتدائية بأزرو', portalLabel: 'أزرو', lat: 33.4342, lng: -5.2260, address: 'المحكمة الابتدائية، أزرو', city: 'أزرو', postalCode: '53100' },
      { label: 'المحكمة الابتدائية بالحاجب', portalLabel: 'الحاجب', lat: 33.6868, lng: -5.3711, address: 'المحكمة الابتدائية، الحاجب', city: 'الحاجب', postalCode: '51200' },
      { label: 'المحكمة الابتدائية بإفران', portalLabel: 'إفران', lat: 33.5228, lng: -5.1109, address: 'المحكمة الابتدائية، إفران', city: 'إفران', postalCode: '53000' },
      { label: 'قسم قضاء الأسرة بمكناس', portalLabel: 'قسم قضاء الأسرة بمكناس', lat: 33.8940, lng: -5.5480, address: 'شارع الحسن الثاني، مكناس', city: 'مكناس', postalCode: '50000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بالراشيدية',
    portalLabel: 'الراشيدية',
    category: 'civil',
    lat: 31.9314, lng: -4.4288, address: 'شارع مولاي علي الشريف، الراشيدية', city: 'الراشيدية', postalCode: '52000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بالراشيدية', portalLabel: 'الراشيدية', lat: 31.9310, lng: -4.4285, address: 'شارع مولاي علي الشريف، الراشيدية', city: 'الراشيدية', postalCode: '52000' },
      { label: 'المحكمة الابتدائية بأرفود', portalLabel: 'أرفود', lat: 31.4356, lng: -4.2307, address: 'المحكمة الابتدائية، أرفود', city: 'أرفود', postalCode: '52200' },
      { label: 'المحكمة الابتدائية بميدلت', portalLabel: 'ميدلت', lat: 32.6800, lng: -4.7400, address: 'المحكمة الابتدائية، ميدلت', city: 'ميدلت', postalCode: '54350' },
      { label: 'المحكمة الابتدائية بالريش', portalLabel: 'الريش', lat: 32.2636, lng: -4.5001, address: 'المحكمة الابتدائية، الريش', city: 'الريش', postalCode: '52100' },
      { label: 'قسم قضاء الأسرة بالراشيدية', portalLabel: 'قسم قضاء الأسرة بالراشيدية', lat: 31.9320, lng: -4.4290, address: 'شارع مولاي علي الشريف، الراشيدية', city: 'الراشيدية', postalCode: '52000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بأكادير',
    portalLabel: 'أكادير',
    category: 'civil',
    lat: 30.4278, lng: -9.5981, address: 'شارع الحسن الثاني، أكادير', city: 'أكادير', postalCode: '80000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بأكادير', portalLabel: 'أكادير', lat: 30.4280, lng: -9.5985, address: 'شارع الحسن الثاني، أكادير', city: 'أكادير', postalCode: '80000' },
      { label: 'المحكمة الابتدائية بإنزكان', portalLabel: 'إنزكان', lat: 30.3558, lng: -9.5345, address: 'المحكمة الابتدائية، إنزكان', city: 'إنزكان', postalCode: '80350' },
      { label: 'المحكمة الابتدائية ببيوكرى', portalLabel: 'بيوكرى', lat: 30.0688, lng: -9.3760, address: 'المحكمة الابتدائية، بيوكرى', city: 'بيوكرى', postalCode: '83100' },
      { label: 'المحكمة الابتدائية بتارودانت', portalLabel: 'تارودانت', lat: 30.4691, lng: -8.8770, address: 'المحكمة الابتدائية، تارودانت', city: 'تارودانت', postalCode: '83000' },
      { label: 'المحكمة الابتدائية بتيزنيت', portalLabel: 'تيزنيت', lat: 29.6974, lng: -9.8022, address: 'المحكمة الابتدائية، تيزنيت', city: 'تيزنيت', postalCode: '85000' },
      { label: 'المحكمة الابتدائية بطاطا', portalLabel: 'طاطا', lat: 29.7468, lng: -7.9740, address: 'المحكمة الابتدائية، طاطا', city: 'طاطا', postalCode: '87000' },
      { label: 'قسم قضاء الأسرة بأكادير', portalLabel: 'قسم قضاء الأسرة بأكادير', lat: 30.4275, lng: -9.5975, address: 'شارع الحسن الثاني، أكادير', city: 'أكادير', postalCode: '80000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بكلميم',
    portalLabel: 'كلميم',
    category: 'civil',
    lat: 28.9836, lng: -10.0573, address: 'المحكمة الاستئنافية، كلميم', city: 'كلميم', postalCode: '81000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بكلميم', portalLabel: 'كلميم', lat: 28.9840, lng: -10.0570, address: 'المحكمة الابتدائية، كلميم', city: 'كلميم', postalCode: '81000' },
      { label: 'المحكمة الابتدائية بطانطان', portalLabel: 'طانطان', lat: 28.4378, lng: -11.1033, address: 'المحكمة الابتدائية، طانطان', city: 'طانطان', postalCode: '82000' },
      { label: 'المحكمة الابتدائية بأسا الزاك', portalLabel: 'أسا الزاك', lat: 28.6072, lng: -9.4284, address: 'المحكمة الابتدائية، أسا الزاك', city: 'أسا الزاك', postalCode: '81100' },
      { label: 'المحكمة الابتدائية بسيدي إفني', portalLabel: 'سيدي إفني', lat: 29.3796, lng: -10.1724, address: 'المحكمة الابتدائية، سيدي إفني', city: 'سيدي إفني', postalCode: '85200' },
      { label: 'قسم قضاء الأسرة بكلميم', portalLabel: 'قسم قضاء الأسرة بكلميم', lat: 28.9830, lng: -10.0580, address: 'المحكمة الابتدائية، كلميم', city: 'كلميم', postalCode: '81000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بالعيون',
    portalLabel: 'العيون',
    category: 'civil',
    lat: 27.1536, lng: -13.1993, address: 'شارع مكة المكرمة، العيون', city: 'العيون', postalCode: '70000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بالعيون', portalLabel: 'العيون', lat: 27.1540, lng: -13.1990, address: 'شارع مكة المكرمة، العيون', city: 'العيون', postalCode: '70000' },
      { label: 'المحكمة الابتدائية ببوجدور', portalLabel: 'بوجدور', lat: 26.1285, lng: -14.4840, address: 'المحكمة الابتدائية، بوجدور', city: 'بوجدور', postalCode: '71000' },
      { label: 'المحكمة الابتدائية بالسمارة', portalLabel: 'السمارة', lat: 26.7418, lng: -11.6711, address: 'المحكمة الابتدائية، السمارة', city: 'السمارة', postalCode: '72000' },
      { label: 'المحكمة الابتدائية بالداخلة', portalLabel: 'الداخلة', lat: 23.6848, lng: -15.9579, address: 'المحكمة الابتدائية، الداخلة', city: 'الداخلة', postalCode: '73000' },
      { label: 'قسم قضاء الأسرة بالعيون', portalLabel: 'قسم قضاء الأسرة بالعيون', lat: 27.1530, lng: -13.2000, address: 'شارع مكة المكرمة، العيون', city: 'العيون', postalCode: '70000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بطنجة',
    portalLabel: 'طنجة',
    category: 'civil',
    lat: 35.7673, lng: -5.7998, address: 'شارع المكسيك، طنجة', city: 'طنجة', postalCode: '90000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بطنجة', portalLabel: 'طنجة', lat: 35.7670, lng: -5.7995, address: 'شارع المكسيك، طنجة', city: 'طنجة', postalCode: '90000' },
      { label: 'المحكمة الابتدائية بأصيلة', portalLabel: 'أصيلة', lat: 35.4653, lng: -6.0340, address: 'المحكمة الابتدائية، أصيلة', city: 'أصيلة', postalCode: '90050' },
      { label: 'المحكمة الابتدائية بالعرائش', portalLabel: 'العرائش', lat: 35.1932, lng: -6.1551, address: 'المحكمة الابتدائية، العرائش', city: 'العرائش', postalCode: '92000' },
      { label: 'المحكمة الابتدائية بالقصر الكبير', portalLabel: 'القصر الكبير', lat: 35.0064, lng: -5.9008, address: 'المحكمة الابتدائية، القصر الكبير', city: 'القصر الكبير', postalCode: '92150' },
      { label: 'قسم قضاء الأسرة بطنجة', portalLabel: 'قسم قضاء الأسرة بطنجة', lat: 35.7678, lng: -5.8000, address: 'شارع المكسيك، طنجة', city: 'طنجة', postalCode: '90000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بتطوان',
    portalLabel: 'تطوان',
    category: 'civil',
    lat: 35.5785, lng: -5.3684, address: 'شارع محمد الخامس، تطوان', city: 'تطوان', postalCode: '93000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بتطوان', portalLabel: 'تطوان', lat: 35.5780, lng: -5.3680, address: 'شارع محمد الخامس، تطوان', city: 'تطوان', postalCode: '93000' },
      { label: 'المحكمة الابتدائية بالمضيق', portalLabel: 'المضيق', lat: 35.6533, lng: -5.2911, address: 'المحكمة الابتدائية، المضيق', city: 'المضيق', postalCode: '93200' },
      { label: 'المحكمة الابتدائية بشفشاون', portalLabel: 'شفشاون', lat: 35.1688, lng: -5.2636, address: 'المحكمة الابتدائية، شفشاون', city: 'شفشاون', postalCode: '91000' },
      { label: 'المحكمة الابتدائية بوزان', portalLabel: 'وزان', lat: 34.8063, lng: -5.5786, address: 'المحكمة الابتدائية، وزان', city: 'وزان', postalCode: '91800' },
      { label: 'قسم قضاء الأسرة بتطوان', portalLabel: 'قسم قضاء الأسرة بتطوان', lat: 35.5790, lng: -5.3690, address: 'شارع محمد الخامس، تطوان', city: 'تطوان', postalCode: '93000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بسطات',
    portalLabel: 'سطات',
    category: 'civil',
    lat: 33.0015, lng: -7.6166, address: 'شارع محمد الخامس، سطات', city: 'سطات', postalCode: '26000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بسطات', portalLabel: 'سطات', lat: 33.0010, lng: -7.6160, address: 'شارع محمد الخامس، سطات', city: 'سطات', postalCode: '26000' },
      { label: 'المحكمة الابتدائية ببن أحمد', portalLabel: 'بن أحمد', lat: 33.0650, lng: -7.2460, address: 'المحكمة الابتدائية، بن أحمد', city: 'بن أحمد', postalCode: '26300' },
      { label: 'المحكمة الابتدائية ببرشيد', portalLabel: 'برشيد', lat: 33.2714, lng: -7.5870, address: 'المحكمة الابتدائية، برشيد', city: 'برشيد', postalCode: '26100' },
      { label: 'قسم قضاء الأسرة بسطات', portalLabel: 'قسم قضاء الأسرة بسطات', lat: 33.0020, lng: -7.6170, address: 'شارع محمد الخامس، سطات', city: 'سطات', postalCode: '26000' },
    ],
  },
  {
    label: 'محكمة الاستئناف ببني ملال',
    portalLabel: 'بني ملال',
    category: 'civil',
    lat: 32.3373, lng: -6.3498, address: 'شارع محمد الخامس، بني ملال', city: 'بني ملال', postalCode: '23000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية ببني ملال', portalLabel: 'بني ملال', lat: 32.3370, lng: -6.3495, address: 'شارع محمد الخامس، بني ملال', city: 'بني ملال', postalCode: '23000' },
      { label: 'المحكمة الابتدائية بقصبة تادلة', portalLabel: 'قصبة تادلة', lat: 32.5954, lng: -6.2714, address: 'المحكمة الابتدائية، قصبة تادلة', city: 'قصبة تادلة', postalCode: '23100' },
      { label: 'المحكمة الابتدائية بالفقيه بن صالح', portalLabel: 'الفقيه بن صالح', lat: 32.5000, lng: -6.6833, address: 'المحكمة الابتدائية، الفقيه بن صالح', city: 'الفقيه بن صالح', postalCode: '23200' },
      { label: 'المحكمة الابتدائية بسوق السبت', portalLabel: 'سوق السبت أولاد النمة', lat: 32.5322, lng: -6.9844, address: 'المحكمة الابتدائية، سوق السبت', city: 'سوق السبت', postalCode: '23350' },
      { label: 'المحكمة الابتدائية بأزيلال', portalLabel: 'أزيلال', lat: 31.9611, lng: -6.5710, address: 'المحكمة الابتدائية، أزيلال', city: 'أزيلال', postalCode: '22000' },
      { label: 'المحكمة الابتدائية بدمنات', portalLabel: 'دمنات', lat: 31.7351, lng: -6.8660, address: 'المحكمة الابتدائية، دمنات', city: 'دمنات', postalCode: '22100' },
      { label: 'المحكمة الابتدائية بخنيفرة', portalLabel: 'خنيفرة', lat: 32.9340, lng: -5.6622, address: 'المحكمة الابتدائية، خنيفرة', city: 'خنيفرة', postalCode: '54000' },
      { label: 'قسم قضاء الأسرة ببني ملال', portalLabel: 'قسم قضاء الأسرة ببني ملال', lat: 32.3378, lng: -6.3500, address: 'شارع محمد الخامس، بني ملال', city: 'بني ملال', postalCode: '23000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بخريبكة',
    portalLabel: 'خريبكة',
    category: 'civil',
    lat: 32.8854, lng: -6.9063, address: 'شارع محمد الخامس، خريبكة', city: 'خريبكة', postalCode: '25000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بخريبكة', portalLabel: 'خريبكة', lat: 32.8850, lng: -6.9060, address: 'شارع محمد الخامس، خريبكة', city: 'خريبكة', postalCode: '25000' },
      { label: 'المحكمة الابتدائية بوادي زم', portalLabel: 'وادي زم', lat: 32.8614, lng: -6.5686, address: 'المحكمة الابتدائية، وادي زم', city: 'وادي زم', postalCode: '25200' },
      { label: 'المحكمة الابتدائية بأبي الجعد', portalLabel: 'أبي الجعد', lat: 32.5460, lng: -6.5905, address: 'المحكمة الابتدائية، أبي الجعد', city: 'أبي الجعد', postalCode: '25100' },
      { label: 'قسم قضاء الأسرة بخريبكة', portalLabel: 'قسم قضاء الأسرة بخريبكة', lat: 32.8858, lng: -6.9065, address: 'شارع محمد الخامس، خريبكة', city: 'خريبكة', postalCode: '25000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بوجدة',
    portalLabel: 'وجدة',
    category: 'civil',
    lat: 34.6814, lng: -1.9086, address: 'شارع محمد الخامس، وجدة', city: 'وجدة', postalCode: '60000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بوجدة', portalLabel: 'وجدة', lat: 34.6810, lng: -1.9080, address: 'شارع محمد الخامس، وجدة', city: 'وجدة', postalCode: '60000' },
      { label: 'المحكمة الابتدائية بجرادة', portalLabel: 'جرادة', lat: 34.3100, lng: -2.1600, address: 'المحكمة الابتدائية، جرادة', city: 'جرادة', postalCode: '60100' },
      { label: 'المحكمة الابتدائية بتاوريرت', portalLabel: 'تاوريرت', lat: 34.4067, lng: -2.8923, address: 'المحكمة الابتدائية، تاوريرت', city: 'تاوريرت', postalCode: '60500' },
      { label: 'المحكمة الابتدائية ببركان', portalLabel: 'بركان', lat: 34.9200, lng: -2.3200, address: 'المحكمة الابتدائية، بركان', city: 'بركان', postalCode: '63300' },
      { label: 'المحكمة الابتدائية بفجيج', portalLabel: 'فجيج', lat: 32.1143, lng: -1.2300, address: 'المحكمة الابتدائية، فجيج', city: 'فجيج', postalCode: '61200' },
      { label: 'قسم قضاء الأسرة بوجدة', portalLabel: 'قسم قضاء الأسرة بوجدة', lat: 34.6818, lng: -1.9090, address: 'شارع محمد الخامس، وجدة', city: 'وجدة', postalCode: '60000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بالناظور',
    portalLabel: 'الناظور',
    category: 'civil',
    lat: 35.1740, lng: -2.9287, address: 'شارع الحسن الثاني، الناظور', city: 'الناظور', postalCode: '62000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بالناظور', portalLabel: 'الناظور', lat: 35.1735, lng: -2.9285, address: 'شارع الحسن الثاني، الناظور', city: 'الناظور', postalCode: '62000' },
      { label: 'المحكمة الابتدائية بالدريوش', portalLabel: 'الدريوش', lat: 34.9783, lng: -3.3876, address: 'المحكمة الابتدائية، الدريوش', city: 'الدريوش', postalCode: '62050' },
      { label: 'قسم قضاء الأسرة بالناظور', portalLabel: 'قسم قضاء الأسرة بالناظور', lat: 35.1745, lng: -2.9290, address: 'شارع الحسن الثاني، الناظور', city: 'الناظور', postalCode: '62000' },
    ],
  },
  {
    label: 'محكمة الاستئناف بالحسيمة',
    portalLabel: 'الحسيمة',
    category: 'civil',
    lat: 35.2517, lng: -3.9372, address: 'شارع محمد الخامس، الحسيمة', city: 'الحسيمة', postalCode: '32000',
    primaryCourts: [
      { label: 'المحكمة الابتدائية بالحسيمة', portalLabel: 'الحسيمة', lat: 35.2515, lng: -3.9370, address: 'شارع محمد الخامس، الحسيمة', city: 'الحسيمة', postalCode: '32000' },
      { label: 'المحكمة الابتدائية بتارجيست', portalLabel: 'تارجيست', lat: 34.9386, lng: -4.3186, address: 'المحكمة الابتدائية، تارجيست', city: 'تارجيست', postalCode: '32100' },
      { label: 'قسم قضاء الأسرة بالحسيمة', portalLabel: 'قسم قضاء الأسرة بالحسيمة', lat: 35.2520, lng: -3.9375, address: 'شارع محمد الخامس، الحسيمة', city: 'الحسيمة', postalCode: '32000' },
    ],
  },

  // ═══════════════════════════════════════════════════════════
  // COMMERCIAL APPELLATE COURTS (5)
  // ═══════════════════════════════════════════════════════════
  {
    label: 'محكمة الاستئناف التجارية بالدار البيضاء',
    portalLabel: 'التجارية بالدار البيضاء',
    category: 'commercial',
    lat: 33.5950, lng: -7.6190, address: 'شارع 10 مارس، الدار البيضاء', city: 'الدار البيضاء', postalCode: '20000',
    primaryCourts: [
      { label: 'المحكمة التجارية بالرباط', portalLabel: 'الرباط', lat: 34.0150, lng: -6.8320, address: 'حي الرياض، الرباط', city: 'الرباط', postalCode: '10000' },
      { label: 'المحكمة التجارية بالدار البيضاء', portalLabel: 'الدار البيضاء', lat: 33.5945, lng: -7.6185, address: 'شارع 10 مارس، الدار البيضاء', city: 'الدار البيضاء', postalCode: '20000' },
    ],
  },
  {
    label: 'محكمة الاستئناف التجارية بفاس',
    portalLabel: 'التجارية بفاس',
    category: 'commercial',
    lat: 34.0360, lng: -5.0050, address: 'طريق إيموزار، فاس', city: 'فاس', postalCode: '30000',
    primaryCourts: [
      { label: 'المحكمة التجارية بفاس', portalLabel: 'فاس', lat: 34.0355, lng: -5.0045, address: 'طريق إيموزار، فاس', city: 'فاس', postalCode: '30000' },
      { label: 'المحكمة التجارية بوجدة', portalLabel: 'وجدة', lat: 34.6820, lng: -1.9070, address: 'شارع الأمير سيدي محمد، وجدة', city: 'وجدة', postalCode: '60000' },
    ],
  },
  {
    label: 'محكمة الاستئناف التجارية بمراكش',
    portalLabel: 'التجارية بمراكش',
    category: 'commercial',
    lat: 31.6310, lng: -7.9830, address: 'حي جليز، مراكش', city: 'مراكش', postalCode: '40000',
    primaryCourts: [
      { label: 'المحكمة التجارية بمراكش', portalLabel: 'مراكش', lat: 31.6315, lng: -7.9835, address: 'حي جليز، مراكش', city: 'مراكش', postalCode: '40000' },
      { label: 'المحكمة التجارية ببني ملال', portalLabel: 'بني ملال', lat: 32.3385, lng: -6.3510, address: 'شارع محمد الخامس، بني ملال', city: 'بني ملال', postalCode: '23000' },
    ],
  },
  {
    label: 'محكمة الاستئناف التجارية بطنجة',
    portalLabel: 'التجارية بطنجة',
    category: 'commercial',
    lat: 35.7685, lng: -5.8010, address: 'شارع المكسيك، طنجة', city: 'طنجة', postalCode: '90000',
    primaryCourts: [
      { label: 'المحكمة التجارية بطنجة', portalLabel: 'طنجة', lat: 35.7680, lng: -5.8005, address: 'شارع المكسيك، طنجة', city: 'طنجة', postalCode: '90000' },
    ],
  },
  {
    label: 'محكمة الاستئناف التجارية بأكادير',
    portalLabel: 'التجارية بأكادير',
    category: 'commercial',
    lat: 30.4290, lng: -9.5970, address: 'شارع الحسن الثاني، أكادير', city: 'أكادير', postalCode: '80000',
    primaryCourts: [
      { label: 'المحكمة التجارية بأكادير', portalLabel: 'أكادير', lat: 30.4285, lng: -9.5965, address: 'شارع الحسن الثاني، أكادير', city: 'أكادير', postalCode: '80000' },
      { label: 'المحكمة التجارية بالعيون', portalLabel: 'العيون', lat: 27.1550, lng: -13.1980, address: 'شارع مكة المكرمة، العيون', city: 'العيون', postalCode: '70000' },
      { label: 'المحكمة التجارية بالداخلة', portalLabel: 'الداخلة', lat: 23.6855, lng: -15.9570, address: 'المحكمة التجارية، الداخلة', city: 'الداخلة', postalCode: '73000' },
    ],
  },

  // ═══════════════════════════════════════════════════════════
  // ADMINISTRATIVE APPELLATE COURTS (5)
  // ═══════════════════════════════════════════════════════════
  {
    label: 'محكمة الاستئناف الإدارية بالرباط',
    portalLabel: 'الإدارية بالرباط',
    category: 'administrative',
    lat: 34.0230, lng: -6.8380, address: 'حي الرياض، الرباط', city: 'الرباط', postalCode: '10000',
    primaryCourts: [
      { label: 'المحكمة الإدارية بالرباط', portalLabel: 'الرباط', lat: 34.0225, lng: -6.8375, address: 'حي الرياض، الرباط', city: 'الرباط', postalCode: '10000' },
      { label: 'المحكمة الإدارية بالدار البيضاء', portalLabel: 'الدار البيضاء', lat: 33.5920, lng: -7.6150, address: 'شارع 10 مارس، الدار البيضاء', city: 'الدار البيضاء', postalCode: '20000' },
    ],
  },
  {
    label: 'محكمة الاستئناف الإدارية بفاس',
    portalLabel: 'الإدارية بفاس',
    category: 'administrative',
    lat: 34.0370, lng: -5.0060, address: 'طريق إيموزار، فاس', city: 'فاس', postalCode: '30000',
    primaryCourts: [
      { label: 'المحكمة الإدارية بفاس', portalLabel: 'فاس', lat: 34.0365, lng: -5.0055, address: 'طريق إيموزار، فاس', city: 'فاس', postalCode: '30000' },
      { label: 'المحكمة الإدارية بوجدة', portalLabel: 'وجدة', lat: 34.6825, lng: -1.9075, address: 'شارع الأمير سيدي محمد، وجدة', city: 'وجدة', postalCode: '60000' },
    ],
  },
  {
    label: 'محكمة الاستئناف الإدارية بمراكش',
    portalLabel: 'الإدارية بمراكش',
    category: 'administrative',
    lat: 31.6320, lng: -7.9840, address: 'حي جليز، مراكش', city: 'مراكش', postalCode: '40000',
    primaryCourts: [
      { label: 'المحكمة الإدارية بمراكش', portalLabel: 'مراكش', lat: 31.6325, lng: -7.9845, address: 'حي جليز، مراكش', city: 'مراكش', postalCode: '40000' },
    ],
  },
  {
    label: 'محكمة الاستئناف الإدارية بطنجة',
    portalLabel: 'الإدارية بطنجة',
    category: 'administrative',
    lat: 35.7690, lng: -5.8020, address: 'شارع المكسيك، طنجة', city: 'طنجة', postalCode: '90000',
    primaryCourts: [
      { label: 'المحكمة الإدارية بطنجة', portalLabel: 'طنجة', lat: 35.7695, lng: -5.8025, address: 'شارع المكسيك، طنجة', city: 'طنجة', postalCode: '90000' },
    ],
  },
  {
    label: 'محكمة الاستئناف الإدارية بأكادير',
    portalLabel: 'الإدارية بأكادير',
    category: 'administrative',
    lat: 30.4295, lng: -9.5960, address: 'شارع الحسن الثاني، أكادير', city: 'أكادير', postalCode: '80000',
    primaryCourts: [
      { label: 'المحكمة الإدارية بأكادير', portalLabel: 'أكادير', lat: 30.4300, lng: -9.5955, address: 'شارع الحسن الثاني، أكادير', city: 'أكادير', postalCode: '80000' },
    ],
  },
];

/**
 * Filter appellate courts based on a case code.
 */
export function filterAppellateByCode(code: string): AppellateCourt[] {
  const category = getCategoryFromCode(code);
  return COURT_HIERARCHY.filter(ac => ac.category === category);
}

/**
 * Try to auto-detect appellate + primary court from a court name stored in the DB.
 */
export function detectCourtsFromName(courtName: string | null | undefined): {
  appealIdx: number;
  primaryIdx: number;
} {
  if (!courtName) return { appealIdx: -1, primaryIdx: -1 };
  const name = courtName.trim();

  for (let i = 0; i < COURT_HIERARCHY.length; i++) {
    const ac = COURT_HIERARCHY[i];
    if (name.includes(ac.label) || name.includes(ac.portalLabel)) {
      return { appealIdx: i, primaryIdx: -1 };
    }
    for (let j = 0; j < ac.primaryCourts.length; j++) {
      const pc = ac.primaryCourts[j];
      if (name.includes(pc.label) || name.includes(pc.portalLabel)) {
        return { appealIdx: i, primaryIdx: j };
      }
    }
  }
  return { appealIdx: -1, primaryIdx: -1 };
}

/**
 * Auto-resolve appellate court portal label and primary court portal label
 * from the court name stored in the case. Returns both for the sync engine.
 */
export function resolvePortalCourts(courtName: string | null | undefined, code?: string): {
  appealPortalLabel: string | null;
  primaryPortalLabel: string | null;
  appealLabel: string | null;
  primaryLabel: string | null;
} {
  const detected = detectCourtsFromName(courtName);
  if (detected.appealIdx < 0) return { appealPortalLabel: null, primaryPortalLabel: null, appealLabel: null, primaryLabel: null };

  const ac = COURT_HIERARCHY[detected.appealIdx];
  const pc = detected.primaryIdx >= 0 ? ac.primaryCourts[detected.primaryIdx] : null;

  return {
    appealPortalLabel: ac.portalLabel,
    primaryPortalLabel: pc?.portalLabel || null,
    appealLabel: ac.label,
    primaryLabel: pc?.label || null,
  };
}

/**
 * Validate that a case code matches the selected appellate court category.
 * Returns an error message if mismatched, or null if valid.
 */
export function validateHierarchy(code: string, appealIdx: number): string | null {
  if (!code || code.length !== 4 || appealIdx < 0) return null;
  const codeCategory = getCategoryFromCode(code);
  const courtCategory = COURT_HIERARCHY[appealIdx]?.category;
  if (!courtCategory) return null;

  if (codeCategory !== courtCategory) {
    const categoryLabels: Record<CourtCategory, string> = {
      civil: 'مدني/جنائي/أسري',
      commercial: 'تجاري',
      administrative: 'إداري',
    };
    return `عدم تطابق: الرمز ${code} يشير إلى ملف ${categoryLabels[codeCategory]}، لكن المحكمة المختارة ${categoryLabels[courtCategory]}`;
  }
  return null;
}

/**
 * Reverse lookup: given a primary court label, find its parent appellate court index.
 * Returns the global index in COURT_HIERARCHY, or -1 if not found.
 */
export function findAppellateByPrimary(primaryLabel: string): number {
  if (!primaryLabel) return -1;
  const normalized = primaryLabel.trim();
  for (let i = 0; i < COURT_HIERARCHY.length; i++) {
    const ac = COURT_HIERARCHY[i];
    if (ac.primaryCourts.some(pc => pc.label === normalized)) {
      return i;
    }
  }
  return -1;
}

/**
 * Parse a composite case number string "numero/code/annee" into parts.
 */
export function parseCaseNumber(composite: string): { numero: string; code: string; annee: string } {
  const parts = composite.split('/');
  return {
    numero: parts[0]?.trim() || '',
    code: parts[1]?.trim() || '',
    annee: parts[2]?.trim() || '',
  };
}


export interface FlatCourtEntry {
  label: string;
  portalLabel: string;
  level: 'ابتدائية' | 'استئناف' | 'نقض';
  /** Index of parent appellate in COURT_HIERARCHY (-1 for appellate/نقض) */
  appellateIdx: number;
  category: CourtCategory;
  /** Parent appellate court label (for display) */
  parentLabel?: string;
}

/**
 * Build a flat searchable list of ALL courts (appellate + primary + نقض).
 * Optionally filter by case code category.
 */
export function buildFlatCourtList(caseCode?: string): FlatCourtEntry[] {
  const codeCategory = caseCode && caseCode.length === 4 ? getCategoryFromCode(caseCode) : null;
  const list: FlatCourtEntry[] = [];

  // Add محكمة النقض
  if (!codeCategory || codeCategory === 'civil') {
    list.push({ label: 'محكمة النقض', portalLabel: 'النقض', level: 'نقض', appellateIdx: -1, category: 'civil' });
  }

  for (let i = 0; i < COURT_HIERARCHY.length; i++) {
    const ac = COURT_HIERARCHY[i];
    if (codeCategory && ac.category !== codeCategory) continue;

    // Add appellate court itself
    list.push({ label: ac.label, portalLabel: ac.portalLabel, level: 'استئناف', appellateIdx: i, category: ac.category });

    // Add all primary/specialized courts under it
    for (const pc of ac.primaryCourts) {
      list.push({ label: pc.label, portalLabel: pc.portalLabel, level: 'ابتدائية', appellateIdx: i, category: ac.category, parentLabel: ac.label });
    }
  }

  return list;
}

/**
 * Compose case number from parts.
 */
export function composeCaseNumber(numero: string, code: string, annee: string): string {
  return `${numero}/${code}/${annee}`;
}

export function generateCourtSlug(label: string): string {
  return label
    .replace(/\s+/g, '-')
    .replace(/[^\u0600-\u06FF\w-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export interface CourtPageData {
  slug: string;
  label: string;
  level: 'ابتدائية' | 'استئناف' | 'نقض';
  category: CourtCategory;
  lat: number;
  lng: number;
  address: string;
  city: string;
  postalCode?: string;
  phone?: string;
  parentCourt?: { label: string; slug: string };
  childCourts: { label: string; slug: string }[];
  siblingCourts: { label: string; slug: string }[];
  sameCityCourts: { label: string; slug: string }[];
  jurisdiction: string;
  caseTypes: string[];
  portalLabel: string;
}

const JURISDICTION_MAP: Record<CourtCategory, string> = {
  civil: 'القضايا المدنية والجنائية والأسرية والعقارية والاجتماعية',
  commercial: 'النزاعات التجارية وصعوبات المقاولة والقضايا الاستعجالية التجارية',
  administrative: 'الطعون ضد القرارات الإدارية ومنازعات الوظيفة العمومية والضرائب',
};

const CASE_TYPES_MAP: Record<CourtCategory, string[]> = {
  civil: ['قضايا مدنية', 'قضايا جنائية', 'أحوال شخصية', 'قضايا عقارية', 'قضايا اجتماعية', 'قضاء القرب'],
  commercial: ['قضايا تجارية', 'صعوبات المقاولة', 'قضايا استعجالية تجارية'],
  administrative: ['قضايا إدارية', 'منازعات الوظيفة العمومية', 'قضايا ضريبية', 'نزع الملكية'],
};

export const COURT_OF_CASSATION: CourtPageData = {
  slug: 'محكمة-النقض',
  label: 'محكمة النقض',
  level: 'نقض',
  category: 'civil',
  lat: 34.0181, lng: -6.8326, address: 'شارع النخيل، حي الرياض، الرباط', city: 'الرباط', postalCode: '10000',
  parentCourt: undefined,
  childCourts: [],
  siblingCourts: [],
  sameCityCourts: [],
  jurisdiction: 'أعلى هيئة قضائية في المملكة المغربية — تراقب تطبيق القانون وتوحّد الاجتهاد القضائي',
  caseTypes: ['الطعن بالنقض', 'مراجعة الأحكام', 'تنازع الاختصاص'],
  portalLabel: 'النقض',
};

export function getAllCourtPages(): CourtPageData[] {
  const pages: CourtPageData[] = [COURT_OF_CASSATION];

  for (let i = 0; i < COURT_HIERARCHY.length; i++) {
    const ac = COURT_HIERARCHY[i];
    const acSlug = generateCourtSlug(ac.label);

    const childSlugs = ac.primaryCourts.map(pc => ({
      label: pc.label,
      slug: generateCourtSlug(pc.label),
    }));

    const sameCityAc = COURT_HIERARCHY
      .filter((other, idx) => idx !== i && other.city === ac.city)
      .map(other => ({ label: other.label, slug: generateCourtSlug(other.label) }));

    pages.push({
      slug: acSlug,
      label: ac.label,
      level: 'استئناف',
      category: ac.category,
      lat: ac.lat, lng: ac.lng, address: ac.address, city: ac.city,
      postalCode: ac.postalCode, phone: ac.phone,
      parentCourt: { label: 'محكمة النقض', slug: 'محكمة-النقض' },
      childCourts: childSlugs,
      siblingCourts: [],
      sameCityCourts: sameCityAc,
      jurisdiction: JURISDICTION_MAP[ac.category],
      caseTypes: CASE_TYPES_MAP[ac.category],
      portalLabel: ac.portalLabel,
    });

    for (let j = 0; j < ac.primaryCourts.length; j++) {
      const pc = ac.primaryCourts[j];
      const pcSlug = generateCourtSlug(pc.label);
      const siblings = ac.primaryCourts
        .filter((_, idx) => idx !== j)
        .map(sib => ({ label: sib.label, slug: generateCourtSlug(sib.label) }));

      const sameCityPc = COURT_HIERARCHY
        .flatMap(otherAc => otherAc.primaryCourts.filter(otherPc => otherPc.city === pc.city && otherPc.label !== pc.label))
        .map(otherPc => ({ label: otherPc.label, slug: generateCourtSlug(otherPc.label) }));

      pages.push({
        slug: pcSlug,
        label: pc.label,
        level: 'ابتدائية',
        category: ac.category,
        lat: pc.lat, lng: pc.lng, address: pc.address, city: pc.city,
        postalCode: pc.postalCode, phone: pc.phone,
        parentCourt: { label: ac.label, slug: acSlug },
        childCourts: [],
        siblingCourts: siblings,
        sameCityCourts: sameCityPc,
        jurisdiction: JURISDICTION_MAP[ac.category],
        caseTypes: CASE_TYPES_MAP[ac.category],
        portalLabel: pc.portalLabel,
      });
    }
  }

  COURT_OF_CASSATION.childCourts = COURT_HIERARCHY
    .map(ac => ({ label: ac.label, slug: generateCourtSlug(ac.label) }));

  return pages;
}

export function findCourtBySlug(slug: string): CourtPageData | undefined {
  return getAllCourtPages().find(c => c.slug === slug);
}
