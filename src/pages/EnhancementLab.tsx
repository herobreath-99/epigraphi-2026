import { useState, useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Upload,
  Sparkles,
  SlidersHorizontal,
  Columns2,
  ShieldAlert,
  ScanLine,
  Wrench,
  ChevronDown,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import AppShell from "@/components/layout/AppShell";
import { SectionFadeIn } from "@/components/layout/PageTransition";
import { useRegisterAssistantContext } from "@/contexts/AssistantContext";
import { useLanguage } from "@/i18n/LanguageContext";
import { useAuth } from "@/hooks/useAuth";
import {
  DEFAULT_ENHANCEMENT_SETTINGS,
  processImageWithSettings,
} from "@/lib/imageEnhancer";
import {
  detectSurfaceDamage,
  detectInscriptionLines,
} from "@/lib/epigraphicVisionEngine";
import {
  listUserScans,
  updateScanResearch,
  type EnhancementSettings,
  type ScanRecord,
  type DamageRegionAnnotation,
  type LineSegmentEntry,
  type ProcessedVersionMetadata,
  type NormalizedBox,
} from "@/lib/firestoreStore";
import { toast } from "sonner";
import LabViewport, { type ViewportDrawMode, type ViewportViewMode } from "@/components/lab/LabViewport";
import LabEnhancementPanel from "@/components/lab/LabEnhancementPanel";
import LabComparisonView from "@/components/lab/LabComparisonView";
import { LabDamagePanel, LabLineSegmentationPanel } from "@/components/lab/LabToolsPanels";

type EnhanceTab = "enhance" | "compare" | "damage" | "lines";

const PRESET_STORAGE_KEY = "epigraphi-enhancer-preset-v1";

const EnhancementLab = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { lang, t } = useLanguage();

  const navState =
    (location.state as {
      originalUrl?: string;
      enhancedUrl?: string;
      scanId?: string;
      activeSettings?: EnhancementSettings;
      damageRegions?: DamageRegionAnnotation[];
      lineSegments?: LineSegmentEntry[];
    } | null) ?? null;

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [originalUrl, setOriginalUrl] = useState<string | null>(navState?.originalUrl ?? null);
  const [processedUrl, setProcessedUrl] = useState<string | null>(
    navState?.enhancedUrl ?? navState?.originalUrl ?? null,
  );
  const [linkedScanId, setLinkedScanId] = useState<string | null>(navState?.scanId ?? null);
  const [recentScans, setRecentScans] = useState<ScanRecord[]>([]);

  const [settings, setSettings] = useState<EnhancementSettings>(
    navState?.activeSettings ?? DEFAULT_ENHANCEMENT_SETTINGS,
  );
  const [historyStack, setHistoryStack] = useState<EnhancementSettings[]>([]);
  const [processing, setProcessing] = useState(false);

  // Preserved viewport geometry across portrait <-> landscape switches
  const [viewMode, setViewMode] = useState<ViewportViewMode>("slider");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [drawMode, setDrawMode] = useState<ViewportDrawMode>("none");
  const [landscapeSplit, setLandscapeSplit] = useState(false);

  const [activeTab, setActiveTab] = useState<EnhanceTab>("enhance");
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);

  // Versions
  const [versions, setVersions] = useState<ProcessedVersionMetadata[]>([]);
  const [versionDataUrls, setVersionDataUrls] = useState<Record<string, string>>({});
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);
  const [savingScan, setSavingScan] = useState(false);

  // Damage & Lines CV state
  const [damageRegions, setDamageRegions] = useState<DamageRegionAnnotation[]>(navState?.damageRegions ?? []);
  const [showDamageLayer, setShowDamageLayer] = useState(Boolean(navState?.damageRegions?.length));
  const [selectedDamageId, setSelectedDamageId] = useState<string | null>(null);
  const [detectingDamage, setDetectingDamage] = useState(false);

  const [lineSegments, setLineSegments] = useState<LineSegmentEntry[]>(navState?.lineSegments ?? []);
  const [showLinesLayer, setShowLinesLayer] = useState(Boolean(navState?.lineSegments?.length));
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [lineTiltDeg, setLineTiltDeg] = useState(0);
  const [segmentingLines, setSegmentingLines] = useState(false);
  const [lineSuitabilityWarning, setLineSuitabilityWarning] = useState<string | null>(null);

  useRegisterAssistantContext({
    contextType: "lab",
    refId: linkedScanId,
    title: "Enhancement Lab",
    extra: {
      activeTab,
      clahe: settings.clahe,
      threshold: settings.threshold ?? 0,
      damageCount: damageRegions.length,
      lineCount: lineSegments.length,
    },
  });

  useEffect(() => {
    if (!user) return;
    listUserScans(user.id, 8).then(setRecentScans).catch(console.error);
  }, [user]);

  useEffect(() => {
    if (!originalUrl) return;
    let cancelled = false;
    setProcessing(true);
    const timer = setTimeout(async () => {
      try {
        const res = await processImageWithSettings(originalUrl, settings, 1400);
        if (!cancelled) setProcessedUrl(res.processedDataUrl);
      } catch (err) {
        console.error("Image processing failed:", err);
      } finally {
        if (!cancelled) setProcessing(false);
      }
    }, 90);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [originalUrl, settings]);

  const updateSetting = (patch: Partial<EnhancementSettings>) => {
    setHistoryStack((prev) => [...prev.slice(-14), settings]);
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleUndo = () => {
    if (historyStack.length === 0) return;
    const last = historyStack[historyStack.length - 1];
    setHistoryStack((prev) => prev.slice(0, -1));
    setSettings(last);
  };

  const handleReset = () => {
    setHistoryStack((prev) => [...prev.slice(-14), settings]);
    setSettings(DEFAULT_ENHANCEMENT_SETTINGS);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleFileUpload = (file: File) => {
    if (!file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const url = ev.target?.result as string;
      setOriginalUrl(url);
      setProcessedUrl(url);
      setLinkedScanId(null);
      setSettings(DEFAULT_ENHANCEMENT_SETTINGS);
      setHistoryStack([]);
      setVersions([]);
      setVersionDataUrls({});
      setDamageRegions([]);
      setLineSegments([]);
      setZoom(1);
      setPan({ x: 0, y: 0 });
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSnapshot = () => {
    if (!processedUrl) return;
    const id = `v-${Date.now()}`;
    const ver: ProcessedVersionMetadata = {
      id,
      label: `${lang === "ar" ? "نسخة" : "Version"} #${versions.length + 1}`,
      settings: { ...settings },
      createdAt: new Date().toISOString(),
      activeForOcr: true,
    };
    setVersions((prev) => prev.map((v) => ({ ...v, activeForOcr: false })).concat(ver));
    setVersionDataUrls((prev) => ({ ...prev, [id]: processedUrl }));
    setActiveVersionId(id);
    toast.success(lang === "ar" ? "تم حفظ نسخة معالَجة للمقارنة" : "Processed snapshot saved");
  };

  const handleDownload = (url: string | null, filename: string) => {
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
  };

  const handleSavePresetToAccount = async () => {
    localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(settings));
    if (linkedScanId && processedUrl) {
      setSavingScan(true);
      try {
        const linked = recentScans.find((s) => s.id === linkedScanId);
        await updateScanResearch(linkedScanId, {
          enhancedSettings: settings,
          enhancedImageUrl: processedUrl,
          analysis: linked?.analysis
            ? {
                ...linked.analysis,
                damageRegions,
                lineSegments,
                processedVersions: versions,
              }
            : undefined,
        });
        toast.success(lang === "ar" ? "تم حفظ الإعدادات والصورة المحسّنة في السجل" : "Saved settings to scan record");
      } catch {
        toast.error(lang === "ar" ? "تعذر الحفظ في السجل" : "Failed to save to scan");
      } finally {
        setSavingScan(false);
      }
    } else {
      toast.success(lang === "ar" ? "تم حفظ إعدادات التحسين المفضلة" : "Enhancement preset saved");
    }
  };

  const handleRunDamageDetect = async () => {
    const src = processedUrl ?? originalUrl;
    if (!src) return;
    setDetectingDamage(true);
    try {
      const res = await detectSurfaceDamage(src);
      const manualKept = damageRegions.filter((r) => r.source === "manual");
      setDamageRegions([...res.regions, ...manualKept]);
      setShowDamageLayer(true);
      toast.success(lang === "ar" ? `رُصدت ${res.regions.length} مناطق على السطح` : `Detected ${res.regions.length} zones`);
    } catch {
      toast.error("Damage scan failed");
    } finally {
      setDetectingDamage(false);
    }
  };

  const handleRunSegmentLines = async () => {
    const src = processedUrl ?? originalUrl;
    if (!src) return;
    setSegmentingLines(true);
    setLineSuitabilityWarning(null);
    try {
      const res = await detectInscriptionLines(src, lineTiltDeg);
      if (!res.suitable) {
        setLineSuitabilityWarning(res.reason ?? "Try drawing manual line boxes.");
      } else {
        setLineSegments(res.segments);
        setShowLinesLayer(true);
        setSelectedLineId(res.segments[0]?.id ?? null);
        toast.success(lang === "ar" ? `تم استخراج ${res.segments.length} سطراً` : `Segmented ${res.segments.length} lines`);
      }
    } catch {
      toast.error("Line segmentation failed");
    } finally {
      setSegmentingLines(false);
    }
  };

  const sendToOcrLab = () => {
    if (!originalUrl) return;
    navigate("/scanner", {
      state: {
        preloadedImage: originalUrl,
        enhancedImage: processedUrl ?? originalUrl,
        activeSettings: settings,
        damageRegions,
        lineSegments,
      },
    });
  };

  const renderPanelContent = () => (
    <div className="space-y-3">
      <div className="grid grid-cols-4 gap-1 rounded-2xl border border-[#D5A644]/25 bg-[#1B120D]/90 p-1">
        {(
          [
            { id: "enhance", label: t("lab", "enhanceTab"), icon: SlidersHorizontal },
            { id: "compare", label: t("lab", "compareTab"), icon: Columns2 },
            { id: "damage", label: t("lab", "damageTab"), icon: ShieldAlert },
            { id: "lines", label: t("lab", "linesTab"), icon: ScanLine },
          ] as const
        ).map((tb) => {
          const Icon = tb.icon;
          const active = activeTab === tb.id;
          return (
            <button
              key={tb.id}
              type="button"
              onClick={() => setActiveTab(tb.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl text-[10px] font-bold transition-all ${
                active
                  ? "bg-gradient-to-r from-[#F3DDAA] via-[#FFD36B] to-[#D5A644] text-[#0B0908] shadow"
                  : "text-[#B5A58E] hover:text-[#FFF8E9]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tb.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === "enhance" && (
        <LabEnhancementPanel
          settings={settings}
          onUpdateSetting={updateSetting}
          onApplyPreset={(preset) => {
            setHistoryStack((prev) => [...prev.slice(-14), settings]);
            setSettings(preset);
          }}
          onUndo={handleUndo}
          canUndo={historyStack.length > 0}
          onResetAll={handleReset}
          onSaveSnapshot={handleSaveSnapshot}
          savedVersions={versions}
          activeVersionId={activeVersionId}
          onSelectVersion={(v) => {
            setActiveVersionId(v.id);
            setSettings(v.settings);
          }}
          drawCropActive={drawMode === "crop"}
          onStartFreehandCrop={() => {
            setDrawMode((d) => (d === "crop" ? "none" : "crop"));
            setViewMode("processed");
            setMobileToolsOpen(false);
          }}
          onDownloadOriginal={() => handleDownload(originalUrl, "inscription-original.jpg")}
          onDownloadProcessed={() => handleDownload(processedUrl, "inscription-enhanced.jpg")}
          onSaveToScan={handleSavePresetToAccount}
          savingToScan={savingScan}
        />
      )}

      {activeTab === "compare" && (
        <LabComparisonView
          originalUrl={originalUrl}
          processedUrl={processedUrl}
          settings={settings}
          savedVersions={versions}
          versionDataUrls={versionDataUrls}
          onApplyPreset={(patch) => updateSetting(patch)}
        />
      )}

      {activeTab === "damage" && (
        <LabDamagePanel
          regions={damageRegions}
          showLayer={showDamageLayer}
          onToggleLayer={() => setShowDamageLayer((v) => !v)}
          detecting={detectingDamage}
          onRunAutoDetect={handleRunDamageDetect}
          drawDamageActive={drawMode === "damage"}
          onToggleDrawDamage={() => {
            setDrawMode((d) => (d === "damage" ? "none" : "damage"));
            setShowDamageLayer(true);
            setViewMode("processed");
            setMobileToolsOpen(false);
          }}
          selectedId={selectedDamageId}
          onSelectId={setSelectedDamageId}
          onUpdateRegion={(id, patch) =>
            setDamageRegions((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
          }
          onDeleteRegion={(id) => setDamageRegions((prev) => prev.filter((r) => r.id !== id))}
          onClearAll={() => setDamageRegions([])}
        />
      )}

      {activeTab === "lines" && (
        <LabLineSegmentationPanel
          sourceImageUrl={processedUrl ?? originalUrl}
          segments={lineSegments}
          tiltDeg={lineTiltDeg}
          onTiltChange={setLineTiltDeg}
          showLayer={showLinesLayer}
          onToggleLayer={() => setShowLinesLayer((v) => !v)}
          segmenting={segmentingLines}
          suitabilityWarning={lineSuitabilityWarning}
          onRunAutoSegment={handleRunSegmentLines}
          drawLineActive={drawMode === "line"}
          onToggleDrawLine={() => {
            setDrawMode((d) => (d === "line" ? "none" : "line"));
            setShowLinesLayer(true);
            setViewMode("processed");
            setMobileToolsOpen(false);
          }}
          selectedId={selectedLineId}
          onSelectId={setSelectedLineId}
          onMoveSegment={(id, dir) =>
            setLineSegments((prev) => {
              const idx = prev.findIndex((s) => s.id === id);
              if (idx === -1) return prev;
              const tgt = idx + dir;
              if (tgt < 0 || tgt >= prev.length) return prev;
              const copy = [...prev];
              const [it] = copy.splice(idx, 1);
              copy.splice(tgt, 0, it);
              return copy.map((s, i) => ({ ...s, order: i + 1 }));
            })
          }
          onDeleteSegment={(id) =>
            setLineSegments((prev) => prev.filter((s) => s.id !== id).map((s, i) => ({ ...s, order: i + 1 })))
          }
          onResetSegments={() => {
            setLineSegments([]);
            setLineSuitabilityWarning(null);
          }}
          onSendLineToOcr={() => sendToOcrLab()}
          ocrRunningLineId={null}
        />
      )}

      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="w-full h-10 rounded-xl border border-[#D5A644]/25 bg-[#1B120D]/85 text-xs text-[#B5A58E] hover:text-[#FFF8E9]"
      >
        {lang === "ar" ? "تغيير الصورة الأصلية" : "Load Another Image"}
      </button>
    </div>
  );

  return (
    <AppShell
      title={t("nav", "enhance")}
      subtitle={
        lang === "ar"
          ? "معالجة غير إتلافية للنقوش مع العتبة التكيفية وكشف الأضرار وتقسيم الأسطر"
          : "Non-destructive Canvas laboratory with adaptive thresholding, damage & line tools"
      }
    >
      {!originalUrl ? (
        <SectionFadeIn className="space-y-6">
          <div className="epigraphi-glass-gold p-8 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl border border-[#D5A644]/35 bg-gradient-to-br from-[#302014] to-[#1B120D] flex items-center justify-center mx-auto shadow-[0_8px_24px_rgba(213,166,68,0.16)]">
              <SlidersHorizontal className="w-8 h-8 text-[#FFD36B]" />
            </div>
            <h2 className="text-lg font-bold text-[#FFF8E9]">
              {lang === "ar" ? "اختر صورة نقش لبدء المعالجة الدقيقة" : "Load an inscription image to begin enhancement"}
            </h2>
            <p className="text-xs text-[#B5A58E] max-w-md mx-auto leading-relaxed">
              {lang === "ar"
                ? "يمكنك رفع صورة جديدة أو استيراد أحد نقوشك المحفوظة وتجربة CLAHE والعتبة التكيفية وتقسيم الأسطر."
                : "Upload a stone inscription photo or load one from your saved scans."}
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="gold-cta px-6 py-3 rounded-xl text-sm font-bold inline-flex items-center gap-2"
            >
              <Upload className="w-4 h-4" />
              <span>{t("scanner", "selectImageBtn")}</span>
            </button>
          </div>

          {recentScans.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-[#F3DDAA]">
                {lang === "ar" ? "أو اختر من نقوشك المحفوظة:" : "Or load from your archived scans:"}
              </h3>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {recentScans
                  .filter((s) => Boolean(s.image_url))
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setOriginalUrl(s.image_url);
                        setProcessedUrl(s.enhanced_image_url ?? s.image_url);
                        setLinkedScanId(s.id);
                        if (s.enhanced_settings) setSettings(s.enhanced_settings);
                        setDamageRegions(s.analysis?.damageRegions ?? []);
                        setLineSegments(s.analysis?.lineSegments ?? []);
                      }}
                      className="epigraphi-glass p-2.5 text-start flex items-center gap-3"
                    >
                      <img
                        src={s.image_url!}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 rounded-lg object-cover border border-[#D5A644]/20 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-mono font-bold text-[#F3DDAA] truncate">
                          {s.analysis?.fragmentId ?? s.title ?? "SCAN"}
                        </p>
                        <p className="text-[11px] text-[#B5A58E] truncate">{s.site ?? s.script_type ?? "—"}</p>
                      </div>
                    </button>
                  ))}
              </div>
            </div>
          )}
        </SectionFadeIn>
      ) : (
        <div
          className={`grid gap-4 ${
            landscapeSplit ? "grid-cols-12 items-start" : "grid-cols-1 landscape:grid-cols-12 lg:grid-cols-12 items-start"
          }`}
        >
          {/* Main Viewport */}
          <SectionFadeIn
            className={`space-y-3 ${landscapeSplit ? "col-span-7" : "landscape:col-span-7 lg:col-span-7"}`}
          >
            <LabViewport
              originalUrl={originalUrl}
              processedUrl={processedUrl}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              zoom={zoom}
              onZoomChange={setZoom}
              pan={pan}
              onPanChange={setPan}
              rotationDeg={settings.rotation}
              onRotateStep={() => updateSetting({ rotation: (settings.rotation + 90) % 360 })}
              onResetView={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              onUploadFile={handleFileUpload}
              drawMode={drawMode}
              onDrawModeChange={setDrawMode}
              onCropDrawn={(box: NormalizedBox) => {
                updateSetting({ crop: box });
                toast.success(lang === "ar" ? "تم تطبيق القص المخصص" : "Custom crop applied");
              }}
              onDamageDrawn={(box: NormalizedBox) => {
                setDamageRegions((prev) => [
                  ...prev,
                  { id: `dmg-man-${Date.now()}`, category: "erosion", box, confidence: 100, source: "manual" },
                ]);
                setShowDamageLayer(true);
                setActiveTab("damage");
              }}
              onLineDrawn={(box: NormalizedBox) => {
                setLineSegments((prev) => [
                  ...prev,
                  {
                    id: `line-man-${Date.now()}`,
                    order: prev.length + 1,
                    box,
                    angleDeg: lineTiltDeg,
                    source: "manual",
                  },
                ]);
                setShowLinesLayer(true);
                setActiveTab("lines");
              }}
              damageRegions={damageRegions}
              showDamageLayer={showDamageLayer}
              selectedDamageId={selectedDamageId}
              onSelectDamage={setSelectedDamageId}
              lineSegments={lineSegments}
              showLinesLayer={showLinesLayer}
              selectedLineId={selectedLineId}
              onSelectLine={setSelectedLineId}
              processing={processing}
              landscapeSplit={landscapeSplit}
              onToggleLandscapeSplit={() => setLandscapeSplit((v) => !v)}
            />

            {/* Bottom Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {!landscapeSplit && (
                <button
                  type="button"
                  onClick={() => setMobileToolsOpen(true)}
                  className="landscape:hidden lg:hidden epigraphi-btn-secondary h-11 text-xs font-bold flex items-center justify-center gap-2"
                >
                  <Wrench className="w-4 h-4 text-[#FFD36B]" />
                  <span>{t("lab", "toolsDrawer")}</span>
                </button>
              )}

              <button
                type="button"
                onClick={sendToOcrLab}
                className="gold-cta h-11 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 sm:col-span-2"
              >
                <Sparkles className="w-4 h-4" />
                <span>{lang === "ar" ? "إرسال إلى الذكاء الاصطناعي و OCR" : "Send to AI OCR & Analysis"}</span>
              </button>
            </div>
          </SectionFadeIn>

          {/* Right Panel on Landscape & Desktop */}
          <SectionFadeIn
            delay={0.04}
            className={`space-y-4 ${
              landscapeSplit
                ? "col-span-5 max-h-[calc(100dvh-7.5rem)] overflow-y-auto pe-1"
                : "hidden landscape:block landscape:col-span-5 lg:block lg:col-span-5 lg:max-h-[calc(100dvh-8.5rem)] landscape:max-h-[calc(100dvh-6.5rem)] overflow-y-auto pe-1"
            }`}
          >
            {renderPanelContent()}
          </SectionFadeIn>
        </div>
      )}

      {/* Portrait Mobile Drawer */}
      <AnimatePresence>
        {mobileToolsOpen && !landscapeSplit && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-[#0B0908]/80 backdrop-blur-sm flex items-end lg:hidden landscape:hidden"
            onClick={() => setMobileToolsOpen(false)}
          >
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-h-[82dvh] rounded-t-3xl border-t border-[#D5A644]/40 bg-[#120D0A] flex flex-col shadow-2xl"
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-[#D5A644]/20">
                <span className="text-sm font-bold text-[#FFD36B] flex items-center gap-2">
                  <Wrench className="w-4 h-4" />
                  {t("lab", "toolsDrawer")}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileToolsOpen(false)}
                  className="flex items-center gap-1 rounded-lg border border-[#D5A644]/30 px-2.5 py-1 text-xs text-[#F3DDAA]"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>{t("lab", "closeTools")}</span>
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-3.5">{renderPanelContent()}</div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileUpload(f);
        }}
      />
    </AppShell>
  );
};

export default EnhancementLab;
