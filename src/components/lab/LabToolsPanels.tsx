import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Loader2,
  PenTool,
  Trash2,
  ArrowUp,
  ArrowDown,
  ScanLine,
  Sparkles,
  ShieldAlert,
  Save,
  RotateCcw,
  History,
  CheckCircle2,
  FileSearch,
  ZoomIn,
} from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import type {
  DamageCategory,
  DamageRegionAnnotation,
  LineSegmentEntry,
  OcrTokenClassification,
  OcrTokenEntry,
  ScanRecord,
} from "@/lib/firestoreStore";
import { cropRegionToDataUrl } from "@/lib/epigraphicVisionEngine";

/* ─────────────────────────── 1. Damage Panel ─────────────────────────── */

interface LabDamagePanelProps {
  regions: DamageRegionAnnotation[];
  showLayer: boolean;
  onToggleLayer: () => void;
  detecting: boolean;
  onRunAutoDetect: () => void;
  drawDamageActive: boolean;
  onToggleDrawDamage: () => void;
  selectedId: string | null;
  onSelectId: (id: string | null) => void;
  onUpdateRegion: (id: string, patch: Partial<DamageRegionAnnotation>) => void;
  onDeleteRegion: (id: string) => void;
  onClearAll: () => void;
}

const DAMAGE_CATS: Array<{ value: DamageCategory; ar: string; fr: string; en: string }> = [
  { value: "erosion", ar: "تآكل سطحي", fr: "Érosion", en: "Erosion" },
  { value: "crack", ar: "شق", fr: "Fissure", en: "Crack" },
  { value: "fracture", ar: "كسر حاد", fr: "Fracture", en: "Fracture" },
  { value: "blur", ar: "طمس / ضبابية", fr: "Flou", en: "Blur" },
  { value: "shadow", ar: "ظل طبيعي (ليس ضرراً)", fr: "Ombre naturelle", en: "Natural Shadow" },
  { value: "illegible", ar: "منطقة غير مقروءة", fr: "Illisible", en: "Illegible" },
];

export const LabDamagePanel = ({
  regions,
  showLayer,
  onToggleLayer,
  detecting,
  onRunAutoDetect,
  drawDamageActive,
  onToggleDrawDamage,
  selectedId,
  onSelectId,
  onUpdateRegion,
  onDeleteRegion,
  onClearAll,
}: LabDamagePanelProps) => {
  const { lang, t } = useLanguage();

  return (
    <div className="space-y-3">
      {/* Honest Disclaimer */}
      <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 p-3 text-[11px] text-amber-200/95 flex items-start gap-2">
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">{t("lab", "damageDisclaimer")}</p>
      </div>

      {/* Controls */}
      <div className="epigraphi-glass p-3 space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={detecting}
            onClick={onRunAutoDetect}
            className="gold-cta h-10 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {detecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>{t("lab", "autoDetectDamage")}</span>
          </button>

          <button
            type="button"
            onClick={onToggleDrawDamage}
            className={`h-10 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
              drawDamageActive
                ? "border-[#FFD36B] bg-[#FFD36B] text-[#0B0908]"
                : "border-[#D5A644]/35 bg-[#1B120D]/80 text-[#FFD36B] hover:border-[#FFD36B]"
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span>{t("lab", "drawManualDamage")}</span>
          </button>
        </div>

        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={onToggleLayer}
            className="flex items-center gap-1.5 text-xs text-[#F3DDAA] hover:text-[#FFD36B]"
          >
            {showLayer ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5 text-[#B5A58E]" />}
            <span>
              {showLayer
                ? lang === "ar"
                  ? "إخفاء طبقة الأضرار"
                  : "Hide Damage Overlay"
                : lang === "ar"
                ? "إظهار طبقة الأضرار"
                : "Show Damage Overlay"}
            </span>
          </button>

          {regions.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="text-[11px] text-rose-300 hover:text-rose-200 flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{lang === "ar" ? "مسح الكل" : "Clear"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Region List */}
      <div className="space-y-2">
        {regions.length === 0 ? (
          <div className="epigraphi-glass p-4 text-center text-xs text-[#B5A58E]">
            {lang === "ar"
              ? "اضغط على «تحليل بصري» لاكتشاف التآكل والشقوق مع التمييز عن الظلال الطبيعية."
              : "Run surface analysis to detect cracks/erosion while distinguishing cast shadows."}
          </div>
        ) : (
          regions.map((reg) => {
            const active = selectedId === reg.id;
            return (
              <div
                key={reg.id}
                onClick={() => onSelectId(active ? null : reg.id)}
                className={`epigraphi-glass p-3 space-y-2 cursor-pointer transition-all ${
                  active ? "border-[#FFD36B] bg-[#302014]/65" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={reg.category}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      onUpdateRegion(reg.id, { category: e.target.value as DamageCategory })
                    }
                    className="h-7 rounded-lg bg-[#0B0908] border border-[#D5A644]/30 px-2 text-xs text-[#FFF8E9]"
                  >
                    {DAMAGE_CATS.map((c) => (
                      <option key={c.value} value={c.value}>
                        {lang === "ar" ? c.ar : lang === "fr" ? c.fr : c.en}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="font-mono text-[#FFD36B]">{reg.confidence}%</span>
                    <span className="px-1.5 py-0.5 rounded bg-[#0B0908]/80 text-[10px] text-[#B5A58E]">
                      {reg.source === "manual" ? (lang === "ar" ? "يدوي" : "Manual") : lang === "ar" ? "آلي" : "Auto"}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteRegion(reg.id);
                      }}
                      className="p-1 text-rose-400 hover:text-rose-200"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={reg.note ?? ""}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => onUpdateRegion(reg.id, { note: e.target.value })}
                  placeholder={lang === "ar" ? "ملاحظة الباحث حول هذه المنطقة..." : "Researcher note..."}
                  className="w-full h-8 rounded-lg bg-[#0B0908]/75 border border-[#D5A644]/20 px-2.5 text-[11px] text-[#FFF8E9] placeholder:text-[#B5A58E]/60 focus:outline-none focus:border-[#FFD36B]"
                />
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

/* ─────────────────────────── 2. Line Segmentation Panel ─────────────────────────── */

interface LabLineSegmentationPanelProps {
  sourceImageUrl: string | null;
  segments: LineSegmentEntry[];
  tiltDeg: number;
  onTiltChange: (deg: number) => void;
  showLayer: boolean;
  onToggleLayer: () => void;
  segmenting: boolean;
  suitabilityWarning: string | null;
  onRunAutoSegment: () => void;
  drawLineActive: boolean;
  onToggleDrawLine: () => void;
  selectedId: string | null;
  onSelectId: (id: string | null) => void;
  onMoveSegment: (id: string, dir: -1 | 1) => void;
  onDeleteSegment: (id: string) => void;
  onResetSegments: () => void;
  onSendLineToOcr: (segment: LineSegmentEntry) => void;
  ocrRunningLineId: string | null;
}

export const LabLineSegmentationPanel = ({
  sourceImageUrl,
  segments,
  tiltDeg,
  onTiltChange,
  showLayer,
  onToggleLayer,
  segmenting,
  suitabilityWarning,
  onRunAutoSegment,
  drawLineActive,
  onToggleDrawLine,
  selectedId,
  onSelectId,
  onMoveSegment,
  onDeleteSegment,
  onResetSegments,
  onSendLineToOcr,
  ocrRunningLineId,
}: LabLineSegmentationPanelProps) => {
  const { lang, t } = useLanguage();
  const [linePreviews, setLinePreviews] = useState<Record<string, string>>({});
  const [zoomLinePreview, setZoomLinePreview] = useState<{ title: string; url: string } | null>(null);

  const selectedSegment = segments.find((s) => s.id === selectedId) ?? segments[0] ?? null;

  useEffect(() => {
    if (!sourceImageUrl || !selectedSegment) return;
    let cancelled = false;
    cropRegionToDataUrl(
      sourceImageUrl,
      selectedSegment.box,
      selectedSegment.angleDeg ?? tiltDeg,
      720,
    )
      .then((cropped) => {
        if (!cancelled) {
          setLinePreviews((prev) => ({ ...prev, [selectedSegment.id]: cropped }));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sourceImageUrl, selectedSegment, tiltDeg]);

  return (
    <div className="space-y-3">
      {/* Controls Card */}
      <div className="epigraphi-glass p-3 space-y-2.5">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#FFF8E9]">
              {lang === "ar" ? "تعويض ميلان السطر (Tilt)" : "Line Tilt Compensation"}
            </span>
            <span className="font-mono text-[#FFD36B] tabular-nums">{tiltDeg}°</span>
          </div>
          <input
            type="range"
            min={-15}
            max={15}
            step={1}
            value={tiltDeg}
            onChange={(e) => onTiltChange(Number(e.target.value))}
            className="w-full epigraphi-range cursor-pointer"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={segmenting}
            onClick={onRunAutoSegment}
            className="gold-cta h-10 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {segmenting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanLine className="w-3.5 h-3.5" />}
            <span>{t("lab", "autoSegmentLines")}</span>
          </button>

          <button
            type="button"
            onClick={onToggleDrawLine}
            className={`h-10 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
              drawLineActive
                ? "border-[#FFD36B] bg-[#FFD36B] text-[#0B0908]"
                : "border-[#D5A644]/35 bg-[#1B120D]/80 text-[#FFD36B] hover:border-[#FFD36B]"
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span>{t("lab", "drawManualLine")}</span>
          </button>
        </div>

        <div className="flex items-center justify-between pt-0.5 text-xs">
          <button
            type="button"
            onClick={onToggleLayer}
            className="flex items-center gap-1.5 text-[#F3DDAA] hover:text-[#FFD36B]"
          >
            {showLayer ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5 text-[#B5A58E]" />}
            <span>{showLayer ? (lang === "ar" ? "إخفاء الأسطر" : "Hide Lines") : lang === "ar" ? "إظهار الأسطر" : "Show Lines"}</span>
          </button>

          {segments.length > 0 && (
            <button
              type="button"
              onClick={onResetSegments}
              className="text-[11px] text-rose-300 hover:text-rose-200 flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{lang === "ar" ? "مسح الكل" : "Reset"}</span>
            </button>
          )}
        </div>
      </div>

      {suitabilityWarning && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-[11px] text-amber-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <p>{suitabilityWarning}</p>
        </div>
      )}

      {/* Isolated Preview for Selected Line */}
      {selectedSegment && linePreviews[selectedSegment.id] && (
        <div className="epigraphi-glass-gold p-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-mono font-bold text-[#FFD36B]">
              {lang === "ar" ? `معاينة السطر L${selectedSegment.order} معزولاً` : `Isolated Line L${selectedSegment.order}`}
            </span>
            <button
              type="button"
              onClick={() =>
                setZoomLinePreview({
                  title: `Line L${selectedSegment.order}`,
                  url: linePreviews[selectedSegment.id],
                })
              }
              className="p-1 rounded bg-[#0B0908]/80 text-[#F3DDAA] hover:text-[#FFD36B]"
              title="Zoom line crop"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-20 rounded-lg bg-[#0B0908] border border-[#D5A644]/25 overflow-hidden flex items-center justify-center p-1">
            <img
              src={linePreviews[selectedSegment.id]}
              alt={`Line ${selectedSegment.order}`}
              className="max-h-full max-w-full object-contain"
            />
          </div>
          <button
            type="button"
            disabled={ocrRunningLineId === selectedSegment.id}
            onClick={() => onSendLineToOcr(selectedSegment)}
            className="gold-cta w-full h-9 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {ocrRunningLineId === selectedSegment.id ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>{t("lab", "sendLineToOcr")}</span>
          </button>
        </div>
      )}

      {/* Ordered Segment List */}
      <div className="space-y-1.5">
        {segments.length === 0 ? (
          <div className="epigraphi-glass p-4 text-center text-xs text-[#B5A58E]">
            {lang === "ar"
              ? "استخدم «تقسيم الأسطر آلياً» أو ارسم مستطيلاً يدوياً حول كل سطر لإرساله مستقلاً للـ OCR."
              : "Auto-segment inscription rows or draw manual line boxes to isolate and OCR line-by-line."}
          </div>
        ) : (
          segments.map((seg, idx) => {
            const active = selectedSegment?.id === seg.id;
            return (
              <div
                key={seg.id}
                onClick={() => onSelectId(seg.id)}
                className={`epigraphi-glass p-2.5 cursor-pointer space-y-1.5 transition-colors ${
                  active ? "border-[#FFD36B] bg-[#302014]/65" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-bold text-[#FFD36B] px-1.5 py-0.5 rounded bg-[#0B0908] border border-[#D5A644]/35">
                      L{seg.order}
                    </span>
                    <span className="text-[11px] text-[#B5A58E] truncate">
                      {seg.source === "manual" ? (lang === "ar" ? "يدوي" : "Manual") : lang === "ar" ? "آلي" : "Auto"}
                      {seg.ocrConfidence != null ? ` · ${seg.ocrConfidence}%` : ""}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMoveSegment(seg.id, -1);
                      }}
                      className="p-1 text-[#B5A58E] hover:text-[#FFF8E9] disabled:opacity-30"
                      title="Move up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === segments.length - 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMoveSegment(seg.id, 1);
                      }}
                      className="p-1 text-[#B5A58E] hover:text-[#FFF8E9] disabled:opacity-30"
                      title="Move down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteSegment(seg.id);
                      }}
                      className="p-1 text-rose-400 hover:text-rose-200"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {seg.ocrText && (
                  <p className="font-mono text-[11px] text-[#FFF8E9] bg-[#0B0908]/80 rounded px-2 py-1 truncate" dir="ltr">
                    {seg.ocrText}
                  </p>
                )}
              </div>
            );
          })
        )}
      </div>

      {zoomLinePreview && (
        <div
          onClick={() => setZoomLinePreview(null)}
          className="fixed inset-0 z-50 bg-[#0B0908]/90 backdrop-blur-lg flex items-center justify-center p-4"
        >
          <div className="max-w-3xl w-full epigraphi-glass-gold p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between text-sm font-bold text-[#FFD36B]">
              <span>{zoomLinePreview.title}</span>
              <button type="button" onClick={() => setZoomLinePreview(null)} className="text-xs text-[#B5A58E]">
                {t("common", "cancel")}
              </button>
            </div>
            <img src={zoomLinePreview.url} alt={zoomLinePreview.title} className="w-full max-h-[65dvh] object-contain rounded-xl bg-black" />
          </div>
        </div>
      )}
    </div>
  );
};

/* ─────────────────────────── 3. Interactive OCR Map & Classification Panel ─────────────────────────── */

interface LabOcrMapPanelProps {
  ocrText: string;
  ocrTokens: OcrTokenEntry[];
  showLayer: boolean;
  onToggleLayer: () => void;
  selectedTokenId: string | null;
  onSelectToken: (tok: OcrTokenEntry | null) => void;
  manualReading: string;
  onManualReadingChange: (val: string) => void;
  researchNotes: string;
  onResearchNotesChange: (val: string) => void;
  onSaveEdits?: () => void;
  savingEdits?: boolean;
  canPersist?: boolean;
}

const TOKEN_BADGE_MAP: Record<OcrTokenClassification, string> = {
  confirmed: "border-emerald-500/45 bg-emerald-500/15 text-emerald-200",
  uncertain: "border-amber-500/45 bg-amber-500/15 text-amber-200",
  missing: "border-rose-500/45 bg-rose-500/15 text-rose-200",
  suggested: "border-violet-400/55 border-dashed bg-violet-500/15 text-violet-200",
};

export const LabOcrMapPanel = ({
  ocrText,
  ocrTokens,
  showLayer,
  onToggleLayer,
  selectedTokenId,
  onSelectToken,
  manualReading,
  onManualReadingChange,
  researchNotes,
  onResearchNotesChange,
  onSaveEdits,
  savingEdits = false,
  canPersist = false,
}: LabOcrMapPanelProps) => {
  const { lang, t } = useLanguage();
  const [filter, setFilter] = useState<"all" | OcrTokenClassification>("all");

  const hasSuggested = ocrTokens.some((tok) => tok.classification === "suggested");
  const filteredTokens = filter === "all" ? ocrTokens : ocrTokens.filter((tok) => tok.classification === filter);

  const classLabel = (c: OcrTokenClassification) => {
    if (c === "confirmed") return t("lab", "confirmedClass");
    if (c === "uncertain") return t("lab", "uncertainClass");
    if (c === "missing") return t("lab", "missingClass");
    return t("lab", "suggestedClass");
  };

  return (
    <div className="space-y-3">
      {/* Classification Legend + Overlay Toggle */}
      <div className="epigraphi-glass p-3 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-[#FFD36B]">
            {lang === "ar" ? "خريطة الحروف والكلمات (OCR)" : "Interactive Epigraphic OCR Map"}
          </span>
          <button
            type="button"
            onClick={onToggleLayer}
            className="flex items-center gap-1 text-[11px] text-[#F3DDAA] hover:text-[#FFD36B]"
          >
            {showLayer ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5 text-[#B5A58E]" />}
            <span>{showLayer ? (lang === "ar" ? "ظاهر" : "Shown") : lang === "ar" ? "مخفي" : "Hidden"}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1 text-[10px]">
          {(["all", "confirmed", "uncertain", "missing", "suggested"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-2 py-1 rounded-lg border font-semibold transition-colors ${
                filter === f
                  ? "border-[#FFD36B] bg-[#302014] text-[#FFD36B]"
                  : "border-[#D5A644]/20 bg-[#0B0908]/70 text-[#B5A58E]"
              }`}
            >
              {f === "all" ? (lang === "ar" ? "الكل" : "All") : classLabel(f)}
            </button>
          ))}
        </div>

        {hasSuggested && (
          <div className="rounded-lg border border-violet-400/40 bg-violet-950/35 p-2 text-[10px] text-violet-200 flex items-start gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-violet-300 shrink-0 mt-0.5" />
            <span>{t("lab", "suggestedWarning")}</span>
          </div>
        )}

        {filteredTokens.length === 0 ? (
          <p className="text-[11px] text-[#B5A58E]">
            {ocrText
              ? lang === "ar"
                ? "لا توجد رموز مصنّفة ضمن هذا الفلتر."
                : "No classified tokens match this filter."
              : lang === "ar"
              ? "شغّل التحليل بالذكاء الاصطناعي لإظهار خريطة الكلمات والمناطق القابلة للنقر."
              : "Run AI Vision OCR to inspect interactive tokens and confidence zones."}
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5" dir="ltr">
            {filteredTokens.map((tok) => {
              const active = selectedTokenId === tok.id;
              return (
                <button
                  key={tok.id}
                  type="button"
                  onClick={() => onSelectToken(active ? null : tok)}
                  className={`px-2 py-1 rounded-lg border font-mono text-xs transition-all flex items-center gap-1.5 ${
                    TOKEN_BADGE_MAP[tok.classification]
                  } ${active ? "ring-2 ring-[#FFF8E9] scale-[1.03]" : "hover:opacity-95"}`}
                  title={tok.note || `${classLabel(tok.classification)} · ${tok.confidence}%`}
                >
                  <span>{tok.text}</span>
                  <span className="text-[9px] opacity-80">{tok.confidence}%</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Original AI Verbatim Read-Only vs Researcher Editable Reading */}
      <div className="epigraphi-glass p-3 space-y-2.5">
        <div className="space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#B5A58E]">
            {lang === "ar" ? "قراءة OCR الأصلية (محفوظة للرجوع)" : "Original AI OCR Output (Preserved)"}
          </span>
          <div className="rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/20 p-2.5 font-mono text-xs text-[#F3DDAA] whitespace-pre-wrap min-h-[42px]" dir="ltr">
            {ocrText || "—"}
          </div>
        </div>

        <div className="space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#FFD36B]">
            {lang === "ar" ? "القراءة اليدوية للباحث (قابلة للتعديل مستقلة)" : "Researcher Manual Reading (Independent)"}
          </span>
          <textarea
            rows={3}
            dir="ltr"
            value={manualReading}
            onChange={(e) => onManualReadingChange(e.target.value)}
            placeholder={lang === "ar" ? "عدّل أو دوّن القراءة النقوشية المعتمدة..." : "Enter researcher transcription..."}
            className="w-full rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/35 p-2.5 font-mono text-xs text-[#FFF8E9] focus:outline-none focus:border-[#FFD36B]"
          />
        </div>

        <div className="space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#B5A58E]">
            {lang === "ar" ? "ملاحظات علمية" : "Research Notes"}
          </span>
          <textarea
            rows={2}
            value={researchNotes}
            onChange={(e) => onResearchNotesChange(e.target.value)}
            placeholder={lang === "ar" ? "ملاحظات التآكل، السياق، أو الإحالات..." : "Field & epigraphic notes..."}
            className="w-full rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 p-2.5 text-xs text-[#FFF8E9] focus:outline-none focus:border-[#FFD36B]"
          />
        </div>

        {canPersist && onSaveEdits && (
          <button
            type="button"
            disabled={savingEdits}
            onClick={onSaveEdits}
            className="gold-cta w-full h-9 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {savingEdits ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{t("common", "save")}</span>
          </button>
        )}
      </div>
    </div>
  );
};

/* ─────────────────────────── 4. History & Hash Deduplication Panel ─────────────────────────── */

interface LabHistoryPanelProps {
  currentHash: string | null;
  currentSettingsSig: string;
  currentEngineVersion: string;
  recentScans: ScanRecord[];
  matchedCachedScan: ScanRecord | null;
  onOpenCachedScan: (scan: ScanRecord) => void;
  onLoadScanIntoLab: (scan: ScanRecord) => void;
}

export const LabHistoryPanel = ({
  currentHash,
  currentSettingsSig,
  currentEngineVersion,
  recentScans,
  matchedCachedScan,
  onOpenCachedScan,
  onLoadScanIntoLab,
}: LabHistoryPanelProps) => {
  const { lang, t } = useLanguage();

  return (
    <div className="space-y-3">
      {/* Current Fingerprints */}
      <div className="epigraphi-glass p-3 space-y-1.5 text-[11px]">
        <div className="flex items-center gap-1.5 font-bold text-[#FFD36B]">
          <FileSearch className="w-3.5 h-3.5" />
          <span>{lang === "ar" ? "بصمة التحليل وإصدار المحرك" : "Specimen Fingerprint & Engine"}</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5 font-mono text-[10px]">
          <div className="rounded-lg bg-[#0B0908]/80 border border-[#D5A644]/20 p-2 truncate">
            <span className="text-[#B5A58E] block">SHA-256</span>
            <span className="text-[#F3DDAA]">{currentHash ?? "—"}</span>
          </div>
          <div className="rounded-lg bg-[#0B0908]/80 border border-[#D5A644]/20 p-2 truncate">
            <span className="text-[#B5A58E] block">Engine</span>
            <span className="text-[#F3DDAA]">{currentEngineVersion}</span>
          </div>
        </div>
        <div className="rounded-lg bg-[#0B0908]/80 border border-[#D5A644]/15 px-2 py-1 font-mono text-[9px] text-[#B5A58E] truncate">
          Settings sig: {currentSettingsSig}
        </div>
      </div>

      {/* Matched Cache Banner */}
      {matchedCachedScan && (
        <div className="epigraphi-glass-gold p-3 space-y-2 border-emerald-500/45">
          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
            <CheckCircle2 className="w-4 h-4" />
            <span>{t("lab", "duplicateHashTitle")}</span>
          </div>
          <p className="text-[11px] text-[#FFF8E9]">
            {matchedCachedScan.analysis?.fragmentId ?? matchedCachedScan.title ?? matchedCachedScan.id} ·{" "}
            {new Date(matchedCachedScan.created_at).toLocaleDateString()}
          </p>
          <button
            type="button"
            onClick={() => onOpenCachedScan(matchedCachedScan)}
            className="w-full h-9 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30"
          >
            {t("lab", "openCached")}
          </button>
        </div>
      )}

      {/* Structured History Cards */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#F3DDAA]">
          <History className="w-3.5 h-3.5 text-[#FFD36B]" />
          <span>{lang === "ar" ? "سجل التحليلات المخزّنة" : "Stored Lab Analyses"}</span>
        </div>

        {recentScans.length === 0 ? (
          <div className="epigraphi-glass p-4 text-center text-xs text-[#B5A58E]">
            {lang === "ar" ? "لا توجد تحليلات محفوظة بعد." : "No saved scans yet."}
          </div>
        ) : (
          recentScans.map((sc) => (
            <div key={sc.id} className="epigraphi-glass p-2.5 space-y-2">
              <div className="flex items-center gap-2.5">
                {sc.image_url && (
                  <img
                    src={sc.image_url}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-lg object-cover border border-[#D5A644]/25 shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-xs font-bold text-[#F3DDAA] truncate">
                    {sc.analysis?.fragmentId ?? sc.title ?? "SCAN"}
                  </p>
                  <p className="text-[10px] text-[#B5A58E] truncate">
                    {new Date(sc.created_at).toLocaleDateString()} ·{" "}
                    {sc.analysis?.engineVersion ?? "v1"} ·{" "}
                    {sc.confidence != null ? `${sc.confidence}%` : "—"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLoadScanIntoLab(sc)}
                  className="px-2.5 py-1 rounded-lg border border-[#D5A644]/40 bg-[#302014]/70 text-[10px] font-bold text-[#FFD36B] hover:border-[#FFD36B]"
                >
                  {lang === "ar" ? "فتح في المختبر" : "Load"}
                </button>
              </div>
              {(sc.manual_transcription || sc.analysis?.ocrOriginalText) && (
                <p className="font-mono text-[10px] text-[#FFF8E9] bg-[#0B0908]/75 rounded px-2 py-1 truncate" dir="ltr">
                  {sc.manual_transcription || sc.analysis?.ocrOriginalText}
                </p>
              )}
              {sc.notes && <p className="text-[10px] text-[#B5A58E] truncate">{sc.notes}</p>}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
