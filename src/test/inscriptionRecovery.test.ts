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
import { MAX_RECOVERY_ATTEMPTS } from "../../server/translationPipeline";
import {
  applyOpenCvAdaptiveThresholdRgba,
  applyOpenCvBilateralDenoiseRgba,
  applyOpenCvClaheRgba,
  applyOpenCvDeskewRgba,
  applyOpenCvSharpenRgba,
  detectInscriptionRoiAndGlyphsFromRgba,
} from "@/lib/opencvVision";
import { stripUndefinedDeep } from "@/lib/firestoreStore";

function makeSyntheticRgba(
  w: number,
  h: number,
  mode: "low_light_carved" | "low_contrast_carved" | "tilted_carved" | "blank_stone",
): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(w * h * 4);
  const tiltRad = (8 * Math.PI) / 180;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let val = 140;
      const idx = (y * w + x) * 4;
      if (mode === "blank_stone") {
        val = 142;
      } else if (mode === "low_light_carved") {
        const inZone = x >= 24 && x <= w - 24 && y >= 32 && y <= h - 32;
        const inBand = y % 26 >= 6 && y % 26 <= 16;
        const stroke = x % 9 < 4;
        val = inZone && inBand && stroke ? 10 : 28;
      } else if (mode === "low_contrast_carved") {
        const inZone = x >= 28 && x <= w - 28 && y >= 32 && y <= h - 32;
        const inBand = y % 24 >= 5 && y % 24 <= 15;
        const stroke = x % 8 < 3;
        val = inZone && inBand && stroke ? 114 : 138;
      } else if (mode === "tilted_carved") {
        const yRot = y - (x - w / 2) * Math.tan(tiltRad);
        const band = ((Math.round(yRot) % 28) + 28) % 28;
        const inBand = band >= 6 && band <= 16;
        const stroke = x % 9 < 4;
        val = inBand && stroke ? 24 : 202;
      }
      rgba[idx] = val;
      rgba[idx + 1] = val;
      rgba[idx + 2] = val;
      rgba[idx + 3] = 255;
    }
  }
  return rgba;
}

function makeStage3Stub(overrides: Record<string, unknown> = {}) {
  return {
    estimatedPeriod: "2nd Century CE",
    overallConfidence: 84,
    verificationStatus: "partial",
    sourceReliability: "medium",
    diplomatic: { content: "IMP CAESAR [---]", confidence: 82 },
    normalized: { content: "Imperator Caesar [---]", confidence: 80 },
    expanded: { content: "Imp(erator) Caesar [---]", confidence: 80 },
    scientificTranscription: "Imp(erator) Caesar [---]",
    epigraphicBreakdown: {
      confirmedText: "IMP CAESAR",
      uncertainReadings: "",
      missingOrRestored: "[---]",
      abbreviations: [{ abbr: "IMP", expansion: "Imperator", confidence: 92 }],
      leidenSymbolsUsed: ["[---]", "()"],
    },
    literalTranslation: {
      ar: "الإمبراطور قيصر [مفقود]",
      fr: "L'Empereur César [lacune]",
      en: "Emperor Caesar [lost]",
    },
    interpretiveTranslation: {
      ar: "نقيشة إمبراطورية محفوظ منها لقب قيصر [مفقود].",
      fr: "Dédicace impériale conservant le titre César [lacune].",
      en: "Imperial inscription preserving the title Caesar [lost].",
    },
    translationTiers: {
      ar: { literal: "الإمبراطور قيصر [مفقود]", linguistic: "الإمبراطور قيصر [مفقود]", interpretive: "نقيشة جزئية" },
      fr: { literal: "César [lacune]", linguistic: "César [lacune]", interpretive: "Inscription partielle" },
      en: { literal: "Caesar [lost]", linguistic: "Caesar [lost]", interpretive: "Partial inscription" },
    },
    linguisticAnalysis: {
      scriptAndDialect: { ar: "خط أثري", fr: "Écriture épigraphique", en: "Epigraphic script" },
      grammarAndSyntax: { ar: "تركيب اسمي", fr: "Syntagme nominal", en: "Nominal phrase" },
      vocabularyAndFormulas: { ar: "صيغ رسمية", fr: "Formules officielles", en: "Official formulae" },
      paleographicFeatures: { ar: "حروف محفورة", fr: "Lettres gravées", en: "Incised glyphs" },
      directionality: "ltr",
    },
    persons: [],
    placesExtracted: [],
    archaeologicalContext: {
      monumentType: { ar: "نصب حجري", fr: "Stèle", en: "Stone stele" },
      material: { ar: "حجر جيري", fr: "Calcaire", en: "Limestone" },
      epigraphicGenre: { ar: "نقيشة", fr: "Inscription", en: "Inscription" },
      summary: { ar: "توثيق أثري أولي.", fr: "Documentation préliminaire.", en: "Preliminary documentation." },
    },
    datingAnalysis: {
      periodLabel: "Undetermined",
      dateRangeText: "Insufficient epigraphic dating",
      precision: "insufficient_evidence",
      justificationLocalized: { ar: "نقص مؤشرات التأريخ.", fr: "Indices insuffisants.", en: "Insufficient dating evidence." },
      sources: [],
    },
    lexiconEntries: [],
    historicalEntities: [],
    confirmedFactsLocalized: { ar: ["نحت موجود على الحجر"], fr: ["Gravure attestée"], en: ["Carving attested on stone"] },
    scholarlyHypothesesLocalized: { ar: ["يلزم فحص إضافي"], fr: ["Examen complémentaire"], en: ["Needs specialist review"] },
    historicalCommentary: { ar: "قراءة أمينة من دون تخمين.", fr: "Lecture fidèle sans invention.", en: "Faithful reading without fabrication." },
    alternativeReadingsLocalized: { ar: [], fr: [], en: [] },
    uncertaintyNotesLocalized: { ar: ["أجزاء متآكلة [---]"], fr: ["Zones érodées [---]"], en: ["Eroded sections [---]"] },
    limitationsLocalized: { ar: "أجزاء غير مقروءة.", fr: "Zones illisibles.", en: "Illegible zones remain bracketed." },
    confidenceHeatmap: { highConfidence: "IMP", mediumConfidence: "", lowConfidence: "[---]" },
    ...overrides,
  };
}

describe("Epigraphi DZ Advanced Archaeological Recognition, OpenCV Recovery & 10-Case Test Suite", () => {
  const cleanupDirs: string[] = [];

  afterEach(() => {
    vi.restoreAllMocks();
    while (cleanupDirs.length > 0) {
      const dir = cleanupDirs.pop()!;
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore cleanup failure
      }
    }
  });

  const stubCorpusFetches = () => {
    const originalFetch = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith("http://127.0.0.1:")) {
        return originalFetch(input, init);
      }
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
  };

  it("0. OpenCV visual engine enhances low-light, low-contrast, tilted carvings and strips undefined fields safely for Firestore", async () => {
    const lowLight = makeSyntheticRgba(180, 140, "low_light_carved");
    const claheOut = await applyOpenCvClaheRgba(lowLight, 180, 140, 85);
    const bilateralOut = await applyOpenCvBilateralDenoiseRgba(claheOut, 180, 140, 40);
    const sharpOut = await applyOpenCvSharpenRgba(bilateralOut, 180, 140, 60);
    const threshOut = await applyOpenCvAdaptiveThresholdRgba(sharpOut, 180, 140, 80);
    expect(threshOut.length).toBe(lowLight.length);

    const lowLightDiag = await detectInscriptionRoiAndGlyphsFromRgba(lowLight, 180, 140);
    expect(lowLightDiag.engine).toBe("opencv");
    expect(lowLightDiag.hasCarvedRegion).toBe(true);
    expect(lowLightDiag.glyphCandidateCount).toBeGreaterThanOrEqual(4);
    expect(lowLightDiag.detectedRoiBox).not.toBeNull();

    const lowContrast = makeSyntheticRgba(180, 140, "low_contrast_carved");
    const lowContrastDiag = await detectInscriptionRoiAndGlyphsFromRgba(lowContrast, 180, 140);
    expect(lowContrastDiag.hasCarvedRegion).toBe(true);

    const tilted = makeSyntheticRgba(180, 140, "tilted_carved");
    const tiltedDiag = await detectInscriptionRoiAndGlyphsFromRgba(tilted, 180, 140);
    expect(Math.abs(tiltedDiag.estimatedTiltDeg)).toBeGreaterThanOrEqual(3);
    const deskewed = await applyOpenCvDeskewRgba(tilted, 180, 140, -tiltedDiag.estimatedTiltDeg);
    expect(deskewed.length).toBe(tilted.length);

    const blank = makeSyntheticRgba(180, 140, "blank_stone");
    const blankDiag = await detectInscriptionRoiAndGlyphsFromRgba(blank, 180, 140);
    expect(blankDiag.hasCarvedRegion).toBe(false);

    // Ensure Firestore payload sanitizer removes nested undefined fields
    const dirty = { a: 1, b: undefined, nested: { ok: "yes", bad: undefined }, arr: [1, undefined, { x: undefined, y: 2 }] };
    const clean = stripUndefinedDeep(dirty);
    expect(clean).toEqual({ a: 1, nested: { ok: "yes" }, arr: [1, { y: 2 }] });
    expect("bad" in (clean.nested as Record<string, unknown>)).toBe(false);
  });

  const makeTestHarness = () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "epigraphi-suite-"));
    cleanupDirs.push(tmpDir);
    const caller: AuthenticatedCaller = {
      uid: `u-${cleanupDirs.length}`,
      email: "researcher@epigraphi.dz",
      emailVerified: true,
      name: "Dr. Amine",
      isAdmin: false,
    };
    const billing = createPhase10BillingEngine({
      dbPath: path.join(tmpDir, "billing.sqlite"),
      verifyIdTokenFn: async () => caller,
    });
    return { billing, caller };
  };

  it("Cases 1–5: Clear Latin, Weathered Latin, Ancient Greek, Punic, and Libyco-Berber scripts are classified accurately without false rejection", async () => {
    stubCorpusFetches();
    const cases = [
      {
        name: "Case 1: Clear Latin",
        stage1: {
          inscriptionDetected: true,
          surfaceContainsInscription: true,
          readabilityState: "clear",
          probableCauseCode: "none",
          writingSystem: "Roman Latin Monumental",
          languageDetected: "Latin",
          scriptType: "Capitalis Monumentalis",
          ocrOriginalText: "D M S\nIVLIVS VICTOR VIXIT ANNIS LX",
          scientificTranscriptionDiplomatic: "D(is) M(anibus) S(acrum) | Iulius Victor vixit annis LX",
          ocrLines: [
            { lineNumber: 1, text: "D M S", confidence: 96, status: "confirmed" },
            { lineNumber: 2, text: "IVLIVS VICTOR VIXIT ANNIS LX", confidence: 93, status: "confirmed" },
          ],
          ocrTokens: [{ id: "t1", text: "IVLIVS", classification: "confirmed", confidence: 95, lineNumber: 2 }],
          visualConfidence: 94,
        },
        expectedClass: "clear_inscription",
        expectedSupport: "full",
      },
      {
        name: "Case 2: Weathered Latin",
        stage1: {
          inscriptionDetected: true,
          surfaceContainsInscription: true,
          readabilityState: "weathered",
          probableCauseCode: "severe_weathering",
          writingSystem: "Roman Latin",
          languageDetected: "Latin",
          scriptType: "Eroded Capitals",
          ocrOriginalText: "IMP CAES [---]\n[---] LEG III AVG",
          scientificTranscriptionDiplomatic: "IMP CAES [---] | [---] LEG III AVG",
          ocrLines: [
            { lineNumber: 1, text: "IMP CAES [---]", confidence: 68, status: "uncertain" },
            { lineNumber: 2, text: "[---] LEG III AVG", confidence: 64, status: "missing" },
          ],
          ocrTokens: [{ id: "t1", text: "[---]", classification: "missing", confidence: 20, lineNumber: 2 }],
          visualConfidence: 62,
        },
        expectedClass: "weathered_inscription",
        expectedSupport: "full",
      },
      {
        name: "Case 3: Ancient Greek",
        stage1: {
          inscriptionDetected: true,
          surfaceContainsInscription: true,
          readabilityState: "clear",
          probableCauseCode: "none",
          writingSystem: "Ancient Greek",
          languageDetected: "Ancient Greek",
          scriptType: "Greek Epigraphy",
          ocrOriginalText: "ΑΓΑΘΗΙ ΤΥΧΗΙ\nΜΝΗΜΗΣ ΧΑΡΙΝ",
          scientificTranscriptionDiplomatic: "Ἀγαθῇ Τύχῃ | μνήμης χάριν",
          ocrLines: [{ lineNumber: 1, text: "ΑΓΑΘΗΙ ΤΥΧΗΙ", confidence: 91, status: "confirmed" }],
          ocrTokens: [{ id: "t1", text: "ΤΥΧΗΙ", classification: "confirmed", confidence: 90, lineNumber: 1 }],
          visualConfidence: 90,
        },
        expectedClass: "clear_inscription",
        expectedSupport: "full",
      },
      {
        name: "Case 4: Punic / Neo-Punic",
        stage1: {
          inscriptionDetected: true,
          surfaceContainsInscription: true,
          readabilityState: "weathered",
          probableCauseCode: "unfamiliar_script",
          writingSystem: "Punic",
          languageDetected: "Punic",
          scriptType: "Neo-Punic Abjad",
          ocrOriginalText: "𐤋𐤀𐤃𐤍 𐤋𐤁𐤏𐤋 𐤇𐤌𐤍 [---]",
          scientificTranscriptionDiplomatic: "lʾdn lbʿl ḥmn [---]",
          ocrLines: [{ lineNumber: 1, text: "𐤋𐤀𐤃𐤍 𐤋𐤁𐤏𐤋 𐤇𐤌𐤍 [---]", confidence: 64, status: "uncertain" }],
          ocrTokens: [{ id: "t1", text: "𐤋𐤀𐤃𐤍", classification: "uncertain", confidence: 66, lineNumber: 1 }],
          visualConfidence: 65,
        },
        expectedClass: "weathered_inscription",
        expectedSupport: "partial",
      },
      {
        name: "Case 5: Libyco-Berber / Old Tifinagh",
        stage1: {
          inscriptionDetected: true,
          surfaceContainsInscription: true,
          readabilityState: "weathered",
          probableCauseCode: "unfamiliar_script",
          writingSystem: "Libyco-Berber",
          languageDetected: "Numidian Berber",
          scriptType: "Old Tifinagh Geometric",
          ocrOriginalText: "ⵣ ⵎ ⵛ ⵏ [---]",
          scientificTranscriptionDiplomatic: "Z M Š N [---]",
          ocrLines: [{ lineNumber: 1, text: "ⵣ ⵎ ⵛ ⵏ [---]", confidence: 61, status: "uncertain" }],
          ocrTokens: [{ id: "t1", text: "ⵣ", classification: "confirmed", confidence: 74, lineNumber: 1 }],
          visualConfidence: 63,
        },
        expectedClass: "weathered_inscription",
        expectedSupport: "partial",
      },
    ];

    for (const tc of cases) {
      const { billing } = makeTestHarness();
      let step = 0;
      const mockAi = {
        models: {
          generateContent: async () => {
            step += 1;
            if (step === 1) {
              return { text: JSON.stringify({ nonInscriptionReason: { ar: "", fr: "", en: "" }, ...tc.stage1 }) };
            }
            return {
              text: JSON.stringify(
                makeStage3Stub({
                  diplomatic: { content: tc.stage1.ocrOriginalText, confidence: tc.stage1.visualConfidence },
                  scientificTranscription: tc.stage1.scientificTranscriptionDiplomatic,
                }),
              ),
            };
          },
        },
      };

      const { app } = await createApp({ billingEngine: billing, aiClientFactory: () => mockAi as never });
      const server = app.listen(0);
      try {
        const { port } = server.address() as AddressInfo;
        const resp = await fetch(`http://127.0.0.1:${port}/api/analyze-inscription`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer tok" },
          body: JSON.stringify({ imageBase64: "AAAA".repeat(25), mimeType: "image/jpeg", uiLanguage: "ar" }),
        });
        expect(resp.status).toBe(200);
        const data = await resp.json();
        expect(data.analysis.inscriptionDetected).toBe(true);
        expect(data.analysis.classification).toBe(tc.expectedClass);
        expect(data.analysis.scriptCapability.supportLevel).toBe(tc.expectedSupport);
        expect(data.billing.refunded).toBeUndefined();
      } finally {
        server.close();
      }
    }
  });

  it("Cases 6–8: Poor lighting, tilted lines, and low-contrast inscriptions recover via bounded OpenCV recovery variants (<=3 attempts)", async () => {
    stubCorpusFetches();
    const scenarios = [
      { name: "Case 6: Poor Lighting -> Recovered via CLAHE Variant", variantId: "opencv_low_light_clahe" },
      { name: "Case 7: Tilted Lines -> Recovered via Deskew Variant", variantId: "opencv_clahe_deskew" },
      { name: "Case 8: Low Contrast Faint Carving -> Recovered via Relief Variant", variantId: "opencv_weathered_relief" },
    ];

    for (const sc of scenarios) {
      const { billing } = makeTestHarness();
      let calls = 0;
      const mockAi = {
        models: {
          generateContent: async () => {
            calls += 1;
            if (calls === 1) {
              // Attempt 1 (raw dim/tilted/low-contrast image) fails OCR but detects stone surface
              return {
                text: JSON.stringify({
                  inscriptionDetected: false,
                  surfaceContainsInscription: true,
                  readabilityState: "illegible",
                  probableCauseCode: "low_contrast",
                  nonInscriptionReason: { ar: "تباين منخفض جداً", fr: "Contraste faible", en: "Low contrast" },
                  writingSystem: "Undetermined",
                  languageDetected: "Undetermined",
                  scriptType: "Eroded",
                  ocrOriginalText: "",
                  scientificTranscriptionDiplomatic: "",
                  ocrLines: [],
                  ocrTokens: [],
                  visualConfidence: 18,
                }),
              };
            }
            if (calls === 2) {
              // Attempt 2 (OpenCV enhanced variant) succeeds!
              return {
                text: JSON.stringify({
                  inscriptionDetected: true,
                  surfaceContainsInscription: true,
                  readabilityState: "weathered",
                  probableCauseCode: "none",
                  nonInscriptionReason: { ar: "", fr: "", en: "" },
                  writingSystem: "Roman Latin",
                  languageDetected: "Latin",
                  scriptType: "Capitalis",
                  ocrOriginalText: "THAMVGADI FELIX",
                  scientificTranscriptionDiplomatic: "THAMVGADI FELIX",
                  ocrLines: [{ lineNumber: 1, text: "THAMVGADI FELIX", confidence: 84, status: "confirmed" }],
                  ocrTokens: [{ id: "t1", text: "THAMVGADI", classification: "confirmed", confidence: 85, lineNumber: 1 }],
                  visualConfidence: 84,
                }),
              };
            }
            // Attempt 3 -> Stage 3 interpretation
            return { text: JSON.stringify(makeStage3Stub({ diplomatic: { content: "THAMVGADI FELIX", confidence: 84 } })) };
          },
        },
      };

      const { app } = await createApp({ billingEngine: billing, aiClientFactory: () => mockAi as never });
      const server = app.listen(0);
      try {
        const { port } = server.address() as AddressInfo;
        const resp = await fetch(`http://127.0.0.1:${port}/api/analyze-inscription`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer tok" },
          body: JSON.stringify({
            imageBase64: "AAAA".repeat(25),
            recoveryVariants: [
              { presetId: sc.variantId, label: sc.name, imageBase64: "BBBB".repeat(25), mimeType: "image/jpeg" },
              { presetId: "opencv_adaptive_ink", label: "Adaptive Ink", imageBase64: "CCCC".repeat(25), mimeType: "image/jpeg" },
            ],
            mimeType: "image/jpeg",
            uiLanguage: "ar",
          }),
        });

        expect(resp.status).toBe(200);
        const data = await resp.json();
        expect(data.analysis.inscriptionDetected).toBe(true);
        expect(data.analysis.ocrOriginalText).toBe("THAMVGADI FELIX");
        expect(data.analysis.selectedRecoveryVariant).toBe(sc.variantId);
        expect(data.analysis.recoveryAttempts.length).toBeLessThanOrEqual(MAX_RECOVERY_ATTEMPTS);
        expect(data.billing.refunded).toBeUndefined();
      } finally {
        server.close();
      }
    }
  });

  it("Cases 9–10 + State C/E: Blank stone & non-archaeological images reject with idempotent refund; Illegible stone classifies as C (never blank rock) and allows partial continuation", async () => {
    stubCorpusFetches();

    // Case 9 & Case 10: Blank stone / Non-archaeological photo -> D (non_inscription) + idempotent refund
    for (const caseLabel of ["blank_stone", "non_archaeological"]) {
      const { billing, caller } = makeTestHarness();
      const mockAi = {
        models: {
          generateContent: async () => ({
            text: JSON.stringify({
              inscriptionDetected: false,
              surfaceContainsInscription: false,
              readabilityState: "none",
              probableCauseCode: caseLabel,
              probableCause: {
                ar: caseLabel === "blank_stone" ? "سطح حجري أملس خالٍ من الكتابة." : "صورة غير أثرية بدون نقوش.",
                fr: "Surface sans inscription.",
                en: "No carved inscription present.",
              },
              nonInscriptionReason: {
                ar: caseLabel === "blank_stone" ? "سطح حجري أملس خالٍ من الكتابة." : "صورة غير أثرية بدون نقوش.",
                fr: "Surface sans inscription.",
                en: "No carved inscription present.",
              },
              writingSystem: "None",
              languageDetected: "None",
              scriptType: "None",
              ocrOriginalText: "",
              scientificTranscriptionDiplomatic: "",
              ocrLines: [],
              ocrTokens: [],
              visualConfidence: 0,
            }),
          }),
        },
      };

      const { app } = await createApp({ billingEngine: billing, aiClientFactory: () => mockAi as never });
      const server = app.listen(0);
      try {
        const { port } = server.address() as AddressInfo;
        const resp = await fetch(`http://127.0.0.1:${port}/api/analyze-inscription`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer tok" },
          body: JSON.stringify({ imageBase64: "AAAA".repeat(25), mimeType: "image/jpeg", uiLanguage: "ar" }),
        });
        const data = await resp.json();
        expect(data.analysis.classification).toBe("non_inscription");
        expect(data.analysis.canProceedPartialAnalysis).toBe(false);
        expect(data.billing.refunded).toBe(true);

        // Verify idempotency: calling failTranslationReservation twice does NOT double-credit free trial!
        const overviewBefore = billing.getUserOverview(caller.uid, caller.email);
        billing.failTranslationReservation(data.billing.reservationId, "duplicate refund attempt");
        const overviewAfter = billing.getUserOverview(caller.uid, caller.email);
        expect(overviewAfter.freeTrial.remainingFreeTranslations).toBe(overviewBefore.freeTrial.remainingFreeTranslations);
        expect(overviewAfter.freeTrial.remainingFreeTranslations).toBe(1);
      } finally {
        server.close();
      }
    }

    // State C (Illegible stone present via OpenCV ROI) -> NOT labeled non_inscription, refunds credit, supports forceContinuePartial!
    {
      const { billing } = makeTestHarness();
      let step = 0;
      const mockAi = {
        models: {
          generateContent: async () => {
            step += 1;
            if (step <= 2) {
              return {
                text: JSON.stringify({
                  inscriptionDetected: false,
                  surfaceContainsInscription: true,
                  readabilityState: "illegible",
                  probableCauseCode: "severe_weathering",
                  detectedRoiBox: { ymin: 150, xmin: 120, ymax: 820, xmax: 880 },
                  nonInscriptionReason: {
                    ar: "يوجد نقش حجري متآكل لكن النص متعذّر القراءة حالياً.",
                    fr: "Zone gravée érodée détectée mais illisible.",
                    en: "Heavily weathered inscription detected on stone.",
                  },
                  writingSystem: "Undetermined",
                  languageDetected: "Undetermined",
                  scriptType: "Eroded Carving",
                  ocrOriginalText: "",
                  scientificTranscriptionDiplomatic: "",
                  ocrLines: [],
                  ocrTokens: [],
                  visualConfidence: 32,
                }),
              };
            }
            return { text: JSON.stringify(makeStage3Stub({ diplomatic: { content: "[غير مقروء / ---]", confidence: 30 } })) };
          },
        },
      };

      const { app } = await createApp({ billingEngine: billing, aiClientFactory: () => mockAi as never });
      const server = app.listen(0);
      try {
        const { port } = server.address() as AddressInfo;
        const respC = await fetch(`http://127.0.0.1:${port}/api/analyze-inscription`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer tok" },
          body: JSON.stringify({
            imageBase64: "AAAA".repeat(25),
            cvDiagnostics: {
              hasCarvedRegion: true,
              carvedDensityScore: 44,
              rowStructureScore: 52,
              estimatedTiltDeg: 0,
              contoursCount: 30,
              glyphCandidateCount: 14,
              detectedRoiBox: { x: 0.12, y: 0.15, w: 0.76, h: 0.67 },
              engine: "opencv",
            },
            uiLanguage: "ar",
          }),
        });
        const dataC = await respC.json();
        expect(dataC.analysis.classification).toBe("illegible_inscription");
        expect(dataC.analysis.surfaceContainsInscription).toBe(true);
        expect(dataC.analysis.canProceedPartialAnalysis).toBe(true);
        expect(dataC.analysis.detectedRoiBox).toEqual({ x: 0.12, y: 0.15, w: 0.76, h: 0.67 });
        expect(dataC.billing.refunded).toBe(true);

        // User explicitly clicks "Continue Partial Inspection"
        const respPartial = await fetch(`http://127.0.0.1:${port}/api/analyze-inscription`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer tok" },
          body: JSON.stringify({
            imageBase64: "AAAA".repeat(25),
            forceContinuePartial: true,
            uiLanguage: "ar",
          }),
        });
        const dataPartial = await respPartial.json();
        expect(dataPartial.analysis.inscriptionDetected).toBe(true);
        expect(dataPartial.analysis.classification).toBe("illegible_inscription");
        expect(dataPartial.analysis.ocrOriginalText).toContain("[غير مقروء");
        expect(dataPartial.billing.refunded).toBeUndefined();
      } finally {
        server.close();
      }
    }
  });
});
