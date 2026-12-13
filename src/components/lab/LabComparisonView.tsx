import { useEffect, useState } from "react";
import { Loader2, Columns2, CheckCircle2, RefreshCw } from "lucide-react";
import ComparisonSlider from "@/components/scanner/ComparisonSlider";
import { useLanguage } from "@/i18n/LanguageContext";
import { generateComparisonVariants, type ComparisonVariants } from "@/lib/imageEnhancer";
import type { EnhancementSettings, ProcessedVersionMetadata } from "@/lib/firestoreStore";

interface LabComparisonViewProps {
  originalUrl: string | null;
  processedUrl: string | null;
  settings: EnhancementSettings;
  savedVersions: ProcessedVersionMetadata[];
  versionDataUrls: Record<string, string>;
  onApplyPreset: (preset: Partial<EnhancementSettings>) => void;
}

const LabComparisonView = ({
  originalUrl,
  processedUrl,
  settings,
  savedVersions,
  versionDataUrls,
  onApplyPreset,
}: LabComparisonViewProps) => {
  const { lang } = useLanguage();
  const [variants, setVariants] = useState<ComparisonVariants | null>(null);
  const [loading, setLoading] = useState(false);
  const [sliderLeftKey, setSliderLeftKey] = useState<keyof ComparisonVariants>("original");
  const [sliderRightKey, setSliderRightKey] = useState<keyof ComparisonVariants>("enhanced");
  const [compareA, setCompareA] = useState<string>("");
  const [compareB, setCompareB] = useState<string>("");

  const computeVariants = async () => {
    if (!originalUrl) return;
    setLoading(true);
    try {
      const v = await generateComparisonVariants(originalUrl, settings, 760);
      setVariants(v);
    } catch (err) {
      console.error("Failed to build comparison variants:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    computeVariants();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [originalUrl, processedUrl]);

  useEffect(() => {
    if (savedVersions.length > 0 && !compareA) setCompareA(savedVersions[0].id);
    if (savedVersions.length > 1 && !compareB) setCompareB(savedVersions[1].id);
  }, [savedVersions, compareA, compareB]);

  if (!originalUrl) return null;

  const variantMeta: Array<{
    key: keyof ComparisonVariants;
    labelAr: string;
    labelFr: string;
    labelEn: string;
    preset?: Partial<EnhancementSettings>;
  }> = [
    { key: "original", labelAr: "الأصلية", labelFr: "Originale", labelEn: "Original" },
    { key: "enhanced", labelAr: "المحسّنة الحالية", labelFr: "Améliorée", labelEn: "Enhanced" },
    {
      key: "grayscale",
      labelAr: "تدرج رمادي",
      labelFr: "Niveaux de gris",
      labelEn: "Grayscale",
      preset: { grayscale: true },
    },
    {
      key: "highContrast",
      labelAr: "تباين عالٍ",
      labelFr: "Haut contraste",
      labelEn: "High Contrast",
      preset: { contrast: 48, clahe: 80, gamma: 1.15 },
    },
    {
      key: "edgeDetection",
      labelAr: "كشف الحواف (Sobel)",
      labelFr: "Détection de bords",
      labelEn: "Edge Detection",
      preset: { grayscale: true, edgeEnhance: 90, sharpen: 60 },
    },
  ];

  const vA = savedVersions.find((v) => v.id === compareA) ?? savedVersions[0];
  const vB = savedVersions.find((v) => v.id === compareB) ?? savedVersions[1] ?? savedVersions[0];

  return (
    <div className="space-y-3">
      <div className="epigraphi-glass p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold text-[#FFD36B]">
            {lang === "ar" ? "شريط المقارنة التفاعلي (سحب مباشر)" : "Interactive Before / After Slider"}
          </p>
          <button
            type="button"
            disabled={loading}
            onClick={computeVariants}
            className="flex items-center gap-1 rounded-lg border border-[#D5A644]/30 px-2 py-1 text-[10px] text-[#F3DDAA] hover:border-[#FFD36B]"
          >
            {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
            <span>{lang === "ar" ? "تحديث" : "Refresh"}</span>
          </button>
        </div>

        {variants && (
          <>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <select
                value={sliderLeftKey}
                onChange={(e) => setSliderLeftKey(e.target.value as keyof ComparisonVariants)}
                className="h-8 rounded-lg bg-[#0B0908] border border-[#D5A644]/30 px-2 text-[#FFF8E9]"
              >
                {variantMeta.map((m) => (
                  <option key={m.key} value={m.key}>
                    {lang === "ar" ? `يسار: ${m.labelAr}` : `Left: ${m.labelEn}`}
                  </option>
                ))}
              </select>
              <select
                value={sliderRightKey}
                onChange={(e) => setSliderRightKey(e.target.value as keyof ComparisonVariants)}
                className="h-8 rounded-lg bg-[#0B0908] border border-[#D5A644]/30 px-2 text-[#FFF8E9]"
              >
                {variantMeta.map((m) => (
                  <option key={m.key} value={m.key}>
                    {lang === "ar" ? `يمين: ${m.labelAr}` : `Right: ${m.labelEn}`}
                  </option>
                ))}
              </select>
            </div>

            <div className="h-44 sm:h-52 rounded-xl overflow-hidden border border-[#D5A644]/25">
              <ComparisonSlider
                originalUrl={variants[sliderLeftKey]}
                enhancedUrl={variants[sliderRightKey]}
              />
            </div>
          </>
        )}
      </div>

      {/* 5 Separate Real Processed Variant Cards */}
      <div className="epigraphi-glass p-3 space-y-2.5">
        <p className="text-xs font-bold text-[#F3DDAA]">
          {lang === "ar"
            ? "نسخ المعالجة الخمس (بيانات حقيقية من الصورة)"
            : "5 Processed Variants (Real Canvas Renderings)"}
        </p>

        {loading && !variants ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-[#B5A58E]">
            <Loader2 className="w-4 h-4 animate-spin text-[#FFD36B]" />
            <span>{lang === "ar" ? "جاري توليد النسخ..." : "Generating variants..."}</span>
          </div>
        ) : variants ? (
          <div className="grid grid-cols-2 gap-2">
            {variantMeta.map((item) => {
              const title = lang === "ar" ? item.labelAr : lang === "fr" ? item.labelFr : item.labelEn;
              return (
                <div
                  key={item.key}
                  className="rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/80 overflow-hidden flex flex-col"
                >
                  <div className="h-24 bg-black flex items-center justify-center overflow-hidden">
                    <img
                      src={variants[item.key]}
                      alt={title}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="px-2 py-1.5 flex items-center justify-between gap-1">
                    <span className="text-[10px] font-semibold text-[#FFF8E9] truncate">{title}</span>
                    {item.preset && (
                      <button
                        type="button"
                        onClick={() => onApplyPreset(item.preset!)}
                        className="text-[10px] font-bold text-[#FFD36B] hover:underline shrink-0"
                      >
                        {lang === "ar" ? "تطبيق" : "Apply"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Compare Saved Version Snapshots */}
      {savedVersions.length >= 2 && (
        <div className="epigraphi-glass p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#FFD36B]">
            <Columns2 className="w-3.5 h-3.5" />
            <span>{lang === "ar" ? "مقارنة النسخ المحفوظة" : "Compare Saved Copies"}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <select
              value={vA?.id ?? ""}
              onChange={(e) => setCompareA(e.target.value)}
              className="h-8 rounded-lg bg-[#0B0908] border border-[#D5A644]/30 px-2 text-[#FFF8E9]"
            >
              {savedVersions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
            <select
              value={vB?.id ?? ""}
              onChange={(e) => setCompareB(e.target.value)}
              className="h-8 rounded-lg bg-[#0B0908] border border-[#D5A644]/30 px-2 text-[#FFF8E9]"
            >
              {savedVersions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          {vA && vB && versionDataUrls[vA.id] && versionDataUrls[vB.id] && (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-[#D5A644]/20 bg-[#0B0908] p-1.5 space-y-1">
                <span className="text-[10px] text-[#F3DDAA] flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-[#FFD36B]" /> {vA.label}
                </span>
                <img src={versionDataUrls[vA.id]} alt={vA.label} className="h-24 w-full object-contain" />
              </div>
              <div className="rounded-lg border border-[#D5A644]/20 bg-[#0B0908] p-1.5 space-y-1">
                <span className="text-[10px] text-[#F3DDAA] flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-[#FFD36B]" /> {vB.label}
                </span>
                <img src={versionDataUrls[vB.id]} alt={vB.label} className="h-24 w-full object-contain" />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default LabComparisonView;
