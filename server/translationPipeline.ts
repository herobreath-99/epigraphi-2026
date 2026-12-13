import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import {
  buildPlaceEntriesFromVerified,
  searchMultiSourceCorpora,
  type MultiSourceSearchResponse,
} from "./epigraphicSources";
import type {
  ArchaeologicalContextRecord,
  ImageQualityMetrics,
  InscriptionClassification,
  LineAnnotationEntry,
  LineSegmentEntry,
  LinguisticAnalysisRecord,
  LocalizedListBlock,
  LocalizedTextBlock,
  NormalizedBox,
  OcrTokenEntry,
  OpenCvDiagnostics,
  PersonProsopographyEntry,
  ProcessingStageLog,
  RecoveryAttemptLog,
  ScanAnalysis,
  ScriptCapabilityMeta,
  SourceReferenceEntry,
} from "../src/lib/firestoreStore";

import {
  validateStage1DetectionPayload,
  type DetectionOutcomeState,
} from "../src/lib/detectionValidation";

const MODEL_ID = "gemini-4-hydrogen";
const OCR_ENGINE_VERSION = "epigraphi-gemini-4-hydrogen-v4";
export const MAX_RECOVERY_ATTEMPTS = 3;

export class EpigraphicPipelineError extends Error {
  status: number;
  code: string;
  stage: string;
  detectionState: DetectionOutcomeState;
  partialAnalysis: ScanAnalysis | null;

  constructor(
    message: string,
    options: {
      status?: number;
      code: string;
      stage: string;
      detectionState?: DetectionOutcomeState;
      partialAnalysis?: ScanAnalysis | null;
    },
  ) {
    super(message);
    this.name = "EpigraphicPipelineError";
    this.status = options.status ?? 502;
    this.code = options.code;
    this.stage = options.stage;
    this.detectionState = options.detectionState ?? "api_failed";
    this.partialAnalysis = options.partialAnalysis ?? null;
  }
}

function stripUndefinedServerDeep<T>(value: T): T {
  if (value === undefined) return undefined as T;
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedServerDeep(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === undefined) continue;
    out[k] = stripUndefinedServerDeep(v);
  }
  return out as T;
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function assertPlainJsonObject<T>(val: unknown): T {
  if (val === null || val === undefined || typeof val !== "object" || Array.isArray(val)) {
    throw new Error("Parsed JSON payload is null or not an object.");
  }
  return val as T;
}

function safeParseJson<T>(raw: string): T {
  const cleaned = stripCodeFences(raw);
  try {
    return assertPlainJsonObject<T>(JSON.parse(cleaned));
  } catch (err) {
    // Attempt conservative truncation recovery if an array/object hit token ceiling near the tail
    let depthCurly = 0;
    let depthSquare = 0;
    let inStr = false;
    let esc = false;
    let lastValidPos = -1;
    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (esc) {
        esc = false;
        continue;
      }
      if (ch === "\\" && inStr) {
        esc = true;
        continue;
      }
      if (ch === '"') {
        inStr = !inStr;
        continue;
      }
      if (!inStr) {
        if (ch === "{") depthCurly++;
        else if (ch === "}") {
          depthCurly--;
          if (depthCurly >= 0) lastValidPos = i;
        } else if (ch === "[") depthSquare++;
        else if (ch === "]") {
          depthSquare--;
          if (depthSquare >= 0) lastValidPos = i;
        }
      }
    }
    if (lastValidPos > 40) {
      let sliced = cleaned.slice(0, lastValidPos + 1).replace(/,\s*$/, "");
      // Rebalance remaining open brackets/braces conservatively
      let c = 0;
      let s = 0;
      let q = false;
      let e = false;
      for (const ch of sliced) {
        if (e) {
          e = false;
          continue;
        }
        if (ch === "\\" && q) {
          e = true;
          continue;
        }
        if (ch === '"') {
          q = !q;
          continue;
        }
        if (!q) {
          if (ch === "{") c++;
          else if (ch === "}") c--;
          else if (ch === "[") s++;
          else if (ch === "]") s--;
        }
      }
      if (!q && s >= 0 && c >= 0 && s <= 6 && c <= 6) {
        sliced += "]".repeat(s) + "}".repeat(c);
        try {
          return assertPlainJsonObject<T>(JSON.parse(sliced));
        } catch {
          // fall through to throw original parse error
        }
      }
    }
    throw err;
  }
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const anyErr = err as { status?: number; message?: string };
      const status = Number(anyErr?.status || 0);
      const msg = (anyErr?.message || "").toLowerCase();
      const transient = status === 429 || status >= 500 || msg.includes("unavailable") || msg.includes("timeout");
      if (!transient || attempt === retries) throw err;
      const delayMs = process.env.VITEST ? 15 * (attempt + 1) : 450 * (attempt + 1);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastErr;
}

export function classifyScriptCapability(
  writingSystem = "",
  scriptType = "",
  languageDetected = "",
): ScriptCapabilityMeta {
  const combined = `${writingSystem} ${scriptType} ${languageDetected}`.toLowerCase();

  if (combined.includes("punic") || combined.includes("phoenic") || combined.includes("بوني") || combined.includes("فينيق")) {
    return {
      scriptKey: "punic_neopunic",
      family: "Northwest Semitic (Punic / Neo-Punic)",
      direction: "rtl",
      supportLevel: "partial",
      capabilityNote: {
        ar: "دعم جزئي للخط البونيقي والبونيقي الحديث: نظام أبجدي ساكن من اليمين إلى اليسار؛ بعض القراءات تحتاج مراجعة متخصص لغياب الحركات ومحدودية فهرسة النقوش البونيقية.",
        fr: "Support partiel du punique / néo-punique (abjad de droite à gauche) : l'absence de voyelles et la couverture limitée des corpus rendent certaines lectures provisoires.",
        en: "Partial support for Punic / Neo-Punic (RTL consonantal abjad): unvocalized forms and smaller digital corpora mean several readings require specialist review.",
      },
    };
  }

  if (
    combined.includes("libyc") ||
    combined.includes("tifinagh") ||
    combined.includes("berber") ||
    combined.includes("ليبي") ||
    combined.includes("أمازيغ") ||
    combined.includes("تيفيناغ")
  ) {
    return {
      scriptKey: "libyco_berber",
      family: "Libyco-Berber / Old Tifinagh",
      direction: "bidirectional",
      supportLevel: "partial",
      capabilityNote: {
        ar: "دعم جزئي للخط الليبي البربري (تيفيناغ القديمة): الكتابة هندسية قد ترد عمودياً أو من اليمين أو اليسار، وفك دلالات الأسماء والألقاب المحلية غير مكتمل علمياً في عدة نقوش.",
        fr: "Support partiel du libyco-berbère : orientation variable (verticale/droite-gauche/gauche-droite) et lexique partiellement déchiffré nécessitant validation épigraphique.",
        en: "Partial support for Libyco-Berber / Old Tifinagh: variable orientation (vertical/RTL/LTR) and incomplete lexicon limit automated morphological precision.",
      },
    };
  }

  if (combined.includes("arab") || combined.includes("kuf") || combined.includes("عرب") || combined.includes("كوفي")) {
    return {
      scriptKey: "arabic_kufic",
      family: "Arabic / Epigraphic Kufic",
      direction: "rtl",
      supportLevel: "partial",
      capabilityNote: {
        ar: "دعم جزئي للخط العربي والكوفي المنقوش: إهمال النقط في الكوفي المبكر قد ينتج أكثر من قراءة محتملة للحروف المتشابهة.",
        fr: "Support partiel de l'arabe / coufique épigraphique : l'absence fréquente de points diacritiques en coufique ancien crée des ambiguïtés de lecture.",
        en: "Partial support for Arabic / Kufic epigraphy: undotted early angular letters can admit multiple paleographic readings.",
      },
    };
  }

  if (combined.includes("greek") || combined.includes("grec") || combined.includes("يونان")) {
    return {
      scriptKey: "ancient_greek",
      family: "Ancient Greek Epigraphy",
      direction: "ltr",
      supportLevel: "full",
      capabilityNote: {
        ar: "دعم متقدم للنقوش اليونانية القديمة مع إسناد المصطلحات وإشارة صريحة للثغرات التالفة.",
        fr: "Support complet du grec ancien épigraphique avec restitution prudente des lacunes selon Leiden.",
        en: "Full support for Ancient Greek epigraphy with strict Leiden apparatus and morphological analysis.",
      },
    };
  }

  if (combined.includes("latin") || combined.includes("لاتين")) {
    return {
      scriptKey: "latin",
      family: "Roman Latin Epigraphy",
      direction: "ltr",
      supportLevel: "full",
      capabilityNote: {
        ar: "دعم متقدم للنقوش اللاتينية الرومانية مع ربط مباشر بـ EDCS وEDH وArachne ومعجم الاختصارات.",
        fr: "Support complet de l'épigraphie latine avec recherche croisée EDCS, EDH, Arachne et abréviations.",
        en: "Full support for Roman Latin epigraphy with live EDCS/EDH/Arachne verification and siglum expansion.",
      },
    };
  }

  return {
    scriptKey: "mixed_or_uncertain",
    family: writingSystem || "Undetermined / Mixed Script",
    direction: "unknown",
    supportLevel: "experimental",
    capabilityNote: {
      ar: "نوع الخط غير محسوم كلياً؛ النتائج المعروضة أولية وتحتاج تحققاً بصرياً ومقارنة متخصصة.",
      fr: "Système d'écriture incertain ou mixte ; résultats provisoires nécessitant une vérification paléographique.",
      en: "Writing system is uncertain or mixed; findings are preliminary and require paleographic review.",
    },
  };
}

const localizedTextSchema = {
  type: Type.OBJECT,
  properties: {
    ar: { type: Type.STRING },
    fr: { type: Type.STRING },
    en: { type: Type.STRING },
  },
  required: ["ar", "fr", "en"],
};

const localizedListSchema = {
  type: Type.OBJECT,
  properties: {
    ar: { type: Type.ARRAY, items: { type: Type.STRING } },
    fr: { type: Type.ARRAY, items: { type: Type.STRING } },
    en: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ["ar", "fr", "en"],
};

const stage1Schema = {
  type: Type.OBJECT,
  properties: {
    inscriptionDetected: { type: Type.BOOLEAN },
    surfaceContainsInscription: { type: Type.BOOLEAN },
    readabilityState: { type: Type.STRING },
    probableCauseCode: { type: Type.STRING },
    probableCause: localizedTextSchema,
    photographyTips: localizedListSchema,
    detectedRoiBox: {
      type: Type.OBJECT,
      properties: {
        ymin: { type: Type.NUMBER },
        xmin: { type: Type.NUMBER },
        ymax: { type: Type.NUMBER },
        xmax: { type: Type.NUMBER },
      },
    },
    nonInscriptionReason: localizedTextSchema,
    fragmentId: { type: Type.STRING },
    writingSystem: { type: Type.STRING },
    languageDetected: { type: Type.STRING },
    scriptType: { type: Type.STRING },
    provinceCandidate: { type: Type.STRING },
    siteCandidate: { type: Type.STRING },
    inscriptionCondition: { type: Type.STRING },
    ocrOriginalText: { type: Type.STRING },
    scientificTranscriptionDiplomatic: { type: Type.STRING },
    ocrLines: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          lineNumber: { type: Type.NUMBER },
          text: { type: Type.STRING },
          notes: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
          status: { type: Type.STRING },
          box: {
            type: Type.OBJECT,
            properties: {
              ymin: { type: Type.NUMBER },
              xmin: { type: Type.NUMBER },
              ymax: { type: Type.NUMBER },
              xmax: { type: Type.NUMBER },
            },
          },
        },
        required: ["lineNumber", "text", "confidence"],
      },
    },
    ocrTokens: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          text: { type: Type.STRING },
          classification: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
          lineNumber: { type: Type.NUMBER },
          note: { type: Type.STRING },
          box: {
            type: Type.OBJECT,
            properties: {
              ymin: { type: Type.NUMBER },
              xmin: { type: Type.NUMBER },
              ymax: { type: Type.NUMBER },
              xmax: { type: Type.NUMBER },
            },
          },
        },
        required: ["id", "text", "classification", "confidence", "lineNumber"],
      },
    },
    illegibleAreas: { type: Type.ARRAY, items: { type: Type.STRING } },
    searchHints: {
      type: Type.OBJECT,
      properties: {
        catalogIds: { type: Type.ARRAY, items: { type: Type.STRING } },
        personalNames: { type: Type.ARRAY, items: { type: Type.STRING } },
        deities: { type: Type.ARRAY, items: { type: Type.STRING } },
        places: { type: Type.ARRAY, items: { type: Type.STRING } },
        keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
    },
    visualConfidence: { type: Type.NUMBER },
  },
  required: [
    "inscriptionDetected",
    "nonInscriptionReason",
    "writingSystem",
    "languageDetected",
    "scriptType",
    "ocrOriginalText",
    "scientificTranscriptionDiplomatic",
    "ocrLines",
    "ocrTokens",
    "visualConfidence",
  ],
};

const stage3Schema = {
  type: Type.OBJECT,
  properties: {
    estimatedPeriod: { type: Type.STRING },
    provinceOrRegion: { type: Type.STRING },
    site: { type: Type.STRING },
    region: { type: Type.STRING },
    overallConfidence: { type: Type.NUMBER },
    verificationStatus: { type: Type.STRING },
    sourceReliability: { type: Type.STRING },
    diplomatic: {
      type: Type.OBJECT,
      properties: {
        content: { type: Type.STRING },
        confidence: { type: Type.NUMBER },
        note: { type: Type.STRING },
      },
      required: ["content", "confidence"],
    },
    normalized: {
      type: Type.OBJECT,
      properties: {
        content: { type: Type.STRING },
        confidence: { type: Type.NUMBER },
      },
      required: ["content", "confidence"],
    },
    expanded: {
      type: Type.OBJECT,
      properties: {
        content: { type: Type.STRING },
        confidence: { type: Type.NUMBER },
        highlight: { type: Type.STRING },
      },
      required: ["content", "confidence"],
    },
    scientificTranscription: { type: Type.STRING },
    epigraphicBreakdown: {
      type: Type.OBJECT,
      properties: {
        confirmedText: { type: Type.STRING },
        uncertainReadings: { type: Type.STRING },
        missingOrRestored: { type: Type.STRING },
        abbreviations: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              abbr: { type: Type.STRING },
              expansion: { type: Type.STRING },
              confidence: { type: Type.NUMBER },
            },
            required: ["abbr", "expansion"],
          },
        },
        leidenSymbolsUsed: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ["confirmedText", "uncertainReadings", "missingOrRestored"],
    },
    literalTranslation: localizedTextSchema,
    interpretiveTranslation: localizedTextSchema,
    translationNotes: localizedTextSchema,
    translationTiers: {
      type: Type.OBJECT,
      properties: {
        ar: {
          type: Type.OBJECT,
          properties: {
            literal: { type: Type.STRING },
            linguistic: { type: Type.STRING },
            interpretive: { type: Type.STRING },
            translatorNotes: { type: Type.STRING },
            alternativeReadings: { type: Type.ARRAY, items: { type: Type.STRING } },
            uncertaintyFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["literal", "linguistic", "interpretive"],
        },
        fr: {
          type: Type.OBJECT,
          properties: {
            literal: { type: Type.STRING },
            linguistic: { type: Type.STRING },
            interpretive: { type: Type.STRING },
            translatorNotes: { type: Type.STRING },
            alternativeReadings: { type: Type.ARRAY, items: { type: Type.STRING } },
            uncertaintyFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["literal", "linguistic", "interpretive"],
        },
        en: {
          type: Type.OBJECT,
          properties: {
            literal: { type: Type.STRING },
            linguistic: { type: Type.STRING },
            interpretive: { type: Type.STRING },
            translatorNotes: { type: Type.STRING },
            alternativeReadings: { type: Type.ARRAY, items: { type: Type.STRING } },
            uncertaintyFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["literal", "linguistic", "interpretive"],
        },
      },
      required: ["ar", "fr", "en"],
    },
    linguisticAnalysis: {
      type: Type.OBJECT,
      properties: {
        scriptAndDialect: localizedTextSchema,
        grammarAndSyntax: localizedTextSchema,
        vocabularyAndFormulas: localizedTextSchema,
        paleographicFeatures: localizedTextSchema,
        directionality: { type: Type.STRING },
      },
      required: ["scriptAndDialect", "grammarAndSyntax", "vocabularyAndFormulas", "paleographicFeatures"],
    },
    persons: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          attestedForm: { type: Type.STRING },
          expandedName: { type: Type.STRING },
          titles: { type: Type.ARRAY, items: { type: Type.STRING } },
          role: { type: Type.STRING },
          familyRelations: { type: Type.STRING },
          historicalMatchStatus: { type: Type.STRING },
          historicalNote: localizedTextSchema,
          evidenceExcerpt: { type: Type.STRING },
          supportingSource: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
        },
        required: ["attestedForm", "expandedName", "historicalMatchStatus", "evidenceExcerpt"],
      },
    },
    placesExtracted: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          attestedForm: { type: Type.STRING },
          ancientName: { type: Type.STRING },
          modernName: { type: Type.STRING },
          regionOrProvince: { type: Type.STRING },
          evidenceExcerpt: { type: Type.STRING },
        },
        required: ["attestedForm", "ancientName"],
      },
    },
    archaeologicalContext: {
      type: Type.OBJECT,
      properties: {
        monumentType: localizedTextSchema,
        material: localizedTextSchema,
        epigraphicGenre: localizedTextSchema,
        findContext: localizedTextSchema,
        architecturalRole: localizedTextSchema,
        summary: localizedTextSchema,
      },
      required: ["monumentType", "material", "epigraphicGenre", "summary"],
    },
    datingAnalysis: {
      type: Type.OBJECT,
      properties: {
        periodLabel: { type: Type.STRING },
        dateRangeText: { type: Type.STRING },
        precision: { type: Type.STRING },
        justification: { type: Type.STRING },
        justificationLocalized: localizedTextSchema,
        basisTags: { type: Type.ARRAY, items: { type: Type.STRING } },
        sources: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ["periodLabel", "dateRangeText", "precision", "justificationLocalized"],
    },
    lexiconEntries: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          term: { type: Type.STRING },
          normalized: { type: Type.STRING },
          category: { type: Type.STRING },
          literalMeaning: { type: Type.STRING },
          linguisticPossibilities: { type: Type.ARRAY, items: { type: Type.STRING } },
          ambiguous: { type: Type.BOOLEAN },
          grammaticalType: { type: Type.STRING },
          explanationAr: { type: Type.STRING },
          explanationFr: { type: Type.STRING },
          explanationEn: { type: Type.STRING },
          contextExcerpt: { type: Type.STRING },
          source: { type: Type.STRING },
        },
        required: ["term", "category", "literalMeaning", "linguisticPossibilities", "ambiguous"],
      },
    },
    historicalEntities: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          category: { type: Type.STRING },
          epistemicStatus: { type: Type.STRING },
          evidenceExcerpt: { type: Type.STRING },
          supportingRef: { type: Type.STRING },
          noteAr: { type: Type.STRING },
          noteFr: { type: Type.STRING },
          noteEn: { type: Type.STRING },
        },
        required: ["name", "category", "epistemicStatus", "evidenceExcerpt"],
      },
    },
    confirmedFactsLocalized: localizedListSchema,
    scholarlyHypothesesLocalized: localizedListSchema,
    historicalCommentary: localizedTextSchema,
    alternativeReadingsLocalized: localizedListSchema,
    uncertaintyNotesLocalized: localizedListSchema,
    limitationsLocalized: localizedTextSchema,
    confidenceHeatmap: {
      type: Type.OBJECT,
      properties: {
        highConfidence: { type: Type.STRING },
        mediumConfidence: { type: Type.STRING },
        lowConfidence: { type: Type.STRING },
      },
    },
  },
  required: [
    "estimatedPeriod",
    "overallConfidence",
    "verificationStatus",
    "sourceReliability",
    "diplomatic",
    "normalized",
    "expanded",
    "scientificTranscription",
    "epigraphicBreakdown",
    "literalTranslation",
    "interpretiveTranslation",
    "translationTiers",
    "linguisticAnalysis",
    "persons",
    "placesExtracted",
    "archaeologicalContext",
    "datingAnalysis",
    "lexiconEntries",
    "historicalEntities",
    "confirmedFactsLocalized",
    "scholarlyHypothesesLocalized",
    "historicalCommentary",
    "alternativeReadingsLocalized",
    "uncertaintyNotesLocalized",
    "limitationsLocalized",
    "confidenceHeatmap",
  ],
};

function normalizeBox(rawBox?: { ymin?: number; xmin?: number; ymax?: number; xmax?: number } | null) {
  if (
    !rawBox ||
    typeof rawBox.ymin !== "number" ||
    typeof rawBox.xmin !== "number" ||
    typeof rawBox.ymax !== "number" ||
    typeof rawBox.xmax !== "number"
  ) {
    return null;
  }
  const scale = Math.max(rawBox.ymax, rawBox.xmax) <= 1.05 ? 1 : 1000;
  const x0 = Math.max(0, Math.min(1, rawBox.xmin / scale));
  const y0 = Math.max(0, Math.min(1, rawBox.ymin / scale));
  const x1 = Math.max(x0 + 0.01, Math.min(1, rawBox.xmax / scale));
  const y1 = Math.max(y0 + 0.01, Math.min(1, rawBox.ymax / scale));
  return {
    x: Number(x0.toFixed(4)),
    y: Number(y0.toFixed(4)),
    w: Number((x1 - x0).toFixed(4)),
    h: Number((y1 - y0).toFixed(4)),
  };
}

function pickLocText(block: LocalizedTextBlock | undefined, lang: "ar" | "fr" | "en"): string {
  if (!block) return "";
  return (block[lang] || block.ar || block.en || block.fr || "").trim();
}

function pickLocList(block: LocalizedListBlock | undefined, lang: "ar" | "fr" | "en"): string[] {
  if (!block) return [];
  const chosen = block[lang];
  if (Array.isArray(chosen) && chosen.length > 0) return chosen;
  return block.ar || block.en || block.fr || [];
}

function buildSourceReferences(
  ragResult: MultiSourceSearchResponse,
): {
  sourceReferences: SourceReferenceEntry[];
  noConfirmedSourceMatch: boolean;
  noConfirmedSourceNote: LocalizedTextBlock;
} {
  const accessDate = new Date().toISOString().slice(0, 10);
  const confirmedMatches = ragResult.multiSourceMatches.filter(
    (m) => m.matchQuality === "exact" || m.matchQuality === "partial",
  );
  const similarMatches = ragResult.multiSourceMatches.filter((m) => m.matchQuality === "similar_parallel");

  const sourceReferences: SourceReferenceEntry[] = [
    ...confirmedMatches.slice(0, 6).map((m): SourceReferenceEntry => ({
      sourceName: m.sourceName,
      recordTitle: m.title,
      inscriptionId: m.recordId,
      directUrl: m.directUrl,
      accessDate,
      sourceType: m.publications.length > 0 ? "primary_source" : "scientific_database",
      supportedClaim: `${m.matchQuality === "exact" ? "Direct" : "Partial"} epigraphic match (${m.matchScore}%)`,
      verificationStatus: m.matchQuality === "exact" ? "verified" : "partial",
      matchQuality: m.matchQuality,
      rawExcerpt: m.rawText.slice(0, 220),
    })),
    ...similarMatches.slice(0, 3).map((m): SourceReferenceEntry => ({
      sourceName: m.sourceName,
      recordTitle: m.title,
      inscriptionId: m.recordId,
      directUrl: m.directUrl,
      accessDate,
      sourceType: "unconfirmed_similar",
      supportedClaim: `Toponymic / parallel comparator only (${m.matchScore}%)`,
      verificationStatus: "needs_verification",
      matchQuality: "similar_parallel",
      rawExcerpt: m.rawText.slice(0, 220),
    })),
  ];

  const noConfirmedSourceMatch = confirmedMatches.length === 0;
  const noConfirmedSourceNote: LocalizedTextBlock = noConfirmedSourceMatch
    ? {
        ar: "لم يتم العثور على تطابق موثق كافٍ في المصادر التي تم البحث فيها (EDCS / EDH / Arachne). التوثيق الأرشيفي ما يزال قيد التحقق.",
        fr: "Aucune correspondance suffisamment vérifiée n'a été trouvée dans les sources consultées (EDCS / EDH / Arachne). Référence en attente de vérification.",
        en: "No sufficiently verified match was found in the searched epigraphic sources (EDCS / EDH / Arachne). Corpus identification remains unverified.",
      }
    : {
        ar: `تم التحقق من ${confirmedMatches.length} مطابقة مرجعية مباشرة/جزئية عبر قواعد البيانات الحية.`,
        fr: `${confirmedMatches.length} correspondance(s) directe(s) ou partielle(s) vérifiée(s) dans les corpus en ligne.`,
        en: `${confirmedMatches.length} direct or partial parallel(s) confirmed across live epigraphic databases.`,
      };

  return { sourceReferences, noConfirmedSourceMatch, noConfirmedSourceNote };
}

export interface RecoveryImageCandidateInput {
  presetId: string;
  label: string;
  imageBase64: string;
  mimeType?: string;
}

export interface MultiStageAnalyzeInput {
  imageBase64: string;
  originalImageBase64?: string;
  recoveryVariants?: RecoveryImageCandidateInput[];
  mimeType: string;
  imageHash: string;
  siteHint: string;
  regionHint: string;
  scriptHint: string;
  cropMode?: "full" | "line";
  lineNumber?: number;
  imageQuality?: ImageQualityMetrics | null;
  cvDiagnostics?: OpenCvDiagnostics | null;
  lineSegments?: LineSegmentEntry[];
  uiLanguage?: "ar" | "fr" | "en";
  forceContinuePartial?: boolean;
}

interface Stage3Payload {
  estimatedPeriod?: string;
  provinceOrRegion?: string;
  site?: string;
  region?: string;
  overallConfidence?: number;
  verificationStatus?: string;
  sourceReliability?: string;
  diplomatic?: { content: string; confidence: number; note?: string };
  normalized?: { content: string; confidence: number };
  expanded?: { content: string; confidence: number; highlight?: string };
  scientificTranscription?: string;
  epigraphicBreakdown?: ScanAnalysis["epigraphicBreakdown"];
  literalTranslation?: LocalizedTextBlock;
  interpretiveTranslation?: LocalizedTextBlock;
  translationNotes?: LocalizedTextBlock;
  translationTiers?: ScanAnalysis["translationTiers"];
  linguisticAnalysis?: LinguisticAnalysisRecord;
  persons?: PersonProsopographyEntry[];
  placesExtracted?: Array<{
    attestedForm?: string;
    ancientName?: string;
    modernName?: string;
    regionOrProvince?: string;
    evidenceExcerpt?: string;
  }>;
  archaeologicalContext?: ArchaeologicalContextRecord;
  datingAnalysis?: ScanAnalysis["datingAnalysis"];
  lexiconEntries?: ScanAnalysis["lexiconEntries"];
  historicalEntities?: ScanAnalysis["historicalEntities"];
  confirmedFactsLocalized?: LocalizedListBlock;
  scholarlyHypothesesLocalized?: LocalizedListBlock;
  historicalCommentary?: LocalizedTextBlock;
  alternativeReadingsLocalized?: LocalizedListBlock;
  uncertaintyNotesLocalized?: LocalizedListBlock;
  limitationsLocalized?: LocalizedTextBlock;
  confidenceHeatmap?: ScanAnalysis["confidenceHeatmap"];
}

export async function analyzeInscriptionMultiStage(
  ai: GoogleGenAI,
  input: MultiStageAnalyzeInput,
): Promise<{
  analysis: ScanAnalysis;
  shouldRefundBilling: boolean;
}> {
  const uiLang: "ar" | "fr" | "en" =
    input.uiLanguage === "fr" || input.uiLanguage === "en" ? input.uiLanguage : "ar";
  const stages: ProcessingStageLog[] = [];
  const isSingleLineMode = input.cropMode === "line";

  stages.push({
    key: "image_upload",
    status: "completed",
    message: "Image normalized and decoded for server inspection.",
  });

  if (input.cvDiagnostics) {
    stages.push({
      key: "opencv_roi_detection",
      status: input.cvDiagnostics.hasCarvedRegion ? "completed" : "partial",
      message: `OpenCV (${input.cvDiagnostics.engine}): carved=${input.cvDiagnostics.hasCarvedRegion}, density=${input.cvDiagnostics.carvedDensityScore}%, contours=${input.cvDiagnostics.contoursCount}, glyphs=${input.cvDiagnostics.glyphCandidateCount}, tilt=${input.cvDiagnostics.estimatedTiltDeg}°`,
    });
  }

  // Stage 1: Vision Gate + Bounded Auto-Recovery Loop + Script ID + Verbatim OCR
  const t1 = Date.now();
  const cvSignalsText = input.cvDiagnostics
    ? `OpenCV ROI telemetry: hasCarvedRegion=${input.cvDiagnostics.hasCarvedRegion}, carvedDensity=${input.cvDiagnostics.carvedDensityScore}/100, rowStructure=${input.cvDiagnostics.rowStructureScore}/100, estimatedTilt=${input.cvDiagnostics.estimatedTiltDeg}deg, glyphCandidates=${input.cvDiagnostics.glyphCandidateCount}.`
    : "OpenCV ROI telemetry not provided.";

  const buildStage1Prompt = (attemptLabel: string, attemptIdx: number) =>
    `You are a master Mediterranean & North African archaeological epigraphist performing STAGE 1 (Inscription Presence Gate, Script Classification, and Strictly Verbatim Diplomatic OCR) [Pass ${attemptIdx}: ${attemptLabel}].
${isSingleLineMode ? `SINGLE LINE MODE: Inspect isolated Line #${Number(input.lineNumber) || 1} carefully.` : ""}

CRITICAL ANTI-FALSE-REJECTION & ANTI-HALLUCINATION RULES:
1. DISTINGUISH STONE/INSCRIPTION PRESENCE FROM READABILITY:
   - Set "surfaceContainsInscription": true whenever carved, chiselled, hammered, painted, or incised letters, geometric epigraphic signs, stelae, altars, milestones, or weathered/eroded script traces exist on stone, bronze, ceramic, or plaster — EVEN IF lighting is poor, contrast is faint, tilted, blurred, or weathered!
   - NEVER mislabel a real weathered, dim, or unfamiliar-script inscription as blank stone.
   - Recognize ALL Mediterranean & Algerian epigraphic scripts, including **Latin**, **Ancient Greek**, **Punic / Neo-Punic** (RTL abjad strokes), **Libyco-Berber / Old Tifinagh** (geometric dots, vertical/horizontal bars, circles, crosses carved in columns or rows), and **Arabic / Kufic**.
2. CLASSIFY "readabilityState" honestly as ONE of:
   - "clear": crisp, readable characters across most lines
   - "weathered": stone inscription clearly present with readable words/letters alongside damaged '[---]' or uncertain zones
   - "illegible": genuine archaeological carved traces / inscription zone IS visibly present ("surfaceContainsInscription": true), but lighting/erosion/blur currently prevents reading reliable characters
   - "uncertain": ambiguous surface markings where genuine chiselling vs natural erosion cannot be confirmed without verification
   - "none": CONFIRMED blank flat smooth rock or completely non-archaeological photo (modern street, selfie, empty blank wall, plain document UI)
3. Set "inscriptionDetected": true whenever "surfaceContainsInscription" is true AND at least partial characters/tokens are readable ("clear" or "weathered"). Set "inscriptionDetected": false when "readabilityState" is "illegible", "none", or "uncertain" without readable glyphs.
4. Set "probableCauseCode" strictly as one of: "none" | "low_contrast" | "poor_lighting" | "blur_motion" | "skew_perspective" | "severe_weathering" | "unfamiliar_script" | "blank_stone" | "non_archaeological". Explain clearly in "probableCause" (ar/fr/en) and give actionable tips in "photographyTips" (ar/fr/en).
5. Return "detectedRoiBox" ({ ymin, xmin, ymax, xmax } in 0..1000) framing the inscription block on the stone whenever present.
6. TRANSCRIPTION INTEGRITY (ZERO FABRICATION):
   - Transcribe ONLY characters physically supported on the stone in "ocrOriginalText" and "scientificTranscriptionDiplomatic".
   - Use Leiden strictly: [---] for unreadable gaps, [abc] ONLY for half-visible partial traces; NEVER invent missing emperor names, numbers, or catalog IDs.
   - Classify each token as "confirmed" | "uncertain" | "missing" | "suggested" (max 20 ocrLines, max 36 ocrTokens).

Field hints (corroborate visually only):
- Site hint: ${input.siteHint}
- Region hint: ${input.regionHint}
- Script hint: ${input.scriptHint}
- Detected line segments from pixel pre-pass: ${Array.isArray(input.lineSegments) ? input.lineSegments.length : 0}
- ${cvSignalsText}`;

  type Stage1RawPayload = {
    inscriptionDetected?: boolean;
    surfaceContainsInscription?: boolean;
    readabilityState?: string;
    probableCauseCode?: string;
    probableCause?: LocalizedTextBlock;
    photographyTips?: LocalizedListBlock;
    detectedRoiBox?: { ymin?: number; xmin?: number; ymax?: number; xmax?: number };
    nonInscriptionReason?: LocalizedTextBlock;
    fragmentId?: string;
    writingSystem?: string;
    languageDetected?: string;
    scriptType?: string;
    provinceCandidate?: string;
    siteCandidate?: string;
    inscriptionCondition?: string;
    ocrOriginalText?: string;
    scientificTranscriptionDiplomatic?: string;
    ocrLines?: Array<{
      lineNumber?: number;
      text?: string;
      notes?: string;
      confidence?: number;
      status?: string;
      box?: { ymin?: number; xmin?: number; ymax?: number; xmax?: number };
    }>;
    ocrTokens?: Array<{
      id?: string;
      text?: string;
      classification?: string;
      confidence?: number;
      lineNumber?: number;
      note?: string;
      box?: { ymin?: number; xmin?: number; ymax?: number; xmax?: number };
    }>;
    illegibleAreas?: string[];
    searchHints?: {
      catalogIds?: string[];
      personalNames?: string[];
      deities?: string[];
      places?: string[];
      keywords?: string[];
    };
    visualConfidence?: number;
  };

  // Build bounded candidate pool (max MAX_RECOVERY_ATTEMPTS = 3) without duplicating identical image data
  const seenHeads = new Set<string>();
  const candidates: RecoveryImageCandidateInput[] = [];
  const pushCandidate = (cand: RecoveryImageCandidateInput) => {
    const clean = cand.imageBase64.includes(",") ? cand.imageBase64.split(",")[1] : cand.imageBase64;
    if (!clean || clean.length < 32) return;
    const key = `${clean.length}:${clean.slice(0, 64)}:${clean.slice(-32)}`;
    if (seenHeads.has(key)) return;
    seenHeads.add(key);
    candidates.push({
      presetId: cand.presetId,
      label: cand.label,
      imageBase64: clean,
      mimeType: cand.mimeType || input.mimeType,
    });
  };

  pushCandidate({
    presetId: "primary",
    label: "Primary Submitted View",
    imageBase64: input.imageBase64,
    mimeType: input.mimeType,
  });
  if (Array.isArray(input.recoveryVariants)) {
    for (const rv of input.recoveryVariants) {
      if (candidates.length >= MAX_RECOVERY_ATTEMPTS) break;
      pushCandidate({
        presetId: rv.presetId || "variant",
        label: rv.label || rv.presetId || "Enhanced Variant",
        imageBase64: rv.imageBase64,
        mimeType: rv.mimeType || "image/jpeg",
      });
    }
  }
  if (input.originalImageBase64 && candidates.length < MAX_RECOVERY_ATTEMPTS) {
    pushCandidate({
      presetId: "original_untouched",
      label: "Original Untouched Image",
      imageBase64: input.originalImageBase64,
      mimeType: input.mimeType,
    });
  }

  const countReadableChars = (txt: string) =>
    txt.replace(/\[---+?\]|\[غير مقروء\]|\s|[?.\-_/|()[\]]/g, "").length;

  let bestCandidate = candidates[0];
  let bestParsed: Stage1RawPayload | null = null;
  let bestScore = -1;
  const recoveryAttempts: RecoveryAttemptLog[] = [];
  let lastStage1Error: unknown = null;
  let lastStage1FailureCode = "DETECTION_UNAVAILABLE";
  let lastStage1FailureState: DetectionOutcomeState = "unavailable";

  if (candidates.length === 0) {
    throw new EpigraphicPipelineError("No valid inscription image data available for Stage 1 detection.", {
      status: 400,
      code: "INVALID_IMAGE_CANDIDATES",
      stage: "image_upload",
      detectionState: "api_failed",
    });
  }

  for (let i = 0; i < Math.min(MAX_RECOVERY_ATTEMPTS, candidates.length); i++) {
    const cand = candidates[i];
    const prompt = buildStage1Prompt(cand.label, i + 1);

    let res: { text?: string } | undefined;
    try {
      res = await withRetry(() =>
        ai.models.generateContent({
          model: MODEL_ID,
          contents: [
            {
              role: "user",
              parts: [
                { inlineData: { mimeType: cand.mimeType || input.mimeType, data: cand.imageBase64 } },
                { text: prompt },
              ],
            },
          ],
          config: {
            maxOutputTokens: 16384,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: "application/json",
            responseSchema: stage1Schema,
          },
        }),
      );
    } catch (apiErr) {
      lastStage1Error = apiErr;
      lastStage1FailureCode = "GEMINI_STAGE1_ERROR";
      lastStage1FailureState = "api_failed";
      recoveryAttempts.push({
        attempt: i + 1,
        variantId: cand.presetId,
        label: cand.label,
        readabilityState: "api_failed",
        surfaceContainsInscription: false,
        usableChars: 0,
        lineCount: 0,
        visualConfidence: 0,
        accepted: false,
      });
      continue;
    }

    const raw = res?.text?.trim();
    if (!raw) {
      lastStage1Error = new Error("Empty vision response from Gemini Stage 1.");
      lastStage1FailureCode = "EMPTY_MODEL_RESPONSE";
      lastStage1FailureState = "unavailable";
      recoveryAttempts.push({
        attempt: i + 1,
        variantId: cand.presetId,
        label: cand.label,
        readabilityState: "unavailable",
        surfaceContainsInscription: false,
        usableChars: 0,
        lineCount: 0,
        visualConfidence: 0,
        accepted: false,
      });
      continue;
    }

    let rawParsedUnknown: unknown;
    try {
      rawParsedUnknown = safeParseJson<unknown>(raw);
    } catch (parseErr) {
      lastStage1Error = parseErr;
      lastStage1FailureCode = "INVALID_DETECTION_JSON";
      lastStage1FailureState = "unavailable";
      recoveryAttempts.push({
        attempt: i + 1,
        variantId: cand.presetId,
        label: cand.label,
        readabilityState: "unavailable",
        surfaceContainsInscription: false,
        usableChars: 0,
        lineCount: 0,
        visualConfidence: 0,
        accepted: false,
      });
      continue;
    }

    const validated = validateStage1DetectionPayload(rawParsedUnknown);
    if (!validated.ok) {
      lastStage1Error = new Error(validated.error);
      lastStage1FailureCode = validated.reasonCode;
      lastStage1FailureState = "unavailable";
      recoveryAttempts.push({
        attempt: i + 1,
        variantId: cand.presetId,
        label: cand.label,
        readabilityState: "unavailable",
        surfaceContainsInscription: false,
        usableChars: 0,
        lineCount: 0,
        visualConfidence: 0,
        accepted: false,
      });
      continue;
    }

    const parsed = validated.data as Stage1RawPayload;
    const txt = String(parsed.ocrOriginalText || "").trim();
    const usableChars = countReadableChars(txt);
    const lineCount = Array.isArray(parsed.ocrLines)
      ? parsed.ocrLines.filter((l) => String(l.text || "").trim().length > 0).length
      : 0;
    const visConf = typeof parsed.visualConfidence === "number" ? Math.max(0, Math.min(100, parsed.visualConfidence)) : 0;
    const rawReadState = String(parsed.readabilityState || "").toLowerCase();
    const surfacePresent =
      parsed.surfaceContainsInscription === true ||
      parsed.inscriptionDetected === true ||
      usableChars >= 2 ||
      lineCount > 0 ||
      rawReadState === "clear" ||
      rawReadState === "weathered" ||
      rawReadState === "illegible";

    const readState =
      rawReadState === "clear" ||
      rawReadState === "weathered" ||
      rawReadState === "illegible" ||
      rawReadState === "uncertain" ||
      rawReadState === "none"
        ? rawReadState
        : usableChars >= 6 && visConf >= 75
        ? "clear"
        : usableChars >= 2
        ? "weathered"
        : surfacePresent
        ? "illegible"
        : "none";

    const accepted =
      (parsed.inscriptionDetected !== false && (usableChars >= 2 || lineCount > 0)) &&
      readState !== "none" &&
      readState !== "illegible";

    const score =
      (accepted ? 1000 : 0) +
      usableChars * 4 +
      lineCount * 12 +
      (surfacePresent ? 40 : 0) +
      visConf * 0.6;

    recoveryAttempts.push({
      attempt: i + 1,
      variantId: cand.presetId,
      label: cand.label,
      readabilityState: readState,
      surfaceContainsInscription: surfacePresent,
      usableChars,
      lineCount,
      visualConfidence: Math.round(visConf),
      accepted,
    });

    if (score > bestScore || !bestParsed) {
      bestScore = score;
      bestParsed = parsed;
      bestCandidate = cand;
    }

    // Stop early if clean clear inscription obtained on Pass #1 or #2
    if (accepted && readState === "clear" && usableChars >= 6 && visConf >= 65) {
      break;
    }
    if (accepted && readState === "weathered" && usableChars >= 10 && visConf >= 70) {
      break;
    }
    // If single image only, no extra recovery variants left
    if (i >= candidates.length - 1) {
      break;
    }
  }

  if (!bestParsed) {
    if (lastStage1FailureState === "api_failed" && lastStage1Error) {
      throw lastStage1Error;
    }
    const errMsg =
      lastStage1Error instanceof Error
        ? lastStage1Error.message
        : "Stage 1 detection did not return valid inscription detection metadata.";
    throw new EpigraphicPipelineError(errMsg, {
      status: 502,
      code: lastStage1FailureCode,
      stage: "inscription_detection",
      detectionState: "unavailable",
    });
  }

  const stage1Parsed = bestParsed;
  const activeImageBase64 = bestCandidate.imageBase64;
  const activeMimeType = bestCandidate.mimeType || input.mimeType;

  const ocrOriginalText = String(stage1Parsed.ocrOriginalText || "").trim();
  const usableChars = countReadableChars(ocrOriginalText);
  const hasVisibleLines =
    Array.isArray(stage1Parsed.ocrLines) &&
    stage1Parsed.ocrLines.some((l) => countReadableChars(String(l.text || "")) > 0);
  const rawState = String(stage1Parsed.readabilityState || "").toLowerCase();

  const surfaceContainsInscription =
    stage1Parsed.surfaceContainsInscription === true ||
    stage1Parsed.inscriptionDetected === true ||
    usableChars >= 2 ||
    hasVisibleLines ||
    rawState === "clear" ||
    rawState === "weathered" ||
    rawState === "illegible" ||
    Boolean(input.cvDiagnostics?.hasCarvedRegion && rawState !== "none");

  const hasReadableText = stage1Parsed.inscriptionDetected !== false && (usableChars >= 2 || hasVisibleLines);

  // Map strictly into the 5 classifications: A/B/C/D/E
  let classification: InscriptionClassification;
  if (hasReadableText) {
    const looksWeathered =
      rawState === "weathered" ||
      ocrOriginalText.includes("[---]") ||
      ocrOriginalText.includes("[غير مقروء]") ||
      (stage1Parsed.visualConfidence ?? 75) < 72 ||
      (Array.isArray(stage1Parsed.illegibleAreas) && stage1Parsed.illegibleAreas.length > 0);
    classification = looksWeathered ? "weathered_inscription" : "clear_inscription";
  } else if (rawState === "uncertain") {
    classification = "uncertain";
  } else if (surfaceContainsInscription) {
    classification = "illegible_inscription";
  } else {
    classification = "non_inscription";
  }

  const shouldProceedFullOrPartial =
    classification === "clear_inscription" ||
    classification === "weathered_inscription" ||
    (Boolean(input.forceContinuePartial) &&
      (classification === "illegible_inscription" || classification === "uncertain"));

  const resolvedRoiBox: NormalizedBox | null =
    normalizeBox(stage1Parsed.detectedRoiBox) ??
    input.cvDiagnostics?.detectedRoiBox ??
    input.imageQuality?.writingZoneBox ??
    null;

  const defaultTips: LocalizedListBlock = {
    ar: [
      "سلّط إضاءة جانبية مائلة (Raking Light بزاوية 15°–30°) لإبراز تجاويف النقش.",
      "التقط الصورة بشكل عمودي مقابل الحجر لتفادي تشوّه المنظور.",
      "استخدم أداة القص اليدوي لتحديد منطقة النقش فقط ثم أعد المعالجة.",
    ],
    fr: [
      "Utilisez une lumière rasante (15°–30°) pour accentuer le relief des lettres gravées.",
      "Cadrez perpendiculairement à la pierre afin de limiter la distorsion de perspective.",
      "Utilisez le recadrage manuel sur la zone inscrite avant de relancer l'analyse.",
    ],
    en: [
      "Use raking side light (15°–30°) to cast shallow shadows inside carved grooves.",
      "Frame perpendicular to the stone face to minimize perspective skew.",
      "Crop tightly around the inscribed zone and re-run enhancement before retrying.",
    ],
  };

  const mergedTips: LocalizedListBlock = {
    ar:
      stage1Parsed.photographyTips?.ar && stage1Parsed.photographyTips.ar.length > 0
        ? stage1Parsed.photographyTips.ar
        : defaultTips.ar,
    fr:
      stage1Parsed.photographyTips?.fr && stage1Parsed.photographyTips.fr.length > 0
        ? stage1Parsed.photographyTips.fr
        : defaultTips.fr,
    en:
      stage1Parsed.photographyTips?.en && stage1Parsed.photographyTips.en.length > 0
        ? stage1Parsed.photographyTips.en
        : defaultTips.en,
  };

  const defaultCauseByClass = (): LocalizedTextBlock => {
    if (classification === "illegible_inscription") {
      return {
        ar: "تُظهر المؤشرات البصرية وجود سطح حجري منقوش أو آثار كتابة أثرية، غير أن شدة التآكل أو ضعف الإضاءة/التباين تمنع قراءة حروف واضحة حالياً.",
        fr: "Des traces gravées ou une zone épigraphique sont détectées, mais l'érosion, un faible contraste ou l'éclairage empêchent une lecture OCR fiable.",
        en: "Carved marks or an epigraphic zone are present on the surface, but heavy weathering, low contrast, or lighting currently prevent reliable glyph transcription.",
      };
    }
    if (classification === "uncertain") {
      return {
        ar: "العلامات الظاهرة على السطح ملتبسة بين نحت أثري متآكل وتشققات طبيعية في الحجر وتحتاج تحققاً بصرياً أو قصاً للمنطقة المستهدفة.",
        fr: "Les marques visibles sont ambiguës entre gravure ancienne érodée et altération naturelle de la roche.",
        en: "Surface markings are ambiguous between heavily weathered carvings and natural rock erosion.",
      };
    }
    return {
      ar: "الصورة تبدو لحجر أملس خالٍ من الحفر الكتابي أو لمشهد غير أثري لا يحتوي على نقش قابل للتوثيق الإبيغرافي.",
      fr: "L'image montre une surface lisse sans gravure ou un sujet non archéologique sans inscription exploitable.",
      en: "The frame appears to be an uninscribed blank stone surface or a non-archaeological scene with no carved lettering.",
    };
  };

  const probableCause: LocalizedTextBlock = {
    ar: stage1Parsed.probableCause?.ar?.trim() || stage1Parsed.nonInscriptionReason?.ar?.trim() || defaultCauseByClass().ar,
    fr: stage1Parsed.probableCause?.fr?.trim() || stage1Parsed.nonInscriptionReason?.fr?.trim() || defaultCauseByClass().fr,
    en: stage1Parsed.probableCause?.en?.trim() || stage1Parsed.nonInscriptionReason?.en?.trim() || defaultCauseByClass().en,
  };

  stages.push({
    key: "script_identification",
    status: shouldProceedFullOrPartial
      ? "completed"
      : classification === "illegible_inscription" || classification === "uncertain"
      ? "partial"
      : "failed",
    message: shouldProceedFullOrPartial
      ? `${classification} · ${stage1Parsed.writingSystem || "Detected"} (${recoveryAttempts.length} pass)`
      : `Classification=${classification} (${recoveryAttempts.length} recovery passes attempted)`,
    durationMs: Date.now() - t1,
  });

  if (!shouldProceedFullOrPartial) {
    stages.push({
      key: "ocr_extraction",
      status: classification === "non_inscription" ? "failed" : "partial",
      message: `Stopped cleanly with classification=${classification} after ${recoveryAttempts.length} bounded recovery attempt(s).`,
    });
    stages.push({ key: "multi_source_search", status: "skipped", message: "Deferred until readable text or partial continuation." });
    stages.push({ key: "epigraphic_interpretation", status: "skipped" });

    const overallStatus: NonNullable<ScanAnalysis["processingStatus"]>["overall"] =
      classification === "illegible_inscription"
        ? "illegible_inscription"
        : classification === "uncertain"
        ? "uncertain"
        : "no_inscription";

    const returnAnalysis = stripUndefinedServerDeep<ScanAnalysis>({
      fragmentId: `EP-DZ-${input.imageHash.slice(0, 8).toUpperCase()}`,
      engineVersion: OCR_ENGINE_VERSION,
      lastAnalyzedAt: new Date().toISOString(),
      inscriptionDetected: false,
      classification,
      surfaceContainsInscription,
      probableCauseCode: stage1Parsed.probableCauseCode || classification,
      probableCause,
      photographyTips: mergedTips,
      detectedRoiBox: resolvedRoiBox,
      canProceedPartialAnalysis:
        classification === "illegible_inscription" || classification === "uncertain",
      cvDiagnostics: input.cvDiagnostics ?? undefined,
      recoveryAttempts,
      selectedRecoveryVariant: bestCandidate.presetId,
      nonInscriptionReason: probableCause,
      processingStatus: { overall: overallStatus, stages },
      imageQualityAssessment: input.imageQuality ?? undefined,
      writingSystem: stage1Parsed.writingSystem || (surfaceContainsInscription ? "Undetermined Script" : "None detected"),
      languageDetected: stage1Parsed.languageDetected || (surfaceContainsInscription ? "Undetermined" : "None detected"),
      scriptType: stage1Parsed.scriptType || classification,
      overallConfidence: Math.round(stage1Parsed.visualConfidence ?? 0),
      verificationStatus: "uncertain",
      original_text: ocrOriginalText,
      ocrOriginalText,
      ocrLines: [],
      ocrTokens: [],
      translation: probableCause,
      literal_translation: probableCause,
      interpretive_translation: probableCause,
      confirmedFacts: [],
      scholarlyHypotheses: [],
      limitations: pickLocText(probableCause, uiLang),
      limitationsLocalized: probableCause,
      references: [],
      source_references: [],
      source_search_log: [],
      edcsReferences: [],
      multiSourceMatches: [],
      noConfirmedSourceMatch: true,
      sourceReliability: "low",
    });

    return {
      shouldRefundBilling: true,
      analysis: returnAnalysis,
    };
  }

  // Ensure forced partial continuation of illegible/uncertain stone never fabricates letters
  const effectiveOcrText =
    ocrOriginalText.length >= 2
      ? ocrOriginalText
      : "[غير مقروء / ---]";
  const effectiveDiplomatic =
    stage1Parsed.scientificTranscriptionDiplomatic?.trim() || effectiveOcrText;

  const allowedClasses = new Set(["confirmed", "uncertain", "missing", "suggested"]);
  const normalizedLines: LineAnnotationEntry[] = Array.isArray(stage1Parsed.ocrLines)
    ? stage1Parsed.ocrLines.map((ln, i) => ({
        lineNumber: typeof ln.lineNumber === "number" ? ln.lineNumber : i + 1,
        text: String(ln.text ?? ""),
        notes: ln.notes ? String(ln.notes) : undefined,
        confidence: typeof ln.confidence === "number" ? ln.confidence : 0,
        status:
          ln.status === "confirmed" || ln.status === "uncertain" || ln.status === "missing" || ln.status === "suggested"
            ? ln.status
            : undefined,
        box: normalizeBox(ln.box),
      }))
    : [];

  const normalizedTokens: OcrTokenEntry[] = Array.isArray(stage1Parsed.ocrTokens)
    ? stage1Parsed.ocrTokens.map((tk, i) => ({
        id: String(tk.id || `tok-${i + 1}`),
        text: String(tk.text ?? ""),
        classification: allowedClasses.has(String(tk.classification))
          ? (String(tk.classification) as OcrTokenEntry["classification"])
          : "uncertain",
        confidence: typeof tk.confidence === "number" ? tk.confidence : 0,
        lineNumber: typeof tk.lineNumber === "number" ? tk.lineNumber : 1,
        note: tk.note ? String(tk.note) : undefined,
        box: normalizeBox(tk.box),
      }))
    : [];

  const scriptCapability = classifyScriptCapability(
    stage1Parsed.writingSystem,
    stage1Parsed.scriptType,
    stage1Parsed.languageDetected,
  );

  stages.push({
    key: "ocr_extraction",
    status: classification === "clear_inscription" ? "completed" : "partial",
    message: `${normalizedLines.length} line(s), ${normalizedTokens.length} token(s), variant=${bestCandidate.presetId}`,
  });

  if (isSingleLineMode) {
    stages.push({
      key: "multi_source_search",
      status: "skipped",
      message: "Skipped external corpus lookup for isolated single-line crop.",
    });
    const conf = Math.max(0, Math.min(100, Math.round(stage1Parsed.visualConfidence ?? normalizedLines[0]?.confidence ?? 70)));
    return {
      shouldRefundBilling: false,
      analysis: stripUndefinedServerDeep<ScanAnalysis>({
        fragmentId: `${input.imageHash.slice(0, 12)}-L${Number(input.lineNumber) || 1}`,
        engineVersion: OCR_ENGINE_VERSION,
        lastAnalyzedAt: new Date().toISOString(),
        inscriptionDetected: true,
        classification,
        surfaceContainsInscription: true,
        detectedRoiBox: resolvedRoiBox,
        recoveryAttempts,
        selectedRecoveryVariant: bestCandidate.presetId,
        processingStatus: { overall: "completed", stages },
        scriptCapability,
        writingSystem: stage1Parsed.writingSystem || "Latin",
        languageDetected: stage1Parsed.languageDetected || "Latin",
        scriptType: stage1Parsed.scriptType || "Single-line crop",
        overallConfidence: conf,
        verificationStatus: "partial",
        original_text: effectiveOcrText,
        ocrOriginalText: effectiveOcrText,
        scientific_transcription: effectiveDiplomatic,
        scientificTranscription: effectiveDiplomatic,
        ocrLines: normalizedLines,
        ocrTokens: normalizedTokens,
        diplomatic: {
          content: effectiveDiplomatic,
          confidence: conf,
        },
        sourceReliability: "medium",
      }),
    };
  }

  // Stage 2: Live Multi-Source Epigraphic Database Search + Pleiades Verification (fault-isolated)
  const t2 = Date.now();
  const hints = stage1Parsed.searchHints || {};
  const siteCandidate =
    stage1Parsed.siteCandidate && !stage1Parsed.siteCandidate.toLowerCase().includes("unknown")
      ? stage1Parsed.siteCandidate
      : input.siteHint && !input.siteHint.toLowerCase().includes("unknown")
      ? input.siteHint
      : "";

  let ragResult: MultiSourceSearchResponse;
  try {
    ragResult = await searchMultiSourceCorpora({
      transcription: ocrOriginalText.length >= 2 ? ocrOriginalText : "",
      catalogId: hints.catalogIds?.[0],
      site: siteCandidate,
      region: stage1Parsed.provinceCandidate || input.regionHint,
      persons: hints.personalNames,
      deities: hints.deities,
      queryTerms: hints.keywords,
      limit: 8,
    });
    stages.push({
      key: "multi_source_search",
      status: ragResult.reachable ? "completed" : "partial",
      message: `Searched ${ragResult.searchLog.length} sources; found ${ragResult.multiSourceMatches.length} candidate(s), ${ragResult.verifiedPlaces.filter((p) => p.verified).length} verified place(s)`,
      durationMs: Date.now() - t2,
    });
  } catch (stage2Err) {
    const errMsg = stage2Err instanceof Error ? stage2Err.message : "External corpus search failed";
    ragResult = {
      ok: false,
      reachable: false,
      queryUsed: ocrOriginalText.slice(0, 60),
      strategiesUsed: [],
      results: [],
      multiSourceMatches: [],
      searchLog: [],
      verifiedPlaces: [],
      fromCache: false,
      checkedAt: new Date().toISOString(),
      error: errMsg,
    };
    stages.push({
      key: "multi_source_search",
      status: "failed",
      message: `Preserved Stage 1 OCR despite external database lookup failure: ${errMsg}`,
      durationMs: Date.now() - t2,
    });
  }

  // Stage 3: Grounded Epigraphic Scholarly Interpretation + Separate Translations + Linguistic/Archaeological/Prosopography Report
  const t3 = Date.now();
  const groundedMatchesJson = JSON.stringify(ragResult.multiSourceMatches.slice(0, 6)).slice(0, 4500);
  const verifiedPlacesJson = JSON.stringify(ragResult.verifiedPlaces).slice(0, 1200);

  const stage3Prompt = `You are a senior Mediterranean & North African epigraphist producing STAGE 3 (Scientifically Grounded Translation & Deep Epigraphic Report).
You have the VERBATIM OCR text extracted from the stone in Stage 1 AND the LIVE CORPUS RESULTS from Stage 2.

STRICT ANTI-HALLUCINATION & LANGUAGE ISOLATION RULES:
1. NEVER invent characters, letters, emperor names, dates, or CIL/AE/ILAlg/EDCS catalog numbers. Rely strictly on the verbatim OCR text and the LIVE CORPUS RESULTS supplied below.
2. Separate 'scientificTranscription' (expanded Leiden edition preserving [---] lacunae, (abc) expanded abbreviations, [abc] restorations) from the verbatim OCR baseline. If the stone is mostly weathered/illegible, KEEP [---] / [غير مقروء] and do NOT guess missing text.
3. Translate accurately into Arabic (literalTranslation.ar, interpretiveTranslation.ar), French (.fr), and English (.en) AND all 5 layers in 'translationTiers'. Preserve lacuna markers ('[مفقود]' / '[lacune]' / '[lost]') whenever text is missing! NEVER translate gaps as real historical words.
4. Language isolation: EVERY '.ar' field must be written purely in clean academic Arabic (keeping Latin/Greek epigraphic excerpts verbatim). EVERY '.fr' field purely in French. EVERY '.en' field purely in English.
5. Prosopography ('persons'): Separate attested stone text ('attestedForm'), full expanded name ('expandedName'), titles, role, and 'historicalMatchStatus' strictly as "confirmed" | "probable" | "unconfirmed_homonym" | "none".
6. 'placesExtracted': List place/toponym names attested or linked to the findspot. Do NOT invent lat/lon numbers.
7. 'linguisticAnalysis': Analyze script & dialect, grammar/syntax, vocabulary & formulas, and paleography in AR/FR/EN.
8. 'archaeologicalContext': Analyze monument type, stone/material, epigraphic genre, find context, architectural role, and summary in AR/FR/EN.
9. 'datingAnalysis': Estimate dates ONLY from explicit titles (TR P, COS, emperor), eras, or verified parallel matches. Otherwise set precision to "insufficient_evidence".
10. 'sourceReliability': "high" | "medium" | "low". 'verificationStatus': "verified" | "partial" | "hypothesis" | "uncertain".

Stage 1 Classification: ${classification} (Recovery pass: ${bestCandidate.label})
Stage 1 Verbatim OCR:
${effectiveOcrText}

Stage 1 Diplomatic Draft:
${effectiveDiplomatic}

Script Capability Profile:
${scriptCapability.family} (support=${scriptCapability.supportLevel})

Detected Site / Province Hints:
Site=${siteCandidate || "Unknown"} | Province=${stage1Parsed.provinceCandidate || input.regionHint}

Stage 2 Live Multi-Source Matches (${ragResult.multiSourceMatches.length}):
${groundedMatchesJson}

Stage 2 Pleiades / iDAI Verified Places:
${verifiedPlacesJson}`;

  let s3: Stage3Payload;
  try {
    const stage3Res = await withRetry(() =>
      ai.models.generateContent({
        model: MODEL_ID,
        contents: [
          {
            role: "user",
            parts: [
              { inlineData: { mimeType: activeMimeType, data: activeImageBase64 } },
              { text: stage3Prompt },
            ],
          },
        ],
        config: {
          maxOutputTokens: 20480,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: "application/json",
          responseSchema: stage3Schema,
        },
      }),
    );

    const stage3Raw = stage3Res?.text?.trim();
    if (!stage3Raw) {
      throw new Error("Empty interpretation response from Gemini Stage 3.");
    }
    s3 = safeParseJson<Stage3Payload>(stage3Raw);
  } catch (stage3Err) {
    const origMsg = stage3Err instanceof Error ? stage3Err.message : "Stage 3 interpretation failed";
    stages.push({
      key: "epigraphic_interpretation",
      status: "failed",
      message: origMsg,
      durationMs: Date.now() - t3,
    });
    const partialSnapshot: ScanAnalysis = stripUndefinedServerDeep({
      fragmentId:
        stage1Parsed.fragmentId ||
        `EP-DZ-${input.imageHash.slice(0, 8).toUpperCase()}`,
      engineVersion: OCR_ENGINE_VERSION,
      lastAnalyzedAt: new Date().toISOString(),
      inscriptionDetected: true,
      classification,
      surfaceContainsInscription,
      detectedRoiBox: resolvedRoiBox,
      recoveryAttempts,
      selectedRecoveryVariant: bestCandidate.presetId,
      processingStatus: { overall: "partial", stages },
      imageQualityAssessment: input.imageQuality ?? undefined,
      cvDiagnostics: input.cvDiagnostics ?? undefined,
      scriptCapability,
      writingSystem: stage1Parsed.writingSystem || "Latin",
      languageDetected: stage1Parsed.languageDetected || "Latin",
      scriptType: stage1Parsed.scriptType || stage1Parsed.writingSystem || "Epigraphic Script",
      overallConfidence: Math.round(stage1Parsed.visualConfidence ?? 65),
      verificationStatus: "partial",
      original_text: effectiveOcrText,
      ocrOriginalText: effectiveOcrText,
      scientific_transcription: effectiveDiplomatic,
      scientificTranscription: effectiveDiplomatic,
      ocrLines: normalizedLines,
      ocrTokens: normalizedTokens,
      diplomatic: {
        content: effectiveDiplomatic,
        confidence: Math.round(stage1Parsed.visualConfidence ?? 65),
      },
      edcsReferences: ragResult.results,
      multiSourceMatches: ragResult.multiSourceMatches,
      sourceReliability: "medium",
    });

    const anyErr = stage3Err as { status?: number };
    throw new EpigraphicPipelineError(
      `Stage 3 translation failed after preserving Stage 1 OCR: ${origMsg}`,
      {
        status: typeof anyErr?.status === "number" && anyErr.status >= 400 ? anyErr.status : 502,
        code: "STAGE3_INTERPRETATION_FAILED",
        stage: "epigraphic_interpretation",
        detectionState: "api_failed",
        partialAnalysis: partialSnapshot,
      },
    );
  }

  stages.push({
    key: "epigraphic_interpretation",
    status: "completed",
    durationMs: Date.now() - t3,
  });

  const places = buildPlaceEntriesFromVerified(s3.placesExtracted || [], ragResult.verifiedPlaces);
  const { sourceReferences, noConfirmedSourceMatch, noConfirmedSourceNote } = buildSourceReferences(ragResult);

  stages.push({
    key: "bibliography_verification",
    status: noConfirmedSourceMatch ? "partial" : "completed",
    message: noConfirmedSourceMatch ? "No confirmed external corpus match" : `${sourceReferences.length} cited source(s)`,
  });

  const fragmentId =
    stage1Parsed.fragmentId ||
    (input.imageHash !== "EP-DZ-SCAN" ? `EP-DZ-${input.imageHash.slice(0, 8).toUpperCase()}` : "EP-DZ-SCAN");

  const nowIso = new Date().toISOString();
  const translationCompat = {
    ar: s3.interpretiveTranslation?.ar || s3.literalTranslation?.ar || "",
    fr: s3.interpretiveTranslation?.fr || s3.literalTranslation?.fr || "",
    en: s3.interpretiveTranslation?.en || s3.literalTranslation?.en || "",
  };

  const referencesStructured = sourceReferences.map((ref) => ({
    sourceTitle: `${ref.sourceName} — ${ref.recordTitle}`,
    citation: ref.inscriptionId || ref.recordTitle,
    supportedClaim: ref.supportedClaim,
    verificationStatus: ref.verificationStatus,
    url: ref.directUrl,
  }));

  const overallConf =
    typeof s3.overallConfidence === "number"
      ? Math.max(0, Math.min(100, Math.round(s3.overallConfidence)))
      : Math.round(stage1Parsed.visualConfidence ?? 50);

  const analysis: ScanAnalysis = stripUndefinedServerDeep({
    fragmentId,
    engineVersion: OCR_ENGINE_VERSION,
    lastAnalyzedAt: nowIso,
    inscriptionDetected: true,
    classification,
    surfaceContainsInscription,
    probableCauseCode: stage1Parsed.probableCauseCode || "none",
    probableCause,
    photographyTips: mergedTips,
    detectedRoiBox: resolvedRoiBox,
    canProceedPartialAnalysis: classification !== "clear_inscription",
    cvDiagnostics: input.cvDiagnostics ?? undefined,
    recoveryAttempts,
    selectedRecoveryVariant: bestCandidate.presetId,
    processingStatus: {
      overall:
        classification === "illegible_inscription" || classification === "uncertain" || noConfirmedSourceMatch
          ? "partial"
          : "completed",
      stages,
    },
    imageQualityAssessment: input.imageQuality ?? undefined,
    scriptCapability,
    writingSystem: stage1Parsed.writingSystem || "Latin",
    languageDetected: stage1Parsed.languageDetected || "Latin",
    scriptType: stage1Parsed.scriptType || stage1Parsed.writingSystem || "Epigraphic Script",
    estimatedPeriod: s3.estimatedPeriod || s3.datingAnalysis?.periodLabel || "Undetermined",
    provinceOrRegion: s3.provinceOrRegion || stage1Parsed.provinceCandidate || input.regionHint,
    site: s3.site || siteCandidate || "Unknown",
    region: s3.region || input.regionHint,
    overallConfidence: overallConf,
    matchConfidence: Number((overallConf / 100).toFixed(2)),
    verificationStatus: noConfirmedSourceMatch && s3.verificationStatus === "verified" ? "partial" : s3.verificationStatus || "partial",
    sourceReliability: s3.sourceReliability || (noConfirmedSourceMatch ? "medium" : "high"),
    resolvedSource: "AI",
    inscriptionCondition: stage1Parsed.inscriptionCondition,
    original_text: effectiveOcrText,
    ocrOriginalText: effectiveOcrText,
    scientific_transcription: s3.scientificTranscription || s3.expanded?.content || effectiveDiplomatic,
    scientificTranscription: s3.scientificTranscription || s3.expanded?.content || effectiveDiplomatic,
    ocrLines: normalizedLines,
    ocrTokens: normalizedTokens,
    diplomatic: s3.diplomatic || {
      content: effectiveDiplomatic,
      confidence: overallConf,
    },
    normalized: s3.normalized || { content: effectiveOcrText, confidence: overallConf },
    expanded: s3.expanded || {
      content: s3.scientificTranscription || effectiveOcrText,
      confidence: overallConf,
    },
    epigraphicBreakdown: s3.epigraphicBreakdown,
    literal_translation: s3.literalTranslation,
    interpretive_translation: s3.interpretiveTranslation,
    translation: translationCompat,
    translationNotes: s3.translationNotes,
    translationTiers: s3.translationTiers,
    linguistic_analysis: s3.linguisticAnalysis,
    lexiconEntries: s3.lexiconEntries || [],
    historicalEntities: s3.historicalEntities || [],
    persons: s3.persons || [],
    places,
    archaeological_context: s3.archaeologicalContext,
    datingAnalysis: s3.datingAnalysis
      ? {
          ...s3.datingAnalysis,
          justification: pickLocText(s3.datingAnalysis.justificationLocalized, uiLang) || s3.datingAnalysis.justification || "",
        }
      : undefined,
    confirmedFactsLocalized: s3.confirmedFactsLocalized,
    confirmedFacts: pickLocList(s3.confirmedFactsLocalized, uiLang),
    scholarlyHypothesesLocalized: s3.scholarlyHypothesesLocalized,
    scholarlyHypotheses: pickLocList(s3.scholarlyHypothesesLocalized, uiLang),
    historicalCommentary: s3.historicalCommentary,
    aiCommentary: pickLocText(s3.historicalCommentary, uiLang),
    historicalSignificance: s3.archaeologicalContext?.summary
      ? pickLocText(s3.archaeologicalContext.summary, uiLang)
      : undefined,
    alternativeReadingsLocalized: s3.alternativeReadingsLocalized,
    uncertaintyNotesLocalized: s3.uncertaintyNotesLocalized,
    illegibleAreas: stage1Parsed.illegibleAreas || [],
    ambiguities: pickLocList(s3.uncertaintyNotesLocalized, uiLang),
    limitationsLocalized: s3.limitationsLocalized,
    limitations: pickLocText(s3.limitationsLocalized, uiLang),
    confidenceHeatmap: s3.confidenceHeatmap,
    edcsReferences: ragResult.results,
    multiSourceMatches: ragResult.multiSourceMatches,
    source_references: sourceReferences,
    source_search_log: ragResult.searchLog,
    references: sourceReferences.map((r) => `${r.sourceName}: ${r.recordTitle}`),
    referencesStructured,
    noConfirmedSourceMatch,
    noConfirmedSourceNote,
    analysisVersions: [
      {
        versionId: `ver-${Date.now()}`,
        createdAt: nowIso,
        engineVersion: OCR_ENGINE_VERSION,
        trigger: "initial_scan",
        ocrOriginalText: effectiveOcrText,
        scientificTranscription: s3.scientificTranscription || effectiveOcrText,
        overallConfidence: overallConf,
        verifiedSourcesCount: sourceReferences.filter((r) => r.verificationStatus !== "needs_verification").length,
      },
    ],
  });

  return {
    analysis,
    shouldRefundBilling: false,
  };
}

export async function interpretReadingMultiStage(
  ai: GoogleGenAI,
  input: {
    transcription: string;
    ocrOriginalText?: string;
    site?: string;
    region?: string;
    scriptType?: string;
    edcsMatches?: unknown[];
    uiLanguage?: "ar" | "fr" | "en";
  },
): Promise<{
  analysisPatch: Partial<ScanAnalysis>;
  ragResult: MultiSourceSearchResponse;
}> {
  const uiLang: "ar" | "fr" | "en" =
    input.uiLanguage === "fr" || input.uiLanguage === "en" ? input.uiLanguage : "ar";

  const ragResult = await searchMultiSourceCorpora({
    transcription: input.transcription,
    site: input.site,
    region: input.region,
    limit: 8,
  });

  const combinedMatches =
    ragResult.multiSourceMatches.length > 0
      ? ragResult.multiSourceMatches
      : Array.isArray(input.edcsMatches)
      ? input.edcsMatches
      : [];

  const scriptCapability = classifyScriptCapability(input.scriptType, input.scriptType);

  const prompt = `You are a senior Algerian & Mediterranean epigraphist re-interpreting a researcher-edited inscription reading with full scientific integrity.
Keep verbatim lacuna brackets '[---]' and '[abc]' restorations strictly distinct.
Output all localized '.ar', '.fr', '.en' blocks purely in their target language.
Never fabricate coordinates (coords will be resolved strictly via Pleiades/Gazetteer). Never fabricate catalog numbers.

Active Researcher Reading:
${input.transcription}

Original Automated OCR Baseline:
${input.ocrOriginalText || "(identical to active reading)"}

Site / Region / Script Hints:
Site=${input.site || "Unknown"} | Region=${input.region || "Algeria / North Africa"} | Script=${input.scriptType || "Epigraphic script"}

Live Multi-Source Corpus Matches:
${JSON.stringify(combinedMatches.slice(0, 6)).slice(0, 4000)}

Verified Toponym Places:
${JSON.stringify(ragResult.verifiedPlaces).slice(0, 1200)}`;

  const res = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_ID,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        maxOutputTokens: 20480,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
        responseMimeType: "application/json",
        responseSchema: stage3Schema,
      },
    }),
  );

  const rawText = res.text?.trim();
  if (!rawText) {
    throw new Error("Empty re-interpretation response returned from Gemini.");
  }

  const s3 = safeParseJson<Stage3Payload>(rawText);
  const places = buildPlaceEntriesFromVerified(s3.placesExtracted || [], ragResult.verifiedPlaces);
  const { sourceReferences, noConfirmedSourceMatch, noConfirmedSourceNote } = buildSourceReferences(ragResult);
  const nowIso = new Date().toISOString();

  const analysisPatch: Partial<ScanAnalysis> = {
    lastAnalyzedAt: nowIso,
    engineVersion: OCR_ENGINE_VERSION,
    scriptCapability,
    estimatedPeriod: s3.estimatedPeriod,
    provinceOrRegion: s3.provinceOrRegion,
    site: s3.site || input.site,
    overallConfidence: s3.overallConfidence,
    verificationStatus: s3.verificationStatus,
    sourceReliability: s3.sourceReliability,
    diplomatic: s3.diplomatic,
    normalized: s3.normalized,
    expanded: s3.expanded,
    scientific_transcription: s3.scientificTranscription,
    scientificTranscription: s3.scientificTranscription,
    epigraphicBreakdown: s3.epigraphicBreakdown,
    literal_translation: s3.literalTranslation,
    interpretive_translation: s3.interpretiveTranslation,
    translation: {
      ar: s3.interpretiveTranslation?.ar || s3.literalTranslation?.ar || "",
      fr: s3.interpretiveTranslation?.fr || s3.literalTranslation?.fr || "",
      en: s3.interpretiveTranslation?.en || s3.literalTranslation?.en || "",
    },
    translationNotes: s3.translationNotes,
    translationTiers: s3.translationTiers,
    linguistic_analysis: s3.linguisticAnalysis,
    lexiconEntries: s3.lexiconEntries,
    historicalEntities: s3.historicalEntities,
    persons: s3.persons,
    places,
    archaeological_context: s3.archaeologicalContext,
    datingAnalysis: s3.datingAnalysis
      ? {
          ...s3.datingAnalysis,
          justification: pickLocText(s3.datingAnalysis.justificationLocalized, uiLang) || s3.datingAnalysis.justification || "",
        }
      : undefined,
    confirmedFactsLocalized: s3.confirmedFactsLocalized,
    confirmedFacts: pickLocList(s3.confirmedFactsLocalized, uiLang),
    scholarlyHypothesesLocalized: s3.scholarlyHypothesesLocalized,
    scholarlyHypotheses: pickLocList(s3.scholarlyHypothesesLocalized, uiLang),
    historicalCommentary: s3.historicalCommentary,
    aiCommentary: pickLocText(s3.historicalCommentary, uiLang),
    alternativeReadingsLocalized: s3.alternativeReadingsLocalized,
    uncertaintyNotesLocalized: s3.uncertaintyNotesLocalized,
    ambiguities: pickLocList(s3.uncertaintyNotesLocalized, uiLang),
    limitationsLocalized: s3.limitationsLocalized,
    limitations: pickLocText(s3.limitationsLocalized, uiLang),
    confidenceHeatmap: s3.confidenceHeatmap,
    edcsReferences: ragResult.results,
    multiSourceMatches: ragResult.multiSourceMatches,
    source_references: sourceReferences,
    source_search_log: ragResult.searchLog,
    referencesStructured: sourceReferences.map((ref) => ({
      sourceTitle: `${ref.sourceName} — ${ref.recordTitle}`,
      citation: ref.inscriptionId || ref.recordTitle,
      supportedClaim: ref.supportedClaim,
      verificationStatus: ref.verificationStatus,
      url: ref.directUrl,
    })),
    noConfirmedSourceMatch,
    noConfirmedSourceNote,
  };

  return { analysisPatch, ragResult };
}
