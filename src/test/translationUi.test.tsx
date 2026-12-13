import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { LanguageProvider } from "@/i18n/LanguageContext";
import Results from "@/pages/Results";
import type { ScanAnalysis, ScanRecord } from "@/lib/firestoreStore";

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { id: "u-test", email: "researcher@epigraphi.dz", displayName: "Dr. Amira" },
    loading: false,
  }),
}));

vi.mock("@/lib/epigraphiApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/epigraphiApi")>();
  return {
    ...actual,
    fetchExternalSourcesStatus: vi.fn().mockResolvedValue({
      checkedAt: "2026-12-11T05:00:00.000Z",
      sources: [],
    }),
  };
});

const RICH_ANALYSIS: ScanAnalysis = {
  fragmentId: "TMG-900",
  writingSystem: "Roman Latin Monumental",
  languageDetected: "Latin",
  scriptType: "Monumental Capitalis",
  engineVersion: "epigraphi-gemini-4-hydrogen-v3",
  lastAnalyzedAt: "2026-12-11T05:00:00.000Z",
  overallConfidence: 91,
  verificationStatus: "partial",
  scriptCapability: {
    scriptKey: "latin",
    family: "Roman Latin Epigraphy",
    direction: "ltr",
    supportLevel: "full",
    capabilityNote: {
      ar: "دعم متقدم للنقوش اللاتينية",
      fr: "Support complet de l'épigraphie latine",
      en: "Full support for Roman Latin epigraphy",
    },
  },
  imageQualityAssessment: {
    score: 88,
    resolutionOk: true,
    naturalWidth: 1800,
    naturalHeight: 1200,
    sharpnessScore: 84,
    brightnessMean: 132,
    overexposedPct: 1,
    underexposedPct: 2,
    contrastScore: 76,
    estimatedTiltDeg: 0,
    suitableForOcr: true,
    warnings: [],
  },
  original_text: "IMP CAESAR DIVI F\nLEG III AVG [---]",
  ocrOriginalText: "IMP CAESAR DIVI F\nLEG III AVG [---]",
  scientific_transcription: "Imp(erator) Caesar Divi f(ilius)\nLeg(io) III Aug(usta) [---]",
  literal_translation: {
    ar: "الإمبراطور قيصر ابن المؤله الفيلق الثالث أوغسطس [جزء مفقود]",
    fr: "L'Empereur César fils du Divin, la IIIe Légion Auguste [lacune]",
    en: "Emperor Caesar son of the Deified, Legio III Augusta [lost]",
  },
  interpretive_translation: {
    ar: "نقيشة تذكارية تؤرخ لنشاط الفيلق الثالث الأوغسطي في نوميديا مع فقدان السطر الأخير.",
    fr: "Inscription officielle de la IIIe Légion Auguste en Numidie.",
    en: "Official dedication attesting Legio III Augusta activity in Numidia.",
  },
  translation: {
    ar: "الإمبراطور قيصر ابن المؤله الفيلق الثالث أوغسطس",
    fr: "L'Empereur César fils du Divin",
    en: "Emperor Caesar son of the Deified",
  },
  persons: [
    {
      attestedForm: "IMP CAESAR DIVI F",
      expandedName: "Imperator Caesar Divi filius",
      role: "Emperor",
      historicalMatchStatus: "unconfirmed_homonym",
      historicalNote: {
        ar: "تنبيه: يتطابق اللقب مع أكثر من إمبراطور بدون السطر التكميلي.",
        fr: "Titre commun sans identification unique.",
        en: "Title shared by multiple emperors without cognomen.",
      },
      evidenceExcerpt: "IMP CAESAR DIVI F",
    },
  ],
  places: [
    {
      attestedForm: "THAMVGADI",
      ancientName: "Thamugadi",
      modernName: "Timgad",
      regionOrProvince: "Numidia",
      pleiadesId: "334636",
      pleiadesUrl: "https://pleiades.stoa.org/places/334636",
      coordinatesVerified: true,
      lat: 35.4848,
      lon: 6.4686,
      verificationStatus: "verified",
    },
    {
      attestedForm: "VICO ANONYMO",
      ancientName: "Vicus Anonymus",
      coordinatesVerified: false,
      lat: null,
      lon: null,
      verificationStatus: "needs_verification",
    },
  ],
  linguistic_analysis: {
    scriptAndDialect: {
      ar: "خط لاتيني نُصبي من القرن الثاني الميلادي.",
      fr: "Capitales latines monumentales.",
      en: "Latin monumental script.",
    },
    grammarAndSyntax: {
      ar: "حالة الرفع الرسمية للألقاب الإمبراطورية.",
      fr: "Nominatif honorifique.",
      en: "Nominative imperial titulature.",
    },
    directionality: "ltr",
  },
  archaeological_context: {
    monumentType: { ar: "لوح تذكاري", fr: "Dalle commémorative", en: "Commemorative slab" },
    material: { ar: "حجر جيري", fr: "Calcaire", en: "Limestone" },
  },
  noConfirmedSourceMatch: true,
  noConfirmedSourceNote: {
    ar: "لم يتم العثور على تطابق موثق كافٍ في المصادر التي تم البحث فيها.",
    fr: "Aucune correspondance suffisamment vérifiée trouvée.",
    en: "No sufficiently verified match found in searched sources.",
  },
  analysisVersions: [
    {
      versionId: "v1",
      createdAt: "2026-12-11T05:00:00.000Z",
      engineVersion: "epigraphi-gemini-4-hydrogen-v3",
      trigger: "initial_scan",
      overallConfidence: 91,
      verifiedSourcesCount: 0,
    },
  ],
};

const RICH_SCAN: ScanRecord = {
  id: "scan-900",
  user_id: "u-test",
  title: "Thamugadi Fragment TMG-900",
  script_type: "Latin Monumental",
  fragment_id: "TMG-900",
  region: "Batna",
  site: "Timgad",
  confidence: 91,
  image_url: null,
  enhanced_image_url: null,
  analysis: RICH_ANALYSIS,
  folder_id: null,
  notes: "Clear limestone block.",
  tags: ["Thamugadi"],
  manual_transcription: null,
  ocr_versions: [],
  enhanced_settings: null,
  analysis_status: "analyzed",
  source_reliability: "partial",
  created_at: "2026-12-11T05:00:00.000Z",
  updated_at: "2026-12-11T05:00:00.000Z",
};

describe("14-Section Scientific Report UI (Results.tsx)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it(
    "renders all 14 collapsible sections cleanly in Arabic RTL mode with strict Pleiades/unverified honesty",
    async () => {
      localStorage.setItem("epigraphi-lang", "ar");

      render(
        <LanguageProvider>
          <MemoryRouter
            initialEntries={[
              {
                pathname: "/results",
                state: { scanRecord: RICH_SCAN, analysis: RICH_ANALYSIS },
              },
            ]}
          >
            <Results />
          </MemoryRouter>
        </LanguageProvider>,
      );

      expect(document.documentElement.dir).toBe("rtl");

      // Verify key Arabic section headings & contents (no untranslated leakage on localized fields)
      expect(screen.getByText(/1\. بطاقة الهوية العلمية ونطاق دعم الخط/i)).toBeInTheDocument();
      expect(screen.getByText(/5\. الترجمة الحرفية الأمينة للنص/i)).toBeInTheDocument();
      expect(screen.getByText(/8\. الأعلام والأشخاص والكنى والألقاب/i)).toBeInTheDocument();
      expect(screen.getByText(/9\. الأماكن والمعالم الجغرافية/i)).toBeInTheDocument();
      expect(screen.getByText(/14\. البحث المباشر في القواعد العالمية/i)).toBeInTheDocument();

      expect(screen.getAllByText(/الإمبراطور قيصر ابن المؤله الفيلق الثالث أوغسطس/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/35\.4848,\s*6\.4686/)).toBeInTheDocument();
      expect(screen.getByText(/الإحداثيات الجغرافية غير موثقة/i)).toBeInTheDocument();
      expect(screen.getAllByText(/لم يتم العثور على تطابق موثق كافٍ في المصادر/i).length).toBeGreaterThanOrEqual(1);

      // Collapse secondary sections (keeps core §§1,3,5 open) & verify Section 8 toggles cleanly
      expect(screen.getByText(/يتطابق اللقب مع أكثر من إمبراطور/i)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /طي التقرير/i }));
      expect(screen.queryByText(/يتطابق اللقب مع أكثر من إمبراطور/i)).not.toBeInTheDocument();

      // Expand all again
      fireEvent.click(screen.getByRole("button", { name: /توسيع الكل/i }));
      expect(screen.getByText(/يتطابق اللقب مع أكثر من إمبراطور/i)).toBeInTheDocument();
    },
    20000,
  );

  it("renders strictly in French LTR mode when UI language is fr", () => {
    localStorage.setItem("epigraphi-lang", "fr");

    render(
      <LanguageProvider>
        <MemoryRouter
          initialEntries={[
            {
              pathname: "/results",
              state: { scanRecord: RICH_SCAN, analysis: RICH_ANALYSIS },
            },
          ]}
        >
          <Results />
        </MemoryRouter>
      </LanguageProvider>,
    );

    expect(document.documentElement.dir).toBe("ltr");
    expect(screen.getByRole("button", { name: /Réduire/i })).toBeInTheDocument();
    expect(screen.getByText(/5\. Traduction littérale fidèle/i)).toBeInTheDocument();
    expect(
      screen.getAllByText(/L'Empereur César fils du Divin, la IIIe Légion Auguste \[lacune\]/i).length,
    ).toBeGreaterThanOrEqual(1);
  });
});
