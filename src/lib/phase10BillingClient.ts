import { auth } from "@/lib/firebase";
import { getSupabaseAccessToken } from "@/lib/supabaseAuth";
import { EpigraphiApiError } from "@/lib/epigraphiApi";
import type { Language } from "@/i18n/translations";

export type FreeTrialStatus =
  | "FREE_TRIAL_AVAILABLE"
  | "FREE_TRIAL_PROCESSING"
  | "FREE_TRIAL_USED"
  | "FREE_TRIAL_FAILED";

export type SubscriptionStatus = "ACTIVE" | "EXPIRED" | "SCHEDULED" | "CANCELLED";
export type BillingCycle = "monthly" | "annual";
export type PaymentOrderStatus = "PENDING" | "PAID" | "FAILED" | "CANCELLED" | "EXPIRED" | "REFUNDED";

export interface SubscriptionPlanDTO {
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

export interface SubscriptionSettingsDTO {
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

export interface CreditPackageDTO {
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

export interface SubscriptionPeriodDTO {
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

export interface UserSubscriptionDTO {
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
  currentPeriod: SubscriptionPeriodDTO | null;
  periods: SubscriptionPeriodDTO[];
}

export interface CreditWalletDTO {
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

export interface EntitlementOverviewDTO {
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
  activeSubscription: UserSubscriptionDTO | null;
  scheduledSubscriptions: UserSubscriptionDTO[];
  latestExpiredSubscription: UserSubscriptionDTO | null;
  allSubscriptions: UserSubscriptionDTO[];
  wallet: CreditWalletDTO;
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
  settings?: SubscriptionSettingsDTO;
}

export interface PaymentOrderDTO {
  id: string;
  userId: string;
  userEmail: string | null;
  orderType: "subscription" | "credits";
  planId: string | null;
  billingCycle: BillingCycle | null;
  creditPackageId: string | null;
  amountDzd: number;
  currency: string;
  provider: string;
  mode: "test" | "live";
  livemode: boolean;
  status: PaymentOrderStatus;
  chargilyCheckoutId: string | null;
  chargilyCheckoutUrl: string | null;
  paymentMethod: string | null;
  fulfillmentStatus: "pending" | "fulfilled" | "needs_reconciliation" | "none";
  fulfillmentError: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreditTransactionDTO {
  id: string;
  userId: string;
  walletSource: "purchased" | "promo" | "subscription_quota" | "free_trial";
  txType: "purchase" | "promo_grant" | "consume" | "reserve" | "refund" | "admin_adjustment" | "expire";
  amount: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string | null;
  description: string;
  actorId: string | null;
  createdAt: string;
}

export interface TranslationUsageDTO {
  id: string;
  userId: string;
  endpoint: string;
  entitlementSource: "free_trial" | "subscription_period" | "purchased_credits";
  subscriptionId: string | null;
  periodId: string | null;
  status: "PROCESSING" | "CONFIRMED" | "RELEASED" | "FAILED";
  scanReference: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BillingNotificationDTO {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  targetPath: string;
  read: boolean;
  createdAt: string;
}

export interface CheckoutPreviewDTO {
  orderType: "subscription" | "credits";
  plan?: SubscriptionPlanDTO;
  billingCycle?: BillingCycle;
  creditPackage?: CreditPackageDTO;
  amountDzd: number;
  currency: "DZD";
  monthlyQuota?: number;
  periodsCount?: number;
  startsAt?: string;
  expiresAt?: string;
  willQueueAfterExisting?: boolean;
  creditsAmount?: number;
  expiresAfterDays?: number | null;
  hasActiveSubscription?: boolean;
  autoRenew: boolean;
  rolloverAllowed?: boolean;
  chargilyMode: "test" | "live";
  chargilyConfigured: boolean;
}

export interface AdminBillingDashboardDTO {
  plans: SubscriptionPlanDTO[];
  creditPackages: CreditPackageDTO[];
  subscriptions: UserSubscriptionDTO[];
  freeTrials: Array<Record<string, unknown>>;
  wallets: Array<Record<string, unknown>>;
  paymentOrders: PaymentOrderDTO[];
  paymentEvents: Array<Record<string, unknown>>;
  auditLogs: Array<Record<string, unknown>>;
  settings?: SubscriptionSettingsDTO;
  revenueSummary: {
    confirmedLiveRevenueDzd: number;
    confirmedLiveOrdersCount: number;
    testModeVolumeDzd: number;
    testModePaidOrdersCount: number;
    pendingOrdersCount: number;
    failedOrCancelledCount: number;
    needsReconciliationCount: number;
  };
}

async function authHeaders(includeJson = false): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (includeJson) {
    headers["Content-Type"] = "application/json";
  }
  try {
    const supabaseToken = await getSupabaseAccessToken();
    if (supabaseToken) {
      headers["Authorization"] = `Bearer ${supabaseToken}`;
      return headers;
    }
    const token = await auth?.currentUser?.getIdToken();
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
  } catch {
    // ignore when auth isn't initialized in isolated unit tests
  }
  return headers;
}

async function billingFetch<T>(url: string, init: RequestInit = {}, requireAuth = true): Promise<T> {
  const baseHeaders = requireAuth
    ? await authHeaders(Boolean(init.body))
    : init.body
    ? { "Content-Type": "application/json" }
    : {};

  const res = await fetch(url, {
    ...init,
    headers: {
      ...baseHeaders,
      ...(init.headers as Record<string, string> | undefined),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new EpigraphiApiError(
      data?.error || `HTTP ${res.status}`,
      res.status,
      data?.code || "BILLING_ERROR",
    );
  }
  return data as T;
}

export function getBillingPlans(): Promise<{ plans: SubscriptionPlanDTO[] }> {
  return billingFetch("/api/billing/plans", {}, false);
}

export function getBillingSettings(): Promise<{
  settings: SubscriptionSettingsDTO;
  chargilyMode: "test" | "live";
  chargilyConfigured: boolean;
  liveModeDisabled: boolean;
}> {
  return billingFetch("/api/billing/settings", {}, false);
}

export function getCreditPackages(): Promise<{ packages: CreditPackageDTO[] }> {
  return billingFetch("/api/billing/credit-packages", {}, false);
}

export function getBillingOverview(): Promise<EntitlementOverviewDTO> {
  return billingFetch("/api/billing/overview");
}

export function getUserPaymentOrders(): Promise<{ orders: PaymentOrderDTO[] }> {
  return billingFetch("/api/billing/orders");
}

export function getPaymentOrderStatus(orderId: string): Promise<{ order: PaymentOrderDTO }> {
  return billingFetch(`/api/billing/orders/${encodeURIComponent(orderId)}`);
}

export function getCreditTransactions(): Promise<{ transactions: CreditTransactionDTO[] }> {
  return billingFetch("/api/billing/transactions");
}

export function getTranslationUsage(): Promise<{ usage: TranslationUsageDTO[] }> {
  return billingFetch("/api/billing/usage");
}

export function getBillingNotifications(): Promise<{ notifications: BillingNotificationDTO[] }> {
  return billingFetch("/api/billing/notifications");
}

export function markBillingNotificationRead(id: string): Promise<{ ok: boolean }> {
  return billingFetch(`/api/billing/notifications/${encodeURIComponent(id)}/read`, { method: "POST" });
}

export function previewBillingCheckout(payload: {
  orderType: "subscription" | "credits";
  planId?: string;
  billingCycle?: BillingCycle;
  creditPackageId?: string;
}): Promise<CheckoutPreviewDTO> {
  return billingFetch("/api/billing/preview", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function createChargilyCheckout(payload: {
  orderType: "subscription" | "credits";
  planId?: string;
  billingCycle?: BillingCycle;
  creditPackageId?: string;
  locale?: Language;
}): Promise<{
  order: PaymentOrderDTO;
  checkoutUrl: string;
  previewSummary: CheckoutPreviewDTO;
}> {
  return billingFetch("/api/billing/checkout", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// Admin APIs
export function getAdminBillingDashboard(): Promise<AdminBillingDashboardDTO> {
  return billingFetch("/api/admin/billing/dashboard");
}

export function getAdminSubscriptionSettings(): Promise<{ settings: SubscriptionSettingsDTO }> {
  return billingFetch("/api/admin/billing/settings");
}

export function updateAdminSubscriptionSettings(payload: {
  trialEnabled?: boolean;
  trialTranslationCount?: number;
  subscriptionSystemEnabled?: boolean;
}): Promise<{ settings: SubscriptionSettingsDTO }> {
  return billingFetch("/api/admin/billing/settings", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function upsertAdminBillingPlan(payload: Partial<SubscriptionPlanDTO>): Promise<{ plan: SubscriptionPlanDTO }> {
  return billingFetch("/api/admin/billing/plans", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function upsertAdminCreditPackage(payload: Partial<CreditPackageDTO>): Promise<{ creditPackage: CreditPackageDTO }> {
  return billingFetch("/api/admin/billing/credit-packages", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function reconcileOrderAdmin(orderId: string): Promise<{ order: PaymentOrderDTO }> {
  return billingFetch(`/api/admin/billing/orders/${encodeURIComponent(orderId)}/reconcile`, {
    method: "POST",
  });
}

export function adjustUserCreditsAdmin(payload: {
  targetUserId: string;
  amountDelta: number;
  reason: string;
}): Promise<{ wallet: CreditWalletDTO }> {
  return billingFetch("/api/admin/billing/credits/adjust", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function formatEntitlementError(err: unknown, lang: Language): { message: string; code: string; actionPath: "/subscriptions" | null } {
  const code = err instanceof EpigraphiApiError ? err.code : "ERROR";
  if (code === "SUBSCRIPTION_QUOTA_EXHAUSTED" || code === "QUOTA_AND_CREDITS_EXHAUSTED") {
    return {
      code,
      actionPath: "/subscriptions",
      message:
        lang === "ar"
          ? "استنفدت حصة الترجمات المسموح بها لهذا الشهر في باقتك الحالية. يرجى ترقية باقتك أو انتظار دورة التجديد الشهرية القادمة."
          : lang === "fr"
          ? "Vous avez épuisé votre quota mensuel de traductions. Passez à une offre supérieure ou attendez la prochaine période mensuelle."
          : "You have exhausted your monthly translation quota. Upgrade your plan or wait for the next monthly quota cycle.",
    };
  }
  if (code === "SUBSCRIPTION_EXPIRED" || code === "CREDITS_FROZEN_SUBSCRIPTION_EXPIRED") {
    return {
      code,
      actionPath: "/subscriptions",
      message:
        lang === "ar"
          ? "انتهت صلاحية اشتراكك الحالي. اختر إحدى باقات Epigraphi DZ لتجديد الوصول إلى الترجمة العلمية."
          : lang === "fr"
          ? "Votre abonnement a expiré. Choisissez un plan Epigraphi DZ pour reprendre vos traductions scientifiques."
          : "Your subscription has expired. Choose an Epigraphi DZ plan to continue scholarly translations.",
    };
  }
  if (code === "FREE_TRIAL_USED_SUBSCRIPTION_REQUIRED") {
    return {
      code,
      actionPath: "/subscriptions",
      message:
        lang === "ar"
          ? "لقد استخدمت ترجمتك المجانية. اختر إحدى باقات Epigraphi DZ لمواصلة الاستفادة من الترجمة العلمية."
          : lang === "fr"
          ? "Vous avez utilisé votre traduction gratuite. Choisissez l'une des offres Epigraphi DZ pour continuer la traduction scientifique."
          : "You have used your free translation. Choose one of the Epigraphi DZ plans to continue scientific translation.",
    };
  }
  if (code === "TRIAL_DISABLED_SUBSCRIPTION_REQUIRED") {
    return {
      code,
      actionPath: "/subscriptions",
      message:
        lang === "ar"
          ? "الترجمة التجريبية المجانية متوقفة حالياً. اختر إحدى باقات Epigraphi DZ للبدء في الترجمة العلمية."
          : lang === "fr"
          ? "L'essai gratuit est actuellement désactivé. Choisissez un abonnement Epigraphi DZ pour commencer."
          : "Free trial translations are currently disabled. Choose an Epigraphi DZ plan to start translating.",
    };
  }
  if (code === "TRIAL_IN_PROGRESS") {
    return {
      code,
      actionPath: null,
      message:
        lang === "ar"
          ? "ترجمتك المجانية قيد المعالجة الآن. يُرجى الانتظار حتى تكتمل."
          : lang === "fr"
          ? "Votre traduction gratuite est en cours de traitement. Veuillez patienter."
          : "Your free trial translation is currently processing. Please wait for it to finish.",
    };
  }
  if (code === "CHARGILY_LIVE_MODE_LOCKED") {
    return {
      code,
      actionPath: null,
      message:
        lang === "ar"
          ? "نظام الدفع Chargily Pay مقفول حصرياً في وضع الاختبار (TEST MODE ONLY) ولا يقبل مفاتيح الإنتاج الحقيقية."
          : lang === "fr"
          ? "Chargily Pay est verrouillé exclusivement en mode TEST (TEST MODE ONLY)."
          : "Chargily Pay is locked strictly to TEST MODE ONLY.",
    };
  }
  if (code === "CHARGILY_NOT_CONFIGURED") {
    return {
      code,
      actionPath: null,
      message:
        lang === "ar"
          ? "مفتاح Chargily Pay (وضع الاختبار) غير مُعدّ على الخادم بعد (CHARGILY_API_KEY)."
          : lang === "fr"
          ? "La clé serveur Chargily Pay Test (CHARGILY_API_KEY) n'est pas configurée."
          : "Server Chargily Pay TEST key (CHARGILY_API_KEY) is not configured yet.",
    };
  }
  if (code === "CHARGILY_CHECKOUT_FAILED") {
    return {
      code,
      actionPath: null,
      message:
        lang === "ar"
          ? "تعذر الاتصال ببوابة Chargily Pay لإنشاء جلسة الدفع التجريبية. حاول مرة أخرى لاحقاً."
          : lang === "fr"
          ? "Impossible de contacter Chargily Pay pour créer la session de paiement test. Veuillez réessayer."
          : "Could not reach Chargily Pay to create the test checkout session. Please try again later.",
    };
  }
  if (code === "SUBSCRIPTION_SYSTEM_DISABLED") {
    return {
      code,
      actionPath: null,
      message:
        lang === "ar"
          ? "الاشتراكات متوقفة مؤقتاً من طرف الإدارة."
          : lang === "fr"
          ? "Les abonnements sont temporairement désactivés par l'administration."
          : "Subscriptions are temporarily paused by the administrator.",
    };
  }
  if (code === "NETWORK_ERROR" || code === "RESPONSE_READ_ERROR") {
    return {
      code,
      actionPath: null,
      message:
        lang === "ar"
          ? "انقطع الاتصال بالشبكة أثناء تحليل النقش. تم الحفاظ على صورتك الأصلية ويمكنك إعادة المحاولة."
          : lang === "fr"
          ? "Connexion réseau interrompue pendant l'analyse. Votre image est conservée — veuillez réessayer."
          : "Network connection interrupted during analysis. Your image is preserved — please retry.",
    };
  }
  if (
    code === "EMPTY_API_RESPONSE" ||
    code === "INVALID_JSON_RESPONSE" ||
    code === "INVALID_API_RESPONSE" ||
    code === "INVALID_DETECTION_JSON" ||
    code === "EMPTY_MODEL_RESPONSE" ||
    code === "DETECTION_OBJECT_MISSING" ||
    code === "ANALYSIS_OBJECT_MISSING" ||
    code === "DETECTION_SCHEMA_INVALID" ||
    code === "ANALYSIS_SCHEMA_INVALID" ||
    code === "INSCRIPTION_DETECTED_FLAG_MISSING" ||
    code === "DETECTION_UNAVAILABLE"
  ) {
    return {
      code,
      actionPath: null,
      message:
        lang === "ar"
          ? "نتيجة مرحلة الكشف غير متاحة أو غير مكتملة (لم تُرفض الصورة كحجر فارغ وتمت حماية رصيدك). يمكنك إعادة المحاولة الآن."
          : lang === "fr"
          ? "Résultat de détection indisponible ou incomplet (l'image n'a pas été rejetée et votre quota est protégé). Veuillez réessayer."
          : "Detection result is unavailable or incomplete (the image was not falsely rejected and quota is protected). Please retry.",
    };
  }
  if (code === "STAGE3_INTERPRETATION_FAILED") {
    return {
      code,
      actionPath: null,
      message:
        lang === "ar"
          ? "تم استخراج النص الأولي بنجاح ولكن تعثرت مرحلة الترجمة والتفسير العلمي — تم استرجاع الحصة وحفظ القراءة الأولية، ويمكنك إعادة المحاولة."
          : lang === "fr"
          ? "L'OCR initial a réussi mais l'étape d'interprétation scientifique a échoué — quota remboursé et lecture conservée."
          : "Initial OCR succeeded but Stage 3 scientific interpretation failed — quota was refunded and your partial reading is preserved.",
    };
  }
  return {
    code,
    actionPath: null,
    message: err instanceof Error ? err.message : "Operation failed",
  };
}
