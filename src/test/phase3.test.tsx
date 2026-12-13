import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LanguageProvider } from "@/i18n/LanguageContext";
import { extractLexiconMatchesForText, lookupEpigraphicTerm } from "@/data/epigraphicLexicon";
import { computeRealConfidenceBreakdown } from "@/lib/epigraphicConfidence";
import { buildReportSections } from "@/lib/exportPdf";
import EpigraphicTranscriptionEditor from "@/components/results/EpigraphicTranscriptionEditor";
import InteractiveLexiconPanel from "@/components/results/InteractiveLexiconPanel";
import MultilingualTranslationPanel from "@/components/results/MultilingualTranslationPanel";
import HistoricalDatingPanel from "@/components/results/HistoricalDatingPanel";
import EdcsReferencesPanel from "@/components/results/EdcsReferencesPanel";
import ReadingComparisonPanel from "@/components/results/ReadingComparisonPanel";
import type { ScanAnalysis, ScanRecord } from "@/lib/firestoreStore";

describe("Phase 3 Advanced Epigraphic Translation & Scientific Interpretation", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("exposes polysemous North African abbreviations with explicit multiple expansions and caution", () => {
    const fTerm = lookupEpigraphicTerm("F");
    expect(fTerm).not.toBeNull();
    expect(fTerm?.ambiguous).toBe(true);
    expect(fTerm?.possibleExpansions.length).toBeGreaterThanOrEqual(2);

    const matches = extractLexiconMatchesForText("IMP CAESAR DIVI F AVG LEG III AVG P P");
    expect(matches.some((m) => m.term === "LEG III AVG")).toBe(true);
    expect(matches.some((m) => m.term === "P P" && m.ambiguous)).toBe(true);

    render(
      <LanguageProvider>
        <InteractiveLexiconPanel lang="ar" activeText="IMP CAES DIVI F P P" />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /^F/i }));
    expect(screen.getByText(/أكثر من توسيع ممكن لغوياً/i)).toBeInTheDocument();
  });

  it("separates immutable automated OCR from researcher edits and displays traceable revision log", () => {
    const onSaveEdition = vi.fn().mockResolvedValue(undefined);
    const onReanalyzeReading = vi.fn().mockResolvedValue(undefined);

    render(
      <LanguageProvider>
        <EpigraphicTranscriptionEditor
          lang="en"
          ocrOriginalText={"IMP CAES DIVI F\nLEG III [---]"}
          manualTranscription={"IMP CAES DIVI F\nLEG III [AVG]"}
          lines={[
            { lineNumber: 1, text: "IMP CAES DIVI F", confidence: 95, status: "confirmed" },
            { lineNumber: 2, text: "LEG III [---]", confidence: 55, status: "missing" },
          ]}
          tokens={[]}
          revisions={[
            {
              id: "rev-1",
              timestamp: "2026-11-20T10:30:00.000Z",
              authorName: "Dr. Amine",
              authorEmail: "amine@univ-alger2.dz",
              summary: "Restored AVG based on Thamugadi parallels",
              text: "IMP CAES DIVI F\nLEG III [AVG]",
            },
          ]}
          canPersist={true}
          saving={false}
          reanalyzing={false}
          onSaveEdition={onSaveEdition}
          onReanalyzeReading={onReanalyzeReading}
          onCopy={vi.fn()}
          copiedKey={null}
        />
      </LanguageProvider>,
    );

    expect(screen.getByText(/Original Automated OCR \(Preserved Verbatim\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Revisions \(1\)/i }));
    expect(screen.getByText("Dr. Amine")).toBeInTheDocument();
    expect(screen.getByText(/Restored AVG based on Thamugadi parallels/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Edit Reading/i }));
    const editor = screen.getByLabelText("Edit scientific epigraphic reading");
    fireEvent.change(editor, { target: { value: "IMP CAESAR DIVI F\nLEG III [AVG]" } });
    fireEvent.click(screen.getByRole("button", { name: /Save Edition/i }));

    expect(onSaveEdition).toHaveBeenCalledTimes(1);
    expect(onSaveEdition.mock.calls[0][0].manualText).toBe("IMP CAESAR DIVI F\nLEG III [AVG]");
  });

  it("renders 5 translation tiers in AR/FR/EN while keeping source intact and flagging [---] lacunae", () => {
    render(
      <LanguageProvider>
        <MultilingualTranslationPanel
          lang="ar"
          originalText="IMP CAESAR [---] PONT MAX"
          translationTiers={{
            ar: {
              literal: "الإمبراطور قيصر [مفقود] الحبر الأعظم",
              linguistic: "الإمبراطور قيصر [...]، الحبر الأعظم",
              interpretive: "نص تكريمي رسمي لإمبراطور روماني يحمل منصب الحبر الأعظم مع جزء مفقود في الوسط.",
              translatorNotes: "لا يمكن حسم اسم الإمبراطور المفقود دون سطر النسَب.",
              alternativeReadings: ["قد يتبع قيصر نعت أوغسطس قبل الفجوة."],
              uncertaintyFlags: ["[---] نص ضائع على الحجر"],
            },
            fr: {
              literal: "Empereur César [lacune] Grand Pontife",
              linguistic: "L'Empereur César [...], Grand Pontife",
              interpretive: "Dédicace impériale lacunaire.",
            },
            en: {
              literal: "Emperor Caesar [lost] Chief Priest",
              linguistic: "Emperor Caesar [...], Pontifex Maximus",
              interpretive: "Incomplete imperial honorific inscription.",
            },
          }}
          onCopy={vi.fn()}
          copiedKey={null}
        />
      </LanguageProvider>,
    );

    expect(screen.getByText(/النص الأصلي المرجعي للترجمة/i)).toBeInTheDocument();
    expect(screen.getByText(/توجد أجزاء مفقودة \[---\]/i)).toBeInTheDocument();
    expect(screen.getByText(/1\. النقل الحرفي/i)).toBeInTheDocument();
    expect(screen.getByText(/5\. القراءات والترجمات البديلة/i)).toBeInTheDocument();
  });

  it("computes 6 distinct real confidence dimensions and reflects verified EDCS & lacuna state", () => {
    const baseAnalysis: ScanAnalysis = {
      fragmentId: "EP-DZ-1",
      overallConfidence: 88,
      ocrOriginalText: "IMP CAES [---]",
      ocrLines: [{ lineNumber: 1, text: "IMP CAES [---]", confidence: 84 }],
      ocrTokens: [
        { id: "1", text: "IMP", classification: "confirmed", confidence: 96, lineNumber: 1 },
        { id: "2", text: "CAES", classification: "confirmed", confidence: 92, lineNumber: 1 },
        { id: "3", text: "[---]", classification: "missing", confidence: 15, lineNumber: 1 },
      ],
      translation: { ar: "الإمبراطور قيصر [...]" },
      historicalEntities: [
        {
          name: "Imperator Caesar",
          category: "title",
          epistemicStatus: "explicit",
          evidenceExcerpt: "IMP CAES",
        },
      ],
      confirmedFacts: ["Imperial title IMP CAES present"],
    };

    const unverifiedBreakdown = computeRealConfidenceBreakdown(null, baseAnalysis, []);
    expect(unverifiedBreakdown.dimensions).toHaveLength(6);
    const charDim = unverifiedBreakdown.dimensions.find((d) => d.key === "characterCertainty")!;
    const histDim = unverifiedBreakdown.dimensions.find((d) => d.key === "historicalStrength")!;
    expect(charDim.score).toBeLessThan(85);
    expect(unverifiedBreakdown.unverifiedWarningsEn.some((w) => w.includes("EDCS"))).toBe(true);

    const verifiedBreakdown = computeRealConfidenceBreakdown(
      {
        id: "s1",
        user_id: "u1",
        title: "t",
        script_type: null,
        fragment_id: null,
        region: null,
        site: null,
        confidence: null,
        image_url: null,
        enhanced_image_url: "data:image/jpeg;base64,AA==",
        analysis: baseAnalysis,
        folder_id: null,
        notes: null,
        tags: [],
        manual_transcription: null,
        ocr_versions: [],
        enhanced_settings: null,
        analysis_status: null,
        source_reliability: null,
        created_at: "",
        updated_at: "",
      } as ScanRecord,
      baseAnalysis,
      [
        {
          edcsId: "EDCS-06100609",
          url: "https://edcs.hist.uzh.ch/monument/06100609",
          title: "CIL VIII",
          publications: ["CIL 08, 00448"],
          rawText: "IMP CAES",
          matchScore: 88,
          verificationStatus: "verified",
        },
      ],
    );
    const verifiedHistDim = verifiedBreakdown.dimensions.find((d) => d.key === "historicalStrength")!;
    expect(verifiedHistDim.score!).toBeGreaterThan(histDim.score!);
  });

  it("distinguishes 4 epistemic tiers and insufficient dating clues, plus shows Unverified when EDCS has 0 matches", () => {
    render(
      <LanguageProvider>
        <>
          <HistoricalDatingPanel
            lang="en"
            datingAnalysis={{
              periodLabel: "Undetermined Imperial Period",
              dateRangeText: "Cannot determine exact year",
              precision: "insufficient_evidence",
              justification: "No tribunician power numeral or consulate preserved.",
            }}
            entities={[
              {
                name: "Legio III Augusta",
                category: "affiliation",
                epistemicStatus: "explicit",
                evidenceExcerpt: "LEG III AVG",
              },
              {
                name: "Trajanic foundation context",
                category: "event",
                epistemicStatus: "needs_verification",
                evidenceExcerpt: "Site proximity to Thamugadi",
              },
            ]}
          />
          <EdcsReferencesPanel
            lang="en"
            activeText="IMP CAES"
            edcsReferences={[]}
            queryingEdcs={false}
            onQueryEdcs={vi.fn()}
            onImportEdcsReading={vi.fn()}
          />
        </>
      </LanguageProvider>,
    );

    expect(screen.getByText(/Insufficient Dating Evidence/i)).toBeInTheDocument();
    expect(screen.getByText(/Explicit in Inscription/i)).toBeInTheDocument();
    expect(screen.getByText(/Needs Verification/i)).toBeInTheDocument();
    expect(screen.getByText(/Status: Unverified/i)).toBeInTheDocument();
  });

  it("compares multiple readings side-by-side and saves researcher rationale", () => {
    const onSaveComparison = vi.fn().mockResolvedValue(undefined);
    render(
      <LanguageProvider>
        <ReadingComparisonPanel
          lang="en"
          ocrOriginalText="IMP CAESAR DIVI F"
          researcherText="IMP CAESAR DIVI NERVAE F"
          comparisons={[
            {
              id: "EDCS-06100609",
              label: "EDCS-06100609 (CIL VIII)",
              sourceType: "published_edcs",
              text: "IMP CAESAR DIVI NERVAE F TRAIANO",
              sourceRef: "https://edcs.hist.uzh.ch/monument/06100609",
              createdAt: "2026-11-22T00:00:00.000Z",
            },
          ]}
          selectedReadingId="researcher-active"
          researcherRationale=""
          saving={false}
          onSaveComparisonState={onSaveComparison}
        />
      </LanguageProvider>,
    );

    expect(screen.getByText("Automated OCR Baseline")).toBeInTheDocument();
    expect(screen.getByText("EDCS-06100609 (CIL VIII)")).toBeInTheDocument();

    const rationaleBox = screen.getByPlaceholderText(/Record epigraphic reasons/i);
    fireEvent.change(rationaleBox, { target: { value: "Matches visible NERVAE ligature on stone." } });
    fireEvent.click(screen.getByRole("button", { name: /Save Comparison & Rationale/i }));

    expect(onSaveComparison).toHaveBeenCalledTimes(1);
    expect(onSaveComparison.mock.calls[0][0].researcherRationale).toBe("Matches visible NERVAE ligature on stone.");
  });

  it("builds structured PDF report sections strictly omitting empty data sections", () => {
    const sections = buildReportSections({
      analysis: {
        fragmentId: "EP-TEST",
        ocrOriginalText: "IMP CAES",
        translation: { ar: "الإمبراطور قيصر" },
        limitations: "Lower margin broken.",
      },
    });

    const numbers = sections.map((s) => s.number);
    expect(numbers).toContain(4); // Verbatim OCR
    expect(numbers).toContain(6); // Arabic RTL translation
    expect(numbers).toContain(14); // Confidence & limitations
    expect(numbers).not.toContain(7); // No French data -> omitted cleanly
    expect(numbers).not.toContain(9); // No abbreviations -> omitted cleanly
  });
});
