import { sites, type Site } from "./sites";

export type CivilizationLayerId =
  | "roman"
  | "numidian"
  | "punic"
  | "libyco_punic"
  | "byzantine"
  | "islamic";

export type ScriptLayerId =
  | "latin"
  | "punic"
  | "libyco_berber"
  | "greek"
  | "arabic"
  | "unknown";

export type AtlasMarkerKind =
  | "archaeological_site"
  | "published_reference"
  | "accepted_field_discovery"
  | "pending_verification";

export interface SiteReferenceEntry {
  title: string;
  citation: string;
  url?: string;
}

export interface SitePhotoAttribution {
  src: string;
  captionAr: string;
  captionEn: string;
  captionFr: string;
  attribution: string;
  isRepresentativeIllustration?: boolean;
}

export interface SiteProfileRecord extends Site {
  slug: string;
  wilaya: string;
  ancientNames: string[];
  civilizations: CivilizationLayerId[];
  scripts: ScriptLayerId[];
  periodRangeAr: string;
  periodRangeEn: string;
  periodRangeFr: string;
  coordinatePrecision: "site_center";
  documentationStatus: "unesco_documented" | "national_heritage_documented" | "survey_in_progress";
  historyAr: string;
  historyEn: string;
  historyFr: string;
  preservationNoteAr: string;
  preservationNoteEn: string;
  preservationNoteFr: string;
  scholarlyReferences: SiteReferenceEntry[];
  photos: SitePhotoAttribution[];
  edcsPlaceQuery: string;
}

const extraSites: Site[] = [
  {
    name: "سيرتا / قسنطينة (Cirta)",
    nameEn: "Cirta",
    lat: 36.365,
    lng: 6.6147,
    desc: "عاصمة مملكة نوميديا ثم الكونفدرالية السيرتية، غنية بالنقوش البونيقية والنوميدية واللاتينية",
    descEn: "Royal capital of Numidia and later Roman Cirta, rich in Punic, Libyco-Berber, and Latin epigraphy",
    descFr: "Capitale royale de Numidie puis colonie romaine de Cirta, riche en épigraphie punique, libyque et latine",
    type: "Numidian / Punic / Latin",
    count: 950,
    radiusM: 2500,
    landmarks: [
      {
        id: "cirta-el-hofra",
        nameAr: "مقدس الحفرة (El-Hofra)",
        nameEn: "Sanctuary of El-Hofra",
        nameFr: "Sanctuaire d'El-Hofra",
        descAr: "موقع أثري شهير عُثر فيه على مئات النصب النذرية البونيقية والنيوبونيقية واليونانية.",
        descEn: "Famous Punic/Neo-Punic sanctuary yielding hundreds of votive stelae dedicated to Baal Hammon.",
        descFr: "Sanctuaire punique ayant livré des centaines de stèles votives dédiées à Baal Hammon.",
        lat: 36.3575,
        lng: 6.6205,
        era: "3rd–1st c. BCE",
        icon: "🪨",
      },
    ],
  },
  {
    name: "أوراس (نطاق النقوش الليبية-البربرية)",
    nameEn: "Aurès",
    lat: 35.2597,
    lng: 6.3489,
    desc: "نطاق جبلي يضم نقوشاً صخرية ليبية-بربرية وتيفيناغ قديم وآثاراً بيزنطية وإسلامية مبكرة",
    descEn: "Mountain region preserving ancient Libyco-Berber rock inscriptions alongside Byzantine and early Islamic remains",
    descFr: "Massif préservant des gravures rupestres libyques anciennes ainsi que des vestiges byzantins et islamiques",
    type: "Libyco-Berber / Byzantine",
    count: 140,
    radiusM: 5000,
    landmarks: [],
  },
];

const allBaseSites: Site[] = [...sites, ...extraSites];

const PROFILE_METADATA: Record<
  string,
  Omit<SiteProfileRecord, keyof Site>
> = {
  timgad: {
    slug: "timgad",
    wilaya: "Batna (05)",
    ancientNames: ["Colonia Marciana Ulpia Traiana Thamugadi", "Thamugadi"],
    civilizations: ["roman", "byzantine"],
    scripts: ["latin", "greek"],
    periodRangeAr: "100 م – القرن 6 م (تأسيس تراجان حتى الفترة البيزنطية)",
    periodRangeEn: "100 CE – 6th c. CE (Trajanic colony through Byzantine period)",
    periodRangeFr: "100 ap. J.-C. – VIe s. (colonie trajanienne jusqu'à l'époque byzantine)",
    coordinatePrecision: "site_center",
    documentationStatus: "unesco_documented",
    historyAr:
      "تأسست مستعمرة تاموقادي (تيمقاد) سنة 100 ميلادية بأمر الإمبراطور تراجان عبر الفيلق الثالث أوغسطس على السفوح الشمالية للأوراس. تشتهر بمخططها الشطرنجي المتعامد (Cardo و Decumanus) وبآلاف النقوش اللاتينية الإدارية والجنائزية والنذرية.",
    historyEn:
      "Colonia Marciana Ulpia Traiana Thamugadi was founded in 100 CE under Emperor Trajan by Legio III Augusta on the northern slopes of the Aurès Mountains. Known for its orthogonal grid plan, civic buildings, and extensive Latin municipal and funerary corpus.",
    historyFr:
      "Colonia Marciana Ulpia Traiana Thamugadi fut fondée en 100 ap. J.-C. sous Trajan par la Legio III Augusta sur le piémont nord des Aurès. Elle est réputée pour son plan orthogonal et son vaste corpus épigraphique latin.",
    preservationNoteAr: "الموقع محمي وتصنف تيمقاد ضمن التراث العالمي لليونسكو. يُمنع لمس النقوش أو تنظيفها كيميائياً أو نقل أي كسرة حجرية.",
    preservationNoteEn: "UNESCO World Heritage protected zone. Do not touch, chalk, clean, or move stone fragments.",
    preservationNoteFr: "Site classé au patrimoine mondial de l'UNESCO. Ne pas toucher, nettoyer ni déplacer les fragments.",
    scholarlyReferences: [
      { title: "UNESCO World Heritage List — Timgad", citation: "UNESCO WHC #194 (Algeria)", url: "https://whc.unesco.org/en/list/194" },
      { title: "Corpus Inscriptionum Latinarum VIII", citation: "CIL VIII (Inscriptiones Africae Latinae — Thamugadi)" },
      { title: "Stéphane Gsell", citation: "Atlas archéologique de l'Algérie (1911), Feuille 27 (Batna)" },
    ],
    photos: [
      {
        src: "/images/arch.jpg",
        captionAr: "تيمقاد — قوس تراجان ومعالم المدينة الأثرية",
        captionEn: "Timgad — Arch of Trajan and monumental urban vista",
        captionFr: "Timgad — Arc de Trajan et perspective monumentale",
        attribution: "Epigraphi DZ Archival Site Asset",
      },
      {
        src: "/images/hero-timgad-4k.webp",
        captionAr: "تيمقاد — قوس تراجان والأعمدة الرومانية عند الغسق (صورة مرجعية توضيحية)",
        captionEn: "Timgad — Arch of Trajan and colonnade vista at dusk (archival visual)",
        captionFr: "Timgad — Arc de Trajan et colonnades au crépuscule (visuel d'archive)",
        attribution: "Epigraphi DZ Archival Site Asset",
        isRepresentativeIllustration: true,
      },
    ],
    edcsPlaceQuery: "Timgad",
  },
  djemila: {
    slug: "djemila",
    wilaya: "Sétif (19)",
    ancientNames: ["Cuicul", "Colonia Cornelia Cuiculitanorum"],
    civilizations: ["roman", "byzantine"],
    scripts: ["latin"],
    periodRangeAr: "نهاية القرن 1 م – القرن 6 م",
    periodRangeEn: "Late 1st c. CE – 6th c. CE",
    periodRangeFr: "Fin Ier s. ap. J.-C. – VIe s.",
    coordinatePrecision: "site_center",
    documentationStatus: "unesco_documented",
    historyAr:
      "كويكول (جميلة حالياً) مستعمرة رومانية جبلية على ارتفاع يقارب 900م، تكيّف تخطيطها العمراني مع التضاريس الجبلية، وتضم الساحة الكبرى ومعبد السيفيريين والمعمودية المسيحية المبكرة ونقوشاً لاتينية بالغة الأهمية.",
    historyEn:
      "Ancient Cuicul (modern Djemila) is a mountain Roman colony adapted to a narrow ridge at ~900m elevation, preserving the Severan temple, forum, early Christian baptistery complex, and rich municipal Latin epigraphy.",
    historyFr:
      "Cuicul antique (Djemila) est une colonie romaine de montagne adaptée à un éperon rocheux à 900 m d'altitude, conservant le forum, le temple sévérien, le baptistère et de nombreuses inscriptions latines.",
    preservationNoteAr: "موقع مصنف ضمن التراث العالمي لليونسكو؛ التوثيق الفوتوغرافي عن بُعد آمن دون ملامسة الحجر.",
    preservationNoteEn: "UNESCO World Heritage Site (#191); document strictly non-destructively from designated paths.",
    preservationNoteFr: "Site classé UNESCO (#191) ; documentation strictement sans contact depuis les parcours balisés.",
    scholarlyReferences: [
      { title: "UNESCO World Heritage List — Djémila", citation: "UNESCO WHC #191 (Algeria)", url: "https://whc.unesco.org/en/list/191" },
      { title: "Inscriptions Latines de l'Algérie (ILAlg II)", citation: "ILAlg II, 3 — Cuicul" },
    ],
    photos: [
      {
        src: "/images/djemila-vista.webp",
        captionAr: "أطلال جميلة الجبلية (صورة توثيقية مرجعية)",
        captionEn: "Cuicul / Djemila architectural vista (archival asset)",
        captionFr: "Vue architecturale de Cuicul / Djemila (archive)",
        attribution: "Epigraphi DZ Archival Site Asset",
        isRepresentativeIllustration: true,
      },
    ],
    edcsPlaceQuery: "Djemila",
  },
  tipaza: {
    slug: "tipaza",
    wilaya: "Tipaza (42)",
    ancientNames: ["Tipasa"],
    civilizations: ["punic", "numidian", "roman", "byzantine"],
    scripts: ["punic", "latin", "greek"],
    periodRangeAr: "القرن 6 ق.م – القرن 6 م",
    periodRangeEn: "6th c. BCE – 6th c. CE",
    periodRangeFr: "VIe s. av. J.-C. – VIe s. ap. J.-C.",
    coordinatePrecision: "site_center",
    documentationStatus: "unesco_documented",
    historyAr:
      "ميناء فينيقي-بونيقي ثم مدينة رومانية ومسيحية مبكرة مطلة على البحر المتوسط غرب الجزائر، تجمع نقوشها بين البونيقية المتأخرة واللاتينية والكتابات الكنسية المبكرة.",
    historyEn:
      "A Phoenician-Punic trading port that evolved into a major Roman Mauretanian city and early Christian center, featuring Punic stelae and Latin funerary and ecclesiastical inscriptions.",
    historyFr:
      "Comptoir phénicien-punique devenu cité romaine de Maurétanie Césarienne et grand foyer paléochrétien, réunissant épigraphie punique et latine.",
    preservationNoteAr: "موقع أثري ساحلي محمي من التعرية البحرية (اليونسكو #193). يُمنع تسلق الجدران أو مسح الأسطح المنقوشة.",
    preservationNoteEn: "UNESCO coastal archaeological park (#193). Respect fragile coastal stone surfaces.",
    preservationNoteFr: "Parc archéologique côtier UNESCO (#193). Respecter la fragilité des grès et calcaires côtiers.",
    scholarlyReferences: [
      { title: "UNESCO World Heritage List — Tipasa", citation: "UNESCO WHC #193 (Algeria)", url: "https://whc.unesco.org/en/list/193" },
      { title: "CIL VIII / Stéphane Gsell", citation: "Tipasa de Maurétanie — corpus épigraphique" },
    ],
    photos: [
      {
        src: "/images/hero-ruins.jpg",
        captionAr: "تيبازة — الساحل الأثري",
        captionEn: "Tipaza archaeological park view",
        captionFr: "Parc archéologique de Tipaza",
        attribution: "Epigraphi DZ Archival Site Asset",
        isRepresentativeIllustration: true,
      },
    ],
    edcsPlaceQuery: "Tipasa",
  },
  guelma: {
    slug: "guelma",
    wilaya: "Guelma (24)",
    ancientNames: ["Calama", "Malaca"],
    civilizations: ["numidian", "punic", "roman", "byzantine"],
    scripts: ["punic", "libyco_berber", "latin"],
    periodRangeAr: "الفترة النوميدية – البيزنطية",
    periodRangeEn: "Numidian era – Byzantine period",
    periodRangeFr: "Époque numide – Époque byzantine",
    coordinatePrecision: "site_center",
    documentationStatus: "national_heritage_documented",
    historyAr:
      "كالاما القديمة (قالمة) مستوطنة ليبية-بونيقية ونوميدية أصبحت بلدية ثم مستعمرة رومانية، يوثّق مسرحها ومتحفها مئات النصب النذرية الليبية-البونيقية والنقوش اللاتينية.",
    historyEn:
      "Ancient Calama (modern Guelma) preserves Numidian and Punic substrata alongside its monumental Roman theater and rich collections of Libyco-Berber, Neo-Punic, and Latin stelae.",
    historyFr:
      "L'antique Calama (Guelma) associe substrat numide et punique à son célèbre théâtre romain et à d'importantes séries de stèles libyques, néo-puniques et latines.",
    preservationNoteAr: "الالتزام بقوانين الديوان الوطني لتسيير واستغلال الممتلكات الثقافية (OGEBC).",
    preservationNoteEn: "Subject to Algerian heritage custody regulations (OGEBC).",
    preservationNoteFr: "Soumis aux règles de protection du patrimoine culturel (OGEBC).",
    scholarlyReferences: [
      { title: "Inscriptions Latines de l'Algérie (ILAlg I)", citation: "Stéphane Gsell, ILAlg I (Calama)" },
      { title: "Recueil des Inscriptions Libyques (RIL)", citation: "J.-B. Chabot, RIL — région de Guelma" },
    ],
    photos: [
      {
        src: "/images/inscription.jpg",
        captionAr: "نموذج نقش حجري أثري محفوظ للتوضيح العلمي",
        captionEn: "Sample archaeological stone inscription visual reference",
        captionFr: "Référence visuelle d'inscription lapidaire",
        attribution: "Epigraphi DZ Archival Asset",
        isRepresentativeIllustration: true,
      },
    ],
    edcsPlaceQuery: "Guelma",
  },
  lambaesis: {
    slug: "lambaesis",
    wilaya: "Batna (05)",
    ancientNames: ["Lambaesis", "Tazoult"],
    civilizations: ["roman"],
    scripts: ["latin"],
    periodRangeAr: "حوالي 81 م – القرن 4 م",
    periodRangeEn: "c. 81 CE – 4th c. CE",
    periodRangeFr: "v. 81 ap. J.-C. – IVe s.",
    coordinatePrecision: "site_center",
    documentationStatus: "national_heritage_documented",
    historyAr:
      "لامبيسيس (تازولت) المقر الدائم للفيلق الثالث أوغسطس منذ عهد هادريان، وتُعدّ من أغنى مواقع العالم الروماني بالنقوش العسكرية والإدارية وقوائم الجنود والنصب الدينية.",
    historyEn:
      "Lambaesis (modern Tazoult) served as the permanent legionary fortress of Legio III Augusta, yielding one of the Mediterranean's densest archives of Roman military, dedicatory, and prosopographical Latin inscriptions.",
    historyFr:
      "Lambaesis (Tazoult) fut le camp permanent de la Legio III Augusta et livre l'une des plus riches archives épigraphiques militaires du monde romain.",
    preservationNoteAr: "منطقة أثرية عسكرية رومانية مصنفة؛ يمنع الحفر أو الكشط أو استخدام الطباشير على النصوص المنقوشة.",
    preservationNoteEn: "Protected archaeological site; never rub, chalk, or disturb surface deposits.",
    preservationNoteFr: "Site classé ; proscrire tout frottis, craie ou grattage sur les surfaces gravées.",
    scholarlyReferences: [
      { title: "CIL VIII — Lambaesis", citation: "Corpus Inscriptionum Latinarum VIII (Lambaesis)" },
      { title: "Yann Le Bohec", citation: "La Troisième Légion Auguste (CNRS)" },
    ],
    photos: [
      {
        src: "/images/inscription.jpg",
        captionAr: "نقش أثري لاتيني (مرجع توضيحي)",
        captionEn: "Latin stone epigraphy visual reference",
        captionFr: "Référence visuelle d'épigraphie latine",
        attribution: "Epigraphi DZ Archival Asset",
        isRepresentativeIllustration: true,
      },
    ],
    edcsPlaceQuery: "Lambèse",
  },
  annaba: {
    slug: "annaba",
    wilaya: "Annaba (23)",
    ancientNames: ["Hippo Regius", "Hippone"],
    civilizations: ["punic", "numidian", "roman", "byzantine"],
    scripts: ["punic", "latin"],
    periodRangeAr: "الفترة البونيقية – البيزنطية",
    periodRangeEn: "Punic – Byzantine era",
    periodRangeFr: "Époque punique – byzantine",
    coordinatePrecision: "site_center",
    documentationStatus: "national_heritage_documented",
    historyAr:
      "هيبو ريجيوس (عنابة) مرفأ فينيقي ثم إقامة ملكية نوميدية وميناء روماني رئيسي ومركز أسقفية القديس أوغسطينوس، وتضم فسيفساء ونقوشاً لاتينية ومسيحية مبكرة.",
    historyEn:
      "Hippo Regius evolved from a Phoenician harbor and Numidian royal seat into a prominent Roman port and late-antique Christian center associated with Saint Augustine.",
    historyFr:
      "Hippone évolua d'un comptoir phénicien et résidence royale numide vers un grand port romain et foyer chrétien lié à saint Augustin.",
    preservationNoteAr: "الموقع والمتحف يخضعان للحماية القانونية الوطنية للتراث الثقافي.",
    preservationNoteEn: "Protected municipal archaeological reserve and museum zone.",
    preservationNoteFr: "Réserve archéologique et musée placés sous protection patrimoniale.",
    scholarlyReferences: [
      { title: "Erwan Marec", citation: "Monuments chrétiens d'Hippone (1958)" },
      { title: "ILAlg I", citation: "Inscriptions Latines de l'Algérie I — Hippo Regius" },
    ],
    photos: [],
    edcsPlaceQuery: "Annaba",
  },
  cherchell: {
    slug: "cherchell",
    wilaya: "Tipaza (42)",
    ancientNames: ["Iol", "Caesarea Mauretaniae"],
    civilizations: ["punic", "numidian", "roman"],
    scripts: ["punic", "greek", "latin"],
    periodRangeAr: "الفترة البونيقية – القرن 5 م",
    periodRangeEn: "Punic period – 5th c. CE",
    periodRangeFr: "Époque punique – Ve s. ap. J.-C.",
    coordinatePrecision: "site_center",
    documentationStatus: "national_heritage_documented",
    historyAr:
      "إيول الفينيقية ثم قيصرية عاصمة الملك يوبا الثاني وموريتانيا القيصرية، فريدة بتنوّع نقوشها البونيقية واليونانية الهلنستية واللاتينية.",
    historyEn:
      "Formerly Phoenician Iol and later Caesarea under King Juba II, becoming capital of Mauretania Caesariensis with exceptional Punic, Greek, and Latin epigraphic diversity.",
    historyFr:
      "Ancienne Iol phénicienne puis Césarée sous le roi Juba II, capitale de la Maurétanie Césarienne réunissant épigraphie punique, grecque et latine.",
    preservationNoteAr: "الالتزام بتعليمات الحفظ عند زيارة المتاحف والمواقع المفتوحة.",
    preservationNoteEn: "Follow museum and monument conservation guidance at all times.",
    preservationNoteFr: "Respecter les consignes de conservation du musée et des monuments.",
    scholarlyReferences: [
      { title: "Philippe Leveau", citation: "Caesarea de Maurétanie (Rome, 1984)" },
      { title: "CIL VIII", citation: "Mauretania Caesariensis — Caesarea" },
    ],
    photos: [],
    edcsPlaceQuery: "Cherchell",
  },
  madauros: {
    slug: "madauros",
    wilaya: "Souk Ahras (41)",
    ancientNames: ["Madauros", "M'daourouch"],
    civilizations: ["numidian", "roman", "byzantine"],
    scripts: ["libyco_berber", "latin"],
    periodRangeAr: "الفترة النوميدية – البيزنطية",
    periodRangeEn: "Numidian – Byzantine period",
    periodRangeFr: "Époque numide – byzantine",
    coordinatePrecision: "site_center",
    documentationStatus: "national_heritage_documented",
    historyAr:
      "مادوروس (مداوروش) مدينة نوميدية ثم مستعمرة رومانية ازدهرت ثقافياً وهي مسقط رأس الفيلسوف والأديب أبوليوس، مع قلعة بيزنطية ونقوش لاتينية وليبية.",
    historyEn:
      "Madauros was a Numidian settlement turned Roman colony celebrated as the birthplace of Apuleius, preserving a Byzantine fort, forum, and rich ILAlg I epigraphic documentation.",
    historyFr:
      "Madauros, cité numide devenue colonie romaine et patrie d'Apulée, conserve un fortin byzantin et un riche corpus épigraphique.",
    preservationNoteAr: "حماية الأسطح الهشة وتوثيق الموقع الميداني بالتنسيق مع السلطات المختصة.",
    preservationNoteEn: "Protect weathered sandstone/limestone surfaces and coordinate any field surveys.",
    preservationNoteFr: "Préserver les pierres altérées et coordonner toute prospection de terrain.",
    scholarlyReferences: [
      { title: "ILAlg I — Madauros", citation: "Stéphane Gsell, ILAlg I (Madaure)" },
    ],
    photos: [],
    edcsPlaceQuery: "Mdaourouch",
  },
  tiddis: {
    slug: "tiddis",
    wilaya: "Constantine (25)",
    ancientNames: ["Castellum Tidditanorum", "Tiddis"],
    civilizations: ["numidian", "punic", "roman"],
    scripts: ["libyco_berber", "punic", "latin"],
    periodRangeAr: "الفترة النوميدية – القرن 4 م",
    periodRangeEn: "Numidian era – 4th c. CE",
    periodRangeFr: "Époque numide – IVe s. ap. J.-C.",
    coordinatePrecision: "site_center",
    documentationStatus: "national_heritage_documented",
    historyAr:
      "قلعة تيديتانوروم (تيديس) موقع جبلي نوميدي-روماني قرب قسنطينة يشتهر بالبازينا الليبية ونقوش تيفيناغ القديمة والنصب البونيقية واللاتينية في تكوين طبقي فريد.",
    historyEn:
      "Castellum Tidditanorum (Tiddis) is a dramatic hilltop Numidian-Roman sanctuary and town featuring bazina tombs, early Libyco-Berber script, Neo-Punic, and Latin inscriptions.",
    historyFr:
      "Castellum Tidditanorum (Tiddis) est un site escarpé numido-romain associant bazinas, gravures libyques et inscriptions néo-puniques et latines.",
    preservationNoteAr: "الموقع جبلي وعر؛ الحذر الميداني والامتناع عن تسلق الهياكل الصخرية الهشة.",
    preservationNoteEn: "Steep terraced ruins; use extreme caution and never climb fragile stone structures.",
    preservationNoteFr: "Site en terrasses abruptes ; prudence sur le terrain et respect des structures.",
    scholarlyReferences: [
      { title: "André Berthier", citation: "Tiddis, cité antique de Numidie (2000)" },
      { title: "ILAlg II, 1", citation: "Castellum Tidditanorum" },
    ],
    photos: [],
    edcsPlaceQuery: "Tiddis",
  },
  tebessa: {
    slug: "tebessa",
    wilaya: "Tébessa (12)",
    ancientNames: ["Theveste"],
    civilizations: ["roman", "byzantine", "islamic"],
    scripts: ["latin", "greek", "arabic"],
    periodRangeAr: "القرن 1 م – العصور الإسلامية",
    periodRangeEn: "1st c. CE – Islamic periods",
    periodRangeFr: "Ier s. ap. J.-C. – Époque islamique",
    coordinatePrecision: "site_center",
    documentationStatus: "national_heritage_documented",
    historyAr:
      "ثيفيست (تبسة) معسكر عسكري استراتيجي قبل الانتقال إلى لامبيسيس، وتضم قوس كاراكالا ومعبد مينيرفا والبازيليكا الكبرى والسور البيزنطي مع شواهد تاريخية إسلامية لاحقة.",
    historyEn:
      "Theveste (modern Tébessa) served as early headquarters for Legio III Augusta and preserves the Arch of Caracalla, Temple of Minerva, Great Basilica, and Byzantine fortifications.",
    historyFr:
      "Théveste (Tébessa) abrita le camp initial de la Legio III Augusta et conserve l'arc de Caracalla, la grande basilique et l'enceinte byzantine.",
    preservationNoteAr: "المعالم الحضرية مدمجة بالنسيج التاريخي لمدينة تبسة؛ الالتزام باحترام المواقع المصنفة.",
    preservationNoteEn: "Urban heritage monuments subject to national archaeological protection.",
    preservationNoteFr: "Monuments urbains classés soumis à la protection patrimoniale.",
    scholarlyReferences: [
      { title: "ILAlg I — Theveste", citation: "Inscriptions Latines de l'Algérie I — Théveste" },
    ],
    photos: [],
    edcsPlaceQuery: "Tébessa",
  },
  cirta: {
    slug: "cirta",
    wilaya: "Constantine (25)",
    ancientNames: ["Cirta", "Sart", "Constantine"],
    civilizations: ["numidian", "punic", "roman", "byzantine", "islamic"],
    scripts: ["punic", "libyco_berber", "greek", "latin", "arabic"],
    periodRangeAr: "القرن 3 ق.م – العصور الإسلامية",
    periodRangeEn: "3rd c. BCE – Historic Islamic periods",
    periodRangeFr: "IIIe s. av. J.-C. – Époques historiques islamiques",
    coordinatePrecision: "site_center",
    documentationStatus: "national_heritage_documented",
    historyAr:
      "سيرتا عاصمة مملكة نوميديا في عهد ماسينيسا ومكيبسا ومجمع نقوش الحفرة البونيقية والنيوبونيقية، قبل أن تصبح قسنطينة إحدى أهم مدن الكونفدرالية السيرتية والحضارة الإسلامية لاحقاً.",
    historyEn:
      "Cirta was the royal capital of Numidia and home to the El-Hofra Punic/Neo-Punic/Greek votive sanctuary, later heading the Roman Cirta Confederation and becoming Constantine.",
    historyFr:
      "Cirta fut la capitale royale numide et le site du sanctuaire d'El-Hofra, puis tête de la Confédération cirtéenne romaine et ville historique de Constantine.",
    preservationNoteAr: "النقوش موزعة بين الموقع والمحفوظات المتحفية في سيرتا؛ الالتزام بالضوابط المتحفية.",
    preservationNoteEn: "Artifacts largely preserved in Musee National Cirta and protected urban sectors.",
    preservationNoteFr: "Corpus largement conservé au Musée National Cirta et secteurs classés.",
    scholarlyReferences: [
      { title: "A. Berthier & R. Charlier", citation: "Le Sanctuaire punique d'El-Hofra à Constantine (1955)" },
      { title: "ILAlg II, 1", citation: "Cirta et confédération cirtéenne" },
    ],
    photos: [],
    edcsPlaceQuery: "Constantine",
  },
  aures: {
    slug: "aures",
    wilaya: "Batna / Khenchela (05 / 40)",
    ancientNames: ["Mons Aurasius", "الأوراس"],
    civilizations: ["numidian", "roman", "byzantine", "islamic"],
    scripts: ["libyco_berber", "latin", "arabic"],
    periodRangeAr: "عصور قديمة – العصور الوسطى",
    periodRangeEn: "Antiquity – Medieval periods",
    periodRangeFr: "Antiquité – Époque médiévale",
    coordinatePrecision: "site_center",
    documentationStatus: "survey_in_progress",
    historyAr:
      "نطاق جبلي واسع يشهد تداخلاً فريداً بين النقوش الليبية-البربرية الصخرية والنقوش اللاتينية الحدودية والآثار البيزنطية والإسلامية المبكرة.",
    historyEn:
      "Expansive mountain corridor preserving rock-cut Libyco-Berber epigraphy, Roman frontier markers, and Byzantine-early Islamic architectural remains.",
    historyFr:
      "Vaste massif préservant gravures rupestres libyques, bornes frontalières latines et vestiges byzantins et islamiques.",
    preservationNoteAr: "نطاق جغرافي واسع وليس نقطة مفردة؛ أي توثيق ميداني يتطلب إحداثيات GPS دقيقة ومراجعة أثرية.",
    preservationNoteEn: "Regional corridor indicator — requires precise verified GPS per individual find.",
    preservationNoteFr: "Indicateur régional étendu — chaque découverte requiert des coordonnées GPS vérifiées.",
    scholarlyReferences: [
      { title: "J.-B. Chabot", citation: "Recueil des inscriptions libyques (RIL, 1940)" },
      { title: "Pol Trousset", citation: "Recherches sur le Limes Tripolitanus et les confins aurésiens" },
    ],
    photos: [],
    edcsPlaceQuery: "Aures",
  },
};

export function siteToSlug(nameEn: string): string {
  const lower = nameEn.toLowerCase();
  if (lower.includes("m'daourouch") || lower.includes("madauros")) return "madauros";
  if (lower.includes("tébessa") || lower.includes("tebessa")) return "tebessa";
  if (lower.includes("aurès") || lower.includes("aures")) return "aures";
  return lower.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export const SITE_PROFILES: SiteProfileRecord[] = allBaseSites.map((s) => {
  const slug = siteToSlug(s.nameEn);
  const meta = PROFILE_METADATA[slug] ?? {
    slug,
    wilaya: "Algeria",
    ancientNames: [s.nameEn],
    civilizations: ["roman"] as CivilizationLayerId[],
    scripts: ["latin"] as ScriptLayerId[],
    periodRangeAr: "الفترة القديمة",
    periodRangeEn: "Antiquity",
    periodRangeFr: "Antiquité",
    coordinatePrecision: "site_center" as const,
    documentationStatus: "national_heritage_documented" as const,
    historyAr: s.desc,
    historyEn: s.descEn,
    historyFr: s.descFr,
    preservationNoteAr: "موقع أثري محمي.",
    preservationNoteEn: "Protected heritage site.",
    preservationNoteFr: "Site patrimonial protégé.",
    scholarlyReferences: [],
    photos: [],
    edcsPlaceQuery: s.nameEn,
  };
  return {
    ...s,
    ...meta,
  };
});

export function getSiteProfileBySlug(slug: string | undefined): SiteProfileRecord | null {
  if (!slug) return null;
  const cleaned = slug.trim().toLowerCase();
  return (
    SITE_PROFILES.find(
      (s) =>
        s.slug === cleaned ||
        s.nameEn.toLowerCase() === cleaned ||
        s.ancientNames.some((n) => n.toLowerCase() === cleaned),
    ) ?? null
  );
}

export function findSiteSlugFromName(siteName?: string | null): string | null {
  if (!siteName) return null;
  const low = siteName.trim().toLowerCase();
  if (!low) return null;
  const match = SITE_PROFILES.find(
    (s) =>
      s.slug === low ||
      s.nameEn.toLowerCase() === low ||
      s.name.toLowerCase().includes(low) ||
      low.includes(s.nameEn.toLowerCase()) ||
      s.ancientNames.some((a) => low.includes(a.toLowerCase())),
  );
  return match?.slug ?? null;
}
