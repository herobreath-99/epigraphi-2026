import { z } from "zod";
import type { LocalizedTextBlock, ScanAnalysis } from "./firestoreStore";

/**
 * Unified 4-State Detection Classification (Requirements 2 & 3):
 * - A ("detected"):     inscriptionDetected === true
 * - B ("not_detected"): inscriptionDetected === false (verified inspection found no readable text)
 * - C ("unavailable"):  Detection object/response missing, malformed, null, or incomplete
 * - D ("api_failed"):   Network, HTTP 4xx/5xx, timeout, or upstream Gemini/OCR failure
 *
 * CRITICAL INVARIANT: States C and D are NEVER converted into State B (`inscriptionDetected = false`).
 */
export type DetectionOutcomeState =
  | "detected"
  | "not_detected"
  | "unavailable"
  | "api_failed";

export interface ResolvedDetectionOutcome {
  state: DetectionOutcomeState;
  /** Strictly true (A), false (B), or null (C / D — never silently coerced to false) */
  inscriptionDetected: boolean | null;
  analysis: ScanAnalysis | null;
  reasonCode: string;
  userMessage: LocalizedTextBlock;
}

const LocalizedTextPartialSchema = z
  .object({
    ar: z.string().optional(),
    fr: z.string().optional(),
    en: z.string().optional(),
  })
  .passthrough();

const LocalizedListPartialSchema = z
  .object({
    ar: z.array(z.string()).optional(),
    fr: z.array(z.string()).optional(),
    en: z.array(z.string()).optional(),
  })
  .passthrough();

const NormalizedBoxRawSchema = z
  .object({
    ymin: z.number().optional(),
    xmin: z.number().optional(),
    ymax: z.number().optional(),
    xmax: z.number().optional(),
    x: z.number().optional(),
    y: z.number().optional(),
    w: z.number().optional(),
    h: z.number().optional(),
  })
  .passthrough();

const READABILITY_STATES = new Set(["clear", "weathered", "illegible", "uncertain", "none"]);

/**
 * Runtime Zod validator for raw Stage 1 Detection/OCR JSON returned by Gemini.
 * Guarantees we distinguish genuine `false` inspection from missing/corrupt detection payloads.
 */
export const Stage1DetectionRawSchema = z
  .object({
    inscriptionDetected: z.boolean().optional(),
    surfaceContainsInscription: z.boolean().optional(),
    readabilityState: z.string().optional(),
    probableCauseCode: z.string().optional(),
    probableCause: LocalizedTextPartialSchema.optional(),
    photographyTips: LocalizedListPartialSchema.optional(),
    detectedRoiBox: NormalizedBoxRawSchema.nullable().optional(),
    nonInscriptionReason: LocalizedTextPartialSchema.optional(),
    fragmentId: z.string().optional(),
    writingSystem: z.string().optional(),
    languageDetected: z.string().optional(),
    scriptType: z.string().optional(),
    provinceCandidate: z.string().optional(),
    siteCandidate: z.string().optional(),
    inscriptionCondition: z.string().optional(),
    ocrOriginalText: z.string().optional(),
    scientificTranscriptionDiplomatic: z.string().optional(),
    ocrLines: z.array(z.record(z.unknown())).optional(),
    ocrTokens: z.array(z.record(z.unknown())).optional(),
    illegibleAreas: z.array(z.string()).optional(),
    searchHints: z
      .object({
        catalogIds: z.array(z.string()).optional(),
        personalNames: z.array(z.string()).optional(),
        deities: z.array(z.string()).optional(),
        places: z.array(z.string()).optional(),
        keywords: z.array(z.string()).optional(),
      })
      .passthrough()
      .optional(),
    visualConfidence: z.number().optional(),
  })
  .passthrough()
  .superRefine((val, ctx) => {
    const hasBoolDetected = typeof val.inscriptionDetected === "boolean";
    const hasBoolSurface = typeof val.surfaceContainsInscription === "boolean";
    const normReadState = String(val.readabilityState || "").trim().toLowerCase();
    const hasValidReadState = READABILITY_STATES.has(normReadState);
    const hasNonEmptyOcr = typeof val.ocrOriginalText === "string" && val.ocrOriginalText.trim().length >= 2;

    if (!hasBoolDetected && !hasBoolSurface && !hasValidReadState && !hasNonEmptyOcr) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Stage 1 detection payload lacks required detection signals (inscriptionDetected / surfaceContainsInscription / readabilityState).",
      });
    }
  });

export type ValidatedStage1Detection = z.infer<typeof Stage1DetectionRawSchema>;

/**
 * Runtime Zod validator for `/api/analyze-inscription` HTTP response objects.
 * Prevents `Cannot read properties of undefined (reading 'inscriptionDetected')` on empty/partial API responses.
 */
export const ScanAnalysisDetectionSchema = z
  .object({
    inscriptionDetected: z.boolean().optional(),
    classification: z
      .enum(["clear_inscription", "weathered_inscription", "illegible_inscription", "non_inscription", "uncertain"])
      .optional(),
    surfaceContainsInscription: z.boolean().optional(),
    ocrOriginalText: z.string().optional(),
    original_text: z.string().optional(),
    writingSystem: z.string().optional(),
    languageDetected: z.string().optional(),
    scriptType: z.string().optional(),
    probableCauseCode: z.string().optional(),
    probableCause: LocalizedTextPartialSchema.optional(),
    nonInscriptionReason: LocalizedTextPartialSchema.optional(),
  })
  .passthrough();

export const AnalyzeInscriptionResponseSchema = z
  .object({
    source: z.string().optional(),
    model: z.string().optional(),
    engineVersion: z.string().optional(),
    analysis: ScanAnalysisDetectionSchema,
    billing: z
      .object({
        reservationId: z.string().optional(),
        entitlementSource: z.enum(["free_trial", "subscription_period", "purchased_credits"]).optional(),
        refunded: z.boolean().optional(),
        classification: z.string().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export function validateStage1DetectionPayload(raw: unknown): {
  ok: true;
  data: ValidatedStage1Detection;
} | {
  ok: false;
  reasonCode: string;
  error: string;
} {
  if (raw === null || raw === undefined || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      ok: false,
      reasonCode: "DETECTION_OBJECT_MISSING",
      error: "Stage 1 detection object is missing or not a JSON object.",
    };
  }
  const parsed = Stage1DetectionRawSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      reasonCode: "DETECTION_SCHEMA_INVALID",
      error: parsed.error.issues.map((i) => i.message).join("; "),
    };
  }
  return { ok: true, data: parsed.data };
}

/**
 * Inspects an API response or `analysis` object and classifies cleanly into A / B / C / D.
 * Never throws TypeError on undefined/null detection objects, and NEVER coerces C/D into `false`.
 */
export function resolveDetectionOutcome(
  responseOrAnalysis: unknown,
  context?: { apiFailed?: boolean; errorCode?: string; errorMessage?: string },
): ResolvedDetectionOutcome {
  if (context?.apiFailed) {
    return {
      state: "api_failed",
      inscriptionDetected: null,
      analysis: null,
      reasonCode: context.errorCode || "API_FAILURE",
      userMessage: {
        ar: context.errorMessage || "تعذر إتمام الاتصال بمحرك التحليل أو OCR. لم تُرفض صورتك وبقي رصيدك محمياً — يمكنك إعادة المحاولة.",
        fr: context.errorMessage || "Échec de communication avec le moteur d'analyse / OCR. L'image n'a pas été rejetée — veuillez réessayer.",
        en: context.errorMessage || "Analysis / OCR engine request failed. Your image was not rejected and quota remains protected — please retry.",
      },
    };
  }

  if (!responseOrAnalysis || typeof responseOrAnalysis !== "object" || Array.isArray(responseOrAnalysis)) {
    return {
      state: "unavailable",
      inscriptionDetected: null,
      analysis: null,
      reasonCode: "DETECTION_OBJECT_MISSING",
      userMessage: {
        ar: "نتيجة كشف النقش غير متاحة حالياً (استجابة فارغة أو ناقصة). لم يتم تصنيف الصورة كحجر فارغ — يمكنك إعادة المحاولة.",
        fr: "Résultat de détection indisponible (réponse vide ou incomplète). L'image n'a pas été classée sans inscription — réessayez.",
        en: "Inscription detection result is unavailable (empty or incomplete response). The image was NOT rejected as blank — please retry.",
      },
    };
  }

  const obj = responseOrAnalysis as Record<string, unknown>;
  const looksLikeApiEnvelope =
    "analysis" in obj ||
    (!("inscriptionDetected" in obj) &&
      !("classification" in obj) &&
      ("source" in obj || "model" in obj || "billing" in obj || "ok" in obj));

  const candidate = "analysis" in obj ? obj.analysis : looksLikeApiEnvelope ? undefined : responseOrAnalysis;

  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return {
      state: "unavailable",
      inscriptionDetected: null,
      analysis: null,
      reasonCode: "ANALYSIS_OBJECT_MISSING",
      userMessage: {
        ar: "بيانات مرحلة التحليل والكشف غير متوفرة في استجابة الخادم. صورتك محفوظة ويمكنك إعادة المحاولة.",
        fr: "Les données de détection sont absentes de la réponse serveur. Votre image est conservée et vous pouvez réessayer.",
        en: "Detection/analysis payload is missing from the server response. Your image is preserved and you can retry.",
      },
    };
  }

  const check = ScanAnalysisDetectionSchema.safeParse(candidate);
  if (!check.success) {
    return {
      state: "unavailable",
      inscriptionDetected: null,
      analysis: null,
      reasonCode: "ANALYSIS_SCHEMA_INVALID",
      userMessage: {
        ar: "استجابة مرحلة الكشف غير مكتملة أو غير صالحة. يمكنك إعادة تشغيل التحليل الآن.",
        fr: "Réponse de détection incomplète ou invalide. Vous pouvez relancer l'analyse.",
        en: "Detection stage returned an invalid or incomplete schema. You may retry analysis.",
      },
    };
  }

  const analysis = candidate as ScanAnalysis;
  const cls = analysis.classification;

  // Explicit boolean A or B
  if (analysis.inscriptionDetected === true) {
    return {
      state: "detected",
      inscriptionDetected: true,
      analysis,
      reasonCode: cls || "clear_inscription",
      userMessage: {
        ar: "تم اكتشاف نقش أثري بنجاح.",
        fr: "Inscription archéologique détectée.",
        en: "Archaeological inscription detected.",
      },
    };
  }

  if (analysis.inscriptionDetected === false) {
    return {
      state: "not_detected",
      inscriptionDetected: false,
      analysis,
      reasonCode: analysis.probableCauseCode || cls || "non_inscription",
      userMessage: {
        ar:
          analysis.probableCause?.ar ||
          analysis.nonInscriptionReason?.ar ||
          "تم فحص الصورة ولم يُعثر على نص مقروء.",
        fr:
          analysis.probableCause?.fr ||
          analysis.nonInscriptionReason?.fr ||
          "Image inspectée sans texte lisible détecté.",
        en:
          analysis.probableCause?.en ||
          analysis.nonInscriptionReason?.en ||
          "Image inspected with no readable inscription detected.",
      },
    };
  }

  // Fallback only if classification itself explicitly came from valid A/B states
  if (cls === "clear_inscription" || cls === "weathered_inscription") {
    return {
      state: "detected",
      inscriptionDetected: true,
      analysis: { ...analysis, inscriptionDetected: true },
      reasonCode: cls,
      userMessage: {
        ar: "تم اكتشاف نقش أثري بنجاح.",
        fr: "Inscription archéologique détectée.",
        en: "Archaeological inscription detected.",
      },
    };
  }

  if (cls === "non_inscription" || cls === "illegible_inscription" || cls === "uncertain") {
    return {
      state: "not_detected",
      inscriptionDetected: false,
      analysis: { ...analysis, inscriptionDetected: false },
      reasonCode: analysis.probableCauseCode || cls,
      userMessage: {
        ar: analysis.probableCause?.ar || "تم فحص الصورة وتحديد حالتها.",
        fr: analysis.probableCause?.fr || "Image inspectée.",
        en: analysis.probableCause?.en || "Image inspected.",
      },
    };
  }

  // Missing both boolean `inscriptionDetected` and explicit classification -> State C (Unavailable, NEVER false)
  return {
    state: "unavailable",
    inscriptionDetected: null,
    analysis: null,
    reasonCode: "INSCRIPTION_DETECTED_FLAG_MISSING",
    userMessage: {
      ar: "حالة اكتشاف النقش (inscriptionDetected) غير متوفرة في النتيجة المستلمة. لن يتم رفض الصورة تلقائياً — يرجى إعادة المحاولة.",
      fr: "L'indicateur inscriptionDetected est absent de la réponse. L'image n'est pas rejetée — veuillez réessayer.",
      en: "The inscriptionDetected field is missing from the detection response. The image was not falsely rejected — please retry.",
    },
  };
}
