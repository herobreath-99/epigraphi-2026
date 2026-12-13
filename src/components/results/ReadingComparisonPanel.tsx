import { useMemo, useState } from "react";
import { GitCompareArrows, Plus, CheckCircle2, Save, Loader2 } from "lucide-react";
import type { ReadingComparisonEntry } from "@/lib/firestoreStore";
import type { Language } from "@/i18n/translations";

interface Props {
  lang: Language;
  ocrOriginalText: string;
  researcherText: string;
  comparisons: ReadingComparisonEntry[];
  selectedReadingId?: string;
  researcherRationale: string;
  saving: boolean;
  onSaveComparisonState: (payload: {
    comparisons: ReadingComparisonEntry[];
    selectedReadingId: string;
    researcherRationale: string;
  }) => Promise<void>;
}

const SOURCE_BADGE: Record<ReadingComparisonEntry["sourceType"], { ar: string; fr: string; en: string; cls: string }> = {
  ocr_original: {
    ar: "قراءة OCR الآلية",
    fr: "OCR Automatique",
    en: "Original OCR",
    cls: "border-sky-400/40 bg-sky-500/15 text-sky-200",
  },
  researcher: {
    ar: "قراءة الباحث",
    fr: "Lecture Chercheur",
    en: "Researcher Edition",
    cls: "border-emerald-400/40 bg-emerald-500/15 text-emerald-200",
  },
  published_edcs: {
    ar: "قراءة مرجعية منشورة (EDCS)",
    fr: "Édition Publiée (EDCS)",
    en: "Published Reference (EDCS)",
    cls: "border-[#FFD36B]/50 bg-[#D5A644]/20 text-[#FFD36B]",
  },
  alternative: {
    ar: "قراءة بديلة مقترحة",
    fr: "Lecture Alternative",
    en: "Alternative Hypothesis",
    cls: "border-amber-400/40 bg-amber-500/15 text-amber-200",
  },
};

export default function ReadingComparisonPanel({
  lang,
  ocrOriginalText,
  researcherText,
  comparisons,
  selectedReadingId,
  researcherRationale,
  saving,
  onSaveComparisonState,
}: Props) {
  const [rationaleDraft, setRationaleDraft] = useState(researcherRationale);
  const [chosenId, setChosenId] = useState(selectedReadingId || "researcher-active");
  const [adding, setAdding] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newText, setNewText] = useState("");
  const [newReason, setNewReason] = useState("");
  const [newSource, setNewSource] = useState("");

  // Combine live OCR + Researcher readings with any imported EDCS or custom alternatives
  const allReadings = useMemo(() => {
    const base: ReadingComparisonEntry[] = [
      {
        id: "ocr-baseline",
        label: lang === "ar" ? "القراءة الآلية الأصلية (OCR)" : "Automated OCR Baseline",
        sourceType: "ocr_original",
        text: ocrOriginalText || "—",
        reason: lang === "ar" ? "النسخة المستخرجة مباشرة من الصورة" : "Direct machine extraction",
        createdAt: "",
      },
    ];
    if (researcherText && researcherText.trim() !== ocrOriginalText.trim()) {
      base.push({
        id: "researcher-active",
        label: lang === "ar" ? "قراءة الباحث المحررة" : "Researcher Edited Reading",
        sourceType: "researcher",
        text: researcherText,
        reason: lang === "ar" ? "تعديل علمي يدوي من الباحث" : "Researcher epigraphic refinement",
        createdAt: "",
      });
    }
    const extra = comparisons.filter((c) => c.id !== "ocr-baseline" && c.id !== "researcher-active");
    return [...base, ...extra];
  }, [ocrOriginalText, researcherText, comparisons, lang]);

  // Token diff highlighter comparing a candidate reading against Original OCR
  const baselineTokens = useMemo(
    () => new Set(ocrOriginalText.toUpperCase().split(/\s+/).filter(Boolean)),
    [ocrOriginalText],
  );

  const handleAddAlternative = async () => {
    if (!newLabel.trim() || !newText.trim()) return;
    const entry: ReadingComparisonEntry = {
      id: `alt-${Date.now()}`,
      label: newLabel.trim(),
      sourceType: "alternative",
      text: newText.trim(),
      reason: newReason.trim() || undefined,
      sourceRef: newSource.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    const nextList = [...comparisons, entry];
    await onSaveComparisonState({
      comparisons: nextList,
      selectedReadingId: chosenId,
      researcherRationale: rationaleDraft,
    });
    setNewLabel("");
    setNewText("");
    setNewReason("");
    setNewSource("");
    setAdding(false);
  };

  return (
    <div className="epigraphi-glass p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
            <GitCompareArrows className="w-4 h-4 text-[#FFD36B]" />
            <span>
              {lang === "ar"
                ? "مقارنة القراءات المتعددة وتوثيق الاختيار العلمي"
                : lang === "fr"
                ? "Comparaison de Lectures & Justification"
                : "Multiple Reading Comparison & Choice Rationale"}
            </span>
          </h3>
          <p className="text-[11px] text-[#B5A58E]">
            {lang === "ar"
              ? "قارن بين قراءة OCR، وقراءة الباحث، والقراءة المرجعية المنشورة (EDCS) مع إبراز الفروقات وأسباب الاختلاف."
              : "Compare automated OCR, researcher edition, and published EDCS readings side-by-side with diff tokens."}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="px-3 py-1.5 rounded-xl border border-[#D5A644]/35 text-xs font-semibold text-[#FFD36B] hover:border-[#FFD36B] flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{lang === "ar" ? "إضافة قراءة بديلة" : "Add Alternative Reading"}</span>
        </button>
      </div>

      {adding && (
        <div className="rounded-2xl bg-[#0B0908]/90 border border-[#D5A644]/35 p-3.5 space-y-2.5 text-xs">
          <div className="grid sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder={lang === "ar" ? "اسم القراءة (مثال: قراءة CIL VIII)..." : "Reading label (e.g. CIL VIII variant)..."}
              className="h-9 rounded-xl bg-[#1B120D] border border-[#D5A644]/25 px-3 text-[#FFF8E9]"
            />
            <input
              type="text"
              value={newSource}
              onChange={(e) => setNewSource(e.target.value)}
              placeholder={lang === "ar" ? "المصدر المرجعي (اختياري)..." : "Source citation (optional)..."}
              className="h-9 rounded-xl bg-[#1B120D] border border-[#D5A644]/25 px-3 text-[#FFF8E9]"
            />
          </div>
          <textarea
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            dir="ltr"
            rows={3}
            placeholder="IMP CAESAR DIVI F..."
            className="w-full rounded-xl bg-[#1B120D] border border-[#D5A644]/25 p-2.5 font-mono text-xs text-[#FFF8E9]"
          />
          <input
            type="text"
            value={newReason}
            onChange={(e) => setNewReason(e.target.value)}
            placeholder={lang === "ar" ? "سبب الاختلاف أو الملاحظة..." : "Reason for divergence / editorial note..."}
            className="w-full h-9 rounded-xl bg-[#1B120D] border border-[#D5A644]/25 px-3 text-[#FFF8E9]"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAdding(false)} className="px-3 py-1.5 text-[#B5A58E]">
              {lang === "ar" ? "إلغاء" : "Cancel"}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleAddAlternative}
              className="gold-cta px-4 py-1.5 rounded-xl font-bold"
            >
              {lang === "ar" ? "حفظ القراءة" : "Save Reading"}
            </button>
          </div>
        </div>
      )}

      {/* Side-by-side comparison cards */}
      <div className="grid md:grid-cols-2 gap-3">
        {allReadings.map((rd) => {
          const badge = SOURCE_BADGE[rd.sourceType] ?? SOURCE_BADGE.alternative;
          const isChosen = chosenId === rd.id;
          const tokens = rd.text.split(/\s+/).filter(Boolean);

          return (
            <div
              key={rd.id}
              className={`rounded-2xl border p-3.5 space-y-2 transition-colors ${
                isChosen
                  ? "border-[#FFD36B] bg-[#1B120D]/90"
                  : "border-[#D5A644]/20 bg-[#0B0908]/80"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#FFF8E9]">{rd.label}</span>
                <span className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${badge.cls}`}>
                  {badge[lang]}
                </span>
              </div>

              {/* Token diff rendering vs OCR baseline */}
              <div
                className="rounded-xl bg-[#0B0908] border border-[#D5A644]/15 p-2.5 font-mono text-xs leading-relaxed flex flex-wrap gap-1"
                dir="ltr"
              >
                {tokens.map((tk, i) => {
                  const differs = rd.sourceType !== "ocr_original" && !baselineTokens.has(tk.toUpperCase());
                  return (
                    <span
                      key={i}
                      className={
                        differs
                          ? "px-1 rounded bg-amber-500/20 text-amber-200 border border-amber-400/40"
                          : "text-[#F1E8D5]"
                      }
                    >
                      {tk}
                    </span>
                  );
                })}
              </div>

              {rd.reason && <p className="text-[11px] text-[#E4D5BD]">{rd.reason}</p>}
              {rd.sourceRef && <p className="font-mono text-[10px] text-[#B5A58E]">{rd.sourceRef}</p>}

              <div className="pt-1 flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => setChosenId(rd.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 border ${
                    isChosen
                      ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                      : "border-[#D5A644]/25 text-[#B5A58E] hover:text-[#FFF8E9]"
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {isChosen
                      ? lang === "ar"
                        ? "القراءة المعتمدة"
                        : "Adopted Reading"
                      : lang === "ar"
                      ? "اعتماد هذه القراءة"
                      : "Adopt This Reading"}
                  </span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Researcher Decision Rationale */}
      <div className="rounded-2xl bg-[#0B0908]/85 border border-[#D5A644]/25 p-3.5 space-y-2">
        <label className="text-xs font-bold text-[#F3DDAA] block">
          {lang === "ar"
            ? "تعليل الباحث لاختيار القراءة المعتمدة"
            : lang === "fr"
            ? "Justification scientifique de la lecture retenue"
            : "Researcher Rationale for Adopted Reading"}
        </label>
        <textarea
          value={rationaleDraft}
          onChange={(e) => setRationaleDraft(e.target.value)}
          rows={2}
          placeholder={
            lang === "ar"
              ? "اكتب سبب تفضيلك لهذه القراءة على غيرها (مثلاً: تطابق بصري في الحجر + موافقة EDCS)..."
              : "Record epigraphic reasons why the adopted reading best fits stone traces and parallels..."
          }
          className="w-full rounded-xl bg-[#1B120D] border border-[#D5A644]/25 p-2.5 text-xs text-[#FFF8E9] placeholder:text-[#B5A58E]/60 focus:outline-none focus:border-[#FFD36B]"
        />
        <div className="flex justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              onSaveComparisonState({
                comparisons,
                selectedReadingId: chosenId,
                researcherRationale: rationaleDraft,
              })
            }
            className="gold-cta px-4 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{lang === "ar" ? "حفظ المقارنة والقرار" : "Save Comparison & Rationale"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
