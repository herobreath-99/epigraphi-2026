import { useState, useRef, useEffect, useCallback, type ReactNode } from "react";
import {
  ZoomIn,
  ZoomOut,
  RotateCw,
  Maximize2,
  Minimize2,
  Move,
  RotateCcw,
  Upload,
  FileImage,
  X,
  Loader2,
  Eye,
  SplitSquareVertical,
  Layers,
  Smartphone,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import ComparisonSlider from "@/components/scanner/ComparisonSlider";
import { useLanguage } from "@/i18n/LanguageContext";
import type {
  DamageRegionAnnotation,
  LineSegmentEntry,
  NormalizedBox,
  OcrTokenEntry,
} from "@/lib/firestoreStore";

export type ViewportViewMode = "slider" | "processed" | "original";
export type ViewportDrawMode = "none" | "crop" | "damage" | "line";

interface LabViewportProps {
  originalUrl: string | null;
  processedUrl: string | null;
  mode?: "upload" | "camera";
  viewMode: ViewportViewMode;
  onViewModeChange: (m: ViewportViewMode) => void;
  zoom: number;
  onZoomChange: (z: number) => void;
  pan: { x: number; y: number };
  onPanChange: (p: { x: number; y: number }) => void;
  rotationDeg?: number;
  onRotateStep?: () => void;
  onResetView: () => void;
  onUploadFile?: (f: File) => void;
  onRequestFilePicker?: () => void;
  cameraContent?: ReactNode;
  drawMode?: ViewportDrawMode;
  onDrawModeChange?: (m: ViewportDrawMode) => void;
  onCropDrawn?: (box: NormalizedBox) => void;
  onDamageDrawn?: (box: NormalizedBox) => void;
  onLineDrawn?: (box: NormalizedBox) => void;
  damageRegions?: DamageRegionAnnotation[];
  showDamageLayer?: boolean;
  selectedDamageId?: string | null;
  onSelectDamage?: (id: string | null) => void;
  lineSegments?: LineSegmentEntry[];
  showLinesLayer?: boolean;
  selectedLineId?: string | null;
  onSelectLine?: (id: string | null) => void;
  ocrTokens?: OcrTokenEntry[];
  ocrLines?: Array<{ lineNumber: number; text: string; confidence: number; box?: NormalizedBox | null }>;
  showOcrLayer?: boolean;
  selectedTokenId?: string | null;
  onSelectToken?: (token: OcrTokenEntry | null) => void;
  detectedRoiBox?: NormalizedBox | null;
  showRoiLayer?: boolean;
  isBusy?: boolean;
  busyTitle?: string;
  busySubtitle?: string;
  processing?: boolean;
  landscapeSplit?: boolean;
  onToggleLandscapeSplit?: () => void;
}

function getContainedImageRect(
  containerW: number,
  containerH: number,
  naturalW: number,
  naturalH: number,
) {
  if (containerW <= 0 || containerH <= 0 || naturalW <= 0 || naturalH <= 0) {
    return { left: 0, top: 0, width: containerW, height: containerH };
  }
  const containerRatio = containerW / containerH;
  const imgRatio = naturalW / naturalH;
  if (imgRatio > containerRatio) {
    const width = containerW;
    const height = containerW / imgRatio;
    return { left: 0, top: (containerH - height) / 2, width, height };
  }
  const height = containerH;
  const width = containerH * imgRatio;
  return { left: (containerW - width) / 2, top: 0, width, height };
}

const DAMAGE_BOX_COLORS: Record<string, { border: string; bg: string; label: string }> = {
  fracture: { border: "border-rose-400", bg: "bg-rose-500/20", label: "bg-rose-600 text-white" },
  crack: { border: "border-orange-400", bg: "bg-orange-500/20", label: "bg-orange-600 text-white" },
  erosion: { border: "border-amber-400", bg: "bg-amber-500/18", label: "bg-amber-600 text-black" },
  blur: { border: "border-sky-400", bg: "bg-sky-500/15", label: "bg-sky-600 text-white" },
  shadow: { border: "border-slate-300/80 border-dashed", bg: "bg-slate-500/12", label: "bg-slate-700 text-slate-100" },
  illegible: { border: "border-purple-400", bg: "bg-purple-500/20", label: "bg-purple-600 text-white" },
};

const OCR_CLASS_STYLES: Record<string, string> = {
  confirmed: "border-emerald-400 bg-emerald-500/18 text-emerald-100",
  uncertain: "border-amber-400 bg-amber-500/20 text-amber-100",
  missing: "border-rose-400 bg-rose-500/22 text-rose-100",
  suggested: "border-violet-400 border-dashed bg-violet-500/20 text-violet-100",
};

const LabViewport = ({
  originalUrl,
  processedUrl,
  mode = "upload",
  viewMode,
  onViewModeChange,
  zoom,
  onZoomChange,
  pan,
  onPanChange,
  rotationDeg = 0,
  onRotateStep,
  onResetView,
  onUploadFile,
  onRequestFilePicker,
  cameraContent,
  drawMode = "none",
  onDrawModeChange,
  onCropDrawn,
  onDamageDrawn,
  onLineDrawn,
  damageRegions = [],
  showDamageLayer = false,
  selectedDamageId,
  onSelectDamage,
  lineSegments = [],
  showLinesLayer = false,
  selectedLineId,
  onSelectLine,
  ocrTokens = [],
  ocrLines = [],
  showOcrLayer = false,
  selectedTokenId,
  onSelectToken,
  detectedRoiBox = null,
  showRoiLayer = false,
  isBusy = false,
  busyTitle,
  busySubtitle,
  processing = false,
  landscapeSplit = false,
  onToggleLandscapeSplit,
}: LabViewportProps) => {
  const { lang, t } = useLanguage();
  const stageRef = useRef<HTMLDivElement>(null);

  const [dragOver, setDragOver] = useState(false);
  const [panMode, setPanMode] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [naturalSize, setNaturalSize] = useState({ w: 0, h: 0 });
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });

  // Interactive freehand drawing state (normalized 0..1 inside contained image rect)
  const [drawDraft, setDrawDraft] = useState<{ startX: number; startY: number; curX: number; curY: number } | null>(
    null,
  );
  const panOriginRef = useRef<{ clientX: number; clientY: number; origX: number; origY: number } | null>(null);

  const activeImgSrc = viewMode === "original" ? originalUrl : processedUrl ?? originalUrl;

  useEffect(() => {
    if (!activeImgSrc) {
      setNaturalSize({ w: 0, h: 0 });
      return;
    }
    const img = new Image();
    img.onload = () => setNaturalSize({ w: img.width, h: img.height });
    img.src = activeImgSrc;
  }, [activeImgSrc]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const updateSize = () => {
      setStageSize({ w: el.clientWidth, h: el.clientHeight });
    };
    updateSize();
    const obs = new ResizeObserver(updateSize);
    obs.observe(el);
    return () => obs.disconnect();
  }, [landscapeSplit, fullscreen, originalUrl]);

  const imgRect = getContainedImageRect(stageSize.w, stageSize.h, naturalSize.w, naturalSize.h);

  const clientToNormalizedBoxCoords = useCallback(
    (clientX: number, clientY: number) => {
      const el = stageRef.current;
      if (!el || imgRect.width <= 0 || imgRect.height <= 0) return { x: 0.5, y: 0.5 };
      const rect = el.getBoundingClientRect();
      // Account for transform translate(pan.x, pan.y) scale(zoom) around center
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      const untransformedX = (localX - cx - pan.x) / zoom + cx;
      const untransformedY = (localY - cy - pan.y) / zoom + cy;
      const nx = Math.max(0, Math.min(1, (untransformedX - imgRect.left) / imgRect.width));
      const ny = Math.max(0, Math.min(1, (untransformedY - imgRect.top) / imgRect.height));
      return { x: nx, y: ny };
    },
    [imgRect.left, imgRect.top, imgRect.width, imgRect.height, pan.x, pan.y, zoom],
  );

  const renderAnnotationOverlays = () => {
    if (!originalUrl || imgRect.width <= 0 || imgRect.height <= 0) return null;

    const draftBox = drawDraft
      ? {
          x: Math.min(drawDraft.startX, drawDraft.curX),
          y: Math.min(drawDraft.startY, drawDraft.curY),
          w: Math.abs(drawDraft.curX - drawDraft.startX),
          h: Math.abs(drawDraft.curY - drawDraft.startY),
        }
      : null;

    const tokenBoxesPresent = ocrTokens.some((tok) => tok.box && tok.box.w > 0 && tok.box.h > 0);

    return (
      <div
        className="absolute pointer-events-none"
        style={{
          left: `${imgRect.left}px`,
          top: `${imgRect.top}px`,
          width: `${imgRect.width}px`,
          height: `${imgRect.height}px`,
        }}
      >
        {/* OpenCV / AI Detected Inscription ROI Frame */}
        {showRoiLayer && detectedRoiBox && detectedRoiBox.w > 0.04 && detectedRoiBox.h > 0.04 && (
          <div
            style={{
              left: `${detectedRoiBox.x * 100}%`,
              top: `${detectedRoiBox.y * 100}%`,
              width: `${detectedRoiBox.w * 100}%`,
              height: `${detectedRoiBox.h * 100}%`,
            }}
            className="absolute border-2 border-dashed border-cyan-300/85 bg-cyan-400/10 rounded-md z-10 pointer-events-none"
          >
            <span className="absolute -top-4 start-0 px-1.5 rounded bg-[#0B0908]/90 border border-cyan-400/50 text-[9px] font-mono text-cyan-200">
              {lang === "ar" ? "منطقة النقش المرصودة (ROI)" : "Detected ROI"}
            </span>
          </div>
        )}

        {/* Damage regions overlay */}
        {showDamageLayer &&
          damageRegions.map((reg) => {
            const style = DAMAGE_BOX_COLORS[reg.category] ?? DAMAGE_BOX_COLORS.erosion;
            const isSelected = selectedDamageId === reg.id;
            return (
              <button
                key={reg.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectDamage?.(isSelected ? null : reg.id);
                }}
                style={{
                  left: `${reg.box.x * 100}%`,
                  top: `${reg.box.y * 100}%`,
                  width: `${reg.box.w * 100}%`,
                  height: `${reg.box.h * 100}%`,
                }}
                className={`pointer-events-auto absolute border-2 rounded-sm transition-all ${style.border} ${
                  style.bg
                } ${isSelected ? "ring-2 ring-[#FFD36B] z-20" : "z-10 hover:ring-1 hover:ring-white/70"}`}
                title={`${reg.category} (${reg.confidence}%)`}
              >
                <span
                  className={`absolute -top-4 start-0 px-1 py-0 text-[9px] font-mono rounded-t leading-tight ${style.label}`}
                >
                  {reg.category} {reg.confidence}%
                </span>
              </button>
            );
          })}

        {/* Line segments overlay */}
        {showLinesLayer &&
          lineSegments.map((seg) => {
            const isSelected = selectedLineId === seg.id;
            return (
              <button
                key={seg.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectLine?.(isSelected ? null : seg.id);
                }}
                style={{
                  left: `${seg.box.x * 100}%`,
                  top: `${seg.box.y * 100}%`,
                  width: `${seg.box.w * 100}%`,
                  height: `${seg.box.h * 100}%`,
                  transform: seg.angleDeg ? `rotate(${seg.angleDeg}deg)` : undefined,
                }}
                className={`pointer-events-auto absolute border-2 rounded-sm transition-all ${
                  isSelected
                    ? "border-[#FFD36B] bg-[#FFD36B]/22 ring-2 ring-[#FFD36B]/70 z-25"
                    : "border-[#D5A644]/85 border-dashed bg-[#D5A644]/10 hover:bg-[#FFD36B]/18 z-15"
                }`}
                title={`Line ${seg.order}`}
              >
                <span className="absolute -top-4 start-0 px-1.5 rounded-t bg-[#1B120D] border border-[#D5A644]/70 text-[9px] font-mono font-bold text-[#FFD36B]">
                  L{seg.order}
                </span>
              </button>
            );
          })}

        {/* OCR Token / Line interactive map */}
        {showOcrLayer &&
          (tokenBoxesPresent
            ? ocrTokens
                .filter((tok) => tok.box && tok.box.w > 0 && tok.box.h > 0)
                .map((tok) => {
                  const isSel = selectedTokenId === tok.id;
                  const cls = OCR_CLASS_STYLES[tok.classification] ?? OCR_CLASS_STYLES.uncertain;
                  return (
                    <button
                      key={tok.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectToken?.(isSel ? null : tok);
                      }}
                      style={{
                        left: `${tok.box!.x * 100}%`,
                        top: `${tok.box!.y * 100}%`,
                        width: `${tok.box!.w * 100}%`,
                        height: `${tok.box!.h * 100}%`,
                      }}
                      className={`pointer-events-auto absolute border rounded-sm transition-all ${cls} ${
                        isSel ? "ring-2 ring-[#FFF8E9] scale-[1.03] z-30 shadow-lg" : "z-20 opacity-85 hover:opacity-100"
                      }`}
                      title={`${tok.text} (${tok.classification} · ${tok.confidence}%)`}
                    >
                      {isSel && (
                        <span className="absolute -top-5 start-0 whitespace-nowrap px-1.5 py-0.5 rounded bg-[#0B0908]/95 border border-[#FFD36B]/70 text-[10px] font-mono text-[#FFF8E9]">
                          {tok.text} · {tok.confidence}%
                        </span>
                      )}
                    </button>
                  );
                })
            : ocrLines
                .filter((ln) => ln.box && ln.box.w > 0 && ln.box.h > 0)
                .map((ln) => (
                  <div
                    key={ln.lineNumber}
                    style={{
                      left: `${ln.box!.x * 100}%`,
                      top: `${ln.box!.y * 100}%`,
                      width: `${ln.box!.w * 100}%`,
                      height: `${ln.box!.h * 100}%`,
                    }}
                    className="absolute border border-emerald-400/80 bg-emerald-500/12 rounded-sm z-20"
                  >
                    <span className="absolute -top-4 start-0 px-1 bg-[#0B0908]/90 text-[9px] font-mono text-emerald-300">
                      L{ln.lineNumber}: {ln.text.slice(0, 22)}
                    </span>
                  </div>
                )))}

        {/* Active freehand drawing rectangle */}
        {draftBox && draftBox.w > 0.005 && draftBox.h > 0.005 && (
          <div
            style={{
              left: `${draftBox.x * 100}%`,
              top: `${draftBox.y * 100}%`,
              width: `${draftBox.w * 100}%`,
              height: `${draftBox.h * 100}%`,
            }}
            className="absolute border-2 border-[#FFD36B] bg-[#FFD36B]/20 z-40"
          />
        )}
      </div>
    );
  };

  const renderStageBody = (heightClass: string) => (
    <div
      ref={stageRef}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f && onUploadFile) onUploadFile(f);
      }}
      onPointerDown={(e) => {
        if (!originalUrl) return;
        if (drawMode !== "none") {
          const pt = clientToNormalizedBoxCoords(e.clientX, e.clientY);
          setDrawDraft({ startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y });
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
          return;
        }
        if (panMode || (viewMode !== "slider" && zoom > 1)) {
          panOriginRef.current = { clientX: e.clientX, clientY: e.clientY, origX: pan.x, origY: pan.y };
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        }
      }}
      onPointerMove={(e) => {
        if (drawMode !== "none" && drawDraft) {
          const pt = clientToNormalizedBoxCoords(e.clientX, e.clientY);
          setDrawDraft((prev) => (prev ? { ...prev, curX: pt.x, curY: pt.y } : null));
          return;
        }
        if (panOriginRef.current) {
          onPanChange({
            x: panOriginRef.current.origX + (e.clientX - panOriginRef.current.clientX),
            y: panOriginRef.current.origY + (e.clientY - panOriginRef.current.clientY),
          });
        }
      }}
      onPointerUp={(e) => {
        if (drawMode !== "none" && drawDraft) {
          const box: NormalizedBox = {
            x: Number(Math.min(drawDraft.startX, drawDraft.curX).toFixed(4)),
            y: Number(Math.min(drawDraft.startY, drawDraft.curY).toFixed(4)),
            w: Number(Math.abs(drawDraft.curX - drawDraft.startX).toFixed(4)),
            h: Number(Math.abs(drawDraft.curY - drawDraft.startY).toFixed(4)),
          };
          setDrawDraft(null);
          if (box.w >= 0.03 && box.h >= 0.02) {
            if (drawMode === "crop") onCropDrawn?.(box);
            else if (drawMode === "damage") onDamageDrawn?.(box);
            else if (drawMode === "line") onLineDrawn?.(box);
          }
          onDrawModeChange?.("none");
        }
        panOriginRef.current = null;
        try {
          (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
        } catch {
          // ignore
        }
      }}
      className={`relative rounded-2xl sm:rounded-3xl overflow-hidden border transition-colors ${heightClass} flex items-center justify-center bg-[#0B0908] shadow-[0_20px_50px_-10px_rgba(0,0,0,0.85)] ${
        dragOver
          ? "border-[#FFD36B] bg-[#302014]/50"
          : drawMode !== "none"
          ? "border-[#FFD36B] cursor-crosshair touch-none"
          : panMode
          ? "border-[#D5A644]/60 cursor-grab active:cursor-grabbing touch-none"
          : "border-[#D5A644]/28"
      }`}
    >
      {!originalUrl && mode === "upload" && (
        <div className="relative z-10 p-6 sm:p-8 text-center space-y-4 max-w-md">
          <div className="w-16 h-16 rounded-2xl border border-[#D5A644]/40 bg-gradient-to-br from-[#302014] to-[#1B120D] flex items-center justify-center mx-auto text-[#FFD36B]">
            <FileImage className="w-8 h-8" />
          </div>
          <div className="space-y-1.5">
            <p className="text-sm sm:text-base font-bold text-[#FFF8E9]">{t("scanner", "selectImage")}</p>
            <p className="text-[11px] sm:text-xs text-[#B5A58E] leading-relaxed">
              {lang === "ar"
                ? "JPG / PNG / WebP • حتى 12 ميغابايت • تُحفظ الصورة الأصلية كما هي دون مساس"
                : "JPG, PNG, WebP up to 12MB • Original stone image preserved untouched"}
            </p>
          </div>
          {onRequestFilePicker && (
            <button
              type="button"
              onClick={onRequestFilePicker}
              className="gold-cta px-6 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2"
            >
              <Upload className="w-4 h-4" />
              <span>{t("scanner", "selectImageBtn")}</span>
            </button>
          )}
        </div>
      )}

      {!originalUrl && mode === "camera" && cameraContent}

      {originalUrl && (
        <>
          {processing && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-40 rounded-lg border border-[#D5A644]/45 bg-[#1B120D]/92 px-3 py-1 text-[11px] font-medium text-[#F3DDAA] flex items-center gap-1.5 backdrop-blur-md shadow-lg">
              <Loader2 className="w-3 h-3 animate-spin text-[#FFD36B]" />
              <span>{lang === "ar" ? "معالجة بصرية..." : "Processing..."}</span>
            </div>
          )}

          {drawMode !== "none" && (
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 rounded-xl border border-[#FFD36B] bg-[#1B120D]/95 px-3 py-1.5 text-[11px] font-bold text-[#FFD36B] shadow-xl">
              <span>
                {drawMode === "crop"
                  ? lang === "ar"
                    ? "اسحب على الصورة لتحديد منطقة القص"
                    : "Drag over image to crop"
                  : drawMode === "damage"
                  ? lang === "ar"
                    ? "اسحب لتحديد منطقة الضرر"
                    : "Drag to mark damage box"
                  : lang === "ar"
                  ? "اسحب لتحديد سطر النقش"
                  : "Drag to draw line box"}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDrawModeChange?.("none");
                }}
                className="rounded bg-[#302014] px-2 py-0.5 text-[10px] text-[#FFF8E9]"
              >
                {t("common", "cancel")}
              </button>
            </div>
          )}

          {viewMode === "slider" && drawMode === "none" ? (
            <ComparisonSlider
              originalUrl={originalUrl}
              enhancedUrl={processedUrl ?? originalUrl}
              zoom={zoom}
              pan={pan}
              panMode={panMode}
              onPanChange={onPanChange}
              disableSliderDrag={drawMode !== "none"}
              renderOverlay={renderAnnotationOverlays}
            />
          ) : (
            <div className="relative w-full h-full overflow-hidden flex items-center justify-center">
              <div
                className="relative w-full h-full flex items-center justify-center transition-transform duration-75"
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: "center center",
                }}
              >
                <img
                  src={activeImgSrc ?? originalUrl}
                  alt="Epigraphic specimen"
                  draggable={false}
                  className="w-full h-full object-contain pointer-events-none select-none"
                />
                {renderAnnotationOverlays()}
              </div>
              <span className="absolute top-3 start-3 z-20 pointer-events-none rounded-lg border border-[#D5A644]/35 bg-[#0B0908]/85 px-2.5 py-0.5 text-[10px] font-semibold text-[#F3DDAA] backdrop-blur-md">
                {viewMode === "original"
                  ? lang === "ar"
                    ? "الأصلية (دون تعديل)"
                    : "Original (Untouched)"
                  : lang === "ar"
                  ? "النسخة المعالَجة"
                  : "Processed Copy"}
              </span>
            </div>
          )}
        </>
      )}

      {isBusy && (
        <div className="absolute inset-0 z-50 bg-[#0B0908]/86 backdrop-blur-md flex flex-col items-center justify-center gap-3 p-6 text-center overflow-hidden">
          <div className="scanning-line" aria-hidden="true" />
          <Loader2 className="w-9 h-9 animate-spin text-[#FFD36B]" />
          <p className="text-sm font-bold text-[#F3DDAA]">{busyTitle}</p>
          {busySubtitle && <p className="text-xs text-[#B5A58E] max-w-sm">{busySubtitle}</p>}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-2.5">
      {originalUrl && (
        <div className="epigraphi-glass px-2.5 py-2 flex flex-wrap items-center justify-between gap-2">
          {/* View Mode Selector */}
          <div className="flex items-center gap-1 rounded-xl bg-[#0B0908]/75 p-0.5 border border-[#D5A644]/20">
            {(
              [
                { id: "slider", icon: SplitSquareVertical, label: lang === "ar" ? "مقارنة" : "Split" },
                { id: "processed", icon: Layers, label: lang === "ar" ? "المحسّنة" : "Enhanced" },
                { id: "original", icon: Eye, label: lang === "ar" ? "الأصل" : "Orig" },
              ] as const
            ).map((v) => {
              const Icon = v.icon;
              const active = viewMode === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onViewModeChange(v.id)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                    active
                      ? "bg-gradient-to-r from-[#F3DDAA] via-[#FFD36B] to-[#D5A644] text-[#0B0908] shadow"
                      : "text-[#B5A58E] hover:text-[#FFF8E9]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{v.label}</span>
                </button>
              );
            })}
          </div>

          {/* Optical & Geometry Controls */}
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => onZoomChange(Math.max(0.5, Number((zoom - 0.25).toFixed(2))))}
              className="p-1.5 rounded-lg border border-[#D5A644]/20 bg-[#0B0908]/70 text-[#B5A58E] hover:text-[#FFD36B]"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-[11px] text-[#F3DDAA] w-10 text-center tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => onZoomChange(Math.min(4, Number((zoom + 0.25).toFixed(2))))}
              className="p-1.5 rounded-lg border border-[#D5A644]/20 bg-[#0B0908]/70 text-[#B5A58E] hover:text-[#FFD36B]"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setPanMode((p) => !p)}
              className={`flex items-center gap-1 px-2 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                panMode
                  ? "border-[#FFD36B] bg-[#302014] text-[#FFD36B]"
                  : "border-[#D5A644]/20 bg-[#0B0908]/70 text-[#B5A58E] hover:text-[#FFF8E9]"
              }`}
              title={t("lab", "panMode")}
            >
              <Move className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t("lab", "panMode")}</span>
            </button>

            {onRotateStep && (
              <button
                type="button"
                onClick={onRotateStep}
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[#D5A644]/20 bg-[#0B0908]/70 text-[11px] font-mono text-[#F3DDAA] hover:border-[#FFD36B]/55"
                title="Rotate 90°"
              >
                <RotateCw className="w-3.5 h-3.5 text-[#FFD36B]" />
                <span>{rotationDeg}°</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setPanMode(false);
                onResetView();
              }}
              className="p-1.5 rounded-lg border border-[#D5A644]/20 bg-[#0B0908]/70 text-[#B5A58E] hover:text-[#FFF8E9]"
              title={t("lab", "resetView")}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>

            {onToggleLandscapeSplit && (
              <button
                type="button"
                onClick={onToggleLandscapeSplit}
                className={`p-1.5 rounded-lg border transition-colors ${
                  landscapeSplit
                    ? "border-[#FFD36B] bg-[#302014] text-[#FFD36B]"
                    : "border-[#D5A644]/20 bg-[#0B0908]/70 text-[#B5A58E] hover:text-[#FFD36B]"
                }`}
                title={lang === "ar" ? "تدوير مساحة العمل (أفقي/عمودي)" : "Toggle workspace split orientation"}
              >
                <Smartphone className={`w-3.5 h-3.5 transition-transform ${landscapeSplit ? "rotate-90" : ""}`} />
              </button>
            )}

            <button
              type="button"
              onClick={() => setFullscreen(true)}
              className="p-1.5 rounded-lg border border-[#D5A644]/20 bg-[#0B0908]/70 text-[#B5A58E] hover:text-[#FFD36B]"
              title="Fullscreen"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Fluid Responsive Height (Portrait + Landscape safe via dvh) */}
      {renderStageBody(
        landscapeSplit
          ? "h-[calc(100dvh-13rem)] min-h-[260px]"
          : "h-[44dvh] min-h-[270px] max-h-[500px] landscape:h-[calc(100dvh-12rem)] lg:h-[520px] lg:max-h-none",
      )}

      {/* Fullscreen Lightbox */}
      <AnimatePresence>
        {fullscreen && originalUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-[#0B0908]/96 backdrop-blur-xl flex flex-col"
          >
            <div className="flex items-center justify-between px-4 h-14 border-b border-[#D5A644]/25 bg-[#1B120D]/80">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-[#F3DDAA]">{t("nav", "lab")}</span>
                <span className="font-mono text-xs text-[#B5A58E]">{Math.round(zoom * 100)}%</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onZoomChange(Math.max(0.5, Number((zoom - 0.25).toFixed(2))))}
                  className="p-2 rounded-lg text-[#F3DDAA] hover:bg-[#302014]"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onZoomChange(Math.min(4, Number((zoom + 0.25).toFixed(2))))}
                  className="p-2 rounded-lg text-[#F3DDAA] hover:bg-[#302014]"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreen(false)}
                  className="p-2 rounded-lg text-[#FFF8E9] hover:bg-[#302014]"
                >
                  <Minimize2 className="w-4 h-4 hidden" />
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 p-3 sm:p-5 min-h-0">
              {renderStageBody("w-full h-full")}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default LabViewport;
