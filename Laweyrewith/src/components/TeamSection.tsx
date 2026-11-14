import { ShieldCheck, Award, Briefcase, GraduationCap, CheckCircle } from 'lucide-react';
import teamPhoto1 from '@/assets/team-1.png';
import teamPhoto2 from '@/assets/team-2.png';
import teamPhoto3 from '@/assets/team-3.png';
import { useLanguage } from '@/context/LanguageContext';

interface TeamMember {
  img: string;
  name: string;
  role: string;
  credential: string;
  desc: string;
  expertise: string[];
  barNumber?: string;
}

interface TeamSectionProps {
  variant?: 'full' | 'compact';
}

const TeamSection = ({ variant = 'full' }: TeamSectionProps) => {
  const { t } = useLanguage();

  const team: TeamMember[] = [
    {
      img: teamPhoto1,
      name: t('الأستاذ علي لمباركي', 'Me Ali Lembarki'),
      role: t('المؤسس ورئيس هيئة التحرير القانوني', 'Fondateur & Directeur de Publication'),
      credential: t('هيئة المحامين بالدار البيضاء', 'Barreau de Casablanca'),
      desc: t(
        'محامي ممارس ومستشار متخصص في مساطر التقاضي المدني والتجاري والتحفيظ العقاري، وصاحب مبادرة توثيق وتبسيط المنظومة القانونية المغربية.',
        'Avocat au Barreau de Casablanca et consultant en contentieux des affaires, dédié à l\'accessibilité rigoureuse du droit marocain.'
      ),
      expertise: [
        t('المسطرة المدنية والتجارية', 'Procédure Civile & Commerciale'),
        t('التحفيظ العقاري والحقوق العينية', 'Immatriculation Foncière'),
        t('صعوبات المقاولة والشركات', 'Droit des Affaires & Sociétés'),
      ],
      barNumber: 'CAS-1428',
    },
    {
      img: teamPhoto3,
      name: t('ذ. مريم التازي', 'Me Meryem Tazi'),
      role: t('رئيسة قسم الدراسات والاجتهاد القضائي', 'Responsable Doctrine & Jurisprudence'),
      credential: t('دكتوراه في القانون الخاص المقارن', 'Doctorat en Droit Privé Comparé'),
      desc: t(
        'متخصصة في استقراء قرارات محكمة النقض المغربية وتحليل اتجاهات غرفها المدنية والاجتماعية والتجارية وإعداد التعليقات الفقهية الرصينة.',
        'Spécialiste de la jurisprudence de la Cour de Cassation et de l\'analyse des revues judiciaires spécialisées.'
      ),
      expertise: [
        t('قرارات محكمة النقض', 'Arrêts de Cassation'),
        t('مدونة الأسرة والميراث', 'Code de la Famille'),
        t('المنازعات الاجتماعية والعمالية', 'Contentieux Social & Travail'),
      ],
      barNumber: 'DOC-RAB-89',
    },
    {
      img: teamPhoto2,
      name: t('الأستاذ كريم الفاسي', 'Me Karim El Fassi'),
      role: t('مستشار النزاعات الإدارية والصفقات', 'Consultant Contentieux Administratif'),
      credential: t('هيئة المحامين بالرباط', 'Barreau de Rabat'),
      desc: t(
        'خبير في نزاعات الصفقات العمومية والمساطر الاستعجالية الإدارية، مراجع معتمد لجودة المذكرات القانونية ونماذج المقالات الافتتاحية.',
        'Expert en contentieux des marchés publics et procédures administratives d\'urgence, réviseur d\'actes de procédure.'
      ),
      expertise: [
        t('القضاء الإداري والتعويض', 'Contentieux Administratif'),
        t('منازعات الصفقات العمومية', 'Marchés Publics'),
        t('القضاء الاستعجالي وأوامر الأداء', 'Procédures d\'Urgence'),
      ],
      barNumber: 'RAB-3104',
    },
  ];

  return (
    <section className={`py-16 md:py-24 border-b border-[#E3DFD6] dark:border-[#2A2E33] ${
      variant === 'full' ? 'bg-[#F6F4EF] dark:bg-[#121416]' : 'bg-white dark:bg-[#1A1D20]'
    }`}>
      <div className="max-w-7xl mx-auto px-4 md:px-8">
        
        {/* Editorial Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 pb-6 border-b border-[#E3DFD6] dark:border-[#2A2E33] gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs text-[#A47E35] font-semibold mb-2 font-tabular">
              <Award className="w-3.5 h-3.5 text-[#A47E35]" />
              <span>{t('هيئة التحرير والمراجعة القانونية', 'Comité Éditorial & Praticiens')}</span>
            </div>
            <h2 className="font-naskh text-3xl md:text-4xl font-bold text-[#16191D] dark:text-[#ECEEF3]">
              {t('الكفاءات المرجعية وراء المنصة', 'L\'Équipe Éditoriale & Praticiens')}
            </h2>
          </div>
          <p className="text-[14px] text-[#5B6169] dark:text-[#8A929B] max-w-md leading-relaxed font-tabular">
            {t(
              'نخبة من المحامين والباحثين القانونيين يضمنون دقة كل استدلال قانوني ومطابقته للنصوص النافذة.',
              'Des juristes et avocats praticiens assurant la rigueur et l\'exactitude des références légales publiées.'
            )}
          </p>
        </div>

        {/* 3 Members Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
          {team.map((member, i) => (
            <div
              key={i}
              className="bg-white dark:bg-[#1A1D20] border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[10px] overflow-hidden flex flex-col justify-between shadow-sm hover:border-[#1F5A4E] dark:hover:border-[#98D2C3] transition-all"
            >
              <div>
                {/* Photo container */}
                <div className="relative h-[320px] sm:h-[350px] overflow-hidden bg-[#E3DFD6]/30">
                  <img
                    src={member.img}
                    alt={member.name}
                    loading="lazy"
                    className="w-full h-full object-cover object-top transition-transform duration-500 hover:scale-[1.02]"
                    style={{
                      filter: 'contrast(1.04) saturate(0.96)',
                    }}
                  />
                  {/* Seal overlay */}
                  <div className="absolute bottom-3 inset-x-3 bg-white/95 dark:bg-[#1A1D20]/95 backdrop-blur-sm border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[6px] px-3 py-2 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-[#1F5A4E] dark:text-[#98D2C3] flex items-center gap-1 font-tabular">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#3D7A55]" />
                      {member.credential}
                    </span>
                    {member.barNumber && (
                      <span className="text-[10px] font-mono text-[#5B6169] dark:text-[#8A929B] bg-[#F6F4EF] dark:bg-[#24282D] px-1.5 py-0.5 rounded-[3px] border border-[#E3DFD6] dark:border-[#2A2E33] font-tabular">
                        {member.barNumber}
                      </span>
                    )}
                  </div>
                </div>

                {/* Content */}
                <div className="p-5">
                  <div className="mb-3">
                    <h3 className="font-naskh text-xl font-bold text-[#16191D] dark:text-[#ECEEF3] mb-1">
                      {member.name}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs text-[#1F5A4E] dark:text-[#98D2C3] font-medium">
                      <Briefcase className="w-3 h-3 text-[#1F5A4E] dark:text-[#98D2C3]" />
                      <span>{member.role}</span>
                    </div>
                  </div>

                  <p className="text-[13px] text-[#5B6169] dark:text-[#8A929B] leading-relaxed mb-4">
                    {member.desc}
                  </p>
                </div>
              </div>

              {/* Competencies */}
              <div className="px-5 pb-5 pt-3 border-t border-[#E3DFD6] dark:border-[#2A2E33]">
                <div className="flex flex-wrap gap-1.5">
                  {member.expertise.map((exp, j) => (
                    <span
                      key={j}
                      className="text-[11px] bg-[#F6F4EF] dark:bg-[#24282D] text-[#5B6169] dark:text-[#ECEEF3] px-2 py-0.5 rounded-[4px] border border-[#E3DFD6] dark:border-[#2A2E33] font-tabular"
                    >
                      {exp}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>

      </div>
    </section>
  );
};

export default TeamSection;
