import {
  collection,
  deleteDoc,
  doc,
  enableNetwork,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import type { User as FirebaseUser } from "firebase/auth";
import { db, handleFirestoreError, isFirestoreOfflineError, OperationType } from "./firebase";

async function withOfflineRetry<T>(fn: () => Promise<T>, retries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const online = typeof navigator === "undefined" || navigator.onLine !== false;
      if (!online || !isFirestoreOfflineError(error) || attempt === retries) {
        throw error;
      }
      await enableNetwork(db).catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 650 * (attempt + 1)));
    }
  }
  throw lastError;
}

export const ADMIN_EMAILS = ["haydert469@gmail.com"];

export interface UserProfileRecord {
  userId: string;
  fullName: string | null;
  institution: string | null;
  email: string | null;
  avatarUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EnhancementSettings {
  brightness: number; // -100..100
  contrast: number;   // -100..100
  gamma: number;      // 0.4..2.4
  grayscale: boolean;
  clahe: number;      // 0..100
  denoise: number;    // 0..100
  sharpen: number;    // 0..100
  edgeEnhance: number;// 0..100
  threshold?: number; // 0 (off) .. 100 (adaptive Sauvola thresholding intensity)
  rotation: number;   // 0 | 90 | 180 | 270
  deskewDeg?: number; // -20 .. +20 fine tilt compensation
  crop?: { x: number; y: number; w: number; h: number } | null; // normalized 0..1
}

export interface NormalizedBox {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

export type OcrTokenClassification = "confirmed" | "uncertain" | "missing" | "suggested";

export interface OcrTokenEntry {
  id: string;
  text: string;
  classification: OcrTokenClassification;
  confidence: number;
  lineNumber: number;
  note?: string;
  box?: NormalizedBox | null;
}

export type DamageCategory = "erosion" | "crack" | "fracture" | "blur" | "shadow" | "illegible";

export interface DamageRegionAnnotation {
  id: string;
  category: DamageCategory;
  box: NormalizedBox;
  confidence: number;
  source: "auto" | "manual";
  note?: string;
}

export interface LineSegmentEntry {
  id: string;
  order: number;
  box: NormalizedBox;
  angleDeg?: number;
  source: "auto" | "manual";
  ocrText?: string;
  ocrConfidence?: number | null;
}

export interface ProcessedVersionMetadata {
  id: string;
  label: string;
  settings: EnhancementSettings;
  createdAt: string;
  activeForOcr?: boolean;
}

export interface OcrVersionEntry {
  id: string;
  label: string;
  text: string;
  confidence?: number | null;
  createdAt: string;
  source?: string;
}

export interface ReadingRevisionEntry {
  id: string;
  timestamp: string;
  authorId?: string | null;
  authorName?: string | null;
  authorEmail?: string | null;
  summary: string;
  text: string;
}

export interface LineAnnotationEntry {
  lineNumber: number;
  text: string;
  notes?: string;
  confidence: number;
  status?: "confirmed" | "uncertain" | "missing" | "suggested";
  box?: NormalizedBox | null;
}

export interface LexiconTermAnalysis {
  term: string;
  normalized?: string;
  category: "abbreviation" | "title" | "office" | "military" | "deity" | "formula" | "onomastic" | "term";
  literalMeaning: string;
  linguisticPossibilities: string[];
  ambiguous: boolean;
  grammaticalType?: string;
  explanationAr?: string;
  explanationFr?: string;
  explanationEn?: string;
  contextExcerpt?: string;
  source?: string;
}

export interface TranslationLayerSet {
  literal: string;
  linguistic: string;
  interpretive: string;
  translatorNotes?: string;
  alternativeReadings?: string[];
  uncertaintyFlags?: string[];
}

export interface TranslationTiers {
  ar?: TranslationLayerSet;
  fr?: TranslationLayerSet;
  en?: TranslationLayerSet;
}

export type EpistemicStatus = "explicit" | "deduced" | "probable" | "needs_verification";

export type HistoricalEntityCategory =
  | "person"
  | "place"
  | "title"
  | "office"
  | "affiliation"
  | "deity"
  | "event"
  | "monument"
  | "socioHistorical";

export interface HistoricalEntityEntry {
  name: string;
  category: HistoricalEntityCategory;
  epistemicStatus: EpistemicStatus;
  evidenceExcerpt: string;
  supportingRef?: string;
  noteAr?: string;
  noteFr?: string;
  noteEn?: string;
}

export interface DatingAnalysis {
  periodLabel: string;
  dateRangeText: string;
  precision: "exact" | "bracketed" | "century" | "broad" | "insufficient_evidence";
  justification: string;
  basisTags?: string[];
  sources?: string[];
}

export type ExternalSourceStatus =
  | "ACTIVE"
  | "LIMITED"
  | "ACCESS_RESTRICTED"
  | "UNAVAILABLE"
  | "NEEDS_VERIFICATION";

export interface LocalizedTextBlock {
  ar: string;
  fr: string;
  en: string;
}

export interface LocalizedListBlock {
  ar: string[];
  fr: string[];
  en: string[];
}

export interface ProcessingStageLog {
  key: string;
  status: "completed" | "failed" | "skipped" | "partial";
  message?: string;
  durationMs?: number;
}

export interface ImageQualityWarning {
  code: string;
  severity: "warning" | "critical";
  ar: string;
  fr: string;
  en: string;
}

export interface ImageQualityMetrics {
  score: number;
  resolutionOk: boolean;
  naturalWidth: number;
  naturalHeight: number;
  sharpnessScore: number;
  brightnessMean: number;
  overexposedPct: number;
  underexposedPct: number;
  contrastScore: number;
  estimatedTiltDeg: number;
  writingZoneBox?: NormalizedBox | null;
  suitableForOcr: boolean;
  warnings: ImageQualityWarning[];
}

export interface ScriptCapabilityMeta {
  scriptKey: string;
  family: string;
  direction: "ltr" | "rtl" | "bidirectional" | "unknown";
  supportLevel: "full" | "partial" | "experimental";
  capabilityNote?: LocalizedTextBlock;
}

export interface PersonProsopographyEntry {
  attestedForm: string;
  expandedName: string;
  titles?: string[];
  role?: string;
  familyRelations?: string;
  historicalMatchStatus: "confirmed" | "probable" | "unconfirmed_homonym" | "none";
  historicalNote?: LocalizedTextBlock;
  evidenceExcerpt: string;
  supportingSource?: string;
  confidence?: number;
}

export interface PlaceToponymEntry {
  attestedForm: string;
  ancientName: string;
  modernName?: string;
  regionOrProvince?: string;
  pleiadesId?: string | null;
  pleiadesUrl?: string | null;
  coordinatesVerified: boolean;
  lat?: number | null;
  lon?: number | null;
  evidenceExcerpt?: string;
  verificationStatus: "verified" | "partial" | "needs_verification";
}

export interface LinguisticAnalysisRecord {
  scriptAndDialect?: LocalizedTextBlock;
  grammarAndSyntax?: LocalizedTextBlock;
  vocabularyAndFormulas?: LocalizedTextBlock;
  paleographicFeatures?: LocalizedTextBlock;
  directionality?: string;
}

export interface ArchaeologicalContextRecord {
  monumentType?: LocalizedTextBlock;
  material?: LocalizedTextBlock;
  epigraphicGenre?: LocalizedTextBlock;
  findContext?: LocalizedTextBlock;
  architecturalRole?: LocalizedTextBlock;
  summary?: LocalizedTextBlock;
}

export interface SourceReferenceEntry {
  sourceName: string;
  recordTitle: string;
  inscriptionId?: string;
  directUrl?: string;
  accessDate: string;
  sourceType:
    | "primary_source"
    | "scientific_database"
    | "academic_study"
    | "historical_reference"
    | "unconfirmed_similar";
  supportedClaim: string;
  verificationStatus: "verified" | "partial" | "needs_verification";
  matchQuality?: "exact" | "partial" | "similar_parallel";
  rawExcerpt?: string;
}

export interface SourceSearchLogEntry {
  sourceId: string;
  sourceName: string;
  portalUrl: string;
  status: ExternalSourceStatus;
  strategyUsed: string;
  queryTerms: string[];
  resultsCount: number;
  checkedAt: string;
  fromCache?: boolean;
  latencyMs?: number;
  note?: string;
}

export interface MultiSourceMatchRecord {
  sourceId: string;
  sourceName: string;
  recordId: string;
  title: string;
  directUrl: string;
  publications: string[];
  place?: string;
  province?: string;
  material?: string;
  dating?: string;
  rawText: string;
  matchScore: number;
  matchQuality: "exact" | "partial" | "similar_parallel";
  verificationStatus: "verified" | "partial" | "unverified";
  coordinates?: { lat: number; lon: number; verifiedFrom: string } | null;
  trismegistosUrl?: string | null;
}

export interface AnalysisVersionSnapshot {
  versionId: string;
  createdAt: string;
  engineVersion: string;
  trigger: "initial_scan" | "manual_reanalysis" | "source_sync";
  ocrOriginalText?: string;
  scientificTranscription?: string;
  overallConfidence?: number | null;
  verifiedSourcesCount?: number;
}

export interface EdcsReferenceRecord {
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
}

export interface ReadingComparisonEntry {
  id: string;
  label: string;
  sourceType: "ocr_original" | "researcher" | "published_edcs" | "alternative";
  text: string;
  reason?: string;
  notes?: string;
  sourceRef?: string;
  createdAt: string;
  authorName?: string | null;
}

export type InscriptionClassification =
  | "clear_inscription"
  | "weathered_inscription"
  | "illegible_inscription"
  | "non_inscription"
  | "uncertain";

export interface OpenCvDiagnostics {
  hasCarvedRegion: boolean;
  carvedDensityScore: number; // 0..100
  rowStructureScore: number; // 0..100
  estimatedTiltDeg: number;
  contoursCount: number;
  glyphCandidateCount: number;
  detectedRoiBox?: NormalizedBox | null;
  glyphBoxes?: NormalizedBox[];
  engine: "opencv" | "pixel_fallback";
}

export interface RecoveryAttemptLog {
  attempt: number;
  variantId: string;
  label: string;
  readabilityState: string;
  surfaceContainsInscription: boolean;
  usableChars: number;
  lineCount: number;
  visualConfidence: number;
  accepted: boolean;
}

export interface ScanAnalysis {
  fragmentId?: string;
  originalHash?: string;
  settingsSignature?: string;
  engineVersion?: string;
  lastAnalyzedAt?: string;
  inscriptionDetected?: boolean;
  classification?: InscriptionClassification;
  surfaceContainsInscription?: boolean;
  probableCauseCode?: string;
  probableCause?: LocalizedTextBlock;
  photographyTips?: LocalizedListBlock;
  detectedRoiBox?: NormalizedBox | null;
  canProceedPartialAnalysis?: boolean;
  cvDiagnostics?: OpenCvDiagnostics;
  recoveryAttempts?: RecoveryAttemptLog[];
  selectedRecoveryVariant?: string;
  nonInscriptionReason?: LocalizedTextBlock;
  processingStatus?: {
    overall: "completed" | "partial" | "failed_quality" | "no_inscription" | "illegible_inscription" | "uncertain";
    stages: ProcessingStageLog[];
  };
  imageQualityAssessment?: ImageQualityMetrics;
  scriptCapability?: ScriptCapabilityMeta;
  writingSystem?: string;
  languageDetected?: string;
  scriptType?: string;
  estimatedPeriod?: string;
  provinceOrRegion?: string;
  site?: string;
  region?: string;
  overallConfidence?: number;
  verificationStatus?: string;
  inscriptionCondition?: string;
  original_text?: string;
  ocrOriginalText?: string;
  scientific_transcription?: string;
  scientificTranscription?: string;
  ocrLines?: LineAnnotationEntry[];
  ocrTokens?: OcrTokenEntry[];
  damageRegions?: DamageRegionAnnotation[];
  lineSegments?: LineSegmentEntry[];
  processedVersions?: ProcessedVersionMetadata[];
  readingRevisions?: ReadingRevisionEntry[];
  analysisVersions?: AnalysisVersionSnapshot[];
  lexiconEntries?: LexiconTermAnalysis[];
  translationTiers?: TranslationTiers;
  literal_translation?: LocalizedTextBlock;
  interpretive_translation?: LocalizedTextBlock;
  linguistic_analysis?: LinguisticAnalysisRecord;
  historicalEntities?: HistoricalEntityEntry[];
  persons?: PersonProsopographyEntry[];
  places?: PlaceToponymEntry[];
  datingAnalysis?: DatingAnalysis & { justificationLocalized?: LocalizedTextBlock };
  archaeological_context?: ArchaeologicalContextRecord;
  edcsReferences?: EdcsReferenceRecord[];
  multiSourceMatches?: MultiSourceMatchRecord[];
  source_references?: SourceReferenceEntry[];
  source_search_log?: SourceSearchLogEntry[];
  noConfirmedSourceMatch?: boolean;
  noConfirmedSourceNote?: LocalizedTextBlock;
  readingComparisons?: ReadingComparisonEntry[];
  selectedReadingId?: string;
  researcherRationale?: string;
  diplomatic?: { content: string; confidence: number; note?: string };
  normalized?: { content: string; confidence: number };
  expanded?: { content: string; confidence: number; highlight?: string };
  epigraphicBreakdown?: {
    confirmedText?: string;
    uncertainReadings?: string;
    missingOrRestored?: string;
    abbreviations?: Array<{ abbr: string; expansion: string; confidence?: number }>;
    leidenSymbolsUsed?: string[];
  };
  translation?: { ar?: string; fr?: string; en?: string };
  translationNotes?: { ar?: string; fr?: string; en?: string };
  translationSources?: string[];
  confirmedFacts?: string[];
  confirmedFactsLocalized?: LocalizedListBlock;
  scholarlyHypotheses?: string[];
  scholarlyHypothesesLocalized?: LocalizedListBlock;
  historicalSignificance?: string;
  historicalCommentary?: LocalizedTextBlock;
  aiCommentary?: string;
  alternativeReadingsLocalized?: LocalizedListBlock;
  uncertaintyNotesLocalized?: LocalizedListBlock;
  references?: string[];
  referencesStructured?: Array<{
    sourceTitle: string;
    citation: string;
    supportedClaim: string;
    verificationStatus: string;
    url?: string;
  }>;
  confidenceHeatmap?: {
    highConfidence?: string;
    mediumConfidence?: string;
    lowConfidence?: string;
  };
  illegibleAreas?: string[];
  ambiguities?: string[];
  limitations?: string;
  limitationsLocalized?: LocalizedTextBlock;
  confidenceAssessment?: LocalizedTextBlock;
  sourceReliability?: string;
  resolvedSource?: string;
  matchConfidence?: number | null;
  verifiedMatch?: boolean;
  matchedSources?: Array<{
    latin: string;
    location?: string;
    region?: string;
    period?: string;
    source: string;
    sourceRef?: string;
    sourceUrl?: string;
    similarity: number;
  }>;
  [key: string]: unknown;
}

export interface ScanRecord {
  id: string;
  user_id: string;
  title: string | null;
  script_type: string | null;
  fragment_id: string | null;
  region: string | null;
  site: string | null;
  confidence: number | null;
  image_url: string | null;
  enhanced_image_url: string | null;
  analysis: ScanAnalysis | null;
  folder_id: string | null;
  notes: string | null;
  tags: string[];
  manual_transcription: string | null;
  ocr_versions: OcrVersionEntry[];
  enhanced_settings: EnhancementSettings | null;
  analysis_status: string | null;
  source_reliability: string | null;
  created_at: string;
  updated_at: string;
}

export interface ResearchFolderRecord {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  color: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WalletRecord {
  userId: string;
  balance: number;
  totalCredited: number;
  totalSpent: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
}

export interface WalletTransactionRecord {
  id: string;
  userId: string;
  type: "welcome" | "analysis_debit" | "analysis_refund" | "ccp_topup";
  creditsDelta: number;
  amountDzd: number | null;
  balanceAfter: number;
  description: string;
  referenceId: string | null;
  createdAt: string;
}

export interface CcpRequestRecord {
  id: string;
  userId: string;
  userEmail: string | null;
  userName: string | null;
  packageId: string;
  credits: number;
  amountDzd: number;
  reference: string;
  senderAccount: string | null;
  receiptNote: string | null;
  receiptImageUrl: string | null;
  status: "pending" | "approved" | "rejected";
  adminNote: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface CreditPackage {
  id: string;
  credits: number;
  amountDzd: number;
  nameAr: string;
  nameEn: string;
  nameFr: string;
  descAr: string;
  descEn: string;
  descFr: string;
}

export const CREDIT_PACKAGES: CreditPackage[] = [
  {
    id: "starter-15",
    credits: 15,
    amountDzd: 600,
    nameAr: "باقة الباحث الميداني",
    nameEn: "Field Researcher Pack",
    nameFr: "Pack Chercheur Terrain",
    descAr: "15 تحليلاً علمياً كاملاً بالذكاء الاصطناعي + حفظ في الأرشيف",
    descEn: "15 full AI epigraphic analyses & archive storage",
    descFr: "15 analyses épigraphiques IA complètes et archivage",
  },
  {
    id: "lab-50",
    credits: 50,
    amountDzd: 1800,
    nameAr: "باقة المختبر الأثري",
    nameEn: "Archaeological Lab Pack",
    nameFr: "Pack Laboratoire Archéologique",
    descAr: "50 تحليلاً + مقارنة النسخ وتقارير PDF أكاديمية غير محدودة",
    descEn: "50 analyses + version comparison & unlimited PDF reports",
    descFr: "50 analyses + comparaison et rapports PDF académiques illimités",
  },
  {
    id: "institution-150",
    credits: 150,
    amountDzd: 4500,
    nameAr: "باقة الفرق الجامعية",
    nameEn: "Academic Team Pack",
    nameFr: "Pack Équipe Universitaire",
    descAr: "150 تحليلاً للفرق والبعثات الأثرية الجزائرية",
    descEn: "150 analyses tailored for university missions",
    descFr: "150 analyses pour missions universitaires",
  },
];

export const CCP_BENEFICIARY_INFO = {
  accountName: "Epigraphi DZ Research Platform",
  ccpNumber: "0024891752",
  ccpKey: "44",
  rip: "00799999002489175244",
  office: "Algérie Poste — Alger Centre",
};

function clampString(val: string | null | undefined, maxLen: number): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === "string") return val;
  return new Date().toISOString();
}

export function stripUndefinedDeep<T>(value: T): T {
  if (value === undefined) return undefined as T;
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date || value instanceof Timestamp) return value;
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (val === undefined) continue;
    out[key] = stripUndefinedDeep(val);
  }
  return out as T;
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return ADMIN_EMAILS.includes(email.trim().toLowerCase());
}

export async function checkIsAdmin(user: { uid: string; email?: string | null } | null): Promise<boolean> {
  if (!user) return false;
  if (isAdminEmail(user.email)) return true;
  try {
    const snap = await getDoc(doc(db, "admins", user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function compressImageThumbnail(dataUrl: string | null | undefined): Promise<string | null> {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  if (!dataUrl.startsWith("data:image/")) {
    return dataUrl.slice(0, 290000);
  }
  if (dataUrl.length <= 180000) {
    return dataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxSide = 640;
        let w = img.width;
        let h = img.height;
        if (Math.max(w, h) > maxSide) {
          const ratio = maxSide / Math.max(w, h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL("image/jpeg", 0.68);
        resolve(compressed.length <= 290000 ? compressed : canvas.toDataURL("image/jpeg", 0.48).slice(0, 290000));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/* ───────────────────────────── Profiles ───────────────────────────── */

const inFlightProfileEnsures = new Map<string, Promise<void>>();

export async function ensureUserProfile(user: FirebaseUser): Promise<void> {
  const existingPromise = inFlightProfileEnsures.get(user.uid);
  if (existingPromise) return existingPromise;

  const task = (async () => {
    const path = `profiles/${user.uid}`;
    const ref = doc(db, "profiles", user.uid);
    await user.getIdToken();

    let exists = false;
    try {
      const snap = await withOfflineRetry(() => getDoc(ref));
      exists = snap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }

    if (!exists) {
      try {
        await withOfflineRetry(() =>
          setDoc(ref, {
            userId: user.uid,
            fullName: clampString(user.displayName, 120),
            institution: null,
            email: clampString(user.email, 254),
            avatarUrl: clampString(user.photoURL, 1000),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    }
  })().finally(() => {
    inFlightProfileEnsures.delete(user.uid);
  });

  inFlightProfileEnsures.set(user.uid, task);
  return task;
}

export async function getUserProfile(userId: string): Promise<UserProfileRecord | null> {
  const path = `profiles/${userId}`;
  try {
    const snap = await getDoc(doc(db, "profiles", userId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      userId: String(data.userId ?? userId),
      fullName: typeof data.fullName === "string" ? data.fullName : null,
      institution: typeof data.institution === "string" ? data.institution : null,
      email: typeof data.email === "string" ? data.email : null,
      avatarUrl: typeof data.avatarUrl === "string" ? data.avatarUrl : null,
      createdAt: timestampToIso(data.createdAt),
      updatedAt: timestampToIso(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserProfile(
  userId: string,
  input: {
    fullName?: string | null;
    institution?: string | null;
    email?: string | null;
    avatarUrl?: string | null;
  },
): Promise<void> {
  const path = `profiles/${userId}`;
  const ref = doc(db, "profiles", userId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        userId,
        fullName: clampString(input.fullName, 120),
        institution: clampString(input.institution, 200),
        email: clampString(input.email, 254),
        avatarUrl: clampString(input.avatarUrl, 1000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      await setDoc(ref, {
        userId,
        fullName: clampString(input.fullName, 120),
        institution: clampString(input.institution, 200),
        email: clampString(input.email ?? existing.email, 254),
        avatarUrl: clampString(input.avatarUrl ?? existing.avatarUrl, 1000),
        createdAt: existing.createdAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/* ───────────────────────────── Scans & Workspace ───────────────────────────── */

function mapScanDoc(id: string, data: Record<string, unknown>, fallbackUid: string): ScanRecord {
  return {
    id,
    user_id: String(data.userId ?? fallbackUid),
    title: typeof data.title === "string" ? data.title : null,
    script_type: typeof data.scriptType === "string" ? data.scriptType : null,
    fragment_id: typeof data.fragmentId === "string" ? data.fragmentId : null,
    region: typeof data.region === "string" ? data.region : null,
    site: typeof data.site === "string" ? data.site : null,
    confidence: typeof data.confidence === "number" ? data.confidence : null,
    image_url: typeof data.imageUrl === "string" ? data.imageUrl : null,
    enhanced_image_url: typeof data.enhancedImageUrl === "string" ? data.enhancedImageUrl : null,
    analysis: data.analysis && typeof data.analysis === "object" ? (data.analysis as ScanAnalysis) : null,
    folder_id: typeof data.folderId === "string" ? data.folderId : null,
    notes: typeof data.notes === "string" ? data.notes : null,
    tags: Array.isArray(data.tags) ? data.tags.filter((x): x is string => typeof x === "string") : [],
    manual_transcription: typeof data.manualTranscription === "string" ? data.manualTranscription : null,
    ocr_versions: Array.isArray(data.ocrVersions) ? (data.ocrVersions as OcrVersionEntry[]) : [],
    enhanced_settings: data.enhancedSettings && typeof data.enhancedSettings === "object"
      ? (data.enhancedSettings as EnhancementSettings)
      : null,
    analysis_status: typeof data.analysisStatus === "string" ? data.analysisStatus : null,
    source_reliability: typeof data.sourceReliability === "string" ? data.sourceReliability : null,
    created_at: timestampToIso(data.createdAt),
    updated_at: timestampToIso(data.updatedAt ?? data.createdAt),
  };
}

export async function createScan(
  userId: string,
  input: {
    title?: string | null;
    scriptType?: string | null;
    fragmentId?: string | null;
    region?: string | null;
    site?: string | null;
    confidence?: number | null;
    imageUrl?: string | null;
    enhancedImageUrl?: string | null;
    analysis?: ScanAnalysis | null;
    folderId?: string | null;
    notes?: string | null;
    tags?: string[];
    manualTranscription?: string | null;
    ocrVersions?: OcrVersionEntry[];
    enhancedSettings?: EnhancementSettings | null;
    analysisStatus?: string | null;
    sourceReliability?: string | null;
  },
): Promise<string> {
  const newRef = doc(collection(db, "scans"));
  const path = `scans/${newRef.id}`;
  try {
    const [thumbnail, enhancedThumb] = await Promise.all([
      compressImageThumbnail(input.imageUrl),
      compressImageThumbnail(input.enhancedImageUrl),
    ]);
    const rawConf = typeof input.confidence === "number" && Number.isFinite(input.confidence)
      ? Math.max(0, Math.min(100, input.confidence))
      : null;

    await setDoc(newRef, {
      userId,
      title: clampString(input.title, 200),
      scriptType: clampString(input.scriptType, 100),
      fragmentId: clampString(input.fragmentId, 128),
      region: clampString(input.region, 200),
      site: clampString(input.site, 200),
      confidence: rawConf,
      imageUrl: thumbnail,
      enhancedImageUrl: enhancedThumb,
      analysis: input.analysis && typeof input.analysis === "object" ? stripUndefinedDeep(input.analysis) : null,
      folderId: clampString(input.folderId, 128),
      notes: clampString(input.notes, 8000),
      tags: Array.isArray(input.tags) ? input.tags.filter((x): x is string => typeof x === "string").slice(0, 20) : [],
      manualTranscription: clampString(input.manualTranscription, 8000),
      ocrVersions: Array.isArray(input.ocrVersions) ? stripUndefinedDeep(input.ocrVersions.slice(0, 15)) : [],
      enhancedSettings: input.enhancedSettings ? stripUndefinedDeep(input.enhancedSettings) : null,
      analysisStatus: clampString(input.analysisStatus, 40) ?? "analyzed",
      sourceReliability: clampString(input.sourceReliability, 40) ?? "medium",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateScanResearch(
  scanId: string,
  updates: {
    title?: string | null;
    site?: string | null;
    region?: string | null;
    scriptType?: string | null;
    confidence?: number | null;
    folderId?: string | null;
    notes?: string | null;
    tags?: string[];
    manualTranscription?: string | null;
    ocrVersions?: OcrVersionEntry[];
    enhancedSettings?: EnhancementSettings | null;
    enhancedImageUrl?: string | null;
    analysis?: ScanAnalysis | null;
    analysisStatus?: string | null;
    sourceReliability?: string | null;
  },
): Promise<void> {
  const path = `scans/${scanId}`;
  const ref = doc(db, "scans", scanId);
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if ("title" in updates) payload.title = clampString(updates.title, 200);
    if ("site" in updates) payload.site = clampString(updates.site, 200);
    if ("region" in updates) payload.region = clampString(updates.region, 200);
    if ("scriptType" in updates) payload.scriptType = clampString(updates.scriptType, 100);
    if ("confidence" in updates) {
      payload.confidence =
        typeof updates.confidence === "number" && Number.isFinite(updates.confidence)
          ? Math.max(0, Math.min(100, updates.confidence))
          : null;
    }
    if ("folderId" in updates) payload.folderId = clampString(updates.folderId, 128);
    if ("notes" in updates) payload.notes = clampString(updates.notes, 8000);
    if ("tags" in updates) payload.tags = Array.isArray(updates.tags) ? updates.tags.slice(0, 20) : [];
    if ("manualTranscription" in updates) payload.manualTranscription = clampString(updates.manualTranscription, 8000);
    if ("ocrVersions" in updates) {
      payload.ocrVersions = Array.isArray(updates.ocrVersions)
        ? stripUndefinedDeep(updates.ocrVersions.slice(0, 15))
        : [];
    }
    if ("enhancedSettings" in updates) {
      payload.enhancedSettings = updates.enhancedSettings ? stripUndefinedDeep(updates.enhancedSettings) : null;
    }
    if ("enhancedImageUrl" in updates) payload.enhancedImageUrl = await compressImageThumbnail(updates.enhancedImageUrl);
    if ("analysis" in updates) payload.analysis = updates.analysis ? stripUndefinedDeep(updates.analysis) : null;
    if ("analysisStatus" in updates) payload.analysisStatus = clampString(updates.analysisStatus, 40);
    if ("sourceReliability" in updates) payload.sourceReliability = clampString(updates.sourceReliability, 40);

    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listUserScans(userId: string, maxLimit?: number): Promise<ScanRecord[]> {
  const path = "scans";
  try {
    const q = query(collection(db, "scans"), where("userId", "==", userId));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => mapScanDoc(d.id, d.data() as Record<string, unknown>, userId));
    items.sort((a, b) => (b.created_at > a.created_at ? 1 : b.created_at < a.created_at ? -1 : 0));
    return typeof maxLimit === "number" ? items.slice(0, maxLimit) : items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteUserScan(scanId: string): Promise<void> {
  const path = `scans/${scanId}`;
  try {
    await deleteDoc(doc(db, "scans", scanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteAllUserScans(userId: string): Promise<void> {
  const path = "scans";
  try {
    const q = query(collection(db, "scans"), where("userId", "==", userId));
    const snap = await getDocs(q);
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      for (const d of docs.slice(i, i + 400)) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* ───────────────────────────── Research Folders ───────────────────────────── */

export async function listResearchFolders(userId: string): Promise<ResearchFolderRecord[]> {
  const path = "research_folders";
  try {
    const q = query(collection(db, "research_folders"), where("userId", "==", userId));
    const snap = await getDocs(q);
    const items: ResearchFolderRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId ?? userId),
        name: String(data.name ?? "Untitled"),
        description: typeof data.description === "string" ? data.description : null,
        color: typeof data.color === "string" ? data.color : "#C69A48",
        createdAt: timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt),
      };
    });
    items.sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createResearchFolder(
  userId: string,
  input: { name: string; description?: string | null; color?: string | null },
): Promise<string> {
  const newRef = doc(collection(db, "research_folders"));
  const path = `research_folders/${newRef.id}`;
  try {
    await setDoc(newRef, {
      userId,
      name: clampString(input.name, 120) ?? "Folder",
      description: clampString(input.description, 500),
      color: clampString(input.color, 40) ?? "#C69A48",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteResearchFolder(folderId: string): Promise<void> {
  const path = `research_folders/${folderId}`;
  try {
    await deleteDoc(doc(db, "research_folders", folderId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* ───────────────────────────── Wallet & CCP Ledger ───────────────────────────── */

const inFlightWalletEnsures = new Map<string, Promise<WalletRecord>>();

export async function ensureWallet(userId: string): Promise<WalletRecord> {
  const existingTask = inFlightWalletEnsures.get(userId);
  if (existingTask) return existingTask;

  const task = (async () => {
    const path = `wallets/${userId}`;
    const walletRef = doc(db, "wallets", userId);
    try {
      const result = await withOfflineRetry(() =>
        runTransaction(db, async (tx) => {
          const snap = await tx.get(walletRef);
          if (snap.exists()) {
            const d = snap.data();
            return {
              userId,
              balance: Number(d.balance ?? 0),
              totalCredited: Number(d.totalCredited ?? 0),
              totalSpent: Number(d.totalSpent ?? 0),
              currency: String(d.currency ?? "CREDITS"),
              createdAt: timestampToIso(d.createdAt),
              updatedAt: timestampToIso(d.updatedAt),
            };
          }

          const welcomeTxRef = doc(collection(db, "wallet_transactions"));
          tx.set(walletRef, {
            userId,
            balance: 5,
            totalCredited: 5,
            totalSpent: 0,
            currency: "CREDITS",
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          tx.set(welcomeTxRef, {
            userId,
            type: "welcome",
            creditsDelta: 5,
            amountDzd: 0,
            balanceAfter: 5,
            description: "Initial researcher welcome credits",
            referenceId: "WELCOME-5",
            createdAt: serverTimestamp(),
          });
          const now = new Date().toISOString();
          return {
            userId,
            balance: 5,
            totalCredited: 5,
            totalSpent: 0,
            currency: "CREDITS",
            createdAt: now,
            updatedAt: now,
          };
        }),
      );
      return result;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  })().finally(() => {
    inFlightWalletEnsures.delete(userId);
  });

  inFlightWalletEnsures.set(userId, task);
  return task;
}

export function subscribeWallet(
  userId: string,
  onData: (wallet: WalletRecord | null) => void,
): Unsubscribe {
  const ref = doc(db, "wallets", userId);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        userId,
        balance: Number(d.balance ?? 0),
        totalCredited: Number(d.totalCredited ?? 0),
        totalSpent: Number(d.totalSpent ?? 0),
        currency: String(d.currency ?? "CREDITS"),
        createdAt: timestampToIso(d.createdAt),
        updatedAt: timestampToIso(d.updatedAt),
      });
    },
    (error) => {
      console.error("Wallet subscription error:", error);
    },
  );
}

export async function debitWalletForAnalysis(
  userId: string,
  referenceId: string,
): Promise<{ balanceAfter: number; txId: string }> {
  await ensureWallet(userId);
  const path = `wallets/${userId}`;
  const walletRef = doc(db, "wallets", userId);

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(walletRef);
      if (!snap.exists()) throw new Error("Wallet not initialized.");
      const d = snap.data();
      const bal = Number(d.balance ?? 0);
      const spent = Number(d.totalSpent ?? 0);
      if (bal < 1) {
        const err = new Error("INSUFFICIENT_CREDITS");
        throw err;
      }

      const newBalance = bal - 1;
      const newSpent = spent + 1;
      const txRef = doc(collection(db, "wallet_transactions"));

      tx.update(walletRef, {
        balance: newBalance,
        totalSpent: newSpent,
        updatedAt: serverTimestamp(),
      });
      tx.set(txRef, {
        userId,
        type: "analysis_debit",
        creditsDelta: -1,
        amountDzd: null,
        balanceAfter: newBalance,
        description: "AI Epigraphic Vision Analysis (1 credit)",
        referenceId: clampString(referenceId, 160),
        createdAt: serverTimestamp(),
      });

      return { balanceAfter: newBalance, txId: txRef.id };
    });
  } catch (error) {
    if (error instanceof Error && error.message === "INSUFFICIENT_CREDITS") {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function refundWalletForFailedAnalysis(
  userId: string,
  referenceId: string,
  reason: string,
): Promise<void> {
  const path = `wallets/${userId}`;
  const walletRef = doc(db, "wallets", userId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(walletRef);
      if (!snap.exists()) return;
      const d = snap.data();
      const bal = Number(d.balance ?? 0);
      const spent = Number(d.totalSpent ?? 0);
      if (spent < 1) return;

      const newBalance = bal + 1;
      const newSpent = spent - 1;
      const txRef = doc(collection(db, "wallet_transactions"));

      tx.update(walletRef, {
        balance: newBalance,
        totalSpent: newSpent,
        updatedAt: serverTimestamp(),
      });
      tx.set(txRef, {
        userId,
        type: "analysis_refund",
        creditsDelta: 1,
        amountDzd: null,
        balanceAfter: newBalance,
        description: clampString(`Automatic refund: ${reason}`, 300) ?? "Automatic refund after failed analysis",
        referenceId: clampString(referenceId, 160),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    console.error("Failed to refund wallet credit:", error);
  }
}

export async function listWalletTransactions(userId: string): Promise<WalletTransactionRecord[]> {
  const path = "wallet_transactions";
  try {
    const q = query(collection(db, "wallet_transactions"), where("userId", "==", userId));
    const snap = await getDocs(q);
    const items: WalletTransactionRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId ?? userId),
        type: data.type as WalletTransactionRecord["type"],
        creditsDelta: Number(data.creditsDelta ?? 0),
        amountDzd: typeof data.amountDzd === "number" ? data.amountDzd : null,
        balanceAfter: Number(data.balanceAfter ?? 0),
        description: String(data.description ?? ""),
        referenceId: typeof data.referenceId === "string" ? data.referenceId : null,
        createdAt: timestampToIso(data.createdAt),
      };
    });
    items.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitCcpRequest(
  userId: string,
  input: {
    userEmail?: string | null;
    userName?: string | null;
    packageId: string;
    credits: number;
    amountDzd: number;
    reference: string;
    senderAccount?: string | null;
    receiptNote?: string | null;
    receiptImageUrl?: string | null;
  },
): Promise<string> {
  const newRef = doc(collection(db, "ccp_requests"));
  const path = `ccp_requests/${newRef.id}`;
  try {
    const compressedReceipt = await compressImageThumbnail(input.receiptImageUrl);
    await setDoc(newRef, {
      userId,
      userEmail: clampString(input.userEmail, 254),
      userName: clampString(input.userName, 120),
      packageId: clampString(input.packageId, 64) ?? "custom",
      credits: Math.max(1, Math.min(500, Math.round(input.credits))),
      amountDzd: Math.max(1, Math.round(input.amountDzd)),
      reference: clampString(input.reference, 120) ?? "CCP-REF",
      senderAccount: clampString(input.senderAccount, 120),
      receiptNote: clampString(input.receiptNote, 600),
      receiptImageUrl: compressedReceipt,
      status: "pending",
      adminNote: null,
      reviewedBy: null,
      reviewedAt: null,
      createdAt: serverTimestamp(),
    });
    return newRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

function mapCcpDoc(id: string, data: Record<string, unknown>): CcpRequestRecord {
  return {
    id,
    userId: String(data.userId ?? ""),
    userEmail: typeof data.userEmail === "string" ? data.userEmail : null,
    userName: typeof data.userName === "string" ? data.userName : null,
    packageId: String(data.packageId ?? ""),
    credits: Number(data.credits ?? 0),
    amountDzd: Number(data.amountDzd ?? 0),
    reference: String(data.reference ?? ""),
    senderAccount: typeof data.senderAccount === "string" ? data.senderAccount : null,
    receiptNote: typeof data.receiptNote === "string" ? data.receiptNote : null,
    receiptImageUrl: typeof data.receiptImageUrl === "string" ? data.receiptImageUrl : null,
    status: (data.status as CcpRequestRecord["status"]) ?? "pending",
    adminNote: typeof data.adminNote === "string" ? data.adminNote : null,
    reviewedBy: typeof data.reviewedBy === "string" ? data.reviewedBy : null,
    reviewedAt: data.reviewedAt ? timestampToIso(data.reviewedAt) : null,
    createdAt: timestampToIso(data.createdAt),
  };
}

export async function listUserCcpRequests(userId: string): Promise<CcpRequestRecord[]> {
  const path = "ccp_requests";
  try {
    const q = query(collection(db, "ccp_requests"), where("userId", "==", userId));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => mapCcpDoc(d.id, d.data() as Record<string, unknown>));
    items.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listAllCcpRequestsAdmin(): Promise<CcpRequestRecord[]> {
  const path = "ccp_requests";
  try {
    const snap = await getDocs(collection(db, "ccp_requests"));
    const items = snap.docs.map((d) => mapCcpDoc(d.id, d.data() as Record<string, unknown>));
    items.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function reviewCcpRequestAdmin(
  adminUserId: string,
  requestId: string,
  decision: "approved" | "rejected",
  adminNote?: string,
): Promise<void> {
  const path = `ccp_requests/${requestId}`;
  const reqRef = doc(db, "ccp_requests", requestId);

  try {
    await runTransaction(db, async (tx) => {
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) throw new Error("CCP request not found.");
      const reqData = reqSnap.data();
      if (reqData.status !== "pending") {
        throw new Error("This CCP request has already been reviewed.");
      }

      const targetUserId = String(reqData.userId);
      const creditsToAdd = Number(reqData.credits ?? 0);
      const amountDzd = Number(reqData.amountDzd ?? 0);
      const reference = String(reqData.reference ?? requestId);
      const walletRef = doc(db, "wallets", targetUserId);
      const walletSnap = decision === "approved" ? await tx.get(walletRef) : null;

      tx.update(reqRef, {
        status: decision,
        adminNote: clampString(adminNote, 500),
        reviewedBy: adminUserId,
        reviewedAt: serverTimestamp(),
      });

      if (decision === "approved" && creditsToAdd > 0) {
        let newBalance = creditsToAdd;
        if (walletSnap && walletSnap.exists()) {
          const wd = walletSnap.data();
          const oldBalance = Number(wd.balance ?? 0);
          const oldCredited = Number(wd.totalCredited ?? 0);
          newBalance = oldBalance + creditsToAdd;
          tx.update(walletRef, {
            balance: newBalance,
            totalCredited: oldCredited + creditsToAdd,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(walletRef, {
            userId: targetUserId,
            balance: creditsToAdd,
            totalCredited: creditsToAdd,
            totalSpent: 0,
            currency: "CREDITS",
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const txRef = doc(collection(db, "wallet_transactions"));
        tx.set(txRef, {
          userId: targetUserId,
          type: "ccp_topup",
          creditsDelta: creditsToAdd,
          amountDzd,
          balanceAfter: newBalance,
          description: clampString(`CCP top-up approved (${reference})`, 300) ?? "CCP top-up approved",
          referenceId: requestId,
          createdAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("already been reviewed")) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/* ───────────────────────────── Phase 4: Comparative Epigraphy Sessions ───────────────────────────── */

export type ComparisonSpecimenSource = "library" | "lab" | "upload" | "edcs";

export interface ComparisonSpecimenItem {
  slotId: string;
  sourceType: ComparisonSpecimenSource;
  scanId?: string | null;
  edcsId?: string | null;
  title: string;
  site?: string | null;
  region?: string | null;
  province?: string | null;
  period?: string | null;
  civilization?: string | null;
  scriptType?: string | null;
  languageDetected?: string | null;
  dateAdded?: string | null;
  verificationStatus: "verified" | "partial" | "unverified" | "user_provided";
  imageUrl?: string | null;
  enhancedImageUrl?: string | null;
  ocrOriginalText?: string | null;
  manualTranscription?: string | null;
  edcsPublishedText?: string | null;
  ocrTokens?: OcrTokenEntry[];
  ocrLines?: LineAnnotationEntry[];
  historicalEntities?: HistoricalEntityEntry[];
  lexiconEntries?: LexiconTermAnalysis[];
  epigraphicAbbreviations?: Array<{ abbr: string; expansion: string; confidence?: number }>;
  notes?: string | null;
}

export interface ComparisonPanelViewport {
  zoom: number;
  panX: number;
  panY: number;
  rotation: number; // 0 | 90 | 180 | 270
  brightness: number; // 50..180 percentage CSS / canvas
  contrast: number;   // 50..200 percentage CSS / canvas
  useEnhanced: boolean;
  visible: boolean;
}

export interface ComparisonVisualSettings {
  viewMode: "side_by_side" | "split" | "overlay";
  syncZoomPan: boolean;
  overlayOpacity: number; // 0..100
  splitPosition: number;  // 10..90
  panels: Record<string, ComparisonPanelViewport>;
}

export interface ComparisonLetterAnnotation {
  id: string;
  slotId: string;
  letter: string;
  box: NormalizedBox;
  directionality?: "ltr" | "rtl" | "boustrophedon" | "unknown";
  carvingStyle?: string;
  interLetterSpacing?: string;
  allographicNote?: string;
  damageNote?: string;
  createdAt: string;
}

export interface SimilarityDimensionSnapshot {
  key: string;
  score: number | null;
  formulaDesc: string;
  inputsUsed: Record<string, string | number>;
  limitations: string;
  insufficientDataReason?: string | null;
}

export interface ComparisonSessionRecord {
  id: string;
  userId: string;
  clientRequestId?: string | null;
  title: string;
  description: string | null;
  language: "ar" | "fr" | "en";
  items: ComparisonSpecimenItem[];
  visualSettings: ComparisonVisualSettings | null;
  letterAnnotations: ComparisonLetterAnnotation[];
  similarityMetrics: Record<string, SimilarityDimensionSnapshot> | null;
  confirmedNotes: string | null;
  hypotheses: string | null;
  edcsLinks: EdcsReferenceRecord[];
  createdAt: string;
  updatedAt: string;
}

export async function compressSessionThumbnail(dataUrl: string | null | undefined): Promise<string | null> {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  if (!dataUrl.startsWith("data:image/")) {
    return dataUrl.slice(0, 85000);
  }
  if (dataUrl.length <= 65000) return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxSide = 440;
        let w = img.width;
        let h = img.height;
        if (Math.max(w, h) > maxSide) {
          const r = maxSide / Math.max(w, h);
          w = Math.max(1, Math.round(w * r));
          h = Math.max(1, Math.round(h * r));
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const out = canvas.toDataURL("image/jpeg", 0.56);
        resolve(out.length <= 85000 ? out : canvas.toDataURL("image/jpeg", 0.4).slice(0, 85000));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function sanitizeSpecimenForFirestore(
  item: ComparisonSpecimenItem,
  compressedOriginal: string | null,
  compressedEnhanced: string | null,
): ComparisonSpecimenItem {
  return {
    slotId: clampString(item.slotId, 64) ?? "slot",
    sourceType: item.sourceType,
    scanId: clampString(item.scanId, 128),
    edcsId: clampString(item.edcsId, 64),
    title: clampString(item.title, 200) ?? "Untitled Specimen",
    site: clampString(item.site, 160),
    region: clampString(item.region, 160),
    province: clampString(item.province, 160),
    period: clampString(item.period, 160),
    civilization: clampString(item.civilization, 160),
    scriptType: clampString(item.scriptType, 100),
    languageDetected: clampString(item.languageDetected, 100),
    dateAdded: clampString(item.dateAdded, 64),
    verificationStatus: item.verificationStatus,
    imageUrl: compressedOriginal,
    enhancedImageUrl: compressedEnhanced,
    ocrOriginalText: clampString(item.ocrOriginalText, 4000),
    manualTranscription: clampString(item.manualTranscription, 4000),
    edcsPublishedText: clampString(item.edcsPublishedText, 4000),
    ocrTokens: Array.isArray(item.ocrTokens) ? item.ocrTokens.slice(0, 120) : [],
    ocrLines: Array.isArray(item.ocrLines) ? item.ocrLines.slice(0, 30) : [],
    historicalEntities: Array.isArray(item.historicalEntities) ? item.historicalEntities.slice(0, 25) : [],
    lexiconEntries: Array.isArray(item.lexiconEntries) ? item.lexiconEntries.slice(0, 25) : [],
    epigraphicAbbreviations: Array.isArray(item.epigraphicAbbreviations)
      ? item.epigraphicAbbreviations.slice(0, 25)
      : [],
    notes: clampString(item.notes, 2000),
  };
}

function mapComparisonSessionDoc(id: string, data: Record<string, unknown>, fallbackUid: string): ComparisonSessionRecord {
  return {
    id,
    userId: String(data.userId ?? fallbackUid),
    clientRequestId: typeof data.clientRequestId === "string" ? data.clientRequestId : null,
    title: String(data.title ?? "Untitled Comparison"),
    description: typeof data.description === "string" ? data.description : null,
    language: data.language === "ar" || data.language === "fr" || data.language === "en" ? data.language : "en",
    items: Array.isArray(data.items) ? (data.items as ComparisonSpecimenItem[]) : [],
    visualSettings:
      data.visualSettings && typeof data.visualSettings === "object"
        ? (data.visualSettings as ComparisonVisualSettings)
        : null,
    letterAnnotations: Array.isArray(data.letterAnnotations)
      ? (data.letterAnnotations as ComparisonLetterAnnotation[])
      : [],
    similarityMetrics:
      data.similarityMetrics && typeof data.similarityMetrics === "object"
        ? (data.similarityMetrics as Record<string, SimilarityDimensionSnapshot>)
        : null,
    confirmedNotes: typeof data.confirmedNotes === "string" ? data.confirmedNotes : null,
    hypotheses: typeof data.hypotheses === "string" ? data.hypotheses : null,
    edcsLinks: Array.isArray(data.edcsLinks) ? (data.edcsLinks as EdcsReferenceRecord[]) : [],
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt ?? data.createdAt),
  };
}

export async function listComparisonSessions(userId: string): Promise<ComparisonSessionRecord[]> {
  const path = "comparison_sessions";
  try {
    const q = query(collection(db, "comparison_sessions"), where("userId", "==", userId));
    const snap = await getDocs(q);
    const sessions = snap.docs.map((d) => mapComparisonSessionDoc(d.id, d.data() as Record<string, unknown>, userId));
    sessions.sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1));
    return sessions;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveComparisonSession(
  userId: string,
  input: {
    sessionId?: string | null;
    clientRequestId?: string | null;
    title: string;
    description?: string | null;
    language: "ar" | "fr" | "en";
    items: ComparisonSpecimenItem[];
    visualSettings?: ComparisonVisualSettings | null;
    letterAnnotations?: ComparisonLetterAnnotation[];
    similarityMetrics?: Record<string, SimilarityDimensionSnapshot> | null;
    confirmedNotes?: string | null;
    hypotheses?: string | null;
    edcsLinks?: EdcsReferenceRecord[];
  },
): Promise<string> {
  if (!Array.isArray(input.items) || input.items.length < 2) {
    throw new Error("At least 2 inscriptions are required to save a comparison session.");
  }

  const boundedItems = input.items.slice(0, 8);
  const sanitizedItems = await Promise.all(
    boundedItems.map(async (item) => {
      const [img, enh] = await Promise.all([
        compressSessionThumbnail(item.imageUrl),
        compressSessionThumbnail(item.enhancedImageUrl),
      ]);
      return sanitizeSpecimenForFirestore(item, img, enh);
    }),
  );

  // If updating an existing session owned by user, update in place cleanly
  if (input.sessionId) {
    const path = `comparison_sessions/${input.sessionId}`;
    const ref = doc(db, "comparison_sessions", input.sessionId);
    try {
      await updateDoc(ref, {
        title: clampString(input.title, 200) ?? "Comparative Session",
        description: clampString(input.description, 2000),
        language: input.language,
        items: sanitizedItems,
        visualSettings: input.visualSettings ?? null,
        letterAnnotations: Array.isArray(input.letterAnnotations) ? input.letterAnnotations.slice(0, 40) : [],
        similarityMetrics: input.similarityMetrics ?? null,
        confirmedNotes: clampString(input.confirmedNotes, 8000),
        hypotheses: clampString(input.hypotheses, 8000),
        edcsLinks: Array.isArray(input.edcsLinks) ? input.edcsLinks.slice(0, 12) : [],
        updatedAt: serverTimestamp(),
      });
      return input.sessionId;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  // Idempotency guard: avoid duplicate creates when double-submitted with same clientRequestId
  const reqId = clampString(input.clientRequestId, 128);
  if (reqId) {
    try {
      const existingQ = query(
        collection(db, "comparison_sessions"),
        where("userId", "==", userId),
        where("clientRequestId", "==", reqId),
      );
      const existingSnap = await getDocs(existingQ);
      if (!existingSnap.empty) {
        const targetId = existingSnap.docs[0].id;
        await updateDoc(existingSnap.docs[0].ref, {
          title: clampString(input.title, 200) ?? "Comparative Session",
          description: clampString(input.description, 2000),
          language: input.language,
          items: sanitizedItems,
          visualSettings: input.visualSettings ?? null,
          letterAnnotations: Array.isArray(input.letterAnnotations) ? input.letterAnnotations.slice(0, 40) : [],
          similarityMetrics: input.similarityMetrics ?? null,
          confirmedNotes: clampString(input.confirmedNotes, 8000),
          hypotheses: clampString(input.hypotheses, 8000),
          edcsLinks: Array.isArray(input.edcsLinks) ? input.edcsLinks.slice(0, 12) : [],
          updatedAt: serverTimestamp(),
        });
        return targetId;
      }
    } catch (err) {
      console.warn("Idempotency lookup skipped:", err);
    }
  }

  const newRef = doc(collection(db, "comparison_sessions"));
  const path = `comparison_sessions/${newRef.id}`;
  try {
    await setDoc(newRef, {
      userId,
      clientRequestId: reqId,
      title: clampString(input.title, 200) ?? "Comparative Session",
      description: clampString(input.description, 2000),
      language: input.language,
      items: sanitizedItems,
      visualSettings: input.visualSettings ?? null,
      letterAnnotations: Array.isArray(input.letterAnnotations) ? input.letterAnnotations.slice(0, 40) : [],
      similarityMetrics: input.similarityMetrics ?? null,
      confirmedNotes: clampString(input.confirmedNotes, 8000),
      hypotheses: clampString(input.hypotheses, 8000),
      edcsLinks: Array.isArray(input.edcsLinks) ? input.edcsLinks.slice(0, 12) : [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateComparisonSessionNotes(
  sessionId: string,
  updates: {
    title?: string;
    description?: string | null;
    confirmedNotes?: string | null;
    hypotheses?: string | null;
  },
): Promise<void> {
  const path = `comparison_sessions/${sessionId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof updates.title === "string") payload.title = clampString(updates.title, 200) ?? "Comparative Session";
    if ("description" in updates) payload.description = clampString(updates.description, 2000);
    if ("confirmedNotes" in updates) payload.confirmedNotes = clampString(updates.confirmedNotes, 8000);
    if ("hypotheses" in updates) payload.hypotheses = clampString(updates.hypotheses, 8000);
    await updateDoc(doc(db, "comparison_sessions", sessionId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteComparisonSession(sessionId: string): Promise<void> {
  const path = `comparison_sessions/${sessionId}`;
  try {
    await deleteDoc(doc(db, "comparison_sessions", sessionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* ───────────────────────────── Phase 6: Field Documentation, Atlas & Digital Passport ───────────────────────────── */

export type FieldReviewStatus =
  | "draft"
  | "submitted"
  | "under_review"
  | "needs_more_info"
  | "accepted"
  | "rejected";

export type FieldVerificationLabel =
  | "pending_verification"
  | "accepted_field_discovery"
  | "verified";

export type FieldVisibility = "private" | "public";

export type FieldCoordinateStatus =
  | "gps_estimated"
  | "human_reviewed"
  | "site_approximate";

export interface FieldRecord {
  id: string;
  userId: string;
  clientRequestId: string | null;
  revision: number;
  digitalPassportId: string | null;
  title: string;
  description: string | null;
  siteName: string | null;
  siteSlug: string | null;
  region: string | null;
  discoverySource: string | null;
  civilization: string | null;
  periodEstimate: string | null;
  scriptType: string | null;
  language: string | null;
  material: string | null;
  surfaceState: string | null;
  inscriptionOrientation: string | null;
  researcherNotes: string | null;
  latitude: number;
  longitude: number;
  gpsAccuracyMeters: number | null;
  capturedAt: string | null;
  coordinateStatus: FieldCoordinateStatus;
  primaryPhotoThumb: string | null;
  perceptualHash: string | null;
  photoCount: number;
  extractedTextHint: string | null;
  legacyIdHint: string | null;
  reviewStatus: FieldReviewStatus;
  visibility: FieldVisibility;
  verificationLabel: FieldVerificationLabel;
  reviewReason: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  linkedExistingId: string | null;
  linkedScanId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FieldRecordMediaItem {
  id: string;
  userId: string;
  publicAccess: boolean;
  role: "overview" | "closeup" | "raking_light" | "scale" | "video_poster";
  mimeType: string;
  width: number | null;
  height: number | null;
  perceptualHash: string | null;
  thumbnailUrl: string | null;
  caption: string | null;
  capturedAt: string | null;
  createdAt: string;
}

export interface FieldRecordNoteItem {
  id: string;
  userId: string;
  category:
    | "physical"
    | "preservation"
    | "fractures"
    | "visible_letters"
    | "illegible_zones"
    | "lighting"
    | "capture_difficulty"
    | "general";
  content: string;
  authorName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FieldReviewHistoryEntry {
  id: string;
  recordId: string;
  recordOwnerId: string;
  actorId: string;
  actorEmail: string | null;
  fromStatus: string;
  toStatus: string;
  reason: string | null;
  linkedExistingId: string | null;
  createdAt: string;
}

export interface SiteResearchNote {
  id: string;
  userId: string;
  siteSlug: string;
  authorName: string | null;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface DigitalPassportData {
  passportId: string;
  sourceKind: "field_record" | "lab_scan";
  sourceId: string;
  title: string;
  siteName: string | null;
  siteSlug: string | null;
  region: string | null;
  civilization: string | null;
  scriptType: string | null;
  language: string | null;
  periodEstimate: string | null;
  latitude: number | null;
  longitude: number | null;
  gpsAccuracyMeters: number | null;
  coordinateStatus: FieldCoordinateStatus;
  reviewStatus: FieldReviewStatus | "lab_archived";
  verificationLabel: FieldVerificationLabel | "lab_unreviewed";
  isPublicShareAllowed: boolean;
  perceptualHash: string | null;
  transcriptionExcerpt: string | null;
  translationExcerpt: string | null;
  imageUrl: string | null;
  discoverySource: string | null;
  linkedScanId: string | null;
  linkedExistingId: string | null;
  capturedOrCreatedAt: string;
  updatedAt: string;
}

function mapFieldRecordDoc(id: string, data: Record<string, unknown>, fallbackUid = ""): FieldRecord {
  return {
    id,
    userId: String(data.userId ?? fallbackUid),
    clientRequestId: typeof data.clientRequestId === "string" ? data.clientRequestId : null,
    revision: typeof data.revision === "number" ? data.revision : 1,
    digitalPassportId: typeof data.digitalPassportId === "string" ? data.digitalPassportId : null,
    title: String(data.title ?? "Untitled Field Record"),
    description: typeof data.description === "string" ? data.description : null,
    siteName: typeof data.siteName === "string" ? data.siteName : null,
    siteSlug: typeof data.siteSlug === "string" ? data.siteSlug : null,
    region: typeof data.region === "string" ? data.region : null,
    discoverySource: typeof data.discoverySource === "string" ? data.discoverySource : null,
    civilization: typeof data.civilization === "string" ? data.civilization : null,
    periodEstimate: typeof data.periodEstimate === "string" ? data.periodEstimate : null,
    scriptType: typeof data.scriptType === "string" ? data.scriptType : null,
    language: typeof data.language === "string" ? data.language : null,
    material: typeof data.material === "string" ? data.material : null,
    surfaceState: typeof data.surfaceState === "string" ? data.surfaceState : null,
    inscriptionOrientation: typeof data.inscriptionOrientation === "string" ? data.inscriptionOrientation : null,
    researcherNotes: typeof data.researcherNotes === "string" ? data.researcherNotes : null,
    latitude: Number(data.latitude ?? 0),
    longitude: Number(data.longitude ?? 0),
    gpsAccuracyMeters: typeof data.gpsAccuracyMeters === "number" ? data.gpsAccuracyMeters : null,
    capturedAt: typeof data.capturedAt === "string" ? data.capturedAt : null,
    coordinateStatus: (data.coordinateStatus as FieldCoordinateStatus) ?? "gps_estimated",
    primaryPhotoThumb: typeof data.primaryPhotoThumb === "string" ? data.primaryPhotoThumb : null,
    perceptualHash: typeof data.perceptualHash === "string" ? data.perceptualHash : null,
    photoCount: typeof data.photoCount === "number" ? data.photoCount : 0,
    extractedTextHint: typeof data.extractedTextHint === "string" ? data.extractedTextHint : null,
    legacyIdHint: typeof data.legacyIdHint === "string" ? data.legacyIdHint : null,
    reviewStatus: (data.reviewStatus as FieldReviewStatus) ?? "draft",
    visibility: (data.visibility as FieldVisibility) ?? "private",
    verificationLabel: (data.verificationLabel as FieldVerificationLabel) ?? "pending_verification",
    reviewReason: typeof data.reviewReason === "string" ? data.reviewReason : null,
    reviewedBy: typeof data.reviewedBy === "string" ? data.reviewedBy : null,
    reviewedAt: data.reviewedAt ? timestampToIso(data.reviewedAt) : null,
    linkedExistingId: typeof data.linkedExistingId === "string" ? data.linkedExistingId : null,
    linkedScanId: typeof data.linkedScanId === "string" ? data.linkedScanId : null,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt ?? data.createdAt),
  };
}

export function buildDigitalPassportFromFieldRecord(rec: FieldRecord): DigitalPassportData {
  const isAcceptedPublic = rec.reviewStatus === "accepted" && rec.visibility === "public";
  return {
    passportId: rec.digitalPassportId || `EP-DZ-FLD-${rec.id.slice(0, 8).toUpperCase()}`,
    sourceKind: "field_record",
    sourceId: rec.id,
    title: rec.title,
    siteName: rec.siteName,
    siteSlug: rec.siteSlug,
    region: rec.region,
    civilization: rec.civilization,
    scriptType: rec.scriptType,
    language: rec.language,
    periodEstimate: rec.periodEstimate,
    latitude: rec.latitude,
    longitude: rec.longitude,
    gpsAccuracyMeters: rec.gpsAccuracyMeters,
    coordinateStatus: rec.coordinateStatus,
    reviewStatus: rec.reviewStatus,
    verificationLabel: rec.verificationLabel,
    isPublicShareAllowed: isAcceptedPublic,
    perceptualHash: rec.perceptualHash,
    transcriptionExcerpt: rec.extractedTextHint,
    translationExcerpt: rec.description,
    imageUrl: rec.primaryPhotoThumb,
    discoverySource: rec.discoverySource,
    linkedScanId: rec.linkedScanId,
    linkedExistingId: rec.linkedExistingId,
    capturedOrCreatedAt: rec.capturedAt || rec.createdAt,
    updatedAt: rec.updatedAt,
  };
}

export function buildDigitalPassportFromScan(
  scan: ScanRecord,
  coords?: [number, number] | null,
): DigitalPassportData {
  return {
    passportId:
      scan.fragment_id ||
      scan.analysis?.fragmentId ||
      `EP-DZ-LAB-${scan.id.slice(0, 8).toUpperCase()}`,
    sourceKind: "lab_scan",
    sourceId: scan.id,
    title: scan.title || scan.fragment_id || "Epigraphic Scan",
    siteName: scan.site || scan.analysis?.site || null,
    siteSlug: null,
    region: scan.region || scan.analysis?.provinceOrRegion || scan.analysis?.region || null,
    civilization: null,
    scriptType: scan.script_type || scan.analysis?.writingSystem || scan.analysis?.scriptType || null,
    language: scan.analysis?.languageDetected || null,
    periodEstimate: scan.analysis?.estimatedPeriod || scan.analysis?.datingAnalysis?.dateRangeText || null,
    latitude: coords ? coords[0] : null,
    longitude: coords ? coords[1] : null,
    gpsAccuracyMeters: null,
    coordinateStatus: "site_approximate",
    reviewStatus: "lab_archived",
    verificationLabel: "lab_unreviewed",
    isPublicShareAllowed: false,
    perceptualHash: scan.analysis?.originalHash || null,
    transcriptionExcerpt: scan.manual_transcription || scan.analysis?.ocrOriginalText || null,
    translationExcerpt: scan.analysis?.translation?.ar || scan.analysis?.translation?.en || null,
    imageUrl: scan.enhanced_image_url || scan.image_url,
    discoverySource: "Epigraphic Laboratory Analysis",
    linkedScanId: scan.id,
    linkedExistingId: null,
    capturedOrCreatedAt: scan.created_at,
    updatedAt: scan.updated_at,
  };
}

export async function listUserFieldRecords(userId: string): Promise<FieldRecord[]> {
  const path = "field_records";
  try {
    const q = query(collection(db, "field_records"), where("userId", "==", userId));
    const snap = await withOfflineRetry(() => getDocs(q));
    const rows = snap.docs.map((d) => mapFieldRecordDoc(d.id, d.data() as Record<string, unknown>, userId));
    rows.sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1));
    return rows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listPublicFieldRecords(): Promise<FieldRecord[]> {
  const path = "field_records";
  try {
    const q = query(
      collection(db, "field_records"),
      where("visibility", "==", "public"),
      where("reviewStatus", "==", "accepted"),
    );
    const snap = await withOfflineRetry(() => getDocs(q));
    const rows = snap.docs.map((d) => mapFieldRecordDoc(d.id, d.data() as Record<string, unknown>));
    rows.sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1));
    return rows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listReviewQueueFieldRecordsAdmin(): Promise<FieldRecord[]> {
  const path = "field_records";
  try {
    const snap = await withOfflineRetry(() => getDocs(collection(db, "field_records")));
    const rows = snap.docs.map((d) => mapFieldRecordDoc(d.id, d.data() as Record<string, unknown>));
    rows.sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1));
    return rows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getFieldRecordById(recordId: string): Promise<FieldRecord | null> {
  const path = `field_records/${recordId}`;
  try {
    const snap = await withOfflineRetry(() => getDoc(doc(db, "field_records", recordId)));
    if (!snap.exists()) return null;
    return mapFieldRecordDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

async function compressFieldThumbnail(dataUrl: string | null | undefined): Promise<string | null> {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  if (!dataUrl.startsWith("data:image/")) {
    return dataUrl.slice(0, 270000);
  }
  if (dataUrl.length <= 160000) return dataUrl;
  const compressed = await compressImageThumbnail(dataUrl);
  return compressed ? compressed.slice(0, 270000) : null;
}

export interface SaveFieldRecordInput {
  remoteRecordId?: string | null;
  expectedRemoteRevision?: number | null;
  clientRequestId: string;
  revision: number;
  title: string;
  description?: string | null;
  siteName?: string | null;
  siteSlug?: string | null;
  region?: string | null;
  discoverySource?: string | null;
  civilization?: string | null;
  periodEstimate?: string | null;
  scriptType?: string | null;
  language?: string | null;
  material?: string | null;
  surfaceState?: string | null;
  inscriptionOrientation?: string | null;
  researcherNotes?: string | null;
  latitude: number;
  longitude: number;
  gpsAccuracyMeters?: number | null;
  capturedAt?: string | null;
  coordinateStatus: FieldCoordinateStatus;
  primaryPhotoDataUrl?: string | null;
  perceptualHash?: string | null;
  extractedTextHint?: string | null;
  legacyIdHint?: string | null;
  reviewStatus: "draft" | "submitted";
  mediaItems?: Array<{
    mediaId: string;
    role: "overview" | "closeup" | "raking_light" | "scale" | "video_poster";
    mimeType: string;
    width?: number | null;
    height?: number | null;
    perceptualHash?: string | null;
    dataUrl: string;
    caption?: string | null;
    capturedAt?: string | null;
  }>;
  structuredNotes?: Array<{
    noteId: string;
    category: FieldRecordNoteItem["category"];
    content: string;
  }>;
  authorName?: string | null;
  authorEmail?: string | null;
}

export async function saveFieldRecordToFirestore(
  userId: string,
  input: SaveFieldRecordInput,
): Promise<{
  status: "synced" | "conflict";
  recordId: string;
  revision: number;
  conflictRemoteUpdatedAt?: string;
}> {
  const safeLat = Number.isFinite(input.latitude) ? Math.max(-90, Math.min(90, input.latitude)) : 0;
  const safeLng = Number.isFinite(input.longitude) ? Math.max(-180, Math.min(180, input.longitude)) : 0;
  const safeAcc =
    typeof input.gpsAccuracyMeters === "number" && Number.isFinite(input.gpsAccuracyMeters)
      ? Math.max(0, Math.min(50000, Math.round(input.gpsAccuracyMeters)))
      : null;

  const primaryThumb = await compressFieldThumbnail(
    input.primaryPhotoDataUrl ?? input.mediaItems?.[0]?.dataUrl ?? null,
  );
  const mediaList = Array.isArray(input.mediaItems) ? input.mediaItems.slice(0, 12) : [];
  const nextRevision = Math.max(1, Math.round(input.revision));

  let targetId = clampString(input.remoteRecordId, 128);
  const reqId = clampString(input.clientRequestId, 128) ?? `req-${Date.now()}`;

  // Idempotent lookup by clientRequestId to prevent duplicate creates after reconnect
  if (!targetId) {
    try {
      const existingQ = query(
        collection(db, "field_records"),
        where("userId", "==", userId),
        where("clientRequestId", "==", reqId),
      );
      const existingSnap = await getDocs(existingQ);
      if (!existingSnap.empty) {
        targetId = existingSnap.docs[0].id;
      }
    } catch {
      // ignore if offline or index not ready
    }
  }

  let isNew = !targetId;
  const targetRef = targetId ? doc(db, "field_records", targetId) : doc(collection(db, "field_records"));
  if (!targetId) targetId = targetRef.id;

  const path = `field_records/${targetId}`;
  try {
    if (!isNew) {
      const existingSnap = await getDoc(targetRef);
      if (!existingSnap.exists()) {
        isNew = true;
      } else {
        const existingData = existingSnap.data();
        const remoteRev = Number(existingData.revision ?? 1);
        if (
          typeof input.expectedRemoteRevision === "number" &&
          remoteRev > input.expectedRemoteRevision
        ) {
          return {
            status: "conflict",
            recordId: targetId,
            revision: remoteRev,
            conflictRemoteUpdatedAt: timestampToIso(existingData.updatedAt),
          };
        }

        const currentStatus = String(existingData.reviewStatus ?? "draft");
        if (!["draft", "needs_more_info", "submitted"].includes(currentStatus)) {
          return {
            status: "conflict",
            recordId: targetId,
            revision: remoteRev,
            conflictRemoteUpdatedAt: timestampToIso(existingData.updatedAt),
          };
        }

        await updateDoc(targetRef, {
          revision: Math.max(nextRevision, remoteRev + 1),
          title: clampString(input.title, 200) ?? "Field Discovery",
          description: clampString(input.description, 4000),
          siteName: clampString(input.siteName, 200),
          siteSlug: clampString(input.siteSlug, 100),
          region: clampString(input.region, 200),
          discoverySource: clampString(input.discoverySource, 120) ?? "field_survey",
          civilization: clampString(input.civilization, 100),
          periodEstimate: clampString(input.periodEstimate, 160),
          scriptType: clampString(input.scriptType, 100),
          language: clampString(input.language, 100),
          material: clampString(input.material, 120),
          surfaceState: clampString(input.surfaceState, 200),
          inscriptionOrientation: clampString(input.inscriptionOrientation, 120),
          researcherNotes: clampString(input.researcherNotes, 8000),
          latitude: safeLat,
          longitude: safeLng,
          gpsAccuracyMeters: safeAcc,
          capturedAt: clampString(input.capturedAt, 64) ?? new Date().toISOString(),
          coordinateStatus: input.coordinateStatus,
          primaryPhotoThumb: primaryThumb,
          perceptualHash: clampString(input.perceptualHash, 64),
          photoCount: mediaList.length,
          extractedTextHint: clampString(input.extractedTextHint, 4000),
          legacyIdHint: clampString(input.legacyIdHint, 120),
          reviewStatus: input.reviewStatus,
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (isNew) {
      await setDoc(targetRef, {
        userId,
        clientRequestId: reqId,
        revision: nextRevision,
        digitalPassportId: null,
        title: clampString(input.title, 200) ?? "Field Discovery",
        description: clampString(input.description, 4000),
        siteName: clampString(input.siteName, 200),
        siteSlug: clampString(input.siteSlug, 100),
        region: clampString(input.region, 200),
        discoverySource: clampString(input.discoverySource, 120) ?? "field_survey",
        civilization: clampString(input.civilization, 100),
        periodEstimate: clampString(input.periodEstimate, 160),
        scriptType: clampString(input.scriptType, 100),
        language: clampString(input.language, 100),
        material: clampString(input.material, 120),
        surfaceState: clampString(input.surfaceState, 200),
        inscriptionOrientation: clampString(input.inscriptionOrientation, 120),
        researcherNotes: clampString(input.researcherNotes, 8000),
        latitude: safeLat,
        longitude: safeLng,
        gpsAccuracyMeters: safeAcc,
        capturedAt: clampString(input.capturedAt, 64) ?? new Date().toISOString(),
        coordinateStatus: input.coordinateStatus,
        primaryPhotoThumb: primaryThumb,
        perceptualHash: clampString(input.perceptualHash, 64),
        photoCount: mediaList.length,
        extractedTextHint: clampString(input.extractedTextHint, 4000),
        legacyIdHint: clampString(input.legacyIdHint, 120),
        reviewStatus: input.reviewStatus,
        visibility: "private",
        verificationLabel: "pending_verification",
        reviewReason: null,
        reviewedBy: null,
        reviewedAt: null,
        linkedExistingId: null,
        linkedScanId: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Write compressed thumbnails for captured photos safely inside media subcollection
    for (const m of mediaList) {
      const safeMediaId = m.mediaId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120) || `m_${Date.now()}`;
      const mRef = doc(db, "field_records", targetId, "media", safeMediaId);
      const existingM = await getDoc(mRef).catch(() => null);
      if (!existingM || !existingM.exists()) {
        const thumb = await compressFieldThumbnail(m.dataUrl);
        await setDoc(mRef, {
          userId,
          publicAccess: false,
          role: m.role,
          mimeType: clampString(m.mimeType, 80) ?? "image/jpeg",
          width: typeof m.width === "number" && m.width > 0 ? Math.round(m.width) : null,
          height: typeof m.height === "number" && m.height > 0 ? Math.round(m.height) : null,
          perceptualHash: clampString(m.perceptualHash, 64),
          thumbnailUrl: thumb,
          caption: clampString(m.caption, 300),
          capturedAt: clampString(m.capturedAt, 64),
          createdAt: serverTimestamp(),
        });
      }
    }

    // Write structured field notes subcollection
    if (Array.isArray(input.structuredNotes)) {
      for (const n of input.structuredNotes.slice(0, 25)) {
        const safeNoteId = n.noteId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120) || `n_${Date.now()}`;
        const nRef = doc(db, "field_records", targetId, "notes", safeNoteId);
        const existingN = await getDoc(nRef).catch(() => null);
        if (!existingN || !existingN.exists()) {
          await setDoc(nRef, {
            userId,
            category: n.category,
            content: clampString(n.content, 4000) ?? "-",
            authorName: clampString(input.authorName, 120),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    if (input.reviewStatus === "submitted") {
      const histRef = doc(collection(db, "field_review_history"));
      await setDoc(histRef, {
        recordId: targetId,
        recordOwnerId: userId,
        actorId: userId,
        actorEmail: clampString(input.authorEmail, 254),
        fromStatus: isNew ? "draft" : "draft_or_revision",
        toStatus: "submitted",
        reason: "Submitted by field researcher for epigraphic verification",
        linkedExistingId: null,
        createdAt: serverTimestamp(),
      });
    }

    return {
      status: "synced",
      recordId: targetId,
      revision: nextRevision,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listFieldRecordMedia(recordId: string): Promise<FieldRecordMediaItem[]> {
  const path = `field_records/${recordId}/media`;
  try {
    const snap = await getDocs(collection(db, "field_records", recordId, "media"));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId ?? ""),
        publicAccess: Boolean(data.publicAccess),
        role: (data.role as FieldRecordMediaItem["role"]) ?? "overview",
        mimeType: String(data.mimeType ?? "image/jpeg"),
        width: typeof data.width === "number" ? data.width : null,
        height: typeof data.height === "number" ? data.height : null,
        perceptualHash: typeof data.perceptualHash === "string" ? data.perceptualHash : null,
        thumbnailUrl: typeof data.thumbnailUrl === "string" ? data.thumbnailUrl : null,
        caption: typeof data.caption === "string" ? data.caption : null,
        capturedAt: typeof data.capturedAt === "string" ? data.capturedAt : null,
        createdAt: timestampToIso(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listFieldRecordNotes(recordId: string): Promise<FieldRecordNoteItem[]> {
  const path = `field_records/${recordId}/notes`;
  try {
    const snap = await getDocs(collection(db, "field_records", recordId, "notes"));
    const items = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId ?? ""),
        category: (data.category as FieldRecordNoteItem["category"]) ?? "general",
        content: String(data.content ?? ""),
        authorName: typeof data.authorName === "string" ? data.authorName : null,
        createdAt: timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt ?? data.createdAt),
      };
    });
    items.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addFieldRecordNote(
  userId: string,
  recordId: string,
  category: FieldRecordNoteItem["category"],
  content: string,
  authorName?: string | null,
): Promise<string> {
  const newRef = doc(collection(db, "field_records", recordId, "notes"));
  const path = `field_records/${recordId}/notes/${newRef.id}`;
  try {
    await setDoc(newRef, {
      userId,
      category,
      content: clampString(content, 4000) ?? "-",
      authorName: clampString(authorName, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function transitionFieldRecordReviewAdmin(
  adminUserId: string,
  adminEmail: string | null | undefined,
  recordId: string,
  decision: {
    toStatus: "under_review" | "needs_more_info" | "accepted" | "rejected";
    publishPublicly?: boolean;
    verificationLabel?: FieldVerificationLabel;
    coordinateStatus?: FieldCoordinateStatus;
    reason?: string | null;
    linkedExistingId?: string | null;
  },
): Promise<void> {
  const path = `field_records/${recordId}`;
  const recRef = doc(db, "field_records", recordId);
  try {
    const snap = await getDoc(recRef);
    if (!snap.exists()) throw new Error("Field record not found.");
    const existing = snap.data();
    const fromStatus = String(existing.reviewStatus ?? "submitted");
    const ownerId = String(existing.userId ?? "");
    const isAccept = decision.toStatus === "accepted";

    const nextVisibility: FieldVisibility =
      isAccept && decision.publishPublicly !== false ? "public" : "private";
    const nextVerification: FieldVerificationLabel = isAccept
      ? decision.verificationLabel === "verified"
        ? "verified"
        : "accepted_field_discovery"
      : "pending_verification";

    const passportId = isAccept
      ? (typeof existing.digitalPassportId === "string" && existing.digitalPassportId
          ? existing.digitalPassportId
          : `EP-DZ-FLD-${recordId.slice(0, 8).toUpperCase()}`)
      : null;

    await updateDoc(recRef, {
      reviewStatus: decision.toStatus,
      visibility: nextVisibility,
      verificationLabel: nextVerification,
      coordinateStatus: decision.coordinateStatus ?? (existing.coordinateStatus as FieldCoordinateStatus) ?? "gps_estimated",
      reviewReason: clampString(decision.reason, 1000),
      reviewedBy: adminUserId,
      reviewedAt: serverTimestamp(),
      linkedExistingId: clampString(decision.linkedExistingId, 128) ?? existing.linkedExistingId ?? null,
      digitalPassportId: passportId ?? existing.digitalPassportId ?? null,
      revision: Number(existing.revision ?? 1) + 1,
      updatedAt: serverTimestamp(),
    });

    if (isAccept && nextVisibility === "public") {
      const mediaSnap = await getDocs(collection(db, "field_records", recordId, "media")).catch(() => null);
      if (mediaSnap && !mediaSnap.empty) {
        const batch = writeBatch(db);
        for (const md of mediaSnap.docs) {
          batch.update(md.ref, { publicAccess: true });
        }
        await batch.commit();
      }
    }

    const histRef = doc(collection(db, "field_review_history"));
    await setDoc(histRef, {
      recordId,
      recordOwnerId: ownerId,
      actorId: adminUserId,
      actorEmail: clampString(adminEmail, 254),
      fromStatus,
      toStatus: decision.toStatus,
      reason: clampString(decision.reason, 1000),
      linkedExistingId: clampString(decision.linkedExistingId, 128),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listFieldReviewHistory(recordId: string): Promise<FieldReviewHistoryEntry[]> {
  const path = "field_review_history";
  try {
    const q = query(collection(db, "field_review_history"), where("recordId", "==", recordId));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        recordId: String(data.recordId ?? recordId),
        recordOwnerId: String(data.recordOwnerId ?? ""),
        actorId: String(data.actorId ?? ""),
        actorEmail: typeof data.actorEmail === "string" ? data.actorEmail : null,
        fromStatus: String(data.fromStatus ?? ""),
        toStatus: String(data.toStatus ?? ""),
        reason: typeof data.reason === "string" ? data.reason : null,
        linkedExistingId: typeof data.linkedExistingId === "string" ? data.linkedExistingId : null,
        createdAt: timestampToIso(data.createdAt),
      };
    });
    items.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function linkFieldRecordToScan(
  recordId: string,
  scanId: string,
  currentRevision = 1,
): Promise<void> {
  const path = `field_records/${recordId}`;
  try {
    await updateDoc(doc(db, "field_records", recordId), {
      linkedScanId: clampString(scanId, 128),
      revision: Math.max(1, Math.round(currentRevision)) + 1,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listSiteNotes(siteSlug: string): Promise<SiteResearchNote[]> {
  const path = "site_notes";
  try {
    const q = query(collection(db, "site_notes"), where("siteSlug", "==", siteSlug));
    const snap = await withOfflineRetry(() => getDocs(q));
    const items = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId ?? ""),
        siteSlug: String(data.siteSlug ?? siteSlug),
        authorName: typeof data.authorName === "string" ? data.authorName : null,
        content: String(data.content ?? ""),
        createdAt: timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt ?? data.createdAt),
      };
    });
    items.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSiteNote(
  userId: string,
  siteSlug: string,
  authorName: string | null,
  content: string,
): Promise<string> {
  const newRef = doc(collection(db, "site_notes"));
  const path = `site_notes/${newRef.id}`;
  try {
    await setDoc(newRef, {
      userId,
      siteSlug: clampString(siteSlug, 100) ?? "timgad",
      authorName: clampString(authorName, 120),
      content: clampString(content, 2000) ?? "-",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteSiteNote(noteId: string): Promise<void> {
  const path = `site_notes/${noteId}`;
  try {
    await deleteDoc(doc(db, "site_notes", noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}


