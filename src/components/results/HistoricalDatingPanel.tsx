import {
  Landmark,
  Clock,
  ShieldCheck,
  ShieldAlert,
  Sparkles,
  User,
  MapPin,
  Crown,
  Briefcase,
  Swords,
  Flame,
  Calendar,
  Building2,
  ScrollText,
} from "lucide-react";
import type {
  DatingAnalysis,
  EpistemicStatus,
  HistoricalEntityCategory,
  HistoricalEntityEntry,
} from "@/lib/firestoreStore";
import type { Language } from "@/i18n/translations";

interface Props {
  lang: Language;
  entities?: HistoricalEntityEntry[];
  datingAnalysis?: DatingAnalysis & {
    justificationLocalized?: { ar?: string; fr?: string; en?: string };
  };
  estimatedPeriod?: string;
  confirmedFacts?: string[];
  scholarlyHypotheses?: string[];
  historicalSignificance?: string;
  aiCommentary?: string;
}

const EPISTEMIC_META: Record<
  EpistemicStatus,
  { ar: string; fr: string; en: string; cls: string }
> = {
  explicit: {
    ar: "مذكور صراحةً في النقش",
    fr: "Explicite dans l'inscription",
    en: "Explicit in Inscription",
    cls: "border-emerald-500/45 bg-emerald-500/15 text-emerald-200",
  },
  deduced: {
    ar: "مستنتج من النص",
    fr: "Déduit du texte",
    en: "Text-Based Deduction",
    cls: "border-sky-400/45 bg-sky-500/15 text-sky-200",
  },
  probable: {
    ar: "تفسير مرجّح",
    fr: "Interprétation probable",
    en: "Probable Interpretation",
    cls: "border-amber-400/45 bg-amber-500/15 text-amber-200",
  },
  needs_verification: {
    ar: "يحتاج تحققاً",
    fr: "À vérifier",
    en: "Needs Verification",
    cls: "border-rose-400/45 bg-rose-500/15 text-rose-200",
  },
};

const CATEGORY_META: Record<
  HistoricalEntityCategory,
  { ar: string; fr: string; en: string; icon: typeof User }
> = {
  person: { ar: "الشخصيات", fr: "Personnes", en: "Persons", icon: User },
  place: { ar: "الأماكن والمواقع", fr: "Lieux & Sites", en: "Places", icon: MapPin },
  title: { ar: "الألقاب الإمبراطورية / التشريفية", fr: "Titres honorifiques", en: "Titles", icon: Crown },
  office: { ar: "الوظائف والمناصب", fr: "Fonctions & Charges", en: "Offices", icon: Briefcase },
  affiliation: { ar: "الانتماءات المدنية أو العسكرية", fr: "Affiliations civiques/militaires", en: "Affiliations", icon: Swords },
  deity: { ar: "الآلهة والعبادات", fr: "Divinités & Cultes", en: "Deities", icon: Flame },
  event: { ar: "الأحداث والوقائع", fr: "Événements", en: "Events", icon: Calendar },
  monument: { ar: "المباني والمعالم", fr: "Monuments", en: "Monuments", icon: Building2 },
  socioHistorical: { ar: "الدلالات الاجتماعية والتاريخية", fr: "Portée socio-historique", en: "Socio-Historical", icon: ScrollText },
};

export default function HistoricalDatingPanel({
  lang,
  entities = [],
  datingAnalysis,
  estimatedPeriod,
  confirmedFacts = [],
  scholarlyHypotheses = [],
  historicalSignificance,
  aiCommentary,
}: Props) {
  const datingJustification =
    datingAnalysis?.justificationLocalized?.[lang] || datingAnalysis?.justification;

  const precisionBadge = (p?: DatingAnalysis["precision"] | string) => {
    switch (p) {
      case "exact":
      case "exact_year":
        return { label: lang === "ar" ? "تأريخ محدد بسنة/فترة ضيقة" : "Exact / Narrow", cls: "border-emerald-500/40 bg-emerald-500/15 text-emerald-200" };
      case "bracketed":
      case "reign_period":
        return { label: lang === "ar" ? "نطاق محصور بقرائن" : "Bracketed Range", cls: "border-sky-400/40 bg-sky-500/15 text-sky-200" };
      case "century":
      case "century_range":
        return { label: lang === "ar" ? "تقدير بالقرن" : "Century Estimate", cls: "border-amber-400/40 bg-amber-500/15 text-amber-200" };
      case "insufficient_evidence":
        return { label: lang === "ar" ? "الأدلة غير كافية للجزم بسنة محددة" : "Insufficient Dating Evidence", cls: "border-rose-400/40 bg-rose-500/15 text-rose-200" };
      default:
        return { label: lang === "ar" ? "نطاق تاريخي عام" : "Broad Period", cls: "border-[#D5A644]/40 bg-[#1B120D] text-[#F3DDAA]" };
    }
  };

  const precision = precisionBadge(datingAnalysis?.precision);

  // Group structured historical entities cleanly
  const grouped = (Object.keys(CATEGORY_META) as HistoricalEntityCategory[])
    .map((cat) => ({
      cat,
      meta: CATEGORY_META[cat],
      items: entities.filter((e) => e.category === cat),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="space-y-4">
      {/* 1. Dating Analysis Unit */}
      <div className="epigraphi-glass-gold p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#FFD36B] flex items-center gap-2">
            <Clock className="w-4 h-4" />
            <span>
              {lang === "ar"
                ? "وحدة التأريخ التاريخي وتبرير الفترة"
                : lang === "fr"
                ? "Module de Datation Historique & Justification"
                : "Historical Dating Unit & Justification"}
            </span>
          </h3>
          <span className={`px-2.5 py-0.5 rounded-lg border text-[10px] font-bold ${precision.cls}`}>
            {precision.label}
          </span>
        </div>

        <div className="grid sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 p-3">
            <span className="text-[10px] text-[#B5A58E] block">
              {lang === "ar" ? "الحقبة / الفترة" : "Historical Period"}
            </span>
            <span className="font-bold text-[#FFF8E9] text-sm">
              {datingAnalysis?.periodLabel || estimatedPeriod || "—"}
            </span>
          </div>
          <div className="rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 p-3 sm:col-span-2">
            <span className="text-[10px] text-[#B5A58E] block">
              {lang === "ar" ? "النطاق الزمني المرجّح" : "Probable Chronological Range"}
            </span>
            <span className="font-mono font-bold text-[#FFD36B] text-sm tabular-nums">
              {datingAnalysis?.dateRangeText || estimatedPeriod || (lang === "ar" ? "غير محدد بدقة من المعطيات المتاحة" : "Unresolved from visible text")}
            </span>
          </div>
        </div>

        {datingJustification && (
          <div className="rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/20 p-3.5 text-xs text-[#F3DDAA] leading-relaxed">
            <span className="text-[10px] font-bold text-[#D5A644] block mb-1">
              {lang === "ar" ? "التعليل الإبيغرافي للتأريخ:" : lang === "fr" ? "Justification épigraphique :" : "Epigraphic Justification:"}
            </span>
            {datingJustification}
          </div>
        )}

        {(datingAnalysis?.basisTags?.length || datingAnalysis?.sources?.length) ? (
          <div className="flex flex-wrap gap-2 text-[11px]">
            {(datingAnalysis?.basisTags ?? []).map((tag, i) => (
              <span key={i} className="px-2 py-0.5 rounded-md border border-[#D5A644]/25 bg-[#1B120D] text-[#F3DDAA]">
                {tag}
              </span>
            ))}
            {(datingAnalysis?.sources ?? []).map((src, i) => (
              <span key={`src-${i}`} className="font-mono text-[#B5A58E]">
                • {src}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {/* 2. Structured Historical Entities with 4 Epistemic Levels */}
      <div className="epigraphi-glass p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
            <Landmark className="w-4 h-4 text-[#FFD36B]" />
            <span>
              {lang === "ar"
                ? "التحليل التاريخي البنيوي وتصنيف الأدلة (٤ درجات إثبات)"
                : lang === "fr"
                ? "Analyse Historique Structurée (4 Niveaux Épistémiques)"
                : "Structured Historical Analysis (4 Epistemic Tiers)"}
            </span>
          </h3>
        </div>

        {grouped.length > 0 ? (
          <div className="grid md:grid-cols-2 gap-3.5">
            {grouped.map(({ cat, meta, items }) => {
              const Icon = meta.icon;
              return (
                <div key={cat} className="rounded-2xl bg-[#0B0908]/80 border border-[#D5A644]/20 p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#FFD36B] border-b border-[#D5A644]/15 pb-1.5">
                    <Icon className="w-3.5 h-3.5" />
                    <span>{meta[lang]}</span>
                  </div>
                  <div className="space-y-2.5">
                    {items.map((ent, idx) => {
                      const ep = EPISTEMIC_META[ent.epistemicStatus] ?? EPISTEMIC_META.needs_verification;
                      const note =
                        lang === "ar"
                          ? ent.noteAr || ent.noteEn
                          : lang === "fr"
                          ? ent.noteFr || ent.noteEn
                          : ent.noteEn || ent.noteAr;
                      return (
                        <div key={idx} className="rounded-xl bg-[#1B120D]/80 border border-[#D5A644]/15 p-2.5 space-y-1.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="font-bold text-[#FFF8E9]">{ent.name}</span>
                            <span className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${ep.cls}`}>
                              {ep[lang]}
                            </span>
                          </div>
                          {ent.evidenceExcerpt && (
                            <p className="font-mono text-[11px] text-[#F3DDAA]" dir="ltr">
                              “{ent.evidenceExcerpt}”
                            </p>
                          )}
                          {note && <p className="text-[11px] text-[#E4D5BD] leading-relaxed">{note}</p>}
                          {ent.supportingRef && (
                            <p className="font-mono text-[10px] text-[#B5A58E]">{ent.supportingRef}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-[#B5A58E]">
            {lang === "ar"
              ? "لا توجد كيانات تاريخية مصنّفة بعد؛ استخدم «إعادة التحليل بعد التعديل» في تبويب القراءة لاستخلاص الأعلام والمناصب والوحدات وربطها بمستوى الإثبات."
              : "No structured historical entities extracted yet. Use 'Re-analyze After Edit' to classify persons, offices, titles, and affiliations."}
          </p>
        )}
      </div>

      {/* 3. Narrative Commentary & Facts vs Hypotheses */}
      {(aiCommentary || historicalSignificance || confirmedFacts.length > 0 || scholarlyHypotheses.length > 0) && (
        <div className="space-y-4">
          {(aiCommentary || historicalSignificance) && (
            <div className="epigraphi-glass p-4 sm:p-5 space-y-2">
              <h4 className="text-xs font-bold text-[#F3DDAA] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#D5A644]" />
                <span>{lang === "ar" ? "القراءة التاريخية التركيبية" : "Historical Synthesis"}</span>
              </h4>
              <p className="text-xs sm:text-sm text-[#FFF8E9] leading-relaxed whitespace-pre-wrap">
                {aiCommentary || historicalSignificance}
              </p>
            </div>
          )}

          <div className="grid md:grid-cols-2 gap-4">
            <div className="epigraphi-glass p-4 space-y-2">
              <h4 className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                <span>{lang === "ar" ? "معطيات مؤكدة من النص" : "Explicit Visual & Textual Facts"}</span>
              </h4>
              <ul className="space-y-1 text-xs text-[#FFF8E9] list-disc list-inside">
                {confirmedFacts.length > 0 ? confirmedFacts.map((f, i) => <li key={i}>{f}</li>) : <li className="text-[#B5A58E]">—</li>}
              </ul>
            </div>

            <div className="epigraphi-glass p-4 space-y-2">
              <h4 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4" />
                <span>{lang === "ar" ? "فرضيات وتفسيرات تحتاج مراجعة" : "Hypotheses Requiring Verification"}</span>
              </h4>
              <ul className="space-y-1 text-xs text-[#FFF8E9] list-disc list-inside">
                {scholarlyHypotheses.length > 0 ? scholarlyHypotheses.map((h, i) => <li key={i}>{h}</li>) : <li className="text-[#B5A58E]">—</li>}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
