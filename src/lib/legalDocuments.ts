export type LegalDocSlug =
  | "privacy"
  | "terms"
  | "cookies"
  | "ai-disclaimer"
  | "scientific-disclaimer"
  | "copyright"
  | "community-guidelines"
  | "data-deletion"
  | "contact";

export interface LegalDocumentContent {
  slug: LegalDocSlug;
  routeAlias?: string;
  title: { ar: string; fr: string; en: string };
  updatedLabel: string;
  sections: {
    ar: Array<{ heading: string; body: string }>;
    fr: Array<{ heading: string; body: string }>;
    en: Array<{ heading: string; body: string }>;
  };
}

export const LEGAL_DOCUMENTS: LegalDocumentContent[] = [
  {
    slug: "privacy",
    routeAlias: "/privacy",
    title: {
      ar: "سياسة الخصوصية وحماية البيانات",
      fr: "Politique de confidentialité et protection des données",
      en: "Privacy Policy & Data Protection",
    },
    updatedLabel: "2026-11",
    sections: {
      ar: [
        {
          heading: "١. البيانات التي يجمعها التطبيق فعلياً",
          body: "يعالج Epigraphi DZ بيانات حسابك عبر Firebase Authentication (الاسم، البريد الإلكتروني، ومعرّف المستخدم)، وما تحفظه طوعاً في Firestore من فحوصات النقوش، مجلدات البحث، جلسات المقارنة، سجلات الاستكشاف الميداني، وطلبات الشحن والاشتراك.",
        },
        {
          heading: "٢. الخصوصية والـ GPS والتخزين المحلي",
          body: "لا يلتقط التطبيق موقعك الجغرافي (GPS) في الخلفية ولا يحفظ إحداثياتك الشخصية إلا عندما تطلب أنت صراحةً تسجيل موقع نقش ميداني. تظل السجلات الميدانية غير المعتمدة خاصة (private) ولا تظهر على الأطلس العام إلا بعد موافقة المراجع والمسؤول.",
        },
        {
          heading: "٣. خدمات الطرف الثالث المستخدمة تقنياً",
          body: "يعتمد التطبيق على Google Firebase (المصادقة وقاعدة البيانات)، وخادم التطبيق الوسيط للاتصال بـ Gemini API وبحث قاعدة EDCS (جامعة زيورخ)، وخرائط OpenStreetMap / CARTO / Esri لعرض الطبقات الجغرافية.",
        },
      ],
      fr: [
        {
          heading: "1. Données réellement collectées",
          body: "Epigraphi DZ traite vos identifiants via Firebase Authentication et stocke dans Cloud Firestore les scans, dossiers de recherche, comparaisons, fiches terrain et demandes d'abonnement ou de recharge que vous enregistrez volontairement.",
        },
        {
          heading: "2. Géolocalisation et confidentialité",
          body: "Aucune géolocalisation n'est suivie en arrière-plan. Les fiches terrain restent strictement privées tant qu'un administrateur n'a pas validé leur publication dans l'Atlas public.",
        },
        {
          heading: "3. Sous-traitants techniques actifs",
          body: "L'application repose sur Google Firebase, l'API Google Gemini (appelée exclusivement côté serveur), le service public EDCS (Université de Zurich) et les fonds cartographiques OpenStreetMap / CARTO / Esri.",
        },
      ],
      en: [
        {
          heading: "1. Data Actually Processed",
          body: "Epigraphi DZ authenticates accounts via Firebase Authentication and stores only the researcher profile data, inscription scans, folders, comparison sessions, field records, and billing/subscription records you explicitly save in Cloud Firestore.",
        },
        {
          heading: "2. GPS & Private Field Records",
          body: "No background location tracking occurs. GPS coordinates are captured only on explicit user action, and unapproved field drafts remain strictly isolated with private visibility rules.",
        },
        {
          heading: "3. Active Technical Services",
          body: "The platform relies on Google Firebase (Auth & Firestore), server-side Google Gemini API proxies, live EDCS lookups (University of Zurich), and OpenStreetMap / CARTO / Esri map tile providers.",
        },
      ],
    },
  },
  {
    slug: "terms",
    routeAlias: "/terms",
    title: {
      ar: "شروط الاستخدام",
      fr: "Conditions générales d'utilisation",
      en: "Terms of Use",
    },
    updatedLabel: "2026-11",
    sections: {
      ar: [
        {
          heading: "١. الغرض البحثي والعلمي",
          body: "منصة Epigraphi DZ مخصصة للبحث الإبيغرافي والأثري وتحليل النقوش وتوثيق التراث. يلتزم المستخدم بعدم رفع محتوى ينتهك القانون أو يتضمن تشهيراً أو انتحالاً علمياً.",
        },
        {
          heading: "٢. الأرصدة وعمليات الدفع عبر CCP",
          body: "شحن الرصيد عبر البريد الجزائري (CCP) يتم بمراجعة يدوية من المسؤول بعد مطابقة وصل التحويل ولا يعمل كبوابة دفع إلكترونية آلية. ملاحظة قانونية: يُنصح بمراجعة مختص قانوني محلي قبل تفعيل أي تعامل تجاري رسمي.",
        },
        {
          heading: "٣. حماية المواقع الأثرية",
          body: "يُمنع استخدام الأدوات الميدانية في التنقيب غير المشروع أو إتلاف المعالم أو نشر إحداثيات حساسة لمواقع غير محمية دون ترخيص.",
        },
      ],
      fr: [
        {
          heading: "1. Usage scientifique et patrimonial",
          body: "Epigraphi DZ est dédié à la recherche épigraphique, à l'analyse des inscriptions et à la documentation patrimoniale. Tout contenu abusif, diffamatoire ou plagiat est interdit.",
        },
        {
          heading: "2. Crédits et vérification manuelle CCP",
          body: "Les recharges via CCP reposent sur une vérification manuelle par l'administrateur sans passerelle bancaire automatisée. Avis : une revue juridique locale est recommandée avant toute exploitation commerciale.",
        },
        {
          heading: "3. Ethique de terrain",
          body: "L'utilisation de l'application pour des fouilles illicites ou la dégradation de monuments est strictement prohibée.",
        },
      ],
      en: [
        {
          heading: "1. Scientific & Heritage Scope",
          body: "Epigraphi DZ supports epigraphic analysis, transcription, and heritage documentation. Users must not publish spam, harassment, forged scholarly metadata, or unlawful content.",
        },
        {
          heading: "2. Credits & Manual CCP Verification",
          body: "CCP wallet top-ups rely on manual administrator verification of submitted transfer receipts rather than an automated banking processor. Advisory: local legal counsel review is recommended before formal commercial operation.",
        },
        {
          heading: "3. Archaeological Site Stewardship",
          body: "Using field documentation features to facilitate illicit excavation, vandalism, or stone contact damage violates platform rules.",
        },
      ],
    },
  },
  {
    slug: "cookies",
    title: {
      ar: "سياسة ملفات الارتباط والتخزين المحلي",
      fr: "Politique des cookies et stockage local",
      en: "Cookie & Local Storage Policy",
    },
    updatedLabel: "2026-11",
    sections: {
      ar: [
        {
          heading: "التخزين الضروري فقط",
          body: "يستخدم التطبيق التخزين المحلي في المتصفح (localStorage / IndexedDB) لحفظ تفضيل اللغة، وضع التحسين التلقائي، مسودات الاستكشاف الميداني عند انقطاع الشبكة، وجلسة المصادقة الخاصة بـ Firebase دون تتبع إعلاني.",
        },
      ],
      fr: [
        {
          heading: "Stockage strictement technique",
          body: "L'application utilise le stockage local (localStorage / IndexedDB) uniquement pour la langue, les préférences du laboratoire, la file d'attente hors-ligne et la session Firebase, sans traceurs publicitaires.",
        },
      ],
      en: [
        {
          heading: "Essential Technical Storage Only",
          body: "Browser storage (localStorage / IndexedDB) is used strictly for language choice, enhancement defaults, offline field draft queues, and Firebase Auth persistence. No third-party ad trackers are loaded.",
        },
      ],
    },
  },
  {
    slug: "ai-disclaimer",
    title: {
      ar: "إخلاء مسؤولية الذكاء الاصطناعي (Epigraphi AI)",
      fr: "Avertissement sur l'usage de l'IA (Epigraphi AI)",
      en: "AI Epigraphic Usage Disclaimer",
    },
    updatedLabel: "2026-11",
    sections: {
      ar: [
        {
          heading: "الذكاء الاصطناعي أداة مساعدة وليس حكماً نهائياً",
          body: "قد تحتوي مخرجات الذكاء الاصطناعي في قراءة OCR أو الترجمة أو التحليل على أخطاء بصرية أو احتمالات تفسيرية. يجب على الباحث دائماً التحقق من القراءة الأصلية ومراجعة قواعد البيانات المعتمدة مثل EDCS و CIL.",
        },
      ],
      fr: [
        {
          heading: "L'IA comme assistant scientifique uniquement",
          body: "Les lectures OCR, traductions et synthèses générées par l'IA peuvent comporter des erreurs ou des incertitudes. Le chercheur doit toujours vérifier les leçons sur le support original et les corpus EDCS / CIL.",
        },
      ],
      en: [
        {
          heading: "AI Outputs Are Working Assistance, Not Final Proof",
          body: "Automated OCR transcriptions, translations, and historical commentaries may contain visual misreadings or tentative hypotheses. Epigraphists must verify every reading directly against the stone and primary corpora (CIL, ILAlg, EDCS).",
        },
      ],
    },
  },
  {
    slug: "scientific-disclaimer",
    title: {
      ar: "إخلاء المسؤولية العلمية والمنهجية",
      fr: "Avertissement scientifique et méthodologique",
      en: "Scientific Methodology Disclaimer",
    },
    updatedLabel: "2026-12",
    sections: {
      ar: [
        {
          heading: "أدوات التوثيق والتحليل الإبيغرافي",
          body: "تعتمد القراءات والترجمات والبيانات المقترحة داخل Epigraphi DZ على اصطلاحات ليدن والمراجع المنشورة (CIL / ILAlg / EDCS) كأداة مساعدة للبحث، ولا تغني عن الفحص الميداني المباشر للحجر أو المراجعة الأكاديمية المتخصصة.",
        },
      ],
      fr: [
        {
          heading: "Outils d'analyse et de documentation épigraphique",
          body: "Les lectures, traductions et rapprochements proposés dans Epigraphi DZ suivent les conventions de Leyde et les corpus publiés (CIL / ILAlg / EDCS) à titre d'aide à la recherche, sans remplacer l'autopsie directe du monument.",
        },
      ],
      en: [
        {
          heading: "Epigraphic Research & Corpus Assistance",
          body: "Readings, Leiden apparatus expansions, and translations generated in Epigraphi DZ serve as scholarly decision-support aids referencing primary corpora (CIL, ILAlg, EDCS) and do not replace direct autoptic stone inspection or peer publication.",
        },
      ],
    },
  },
  {
    slug: "copyright",
    title: {
      ar: "حقوق الملكية الفكرية والصور الأثرية",
      fr: "Droits d'auteur et imagerie patrimoniale",
      en: "Copyright & Archaeological Image Rights",
    },
    updatedLabel: "2026-11",
    sections: {
      ar: [
        {
          heading: "مسؤولية الصور المنشورة",
          body: "يحتفظ الباحث بمسؤوليته عن الصور والنصوص التي يرفعها، ويجب احترام حقوق المتاحف والهيئات الثقافية والناشرين الأكاديميين عند إرفاق المراجع أو الصور الميدانية.",
        },
      ],
      fr: [
        {
          heading: "Responsabilité des médias déposés",
          body: "Chaque chercheur demeure responsable des clichés et transcriptions qu'il importe et doit respecter les droits des musées, institutions patrimoniales et éditeurs scientifiques.",
        },
      ],
      en: [
        {
          heading: "Contributor Responsibility",
          body: "Researchers retain responsibility for uploaded field photographs and transcriptions and must respect museum photography permissions, national heritage regulations, and scholarly copyrights.",
        },
      ],
    },
  },
  {
    slug: "community-guidelines",
    title: {
      ar: "ميثاق المجتمع العلمي",
      fr: "Charte de la communauté scientifique",
      en: "Scientific Community Guidelines",
    },
    updatedLabel: "2026-11",
    sections: {
      ar: [
        {
          heading: "الشفافية المنهجية والاحترام الأكاديمي",
          body: "التزم بإرفاق المراجع الفعلية، وفصل الفرضية عن النص المقروء على الحجر، واحترام حق المؤلف الأصلي في قبول أو رفض مراجعات الأقران. تُراجع البلاغات من قبل الإدارة مع توثيق سجل الإشراف.",
        },
      ],
      fr: [
        {
          heading: "Intégrité méthodologique et courtoisie",
          body: "Citez des sources réelles, distinguez hypothèses et faits épigraphiques, et respectez l'auteur original lors des révisions par les pairs.",
        },
      ],
      en: [
        {
          heading: "Methodological Honesty & Peer Courtesy",
          body: "Cite verifiable sources, separate hypotheses from physical readings, and respect author autonomy in peer reviews. Verified abuse or fabricated citations are subject to moderation audit actions.",
        },
      ],
    },
  },
  {
    slug: "data-deletion",
    title: {
      ar: "سياسة حذف البيانات والنسخ الاحتياطي",
      fr: "Suppression des données et exportation",
      en: "Data Retention, Export & Deletion Policy",
    },
    updatedLabel: "2026-11",
    sections: {
      ar: [
        {
          heading: "تصدير البيانات وحذف السجلات",
          body: "يمكن للمستخدم حذف سجلات الفحص الخاصة به من مكتبة النقوش وحذف محادثات المساعد الذكي في أي وقت، كما تتوفر أداة تصدير احتياطي بصيغة JSON. سجلات الأرصدة والتدقيق الإداري تُحفظ غير قابلة للحذف حفاظاً على سلامة التدقيق.",
        },
      ],
      fr: [
        {
          heading: "Exportation et suppression par l'utilisateur",
          body: "Vous pouvez supprimer vos scans et fils de discussion IA à tout moment ou exporter vos données au format JSON. Les journaux financiers et de modération demeurent immuables pour la traçabilité.",
        },
      ],
      en: [
        {
          heading: "User Deletion & JSON Workspace Export",
          body: "Users may delete their own scans, folders, and AI conversation threads directly from the UI and export workspace backups in JSON. Wallet ledgers and moderation audit logs remain immutable for audit integrity.",
        },
      ],
    },
  },
  {
    slug: "contact",
    title: {
      ar: "التواصل والدعم والإفصاح التنظيمي",
      fr: "Contact, support et transparence",
      en: "Contact, Support & Governance Notice",
    },
    updatedLabel: "2026-11",
    sections: {
      ar: [
        {
          heading: "قنوات الدعم الحالية",
          body: "للمساعدة التقنية أو طلبات المراجعة المؤسسية أو الإبلاغ عن محتوى، يرجى استخدام نظام البلاغات داخل المجتمع العلمي أو التواصل مع مشرف المنصة المعتمد عبر حساب الإدارة في النظام. لا يدّعي التطبيق وجود مقر رسمي مسجل أو اعتماد حكومي غير موثق.",
        },
      ],
      fr: [
        {
          heading: "Canaux de support vérifiés",
          body: "Pour le support technique ou le signalement scientifique, utilisez les outils de signalement intégrés à la plateforme. Aucune adresse postale fictive ni certification externe non prouvée n'est revendiquée.",
        },
      ],
      en: [
        {
          heading: "Verified Support Channels",
          body: "For technical support or academic content moderation inquiries, use the in-app reporting tools or contact the platform administrator configured in system governance. No unverified corporate address or external accreditation is claimed.",
        },
      ],
    },
  },
];

export function getLegalDocument(slug?: string | null): LegalDocumentContent {
  if (slug) {
    const clean = slug.replace(/^\/+/, "").toLowerCase();
    const matched = LEGAL_DOCUMENTS.find((d) => d.slug === clean);
    if (matched) return matched;
  }
  return LEGAL_DOCUMENTS[0];
}
