import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  BoxSelect,
  Columns2,
  FileText,
  GitCompare,
  Landmark,
  Layers3,
  Scale,
} from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import { SectionFadeIn } from "@/components/layout/PageTransition";
import { useRegisterAssistantContext } from "@/contexts/AssistantContext";
import SpecimenSelectorDrawer from "@/components/compare/SpecimenSelectorDrawer";
import VisualComparisonStage, {
  DEFAULT_PANEL_VIEWPORT,
} from "@/components/compare/VisualComparisonStage";
import LetterByLetterInspector from "@/components/compare/LetterByLetterInspector";
import TextualComparisonWorkspace from "@/components/compare/TextualComparisonWorkspace";
import HistoricalVocabularyMatrix from "@/components/compare/HistoricalVocabularyMatrix";
import SimilarityAndSessionPanel from "@/components/compare/SimilarityAndSessionPanel";
import {
  computeSeparatedSimilarityMetrics,
  edcsToComparisonSpecimen,
  scanToComparisonSpecimen,
} from "@/lib/comparativeEngine";
import { exportComparisonPdf } from "@/lib/exportComparisonPdf";
import {
  deleteComparisonSession,
  listComparisonSessions,
  listUserScans,
  saveComparisonSession,
  type ComparisonLetterAnnotation,
  type ComparisonSessionRecord,
  type ComparisonSpecimenItem,
  type ComparisonVisualSettings,
  type EdcsReferenceRecord,
  type ScanRecord,
  type SimilarityDimensionSnapshot,
} from "@/lib/firestoreStore";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { toast } from "sonner";

type CompareTab = "select" | "visual" | "letters" | "text" | "history" | "metrics";

function createInitialVisualSettings(specimens: ComparisonSpecimenItem[]): ComparisonVisualSettings {
  const panels: ComparisonVisualSettings["panels"] = {};
  for (const sp of specimens) {
    panels[sp.slotId] = { ...DEFAULT_PANEL_VIEWPORT };
  }
  return {
    viewMode: "side_by_side",
    syncZoomPan: true,
    overlayOpacity: 50,
    splitPosition: 50,
    panels,
  };
}

export default function CompareLab() {
  const { user } = useAuth();
  const { lang, dir, t } = useLanguage();
  const location = useLocation();
  const isAr = lang === "ar";

  const [activeTab, setActiveTab] = useState<CompareTab>("select");
  const [savedScans, setSavedScans] = useState<ScanRecord[]>([]);
  const [loadingScans, setLoadingScans] = useState(true);
  const [savedSessions, setSavedSessions] = useState<ComparisonSessionRecord[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);

  // Active comparison session state
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [clientRequestId, setClientRequestId] = useState<string>(() => `cmp-${Date.now().toString(36)}`);
  const [sessionTitle, setSessionTitle] = useState("");
  const [sessionDescription, setSessionDescription] = useState("");
  const [confirmedNotes, setConfirmedNotes] = useState("");
  const [hypotheses, setHypotheses] = useState("");
  const [selectedSpecimens, setSelectedSpecimens] = useState<ComparisonSpecimenItem[]>([]);
  const [visualSettings, setVisualSettings] = useState<ComparisonVisualSettings>(() =>
    createInitialVisualSettings([]),
  );
  const [letterAnnotations, setLetterAnnotations] = useState<ComparisonLetterAnnotation[]>([]);
  const [edcsLinks, setEdcsLinks] = useState<EdcsReferenceRecord[]>([]);

  useRegisterAssistantContext({
    contextType: "compare",
    refId: activeSessionId,
    title: sessionTitle || "Comparative Epigraphy Lab",
    transcription: selectedSpecimens
      .map((s, idx) => `[#${idx + 1} ${s.title}]: ${(s.researcherText || s.ocrText || "").slice(0, 260)}`)
      .join("\n") || null,
    extra: {
      specimenCount: selectedSpecimens.length,
      activeTab,
      edcsCount: edcsLinks.length,
    },
  });

  const [savingSession, setSavingSession] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const loadSessions = useCallback(async (uid: string) => {
    setLoadingSessions(true);
    try {
      const list = await listComparisonSessions(uid);
      setSavedSessions(list);
    } catch (err) {
      console.error("Failed to list comparison sessions:", err);
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    setLoadingScans(true);
    listUserScans(user.id)
      .then((scans) => {
        if (cancelled) return;
        setSavedScans(scans);
        const stateObj = location.state as { preselectScanId?: string } | null;
        const preId = stateObj?.preselectScanId || new URLSearchParams(location.search).get("scanId");
        if (preId) {
          const found = scans.find((s) => s.id === preId);
          if (found) {
            const sp = scanToComparisonSpecimen(found, "library");
            setSelectedSpecimens((prev) => (prev.some((x) => x.scanId === found.id) ? prev : [...prev, sp]));
          }
        }
      })
      .catch((err) => console.error("CompareLab scans load error:", err))
      .finally(() => {
        if (!cancelled) setLoadingScans(false);
      });

    loadSessions(user.id);
    return () => {
      cancelled = true;
    };
  }, [user?.id, location.state, location.search, loadSessions]);

  // Keep panels synced when specimens are added/removed
  useEffect(() => {
    setVisualSettings((prev) => {
      const nextPanels = { ...prev.panels };
      let changed = false;
      for (const sp of selectedSpecimens) {
        if (!nextPanels[sp.slotId]) {
          nextPanels[sp.slotId] = { ...DEFAULT_PANEL_VIEWPORT };
          changed = true;
        }
      }
      return changed ? { ...prev, panels: nextPanels } : prev;
    });
  }, [selectedSpecimens]);

  const separatedMetrics = useMemo(
    () => computeSeparatedSimilarityMetrics(selectedSpecimens, letterAnnotations),
    [selectedSpecimens, letterAnnotations],
  );

  const handleAddSpecimen = (item: ComparisonSpecimenItem) => {
    setSelectedSpecimens((prev) => {
      if (prev.length >= 8) return prev;
      return [...prev, item];
    });
  };

  const handleRemoveSpecimen = (slotId: string) => {
    setSelectedSpecimens((prev) => prev.filter((s) => s.slotId !== slotId));
    setLetterAnnotations((prev) => prev.filter((a) => a.slotId !== slotId));
  };

  const handleUpdateSpecimenText = (slotId: string, newText: string) => {
    setSelectedSpecimens((prev) =>
      prev.map((s) => (s.slotId === slotId ? { ...s, manualTranscription: newText } : s)),
    );
    toast.success(isAr ? "تم تحديث قراءة النص في المقارنة" : "Updated reading in comparison workspace");
  };

  const handleAddEdcsLink = (rec: EdcsReferenceRecord) => {
    setEdcsLinks((prev) => (prev.some((x) => x.edcsId === rec.edcsId) ? prev : [...prev, rec]));
  };

  const handleImportEdcsAsSpecimen = (rec: EdcsReferenceRecord) => {
    if (selectedSpecimens.some((s) => s.edcsId === rec.edcsId)) {
      toast.info(isAr ? "سجل EDCS مضاف بالفعل." : "EDCS record already in workspace.");
      return;
    }
    handleAddSpecimen(edcsToComparisonSpecimen(rec));
    handleAddEdcsLink(rec);
    toast.success(isAr ? `تمت إضافة ${rec.edcsId}` : `Imported ${rec.edcsId}`);
  };

  const handleSaveSession = async () => {
    if (!user?.id) return;
    if (selectedSpecimens.length < 2) {
      toast.error(t("compare", "needTwoSpecimens"));
      return;
    }
    const cleanTitle =
      sessionTitle.trim() ||
      selectedSpecimens
        .slice(0, 2)
        .map((s) => s.title)
        .join(" vs ")
        .slice(0, 180);

    setSavingSession(true);
    try {
      const metricSnapshot: Record<string, SimilarityDimensionSnapshot> = {};
      for (const m of separatedMetrics) {
        metricSnapshot[m.key] = {
          key: m.key,
          score: m.score,
          formulaDesc: m.formulaDesc,
          inputsUsed: m.inputsUsed,
          limitations: m.limitations,
          insufficientDataReason: m.insufficientReasonEn ?? null,
        };
      }

      const savedId = await saveComparisonSession(user.id, {
        sessionId: activeSessionId,
        clientRequestId,
        title: cleanTitle,
        description: sessionDescription.trim() || null,
        language: lang,
        items: selectedSpecimens,
        visualSettings,
        letterAnnotations,
        similarityMetrics: metricSnapshot,
        confirmedNotes: confirmedNotes.trim() || null,
        hypotheses: hypotheses.trim() || null,
        edcsLinks,
      });

      setActiveSessionId(savedId);
      setSessionTitle(cleanTitle);
      toast.success(isAr ? "تم حفظ جلسة المقارنة بأمان في سحابة حسابك" : "Comparison session saved securely");
      await loadSessions(user.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save session");
    } finally {
      setSavingSession(false);
    }
  };

  const handleNewSession = () => {
    setActiveSessionId(null);
    setClientRequestId(`cmp-${Date.now().toString(36)}`);
    setSessionTitle("");
    setSessionDescription("");
    setConfirmedNotes("");
    setHypotheses("");
    setSelectedSpecimens([]);
    setLetterAnnotations([]);
    setEdcsLinks([]);
    setVisualSettings(createInitialVisualSettings([]));
    setActiveTab("select");
  };

  const handleOpenSession = (sess: ComparisonSessionRecord) => {
    setActiveSessionId(sess.id);
    setClientRequestId(sess.clientRequestId || `cmp-${sess.id}`);
    setSessionTitle(sess.title);
    setSessionDescription(sess.description || "");
    setConfirmedNotes(sess.confirmedNotes || "");
    setHypotheses(sess.hypotheses || "");
    setSelectedSpecimens(sess.items || []);
    setLetterAnnotations(sess.letterAnnotations || []);
    setEdcsLinks(sess.edcsLinks || []);
    setVisualSettings(sess.visualSettings || createInitialVisualSettings(sess.items || []));
    toast.success(isAr ? `تم فتح جلسة: ${sess.title}` : `Reopened: ${sess.title}`);
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (!user?.id) return;
    try {
      await deleteComparisonSession(sessionId);
      if (activeSessionId === sessionId) {
        handleNewSession();
      }
      await loadSessions(user.id);
      toast.success(isAr ? "تم حذف جلسة المقارنة" : "Comparison session deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete session");
    }
  };

  const handleExportPdf = async (pdfLang: "ar" | "fr" | "en") => {
    if (selectedSpecimens.length < 2) {
      toast.error(t("compare", "needTwoSpecimens"));
      return;
    }
    setExportingPdf(true);
    try {
      const cleanTitle =
        sessionTitle.trim() ||
        selectedSpecimens
          .slice(0, 2)
          .map((s) => s.title)
          .join(" vs ");
      await exportComparisonPdf({
        title: cleanTitle,
        description: sessionDescription.trim() || null,
        language: pdfLang,
        researcherName: user?.fullName || user?.email || "Researcher",
        createdAt: new Date().toISOString(),
        specimens: selectedSpecimens,
        visualSettings,
        letterAnnotations,
        confirmedNotes: confirmedNotes.trim() || null,
        hypotheses: hypotheses.trim() || null,
        edcsLinks,
      });
      toast.success(isAr ? "تم تصدير تقرير المقارنة PDF بنجاح" : "Comparison PDF report exported");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "PDF export failed");
    } finally {
      setExportingPdf(false);
    }
  };

  const canCompare = selectedSpecimens.length >= 2;

  const tabs: Array<{ id: CompareTab; label: string; icon: React.ComponentType<{ className?: string }>; requiresTwo?: boolean }> = [
    { id: "select", label: t("compare", "selectSpecimens"), icon: Layers3 },
    { id: "visual", label: t("compare", "tabVisual"), icon: Columns2, requiresTwo: true },
    { id: "letters", label: t("compare", "tabLetters"), icon: BoxSelect, requiresTwo: true },
    { id: "text", label: t("compare", "tabText"), icon: FileText, requiresTwo: true },
    { id: "history", label: t("compare", "tabHistory"), icon: Landmark, requiresTwo: true },
    { id: "metrics", label: t("compare", "tabMetrics"), icon: Scale },
  ];

  return (
    <AppShell>
      <div className="min-h-full px-4 sm:px-6 lg:px-8 py-6 max-w-7xl mx-auto space-y-6" dir={dir}>
        {/* Header */}
        <SectionFadeIn className="rounded-3xl bg-gradient-to-br from-[#1B120D]/95 to-[#0B0908]/95 border border-[#D5A644]/30 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 text-[#FFD36B]">
              <GitCompare className="w-5 h-5" />
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                {t("compare", "pageTitle")}
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-[#C7B89D] max-w-2xl">
              {t("compare", "pageSubtitle")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-[#E6DAC3]">
            <span>
              {isAr ? "النقوش النشطة:" : "Active Specimens:"}{" "}
              <strong className="font-mono tabular-nums text-[#FFD36B]">{selectedSpecimens.length}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {isAr ? "جلسات محفوظة:" : "Saved Sessions:"}{" "}
              <strong className="font-mono tabular-nums text-[#FFD36B]">{savedSessions.length}</strong>
            </span>
          </div>
        </SectionFadeIn>

        {/* Responsive Sub-Navigation Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const disabled = Boolean(tab.requiresTwo && !canCompare);
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                disabled={disabled}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 min-h-[40px] ${
                  active
                    ? "bg-gradient-to-r from-[#D5A644] to-[#FFD36B] text-[#0B0908] shadow-lg shadow-[#D5A644]/20"
                    : disabled
                      ? "bg-[#140F0C]/40 text-[#6F624E] border border-white/5 cursor-not-allowed"
                      : "bg-[#140F0C]/90 text-[#E6DAC3] border border-[#D5A644]/25 hover:border-[#FFD36B]/60"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Workspace Stage */}
        {activeTab === "select" && (
          <SpecimenSelectorDrawer
            lang={lang}
            savedScans={savedScans}
            loadingScans={loadingScans}
            selectedSpecimens={selectedSpecimens}
            onAddSpecimen={handleAddSpecimen}
            onRemoveSpecimen={handleRemoveSpecimen}
          />
        )}

        {activeTab === "visual" && canCompare && (
          <VisualComparisonStage
            lang={lang}
            specimens={selectedSpecimens}
            visualSettings={visualSettings}
            onChangeSettings={setVisualSettings}
          />
        )}

        {activeTab === "letters" && canCompare && (
          <LetterByLetterInspector
            lang={lang}
            specimens={selectedSpecimens}
            annotations={letterAnnotations}
            onAddAnnotation={(ann) => setLetterAnnotations((prev) => [...prev, ann])}
            onRemoveAnnotation={(id) =>
              setLetterAnnotations((prev) => prev.filter((a) => a.id !== id))
            }
          />
        )}

        {activeTab === "text" && canCompare && (
          <TextualComparisonWorkspace
            lang={lang}
            specimens={selectedSpecimens}
            onUpdateSpecimenText={handleUpdateSpecimenText}
          />
        )}

        {activeTab === "history" && canCompare && (
          <HistoricalVocabularyMatrix
            lang={lang}
            specimens={selectedSpecimens}
            edcsLinks={edcsLinks}
            onAddEdcsLink={handleAddEdcsLink}
            onImportEdcsAsSpecimen={handleImportEdcsAsSpecimen}
          />
        )}

        {activeTab === "metrics" && (
          <SimilarityAndSessionPanel
            lang={lang}
            metrics={separatedMetrics}
            sessionTitle={sessionTitle}
            onChangeTitle={setSessionTitle}
            sessionDescription={sessionDescription}
            onChangeDescription={setSessionDescription}
            confirmedNotes={confirmedNotes}
            onChangeConfirmedNotes={setConfirmedNotes}
            hypotheses={hypotheses}
            onChangeHypotheses={setHypotheses}
            activeSessionId={activeSessionId}
            savingSession={savingSession}
            exportingPdf={exportingPdf}
            savedSessions={savedSessions}
            loadingSessions={loadingSessions}
            onSaveSession={handleSaveSession}
            onNewSession={handleNewSession}
            onOpenSession={handleOpenSession}
            onDeleteSession={handleDeleteSession}
            onExportPdf={handleExportPdf}
          />
        )}
      </div>
    </AppShell>
  );
}
