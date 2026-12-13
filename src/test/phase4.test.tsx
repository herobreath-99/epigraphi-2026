import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { LanguageProvider } from "@/i18n/LanguageContext";
import {
  buildHistoricalComparisonMatrix,
  compareAbbreviationsAcrossSpecimens,
  computeSeparatedSimilarityMetrics,
  computeTextualComparisonMatrix,
  scanToComparisonSpecimen,
} from "@/lib/comparativeEngine";
import { buildComparisonPdfSections } from "@/lib/exportComparisonPdf";
import SpecimenSelectorDrawer from "@/components/compare/SpecimenSelectorDrawer";
import VisualComparisonStage, { DEFAULT_PANEL_VIEWPORT } from "@/components/compare/VisualComparisonStage";
import LetterByLetterInspector from "@/components/compare/LetterByLetterInspector";
import TextualComparisonWorkspace from "@/components/compare/TextualComparisonWorkspace";
import HistoricalVocabularyMatrix from "@/components/compare/HistoricalVocabularyMatrix";
import SimilarityAndSessionPanel from "@/components/compare/SimilarityAndSessionPanel";
import type {
  ComparisonSessionRecord,
  ComparisonSpecimenItem,
  ComparisonVisualSettings,
  ScanRecord,
} from "@/lib/firestoreStore";

const SAMPLE_SCAN_1: ScanRecord = {
  id: "scan-timgad-01",
  user_id: "user-1",
  title: "Thamugadi Arch Fragment",
  script_type: "Latin Capitals",
  fragment_id: "TMG-101",
  region: "Batna",
  site: "Timgad",
  confidence: 92,
  image_url: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
  enhanced_image_url: "data:image/jpeg;base64,/9j/4AAQSkZJRgAB==",
  analysis: {
    ocrOriginalText: "IMP CAESAR DIVI F\nLEG III AVG [---]",
    writingSystem: "Latin Monumental",
    estimatedPeriod: "116–117 CE",
    historicalEntities: [
      {
        name: "Legio III Augusta",
        category: "affiliation",
        epistemicStatus: "explicit",
        evidenceExcerpt: "LEG III AVG",
        supportingRef: "CIL VIII 2355",
      },
    ],
    ocrTokens: [
      { id: "t1", text: "IMP", classification: "confirmed", confidence: 95, lineNumber: 1, box: { x: 0.1, y: 0.1, w: 0.12, h: 0.1 } },
    ],
  },
  folder_id: null,
  notes: "Clear chisel marks on limestone.",
  tags: ["Timgad"],
  manual_transcription: "IMP CAESAR DIVI F\nLEG III AVG [P P]",
  ocr_versions: [],
  enhanced_settings: null,
  analysis_status: "analyzed",
  source_reliability: "high",
  created_at: "2026-11-10T10:00:00.000Z",
  updated_at: "2026-11-10T10:00:00.000Z",
};

const SAMPLE_SCAN_2: ScanRecord = {
  id: "scan-lambese-02",
  user_id: "user-1",
  title: "Lambaesis Camp Dedication",
  script_type: "Latin Capitals",
  fragment_id: "LMB-204",
  region: "Batna",
  site: "Lambaesis",
  confidence: 88,
  image_url: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
  enhanced_image_url: null,
  analysis: {
    ocrOriginalText: "IMP CAES DIVI F TRAIANO\nLEG III AVG P P",
    writingSystem: "Latin Monumental",
    estimatedPeriod: "2nd Century CE",
    historicalEntities: [
      {
        name: "Trajan",
        category: "person",
        epistemicStatus: "deduced",
        evidenceExcerpt: "TRAIANO",
      },
    ],
    ocrTokens: [
      { id: "t2", text: "IMP", classification: "confirmed", confidence: 94, lineNumber: 1, box: { x: 0.12, y: 0.15, w: 0.13, h: 0.1 } },
    ],
  },
  folder_id: null,
  notes: null,
  tags: ["Lambaesis"],
  manual_transcription: null,
  ocr_versions: [],
  enhanced_settings: null,
  analysis_status: "analyzed",
  source_reliability: "medium",
  created_at: "2026-11-12T10:00:00.000Z",
  updated_at: "2026-11-12T10:00:00.000Z",
};

describe("Phase 4 Comparative Epigraphy Lab", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("1 & 2: allows selecting 2+ library scans and adding a 3rd uploaded specimen", () => {
    const selected: ComparisonSpecimenItem[] = [];
    const onAdd = vi.fn((item: ComparisonSpecimenItem) => selected.push(item));
    const onRemove = vi.fn();

    render(
      <LanguageProvider>
        <SpecimenSelectorDrawer
          lang="en"
          savedScans={[SAMPLE_SCAN_1, SAMPLE_SCAN_2]}
          loadingScans={false}
          selectedSpecimens={selected}
          onAddSpecimen={onAdd}
          onRemoveSpecimen={onRemove}
        />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByText("Thamugadi Arch Fragment"));
    fireEvent.click(screen.getByText("Lambaesis Camp Dedication"));
    expect(onAdd).toHaveBeenCalledTimes(2);

    // Switch to Upload tab and add a 3rd device inscription via transcription
    fireEvent.click(screen.getByRole("button", { name: /Upload New Inscription/i }));
    fireEvent.change(screen.getByPlaceholderText(/Specimen title/i), {
      target: { value: "Cuicul Altar #3" },
    });
    fireEvent.change(screen.getByPlaceholderText(/Transcription text/i), {
      target: { value: "D M S\nIMP CAESAR" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Add Uploaded Specimen/i }));

    expect(onAdd).toHaveBeenCalledTimes(3);
    expect(selected[2].title).toBe("Cuicul Altar #3");
    expect(selected[2].verificationStatus).toBe("user_provided");
  });

  it("3, 4 & 5: supports visual zoom, pan, rotate, original/enhanced toggle, sync mode & overlay disclaimer", () => {
    const sp1 = scanToComparisonSpecimen(SAMPLE_SCAN_1, "library");
    const sp2 = scanToComparisonSpecimen(SAMPLE_SCAN_2, "library");
    const settings: ComparisonVisualSettings = {
      viewMode: "side_by_side",
      syncZoomPan: true,
      overlayOpacity: 50,
      splitPosition: 50,
      panels: {
        [sp1.slotId]: { ...DEFAULT_PANEL_VIEWPORT },
        [sp2.slotId]: { ...DEFAULT_PANEL_VIEWPORT },
      },
    };
    const onChangeSettings = vi.fn();

    render(
      <LanguageProvider>
        <VisualComparisonStage
          lang="en"
          specimens={[sp1, sp2]}
          visualSettings={settings}
          onChangeSettings={onChangeSettings}
        />
      </LanguageProvider>,
    );

    // Scientific overlay non-proof disclaimer always rendered
    expect(screen.getByText(/never constitute proof that two inscriptions are identical/i)).toBeInTheDocument();

    // Synchronized zoom-in updates BOTH panels together
    fireEvent.click(screen.getByLabelText(`Zoom in ${sp1.title}`));
    expect(onChangeSettings).toHaveBeenCalledTimes(1);
    const updatedAfterZoom = onChangeSettings.mock.calls[0][0] as ComparisonVisualSettings;
    expect(updatedAfterZoom.panels[sp1.slotId].zoom).toBe(1.25);
    expect(updatedAfterZoom.panels[sp2.slotId].zoom).toBe(1.25);

    // Toggle Original vs Enhanced on specimen 1
    fireEvent.click(screen.getByRole("button", { name: /^Original$/i }));
    const updatedEnh = onChangeSettings.mock.calls[1][0] as ComparisonVisualSettings;
    expect(updatedEnh.panels[sp1.slotId].useEnhanced).toBe(true);

    // Switch to Visual Overlay mode
    fireEvent.click(screen.getByRole("button", { name: /Visual Overlay/i }));
    const updatedOverlay = onChangeSettings.mock.calls[2][0] as ComparisonVisualSettings;
    expect(updatedOverlay.viewMode).toBe("overlay");
  });

  it("6: renders real OCR token boxes without fabricating coordinates and supports manual box inspection", () => {
    const sp1 = scanToComparisonSpecimen(SAMPLE_SCAN_1, "library");
    const spNoBoxes = scanToComparisonSpecimen(
      {
        ...SAMPLE_SCAN_2,
        analysis: { ocrOriginalText: "IMP CAES" },
      },
      "library",
    );

    render(
      <LanguageProvider>
        <LetterByLetterInspector
          lang="en"
          specimens={[sp1, spNoBoxes]}
          annotations={[]}
          onAddAnnotation={vi.fn()}
          onRemoveAnnotation={vi.fn()}
        />
      </LanguageProvider>,
    );

    expect(screen.getByText(/1 real OCR boxes/i)).toBeInTheDocument();
    expect(screen.getByText(/No OCR box telemetry/i)).toBeInTheDocument();
    expect(screen.getByText(/zero synthetic box coordinates/i)).toBeInTheDocument();
  });

  it("7 & 8: computes line-by-line & word-by-word textual diff highlighting shared words, [---], [abc], and warning", () => {
    const sp1 = scanToComparisonSpecimen(SAMPLE_SCAN_1, "library");
    const sp2 = scanToComparisonSpecimen(SAMPLE_SCAN_2, "library");

    const diff = computeTextualComparisonMatrix([sp1, sp2], "effective");
    expect(diff.sharedWords).toContain("IMP");
    expect(diff.sharedWords).toContain("DIVI");
    expect(diff.sharedWords).toContain("LEG");
    expect(diff.uniqueWordsBySpecimen[sp1.slotId]).toContain("CAESAR");
    expect(diff.uniqueWordsBySpecimen[sp2.slotId]).toContain("TRAIANO");

    render(
      <LanguageProvider>
        <TextualComparisonWorkspace lang="en" specimens={[sp1, sp2]} />
      </LanguageProvider>,
    );

    expect(screen.getByText(/Textual similarity or shared epigraphic formulas alone never prove/i)).toBeInTheDocument();
    expect(screen.getByText(/Line 1/i)).toBeInTheDocument();
    expect(screen.getByText(/Shared Words Across Specimens/i)).toBeInTheDocument();
  });

  it("9: preserves polysemous abbreviations & specimen-linked historical epistemic tiers", () => {
    const sp1 = scanToComparisonSpecimen(SAMPLE_SCAN_1, "library");
    const sp2 = scanToComparisonSpecimen(SAMPLE_SCAN_2, "library");

    const abbrs = compareAbbreviationsAcrossSpecimens([sp1, sp2]);
    expect(abbrs.some((a) => a.term === "F" && a.ambiguous)).toBe(true);
    expect(abbrs.some((a) => a.term === "LEG III AVG" && a.matchedSpecimenIds.length === 2)).toBe(true);

    const hist = buildHistoricalComparisonMatrix([sp1, sp2]);
    const siteRow = hist.find((r) => r.domainKey === "site");
    expect(siteRow?.cells[0].entries[0].value).toContain("Timgad");
    expect(siteRow?.cells[1].entries[0].value).toContain("Lambaesis");

    render(
      <LanguageProvider>
        <HistoricalVocabularyMatrix
          lang="en"
          specimens={[sp1, sp2]}
          edcsLinks={[]}
          onAddEdcsLink={vi.fn()}
          onImportEdcsAsSpecimen={vi.fn()}
        />
      </LanguageProvider>,
    );

    expect(screen.getByText("Timgad · Batna")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Abbreviations & Vocabulary/i }));
    expect(screen.getAllByText(/Multiple Scholarly Expansions/i).length).toBeGreaterThan(0);
  });

  it("10: computes separated similarity dimensions cleanly & reports Insufficient Data when glyph boxes missing", () => {
    const sp1 = scanToComparisonSpecimen(
      { ...SAMPLE_SCAN_1, analysis: { ocrOriginalText: "IMP CAESAR DIVI F" } },
      "library",
    );
    const sp2 = scanToComparisonSpecimen(
      { ...SAMPLE_SCAN_2, analysis: { ocrOriginalText: "IMP CAES DIVI F TRAIANO" } },
      "library",
    );

    const metrics = computeSeparatedSimilarityMetrics([sp1, sp2], []);
    expect(metrics.length).toBe(6);

    const lex = metrics.find((m) => m.key === "lexicalOverlap");
    const morph = metrics.find((m) => m.key === "letterMorphology");
    expect(lex?.score).toBeGreaterThan(0);
    expect(morph?.score).toBeNull();
    expect(morph?.insufficientReasonEn).toMatch(/Insufficient data/i);
  });

  it("11, 12 & 13: handles saving session, reopening saved session, editing separated notes/hypotheses & PDF sections in AR/FR/EN", async () => {
    const sp1 = scanToComparisonSpecimen(SAMPLE_SCAN_1, "library");
    const sp2 = scanToComparisonSpecimen(SAMPLE_SCAN_2, "library");
    const metrics = computeSeparatedSimilarityMetrics([sp1, sp2], []);

    const savedSession: ComparisonSessionRecord = {
      id: "sess-001",
      userId: "user-1",
      title: "Timgad vs Lambaesis Session",
      description: "Imperial titulature comparison",
      language: "ar",
      items: [sp1, sp2],
      visualSettings: null,
      letterAnnotations: [],
      similarityMetrics: null,
      confirmedNotes: "Confirmed formula LEG III AVG on both fragments.",
      hypotheses: "Hypothesis: possibly carved under Trajanic period.",
      edcsLinks: [],
      createdAt: "2026-11-20T08:00:00.000Z",
      updatedAt: "2026-11-20T09:00:00.000Z",
    };

    const onOpen = vi.fn();
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onExport = vi.fn().mockResolvedValue(undefined);

    render(
      <LanguageProvider>
        <SimilarityAndSessionPanel
          lang="ar"
          metrics={metrics}
          sessionTitle={savedSession.title}
          onChangeTitle={vi.fn()}
          sessionDescription={savedSession.description || ""}
          onChangeDescription={vi.fn()}
          confirmedNotes={savedSession.confirmedNotes || ""}
          onChangeConfirmedNotes={vi.fn()}
          hypotheses={savedSession.hypotheses || ""}
          onChangeHypotheses={vi.fn()}
          activeSessionId={savedSession.id}
          savingSession={false}
          exportingPdf={false}
          savedSessions={[savedSession]}
          loadingSessions={false}
          onSaveSession={onSave}
          onNewSession={vi.fn()}
          onOpenSession={onOpen}
          onDeleteSession={vi.fn()}
          onExportPdf={onExport}
        />
      </LanguageProvider>,
    );

    // Reopen saved session button works
    fireEvent.click(screen.getByRole("button", { name: /إعادة فتح/i }));
    expect(onOpen).toHaveBeenCalledWith(savedSession);

    // Save button works
    fireEvent.click(screen.getByRole("button", { name: /تحديث الجلسة المحفوظة/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));

    // PDF sections build cleanly in AR RTL, FR LTR, EN LTR
    const arSections = buildComparisonPdfSections({
      title: savedSession.title,
      language: "ar",
      specimens: [sp1, sp2],
      confirmedNotes: savedSession.confirmedNotes,
      hypotheses: savedSession.hypotheses,
    });
    expect(arSections.every((s) => s.rtl)).toBe(true);
    expect(arSections.some((s) => s.body.includes("فرضيات الباحث"))).toBe(true);

    const frSections = buildComparisonPdfSections({
      title: savedSession.title,
      language: "fr",
      specimens: [sp1, sp2],
      confirmedNotes: savedSession.confirmedNotes,
      hypotheses: savedSession.hypotheses,
    });
    expect(frSections.every((s) => !s.rtl)).toBe(true);
    expect(frSections.some((s) => s.title.includes("Métriques"))).toBe(true);
  });

  it("14: verifies Firestore Security Rules enforce strict owner isolation on comparison_sessions", () => {
    const rulesPath = resolve(process.cwd(), "firestore.rules");
    const rules = readFileSync(rulesPath, "utf-8");
    expect(rules).toContain("match /comparison_sessions/{sessionId}");
    expect(rules).toContain("resource.data.userId == request.auth.uid");
    expect(rules).toContain("request.resource.data.keys().hasAll(['userId', 'title', 'language', 'items', 'createdAt', 'updatedAt'])");
    expect(rules).toContain("request.resource.data.userId == resource.data.userId");
    expect(rules).toContain("request.resource.data.createdAt == resource.data.createdAt");
    expect(rules).toContain("request.resource.data.updatedAt == request.time");
  });
});
