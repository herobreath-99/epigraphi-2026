import {
  Sparkles,
  Undo2,
  RotateCcw,
  BookmarkPlus,
  RotateCw,
  Crop,
  Check,
  PenTool,
  Download,
  Save,
} from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import { AI_PRESET_SETTINGS, DEFAULT_ENHANCEMENT_SETTINGS } from "@/lib/imageEnhancer";
import type { EnhancementSettings, ProcessedVersionMetadata } from "@/lib/firestoreStore";

interface LabEnhancementPanelProps {
  settings: EnhancementSettings;
  onUpdateSetting: (patch: Partial<EnhancementSettings>) => void;
  onApplyPreset: (preset: EnhancementSettings) => void;
  onUndo: () => void;
  canUndo: boolean;
  onResetAll: () => void;
  onSaveSnapshot: () => void;
  savedVersions: ProcessedVersionMetadata[];
  activeVersionId: string | null;
  onSelectVersion: (v: ProcessedVersionMetadata) => void;
  onStartFreehandCrop: () => void;
  drawCropActive: boolean;
  onDownloadOriginal?: () => void;
  onDownloadProcessed?: () => void;
  onSaveToScan?: () => void;
  savingToScan?: boolean;
}

const SLIDERS: Array<{
  key: keyof Pick<
    EnhancementSettings,
    "brightness" | "contrast" | "gamma" | "clahe" | "denoise" | "sharpen" | "edgeEnhance"
  > | "threshold";
  ar: string;
  fr: string;
  en: string;
  min: number;
  max: number;
  step: number;
  defaultVal: number;
}> = [
  { key: "brightness", ar: "السطوع", fr: "Luminosité", en: "Brightness", min: -100, max: 100, step: 2, defaultVal: 0 },
  { key: "contrast", ar: "التباين", fr: "Contraste", en: "Contrast", min: -100, max: 100, step: 2, defaultVal: 0 },
  { key: "gamma", ar: "تصحيح جاما (Gamma)", fr: "Gamma LUT", en: "Gamma LUT", min: 0.4, max: 2.4, step: 0.05, defaultVal: 1.0 },
  { key: "clahe", ar: "تباين تكيّفي CLAHE", fr: "CLAHE adaptatif", en: "CLAHE Adaptive", min: 0, max: 100, step: 5, defaultVal: 0 },
  { key: "sharpen", ar: "الحدة (Unsharp Mask)", fr: "Netteté", en: "Sharpen", min: 0, max: 100, step: 5, defaultVal: 0 },
  { key: "denoise", ar: "تقليل الضوضاء", fr: "Débruitage", en: "Denoise (Bilateral)", min: 0, max: 100, step: 5, defaultVal: 0 },
  { key: "edgeEnhance", ar: "تعزيز الحواف المحفورة", fr: "Bords gravés (Sobel)", en: "Edge Enhancement", min: 0, max: 100, step: 5, defaultVal: 0 },
  {
    key: "threshold",
    ar: "العتبة التكيفية (Thresholding)",
    fr: "Seuillage adaptatif",
    en: "Adaptive Thresholding",
    min: 0,
    max: 100,
    step: 5,
    defaultVal: 0,
  },
];

const LabEnhancementPanel = ({
  settings,
  onUpdateSetting,
  onApplyPreset,
  onUndo,
  canUndo,
  onResetAll,
  onSaveSnapshot,
  savedVersions,
  activeVersionId,
  onSelectVersion,
  onStartFreehandCrop,
  drawCropActive,
  onDownloadOriginal,
  onDownloadProcessed,
  onSaveToScan,
  savingToScan = false,
}: LabEnhancementPanelProps) => {
  const { lang, t } = useLanguage();

  const applyCropPreset = (preset: "full" | "center" | "top" | "bottom") => {
    if (preset === "full") onUpdateSetting({ crop: null });
    else if (preset === "center") onUpdateSetting({ crop: { x: 0.12, y: 0.12, w: 0.76, h: 0.76 } });
    else if (preset === "top") onUpdateSetting({ crop: { x: 0.05, y: 0.0, w: 0.9, h: 0.55 } });
    else onUpdateSetting({ crop: { x: 0.05, y: 0.45, w: 0.9, h: 0.55 } });
  };

  return (
    <div className="space-y-3">
      {/* Quick Action Bar */}
      <div className="epigraphi-glass p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onApplyPreset(AI_PRESET_SETTINGS)}
            className="epigraphi-btn-secondary flex items-center gap-1.5 px-3 py-1.5 text-xs"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#FFD36B]" />
            <span>{lang === "ar" ? "تحسين ذكي تلقائي" : lang === "fr" ? "Préréglage IA" : "Smart Preset"}</span>
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              className="p-2 rounded-lg border border-[#D5A644]/20 bg-[#0B0908]/70 text-[#B5A58E] hover:text-[#FFF8E9] disabled:opacity-35"
              title="Undo"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onResetAll}
              className="p-2 rounded-lg border border-[#D5A644]/20 bg-[#0B0908]/70 text-[#B5A58E] hover:text-[#FFF8E9]"
              title={lang === "ar" ? "إعادة ضبط الكل" : "Reset All"}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onSaveSnapshot}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D5A644]/40 bg-[#302014]/70 text-[11px] font-bold text-[#FFD36B] hover:border-[#FFD36B]"
              title={lang === "ar" ? "حفظ نسخة مستقلة" : "Save Processed Snapshot"}
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>{lang === "ar" ? "حفظ نسخة" : "Save Ver"}</span>
            </button>
          </div>
        </div>

        {/* Geometry & Mode Toggles */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onUpdateSetting({ rotation: (settings.rotation + 90) % 360 })}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/80 py-2 text-xs text-[#FFF8E9] hover:border-[#FFD36B]/55"
          >
            <RotateCw className="w-3.5 h-3.5 text-[#FFD36B]" />
            <span className="tabular-nums">
              {lang === "ar" ? `تدوير ${settings.rotation}°` : `Rotate ${settings.rotation}°`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onUpdateSetting({ grayscale: !settings.grayscale })}
            className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold transition-all ${
              settings.grayscale
                ? "bg-gradient-to-r from-[#F3DDAA] via-[#FFD36B] to-[#D5A644] text-[#0B0908] border-[#FFF8E9]/40 shadow"
                : "bg-[#0B0908]/80 text-[#FFF8E9] border-[#D5A644]/25 hover:border-[#FFD36B]/55"
            }`}
          >
            <span>{lang === "ar" ? "تدرج رمادي" : lang === "fr" ? "Niveaux de gris" : "Grayscale"}</span>
          </button>
        </div>

        {/* Crop Controls */}
        <div className="space-y-1.5 pt-0.5">
          <div className="flex items-center justify-between text-[11px] text-[#B5A58E]">
            <span className="flex items-center gap-1.5">
              <Crop className="w-3.5 h-3.5 text-[#FFD36B]" />
              {lang === "ar" ? "قص النقش" : "Crop Inscription"}
            </span>
            <button
              type="button"
              onClick={onStartFreehandCrop}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold border transition-colors ${
                drawCropActive
                  ? "border-[#FFD36B] bg-[#FFD36B] text-[#0B0908]"
                  : "border-[#D5A644]/35 bg-[#302014]/65 text-[#FFD36B] hover:border-[#FFD36B]"
              }`}
            >
              <PenTool className="w-3 h-3" />
              <span>{t("lab", "drawManualCrop")}</span>
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5 text-[11px]">
            {(
              [
                { id: "full", label: lang === "ar" ? "كامل" : "Full" },
                { id: "center", label: lang === "ar" ? "المركز" : "Center" },
                { id: "top", label: lang === "ar" ? "أعلى" : "Upper" },
                { id: "bottom", label: lang === "ar" ? "أسفل" : "Lower" },
              ] as const
            ).map((c) => {
              const isCropActive =
                (c.id === "full" && !settings.crop) ||
                (c.id === "center" && settings.crop?.x === 0.12 && settings.crop?.w === 0.76) ||
                (c.id === "top" && settings.crop?.y === 0.0 && settings.crop?.h === 0.55) ||
                (c.id === "bottom" && settings.crop?.y === 0.45 && settings.crop?.h === 0.55);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => applyCropPreset(c.id)}
                  className={`rounded-lg border py-1.5 font-semibold transition-all ${
                    isCropActive
                      ? "border-[#FFD36B] bg-[#302014] text-[#FFD36B]"
                      : "border-[#D5A644]/22 bg-[#0B0908]/80 text-[#F3DDAA] hover:border-[#D5A644]/55"
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Independent Saved Versions (select active version for OCR) */}
      {savedVersions.length > 0 && (
        <div className="epigraphi-glass p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-[#FFD36B]">
              {lang === "ar"
                ? `النسخ المعالَجة المحفوظة (${savedVersions.length})`
                : `Saved Processed Copies (${savedVersions.length})`}
            </span>
            <span className="text-[10px] text-[#B5A58E]">
              {lang === "ar" ? "اختر النسخة للتحليل" : "Select for AI OCR"}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {savedVersions.map((v) => {
              const active = v.id === activeVersionId;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onSelectVersion(v)}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-all ${
                    active
                      ? "border-[#FFD36B] bg-[#302014] text-[#FFD36B]"
                      : "border-[#D5A644]/25 bg-[#0B0908]/75 text-[#F3DDAA] hover:border-[#D5A644]/55"
                  }`}
                >
                  {active && <Check className="w-3 h-3 text-emerald-400" />}
                  <span>{v.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Sliders with Individual Reset Button */}
      <div className="epigraphi-glass p-3.5 space-y-3">
        {SLIDERS.map((ctrl) => {
          const val = Number(settings[ctrl.key] ?? DEFAULT_ENHANCEMENT_SETTINGS[ctrl.key] ?? ctrl.defaultVal);
          const modified = Math.abs(val - ctrl.defaultVal) > 0.001;
          const label = lang === "ar" ? ctrl.ar : lang === "fr" ? ctrl.fr : ctrl.en;
          return (
            <div key={ctrl.key} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[#FFF8E9]">{label}</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[#FFD36B] tabular-nums">{val}</span>
                  {modified && (
                    <button
                      type="button"
                      onClick={() => onUpdateSetting({ [ctrl.key]: ctrl.defaultVal })}
                      className="p-0.5 rounded text-[#B5A58E] hover:text-[#FFD36B]"
                      title={lang === "ar" ? "إرجاع للافتراضي" : "Reset tool"}
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
              <input
                type="range"
                min={ctrl.min}
                max={ctrl.max}
                step={ctrl.step}
                value={val}
                onChange={(e) => onUpdateSetting({ [ctrl.key]: Number(e.target.value) })}
                className="w-full epigraphi-range cursor-pointer"
              />
            </div>
          );
        })}
      </div>

      {/* Optional Download & Save Row */}
      {(onDownloadOriginal || onDownloadProcessed || onSaveToScan) && (
        <div className="grid grid-cols-3 gap-2">
          {onDownloadOriginal && (
            <button
              type="button"
              onClick={onDownloadOriginal}
              className="h-10 rounded-xl border border-[#D5A644]/25 bg-[#1B120D]/85 text-[11px] font-medium text-[#B5A58E] hover:text-[#FFF8E9] flex items-center justify-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{lang === "ar" ? "الأصل" : "Orig"}</span>
            </button>
          )}
          {onDownloadProcessed && (
            <button
              type="button"
              onClick={onDownloadProcessed}
              className="epigraphi-btn-secondary h-10 text-[11px] flex items-center justify-center gap-1"
            >
              <Download className="w-3.5 h-3.5 text-[#FFD36B]" />
              <span>{lang === "ar" ? "المحسّنة" : "Enhanced"}</span>
            </button>
          )}
          {onSaveToScan && (
            <button
              type="button"
              disabled={savingToScan}
              onClick={onSaveToScan}
              className="epigraphi-btn-secondary h-10 text-[11px] flex items-center justify-center gap-1 disabled:opacity-40"
            >
              <Save className="w-3.5 h-3.5 text-[#FFD36B]" />
              <span>{lang === "ar" ? "حفظ" : "Save"}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default LabEnhancementPanel;
