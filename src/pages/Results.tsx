import { useEffect, useMemo, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  Download,
  FolderKanban,
  SlidersHorizontal,
  BookOpen,
  Loader2,
  FlaskConical,
  ZoomIn,
  X,
  Microscope,
  Save,
  BadgeCheck,
  ScanText,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Share2,
  UserCheck,
  MapPin,
  Columns,
  Languages,
  History,
  AlertTriangle,
  Clock,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import AppShell from "@/components/layout/AppShell";
import { SectionFadeIn } from "@/components/layout/PageTransition";
import { useLanguage } from "@/i18n/LanguageContext";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { exportAnalysisPdf } from "@/lib/exportPdf";
import { computeRealConfidenceBreakdown } from "@/lib/epigraphicConfidence";
import { findCoordsForScan } from "@/data/sites";
import {
  reinterpretEpigraphicReading,
  searchMultiSourceCorpora,
} from "@/lib/epigraphiApi";
import { formatEntitlementError } from "@/lib/phase10BillingClient";
import {
  buildDigitalPassportFromScan,
  listUserScans,
  updateScanResearch,
  type AnalysisVersionSnapshot,
  type EdcsReferenceRecord,
  type LineAnnotationEntry,
  type ReadingComparisonEntry,
  type ReadingRevisionEntry,
  type ScanAnalysis,
  type ScanRecord,
} from "@/lib/firestoreStore";
import EpigraphicTranscriptionEditor from "@/components/results/EpigraphicTranscriptionEditor";
import InteractiveLexiconPanel from "@/components/results/InteractiveLexiconPanel";
import MultilingualTranslationPanel from "@/components/results/MultilingualTranslationPanel";
import HistoricalDatingPanel from "@/components/results/HistoricalDatingPanel";
import EdcsReferencesPanel from "@/components/results/EdcsReferencesPanel";
import ReadingComparisonPanel from "@/components/results/ReadingComparisonPanel";
import ConfidenceTransparencyPanel from "@/components/results/ConfidenceTransparencyPanel";

const REPORT_SECTIONS_META: Array<{
  num: number;
  ar: string;
  fr: string;
  en: string;
}> = [
  { num: 1, ar: "1. بطاقة الهوية العلمية ونطاق دعم الخط", fr: "1. Identité du spécimen & support d'écriture", en: "1. Specimen Identity & Script Capability" },
  { num: 2, ar: "2. الصور الأصلية والمحسّنة وتقييم الجودة", fr: "2. Images originale / traitée & qualité", en: "2. Original & Enhanced Stone Images" },
  { num: 3, ar: "3. النص المستخرج الأصلي وتحرير القراءة (OCR & ليدن)", fr: "3. Texte OCR brut & édition scientifique", en: "3. Verbatim OCR & Editable Apparatus" },
  { num: 4, ar: "4. التفريغ العلمي المستقل وتفكيك الرموز", fr: "4. Transcription scientifique & conventions de Leiden", en: "4. Scientific Transcription & Leiden Formalism" },
  { num: 5, ar: "5. الترجمة الحرفية الأمينة للنص", fr: "5. Traduction littérale fidèle", en: "5. Literal Translation" },
  { num: 6, ar: "6. الترجمة التفسيرية السياقية ومصفوفة الطبقات الخمس", fr: "6. Traduction interprétative (5 couches AR/FR/EN)", en: "6. Interpretive Translation & 5-Tier Matrix" },
  { num: 7, ar: "7. التحليل اللغوي والباليوغرافي والمعجم التفاعلي", fr: "7. Analyse linguistique & lexique interactif", en: "7. Linguistic Analysis & Interactive Lexicon" },
  { num: 8, ar: "8. الأعلام والأشخاص والكنى والألقاب (Prosopography)", fr: "8. Personnes, familles & prosopographie", en: "8. Persons, Families & Prosopography" },
  { num: 9, ar: "9. الأماكن والمعالم الجغرافية (تحقق Pleiades)", fr: "9. Lieux & toponymes (vérification Pleiades)", en: "9. Places, Toponyms & Gazetteer Verification" },
  { num: 10, ar: "10. التحليل التاريخي والتأريخ الزمني (٤ درجات إثبات)", fr: "10. Analyse historique & datation chronologique", en: "10. Historical Analysis & Dating" },
  { num: 11, ar: "11. السياق الأثري ونوع المعلم ومادة النقش", fr: "11. Contexte archéologique & support matériel", en: "11. Archaeological & Monumental Context" },
  { num: 12, ar: "12. القراءات البديلة ومقارنة الشواهد وملاحظات الباحث", fr: "12. Lectures alternatives, comparaison & notes", en: "12. Alternative Readings & Researcher Notes" },
  { num: 13, ar: "13. تفصيل الثقة العلمية والقيود وتاريخ الإصدارات", fr: "13. Confiance multi-axes, limites & historique", en: "13. Multi-Axis Confidence & Limitations" },
  { num: 14, ar: "14. البحث المباشر في القواعد العالمية وقائمة المراجع المستقلة", fr: "14. Corpus en ligne & bibliographie indépendante", en: "14. Live Multi-Source Databases & Bibliography" },
];

const ALL_SECTION_NUMS = REPORT_SECTIONS_META.map((s) => s.num);

const Results = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { t, lang } = useLanguage();

  const navState =
    (location.state as {
      scanId?: string;
      scanRecord?: ScanRecord;
      analysis?: ScanAnalysis | null;
      imageUrl?: string | null;
      enhancedImageUrl?: string | null;
    } | null) ?? null;

  const [scanRecord, setScanRecord] = useState<ScanRecord | null>(navState?.scanRecord ?? null);
  const [analysis, setAnalysis] = useState<ScanAnalysis | null>(
    navState?.analysis ?? navState?.scanRecord?.analysis ?? null,
  );
  const [imageUrl, setImageUrl] = useState<string | null>(
    navState?.imageUrl ?? navState?.scanRecord?.image_url ?? null,
  );
  const [enhancedUrl, setEnhancedUrl] = useState<string | null>(
    navState?.enhancedImageUrl ?? navState?.scanRecord?.enhanced_image_url ?? null,
  );
  const [showEnhancedPreview, setShowEnhancedPreview] = useState(
    Boolean(navState?.enhancedImageUrl && navState.enhancedImageUrl !== navState.imageUrl),
  );
  const [loadingInitial, setLoadingInitial] = useState(!navState?.analysis && !navState?.scanRecord);

  // All 14 sections open cleanly by default for direct scholarly inspection, individually collapsible
  const [openSections, setOpenSections] = useState<Set<number>>(() => new Set(ALL_SECTION_NUMS));
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);

  const [manualText, setManualText] = useState(
    navState?.scanRecord?.manual_transcription ??
      navState?.analysis?.ocrOriginalText ??
      navState?.analysis?.diplomatic?.content ??
      "",
  );
  const [researchNotes, setResearchNotes] = useState(navState?.scanRecord?.notes ?? "");
  const [savingNotes, setSavingNotes] = useState(false);
  const [savingEdition, setSavingEdition] = useState(false);
  const [reanalyzing, setReanalyzing] = useState(false);
  const [queryingEdcs, setQueryingEdcs] = useState(false);

  const activeScanId = scanRecord?.id ?? navState?.scanId ?? null;

  useEffect(() => {
    if (analysis || !user) {
      setLoadingInitial(false);
      return;
    }
    let cancelled = false;
    listUserScans(user.id, 1)
      .then((scans) => {
        if (!cancelled && scans.length > 0) {
          const latest = scans[0];
          setScanRecord(latest);
          setAnalysis(latest.analysis);
          setImageUrl(latest.image_url);
          setEnhancedUrl(latest.enhanced_image_url);
          setManualText(
            latest.manual_transcription ??
              latest.analysis?.ocrOriginalText ??
              latest.analysis?.diplomatic?.content ??
              "",
          );
          setResearchNotes(latest.notes ?? "");
        }
      })
      .catch(console.error)
      .finally(() => {
        if (!cancelled) setLoadingInitial(false);
      });

    return () => {
      cancelled = true;
    };
  }, [analysis, user]);

  const copyText = (text: string, id: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    toast.success(t("common", "copied"));
    setTimeout(() => setCopiedId(null), 1800);
  };

  const toggleSection = (num: number) => {
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(num)) next.delete(num);
      else next.add(num);
      return next;
    });
  };

  const expandAll = () => setOpenSections(new Set(ALL_SECTION_NUMS));
  const collapseAll = () => setOpenSections(new Set([1, 3, 5]));

  const ocrOriginalText = useMemo(
    () => (analysis?.ocrOriginalText ?? analysis?.original_text ?? analysis?.diplomatic?.content ?? "").trim(),
    [analysis],
  );

  const edcsRefs = useMemo(
    () => (Array.isArray(analysis?.edcsReferences) ? analysis!.edcsReferences! : []),
    [analysis],
  );

  const confidenceSummary = useMemo(
    () => (analysis ? computeRealConfidenceBreakdown(scanRecord, analysis, edcsRefs) : null),
    [scanRecord, analysis, edcsRefs],
  );

  const charConfidenceDim = confidenceSummary?.dimensions.find((d) => d.key === "characterCertainty");
  const transConfidenceDim = confidenceSummary?.dimensions.find((d) => d.key === "translationConfidence");

  const persistAnalysisPatch = async (
    nextAnalysis: ScanAnalysis,
    extraScanUpdates?: { manualTranscription?: string; notes?: string },
  ) => {
    setAnalysis(nextAnalysis);
    if (!activeScanId) return;
    await updateScanResearch(activeScanId, {
      ...extraScanUpdates,
      analysis: nextAnalysis,
    });
    setScanRecord((prev) =>
      prev
        ? {
            ...prev,
            manual_transcription: extraScanUpdates?.manualTranscription ?? prev.manual_transcription,
            notes: extraScanUpdates?.notes ?? prev.notes,
            analysis: nextAnalysis,
          }
        : prev,
    );
  };

  const handleSaveEdition = async (payload: {
    manualText: string;
    lines: LineAnnotationEntry[];
    summary: string;
  }) => {
    if (!analysis) return;
    setSavingEdition(true);
    try {
      const revision: ReadingRevisionEntry = {
        id: `rev-${Date.now()}`,
        timestamp: new Date().toISOString(),
        authorId: user?.id ?? null,
        authorName: user?.fullName ?? null,
        authorEmail: user?.email ?? null,
        summary: payload.summary,
        text: payload.manualText,
      };
      const prevRevs = Array.isArray(analysis.readingRevisions) ? analysis.readingRevisions : [];
      const nextAnalysis: ScanAnalysis = {
        ...analysis,
        ocrLines: payload.lines,
        readingRevisions: [revision, ...prevRevs].slice(0, 25),
      };
      setManualText(payload.manualText);
      await persistAnalysisPatch(nextAnalysis, { manualTranscription: payload.manualText });
      toast.success(lang === "ar" ? "تم حفظ القراءة وتسجيل المراجعة في السجل" : "Edition & revision saved");
    } catch {
      toast.error(lang === "ar" ? "تعذر حفظ القراءة" : "Failed to save edition");
    } finally {
      setSavingEdition(false);
    }
  };

  const handleReanalyzeReading = async (activeReadingText: string) => {
    if (!analysis || !activeReadingText.trim()) return;
    setReanalyzing(true);
    try {
      const res = await reinterpretEpigraphicReading({
        transcription: activeReadingText,
        ocrOriginalText,
        site: analysis.site,
        region: analysis.provinceOrRegion ?? analysis.region,
        scriptType: analysis.writingSystem ?? analysis.scriptType,
        edcsMatches: edcsRefs.slice(0, 3),
        uiLanguage: lang,
      });

      const revision: ReadingRevisionEntry = {
        id: `rev-ai-${Date.now()}`,
        timestamp: new Date().toISOString(),
        authorId: user?.id ?? null,
        authorName: user?.fullName ?? "Researcher",
        authorEmail: user?.email ?? null,
        summary:
          lang === "ar"
            ? "إعادة تفسير علمي بعد تعديل النص"
            : "Scientific re-interpretation after reading edit",
        text: activeReadingText,
      };
      const newVer: AnalysisVersionSnapshot = {
        versionId: `ver-${Date.now()}`,
        createdAt: new Date().toISOString(),
        engineVersion: analysis.engineVersion || "v3",
        trigger: "manual_reanalysis",
        ocrOriginalText,
        scientificTranscription:
          res.analysisPatch.scientificTranscription ||
          res.analysisPatch.scientific_transcription ||
          activeReadingText,
        overallConfidence: res.analysisPatch.overallConfidence ?? analysis.overallConfidence ?? null,
        verifiedSourcesCount: res.analysisPatch.source_references?.length ?? 0,
      };
      const prevRevs = Array.isArray(analysis.readingRevisions) ? analysis.readingRevisions : [];
      const prevVers = Array.isArray(analysis.analysisVersions) ? analysis.analysisVersions : [];
      const nextAnalysis: ScanAnalysis = {
        ...analysis,
        ...res.analysisPatch,
        lastAnalyzedAt: new Date().toISOString(),
        ocrOriginalText: analysis.ocrOriginalText ?? ocrOriginalText,
        readingRevisions: [revision, ...prevRevs].slice(0, 25),
        analysisVersions: [newVer, ...prevVers].slice(0, 15),
      };
      setManualText(activeReadingText);
      await persistAnalysisPatch(nextAnalysis, { manualTranscription: activeReadingText });
      toast.success(
        lang === "ar"
          ? "تم تحديث الترجمة واللغويات والمصادر على نفس السجل"
          : "Re-interpreted in-place across all 14 sections",
      );
    } catch (err) {
      const formatted = formatEntitlementError(err, lang);
      if (formatted.actionPath) {
        toast.error(formatted.message, {
          action: {
            label: lang === "ar" ? "عرض الباقات" : "Open Plans",
            onClick: () => navigate(formatted.actionPath!),
          },
        });
      } else {
        toast.error(formatted.message);
      }
    } finally {
      setReanalyzing(false);
    }
  };

  const handleQueryEdcs = async (customQuery?: string) => {
    if (!analysis) return;
    setQueryingEdcs(true);
    try {
      const isId = customQuery && /^(?:EDCS-)?\d{1,8}$/i.test(customQuery.trim());
      const res = await searchMultiSourceCorpora({
        edcsId: isId ? customQuery.trim() : undefined,
        catalogId: !isId && customQuery && /^(?:CIL|AE|ILAlg|HD\d)/i.test(customQuery.trim()) ? customQuery.trim() : undefined,
        queryTerms: !isId && customQuery ? customQuery.trim().split(/\s+/) : undefined,
        site: analysis.site,
        transcription: manualText || ocrOriginalText,
      });

      if (!res.reachable && (!res.multiSourceMatches || res.multiSourceMatches.length === 0)) {
        toast.warning(
          lang === "ar"
            ? "تعذر الوصول لقواعد النقوش الحية حالياً؛ تبقى الحالة غير موثقة."
            : "External corpus servers unreachable right now; status remains Unverified.",
        );
        return;
      }

      const accessDate = new Date().toISOString().slice(0, 10);
      const syncedSources = (res.multiSourceMatches || []).slice(0, 8).map((m) => ({
        sourceName: m.sourceName,
        recordTitle: m.title,
        inscriptionId: m.recordId,
        directUrl: m.directUrl,
        accessDate,
        sourceType: (m.matchQuality === "similar_parallel" ? "unconfirmed_similar" : "scientific_database") as
          | "unconfirmed_similar"
          | "scientific_database",
        supportedClaim: `${m.matchQuality} match (${m.matchScore}%)`,
        verificationStatus: (m.matchQuality === "exact"
          ? "verified"
          : m.matchQuality === "partial"
          ? "partial"
          : "needs_verification") as "verified" | "partial" | "needs_verification",
        matchQuality: m.matchQuality,
        rawExcerpt: m.rawText.slice(0, 220),
      }));

      const nextPlaces =
        res.verifiedPlaces && res.verifiedPlaces.length > 0
          ? res.verifiedPlaces.map((vp) => ({
              attestedForm: vp.name,
              ancientName: vp.ancientName,
              modernName: vp.modernName,
              pleiadesId: vp.pleiadesId,
              pleiadesUrl: vp.pleiadesUrl,
              coordinatesVerified: vp.verified,
              lat: vp.verified ? vp.lat : null,
              lon: vp.verified ? vp.lon : null,
              verificationStatus: (vp.verified ? "verified" : "needs_verification") as
                | "verified"
                | "needs_verification",
            }))
          : analysis.places;

      const confirmedCount = (res.multiSourceMatches || []).filter(
        (m) => m.matchQuality === "exact" || m.matchQuality === "partial",
      ).length;

      const nextAnalysis: ScanAnalysis = {
        ...analysis,
        edcsReferences: res.results,
        multiSourceMatches: res.multiSourceMatches ?? analysis.multiSourceMatches,
        source_search_log: res.searchLog ?? analysis.source_search_log,
        source_references: syncedSources.length > 0 ? syncedSources : analysis.source_references,
        places: nextPlaces,
        noConfirmedSourceMatch: confirmedCount === 0,
        verifiedMatch: res.results.some((r) => r.verificationStatus === "verified"),
      };
      await persistAnalysisPatch(nextAnalysis);

      if ((res.multiSourceMatches?.length ?? 0) === 0 && res.results.length === 0) {
        toast.info(
          lang === "ar"
            ? "لم يتم العثور على تطابق موثق كافٍ في المصادر التي تم البحث فيها."
            : "No sufficiently verified match found in the searched corpora.",
        );
      } else {
        toast.success(
          lang === "ar"
            ? `تم استرجاع ${res.multiSourceMatches?.length ?? res.results.length} نتيجة عبر قواعد البيانات`
            : `Retrieved ${res.multiSourceMatches?.length ?? res.results.length} live corpus match(es)`,
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Corpus search failed");
    } finally {
      setQueryingEdcs(false);
    }
  };

  const handleImportEdcsReading = async (rec: EdcsReferenceRecord) => {
    if (!analysis) return;
    const prevList = Array.isArray(analysis.readingComparisons) ? analysis.readingComparisons : [];
    const existingIdx = prevList.findIndex((c) => c.id === rec.edcsId);
    const entry: ReadingComparisonEntry = {
      id: rec.edcsId,
      label: `${rec.edcsId} (${rec.publications[0] || rec.sourceName || "Corpus"})`,
      sourceType: "published_edcs",
      text: rec.rawText,
      reason: rec.place ? `${rec.place}${rec.dating ? ` · ${rec.dating}` : ""}` : "Live Epigraphic Corpus Record",
      sourceRef: rec.url,
      createdAt: new Date().toISOString(),
    };
    const nextList =
      existingIdx >= 0
        ? prevList.map((c, idx) => (idx === existingIdx ? entry : c))
        : [...prevList, entry];

    const nextAnalysis: ScanAnalysis = {
      ...analysis,
      readingComparisons: nextList,
    };
    await persistAnalysisPatch(nextAnalysis);
    toast.success(
      lang === "ar"
        ? `تم استيراد ${rec.edcsId} إلى مقارنة القراءات`
        : `Imported ${rec.edcsId} into reading comparison`,
    );
  };

  const handleSaveComparisonState = async (payload: {
    comparisons: ReadingComparisonEntry[];
    selectedReadingId: string;
    researcherRationale: string;
  }) => {
    if (!analysis) return;
    setSavingEdition(true);
    try {
      const nextAnalysis: ScanAnalysis = {
        ...analysis,
        readingComparisons: payload.comparisons,
        selectedReadingId: payload.selectedReadingId,
        researcherRationale: payload.researcherRationale,
      };
      await persistAnalysisPatch(nextAnalysis);
      toast.success(lang === "ar" ? "تم حفظ المقارنة وتعليل الاختيار" : "Comparison & rationale saved");
    } catch {
      toast.error(lang === "ar" ? "تعذر الحفظ" : "Save failed");
    } finally {
      setSavingEdition(false);
    }
  };

  const handleSaveNotes = async () => {
    if (!activeScanId) {
      toast.info(lang === "ar" ? "افتح السجل في مساحة البحث لحفظ الملاحظات" : "Save record first to persist notes");
      return;
    }
    setSavingNotes(true);
    try {
      await updateScanResearch(activeScanId, { notes: researchNotes });
      setScanRecord((prev) => (prev ? { ...prev, notes: researchNotes } : prev));
      toast.success(t("common", "save"));
    } catch {
      toast.error(lang === "ar" ? "تعذر حفظ الملاحظات" : "Failed to save notes");
    } finally {
      setSavingNotes(false);
    }
  };

  const handleExportPdf = async () => {
    if (!analysis) return;
    setExporting(true);
    try {
      await exportAnalysisPdf({
        analysis,
        scanRecord,
        originalImageUrl: imageUrl,
        enhancedImageUrl: enhancedUrl,
        manualTranscription: manualText || scanRecord?.manual_transcription,
        notes: researchNotes || scanRecord?.notes,
        tags: scanRecord?.tags,
      });
      toast.success(t("results", "exportReport"));
    } catch {
      toast.error(lang === "ar" ? "فشل تصدير ملف PDF" : "PDF export failed");
    } finally {
      setExporting(false);
    }
  };

  const handleShareReportSummary = () => {
    if (!analysis) return;
    const literalTxt = analysis.literal_translation?.[lang] || analysis.translationTiers?.[lang]?.literal || "";
    const interpTxt =
      analysis.interpretive_translation?.[lang] ||
      analysis.translationTiers?.[lang]?.interpretive ||
      analysis.translation?.[lang] ||
      "";
    const summary = [
      `EPIGRAPHI DZ — ${analysis.fragmentId ?? "EP-DZ-SCAN"}`,
      `Script/Language: ${analysis.writingSystem ?? "—"} / ${analysis.languageDetected ?? "—"}`,
      `Site/Period: ${analysis.site ?? "—"} | ${analysis.datingAnalysis?.dateRangeText ?? analysis.estimatedPeriod ?? "—"}`,
      `\nOriginal Text:\n${ocrOriginalText || "—"}`,
      `\nScientific Transcription:\n${analysis.scientific_transcription || analysis.scientificTranscription || "—"}`,
      literalTxt ? `\nLiteral (${lang.toUpperCase()}):\n${literalTxt}` : null,
      interpTxt ? `\nInterpretive (${lang.toUpperCase()}):\n${interpTxt}` : null,
    ]
      .filter(Boolean)
      .join("\n");
    copyText(summary, "share-summary");
  };

  const displayedPhoto = showEnhancedPreview && enhancedUrl ? enhancedUrl : imageUrl;

  const SectionShell = ({
    num,
    icon,
    copyPayload,
    children,
  }: {
    num: number;
    icon?: React.ReactNode;
    copyPayload?: string;
    children: React.ReactNode;
  }) => {
    const meta = REPORT_SECTIONS_META.find((s) => s.num === num)!;
    const isOpen = openSections.has(num);
    return (
      <section
        id={`report-sec-${num}`}
        className="epigraphi-glass overflow-hidden border border-[#D5A644]/22"
      >
        <div className="flex items-center justify-between gap-2 px-4 py-3 bg-[#120D0A]/90 border-b border-[#D5A644]/15">
          <button
            type="button"
            onClick={() => toggleSection(num)}
            className="flex-1 flex items-center gap-2 text-start text-xs sm:text-sm font-bold text-[#FFD36B] hover:text-[#FFF8E9]"
          >
            {icon}
            <span>{meta[lang]}</span>
            <span className="ms-auto text-[#B5A58E]">
              {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </button>
          {copyPayload && copyPayload.trim().length > 0 && (
            <button
              type="button"
              onClick={() => copyText(copyPayload, `sec-${num}`)}
              className="p-1.5 rounded-lg border border-[#D5A644]/20 text-[#B5A58E] hover:text-[#FFD36B]"
              aria-label={`Copy section ${num}`}
            >
              {copiedId === `sec-${num}` ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
        {isOpen && <div className="p-4 sm:p-5 space-y-4">{children}</div>}
      </section>
    );
  };

  return (
    <AppShell
      title={t("results", "analysis")}
      subtitle={
        analysis
          ? `${analysis.fragmentId ?? "EP-DZ"} • ${analysis.site ?? "—"}`
          : lang === "ar"
          ? "التقرير الإبيغرافي العلمي المتكامل (14 قسماً)"
          : "14-Section Scientific Epigraphic Translation & Research Report"
      }
      activeScanContext={analysis as Record<string, unknown> | null}
    >
      {loadingInitial ? (
        <div className="epigraphi-glass p-16 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-[#FFD36B]" />
          <p className="text-xs text-[#B5A58E]">{t("common", "loading")}</p>
        </div>
      ) : !analysis ? (
        <SectionFadeIn className="epigraphi-glass p-10 text-center space-y-4 max-w-xl mx-auto">
          <div className="w-16 h-16 rounded-2xl border border-[#D5A644]/35 bg-[#1B120D] flex items-center justify-center mx-auto">
            <FlaskConical className="w-8 h-8 text-[#FFD36B]" />
          </div>
          <h2 className="font-display text-lg font-bold text-[#FFF8E9]">
            {lang === "ar" ? "لا يوجد تقرير تحليل مفتوح حالياً" : "No Analysis Report Loaded"}
          </h2>
          <p className="text-xs text-[#B5A58E] leading-relaxed">
            {lang === "ar"
              ? "ابدأ برفع أو التقاط صورة نقش في المختبر أو اختر أحد السجلات المحفوظة من مكتبة النقوش لعرض التقرير العلمي الكامل."
              : "Upload or capture an inscription in the Laboratory or open a saved scan from your Library to inspect the full report."}
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate("/scanner")}
              className="gold-cta px-5 py-2.5 rounded-xl text-xs font-bold"
            >
              {t("dashboard", "startAnalysisBtn")}
            </button>
            <button
              type="button"
              onClick={() => navigate("/library")}
              className="epigraphi-btn-secondary px-5 py-2.5 text-xs"
            >
              {t("nav", "library")}
            </button>
          </div>
        </SectionFadeIn>
      ) : (
        <div className="space-y-4">
          {(analysis.classification === "weathered_inscription" ||
            analysis.classification === "illegible_inscription" ||
            analysis.classification === "uncertain" ||
            (analysis.selectedRecoveryVariant && analysis.selectedRecoveryVariant !== "primary")) && (
            <SectionFadeIn className="rounded-2xl border border-amber-400/45 bg-[#1B140C]/90 px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-[#FFD36B] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-[#FFD36B]">
                    {analysis.classification === "illegible_inscription"
                      ? lang === "ar"
                        ? "معاينة جزئية لنقش حجري متعذّر القراءة حالياً"
                        : "Partial Inspection — Heavily Weathered / Illegible Stone"
                      : analysis.classification === "uncertain"
                      ? lang === "ar"
                        ? "تحليل أولي لعلامات غير محسومة — يلزم مراجعة باحث"
                        : "Preliminary Uncertain Markings — Specialist Review Required"
                      : lang === "ar"
                      ? "نقش متآكل — تم فصل الحروف المؤكدة عن الثغرات [---]"
                      : "Weathered Inscription — Confirmed text separated from [---] lacunae"}
                  </p>
                  <p className="text-[11px] text-[#E6DCC8]">
                    {lang === "ar"
                      ? "لم يتم تخمين أي حرف مفقود؛ تُميَّز الأجزاء التالفة بوضوح عبر [---] أو [غير مقروء]."
                      : "No missing letters were fabricated; illegible areas remain explicitly bracketed as [---]."}
                  </p>
                </div>
              </div>
              {analysis.selectedRecoveryVariant && (
                <span className="rounded-lg border border-[#D5A644]/35 bg-[#0B0908]/80 px-2.5 py-1 text-[10px] font-mono text-[#F3DDAA]">
                  Recovery: {analysis.selectedRecoveryVariant}
                </span>
              )}
            </SectionFadeIn>
          )}

          {/* Action Header & 14-Section Navigator */}
          <SectionFadeIn className="epigraphi-glass-gold p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h2 className="text-base sm:text-lg font-bold text-[#F3DDAA] flex items-center gap-2">
                  <ScanText className="w-5 h-5 text-[#FFD36B]" />
                  <span>
                    {lang === "ar" ? "التقرير الإبيغرافي العلمي الشامل" : "Complete Scientific Epigraphic Report"}
                  </span>
                </h2>
                {analysis.lastAnalyzedAt && (
                  <p className="text-[11px] text-[#B5A58E] flex items-center gap-1.5">
                    <Clock className="w-3 h-3" />
                    <span>
                      {lang === "ar" ? "آخر تحليل علمي:" : "Last analyzed:"}{" "}
                      <span className="font-mono">{analysis.lastAnalyzedAt.slice(0, 16).replace("T", " ")} UTC</span>
                    </span>
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      navigate("/scanner", {
                        state: {
                          preloadedImage: imageUrl,
                          enhancedImage: enhancedUrl ?? imageUrl,
                          activeSettings: scanRecord?.enhanced_settings,
                          damageRegions: analysis.damageRegions,
                          lineSegments: analysis.lineSegments,
                          scanId: activeScanId ?? undefined,
                          analysis,
                          manualTranscription: manualText,
                          notes: researchNotes,
                        },
                      })
                    }
                    className="px-3 py-2 rounded-xl border border-[#D5A644]/35 bg-[#1B120D]/80 text-xs font-bold text-[#F3DDAA] hover:border-[#FFD36B] flex items-center gap-1.5"
                  >
                    <Microscope className="w-3.5 h-3.5 text-[#FFD36B]" />
                    <span>{t("phase3", "returnToLab")}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const fallbackScan: ScanRecord = scanRecord ?? {
                      id: activeScanId ?? `temp-${Date.now()}`,
                      user_id: user?.id ?? "",
                      title: analysis.fragmentId ?? "EP-DZ-SCAN",
                      script_type: analysis.writingSystem ?? analysis.scriptType ?? null,
                      fragment_id: analysis.fragmentId ?? null,
                      region: analysis.provinceOrRegion ?? analysis.region ?? null,
                      site: analysis.site ?? null,
                      confidence: analysis.overallConfidence ?? null,
                      image_url: imageUrl,
                      enhanced_image_url: enhancedUrl,
                      enhanced_settings: null,
                      folder_id: null,
                      notes: researchNotes || null,
                      tags: [],
                      manual_transcription: manualText || null,
                      ocr_versions: [],
                      analysis,
                      analysis_status: "analyzed",
                      source_reliability: analysis.sourceReliability ?? "medium",
                      created_at: new Date().toISOString(),
                      updated_at: new Date().toISOString(),
                    };
                    const coords = findCoordsForScan(fallbackScan);
                    navigate("/passport", {
                      state: { passport: buildDigitalPassportFromScan(fallbackScan, coords) },
                    });
                  }}
                  className="px-3 py-2 rounded-xl border border-[#D5A644]/35 bg-[#1B120D]/80 text-xs font-bold text-[#F3DDAA] hover:border-[#FFD36B] flex items-center gap-1.5"
                >
                  <BadgeCheck className="w-3.5 h-3.5 text-[#FFD36B]" />
                  <span>{t("nav", "passport")}</span>
                </button>
                <button
                  type="button"
                  onClick={handleShareReportSummary}
                  className="px-3 py-2 rounded-xl border border-[#D5A644]/35 bg-[#1B120D]/80 text-xs font-bold text-[#F3DDAA] hover:border-[#FFD36B] flex items-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5 text-[#FFD36B]" />
                  <span>{lang === "ar" ? "نسخ الملخص" : lang === "fr" ? "Partager" : "Copy Summary"}</span>
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={handleExportPdf}
                  className="gold-cta px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
                >
                  {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  <span>{t("results", "exportReport")}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#D5A644]/15">
              <div className="flex flex-wrap gap-1">
                {REPORT_SECTIONS_META.map((sec) => (
                  <button
                    key={sec.num}
                    type="button"
                    onClick={() => {
                      setOpenSections((prev) => new Set(prev).add(sec.num));
                      document.getElementById(`report-sec-${sec.num}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    className="px-2 py-1 rounded-md border border-[#D5A644]/20 bg-[#0B0908]/80 text-[10px] font-mono text-[#F3DDAA] hover:border-[#FFD36B]"
                  >
                    §{sec.num}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <button type="button" onClick={expandAll} className="text-[#FFD36B] underline">
                  {lang === "ar" ? "توسيع الكل" : lang === "fr" ? "Tout ouvrir" : "Expand All"}
                </button>
                <span className="text-[#B5A58E]">·</span>
                <button type="button" onClick={collapseAll} className="text-[#B5A58E] hover:text-[#FFF8E9] underline">
                  {lang === "ar" ? "طي التقرير" : lang === "fr" ? "Réduire" : "Collapse"}
                </button>
              </div>
            </div>
          </SectionFadeIn>

          {/* SECTION 1: Specimen Identity & Script Capability */}
          <SectionShell
            num={1}
            icon={<ScanText className="w-4 h-4 text-[#FFD36B]" />}
            copyPayload={`${analysis.fragmentId ?? ""} | ${analysis.writingSystem ?? ""} | ${analysis.site ?? ""}`}
          >
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
              <div className="rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/20 p-3">
                <span className="text-[10px] text-[#B5A58E] block">{lang === "ar" ? "معرف النقش" : "Specimen ID"}</span>
                <span className="font-mono font-bold text-[#F3DDAA]">{analysis.fragmentId ?? "—"}</span>
              </div>
              <div className="rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/20 p-3">
                <span className="text-[10px] text-[#B5A58E] block">{lang === "ar" ? "الخط واللغة" : "Script & Language"}</span>
                <span className="font-semibold text-[#FFF8E9]">
                  {analysis.writingSystem ?? analysis.scriptType ?? "—"}
                  {analysis.languageDetected ? ` · ${analysis.languageDetected}` : ""}
                </span>
              </div>
              <div className="rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/20 p-3">
                <span className="text-[10px] text-[#B5A58E] block">{lang === "ar" ? "التأريخ التقديري" : "Chronology"}</span>
                <span className="font-semibold text-[#FFF8E9]">
                  {analysis.datingAnalysis?.dateRangeText ?? analysis.estimatedPeriod ?? "—"}
                </span>
              </div>
              <div className="rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/20 p-3">
                <span className="text-[10px] text-[#B5A58E] block">{lang === "ar" ? "الموقع والولاية" : "Site & Province"}</span>
                <span className="font-semibold text-[#FFF8E9] truncate block">
                  {analysis.site ?? "—"} · {analysis.provinceOrRegion ?? analysis.region ?? "—"}
                </span>
              </div>
              <div className="rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/20 p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-[#B5A58E]">{lang === "ar" ? "الحروف" : "Chars"}</span>
                  <span className="font-mono text-xs font-bold text-[#FFD36B]">
                    {charConfidenceDim?.score != null ? `${charConfidenceDim.score}%` : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-[#B5A58E]">{lang === "ar" ? "الترجمة" : "Trans"}</span>
                  <span className="font-mono text-xs font-bold text-[#F3DDAA]">
                    {transConfidenceDim?.score != null ? `${transConfidenceDim.score}%` : "—"}
                  </span>
                </div>
              </div>
              <div className="rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/20 p-3">
                <span className="text-[10px] text-[#B5A58E] block">{lang === "ar" ? "التوثيق العلمي" : "Verification"}</span>
                <span className="font-semibold text-[#F3DDAA] uppercase text-[11px]">
                  {edcsRefs.some((r) => r.verificationStatus === "verified")
                    ? "Verified Parallel"
                    : analysis.verificationStatus ?? "Needs Verification"}
                </span>
              </div>
            </div>

            {analysis.scriptCapability && (
              <div
                className={`rounded-xl border p-3 text-xs flex flex-wrap items-center justify-between gap-2 ${
                  analysis.scriptCapability.supportLevel === "full"
                    ? "border-emerald-500/30 bg-emerald-950/20 text-emerald-200"
                    : "border-amber-500/35 bg-amber-950/25 text-amber-200"
                }`}
              >
                <span className="font-bold">
                  {analysis.scriptCapability.family} · Support: {analysis.scriptCapability.supportLevel.toUpperCase()} ({analysis.scriptCapability.direction.toUpperCase()})
                </span>
                {analysis.scriptCapability.capabilityNote?.[lang] && (
                  <p className="text-[11px] opacity-90">{analysis.scriptCapability.capabilityNote[lang]}</p>
                )}
              </div>
            )}
          </SectionShell>

          {/* SECTION 2: Original & Enhanced Stone Images */}
          <SectionShell num={2} icon={<BookOpen className="w-4 h-4 text-[#FFD36B]" />}>
            <div className="grid md:grid-cols-12 gap-4 items-center">
              <div className="md:col-span-7 relative rounded-2xl overflow-hidden border border-[#D5A644]/32 bg-[#0B0908] h-56 sm:h-64">
                {displayedPhoto ? (
                  <img
                    src={displayedPhoto}
                    alt="Analyzed inscription"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#B5A58E]">
                    <BookOpen className="w-10 h-10" />
                  </div>
                )}

                {enhancedUrl && enhancedUrl !== imageUrl && (
                  <div className="absolute top-3 start-3 inline-flex rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/35 p-0.5 backdrop-blur-md text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => setShowEnhancedPreview(false)}
                      className={`px-2 py-1 rounded-lg ${!showEnhancedPreview ? "bg-[#FFD36B] text-[#0B0908]" : "text-[#F3DDAA]"}`}
                    >
                      {t("scanner", "original")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowEnhancedPreview(true)}
                      className={`px-2 py-1 rounded-lg ${showEnhancedPreview ? "bg-[#FFD36B] text-[#0B0908]" : "text-[#F3DDAA]"}`}
                    >
                      {t("scanner", "enhanced")}
                    </button>
                  </div>
                )}

                {displayedPhoto && (
                  <button
                    type="button"
                    onClick={() => setZoomOpen(true)}
                    className="absolute bottom-3 start-3 p-2 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/40 text-[#F3DDAA] hover:border-[#FFD36B]"
                    aria-label="Zoom inscription image"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="md:col-span-5 space-y-2.5 text-xs">
                {analysis.imageQualityAssessment ? (
                  <div className="rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/20 p-3.5 space-y-2">
                    <div className="flex items-center justify-between font-bold text-[#F3DDAA]">
                      <span>{lang === "ar" ? "تقييم جودة الصورة" : "Image Quality Telemetry"}</span>
                      <span className="font-mono text-[#FFD36B]">{analysis.imageQualityAssessment.score}/100</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[#B5A58E]">
                      <span>Resolution: {analysis.imageQualityAssessment.naturalWidth}×{analysis.imageQualityAssessment.naturalHeight}</span>
                      <span>Sharpness: {analysis.imageQualityAssessment.sharpnessScore}%</span>
                      <span>Contrast: {analysis.imageQualityAssessment.contrastScore}%</span>
                      <span>Tilt: {analysis.imageQualityAssessment.estimatedTiltDeg}°</span>
                    </div>
                  </div>
                ) : (
                  <p className="text-[#B5A58E]">
                    {lang === "ar"
                      ? "الصورة الأصلية محفوظة دون تعديل مع النسخة المحسّنة للمقارنة."
                      : "Untouched original photo preserved alongside laboratory enhancement."}
                  </p>
                )}
              </div>
            </div>
          </SectionShell>

          {/* SECTION 3: Verbatim OCR Text & Editable Scientific Apparatus */}
          <SectionShell
            num={3}
            icon={<ScanText className="w-4 h-4 text-[#FFD36B]" />}
            copyPayload={ocrOriginalText}
          >
            <EpigraphicTranscriptionEditor
              lang={lang}
              ocrOriginalText={ocrOriginalText}
              manualTranscription={manualText}
              lines={analysis.ocrLines ?? []}
              tokens={analysis.ocrTokens ?? []}
              revisions={analysis.readingRevisions ?? []}
              engineVersion={analysis.engineVersion}
              canPersist={Boolean(activeScanId)}
              saving={savingEdition}
              reanalyzing={reanalyzing}
              onSaveEdition={handleSaveEdition}
              onReanalyzeReading={handleReanalyzeReading}
              onCopy={copyText}
              copiedKey={copiedId}
            />
          </SectionShell>

          {/* SECTION 4: Independent Scientific Transcription & Leiden Formalism */}
          <SectionShell
            num={4}
            icon={<Columns className="w-4 h-4 text-[#FFD36B]" />}
            copyPayload={analysis.scientific_transcription || analysis.scientificTranscription || analysis.expanded?.content || ""}
          >
            <div className="grid md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 p-3.5 space-y-1.5">
                <span className="text-[11px] font-bold text-[#F3DDAA] block">
                  {lang === "ar" ? "التفريغ الدبلوماسي (حسب الأسطر)" : lang === "fr" ? "Transcription diplomatique" : "Diplomatic Rendering"}
                </span>
                <p className="font-mono text-sm text-[#FFF8E9] whitespace-pre-wrap" dir="ltr">
                  {analysis.diplomatic?.content || ocrOriginalText || "—"}
                </p>
              </div>
              <div className="rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 p-3.5 space-y-1.5">
                <span className="text-[11px] font-bold text-[#FFD36B] block">
                  {lang === "ar" ? "التفريغ العلمي الموسّع (Leiden)" : lang === "fr" ? "Édition scientifique développée" : "Expanded Scientific Edition (Leiden)"}
                </span>
                <p className="font-mono text-sm text-[#FFF8E9] whitespace-pre-wrap" dir="ltr">
                  {analysis.scientific_transcription || analysis.scientificTranscription || analysis.expanded?.content || "—"}
                </p>
              </div>
            </div>

            {analysis.epigraphicBreakdown && (
              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-[#0B0908]/80 border border-emerald-500/25 p-3 space-y-1">
                  <span className="text-[10px] font-bold text-emerald-300">
                    {lang === "ar" ? "حروف وكلمات مؤكدة" : "Confirmed Characters"}
                  </span>
                  <p className="font-mono text-[#FFF8E9] whitespace-pre-wrap" dir="ltr">
                    {analysis.epigraphicBreakdown.confirmedText || analysis.normalized?.content || "—"}
                  </p>
                </div>
                <div className="rounded-xl bg-[#0B0908]/80 border border-amber-500/25 p-3 space-y-1">
                  <span className="text-[10px] font-bold text-amber-300">
                    {lang === "ar" ? "مواضع غير مؤكدة أو مفقودة [---]" : "Uncertain / Lost / Restored [---]"}
                  </span>
                  <p className="font-mono text-[#FFF8E9] whitespace-pre-wrap" dir="ltr">
                    {[analysis.epigraphicBreakdown.uncertainReadings, analysis.epigraphicBreakdown.missingOrRestored]
                      .filter(Boolean)
                      .join("\n") || "—"}
                  </p>
                </div>
              </div>
            )}
          </SectionShell>

          {/* SECTION 5: Strict Literal Translation (Isolated from Interpretive & Mixed Langs) */}
          <SectionShell
            num={5}
            icon={<Languages className="w-4 h-4 text-[#FFD36B]" />}
            copyPayload={
              analysis.literal_translation?.[lang] ||
              analysis.translationTiers?.[lang]?.literal ||
              ""
            }
          >
            <div
              className="rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 p-4 space-y-2"
              dir={lang === "ar" ? "rtl" : "ltr"}
            >
              <p className="text-sm text-[#FFF8E9] leading-relaxed whitespace-pre-wrap">
                {analysis.literal_translation?.[lang] ||
                  analysis.translationTiers?.[lang]?.literal ||
                  (lang === "ar"
                    ? "لم يتوفر نص حرفي منفصل لهذه اللغة."
                    : lang === "fr"
                    ? "Traduction littérale indisponible pour cette langue."
                    : "No separate literal translation available for this language.")}
              </p>
            </div>
          </SectionShell>

          {/* SECTION 6: Interpretive Translation & 5-Tier Matrix */}
          <SectionShell
            num={6}
            icon={<Languages className="w-4 h-4 text-[#FFD36B]" />}
            copyPayload={
              analysis.interpretive_translation?.[lang] ||
              analysis.translation?.[lang] ||
              ""
            }
          >
            <MultilingualTranslationPanel
              lang={lang}
              originalText={manualText || ocrOriginalText}
              baseTranslation={analysis.translation}
              literalTranslation={analysis.literal_translation}
              interpretiveTranslation={analysis.interpretive_translation}
              translationNotes={analysis.translationNotes}
              translationTiers={analysis.translationTiers}
              onCopy={copyText}
              copiedKey={copiedId}
            />
          </SectionShell>

          {/* SECTION 7: Linguistic Analysis & Interactive Lexicon */}
          <SectionShell num={7} icon={<BookOpen className="w-4 h-4 text-[#FFD36B]" />}>
            {analysis.linguistic_analysis && (
              <div className="grid md:grid-cols-2 gap-3 text-xs" dir={lang === "ar" ? "rtl" : "ltr"}>
                {[
                  {
                    key: "scriptAndDialect",
                    label: lang === "ar" ? "الخط واللهجة" : lang === "fr" ? "Écriture & dialecte" : "Script & Dialect",
                    val: analysis.linguistic_analysis.scriptAndDialect?.[lang],
                  },
                  {
                    key: "grammarAndSyntax",
                    label: lang === "ar" ? "البنية النحوية والصرفية" : lang === "fr" ? "Grammaire & syntaxe" : "Grammar & Syntax",
                    val: analysis.linguistic_analysis.grammarAndSyntax?.[lang],
                  },
                  {
                    key: "vocabularyAndFormulas",
                    label: lang === "ar" ? "المفردات والصيغ الإبيغرافية" : lang === "fr" ? "Vocabulaire & formules" : "Vocabulary & Formulas",
                    val: analysis.linguistic_analysis.vocabularyAndFormulas?.[lang],
                  },
                  {
                    key: "paleographicFeatures",
                    label: lang === "ar" ? "السمات الباليوغرافية" : lang === "fr" ? "Paléographie" : "Paleographic Features",
                    val: analysis.linguistic_analysis.paleographicFeatures?.[lang],
                  },
                ]
                  .filter((item) => item.val)
                  .map((item) => (
                    <div key={item.key} className="rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/20 p-3 space-y-1">
                      <span className="text-[11px] font-bold text-[#F3DDAA] block">{item.label}</span>
                      <p className="text-[#FFF8E9] leading-relaxed">{item.val}</p>
                    </div>
                  ))}
              </div>
            )}

            <InteractiveLexiconPanel
              lang={lang}
              activeText={manualText || ocrOriginalText}
              aiLexiconEntries={analysis.lexiconEntries ?? []}
            />
          </SectionShell>

          {/* SECTION 8: Persons, Families & Prosopography */}
          <SectionShell num={8} icon={<UserCheck className="w-4 h-4 text-[#FFD36B]" />}>
            {analysis.persons && analysis.persons.length > 0 ? (
              <div className="grid md:grid-cols-2 gap-3 text-xs">
                {analysis.persons.map((person, i) => (
                  <div key={i} className="rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-[#FFF8E9] text-sm">{person.expandedName}</span>
                        <span className="font-mono text-[11px] text-[#FFD36B] block" dir="ltr">
                          {person.attestedForm}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                          person.historicalMatchStatus === "confirmed"
                            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                            : person.historicalMatchStatus === "unconfirmed_homonym"
                            ? "border-rose-500/40 bg-rose-500/15 text-rose-200"
                            : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                        }`}
                      >
                        {person.historicalMatchStatus}
                      </span>
                    </div>
                    {person.titles && person.titles.length > 0 && (
                      <p className="text-[11px] text-[#D5A644]">{person.titles.join(" · ")}</p>
                    )}
                    {person.historicalNote?.[lang] && (
                      <p className="text-[#E4D5BD] leading-relaxed">{person.historicalNote[lang]}</p>
                    )}
                    <p className="font-mono text-[10px] text-[#B5A58E]" dir="ltr">
                      “{person.evidenceExcerpt}” {person.supportingSource ? `— ${person.supportingSource}` : ""}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#B5A58E]">
                {lang === "ar"
                  ? "لا توجد أسماء شخصيات تاريخية محددة وموثقة في القراءة الحالية."
                  : "No distinct prosopographic personal entries confirmed in this reading."}
              </p>
            )}
          </SectionShell>

          {/* SECTION 9: Places, Toponyms & Pleiades Gazetteer Verification */}
          <SectionShell num={9} icon={<MapPin className="w-4 h-4 text-[#FFD36B]" />}>
            {analysis.places && analysis.places.length > 0 ? (
              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                {analysis.places.map((pl, i) => (
                  <div key={i} className="rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#FFF8E9]">
                        {pl.ancientName} {pl.modernName ? `(${pl.modernName})` : ""}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono border ${
                          pl.coordinatesVerified
                            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                            : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                        }`}
                      >
                        {pl.coordinatesVerified ? "Pleiades Verified" : "Unverified Coords"}
                      </span>
                    </div>
                    {pl.regionOrProvince && <p className="text-[#B5A58E]">{pl.regionOrProvince}</p>}
                    {pl.coordinatesVerified && pl.lat !== null && pl.lon !== null ? (
                      <p className="font-mono text-[#FFD36B]">
                        {pl.lat}, {pl.lon}{" "}
                        {pl.pleiadesUrl && (
                          <a href={pl.pleiadesUrl} target="_blank" rel="noopener noreferrer" className="underline ms-2">
                            Pleiades #{pl.pleiadesId}
                          </a>
                        )}
                      </p>
                    ) : (
                      <p className="text-[11px] text-amber-300">
                        {lang === "ar"
                          ? "الإحداثيات الجغرافية غير موثقة من Pleiades — لا يتم افتراض إحداثيات."
                          : "Coordinates unverified via Gazetteer API (not fabricated)."}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#B5A58E]">
                {lang === "ar"
                  ? "لم يُحدد اسم مكان جغرافي موثق في هذا النقش."
                  : "No verified toponym or coordinates confirmed yet."}
              </p>
            )}
          </SectionShell>

          {/* SECTION 10: Historical Analysis, Facts vs Hypotheses & Dating */}
          <SectionShell num={10} icon={<History className="w-4 h-4 text-[#FFD36B]" />}>
            <HistoricalDatingPanel
              lang={lang}
              entities={analysis.historicalEntities}
              datingAnalysis={analysis.datingAnalysis}
              estimatedPeriod={analysis.estimatedPeriod}
              confirmedFacts={analysis.confirmedFactsLocalized?.[lang] || analysis.confirmedFacts}
              scholarlyHypotheses={analysis.scholarlyHypothesesLocalized?.[lang] || analysis.scholarlyHypotheses}
              historicalSignificance={analysis.historicalSignificance}
              aiCommentary={analysis.historicalCommentary?.[lang] || analysis.aiCommentary}
            />
          </SectionShell>

          {/* SECTION 11: Archaeological & Monumental Context */}
          <SectionShell num={11} icon={<FlaskConical className="w-4 h-4 text-[#FFD36B]" />}>
            {analysis.archaeological_context ? (
              <div className="space-y-3 text-xs" dir={lang === "ar" ? "rtl" : "ltr"}>
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {[
                    { k: lang === "ar" ? "نوع المعلم" : "Monument Type", v: analysis.archaeological_context.monumentType?.[lang] },
                    { k: lang === "ar" ? "مادة النقش" : "Material", v: analysis.archaeological_context.material?.[lang] },
                    { k: lang === "ar" ? "التصنيف الإبيغرافي" : "Genre", v: analysis.archaeological_context.epigraphicGenre?.[lang] },
                    { k: lang === "ar" ? "الدور المعماري" : "Role", v: analysis.archaeological_context.architecturalRole?.[lang] },
                  ]
                    .filter((item) => item.v)
                    .map((item, i) => (
                      <div key={i} className="rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/20 p-3">
                        <span className="text-[10px] text-[#B5A58E] block">{item.k}</span>
                        <span className="font-bold text-[#FFF8E9]">{item.v}</span>
                      </div>
                    ))}
                </div>
                {analysis.archaeological_context.summary?.[lang] && (
                  <p className="rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/20 p-3.5 text-[#F3DDAA] leading-relaxed">
                    {analysis.archaeological_context.summary[lang]}
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#B5A58E]">
                {analysis.historicalSignificance ||
                  (lang === "ar" ? "السياق الأثري المفصل قيد الاستكمال." : "Detailed archaeological context pending full review.")}
              </p>
            )}
          </SectionShell>

          {/* SECTION 12: Alternative Readings, Reading Comparison & Researcher Notes */}
          <SectionShell num={12} icon={<Columns className="w-4 h-4 text-[#FFD36B]" />}>
            {analysis.alternativeReadingsLocalized?.[lang] &&
              analysis.alternativeReadingsLocalized[lang].length > 0 && (
                <div className="rounded-xl bg-[#0B0908]/80 border border-amber-500/30 p-3.5 text-xs space-y-1">
                  <span className="font-bold text-amber-300 block">
                    {lang === "ar" ? "القراءات البديلة المقترحة:" : "Alternative Scholarly Readings:"}
                  </span>
                  <ul className="list-disc list-inside text-[#FFF8E9] space-y-1">
                    {analysis.alternativeReadingsLocalized[lang].map((alt, i) => (
                      <li key={i}>{alt}</li>
                    ))}
                  </ul>
                </div>
              )}

            <ReadingComparisonPanel
              lang={lang}
              ocrOriginalText={ocrOriginalText}
              researcherText={manualText}
              comparisons={analysis.readingComparisons ?? []}
              selectedReadingId={analysis.selectedReadingId}
              researcherRationale={analysis.researcherRationale ?? ""}
              saving={savingEdition}
              onSaveComparisonState={handleSaveComparisonState}
            />

            <div className="epigraphi-glass p-4 space-y-2.5">
              <h3 className="text-xs font-bold text-[#F3DDAA]">
                {lang === "ar" ? "ملاحظات الباحث الخاصة" : "Private Researcher Notes"}
              </h3>
              <textarea
                value={researchNotes}
                onChange={(e) => setResearchNotes(e.target.value)}
                rows={3}
                placeholder={
                  lang === "ar"
                    ? "دوّن ملاحظات الحفرية، أبعاد الحجر، أو مقارناتك الميدانية..."
                    : "Record field measurements, stone dimensions, or archive observations..."
                }
                className="w-full rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 p-3 text-xs text-[#FFF8E9] placeholder:text-[#B5A58E]/60 focus:outline-none focus:border-[#FFD36B]"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingNotes}
                  onClick={handleSaveNotes}
                  className="gold-cta px-4 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5"
                >
                  {savingNotes ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{t("common", "save")}</span>
                </button>
              </div>
            </div>
          </SectionShell>

          {/* SECTION 13: Multi-Dimensional Confidence, Uncertainties & Version History */}
          <SectionShell num={13} icon={<AlertTriangle className="w-4 h-4 text-[#FFD36B]" />}>
            <ConfidenceTransparencyPanel
              lang={lang}
              scanRecord={scanRecord}
              analysis={analysis}
              edcsReferences={edcsRefs}
            />

            {analysis.analysisVersions && analysis.analysisVersions.length > 0 && (
              <div className="rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/20 p-3.5 space-y-2 text-xs">
                <span className="font-bold text-[#F3DDAA] block">
                  {lang === "ar" ? "سجل نسخ التحليل العلمي" : "Scientific Analysis Version History"}
                </span>
                <div className="space-y-1.5">
                  {analysis.analysisVersions.map((ver) => (
                    <div key={ver.versionId} className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#B5A58E] border-b border-[#D5A644]/10 pb-1">
                      <span className="font-mono text-[#FFF8E9]">{ver.createdAt.slice(0, 19).replace("T", " ")}</span>
                      <span>{ver.trigger}</span>
                      <span>conf: {ver.overallConfidence ?? "—"}%</span>
                      <span>sources: {ver.verifiedSourcesCount ?? 0}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </SectionShell>

          {/* SECTION 14: Live Multi-Source Databases & Independent Bibliography */}
          <SectionShell num={14} icon={<BookOpen className="w-4 h-4 text-[#FFD36B]" />}>
            <EdcsReferencesPanel
              lang={lang}
              activeText={manualText || ocrOriginalText}
              siteHint={analysis.site}
              edcsReferences={edcsRefs}
              multiSourceMatches={analysis.multiSourceMatches}
              sourceSearchLog={analysis.source_search_log}
              sourceReferences={analysis.source_references}
              noConfirmedSourceMatch={analysis.noConfirmedSourceMatch}
              noConfirmedSourceNote={analysis.noConfirmedSourceNote}
              structuredReferences={analysis.referencesStructured}
              legacyReferences={analysis.references}
              queryingEdcs={queryingEdcs}
              onQueryEdcs={handleQueryEdcs}
              onImportEdcsReading={handleImportEdcsReading}
            />
          </SectionShell>

          {/* Bottom Quick Routing Actions */}
          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="button"
              onClick={() =>
                navigate("/research", {
                  state: { scanId: activeScanId, scanRecord, analysis, imageUrl, enhancedUrl },
                })
              }
              className="epigraphi-btn-secondary flex-1 min-w-[200px] h-12 text-xs flex items-center justify-center gap-2"
            >
              <FolderKanban className="w-4 h-4 text-[#FFD36B]" />
              <span>{t("results", "openInResearch")}</span>
            </button>
            {imageUrl && (
              <button
                type="button"
                onClick={() =>
                  navigate("/enhance", {
                    state: { originalUrl: imageUrl, enhancedUrl: enhancedUrl ?? imageUrl, scanId: activeScanId },
                  })
                }
                className="flex-1 min-w-[200px] h-12 rounded-xl border border-[#D5A644]/25 bg-[#1B120D]/85 text-xs font-semibold text-[#FFF8E9] hover:border-[#FFD36B]/55 transition-colors flex items-center justify-center gap-2"
              >
                <SlidersHorizontal className="w-4 h-4 text-[#FFD36B]" />
                <span>{t("scanner", "sendToEnhanceLab")}</span>
              </button>
            )}
          </div>
        </div>
      )}

      <AnimatePresence>
        {zoomOpen && displayedPhoto && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setZoomOpen(false)}
            className="fixed inset-0 z-50 bg-[#0B0908]/95 backdrop-blur-xl flex items-center justify-center p-4"
          >
            <button
              type="button"
              onClick={() => setZoomOpen(false)}
              className="absolute top-4 end-4 p-2.5 rounded-full bg-[#1B120D] border border-[#D5A644]/35 text-[#F3DDAA] hover:border-[#FFD36B]"
            >
              <X className="w-5 h-5" />
            </button>
            <motion.img
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              src={displayedPhoto}
              alt="Zoomed specimen"
              referrerPolicy="no-referrer"
              className="max-h-full max-w-full object-contain rounded-2xl border border-[#D5A644]/30 shadow-2xl"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </AppShell>
  );
};

export default Results;
