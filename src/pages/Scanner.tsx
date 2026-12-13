import { useRef, useState, useCallback, useEffect, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  Camera,
  Upload,
  SlidersHorizontal,
  Sparkles,
  RotateCcw,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  Crown,
  Flashlight,
  SwitchCamera,
  Wrench,
  ChevronDown,
  Columns2,
  ShieldAlert,
  ScanLine,
  MapPin,
  History,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import AppShell from "@/components/layout/AppShell";
import { SectionFadeIn } from "@/components/layout/PageTransition";
import { useRegisterAssistantContext } from "@/contexts/AssistantContext";
import {
  createScan,
  listUserScans,
  updateScanResearch,
  linkFieldRecordToScan,
  type EnhancementSettings,
  type DamageRegionAnnotation,
  type LineSegmentEntry,
  type ProcessedVersionMetadata,
  type NormalizedBox,
  type OcrTokenEntry,
  type ScanRecord,
  type ScanAnalysis,
} from "@/lib/firestoreStore";
import {
  analyzeInscriptionVision,
  EpigraphiApiError,
  OCR_ENGINE_VERSION,
} from "@/lib/epigraphiApi";
import { resolveDetectionOutcome, type DetectionOutcomeState } from "@/lib/detectionValidation";
import {
  formatEntitlementError,
  getBillingOverview,
  type EntitlementOverviewDTO,
} from "@/lib/phase10BillingClient";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { toast } from "sonner";
import {
  DEFAULT_ENHANCEMENT_SETTINGS,
  AI_PRESET_SETTINGS,
  WEATHERED_PRESET_SETTINGS,
  LOW_LIGHT_PRESET_SETTINGS,
  computeSettingsSignature,
  processImageWithSettings,
  generateRecoveryVariants,
} from "@/lib/imageEnhancer";
import {
  detectSurfaceDamage,
  detectInscriptionLines,
  cropRegionToDataUrl,
  assessInscriptionImageQuality,
  detectInscriptionRoiOpenCv,
} from "@/lib/epigraphicVisionEngine";
import type { ImageQualityMetrics, OpenCvDiagnostics } from "@/lib/firestoreStore";
import { useNearbySite } from "@/hooks/useNearbySite";
import SiteContextOverlay from "@/components/scanner/SiteContextOverlay";
import ScanRecoveryPanel from "@/components/scanner/ScanRecoveryPanel";
import LabViewport, { type ViewportDrawMode, type ViewportViewMode } from "@/components/lab/LabViewport";
import LabEnhancementPanel from "@/components/lab/LabEnhancementPanel";
import LabComparisonView from "@/components/lab/LabComparisonView";
import {
  LabDamagePanel,
  LabLineSegmentationPanel,
  LabOcrMapPanel,
  LabHistoryPanel,
} from "@/components/lab/LabToolsPanels";

type LabStepKey =
  | "idle"
  | "received"
  | "validated"
  | "enhancing"
  | "debiting"
  | "ocr_ai"
  | "saving"
  | "completed"
  | "error";

type LabTabId = "enhance" | "compare" | "damage" | "lines" | "ocr" | "history";

interface ImageMetadata {
  width: number;
  height: number;
  sizeBytes: number;
  mimeType: string;
  hash: string;
}

const Scanner = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { t, lang } = useLanguage();

  const navState =
    (location.state as {
      mode?: string;
      preloadedImage?: string;
      enhancedImage?: string;
      activeSettings?: EnhancementSettings;
      damageRegions?: DamageRegionAnnotation[];
      lineSegments?: LineSegmentEntry[];
      prefillSite?: string;
      prefillFieldRecordId?: string;
      scanId?: string;
      analysis?: ScanAnalysis | null;
      manualTranscription?: string | null;
      notes?: string | null;
    } | null) ?? null;

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Camera & Input
  const [mode, setMode] = useState<"upload" | "camera">(navState?.mode === "camera" ? "camera" : "upload");
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [flashOn, setFlashOn] = useState(false);

  // Non-destructive Image Pipeline
  const [originalImage, setOriginalImage] = useState<string | null>(navState?.preloadedImage ?? null);
  const [processedImage, setProcessedImage] = useState<string | null>(
    navState?.enhancedImage ?? navState?.preloadedImage ?? null,
  );
  const [settings, setSettings] = useState<EnhancementSettings>(
    navState?.activeSettings ?? DEFAULT_ENHANCEMENT_SETTINGS,
  );
  const [settingsHistory, setSettingsHistory] = useState<EnhancementSettings[]>([]);
  const [processingEnhancement, setProcessingEnhancement] = useState(false);

  // Saved Processed Versions
  const [savedVersions, setSavedVersions] = useState<ProcessedVersionMetadata[]>([]);
  const [versionDataUrls, setVersionDataUrls] = useState<Record<string, string>>({});
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null);

  // Viewport State (preserved across portrait/landscape layout rotation)
  const [viewMode, setViewMode] = useState<ViewportViewMode>("slider");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [drawMode, setDrawMode] = useState<ViewportDrawMode>("none");
  const [landscapeSplit, setLandscapeSplit] = useState(false);

  // Mobile Tools Drawer (portrait mode) + active tab
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<LabTabId>(navState?.analysis ? "ocr" : "enhance");

  // CV Analysis State (Damage & Line Segmentation)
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
  const [ocrRunningLineId, setOcrRunningLineId] = useState<string | null>(null);

  // Interactive OCR Map & Independent Researcher Reading
  const [activeScanId, setActiveScanId] = useState<string | null>(navState?.scanId ?? null);
  const [activeAnalysis, setActiveAnalysis] = useState<ScanAnalysis | null>(navState?.analysis ?? null);
  const [ocrTokens, setOcrTokens] = useState<OcrTokenEntry[]>(navState?.analysis?.ocrTokens ?? []);
  const [showOcrLayer, setShowOcrLayer] = useState(Boolean(navState?.analysis?.ocrTokens?.length));
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>(null);
  const [manualReading, setManualReading] = useState(
    navState?.manualTranscription ?? navState?.analysis?.ocrOriginalText ?? "",
  );
  const [researchNotes, setResearchNotes] = useState(navState?.notes ?? "");
  const [savingEdits, setSavingEdits] = useState(false);

  // Specimen Metadata, Context, Hash Deduplication & Wallet
  const [meta, setMeta] = useState<ImageMetadata | null>(null);
  const [imageQuality, setImageQuality] = useState<ImageQualityMetrics | null>(null);
  const [cvDiagnostics, setCvDiagnostics] = useState<OpenCvDiagnostics | null>(null);
  const [assessingQuality, setAssessingQuality] = useState(false);
  const [recoveryAnalysis, setRecoveryAnalysis] = useState<ScanAnalysis | null>(null);
  const [showRoiLayer, setShowRoiLayer] = useState(false);
  const [nonInscriptionAlert, setNonInscriptionAlert] = useState<string | null>(null);
  const inFlightAnalysisRef = useRef(false);
  const [siteHint, setSiteHint] = useState(navState?.prefillSite ?? "");
  const [scriptHint, setScriptHint] = useState("");
  const [recentScans, setRecentScans] = useState<ScanRecord[]>([]);
  const [step, setStep] = useState<LabStepKey>(navState?.preloadedImage ? "validated" : "idle");
  const [stepError, setStepError] = useState<string | null>(null);
  const [lastFailureMeta, setLastFailureMeta] = useState<{
    state: DetectionOutcomeState;
    refunded: boolean;
    preservedPartialOcr: boolean;
    retryable: boolean;
  } | null>(null);
  const [blockedActionPath, setBlockedActionPath] = useState<"/subscriptions" | null>(null);
  const [showSiteContext, setShowSiteContext] = useState(true);
  const [billingOverview, setBillingOverview] = useState<EntitlementOverviewDTO | null>(null);

  const { site: nearbySite, distance: siteDistance, nearestLandmark, landmarkDistance } = useNearbySite(mode === "camera");

  const currentSettingsSig = useMemo(() => computeSettingsSignature(settings), [settings]);

  useRegisterAssistantContext({
    contextType: "lab",
    refId: activeScanId,
    title: activeAnalysis?.fragmentId || siteHint || "Epigraphic Laboratory",
    site: siteHint || activeAnalysis?.site || nearbySite?.nameEn || null,
    scriptType: scriptHint || activeAnalysis?.scriptType || null,
    transcription: manualReading || activeAnalysis?.ocrOriginalText || null,
    extra: {
      activeTab,
      damageCount: damageRegions.length,
      lineCount: lineSegments.length,
    },
  });

  const refreshBillingOverview = useCallback(() => {
    if (!user) return;
    getBillingOverview().then(setBillingOverview).catch(() => {});
  }, [user]);

  // Load entitlement overview and recent scans for history + hash deduplication
  useEffect(() => {
    if (!user) return;
    refreshBillingOverview();
    listUserScans(user.id, 30).then(setRecentScans).catch(console.error);
  }, [user, refreshBillingOverview]);

  // Compute full SHA-256 hash when preloadedImage arrives without meta
  const computeHash = async (dataUrl: string): Promise<string> => {
    const encoder = new TextEncoder();
    const data = encoder.encode(dataUrl);
    const buf = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
      .substring(0, 24)
      .toUpperCase();
  };

  useEffect(() => {
    if (originalImage && !meta) {
      const img = new Image();
      img.onload = async () => {
        const hash = await computeHash(originalImage);
        setMeta({
          width: img.width,
          height: img.height,
          sizeBytes: Math.round((originalImage.length * 3) / 4),
          mimeType: "image/jpeg",
          hash,
        });
      };
      img.src = originalImage;
    }
  }, [originalImage, meta]);

  // Real-time debounced non-destructive Canvas processing whenever settings change (1800px for crisp epigraphy)
  useEffect(() => {
    if (!originalImage) return;
    let cancelled = false;
    setProcessingEnhancement(true);
    const timer = setTimeout(async () => {
      try {
        const res = await processImageWithSettings(originalImage, settings, 1800);
        if (!cancelled) {
          setProcessedImage(res.processedDataUrl);
        }
      } catch (err) {
        console.error("Canvas processing error:", err);
      } finally {
        if (!cancelled) setProcessingEnhancement(false);
      }
    }, 95);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [originalImage, settings]);

  // Automatic pre-OCR Image Quality + OpenCV Carved ROI Inspection
  useEffect(() => {
    const src = processedImage ?? originalImage;
    if (!src) {
      setImageQuality(null);
      setCvDiagnostics(null);
      return;
    }
    let cancelled = false;
    setAssessingQuality(true);
    const timer = setTimeout(async () => {
      try {
        const [q, cvDiag] = await Promise.all([
          assessInscriptionImageQuality(src),
          detectInscriptionRoiOpenCv(originalImage ?? src).catch(() => null),
        ]);
        if (!cancelled) {
          setImageQuality(q);
          if (cvDiag) setCvDiagnostics(cvDiag);
          const tilt = cvDiag?.estimatedTiltDeg || q.estimatedTiltDeg;
          if (Math.abs(tilt) >= 2 && lineTiltDeg === 0) {
            setLineTiltDeg(tilt);
          }
        }
      } catch {
        // ignore subtle canvas decode timing race
      } finally {
        if (!cancelled) setAssessingQuality(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [processedImage, originalImage]);

  // Hash-based cache deduplication match:
  // Matches identical originalHash + settingsSignature + OCR_ENGINE_VERSION
  const matchedCachedScan = useMemo(() => {
    if (!meta?.hash) return null;
    return (
      recentScans.find(
        (sc) =>
          sc.analysis?.originalHash === meta.hash &&
          sc.analysis?.settingsSignature === currentSettingsSig &&
          sc.analysis?.engineVersion === OCR_ENGINE_VERSION &&
          Boolean(sc.analysis?.ocrOriginalText),
      ) ?? null
    );
  }, [meta?.hash, recentScans, currentSettingsSig]);

  // Camera Management
  const stopCamera = useCallback(() => {
    if (stream) {
      stream.getTracks().forEach((tr) => tr.stop());
      setStream(null);
      setCameraActive(false);
    }
    setFlashOn(false);
  }, [stream]);

  const startCamera = useCallback(
    async (targetFacing = facingMode) => {
      try {
        stream?.getTracks().forEach((tr) => tr.stop());
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: targetFacing, width: { ideal: 1920 }, height: { ideal: 1080 } },
        });
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
          await videoRef.current.play();
        }
        setStream(mediaStream);
        setCameraActive(true);
      } catch {
        toast.error(t("scanner", "cameraError"));
        setMode("upload");
      }
    },
    [facingMode, stream, t],
  );

  useEffect(() => {
    if (mode === "camera" && !originalImage) {
      startCamera(facingMode);
    } else {
      stopCamera();
    }
    return () => {
      stream?.getTracks().forEach((tr) => tr.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, facingMode]);

  const inspectNewImage = async (dataUrl: string, mimeType = "image/jpeg", sizeBytes = 0) => {
    setStepError(null);
    setNonInscriptionAlert(null);
    setRecoveryAnalysis(null);
    setCvDiagnostics(null);
    setShowRoiLayer(false);
    setStep("received");
    setActiveScanId(null);
    setActiveAnalysis(null);
    setOcrTokens([]);
    setShowOcrLayer(false);
    setDamageRegions([]);
    setShowDamageLayer(false);
    setLineSegments([]);
    setShowLinesLayer(false);
    setSavedVersions([]);
    setVersionDataUrls({});
    setActiveVersionId(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setDrawMode("none");

    const img = new Image();
    img.onload = async () => {
      const hash = await computeHash(dataUrl);
      setMeta({
        width: img.width,
        height: img.height,
        sizeBytes: sizeBytes || Math.round((dataUrl.length * 3) / 4),
        mimeType,
        hash,
      });
      setStep("validated");

      if (localStorage.getItem("autoEnhance") !== "false") {
        setSettings(AI_PRESET_SETTINGS);
      } else {
        setSettings(DEFAULT_ENHANCEMENT_SETTINGS);
      }
    };
    img.onerror = () => {
      setStep("error");
      setStepError(lang === "ar" ? "تعذر قراءة الصورة المختارة." : "Could not decode selected image.");
    };
    img.src = dataUrl;
  };

  const processUploadedFile = (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error(lang === "ar" ? "يرجى اختيار ملف صورة صالح (JPG / PNG / WebP)." : "Please select a valid image file.");
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      toast.error(lang === "ar" ? "حجم الصورة يتجاوز الحد الأقصى (12 MB)." : "Image exceeds 12MB limit.");
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      setOriginalImage(dataUrl);
      setProcessedImage(dataUrl);
      inspectNewImage(dataUrl, file.type, file.size);
    };
    reader.readAsDataURL(file);
  };

  const handleCapture = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const v = videoRef.current;
    const c = canvasRef.current;
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(v, 0, 0);
    const dataUrl = c.toDataURL("image/jpeg", 0.92);
    setOriginalImage(dataUrl);
    setProcessedImage(dataUrl);
    stopCamera();
    inspectNewImage(dataUrl, "image/jpeg");
  };

  const toggleFlash = async () => {
    if (!stream) return;
    const track = stream.getVideoTracks()[0];
    if (!track) return;
    try {
      const caps = track.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
      if (!caps?.torch) {
        toast.error(lang === "ar" ? "الفلاش غير مدعوم على هذا الجهاز" : "Flash not supported");
        return;
      }
      await track.applyConstraints({ advanced: [{ torch: !flashOn } as MediaTrackConstraintSet] });
      setFlashOn((f) => !f);
    } catch {
      toast.error(lang === "ar" ? "تعذر تفعيل الفلاش" : "Flash unavailable");
    }
  };

  const handleResetAll = () => {
    setOriginalImage(null);
    setProcessedImage(null);
    setMeta(null);
    setImageQuality(null);
    setNonInscriptionAlert(null);
    setStep("idle");
    setStepError(null);
    setNonInscriptionAlert(null);
    setRecoveryAnalysis(null);
    setCvDiagnostics(null);
    setShowRoiLayer(false);
    setSettings(DEFAULT_ENHANCEMENT_SETTINGS);
    setSettingsHistory([]);
    setDamageRegions([]);
    setLineSegments([]);
    setOcrTokens([]);
    setActiveAnalysis(null);
    setActiveScanId(null);
    setSavedVersions([]);
    setVersionDataUrls({});
    setZoom(1);
    setPan({ x: 0, y: 0 });
    if (mode === "camera") startCamera(facingMode);
  };

  // Enhancement Handlers
  const updateSetting = (patch: Partial<EnhancementSettings>) => {
    setSettingsHistory((prev) => [...prev.slice(-14), settings]);
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleUndoSetting = () => {
    if (settingsHistory.length === 0) return;
    const last = settingsHistory[settingsHistory.length - 1];
    setSettingsHistory((prev) => prev.slice(0, -1));
    setSettings(last);
  };

  const handleResetSettings = () => {
    setSettingsHistory((prev) => [...prev.slice(-14), settings]);
    setSettings(DEFAULT_ENHANCEMENT_SETTINGS);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleSaveSnapshot = () => {
    if (!processedImage) return;
    const id = `ver-${Date.now()}`;
    const label = `${lang === "ar" ? "نسخة" : "Ver"} #${savedVersions.length + 1}`;
    const entry: ProcessedVersionMetadata = {
      id,
      label,
      settings: { ...settings },
      createdAt: new Date().toISOString(),
      activeForOcr: true,
    };
    setSavedVersions((prev) => prev.map((v) => ({ ...v, activeForOcr: false })).concat(entry));
    setVersionDataUrls((prev) => ({ ...prev, [id]: processedImage }));
    setActiveVersionId(id);
    toast.success(lang === "ar" ? "تم حفظ نسخة معالَجة مستقلة" : "Independent processed version saved");
  };

  const handleSelectVersion = (ver: ProcessedVersionMetadata) => {
    setActiveVersionId(ver.id);
    setSettings(ver.settings);
    setSavedVersions((prev) => prev.map((v) => ({ ...v, activeForOcr: v.id === ver.id })));
  };

  // Damage Detection Handler
  const handleRunAutoDamage = async () => {
    const src = processedImage ?? originalImage;
    if (!src) return;
    setDetectingDamage(true);
    try {
      const res = await detectSurfaceDamage(src);
      const manualKept = damageRegions.filter((r) => r.source === "manual");
      setDamageRegions([...res.regions, ...manualKept]);
      setShowDamageLayer(true);
      toast.success(
        lang === "ar"
          ? `تم فحص السطح: ${res.regions.length} منطقة مرصودة (الظلال الطبيعية مميزة)`
          : `Surface scanned: ${res.regions.length} region(s) flagged`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Surface analysis failed");
    } finally {
      setDetectingDamage(false);
    }
  };

  // Line Segmentation Handlers (with automatic tilt-sweep alignment)
  const handleRunAutoSegment = async () => {
    const src = processedImage ?? originalImage;
    if (!src) return;
    setSegmentingLines(true);
    setLineSuitabilityWarning(null);
    try {
      const res = await detectInscriptionLines(src, lineTiltDeg);
      if (!res.suitable) {
        setLineSuitabilityWarning(res.reason ?? (lang === "ar" ? "تعذر عزل الأسطر آلياً — ارسمها يدوياً." : "Manual box drawing recommended."));
      } else {
        setLineSegments(res.segments);
        if (typeof res.bestTiltDeg === "number" && res.bestTiltDeg !== 0 && lineTiltDeg === 0) {
          setLineTiltDeg(res.bestTiltDeg);
        }
        setShowLinesLayer(true);
        setSelectedLineId(res.segments[0]?.id ?? null);
        toast.success(
          lang === "ar"
            ? `تم استخراج ${res.segments.length} سطراً (زاوية ${res.bestTiltDeg ?? lineTiltDeg}°)`
            : `Segmented ${res.segments.length} line(s) (tilt ${res.bestTiltDeg ?? lineTiltDeg}°)`,
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Line segmentation failed");
    } finally {
      setSegmentingLines(false);
    }
  };

  const handleMoveSegment = (id: string, dir: -1 | 1) => {
    setLineSegments((prev) => {
      const idx = prev.findIndex((s) => s.id === id);
      if (idx === -1) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy.map((seg, i) => ({ ...seg, order: i + 1 }));
    });
  };

  // Single-Line OCR Execution (Server-enforced Phase 10 entitlement)
  const handleSendLineToOcr = async (segment: LineSegmentEntry) => {
    const src = processedImage ?? originalImage;
    if (!src || !user) return;

    const lineRef = `${meta?.hash ?? "EP"}-L${segment.order}`;
    setOcrRunningLineId(segment.id);
    setBlockedActionPath(null);

    try {
      const lineCropUrl = await cropRegionToDataUrl(src, segment.box, segment.angleDeg ?? lineTiltDeg, 1024);
      const base64 = lineCropUrl.includes(",") ? lineCropUrl.split(",")[1] : lineCropUrl;

      const aiRes = await analyzeInscriptionVision({
        imageBase64: base64,
        mimeType: "image/jpeg",
        imageHash: lineRef,
        siteHint: siteHint || nearbySite?.nameEn || undefined,
        scriptHint: scriptHint || undefined,
        cropMode: "line",
        lineNumber: segment.order,
      });

      const outcome = resolveDetectionOutcome(aiRes);
      if (outcome.state === "unavailable" || outcome.state === "api_failed" || !outcome.analysis) {
        throw new EpigraphiApiError(outcome.userMessage[lang] || outcome.userMessage.en, 502, outcome.reasonCode, {
          detectionState: outcome.state,
        });
      }

      const extracted = outcome.analysis.ocrOriginalText ?? outcome.analysis.diplomatic?.content ?? "";
      const conf = outcome.analysis.overallConfidence ?? outcome.analysis.diplomatic?.confidence ?? null;

      setLineSegments((prev) =>
        prev.map((s) => (s.id === segment.id ? { ...s, ocrText: extracted, ocrConfidence: conf } : s)),
      );
      if (outcome.analysis.ocrTokens?.length) {
        setOcrTokens((prev) => [
          ...prev.filter((tok) => tok.lineNumber !== segment.order),
          ...outcome.analysis!.ocrTokens!,
        ]);
      }
      refreshBillingOverview();
      toast.success(
        lang === "ar"
          ? `تمت قراءة السطر L${segment.order}: ${extracted || "—"}`
          : `Line L${segment.order} OCR: ${extracted || "—"}`,
      );
    } catch (err) {
      const formatted = formatEntitlementError(err, lang);
      if (formatted.actionPath) {
        setBlockedActionPath(formatted.actionPath);
        setStepError(formatted.message);
      }
      refreshBillingOverview();
      toast.error(formatted.message);
    } finally {
      setOcrRunningLineId(null);
    }
  };

  // Full Specimen AI Analysis + Bounded OpenCV Auto-Recovery + Hash-Deduplication Check
  const handleRunAnalysis = async (forceFresh = false, options?: { forceContinuePartial?: boolean }) => {
    if (!originalImage || !user || inFlightAnalysisRef.current) return;
    setStepError(null);
    setLastFailureMeta(null);
    setNonInscriptionAlert(null);
    setRecoveryAnalysis(null);
    setBlockedActionPath(null);

    if (!forceFresh && !options?.forceContinuePartial && matchedCachedScan) {
      toast.info(
        lang === "ar"
          ? "تم إيجاد تحليل مطابق بالبصمة — يمكنك فتحه مجاناً أو تشغيل تحليل جديد."
          : "Matching cached analysis found — open for 0 credits or force fresh run.",
      );
      return;
    }

    inFlightAnalysisRef.current = true;
    const fragmentRef = meta?.hash ? meta.hash.slice(0, 14) : `EP-${Date.now()}`;

    try {
      setStep("ocr_ai");
      const targetImage = processedImage ?? originalImage;
      const [qualitySnapshot, cvDiagSnapshot] = await Promise.all([
        imageQuality ? Promise.resolve(imageQuality) : assessInscriptionImageQuality(targetImage).catch(() => null),
        cvDiagnostics ? Promise.resolve(cvDiagnostics) : detectInscriptionRoiOpenCv(originalImage).catch(() => null),
      ]);
      if (cvDiagSnapshot) setCvDiagnostics(cvDiagSnapshot);

      const variants = await generateRecoveryVariants(
        originalImage,
        qualitySnapshot,
        cvDiagSnapshot,
        settings.crop ?? null,
        1360,
      ).catch(() => []);

      const base64 = targetImage.includes(",") ? targetImage.split(",")[1] : targetImage;
      const origBase64 = originalImage.includes(",") ? originalImage.split(",")[1] : originalImage;

      const aiRes = await analyzeInscriptionVision({
        imageBase64: base64,
        originalImageBase64: origBase64,
        recoveryVariants: variants,
        mimeType: "image/jpeg",
        imageHash: fragmentRef,
        siteHint: siteHint || nearbySite?.nameEn || undefined,
        scriptHint: scriptHint || undefined,
        cropMode: "full",
        imageQuality: qualitySnapshot,
        cvDiagnostics: cvDiagSnapshot,
        lineSegments: lineSegments.length > 0 ? lineSegments : undefined,
        uiLanguage: lang,
        forceContinuePartial: Boolean(options?.forceContinuePartial),
      });

      const outcome = resolveDetectionOutcome(aiRes);

      // Explicit C (unavailable) or D (api_failed): NEVER collapse into `false` / `non_inscription`
      if (outcome.state === "unavailable" || outcome.state === "api_failed" || !outcome.analysis) {
        const msg = outcome.userMessage[lang] || outcome.userMessage.en;
        setLastFailureMeta({
          state: outcome.state,
          refunded: Boolean(aiRes?.billing?.refunded),
          preservedPartialOcr: false,
          retryable: true,
        });
        setStep("error");
        setStepError(msg);
        refreshBillingOverview();
        toast.error(msg);
        return;
      }

      const validatedAnalysis = outcome.analysis;

      // Explicit B (`inscriptionDetected === false`): legible check finished cleanly (illegible / blank / uncertain)
      if (outcome.inscriptionDetected === false) {
        setRecoveryAnalysis(validatedAnalysis);
        if (validatedAnalysis.detectedRoiBox || cvDiagSnapshot?.detectedRoiBox) {
          setShowRoiLayer(true);
        }
        const cls = validatedAnalysis.classification;
        const msg =
          validatedAnalysis.probableCause?.[lang] ||
          validatedAnalysis.nonInscriptionReason?.[lang] ||
          validatedAnalysis.nonInscriptionReason?.ar ||
          (cls === "illegible_inscription"
            ? lang === "ar"
              ? "رُصدت آثار نقش أثري لكن الحروف غير واضحة حالياً — يمكنك تحسين الصورة أو قص المنطقة."
              : "Carved inscription detected but currently illegible — enhance or crop ROI to recover."
            : lang === "ar"
            ? "لم يُعثر على نقش أثري مقروء في هذه الصورة. تم إرجاع رصيدك تلقائياً."
            : "No legible inscription detected in image. Entitlement was automatically refunded.");
        setStep("error");
        refreshBillingOverview();
        toast.warning(msg);
        return;
      }

      const enrichedAnalysis: ScanAnalysis = {
        ...validatedAnalysis,
        originalHash: meta?.hash,
        settingsSignature: currentSettingsSig,
        engineVersion: aiRes.engineVersion ?? OCR_ENGINE_VERSION,
        imageQualityAssessment: qualitySnapshot ?? validatedAnalysis.imageQualityAssessment,
        cvDiagnostics: cvDiagSnapshot ?? validatedAnalysis.cvDiagnostics,
        damageRegions: damageRegions.length > 0 ? damageRegions : undefined,
        lineSegments: lineSegments.length > 0 ? lineSegments : undefined,
        processedVersions: savedVersions.length > 0 ? savedVersions : undefined,
      };

      setStep("saving");
      const scanId = await createScan(user.id, {
        title: enrichedAnalysis.fragmentId ?? fragmentRef,
        scriptType: enrichedAnalysis.writingSystem ?? enrichedAnalysis.scriptType ?? null,
        fragmentId: fragmentRef,
        region: enrichedAnalysis.provinceOrRegion ?? enrichedAnalysis.region ?? null,
        site: enrichedAnalysis.site ?? null,
        confidence: enrichedAnalysis.overallConfidence ?? enrichedAnalysis.diplomatic?.confidence ?? null,
        imageUrl: originalImage,
        enhancedImageUrl: processedImage ?? null,
        enhancedSettings: settings,
        notes: researchNotes || null,
        manualTranscription: manualReading || null,
        analysis: enrichedAnalysis,
        ocrVersions: [
          {
            id: `v-${Date.now()}`,
            label: `${aiRes.engineVersion ?? OCR_ENGINE_VERSION}`,
            text: enrichedAnalysis.ocrOriginalText ?? enrichedAnalysis.diplomatic?.content ?? "",
            confidence: enrichedAnalysis.overallConfidence ?? null,
            createdAt: new Date().toISOString(),
            source: aiRes.model,
          },
        ],
        analysisStatus: "analyzed",
        sourceReliability: enrichedAnalysis.sourceReliability ?? "medium",
      });

      if (navState?.prefillFieldRecordId) {
        linkFieldRecordToScan(navState.prefillFieldRecordId, scanId).catch(() => {});
      }

      setActiveScanId(scanId);
      setActiveAnalysis(enrichedAnalysis);
      if (enrichedAnalysis.ocrTokens?.length) {
        setOcrTokens(enrichedAnalysis.ocrTokens);
        setShowOcrLayer(true);
      }
      setManualReading(enrichedAnalysis.ocrOriginalText ?? enrichedAnalysis.diplomatic?.content ?? "");
      setStep("completed");
      refreshBillingOverview();

      navigate("/results", {
        state: {
          scanId,
          analysis: enrichedAnalysis,
          imageUrl: originalImage,
          enhancedImageUrl: processedImage ?? null,
        },
      });
    } catch (err) {
      const formatted = formatEntitlementError(err, lang);
      const apiErr = err instanceof EpigraphiApiError ? err : null;
      let preservedPartialOcr = false;

      if (apiErr?.partialAnalysis) {
        setActiveAnalysis(apiErr.partialAnalysis);
        if (apiErr.partialAnalysis.ocrTokens?.length) {
          setOcrTokens(apiErr.partialAnalysis.ocrTokens);
          setShowOcrLayer(true);
        }
        if (apiErr.partialAnalysis.ocrOriginalText) {
          setManualReading(apiErr.partialAnalysis.ocrOriginalText);
          preservedPartialOcr = true;
        }
        if (apiErr.partialAnalysis.detectedRoiBox) {
          setShowRoiLayer(true);
        }
      }

      setLastFailureMeta({
        state: apiErr?.detectionState ?? "api_failed",
        refunded: Boolean(apiErr?.refunded),
        preservedPartialOcr,
        retryable: !formatted.actionPath,
      });
      setStep("error");
      setStepError(formatted.message);
      setBlockedActionPath(formatted.actionPath);
      refreshBillingOverview();
      toast.error(formatted.message);
    } finally {
      inFlightAnalysisRef.current = false;
    }
  };

  const handleOpenCachedScan = (sc: ScanRecord) => {
    navigate("/results", {
      state: {
        scanId: sc.id,
        scanRecord: sc,
        analysis: sc.analysis,
        imageUrl: sc.image_url,
        enhancedImageUrl: sc.enhanced_image_url,
      },
    });
  };

  const handleLoadScanIntoLab = (sc: ScanRecord) => {
    if (!sc.image_url) return;
    setOriginalImage(sc.image_url);
    setProcessedImage(sc.enhanced_image_url ?? sc.image_url);
    if (sc.enhanced_settings) setSettings(sc.enhanced_settings);
    setActiveScanId(sc.id);
    setActiveAnalysis(sc.analysis ?? null);
    setDamageRegions(sc.analysis?.damageRegions ?? []);
    setShowDamageLayer(Boolean(sc.analysis?.damageRegions?.length));
    setLineSegments(sc.analysis?.lineSegments ?? []);
    setShowLinesLayer(Boolean(sc.analysis?.lineSegments?.length));
    setSavedVersions(sc.analysis?.processedVersions ?? []);
    setOcrTokens(sc.analysis?.ocrTokens ?? []);
    setShowOcrLayer(Boolean(sc.analysis?.ocrTokens?.length));
    setManualReading(sc.manual_transcription ?? sc.analysis?.ocrOriginalText ?? "");
    setResearchNotes(sc.notes ?? "");
    setMeta({
      width: 0,
      height: 0,
      sizeBytes: 0,
      mimeType: "image/jpeg",
      hash: sc.analysis?.originalHash ?? sc.fragment_id ?? sc.id,
    });
    setActiveTab("ocr");
    toast.success(lang === "ar" ? "تم تحميل السجل في المختبر" : "Scan loaded into Laboratory");
  };

  const handleSaveResearchEdits = async () => {
    if (!activeScanId) return;
    setSavingEdits(true);
    try {
      await updateScanResearch(activeScanId, {
        manualTranscription: manualReading,
        notes: researchNotes,
        enhancedSettings: settings,
        enhancedImageUrl: processedImage ?? undefined,
        analysis: activeAnalysis
          ? {
              ...activeAnalysis,
              damageRegions,
              lineSegments,
              processedVersions: savedVersions,
            }
          : undefined,
      });
      toast.success(lang === "ar" ? "تم حفظ القراءة اليدوية وتعديلات المختبر" : "Saved lab edits to record");
    } catch {
      toast.error(lang === "ar" ? "تعذر الحفظ" : "Failed to save edits");
    } finally {
      setSavingEdits(false);
    }
  };

  const progressSteps: Array<{ key: LabStepKey; label: string }> = [
    { key: "received", label: lang === "ar" ? "استلام الصورة" : "Image Received" },
    { key: "validated", label: lang === "ar" ? "التحقق من الدقة" : "Quality Validation" },
    { key: "enhancing", label: lang === "ar" ? "المعالجة البصرية" : "Enhancement" },
    { key: "ocr_ai", label: lang === "ar" ? "تحليل الذكاء الاصطناعي" : "AI OCR & Decoding" },
    { key: "saving", label: lang === "ar" ? "الأرشفة العلمية" : "Archive Sync" },
  ];

  const stepOrder = ["idle", "received", "validated", "enhancing", "debiting", "ocr_ai", "saving", "completed"];
  const currentIdx = stepOrder.indexOf(step);
  const isBusy = ["debiting", "ocr_ai", "saving"].includes(step);

  const labTabs: Array<{ id: LabTabId; label: string; icon: typeof SlidersHorizontal }> = [
    { id: "enhance", label: t("lab", "enhanceTab"), icon: SlidersHorizontal },
    { id: "compare", label: t("lab", "compareTab"), icon: Columns2 },
    { id: "damage", label: t("lab", "damageTab"), icon: ShieldAlert },
    { id: "lines", label: t("lab", "linesTab"), icon: ScanLine },
    { id: "ocr", label: t("lab", "ocrMapTab"), icon: Sparkles },
    { id: "history", label: t("lab", "historyTab"), icon: History },
  ];

  const renderToolsContent = () => (
    <div className="space-y-3">
      {/* 6 Lab Sub-Tabs */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 rounded-2xl border border-[#D5A644]/25 bg-[#0B0908]/85 p-1">
        {labTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl text-[10px] font-bold transition-all ${
                active
                  ? "bg-gradient-to-r from-[#F3DDAA] via-[#FFD36B] to-[#D5A644] text-[#0B0908] shadow"
                  : "text-[#B5A58E] hover:text-[#FFF8E9]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="truncate max-w-full">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Tab Body */}
      {activeTab === "enhance" && (
        <LabEnhancementPanel
          settings={settings}
          onUpdateSetting={updateSetting}
          onApplyPreset={(preset) => {
            setSettingsHistory((prev) => [...prev.slice(-14), settings]);
            setSettings(preset);
          }}
          onUndo={handleUndoSetting}
          canUndo={settingsHistory.length > 0}
          onResetAll={handleResetSettings}
          onSaveSnapshot={handleSaveSnapshot}
          savedVersions={savedVersions}
          activeVersionId={activeVersionId}
          onSelectVersion={handleSelectVersion}
          drawCropActive={drawMode === "crop"}
          onStartFreehandCrop={() => {
            setDrawMode((d) => (d === "crop" ? "none" : "crop"));
            setViewMode("processed");
            setMobileToolsOpen(false);
          }}
        />
      )}

      {activeTab === "compare" && (
        <LabComparisonView
          originalUrl={originalImage}
          processedUrl={processedImage}
          settings={settings}
          savedVersions={savedVersions}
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
          onRunAutoDetect={handleRunAutoDamage}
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
          sourceImageUrl={processedImage ?? originalImage}
          segments={lineSegments}
          tiltDeg={lineTiltDeg}
          onTiltChange={setLineTiltDeg}
          showLayer={showLinesLayer}
          onToggleLayer={() => setShowLinesLayer((v) => !v)}
          segmenting={segmentingLines}
          suitabilityWarning={lineSuitabilityWarning}
          onRunAutoSegment={handleRunAutoSegment}
          drawLineActive={drawMode === "line"}
          onToggleDrawLine={() => {
            setDrawMode((d) => (d === "line" ? "none" : "line"));
            setShowLinesLayer(true);
            setViewMode("processed");
            setMobileToolsOpen(false);
          }}
          selectedId={selectedLineId}
          onSelectId={setSelectedLineId}
          onMoveSegment={handleMoveSegment}
          onDeleteSegment={(id) =>
            setLineSegments((prev) => prev.filter((s) => s.id !== id).map((s, i) => ({ ...s, order: i + 1 })))
          }
          onResetSegments={() => {
            setLineSegments([]);
            setLineSuitabilityWarning(null);
          }}
          onSendLineToOcr={handleSendLineToOcr}
          ocrRunningLineId={ocrRunningLineId}
        />
      )}

      {activeTab === "ocr" && (
        <LabOcrMapPanel
          ocrText={activeAnalysis?.ocrOriginalText ?? activeAnalysis?.diplomatic?.content ?? ""}
          ocrTokens={ocrTokens}
          showLayer={showOcrLayer}
          onToggleLayer={() => setShowOcrLayer((v) => !v)}
          selectedTokenId={selectedTokenId}
          onSelectToken={(tok) => setSelectedTokenId(tok?.id ?? null)}
          manualReading={manualReading}
          onManualReadingChange={setManualReading}
          researchNotes={researchNotes}
          onResearchNotesChange={setResearchNotes}
          canPersist={Boolean(activeScanId)}
          savingEdits={savingEdits}
          onSaveEdits={handleSaveResearchEdits}
        />
      )}

      {activeTab === "history" && (
        <LabHistoryPanel
          currentHash={meta?.hash ?? null}
          currentSettingsSig={currentSettingsSig}
          currentEngineVersion={OCR_ENGINE_VERSION}
          recentScans={recentScans}
          matchedCachedScan={matchedCachedScan}
          onOpenCachedScan={handleOpenCachedScan}
          onLoadScanIntoLab={handleLoadScanIntoLab}
        />
      )}
    </div>
  );

  const renderExecutionCards = () => (
    <div className="space-y-3">
      {/* Optional Context Hints + Metadata */}
      <div className="epigraphi-glass p-3.5 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-[#FFD36B] flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5" />
            {lang === "ar" ? "سياق ميداني وبيانات العينة" : "Field Context & Specimen"}
          </span>
          {meta && meta.width > 0 && (
            <span className="font-mono text-[10px] text-[#B5A58E]">
              {meta.width}×{meta.height}px · {meta.hash.slice(0, 8)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            value={siteHint}
            onChange={(e) => setSiteHint(e.target.value)}
            placeholder={lang === "ar" ? "الموقع (مثال: تيمقاد)" : "Site (e.g. Timgad)"}
            className="h-9 rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/25 px-3 text-xs text-[#FFF8E9] placeholder:text-[#B5A58E]/60 focus:outline-none focus:border-[#FFD36B]"
          />
          <select
            value={scriptHint}
            onChange={(e) => setScriptHint(e.target.value)}
            className="h-9 rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/25 px-2.5 text-xs text-[#FFF8E9] focus:outline-none focus:border-[#FFD36B]"
          >
            <option value="">{lang === "ar" ? "تعرّف تلقائي للخط" : "Auto-detect script"}</option>
            <option value="Latin Epigraphy">Latin Epigraphy</option>
            <option value="Libyco-Berber / Tifinagh">Libyco-Berber / Tifinagh</option>
            <option value="Punic / Neo-Punic">Punic / Neo-Punic</option>
            <option value="Arabic / Kufic">Arabic / Kufic</option>
            <option value="Ancient Greek">Ancient Greek</option>
          </select>
        </div>

        {/* Pre-OCR Image Quality Diagnostics Card */}
        {originalImage && imageQuality && (
          <div className="rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/75 p-2.5 space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#F3DDAA] flex items-center gap-1.5">
                {assessingQuality ? <Loader2 className="w-3 h-3 animate-spin text-[#FFD36B]" /> : null}
                {lang === "ar"
                  ? "فحص جودة الصورة قبل الاستخراج"
                  : lang === "fr"
                  ? "Qualité d'image pré-OCR"
                  : "Pre-OCR Image Quality Check"}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md font-bold text-[10px] ${
                  imageQuality.score >= 70
                    ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                    : imageQuality.score >= 45
                    ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                    : "bg-red-500/15 text-red-300 border border-red-500/30"
                }`}
              >
                {imageQuality.score}/100
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-[10px] text-[#B5A58E]">
              <span>
                {lang === "ar" ? "الحدة:" : lang === "fr" ? "Netteté :" : "Sharp:"}{" "}
                <strong className="text-[#FFF8E9]">{imageQuality.sharpnessScore}%</strong>
              </span>
              <span>
                {lang === "ar" ? "التباين:" : lang === "fr" ? "Contraste :" : "Contrast:"}{" "}
                <strong className="text-[#FFF8E9]">{imageQuality.contrastScore}%</strong>
              </span>
              <span>
                {lang === "ar" ? "الميل:" : lang === "fr" ? "Inclinaison :" : "Tilt:"}{" "}
                <strong className="text-[#FFF8E9]">{imageQuality.estimatedTiltDeg}°</strong>
              </span>
            </div>
            {imageQuality.warnings.length > 0 && (
              <div className="space-y-1 pt-0.5">
                {imageQuality.warnings.slice(0, 2).map((w) => (
                  <p key={w.code} className="text-[10px] text-amber-300 flex items-start gap-1">
                    <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                    <span>{w[lang]}</span>
                  </p>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setSettingsHistory((prev) => [...prev.slice(-14), settings]);
                    setSettings({
                      ...AI_PRESET_SETTINGS,
                      deskewDeg:
                        Math.abs(imageQuality.estimatedTiltDeg) >= 2
                          ? -imageQuality.estimatedTiltDeg
                          : settings.deskewDeg ?? 0,
                    });
                    setViewMode("processed");
                    toast.success(
                      lang === "ar"
                        ? "تم تطبيق التحسين الأثري وتصحيح الميل"
                        : "Applied epigraphic enhancement & tilt adjustment",
                    );
                  }}
                  className="text-[10px] font-bold text-[#FFD36B] underline"
                >
                  {lang === "ar"
                    ? "تطبيق التحسين الأثري المقترح وتعديل الميل"
                    : lang === "fr"
                    ? "Appliquer le prétraitement suggéré"
                    : "Apply Suggested Contrast & Tilt Fix"}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Step Tracker */}
        {originalImage && (
          <div className="flex flex-wrap gap-2 pt-1">
            {progressSteps.map((s) => {
              const sIdx = stepOrder.indexOf(s.key);
              const done = currentIdx > sIdx || step === "completed";
              const active = step === s.key;
              return (
                <span
                  key={s.key}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] border ${
                    done
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                      : active
                      ? "border-[#FFD36B] bg-[#302014] text-[#FFD36B]"
                      : "border-[#D5A644]/15 bg-[#0B0908]/60 text-[#B5A58E]"
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : active ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : null}
                  {s.label}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Hash Deduplication Offer */}
      {matchedCachedScan && (
        <div className="epigraphi-glass-gold p-3.5 space-y-2 border-emerald-500/45">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-emerald-300 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              {t("lab", "duplicateHashTitle")}
            </span>
            <span className="font-mono text-[10px] text-[#B5A58E]">
              {matchedCachedScan.analysis?.engineVersion}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleOpenCachedScan(matchedCachedScan)}
              className="h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30"
            >
              {t("lab", "openCached")}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleRunAnalysis(true)}
              className="epigraphi-btn-secondary h-10 text-xs font-bold"
            >
              {t("lab", "forceNewRun")}
            </button>
          </div>
        </div>
      )}

      {/* Interactive Recovery Panel (5-State Classification: C/D/E) */}
      {recoveryAnalysis && (
        <ScanRecoveryPanel
          recoveryAnalysis={recoveryAnalysis}
          quality={imageQuality}
          cvDiagnostics={cvDiagnostics}
          lang={lang}
          isBusy={isBusy}
          onReprocess={() => handleRunAnalysis(true)}
          onApplyBestEnhancement={() => {
            const causeCode = recoveryAnalysis.probableCauseCode || "";
            const isDark =
              causeCode === "poor_lighting" ||
              (imageQuality?.brightnessMean ?? 128) < 68 ||
              (imageQuality?.underexposedPct ?? 0) > 18;
            const autoDeskew =
              Math.abs(cvDiagnostics?.estimatedTiltDeg ?? 0) >= 2
                ? -(cvDiagnostics?.estimatedTiltDeg ?? 0)
                : Math.abs(imageQuality?.estimatedTiltDeg ?? 0) >= 2
                ? -(imageQuality?.estimatedTiltDeg ?? 0)
                : 0;
            const suggestedCrop =
              settings.crop ?? recoveryAnalysis.detectedRoiBox ?? cvDiagnostics?.detectedRoiBox ?? null;
            setSettingsHistory((prev) => [...prev.slice(-14), settings]);
            setSettings({
              ...(isDark ? LOW_LIGHT_PRESET_SETTINGS : WEATHERED_PRESET_SETTINGS),
              deskewDeg: autoDeskew,
              crop: suggestedCrop && suggestedCrop.w < 0.88 && suggestedCrop.h < 0.88 ? suggestedCrop : settings.crop ?? null,
            });
            setViewMode("processed");
            toast.success(
              lang === "ar"
                ? "تم تطبيق معالجة OpenCV التكيفية وتصحيح الميل — يمكنك الآن الضغط على إعادة المعالجة"
                : "Applied OpenCV adaptive recovery preset & deskew",
            );
          }}
          onStartManualCrop={() => {
            if (viewMode === "slider") setViewMode("processed");
            setDrawMode("crop");
            toast.info(
              lang === "ar"
                ? "اسحب مستطيلاً فوق منطقة النقش في الصورة لقصها ثم أعد المعالجة"
                : "Drag a rectangle over the carved area on the stone image",
            );
          }}
          onContinuePartial={() => handleRunAnalysis(true, { forceContinuePartial: true })}
          onDismiss={() => setRecoveryAnalysis(null)}
        />
      )}

      {/* Non-Inscription Gate / Safe Pipeline Error Box (never discards image or partial OCR) */}
      {!recoveryAnalysis && (nonInscriptionAlert || stepError) && (
        <div className="rounded-2xl border border-red-500/40 bg-red-950/35 p-3.5 text-xs text-red-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <div className="space-y-2 flex-1">
            <p className="leading-relaxed">{nonInscriptionAlert || stepError}</p>
            {lastFailureMeta?.refunded && (
              <div className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                <span>
                  {lang === "ar"
                    ? "تم حفظ الصورة واسترجاع الحصة تلقائياً"
                    : lang === "fr"
                    ? "Image conservée · Quota remboursé automatiquement"
                    : "Image preserved · Quota refunded automatically"}
                </span>
              </div>
            )}
            {lastFailureMeta?.preservedPartialOcr && (
              <p className="text-[11px] text-[#FFD36B]">
                {lang === "ar"
                  ? "تم الاحتفاظ بنتيجة القراءة الأولية (OCR) المستخرجة في المختبر."
                  : lang === "fr"
                  ? "Les résultats OCR initiaux réussis ont été conservés dans le laboratoire."
                  : "Successful initial OCR results were preserved in the lab."}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {blockedActionPath && (
                <button
                  type="button"
                  onClick={() => navigate(blockedActionPath || "/subscriptions")}
                  className="underline font-semibold text-[#F3DDAA]"
                >
                  {lang === "ar" ? "الانتقال إلى الباقات والاشتراكات" : lang === "fr" ? "Voir les abonnements" : "View Subscriptions"}
                </button>
              )}
              {lastFailureMeta?.retryable && originalImage && !isBusy && (
                <button
                  type="button"
                  onClick={() => handleRunAnalysis(true)}
                  className="px-3 py-1.5 rounded-lg border border-[#FFD36B]/45 bg-[#302014] hover:bg-[#3e2919] text-[#FFD36B] font-bold text-[11px] inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>{lang === "ar" ? "إعادة محاولة التحليل" : lang === "fr" ? "Réessayer l'analyse" : "Retry Analysis"}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* AI Execution CTA */}
      <div className="epigraphi-glass-gold p-3.5 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#B5A58E] flex items-center gap-1.5">
            <Crown className="w-3.5 h-3.5 text-[#FFD36B]" />
            {lang === "ar" ? "مصدر التحليل:" : lang === "fr" ? "Source du quota :" : "Entitlement:"}
          </span>
          <span className="font-mono font-bold text-[#F3DDAA] tabular-nums">
            {!billingOverview
              ? "—"
              : billingOverview.preferredSource === "subscription_period"
              ? `${lang === "ar" ? "حصة الاشتراك" : "Plan"}: ${billingOverview.activeSubscription?.currentPeriod?.quotaRemaining ?? 0}/${billingOverview.activeSubscription?.currentPeriod?.quotaTotal ?? 0}`
              : billingOverview.preferredSource === "free_trial"
              ? lang === "ar"
                ? "1 ترجمة مجانية (حساب جديد)"
                : lang === "fr"
                ? "1 traduction gratuite"
                : "1 Free Trial Translation"
              : billingOverview.activeSubscription
              ? lang === "ar"
                ? "نفدت حصة هذا الشهر"
                : lang === "fr"
                ? "Quota mensuel épuisé"
                : "Monthly Quota Exhausted"
              : lang === "ar"
              ? "يلزم اشتراك"
              : lang === "fr"
              ? "Abonnement requis"
              : "Subscription Required"}
          </span>
        </div>

        <button
          type="button"
          disabled={!originalImage || isBusy}
          onClick={() => handleRunAnalysis(false)}
          className="gold-cta w-full h-11 rounded-xl text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-40"
        >
          {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          <span>{t("scanner", "analyzeInscription")}</span>
        </button>
      </div>
    </div>
  );

  return (
    <AppShell
      title={t("nav", "lab")}
      subtitle={
        lang === "ar"
          ? "مختبر الذكاء الأثري • تحسين حقيقي، كشف الأضرار، تقسيم الأسطر، وقراءة OCR تفاعلية"
          : "ARCHAEOLOGICAL INTELLIGENCE LAB • Real CV enhancements, damage mapping & Leiden OCR"
      }
    >
      <div
        className={`grid gap-4 ${
          landscapeSplit ? "grid-cols-12 items-start" : "grid-cols-1 landscape:grid-cols-12 lg:grid-cols-12 items-start"
        }`}
      >
        {/* Left / Center Stage */}
        <SectionFadeIn
          className={`space-y-3 ${landscapeSplit ? "col-span-7" : "landscape:col-span-7 lg:col-span-7"}`}
        >
          {/* Mode Switch + Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative inline-flex rounded-xl border border-[#D5A644]/25 bg-[#1B120D]/85 p-1 backdrop-blur-md">
              {(["upload", "camera"] as const).map((tab) => {
                const active = mode === tab;
                const Icon = tab === "upload" ? Upload : Camera;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setMode(tab)}
                    className={`relative flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      active ? "text-[#0B0908]" : "text-[#B5A58E] hover:text-[#FFF8E9]"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="scanner-mode-pill"
                        transition={{ type: "spring", stiffness: 380, damping: 32 }}
                        className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#F3DDAA] via-[#FFD36B] to-[#D5A644] shadow"
                      />
                    )}
                    <Icon className="relative z-10 w-3.5 h-3.5" />
                    <span className="relative z-10">
                      {tab === "upload" ? t("scanner", "uploadPhoto") : t("scanner", "camera")}
                    </span>
                  </button>
                );
              })}
            </div>

            {originalImage && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    navigate("/enhance", {
                      state: {
                        originalUrl: originalImage,
                        enhancedUrl: processedImage ?? originalImage,
                        activeSettings: settings,
                        damageRegions,
                        lineSegments,
                      },
                    })
                  }
                  className="epigraphi-btn-secondary flex items-center gap-1.5 px-3 py-1.5 text-xs disabled:opacity-40"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#FFD36B]" />
                  <span className="hidden sm:inline">{t("scanner", "sendToEnhanceLab")}</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleResetAll}
                  className="flex items-center gap-1 rounded-xl border border-[#D5A644]/20 bg-[#1B120D]/80 px-2.5 py-1.5 text-xs text-[#B5A58E] hover:text-[#FFF8E9] disabled:opacity-40"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{lang === "ar" ? "جديد" : "Reset"}</span>
                </button>
              </div>
            )}
          </div>

          {/* Unified Laboratory Viewport */}
          <LabViewport
            originalUrl={originalImage}
            processedUrl={processedImage}
            mode={mode}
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
            onUploadFile={processUploadedFile}
            onRequestFilePicker={() => fileInputRef.current?.click()}
            drawMode={drawMode}
            onDrawModeChange={setDrawMode}
            onCropDrawn={(box: NormalizedBox) => {
              updateSetting({ crop: box });
              toast.success(lang === "ar" ? "تم تطبيق القص المخصص على نسخة العمل" : "Custom crop applied");
            }}
            onDamageDrawn={(box: NormalizedBox) => {
              const newReg: DamageRegionAnnotation = {
                id: `dmg-man-${Date.now()}`,
                category: "erosion",
                box,
                confidence: 100,
                source: "manual",
                note: "",
              };
              setDamageRegions((prev) => [...prev, newReg]);
              setShowDamageLayer(true);
              setSelectedDamageId(newReg.id);
              setActiveTab("damage");
            }}
            onLineDrawn={(box: NormalizedBox) => {
              const newSeg: LineSegmentEntry = {
                id: `line-man-${Date.now()}`,
                order: lineSegments.length + 1,
                box,
                angleDeg: lineTiltDeg,
                source: "manual",
              };
              setLineSegments((prev) => [...prev, newSeg]);
              setShowLinesLayer(true);
              setSelectedLineId(newSeg.id);
              setActiveTab("lines");
            }}
            damageRegions={damageRegions}
            showDamageLayer={showDamageLayer}
            selectedDamageId={selectedDamageId}
            onSelectDamage={setSelectedDamageId}
            lineSegments={lineSegments}
            showLinesLayer={showLinesLayer}
            selectedLineId={selectedLineId}
            onSelectLine={(id) => {
              setSelectedLineId(id);
              if (id) setActiveTab("lines");
            }}
            ocrTokens={ocrTokens}
            ocrLines={activeAnalysis?.ocrLines ?? []}
            showOcrLayer={showOcrLayer}
            selectedTokenId={selectedTokenId}
            onSelectToken={(tok) => setSelectedTokenId(tok?.id ?? null)}
            detectedRoiBox={recoveryAnalysis?.detectedRoiBox ?? cvDiagnostics?.detectedRoiBox ?? imageQuality?.writingZoneBox ?? null}
            showRoiLayer={showRoiLayer || Boolean(recoveryAnalysis?.detectedRoiBox)}
            isBusy={isBusy}
            busyTitle={
              progressSteps.find((p) => p.key === step)?.label || (lang === "ar" ? "جاري المعالجة..." : "Processing...")
            }
            busySubtitle={
              lang === "ar"
                ? "استخراج النص الأصلي، تصنيف الحروف، والترجمة العلمية الثلاثية."
                : "Extracting original script, token confidence map, and scholarly translations."
            }
            processing={processingEnhancement}
            landscapeSplit={landscapeSplit}
            onToggleLandscapeSplit={() => setLandscapeSplit((v) => !v)}
            cameraContent={
              <div className="relative w-full h-full">
                <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                <div className="absolute inset-8 viewfinder-overlay pointer-events-none" />
                {nearbySite && showSiteContext && (
                  <SiteContextOverlay
                    site={nearbySite}
                    distance={siteDistance!}
                    nearestLandmark={nearestLandmark}
                    landmarkDistance={landmarkDistance}
                    onDismiss={() => setShowSiteContext(false)}
                  />
                )}
                <div className="absolute bottom-4 inset-x-0 flex items-center justify-center gap-3">
                  {cameraActive && (
                    <>
                      <button
                        type="button"
                        onClick={toggleFlash}
                        className={`w-11 h-11 rounded-full border flex items-center justify-center backdrop-blur-md transition-colors ${
                          flashOn
                            ? "bg-[#FFD36B] text-[#0B0908] border-[#FFF8E9]"
                            : "bg-[#0B0908]/75 text-[#FFF8E9] border-[#D5A644]/35 hover:border-[#FFD36B]"
                        }`}
                      >
                        <Flashlight className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={handleCapture}
                        className="relative w-16 h-16 rounded-full border-2 border-[#FFD36B] bg-[#0B0908]/75 p-1 shadow-[0_0_24px_rgba(213,166,68,0.4)] flex items-center justify-center active:scale-95 transition-transform"
                        aria-label="Capture inscription"
                      >
                        <span className="w-full h-full rounded-full gold-cta flex items-center justify-center">
                          <Camera className="w-6 h-6" />
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setFacingMode((f) => (f === "environment" ? "user" : "environment"))}
                        className="w-11 h-11 rounded-full border border-[#D5A644]/35 bg-[#0B0908]/75 text-[#FFF8E9] hover:border-[#FFD36B] flex items-center justify-center backdrop-blur-md"
                        title="Switch camera"
                      >
                        <SwitchCamera className="w-5 h-5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            }
          />

          {/* Mobile Portrait Compact Action Bar (hidden on Landscape & Desktop side-by-side) */}
          {!landscapeSplit && (
            <div className="landscape:hidden lg:hidden space-y-3 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMobileToolsOpen(true)}
                  className="epigraphi-btn-secondary h-11 text-xs font-bold flex items-center justify-center gap-2"
                >
                  <Wrench className="w-4 h-4 text-[#FFD36B]" />
                  <span>{t("lab", "toolsDrawer")}</span>
                </button>

                <button
                  type="button"
                  disabled={!originalImage || isBusy}
                  onClick={() => handleRunAnalysis(false)}
                  className="gold-cta h-11 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-40"
                >
                  {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  <span>{t("scanner", "analyzeInscription")}</span>
                </button>
              </div>
              {renderExecutionCards()}
            </div>
          )}
        </SectionFadeIn>

        {/* Side-by-Side Scrollable Laboratory Panel (Desktop + Mobile Landscape + Toggle) */}
        <SectionFadeIn
          delay={0.04}
          className={`space-y-4 ${
            landscapeSplit
              ? "col-span-5 max-h-[calc(100dvh-7.5rem)] overflow-y-auto pe-1"
              : "hidden landscape:block landscape:col-span-5 lg:block lg:col-span-5 lg:max-h-[calc(100dvh-8.5rem)] landscape:max-h-[calc(100dvh-6.5rem)] overflow-y-auto pe-1"
          }`}
        >
          {renderToolsContent()}
          {renderExecutionCards()}
        </SectionFadeIn>
      </div>

      {/* Portrait Mobile Slide-Up Tools Drawer */}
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
              <div className="flex-1 overflow-y-auto p-3.5">{renderToolsContent()}</div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <canvas ref={canvasRef} className="hidden" />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) processUploadedFile(f);
        }}
      />
    </AppShell>
  );
};

export default Scanner;
