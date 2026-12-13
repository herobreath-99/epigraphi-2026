import { useState, useRef, useCallback, type ReactNode } from "react";
import { useLanguage } from "@/i18n/LanguageContext";

interface ComparisonSliderProps {
  originalUrl: string;
  enhancedUrl: string;
  zoom?: number;
  pan?: { x: number; y: number };
  panMode?: boolean;
  onPanChange?: (pan: { x: number; y: number }) => void;
  disableSliderDrag?: boolean;
  renderOverlay?: () => ReactNode;
}

const ComparisonSlider = ({
  originalUrl,
  enhancedUrl,
  zoom = 1,
  pan = { x: 0, y: 0 },
  panMode = false,
  onPanChange,
  disableSliderDrag = false,
  renderOverlay,
}: ComparisonSliderProps) => {
  const { lang } = useLanguage();
  const [sliderPos, setSliderPos] = useState(50);
  const containerRef = useRef<HTMLDivElement>(null);
  const isDragging = useRef(false);
  const panDragStart = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);

  const handleSliderMove = useCallback((clientX: number) => {
    if (!containerRef.current || !isDragging.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const x = clientX - rect.left;
    const pct = Math.max(4, Math.min(96, (x / rect.width) * 100));
    setSliderPos(pct);
  }, []);

  const transformStyle = {
    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
    transformOrigin: "center center",
  };

  return (
    <div
      ref={containerRef}
      dir="ltr"
      className={`relative w-full h-full select-none touch-none overflow-hidden bg-[#0B0908] ${
        panMode ? "cursor-grab active:cursor-grabbing" : disableSliderDrag ? "cursor-crosshair" : "cursor-ew-resize"
      }`}
      onPointerDown={(e) => {
        if (panMode && onPanChange) {
          panDragStart.current = { x: e.clientX, y: e.clientY, origX: pan.x, origY: pan.y };
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
          return;
        }
        if (disableSliderDrag) return;
        isDragging.current = true;
        handleSliderMove(e.clientX);
      }}
      onPointerUp={(e) => {
        isDragging.current = false;
        panDragStart.current = null;
        try {
          (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
        } catch {
          // ignore
        }
      }}
      onPointerCancel={() => {
        isDragging.current = false;
        panDragStart.current = null;
      }}
      onPointerMove={(e) => {
        if (panMode && panDragStart.current && onPanChange) {
          onPanChange({
            x: panDragStart.current.origX + (e.clientX - panDragStart.current.x),
            y: panDragStart.current.origY + (e.clientY - panDragStart.current.y),
          });
          return;
        }
        if (!disableSliderDrag) {
          handleSliderMove(e.clientX);
        }
      }}
    >
      {/* Enhanced full layer */}
      <img
        src={enhancedUrl}
        alt="Enhanced inscription"
        draggable={false}
        style={transformStyle}
        className="absolute inset-0 w-full h-full object-contain pointer-events-none transition-transform duration-75"
      />

      {/* Original clipped layer (strictly left side matching clipPath) */}
      <div
        className="absolute inset-0 overflow-hidden pointer-events-none"
        style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
      >
        <img
          src={originalUrl}
          alt="Original inscription"
          draggable={false}
          style={transformStyle}
          className="absolute inset-0 w-full h-full object-contain transition-transform duration-75"
        />
      </div>

      {/* Aligned annotation overlay layer */}
      {renderOverlay && (
        <div className="absolute inset-0 pointer-events-none" style={transformStyle}>
          {renderOverlay()}
        </div>
      )}

      {/* Divider handle */}
      <div
        className="absolute top-0 bottom-0 w-[2px] z-20 pointer-events-none"
        style={{ left: `${sliderPos}%`, transform: "translateX(-50%)" }}
      >
        <div className="w-full h-full bg-gradient-to-b from-[#FFD36B]/50 via-[#FFD36B] to-[#D5A644]/50 shadow-[0_0_12px_rgba(255,211,107,0.55)]" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-gradient-to-br from-[#302014] to-[#0B0908] border-2 border-[#FFD36B] flex items-center justify-center shadow-[0_0_20px_rgba(255,211,107,0.45)]">
          <span className="text-[11px] font-bold text-[#FFF8E9] font-mono">&lt;&gt;</span>
        </div>
      </div>

      {/* Explicit left/right labels (immune to dir="rtl" inversion because clipPath is strictly Left/Right) */}
      <div className="absolute top-3 left-3 z-20 pointer-events-none rounded-xl border border-white/15 bg-[#0B0908]/82 px-2.5 py-1 text-[10px] sm:text-[11px] font-medium text-[#B5A58E] backdrop-blur-xl shadow-md">
        {lang === "ar" ? "الأصلية" : lang === "fr" ? "Originale" : "Original"}
      </div>
      <div className="absolute top-3 right-3 z-20 pointer-events-none rounded-xl border border-[#D5A644]/50 bg-[#1B120D]/88 px-2.5 py-1 text-[10px] sm:text-[11px] font-semibold text-[#FFD36B] backdrop-blur-xl shadow-[0_6px_18px_rgba(0,0,0,0.45)]">
        {lang === "ar" ? "المحسّنة" : lang === "fr" ? "Améliorée" : "Enhanced"}
      </div>
    </div>
  );
};

export default ComparisonSlider;
