import { useRef, useState } from "react";
import {
  AlertTriangle,
  Columns2,
  Eye,
  EyeOff,
  Layers,
  Link2,
  Link2Off,
  RotateCw,
  Sliders,
  SplitSquareHorizontal,
  ZoomIn,
  ZoomOut,
  RefreshCw,
} from "lucide-react";
import type {
  ComparisonPanelViewport,
  ComparisonSpecimenItem,
  ComparisonVisualSettings,
} from "@/lib/firestoreStore";

export const DEFAULT_PANEL_VIEWPORT: ComparisonPanelViewport = {
  zoom: 1,
  panX: 0,
  panY: 0,
  rotation: 0,
  brightness: 100,
  contrast: 100,
  useEnhanced: false,
  visible: true,
};

interface Props {
  lang: "ar" | "fr" | "en";
  specimens: ComparisonSpecimenItem[];
  visualSettings: ComparisonVisualSettings;
  onChangeSettings: (next: ComparisonVisualSettings) => void;
}

export default function VisualComparisonStage({
  lang,
  specimens,
  visualSettings,
  onChangeSettings,
}: Props) {
  const isAr = lang === "ar";
  const isFr = lang === "fr";
  const [draggingSlot, setDraggingSlot] = useState<string | null>(null);
  const dragOrigin = useRef<{ x: number; y: number; startPanX: number; startPanY: number } | null>(null);

  const getPanel = (slotId: string): ComparisonPanelViewport => ({
    ...DEFAULT_PANEL_VIEWPORT,
    ...(visualSettings.panels[slotId] ?? {}),
  });

  const updatePanel = (slotId: string, patch: Partial<ComparisonPanelViewport>) => {
    const nextPanels = { ...visualSettings.panels };
    const isSyncable = visualSettings.syncZoomPan && ("zoom" in patch || "panX" in patch || "panY" in patch);

    if (isSyncable) {
      const base = getPanel(slotId);
      const dZoom = typeof patch.zoom === "number" ? patch.zoom : base.zoom;
      const dPanX = typeof patch.panX === "number" ? patch.panX : base.panX;
      const dPanY = typeof patch.panY === "number" ? patch.panY : base.panY;
      for (const s of specimens) {
        const cur = getPanel(s.slotId);
        nextPanels[s.slotId] = {
          ...cur,
          zoom: dZoom,
          panX: dPanX,
          panY: dPanY,
        };
      }
      // Also preserve non-sync fields on target if passed
      nextPanels[slotId] = { ...nextPanels[slotId], ...patch };
    } else {
      nextPanels[slotId] = { ...getPanel(slotId), ...patch };
    }

    onChangeSettings({
      ...visualSettings,
      panels: nextPanels,
    });
  };

  const resetAllPanels = () => {
    const resetPanels: Record<string, ComparisonPanelViewport> = {};
    for (const s of specimens) {
      resetPanels[s.slotId] = { ...DEFAULT_PANEL_VIEWPORT };
    }
    onChangeSettings({
      ...visualSettings,
      overlayOpacity: 50,
      splitPosition: 50,
      panels: resetPanels,
    });
  };

  const imageSpecimens = specimens.filter((s) => Boolean(s.imageUrl || s.enhancedImageUrl));
  const visibleImageSpecimens = imageSpecimens.filter((s) => getPanel(s.slotId).visible);

  const handlePointerDown = (slotId: string, e: React.PointerEvent<HTMLDivElement>) => {
    const panel = getPanel(slotId);
    setDraggingSlot(slotId);
    dragOrigin.current = {
      x: e.clientX,
      y: e.clientY,
      startPanX: panel.panX,
      startPanY: panel.panY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingSlot || !dragOrigin.current) return;
    const dx = e.clientX - dragOrigin.current.x;
    const dy = e.clientY - dragOrigin.current.y;
    updatePanel(draggingSlot, {
      panX: Math.round(dragOrigin.current.startPanX + dx),
      panY: Math.round(dragOrigin.current.startPanY + dy),
    });
  };

  const handlePointerUp = () => {
    setDraggingSlot(null);
    dragOrigin.current = null;
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="rounded-2xl bg-[#140F0C]/90 border border-[#D5A644]/25 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeSettings({ ...visualSettings, viewMode: "side_by_side" })}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
              visualSettings.viewMode === "side_by_side"
                ? "bg-[#D5A644] text-[#0B0908]"
                : "bg-[#1B120D] text-[#E6DAC3] border border-[#D5A644]/20"
            }`}
          >
            <Columns2 className="w-3.5 h-3.5" />
            {isAr ? "جنباً إلى جنب" : isFr ? "Côte à côte" : "Side-by-Side"}
          </button>

          <button
            type="button"
            onClick={() => onChangeSettings({ ...visualSettings, viewMode: "split" })}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
              visualSettings.viewMode === "split"
                ? "bg-[#D5A644] text-[#0B0908]"
                : "bg-[#1B120D] text-[#E6DAC3] border border-[#D5A644]/20"
            }`}
          >
            <SplitSquareHorizontal className="w-3.5 h-3.5" />
            {isAr ? "شاشة منقسمة" : isFr ? "Écran scindé" : "Split Screen"}
          </button>

          <button
            type="button"
            onClick={() => onChangeSettings({ ...visualSettings, viewMode: "overlay" })}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
              visualSettings.viewMode === "overlay"
                ? "bg-[#D5A644] text-[#0B0908]"
                : "bg-[#1B120D] text-[#E6DAC3] border border-[#D5A644]/20"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            {isAr ? "تراكب بصري (Overlay)" : isFr ? "Superposition" : "Visual Overlay"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onChangeSettings({ ...visualSettings, syncZoomPan: !visualSettings.syncZoomPan })
            }
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap border ${
              visualSettings.syncZoomPan
                ? "bg-[#FFD36B]/15 text-[#FFD36B] border-[#FFD36B]/50"
                : "bg-[#1B120D] text-[#C7B89D] border-[#D5A644]/20"
            }`}
          >
            {visualSettings.syncZoomPan ? <Link2 className="w-3.5 h-3.5" /> : <Link2Off className="w-3.5 h-3.5" />}
            {isAr ? "مزامنة التكبير والتحريك" : isFr ? "Synchroniser zoom/pan" : "Sync Zoom & Pan"}
          </button>

          <button
            type="button"
            onClick={resetAllPanels}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[#1B120D] text-[#E6DAC3] border border-[#D5A644]/20 hover:border-[#D5A644]/50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {isAr ? "إعادة ضبط" : "Reset"}
          </button>
        </div>
      </div>

      {/* Explicit Overlay / Visual Aid Scientific Disclaimer */}
      <div className="rounded-2xl bg-amber-500/10 border border-amber-400/30 px-4 py-2.5 flex items-start gap-2.5 text-xs text-amber-200">
        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p>
          {isAr
            ? "تنبيه منهجي: التراكب البصري وتعديل التباين والتكبير هي أدوات مساعدة للفحص البصري فقط، ولا يُعدّ التطابق الظاهري بأي حال إثباتاً علمياً لتطابق النقوش أو مصدرها."
            : isFr
              ? "Avertissement scientifique : La superposition visuelle, le zoom et les réglages de contraste sont uniquement des aides visuelles et ne prouvent jamais l'identité de deux inscriptions."
              : "Scientific Notice: Visual overlay, zoom, and contrast adjustments are visual inspection aids only and never constitute proof that two inscriptions are identical."}
        </p>
      </div>

      {/* Show/Hide Toggles per specimen */}
      <div className="flex flex-wrap items-center gap-2">
        {specimens.map((sp) => {
          const panel = getPanel(sp.slotId);
          return (
            <button
              key={sp.slotId}
              type="button"
              onClick={() => updatePanel(sp.slotId, { visible: !panel.visible })}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs border transition-colors ${
                panel.visible
                  ? "bg-[#1B120D] border-[#D5A644]/40 text-[#FFF8E9]"
                  : "bg-[#0B0908]/60 border-white/10 text-[#8E7D64]"
              }`}
            >
              {panel.visible ? <Eye className="w-3.5 h-3.5 text-[#FFD36B]" /> : <EyeOff className="w-3.5 h-3.5" />}
              <span className="truncate max-w-[160px]">{sp.title}</span>
            </button>
          );
        })}
      </div>

      {visibleImageSpecimens.length === 0 ? (
        <div className="rounded-3xl bg-[#140F0C]/80 border border-[#D5A644]/20 p-8 text-center text-xs text-[#A39278]">
          {isAr
            ? "لا توجد صور مفعّلة للعرض البصري حالياً (ملاحظة: بعض سجلات EDCS نصية دون صورة، ويمكن تفعيل الصور من الأزرار أعلاه)."
            : "No visible specimen images currently selected. (Note: text-only EDCS records have no stone photograph.)"}
        </div>
      ) : visualSettings.viewMode === "overlay" && visibleImageSpecimens.length >= 2 ? (
        /* Visual Overlay Mode */
        <div className="rounded-3xl bg-[#0B0908] border border-[#D5A644]/30 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[#FFD36B]">
              {visibleImageSpecimens[0].title} ↔ {visibleImageSpecimens[1].title}
            </span>
            <label className="flex items-center gap-2 text-xs text-[#E6DAC3]">
              <span>{isAr ? "شفافية الطبقة العليا:" : "Overlay Opacity:"}</span>
              <input
                type="range"
                min={0}
                max={100}
                value={visualSettings.overlayOpacity}
                onChange={(e) =>
                  onChangeSettings({ ...visualSettings, overlayOpacity: Number(e.target.value) })
                }
                aria-label="Overlay opacity percentage"
                className="accent-[#FFD36B]"
              />
              <span className="font-mono tabular-nums text-[#FFD36B] w-9 text-end">
                {visualSettings.overlayOpacity}%
              </span>
            </label>
          </div>

          <div
            className="relative w-full h-[360px] sm:h-[440px] rounded-2xl overflow-hidden bg-black/80 border border-[#D5A644]/20 cursor-grab active:cursor-grabbing select-none"
            onPointerDown={(e) => handlePointerDown(visibleImageSpecimens[0].slotId, e)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
          >
            {[0, 1].map((idx) => {
              const sp = visibleImageSpecimens[idx];
              const p = getPanel(sp.slotId);
              const src = (p.useEnhanced && sp.enhancedImageUrl) ? sp.enhancedImageUrl : (sp.imageUrl || sp.enhancedImageUrl || "");
              return (
                <img
                  key={sp.slotId}
                  src={src}
                  alt={sp.title}
                  draggable={false}
                  style={{
                    opacity: idx === 1 ? visualSettings.overlayOpacity / 100 : 1,
                    transform: `translate(${p.panX}px, ${p.panY}px) scale(${p.zoom}) rotate(${p.rotation}deg)`,
                    filter: `brightness(${p.brightness}%) contrast(${p.contrast}%)`,
                  }}
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none transition-transform duration-75"
                  referrerPolicy="no-referrer"
                />
              );
            })}
          </div>
        </div>
      ) : visualSettings.viewMode === "split" && visibleImageSpecimens.length >= 2 ? (
        /* Split-Screen Divider Mode */
        <div className="rounded-3xl bg-[#0B0908] border border-[#D5A644]/30 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold text-[#FFD36B]">
              {visibleImageSpecimens[0].title} | {visibleImageSpecimens[1].title}
            </span>
            <label className="flex items-center gap-2 text-xs text-[#E6DAC3]">
              <span>{isAr ? "موضع الفاصل:" : "Split Position:"}</span>
              <input
                type="range"
                min={10}
                max={90}
                value={visualSettings.splitPosition}
                onChange={(e) =>
                  onChangeSettings({ ...visualSettings, splitPosition: Number(e.target.value) })
                }
                aria-label="Split view divider position"
                className="accent-[#FFD36B]"
              />
              <span className="font-mono tabular-nums text-[#FFD36B] w-9 text-end">
                {visualSettings.splitPosition}%
              </span>
            </label>
          </div>

          <div
            className="relative w-full h-[360px] sm:h-[440px] rounded-2xl overflow-hidden bg-black/80 border border-[#D5A644]/20 select-none"
            onPointerDown={(e) => handlePointerDown(visibleImageSpecimens[0].slotId, e)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
          >
            {(() => {
              const a = visibleImageSpecimens[0];
              const b = visibleImageSpecimens[1];
              const pA = getPanel(a.slotId);
              const pB = getPanel(b.slotId);
              const srcA = (pA.useEnhanced && a.enhancedImageUrl) ? a.enhancedImageUrl : (a.imageUrl || a.enhancedImageUrl || "");
              const srcB = (pB.useEnhanced && b.enhancedImageUrl) ? b.enhancedImageUrl : (b.imageUrl || b.enhancedImageUrl || "");
              return (
                <>
                  <img
                    src={srcB}
                    alt={b.title}
                    draggable={false}
                    style={{
                      transform: `translate(${pB.panX}px, ${pB.panY}px) scale(${pB.zoom}) rotate(${pB.rotation}deg)`,
                      filter: `brightness(${pB.brightness}%) contrast(${pB.contrast}%)`,
                    }}
                    className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                    referrerPolicy="no-referrer"
                  />
                  <div
                    className="absolute inset-0 overflow-hidden pointer-events-none"
                    style={{ clipPath: `inset(0 ${100 - visualSettings.splitPosition}% 0 0)` }}
                  >
                    <img
                      src={srcA}
                      alt={a.title}
                      draggable={false}
                      style={{
                        transform: `translate(${pA.panX}px, ${pA.panY}px) scale(${pA.zoom}) rotate(${pA.rotation}deg)`,
                        filter: `brightness(${pA.brightness}%) contrast(${pA.contrast}%)`,
                      }}
                      className="w-full h-full object-contain"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-[#FFD36B] shadow-[0_0_8px_#FFD36B] pointer-events-none"
                    style={{ left: `${visualSettings.splitPosition}%` }}
                  />
                </>
              );
            })()}
          </div>
        </div>
      ) : (
        /* Side-by-Side Multi-Panel Mode (2, 3, or more images) */
        <div
          className={`grid gap-4 ${
            visibleImageSpecimens.length === 1
              ? "grid-cols-1"
              : visibleImageSpecimens.length === 2
                ? "grid-cols-1 lg:grid-cols-2"
                : "grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
          }`}
        >
          {visibleImageSpecimens.map((sp) => {
            const p = getPanel(sp.slotId);
            const hasEnhanced = Boolean(sp.enhancedImageUrl);
            const src = (p.useEnhanced && sp.enhancedImageUrl) ? sp.enhancedImageUrl : (sp.imageUrl || sp.enhancedImageUrl || "");

            return (
              <div
                key={sp.slotId}
                className="rounded-3xl bg-[#140F0C]/90 border border-[#D5A644]/25 overflow-hidden flex flex-col"
              >
                <div className="px-4 py-2.5 border-b border-[#D5A644]/15 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#FFD36B] truncate">{sp.title}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    {hasEnhanced && (
                      <button
                        type="button"
                        onClick={() => updatePanel(sp.slotId, { useEnhanced: !p.useEnhanced })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                          p.useEnhanced
                            ? "bg-[#D5A644] text-[#0B0908]"
                            : "bg-[#1B120D] text-[#E6DAC3] border border-[#D5A644]/25"
                        }`}
                      >
                        {p.useEnhanced ? (isAr ? "المحسّنة" : "Enhanced") : (isAr ? "الأصلية" : "Original")}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => updatePanel(sp.slotId, { rotation: (p.rotation + 90) % 360 })}
                      aria-label={`Rotate ${sp.title}`}
                      className="p-1.5 rounded-lg bg-[#1B120D] text-[#D5A644] hover:text-[#FFD36B]"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Image Viewport */}
                <div
                  className="relative h-72 sm:h-80 bg-black/85 overflow-hidden cursor-grab active:cursor-grabbing select-none"
                  onPointerDown={(e) => handlePointerDown(sp.slotId, e)}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerLeave={handlePointerUp}
                >
                  <img
                    src={src}
                    alt={sp.title}
                    draggable={false}
                    style={{
                      transform: `translate(${p.panX}px, ${p.panY}px) scale(${p.zoom}) rotate(${p.rotation}deg)`,
                      filter: `brightness(${p.brightness}%) contrast(${p.contrast}%)`,
                    }}
                    className="w-full h-full object-contain pointer-events-none transition-transform duration-75"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute bottom-2 end-2 px-2 py-0.5 rounded bg-black/75 text-[10px] font-mono tabular-nums text-[#FFD36B]">
                    {Math.round(p.zoom * 100)}% · {p.rotation}°
                  </div>
                </div>

                {/* Per-panel Zoom, Brightness & Contrast Controls */}
                <div className="p-3 bg-[#0B0908]/80 border-t border-[#D5A644]/15 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updatePanel(sp.slotId, { zoom: Math.max(0.5, Number((p.zoom - 0.25).toFixed(2))) })}
                        aria-label={`Zoom out ${sp.title}`}
                        className="p-1.5 rounded-lg bg-[#1B120D] text-[#E6DAC3] hover:text-[#FFD36B]"
                      >
                        <ZoomOut className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-[11px] font-mono tabular-nums text-[#FFD36B] w-11 text-center">
                        {Math.round(p.zoom * 100)}%
                      </span>
                      <button
                        type="button"
                        onClick={() => updatePanel(sp.slotId, { zoom: Math.min(4, Number((p.zoom + 0.25).toFixed(2))) })}
                        aria-label={`Zoom in ${sp.title}`}
                        className="p-1.5 rounded-lg bg-[#1B120D] text-[#E6DAC3] hover:text-[#FFD36B]"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <span className="text-[11px] text-[#A39278] inline-flex items-center gap-1">
                      <Sliders className="w-3 h-3" />
                      {p.useEnhanced ? (isAr ? "نسخة المختبر" : "Lab Copy") : (isAr ? "أصلية" : "Original")}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px] text-[#C7B89D]">
                    <label className="flex items-center gap-1.5">
                      <span className="shrink-0">{isAr ? "سطوع" : "Bright"}</span>
                      <input
                        type="range"
                        min={50}
                        max={180}
                        value={p.brightness}
                        onChange={(e) => updatePanel(sp.slotId, { brightness: Number(e.target.value) })}
                        className="w-full accent-[#D5A644]"
                      />
                    </label>
                    <label className="flex items-center gap-1.5">
                      <span className="shrink-0">{isAr ? "تباين" : "Contrast"}</span>
                      <input
                        type="range"
                        min={50}
                        max={220}
                        value={p.contrast}
                        onChange={(e) => updatePanel(sp.slotId, { contrast: Number(e.target.value) })}
                        className="w-full accent-[#D5A644]"
                      />
                    </label>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
