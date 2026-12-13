export type LexiconCategory =
  | "abbreviation"
  | "title"
  | "office"
  | "military"
  | "deity"
  | "formula"
  | "onomastic"
  | "term";

export interface EpigraphicLexiconItem {
  term: string;
  aliases?: string[];
  category: LexiconCategory;
  ambiguous: boolean;
  possibleExpansions: string[];
  meanings: {
    ar: string;
    fr: string;
    en: string;
  };
  grammaticalRole: {
    ar: string;
    fr: string;
    en: string;
  };
  contextNote: {
    ar: string;
    fr: string;
    en: string;
  };
  scholarlySource: string;
}

export const EPIGRAPHIC_LEXICON: EpigraphicLexiconItem[] = [
  {
    term: "IMP",
    aliases: ["IMP.", "IMPER"],
    category: "title",
    ambiguous: false,
    possibleExpansions: ["Imperator (nominatif ou datif : Imperatori)"],
    meanings: {
      ar: "إمبراطور / القائد الأعلى (لقب إمبراطوري روماني؛ قد يأتي مرفوعاً أو مجروراً في صيغ الإهداء)",
      fr: "Imperator (titre impérial romain : commandant suprême / empereur)",
      en: "Imperator (Roman imperial title: supreme commander / emperor)",
    },
    grammaticalRole: {
      ar: "لقب إمبراطوري رسمي (Titulature impériale)",
      fr: "Titre impérial officiel (Titulature)",
      en: "Official imperial title (Titulature)",
    },
    contextNote: {
      ar: "يرد في مطلع النقوش التذكارية والمعمارية ومعالم الطرق في تيمقاد وجميلة ولامبيزيس وتبسة.",
      fr: "Apparaît en tête des dédicaces impériales, milliaires et monuments (Timgad, Djemila, Lambèse).",
      en: "Standard opening formula of imperial dedications, milestones, and civic monuments across Numidia.",
    },
    scholarlySource: "R. Cagnat, Cours d'épigraphie latine (4e éd., 1914), p. 158–164; CIL VIII",
  },
  {
    term: "CAES",
    aliases: ["CAES.", "CAESAR"],
    category: "title",
    ambiguous: true,
    possibleExpansions: ["Caesar (titre impérial)", "Caesariensis (province : Mauretania Caesariensis)"],
    meanings: {
      ar: "قيصر (لقب إمبراطوري)، أو قد يشير في بعض السياقات الجغرافية إلى مقاطعة موريطانيا القيصرية",
      fr: "Caesar (titre impérial) ou, selon le contexte administratif, Mauretania Caesariensis",
      en: "Caesar (imperial title), or occasionally Mauretania Caesariensis depending on administrative context",
    },
    grammaticalRole: {
      ar: "لقب إمبراطوري أو نسبة إدارية",
      fr: "Titre dynastique/impérial ou épithète provinciale",
      en: "Imperial title or provincial epithet",
    },
    contextNote: {
      ar: "يميز السياق بين اللقب الإمبراطوري بعد IMP وبين النسبة لمقاطعة قيصرية (شرشال حالياً).",
      fr: "Le contexte distingue la titulature après IMP de la référence à Caesarea / Mauretania Caesariensis.",
      en: "Surrounding titulature distinguishes the imperial cognomen from Mauretania Caesariensis.",
    },
    scholarlySource: "R. Cagnat, Cours d'épigraphie latine, p. 160; CIL VIII (Mauretania Caesariensis)",
  },
  {
    term: "AVG",
    aliases: ["AVG.", "AVGG", "AVGGG"],
    category: "title",
    ambiguous: true,
    possibleExpansions: [
      "Augustus / Augusti / Augustorum (لقب إمبراطوري)",
      "Augustalis (كاهن العبادة الإمبراطورية)",
      "Augusta (نعت لفرقة عسكرية مثل LEG III AVG أو لمستعمرة)",
    ],
    meanings: {
      ar: "أغسطس (الموقّر، لقب إمبراطوري) — أو نعت مؤسسي/عسكري مثل الفرقة الثالثة الأغسطية (LEG III AVG)؛ وتضعف الحرف AVGG تشير لإمبراطورين شريكين.",
      fr: "Augustus (Vénérable) ou épithète d'unité/institution (ex. LEG III AVG) ; AVGG désigne deux co-empereurs.",
      en: "Augustus (imperial title), or institutional/legionary epithet (e.g. LEG III AVG); AVGG denotes two co-Augusti.",
    },
    grammaticalRole: {
      ar: "لقب سيادي أو نعت عسكري/مدني",
      fr: "Titre souverain ou épithète honorifique",
      en: "Sovereign title or honorific epithet",
    },
    contextNote: {
      ar: "تكرار الحرف الأخير (AVGG / AVGGG) مؤشر تأريخي حاسم لفترات الحكم المشترك (مثل سيبتيموس سيفيروس وكاراكالا).",
      fr: "Le redoublement AVGG / AVGGG est un critère chronologique majeur de corégence impériale.",
      en: "Doubled/tripled final G (AVGG / AVGGG) is a critical chronological indicator of joint imperial rule.",
    },
    scholarlySource: "Cagnat, p. 163–166; CIL VIII; Lassère, Manuel d'épigraphie romaine (2005)",
  },
  {
    term: "DIVI",
    aliases: ["DIVVS", "DIVO"],
    category: "title",
    ambiguous: false,
    possibleExpansions: ["Divus / Divi (المؤلَّه بعد الوفاة)"],
    meanings: {
      ar: "المؤلَّه (لقب يُمنح للإمبراطور المتوفى بعد قرار التأليه الرسمي في نسب الإمبراطور الحاكم)",
      fr: "Divinisé (qualifie un empereur défunt ayant reçu l'apothéose dans la filiation officielle)",
      en: "Deified (refers to a deceased emperor granted apotheosis, used in imperial filiation)",
    },
    grammaticalRole: {
      ar: "صفة دينية/تشريفية في صيغة النسب الإمبراطوري",
      fr: "Épithète cultuelle dans la filiation impériale",
      en: "Cultic epithet in imperial filiation",
    },
    contextNote: {
      ar: "مثال: DIVI F (ابن المؤلّه أغسطس) أو DIVI NERVAE NEPOS في نقوش تراجان بتيمقاد (100م).",
      fr: "Ex. DIVI F ou DIVI NERVAE FIL(ius) dans la dédicace de fondation de Timgad (100 apr. J.-C.).",
      en: "E.g., DIVI F or DIVI NERVAE F on Trajan's Timgad foundation inscriptions (100 CE).",
    },
    scholarlySource: "CIL VIII, 17842; Lassère, Manuel d'épigraphie romaine, §218",
  },
  {
    term: "PONT MAX",
    aliases: ["P M", "P.M.", "PON MAX", "PONTIFICI MAXIMO"],
    category: "office",
    ambiguous: true,
    possibleExpansions: [
      "Pontifex Maximus (الحبر الأعظم — أعلى منصب ديني إمبراطوري)",
      "ملاحظة: الاختصار P M قد يرد في السياق الجنائزي بمعنى Plus Minus (تقريباً) أو Piae Memoriae (طيب الذكر)",
    ],
    meanings: {
      ar: "الحبر الأعظم (الكاهن الأكبر للإمبراطورية). ملاحظة علمية: الاختصار المنفصل P M في شواهد القبور المتأخرة قد يعني Plus Minus (تقريباً) أو Piae Memoriae.",
      fr: "Pontifex Maximus (Grand Pontife). Attention : isolé en contexte funéraire chrétien, P M signifie parfois Plus Minus (environ) ou Piae Memoriae.",
      en: "Pontifex Maximus (Chief Priest). Caution: in late funerary epitaphs, isolated P M may mean Plus Minus (more or less) or Piae Memoriae.",
    },
    grammaticalRole: {
      ar: "منصب ديني إمبراطوري (أو صيغة جنائزية إذا جاء P M)",
      fr: "Sacerdoce impérial suprême (ou formule funéraire pour P M)",
      en: "Supreme imperial priesthood (or funerary formula for isolated P M)",
    },
    contextNote: {
      ar: "تظهر الصيغة الكاملة PONT MAX في النصوص الرسمية، بينما يحتاج الاختصار P M إلى قراءة السياق العام.",
      fr: "PONT MAX est univoque ; le sigle P M dépend strictement du type de monument (impérial vs funéraire).",
      en: "PONT MAX is unambiguous in imperial titulature; abbreviated P M requires context disambiguation.",
    },
    scholarlySource: "Cagnat, p. 166 & 456; ILCV (Piae Memoriae / Plus Minus)",
  },
  {
    term: "TRIB POT",
    aliases: ["TR POT", "TR P", "TRIB P"],
    category: "office",
    ambiguous: false,
    possibleExpansions: ["Tribunicia Potestate (السلطة التربيونية)"],
    meanings: {
      ar: "السلطة التربيونية (تُذكر مع رقم ترتيبي لتأريخ سنة حكم الإمبراطور بدقة سنوية)",
      fr: "Puissance tribunicienne (renouvelée annuellement, outil de datation précis)",
      en: "Tribunician power (renewed annually, primary chronological marker for imperial dating)",
    },
    grammaticalRole: {
      ar: "صلاحية دستورية ومؤشر تأريخي سنوي",
      fr: "Pouvoir constitutionnel et repère chronologique annuel",
      en: "Constitutional power and annual dating formula",
    },
    contextNote: {
      ar: "وجود رقم بعد TRIB POT (مثل III أو XVI) يسمح بتحديد السنة الميلادية للنقش بدقة عالية.",
      fr: "Le chiffre ordinal suivant TRIB POT permet une datation à l'année près.",
      en: "An ordinal numeral after TRIB POT anchors the inscription to a specific year of reign.",
    },
    scholarlySource: "Cagnat, p. 167–175; Kienast, Römische Kaisertabelle",
  },
  {
    term: "COS",
    aliases: ["COS.", "COSS"],
    category: "office",
    ambiguous: false,
    possibleExpansions: ["Consul / Consule / Consulibus (القنصل / القنصلان)"],
    meanings: {
      ar: "قنصل (أعلى منصب تنفيذي روماني؛ ويُستعمل مع رقم أو اسمَي القنصلين لتأريخ النقش)",
      fr: "Consul (magistrature suprême et référence éponyme de datation ; COSS = deux consuls)",
      en: "Consul (supreme Roman magistracy; COSS designates joint consuls for eponymous dating)",
    },
    grammaticalRole: {
      ar: "منصب إداري/تأريخي (Magistrature)",
      fr: "Magistrature supérieure et formule de datation",
      en: "Senior Roman magistracy and dating eponym",
    },
    contextNote: {
      ar: "يرد كثيراً مع ألقاب القناصل (مثل COS III أو DESIG في القنصلية المنتخبة).",
      fr: "Fréquemment suivi d'un chiffre itératif (COS II, III…) ou de DES(ignatus).",
      en: "Often accompanied by an iteration numeral (COS II, III) or DES(ignatus).",
    },
    scholarlySource: "Cagnat, p. 176 & 422; CIL VIII",
  },
  {
    term: "P P",
    aliases: ["P.P.", "PP", "PAT PAT"],
    category: "abbreviation",
    ambiguous: true,
    possibleExpansions: [
      "Pater Patriae (أبو الوطن — لقب إمبراطوري)",
      "Praepositus (قائد / مسؤول مفرزة عسكرية)",
      "Pecunia Publica / Propria Pecunia (بتمويل عمومي أو بماله الخاص)",
      "Perpetuus (اللقب الكهنوتي البلدي مثل Flamen Perpetuus في المدن الإفريقية)",
    ],
    meanings: {
      ar: "اختصار متعدد الاحتمالات حسب السياق: «أبو الوطن» (Pater Patriae في الألقاب الإمبراطورية)، أو «من ماله الخاص/المال العام» (Propria/Publica Pecunia)، أو «الدائم» (Perpetuus مع Flamen في إفريقيا الرومانية).",
      fr: "Sigle polysémique selon le contexte : Pater Patriae (titulature impériale), Pecunia Publica/Propria (financement), Praepositus (commandant), ou Perpetuus (flamine perpétuel).",
      en: "Polysemous abbreviation: Pater Patriae (imperial), Publica/Propria Pecunia (funding), Praepositus (commander), or Perpetuus (with civic flamen).",
    },
    grammaticalRole: {
      ar: "اختصار إبيغرافي متعدد الدلالات",
      fr: "Sigle épigraphique polysémique",
      en: "Polysemous epigraphic abbreviation",
    },
    contextNote: {
      ar: "منهجياً يُمنع الجزم بتوسيع واحد لـ P P دون فحص موقعه بعد COS/IMPER أو بعد FLAMEN أو في نهاية نقش البناء.",
      fr: "Ne jamais trancher un seul développement pour P P sans vérifier sa position syntaxique.",
      en: "Must never be forced into a single expansion without checking syntactic placement.",
    },
    scholarlySource: "Cagnat, p. 457–458; ILAlg I & II",
  },
  {
    term: "LEG III AVG",
    aliases: ["LEG III", "III AVG", "LEGIO III AVGVSTA", "LEG III AVGVSTA"],
    category: "military",
    ambiguous: false,
    possibleExpansions: ["Legio III Augusta (الفرقة العسكرية الثالثة الأغسطية)"],
    meanings: {
      ar: "الفرقة العسكرية الرومانية الثالثة الأغسطية — القوة الرئيسية المرابطة في نوميديا (تبسة ثم لامبيزيس/تازولت) والتي أسست تيمقاد وبنت شبكات الطرق والتحصينات الجزائرية.",
      fr: "Troisième Légion Auguste — garnison principale de Numidie (Théveste puis Lambèse), bâtisseuse de Timgad et du limes africain.",
      en: "Third Augustan Legion — chief Roman garrison of Numidia (Theveste then Lambaesis), founder of Timgad and builder of frontier works.",
    },
    grammaticalRole: {
      ar: "وحدة عسكرية رئيسية (نوميديا)",
      fr: "Unité légionnaire provinciale (Numidie)",
      en: "Provincial legionary unit (Numidia)",
    },
    contextNote: {
      ar: "تعرضت الفرقة للحل بين 238م و253م في عهد غورديان الثالث ومُحي اسمها (Damnatio Memoriae) في عدة نقوش بالجزائر قبل إعادة تشكيلها.",
      fr: "Dissoute de 238 à 253 apr. J.-C. (nom souvent martelé sur les pierres algériennes avant sa reconstitution par Valérien).",
      en: "Disbanded 238–253 CE with frequent name erasure (damnatio memoriae) on Algerian stones prior to reconstitution.",
    },
    scholarlySource: "Y. Le Bohec, La Troisième Légion Auguste (Paris, CNRS, 1989); CIL VIII",
  },
  {
    term: "D M S",
    aliases: ["D.M.S.", "D M", "DIS MANIBVS", "DIS MANIBVS SACRVM"],
    category: "formula",
    ambiguous: false,
    possibleExpansions: ["Dis Manibus Sacrum (مكرّس لأرواح الأجداد / الآلهة المانية)"],
    meanings: {
      ar: "صيغة استهلالية جنائزية رومانية: «مكرّس للأرواح الحامية/أرواح الموتى (Dis Manibus Sacrum)».",
      fr: "Formule funéraire consacrée aux Dieux Mânes (Dis Manibus Sacrum).",
      en: "Standard Roman funerary dedication: Sacred to the Spirits of the Departed (Dis Manibus Sacrum).",
    },
    grammaticalRole: {
      ar: "صيغة تكريس جنائزية قياسية",
      fr: "Invocation funéraire formulaire",
      en: "Standard funerary invocation formula",
    },
    contextNote: {
      ar: "واسعة الانتشار جداً في الشواهد الجنائزية في الجزائر (قالمة، عنابة، تيديس، مداوروش، سطيف)، غالباً من القرن 1 إلى 3م.",
      fr: "Très fréquente sur les stèles funéraires d'Algérie (Calama, Hippo, Madauros, Tiddis), Ier–IIIe s.",
      en: "Ubiquitous on 1st–3rd century CE funerary stelae across Algeria (Calama, Hippo, Madauros, Tiddis).",
    },
    scholarlySource: "J.-M. Lassère, Manuel d'épigraphie romaine, §135; ILAlg I",
  },
  {
    term: "V S L M",
    aliases: ["V.S.L.M.", "V S L A", "VOTVM SOLVIT"],
    category: "formula",
    ambiguous: false,
    possibleExpansions: ["Votum Solvit Libens Merito (أوفى بنذره طوعاً وعن جدارة)"],
    meanings: {
      ar: "صيغة نذرية دينية ختامية: «أوفى بنذره طائعا راضياً بحق واستحقاق» (غالباً في نقوش ساتورن وتانيت/كايليستيس).",
      fr: "Formule votive finale : « Il s'est acquitté de son vœu de bon gré et à juste titre ».",
      en: "Closing votive formula: 'Fulfilled his/her vow willingly and deservedly'.",
    },
    grammaticalRole: {
      ar: "صيغة نذرية ختامية",
      fr: "Formule votive de clôture",
      en: "Closing votive dedication formula",
    },
    contextNote: {
      ar: "تشتهر في أنصاب ساتورن الأفريقي (Saturno Augusto Sacrum ... V S L M) في تيمقاد وتيديس وجميلة والمنصورة.",
      fr: "Fréquente sur les stèles de Saturne africain en Numidie et Maurétanie.",
      en: "Characteristic of North African Saturn votive stelae in Numidia and Mauretania.",
    },
    scholarlySource: "M. Le Glay, Saturne africain (1961–1966); Cagnat, p. 471",
  },
  {
    term: "H S E",
    aliases: ["H.S.E.", "H S S", "HIC SITVS EST"],
    category: "formula",
    ambiguous: false,
    possibleExpansions: ["Hic Situs / Sita Est (هنا يرقد / ترقد)"],
    meanings: {
      ar: "صيغة جنائزية تعني: «هنا يرقد / هنا دُفن» (و H S S تعني هنا يرقدون بالجمع).",
      fr: "Formule funéraire : « Ici repose / Ici est déposé(e) ».",
      en: "Funerary closing formula: 'Here lies' (H S S = plural).",
    },
    grammaticalRole: {
      ar: "صيغة ختامية لشواهد القبور",
      fr: "Clausule funéraire standard",
      en: "Standard epitaph closing clause",
    },
    contextNote: {
      ar: "تتبع عادة ذكر اسم المتوفى وعمره بالصيغة V A (Vixit Annis = عاش ... سنة).",
      fr: "Suit habituellement l'âge du défunt introduit par V A (Vixit Annis).",
      en: "Typically follows age-at-death formula V A (Vixit Annis).",
    },
    scholarlySource: "Cagnat, p. 438; Lassère, §142",
  },
  {
    term: "F",
    aliases: ["F.", "FIL"],
    category: "abbreviation",
    ambiguous: true,
    possibleExpansions: [
      "Filius / Filia (ابن / ابنة — بعد اسم الأب مجروراً)",
      "Fecit / Fecerunt (صنع / شيّد / أقام — كفعل في آخر النص)",
      "Flamen (كاهن — في بعض المختصرات المركبة)",
    ],
    meanings: {
      ar: "اختصار محتمل الدلالة: إما «ابن/ابنة» (Filius/Filia) في سلسلة النسب مثل DIVI F، وإما «أقام/صنع» (Fecit) كفعل في ختام النص.",
      fr: "Sigle ambigu : Filius/Filia (filiation, ex. DIVI F) ou Fecit (verbe dédicatoire en fin de texte).",
      en: "Ambiguous single-letter siglum: Filius/Filia (filiation, e.g., DIVI F) or Fecit ('made/built' at clause end).",
    },
    grammaticalRole: {
      ar: "اسم نسب أو فعل إنشاء (بحسب الموضع النحوي)",
      fr: "Substantif de filiation ou verbe d'action selon la syntaxe",
      en: "Filiation noun or dedicatory verb depending on syntax",
    },
    contextNote: {
      ar: "لا يُحسم إلا بموقعه: بعد اسم شخص بصيغة المضاف إليه يدل على النسب، وفي الخاتمة يدل غالباً على الفعل.",
      fr: "Déterminé par sa place : après un génitif = filiation ; en clausule = verbe fecit.",
      en: "Disambiguated by syntax: after a genitive patronymic = child of; in closing position = built/made.",
    },
    scholarlySource: "Cagnat, p. 62 & 432",
  },
  {
    term: "F C",
    aliases: ["F.C."],
    category: "formula",
    ambiguous: false,
    possibleExpansions: ["Faciendum Curavit / Curaverunt (تولّى إنجازه / أشرف على إقامته)"],
    meanings: {
      ar: "تولّى بناءه أو تكفّل بإقامة النصب (Faciendum Curavit).",
      fr: "A pris soin de faire exécuter / ériger le monument (Faciendum Curavit).",
      en: "Saw to having it made / erected (Faciendum Curavit).",
    },
    grammaticalRole: {
      ar: "عبارة فعلية جنائزية أو معمارية",
      fr: "Formule verbale de commande monumentale ou funéraire",
      en: "Verbal commissioning formula",
    },
    contextNote: {
      ar: "ترد في شواهد القبور والنصب العمومية في مدن شمال إفريقيا الرومانية.",
      fr: "Courant sur les dédicaces funéraires et civiles nord-africaines.",
      en: "Common on North African funerary and civic dedications.",
    },
    scholarlySource: "Cagnat, p. 433",
  },
  {
    term: "IIVIR",
    aliases: ["II VIR", "DUUMVIR", "IIVIRI"],
    category: "office",
    ambiguous: false,
    possibleExpansions: ["Duumvir / Duumviri (أحد الحاكمين البلديين الثنائيين للمستعمرة)"],
    meanings: {
      ar: "أحد القاضيين/الحاكمين الثنائيين (Duumvir) — أعلى منصب تنفيذي وقضائي محلي في المستعمرات والبلديات الرومانية بالجزائر.",
      fr: "Duumvir — magistrat municipal suprême (à deux titulaires) des colonies et municipes romano-africains.",
      en: "Duumvir — chief dual municipal magistrate in Roman Algerian colonies and municipia.",
    },
    grammaticalRole: {
      ar: "منصب بلدي إداري وقضائي",
      fr: "Magistrature municipale suprême",
      en: "Supreme municipal magistracy",
    },
    contextNote: {
      ar: "يوثّق النظام الإداري البلدي في تيمقاد وجميلة وقالمة وقسنطينة (Cirta).",
      fr: "Atteste le rang colonial ou municipal de cités comme Timgad, Cuicul ou Cirta.",
      en: "Demonstrates colonial/municipal self-governance at cities such as Timgad, Cuicul, and Cirta.",
    },
    scholarlySource: "Cagnat, p. 469; M. Gascou, La politique municipale de Rome en Afrique proconsulaire",
  },
  {
    term: "DEC",
    aliases: ["DEC.", "DECVR", "D D"],
    category: "office",
    ambiguous: true,
    possibleExpansions: [
      "Decurio (عضو مجلس الأعيان البلدي)",
      "Decurionum Decreto (بمرسوم مجلس الأعيان — عند ورودها D D)",
      "Decuria (فصيلة عسكرية في الفرسان أو الإدارة)",
    ],
    meanings: {
      ar: "عضو مجلس الأعيان البلدي (Decurio)، أو «بقرار مجلس الأعيان» (D D = Decreto Decurionum)، أو فرقة إدارية/عسكرية.",
      fr: "Décurion (membre du conseil municipal), ou Decreto Decurionum (D D), ou décurie.",
      en: "Decurion (town councillor), or Decreto Decurionum (D D: by decree of the council), or military decuria.",
    },
    grammaticalRole: {
      ar: "عضوية بلدية أو صيغة قرار إداري",
      fr: "Rang curiale ou formule institutionnelle",
      en: "Civic council status or institutional formula",
    },
    contextNote: {
      ar: "صيغة L D D D تعني «المكان مُنح بقرار مجلس الأعيان» (Locus Datus Decreto Decurionum).",
      fr: "L D D D = Locus Datus Decreto Decurionum (emplacement concédé par le sénat local).",
      en: "L D D D stands for Locus Datus Decreto Decurionum (space granted by city council decree).",
    },
    scholarlySource: "Cagnat, p. 425 & 443; ILAlg",
  },
  {
    term: "FL P P",
    aliases: ["FLAM P P", "FL. P. P.", "FLAMEN PERPETVVS"],
    category: "office",
    ambiguous: false,
    possibleExpansions: ["Flamen Perpetuus (الكاهن البلدي المؤبّد للعبادة الإمبراطورية)"],
    meanings: {
      ar: "الكاهن المؤبّد (Flamen Perpetuus) — أرفع لقب تشريفي وكهنوتي محلي لأعيان المدن الرومانية في الجزائر وشمال إفريقيا.",
      fr: "Flamine perpétuel — plus haute dignité sacerdotale et civique des élites municipales nord-africaines.",
      en: "Flamen Perpetuus — highest municipal priesthood and elite civic honor in Roman North Africa.",
    },
    grammaticalRole: {
      ar: "لقب ديني وتشريفي بلدي رفيع",
      fr: "Sacerdoce municipal perpétuel",
      en: "Lifelong municipal priesthood",
    },
    contextNote: {
      ar: "شائع جداً في نقوش أعيان تيمقاد وجميلة وقالمة وهيبون (عنابة) الذين موّلوا منشآت عمومية.",
      fr: "Omniprésent dans les inscriptions évergétiques d'Algérie romaine (Timgad, Cuicul, Calama, Hippone).",
      en: "Prominent in civic evergetism inscriptions across Timgad, Cuicul, Calama, and Hippo.",
    },
    scholarlySource: "Cagnat, p. 434; M. Le Glay & H.-G. Pflaum, ILAlg II",
  },
  {
    term: "COL",
    aliases: ["COL.", "COLONIA"],
    category: "term",
    ambiguous: true,
    possibleExpansions: [
      "Colonia (مستعمرة رومانية ذات حقوق مواطنة كاملة أو لاتينية)",
      "Collegium (رابطة / نقابة مهنية أو دينية)",
      "Colonus (مزارع مستأجر في الضياع الإمبراطورية)",
    ],
    meanings: {
      ar: "مستعمرة (Colonia، مثل مستعمرة تيمقاد Colonia Marciana Traiana Thamugadi) أو رابطة مهنية (Collegium) أو مستوطن زراعي.",
      fr: "Colonia (colonie romaine), ou Collegium (collège professionnel), ou Colonus (exploitant domanial).",
      en: "Colonia (Roman colony), Collegium (guild/association), or Colonus (tenant farmer).",
    },
    grammaticalRole: {
      ar: "صفة مدينة أو تنظيم اجتماعي",
      fr: "Statut civique ou association",
      en: "Civic status or corporate term",
    },
    contextNote: {
      ar: "تساعد الأسماء الجغرافية التالية مثل THAMVG / CVICVL / CIRTA في تأكيد معنى المستعمرة.",
      fr: "Le toponyme voisin (Thamugadi, Cuicul, Cirta) confirme l'acception civique.",
      en: "Adjacent toponym confirms civic colonia meaning.",
    },
    scholarlySource: "Gascou, Antiquités Africaines; Cagnat, p. 419",
  },
  {
    term: "PRO",
    aliases: ["PROC", "PROCONS", "LEG AVG PR PR"],
    category: "office",
    ambiguous: true,
    possibleExpansions: [
      "Proconsul (حاكم ولاية سيناتورية مثل إفريقيا البروقنصلية)",
      "Procurator (وكيل مالي أو حاكم ولاية إمبراطورية مثل موريطانيا القيصرية)",
      "Pro salute (من أجل سلامة/عافية الإمبراطور)",
    ],
    meanings: {
      ar: "اختصار إما لمنصب إداري (Proconsul حاكم إفريقيا، أو Procurator وكيل/والي موريطانيا)، وإما حرف جر «من أجل» (Pro salute = لسلامة...).",
      fr: "Abréviation de Proconsul / Procurator, ou préposition pro (ex. pro salute = pour le salut de).",
      en: "Abbreviation for Proconsul / Procurator, or preposition 'pro' (e.g., pro salute = for the safety of).",
    },
    grammaticalRole: {
      ar: "منصب ولائي عالٍ أو حرف تكريس",
      fr: "Titre gouvernatorial ou préposition dédicatoire",
      en: "Gubernatorial office or dedicatory preposition",
    },
    contextNote: {
      ar: "LEG AVG PR PR يعني مبعوث الإمبراطور برتبة بريتور (قائد الفيلق وحاكم نوميديا).",
      fr: "LEG AVG PR PR = Legatus Augusti pro praetore (gouverneur militaire de Numidie).",
      en: "LEG AVG PR PR = Legatus Augusti pro praetore (commander of Legio III Augusta & governor of Numidia).",
    },
    scholarlySource: "B.E. Thomasson, Fasti Africani; Cagnat, p. 117 & 459",
  },
  {
    term: "V A",
    aliases: ["V.A.", "VIX AN", "VIXIT ANNIS"],
    category: "formula",
    ambiguous: false,
    possibleExpansions: ["Vixit Annis / Annos (عاش ... سنة)"],
    meanings: {
      ar: "صيغة تحديد العمر عند الوفاة: «عاش (كذا) سنة».",
      fr: "Formule d'âge funéraire : « Il/elle a vécu X ans ».",
      en: "Funerary age formula: 'Lived X years'.",
    },
    grammaticalRole: {
      ar: "صيغة بيوغرافية جنائزية",
      fr: "Formule biographique d'âge",
      en: "Funerary age statement",
    },
    contextNote: {
      ar: "قد تتبعها M (أشهر) و D (أيام) في الشواهد الإفريقية الدقيقة.",
      fr: "Parfois suivie de M (menses) et D (dies) sur les épitaphes détaillées.",
      en: "Frequently followed by M (months) and D (days).",
    },
    scholarlySource: "Lassère, Manuel d'épigraphie romaine, §142",
  },
  {
    term: "N D R / Tifinagh",
    aliases: ["ⵍ", "ⵣ", "ⵄ", "ⵏ", "ⵜ", "ⵎ", "ⴱ"],
    category: "term",
    ambiguous: false,
    possibleExpansions: ["علامات كتابية ليبية-بربرية (تيفيناغ القديمة / النوميدية)"],
    meanings: {
      ar: "مكوّن من الأبجدية الليبية-البربرية القديمة (الموثقة في نقوش دقة وتيديس وسوق أهراس وموزايا)، تُقرأ غالباً عمودياً من الأسفل إلى الأعلى في الطراز الشرقي.",
      fr: "Signe de l'écriture libyco-berbère ancienne (attestée à Thugga, Tiddis, Thagaste), souvent lue de bas en haut.",
      en: "Character from ancient Libyco-Berber script (attested at Thugga, Tiddis, Thagaste), typically incised vertically bottom-to-top.",
    },
    grammaticalRole: {
      ar: "حرف صامت (أبجدية ليبية قديمة)",
      fr: "Consonne de l'abjad libyque",
      en: "Consonantal glyph of the Libyco-Berber abjad",
    },
    contextNote: {
      ar: "تحذير منهجي: كثير من النقوش الليبية تفتقر لقراءات معجمية محسومة ما لم تقترن بنقش ثنائي اللغة (بونيقي أو لاتيني).",
      fr: "Prudence : la lecture sémantique des stèles libyques isolées reste souvent hypothétique sans bilingue.",
      en: "Methodological caution: isolated Libyco-Berber lexical readings often remain uncertain without bilingual parallels.",
    },
    scholarlySource: "J.-B. Chabot, Recueil des inscriptions libyques (RIL, 1940); L. Galand",
  },
  {
    term: "BʿL / MʿN",
    aliases: ["𐤁𐤏𐤋", "𐤋𐤀𐤃𐤍", "𐤕𐤍𐤕"],
    category: "deity",
    ambiguous: false,
    possibleExpansions: ["للسيد بعل حمون وتانيت وجه بعل (صيغة نذرية بونيقية)"],
    meanings: {
      ar: "عناصر من الصيغة النذرية البونيقية والبونيقية الحديثة في الحفريات الجزائرية (الحفرة بقسنطينة/سيرتا، تيبازة، قالمة، شرشال).",
      fr: "Éléments de dédicace punique/néo-punique au Seigneur Ba'al Hammon et à Tanit (Cirta, Tipasa, Calama).",
      en: "Punic/Neo-Punic votive dedication terms to Lord Ba'al Hammon and Tanit (Cirta/Constantine, Tipasa, Calama).",
    },
    grammaticalRole: {
      ar: "صيغة تكريس دينية بونيقية",
      fr: "Formule dédicatoire punique",
      en: "Punic cultic dedication formula",
    },
    contextNote: {
      ar: "ترتكز أساساً على أنصاب التوفيت في قسنطينة (El Hofra) وتيبازة ومونتي.",
      fr: "Attestée notamment au sanctuaire d'El-Hofra (Constantine) et sur la côte algérienne.",
      en: "Widely documented at the El-Hofra sanctuary (Constantine) and Algerian coastal sites.",
    },
    scholarlySource: "A. Berthier & R. Charlier, Le sanctuaire punique d'El-Hofra à Constantine (1955); KAI",
  },
];

function normalizeTokenKey(raw: string): string {
  return raw
    .replace(/[[\]()<>?!·.,:;/"'`]+/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .toUpperCase();
}

export function lookupEpigraphicTerm(rawToken: string): EpigraphicLexiconItem | null {
  const key = normalizeTokenKey(rawToken);
  if (!key) return null;

  for (const item of EPIGRAPHIC_LEXICON) {
    if (normalizeTokenKey(item.term) === key) return item;
    if (item.aliases?.some((alias) => normalizeTokenKey(alias) === key)) return item;
  }

  return null;
}

export function extractLexiconMatchesForText(text: string): EpigraphicLexiconItem[] {
  if (!text || !text.trim()) return [];
  const upper = normalizeTokenKey(text);
  const found: EpigraphicLexiconItem[] = [];
  const seen = new Set<string>();

  // First check multi-word phrases (longest first)
  const sorted = [...EPIGRAPHIC_LEXICON].sort((a, b) => b.term.length - a.term.length);
  for (const item of sorted) {
    const candidates = [item.term, ...(item.aliases ?? [])];
    const matched = candidates.some((cand) => {
      const ck = normalizeTokenKey(cand);
      if (!ck || ck.length < 1) return false;
      // Exact token sequence boundary check
      const escaped = ck.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`(^|\\s)${escaped}(\\s|$)`).test(upper);
    });
    if (matched && !seen.has(item.term)) {
      seen.add(item.term);
      found.push(item);
    }
  }

  return found;
}
