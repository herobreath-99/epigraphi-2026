import { useMemo } from "react";
import { ShieldAlert, Gauge, Eye, ScanText, Type, Languages, Landmark } from "lucide-react";
import { computeRealConfidenceBreakdown, type ConfidenceDimensionKey } from "@/lib/epigraphicConfidence";
import type { EdcsReferenceRecord, ScanAnalysis, ScanRecord } from "@/lib/firestoreStore";
import type { Language } from "@/i18n/translations";

interface Props {
  lang: Language;
  scanRecord: ScanRecord | null;
  analysis: ScanAnalysis;
  edcsReferences: EdcsReferenceRecord[];
}

const DIM_META: Record<ConfidenceDimensionKey, { ar: string; fr: string; en: string; icon: typeof Gauge }> = {
  imageClarity: { ar: "وضوح الصورة وجودة اللوح", fr: "Netteté de l'image", en: "Image Clarity", icon: Eye },
  ocrQuality: { ar: "جودة الاستخراج الآلي (OCR)", fr: "Qualité OCR", en: "OCR Extraction Quality", icon: ScanText },
  characterCertainty: { ar: "وضوح الحروف وتصنيفها", fr: "Certitude des caractères", en: "Character Certainty", icon: Type },
  wordConfidence: { ar: "ثقة قراءة الكلمات والاختصارات", fr: "Confiance lexicale", en: "Word Reading Confidence", icon: Gauge },
  translationConfidence: { ar: "ثقة الترجمة والنقل", fr: "Confiance de traduction", en: "Translation Confidence", icon: Languages },
  historicalStrength: { ar: "قوة الاستنتاج التاريخي والمراجع", fr: "Solidité historique", en: "Historical Deduction Strength", icon: Landmark },
};

export default function ConfidenceTransparencyPanel({
  lang,
  scanRecord,
  analysis,
  edcsReferences,
}: Props) {
  const breakdown = useMemo(
    () => computeRealConfidenceBreakdown(scanRecord, analysis, edcsReferences),
    [scanRecord, analysis, edcsReferences],
  );

  const warnings =
    lang === "ar"
      ? breakdown.unverifiedWarningsAr
      : lang === "fr"
      ? breakdown.unverifiedWarningsFr
      : breakdown.unverifiedWarningsEn;

  return (
    <div className="space-y-4">
      <div className="epigraphi-glass-gold p-4 sm:p-5 space-y-3.5">
        <div>
          <h3 className="text-sm font-bold text-[#FFD36B] flex items-center gap-2">
            <Gauge className="w-4 h-4" />
            <span>
              {lang === "ar"
                ? "تفصيل الثقة العلمية حسب الأبعاد الستة (دون دمج مضلّل)"
                : lang === "fr"
                ? "Transparence de Confiance Multi-Dimensionnelle (6 Axes)"
                : "Multi-Dimensional Scientific Confidence (6 Separated Axes)"}
            </span>
          </h3>
          <p className="text-[11px] text-[#B5A58E]">
            {lang === "ar"
              ? "يُمنع اختزال الترجمة أو التاريخ في رقم واحد عام؛ كل بُعد محسوب من مؤشراته الحقيقية المستقلة."
              : "Confidence is never collapsed into a single blanket verdict over the whole translation or history."}
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-3">
          {breakdown.dimensions.map((dim) => {
            const meta = DIM_META[dim.key];
            const Icon = meta.icon;
            const barColor =
              dim.status === "high"
                ? "bg-emerald-400"
                : dim.status === "moderate"
                ? "bg-[#FFD36B]"
                : dim.status === "low"
                ? "bg-rose-400"
                : "bg-slate-500";
            const basis =
              lang === "ar" ? dim.basisAr : lang === "fr" ? dim.basisFr : dim.basisEn;

            return (
              <div key={dim.key} className="rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/20 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[#FFF8E9] flex items-center gap-1.5">
                    <Icon className="w-3.5 h-3.5 text-[#D5A644]" />
                    <span>{meta[lang]}</span>
                  </span>
                  <span className="font-mono text-sm font-bold text-[#FFD36B] tabular-nums">
                    {dim.score !== null ? `${dim.score}%` : lang === "ar" ? "غير مقاس" : "Unverified"}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#1B120D] overflow-hidden border border-[#D5A644]/15">
                  <div
                    className={`h-full rounded-full transition-all ${barColor}`}
                    style={{ width: `${dim.score ?? 0}%` }}
                  />
                </div>
                <p className="text-[11px] text-[#E4D5BD] leading-relaxed">{basis}</p>
              </div>
            );
          })}
        </div>

        {warnings.length > 0 && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-950/30 p-3.5 space-y-1.5 text-xs text-amber-200">
            <div className="font-bold flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-amber-300" />
              <span>{lang === "ar" ? "تنبيهات الشفافية وحدود الموثوقية:" : "Transparency & Verification Alerts:"}</span>
            </div>
            <ul className="list-disc list-inside space-y-1 text-[11px]">
              {warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Limitations, Heatmap & Illegible/Ambiguous Regions */}
      <div className="epigraphi-glass p-4 sm:p-5 space-y-3.5">
        <h4 className="text-xs font-bold text-[#F3DDAA]">
          {lang === "ar" ? "القيود البصرية والمناطق غير المقروءة" : lang === "fr" ? "Limites & passages illisibles" : "Epigraphic Limitations & Illegible Spans"}
        </h4>
        <p className="text-xs sm:text-sm text-[#FFF8E9] leading-relaxed">
          {analysis.limitationsLocalized?.[lang] ||
            analysis.limitations ||
            (lang === "ar" ? "لم تُسجّل قيود إضافية." : "No additional limitations noted.")}
        </p>

        {analysis.confidenceHeatmap && (
          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3">
              <span className="text-[10px] font-bold text-emerald-300 block mb-1">
                {lang === "ar" ? "أجزاء عالية الوضوح" : "High Clarity"}
              </span>
              <p className="font-mono text-[#F1E8D5]">{analysis.confidenceHeatmap.highConfidence || "—"}</p>
            </div>
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3">
              <span className="text-[10px] font-bold text-amber-300 block mb-1">
                {lang === "ar" ? "أجزاء متوسطة الوضوح" : "Moderate Clarity"}
              </span>
              <p className="font-mono text-[#F1E8D5]">{analysis.confidenceHeatmap.mediumConfidence || "—"}</p>
            </div>
            <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-3">
              <span className="text-[10px] font-bold text-rose-300 block mb-1">
                {lang === "ar" ? "أجزاء متآكلة / غامضة" : "Low / Eroded"}
              </span>
              <p className="font-mono text-[#F1E8D5]">{analysis.confidenceHeatmap.lowConfidence || "—"}</p>
            </div>
          </div>
        )}

        {(analysis.illegibleAreas?.length ||
          analysis.ambiguities?.length ||
          analysis.uncertaintyNotesLocalized?.[lang]?.length) ? (
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/20 p-3">
              <span className="text-[10px] font-bold text-[#D5A644] block mb-1">
                {lang === "ar" ? "مناطق غير مقروءة" : "Illegible Regions"}
              </span>
              <ul className="list-disc list-inside text-[#E4D5BD] space-y-1">
                {(analysis.illegibleAreas ?? []).map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            </div>
            <div className="rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/20 p-3">
              <span className="text-[10px] font-bold text-[#D5A644] block mb-1">
                {lang === "ar" ? "مواضع الغموض القرائي" : "Reading Ambiguities"}
              </span>
              <ul className="list-disc list-inside text-[#E4D5BD] space-y-1">
                {(analysis.uncertaintyNotesLocalized?.[lang] || analysis.ambiguities || []).map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
