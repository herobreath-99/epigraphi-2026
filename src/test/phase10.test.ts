// @vitest-environment node
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../../server";
import {
  createPhase10BillingEngine,
  type AuthenticatedCaller,
  type Phase10BillingEngine,
} from "../../server/phase10Billing";

const TEST_CHARGILY_SECRET = "test_sk_epigraphi_dz_hmac_secret_2026";

function signChargilyPayload(payloadBuffer: Buffer, secret = TEST_CHARGILY_SECRET): string {
  return crypto.createHmac("sha256", secret).update(payloadBuffer).digest("hex");
}

function makeFakeVisionAi(behavior: "ok" | "slow_ok" | "fail" = "ok", delayMs = 35) {
  let seq = 0;
  return {
    models: {
      generateContent: async () => {
        if (behavior === "slow_ok") {
          await new Promise((r) => setTimeout(r, delayMs));
        }
        if (behavior === "fail") {
          const err = new Error("Simulated upstream Gemini outage") as Error & { status?: number };
          err.status = 500;
          throw err;
        }
        seq += 1;
        return {
          text: JSON.stringify({
            fragmentId: `EP-DZ-TEST-${seq}`,
            writingSystem: "Latin",
            languageDetected: "Latin",
            scriptType: "Monumental Capitalis",
            estimatedPeriod: "2nd century CE",
            provinceOrRegion: "Numidia",
            site: "Timgad",
            region: "Batna",
            overallConfidence: 91,
            verificationStatus: "partial",
            inscriptionCondition: "Clear incised letters",
            ocrOriginalText: "D M S\nLEG III AVG",
            ocrLines: [{ lineNumber: 1, text: "D M S", confidence: 95 }],
            ocrTokens: [{ id: "tok-1", text: "D", classification: "confirmed", confidence: 96, lineNumber: 1 }],
            diplomatic: { content: "D M S", confidence: 95 },
            normalized: { content: "Dis Manibus sacrum", confidence: 92 },
            expanded: { content: "D(is) M(anibus) s(acrum)", confidence: 93 },
            epigraphicBreakdown: {
              confirmedText: "D M S",
              uncertainReadings: "None",
              missingOrRestored: "None",
              abbreviations: [{ abbr: "D M S", expansion: "Dis Manibus sacrum", confidence: 95 }],
              leidenSymbolsUsed: ["()"],
            },
            translation: {
              ar: "مكرس لأرواح الأسلاف",
              fr: "Consacré aux dieux Mânes",
              en: "Sacred to the Spirits of the Departed",
            },
            confirmedFacts: ["Funerary formula D M S visible"],
            scholarlyHypotheses: ["Likely 2nd-century Numidian funerary stele"],
            illegibleAreas: [],
            ambiguities: [],
            limitations: [],
            sourceReliability: "high",
            notes: "Test analysis payload",
          }),
        };
      },
    },
  };
}

interface HarnessOptions {
  aiBehavior?: "ok" | "slow_ok" | "fail";
  chargilyKey?: string;
  liveEnabled?: boolean;
  initialTimeIso?: string;
}

async function createTestHarness(opts: HarnessOptions = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "epigraphi-p10-"));
  const dbPath = path.join(tmpDir, "billing.sqlite");
  let currentNow = new Date(opts.initialTimeIso ?? "2026-11-01T10:00:00.000Z");

  const tokens: Record<string, AuthenticatedCaller> = {
    "tok-user-1": {
      uid: "user-1",
      email: "researcher1@epigraphi.dz",
      emailVerified: true,
      name: "Amira Benali",
      isAdmin: false,
    },
    "tok-user-2": {
      uid: "user-2",
      email: "researcher2@epigraphi.dz",
      emailVerified: true,
      name: "Karim Ziani",
      isAdmin: false,
    },
    "tok-admin": {
      uid: "admin-1",
      email: "haydert469@gmail.com",
      emailVerified: true,
      name: "Platform Admin",
      isAdmin: true,
    },
  };

  let checkoutCounter = 0;
  const capturedCheckouts: Array<Record<string, unknown>> = [];

  const billing: Phase10BillingEngine = createPhase10BillingEngine({
    dbPath,
    nowFn: () => new Date(currentNow.getTime()),
    verifyIdTokenFn: async (token) => {
      const caller = tokens[token];
      if (!caller) {
        throw new Error("Invalid test token");
      }
      return caller;
    },
    chargilyApiKeyProvider: () => opts.chargilyKey ?? TEST_CHARGILY_SECRET,
    chargilyModeProvider: () => (opts.liveEnabled ? "live" : "test"),
    chargilyLiveEnabledProvider: () => Boolean(opts.liveEnabled),
    chargilyCheckoutCreator: async (params) => {
      checkoutCounter += 1;
      capturedCheckouts.push({ ...params });
      return {
        id: `chk_test_${checkoutCounter}`,
        checkoutUrl: `https://pay.chargily.test/checkouts/chk_test_${checkoutCounter}`,
        livemode: params.mode === "live",
        paymentMethod: "edahabia",
      };
    },
  });

  let currentAiBehavior = opts.aiBehavior ?? "ok";
  const { app } = await createApp({
    billingEngine: billing,
    aiClientFactory: () => makeFakeVisionAi(currentAiBehavior) as never,
  });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const api = async (
    routePath: string,
    init: {
      method?: string;
      token?: string;
      body?: unknown;
      rawBody?: Buffer;
      headers?: Record<string, string>;
    } = {},
  ) => {
    const headers: Record<string, string> = { ...(init.headers || {}) };
    if (init.token) headers["Authorization"] = `Bearer ${init.token}`;
    let bodyPayload: string | Buffer | undefined;
    if (init.rawBody !== undefined) {
      bodyPayload = init.rawBody;
      if (!headers["Content-Type"]) headers["Content-Type"] = "application/json";
    } else if (init.body !== undefined) {
      bodyPayload = JSON.stringify(init.body);
      if (!headers["Content-Type"]) headers["Content-Type"] = "application/json";
    }
    const resp = await fetch(`${baseUrl}${routePath}`, {
      method: init.method || "GET",
      headers,
      body: bodyPayload as BodyInit | undefined,
    });
    const text = await resp.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }
    return { status: resp.status, json };
  };

  const cleanup = async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    try {
      billing.db.close();
    } catch {
      // ignore if already closed
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  };

  return {
    baseUrl,
    billing,
    api,
    capturedCheckouts,
    advanceMonths: (months: number) => {
      const next = new Date(currentNow.getTime());
      next.setUTCMonth(next.getUTCMonth() + months);
      currentNow = next;
    },
    advanceDays: (days: number) => {
      currentNow = new Date(currentNow.getTime() + days * 24 * 60 * 60 * 1000);
    },
    setAiBehavior: (b: "ok" | "slow_ok" | "fail") => {
      currentAiBehavior = b;
    },
    cleanup,
  };
}

describe("Phase 10 — Subscriptions, Single Free Trial, Credits & Chargily Pay V2", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  const payOrderViaWebhook = async (
    h: Awaited<ReturnType<typeof createTestHarness>>,
    order: { id: string; amountDzd: number; chargilyCheckoutId: string | null },
    eventId: string,
    secret = TEST_CHARGILY_SECRET,
  ) => {
    const rawBuf = Buffer.from(
      JSON.stringify({
        id: eventId,
        type: "checkout.paid",
        livemode: false,
        data: {
          id: order.chargilyCheckoutId,
          amount: order.amountDzd,
          currency: "dzd",
          status: "paid",
          payment_method: "edahabia",
          metadata: { order_id: order.id },
        },
      }),
      "utf8",
    );
    const signature = signChargilyPayload(rawBuf, secret);
    return h.api("/api/webhooks/chargily", {
      method: "POST",
      rawBody: rawBuf,
      headers: { signature },
    });
  };

  it("1. Rejects unauthenticated translation requests with 401 and enforces single Free Trial per user + failed retry + concurrency lock", async () => {
    const h = await createTestHarness({ aiBehavior: "fail" });
    cleanups.push(h.cleanup);

    // Unauthenticated requests blocked with 401
    const unauthScan = await h.api("/api/analyze-inscription", {
      method: "POST",
      body: { imageBase64: "A".repeat(64) },
    });
    expect(unauthScan.status).toBe(401);

    const unauthInterpret = await h.api("/api/interpret-reading", {
      method: "POST",
      body: { transcription: "D M S" },
    });
    expect(unauthInterpret.status).toBe(401);

    // Failed AI call keeps free trial retryable (FREE_TRIAL_FAILED)
    const failedTrial = await h.api("/api/analyze-inscription", {
      method: "POST",
      token: "tok-user-1",
      body: { imageBase64: "A".repeat(64), imageHash: "hash-fail-1" },
    });
    expect(failedTrial.status).toBe(500);

    const afterFail = await h.api("/api/billing/overview", { token: "tok-user-1" });
    expect((afterFail.json.freeTrial as Record<string, unknown>).status).toBe("FREE_TRIAL_FAILED");
    expect((afterFail.json.freeTrial as Record<string, unknown>).remainingFreeTranslations).toBe(1);

    // Switch AI to slow_ok and fire two concurrent requests to verify atomic race lock
    h.setAiBehavior("slow_ok");
    const [r1, r2] = await Promise.all([
      h.api("/api/analyze-inscription", {
        method: "POST",
        token: "tok-user-1",
        body: { imageBase64: "B".repeat(64), imageHash: "hash-conc-1" },
      }),
      h.api("/api/analyze-inscription", {
        method: "POST",
        token: "tok-user-1",
        body: { imageBase64: "C".repeat(64), imageHash: "hash-conc-2" },
      }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses[0]).toBe(200);
    expect([402, 409]).toContain(statuses[1]);

    // 2nd separate attempt after completion is permanently blocked for Free Trial
    const afterSuccess = await h.api("/api/billing/overview", { token: "tok-user-1" });
    expect((afterSuccess.json.freeTrial as Record<string, unknown>).status).toBe("FREE_TRIAL_USED");
    expect((afterSuccess.json.freeTrial as Record<string, unknown>).remainingFreeTranslations).toBe(0);

    const blockedReinterpret = await h.api("/api/interpret-reading", {
      method: "POST",
      token: "tok-user-1",
      body: { transcription: "D M S LEG III AVG" },
    });
    expect(blockedReinterpret.status).toBe(402);
    expect(blockedReinterpret.json.code).toBe("FREE_TRIAL_USED_SUBSCRIPTION_REQUIRED");

    // Non-translation read-only billing endpoints continue working cleanly
    const usageResp = await h.api("/api/billing/usage", { token: "tok-user-1" });
    expect(usageResp.status).toBe(200);
    expect(Array.isArray(usageResp.json.usage)).toBe(true);
  });

  it("2. Enforces Admin RBAC on plan/credit editing and applies updated prices cleanly on new server checkouts", async () => {
    const h = await createTestHarness();
    cleanups.push(h.cleanup);

    const forbidden = await h.api("/api/admin/billing/dashboard", { token: "tok-user-1" });
    expect(forbidden.status).toBe(403);

    const planUpdateForbidden = await h.api("/api/admin/billing/plans", {
      method: "POST",
      token: "tok-user-1",
      body: { id: "plan_basic", monthlyPriceDzd: 1 },
    });
    expect(planUpdateForbidden.status).toBe(403);

    // Admin updates Basic plan price & quota
    const updatedPlanResp = await h.api("/api/admin/billing/plans", {
      method: "POST",
      token: "tok-admin",
      body: {
        id: "plan_basic",
        slug: "basic",
        nameAr: "الباحث الأساسي",
        nameFr: "Chercheur Essentiel",
        nameEn: "Basic Researcher",
        monthlyPriceDzd: 1850,
        annualPriceDzd: 18500,
        monthlyQuota: 40,
        annualMonthlyQuota: 40,
        isActive: true,
      },
    });
    expect(updatedPlanResp.status).toBe(200);

    // User creates checkout while sending tampered price in body -> server must ignore tampered amount and charge 1850 DZD
    const checkout = await h.api("/api/billing/checkout", {
      method: "POST",
      token: "tok-user-1",
      body: {
        orderType: "subscription",
        planId: "plan_basic",
        billingCycle: "monthly",
        amountDzd: 1, // ignored
        currency: "usd", // ignored
      },
    });
    expect(checkout.status).toBe(200);
    const order = checkout.json.order as { amountDzd: number; currency: string; mode: string; livemode: boolean };
    expect(order.amountDzd).toBe(1850);
    expect(order.currency).toBe("DZD");
    expect(order.mode).toBe("test");
    expect(order.livemode).toBe(false);
    expect(h.capturedCheckouts[0].amount).toBe(1850);
    expect(h.capturedCheckouts[0].currency).toBe("dzd");
    expect(h.capturedCheckouts[0].mode).toBe("test");
  });

  it("3. Handles Annual 12-period strict non-rollover quotas, Manual Scheduled Renewal queueing, and Zero Rollover on expiry", async () => {
    const h = await createTestHarness({ initialTimeIso: "2026-01-01T00:00:00.000Z" });
    cleanups.push(h.cleanup);

    // Set small quota on Professional plan for crisp testing (3/month)
    await h.api("/api/admin/billing/plans", {
      method: "POST",
      token: "tok-admin",
      body: {
        id: "plan_professional",
        slug: "professional",
        nameAr: "الباحث المحترف",
        nameFr: "Chercheur Professionnel",
        nameEn: "Professional Epigraphist",
        monthlyPriceDzd: 3000,
        annualPriceDzd: 30000,
        monthlyQuota: 3,
        annualMonthlyQuota: 3,
        isActive: true,
      },
    });

    // Purchase Annual subscription
    const chk1 = await h.api("/api/billing/checkout", {
      method: "POST",
      token: "tok-user-2",
      body: { orderType: "subscription", planId: "plan_professional", billingCycle: "annual", locale: "fr" },
    });
    const order1 = chk1.json.order as { id: string; amountDzd: number; chargilyCheckoutId: string | null };
    const wh1 = await payOrderViaWebhook(h, order1, "evt_annual_1");
    expect(wh1.status).toBe(200);

    const ov1 = await h.api("/api/billing/overview", { token: "tok-user-2" });
    const activeSub = ov1.json.activeSubscription as {
      id: string;
      status: string;
      autoRenew: boolean;
      periods: Array<{ periodIndex: number; quotaTotal: number; quotaRemaining: number; rolloverAllowed: boolean }>;
      currentPeriod: { periodIndex: number; quotaRemaining: number };
    };
    expect(activeSub.status).toBe("ACTIVE");
    expect(activeSub.autoRenew).toBe(false);
    expect(activeSub.periods).toHaveLength(12);
    expect(activeSub.periods.every((p) => p.rolloverAllowed === false)).toBe(true);
    expect(activeSub.currentPeriod.periodIndex).toBe(1);
    expect(activeSub.currentPeriod.quotaRemaining).toBe(3);

    // Consume 1 out of 3 translations in Month 1 (leaves 2 unused)
    const scanM1 = await h.api("/api/analyze-inscription", {
      method: "POST",
      token: "tok-user-2",
      body: { imageBase64: "M".repeat(64) },
    });
    expect(scanM1.status).toBe(200);
    expect((scanM1.json.billing as Record<string, unknown>).entitlementSource).toBe("subscription_period");

    // Queue a manual monthly renewal while active -> must become SCHEDULED starting at annual expiresAt
    const chk2 = await h.api("/api/billing/checkout", {
      method: "POST",
      token: "tok-user-2",
      body: { orderType: "subscription", planId: "plan_professional", billingCycle: "monthly" },
    });
    const order2 = chk2.json.order as { id: string; amountDzd: number; chargilyCheckoutId: string | null };
    await payOrderViaWebhook(h, order2, "evt_renewal_queued");

    const ovQueued = await h.api("/api/billing/overview", { token: "tok-user-2" });
    const scheduled = ovQueued.json.scheduledSubscriptions as Array<{ status: string; startsAt: string }>;
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0].status).toBe("SCHEDULED");
    expect((ovQueued.json.activeSubscription as Record<string, unknown>).nextSubscriptionId).toBeTruthy();

    // Advance 1 month into Period 2 -> Unused Month 1 quota (2) MUST NOT roll over; Month 2 starts strictly at 3
    h.advanceMonths(1);
    const ovM2 = await h.api("/api/billing/overview", { token: "tok-user-2" });
    const activeM2 = ovM2.json.activeSubscription as {
      currentPeriod: { periodIndex: number; quotaRemaining: number };
    };
    expect(activeM2.currentPeriod.periodIndex).toBe(2);
    expect(activeM2.currentPeriod.quotaRemaining).toBe(3);

    // Advance +11 months -> Annual subscription expires, and the SCHEDULED monthly renewal auto-promotes cleanly with zero lost days
    h.advanceMonths(11);
    const ovMonth13 = await h.api("/api/billing/overview", { token: "tok-user-2" });
    expect((ovMonth13.json.activeSubscription as Record<string, unknown>).billingCycle).toBe("monthly");

    // Advance +1 month -> Monthly expires cleanly with no auto-renewal
    h.advanceMonths(1);
    const ovExpired = await h.api("/api/billing/overview", { token: "tok-user-2" });
    expect(ovExpired.json.activeSubscription).toBeNull();
    expect((ovExpired.json.latestExpiredSubscription as Record<string, unknown>).status).toBe("EXPIRED");
  });

  it("4. Decouples subscriptions strictly from legacy credit wallets, preserves legacy rows, and enforces SUBSCRIPTION_QUOTA_EXHAUSTED", async () => {
    const h = await createTestHarness({ initialTimeIso: "2026-05-01T00:00:00.000Z" });
    cleanups.push(h.cleanup);

    // Seed a legacy credit wallet balance in SQLite to ensure historical preservation without V2 spending
    const ts = "2026-05-01T00:00:00.000Z";
    h.billing.db.prepare(`
      INSERT INTO credit_wallets (user_id, purchased_balance, promo_balance, total_purchased, total_promo_granted, total_spent, currency, created_at, updated_at)
      VALUES (?, 10, 2, 10, 2, 0, 'CREDITS', ?, ?)
    `).run("user-1", ts, ts);

    // Reject standalone Credits pack checkouts in V2
    const rejectCreditsCheckout = await h.api("/api/billing/checkout", {
      method: "POST",
      token: "tok-user-1",
      body: { orderType: "credits", creditPackageId: "pack_small" },
    });
    expect(rejectCreditsCheckout.status).toBe(400);
    expect(rejectCreditsCheckout.json.code).toBe("CREDITS_PURCHASE_DISABLED_IN_V2");

    // Configure Basic with quota=1/month so we exhaust it cleanly in 1 scan
    await h.api("/api/admin/billing/plans", {
      method: "POST",
      token: "tok-admin",
      body: {
        id: "plan_basic",
        slug: "basic",
        nameAr: "أساسي",
        nameFr: "Basique",
        nameEn: "Basic",
        monthlyPriceDzd: 500,
        annualPriceDzd: 5000,
        monthlyQuota: 1,
        annualMonthlyQuota: 1,
        isActive: true,
      },
    });

    // Activate monthly Basic subscription for user-1
    const subChk = await h.api("/api/billing/checkout", {
      method: "POST",
      token: "tok-user-1",
      body: { orderType: "subscription", planId: "plan_basic", billingCycle: "monthly" },
    });
    await payOrderViaWebhook(h, subChk.json.order as { id: string; amountDzd: number; chargilyCheckoutId: string | null }, "evt_sub_basic");

    // Scan 1 uses Subscription Period quota (1/1)
    const res1 = await h.api("/api/analyze-inscription", {
      method: "POST",
      token: "tok-user-1",
      body: { imageBase64: "P".repeat(64) },
    });
    expect(res1.status).toBe(200);
    expect((res1.json.billing as Record<string, unknown>).entitlementSource).toBe("subscription_period");

    // Scan 2 MUST NOT draw from legacy credit wallet -> blocks strictly with SUBSCRIPTION_QUOTA_EXHAUSTED
    const res2 = await h.api("/api/analyze-inscription", {
      method: "POST",
      token: "tok-user-1",
      body: { imageBase64: "Q".repeat(64) },
    });
    expect(res2.status).toBe(402);
    expect(res2.json.code).toBe("SUBSCRIPTION_QUOTA_EXHAUSTED");

    // Failed AI call when testing failed rollback on fresh user-2 restores quota
    h.setAiBehavior("fail");
    const resFail = await h.api("/api/interpret-reading", {
      method: "POST",
      token: "tok-user-2",
      body: { transcription: "IMP CAES" },
    });
    expect(resFail.status).toBe(500);
    const ov2AfterFail = await h.api("/api/billing/overview", { token: "tok-user-2" });
    expect((ov2AfterFail.json.freeTrial as Record<string, unknown>).status).toBe("FREE_TRIAL_FAILED");
    expect((ov2AfterFail.json.freeTrial as Record<string, unknown>).remainingFreeTranslations).toBe(1);

    // Expire user-1 subscription by advancing 1 month -> legacy wallet balance remains preserved untouched in SQLite
    h.setAiBehavior("ok");
    h.advanceMonths(1);
    const ovExpired = await h.api("/api/billing/overview", { token: "tok-user-1" });
    expect(ovExpired.json.activeSubscription).toBeNull();
    const legacyRow = h.billing.db
      .prepare("SELECT purchased_balance FROM credit_wallets WHERE user_id = ?")
      .get("user-1") as { purchased_balance: number };
    expect(legacyRow.purchased_balance).toBe(10);

    // Admin audit still validates negative clamp if legacy endpoint is ever hit directly
    const negativeClamp = await h.api("/api/admin/billing/credits/adjust", {
      method: "POST",
      token: "tok-admin",
      body: { targetUserId: "user-1", amountDelta: -50, reason: "Attempt negative deduction" },
    });
    expect(negativeClamp.status).toBe(400);
    expect(negativeClamp.json.code).toBe("NEGATIVE_BALANCE_DISALLOWED");
  });

  it("5. Enforces Chargily TEST MODE ONLY lock, webhook HMAC-SHA256 verification, payload validation, idempotency, failure handling & Test/Live revenue separation", async () => {
    const hNoKey = await createTestHarness({ chargilyKey: "" });
    cleanups.push(hNoKey.cleanup);

    const noKeyCheckout = await hNoKey.api("/api/billing/checkout", {
      method: "POST",
      token: "tok-user-1",
      body: { orderType: "subscription", planId: "plan_basic", billingCycle: "monthly" },
    });
    expect(noKeyCheckout.status).toBe(503);
    expect(noKeyCheckout.json.code).toBe("CHARGILY_NOT_CONFIGURED");

    const h = await createTestHarness();
    cleanups.push(h.cleanup);

    const chk = await h.api("/api/billing/checkout", {
      method: "POST",
      token: "tok-user-1",
      body: { orderType: "subscription", planId: "plan_professional", billingCycle: "monthly" },
    });
    expect(chk.status).toBe(200);
    const order = chk.json.order as { id: string; amountDzd: number; chargilyCheckoutId: string | null };

    // Order status endpoint (/payments/success read-only check) must stay PENDING before webhook
    const orderStatusBefore = await h.api(`/api/billing/orders/${order.id}`, { token: "tok-user-1" });
    expect((orderStatusBefore.json.order as Record<string, unknown>).status).toBe("PENDING");

    // 1. Missing signature -> 400
    const missingSig = await h.api("/api/webhooks/chargily", {
      method: "POST",
      body: { id: "evt_nosig", type: "checkout.paid", livemode: false, data: { id: order.chargilyCheckoutId } },
    });
    expect(missingSig.status).toBe(400);

    // 2. Invalid HMAC signature -> 403 & logged
    const badRaw = Buffer.from(
      JSON.stringify({
        id: "evt_badsig",
        type: "checkout.paid",
        livemode: false,
        data: { id: order.chargilyCheckoutId, amount: order.amountDzd, currency: "dzd", metadata: { order_id: order.id } },
      }),
      "utf8",
    );
    const badSigResp = await h.api("/api/webhooks/chargily", {
      method: "POST",
      rawBody: badRaw,
      headers: { signature: "deadbeef123456" },
    });
    expect(badSigResp.status).toBe(403);

    // 3. Amount mismatch -> 400
    const amtRaw = Buffer.from(
      JSON.stringify({
        id: "evt_badamt",
        type: "checkout.paid",
        livemode: false,
        data: { id: order.chargilyCheckoutId, amount: 1, currency: "dzd", metadata: { order_id: order.id } },
      }),
      "utf8",
    );
    const badAmtResp = await h.api("/api/webhooks/chargily", {
      method: "POST",
      rawBody: amtRaw,
      headers: { signature: signChargilyPayload(amtRaw) },
    });
    expect(badAmtResp.status).toBe(400);
    expect(badAmtResp.json.code).toBe("AMOUNT_MISMATCH");

    // 4. Livemode === true strictly blocked with 403 CHARGILY_LIVE_MODE_LOCKED
    const liveMismatchRaw = Buffer.from(
      JSON.stringify({
        id: "evt_livemismatch",
        type: "checkout.paid",
        livemode: true,
        data: { id: order.chargilyCheckoutId, amount: order.amountDzd, currency: "dzd", metadata: { order_id: order.id } },
      }),
      "utf8",
    );
    const liveMismatchResp = await h.api("/api/webhooks/chargily", {
      method: "POST",
      rawBody: liveMismatchRaw,
      headers: { signature: signChargilyPayload(liveMismatchRaw) },
    });
    expect(liveMismatchResp.status).toBe(403);
    expect(liveMismatchResp.json.code).toBe("CHARGILY_LIVE_MODE_LOCKED");

    // 5. Valid webhook fulfills once, duplicate event is strictly idempotent
    const paid1 = await payOrderViaWebhook(h, order, "evt_paid_pro_1");
    expect(paid1.status).toBe(200);
    expect(paid1.json.status).toBe("PAID");

    const paidDup = await payOrderViaWebhook(h, order, "evt_paid_pro_1");
    expect(paidDup.status).toBe(200);
    expect(paidDup.json.duplicate).toBe(true);

    const ov = await h.api("/api/billing/overview", { token: "tok-user-1" });
    expect((ov.json.activeSubscription as Record<string, unknown>).planId).toBe("plan_professional");
    expect((ov.json.scheduledSubscriptions as Array<unknown>).length).toBe(0); // not fulfilled twice!

    // 6. checkout.failed never activates a subscription
    const failChk = await h.api("/api/billing/checkout", {
      method: "POST",
      token: "tok-user-2",
      body: { orderType: "subscription", planId: "plan_basic", billingCycle: "monthly" },
    });
    const failOrder = failChk.json.order as { id: string; amountDzd: number; chargilyCheckoutId: string | null };
    const failedWhRaw = Buffer.from(
      JSON.stringify({
        id: "evt_failed_1",
        type: "checkout.failed",
        livemode: false,
        data: { id: failOrder.chargilyCheckoutId, amount: failOrder.amountDzd, currency: "dzd", metadata: { order_id: failOrder.id } },
      }),
      "utf8",
    );
    const failedWh = await h.api("/api/webhooks/chargily", {
      method: "POST",
      rawBody: failedWhRaw,
      headers: { signature: signChargilyPayload(failedWhRaw) },
    });
    expect(failedWh.status).toBe(200);
    expect(failedWh.json.status).toBe("FAILED");

    const ov2 = await h.api("/api/billing/overview", { token: "tok-user-2" });
    expect(ov2.json.activeSubscription).toBeNull();

    // 7. Admin dashboard counts test payment strictly in testModeVolumeDzd and keeps confirmedLiveRevenueDzd === 0
    const adminDash = await h.api("/api/admin/billing/dashboard", { token: "tok-admin" });
    expect(adminDash.status).toBe(200);
    const rev = adminDash.json.revenueSummary as {
      confirmedLiveRevenueDzd: number;
      testModeVolumeDzd: number;
      testModePaidOrdersCount: number;
      failedOrCancelledCount: number;
    };
    expect(rev.confirmedLiveRevenueDzd).toBe(0);
    expect(rev.testModeVolumeDzd).toBe(order.amountDzd);
    expect(rev.testModePaidOrdersCount).toBe(1);
    expect(rev.failedOrCancelledCount).toBe(1);
  });
});
