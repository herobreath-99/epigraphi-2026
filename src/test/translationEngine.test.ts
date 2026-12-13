// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../server";
import {
  createPhase10BillingEngine,
  type AuthenticatedCaller,
} from "../../server/phase10Billing";
import {
  buildPlaceEntriesFromVerified,
  extractSearchStrategies,
} from "../../server/epigraphicSources";
import { classifyScriptCapability } from "../../server/translationPipeline";
import {
  assessQualityFromRgba,
  segmentLinesFromRgba,
} from "@/lib/epigraphicVisionEngine";
import { buildReportSections } from "@/lib/exportPdf";

function makeSyntheticRgba(
  w: number,
  h: number,
  mode: "sharp_carved" | "blurry_flat" | "overexposed_glare" | "underexposed_dark" | "tilted_rows",
): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(w * h * 4);
  const tiltRad = (8 * Math.PI) / 180;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let val = 135;
      if (mode === "blurry_flat") {
        val = 128;
      } else if (mode === "overexposed_glare") {
        val = 252;
      } else if (mode === "underexposed_dark") {
        val = 16;
      } else if (mode === "sharp_carved") {
        // Horizontal carved text bands with high contrast strokes
        const inBand = y % 28 >= 6 && y % 28 <= 18;
        const stroke = x % 8 < 3;
        val = inBand && stroke ? 22 : 210;
      } else if (mode === "tilted_rows") {
        const yRot = y - (x - w / 2) * Math.tan(tiltRad);
        const band = ((Math.round(yRot) % 30) + 30) % 30;
        const inBand = band >= 6 && band <= 16;
        const stroke = x % 7 < 3;
        val = inBand && stroke ? 20 : 205;
      }
      const idx = (y * w + x) * 4;
      rgba[idx] = val;
      rgba[idx + 1] = val;
      rgba[idx + 2] = val;
      rgba[idx + 3] = 255;
    }
  }
  return rgba;
}

describe("Translation Engine Core: Vision Quality, Script Tiers, RAG Strategies & Multi-Stage Pipeline", () => {
  const cleanupDirs: string[] = [];

  afterEach(() => {
    vi.restoreAllMocks();
    while (cleanupDirs.length > 0) {
      const dir = cleanupDirs.pop()!;
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore temp cleanup failure
      }
    }
  });

  it("1. Accurately scores sharp carved pixels vs blurry, glare, dark, and tilted inscriptions", () => {
    const sharp = makeSyntheticRgba(400, 300, "sharp_carved");
    const sharpMetrics = assessQualityFromRgba(sharp, 400, 300, 1200, 900);
    expect(sharpMetrics.suitableForOcr).toBe(true);
    expect(sharpMetrics.score).toBeGreaterThanOrEqual(70);
    expect(sharpMetrics.warnings).toHaveLength(0);

    const blurry = makeSyntheticRgba(400, 300, "blurry_flat");
    const blurryMetrics = assessQualityFromRgba(blurry, 400, 300, 1200, 900);
    expect(blurryMetrics.suitableForOcr).toBe(false);
    expect(blurryMetrics.warnings.some((w) => w.code === "BLUR_OR_SOFT_FOCUS")).toBe(true);

    const glare = makeSyntheticRgba(400, 300, "overexposed_glare");
    const glareMetrics = assessQualityFromRgba(glare, 400, 300, 1200, 900);
    expect(glareMetrics.warnings.some((w) => w.code === "OVEREXPOSED_GLARE")).toBe(true);

    const dark = makeSyntheticRgba(400, 300, "underexposed_dark");
    const darkMetrics = assessQualityFromRgba(dark, 400, 300, 1200, 900);
    expect(darkMetrics.warnings.some((w) => w.code === "CRUSHED_SHADOWS")).toBe(true);

    const tilted = makeSyntheticRgba(400, 300, "tilted_rows");
    const segResult = segmentLinesFromRgba(tilted, 400, 300, 0, true);
    expect(segResult.suitable).toBe(true);
    expect(Math.abs(segResult.bestTiltDeg)).toBeGreaterThanOrEqual(4);
  });

  it("2. Classifies scripts honestly (full for Latin/Greek, partial for Punic/Libyco-Berber/Arabic)", () => {
    const latin = classifyScriptCapability("Roman Monumental", "Latin Capitals", "Latin");
    expect(latin.supportLevel).toBe("full");

    const greek = classifyScriptCapability("Ancient Greek", "Epigraphic Greek", "Greek");
    expect(greek.supportLevel).toBe("full");

    const punic = classifyScriptCapability("Neo-Punic", "Punic Abjad", "Punic");
    expect(punic.supportLevel).toBe("partial");
    expect(punic.direction).toBe("rtl");
    expect(punic.capabilityNote?.ar).toContain("دعم جزئي");

    const tifinagh = classifyScriptCapability("Libyco-Berber", "Old Tifinagh", "Berber");
    expect(tifinagh.supportLevel).toBe("partial");
    expect(tifinagh.direction).toBe("bidirectional");

    const arabic = classifyScriptCapability("Early Kufic", "Arabic Kufic", "Arabic");
    expect(arabic.supportLevel).toBe("partial");
    expect(arabic.direction).toBe("rtl");
  });

  it("3. Extracts multi-strategy search tokens (EDCS/HD/TM IDs, CIL VIII, lacuna cleaning, orthography)", () => {
    const strategies = extractSearchStrategies({
      catalogId: "CIL VIII 2353 / EDCS-06100609 / HD000480 / TM200001",
      transcription: "IMP CAES [---] THAMVGADI LEG III AVG",
      site: "Thamugadi",
      region: "Numidia",
    });

    expect(strategies.edcsId).toBe("06100609");
    expect(strategies.edhId).toBe("HD000480");
    expect(strategies.tmId).toBe("200001");
    expect(strategies.catalogLiterals).toContain("CIL 08 2353");
    expect(strategies.lacunaCleanKeywords).not.toContain("[---]");
    expect(strategies.expandedKeywords).toContain("THAMUGADI");
    expect(strategies.edhProvince).toBe("Num");
    expect(strategies.strategiesUsed).toEqual(
      expect.arrayContaining(["edcs_id", "edh_id", "trismegistos_id", "catalog_bibliography", "lacuna_tolerant_keywords"]),
    );
  });

  it("4. Strictly prevents unverified coordinate fabrication in place entries", () => {
    const places = buildPlaceEntriesFromVerified(
      [
        {
          attestedForm: "THAMVGADI",
          ancientName: "Thamugadi",
          modernName: "Timgad",
          regionOrProvince: "Numidia",
        },
        {
          attestedForm: "UNKNOWN CASTELLVM",
          ancientName: "Castellum Anonymum",
          regionOrProvince: "Mauretania",
        },
      ],
      [
        {
          name: "Thamugadi",
          ancientName: "Thamugadi",
          modernName: "Timgad",
          pleiadesId: "334636",
          pleiadesUrl: "https://pleiades.stoa.org/places/334636",
          lat: 35.4848,
          lon: 6.4686,
          verified: true,
          source: "Pleiades",
        },
      ],
    );

    const thamugadi = places.find((p) => p.ancientName === "Thamugadi")!;
    const unknown = places.find((p) => p.ancientName === "Castellum Anonymum")!;

    expect(thamugadi.coordinatesVerified).toBe(true);
    expect(thamugadi.lat).toBe(35.4848);
    expect(thamugadi.pleiadesId).toBe("334636");

    expect(unknown.coordinatesVerified).toBe(false);
    expect(unknown.lat).toBeNull();
    expect(unknown.lon).toBeNull();
    expect(unknown.verificationStatus).toBe("needs_verification");
  });

  it("5. Enforces non-inscription rejection gate + automatic billing refund without inventing OCR or dates", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "epigraphi-gate-"));
    cleanupDirs.push(tmpDir);

    const caller: AuthenticatedCaller = {
      uid: "u-gate",
      email: "gate@epigraphi.dz",
      emailVerified: true,
      name: "Dr. Samira",
      isAdmin: false,
    };

    const billing = createPhase10BillingEngine({
      dbPath: path.join(tmpDir, "billing.sqlite"),
      verifyIdTokenFn: async () => caller,
    });

    const mockAi = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            inscriptionDetected: false,
            nonInscriptionReason: {
              ar: "الصورة لا تحتوي على نقش أثري مقروء؛ مجرد حائط أملس دون حروف منحوتة.",
              fr: "Aucune inscription archéologique lisible détectée sur l'image.",
              en: "No carved or legible archaeological inscription was detected in the image.",
            },
            fragmentId: "NO-INSC",
            writingSystem: "None",
            languageDetected: "None",
            scriptType: "None",
            provinceCandidate: "",
            siteCandidate: "",
            inscriptionCondition: "No carved epigraphy detected",
            ocrOriginalText: "",
            scientificTranscriptionDiplomatic: "",
            ocrLines: [],
            ocrTokens: [],
            searchHints: {
              catalogIds: [],
              keywords: [],
              persons: [],
              places: [],
              deities: [],
            },
            visualConfidence: 0,
            uncertaintyNotes: ["No carved glyphs detected"],
          }),
        }),
      },
    };

    const { app } = await createApp({
      billingEngine: billing,
      aiClientFactory: () => mockAi as never,
    });

    const server = app.listen(0);
    try {
      const { port } = server.address() as AddressInfo;
      const beforeResp = await fetch(`http://127.0.0.1:${port}/api/billing/overview`, {
        headers: { Authorization: "Bearer tok" },
      });
      const beforeSummary = await beforeResp.json();
      const freeTrialRemainingBefore = beforeSummary.freeTrial.remainingFreeTranslations;

      const resp = await fetch(`http://127.0.0.1:${port}/api/analyze-inscription`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer tok",
        },
        body: JSON.stringify({
          imageBase64: "AAAA".repeat(25),
          mimeType: "image/jpeg",
          uiLanguage: "ar",
        }),
      });

      expect(resp.status).toBe(200);
      const data = await resp.json();
      expect(data.billing.refunded).toBe(true);
      expect(data.analysis.inscriptionDetected).toBe(false);
      expect(data.analysis.ocrOriginalText).toBe("");
      expect(data.analysis.nonInscriptionReason.ar).toContain("لا تحتوي على نقش أثري");

      const afterResp = await fetch(`http://127.0.0.1:${port}/api/billing/overview`, {
        headers: { Authorization: "Bearer tok" },
      });
      const afterSummary = await afterResp.json();
      expect(afterSummary.freeTrial.remainingFreeTranslations).toBe(freeTrialRemainingBefore);
    } finally {
      server.close();
    }
  });

  it("6. Runs full 3-stage pipeline (/api/analyze-inscription) separating verbatim OCR, scientific transcription, literal/interpretive translations, prosopography & verified citations", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "epigraphi-full-"));
    cleanupDirs.push(tmpDir);

    const caller: AuthenticatedCaller = {
      uid: "u-full",
      email: "full@epigraphi.dz",
      emailVerified: true,
      name: "Prof. Farid",
      isAdmin: false,
    };

    const billing = createPhase10BillingEngine({
      dbPath: path.join(tmpDir, "billing.sqlite"),
      verifyIdTokenFn: async () => caller,
    });

    // Stub live external corpus fetches during unit test so pipeline test stays deterministic
    const originalFetch = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith("http://127.0.0.1:")) {
        return originalFetch(input, init);
      }
      if (url.includes("edcs.hist.uzh.ch/api/search")) {
        return new Response(JSON.stringify([6100609]), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url.includes("edcs.hist.uzh.ch/data/indexes/sources.json")) {
        return new Response(
          JSON.stringify({ d: [null, ["CIL 08", "Corpus Inscriptionum Latinarum VIII", 1]] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("edcs.hist.uzh.ch/data/indexes/places.json")) {
        return new Response(
          JSON.stringify({ d: [[10, "Thamugadi", 1, null]] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("edcs.hist.uzh.ch/data/indexes/lookups.json")) {
        return new Response(
          JSON.stringify({
            d: {
              provinces: ["", "Numidia"],
              materials: [null, ["calx", { en: "Limestone" }]],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("edcs.hist.uzh.ch/data/monument/061/06100609.json")) {
        return new Response(
          JSON.stringify({
            d: {
              g: 10,
              m: 1,
              q: [[1, "", "02355"]],
              i: [{ t: "IMP CAESAR DIVI F LEG III AVG THAMVGADI", d: [100, 117] }],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("pleiades.stoa.org/places/334636/json")) {
        return new Response(
          JSON.stringify({ title: "Thamugadi", reprPoint: [6.4686, 35.4848] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
    });

    let callIndex = 0;
    const mockAi = {
      models: {
        generateContent: async () => {
          callIndex += 1;
          if (callIndex === 1) {
            return {
              text: JSON.stringify({
                inscriptionDetected: true,
                fragmentId: "TMG-2355",
                writingSystem: "Roman Latin Monumental",
                languageDetected: "Latin",
                scriptType: "Capitalis Monumentalis",
                provinceCandidate: "Numidia",
                siteCandidate: "Thamugadi",
                inscriptionCondition: "Sharp deeply carved limestone capitals",
                ocrOriginalText: "IMP CAESAR DIVI F\nLEG III AVG THAMVGADI",
                scientificTranscriptionDiplomatic: "IMP CAESAR DIVI F | LEG III AVG THAMVGADI",
                ocrLines: [
                  { lineNumber: 1, text: "IMP CAESAR DIVI F", confidence: 95, status: "confirmed" },
                  { lineNumber: 2, text: "LEG III AVG THAMVGADI", confidence: 92, status: "confirmed" },
                ],
                ocrTokens: [
                  { id: "t1", text: "IMP", classification: "confirmed", confidence: 97, lineNumber: 1 },
                  { id: "t2", text: "THAMVGADI", classification: "confirmed", confidence: 94, lineNumber: 2 },
                ],
                searchHints: {
                  catalogIds: ["CIL VIII 2355"],
                  keywords: ["CAESAR", "THAMVGADI", "LEG III AVG"],
                  persons: ["Imperator Caesar"],
                  places: ["Thamugadi"],
                  deities: [],
                },
                visualConfidence: 93,
                uncertaintyNotes: [],
              }),
            };
          }
          // Stage 3 response
          return {
            text: JSON.stringify({
              estimatedPeriod: "100–117 CE",
              overallConfidence: 92,
              verificationStatus: "verified",
              sourceReliability: "high",
              diplomatic: { content: "IMP CAESAR DIVI F | LEG III AVG THAMVGADI", confidence: 94 },
              normalized: { content: "Imperator Caesar Divi filius Legio III Augusta Thamugadi", confidence: 92 },
              expanded: { content: "Imp(erator) Caesar Divi f(ilius) Leg(io) III Aug(usta) Thamugadi", confidence: 93 },
              scientificTranscription: "Imp(erator) Caesar Divi f(ilius) | Leg(io) III Aug(usta) Thamugadi",
              epigraphicBreakdown: {
                confirmedText: "IMP CAESAR DIVI F LEG III AVG THAMVGADI",
                uncertainReadings: "",
                missingOrRestored: "",
                abbreviations: [{ abbr: "IMP", expansion: "Imperator", confidence: 96 }],
                leidenSymbolsUsed: ["()"],
              },
              literalTranslation: {
                ar: "الإمبراطور قيصر ابن المؤله الفيلق الثالث أوغسطس في تاموقادي",
                fr: "L'Empereur César fils du Divin, la IIIe Légion Auguste à Thamugadi",
                en: "Emperor Caesar son of the Deified, Legio III Augusta at Thamugadi",
              },
              interpretiveTranslation: {
                ar: "نقيشة تذكارية رسمية تشهد على حضور الفيلق الثالث الأوغسطي بمدينة تيمقاد الأثرية.",
                fr: "Dédicace officielle attestant l'activité de la IIIe Légion Auguste à Thamugadi.",
                en: "Official dedication attesting the construction work of Legio III Augusta at Thamugadi.",
              },
              translationTiers: {
                ar: {
                  literal: "الإمبراطور قيصر ابن المؤله الفيلق الثالث أوغسطس في تاموقادي",
                  linguistic: "الإمبراطور قيصر، ابن المؤله؛ الفيلق الثالث أوغسطس بتاموقادي",
                  interpretive: "نقيشة رسمية من عهد التأسيس التراجاني لمدينة تيمقاد.",
                  translatorNotes: "الاختصار F يعني filius (ابن).",
                  alternativeReadings: [],
                  uncertaintyFlags: [],
                },
                fr: {
                  literal: "L'Empereur César fils du Divin, la IIIe Légion Auguste à Thamugadi",
                  linguistic: "L'Empereur César, fils du Divin, par la Légion III Auguste à Thamugadi.",
                  interpretive: "Inscription monumentale de fondation à Thamugadi.",
                  translatorNotes: "F = filius.",
                  alternativeReadings: [],
                  uncertaintyFlags: [],
                },
                en: {
                  literal: "Emperor Caesar son of the Deified, Legio III Augusta at Thamugadi",
                  linguistic: "Emperor Caesar, son of the Deified, built by Legio III Augusta at Thamugadi.",
                  interpretive: "Official monument attesting Legio III Augusta at Thamugadi.",
                  translatorNotes: "F resolves to filius.",
                  alternativeReadings: [],
                  uncertaintyFlags: [],
                },
              },
              linguisticAnalysis: {
                scriptAndDialect: { ar: "الخط اللاتيني النُصبي", fr: "Capitales monumentales latines", en: "Roman monumental capitals" },
                grammarAndSyntax: { ar: "تراكيب إمبراطورية مرفوعة", fr: "Nominatif honorifique", en: "Nominative imperial titulature" },
                vocabularyAndFormulas: { ar: "صيغ الألقاب القيصرية", fr: "Formules impériales", en: "Imperial honorific formulae" },
                paleographicFeatures: { ar: "نحت عميق منتظم", fr: "Gravure profonde régulière", en: "Deep V-cut lettering" },
                directionality: "ltr",
              },
              persons: [
                {
                  attestedForm: "IMP CAESAR DIVI F",
                  expandedName: "Imperator Caesar Divi filius",
                  titles: ["Imperator", "Caesar"],
                  role: "Roman Emperor (unconfirmed which emperor without full cognomen)",
                  historicalMatchStatus: "unconfirmed_homonym",
                  historicalNote: {
                    ar: "اللقب الإمبراطوري وحده لا يكفي للبت بين أكثر من إمبراطور دون تكملة السطر.",
                    fr: "Le titre sans cognomen ne permet pas une identification unique.",
                    en: "Title without cognomen cannot be narrowed to a single emperor.",
                  },
                  evidenceExcerpt: "IMP CAESAR DIVI F",
                },
              ],
              placesExtracted: [
                {
                  attestedForm: "THAMVGADI",
                  ancientName: "Thamugadi",
                  modernName: "Timgad",
                  regionOrProvince: "Numidia",
                  evidenceExcerpt: "THAMVGADI",
                },
              ],
              archaeologicalContext: {
                monumentType: { ar: "نقيشة تذكارية", fr: "Inscription monumentale", en: "Monumental dedication slab" },
                material: { ar: "حجر جيري", fr: "Calcaire", en: "Limestone" },
                epigraphicGenre: { ar: "نقش إمبراطوري", fr: "Épigraphie impériale", en: "Imperial dedication" },
                findContext: { ar: "موقع تيمقاد الأثري", fr: "Site de Timgad", en: "Thamugadi archaeological site" },
                summary: { ar: "تخليد أعمال بناء في نوميديا", fr: "Ouvrage militaire en Numidie", en: "Military construction work in Numidia" },
              },
              datingAnalysis: {
                periodLabel: "2nd Century CE",
                dateRangeText: "100 – 117 CE",
                precision: "dated_by_context",
                justificationLocalized: {
                  ar: "بناءً على وجود الفيلق الثالث وربطه بقاعدة تيمقاد.",
                  fr: "Basé sur la mention de Legio III Augusta et Thamugadi.",
                  en: "Based on Legio III Augusta and Thamugadi corpus match.",
                },
                sources: ["EDCS-06100609"],
              },
              lexiconEntries: [
                {
                  term: "IMP",
                  normalized: "Imperator",
                  category: "title",
                  literalMeaning: "Commander / Emperor",
                  linguisticPossibilities: ["Imperator (supreme military title)"],
                  ambiguous: false,
                },
              ],
              historicalEntities: [
                {
                  name: "Legio III Augusta",
                  category: "affiliation",
                  epistemicStatus: "explicit",
                  evidenceExcerpt: "LEG III AVG",
                },
              ],
              confirmedFactsLocalized: {
                ar: ["ذكر الفيلق الثالث أوغسطس صراحة على الحجر"],
                fr: ["Mention explicite de la Legio III Augusta"],
                en: ["Explicit mention of Legio III Augusta on the stone"],
              },
              scholarlyHypothesesLocalized: {
                ar: ["يرجح ارتباطه بتأسيس تيمقاد سنة 100م"],
                fr: ["Probablement lié à la fondation de Thamugadi"],
                en: ["Likely tied to the 100 CE foundation of Thamugadi"],
              },
              historicalCommentary: {
                ar: "النص يؤكد وجود الفيلق الثالث في تاموقادي.",
                fr: "Le texte atteste la présence de la IIIe Légion Auguste à Thamugadi.",
                en: "The text documents Legio III Augusta activity at Thamugadi.",
              },
              alternativeReadingsLocalized: { ar: [], fr: [], en: [] },
              uncertaintyNotesLocalized: { ar: [], fr: [], en: [] },
              limitationsLocalized: {
                ar: "غياب السطر الثالث قد يخفي اسم الوالي الإمبراطوري.",
                fr: "Absence du nom du légat impérial.",
                en: "Missing lower lines obscure the imperial legate's name.",
              },
              confidenceHeatmap: {
                highConfidence: "IMP CAESAR DIVI F LEG III AVG THAMVGADI",
                mediumConfidence: "",
                lowConfidence: "",
              },
            }),
          };
        },
      },
    };

    const { app } = await createApp({
      billingEngine: billing,
      aiClientFactory: () => mockAi as never,
    });

    const server = app.listen(0);
    try {
      const { port } = server.address() as AddressInfo;
      const resp = await fetch(`http://127.0.0.1:${port}/api/analyze-inscription`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer tok",
        },
        body: JSON.stringify({
          imageBase64: "AAAA".repeat(25),
          mimeType: "image/jpeg",
          siteHint: "Timgad",
          uiLanguage: "ar",
        }),
      });

      expect(resp.status).toBe(200);
      const data = await resp.json();
      expect(data.billing.refunded).toBeUndefined();
      expect(data.analysis.inscriptionDetected).toBe(true);
      expect(data.analysis.original_text).toBe("IMP CAESAR DIVI F\nLEG III AVG THAMVGADI");
      expect(data.analysis.scientific_transcription).toContain("Imp(erator)");
      expect(data.analysis.literal_translation.ar).toContain("الإمبراطور قيصر");
      expect(data.analysis.interpretive_translation.ar).toContain("نقيشة تذكارية");
      expect(data.analysis.persons[0].historicalMatchStatus).toBe("unconfirmed_homonym");
      expect(data.analysis.places[0].coordinatesVerified).toBe(true);
      expect(data.analysis.places[0].lat).toBe(35.4848);
      expect(data.analysis.source_references.length).toBeGreaterThanOrEqual(1);
      expect(data.analysis.source_references[0].accessDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    } finally {
      server.close();
    }
  });

  it("7. Generates enriched 14-section PDF data payloads preserving section rules", () => {
    const sections = buildReportSections({
      analysis: {
        fragmentId: "TMG-2355",
        original_text: "IMP CAESAR DIVI F",
        scientific_transcription: "Imp(erator) Caesar Divi f(ilius)",
        literal_translation: { ar: "الإمبراطور قيصر" },
        interpretive_translation: { ar: "نص تكريمي رسمي" },
        translation: { ar: "الإمبراطور قيصر", en: "Emperor Caesar" },
        persons: [
          {
            attestedForm: "IMP CAESAR",
            expandedName: "Imperator Caesar",
            historicalMatchStatus: "unconfirmed_homonym",
            evidenceExcerpt: "IMP CAESAR",
          },
        ],
        places: [
          {
            attestedForm: "THAMVGADI",
            ancientName: "Thamugadi",
            modernName: "Timgad",
            coordinatesVerified: true,
            lat: 35.4848,
            lon: 6.4686,
            verificationStatus: "verified",
          },
        ],
        source_references: [
          {
            sourceName: "EDCS",
            recordTitle: "CIL 08 2355",
            inscriptionId: "EDCS-06100609",
            directUrl: "https://edcs.hist.uzh.ch/monument/06100609",
            accessDate: "2026-12-11",
            sourceType: "primary_source",
            supportedClaim: "Direct epigraphic match",
            verificationStatus: "verified",
          },
        ],
      },
    });

    const sec10 = sections.find((s) => s.number === 10)!;
    const sec11 = sections.find((s) => s.number === 11)!;
    const sec12 = sections.find((s) => s.number === 12)!;
    expect(sec10.body).toContain("Imperator Caesar");
    expect(sec11.body).toContain("35.4848");
    expect(sec12.body).toContain("2026-12-11");
  });
});
