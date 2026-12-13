import { useMemo, useRef, useState } from "react";
import { BoxSelect, Info, Plus, Trash2 } from "lucide-react";
import type {
  ComparisonLetterAnnotation,
  ComparisonSpecimenItem,
  NormalizedBox,
} from "@/lib/firestoreStore";
import { toast } from "sonner";

interface Props {
  lang: "ar" | "fr" | "en";
  specimens: ComparisonSpecimenItem[];
  annotations: ComparisonLetterAnnotation[];
  onAddAnnotation: (ann: ComparisonLetterAnnotation) => void;
  onRemoveAnnotation: (id: string) => void;
}

export default function LetterByLetterInspector({
  lang,
  specimens,
  annotations,
  onAddAnnotation,
  onRemoveAnnotation,
}: Props) {
  const isAr = lang === "ar";
  const isFr = lang === "fr";

  const [markModeSlot, setMarkModeSlot] = useState<string | null>(null);
  const [draftBox, setDraftBox] = useState<{ slotId: string; box: NormalizedBox } | null>(null);
  const dragStart = useRef<{ x: number; y: number } | null>(null);

  const [letterLabel, setLetterLabel] = useState("A");
  const [directionality, setDirectionality] = useState<"ltr" | "rtl" | "boustrophedon" | "unknown">("ltr");
  const [carvingStyle, setCarvingStyle] = useState("");
  const [spacing, setSpacing] = useState("");
  const [damageNote, setDamageNote] = useState("");
  const [filterLetter, setFilterLetter] = useState("");

  const imageSpecimens = specimens.filter((s) => Boolean(s.imageUrl || s.enhancedImageUrl));

  // Real OCR token boxes present across specimens (NEVER fabricated!)
  const realOcrTokensWithBoxes = useMemo(() => {
    return specimens.map((s) => ({
      specimen: s,
      tokens: (s.ocrTokens ?? []).filter((t) => Boolean(t.box && t.box.w > 0 && t.box.h > 0)),
    }));
  }, [specimens]);

  const toNorm = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  };

  const handlePointerDown = (slotId: string, e: React.PointerEvent<HTMLDivElement>) => {
    if (markModeSlot !== slotId) return;
    const pt = toNorm(e);
    dragStart.current = pt;
    setDraftBox({ slotId, box: { x: pt.x, y: pt.y, w: 0.01, h: 0.01 } });
  };

  const handlePointerMove = (slotId: string, e: React.PointerEvent<HTMLDivElement>) => {
    if (markModeSlot !== slotId || !dragStart.current) return;
    const pt = toNorm(e);
    const x = Math.min(dragStart.current.x, pt.x);
    const y = Math.min(dragStart.current.y, pt.y);
    const w = Math.max(0.015, Math.abs(pt.x - dragStart.current.x));
    const h = Math.max(0.015, Math.abs(pt.y - dragStart.current.y));
    setDraftBox({ slotId, box: { x, y, w, h } });
  };

  const handlePointerUp = () => {
    dragStart.current = null;
  };

  const commitDraftAnnotation = () => {
    if (!draftBox) return;
    const cleanLetter = letterLabel.trim();
    if (!cleanLetter) {
      toast.error(isAr ? "أدخل الحرف أو الرمز المحدد." : "Enter the glyph or letter character.");
      return;
    }
    onAddAnnotation({
      id: `letter-${Date.now().toString(36)}`,
      slotId: draftBox.slotId,
      letter: cleanLetter.slice(0, 12),
      box: draftBox.box,
      directionality,
      carvingStyle: carvingStyle.trim() || undefined,
      interLetterSpacing: spacing.trim() || undefined,
      damageNote: damageNote.trim() || undefined,
      createdAt: new Date().toISOString(),
    });
    setDraftBox(null);
    setMarkModeSlot(null);
    setCarvingStyle("");
    setSpacing("");
    setDamageNote("");
  };

  const groupedByLetter = useMemo(() => {
    const map = new Map<string, ComparisonLetterAnnotation[]>();
    const q = filterLetter.trim().toUpperCase();
    for (const a of annotations) {
      const k = a.letter.trim().toUpperCase();
      if (q && !k.includes(q)) continue;
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(a);
    }
    return Array.from(map.entries());
  }, [annotations, filterLetter]);

  return (
    <div className="space-y-4">
      {/* Honesty Notice */}
      <div className="rounded-2xl bg-[#1B120D]/90 border border-[#D5A644]/25 px-4 py-3 flex items-start gap-2.5 text-xs text-[#E6DAC3]">
        <Info className="w-4 h-4 text-[#FFD36B] shrink-0 mt-0.5" />
        <p>
          {isAr
            ? "يعتمد هذا القسم على إحداثيات الحروف الحقيقية من OCR متى وُجدت، وعند غيابها يتيح لك تحديد مربع الحرف يدوياً على الصورة دون اختلاق أي إحداثيات اصطناعية."
            : isFr
              ? "Utilise uniquement les coordonnées OCR réelles lorsqu'elles existent, ou le marquage manuel sur l'image sans aucune coordonnée fabriquée."
              : "Uses real OCR bounding boxes when present. When absent, researchers mark glyph regions directly on the photograph — zero synthetic box coordinates are ever invented."}
        </p>
      </div>

      {/* Image Panels with OCR Boxes & Manual Box Marking */}
      {imageSpecimens.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {imageSpecimens.map((sp) => {
            const isDrawing = markModeSlot === sp.slotId;
            const ocrBoxes = (sp.ocrTokens ?? []).filter((t) => t.box && t.box.w > 0);
            const manualBoxes = annotations.filter((a) => a.slotId === sp.slotId);
            const currentDraft = draftBox?.slotId === sp.slotId ? draftBox.box : null;

            return (
              <div
                key={sp.slotId}
                className="rounded-3xl bg-[#140F0C]/90 border border-[#D5A644]/25 p-3.5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-[#FFD36B]">{sp.title}</p>
                    <p className="text-[11px] text-[#A39278]">
                      {ocrBoxes.length > 0
                        ? isAr
                          ? `${ocrBoxes.length} صندوق OCR حقيقي · ${manualBoxes.length} تحديد يدوي`
                          : `${ocrBoxes.length} real OCR boxes · ${manualBoxes.length} manual`
                        : isAr
                          ? `لا توجد إحداثيات OCR لهذا النقش · ${manualBoxes.length} تحديد يدوي`
                          : `No OCR box telemetry · ${manualBoxes.length} manual boxes`}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setMarkModeSlot(isDrawing ? null : sp.slotId);
                      setDraftBox(null);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                      isDrawing
                        ? "bg-[#FFD36B] text-[#0B0908]"
                        : "bg-[#1B120D] text-[#FFD36B] border border-[#D5A644]/35 hover:bg-[#D5A644]/15"
                    }`}
                  >
                    <BoxSelect className="w-3.5 h-3.5" />
                    {isDrawing
                      ? isAr ? "اسحب على الصورة..." : "Drag on image..."
                      : isAr ? "تحديد حرف يدوياً" : "Mark Letter Box"}
                  </button>
                </div>

                {/* Annotated Interactive Surface */}
                <div
                  onPointerDown={(e) => handlePointerDown(sp.slotId, e)}
                  onPointerMove={(e) => handlePointerMove(sp.slotId, e)}
                  onPointerUp={handlePointerUp}
                  className={`relative w-full h-64 rounded-2xl overflow-hidden bg-black/85 border select-none ${
                    isDrawing ? "border-[#FFD36B] cursor-crosshair" : "border-[#D5A644]/20"
                  }`}
                >
                  <img
                    src={sp.enhancedImageUrl || sp.imageUrl || ""}
                    alt={sp.title}
                    draggable={false}
                    className="w-full h-full object-contain pointer-events-none"
                    referrerPolicy="no-referrer"
                  />

                  {/* Real OCR Boxes (Cyan dashed) */}
                  {ocrBoxes.map((tok) => (
                    <div
                      key={tok.id}
                      style={{
                        left: `${tok.box!.x * 100}%`,
                        top: `${tok.box!.y * 100}%`,
                        width: `${tok.box!.w * 100}%`,
                        height: `${tok.box!.h * 100}%`,
                      }}
                      title={`${tok.text} (${tok.confidence}%)`}
                      className="absolute border border-dashed border-sky-400/80 bg-sky-500/10 pointer-events-none"
                    >
                      <span className="absolute -top-4 left-0 text-[9px] font-mono bg-black/80 text-sky-300 px-1 rounded">
                        {tok.text}
                      </span>
                    </div>
                  ))}

                  {/* Researcher Manual Glyph Boxes (Gold solid) */}
                  {manualBoxes.map((ann) => (
                    <div
                      key={ann.id}
                      style={{
                        left: `${ann.box.x * 100}%`,
                        top: `${ann.box.y * 100}%`,
                        width: `${ann.box.w * 100}%`,
                        height: `${ann.box.h * 100}%`,
                      }}
                      className="absolute border-2 border-[#FFD36B] bg-[#FFD36B]/15 pointer-events-none"
                    >
                      <span className="absolute -top-4 left-0 text-[10px] font-mono font-bold bg-[#FFD36B] text-[#0B0908] px-1 rounded">
                        {ann.letter}
                      </span>
                    </div>
                  ))}

                  {/* Draft Box */}
                  {currentDraft && (
                    <div
                      style={{
                        left: `${currentDraft.x * 100}%`,
                        top: `${currentDraft.y * 100}%`,
                        width: `${currentDraft.w * 100}%`,
                        height: `${currentDraft.h * 100}%`,
                      }}
                      className="absolute border-2 border-emerald-400 bg-emerald-400/20 pointer-events-none"
                    />
                  )}
                </div>

                {/* Commit Metadata Form when Draft Box is drawn */}
                {currentDraft && (
                  <div className="rounded-2xl bg-[#0B0908]/90 border border-emerald-400/40 p-3 space-y-2">
                    <p className="text-xs font-bold text-emerald-300">
                      {isAr ? "توثيق خصائص الحرف المحدد" : "Record Paleographic Details for Marked Glyph"}
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        value={letterLabel}
                        onChange={(e) => setLetterLabel(e.target.value)}
                        placeholder={isAr ? "الحرف (A, R, M...)" : "Glyph (A, R...)"}
                        className="px-2.5 py-1.5 rounded-xl bg-[#140F0C] border border-[#D5A644]/30 text-xs text-white font-mono"
                      />
                      <select
                        value={directionality}
                        onChange={(e) => setDirectionality(e.target.value as typeof directionality)}
                        className="px-2.5 py-1.5 rounded-xl bg-[#140F0C] border border-[#D5A644]/30 text-xs text-white"
                      >
                        <option value="ltr">LTR →</option>
                        <option value="rtl">← RTL</option>
                        <option value="boustrophedon">Boustrophedon</option>
                        <option value="unknown">Unknown</option>
                      </select>
                      <input
                        type="text"
                        value={carvingStyle}
                        onChange={(e) => setCarvingStyle(e.target.value)}
                        placeholder={isAr ? "أسلوب الحفر (عميق V / مسطح)" : "Carving style (V-cut...)"}
                        className="px-2.5 py-1.5 rounded-xl bg-[#140F0C] border border-[#D5A644]/30 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={spacing}
                        onChange={(e) => setSpacing(e.target.value)}
                        placeholder={isAr ? "التباعد بين الحروف" : "Inter-letter spacing"}
                        className="px-2.5 py-1.5 rounded-xl bg-[#140F0C] border border-[#D5A644]/30 text-xs text-white"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2 items-center">
                      <input
                        type="text"
                        value={damageNote}
                        onChange={(e) => setDamageNote(e.target.value)}
                        placeholder={isAr ? "ملاحظة التلف/التآكل أو التنوع الخطي..." : "Erosion, ligature, or allograph note..."}
                        className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-xl bg-[#140F0C] border border-[#D5A644]/30 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={commitDraftAnnotation}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-500 text-[#0B0908] text-xs font-bold inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {isAr ? "حفظ المربع" : "Save Box"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Letter-by-Letter Cross-Specimen Comparison Table */}
      <div className="rounded-3xl bg-[#140F0C]/90 border border-[#D5A644]/25 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#FFD36B]">
            {isAr
              ? "مصفوفة مقارنة أشكال الحروف والرموز والنقش"
              : isFr
                ? "Tableau comparatif des lettres et tracés"
                : "Letter-by-Letter Morphological & Paleographic Matrix"}
          </h3>
          <input
            type="text"
            value={filterLetter}
            onChange={(e) => setFilterLetter(e.target.value)}
            placeholder={isAr ? "تصفية بحرف..." : "Filter glyph..."}
            className="px-3 py-1.5 rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/25 text-xs text-[#FFF8E9] w-36"
          />
        </div>

        {groupedByLetter.length === 0 && realOcrTokensWithBoxes.every((x) => x.tokens.length === 0) ? (
          <p className="text-xs text-[#A39278] py-4 text-center">
            {isAr
              ? "استخدم زر «تحديد حرف يدوياً» على الصور أعلاه لمقارنة أشكال الحروف (الارتفاع/العرض، أسلوب الحفر، الاتجاه، والتآكل) بين النقشين."
              : "Use 'Mark Letter Box' on any photo above to compare letter forms, height/width ratios, carving depth, directionality, and erosion across specimens."}
          </p>
        ) : (
          <div className="space-y-2.5">
            {groupedByLetter.map(([glyph, entries]) => (
              <div
                key={glyph}
                className="rounded-2xl bg-[#0B0908]/80 border border-[#D5A644]/20 p-3 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm font-bold text-[#FFD36B]">Glyph “{glyph}”</span>
                  <span className="text-[11px] text-[#A39278]">{entries.length} marks</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {entries.map((entry) => {
                    const sp = specimens.find((s) => s.slotId === entry.slotId);
                    const aspect = entry.box.h > 0 ? (entry.box.w / entry.box.h).toFixed(2) : "—";
                    return (
                      <div
                        key={entry.id}
                        className="rounded-xl bg-[#1B120D]/80 border border-[#D5A644]/15 p-2.5 flex items-start justify-between gap-2 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <p className="font-semibold text-[#FFF8E9] truncate">{sp?.title || entry.slotId}</p>
                          <p className="font-mono text-[11px] text-[#FFD36B]">
                            W/H Ratio: {aspect} · Box {Math.round(entry.box.w * 100)}×{Math.round(entry.box.h * 100)}%
                          </p>
                          <p className="text-[11px] text-[#C7B89D]">
                            {[entry.directionality?.toUpperCase(), entry.carvingStyle, entry.interLetterSpacing, entry.damageNote]
                              .filter(Boolean)
                              .join(" · ") || (isAr ? "مربع محدد يدوياً" : "Manual mark")}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemoveAnnotation(entry.id)}
                          aria-label={`Delete annotation ${entry.letter}`}
                          className="p-1 text-[#A39278] hover:text-rose-400 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            {/* Also list real OCR token boxes summary if present */}
            {realOcrTokensWithBoxes.some((x) => x.tokens.length > 0) && (
              <div className="rounded-2xl bg-[#0B0908]/70 border border-sky-400/25 p-3 space-y-1.5">
                <p className="text-xs font-bold text-sky-300">
                  {isAr ? "إحداثيات OCR الحقيقية المقاسة" : "Real Measured OCR Token Boxes"}
                </p>
                <div className="flex flex-wrap gap-2">
                  {realOcrTokensWithBoxes.map(({ specimen, tokens }) =>
                    tokens.slice(0, 12).map((t) => (
                      <span
                        key={`${specimen.slotId}-${t.id}`}
                        className="text-[11px] font-mono text-[#E6DAC3] bg-[#140F0C] border border-sky-400/20 px-2 py-0.5 rounded-lg"
                      >
                        {specimen.title.slice(0, 12)}: “{t.text}” (W/H {(t.box!.w / Math.max(0.01, t.box!.h)).toFixed(2)})
                      </span>
                    )),
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
