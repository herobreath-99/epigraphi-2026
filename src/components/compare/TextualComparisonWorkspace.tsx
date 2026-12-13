import { useMemo, useState } from "react";
import { AlertTriangle, FileText, GitCompare } from "lucide-react";
import {
  computeTextualComparisonMatrix,
  type TextSpanKind,
} from "@/lib/comparativeEngine";
import type { ComparisonSpecimenItem } from "@/lib/firestoreStore";

interface Props {
  lang: "ar" | "fr" | "en";
  specimens: ComparisonSpecimenItem[];
  onUpdateSpecimenText?: (slotId: string, newText: string) => void;
}

const SPAN_STYLES: Record<TextSpanKind, { cls: string; ar: string; fr: string; en: string }> = {
  confirmed: {
    cls: "text-emerald-200 bg-emerald-500/10 border-emerald-400/25",
    ar: "مؤكد",
    fr: "Confirmé",
    en: "Confirmed",
  },
  probable: {
    cls: "text-sky-200 bg-sky-500/10 border-sky-400/25",
    ar: "مرجّح",
    fr: "Probable",
    en: "Probable",
  },
  uncertain: {
    cls: "text-amber-200 bg-amber-500/15 border-amber-400/40",
    ar: "غير مؤكد",
    fr: "Incertain",
    en: "Uncertain",
  },
  missing: {
    cls: "text-rose-300 bg-rose-500/15 border-rose-400/40",
    ar: "مفقود [---]",
    fr: "Lacune [---]",
    en: "Missing [---]",
  },
  restored: {
    cls: "text-orange-200 bg-orange-500/15 border-orange-400/40 border-dashed",
    ar: "استعادة مفترضة [abc]",
    fr: "Restitution [abc]",
    en: "Hypothetical [abc]",
  },
  expanded: {
    cls: "text-[#FFD36B] bg-[#D5A644]/15 border-[#D5A644]/35",
    ar: "اختصار موسّع (abc)",
    fr: "Abrév. (abc)",
    en: "Expanded (abc)",
  },
};

export default function TextualComparisonWorkspace({
  lang,
  specimens,
  onUpdateSpecimenText,
}: Props) {
  const isAr = lang === "ar";
  const isFr = lang === "fr";
  const [textMode, setTextMode] = useState<"effective" | "ocr" | "researcher" | "edcs">("effective");
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState("");

  const matrix = useMemo(
    () => computeTextualComparisonMatrix(specimens, textMode),
    [specimens, textMode],
  );

  const sharedWordSet = useMemo(() => new Set(matrix.sharedWords), [matrix.sharedWords]);

  return (
    <div className="space-y-4">
      {/* Methodological Warning */}
      <div className="rounded-2xl bg-amber-500/10 border border-amber-400/30 px-4 py-2.5 flex items-start gap-2.5 text-xs text-amber-200">
        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p>
          {isAr
            ? "تحذير علمي: التشابه النصي أو اشتراك الصيغ الرسمية والجنائزية لا يثبت بأي حال أن النقشين لنفس الكاتب أو لنفس الشخصية أو نفس الفترة الزمنية."
            : isFr
              ? "Avertissement : La similarité textuelle ou de formules ne prouve jamais un même graveur, un même personnage ou une même datation."
              : "Scientific Caution: Textual similarity or shared epigraphic formulas alone never prove the same scribe, person, or date."}
        </p>
      </div>

      {/* Mode Switch & Epistemic Status Legend */}
      <div className="rounded-2xl bg-[#140F0C]/90 border border-[#D5A644]/25 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "effective", ar: "النص المعتمد للمقارنة", fr: "Texte actif", en: "Active Reading" },
                { id: "ocr", ar: "نص OCR الآلي", fr: "OCR brut", en: "OCR Automated" },
                { id: "researcher", ar: "قراءة الباحث", fr: "Édition chercheur", en: "Researcher Edition" },
                { id: "edcs", ar: "القراءة المنشورة EDCS", fr: "Lecture EDCS", en: "Published EDCS" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTextMode(opt.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
                  textMode === opt.id
                    ? "bg-[#D5A644] text-[#0B0908]"
                    : "bg-[#1B120D] text-[#E6DAC3] border border-[#D5A644]/20"
                }`}
              >
                {isAr ? opt.ar : isFr ? opt.fr : opt.en}
              </button>
            ))}
          </div>
        </div>

        {/* Non-Hue-Only Epistemic Legend */}
        <div className="flex flex-wrap gap-2 text-[11px]">
          {(Object.keys(SPAN_STYLES) as TextSpanKind[]).map((kind) => {
            const st = SPAN_STYLES[kind];
            return (
              <span
                key={kind}
                className={`px-2 py-0.5 rounded-md border font-medium ${st.cls}`}
              >
                {isAr ? st.ar : isFr ? st.fr : st.en}
              </span>
            );
          })}
        </div>
      </div>

      {/* Independent Full Text Panels per Inscription */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {specimens.map((sp) => {
          const counts = matrix.spanCountsBySpecimen[sp.slotId] ?? {
            confirmed: 0,
            uncertain: 0,
            missing: 0,
            restored: 0,
            expanded: 0,
          };
          const hasOcrVsResearcherDelta = Boolean(
            sp.manualTranscription?.trim() &&
              sp.ocrOriginalText?.trim() &&
              sp.manualTranscription.trim() !== sp.ocrOriginalText.trim(),
          );
          const isEditing = editingSlotId === sp.slotId;

          return (
            <div
              key={sp.slotId}
              className="rounded-3xl bg-[#140F0C]/90 border border-[#D5A644]/25 p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-[#FFD36B] flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    {sp.title}
                  </h4>
                  <p className="text-[11px] text-[#A39278] tabular-nums">
                    {isAr ? "مؤكد:" : "Confirmed:"} {counts.confirmed} ·{" "}
                    {isAr ? "مفقود:" : "Lost:"} {counts.missing} ·{" "}
                    {isAr ? "مستعاد:" : "Restored:"} {counts.restored} ·{" "}
                    {isAr ? "غير مؤكد:" : "Uncertain:"} {counts.uncertain}
                  </p>
                </div>

                {onUpdateSpecimenText && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isEditing) {
                        onUpdateSpecimenText(sp.slotId, draftText);
                        setEditingSlotId(null);
                      } else {
                        setDraftText(
                          sp.manualTranscription || sp.ocrOriginalText || sp.edcsPublishedText || "",
                        );
                        setEditingSlotId(sp.slotId);
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#1B120D] border border-[#D5A644]/30 text-[11px] font-semibold text-[#FFD36B]"
                  >
                    {isEditing ? (isAr ? "حفظ النص" : "Apply") : isAr ? "تحرير قراءة الباحث" : "Edit Text"}
                  </button>
                )}
              </div>

              {isEditing ? (
                <textarea
                  rows={4}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-[#0B0908] border border-[#FFD36B]/50 text-xs font-mono text-[#FFF8E9]"
                />
              ) : (
                <div className="rounded-2xl bg-[#0B0908]/85 border border-[#D5A644]/15 p-3 font-mono text-xs text-[#FFF8E9] space-y-1.5">
                  {sp.manualTranscription || sp.ocrOriginalText || sp.edcsPublishedText ? (
                    (textMode === "ocr"
                      ? sp.ocrOriginalText
                      : textMode === "researcher"
                        ? sp.manualTranscription
                        : textMode === "edcs"
                          ? sp.edcsPublishedText
                          : sp.manualTranscription || sp.ocrOriginalText || sp.edcsPublishedText || ""
                    )
                      ?.split(/\r?\n/)
                      .map((line, idx) => (
                        <div key={idx} className="flex gap-2">
                          <span className="text-[#8E7D64] select-none w-5 shrink-0">{idx + 1}.</span>
                          <span className="break-words">{line || "—"}</span>
                        </div>
                      ))
                  ) : (
                    <span className="text-[#8E7D64] italic">
                      {isAr ? "لا يوجد نص مسجل ضمن هذا الوضع." : "No text recorded for this reading mode."}
                    </span>
                  )}
                </div>
              )}

              {hasOcrVsResearcherDelta && (
                <p className="text-[11px] text-amber-300">
                  {isAr
                    ? "تختلف قراءة الباحث المحررة عن مخرج OCR الآلي الأصلي."
                    : "Researcher reading differs from automated OCR output."}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Line-by-Line Parallel Diff Matrix */}
      <div className="rounded-3xl bg-[#140F0C]/90 border border-[#D5A644]/25 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#FFD36B] flex items-center gap-2">
            <GitCompare className="w-4 h-4" />
            {isAr
              ? "المقارنة السطرية والكلمات المشتركة والمتباينة"
              : isFr
                ? "Comparaison ligne par ligne et mot à mot"
                : "Line-by-Line & Word-by-Word Differential Matrix"}
          </h3>
        </div>

        {matrix.lineRows.length === 0 ? (
          <p className="text-xs text-[#A39278] py-4 text-center">
            {isAr
              ? "لا تتوفر نصوص منقوشة للمقارنة السطرية بعد."
              : "No inscription transcriptions available for line-by-line diff yet."}
          </p>
        ) : (
          <div className="space-y-2.5 overflow-x-auto">
            {matrix.lineRows.map((row) => (
              <div
                key={row.lineNumber}
                className="rounded-2xl bg-[#0B0908]/85 border border-[#D5A644]/20 p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-1.5">
                  <span className="text-xs font-mono font-bold text-[#FFD36B]">
                    {isAr ? `السطر ${row.lineNumber}` : `Line ${row.lineNumber}`}
                  </span>
                  {row.sharedWordsInLine.length > 0 && (
                    <span className="text-[11px] text-emerald-300">
                      {isAr ? "كلمات مشتركة:" : "Shared:"} {row.sharedWordsInLine.join(", ")}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                  {row.cells.map((cell) => (
                    <div
                      key={cell.specimenId}
                      className="rounded-xl bg-[#1B120D]/80 border border-[#D5A644]/15 p-2.5 space-y-1.5"
                    >
                      <p className="text-[11px] font-semibold text-[#C7B89D] truncate">{cell.specimenTitle}</p>
                      <div className="flex flex-wrap gap-1.5 font-mono text-xs">
                        {cell.tokens.length === 0 ? (
                          <span className="text-[#8E7D64]">—</span>
                        ) : (
                          cell.tokens.map((tok, tIdx) => {
                            const isShared = tok.kind !== "missing" && sharedWordSet.has(tok.normalized);
                            const spanStyle = SPAN_STYLES[tok.kind];
                            return (
                              <span
                                key={tIdx}
                                className={`px-1.5 py-0.5 rounded border ${spanStyle.cls} ${
                                  isShared ? "ring-1 ring-[#FFD36B]" : ""
                                }`}
                                title={isShared ? "Shared across specimens" : "Distinctive token"}
                              >
                                {tok.raw}
                              </span>
                            );
                          })
                        )}
                      </div>
                      {cell.hasResearcherDiff && (
                        <p className="text-[10px] text-amber-300 font-mono">
                          OCR: {cell.ocrText}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Word-level Shared vs Unique Summary */}
        {(matrix.sharedWords.length > 0 || specimens.some((s) => (matrix.uniqueWordsBySpecimen[s.slotId] ?? []).length > 0)) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#D5A644]/15">
            <div className="rounded-2xl bg-[#0B0908]/80 border border-emerald-500/25 p-3 space-y-1.5">
              <p className="text-xs font-bold text-emerald-300">
                {isAr
                  ? `الكلمات المشتركة (${matrix.sharedWords.length})`
                  : `Shared Words Across Specimens (${matrix.sharedWords.length})`}
              </p>
              <p className="font-mono text-xs text-[#FFF8E9] leading-relaxed">
                {matrix.sharedWords.length > 0 ? matrix.sharedWords.join(" · ") : "—"}
              </p>
            </div>

            <div className="rounded-2xl bg-[#0B0908]/80 border border-[#D5A644]/25 p-3 space-y-1.5">
              <p className="text-xs font-bold text-[#FFD36B]">
                {isAr ? "الكلمات الفارقة في كل نقش" : "Distinctive / Differing Words"}
              </p>
              <div className="space-y-1 text-xs">
                {specimens.map((s) => {
                  const uniq = matrix.uniqueWordsBySpecimen[s.slotId] ?? [];
                  return (
                    <p key={s.slotId} className="text-[#E6DAC3]">
                      <span className="font-semibold text-[#C7B89D]">{s.title}: </span>
                      <span className="font-mono">{uniq.length > 0 ? uniq.join(", ") : "—"}</span>
                    </p>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
