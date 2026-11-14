import {
  Calendar,
  Shield,
  ListTodo,
  RefreshCw,
  Gavel,
  DollarSign,
  FileText,
  Bell,
  UserCheck,
  Briefcase,
  Stamp,
  GraduationCap,
  Calculator,
  PenTool,
  User,
  Scale,
} from 'lucide-react';
import type { AppRole } from '@/hooks/useAuth';

export type NotificationCategory =
  | 'session'
  | 'deadline'
  | 'task'
  | 'procedure'
  | 'case'
  | 'finance'
  | 'content'
  | 'system';

export type NotificationPriority = 'critical' | 'high' | 'normal' | 'low';

export interface EnrichedNotification {
  id: string;
  user_id?: string;
  case_id?: string | null;
  session_id?: string | null;
  message: string;
  is_read: boolean;
  created_at: string;
  case_number?: string | null;
  case_title?: string | null;
  court?: string | null;
  category: NotificationCategory;
  priority: NotificationPriority;
  actionUrl: string;
  actionLabel: { ar: string; fr: string };
  categoryLabel: { ar: string; fr: string };
  priorityLabel: { ar: string; fr: string };
  roleGuidance: {
    roleName: { ar: string; fr: string };
    whyYou: { ar: string; fr: string };
    nextStep: { ar: string; fr: string };
    targetRoles: AppRole[];
  };
}

export interface RoleIntelligenceProfile {
  role: AppRole;
  title: { ar: string; fr: string };
  badgeColor: string;
  borderColor: string;
  iconBg: string;
  Icon: any;
  summary: { ar: string; fr: string };
  coreResponsibilities: { ar: string[]; fr: string[] };
  primaryCategories: NotificationCategory[];
  workflowConnection: { ar: string; fr: string };
  sampleAlerts: {
    category: NotificationCategory;
    priority: NotificationPriority;
    message: { ar: string; fr: string };
    actionHint: { ar: string; fr: string };
  }[];
}

export const CATEGORY_META: Record<
  NotificationCategory,
  {
    Icon: any;
    label: { ar: string; fr: string };
    badgeClass: string;
    iconBoxClass: string;
    dotClass: string;
  }
> = {
  session: {
    Icon: Calendar,
    label: { ar: 'جلسة قضائية', fr: 'Audience' },
    badgeClass: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20',
    iconBoxClass: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
    dotClass: 'bg-blue-500',
  },
  deadline: {
    Icon: Shield,
    label: { ar: 'أجل قانوني', fr: 'Délai légal' },
    badgeClass: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20',
    iconBoxClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
    dotClass: 'bg-rose-500',
  },
  task: {
    Icon: ListTodo,
    label: { ar: 'مهمة وتكليف', fr: 'Tâche' },
    badgeClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20',
    iconBoxClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
    dotClass: 'bg-amber-500',
  },
  procedure: {
    Icon: RefreshCw,
    label: { ar: 'إجراء ومزامنة محاكم', fr: 'Procédure & Mahakim' },
    badgeClass: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
    iconBoxClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
    dotClass: 'bg-emerald-500',
  },
  case: {
    Icon: Gavel,
    label: { ar: 'ملف وقضية', fr: 'Dossier' },
    badgeClass: 'bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/20',
    iconBoxClass: 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/20',
    dotClass: 'bg-teal-500',
  },
  finance: {
    Icon: DollarSign,
    label: { ar: 'مالية وأتعاب', fr: 'Finances & Honoraires' },
    badgeClass: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/20',
    iconBoxClass: 'bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/20',
    dotClass: 'bg-violet-500',
  },
  content: {
    Icon: FileText,
    label: { ar: 'محتوى ومقالات', fr: 'Contenu & Articles' },
    badgeClass: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/20',
    iconBoxClass: 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/20',
    dotClass: 'bg-cyan-500',
  },
  system: {
    Icon: Bell,
    label: { ar: 'تنبيه النظام', fr: 'Système' },
    badgeClass: 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/20',
    iconBoxClass: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
    dotClass: 'bg-slate-500',
  },
};

export const PRIORITY_META: Record<
  NotificationPriority,
  {
    label: { ar: string; fr: string };
    badgeClass: string;
    borderAccent: string;
  }
> = {
  critical: {
    label: { ar: 'عاجل وحرج', fr: 'Critique' },
    badgeClass: 'bg-rose-600 text-white border-rose-600',
    borderAccent: 'border-s-4 border-s-rose-500',
  },
  high: {
    label: { ar: 'أولوية عالية', fr: 'Haute priorité' },
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    borderAccent: 'border-s-4 border-s-amber-500',
  },
  normal: {
    label: { ar: 'عادي', fr: 'Normal' },
    badgeClass: 'bg-primary/10 text-primary border-primary/20',
    borderAccent: 'border-s-2 border-s-primary/40',
  },
  low: {
    label: { ar: 'معلوماتي', fr: 'Info' },
    badgeClass: 'bg-muted text-muted-foreground border-border',
    borderAccent: '',
  },
};

export const ROLE_INTELLIGENCE_MAP: Record<AppRole, RoleIntelligenceProfile> = {
  director: {
    role: 'director',
    title: { ar: 'المحامي المدير', fr: 'Avocat Directeur' },
    badgeColor: 'bg-primary/10 text-primary border-primary/25',
    borderColor: 'border-primary/30',
    iconBg: 'bg-primary text-primary-foreground',
    Icon: Scale,
    summary: {
      ar: 'الإشراف الكامل على المكتب، مراقبة الآجال الحاسمة، اعتماد المذكرات، ومتابعة الأداء المالي والفريق.',
      fr: 'Supervision complète du cabinet, suivi des délais critiques, validation des mémoires et contrôle financier.',
    },
    coreResponsibilities: {
      ar: [
        'مراقبة الآجال القانونية الحرجة لمنع سقوط الحق في الطعن',
        'الإشراف على الجلسات الكبرى والقرارات التمهيدية والقطعية',
        'متابعة المهام المتأخرة المسندة للمحامين المتمرنين والكتاب',
        'مراجعة التقارير المالية وبيانات التصفية والأتعاب',
      ],
      fr: [
        'Surveiller les délais légaux critiques (appel, cassation)',
        'Superviser les audiences majeures et jugements rendus',
        'Suivre les tâches en retard de l\'équipe',
        'Valider les états d\'honoraires et de liquidation',
      ],
    },
    primaryCategories: ['deadline', 'session', 'case', 'task', 'finance', 'procedure'],
    workflowConnection: {
      ar: 'يستقبل تنبيهات التصعيد من جميع الأقسام (الإجراءات، المحاسبة، المتمرنين) لاتخاذ القرار النهائي.',
      fr: 'Reçoit les alertes d\'escalade de tous les pôles pour prise de décision stratégique.',
    },
    sampleAlerts: [
      {
        category: 'deadline',
        priority: 'critical',
        message: {
          ar: 'تحذير حرج: أجل الاستئناف في الملف التجاري ينتهي بعد يومين',
          fr: 'Alerte critique : Le délai d\'appel expire dans 2 jours',
        },
        actionHint: {
          ar: 'توجيه المدير: تكليف محامي شريك أو متمرن بإيداع مقال الاستئناف فورا ومراقبة وصل الإيداع.',
          fr: 'Action Directeur : Assigner le dépôt immédiat de la requête d\'appel.',
        },
      },
      {
        category: 'session',
        priority: 'high',
        message: {
          ar: 'فحص الجمعة: ملف رائج بدون تاريخ جلسة قادمة مسجلة في بوابة محاكم',
          fr: 'Audit du vendredi : Dossier actif sans prochaine audience programmée',
        },
        actionHint: {
          ar: 'توجيه المدير: تكليف كاتب الإجراءات بمراجعة كتابة الضبط أو تحديث المزامنة.',
          fr: 'Action Directeur : Demander au clerc de vérifier auprès du greffe.',
        },
      },
    ],
  },
  partner: {
    role: 'partner',
    title: { ar: 'محامي شريك', fr: 'Avocat Associé' },
    badgeColor: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
    borderColor: 'border-indigo-500/30',
    iconBg: 'bg-indigo-600 text-white',
    Icon: Briefcase,
    summary: {
      ar: 'إدارة الملفات القضائية الكبرى، الترافع في الجلسات، صياغة العرائض، ومراجعة أعمال المتمرنين.',
      fr: 'Gestion des dossiers majeurs, plaidoiries, rédaction des actes et encadrement des stagiaires.',
    },
    coreResponsibilities: {
      ar: [
        'حضور الجلسات المبرمجة وتأكيد مآلها بعد انعقادها',
        'مراجعة واعتماد مسودات المذكرات التي يعدها المحامون المتمرنون',
        'متابعة القرارات الصادرة وتحديد استراتيجية الطعن',
        'التنسيق مع الموكلين في الملفات المشتركة',
      ],
      fr: [
        'Assurer la présence aux audiences et consigner les résultats',
        'Corriger et valider les projets de conclusions des stagiaires',
        'Analyser les jugements et décider des voies de recours',
        'Coordonner la stratégie avec les clients',
      ],
    },
    primaryCategories: ['session', 'case', 'deadline', 'task', 'procedure'],
    workflowConnection: {
      ar: 'يتكامل مع المحامي المدير في القرارات القضائية ويوجه المحامي المتمرن وكاتب الإجراءات.',
      fr: 'Collabore avec le Directeur et supervise directement les stagiaires et clercs.',
    },
    sampleAlerts: [
      {
        category: 'session',
        priority: 'critical',
        message: {
          ar: 'تذكير عاجل: جلسة المرافعة في الملف العقاري تبدأ بعد أقل من ساعة',
          fr: 'Rappel urgent : Audience de plaidoirie dans moins d\'une heure',
        },
        actionHint: {
          ar: 'توجيه الشريك: مراجعة المذكرة الجوابية الأخيرة وتأكيد الحضور في قاعة الجلسات.',
          fr: 'Action Associé : Vérifier le dernier mémoire et confirmer la présence.',
        },
      },
    ],
  },
  procedures_clerk: {
    role: 'procedures_clerk',
    title: { ar: 'كاتب الإجراءات والتبليغ', fr: 'Clerc de Procédures' },
    badgeColor: 'bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/25',
    borderColor: 'border-orange-500/30',
    iconBg: 'bg-orange-600 text-white',
    Icon: Stamp,
    summary: {
      ar: 'متابعة الإجراءات الميدانية بالمحاكم، ملفات التبليغ والتنفيذ، المفوضين القضائيين، ومزامنة محاكم.',
      fr: 'Suivi des procédures aux tribunaux, notifications, exécutions, huissiers et synchronisation Mahakim.',
    },
    coreResponsibilities: {
      ar: [
        'رصد التحديثات اليومية القادمة من بوابة محاكم (Mahakim)',
        'فتح ومتابعة ملفات التبليغ والتنفيذ المرتبطة بالأحكام الصادرة',
        'احتساب وتوثيق تواريخ التبليغ لبدء سريان الآجال القانونية',
        'إيداع الطلبات القانونية واستخراج نسخ الأحكام والشواهد',
      ],
      fr: [
        'Suivre les nouvelles procédures synchronisées depuis Mahakim',
        'Gérer les dossiers de notification et d\'exécution',
        'Enregistrer les dates de signification pour déclencher les délais',
        'Déposer les requêtes et retirer les expéditions de jugements',
      ],
    },
    primaryCategories: ['procedure', 'deadline', 'session', 'case'],
    workflowConnection: {
      ar: 'عندما يسجل تاريخ التبليغ، ينشئ النظام تلقائيا تنبيه أجل قانوني للمحامي المدير والشريك.',
      fr: 'La saisie d\'une date de notification déclenche automatiquement les délais pour les avocats.',
    },
    sampleAlerts: [
      {
        category: 'procedure',
        priority: 'high',
        message: {
          ar: 'مزامنة محاكم: تم رصد ملف تبليغي جديد مرتبط بالملف الأصلي وإجراء جديد منجز',
          fr: 'Sync Mahakim : Nouveau dossier de notification détecté et procédure accomplie',
        },
        actionHint: {
          ar: 'توجيه كاتب الإجراءات: سحب شهادة التسليم من المفوض القضائي وتحديث تاريخ التبليغ في النظام.',
          fr: 'Action Clerc : Récupérer le certificat de remise et mettre à jour la date.',
        },
      },
    ],
  },
  clerk: {
    role: 'clerk',
    title: { ar: 'الكاتب العام للمكتب', fr: 'Secrétaire Général' },
    badgeColor: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/25',
    borderColor: 'border-cyan-500/30',
    iconBg: 'bg-cyan-600 text-white',
    Icon: UserCheck,
    summary: {
      ar: 'تنظيم أجندة المكتب، استقبال الموكلين، فتح الملفات الجديدة، وتنسيق مواعيد الجلسات والمهام.',
      fr: 'Organisation de l\'agenda, accueil des clients, ouverture des dossiers et coordination des séances.',
    },
    coreResponsibilities: {
      ar: [
        'تأكيد جدول جلسات الغد وإبلاغ المحامين المعنيين بالحضور',
        'تسجيل بيانات الموكلين والأطراف بدقة عند فتح الملفات',
        'متابعة المهام الإدارية اليومية وتحديث حالة الملفات',
        'أرشفة الوثائق والمرفقات في الخزنة الرقمية للنظام',
      ],
      fr: [
        'Préparer le rôle des audiences du lendemain pour les avocats',
        'Compléter les fiches clients et parties lors de l\'ouverture',
        'Suivre les tâches administratives quotidiennes',
        'Numériser et classer les pièces dans le coffre-fort numérique',
      ],
    },
    primaryCategories: ['session', 'case', 'task', 'procedure'],
    workflowConnection: {
      ar: 'حلقة الوصل بين الموكلين والمحامين، يجهز الملفات لتظهر في لوحة تحكم الشركاء والمتمرنين.',
      fr: 'Point de liaison central entre les clients et l\'équipe juridique.',
    },
    sampleAlerts: [
      {
        category: 'session',
        priority: 'normal',
        message: {
          ar: 'تذكير: لديك جلسة غدا في الملف المدني بالمحكمة الابتدائية الساعة 09:00',
          fr: 'Rappel : Audience prévue demain au Tribunal de Première Instance à 09:00',
        },
        actionHint: {
          ar: 'توجيه الكاتب العام: تجهيز الملف الورقي والمرفقات ووضعه على مكتب المحامي المكلف بالجلسة.',
          fr: 'Action Secrétariat : Préparer le dossier physique pour l\'avocat.',
        },
      },
    ],
  },
  trainee: {
    role: 'trainee',
    title: { ar: 'محامي متمرن', fr: 'Avocat Stagiaire' },
    badgeColor: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25',
    borderColor: 'border-violet-500/30',
    iconBg: 'bg-violet-600 text-white',
    Icon: GraduationCap,
    summary: {
      ar: 'إنجاز المهام القانونية المسندة، إعداد مسودات المذكرات والعرائض، وحضور الجلسات بإشراف المكتب.',
      fr: 'Exécution des tâches assignées, rédaction des projets de mémoires et assistance aux audiences.',
    },
    coreResponsibilities: {
      ar: [
        'استلام المهام القانونية المسندة من المدير أو الشريك وإنجازها قبل الموعد',
        'تحرير مسودات المذكرات الجوابية والمقالات الافتتاحية',
        'البحث في الاجتهادات القضائية لمحكمة النقض لدعم الملفات',
        'تحديث حالة المهمة فور الانتهاء لإشعار المحامي المشرف',
      ],
      fr: [
        'Traiter les tâches assignées dans les délais impartis',
        'Rédiger les projets de conclusions et mémoires',
        'Effectuer les recherches de jurisprudence de la Cour de cassation',
        'Mettre à jour le statut des tâches pour validation',
      ],
    },
    primaryCategories: ['task', 'session', 'case'],
    workflowConnection: {
      ar: 'يستقبل إشعارات التكليف بالمهام من المدير أو الشريك، وعند إنجازها يعود إشعار للمشرف للمراجعة.',
      fr: 'Reçoit les assignations de tâches et soumet ses travaux pour validation.',
    },
    sampleAlerts: [
      {
        category: 'task',
        priority: 'high',
        message: {
          ar: 'تم إسناد مهمة جديدة إليك: إعداد مذكرة جوابية في ملف النزاع الشغلي',
          fr: 'Nouvelle tâche assignée : Rédiger un mémoire en réponse (dossier social)',
        },
        actionHint: {
          ar: 'توجيه المحامي المتمرن: فتح مولد المستندات القانونية وإعداد المسودة قبل انتهاء الموعد المحدد.',
          fr: 'Action Stagiaire : Rédiger le projet de mémoire avant l\'échéance.',
        },
      },
    ],
  },
  accountant: {
    role: 'accountant',
    title: { ar: 'محاسب المكتب', fr: 'Comptable' },
    badgeColor: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
    borderColor: 'border-emerald-500/30',
    iconBg: 'bg-emerald-600 text-white',
    Icon: Calculator,
    summary: {
      ar: 'إدارة الفواتير، بيانات الأتعاب، بيانات التصفية، المصاريف القضائية، ومتابعة التحصيلات.',
      fr: 'Gestion de la facturation, notes d\'honoraires, états de liquidation, frais et recouvrements.',
    },
    coreResponsibilities: {
      ar: [
        'إصدار الفواتير وبيانات الأتعاب للموكلين وتوثيق الدفعات',
        'إعداد بيانات التصفية بعد صدور الأحكام النهائية والتنفيذ',
        'متابعة المستحقات المتأخرة والتنسيق مع المدير بشأنها',
        'تصدير التقارير المحاسبية والضريبية الدورية للمكتب',
      ],
      fr: [
        'Émettre les factures, reçus et notes d\'honoraires',
        'Préparer les états de liquidation après jugement',
        'Suivre les créances en attente de règlement',
        'Générer les rapports financiers et fiscaux',
      ],
    },
    primaryCategories: ['finance', 'case', 'task'],
    workflowConnection: {
      ar: 'يتلقى إشعارات عند صدور حكم نهائي أو إغلاق ملف لإعداد بيان الأتعاب والتصفية النهائية.',
      fr: 'Notifié lors de la clôture ou du jugement d\'un dossier pour établir la liquidation.',
    },
    sampleAlerts: [
      {
        category: 'finance',
        priority: 'normal',
        message: {
          ar: 'إشعار مالي: ملف جاهز لإعداد بيان تصفية المبالغ المحكوم بها ومذكرة الأتعاب',
          fr: 'Alerte Finance : Dossier prêt pour l\'état de liquidation et note d\'honoraires',
        },
        actionHint: {
          ar: 'توجيه المحاسب: الانتقال إلى قسم الفوترة والتصفية لإصدار البيان وإرساله للاعتماد.',
          fr: 'Action Comptable : Ouvrir le module de facturation pour générer l\'état.',
        },
      },
    ],
  },
  content_writer: {
    role: 'content_writer',
    title: { ar: 'محرر المحتوى القانوني', fr: 'Rédacteur Juridique' },
    badgeColor: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25',
    borderColor: 'border-amber-500/30',
    iconBg: 'bg-amber-600 text-white',
    Icon: PenTool,
    summary: {
      ar: 'إدارة المدونة القانونية للمكتب، كتابة المقالات التوعوية، تحسين محركات البحث (SEO)، والنشرة البريدية.',
      fr: 'Gestion du blog juridique, rédaction d\'articles, optimisation SEO et newsletter.',
    },
    coreResponsibilities: {
      ar: [
        'نشر المقالات والدراسات القانونية على بوابة المكتب',
        'متابعة تعليقات واستفسارات الزوار على المقالات المنشورة',
        'تحسين ظهور الموقع في محركات البحث وإرسال النشرة الدورية',
      ],
      fr: [
        'Publier des articles et analyses juridiques',
        'Modérer les commentaires des lecteurs',
        'Optimiser le référencement SEO du cabinet',
      ],
    },
    primaryCategories: ['content', 'task', 'system'],
    workflowConnection: {
      ar: 'يعزز الحضور الرقمي للمكتب ويستقبل إشعارات التفاعل والمهام التحريرية.',
      fr: 'Renforce la visibilité numérique du cabinet et gère les publications.',
    },
    sampleAlerts: [
      {
        category: 'content',
        priority: 'low',
        message: {
          ar: 'تفاعل جديد: تم إضافة تعليق جديد على مقال مسطرة الإنقاذ في القانون المغربي',
          fr: 'Nouveau commentaire sur l\'article concernant la procédure de sauvegarde',
        },
        actionHint: {
          ar: 'توجيه المحرر: مراجعة التعليق في قسم المقالات والرد عليه.',
          fr: 'Action Rédacteur : Modérer le commentaire dans la section articles.',
        },
      },
    ],
  },
  client: {
    role: 'client',
    title: { ar: 'موكل', fr: 'Client' },
    badgeColor: 'bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/25',
    borderColor: 'border-teal-500/30',
    iconBg: 'bg-teal-600 text-white',
    Icon: User,
    summary: {
      ar: 'متابعة مستجدات ملفاتك القضائية، مواعيد الجلسات القادمة، والاطلاع على الفواتير والوثائق.',
      fr: 'Suivi de l\'avancement de vos dossiers, dates d\'audiences et documents.',
    },
    coreResponsibilities: {
      ar: [
        'الاطلاع على مواعيد الجلسات ومآل الإجراءات في ملفاتك',
        'تزويد المكتب بالوثائق المطلوبة عند استلام إشعار بذلك',
        'متابعة بيانات الأتعاب والإيصالات المالية الخاصة بك',
      ],
      fr: [
        'Consulter les dates d\'audiences et décisions',
        'Fournir les pièces demandées par le cabinet',
        'Consulter vos reçus et états d\'honoraires',
      ],
    },
    primaryCategories: ['case', 'session', 'finance'],
    workflowConnection: {
      ar: 'يتلقى تحديثات مبسطة ومباشرة حول سير قضيته دون تعقيدات إدارية داخلية.',
      fr: 'Reçoit des mises à jour claires sur l\'avancement de ses dossiers.',
    },
    sampleAlerts: [
      {
        category: 'session',
        priority: 'normal',
        message: {
          ar: 'تحديث في ملفك: تم تحديد تاريخ الجلسة القادمة في قضيتك',
          fr: 'Mise à jour : La prochaine audience de votre dossier a été programmée',
        },
        actionHint: {
          ar: 'معلومة للموكل: لا يتطلب منك الحضور الشخصي إلا إذا طلب المحامي ذلك.',
          fr: 'Info Client : Votre présence n\'est requise que sur demande de votre avocat.',
        },
      },
    ],
  },
};

export function classifyNotification(
  raw: {
    id: string;
    user_id?: string;
    case_id?: string | null;
    session_id?: string | null;
    message: string;
    is_read: boolean;
    created_at: string;
    case_number?: string | null;
    case_title?: string | null;
    court?: string | null;
    category?: NotificationCategory;
    priority?: NotificationPriority;
    action_url?: string;
  },
  activeRole: AppRole | null = 'director'
): EnrichedNotification {
  const role: AppRole = activeRole || 'director';
  const msg = raw.message || '';
  const lower = msg.toLowerCase();

  let category: NotificationCategory = raw.category || 'case';
  let priority: NotificationPriority = raw.priority || 'normal';

  if (!raw.category) {
    if (
      msg.includes('أجل') ||
      msg.includes('الاستئناف') ||
      msg.includes('النقض') ||
      msg.includes('التعرض') ||
      lower.includes('délai') ||
      lower.includes('forclusion')
    ) {
      category = 'deadline';
    } else if (
      msg.includes('مهمة') ||
      msg.includes('إسناد') ||
      lower.includes('tâche') ||
      lower.includes('task')
    ) {
      category = 'task';
    } else if (
      msg.includes('جلسة') ||
      msg.includes('جلستك') ||
      msg.includes('موعد') ||
      lower.includes('audience') ||
      raw.session_id
    ) {
      category = 'session';
    } else if (
      msg.includes('فاتورة') ||
      msg.includes('أتعاب') ||
      msg.includes('تصفية') ||
      msg.includes('دفعة') ||
      msg.includes('مالي') ||
      lower.includes('facture') ||
      lower.includes('honoraire')
    ) {
      category = 'finance';
    } else if (
      msg.includes('محاكم') ||
      msg.includes('مزامنة') ||
      msg.includes('تبليغ') ||
      msg.includes('إجراء') ||
      lower.includes('mahakim') ||
      lower.includes('procédure')
    ) {
      category = 'procedure';
    } else if (
      msg.includes('مقال') ||
      msg.includes('تعليق') ||
      lower.includes('article') ||
      lower.includes('commentaire')
    ) {
      category = 'content';
    } else if (msg.includes('ملف') || msg.includes('قضية') || msg.includes('حكم')) {
      category = 'case';
    } else {
      category = 'system';
    }
  }

  if (!raw.priority) {
    if (
      msg.includes('عاجل') ||
      msg.includes('حرج') ||
      msg.includes('أقل من ساعة') ||
      msg.includes('انتهى') ||
      msg.includes('متأخرة') ||
      lower.includes('urgent') ||
      lower.includes('expiré')
    ) {
      priority = 'critical';
    } else if (
      msg.includes('تحذير') ||
      msg.includes('تنبيه') ||
      msg.includes('غدا') ||
      msg.includes('تنتهي') ||
      lower.includes('attention') ||
      category === 'deadline'
    ) {
      priority = 'high';
    } else {
      priority = 'normal';
    }
  }

  // Resolve smart deep-link URL and CTA button label
  let actionUrl = raw.action_url || '/dashboard';
  let actionLabel = { ar: 'عرض التفاصيل', fr: 'Voir détails' };

  if (!raw.action_url) {
    switch (category) {
      case 'task':
        actionUrl = '/dashboard/tasks';
        actionLabel = { ar: 'فتح المهام', fr: 'Ouvrir les tâches' };
        break;
      case 'deadline':
        actionUrl = '/dashboard/legal-deadlines';
        actionLabel = { ar: 'مراجعة الآجال', fr: 'Vérifier les délais' };
        break;
      case 'finance':
        actionUrl = '/dashboard/billing';
        actionLabel = { ar: 'فتح الفوترة', fr: 'Ouvrir la facturation' };
        break;
      case 'content':
        actionUrl = '/dashboard/articles';
        actionLabel = { ar: 'إدارة المقالات', fr: 'Gérer les articles' };
        break;
      case 'session':
        if (raw.case_id) {
          actionUrl = `/dashboard/cases/${raw.case_id}`;
          actionLabel = { ar: 'فتح ملف الجلسة', fr: 'Voir le dossier' };
        } else {
          actionUrl = '/dashboard/court-sessions';
          actionLabel = { ar: 'جدول الجلسات', fr: 'Rôle des audiences' };
        }
        break;
      case 'procedure':
      case 'case':
      default:
        if (raw.case_id) {
          actionUrl = `/dashboard/cases/${raw.case_id}`;
          actionLabel = { ar: 'فتح الملف القضائي', fr: 'Ouvrir le dossier' };
        } else {
          actionUrl = '/dashboard/cases';
          actionLabel = { ar: 'قائمة الملفات', fr: 'Liste des dossiers' };
        }
        break;
    }
  }

  const roleGuidance = buildRoleGuidance(category, priority, role);

  return {
    ...raw,
    category,
    priority,
    actionUrl,
    actionLabel,
    categoryLabel: CATEGORY_META[category].label,
    priorityLabel: PRIORITY_META[priority].label,
    roleGuidance,
  };
}

function buildRoleGuidance(
  category: NotificationCategory,
  priority: NotificationPriority,
  role: AppRole
): EnrichedNotification['roleGuidance'] {
  const roleInfo = ROLE_INTELLIGENCE_MAP[role] || ROLE_INTELLIGENCE_MAP.director;

  const targetRolesByCategory: Record<NotificationCategory, AppRole[]> = {
    session: ['director', 'partner', 'clerk', 'procedures_clerk', 'trainee'],
    deadline: ['director', 'partner', 'procedures_clerk'],
    task: ['director', 'partner', 'clerk', 'trainee'],
    procedure: ['procedures_clerk', 'director', 'partner', 'clerk'],
    case: ['director', 'partner', 'clerk', 'trainee'],
    finance: ['accountant', 'director', 'partner'],
    content: ['content_writer', 'director'],
    system: ['director', 'partner'],
  };

  // Role-specific action hints per category
  const guidanceMap: Record<
    NotificationCategory,
    Partial<Record<AppRole, { why: { ar: string; fr: string }; step: { ar: string; fr: string } }>>
  > = {
    session: {
      director: {
        why: { ar: 'إشراف المحامي المدير على جدول الجلسات', fr: 'Supervision du rôle des audiences' },
        step: {
          ar: 'تأكد من تعيين المحامي الحاضر ومراجعة جاهزية المذكرات قبل الجلسة.',
          fr: 'Vérifier l\'avocat désigné et la disponibilité des conclusions.',
        },
      },
      partner: {
        why: { ar: 'حضور الترافع ومتابعة الجلسة', fr: 'Présence et plaidoirie à l\'audience' },
        step: {
          ar: 'مراجعة عناصر الملف وتأكيد الحضور وتسجيل مآل الجلسة بعد انتهائها.',
          fr: 'Préparer la plaidoirie et enregistrer le résultat après l\'audience.',
        },
      },
      clerk: {
        why: { ar: 'تنسيق الأجندة وتجهيز الملفات الورقية', fr: 'Coordination de l\'agenda et préparation' },
        step: {
          ar: 'استخراج الملف الورقي وترتيب المرفقات لتسليمه للمحامي المكلف.',
          fr: 'Préparer le dossier physique pour l\'avocat en charge.',
        },
      },
      procedures_clerk: {
        why: { ar: 'متابعة الإجراءات المرتبطة بالجلسة في المحكمة', fr: 'Suivi procédural au tribunal' },
        step: {
          ar: 'التحقق من إيداع المذكرات أو الشواهد المطلوبة لدى كتابة الضبط قبل الجلسة.',
          fr: 'Vérifier le dépôt des pièces auprès du greffe avant l\'audience.',
        },
      },
      trainee: {
        why: { ar: 'التكوين الميداني ومتابعة الجلسات المسندة', fr: 'Suivi des audiences assignées' },
        step: {
          ar: 'إعداد ملخص الوقائع وحضور الجلسة لتدوين الملاحظات ومآل الملف.',
          fr: 'Assister à l\'audience et noter la décision ou le renvoi.',
        },
      },
    },
    deadline: {
      director: {
        why: { ar: 'مسؤولية حاسمة: منع سقوط الحق في الطعن', fr: 'Responsabilité critique : prévenir la forclusion' },
        step: {
          ar: 'توجيه فوري لتحرير وإيداع عريضة الطعن قبل انقضاء الأجل القانوني.',
          fr: 'Ordonner le dépôt immédiat du recours avant expiration du délai.',
        },
      },
      partner: {
        why: { ar: 'صياغة وإيداع مقال الطعن ضمن الأجل', fr: 'Rédaction et dépôt du recours dans le délai' },
        step: {
          ar: 'إتمام تحرير مقال الاستئناف أو النقض وإحالته للإيداع الفوري.',
          fr: 'Finaliser l\'acte de recours et procéder au dépôt.',
        },
      },
      procedures_clerk: {
        why: { ar: 'توثيق شواهد التبليغ وإيداع الطعون', fr: 'Dépôt des recours et suivi des significations' },
        step: {
          ar: 'أداء الرسوم القضائية وإيداع المقال بكتابة الضبط وإرفاق وصل الإيداع.',
          fr: 'Régler la taxe judiciaire, déposer l\'acte et joindre le récépissé.',
        },
      },
    },
    task: {
      director: {
        why: { ar: 'متابعة إنجاز مهام فريق المكتب', fr: 'Suivi de la productivité de l\'équipe' },
        step: {
          ar: 'مراجعة حالة المهمة وتوجيه العضو المكلف في حال وجود تأخر.',
          fr: 'Contrôler l\'avancement et relancer le collaborateur si nécessaire.',
        },
      },
      trainee: {
        why: { ar: 'تكليف مباشر بمهمة قانونية أو تحرير مذكرة', fr: 'Tâche juridique directement assignée' },
        step: {
          ar: 'إنجاز المطلوب ورفع المسودة وتحديث حالة المهمة إلى مكتملة للمراجعة.',
          fr: 'Accomplir la tâche, joindre le projet et marquer comme terminé.',
        },
      },
      clerk: {
        why: { ar: 'تنفيذ مهمة إدارية أو تنظيمية بالمكتب', fr: 'Exécution d\'une tâche administrative' },
        step: {
          ar: 'إتمام الإجراء الإداري المطلوب وتحديث سجل المهام.',
          fr: 'Compléter la démarche administrative et mettre à jour la tâche.',
        },
      },
    },
    procedure: {
      procedures_clerk: {
        why: { ar: 'اختصاص مباشر في التبليغ والتنفيذ ومزامنة محاكم', fr: 'Compétence directe sur Mahakim et procédures' },
        step: {
          ar: 'مراجعة الإجراء الجديد ومطابقته مع السجل الميداني والمفوض القضائي.',
          fr: 'Vérifier la nouvelle procédure et coordonner avec l\'huissier.',
        },
      },
      director: {
        why: { ar: 'الإحاطة بالمستجدات القضائية المتزامنة من محاكم', fr: 'Information sur les mises à jour Mahakim' },
        step: {
          ar: 'الاطلاع على القرار أو الإجراء الجديد وتحديد الخطوة القانونية القادمة.',
          fr: 'Prendre connaissance de la décision et définir la suite à donner.',
        },
      },
    },
    case: {
      director: {
        why: { ar: 'إشراف عام على ملفات المكتب', fr: 'Supervision générale des dossiers' },
        step: {
          ar: 'مراجعة تطورات الملف والتأكد من تحديث الموكل بمستجدات قضيته.',
          fr: 'Examiner le dossier et assurer le suivi avec le client.',
        },
      },
    },
    finance: {
      accountant: {
        why: { ar: 'اختصاص مباشر في الفوترة والتحصيل والتصفية', fr: 'Compétence directe en comptabilité et facturation' },
        step: {
          ar: 'إصدار الفاتورة أو بيان التصفية وتحديث سجل حسابات الموكل.',
          fr: 'Émettre la facture ou l\'état de liquidation et mettre à jour le compte client.',
        },
      },
      director: {
        why: { ar: 'الرقابة المالية واعتماد بيانات الأتعاب والتصفية', fr: 'Contrôle financier et validation des honoraires' },
        step: {
          ar: 'مراجعة واعتماد بيان الأتعاب أو التصفية قبل إرساله للموكل.',
          fr: 'Valider l\'état financier avant envoi au client.',
        },
      },
    },
    content: {
      content_writer: {
        why: { ar: 'إدارة المحتوى القانوني والتفاعل مع القراء', fr: 'Gestion éditoriale et modération' },
        step: {
          ar: 'مراجعة المقال أو التعليق وتحديث المحتوى المنشور.',
          fr: 'Vérifier la publication ou modérer le commentaire.',
        },
      },
    },
    system: {
      director: {
        why: { ar: 'إدارة النظام وإعدادات المكتب', fr: 'Administration du système' },
        step: {
          ar: 'مراجعة تنبيه النظام والتأكد من سلامة الإعدادات.',
          fr: 'Vérifier l\'état du système et des paramètres.',
        },
      },
    },
  };

  const specific = guidanceMap[category]?.[role] || guidanceMap[category]?.director;

  return {
    roleName: roleInfo.title,
    whyYou: specific?.why || {
      ar: `تنبيه مرتبط بدورك (${roleInfo.title.ar}) في متابعة العمل القانوني`,
      fr: `Alerte liée à votre rôle (${roleInfo.title.fr}) au sein du cabinet`,
    },
    nextStep: specific?.step || {
      ar: 'الاطلاع على تفاصيل الإشعار واتخاذ الإجراء المناسب حسب صلاحياتك.',
      fr: 'Consulter les détails et entreprendre l\'action appropriée.',
    },
    targetRoles: targetRolesByCategory[category] || ['director'],
  };
}
