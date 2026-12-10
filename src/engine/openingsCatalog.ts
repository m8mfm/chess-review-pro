import openingsRaw from './openingsData.json';

export type OpeningLevel = 'beginner' | 'intermediate' | 'advanced' | 'master';

export interface CuratedOpeningLesson {
  id: string;
  eco: string;
  nameEn: string;
  nameAr: string;
  level: OpeningLevel;
  eloRange: string;
  side: 'w' | 'b';
  moves: string[]; // SAN moves from starting position
  planAr: string;
  trapAr: string;
}

export interface EcoSearchItem {
  epd: string;
  eco: string;
  name: string;
}

export const LEVEL_META: Record<OpeningLevel, { titleAr: string; elo: string; color: string }> = {
  beginner: { titleAr: 'مبتدئ', elo: '600 – 1000', color: '#81B64C' },
  intermediate: { titleAr: 'متوسط', elo: '1000 – 1500', color: '#26C2A3' },
  advanced: { titleAr: 'متقدم', elo: '1500 – 2000', color: '#E58F2A' },
  master: { titleAr: 'ماستر', elo: '2000+', color: '#C96CF6' },
};

export const CURATED_OPENINGS: CuratedOpeningLesson[] = [
  // BEGINNER (600 - 1000)
  {
    id: 'italian',
    eco: 'C50',
    nameEn: 'Italian Game',
    nameAr: 'الافتتاح الإيطالي',
    level: 'beginner',
    eloRange: '600 – 1000',
    side: 'w',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd3', 'd6', 'O-O'],
    planAr: 'سيطر على الوسط، انشر الحصان والفيل بسرعة باتجاه نقطة الضعف f7، ثم بيّت وادفع d4 لبناء وسط قوي.',
    trapAr: 'انتبه لهجوم الـ Fried Liver (Ng5) إذا لعبت بالأسود: لازم تدفع d5 بعد Ng5 أو ترد بـ Bc5.',
  },
  {
    id: 'london',
    eco: 'D02',
    nameEn: 'London System',
    nameAr: 'نظام لندن',
    level: 'beginner',
    eloRange: '600 – 1000',
    side: 'w',
    moves: ['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'e6', 'Nf3', 'Bd6', 'Bg3', 'O-O', 'Bd3'],
    planAr: 'بناء هرم بيادق صلب (c3-d4-e3) مع إخراج الفيل قبل e3. سهل التعلّم ويحميك من معظم الفخاخ المبكرة.',
    trapAr: 'لا تنسَ بيدق b2 إذا أخرج خصمك وزيره على b6؛ ردّ بـ Qc1 أو Qb3.',
  },
  {
    id: 'four-knights',
    eco: 'C47',
    nameEn: 'Four Knights Game',
    nameAr: 'افتتاح الأحصنة الأربعة',
    level: 'beginner',
    eloRange: '600 – 1000',
    side: 'w',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6', 'Bb5', 'Bb4', 'O-O', 'O-O', 'd3'],
    planAr: 'تطبيق مثالي لمبادئ الافتتاح: نشر القطع الخفيفة نحو الوسط والتبييت السريع بدون مخاطرة.',
    trapAr: 'تجنب تقليد خصمك حرفياً بعد Bg5 لأنها قد تورطك بربط مزعج على الحصان.',
  },
  {
    id: 'scandinavian',
    eco: 'B01',
    nameEn: 'Scandinavian Defense',
    nameAr: 'الدفاع الاسكندنافي',
    level: 'beginner',
    eloRange: '600 – 1000',
    side: 'b',
    moves: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5', 'd4', 'Nf6', 'Nf3', 'Bf5'],
    planAr: 'اكسر خطة الأبيض من النقلة الأولى! تراجع بالوزير إلى a5 أو d6، ثم انشر الفيل الأبيض قبل لعب e6.',
    trapAr: 'لا تُبقِ الوزير في وسط الرقعة بعد Nc3 حتى لا يخسر وقتاً ثميناً بالمطاردات.',
  },

  // INTERMEDIATE (1000 - 1500)
  {
    id: 'queens-gambit',
    eco: 'D06',
    nameEn: "Queen's Gambit",
    nameAr: 'غامبيت الوزير',
    level: 'intermediate',
    eloRange: '1000 – 1500',
    side: 'w',
    moves: ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O', 'Nf3'],
    planAr: 'اضغط على بيدق d5 لتسيطر على الوسط وتفتح عمود c للرخ. إذا قبل الخصم الغامبيت تستعيد البيدق بسهولة.',
    trapAr: 'بالأسود لا تحاول التمسك ببيدق c4 بـ b5 لأن الأبيض يضربك بـ a4 وQf3 ويكسب الرخ.',
  },
  {
    id: 'caro-kann',
    eco: 'B12',
    nameEn: 'Caro-Kann Defense',
    nameAr: 'دفاع كاروكان',
    level: 'intermediate',
    eloRange: '1000 – 1500',
    side: 'b',
    moves: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5', 'Ng3', 'Bg6', 'h4', 'h6'],
    planAr: 'دفاع صلب جداً ضد e4 يمنحك بنية بيادق رائعة ونهايات مباراة متفوقة مع إخراج الفيل إلى f5.',
    trapAr: 'إذا لعب الأبيض h4 بعد Bg6 يجب أن تفتح مهرباً للفيل بـ h6 وإلا سيُحبس الفيل!',
  },
  {
    id: 'scotch',
    eco: 'C45',
    nameEn: 'Scotch Game',
    nameAr: 'الافتتاح الاسكتلندي',
    level: 'intermediate',
    eloRange: '1000 – 1500',
    side: 'w',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4', 'Bc5', 'Be3', 'Qf6', 'c3'],
    planAr: 'افتح الوسط مبكراً بالنقلة 3.d4 لتأخذ مساحة أكبر وهجوماً سريعاً وتتجنب خطوط الإيطالي الطويلة.',
    trapAr: 'انتبه لتهديد Qf6 الذي يضغط على الحصان في d4؛ احمه دائماً بـ c3 أو Be3.',
  },
  {
    id: 'vienna',
    eco: 'C25',
    nameEn: 'Vienna Game',
    nameAr: 'افتتاح فيينا',
    level: 'intermediate',
    eloRange: '1000 – 1500',
    side: 'w',
    moves: ['e4', 'e5', 'Nc3', 'Nf6', 'f4', 'd5', 'fxe5', 'Nxe4', 'Nf3', 'Be7', 'd4'],
    planAr: 'جهّز ضربة f4 القوية للسيطرة على الوسط وفتح عمود f للرخ بعد التبييت القصير.',
    trapAr: 'إذا أخطأ الأسود ولعب exf4 بدل d5، ردّ بـ e5 لمطاردة الحصان واكتساح الوسط.',
  },

  // ADVANCED (1500 - 2000)
  {
    id: 'ruy-lopez',
    eco: 'C65',
    nameEn: 'Ruy Lopez (Spanish)',
    nameAr: 'الافتتاح الإسباني (روي لوبيز)',
    level: 'advanced',
    eloRange: '1500 – 2000',
    side: 'w',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6', 'O-O', 'Be7', 'Re1', 'b5', 'Bb3'],
    planAr: 'ضغط استراتيجي طويل المدى على الوسط عبر نقل الفيل إلى c2 وتجهيز d4 ومناورة الحصان Nbd2-f1-g3.',
    trapAr: 'فخ "سفينة نوح" (Noah’s Ark Trap): لا تأخذ بيدق d5 بحصانك ثم تترك الفيل محاصراً بـ c5 وc4.',
  },
  {
    id: 'sicilian-najdorf',
    eco: 'B90',
    nameEn: 'Sicilian Defense: Najdorf',
    nameAr: 'الدفاع الصقلي (نايدورف)',
    level: 'advanced',
    eloRange: '1500 – 2000',
    side: 'b',
    moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be3', 'e5'],
    planAr: 'أشرس سلاح للفوز بالأسود ضد e4: النقلة a6 تمنع قطع الأبيض من مربع b5 وتجهز هجوماً معاكساً على جناح الوزير.',
    trapAr: 'راقب دائماً تضحية الأبيض على e6 أو f5 إذا تأخرت في التبييت.',
  },
  {
    id: 'french',
    eco: 'C02',
    nameEn: 'French Defense',
    nameAr: 'الدفاع الفرنسي',
    level: 'advanced',
    eloRange: '1500 – 2000',
    side: 'b',
    moves: ['e4', 'e6', 'd4', 'd5', 'e5', 'c5', 'c3', 'Nc6', 'Nf3', 'Qb6'],
    planAr: 'اضرب سلسلة بيادق الأبيض فوراً بـ c5 وNc6 وQb6 للضغط على قاعدة السلسلة d4.',
    trapAr: 'تضحية الفيل اليوناني (Bxh7+) خطيرة جداً ضد الدفاع الفرنسي؛ جهّز دفاعاً لحماية h7 قبل التبييت.',
  },
  {
    id: 'kings-indian',
    eco: 'E60',
    nameEn: "King's Indian Defense",
    nameAr: 'الدفاع الهندي الملكي',
    level: 'advanced',
    eloRange: '1500 – 2000',
    side: 'b',
    moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6', 'Nf3', 'O-O', 'Be2', 'e5'],
    planAr: 'اترك للأبيض الوسط مؤقتاً ثم فجّره بـ e5 وf5 مع هجوم كاسح على جناح الملك.',
    trapAr: 'لا تتأخر بـ e5 أو c5 وإلا سيخنقك الأبيض بمساحته الكبيرة في الوسط.',
  },

  // MASTER (2000+)
  {
    id: 'nimzo-indian',
    eco: 'E20',
    nameEn: 'Nimzo-Indian Defense',
    nameAr: 'دفاع نيمزو-هندي',
    level: 'master',
    eloRange: '2000+',
    side: 'b',
    moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4', 'e3', 'O-O', 'Bd3', 'd5', 'Nf3', 'c5'],
    planAr: 'السيطرة على مربع e4 بربط الحصان وإحداث بيادق مزدوجة للأبيض على عمود c للعب عليها استراتيجياً.',
    trapAr: 'وازن دائماً بين التنازل عن زوج الفيلة وبين إغلاق الوسط لصالح أحصنتك.',
  },
  {
    id: 'catalan',
    eco: 'E04',
    nameEn: 'Catalan Opening',
    nameAr: 'الافتتاح الكاتالوني',
    level: 'master',
    eloRange: '2000+',
    side: 'w',
    moves: ['d4', 'Nf6', 'c4', 'e6', 'g3', 'd5', 'Bg2', 'dxc4', 'Nf3', 'Be7', 'O-O', 'O-O'],
    planAr: 'فيل g2 الوحشي يضغط على القطر الطويل بالكامل ويعوّض أي بيدق تضحي به بضغط موضعي خانق.',
    trapAr: 'لا تستعجل استرداد بيدق c4 على حساب سرعة انتشار القطع وتنسيقها.',
  },
  {
    id: 'grunfeld',
    eco: 'D85',
    nameEn: 'Grünfeld Defense',
    nameAr: 'دفاع غرونفيلد',
    level: 'master',
    eloRange: '2000+',
    side: 'b',
    moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'd5', 'cxd5', 'Nxd5', 'e4', 'Nxc3', 'bxc3', 'Bg7'],
    planAr: 'أعطِ الأبيض وسطاً ضخماً ثم دمّره بـ c5 وفيل g7 والضغط المركز على d4.',
    trapAr: 'دقيق تكتيكياً جداً؛ أي نقلة بطيئة تسمح لبيادق الأبيض باكتساح الرقعة.',
  },
  {
    id: 'english',
    eco: 'A20',
    nameEn: 'English Opening',
    nameAr: 'الافتتاح الإنجليزي',
    level: 'master',
    eloRange: '2000+',
    side: 'w',
    moves: ['c4', 'e5', 'Nc3', 'Nf6', 'g3', 'd5', 'cxd5', 'Nxd5', 'Bg2', 'Nb6', 'Nf3', 'Nc6'],
    planAr: 'افتتاح مرن جداً يمنحك لعب صقلي معكوس بنقلة إضافية وسيطرة بعيدة المدى على المربعات البيضاء.',
    trapAr: 'انتبه لتبديل الوسط السريع بـ d5؛ حافظ على نشاط فيل g2 دائماً.',
  },
];

let cachedEcoList: EcoSearchItem[] | null = null;

export function getAllEcoOpenings(): EcoSearchItem[] {
  if (!cachedEcoList) {
    const raw = openingsRaw as Record<string, [string, string]>;
    cachedEcoList = Object.entries(raw).map(([epd, [eco, name]]) => ({
      epd,
      eco,
      name,
    }));
  }
  return cachedEcoList;
}

export function searchEcoOpenings(query: string, limit = 60): EcoSearchItem[] {
  const q = query.trim().toLowerCase();
  const all = getAllEcoOpenings();
  if (!q) return all.slice(0, limit);
  const out: EcoSearchItem[] = [];
  for (let i = 0; i < all.length; i++) {
    const item = all[i];
    if (
      item.name.toLowerCase().includes(q) ||
      item.eco.toLowerCase().includes(q)
    ) {
      out.push(item);
      if (out.length >= limit) break;
    }
  }
  return out;
}
