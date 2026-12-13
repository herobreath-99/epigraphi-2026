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
import { resolveDetectionOutcome, validateStage1DetectionPayload } from "@/lib/detectionValidation";
import { analyzeInscriptionVision, EpigraphiApiError } from "@/lib/epigraphiApi";

function validStage3Json() {
  return JSON.stringify({
    estimatedPeriod: "2nd Century CE",
    overallConfidence: 91,
    verificationStatus: "partial",
    sourceReliability: "medium",
    diplomatic: { content: "IMP CAESAR THAMVGADI", confidence: 90 },
    normalized: { content: "Imperator Caesar Thamugadi", confidence: 90 },
    expanded: { content: "Imp(erator) Caesar Thamugadi", confidence: 90 },
    scientificTranscription: "Imp(erator) Caesar Thamugadi",
    epigraphicBreakdown: {
      confirmedText: "IMP CAESAR THAMVGADI",
      uncertainReadings: "",
      missingOrRestored: "",
      abbreviations: [{ abbr: "IMP", expansion: "Imperator", confidence: 95 }],
      leidenSymbolsUsed: ["()"],
    },
    literalTranslation: {
      ar: "الإمبراطور قيصر بتاموقادي",
      fr: "L'Empereur César à Thamugadi",
      en: "Emperor Caesar at Thamugadi",
    },
    interpretiveTranslation: {
      ar: "نقش إمبراطوري رسمي محفوظ بتاموقادي.",
      fr: "Dédicace impériale conservée à Thamugadi.",
      en: "Imperial dedication preserved at Thamugadi.",
    },
    translationTiers: {
      ar: { literal: "الإمبراطور قيصر", linguistic: "الإمبراطور قيصر", interpretive: "نقيشة تذكارية" },
      fr: { literal: "César", linguistic: "César", interpretive: "Dédicace" },
      en: { literal: "Caesar", linguistic: "Caesar", interpretive: "Dedication" },
    },
    linguisticAnalysis: {
      scriptAndDialect: { ar: "لاتيني", fr: "Latin", en: "Latin" },
      grammarAndSyntax: { ar: "مرفوع", fr: "Nominatif", en: "Nominative" },
      vocabularyAndFormulas: { ar: "لقب رسمي", fr: "Formule officielle", en: "Official title" },
      paleographicFeatures: { ar: "حفر عميق", fr: "Gravure profonde", en: "Deep carving" },
      directionality: "ltr",
    },
    persons: [],
    placesExtracted: [],
    archaeologicalContext: {
      monumentType: { ar: "نصب", fr: "Stèle", en: "Stele" },
      material: { ar: "حجر جيري", fr: "Calcaire", en: "Limestone" },
      epigraphicGenre: { ar: "نقش رسمي", fr: "Épigraphie", en: "Inscription" },
      summary: { ar: "معلم أثري", fr: "Monument", en: "Monument" },
    },
    datingAnalysis: {
      periodLabel: "2nd Century CE",
      dateRangeText: "100 – 199 CE",
      precision: "estimated_century",
      justificationLocalized: { ar: "بناءً على الصيغة.", fr: "Selon la formule.", en: "By formula." },
      sources: [],
    },
    lexiconEntries: [],
    historicalEntities: [],
    confirmedFactsLocalized: { ar: ["نص واضح"], fr: ["Texte clair"], en: ["Clear text"] },
    scholarlyHypothesesLocalized: { ar: ["يحتمل إكماله"], fr: ["Complément probable"], en: ["Probable rest"] },
    historicalCommentary: { ar: "نقيشة واضحة.", fr: "Inscription claire.", en: "Clear inscription." },
    alternativeReadingsLocalized: { ar: [], fr: [], en: [] },
    uncertaintyNotesLocalized: { ar: [], fr: [], en: [] },
    limitationsLocalized: { ar: "مقتطف.", fr: "Extrait.", en: "Excerpt." },
    confidenceHeatmap: { highConfidence: "IMP CAESAR THAMVGADI", mediumConfidence: "", lowConfidence: "" },
  });
}

describe("Epigraphi DZ Critical Runtime Fix — inscriptionDetected Undefined & 10 Failure Modes", () => {
  const cleanupDirs: string[] = [];

  afterEach(() => {
    vi.restoreAllMocks();
    while (cleanupDirs.length > 0) {
      const dir = cleanupDirs.pop()!;
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    }
  });

  const setupServerHarness = () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "epigraphi-rt-"));
    cleanupDirs.push(tmpDir);
    const caller: AuthenticatedCaller = {
      uid: `rt-${cleanupDirs.length}`,
      email: "tester@epigraphi.dz",
      emailVerified: true,
      name: "Dr. Karima",
      isAdmin: false,
    };
    const billing = createPhase10BillingEngine({
      dbPath: path.join(tmpDir, "billing.sqlite"),
      verifyIdTokenFn: async () => caller,
    });
    return { billing, caller };
  };

  const stubExternalCorpora = () => {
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

  it("1 & 2. Resolves explicit inscriptionDetected = true (State A) and inscriptionDetected = false (State B)", () => {
    const stateA = resolveDetectionOutcome({
      analysis: {
        inscriptionDetected: true,
        classification: "clear_inscription",
        ocrOriginalText: "IMP CAESAR",
      },
    });
    expect(stateA.state).toBe("detected");
    expect(stateA.inscriptionDetected).toBe(true);

    const stateB = resolveDetectionOutcome({
      analysis: {
        inscriptionDetected: false,
        classification: "non_inscription",
        nonInscriptionReason: { ar: "حجر أملس بلا نقش", fr: "Surface vierge", en: "Blank stone" },
      },
    });
    expect(stateB.state).toBe("not_detected");
    expect(stateB.inscriptionDetected).toBe(false);
  });

  it("3. Handles completely missing detection object (client & server): classifies as unavailable (State C), NEVER false, and refunds once", async () => {
    // Client-side missing objects never throw TypeError and never return false
    for (const badPayload of [undefined, null, {}, { source: "AI" }, { analysis: undefined }, { analysis: {} }]) {
      const outcome = resolveDetectionOutcome(badPayload);
      expect(outcome.state).toBe("unavailable");
      expect(outcome.inscriptionDetected).toBeNull();
    }

    // Raw Stage 1 empty `{}` rejected by Zod validator instead of becoming non_inscription
    const stage1Check = validateStage1DetectionPayload({});
    expect(stage1Check.ok).toBe(false);

    // Server end-to-end when Gemini Stage 1 returns `{}` (no detection fields at all)
    const { billing } = setupServerHarness();
    const mockAi = {
      models: {
        generateContent: async () => ({ text: "{}" }),
      },
    };
    const { app } = await createApp({
      billingEngine: billing,
      aiClientFactory: () => mockAi as never,
    });
    const server = app.listen(0);
    try {
      const { port } = server.address() as AddressInfo;
      const before = await (await fetch(`http://127.0.0.1:${port}/api/billing/overview`, {
        headers: { Authorization: "Bearer tok" },
      })).json();

      const resp = await fetch(`http://127.0.0.1:${port}/api/analyze-inscription`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer tok" },
        body: JSON.stringify({ imageBase64: "AAAA".repeat(25), mimeType: "image/jpeg" }),
      });

      expect(resp.status).toBe(502);
      const data = await resp.json();
      expect(data.detectionState).toBe("unavailable");
      expect(data.refunded).toBe(true);
      expect(data.analysis?.classification).not.toBe("non_inscription");

      const after = await (await fetch(`http://127.0.0.1:${port}/api/billing/overview`, {
        headers: { Authorization: "Bearer tok" },
      })).json();
      expect(after.freeTrial.remainingFreeTranslations).toBe(before.freeTrial.remainingFreeTranslations);
    } finally {
      server.close();
    }
  });

  it("4 & 5. Rejects empty API responses and invalid JSON on client & server without throwing undefined TypeError", async () => {
    // 4a. Client fetch receives HTTP 200 with completely empty body
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("", { status: 200 }));
    await expect(
      analyzeInscriptionVision({ imageBase64: "AAAA".repeat(25) }),
    ).rejects.toMatchObject({
      name: "EpigraphiApiError",
      code: "EMPTY_API_RESPONSE",
      detectionState: "unavailable",
    });

    // 4b. Client fetch receives HTTP 200 `{}` missing analysis
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    await expect(
      analyzeInscriptionVision({ imageBase64: "AAAA".repeat(25) }),
    ).rejects.toMatchObject({
      name: "EpigraphiApiError",
      code: "ANALYSIS_OBJECT_MISSING",
      detectionState: "unavailable",
    });

    // 5a. Client fetch receives invalid HTML/non-JSON body
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("<html>502 Bad Gateway</html>", { status: 502 }),
    );
    await expect(
      analyzeInscriptionVision({ imageBase64: "AAAA".repeat(25) }),
    ).rejects.toMatchObject({
      name: "EpigraphiApiError",
      code: "INVALID_JSON_RESPONSE",
      detectionState: "api_failed",
    });

    // 5b. Server Gemini Stage 1 returns corrupted/invalid JSON -> State C, refunded, not false non_inscription
    const { billing } = setupServerHarness();
    const mockAi = {
      models: {
        generateContent: async () => ({ text: "{broken json without closure" }),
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
        headers: { "Content-Type": "application/json", Authorization: "Bearer tok" },
        body: JSON.stringify({ imageBase64: "AAAA".repeat(25), mimeType: "image/jpeg" }),
      });
      expect(resp.status).toBe(502);
      const data = await resp.json();
      expect(data.code).toBe("INVALID_DETECTION_JSON");
      expect(data.detectionState).toBe("unavailable");
      expect(data.refunded).toBe(true);
    } finally {
      server.close();
    }
  });

  it("6 & 7. Handles Gemini failure and OCR/Stage-3 failure cleanly with quota refund and preserved Stage 1 partial OCR", async () => {
    // 6. Gemini throws API failure (e.g. 503 high demand) -> refunded once, api_failed
    {
      const { billing } = setupServerHarness();
      const mockAi = {
        models: {
          generateContent: async () => {
            const err = new Error("Service temporarily unavailable") as Error & { status?: number };
            err.status = 503;
            throw err;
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
          headers: { "Content-Type": "application/json", Authorization: "Bearer tok" },
          body: JSON.stringify({ imageBase64: "AAAA".repeat(25), mimeType: "image/jpeg" }),
        });
        expect(resp.status).toBe(503);
        const data = await resp.json();
        expect(data.detectionState).toBe("api_failed");
        expect(data.refunded).toBe(true);

        const overview = await (await fetch(`http://127.0.0.1:${port}/api/billing/overview`, {
          headers: { Authorization: "Bearer tok" },
        })).json();
        expect(overview.freeTrial.remainingFreeTranslations).toBe(1);
      } finally {
        server.close();
      }
    }

    // 7. Stage 1 OCR succeeds (`IMP CAESAR`), Stage 3 interpretation fails -> refunds quota AND preserves partialAnalysis
    {
      stubExternalCorpora();
      const { billing } = setupServerHarness();
      let call = 0;
      const mockAi = {
        models: {
          generateContent: async () => {
            call += 1;
            if (call === 1) {
              return {
                text: JSON.stringify({
                  inscriptionDetected: true,
                  surfaceContainsInscription: true,
                  readabilityState: "clear",
                  writingSystem: "Roman Latin Monumental",
                  languageDetected: "Latin",
                  ocrOriginalText: "IMP CAESAR",
                  ocrLines: [{ lineNumber: 1, text: "IMP CAESAR", confidence: 92, status: "confirmed" }],
                  visualConfidence: 92,
                }),
              };
            }
            return { text: "" }; // Stage 3 returns empty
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
          headers: { "Content-Type": "application/json", Authorization: "Bearer tok" },
          body: JSON.stringify({ imageBase64: "AAAA".repeat(25), mimeType: "image/jpeg" }),
        });
        expect(resp.status).toBe(502);
        const data = await resp.json();
        expect(data.code).toBe("STAGE3_INTERPRETATION_FAILED");
        expect(data.refunded).toBe(true);
        expect(data.partialAnalysis?.inscriptionDetected).toBe(true);
        expect(data.partialAnalysis?.ocrOriginalText).toBe("IMP CAESAR");

        const overview = await (await fetch(`http://127.0.0.1:${port}/api/billing/overview`, {
          headers: { Authorization: "Bearer tok" },
        })).json();
        expect(overview.freeTrial.remainingFreeTranslations).toBe(1);
      } finally {
        server.close();
      }
    }
  });

  it("8. Handles internet/network disconnection cleanly without crashing", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(
      analyzeInscriptionVision({ imageBase64: "AAAA".repeat(25) }),
    ).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof EpigraphiApiError &&
        err.code === "NETWORK_ERROR" &&
        err.detectionState === "api_failed"
      );
    });
  });

  it("9 & 10. Recovers cleanly on retry after error and completes full analysis while preserving quota integrity", async () => {
    stubExternalCorpora();
    const { billing } = setupServerHarness();
    let call = 0;
    const mockAi = {
      models: {
        generateContent: async () => {
          call += 1;
          // Attempt 1 fails with empty Stage 1 response
          if (call === 1) {
            return { text: "" };
          }
          // Retry: Stage 1 succeeds, Stage 3 succeeds
          if (call === 2) {
            return {
              text: JSON.stringify({
                inscriptionDetected: true,
                surfaceContainsInscription: true,
                readabilityState: "clear",
                writingSystem: "Roman Latin Monumental",
                languageDetected: "Latin",
                ocrOriginalText: "IMP CAESAR THAMVGADI",
                ocrLines: [{ lineNumber: 1, text: "IMP CAESAR THAMVGADI", confidence: 94, status: "confirmed" }],
                visualConfidence: 94,
              }),
            };
          }
          return { text: validStage3Json() };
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

      // Run 1: fails cleanly (EMPTY_MODEL_RESPONSE) and refunds free trial
      const failResp = await fetch(`http://127.0.0.1:${port}/api/analyze-inscription`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer tok" },
        body: JSON.stringify({ imageBase64: "AAAA".repeat(25), mimeType: "image/jpeg" }),
      });
      expect(failResp.status).toBe(502);
      const failData = await failResp.json();
      expect(failData.refunded).toBe(true);

      const midOverview = await (await fetch(`http://127.0.0.1:${port}/api/billing/overview`, {
        headers: { Authorization: "Bearer tok" },
      })).json();
      expect(midOverview.freeTrial.remainingFreeTranslations).toBe(1);

      // Run 2 (Retry): completes full Stage 1 -> Stage 2 -> Stage 3 cleanly and consumes free trial once
      const okResp = await fetch(`http://127.0.0.1:${port}/api/analyze-inscription`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer tok" },
        body: JSON.stringify({ imageBase64: "AAAA".repeat(25), mimeType: "image/jpeg" }),
      });
      expect(okResp.status).toBe(200);
      const okData = await okResp.json();
      expect(okData.analysis.inscriptionDetected).toBe(true);
      expect(okData.analysis.ocrOriginalText).toBe("IMP CAESAR THAMVGADI");
      expect(okData.analysis.literal_translation.ar).toContain("تيمقاد".slice(0, 0) + "تاموقادي");
      expect(okData.billing.refunded).toBeUndefined();

      const endOverview = await (await fetch(`http://127.0.0.1:${port}/api/billing/overview`, {
        headers: { Authorization: "Bearer tok" },
      })).json();
      expect(endOverview.freeTrial.remainingFreeTranslations).toBe(0);
      expect(endOverview.freeTrial.status).toBe("FREE_TRIAL_USED");
    } finally {
      server.close();
    }
  });
});
