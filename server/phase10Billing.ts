import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { ChargilyClient, verifySignature } from "@chargily/chargily-pay";
import type { NextFunction, Request, Response } from "express";

export const ADMIN_EMAILS = ["haydert469@gmail.com"];
export const DEFAULT_FIREBASE_PROJECT_ID = "gen-lang-client-0113269279";

export const CHARGILY_MODE = "TEST" as const;
export const CHARGILY_LIVE_ENABLED = false as const;
export const LIVE_PAYMENT_ACTIVATION_APPROVED = false as const;

export type FreeTrialStatus =
  | "FREE_TRIAL_AVAILABLE"
  | "FREE_TRIAL_PROCESSING"
  | "FREE_TRIAL_USED"
  | "FREE_TRIAL_FAILED";

export type SubscriptionStatus = "ACTIVE" | "EXPIRED" | "SCHEDULED" | "CANCELLED";
export type BillingCycle = "monthly" | "annual";
export type PaymentOrderStatus = "PENDING" | "PAID" | "FAILED" | "CANCELLED" | "EXPIRED" | "REFUNDED";
export type OrderType = "subscription" | "credits";

export interface AuthenticatedCaller {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  isAdmin: boolean;
}

export interface SubscriptionPlanRow {
  id: string;
  slug: string;
  nameAr: string;
  nameFr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionFr: string;
  descriptionEn: string;
  monthlyPriceDzd: number;
  annualPriceDzd: number;
  monthlyQuota: number;
  annualMonthlyQuota: number;
  featuresAr: string[];
  featuresFr: string[];
  featuresEn: string[];
  advancedPolicy: Record<string, unknown>;
  isFeatured: boolean;
  badgeAr: string;
  badgeFr: string;
  badgeEn: string;
  isActive: boolean;
  displayOrder: number;
  pricingConfiguredByAdmin: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionSettingsRow {
  id: string;
  trialEnabled: boolean;
  trialTranslationCount: number;
  chargilyMode: "TEST";
  chargilyLiveEnabled: false;
  livePaymentActivationApproved: false;
  subscriptionSystemEnabled: boolean;
  updatedBy: string | null;
  updatedAt: string;
}

export interface CreditPackageRow {
  id: string;
  slug: string;
  nameAr: string;
  nameFr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionFr: string;
  descriptionEn: string;
  creditsAmount: number;
  priceDzd: number;
  expiresAfterDays: number | null;
  isActive: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionPeriodRow {
  id: string;
  subscriptionId: string;
  userId: string;
  periodIndex: number;
  startsAt: string;
  endsAt: string;
  quotaTotal: number;
  quotaUsed: number;
  quotaRemaining: number;
  rolloverAllowed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserSubscriptionRow {
  id: string;
  userId: string;
  planId: string;
  planSlug: string;
  planNameAr: string;
  planNameFr: string;
  planNameEn: string;
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  startsAt: string;
  expiresAt: string;
  monthlyQuota: number;
  autoRenew: boolean;
  nextSubscriptionId: string | null;
  paymentOrderId: string | null;
  activatedAt: string | null;
  createdAt: string;
  updatedAt: string;
  nextQuotaResetAt: string | null;
  currentPeriod: SubscriptionPeriodRow | null;
  periods: SubscriptionPeriodRow[];
}

export interface CreditWalletSummary {
  userId: string;
  purchasedBalance: number;
  promoBalance: number;
  usablePurchasedBalance: number;
  frozenPurchasedBalance: number;
  totalPurchased: number;
  totalPromoGranted: number;
  totalSpent: number;
  currency: "CREDITS";
  updatedAt: string;
}

export interface EntitlementOverview {
  userId: string;
  email: string | null;
  freeTrial: {
    status: FreeTrialStatus;
    attemptsCount: number;
    usedScanId: string | null;
    usedAt: string | null;
    lastError: string | null;
    remainingFreeTranslations: number;
  };
  activeSubscription: UserSubscriptionRow | null;
  scheduledSubscriptions: UserSubscriptionRow[];
  latestExpiredSubscription: UserSubscriptionRow | null;
  allSubscriptions: UserSubscriptionRow[];
  wallet: CreditWalletSummary;
  canTranslate: boolean;
  preferredSource: "subscription_period" | "purchased_credits" | "free_trial" | "none";
  blockReasonCode: string | null;
  expiryWarning: {
    level: "none" | "near_expiry" | "expired";
    daysRemaining: number | null;
    expiresAt: string | null;
  };
  chargilyMode: "test" | "live";
  chargilyConfigured: boolean;
  liveModeDisabled: boolean;
  settings: SubscriptionSettingsRow;
}

export class BillingError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;

  constructor(message: string, status: number, code: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "BillingError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ChargilyCheckoutCreator {
  (params: {
    amount: number;
    currency: string;
    successUrl: string;
    failureUrl: string;
    webhookEndpoint?: string;
    description: string;
    locale: "ar" | "fr" | "en";
    metadata: Record<string, string>;
    mode: "test" | "live";
    apiKey: string;
  }): Promise<{
    id: string;
    checkoutUrl: string;
    livemode: boolean;
    paymentMethod?: string | null;
  }>;
}

export interface Phase10EngineOptions {
  dbPath?: string;
  firebaseProjectId?: string;
  nowFn?: () => Date;
  verifyIdTokenFn?: (idToken: string) => Promise<AuthenticatedCaller>;
  chargilyApiKeyProvider?: () => string;
  chargilyModeProvider?: () => "test" | "live";
  chargilyLiveEnabledProvider?: () => boolean;
  chargilyCheckoutCreator?: ChargilyCheckoutCreator;
  appOriginProvider?: (req?: Request) => string;
}

const DEFAULT_PLANS_SEED: Array<{
  id: string;
  slug: string;
  nameAr: string;
  nameFr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionFr: string;
  descriptionEn: string;
  monthlyPriceDzd: number;
  annualPriceDzd: number;
  monthlyQuota: number;
  annualMonthlyQuota: number;
  featuresAr: string[];
  featuresFr: string[];
  featuresEn: string[];
  advancedPolicy: Record<string, unknown>;
  isFeatured: boolean;
  badgeAr: string;
  badgeFr: string;
  badgeEn: string;
  displayOrder: number;
}> = [
  {
    id: "plan_basic",
    slug: "basic",
    nameAr: "الباحث الأساسي",
    nameFr: "Chercheur Basique",
    nameEn: "Basic Researcher",
    descriptionAr: "مناسبة للباحثين والطلبة لبدء توثيق وترجمة النقوش الأثرية شهرياً.",
    descriptionFr: "Adaptée aux chercheurs et étudiants pour débuter la documentation épigraphique mensuelle.",
    descriptionEn: "Ideal for individual researchers and students starting regular epigraphic translations.",
    monthlyPriceDzd: 500,
    annualPriceDzd: 5000,
    monthlyQuota: 5,
    annualMonthlyQuota: 5,
    featuresAr: [
      "5 ترجمات وتحليلات علمية بالذكاء الاصطناعي شهرياً (دون ترحيل)",
      "قراءة وفق اصطلاحات Leiden وترجمة ثلاثية اللغة (عربي/فرنسي/إنجليزي)",
      "أرشفة كاملة في مكتبة النقوش وتصدير تقارير PDF أكاديمية",
      "دخول للأطلس الأثري ومجتمع البحث العلمي",
    ],
    featuresFr: [
      "5 traductions et analyses épigraphiques IA / mois (sans report)",
      "Transcription selon Leiden et traduction trilingue (AR/FR/EN)",
      "Archivage complet en bibliothèque et export PDF académique",
      "Accès à l'Atlas archéologique et à la communauté scientifique",
    ],
    featuresEn: [
      "5 AI epigraphic readings & translations / month (no rollover)",
      "Leiden convention breakdown & trilingual scholarly translation",
      "Full archive library storage & academic PDF export",
      "Access to Archaeological Atlas & Scientific Community",
    ],
    advancedPolicy: {
      allowEdcsLinking: true,
      prioritySupport: false,
      rolloverAllowed: false,
      autoRenew: false,
    },
    isFeatured: false,
    badgeAr: "",
    badgeFr: "",
    badgeEn: "",
    displayOrder: 1,
  },
  {
    id: "plan_professional",
    slug: "professional",
    nameAr: "الباحث المحترف",
    nameFr: "Chercheur Professionnel",
    nameEn: "Professional Researcher",
    descriptionAr: "مصممة للباحثين النشطين والبعثات الميدانية مع 15 ترجمة شهرياً ومقارنة متقدمة.",
    descriptionFr: "Conçue pour les chercheurs actifs et missions terrain avec 15 traductions mensuelles.",
    descriptionEn: "Built for active field archaeologists needing 15 monthly translations and comparison labs.",
    monthlyPriceDzd: 1200,
    annualPriceDzd: 12000,
    monthlyQuota: 15,
    annualMonthlyQuota: 15,
    featuresAr: [
      "15 ترجمة وتحليلاً علمياً بالذكاء الاصطناعي شهرياً (تُجدد كل دورة شهرية دون ترحيل)",
      "مقارنة القراءات وربط قاعدة EDCS الحي وإعادة التفسير العلمي",
      "تحليل التواريخ والكيانات التاريخية والمعجم النقشي متعدد التوسعات",
      "توثيق جوازات الهوية الرقمية وتدقيق الحالات الميدانية",
    ],
    featuresFr: [
      "15 traductions et analyses IA / mois (renouvellement mensuel strict)",
      "Comparaison de lectures, liaison EDCS directe et réinterprétation",
      "Analyse chronologique, entités historiques et lexique épigraphique",
      "Passeports numériques d'inscriptions et suivi terrain",
    ],
    featuresEn: [
      "15 AI translations & analyses / month (strict monthly cycle)",
      "Advanced reading comparison, live EDCS linking & reinterpretation",
      "Chronological dating, historical entities & multi-expansion lexicon",
      "Digital Inscription Passports & field explorer synchronization",
    ],
    advancedPolicy: {
      allowEdcsLinking: true,
      allowComparativeLab: true,
      prioritySupport: true,
      rolloverAllowed: false,
      autoRenew: false,
    },
    isFeatured: true,
    badgeAr: "الأكثر اختياراً",
    badgeFr: "Recommandé",
    badgeEn: "Recommended",
    displayOrder: 2,
  },
  {
    id: "plan_advanced",
    slug: "advanced",
    nameAr: "الباحث المتقدم",
    nameFr: "Chercheur Avancé",
    nameEn: "Advanced Researcher",
    descriptionAr: "أعلى حصة شهرية للمخابر الجامعية والمشاريع البحثية المكثفة (40 ترجمة شهرياً).",
    descriptionFr: "Notre quota mensuel le plus élevé pour laboratoires et projets intensifs (40 traductions/mois).",
    descriptionEn: "High-capacity monthly quota for university laboratories and intensive epigraphic surveys (40/month).",
    monthlyPriceDzd: 2500,
    annualPriceDzd: 25000,
    monthlyQuota: 40,
    annualMonthlyQuota: 40,
    featuresAr: [
      "40 ترجمة وتحليلاً علمياً بالذكاء الاصطناعي شهرياً (دون ترحيل)",
      "أولوية معالجة التحليلات وإعادة تفسير القراءات المتعددة",
      "دعم سير عمل المخابر الجامعية وتقارير التحقق الببليوغرافي الكاملة",
      "اشتراك سنوي يوفّر 12 دورة شهرية مستقلة (40 ترجمة كل شهر)",
    ],
    featuresFr: [
      "40 traductions et analyses IA / mois (sans report)",
      "Priorité de traitement analytique et réinterprétations multiples",
      "Flux complet de laboratoire universitaire et vérification bibliographique",
      "Abonnement annuel en 12 périodes mensuelles distinctes (40/mois)",
    ],
    featuresEn: [
      "40 AI translations & OCR analyses / month (no rollover)",
      "Priority analytical processing & multi-reading reinterpretation",
      "Full university lab workflow & bibliographic verification reports",
      "Annual billing grants 12 distinct monthly quota periods (40/month)",
    ],
    advancedPolicy: {
      allowEdcsLinking: true,
      allowComparativeLab: true,
      prioritySupport: true,
      rolloverAllowed: false,
      autoRenew: false,
    },
    isFeatured: false,
    badgeAr: "",
    badgeFr: "",
    badgeEn: "",
    displayOrder: 3,
  },
];

const DEFAULT_CREDIT_PACKS_SEED: Array<{
  id: string;
  slug: string;
  nameAr: string;
  nameFr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionFr: string;
  descriptionEn: string;
  creditsAmount: number;
  priceDzd: number;
  expiresAfterDays: number | null;
  displayOrder: number;
}> = [
  {
    id: "pack_small",
    slug: "small",
    nameAr: "حزمة Credits صغيرة (10)",
    nameFr: "Pack Crédits Petit (10)",
    nameEn: "Small Credits Pack (10)",
    descriptionAr: "10 ترجمات إضافية — تُستهلك فقط بعد نفاد حصة اشتراكك النشط ولا تنتهي صلاحيتها.",
    descriptionFr: "10 traductions supplémentaires — utilisables uniquement avec un abonnement actif, sans expiration.",
    descriptionEn: "10 extra AI translations — consumed after active subscription quota; preserved across renewals.",
    creditsAmount: 10,
    priceDzd: 500,
    expiresAfterDays: null,
    displayOrder: 1,
  },
  {
    id: "pack_medium",
    slug: "medium",
    nameAr: "حزمة Credits متوسطة (35)",
    nameFr: "Pack Crédits Moyen (35)",
    nameEn: "Medium Credits Pack (35)",
    descriptionAr: "35 ترجمة إضافية للبعثات الميدانية والمقارنات المكثفة مع أولوية حفظ الرصيد عند انتهاء الاشتراك.",
    descriptionFr: "35 traductions supplémentaires pour missions terrain ; solde conservé si l'abonnement expire.",
    descriptionEn: "35 extra AI translations for active fieldwork; balance stays preserved if subscription expires.",
    creditsAmount: 35,
    priceDzd: 1500,
    expiresAfterDays: null,
    displayOrder: 2,
  },
  {
    id: "pack_large",
    slug: "large",
    nameAr: "حزمة Credits كبيرة (100)",
    nameFr: "Pack Crédits Grand (100)",
    nameEn: "Large Credits Pack (100)",
    descriptionAr: "100 ترجمة إضافية للمشاريع الجامعية والأرشيفات الكبيرة بتكلفة مخفضة للوحدة.",
    descriptionFr: "100 traductions supplémentaires pour archives universitaires à tarif unitaire avantageux.",
    descriptionEn: "100 extra AI translations for large corpus digitization with reduced unit cost.",
    creditsAmount: 100,
    priceDzd: 3800,
    expiresAfterDays: null,
    displayOrder: 3,
  },
  {
    id: "pack_custom",
    slug: "custom",
    nameAr: "حزمة مخصصة للمخابر (250)",
    nameFr: "Pack Laboratoire Sur-Mesure (250)",
    nameEn: "Custom Institutional Pack (250)",
    descriptionAr: "حزمة قابلة للتعديل من لوحة الإدارة (افتراضياً 250 رصيد) للمخابر والفرق البحثية.",
    descriptionFr: "Pack configurable par l'administration (250 crédits par défaut) pour laboratoires.",
    descriptionEn: "Admin-configurable institutional pack (default 250 credits) for research laboratories.",
    creditsAmount: 250,
    priceDzd: 8500,
    expiresAfterDays: null,
    displayOrder: 4,
  },
];

export function addMonthsIso(startIso: string, months: number): string {
  const d = new Date(startIso);
  const origDate = d.getUTCDate();
  const targetMonth = d.getUTCMonth() + months;
  const yearOffset = Math.floor(targetMonth / 12);
  const modMonth = ((targetMonth % 12) + 12) % 12;
  const targetYear = d.getUTCFullYear() + yearOffset;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, modMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(origDate, lastDayOfTargetMonth);
  const out = new Date(
    Date.UTC(
      targetYear,
      modMonth,
      clampedDay,
      d.getUTCHours(),
      d.getUTCMinutes(),
      d.getUTCSeconds(),
      d.getUTCMilliseconds(),
    ),
  );
  return out.toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 20)}`;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface CertCache {
  expiresAt: number;
  certs: Record<string, string>;
}

let googleCertCache: CertCache | null = null;

async function fetchGoogleSecureTokenCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (googleCertCache && now < googleCertCache.expiresAt) {
    return googleCertCache.certs;
  }
  const resp = await fetch(
    "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com",
    { signal: AbortSignal.timeout(6000) },
  );
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase auth certificates (${resp.status})`);
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cc = resp.headers.get("cache-control") || "";
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Math.min(86400, Number(maxAgeMatch[1]))) : 3600;
  googleCertCache = {
    certs,
    expiresAt: now + maxAgeSec * 1000,
  };
  return certs;
}

function decodeBase64Url(input: string): Buffer {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(padded, "base64");
}

export async function verifyFirebaseJwtWithGoogleCerts(
  idToken: string,
  projectId: string,
): Promise<AuthenticatedCaller> {
  const parts = idToken.split(".");
  if (parts.length !== 3) {
    throw new BillingError("Malformed authentication token.", 401, "INVALID_AUTH_TOKEN");
  }
  const [headerB64, payloadB64, sigB64] = parts;
  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  };

  try {
    header = JSON.parse(decodeBase64Url(headerB64).toString("utf8"));
    payload = JSON.parse(decodeBase64Url(payloadB64).toString("utf8"));
  } catch {
    throw new BillingError("Invalid authentication token encoding.", 401, "INVALID_AUTH_TOKEN");
  }

  if (header.alg !== "RS256" || !header.kid) {
    throw new BillingError("Unsupported authentication token algorithm.", 401, "INVALID_AUTH_TOKEN");
  }

  const certs = await fetchGoogleSecureTokenCerts();
  const pem = certs[header.kid];
  if (!pem) {
    throw new BillingError("Unknown Firebase signing key ID.", 401, "INVALID_AUTH_TOKEN");
  }

  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureValid = verifier.verify(pem, decodeBase64Url(sigB64));
  if (!signatureValid) {
    throw new BillingError("Invalid authentication token signature.", 401, "INVALID_AUTH_SIGNATURE");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) {
    throw new BillingError("Authentication token has expired.", 401, "TOKEN_EXPIRED");
  }
  if (typeof payload.iat !== "number" || payload.iat > nowSec + 300) {
    throw new BillingError("Authentication token issued-at timestamp is invalid.", 401, "INVALID_AUTH_TOKEN");
  }
  if (payload.aud !== projectId) {
    throw new BillingError("Authentication token audience mismatch.", 401, "INVALID_AUTH_AUDIENCE");
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new BillingError("Authentication token issuer mismatch.", 401, "INVALID_AUTH_ISSUER");
  }
  if (typeof payload.sub !== "string" || !payload.sub.trim()) {
    throw new BillingError("Authentication token subject missing.", 401, "INVALID_AUTH_SUBJECT");
  }

  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : null;
  const emailVerified = Boolean(payload.email_verified);
  const isAdmin = Boolean(email && emailVerified && ADMIN_EMAILS.includes(email));

  return {
    uid: payload.sub.trim(),
    email,
    emailVerified,
    name: typeof payload.name === "string" ? payload.name.trim() : null,
    isAdmin,
  };
}

function normalizeSupabaseOrigin(rawUrl: string): string | null {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const isLocal = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLocal)) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export async function verifySupabaseAccessToken(
  accessToken: string,
  config?: {
    supabaseUrl?: string;
    supabaseApiKey?: string;
    serviceRoleKey?: string;
    fetchFn?: typeof fetch;
  },
): Promise<AuthenticatedCaller> {
  const rawUrl = config?.supabaseUrl ?? process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? "";
  const origin = normalizeSupabaseOrigin(rawUrl);
  if (!origin) {
    throw new BillingError("Supabase Auth URL is not configured on the server.", 500, "AUTH_MISCONFIGURED");
  }

  const serviceRoleKey = (config?.serviceRoleKey ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  const apiKey = (
    config?.supabaseApiKey ||
    serviceRoleKey ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ""
  ).trim();
  if (!apiKey) {
    throw new BillingError("Supabase API key is not configured on the server.", 500, "AUTH_MISCONFIGURED");
  }

  const fetcher = config?.fetchFn ?? fetch;
  const fetchWithTimeout = async (url: string, init: RequestInit, timeoutMs: number): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetcher(url, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  const userRes = await fetchWithTimeout(
    `${origin}/auth/v1/user`,
    {
      method: "GET",
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${accessToken}`,
      },
    },
    6000,
  );

  if (!userRes.ok) {
    throw new BillingError("Invalid or expired Supabase authentication token.", 401, "INVALID_AUTH_TOKEN");
  }

  const sbUser = (await userRes.json()) as {
    id?: string;
    email?: string;
    email_confirmed_at?: string | null;
    confirmed_at?: string | null;
    user_metadata?: { full_name?: string; name?: string };
  };

  if (typeof sbUser?.id !== "string" || !sbUser.id.trim()) {
    throw new BillingError("Authentication token subject missing.", 401, "INVALID_AUTH_SUBJECT");
  }

  const uid = sbUser.id.trim();
  const email = typeof sbUser.email === "string" ? sbUser.email.trim().toLowerCase() : null;
  const emailVerified = Boolean(sbUser.email_confirmed_at || sbUser.confirmed_at);
  const name =
    (typeof sbUser.user_metadata?.full_name === "string" && sbUser.user_metadata.full_name.trim()) ||
    (typeof sbUser.user_metadata?.name === "string" && sbUser.user_metadata.name.trim()) ||
    null;

  let isAdmin = false;
  if (serviceRoleKey) {
    try {
      const roleUrl = `${origin}/rest/v1/user_roles?user_id=eq.${encodeURIComponent(uid)}&role=eq.admin&select=role&limit=1`;
      const roleRes = await fetchWithTimeout(
        roleUrl,
        {
          method: "GET",
          headers: {
            apikey: serviceRoleKey,
            Authorization: `Bearer ${serviceRoleKey}`,
          },
        },
        4000,
      );
      if (roleRes.ok) {
        const rows = (await roleRes.json()) as Array<{ role?: string }>;
        isAdmin = Array.isArray(rows) && rows.some((r) => r.role === "admin");
      }
    } catch {
      isAdmin = false;
    }
  }

  if (!isAdmin && email && emailVerified && ADMIN_EMAILS.includes(email)) {
    isAdmin = true;
  }

  return { uid, email, emailVerified, name, isAdmin };
}

export interface Phase10BillingEngine {
  db: DatabaseSync;
  nowIso: () => string;
  getChargilyRuntimeConfig: () => {
    configured: boolean;
    mode: "test" | "live";
    liveModeDisabled: boolean;
    isLiveKeyRejected: boolean;
    isLiveRequested: boolean;
    apiKey: string;
  };
  getSubscriptionSettings: () => SubscriptionSettingsRow;
  updateSubscriptionSettingsAdmin: (
    actor: AuthenticatedCaller,
    input: Partial<Pick<SubscriptionSettingsRow, "trialEnabled" | "trialTranslationCount" | "subscriptionSystemEnabled">> & {
      chargilyMode?: string;
      chargilyLiveEnabled?: boolean;
      livePaymentActivationApproved?: boolean;
    },
  ) => SubscriptionSettingsRow;
  verifyCaller: (req: Request) => Promise<AuthenticatedCaller>;
  requireAuthMiddleware: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  requireAdminMiddleware: (req: Request, res: Response, next: NextFunction) => Promise<void>;
  listPlans: (includeInactive?: boolean) => SubscriptionPlanRow[];
  upsertPlanAdmin: (actor: AuthenticatedCaller, input: Partial<SubscriptionPlanRow> & { id?: string }) => SubscriptionPlanRow;
  listCreditPackages: (includeInactive?: boolean) => CreditPackageRow[];
  upsertCreditPackageAdmin: (actor: AuthenticatedCaller, input: Partial<CreditPackageRow> & { id?: string }) => CreditPackageRow;
  getUserOverview: (userId: string, email?: string | null) => EntitlementOverview;
  reserveTranslationEntitlement: (
    userId: string,
    email: string | null,
    endpoint: string,
    scanReference?: string | null,
  ) => {
    reservationId: string;
    entitlementSource: "subscription_period" | "purchased_credits" | "free_trial";
    subscriptionId: string | null;
    periodId: string | null;
  };
  confirmTranslationReservation: (
    reservationId: string,
    scanReference: string,
    resultSnapshot?: unknown,
  ) => void;
  failTranslationReservation: (reservationId: string, errorMessage: string) => void;
  createPaymentCheckout: (
    caller: AuthenticatedCaller,
    input: {
      orderType: OrderType;
      planId?: string;
      billingCycle?: BillingCycle;
      creditPackageId?: string;
      locale?: "ar" | "fr" | "en";
      appOrigin?: string;
    },
  ) => Promise<{
    order: Record<string, unknown>;
    checkoutUrl: string;
    previewSummary: Record<string, unknown>;
  }>;
  previewOrderCheckout: (
    caller: AuthenticatedCaller,
    input: {
      orderType: OrderType;
      planId?: string;
      billingCycle?: BillingCycle;
      creditPackageId?: string;
    },
  ) => Record<string, unknown>;
  processChargilyWebhook: (
    rawBody: Buffer | string,
    signatureHeader: string | undefined,
  ) => {
    ok: boolean;
    duplicate?: boolean;
    status?: string;
    orderId?: string | null;
    eventId?: string | null;
  };
  getOrderStatusForUser: (caller: AuthenticatedCaller, orderId: string) => Record<string, unknown>;
  listUserPaymentOrders: (userId: string) => Array<Record<string, unknown>>;
  listUserCreditTransactions: (userId: string) => Array<Record<string, unknown>>;
  listUserTranslationUsage: (userId: string) => Array<Record<string, unknown>>;
  listUserNotifications: (userId: string) => Array<Record<string, unknown>>;
  markNotificationRead: (userId: string, notificationId: string) => void;
  reconcileOrderAdmin: (actor: AuthenticatedCaller, orderId: string) => Record<string, unknown>;
  adjustCreditsAdmin: (
    actor: AuthenticatedCaller,
    targetUserId: string,
    amountDelta: number,
    reason: string,
  ) => CreditWalletSummary;
  getAdminDashboardData: () => {
    plans: SubscriptionPlanRow[];
    creditPackages: CreditPackageRow[];
    subscriptions: UserSubscriptionRow[];
    freeTrials: Array<Record<string, unknown>>;
    wallets: Array<Record<string, unknown>>;
    paymentOrders: Array<Record<string, unknown>>;
    paymentEvents: Array<Record<string, unknown>>;
    auditLogs: Array<Record<string, unknown>>;
    settings: SubscriptionSettingsRow;
    revenueSummary: {
      confirmedLiveRevenueDzd: number;
      confirmedLiveOrdersCount: number;
      testModeVolumeDzd: number;
      testModePaidOrdersCount: number;
      pendingOrdersCount: number;
      failedOrCancelledCount: number;
      needsReconciliationCount: number;
    };
  };
}

export function createPhase10BillingEngine(options: Phase10EngineOptions = {}): Phase10BillingEngine {
  const defaultDbFile = path.resolve(process.cwd(), ".data", "epigraphi-billing.sqlite");
  const dbPath = options.dbPath ?? defaultDbFile;
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  if (dbPath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }
  db.exec("PRAGMA foreign_keys = ON;");

  const nowDate = () => (options.nowFn ? options.nowFn() : new Date());
  const nowIso = () => nowDate().toISOString();
  const projectId = options.firebaseProjectId || DEFAULT_FIREBASE_PROJECT_ID;

  // Initialize relational schema
  db.exec(`
    CREATE TABLE IF NOT EXISTS subscription_plans (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name_ar TEXT NOT NULL,
      name_fr TEXT NOT NULL,
      name_en TEXT NOT NULL,
      description_ar TEXT NOT NULL,
      description_fr TEXT NOT NULL,
      description_en TEXT NOT NULL,
      monthly_price_dzd INTEGER NOT NULL CHECK(monthly_price_dzd >= 0),
      annual_price_dzd INTEGER NOT NULL CHECK(annual_price_dzd >= 0),
      monthly_quota INTEGER NOT NULL CHECK(monthly_quota >= 1),
      annual_monthly_quota INTEGER NOT NULL CHECK(annual_monthly_quota >= 1),
      features_ar_json TEXT NOT NULL,
      features_fr_json TEXT NOT NULL,
      features_en_json TEXT NOT NULL,
      advanced_policy_json TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      display_order INTEGER NOT NULL DEFAULT 1,
      pricing_configured_by_admin INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS credit_packages (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name_ar TEXT NOT NULL,
      name_fr TEXT NOT NULL,
      name_en TEXT NOT NULL,
      description_ar TEXT NOT NULL,
      description_fr TEXT NOT NULL,
      description_en TEXT NOT NULL,
      credits_amount INTEGER NOT NULL CHECK(credits_amount >= 1),
      price_dzd INTEGER NOT NULL CHECK(price_dzd >= 1),
      expires_after_days INTEGER,
      is_active INTEGER NOT NULL DEFAULT 1,
      display_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS free_trial_usage (
      user_id TEXT PRIMARY KEY,
      email TEXT,
      status TEXT NOT NULL CHECK(status IN ('FREE_TRIAL_AVAILABLE','FREE_TRIAL_PROCESSING','FREE_TRIAL_USED','FREE_TRIAL_FAILED')),
      attempts_count INTEGER NOT NULL DEFAULT 0,
      active_reservation_id TEXT,
      used_scan_id TEXT,
      used_at TEXT,
      last_error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      plan_id TEXT NOT NULL REFERENCES subscription_plans(id),
      billing_cycle TEXT NOT NULL CHECK(billing_cycle IN ('monthly','annual')),
      status TEXT NOT NULL CHECK(status IN ('ACTIVE','EXPIRED','SCHEDULED','CANCELLED')),
      starts_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      monthly_quota INTEGER NOT NULL CHECK(monthly_quota >= 1),
      auto_renew INTEGER NOT NULL DEFAULT 0,
      next_subscription_id TEXT,
      payment_order_id TEXT,
      activated_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_user_subs_user ON user_subscriptions(user_id, status, starts_at);

    CREATE TABLE IF NOT EXISTS subscription_periods (
      id TEXT PRIMARY KEY,
      subscription_id TEXT NOT NULL REFERENCES user_subscriptions(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      period_index INTEGER NOT NULL,
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      quota_total INTEGER NOT NULL CHECK(quota_total >= 0),
      quota_used INTEGER NOT NULL DEFAULT 0 CHECK(quota_used >= 0),
      quota_remaining INTEGER NOT NULL CHECK(quota_remaining >= 0),
      rollover_allowed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sub_periods_sub ON subscription_periods(subscription_id, period_index);
    CREATE INDEX IF NOT EXISTS idx_sub_periods_user ON subscription_periods(user_id, starts_at, ends_at);

    CREATE TABLE IF NOT EXISTS credit_wallets (
      user_id TEXT PRIMARY KEY,
      purchased_balance INTEGER NOT NULL DEFAULT 0 CHECK(purchased_balance >= 0),
      promo_balance INTEGER NOT NULL DEFAULT 0 CHECK(promo_balance >= 0),
      total_purchased INTEGER NOT NULL DEFAULT 0 CHECK(total_purchased >= 0),
      total_promo_granted INTEGER NOT NULL DEFAULT 0 CHECK(total_promo_granted >= 0),
      total_spent INTEGER NOT NULL DEFAULT 0 CHECK(total_spent >= 0),
      currency TEXT NOT NULL DEFAULT 'CREDITS',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS credit_transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      wallet_source TEXT NOT NULL CHECK(wallet_source IN ('purchased','promo','subscription_quota','free_trial')),
      tx_type TEXT NOT NULL CHECK(tx_type IN ('purchase','promo_grant','consume','reserve','refund','admin_adjustment','expire')),
      amount INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      reference_type TEXT NOT NULL,
      reference_id TEXT,
      description TEXT NOT NULL,
      actor_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_credit_tx_user ON credit_transactions(user_id, created_at);

    CREATE TABLE IF NOT EXISTS payment_orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_email TEXT,
      order_type TEXT NOT NULL CHECK(order_type IN ('subscription','credits')),
      plan_id TEXT,
      billing_cycle TEXT,
      credit_package_id TEXT,
      amount_dzd INTEGER NOT NULL CHECK(amount_dzd > 0),
      currency TEXT NOT NULL DEFAULT 'DZD',
      provider TEXT NOT NULL DEFAULT 'chargily_pay_v2',
      mode TEXT NOT NULL CHECK(mode IN ('test','live')),
      livemode INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK(status IN ('PENDING','PAID','FAILED','CANCELLED','EXPIRED','REFUNDED')),
      chargily_checkout_id TEXT,
      chargily_checkout_url TEXT,
      payment_method TEXT,
      fulfillment_status TEXT NOT NULL DEFAULT 'pending' CHECK(fulfillment_status IN ('pending','fulfilled','needs_reconciliation','none')),
      fulfillment_error TEXT,
      metadata_json TEXT NOT NULL,
      paid_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_orders_user ON payment_orders(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_orders_checkout ON payment_orders(chargily_checkout_id);

    CREATE TABLE IF NOT EXISTS payment_events (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL UNIQUE,
      provider TEXT NOT NULL,
      event_type TEXT NOT NULL,
      order_id TEXT,
      chargily_checkout_id TEXT,
      signature_valid INTEGER NOT NULL,
      livemode INTEGER NOT NULL DEFAULT 0,
      amount_dzd INTEGER,
      currency TEXT,
      payload_json TEXT NOT NULL,
      processed INTEGER NOT NULL DEFAULT 0,
      processing_error TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subscription_audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_email TEXT,
      target_user_id TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS translation_reservations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      endpoint TEXT NOT NULL,
      entitlement_source TEXT NOT NULL CHECK(entitlement_source IN ('free_trial','subscription_period','purchased_credits')),
      subscription_id TEXT,
      period_id TEXT,
      status TEXT NOT NULL CHECK(status IN ('PROCESSING','CONFIRMED','RELEASED','FAILED')),
      scan_reference TEXT,
      result_snapshot_json TEXT,
      error_message TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_reservations_user ON translation_reservations(user_id, created_at);

    CREATE TABLE IF NOT EXISTS subscription_settings (
      id TEXT PRIMARY KEY,
      trial_enabled INTEGER NOT NULL DEFAULT 1,
      trial_translation_count INTEGER NOT NULL DEFAULT 1,
      chargily_mode TEXT NOT NULL DEFAULT 'TEST',
      chargily_live_enabled INTEGER NOT NULL DEFAULT 0,
      live_payment_activation_approved INTEGER NOT NULL DEFAULT 0,
      subscription_system_enabled INTEGER NOT NULL DEFAULT 1,
      updated_by TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS billing_notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      target_path TEXT NOT NULL,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_billing_notif_user ON billing_notifications(user_id, created_at);
  `);

  // Non-destructive V2 column migrations for existing databases
  const planColumns = db.prepare("PRAGMA table_info(subscription_plans)").all() as Array<{ name: string }>;
  const existingColNames = new Set(planColumns.map((c) => c.name));
  if (!existingColNames.has("is_featured")) {
    db.exec("ALTER TABLE subscription_plans ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0;");
  }
  if (!existingColNames.has("badge_ar")) {
    db.exec("ALTER TABLE subscription_plans ADD COLUMN badge_ar TEXT NOT NULL DEFAULT '';");
  }
  if (!existingColNames.has("badge_fr")) {
    db.exec("ALTER TABLE subscription_plans ADD COLUMN badge_fr TEXT NOT NULL DEFAULT '';");
  }
  if (!existingColNames.has("badge_en")) {
    db.exec("ALTER TABLE subscription_plans ADD COLUMN badge_en TEXT NOT NULL DEFAULT '';");
  }

  let txDepth = 0;

  function withImmediateTx<T>(fn: () => T): T {
    if (txDepth > 0) {
      txDepth += 1;
      try {
        return fn();
      } finally {
        txDepth -= 1;
      }
    }
    db.exec("BEGIN IMMEDIATE");
    txDepth = 1;
    try {
      const result = fn();
      db.exec("COMMIT");
      txDepth = 0;
      return result;
    } catch (err) {
      txDepth = 0;
      try {
        db.exec("ROLLBACK");
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  }

  // Seed/upgrade editable catalog plans, settings & legacy credit packs
  withImmediateTx(() => {
    const planCountRow = db.prepare("SELECT COUNT(*) as cnt FROM subscription_plans").get() as { cnt: number };
    const ts = nowIso();
    if (planCountRow.cnt === 0) {
      const insertPlan = db.prepare(`
        INSERT INTO subscription_plans (
          id, slug, name_ar, name_fr, name_en,
          description_ar, description_fr, description_en,
          monthly_price_dzd, annual_price_dzd, monthly_quota, annual_monthly_quota,
          features_ar_json, features_fr_json, features_en_json, advanced_policy_json,
          is_featured, badge_ar, badge_fr, badge_en,
          is_active, display_order, pricing_configured_by_admin, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, ?, ?)
      `);
      for (const p of DEFAULT_PLANS_SEED) {
        insertPlan.run(
          p.id,
          p.slug,
          p.nameAr,
          p.nameFr,
          p.nameEn,
          p.descriptionAr,
          p.descriptionFr,
          p.descriptionEn,
          p.monthlyPriceDzd,
          p.annualPriceDzd,
          p.monthlyQuota,
          p.annualMonthlyQuota,
          JSON.stringify(p.featuresAr),
          JSON.stringify(p.featuresFr),
          JSON.stringify(p.featuresEn),
          JSON.stringify(p.advancedPolicy),
          p.isFeatured ? 1 : 0,
          p.badgeAr,
          p.badgeFr,
          p.badgeEn,
          p.displayOrder,
          ts,
          ts,
        );
      }
    } else {
      // Upgrade only unedited default seed plans (pricing_configured_by_admin = 0) to V2 defaults
      const updateSeed = db.prepare(`
        UPDATE subscription_plans SET
          slug = ?, name_ar = ?, name_fr = ?, name_en = ?,
          description_ar = ?, description_fr = ?, description_en = ?,
          monthly_price_dzd = ?, annual_price_dzd = ?, monthly_quota = ?, annual_monthly_quota = ?,
          features_ar_json = ?, features_fr_json = ?, features_en_json = ?, advanced_policy_json = ?,
          is_featured = ?, badge_ar = ?, badge_fr = ?, badge_en = ?,
          display_order = ?, updated_at = ?
        WHERE id = ? AND pricing_configured_by_admin = 0
      `);
      for (const p of DEFAULT_PLANS_SEED) {
        updateSeed.run(
          p.slug,
          p.nameAr,
          p.nameFr,
          p.nameEn,
          p.descriptionAr,
          p.descriptionFr,
          p.descriptionEn,
          p.monthlyPriceDzd,
          p.annualPriceDzd,
          p.monthlyQuota,
          p.annualMonthlyQuota,
          JSON.stringify(p.featuresAr),
          JSON.stringify(p.featuresFr),
          JSON.stringify(p.featuresEn),
          JSON.stringify(p.advancedPolicy),
          p.isFeatured ? 1 : 0,
          p.badgeAr,
          p.badgeFr,
          p.badgeEn,
          p.displayOrder,
          ts,
          p.id,
        );
      }
    }

    const settingsRow = db.prepare("SELECT id FROM subscription_settings WHERE id = 'global'").get();
    if (!settingsRow) {
      db.prepare(`
        INSERT INTO subscription_settings (
          id, trial_enabled, trial_translation_count,
          chargily_mode, chargily_live_enabled, live_payment_activation_approved,
          subscription_system_enabled, updated_by, updated_at
        ) VALUES ('global', 1, 1, 'TEST', 0, 0, 1, 'system', ?)
      `).run(ts);
    }

    const packCountRow = db.prepare("SELECT COUNT(*) as cnt FROM credit_packages").get() as { cnt: number };
    if (packCountRow.cnt === 0) {
      const insertPack = db.prepare(`
        INSERT INTO credit_packages (
          id, slug, name_ar, name_fr, name_en,
          description_ar, description_fr, description_en,
          credits_amount, price_dzd, expires_after_days,
          is_active, display_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
      `);
      for (const pk of DEFAULT_CREDIT_PACKS_SEED) {
        insertPack.run(
          pk.id,
          pk.slug,
          pk.nameAr,
          pk.nameFr,
          pk.nameEn,
          pk.descriptionAr,
          pk.descriptionFr,
          pk.descriptionEn,
          pk.creditsAmount,
          pk.priceDzd,
          pk.expiresAfterDays,
          pk.displayOrder,
          ts,
          ts,
        );
      }
    }
  });

  function mapPlanRow(r: Record<string, unknown>): SubscriptionPlanRow {
    return {
      id: String(r.id),
      slug: String(r.slug),
      nameAr: String(r.name_ar),
      nameFr: String(r.name_fr),
      nameEn: String(r.name_en),
      descriptionAr: String(r.description_ar),
      descriptionFr: String(r.description_fr),
      descriptionEn: String(r.description_en),
      monthlyPriceDzd: Number(r.monthly_price_dzd),
      annualPriceDzd: Number(r.annual_price_dzd),
      monthlyQuota: Number(r.monthly_quota),
      annualMonthlyQuota: Number(r.annual_monthly_quota),
      featuresAr: safeJsonParse<string[]>(String(r.features_ar_json), []),
      featuresFr: safeJsonParse<string[]>(String(r.features_fr_json), []),
      featuresEn: safeJsonParse<string[]>(String(r.features_en_json), []),
      advancedPolicy: safeJsonParse<Record<string, unknown>>(String(r.advanced_policy_json), {}),
      isFeatured: Boolean(Number(r.is_featured ?? 0)),
      badgeAr: String(r.badge_ar ?? ""),
      badgeFr: String(r.badge_fr ?? ""),
      badgeEn: String(r.badge_en ?? ""),
      isActive: Boolean(Number(r.is_active)),
      displayOrder: Number(r.display_order),
      pricingConfiguredByAdmin: Boolean(Number(r.pricing_configured_by_admin)),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  function getSubscriptionSettings(): SubscriptionSettingsRow {
    const r = db.prepare("SELECT * FROM subscription_settings WHERE id = 'global'").get() as Record<string, unknown> | undefined;
    return {
      id: "global",
      trialEnabled: r ? Boolean(Number(r.trial_enabled)) : true,
      trialTranslationCount: r ? Math.max(0, Number(r.trial_translation_count)) : 1,
      chargilyMode: CHARGILY_MODE,
      chargilyLiveEnabled: CHARGILY_LIVE_ENABLED,
      livePaymentActivationApproved: LIVE_PAYMENT_ACTIVATION_APPROVED,
      subscriptionSystemEnabled: r ? Boolean(Number(r.subscription_system_enabled)) : true,
      updatedBy: r?.updated_by ? String(r.updated_by) : null,
      updatedAt: r?.updated_at ? String(r.updated_at) : nowIso(),
    };
  }

  function updateSubscriptionSettingsAdmin(
    actor: AuthenticatedCaller,
    input: Partial<Pick<SubscriptionSettingsRow, "trialEnabled" | "trialTranslationCount" | "subscriptionSystemEnabled">> & {
      chargilyMode?: string;
      chargilyLiveEnabled?: boolean;
      livePaymentActivationApproved?: boolean;
    },
  ): SubscriptionSettingsRow {
    if (!actor.isAdmin) throw new BillingError("Admin access required.", 403, "ADMIN_REQUIRED");
    if (
      String(input.chargilyMode || "").toUpperCase() === "LIVE" ||
      input.chargilyLiveEnabled === true ||
      input.livePaymentActivationApproved === true
    ) {
      throw new BillingError(
        "Chargily Live Mode is locked in Subscription V2 until explicit owner approval.",
        403,
        "CHARGILY_LIVE_MODE_LOCKED",
      );
    }

    return withImmediateTx(() => {
      const current = getSubscriptionSettings();
      const ts = nowIso();
      const trialEnabled = input.trialEnabled !== undefined ? Boolean(input.trialEnabled) : current.trialEnabled;
      const trialTranslationCount =
        input.trialTranslationCount !== undefined
          ? Math.max(0, Math.min(10, Math.round(Number(input.trialTranslationCount))))
          : current.trialTranslationCount;
      const subscriptionSystemEnabled =
        input.subscriptionSystemEnabled !== undefined
          ? Boolean(input.subscriptionSystemEnabled)
          : current.subscriptionSystemEnabled;

      db.prepare(`
        UPDATE subscription_settings
        SET trial_enabled = ?,
            trial_translation_count = ?,
            subscription_system_enabled = ?,
            chargily_mode = 'TEST',
            chargily_live_enabled = 0,
            live_payment_activation_approved = 0,
            updated_by = ?,
            updated_at = ?
        WHERE id = 'global'
      `).run(
        trialEnabled ? 1 : 0,
        trialTranslationCount,
        subscriptionSystemEnabled ? 1 : 0,
        actor.email || actor.uid,
        ts,
      );

      const saved = getSubscriptionSettings();
      writeAuditLog(actor.uid, actor.email, null, "SUBSCRIPTION_SETTINGS_UPDATED", "subscription_settings", "global", {
        trialEnabled: saved.trialEnabled,
        trialTranslationCount: saved.trialTranslationCount,
        subscriptionSystemEnabled: saved.subscriptionSystemEnabled,
      });
      return saved;
    });
  }

  function mapCreditPackRow(r: Record<string, unknown>): CreditPackageRow {
    return {
      id: String(r.id),
      slug: String(r.slug),
      nameAr: String(r.name_ar),
      nameFr: String(r.name_fr),
      nameEn: String(r.name_en),
      descriptionAr: String(r.description_ar),
      descriptionFr: String(r.description_fr),
      descriptionEn: String(r.description_en),
      creditsAmount: Number(r.credits_amount),
      priceDzd: Number(r.price_dzd),
      expiresAfterDays: r.expires_after_days === null || r.expires_after_days === undefined ? null : Number(r.expires_after_days),
      isActive: Boolean(Number(r.is_active)),
      displayOrder: Number(r.display_order),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  function mapPeriodRow(r: Record<string, unknown>): SubscriptionPeriodRow {
    return {
      id: String(r.id),
      subscriptionId: String(r.subscription_id),
      userId: String(r.user_id),
      periodIndex: Number(r.period_index),
      startsAt: String(r.starts_at),
      endsAt: String(r.ends_at),
      quotaTotal: Number(r.quota_total),
      quotaUsed: Number(r.quota_used),
      quotaRemaining: Number(r.quota_remaining),
      rolloverAllowed: Boolean(Number(r.rollover_allowed)),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  function ensureTrialRow(userId: string, email: string | null) {
    const existing = db.prepare("SELECT * FROM free_trial_usage WHERE user_id = ?").get(userId) as Record<string, unknown> | undefined;
    if (existing) return existing;
    const ts = nowIso();
    db.prepare(`
      INSERT INTO free_trial_usage (user_id, email, status, attempts_count, created_at, updated_at)
      VALUES (?, ?, 'FREE_TRIAL_AVAILABLE', 0, ?, ?)
    `).run(userId, email, ts, ts);
    return db.prepare("SELECT * FROM free_trial_usage WHERE user_id = ?").get(userId) as Record<string, unknown>;
  }

  function ensureCreditWalletRow(userId: string) {
    const existing = db.prepare("SELECT * FROM credit_wallets WHERE user_id = ?").get(userId) as Record<string, unknown> | undefined;
    if (existing) return existing;
    const ts = nowIso();
    db.prepare(`
      INSERT INTO credit_wallets (user_id, purchased_balance, promo_balance, total_purchased, total_promo_granted, total_spent, currency, created_at, updated_at)
      VALUES (?, 0, 0, 0, 0, 0, 'CREDITS', ?, ?)
    `).run(userId, ts, ts);
    return db.prepare("SELECT * FROM credit_wallets WHERE user_id = ?").get(userId) as Record<string, unknown>;
  }

  function refreshSubscriptionStatesForUser(userId: string, ts: string) {
    db.prepare(`
      UPDATE user_subscriptions
      SET status = 'EXPIRED', updated_at = ?
      WHERE user_id = ? AND status = 'ACTIVE' AND expires_at <= ?
    `).run(ts, userId, ts);

    db.prepare(`
      UPDATE user_subscriptions
      SET status = 'ACTIVE', activated_at = COALESCE(activated_at, ?), updated_at = ?
      WHERE user_id = ? AND status = 'SCHEDULED' AND starts_at <= ? AND expires_at > ?
    `).run(ts, ts, userId, ts, ts);
  }

  function loadUserSubscriptions(userId: string, ts: string): UserSubscriptionRow[] {
    const rows = db.prepare(`
      SELECT us.*, sp.slug as plan_slug, sp.name_ar as plan_name_ar, sp.name_fr as plan_name_fr, sp.name_en as plan_name_en
      FROM user_subscriptions us
      JOIN subscription_plans sp ON sp.id = us.plan_id
      WHERE us.user_id = ?
      ORDER BY us.starts_at DESC
    `).all(userId) as Array<Record<string, unknown>>;

    return rows.map((r) => {
      const periodsRaw = db
        .prepare("SELECT * FROM subscription_periods WHERE subscription_id = ? ORDER BY period_index ASC")
        .all(String(r.id)) as Array<Record<string, unknown>>;
      const periods = periodsRaw.map(mapPeriodRow);
      const currentPeriod =
        periods.find((p) => p.startsAt <= ts && p.endsAt > ts) ??
        (r.status === "ACTIVE" ? periods[periods.length - 1] ?? null : null);
      const expiresAt = String(r.expires_at);
      const nextQuotaResetAt =
        currentPeriod && currentPeriod.endsAt < expiresAt ? currentPeriod.endsAt : null;

      return {
        id: String(r.id),
        userId: String(r.user_id),
        planId: String(r.plan_id),
        planSlug: String(r.plan_slug),
        planNameAr: String(r.plan_name_ar),
        planNameFr: String(r.plan_name_fr),
        planNameEn: String(r.plan_name_en),
        billingCycle: r.billing_cycle as BillingCycle,
        status: r.status as SubscriptionStatus,
        startsAt: String(r.starts_at),
        expiresAt,
        monthlyQuota: Number(r.monthly_quota),
        autoRenew: Boolean(Number(r.auto_renew)),
        nextSubscriptionId: r.next_subscription_id ? String(r.next_subscription_id) : null,
        paymentOrderId: r.payment_order_id ? String(r.payment_order_id) : null,
        activatedAt: r.activated_at ? String(r.activated_at) : null,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
        nextQuotaResetAt,
        currentPeriod,
        periods,
      };
    });
  }

  function createNotification(userId: string, type: string, title: string, body: string, targetPath: string) {
    db.prepare(`
      INSERT INTO billing_notifications (id, user_id, type, title, body, target_path, read, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?)
    `).run(makeId("notif"), userId, type, title.slice(0, 180), body.slice(0, 500), targetPath.slice(0, 200), nowIso());
  }

  function writeAuditLog(
    actorId: string,
    actorEmail: string | null,
    targetUserId: string | null,
    action: string,
    entityType: string,
    entityId: string,
    details: Record<string, unknown>,
  ) {
    db.prepare(`
      INSERT INTO subscription_audit_logs (id, actor_id, actor_email, target_user_id, action, entity_type, entity_id, details_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(makeId("audit"), actorId, actorEmail, targetUserId, action, entityType, entityId, JSON.stringify(details), nowIso());
  }

  function getChargilyRuntimeConfig() {
    const apiKey = (options.chargilyApiKeyProvider ? options.chargilyApiKeyProvider() : process.env.CHARGILY_API_KEY || "").trim();
    const rawMode = (options.chargilyModeProvider ? options.chargilyModeProvider() : process.env.CHARGILY_MODE || "test").trim().toLowerCase();
    const liveAllowedFlag = options.chargilyLiveEnabledProvider
      ? Boolean(options.chargilyLiveEnabledProvider())
      : (process.env.CHARGILY_LIVE_ENABLED || "false").trim().toLowerCase() === "true";

    // HARD LOCK FOR SUBSCRIPTION V2: TEST MODE ONLY UNTIL EXPLICIT APPROVAL
    const liveModeDisabled = !CHARGILY_LIVE_ENABLED || !LIVE_PAYMENT_ACTIVATION_APPROVED;
    const mode: "test" | "live" = "test";
    const isLiveKeyRejected = apiKey.startsWith("live_");
    const isLiveRequested = rawMode === "live" || liveAllowedFlag;

    return {
      configured: apiKey.length > 0 && !isLiveKeyRejected,
      mode,
      liveModeDisabled,
      isLiveKeyRejected,
      isLiveRequested,
      apiKey,
    };
  }

  async function verifyCaller(req: Request): Promise<AuthenticatedCaller> {
    const authHeader = req.headers.authorization || "";
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match?.[1]) {
      throw new BillingError("Authentication token required.", 401, "AUTH_REQUIRED");
    }
    const token = match[1].trim();
    if (options.verifyIdTokenFn) {
      return options.verifyIdTokenFn(token);
    }
    const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
    const requestedProvider = (process.env.VITE_AUTH_PROVIDER || "").trim().toLowerCase();
    if (requestedProvider === "supabase" || (supabaseUrl && requestedProvider !== "firebase")) {
      return verifySupabaseAccessToken(token);
    }
    return verifyFirebaseJwtWithGoogleCerts(token, projectId);
  }

  async function requireAuthMiddleware(req: Request, res: Response, next: NextFunction) {
    try {
      const caller = await verifyCaller(req);
      (req as Request & { authUser?: AuthenticatedCaller }).authUser = caller;
      next();
    } catch (err) {
      if (err instanceof BillingError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      res.status(401).json({ error: "Invalid authentication credentials.", code: "AUTH_FAILED" });
    }
  }

  async function requireAdminMiddleware(req: Request, res: Response, next: NextFunction) {
    try {
      const caller = await verifyCaller(req);
      if (!caller.isAdmin) {
        res.status(403).json({ error: "Administrator access required.", code: "ADMIN_REQUIRED" });
        return;
      }
      (req as Request & { authUser?: AuthenticatedCaller }).authUser = caller;
      next();
    } catch (err) {
      if (err instanceof BillingError) {
        res.status(err.status).json({ error: err.message, code: err.code });
        return;
      }
      res.status(401).json({ error: "Invalid authentication credentials.", code: "AUTH_FAILED" });
    }
  }

  function listPlans(includeInactive = false): SubscriptionPlanRow[] {
    const rows = db
      .prepare(
        includeInactive
          ? "SELECT * FROM subscription_plans ORDER BY display_order ASC"
          : "SELECT * FROM subscription_plans WHERE is_active = 1 ORDER BY display_order ASC",
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map(mapPlanRow);
  }

  function upsertPlanAdmin(actor: AuthenticatedCaller, input: Partial<SubscriptionPlanRow> & { id?: string }): SubscriptionPlanRow {
    if (!actor.isAdmin) throw new BillingError("Admin access required.", 403, "ADMIN_REQUIRED");
    return withImmediateTx(() => {
      const ts = nowIso();
      const targetId = input.id?.trim() || makeId("plan");
      const existing = db.prepare("SELECT * FROM subscription_plans WHERE id = ?").get(targetId) as Record<string, unknown> | undefined;

      const monthlyPriceDzd = Math.max(0, Math.round(Number(input.monthlyPriceDzd ?? existing?.monthly_price_dzd ?? 0)));
      const annualPriceDzd = Math.max(0, Math.round(Number(input.annualPriceDzd ?? existing?.annual_price_dzd ?? 0)));
      const monthlyQuota = Math.max(1, Math.round(Number(input.monthlyQuota ?? existing?.monthly_quota ?? 1)));
      const annualMonthlyQuota = Math.max(1, Math.round(Number(input.annualMonthlyQuota ?? existing?.annual_monthly_quota ?? monthlyQuota)));

      if (existing) {
        const slug = (input.slug ?? String(existing.slug)).trim().toLowerCase();
        db.prepare(`
          UPDATE subscription_plans SET
            slug = ?,
            name_ar = ?, name_fr = ?, name_en = ?,
            description_ar = ?, description_fr = ?, description_en = ?,
            monthly_price_dzd = ?, annual_price_dzd = ?,
            monthly_quota = ?, annual_monthly_quota = ?,
            features_ar_json = ?, features_fr_json = ?, features_en_json = ?,
            advanced_policy_json = ?,
            is_featured = ?, badge_ar = ?, badge_fr = ?, badge_en = ?,
            is_active = ?, display_order = ?,
            pricing_configured_by_admin = 1, updated_at = ?
          WHERE id = ?
        `).run(
          slug,
          String(input.nameAr ?? existing.name_ar),
          String(input.nameFr ?? existing.name_fr),
          String(input.nameEn ?? existing.name_en),
          String(input.descriptionAr ?? existing.description_ar),
          String(input.descriptionFr ?? existing.description_fr),
          String(input.descriptionEn ?? existing.description_en),
          monthlyPriceDzd,
          annualPriceDzd,
          monthlyQuota,
          annualMonthlyQuota,
          JSON.stringify(input.featuresAr ?? safeJsonParse(String(existing.features_ar_json), [])),
          JSON.stringify(input.featuresFr ?? safeJsonParse(String(existing.features_fr_json), [])),
          JSON.stringify(input.featuresEn ?? safeJsonParse(String(existing.features_en_json), [])),
          JSON.stringify(input.advancedPolicy ?? safeJsonParse(String(existing.advanced_policy_json), {})),
          input.isFeatured !== undefined ? (input.isFeatured ? 1 : 0) : Number(existing.is_featured ?? 0),
          String(input.badgeAr ?? existing.badge_ar ?? ""),
          String(input.badgeFr ?? existing.badge_fr ?? ""),
          String(input.badgeEn ?? existing.badge_en ?? ""),
          input.isActive !== undefined ? (input.isActive ? 1 : 0) : Number(existing.is_active),
          Math.max(1, Math.round(Number(input.displayOrder ?? existing.display_order))),
          ts,
          targetId,
        );
      } else {
        const slug = (input.slug || `plan-${Date.now()}`).trim().toLowerCase();
        db.prepare(`
          INSERT INTO subscription_plans (
            id, slug, name_ar, name_fr, name_en,
            description_ar, description_fr, description_en,
            monthly_price_dzd, annual_price_dzd, monthly_quota, annual_monthly_quota,
            features_ar_json, features_fr_json, features_en_json, advanced_policy_json,
            is_featured, badge_ar, badge_fr, badge_en,
            is_active, display_order, pricing_configured_by_admin, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
        `).run(
          targetId,
          slug,
          String(input.nameAr || input.nameEn || slug),
          String(input.nameFr || input.nameEn || slug),
          String(input.nameEn || slug),
          String(input.descriptionAr || ""),
          String(input.descriptionFr || ""),
          String(input.descriptionEn || ""),
          monthlyPriceDzd,
          annualPriceDzd,
          monthlyQuota,
          annualMonthlyQuota,
          JSON.stringify(input.featuresAr ?? []),
          JSON.stringify(input.featuresFr ?? []),
          JSON.stringify(input.featuresEn ?? []),
          JSON.stringify(input.advancedPolicy ?? {}),
          input.isFeatured ? 1 : 0,
          String(input.badgeAr ?? ""),
          String(input.badgeFr ?? ""),
          String(input.badgeEn ?? ""),
          input.isActive !== false ? 1 : 0,
          Math.max(1, Math.round(Number(input.displayOrder ?? 10))),
          ts,
          ts,
        );
      }

      const saved = mapPlanRow(db.prepare("SELECT * FROM subscription_plans WHERE id = ?").get(targetId) as Record<string, unknown>);
      writeAuditLog(actor.uid, actor.email, null, existing ? "PLAN_UPDATED" : "PLAN_CREATED", "subscription_plan", targetId, {
        monthlyPriceDzd: saved.monthlyPriceDzd,
        annualPriceDzd: saved.annualPriceDzd,
        monthlyQuota: saved.monthlyQuota,
        annualMonthlyQuota: saved.annualMonthlyQuota,
        isFeatured: saved.isFeatured,
        isActive: saved.isActive,
      });
      return saved;
    });
  }

  function listCreditPackages(includeInactive = false): CreditPackageRow[] {
    const rows = db
      .prepare(
        includeInactive
          ? "SELECT * FROM credit_packages ORDER BY display_order ASC"
          : "SELECT * FROM credit_packages WHERE is_active = 1 ORDER BY display_order ASC",
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map(mapCreditPackRow);
  }

  function upsertCreditPackageAdmin(actor: AuthenticatedCaller, input: Partial<CreditPackageRow> & { id?: string }): CreditPackageRow {
    if (!actor.isAdmin) throw new BillingError("Admin access required.", 403, "ADMIN_REQUIRED");
    return withImmediateTx(() => {
      const ts = nowIso();
      const targetId = input.id?.trim() || makeId("pack");
      const existing = db.prepare("SELECT * FROM credit_packages WHERE id = ?").get(targetId) as Record<string, unknown> | undefined;
      const creditsAmount = Math.max(1, Math.round(Number(input.creditsAmount ?? existing?.credits_amount ?? 10)));
      const priceDzd = Math.max(1, Math.round(Number(input.priceDzd ?? existing?.price_dzd ?? 500)));
      const expiresAfterDays =
        input.expiresAfterDays === undefined
          ? (existing?.expires_after_days === null || existing?.expires_after_days === undefined ? null : Number(existing.expires_after_days))
          : input.expiresAfterDays === null
          ? null
          : Math.max(1, Math.round(Number(input.expiresAfterDays)));

      if (existing) {
        db.prepare(`
          UPDATE credit_packages SET
            slug = ?,
            name_ar = ?, name_fr = ?, name_en = ?,
            description_ar = ?, description_fr = ?, description_en = ?,
            credits_amount = ?, price_dzd = ?, expires_after_days = ?,
            is_active = ?, display_order = ?, updated_at = ?
          WHERE id = ?
        `).run(
          (input.slug ?? String(existing.slug)).trim().toLowerCase(),
          String(input.nameAr ?? existing.name_ar),
          String(input.nameFr ?? existing.name_fr),
          String(input.nameEn ?? existing.name_en),
          String(input.descriptionAr ?? existing.description_ar),
          String(input.descriptionFr ?? existing.description_fr),
          String(input.descriptionEn ?? existing.description_en),
          creditsAmount,
          priceDzd,
          expiresAfterDays,
          input.isActive !== undefined ? (input.isActive ? 1 : 0) : Number(existing.is_active),
          Math.max(1, Math.round(Number(input.displayOrder ?? existing.display_order))),
          ts,
          targetId,
        );
      } else {
        const slug = (input.slug || `pack-${Date.now()}`).trim().toLowerCase();
        db.prepare(`
          INSERT INTO credit_packages (
            id, slug, name_ar, name_fr, name_en,
            description_ar, description_fr, description_en,
            credits_amount, price_dzd, expires_after_days,
            is_active, display_order, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          targetId,
          slug,
          String(input.nameAr || input.nameEn || slug),
          String(input.nameFr || input.nameEn || slug),
          String(input.nameEn || slug),
          String(input.descriptionAr || ""),
          String(input.descriptionFr || ""),
          String(input.descriptionEn || ""),
          creditsAmount,
          priceDzd,
          expiresAfterDays,
          input.isActive !== false ? 1 : 0,
          Math.max(1, Math.round(Number(input.displayOrder ?? 10))),
          ts,
          ts,
        );
      }

      const saved = mapCreditPackRow(db.prepare("SELECT * FROM credit_packages WHERE id = ?").get(targetId) as Record<string, unknown>);
      writeAuditLog(actor.uid, actor.email, null, existing ? "CREDIT_PACK_UPDATED" : "CREDIT_PACK_CREATED", "credit_package", targetId, {
        creditsAmount: saved.creditsAmount,
        priceDzd: saved.priceDzd,
        isActive: saved.isActive,
      });
      return saved;
    });
  }

  function countConfirmedFreeTrials(userId: string): number {
    const row = db
      .prepare("SELECT COUNT(*) as cnt FROM translation_reservations WHERE user_id = ? AND entitlement_source = 'free_trial' AND status = 'CONFIRMED'")
      .get(userId) as { cnt: number };
    return Number(row?.cnt ?? 0);
  }

  function getUserOverview(userId: string, email: string | null = null): EntitlementOverview {
    return withImmediateTx(() => {
      const ts = nowIso();
      const settings = getSubscriptionSettings();
      const trial = ensureTrialRow(userId, email);
      const walletRow = ensureCreditWalletRow(userId);
      refreshSubscriptionStatesForUser(userId, ts);
      const subs = loadUserSubscriptions(userId, ts);

      const activeSubscription = subs.find((s) => s.status === "ACTIVE") ?? null;
      const scheduledSubscriptions = subs
        .filter((s) => s.status === "SCHEDULED")
        .sort((a, b) => (a.startsAt < b.startsAt ? -1 : 1));
      const latestExpiredSubscription = subs.find((s) => s.status === "EXPIRED") ?? null;

      // V2 strict decoupling: legacy wallet credits are preserved in DB but NOT used for V2 translation quota
      const purchasedBalance = Number(walletRow.purchased_balance);
      const hasActiveSub = Boolean(activeSubscription);

      const trialStatus = String(trial.status) as FreeTrialStatus;
      const confirmedFreeCount = countConfirmedFreeTrials(userId);
      const maxFreeCount = settings.trialEnabled ? settings.trialTranslationCount : 0;
      const remainingFreeTranslations =
        settings.trialEnabled && (trialStatus === "FREE_TRIAL_AVAILABLE" || trialStatus === "FREE_TRIAL_FAILED")
          ? Math.max(0, maxFreeCount - confirmedFreeCount)
          : 0;
      const trialAvailable = remainingFreeTranslations > 0;
      const periodQuotaRemaining = activeSubscription?.currentPeriod?.quotaRemaining ?? 0;

      let preferredSource: EntitlementOverview["preferredSource"] = "none";
      let canTranslate = false;
      let blockReasonCode: string | null = null;

      if (hasActiveSub) {
        if (periodQuotaRemaining > 0) {
          preferredSource = "subscription_period";
          canTranslate = true;
        } else {
          blockReasonCode = "SUBSCRIPTION_QUOTA_EXHAUSTED";
        }
      } else if (trialAvailable) {
        preferredSource = "free_trial";
        canTranslate = true;
      } else if (trialStatus === "FREE_TRIAL_PROCESSING") {
        blockReasonCode = "TRIAL_IN_PROGRESS";
      } else if (latestExpiredSubscription) {
        blockReasonCode = "SUBSCRIPTION_EXPIRED";
      } else if (!settings.trialEnabled) {
        blockReasonCode = "TRIAL_DISABLED_SUBSCRIPTION_REQUIRED";
      } else {
        blockReasonCode = "FREE_TRIAL_USED_SUBSCRIPTION_REQUIRED";
      }

      let expiryWarning: EntitlementOverview["expiryWarning"] = {
        level: "none",
        daysRemaining: null,
        expiresAt: null,
      };
      if (activeSubscription) {
        const msLeft = new Date(activeSubscription.expiresAt).getTime() - nowDate().getTime();
        const daysLeft = Math.max(0, Math.ceil(msLeft / (24 * 60 * 60 * 1000)));
        if (daysLeft <= 7) {
          expiryWarning = {
            level: "near_expiry",
            daysRemaining: daysLeft,
            expiresAt: activeSubscription.expiresAt,
          };
        }
      } else if (latestExpiredSubscription) {
        expiryWarning = {
          level: "expired",
          daysRemaining: 0,
          expiresAt: latestExpiredSubscription.expiresAt,
        };
      }

      const cfg = getChargilyRuntimeConfig();

      return {
        userId,
        email: (trial.email as string | null) ?? email,
        freeTrial: {
          status: trialStatus,
          attemptsCount: Number(trial.attempts_count),
          usedScanId: trial.used_scan_id ? String(trial.used_scan_id) : null,
          usedAt: trial.used_at ? String(trial.used_at) : null,
          lastError: trial.last_error ? String(trial.last_error) : null,
          remainingFreeTranslations,
        },
        activeSubscription,
        scheduledSubscriptions,
        latestExpiredSubscription,
        allSubscriptions: subs,
        wallet: {
          userId,
          purchasedBalance,
          promoBalance: Number(walletRow.promo_balance),
          usablePurchasedBalance: 0,
          frozenPurchasedBalance: 0,
          totalPurchased: Number(walletRow.total_purchased),
          totalPromoGranted: Number(walletRow.total_promo_granted),
          totalSpent: Number(walletRow.total_spent),
          currency: "CREDITS",
          updatedAt: String(walletRow.updated_at),
        },
        canTranslate,
        preferredSource,
        blockReasonCode,
        expiryWarning,
        chargilyMode: cfg.mode,
        chargilyConfigured: cfg.configured,
        liveModeDisabled: cfg.liveModeDisabled,
        settings,
      };
    });
  }

  function reserveTranslationEntitlement(
    userId: string,
    email: string | null,
    endpoint: string,
    scanReference: string | null = null,
  ) {
    return withImmediateTx(() => {
      const ts = nowIso();
      const settings = getSubscriptionSettings();
      const trial = ensureTrialRow(userId, email);
      ensureCreditWalletRow(userId);
      refreshSubscriptionStatesForUser(userId, ts);

      const activeSub = db
        .prepare("SELECT * FROM user_subscriptions WHERE user_id = ? AND status = 'ACTIVE' AND starts_at <= ? AND expires_at > ? ORDER BY starts_at DESC LIMIT 1")
        .get(userId, ts, ts) as Record<string, unknown> | undefined;

      const reservationId = makeId("resv");

      // Priority 1: Active subscription current monthly period quota (strictly NO fallback to legacy Credits)
      if (activeSub) {
        const activePeriod = db
          .prepare(`
            SELECT * FROM subscription_periods
            WHERE subscription_id = ? AND starts_at <= ? AND ends_at > ? AND quota_remaining > 0
            ORDER BY period_index ASC LIMIT 1
          `)
          .get(String(activeSub.id), ts, ts) as Record<string, unknown> | undefined;

        if (activePeriod) {
          const newRem = Number(activePeriod.quota_remaining) - 1;
          const newUsed = Number(activePeriod.quota_used) + 1;
          db.prepare("UPDATE subscription_periods SET quota_remaining = ?, quota_used = ?, updated_at = ? WHERE id = ?").run(
            newRem,
            newUsed,
            ts,
            String(activePeriod.id),
          );
          db.prepare(`
            INSERT INTO translation_reservations (id, user_id, endpoint, entitlement_source, subscription_id, period_id, status, scan_reference, created_at, updated_at)
            VALUES (?, ?, ?, 'subscription_period', ?, ?, 'PROCESSING', ?, ?, ?)
          `).run(reservationId, userId, endpoint, String(activeSub.id), String(activePeriod.id), scanReference, ts, ts);
          db.prepare(`
            INSERT INTO credit_transactions (id, user_id, wallet_source, tx_type, amount, balance_after, reference_type, reference_id, description, actor_id, created_at)
            VALUES (?, ?, 'subscription_quota', 'reserve', -1, ?, 'translation_reservation', ?, ?, ?, ?)
          `).run(makeId("ctx"), userId, newRem, reservationId, `Reserved 1 subscription quota (${endpoint})`, userId, ts);

          return {
            reservationId,
            entitlementSource: "subscription_period" as const,
            subscriptionId: String(activeSub.id),
            periodId: String(activePeriod.id),
          };
        }

        throw new BillingError(
          "Your monthly subscription translation quota is exhausted for the current period.",
          402,
          "SUBSCRIPTION_QUOTA_EXHAUSTED",
        );
      }

      // Priority 2: Single Free Trial per user account (controlled by subscription_settings.trialEnabled)
      const trialStatus = String(trial.status) as FreeTrialStatus;
      const confirmedFreeCount = countConfirmedFreeTrials(userId);
      const freeRemaining = settings.trialEnabled ? Math.max(0, settings.trialTranslationCount - confirmedFreeCount) : 0;

      if (freeRemaining > 0 && (trialStatus === "FREE_TRIAL_AVAILABLE" || trialStatus === "FREE_TRIAL_FAILED")) {
        const upd = db
          .prepare(`
            UPDATE free_trial_usage
            SET status = 'FREE_TRIAL_PROCESSING',
                attempts_count = attempts_count + 1,
                active_reservation_id = ?,
                last_error = NULL,
                updated_at = ?
            WHERE user_id = ? AND status IN ('FREE_TRIAL_AVAILABLE', 'FREE_TRIAL_FAILED')
          `)
          .run(reservationId, ts, userId);

        if (upd.changes !== 1) {
          throw new BillingError("Free trial translation is already processing.", 409, "TRIAL_IN_PROGRESS");
        }

        db.prepare(`
          INSERT INTO translation_reservations (id, user_id, endpoint, entitlement_source, subscription_id, period_id, status, scan_reference, created_at, updated_at)
          VALUES (?, ?, ?, 'free_trial', NULL, NULL, 'PROCESSING', ?, ?, ?)
        `).run(reservationId, userId, endpoint, scanReference, ts, ts);

        db.prepare(`
          INSERT INTO credit_transactions (id, user_id, wallet_source, tx_type, amount, balance_after, reference_type, reference_id, description, actor_id, created_at)
          VALUES (?, ?, 'free_trial', 'reserve', -1, 0, 'translation_reservation', ?, ?, ?, ?)
        `).run(makeId("ctx"), userId, reservationId, `Reserved single free trial (${endpoint})`, userId, ts);

        return {
          reservationId,
          entitlementSource: "free_trial" as const,
          subscriptionId: null,
          periodId: null,
        };
      }

      if (trialStatus === "FREE_TRIAL_PROCESSING") {
        throw new BillingError(
          "Your free trial translation is currently in progress. Please wait for it to complete.",
          409,
          "TRIAL_IN_PROGRESS",
        );
      }

      const expiredSub = db
        .prepare("SELECT id FROM user_subscriptions WHERE user_id = ? AND status = 'EXPIRED' ORDER BY expires_at DESC LIMIT 1")
        .get(userId);

      if (expiredSub) {
        throw new BillingError(
          "Your subscription has expired. Choose a subscription plan to continue translating inscriptions.",
          402,
          "SUBSCRIPTION_EXPIRED",
        );
      }

      if (!settings.trialEnabled) {
        throw new BillingError(
          "Free trial is currently disabled. Subscribe to a plan to continue translating inscriptions.",
          402,
          "TRIAL_DISABLED_SUBSCRIPTION_REQUIRED",
        );
      }

      throw new BillingError(
        "Your single free translation has already been used. Subscribe to a plan to continue translating inscriptions.",
        402,
        "FREE_TRIAL_USED_SUBSCRIPTION_REQUIRED",
      );
    });
  }

  function confirmTranslationReservation(reservationId: string, scanReference: string, resultSnapshot?: unknown) {
    withImmediateTx(() => {
      const ts = nowIso();
      const resv = db.prepare("SELECT * FROM translation_reservations WHERE id = ?").get(reservationId) as Record<string, unknown> | undefined;
      if (!resv || resv.status !== "PROCESSING") return;

      const snapshotStr = resultSnapshot ? JSON.stringify(resultSnapshot).slice(0, 60000) : null;
      db.prepare(`
        UPDATE translation_reservations
        SET status = 'CONFIRMED', scan_reference = ?, result_snapshot_json = ?, updated_at = ?
        WHERE id = ?
      `).run(scanReference, snapshotStr, ts, reservationId);

      const userId = String(resv.user_id);
      const source = String(resv.entitlement_source);
      if (source === "free_trial") {
        const settings = getSubscriptionSettings();
        const confirmedCount = countConfirmedFreeTrials(userId);
        const nextTrialStatus: FreeTrialStatus =
          confirmedCount < settings.trialTranslationCount ? "FREE_TRIAL_AVAILABLE" : "FREE_TRIAL_USED";
        db.prepare(`
          UPDATE free_trial_usage
          SET status = ?, used_scan_id = ?, used_at = ?, active_reservation_id = NULL, last_error = NULL, updated_at = ?
          WHERE user_id = ?
        `).run(nextTrialStatus, scanReference, ts, ts, userId);

        db.prepare(`
          INSERT INTO credit_transactions (id, user_id, wallet_source, tx_type, amount, balance_after, reference_type, reference_id, description, actor_id, created_at)
          VALUES (?, ?, 'free_trial', 'consume', 0, ?, 'translation_reservation', ?, ?, ?, ?)
        `).run(
          makeId("ctx"),
          userId,
          Math.max(0, settings.trialTranslationCount - confirmedCount),
          reservationId,
          `Free trial translation confirmed (${scanReference})`,
          userId,
          ts,
        );
      } else if (source === "subscription_period") {
        const p = db.prepare("SELECT quota_remaining FROM subscription_periods WHERE id = ?").get(String(resv.period_id)) as { quota_remaining?: number } | undefined;
        db.prepare(`
          INSERT INTO credit_transactions (id, user_id, wallet_source, tx_type, amount, balance_after, reference_type, reference_id, description, actor_id, created_at)
          VALUES (?, ?, 'subscription_quota', 'consume', 0, ?, 'translation_reservation', ?, ?, ?, ?)
        `).run(makeId("ctx"), userId, Number(p?.quota_remaining ?? 0), reservationId, `Subscription translation confirmed (${scanReference})`, userId, ts);
      } else {
        const w = db.prepare("SELECT purchased_balance FROM credit_wallets WHERE user_id = ?").get(userId) as { purchased_balance?: number } | undefined;
        db.prepare(`
          INSERT INTO credit_transactions (id, user_id, wallet_source, tx_type, amount, balance_after, reference_type, reference_id, description, actor_id, created_at)
          VALUES (?, ?, 'purchased', 'consume', 0, ?, 'translation_reservation', ?, ?, ?, ?)
        `).run(makeId("ctx"), userId, Number(w?.purchased_balance ?? 0), reservationId, `Purchased credit translation confirmed (${scanReference})`, userId, ts);
      }
    });
  }

  function failTranslationReservation(reservationId: string, errorMessage: string) {
    withImmediateTx(() => {
      const ts = nowIso();
      const resv = db.prepare("SELECT * FROM translation_reservations WHERE id = ?").get(reservationId) as Record<string, unknown> | undefined;
      if (!resv || resv.status !== "PROCESSING") return;

      const userId = String(resv.user_id);
      const source = String(resv.entitlement_source);
      const safeErr = String(errorMessage || "Translation failed").slice(0, 400);

      db.prepare(`
        UPDATE translation_reservations SET status = 'FAILED', error_message = ?, updated_at = ? WHERE id = ?
      `).run(safeErr, ts, reservationId);

      if (source === "free_trial") {
        db.prepare(`
          UPDATE free_trial_usage
          SET status = 'FREE_TRIAL_FAILED', active_reservation_id = NULL, last_error = ?, updated_at = ?
          WHERE user_id = ?
        `).run(safeErr, ts, userId);

        db.prepare(`
          INSERT INTO credit_transactions (id, user_id, wallet_source, tx_type, amount, balance_after, reference_type, reference_id, description, actor_id, created_at)
          VALUES (?, ?, 'free_trial', 'refund', 1, 1, 'translation_reservation', ?, ?, ?, ?)
        `).run(makeId("ctx"), userId, reservationId, `Free trial restored after error: ${safeErr}`, userId, ts);
      } else if (source === "subscription_period" && resv.period_id) {
        const period = db.prepare("SELECT * FROM subscription_periods WHERE id = ?").get(String(resv.period_id)) as Record<string, unknown> | undefined;
        if (period) {
          const newRem = Number(period.quota_remaining) + 1;
          const newUsed = Math.max(0, Number(period.quota_used) - 1);
          db.prepare("UPDATE subscription_periods SET quota_remaining = ?, quota_used = ?, updated_at = ? WHERE id = ?").run(
            newRem,
            newUsed,
            ts,
            String(period.id),
          );
          db.prepare(`
            INSERT INTO credit_transactions (id, user_id, wallet_source, tx_type, amount, balance_after, reference_type, reference_id, description, actor_id, created_at)
            VALUES (?, ?, 'subscription_quota', 'refund', 1, ?, 'translation_reservation', ?, ?, ?, ?)
          `).run(makeId("ctx"), userId, newRem, reservationId, `Quota restored after failed translation: ${safeErr}`, userId, ts);
        }
      } else if (source === "purchased_credits") {
        const wallet = db.prepare("SELECT * FROM credit_wallets WHERE user_id = ?").get(userId) as Record<string, unknown> | undefined;
        if (wallet) {
          const newBal = Number(wallet.purchased_balance) + 1;
          const newSpent = Math.max(0, Number(wallet.total_spent) - 1);
          db.prepare("UPDATE credit_wallets SET purchased_balance = ?, total_spent = ?, updated_at = ? WHERE user_id = ?").run(
            newBal,
            newSpent,
            ts,
            userId,
          );
          db.prepare(`
            INSERT INTO credit_transactions (id, user_id, wallet_source, tx_type, amount, balance_after, reference_type, reference_id, description, actor_id, created_at)
            VALUES (?, ?, 'purchased', 'refund', 1, ?, 'translation_reservation', ?, ?, ?, ?)
          `).run(makeId("ctx"), userId, newBal, reservationId, `Purchased credit refunded after failed translation: ${safeErr}`, userId, ts);
        }
      }
    });
  }

  function computeSubscriptionTimingPreview(userId: string, billingCycle: BillingCycle, ts: string) {
    refreshSubscriptionStatesForUser(userId, ts);
    const tailSub = db
      .prepare("SELECT * FROM user_subscriptions WHERE user_id = ? AND status IN ('ACTIVE','SCHEDULED') AND expires_at > ? ORDER BY expires_at DESC LIMIT 1")
      .get(userId, ts) as Record<string, unknown> | undefined;

    const startsAt = tailSub ? String(tailSub.expires_at) : ts;
    const willQueueAfterExisting = Boolean(tailSub);
    const months = billingCycle === "annual" ? 12 : 1;
    const expiresAt = addMonthsIso(startsAt, months);
    return { startsAt, expiresAt, willQueueAfterExisting, previousSubId: tailSub ? String(tailSub.id) : null };
  }

  function previewOrderCheckout(
    caller: AuthenticatedCaller,
    input: {
      orderType: OrderType;
      planId?: string;
      billingCycle?: BillingCycle;
      creditPackageId?: string;
    },
  ) {
    const ts = nowIso();
    const cfg = getChargilyRuntimeConfig();
    const settings = getSubscriptionSettings();

    if (!settings.subscriptionSystemEnabled) {
      throw new BillingError("Subscriptions are temporarily disabled by the administrator.", 403, "SUBSCRIPTION_SYSTEM_DISABLED");
    }

    if (input.orderType !== "subscription") {
      throw new BillingError(
        "Standalone Credits packs are disabled in Subscription System V2. Please choose a subscription plan.",
        400,
        "CREDITS_PURCHASE_DISABLED_IN_V2",
      );
    }

    return withImmediateTx(() => {
      const planRaw = db.prepare("SELECT * FROM subscription_plans WHERE (id = ? OR slug = ?) AND is_active = 1").get(
        input.planId || "",
        input.planId || "",
      ) as Record<string, unknown> | undefined;
      if (!planRaw) throw new BillingError("Selected subscription plan not found or inactive.", 404, "PLAN_NOT_FOUND");
      const plan = mapPlanRow(planRaw);
      const billingCycle: BillingCycle = input.billingCycle === "annual" ? "annual" : "monthly";
      const amountDzd = billingCycle === "annual" ? plan.annualPriceDzd : plan.monthlyPriceDzd;
      const monthlyQuota = billingCycle === "annual" ? plan.annualMonthlyQuota : plan.monthlyQuota;
      if (amountDzd <= 0) {
        throw new BillingError("Plan price must be greater than 0 DZD.", 400, "INVALID_PLAN_PRICE");
      }
      const timing = computeSubscriptionTimingPreview(caller.uid, billingCycle, ts);
      return {
        orderType: "subscription",
        plan,
        billingCycle,
        amountDzd,
        currency: "DZD",
        monthlyQuota,
        periodsCount: billingCycle === "annual" ? 12 : 1,
        startsAt: timing.startsAt,
        expiresAt: timing.expiresAt,
        willQueueAfterExisting: timing.willQueueAfterExisting,
        autoRenew: false,
        rolloverAllowed: false,
        chargilyMode: cfg.mode,
        chargilyConfigured: cfg.configured,
      };
    });
  }

  async function createPaymentCheckout(
    caller: AuthenticatedCaller,
    input: {
      orderType: OrderType;
      planId?: string;
      billingCycle?: BillingCycle;
      creditPackageId?: string;
      locale?: "ar" | "fr" | "en";
      appOrigin?: string;
    },
  ) {
    const cfg = getChargilyRuntimeConfig();
    if (cfg.isLiveKeyRejected) {
      throw new BillingError(
        "Chargily LIVE keys are rejected. Subscription System V2 is strictly locked to TEST MODE ONLY.",
        403,
        "CHARGILY_LIVE_MODE_LOCKED",
      );
    }
    if (!cfg.configured) {
      throw new BillingError(
        "Chargily Pay V2 TEST API key (CHARGILY_API_KEY) is not configured on the server.",
        503,
        "CHARGILY_NOT_CONFIGURED",
        { mode: cfg.mode },
      );
    }

    const preview = previewOrderCheckout(caller, input);
    const amountDzd = Number(preview.amountDzd);
    const orderId = makeId("ord");
    const ts = nowIso();

    const origin = (input.appOrigin || "http://localhost:3000").replace(/\/+$/, "");
    const successUrl = process.env.CHARGILY_SUCCESS_URL?.trim() || `${origin}/payments/success?orderId=${encodeURIComponent(orderId)}`;
    const failureUrl = process.env.CHARGILY_CANCEL_URL?.trim() || `${origin}/payments/cancel?orderId=${encodeURIComponent(orderId)}`;
    const webhookUrl = process.env.CHARGILY_WEBHOOK_URL?.trim() || (origin.startsWith("https://") ? `${origin}/api/webhooks/chargily` : undefined);
    const locale: "ar" | "fr" | "en" = input.locale === "fr" || input.locale === "en" ? input.locale : "ar";

    const description =
      input.orderType === "subscription"
        ? `Epigraphi DZ Subscription — ${(preview.plan as SubscriptionPlanRow).nameEn} (${preview.billingCycle})`
        : `Epigraphi DZ Credits — ${(preview.creditPackage as CreditPackageRow).nameEn}`;

    const metadata = {
      order_id: orderId,
      user_id: caller.uid,
      order_type: input.orderType,
      plan_id: input.orderType === "subscription" ? (preview.plan as SubscriptionPlanRow).id : "",
      billing_cycle: input.orderType === "subscription" ? String(preview.billingCycle) : "",
      credit_package_id: input.orderType === "credits" ? (preview.creditPackage as CreditPackageRow).id : "",
    };

    // Create order PENDING before calling Chargily so order_id always exists cleanly
    withImmediateTx(() => {
      db.prepare(`
        INSERT INTO payment_orders (
          id, user_id, user_email, order_type, plan_id, billing_cycle, credit_package_id,
          amount_dzd, currency, provider, mode, livemode, status,
          fulfillment_status, metadata_json, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'DZD', 'chargily_pay_v2', ?, ?, 'PENDING', 'pending', ?, ?, ?)
      `).run(
        orderId,
        caller.uid,
        caller.email,
        input.orderType,
        metadata.plan_id || null,
        metadata.billing_cycle || null,
        metadata.credit_package_id || null,
        amountDzd,
        cfg.mode,
        cfg.mode === "live" ? 1 : 0,
        JSON.stringify(metadata),
        ts,
        ts,
      );
      writeAuditLog(caller.uid, caller.email, caller.uid, "PAYMENT_ORDER_CREATED", "payment_order", orderId, {
        orderType: input.orderType,
        amountDzd,
        mode: cfg.mode,
      });
    });

    try {
      let checkoutResult: { id: string; checkoutUrl: string; livemode: boolean; paymentMethod?: string | null };

      if (options.chargilyCheckoutCreator) {
        checkoutResult = await options.chargilyCheckoutCreator({
          amount: amountDzd,
          currency: "dzd",
          successUrl,
          failureUrl,
          webhookEndpoint: webhookUrl,
          description,
          locale,
          metadata,
          mode: cfg.mode,
          apiKey: cfg.apiKey,
        });
      } else {
        const client = new ChargilyClient({ api_key: cfg.apiKey, mode: cfg.mode });
        const created = await client.createCheckout({
          amount: amountDzd,
          currency: "dzd",
          success_url: successUrl,
          failure_url: failureUrl,
          ...(webhookUrl ? { webhook_endpoint: webhookUrl } : {}),
          description,
          locale,
          metadata,
        });
        checkoutResult = {
          id: created.id,
          checkoutUrl: created.checkout_url,
          livemode: Boolean(created.livemode),
          paymentMethod: created.payment_method ?? null,
        };
      }

      withImmediateTx(() => {
        db.prepare(`
          UPDATE payment_orders
          SET chargily_checkout_id = ?, chargily_checkout_url = ?, payment_method = ?, updated_at = ?
          WHERE id = ?
        `).run(checkoutResult.id, checkoutResult.checkoutUrl, checkoutResult.paymentMethod ?? null, nowIso(), orderId);
      });

      const orderRow = db.prepare("SELECT * FROM payment_orders WHERE id = ?").get(orderId) as Record<string, unknown>;
      return {
        order: mapOrderRow(orderRow),
        checkoutUrl: checkoutResult.checkoutUrl,
        previewSummary: preview,
      };
    } catch (err) {
      withImmediateTx(() => {
        db.prepare(`
          UPDATE payment_orders
          SET status = 'FAILED', fulfillment_status = 'none', fulfillment_error = ?, updated_at = ?
          WHERE id = ?
        `).run(err instanceof Error ? err.message.slice(0, 400) : "Checkout creation failed", nowIso(), orderId);
      });
      throw new BillingError(
        err instanceof Error ? err.message : "Failed to create Chargily Pay checkout session.",
        502,
        "CHARGILY_CHECKOUT_FAILED",
      );
    }
  }

  function fulfillPaidOrderTx(orderRow: Record<string, unknown>, ts: string, actorId: string) {
    const orderId = String(orderRow.id);
    const userId = String(orderRow.user_id);
    const orderType = String(orderRow.order_type) as OrderType;

    if (String(orderRow.fulfillment_status) === "fulfilled") {
      return;
    }

    if (orderType === "subscription") {
      const planRaw = db.prepare("SELECT * FROM subscription_plans WHERE id = ?").get(String(orderRow.plan_id)) as Record<string, unknown> | undefined;
      if (!planRaw) {
        throw new Error(`Referenced subscription plan '${orderRow.plan_id}' missing during fulfillment`);
      }
      const plan = mapPlanRow(planRaw);
      const billingCycle: BillingCycle = orderRow.billing_cycle === "annual" ? "annual" : "monthly";
      const timing = computeSubscriptionTimingPreview(userId, billingCycle, ts);
      const subId = makeId("sub");
      const monthlyQuota = billingCycle === "annual" ? plan.annualMonthlyQuota : plan.monthlyQuota;
      const initialStatus: SubscriptionStatus = timing.willQueueAfterExisting ? "SCHEDULED" : "ACTIVE";
      const periodCount = billingCycle === "annual" ? 12 : 1;

      db.prepare(`
        INSERT INTO user_subscriptions (
          id, user_id, plan_id, billing_cycle, status, starts_at, expires_at,
          monthly_quota, auto_renew, next_subscription_id, payment_order_id, activated_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?, ?, ?)
      `).run(
        subId,
        userId,
        plan.id,
        billingCycle,
        initialStatus,
        timing.startsAt,
        timing.expiresAt,
        monthlyQuota,
        orderId,
        initialStatus === "ACTIVE" ? ts : null,
        ts,
        ts,
      );

      if (timing.previousSubId) {
        db.prepare("UPDATE user_subscriptions SET next_subscription_id = ?, updated_at = ? WHERE id = ?").run(
          subId,
          ts,
          timing.previousSubId,
        );
      }

      const insertPeriod = db.prepare(`
        INSERT INTO subscription_periods (
          id, subscription_id, user_id, period_index, starts_at, ends_at,
          quota_total, quota_used, quota_remaining, rollover_allowed, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?, ?)
      `);
      for (let i = 1; i <= periodCount; i++) {
        const pStart = addMonthsIso(timing.startsAt, i - 1);
        const pEnd = addMonthsIso(timing.startsAt, i);
        insertPeriod.run(makeId("per"), subId, userId, i, pStart, pEnd, monthlyQuota, monthlyQuota, ts, ts);
      }

      db.prepare("UPDATE payment_orders SET fulfillment_status = 'fulfilled', fulfillment_error = NULL, updated_at = ? WHERE id = ?").run(
        ts,
        orderId,
      );

      writeAuditLog(actorId, null, userId, initialStatus === "ACTIVE" ? "SUBSCRIPTION_ACTIVATED" : "SUBSCRIPTION_SCHEDULED", "user_subscription", subId, {
        orderId,
        planId: plan.id,
        billingCycle,
        startsAt: timing.startsAt,
        expiresAt: timing.expiresAt,
        monthlyQuota,
        periodCount,
      });

      createNotification(
        userId,
        "subscription_activated",
        initialStatus === "ACTIVE" ? "Subscription Activated" : "Renewal Scheduled",
        initialStatus === "ACTIVE"
          ? `Your ${plan.nameEn} (${billingCycle}) plan is now active until ${timing.expiresAt.slice(0, 10)}.`
          : `Your ${plan.nameEn} (${billingCycle}) renewal is scheduled to start on ${timing.startsAt.slice(0, 10)}.`,
        "/my-subscription",
      );
      return;
    }

    // Credits fulfillment
    const packRaw = db.prepare("SELECT * FROM credit_packages WHERE id = ?").get(String(orderRow.credit_package_id)) as Record<string, unknown> | undefined;
    if (!packRaw) {
      throw new Error(`Referenced credit package '${orderRow.credit_package_id}' missing during fulfillment`);
    }
    const pack = mapCreditPackRow(packRaw);
    const wallet = ensureCreditWalletRow(userId);
    const newBal = Number(wallet.purchased_balance) + pack.creditsAmount;
    const newTotalPurchased = Number(wallet.total_purchased) + pack.creditsAmount;

    db.prepare(`
      UPDATE credit_wallets SET purchased_balance = ?, total_purchased = ?, updated_at = ? WHERE user_id = ?
    `).run(newBal, newTotalPurchased, ts, userId);

    db.prepare(`
      INSERT INTO credit_transactions (id, user_id, wallet_source, tx_type, amount, balance_after, reference_type, reference_id, description, actor_id, created_at)
      VALUES (?, ?, 'purchased', 'purchase', ?, ?, 'payment_order', ?, ?, ?, ?)
    `).run(
      makeId("ctx"),
      userId,
      pack.creditsAmount,
      newBal,
      orderId,
      `Chargily purchase: +${pack.creditsAmount} credits (${pack.nameEn})`,
      actorId,
      ts,
    );

    db.prepare("UPDATE payment_orders SET fulfillment_status = 'fulfilled', fulfillment_error = NULL, updated_at = ? WHERE id = ?").run(
      ts,
      orderId,
    );

    writeAuditLog(actorId, null, userId, "CREDITS_CREDITED", "credit_wallet", userId, {
      orderId,
      packageId: pack.id,
      creditsAdded: pack.creditsAmount,
      balanceAfter: newBal,
    });

    createNotification(
      userId,
      "credits_purchased",
      "Credits Added",
      `+${pack.creditsAmount} commercial credits were added to your account via Chargily Pay.`,
      "/credits",
    );
  }

  function processChargilyWebhook(rawBody: Buffer | string, signatureHeader: string | undefined) {
    const cfg = getChargilyRuntimeConfig();
    if (cfg.isLiveKeyRejected) {
      throw new BillingError("Chargily LIVE keys are rejected in Subscription V2 TEST MODE ONLY.", 403, "CHARGILY_LIVE_MODE_LOCKED");
    }
    if (!cfg.apiKey) {
      throw new BillingError("Chargily API secret is not configured for webhook verification.", 503, "CHARGILY_NOT_CONFIGURED");
    }

    const rawBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, "utf8");
    if (!signatureHeader || !signatureHeader.trim()) {
      throw new BillingError("Missing Chargily signature header.", 400, "MISSING_SIGNATURE");
    }

    let sigOk = false;
    try {
      sigOk = verifySignature(rawBuf, signatureHeader.trim(), cfg.apiKey);
    } catch {
      sigOk = false;
    }

    let event: {
      id?: string;
      type?: string;
      livemode?: boolean;
      data?: {
        id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        payment_method?: string;
        metadata?: Record<string, unknown>;
      };
    };
    try {
      event = JSON.parse(rawBuf.toString("utf8"));
    } catch {
      throw new BillingError("Invalid webhook JSON body.", 400, "INVALID_JSON");
    }

    const eventId = String(event?.id || `evt_missing_${crypto.createHash("sha256").update(rawBuf).digest("hex").slice(0, 16)}`);
    const eventType = String(event?.type || "unknown");
    const checkoutData = event?.data || {};
    const checkoutId = checkoutData.id ? String(checkoutData.id) : null;
    const metaOrderId = checkoutData.metadata?.order_id ? String(checkoutData.metadata.order_id) : null;
    const eventLivemode = Boolean(event?.livemode);
    const eventAmount = typeof checkoutData.amount === "number" ? checkoutData.amount : null;
    const eventCurrency = checkoutData.currency ? String(checkoutData.currency) : null;
    const ts = nowIso();

    if (!sigOk) {
      withImmediateTx(() => {
        const dup = db.prepare("SELECT id FROM payment_events WHERE event_id = ?").get(eventId);
        if (!dup) {
          db.prepare(`
            INSERT INTO payment_events (id, event_id, provider, event_type, order_id, chargily_checkout_id, signature_valid, livemode, amount_dzd, currency, payload_json, processed, processing_error, created_at)
            VALUES (?, ?, 'chargily_pay_v2', ?, ?, ?, 0, ?, ?, ?, ?, 0, 'INVALID_SIGNATURE', ?)
          `).run(
            makeId("pevt"),
            eventId,
            eventType,
            metaOrderId,
            checkoutId,
            eventLivemode ? 1 : 0,
            eventAmount,
            eventCurrency,
            rawBuf.toString("utf8").slice(0, 32000),
            ts,
          );
        }
      });
      throw new BillingError("Invalid Chargily webhook signature.", 403, "INVALID_SIGNATURE");
    }

    return withImmediateTx(() => {
      const existingEvent = db.prepare("SELECT * FROM payment_events WHERE event_id = ?").get(eventId) as Record<string, unknown> | undefined;
      if (existingEvent && Number(existingEvent.processed) === 1) {
        return {
          ok: true,
          duplicate: true,
          orderId: existingEvent.order_id ? String(existingEvent.order_id) : metaOrderId,
          eventId,
        };
      }

      if (eventLivemode) {
        db.prepare(`
          INSERT OR IGNORE INTO payment_events (id, event_id, provider, event_type, order_id, chargily_checkout_id, signature_valid, livemode, amount_dzd, currency, payload_json, processed, processing_error, created_at)
          VALUES (?, ?, 'chargily_pay_v2', ?, ?, ?, 1, 1, ?, ?, ?, 0, 'CHARGILY_LIVE_MODE_LOCKED', ?)
        `).run(makeId("pevt"), eventId, eventType, metaOrderId, checkoutId, eventAmount, eventCurrency, rawBuf.toString("utf8").slice(0, 32000), ts);
        throw new BillingError("Live webhook events are locked while Chargily TEST MODE ONLY is enforced.", 403, "CHARGILY_LIVE_MODE_LOCKED");
      }

      const orderRow = (
        metaOrderId
          ? db.prepare("SELECT * FROM payment_orders WHERE id = ?").get(metaOrderId)
          : checkoutId
          ? db.prepare("SELECT * FROM payment_orders WHERE chargily_checkout_id = ?").get(checkoutId)
          : undefined
      ) as Record<string, unknown> | undefined;

      if (!orderRow) {
        db.prepare(`
          INSERT OR IGNORE INTO payment_events (id, event_id, provider, event_type, order_id, chargily_checkout_id, signature_valid, livemode, amount_dzd, currency, payload_json, processed, processing_error, created_at)
          VALUES (?, ?, 'chargily_pay_v2', ?, ?, ?, 1, ?, ?, ?, ?, 0, 'ORDER_NOT_FOUND', ?)
        `).run(makeId("pevt"), eventId, eventType, metaOrderId, checkoutId, eventLivemode ? 1 : 0, eventAmount, eventCurrency, rawBuf.toString("utf8").slice(0, 32000), ts);
        throw new BillingError("Payment order not found for webhook event.", 404, "ORDER_NOT_FOUND");
      }

      const orderId = String(orderRow.id);
      if (
        checkoutId &&
        orderRow.chargily_checkout_id &&
        String(orderRow.chargily_checkout_id) !== checkoutId
      ) {
        db.prepare(`
          INSERT OR IGNORE INTO payment_events (id, event_id, provider, event_type, order_id, chargily_checkout_id, signature_valid, livemode, amount_dzd, currency, payload_json, processed, processing_error, created_at)
          VALUES (?, ?, 'chargily_pay_v2', ?, ?, ?, 1, ?, ?, ?, ?, 0, 'CHECKOUT_ID_MISMATCH', ?)
        `).run(makeId("pevt"), eventId, eventType, orderId, checkoutId, eventLivemode ? 1 : 0, eventAmount, eventCurrency, rawBuf.toString("utf8").slice(0, 32000), ts);
        throw new BillingError("Webhook checkout_id does not match the recorded payment order.", 400, "CHECKOUT_ID_MISMATCH");
      }

      const orderModeLive = Boolean(Number(orderRow.livemode));
      if (eventLivemode !== orderModeLive) {
        db.prepare(`
          INSERT OR IGNORE INTO payment_events (id, event_id, provider, event_type, order_id, chargily_checkout_id, signature_valid, livemode, amount_dzd, currency, payload_json, processed, processing_error, created_at)
          VALUES (?, ?, 'chargily_pay_v2', ?, ?, ?, 1, ?, ?, ?, ?, 0, 'LIVEMODE_MISMATCH', ?)
        `).run(makeId("pevt"), eventId, eventType, orderId, checkoutId, eventLivemode ? 1 : 0, eventAmount, eventCurrency, rawBuf.toString("utf8").slice(0, 32000), ts);
        throw new BillingError("Webhook livemode flag does not match order mode.", 400, "LIVEMODE_MISMATCH");
      }

      if (eventType === "checkout.paid") {
        const expectedAmount = Number(orderRow.amount_dzd);
        const expectedCurrency = String(orderRow.currency || "DZD").toLowerCase();
        if (eventAmount === null || Number(eventAmount) !== expectedAmount) {
          db.prepare(`
            INSERT OR IGNORE INTO payment_events (id, event_id, provider, event_type, order_id, chargily_checkout_id, signature_valid, livemode, amount_dzd, currency, payload_json, processed, processing_error, created_at)
            VALUES (?, ?, 'chargily_pay_v2', ?, ?, ?, 1, ?, ?, ?, ?, 0, 'AMOUNT_MISMATCH', ?)
          `).run(makeId("pevt"), eventId, eventType, orderId, checkoutId, eventLivemode ? 1 : 0, eventAmount, eventCurrency, rawBuf.toString("utf8").slice(0, 32000), ts);
          throw new BillingError("Webhook amount does not match expected order amount.", 400, "AMOUNT_MISMATCH");
        }
        if (!eventCurrency || eventCurrency.toLowerCase() !== expectedCurrency) {
          db.prepare(`
            INSERT OR IGNORE INTO payment_events (id, event_id, provider, event_type, order_id, chargily_checkout_id, signature_valid, livemode, amount_dzd, currency, payload_json, processed, processing_error, created_at)
            VALUES (?, ?, 'chargily_pay_v2', ?, ?, ?, 1, ?, ?, ?, ?, 0, 'CURRENCY_MISMATCH', ?)
          `).run(makeId("pevt"), eventId, eventType, orderId, checkoutId, eventLivemode ? 1 : 0, eventAmount, eventCurrency, rawBuf.toString("utf8").slice(0, 32000), ts);
          throw new BillingError("Webhook currency does not match DZD.", 400, "CURRENCY_MISMATCH");
        }

        // Idempotent order update + atomic fulfillment
        if (String(orderRow.status) !== "PAID") {
          db.prepare(`
            UPDATE payment_orders
            SET status = 'PAID',
                payment_method = COALESCE(?, payment_method),
                paid_at = ?,
                updated_at = ?
            WHERE id = ?
          `).run(checkoutData.payment_method ? String(checkoutData.payment_method) : null, ts, ts, orderId);
        }

        const refreshedOrder = db.prepare("SELECT * FROM payment_orders WHERE id = ?").get(orderId) as Record<string, unknown>;
        try {
          fulfillPaidOrderTx(refreshedOrder, ts, "webhook:chargily");
        } catch (fulfillErr) {
          const errStr = fulfillErr instanceof Error ? fulfillErr.message.slice(0, 400) : "Fulfillment error";
          db.prepare(`
            UPDATE payment_orders SET fulfillment_status = 'needs_reconciliation', fulfillment_error = ?, updated_at = ? WHERE id = ?
          `).run(errStr, ts, orderId);
          db.prepare(`
            INSERT OR REPLACE INTO payment_events (id, event_id, provider, event_type, order_id, chargily_checkout_id, signature_valid, livemode, amount_dzd, currency, payload_json, processed, processing_error, created_at)
            VALUES (?, ?, 'chargily_pay_v2', ?, ?, ?, 1, ?, ?, ?, ?, 0, ?, ?)
          `).run(makeId("pevt"), eventId, eventType, orderId, checkoutId, eventLivemode ? 1 : 0, eventAmount, eventCurrency, rawBuf.toString("utf8").slice(0, 32000), errStr, ts);
          return { ok: true, status: "PAID_NEEDS_RECONCILIATION", orderId, eventId };
        }

        db.prepare(`
          INSERT OR REPLACE INTO payment_events (id, event_id, provider, event_type, order_id, chargily_checkout_id, signature_valid, livemode, amount_dzd, currency, payload_json, processed, processing_error, created_at)
          VALUES (?, ?, 'chargily_pay_v2', ?, ?, ?, 1, ?, ?, ?, ?, 1, NULL, ?)
        `).run(makeId("pevt"), eventId, eventType, orderId, checkoutId, eventLivemode ? 1 : 0, eventAmount, eventCurrency, rawBuf.toString("utf8").slice(0, 32000), ts);

        return { ok: true, status: "PAID", orderId, eventId };
      }

      // Non-paid events
      const mappedStatus: PaymentOrderStatus =
        eventType === "checkout.failed"
          ? "FAILED"
          : eventType === "checkout.canceled" || eventType === "checkout.cancelled"
          ? "CANCELLED"
          : eventType === "checkout.expired"
          ? "EXPIRED"
          : (String(orderRow.status) as PaymentOrderStatus);

      if (String(orderRow.status) === "PENDING" && mappedStatus !== "PENDING") {
        db.prepare(`
          UPDATE payment_orders SET status = ?, fulfillment_status = 'none', updated_at = ? WHERE id = ?
        `).run(mappedStatus, ts, orderId);
      }

      db.prepare(`
        INSERT OR REPLACE INTO payment_events (id, event_id, provider, event_type, order_id, chargily_checkout_id, signature_valid, livemode, amount_dzd, currency, payload_json, processed, processing_error, created_at)
        VALUES (?, ?, 'chargily_pay_v2', ?, ?, ?, 1, ?, ?, ?, ?, 1, NULL, ?)
      `).run(makeId("pevt"), eventId, eventType, orderId, checkoutId, eventLivemode ? 1 : 0, eventAmount, eventCurrency, rawBuf.toString("utf8").slice(0, 32000), ts);

      return { ok: true, status: mappedStatus, orderId, eventId };
    });
  }

  function mapOrderRow(r: Record<string, unknown>) {
    return {
      id: String(r.id),
      userId: String(r.user_id),
      userEmail: r.user_email ? String(r.user_email) : null,
      orderType: String(r.order_type) as OrderType,
      planId: r.plan_id ? String(r.plan_id) : null,
      billingCycle: r.billing_cycle ? String(r.billing_cycle) : null,
      creditPackageId: r.credit_package_id ? String(r.credit_package_id) : null,
      amountDzd: Number(r.amount_dzd),
      currency: String(r.currency),
      provider: String(r.provider),
      mode: String(r.mode) as "test" | "live",
      livemode: Boolean(Number(r.livemode)),
      status: String(r.status) as PaymentOrderStatus,
      chargilyCheckoutId: r.chargily_checkout_id ? String(r.chargily_checkout_id) : null,
      chargilyCheckoutUrl: r.chargily_checkout_url ? String(r.chargily_checkout_url) : null,
      paymentMethod: r.payment_method ? String(r.payment_method) : null,
      fulfillmentStatus: String(r.fulfillment_status),
      fulfillmentError: r.fulfillment_error ? String(r.fulfillment_error) : null,
      paidAt: r.paid_at ? String(r.paid_at) : null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  }

  function getOrderStatusForUser(caller: AuthenticatedCaller, orderId: string) {
    const row = db.prepare("SELECT * FROM payment_orders WHERE id = ?").get(orderId) as Record<string, unknown> | undefined;
    if (!row) throw new BillingError("Order not found.", 404, "ORDER_NOT_FOUND");
    if (String(row.user_id) !== caller.uid && !caller.isAdmin) {
      throw new BillingError("Forbidden order access.", 403, "FORBIDDEN");
    }
    return mapOrderRow(row);
  }

  function listUserPaymentOrders(userId: string) {
    const rows = db.prepare("SELECT * FROM payment_orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 100").all(userId) as Array<Record<string, unknown>>;
    return rows.map(mapOrderRow);
  }

  function listUserCreditTransactions(userId: string) {
    return db
      .prepare("SELECT * FROM credit_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 120")
      .all(userId)
      .map((r: Record<string, unknown>) => ({
        id: String(r.id),
        userId: String(r.user_id),
        walletSource: String(r.wallet_source),
        txType: String(r.tx_type),
        amount: Number(r.amount),
        balanceAfter: Number(r.balance_after),
        referenceType: String(r.reference_type),
        referenceId: r.reference_id ? String(r.reference_id) : null,
        description: String(r.description),
        actorId: r.actor_id ? String(r.actor_id) : null,
        createdAt: String(r.created_at),
      }));
  }

  function listUserTranslationUsage(userId: string) {
    return db
      .prepare("SELECT id, user_id, endpoint, entitlement_source, subscription_id, period_id, status, scan_reference, error_message, created_at, updated_at FROM translation_reservations WHERE user_id = ? ORDER BY created_at DESC LIMIT 100")
      .all(userId)
      .map((r: Record<string, unknown>) => ({
        id: String(r.id),
        userId: String(r.user_id),
        endpoint: String(r.endpoint),
        entitlementSource: String(r.entitlement_source),
        subscriptionId: r.subscription_id ? String(r.subscription_id) : null,
        periodId: r.period_id ? String(r.period_id) : null,
        status: String(r.status),
        scanReference: r.scan_reference ? String(r.scan_reference) : null,
        errorMessage: r.error_message ? String(r.error_message) : null,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      }));
  }

  function listUserNotifications(userId: string) {
    return db
      .prepare("SELECT * FROM billing_notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 40")
      .all(userId)
      .map((r: Record<string, unknown>) => ({
        id: String(r.id),
        userId: String(r.user_id),
        type: String(r.type),
        title: String(r.title),
        body: String(r.body),
        targetPath: String(r.target_path),
        read: Boolean(Number(r.read)),
        createdAt: String(r.created_at),
      }));
  }

  function markNotificationRead(userId: string, notificationId: string) {
    db.prepare("UPDATE billing_notifications SET read = 1 WHERE id = ? AND user_id = ?").run(notificationId, userId);
  }

  function reconcileOrderAdmin(actor: AuthenticatedCaller, orderId: string) {
    if (!actor.isAdmin) throw new BillingError("Admin access required.", 403, "ADMIN_REQUIRED");
    return withImmediateTx(() => {
      const orderRow = db.prepare("SELECT * FROM payment_orders WHERE id = ?").get(orderId) as Record<string, unknown> | undefined;
      if (!orderRow) throw new BillingError("Order not found.", 404, "ORDER_NOT_FOUND");
      if (String(orderRow.status) !== "PAID") {
        throw new BillingError("Only PAID orders can be reconciled.", 400, "ORDER_NOT_PAID");
      }
      fulfillPaidOrderTx(orderRow, nowIso(), `admin:${actor.uid}`);
      const updated = db.prepare("SELECT * FROM payment_orders WHERE id = ?").get(orderId) as Record<string, unknown>;
      return mapOrderRow(updated);
    });
  }

  function adjustCreditsAdmin(actor: AuthenticatedCaller, targetUserId: string, amountDelta: number, reason: string): CreditWalletSummary {
    if (!actor.isAdmin) throw new BillingError("Admin access required.", 403, "ADMIN_REQUIRED");
    const cleanReason = String(reason || "").trim();
    if (cleanReason.length < 4) {
      throw new BillingError("Audit reason (min 4 chars) is required for any credit adjustment.", 400, "REASON_REQUIRED");
    }
    const delta = Math.round(Number(amountDelta));
    if (!Number.isFinite(delta) || delta === 0) {
      throw new BillingError("Non-zero integer amountDelta is required.", 400, "INVALID_DELTA");
    }

    return withImmediateTx(() => {
      const ts = nowIso();
      const wallet = ensureCreditWalletRow(targetUserId);
      const currentPurchased = Number(wallet.purchased_balance);
      const newPurchased = currentPurchased + delta;
      if (newPurchased < 0) {
        throw new BillingError("Adjustment would produce negative purchased balance.", 400, "NEGATIVE_BALANCE_DISALLOWED");
      }
      const newTotalPurchased = delta > 0 ? Number(wallet.total_purchased) + delta : Number(wallet.total_purchased);

      db.prepare(`
        UPDATE credit_wallets SET purchased_balance = ?, total_purchased = ?, updated_at = ? WHERE user_id = ?
      `).run(newPurchased, newTotalPurchased, ts, targetUserId);

      const txId = makeId("ctx");
      db.prepare(`
        INSERT INTO credit_transactions (id, user_id, wallet_source, tx_type, amount, balance_after, reference_type, reference_id, description, actor_id, created_at)
        VALUES (?, ?, 'purchased', 'admin_adjustment', ?, ?, 'admin_adjustment', ?, ?, ?, ?)
      `).run(txId, targetUserId, delta, newPurchased, actor.uid, `Admin adjustment: ${cleanReason}`, actor.uid, ts);

      writeAuditLog(actor.uid, actor.email, targetUserId, "ADMIN_CREDITS_ADJUSTMENT", "credit_wallet", targetUserId, {
        delta,
        balanceAfter: newPurchased,
        reason: cleanReason,
      });

      const overview = getUserOverview(targetUserId);
      return overview.wallet;
    });
  }

  function getAdminDashboardData() {
    const ts = nowIso();
    const plans = listPlans(true);
    const creditPackages = listCreditPackages(true);

    const userIds = db
      .prepare("SELECT DISTINCT user_id FROM user_subscriptions UNION SELECT DISTINCT user_id FROM free_trial_usage")
      .all() as Array<{ user_id: string }>;
    for (const u of userIds) {
      refreshSubscriptionStatesForUser(u.user_id, ts);
    }

    const subRows = db
      .prepare(`
        SELECT us.*, sp.slug as plan_slug, sp.name_ar as plan_name_ar, sp.name_fr as plan_name_fr, sp.name_en as plan_name_en
        FROM user_subscriptions us
        JOIN subscription_plans sp ON sp.id = us.plan_id
        ORDER BY us.created_at DESC
        LIMIT 200
      `)
      .all() as Array<Record<string, unknown>>;

    const subscriptions: UserSubscriptionRow[] = subRows.map((r) => {
      const periods = (
        db.prepare("SELECT * FROM subscription_periods WHERE subscription_id = ? ORDER BY period_index ASC").all(String(r.id)) as Array<Record<string, unknown>>
      ).map(mapPeriodRow);
      const currentPeriod = periods.find((p) => p.startsAt <= ts && p.endsAt > ts) ?? null;
      const expiresAt = String(r.expires_at);
      const nextQuotaResetAt = currentPeriod && currentPeriod.endsAt < expiresAt ? currentPeriod.endsAt : null;
      return {
        id: String(r.id),
        userId: String(r.user_id),
        planId: String(r.plan_id),
        planSlug: String(r.plan_slug),
        planNameAr: String(r.plan_name_ar),
        planNameFr: String(r.plan_name_fr),
        planNameEn: String(r.plan_name_en),
        billingCycle: r.billing_cycle as BillingCycle,
        status: r.status as SubscriptionStatus,
        startsAt: String(r.starts_at),
        expiresAt,
        monthlyQuota: Number(r.monthly_quota),
        autoRenew: Boolean(Number(r.auto_renew)),
        nextSubscriptionId: r.next_subscription_id ? String(r.next_subscription_id) : null,
        paymentOrderId: r.payment_order_id ? String(r.payment_order_id) : null,
        activatedAt: r.activated_at ? String(r.activated_at) : null,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
        nextQuotaResetAt,
        currentPeriod,
        periods,
      };
    });

    const freeTrials = db.prepare("SELECT * FROM free_trial_usage ORDER BY updated_at DESC LIMIT 200").all() as Array<Record<string, unknown>>;
    const wallets = db.prepare("SELECT * FROM credit_wallets ORDER BY updated_at DESC LIMIT 200").all() as Array<Record<string, unknown>>;
    const paymentOrders = (db.prepare("SELECT * FROM payment_orders ORDER BY created_at DESC LIMIT 200").all() as Array<Record<string, unknown>>).map(mapOrderRow);
    const paymentEvents = db.prepare("SELECT * FROM payment_events ORDER BY created_at DESC LIMIT 200").all() as Array<Record<string, unknown>>;
    const auditLogs = db.prepare("SELECT * FROM subscription_audit_logs ORDER BY created_at DESC LIMIT 200").all() as Array<Record<string, unknown>>;
    const settings = getSubscriptionSettings();

    // Strict revenue rule: TEST payments NEVER count in live confirmed revenue!
    let confirmedLiveRevenueDzd = 0;
    let confirmedLiveOrdersCount = 0;
    let testModeVolumeDzd = 0;
    let testModePaidOrdersCount = 0;
    let pendingOrdersCount = 0;
    let failedOrCancelledCount = 0;
    let needsReconciliationCount = 0;

    for (const o of paymentOrders) {
      if (o.status === "PAID") {
        if (o.livemode) {
          confirmedLiveRevenueDzd += o.amountDzd;
          confirmedLiveOrdersCount += 1;
        } else {
          testModeVolumeDzd += o.amountDzd;
          testModePaidOrdersCount += 1;
        }
        if (o.fulfillmentStatus === "needs_reconciliation") {
          needsReconciliationCount += 1;
        }
      } else if (o.status === "PENDING") {
        pendingOrdersCount += 1;
      } else if (o.status === "FAILED" || o.status === "CANCELLED" || o.status === "EXPIRED") {
        failedOrCancelledCount += 1;
      }
    }

    return {
      plans,
      creditPackages,
      subscriptions,
      freeTrials,
      wallets,
      paymentOrders,
      paymentEvents,
      auditLogs,
      settings,
      revenueSummary: {
        confirmedLiveRevenueDzd,
        confirmedLiveOrdersCount,
        testModeVolumeDzd,
        testModePaidOrdersCount,
        pendingOrdersCount,
        failedOrCancelledCount,
        needsReconciliationCount,
      },
    };
  }

  return {
    db,
    nowIso,
    getChargilyRuntimeConfig,
    getSubscriptionSettings,
    updateSubscriptionSettingsAdmin,
    verifyCaller,
    requireAuthMiddleware,
    requireAdminMiddleware,
    listPlans,
    upsertPlanAdmin,
    listCreditPackages,
    upsertCreditPackageAdmin,
    getUserOverview,
    reserveTranslationEntitlement,
    confirmTranslationReservation,
    failTranslationReservation,
    createPaymentCheckout,
    previewOrderCheckout,
    processChargilyWebhook,
    getOrderStatusForUser,
    listUserPaymentOrders,
    listUserCreditTransactions,
    listUserTranslationUsage,
    listUserNotifications,
    markNotificationRead,
    reconcileOrderAdmin,
    adjustCreditsAdmin,
    getAdminDashboardData,
  };
}
