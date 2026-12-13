import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { createApp } from "../../server";
import {
  CHARGILY_LIVE_ENABLED,
  CHARGILY_MODE,
  LIVE_PAYMENT_ACTIVATION_APPROVED,
  createPhase10BillingEngine,
  type AuthenticatedCaller,
} from "../../server/phase10Billing";
import { LanguageProvider } from "@/i18n/LanguageContext";
import { EpigraphiApiError } from "@/lib/epigraphiApi";
import { formatEntitlementError } from "@/lib/phase10BillingClient";
import SubscriptionsPage from "@/pages/SubscriptionsPage";
import MySubscriptionPage from "@/pages/MySubscriptionPage";

const TEST_SECRET = "test_sk_v2_lock_2026";

function signPayload(buf: Buffer, secret = TEST_SECRET): string {
  return crypto.createHmac("sha256", secret).update(buf).digest("hex");
}

function makeFakeAi() {
  return {
    models: {
      generateContent: async () => ({
        text: JSON.stringify({
          fragmentId: "EP-V2-TEST-1",
          writingSystem: "Latin",
          languageDetected: "Latin",
          scriptType: "Monumental",
          estimatedPeriod: "2nd CE",
          provinceOrRegion: "Numidia",
          site: "Timgad",
          region: "Batna",
          overallConfidence: 93,
          verificationStatus: "verified",
          inscriptionCondition: "Clear",
          ocrOriginalText: "D M S",
          ocrLines: [{ lineNumber: 1, text: "D M S", confidence: 95 }],
          ocrTokens: [{ id: "t1", text: "D", classification: "confirmed", confidence: 96, lineNumber: 1 }],
          diplomatic: { content: "D M S", confidence: 95 },
          normalized: { content: "Dis Manibus sacrum", confidence: 93 },
          expanded: { content: "D(is) M(anibus) s(acrum)", confidence: 93 },
          epigraphicBreakdown: {
            confirmedText: "D M S",
            uncertainReadings: "",
            missingOrRestored: "",
            abbreviations: [],
            leidenSymbolsUsed: [],
          },
          translation: { ar: "مكرس", fr: "Consacré", en: "Sacred" },
          confirmedFacts: [],
          scholarlyHypotheses: [],
          illegibleAreas: [],
          ambiguities: [],
          limitations: [],
          sourceReliability: "high",
          notes: "OK",
        }),
      }),
    },
  };
}

async function createV2Harness(opts?: { chargilyKey?: string; initialTimeIso?: string }) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "epigraphi-v2-"));
  const dbPath = path.join(tmpDir, "v2.sqlite");
  const currentNow = new Date(opts?.initialTimeIso ?? "2026-01-31T10:00:00.000Z");

  const callers: Record<string, AuthenticatedCaller> = {
    "u1": { uid: "u1", email: "u1@epigraphi.dz", emailVerified: true, name: "User 1", isAdmin: false },
    "admin": { uid: "admin", email: "haydert469@gmail.com", emailVerified: true, name: "Admin", isAdmin: true },
  };

  let chkSeq = 0;
  const billing = createPhase10BillingEngine({
    dbPath,
    nowFn: () => new Date(currentNow.getTime()),
    verifyIdTokenFn: async (tok) => {
      const c = callers[tok];
      if (!c) throw new Error("Bad token");
      return c;
    },
    chargilyApiKeyProvider: () => opts?.chargilyKey ?? TEST_SECRET,
    chargilyCheckoutCreator: async () => {
      chkSeq += 1;
      return {
        id: `chk_v2_${chkSeq}`,
        checkoutUrl: `https://pay.chargily.test/checkouts/chk_v2_${chkSeq}`,
        livemode: false,
        paymentMethod: "edahabia",
      };
    },
  });

  const { app } = await createApp({
    billingEngine: billing,
    aiClientFactory: () => makeFakeAi() as never,
  });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const api = async (
    route: string,
    init: { method?: string; token?: string; body?: unknown; rawBody?: Buffer; headers?: Record<string, string> } = {},
  ) => {
    const headers: Record<string, string> = { ...(init.headers || {}) };
    if (init.token) headers["Authorization"] = `Bearer ${init.token}`;
    let payload: string | Buffer | undefined;
    if (init.rawBody) {
      payload = init.rawBody;
      if (!headers["Content-Type"]) headers["Content-Type"] = "application/json";
    } else if (init.body !== undefined) {
      payload = JSON.stringify(init.body);
      if (!headers["Content-Type"]) headers["Content-Type"] = "application/json";
    }
    const resp = await fetch(`${baseUrl}${route}`, { method: init.method || "GET", headers, body: payload as BodyInit | undefined });
    const text = await resp.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }
    return { status: resp.status, json };
  };

  return {
    billing,
    api,
    cleanup: async () => {
      await new Promise<void>((r) => server.close(() => r()));
      try {
        billing.db.close();
      } catch {
        // ignore
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: { uid: "u1", email: "u1@epigraphi.dz", displayName: "Dr. Salma", photoURL: null },
    loading: false,
    signOut: vi.fn(),
  }),
}));

describe("Epigraphi DZ — Subscription System V2 Suite", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  it("1. Seeds exact 3 V2 plans (500/5000/5, 1200/12000/15 featured, 2500/25000/40) and hard-locks Chargily TEST MODE", async () => {
    expect(CHARGILY_MODE).toBe("TEST");
    expect(CHARGILY_LIVE_ENABLED).toBe(false);
    expect(LIVE_PAYMENT_ACTIVATION_APPROVED).toBe(false);

    const h = await createV2Harness();
    cleanups.push(h.cleanup);

    const plansRes = await h.api("/api/billing/plans");
    expect(plansRes.status).toBe(200);
    const plans = plansRes.json.plans as Array<Record<string, unknown>>;
    expect(plans).toHaveLength(3);

    expect(plans[0]).toMatchObject({
      id: "plan_basic",
      nameAr: "الباحث الأساسي",
      monthlyPriceDzd: 500,
      annualPriceDzd: 5000,
      monthlyQuota: 5,
      annualMonthlyQuota: 5,
      isFeatured: false,
    });
    expect(plans[1]).toMatchObject({
      id: "plan_professional",
      nameAr: "الباحث المحترف",
      monthlyPriceDzd: 1200,
      annualPriceDzd: 12000,
      monthlyQuota: 15,
      annualMonthlyQuota: 15,
      isFeatured: true,
      badgeAr: "الأكثر اختياراً",
    });
    expect(plans[2]).toMatchObject({
      id: "plan_advanced",
      nameAr: "الباحث المتقدم",
      monthlyPriceDzd: 2500,
      annualPriceDzd: 25000,
      monthlyQuota: 40,
      annualMonthlyQuota: 40,
      isFeatured: false,
    });

    // Public settings endpoint reflects TEST lock
    const settingsRes = await h.api("/api/billing/settings");
    expect(settingsRes.status).toBe(200);
    expect(settingsRes.json.chargilyMode).toBe("test");
    expect(settingsRes.json.liveModeDisabled).toBe(true);
  });

  it("2. Rejects live_ Chargily keys, rejects Admin attempt to unlock Live mode, and blocks checkout_id mismatch", async () => {
    const hLiveKey = await createV2Harness({ chargilyKey: "live_sk_unauthorized_real_key" });
    cleanups.push(hLiveKey.cleanup);

    const liveCheckout = await hLiveKey.api("/api/billing/checkout", {
      method: "POST",
      token: "u1",
      body: { orderType: "subscription", planId: "plan_basic", billingCycle: "monthly" },
    });
    expect(liveCheckout.status).toBe(403);
    expect(liveCheckout.json.code).toBe("CHARGILY_LIVE_MODE_LOCKED");

    const h = await createV2Harness();
    cleanups.push(h.cleanup);

    // Admin cannot unlock Live mode via settings endpoint
    const attemptUnlock = await h.api("/api/admin/billing/settings", {
      method: "POST",
      token: "admin",
      body: { chargilyLiveEnabled: true, chargilyMode: "LIVE" },
    });
    expect(attemptUnlock.status).toBe(403);
    expect(attemptUnlock.json.code).toBe("CHARGILY_LIVE_MODE_LOCKED");

    // Admin can toggle trialEnabled cleanly
    const disableTrial = await h.api("/api/admin/billing/settings", {
      method: "POST",
      token: "admin",
      body: { trialEnabled: false },
    });
    expect(disableTrial.status).toBe(200);
    expect((disableTrial.json.settings as Record<string, unknown>).trialEnabled).toBe(false);

    // User without subscription gets TRIAL_DISABLED_SUBSCRIPTION_REQUIRED when trialEnabled=false
    const blockedTrial = await h.api("/api/analyze-inscription", {
      method: "POST",
      token: "u1",
      body: { imageBase64: "A".repeat(64) },
    });
    expect(blockedTrial.status).toBe(402);
    expect(blockedTrial.json.code).toBe("TRIAL_DISABLED_SUBSCRIPTION_REQUIRED");

    // Checkout mismatch validation on webhook
    const chk = await h.api("/api/billing/checkout", {
      method: "POST",
      token: "u1",
      body: { orderType: "subscription", planId: "plan_basic", billingCycle: "monthly" },
    });
    const ord = chk.json.order as { id: string; amountDzd: number; chargilyCheckoutId: string };
    const mismatchBuf = Buffer.from(
      JSON.stringify({
        id: "evt_chk_mismatch",
        type: "checkout.paid",
        livemode: false,
        data: {
          id: "chk_wrong_999",
          amount: ord.amountDzd,
          currency: "dzd",
          metadata: { order_id: ord.id },
        },
      }),
      "utf8",
    );
    const whResp = await h.api("/api/webhooks/chargily", {
      method: "POST",
      rawBody: mismatchBuf,
      headers: { signature: signPayload(mismatchBuf) },
    });
    expect(whResp.status).toBe(400);
    expect(whResp.json.code).toBe("CHECKOUT_ID_MISMATCH");
  });

  it("3. Handles Jan 31 -> Feb 28 calendar clamping on annual 12 monthly periods and exposes nextQuotaResetAt", async () => {
    const h = await createV2Harness({ initialTimeIso: "2026-01-31T10:00:00.000Z" });
    cleanups.push(h.cleanup);

    const chk = await h.api("/api/billing/checkout", {
      method: "POST",
      token: "u1",
      body: { orderType: "subscription", planId: "plan_advanced", billingCycle: "annual" },
    });
    const ord = chk.json.order as { id: string; amountDzd: number; chargilyCheckoutId: string };
    expect(ord.amountDzd).toBe(25000);

    const whBuf = Buffer.from(
      JSON.stringify({
        id: "evt_jan31_annual",
        type: "checkout.paid",
        livemode: false,
        data: { id: ord.chargilyCheckoutId, amount: ord.amountDzd, currency: "dzd", metadata: { order_id: ord.id } },
      }),
      "utf8",
    );
    await h.api("/api/webhooks/chargily", {
      method: "POST",
      rawBody: whBuf,
      headers: { signature: signPayload(whBuf) },
    });

    const ov = await h.api("/api/billing/overview", { token: "u1" });
    const sub = ov.json.activeSubscription as {
      nextQuotaResetAt: string | null;
      periods: Array<{ startsAt: string; endsAt: string }>;
    };
    expect(sub.periods).toHaveLength(12);
    // Clamped cleanly to Feb 28 2026 instead of overflowing into March 3!
    expect(sub.periods[0].endsAt.slice(0, 10)).toBe("2026-02-28");
    expect(sub.nextQuotaResetAt?.slice(0, 10)).toBe("2026-02-28");
  });

  it("4. Formats exact Arabic post-trial error message and hides Wallet/Credits links across V2 UI", async () => {
    const err = new EpigraphiApiError("Used", 402, "FREE_TRIAL_USED_SUBSCRIPTION_REQUIRED");
    const formatted = formatEntitlementError(err, "ar");
    expect(formatted.message).toBe(
      "لقد استخدمت ترجمتك المجانية. اختر إحدى باقات Epigraphi DZ لمواصلة الاستفادة من الترجمة العلمية.",
    );
    expect(formatted.actionPath).toBe("/subscriptions");

    // Mock fetch for SubscriptionsPage & MySubscriptionPage RTL checks
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/billing/plans")) {
        return new Response(
          JSON.stringify({
            plans: [
              {
                id: "plan_basic",
                slug: "basic",
                nameAr: "الباحث الأساسي",
                nameFr: "Chercheur Basique",
                nameEn: "Basic Researcher",
                descriptionAr: "وصف",
                descriptionFr: "Desc",
                descriptionEn: "Desc",
                monthlyPriceDzd: 500,
                annualPriceDzd: 5000,
                monthlyQuota: 5,
                annualMonthlyQuota: 5,
                featuresAr: ["5 ترجمات شهرياً"],
                featuresFr: ["5 traductions/mois"],
                featuresEn: ["5 translations/mo"],
                advancedPolicy: {},
                isFeatured: false,
                badgeAr: "",
                badgeFr: "",
                badgeEn: "",
                isActive: true,
                displayOrder: 1,
                pricingConfiguredByAdmin: true,
                createdAt: "2026-01-01T00:00:00Z",
                updatedAt: "2026-01-01T00:00:00Z",
              },
              {
                id: "plan_professional",
                slug: "professional",
                nameAr: "الباحث المحترف",
                nameFr: "Chercheur Professionnel",
                nameEn: "Professional Researcher",
                descriptionAr: "وصف",
                descriptionFr: "Desc",
                descriptionEn: "Desc",
                monthlyPriceDzd: 1200,
                annualPriceDzd: 12000,
                monthlyQuota: 15,
                annualMonthlyQuota: 15,
                featuresAr: ["15 ترجمة شهرياً"],
                featuresFr: ["15 traductions/mois"],
                featuresEn: ["15 translations/mo"],
                advancedPolicy: {},
                isFeatured: true,
                badgeAr: "الأكثر اختياراً",
                badgeFr: "Recommandé",
                badgeEn: "Recommended",
                isActive: true,
                displayOrder: 2,
                pricingConfiguredByAdmin: true,
                createdAt: "2026-01-01T00:00:00Z",
                updatedAt: "2026-01-01T00:00:00Z",
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/api/billing/settings")) {
        return new Response(
          JSON.stringify({
            settings: {
              id: "global",
              trialEnabled: true,
              trialTranslationCount: 1,
              chargilyMode: "TEST",
              chargilyLiveEnabled: false,
              livePaymentActivationApproved: false,
              subscriptionSystemEnabled: true,
              updatedBy: null,
              updatedAt: "2026-01-01T00:00:00Z",
            },
            chargilyMode: "test",
            chargilyConfigured: true,
            liveModeDisabled: true,
          }),
          { status: 200 },
        );
      }
      if (url.includes("/api/billing/overview")) {
        return new Response(
          JSON.stringify({
            userId: "u1",
            email: "u1@epigraphi.dz",
            freeTrial: {
              status: "FREE_TRIAL_USED",
              attemptsCount: 1,
              usedScanId: "scan_1",
              usedAt: "2026-01-02T00:00:00Z",
              lastError: null,
              remainingFreeTranslations: 0,
            },
            activeSubscription: null,
            scheduledSubscriptions: [],
            latestExpiredSubscription: null,
            allSubscriptions: [],
            wallet: {
              userId: "u1",
              purchasedBalance: 0,
              promoBalance: 0,
              usablePurchasedBalance: 0,
              frozenPurchasedBalance: 0,
              totalPurchased: 0,
              totalPromoGranted: 0,
              totalSpent: 0,
              currency: "CREDITS",
              updatedAt: "2026-01-01T00:00:00Z",
            },
            canTranslate: false,
            preferredSource: "none",
            blockReasonCode: "FREE_TRIAL_USED_SUBSCRIPTION_REQUIRED",
            expiryWarning: { level: "none", daysRemaining: null, expiresAt: null },
            chargilyMode: "test",
            chargilyConfigured: true,
            liveModeDisabled: true,
          }),
          { status: 200 },
        );
      }
      if (url.includes("/api/billing/orders")) return new Response(JSON.stringify({ orders: [] }), { status: 200 });
      if (url.includes("/api/billing/usage")) return new Response(JSON.stringify({ usage: [] }), { status: 200 });
      if (url.includes("/api/billing/notifications")) return new Response(JSON.stringify({ notifications: [] }), { status: 200 });
      return new Response(JSON.stringify({}), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    localStorage.setItem("epigraphi_lang", "ar");

    const { unmount } = render(
      <MemoryRouter>
        <LanguageProvider>
          <SubscriptionsPage />
        </LanguageProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("اختر خطة الباحث المناسبة لك")).toBeInTheDocument();
      expect(screen.getByText("الأكثر اختياراً")).toBeInTheDocument();
      expect(
        screen.getByText("لقد استخدمت ترجمتك المجانية. اختر إحدى باقات Epigraphi DZ لمواصلة الاستفادة من الترجمة العلمية."),
      ).toBeInTheDocument();
    });
    expect(screen.queryByText(/Buy Credits|شراء Credits/i)).not.toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter>
        <LanguageProvider>
          <MySubscriptionPage />
        </LanguageProvider>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByText("حساب غير مشترك حالياً")).toBeInTheDocument();
    });
    expect(screen.queryByText(/CCP|Commercial Credits/i)).not.toBeInTheDocument();
  });
});
