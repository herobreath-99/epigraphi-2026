import type {
  ExternalSourceStatus,
  ImageQualityMetrics,
  InscriptionClassification,
  LineSegmentEntry,
  MultiSourceMatchRecord,
  OpenCvDiagnostics,
  ScanAnalysis,
  SourceSearchLogEntry,
} from "./firestoreStore";
import {
  AnalyzeInscriptionResponseSchema,
  resolveDetectionOutcome,
  type DetectionOutcomeState,
} from "./detectionValidation";
import { sites } from "@/data/sites";
import { auth } from "./firebase";
import { getSupabaseAccessToken } from "./supabaseAuth";

export const OCR_ENGINE_VERSION = "epigraphi-gemini-4-hydrogen-v4";

async function buildApiHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  try {
    const supabaseToken = await getSupabaseAccessToken();
    if (supabaseToken) {
      headers["Authorization"] = `Bearer ${supabaseToken}`;
      return headers;
    }
    const idToken = await auth?.currentUser?.getIdToken();
    if (idToken) {
      headers["Authorization"] = `Bearer ${idToken}`;
    }
  } catch {
    // Allow isolated tests without active auth session
  }
  return headers;
}

export interface RecoveryVariantPayload {
  presetId: string;
  label: string;
  imageBase64: string;
  mimeType?: string;
}

export interface AnalyzeInscriptionRequest {
  imageBase64: string;
  originalImageBase64?: string;
  recoveryVariants?: RecoveryVariantPayload[];
  mimeType?: string;
  imageHash?: string;
  siteHint?: string;
  regionHint?: string;
  scriptHint?: string;
  cropMode?: "full" | "line";
  lineNumber?: number;
  imageQuality?: ImageQualityMetrics | null;
  cvDiagnostics?: OpenCvDiagnostics | null;
  lineSegments?: LineSegmentEntry[];
  uiLanguage?: "ar" | "fr" | "en";
  forceContinuePartial?: boolean;
}

export interface AnalyzeInscriptionResponse {
  source: string;
  model: string;
  engineVersion?: string;
  analysis: ScanAnalysis;
  billing?: {
    reservationId: string;
    entitlementSource: "free_trial" | "subscription_period" | "purchased_credits";
    refunded?: boolean;
    classification?: InscriptionClassification;
  };
}

export interface AssistantChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AssistantResponse {
  reply: string;
  suggestedSiteId: string | null;
  suggestedFollowUps: string[];
}

export interface EpigraphiApiErrorDetails {
  detectionState?: DetectionOutcomeState;
  refunded?: boolean;
  partialAnalysis?: ScanAnalysis | null;
  stage?: string | null;
}

export class EpigraphiApiError extends Error {
  status: number;
  code: string;
  detectionState?: DetectionOutcomeState;
  refunded?: boolean;
  partialAnalysis?: ScanAnalysis | null;
  stage?: string | null;

  constructor(message: string, status: number, code: string, details?: EpigraphiApiErrorDetails) {
    super(message);
    this.name = "EpigraphiApiError";
    this.status = status;
    this.code = code;
    this.detectionState = details?.detectionState;
    this.refunded = details?.refunded;
    this.partialAnalysis = details?.partialAnalysis ?? null;
    this.stage = details?.stage ?? null;
  }
}

export async function analyzeInscriptionVision(
  payload: AnalyzeInscriptionRequest,
): Promise<AnalyzeInscriptionResponse> {
  let res: Response;
  try {
    res = await fetch("/api/analyze-inscription", {
      method: "POST",
      headers: await buildApiHeaders(),
      body: JSON.stringify(payload),
    });
  } catch (netErr) {
    throw new EpigraphiApiError(
      netErr instanceof Error ? netErr.message : "Network connection interrupted during analysis.",
      0,
      "NETWORK_ERROR",
      { detectionState: "api_failed" },
    );
  }

  let rawText = "";
  try {
    rawText = await res.text();
  } catch (readErr) {
    throw new EpigraphiApiError(
      readErr instanceof Error ? readErr.message : "Failed to read API response stream.",
      res.status || 502,
      "RESPONSE_READ_ERROR",
      { detectionState: "api_failed" },
    );
  }

  if (!rawText || !rawText.trim()) {
    throw new EpigraphiApiError(
      `Empty response received from inscription analysis endpoint (HTTP ${res.status}).`,
      res.status || 502,
      "EMPTY_API_RESPONSE",
      { detectionState: res.ok ? "unavailable" : "api_failed" },
    );
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawText);
  } catch {
    throw new EpigraphiApiError(
      `Invalid JSON received from inscription analysis endpoint (HTTP ${res.status}).`,
      res.status || 502,
      "INVALID_JSON_RESPONSE",
      { detectionState: res.ok ? "unavailable" : "api_failed" },
    );
  }

  if (!parsedRaw || typeof parsedRaw !== "object" || Array.isArray(parsedRaw)) {
    throw new EpigraphiApiError(
      "Inscription analysis response is not a valid JSON object.",
      res.status || 502,
      "INVALID_API_RESPONSE",
      { detectionState: res.ok ? "unavailable" : "api_failed" },
    );
  }

  const data = parsedRaw as Record<string, unknown>;
  if (!res.ok) {
    const billingObj = data.billing && typeof data.billing === "object" ? (data.billing as Record<string, unknown>) : null;
    throw new EpigraphiApiError(
      typeof data.error === "string" && data.error ? data.error : `HTTP ${res.status}`,
      res.status,
      typeof data.code === "string" && data.code ? data.code : "API_ERROR",
      {
        detectionState:
          data.detectionState === "unavailable" || data.detectionState === "api_failed"
            ? data.detectionState
            : "api_failed",
        refunded: Boolean(billingObj?.refunded ?? data.refunded),
        partialAnalysis:
          data.partialAnalysis && typeof data.partialAnalysis === "object"
            ? (data.partialAnalysis as ScanAnalysis)
            : null,
        stage: typeof data.stage === "string" ? data.stage : null,
      },
    );
  }

  const schemaCheck = AnalyzeInscriptionResponseSchema.safeParse(data);
  const outcome = resolveDetectionOutcome(data);
  if (!schemaCheck.success || outcome.state === "unavailable" || !outcome.analysis) {
    throw new EpigraphiApiError(
      outcome.userMessage.en,
      502,
      outcome.reasonCode || "DETECTION_UNAVAILABLE",
      { detectionState: "unavailable" },
    );
  }

  return {
    ...(data as unknown as AnalyzeInscriptionResponse),
    analysis: outcome.analysis,
  };
}

export interface AssistantStreamOptions {
  onChunk?: (partialText: string) => void;
  signal?: AbortSignal;
}

export async function askEpigraphiAssistant(
  payload: {
    messages: AssistantChatMessage[];
    language: "ar" | "fr" | "en";
    activeScan?: Record<string, unknown> | null;
  },
  options?: AssistantStreamOptions,
): Promise<AssistantResponse> {
  const sitesContext = sites.map((s) => ({
    name: s.name,
    nameEn: s.nameEn,
    type: s.type,
  }));

  const body = JSON.stringify({
    ...payload,
    sitesContext,
  });

  if (options?.onChunk) {
    const res = await fetch("/api/assistant/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: options.signal,
    });

    const contentType = res.headers.get("content-type") || "";
    if (!res.ok) {
      if (res.status !== 404) {
        const errData = await res.json().catch(() => ({}));
        throw new EpigraphiApiError(
          errData?.error || `HTTP ${res.status}`,
          res.status,
          errData?.code || "API_ERROR",
        );
      }
    } else if (contentType.includes("text/event-stream") && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulated = "";
      let finalResult: AssistantResponse | null = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundary = buffer.indexOf("\n\n");
        while (boundary !== -1) {
          const rawEvent = buffer.slice(0, boundary).trim();
          buffer = buffer.slice(boundary + 2);
          boundary = buffer.indexOf("\n\n");

          if (!rawEvent) continue;
          const dataLine = rawEvent
            .split("\n")
            .filter((line) => line.startsWith("data:"))
            .map((line) => line.slice(5).trim())
            .join("");
          if (!dataLine) continue;

          const evt = JSON.parse(dataLine) as {
            type?: string;
            text?: string;
            reply?: string;
            suggestedSiteId?: string | null;
            suggestedFollowUps?: string[];
            error?: string;
            code?: string;
          };

          if (evt.type === "delta" && evt.text) {
            accumulated += evt.text;
            options.onChunk(accumulated);
          } else if (evt.type === "error") {
            throw new EpigraphiApiError(
              evt.error || "Assistant request failed.",
              502,
              evt.code || "STREAM_ERROR",
            );
          } else if (evt.type === "done") {
            finalResult = {
              reply: evt.reply || accumulated,
              suggestedSiteId: evt.suggestedSiteId ?? null,
              suggestedFollowUps: Array.isArray(evt.suggestedFollowUps) ? evt.suggestedFollowUps : [],
            };
          }
        }
      }

      if (finalResult) {
        return finalResult;
      }
      if (accumulated.trim()) {
        return {
          reply: accumulated.trim(),
          suggestedSiteId: null,
          suggestedFollowUps: [],
        };
      }
    }
  }

  const res = await fetch("/api/assistant", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    signal: options?.signal,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new EpigraphiApiError(
      data?.error || `HTTP ${res.status}`,
      res.status,
      data?.code || "API_ERROR",
    );
  }
  return data as AssistantResponse;
}

export async function checkApiHealth(): Promise<{ ok: boolean; geminiConfigured: boolean; model?: string }> {
  try {
    const res = await fetch("/api/health");
    if (!res.ok) return { ok: false, geminiConfigured: false };
    return (await res.json()) as { ok: boolean; geminiConfigured: boolean; model?: string };
  } catch {
    return { ok: false, geminiConfigured: false };
  }
}

export interface EdcsSearchResponse {
  ok: boolean;
  reachable: boolean;
  queryUsed: string;
  results: Array<{
    edcsId: string;
    url: string;
    title: string;
    publications: string[];
    place?: string;
    province?: string;
    material?: string;
    dating?: string;
    rawText: string;
    matchScore: number;
    verificationStatus: "verified" | "partial" | "unverified";
    sourceId?: string;
    sourceName?: string;
    matchQuality?: "exact" | "partial" | "similar_parallel";
  }>;
  multiSourceMatches?: MultiSourceMatchRecord[];
  searchLog?: SourceSearchLogEntry[];
  verifiedPlaces?: Array<{
    name: string;
    ancientName: string;
    pleiadesId: string | null;
    pleiadesUrl: string | null;
    lat: number | null;
    lon: number | null;
    verified: boolean;
    source: string;
  }>;
  fromCache?: boolean;
  checkedAt?: string;
  error?: string;
}

export interface ExternalSourceStatusEntry {
  sourceId: string;
  name: string;
  portalUrl: string;
  status: ExternalSourceStatus;
  capabilities: string[];
  lastCheckedAt: string;
  latencyMs: number | null;
  httpStatus: number | null;
  fromCache: boolean;
  noteAr: string;
  noteFr: string;
  noteEn: string;
}

export async function fetchExternalSourcesStatus(refresh = false): Promise<{
  checkedAt: string;
  sources: ExternalSourceStatusEntry[];
}> {
  const res = await fetch(`/api/sources/status${refresh ? "?refresh=1" : ""}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new EpigraphiApiError(
      data?.error || `HTTP ${res.status}`,
      res.status,
      data?.code || "SOURCES_STATUS_ERROR",
    );
  }
  return data as { checkedAt: string; sources: ExternalSourceStatusEntry[] };
}

export async function searchMultiSourceCorpora(payload: {
  queryTerms?: string[];
  catalogId?: string;
  edcsId?: string;
  site?: string;
  transcription?: string;
  persons?: string[];
  deities?: string[];
  forceRefresh?: boolean;
}): Promise<EdcsSearchResponse> {
  const res = await fetch("/api/sources/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new EpigraphiApiError(
      data?.error || `HTTP ${res.status}`,
      res.status,
      data?.code || "SOURCES_SEARCH_ERROR",
    );
  }
  return data as EdcsSearchResponse;
}

export async function searchEdcsInscriptions(payload: {
  queryTerms?: string[];
  edcsId?: string;
  site?: string;
  transcription?: string;
}): Promise<EdcsSearchResponse> {
  const res = await fetch("/api/edcs-search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new EpigraphiApiError(
      data?.error || `HTTP ${res.status}`,
      res.status,
      data?.code || "EDCS_ERROR",
    );
  }
  return data as EdcsSearchResponse;
}

export async function reinterpretEpigraphicReading(payload: {
  transcription: string;
  ocrOriginalText?: string;
  site?: string;
  region?: string;
  scriptType?: string;
  edcsMatches?: unknown[];
  uiLanguage?: "ar" | "fr" | "en";
}): Promise<{
  source: string;
  model: string;
  analysisPatch: Partial<ScanAnalysis>;
  billing?: {
    reservationId: string;
    entitlementSource: "free_trial" | "subscription_period" | "purchased_credits";
  };
}> {
  const res = await fetch("/api/interpret-reading", {
    method: "POST",
    headers: await buildApiHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new EpigraphiApiError(
      data?.error || `HTTP ${res.status}`,
      res.status,
      data?.code || "INTERPRET_ERROR",
    );
  }
  return data as {
    source: string;
    model: string;
    analysisPatch: Partial<ScanAnalysis>;
    billing?: {
      reservationId: string;
      entitlementSource: "free_trial" | "subscription_period" | "purchased_credits";
    };
  };
}

export interface FieldAssistantSuggestion {
  epistemicTag: string;
  disclaimer: string;
  physicalDescriptionDraft: string;
  cameraTips: string[];
  missingFields: string[];
  letterDocumentationGuidance: string[];
  researchQuestions: string[];
  directAnswer: string;
  unverified: boolean;
}

export async function askFieldDocumentationAssistant(payload: {
  language: "ar" | "fr" | "en";
  question?: string;
  fieldRecord: Record<string, unknown>;
}): Promise<{ source: string; model: string; suggestion: FieldAssistantSuggestion }> {
  const res = await fetch("/api/field-assistant", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new EpigraphiApiError(
      data?.error || `HTTP ${res.status}`,
      res.status,
      data?.code || "FIELD_ASSISTANT_ERROR",
    );
  }
  return data as { source: string; model: string; suggestion: FieldAssistantSuggestion };
}

export interface EpigraphiAiStructuredResponse {
  reply: string;
  epistemicClassification:
    | "confirmed_fact"
    | "scholarly_source"
    | "probable_reading"
    | "interpretive_hypothesis"
    | "automated_suggestion"
    | "needs_verification"
    | "insufficient_evidence";
  confirmedStatements: string[];
  hypothesesAndUncertainties: string[];
  insufficientEvidence: boolean;
  missingEvidenceNote?: string;
  citations: Array<{
    title: string;
    sourceType: "edcs" | "local_corpus" | "user_scan" | "site_profile" | "community_post";
    citation: string;
    url?: string;
    excerpt?: string;
    verificationStatus: "verified" | "partial" | "needs_verification";
  }>;
  edcsMatches: EdcsSearchResponse["results"];
  suggestedSiteId: string | null;
  suggestedFollowUps: string[];
  ragMeta?: {
    localCount: number;
    edcsCount: number;
    edcsReachable: boolean;
    modelUsed: string;
    toolUsed: string;
  };
}

export async function askEpigraphiAiStructured(payload: {
  messages: AssistantChatMessage[];
  language: "ar" | "fr" | "en";
  targetLanguage?: "auto" | "ar" | "fr" | "en";
  tool?: string;
  responseMode?: "concise" | "balanced" | "scholarly_detailed";
  modelPreference?: string;
  activeContext?: Record<string, unknown> | null;
  localRagSnippets?: unknown[];
  enableEdcsRag?: boolean;
  imageBase64?: string | null;
  mimeType?: string;
}): Promise<EpigraphiAiStructuredResponse> {
  const sitesContext = sites.map((s) => ({
    name: s.name,
    nameEn: s.nameEn,
    type: s.type,
  }));
  const res = await fetch("/api/epigraphi-ai", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...payload,
      sitesContext,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new EpigraphiApiError(
      data?.error || `HTTP ${res.status}`,
      res.status,
      data?.code || "AI_ERROR",
    );
  }
  return data as EpigraphiAiStructuredResponse;
}

export interface AiConnectionDiagnostics {
  geminiConfigured: boolean;
  geminiOk: boolean;
  activeModel: string;
  geminiLatencyMs: number | null;
  geminiError: string | null;
  edcsOk: boolean;
  edcsLatencyMs: number | null;
  edcsError: string | null;
  checkedAt: string;
}

export async function testEpigraphiAiConnection(model?: string): Promise<AiConnectionDiagnostics> {
  const res = await fetch("/api/epigraphi-ai/test-connection", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new EpigraphiApiError(
      data?.error || `HTTP ${res.status}`,
      res.status,
      data?.code || "DIAGNOSTICS_ERROR",
    );
  }
  return data as AiConnectionDiagnostics;
}
