import express, { type Request, type Response } from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import {
  BillingError,
  createPhase10BillingEngine,
  type AuthenticatedCaller,
  type Phase10BillingEngine,
} from "./server/phase10Billing";
import {
  probeAllExternalSources,
  searchMultiSourceCorpora,
} from "./server/epigraphicSources";
import {
  EpigraphicPipelineError,
  analyzeInscriptionMultiStage,
  interpretReadingMultiStage,
} from "./server/translationPipeline";
import { resolveDetectionOutcome } from "./src/lib/detectionValidation";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_ID = "gemini-4-hydrogen";
const FAST_ASSISTANT_MODEL_ID = "gemini-3.1-flash-lite";
const OCR_ENGINE_VERSION = "epigraphi-gemini-4-hydrogen-v3";

function createAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function extractGeminiError(err: unknown): { status: number; message: string; code: string } {
  const anyErr = err as { status?: number; message?: string; code?: string };
  let status = typeof anyErr?.status === "number" && anyErr.status >= 400 && anyErr.status < 600 ? anyErr.status : 500;
  let rawMessage = anyErr?.message || (err instanceof Error ? err.message : "Unexpected Gemini API error");
  try {
    const parsed = JSON.parse(rawMessage) as { error?: { code?: number; message?: string; status?: string } };
    if (parsed?.error?.message) {
      rawMessage = parsed.error.message;
      if (typeof parsed.error.code === "number" && parsed.error.code >= 400 && parsed.error.code < 600) {
        status = parsed.error.code;
      }
    }
  } catch {
    // non-JSON error message
  }
  if (status === 429 || rawMessage.toLowerCase().includes("quota") || rawMessage.toLowerCase().includes("rate")) {
    return { status: 429, message: "Gemini API rate limit reached. Please wait briefly and try again.", code: "RATE_LIMITED" };
  }
  if (status === 401 || status === 403) {
    return { status, message: "Gemini API authentication/authorization failed on server.", code: "GEMINI_AUTH_ERROR" };
  }
  if (status === 503 || rawMessage.toLowerCase().includes("high demand") || rawMessage.toLowerCase().includes("unavailable")) {
    return { status: 503, message: "Gemini model is experiencing temporary high demand. Please retry in a few seconds.", code: "MODEL_OVERLOADED" };
  }
  return { status, message: rawMessage, code: anyErr?.code || "GEMINI_ERROR" };
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

async function withGeminiRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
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
      if (!transient || attempt === retries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 450 * (attempt + 1)));
    }
  }
  throw lastErr;
}

function normalizeChatContents(
  messages: Array<{ role?: string; content?: string }>,
): Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> {
  const normalized: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [];
  for (const m of messages.slice(-14)) {
    const text = String(m?.content ?? "").trim().slice(0, 4000);
    if (!text) continue;
    const role: "user" | "model" = m?.role === "assistant" || m?.role === "model" ? "model" : "user";
    if (normalized.length === 0 && role !== "user") continue;
    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === role) {
      prev.parts[0].text += `\n\n${text}`;
    } else {
      normalized.push({ role, parts: [{ text }] });
    }
  }
  return normalized;
}

// Strictly scoped EDCS public database client (host allowlisted to edcs.hist.uzh.ch)
const EDCS_ORIGIN = "https://edcs.hist.uzh.ch";

async function fetchEdcsJson(pathname: string, timeoutMs = 6000): Promise<unknown> {
  if (!pathname.startsWith("/")) {
    throw new Error("Invalid EDCS relative path");
  }
  const url = new URL(pathname, EDCS_ORIGIN);
  if (url.origin !== EDCS_ORIGIN) {
    throw new Error("Disallowed external host");
  }
  const res = await fetch(url.toString(), {
    headers: { Accept: "application/json", "User-Agent": "EpigraphiDZ-ResearchClient/1.0" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`EDCS HTTP ${res.status}`);
  }
  return res.json();
}



const assistantResponseSchema = {
  type: Type.OBJECT,
  properties: {
    reply: { type: Type.STRING },
    suggestedSiteId: { type: Type.STRING },
    suggestedFollowUps: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ["reply", "suggestedFollowUps"],
};

const KNOWN_SITE_ALIASES: Array<{ nameEn: string; terms: string[] }> = [
  { nameEn: "Timgad", terms: ["timgad", "thamugadi", "تيمقاد", "تاموقادي"] },
  { nameEn: "Djemila", terms: ["djemila", "cuicul", "جميلة", "كويكول"] },
  { nameEn: "Tipaza", terms: ["tipaza", "tipasa", "تيبازة", "تيباسا"] },
  { nameEn: "Guelma", terms: ["guelma", "calama", "قالمة", "كالاما"] },
  { nameEn: "Lambaesis", terms: ["lambaesis", "tazoult", "لامبيسيس", "تازولت"] },
  { nameEn: "Annaba", terms: ["annaba", "hippo", "hippone", "عنابة", "هيبون", "هيبو"] },
  { nameEn: "Cherchell", terms: ["cherchell", "caesarea", "شرشال", "قيصرية"] },
  { nameEn: "M'daourouch", terms: ["m'daourouch", "madauros", "madaure", "مادوروس", "مداوروش"] },
  { nameEn: "Tiddis", terms: ["tiddis", "castellum tidditanorum", "تيديس"] },
  { nameEn: "Tébessa", terms: ["tébessa", "tebessa", "theveste", "تبسة", "ثيفيست"] },
];

function buildAssistantSystemInstruction(
  language: string,
  activeScan?: unknown,
  sitesContext?: unknown,
  jsonMode = true,
): string {
  const langLabel = language === "fr" ? "French" : language === "en" ? "English" : "Arabic";
  const siteList = Array.isArray(sitesContext)
    ? sitesContext
        .map((s: { nameEn?: string; name?: string }) => s?.nameEn || s?.name)
        .filter(Boolean)
        .join(", ")
    : KNOWN_SITE_ALIASES.map((s) => s.nameEn).join(", ");

  const scanSummary = activeScan
    ? `\nActive scan context: ${JSON.stringify(activeScan).slice(0, 1600)}`
    : "";

  const formatNote = jsonMode
    ? `4. Output valid JSON matching the schema:
   - 'reply': clear, direct, fast answer in clean plain text (avoid raw ### headings or ** asterisks; use clean line breaks and • bullets if listing). Keep answers concise (3-6 sentences) unless the user asks for deep detail.
   - 'suggestedSiteId': exact site nameEn from [${siteList}] ONLY when the answer focuses on that specific Algerian site; otherwise "".
   - 'suggestedFollowUps': 2-3 short, relevant follow-up questions in the user's language.`
    : `4. Write clean plain text (no raw ### markdown headings or ** asterisks; use clean line breaks and • bullets if listing). Keep answers crisp, direct, and fast to read (around 3-7 sentences) unless the user explicitly asks for a detailed breakdown.`;

  return `You are the Epigraphi DZ Intelligent Assistant — fast, accurate, and universally helpful.
Capabilities & Rules:
1. Answer EVERY user question directly and helpfully without refusal across ALL topics: epigraphy, inscriptions (Latin, Punic, Neo-Punic, Libyco-Berber/Tifinagh, Ancient Greek, Arabic/Kufic), Leiden conventions, Algerian & world history/archaeology, image enhancement in Epigraphi DZ, platform help, science, math, technology, languages, translation, and general knowledge.
2. Reply in the exact language the user writes in (defaulting to ${langLabel} if ambiguous).
3. For archaeological/epigraphic topics, distinguish confirmed facts from scholarly hypotheses, keep original inscription excerpts verbatim, and never fabricate catalog numbers (CIL, ILAlg, EDCS).
${formatNote}${scanSummary}`;
}

function resolveSuggestedSiteId(rawSite: string, sitesContext?: unknown): string | null {
  const cleaned = rawSite.trim();
  if (!cleaned) return null;
  if (Array.isArray(sitesContext)) {
    const match = sitesContext.find(
      (s: { nameEn?: string; name?: string }) =>
        s?.nameEn?.toLowerCase() === cleaned.toLowerCase() ||
        s?.name?.toLowerCase().includes(cleaned.toLowerCase()),
    );
    if (match?.nameEn) return match.nameEn;
  }
  const alias = KNOWN_SITE_ALIASES.find(
    (a) => a.nameEn.toLowerCase() === cleaned.toLowerCase() || a.terms.some((t) => cleaned.toLowerCase().includes(t)),
  );
  return alias?.nameEn || null;
}

function detectSiteFromText(text: string, sitesContext?: unknown): string | null {
  const lower = text.toLowerCase();
  for (const entry of KNOWN_SITE_ALIASES) {
    if (entry.terms.some((term) => lower.includes(term))) {
      return entry.nameEn;
    }
  }
  if (Array.isArray(sitesContext)) {
    for (const s of sitesContext as Array<{ nameEn?: string; name?: string }>) {
      if (s?.nameEn && lower.includes(s.nameEn.toLowerCase())) return s.nameEn;
    }
  }
  return null;
}

export interface CreateAppOptions {
  billingEngine?: Phase10BillingEngine;
  aiClientFactory?: () => GoogleGenAI | null;
}

export async function createApp(appOptions: CreateAppOptions = {}) {
  const app = express();
  const billing = appOptions.billingEngine ?? createPhase10BillingEngine();
  const getAiClient = appOptions.aiClientFactory ?? createAiClient;

  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  // Security headers compatible with AI Studio iFrame preview
  app.use((_req: Request, res: Response, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(self), geolocation=(self), microphone=()");
    res.setHeader("X-XSS-Protection", "0");
    next();
  });

  // In-memory sliding-window rate limiter on /api/* endpoints (skip webhook delivery)
  const rateBuckets = new Map<string, number[]>();
  const RATE_WINDOW_MS = 60_000;
  app.use("/api", (req: Request, res: Response, next) => {
    if (req.path === "/health" || req.path === "/webhooks/chargily") return next();
    const ipHeader = req.headers["x-forwarded-for"];
    const clientIp = (typeof ipHeader === "string" ? ipHeader.split(",")[0].trim() : req.ip) || "unknown";
    const isAiEndpoint =
      req.path.startsWith("/analyze-inscription") ||
      req.path.startsWith("/interpret-reading") ||
      req.path.startsWith("/epigraphi-ai") ||
      req.path.startsWith("/assistant") ||
      req.path.startsWith("/field-assistant");
    const isBillingMutation =
      req.path.startsWith("/billing/checkout") || req.path.startsWith("/admin/billing");
    const bucketKey = `${clientIp}:${isAiEndpoint ? "ai" : isBillingMutation ? "billing" : "api"}`;
    const maxReq = isAiEndpoint ? 45 : isBillingMutation ? 40 : 120;
    const now = Date.now();
    const recent = (rateBuckets.get(bucketKey) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
    if (recent.length >= maxReq) {
      const retryAfterSec = Math.max(1, Math.ceil((RATE_WINDOW_MS - (now - recent[0])) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      res.setHeader("X-RateLimit-Limit", String(maxReq));
      res.setHeader("X-RateLimit-Remaining", "0");
      return res.status(429).json({
        error: "Rate limit exceeded on API endpoint. Please wait briefly before retrying.",
        code: "RATE_LIMIT_EXCEEDED",
        retryAfterSeconds: retryAfterSec,
      });
    }
    recent.push(now);
    rateBuckets.set(bucketKey, recent);
    if (rateBuckets.size > 2000) {
      const oldestKey = rateBuckets.keys().next().value;
      if (oldestKey) rateBuckets.delete(oldestKey);
    }
    res.setHeader("X-RateLimit-Limit", String(maxReq));
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, maxReq - recent.length)));
    next();
  });

  // Capture exact raw request bytes for Chargily HMAC-SHA256 webhook verification
  app.use(
    express.json({
      limit: "15mb",
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      },
    }),
  );

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      model: MODEL_ID,
      securityHeaders: true,
      rateLimiter: true,
    });
  });

  app.get("/api/launch-audit/health", async (_req: Request, res: Response) => {
    let edcsReachable = false;
    let edcsLatencyMs: number | null = null;
    const t0 = Date.now();
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4000);
      const edcsResp = await fetch("https://edcs.hist.uzh.ch/edcs/", {
        method: "HEAD",
        signal: ctrl.signal,
      }).finally(() => clearTimeout(timer));
      edcsReachable = edcsResp.ok || edcsResp.status < 500;
      edcsLatencyMs = Date.now() - t0;
    } catch {
      edcsReachable = false;
      edcsLatencyMs = Date.now() - t0;
    }

    const chargilyCfg = billing.getChargilyRuntimeConfig();

    res.json({
      ok: true,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      nodeEnv: process.env.NODE_ENV || "development",
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      primaryModel: MODEL_ID,
      fastModel: FAST_ASSISTANT_MODEL_ID,
      edcsReachable,
      edcsLatencyMs,
      securityHeadersEnabled: true,
      rateLimitingEnabled: true,
      firebaseAdminSdkConfigured: false,
      chargilyMode: chargilyCfg.mode,
      chargilyConfigured: chargilyCfg.configured,
      chargilyLiveDisabled: chargilyCfg.liveModeDisabled,
      note: "Zero secret values or keys are ever returned by this health endpoint.",
    });
  });

  /* ───────────── Phase 10: Billing, Subscriptions, Credits & Chargily Pay V2 ───────────── */

  app.get("/api/billing/plans", (_req: Request, res: Response) => {
    res.json({ plans: billing.listPlans(false) });
  });

  app.get("/api/billing/settings", (_req: Request, res: Response) => {
    const cfg = billing.getChargilyRuntimeConfig();
    res.json({
      settings: billing.getSubscriptionSettings(),
      chargilyMode: cfg.mode,
      chargilyConfigured: cfg.configured,
      liveModeDisabled: cfg.liveModeDisabled,
    });
  });

  app.get("/api/billing/credit-packages", (_req: Request, res: Response) => {
    res.json({ packages: billing.listCreditPackages(false) });
  });

  app.get("/api/billing/overview", billing.requireAuthMiddleware, (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser: AuthenticatedCaller }).authUser;
    res.json(billing.getUserOverview(authUser.uid, authUser.email));
  });

  app.get("/api/billing/orders", billing.requireAuthMiddleware, (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser: AuthenticatedCaller }).authUser;
    res.json({ orders: billing.listUserPaymentOrders(authUser.uid) });
  });

  app.get("/api/billing/orders/:orderId", billing.requireAuthMiddleware, (req: Request, res: Response) => {
    try {
      const authUser = (req as Request & { authUser: AuthenticatedCaller }).authUser;
      const order = billing.getOrderStatusForUser(authUser, String(req.params.orderId || ""));
      res.json({ order });
    } catch (err) {
      if (err instanceof BillingError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      return res.status(500).json({ error: "Failed to load order status.", code: "ORDER_LOOKUP_FAILED" });
    }
  });

  app.get("/api/billing/transactions", billing.requireAuthMiddleware, (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser: AuthenticatedCaller }).authUser;
    res.json({ transactions: billing.listUserCreditTransactions(authUser.uid) });
  });

  app.get("/api/billing/usage", billing.requireAuthMiddleware, (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser: AuthenticatedCaller }).authUser;
    res.json({ usage: billing.listUserTranslationUsage(authUser.uid) });
  });

  app.get("/api/billing/notifications", billing.requireAuthMiddleware, (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser: AuthenticatedCaller }).authUser;
    res.json({ notifications: billing.listUserNotifications(authUser.uid) });
  });

  app.post("/api/billing/notifications/:id/read", billing.requireAuthMiddleware, (req: Request, res: Response) => {
    const authUser = (req as Request & { authUser: AuthenticatedCaller }).authUser;
    billing.markNotificationRead(authUser.uid, String(req.params.id || ""));
    res.json({ ok: true });
  });

  app.post("/api/billing/preview", billing.requireAuthMiddleware, (req: Request, res: Response) => {
    try {
      const authUser = (req as Request & { authUser: AuthenticatedCaller }).authUser;
      const { orderType, planId, billingCycle, creditPackageId } = req.body ?? {};
      const summary = billing.previewOrderCheckout(authUser, {
        orderType: orderType === "credits" ? "credits" : "subscription",
        planId,
        billingCycle,
        creditPackageId,
      });
      res.json(summary);
    } catch (err) {
      if (err instanceof BillingError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      return res.status(400).json({ error: "Invalid preview request.", code: "PREVIEW_ERROR" });
    }
  });

  app.post("/api/billing/checkout", billing.requireAuthMiddleware, async (req: Request, res: Response) => {
    try {
      const authUser = (req as Request & { authUser: AuthenticatedCaller }).authUser;
      const { orderType, planId, billingCycle, creditPackageId, locale } = req.body ?? {};
      const proto = (req.headers["x-forwarded-proto"] as string | undefined)?.split(",")[0]?.trim() || req.protocol || "http";
      const host = req.get("host") || "localhost:3000";
      const appOrigin = `${proto}://${host}`;
      const result = await billing.createPaymentCheckout(authUser, {
        orderType: orderType === "credits" ? "credits" : "subscription",
        planId,
        billingCycle,
        creditPackageId,
        locale,
        appOrigin,
      });
      res.json(result);
    } catch (err) {
      if (err instanceof BillingError) {
        return res.status(err.status).json({ error: err.message, code: err.code, details: err.details });
      }
      return res.status(500).json({ error: "Failed to initiate Chargily checkout.", code: "CHECKOUT_ERROR" });
    }
  });

  // Official Chargily Pay V2 Webhook endpoint (raw body HMAC-SHA256 verified, idempotent)
  app.post("/api/webhooks/chargily", (req: Request, res: Response) => {
    try {
      const rawBody = (req as Request & { rawBody?: Buffer }).rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), "utf8");
      const signature = req.get("signature") ?? (req.headers["signature"] as string | undefined);
      const outcome = billing.processChargilyWebhook(rawBody, signature);
      return res.status(200).json(outcome);
    } catch (err) {
      if (err instanceof BillingError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      return res.status(500).json({ error: "Webhook processing error.", code: "WEBHOOK_ERROR" });
    }
  });

  // Admin Billing & Subscriptions Console Endpoints
  app.get("/api/admin/billing/dashboard", billing.requireAdminMiddleware, (_req: Request, res: Response) => {
    res.json(billing.getAdminDashboardData());
  });

  app.get("/api/admin/billing/settings", billing.requireAdminMiddleware, (_req: Request, res: Response) => {
    res.json({ settings: billing.getSubscriptionSettings() });
  });

  app.post("/api/admin/billing/settings", billing.requireAdminMiddleware, (req: Request, res: Response) => {
    try {
      const authUser = (req as Request & { authUser: AuthenticatedCaller }).authUser;
      const settings = billing.updateSubscriptionSettingsAdmin(authUser, req.body ?? {});
      res.json({ settings });
    } catch (err) {
      if (err instanceof BillingError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      return res.status(400).json({ error: "Failed to update subscription settings.", code: "ADMIN_SETTINGS_ERROR" });
    }
  });

  app.post("/api/admin/billing/plans", billing.requireAdminMiddleware, (req: Request, res: Response) => {
    try {
      const authUser = (req as Request & { authUser: AuthenticatedCaller }).authUser;
      const saved = billing.upsertPlanAdmin(authUser, req.body ?? {});
      res.json({ plan: saved });
    } catch (err) {
      if (err instanceof BillingError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      return res.status(400).json({ error: "Failed to save subscription plan.", code: "ADMIN_PLAN_ERROR" });
    }
  });

  app.post("/api/admin/billing/credit-packages", billing.requireAdminMiddleware, (req: Request, res: Response) => {
    try {
      const authUser = (req as Request & { authUser: AuthenticatedCaller }).authUser;
      const saved = billing.upsertCreditPackageAdmin(authUser, req.body ?? {});
      res.json({ creditPackage: saved });
    } catch (err) {
      if (err instanceof BillingError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      return res.status(400).json({ error: "Failed to save credit package.", code: "ADMIN_PACK_ERROR" });
    }
  });

  app.post("/api/admin/billing/orders/:orderId/reconcile", billing.requireAdminMiddleware, (req: Request, res: Response) => {
    try {
      const authUser = (req as Request & { authUser: AuthenticatedCaller }).authUser;
      const order = billing.reconcileOrderAdmin(authUser, String(req.params.orderId || ""));
      res.json({ order });
    } catch (err) {
      if (err instanceof BillingError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      return res.status(400).json({ error: "Failed to reconcile order.", code: "RECONCILE_ERROR" });
    }
  });

  app.post("/api/admin/billing/credits/adjust", billing.requireAdminMiddleware, (req: Request, res: Response) => {
    try {
      const authUser = (req as Request & { authUser: AuthenticatedCaller }).authUser;
      const { targetUserId, amountDelta, reason } = req.body ?? {};
      const wallet = billing.adjustCreditsAdmin(authUser, String(targetUserId || ""), Number(amountDelta), String(reason || ""));
      res.json({ wallet });
    } catch (err) {
      if (err instanceof BillingError) {
        return res.status(err.status).json({ error: err.message, code: err.code });
      }
      return res.status(400).json({ error: "Failed to adjust credits.", code: "ADJUST_ERROR" });
    }
  });

  app.post("/api/analyze-inscription", billing.requireAuthMiddleware, async (req: Request, res: Response) => {
    let reservationId: string | null = null;
    try {
      const caller = (req as Request & { authUser: AuthenticatedCaller }).authUser;
      const ai = getAiClient();
      if (!ai) {
        return res.status(503).json({
          error: "GEMINI_API_KEY is not configured on the server. Configure GEMINI_API_KEY in AI Studio Secrets to enable real AI epigraphic vision analysis.",
          code: "GEMINI_KEY_MISSING",
        });
      }

      const {
        imageBase64,
        originalImageBase64,
        recoveryVariants,
        mimeType = "image/jpeg",
        imageHash,
        siteHint,
        regionHint,
        scriptHint,
        cropMode,
        lineNumber,
        imageQuality,
        cvDiagnostics,
        lineSegments,
        uiLanguage,
        forceContinuePartial,
      } = req.body ?? {};

      if (typeof imageBase64 !== "string" || imageBase64.trim().length < 32) {
        return res.status(400).json({
          error: "Invalid or missing inscription image payload.",
          code: "INVALID_IMAGE",
        });
      }

      const cleanBase64 = imageBase64.includes(",") ? imageBase64.split(",")[1] : imageBase64;
      if (cleanBase64.length > 16_000_000) {
        return res.status(413).json({
          error: "Image payload too large (max ~12MB).",
          code: "PAYLOAD_TOO_LARGE",
        });
      }

      const allowedMimes = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
      const safeMime = allowedMimes.has(String(mimeType).toLowerCase()) ? String(mimeType).toLowerCase() : "image/jpeg";

      const cleanHint = (val: unknown, maxLen = 120): string =>
        typeof val === "string"
          ? val.replace(/[\r\n\t<>`]/g, " ").trim().slice(0, maxLen)
          : "";

      const safeHash = cleanHint(imageHash, 64) || "EP-DZ-SCAN";
      const safeSite = cleanHint(siteHint, 120) || "Unknown — infer only if supported by epigraphy/toponyms";
      const safeRegion = cleanHint(regionHint, 120) || "Algeria / North Africa";
      const safeScript =
        cleanHint(scriptHint, 120) ||
        "Auto-detect (Latin, Libyco-Berber/Tifinagh, Punic, Neo-Punic, Ancient Greek, Arabic/Kufic, Byzantine)";
      const isSingleLineMode = cropMode === "line";

      const cleanOriginalBase64 =
        typeof originalImageBase64 === "string" && originalImageBase64.trim().length >= 32
          ? originalImageBase64.includes(",")
            ? originalImageBase64.split(",")[1]
            : originalImageBase64
          : undefined;

      const safeVariants = Array.isArray(recoveryVariants)
        ? recoveryVariants
            .filter(
              (v): v is { presetId: string; label: string; imageBase64: string; mimeType?: string } =>
                Boolean(v && typeof v === "object" && typeof v.imageBase64 === "string" && v.imageBase64.length >= 32),
            )
            .slice(0, 3)
            .map((v) => ({
              presetId: cleanHint(v.presetId, 48) || "variant",
              label: cleanHint(v.label, 80) || "Recovery Variant",
              imageBase64: v.imageBase64.includes(",") ? v.imageBase64.split(",")[1] : v.imageBase64,
              mimeType: allowedMimes.has(String(v.mimeType || "").toLowerCase())
                ? String(v.mimeType).toLowerCase()
                : "image/jpeg",
            }))
        : undefined;

      // Server-authoritative atomic entitlement reservation (Subscription Period -> Purchased Credits -> 1x Free Trial)
      const reservation = billing.reserveTranslationEntitlement(
        caller.uid,
        caller.email,
        isSingleLineMode ? "/api/analyze-inscription#line" : "/api/analyze-inscription",
        safeHash,
      );
      reservationId = reservation.reservationId;

      const { analysis, shouldRefundBilling } = await analyzeInscriptionMultiStage(ai, {
        imageBase64: cleanBase64,
        originalImageBase64:
          cleanOriginalBase64 && cleanOriginalBase64.length <= 16_000_000 ? cleanOriginalBase64 : undefined,
        recoveryVariants: safeVariants,
        mimeType: safeMime,
        imageHash: safeHash,
        siteHint: safeSite,
        regionHint: safeRegion,
        scriptHint: safeScript,
        cropMode: isSingleLineMode ? "line" : "full",
        lineNumber: typeof lineNumber === "number" ? lineNumber : undefined,
        imageQuality: imageQuality && typeof imageQuality === "object" ? imageQuality : null,
        cvDiagnostics: cvDiagnostics && typeof cvDiagnostics === "object" ? cvDiagnostics : null,
        lineSegments: Array.isArray(lineSegments) ? lineSegments : undefined,
        uiLanguage: uiLanguage === "fr" || uiLanguage === "en" ? uiLanguage : "ar",
        forceContinuePartial: Boolean(forceContinuePartial),
      });

      const outcome = resolveDetectionOutcome(analysis);
      if (outcome.state === "unavailable") {
        throw new EpigraphicPipelineError(outcome.userMessage.en, {
          status: 502,
          code: outcome.reasonCode || "DETECTION_UNAVAILABLE",
          stage: "inscription_detection",
          detectionState: "unavailable",
        });
      }

      if (shouldRefundBilling) {
        const resIdToRefund = reservationId;
        reservationId = null;
        if (resIdToRefund) {
          billing.failTranslationReservation(
            resIdToRefund,
            `Classification=${analysis.classification || "non_inscription"}: automatic entitlement refund.`,
          );
        }
        return res.json({
          source: "AI",
          model: MODEL_ID,
          engineVersion: analysis.engineVersion || OCR_ENGINE_VERSION,
          analysis,
          billing: {
            reservationId: reservation.reservationId,
            entitlementSource: reservation.entitlementSource,
            refunded: true,
            classification: analysis.classification,
          },
        });
      }

      reservationId = null;
      billing.confirmTranslationReservation(reservation.reservationId, String(analysis.fragmentId || safeHash), analysis);

      return res.json({
        source: "AI",
        model: MODEL_ID,
        engineVersion: analysis.engineVersion || OCR_ENGINE_VERSION,
        analysis,
        billing: {
          reservationId: reservation.reservationId,
          entitlementSource: reservation.entitlementSource,
          classification: analysis.classification,
        },
      });
    } catch (err) {
      if (err instanceof BillingError) {
        return res.status(err.status).json({ error: err.message, code: err.code, details: err.details });
      }
      const resIdToRefund = reservationId;
      reservationId = null;
      let refunded = false;

      if (err instanceof EpigraphicPipelineError) {
        console.error(`[analyze-inscription] Pipeline stage=${err.stage} code=${err.code}: ${err.message}`);
        if (resIdToRefund) {
          billing.failTranslationReservation(resIdToRefund, `${err.code}: ${err.message}`);
          refunded = true;
        }
        return res.status(err.status).json({
          error: err.message,
          code: err.code,
          stage: err.stage,
          detectionState: err.detectionState,
          refunded,
          partialAnalysis: err.partialAnalysis,
          billing: resIdToRefund ? { reservationId: resIdToRefund, refunded } : undefined,
        });
      }

      const info = extractGeminiError(err);
      console.error(`[analyze-inscription] Error code=${info.code} status=${info.status}: ${info.message}`);
      if (resIdToRefund) {
        billing.failTranslationReservation(resIdToRefund, info.message);
        refunded = true;
      }
      return res.status(info.status).json({
        error: info.message,
        code: info.code,
        detectionState: "api_failed",
        refunded,
        billing: resIdToRefund ? { reservationId: resIdToRefund, refunded } : undefined,
      });
    }
  });

  app.post("/api/assistant", async (req: Request, res: Response) => {
    try {
      const ai = createAiClient();
      if (!ai) {
        return res.status(503).json({
          error: "GEMINI_API_KEY is not configured on the server. Configure GEMINI_API_KEY in AI Studio Secrets to enable the Epigraphi AI Assistant.",
          code: "GEMINI_KEY_MISSING",
        });
      }

      const { messages, language = "ar", activeScan, sitesContext } = req.body ?? {};
      if (!Array.isArray(messages) || messages.length === 0) {
        return res.status(400).json({ error: "Messages array is required.", code: "INVALID_MESSAGES" });
      }

      const contents = normalizeChatContents(messages);
      if (contents.length === 0) {
        return res.status(400).json({ error: "At least one non-empty user message is required.", code: "INVALID_MESSAGES" });
      }

      const systemInstruction = buildAssistantSystemInstruction(language, activeScan, sitesContext, true);

      const callFastAssistant = async () => {
        try {
          return await ai.models.generateContent({
            model: MODEL_ID,
            contents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: "application/json",
              responseSchema: assistantResponseSchema,
            },
          });
        } catch (primaryErr) {
          const anyErr = primaryErr as { status?: number };
          if (anyErr?.status === 401 || anyErr?.status === 403) throw primaryErr;
          return await ai.models.generateContent({
            model: FAST_ASSISTANT_MODEL_ID,
            contents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              responseMimeType: "application/json",
              responseSchema: assistantResponseSchema,
            },
          });
        }
      };

      const response = await withGeminiRetry(callFastAssistant, 1);

      const rawText = response.text?.trim();
      if (!rawText) {
        return res.status(502).json({ error: "Empty assistant response.", code: "EMPTY_MODEL_RESPONSE" });
      }

      let parsed: { reply?: unknown; suggestedSiteId?: unknown; suggestedFollowUps?: unknown };
      try {
        parsed = JSON.parse(stripCodeFences(rawText));
      } catch {
        parsed = { reply: rawText, suggestedSiteId: "", suggestedFollowUps: [] };
      }

      const rawSite = typeof parsed.suggestedSiteId === "string" ? parsed.suggestedSiteId.trim() : "";
      const replyText = String(parsed.reply ?? rawText);
      const resolvedSiteId =
        resolveSuggestedSiteId(rawSite, sitesContext) ??
        detectSiteFromText(replyText, sitesContext);

      return res.json({
        reply: replyText,
        suggestedSiteId: resolvedSiteId,
        suggestedFollowUps: Array.isArray(parsed.suggestedFollowUps)
          ? parsed.suggestedFollowUps.filter((x): x is string => typeof x === "string" && x.trim().length > 0).slice(0, 3)
          : [],
      });
    } catch (err) {
      const info = extractGeminiError(err);
      return res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  app.post("/api/assistant/stream", async (req: Request, res: Response) => {
    try {
      const ai = createAiClient();
      if (!ai) {
        return res.status(503).json({
          error: "GEMINI_API_KEY is not configured on the server. Configure GEMINI_API_KEY in AI Studio Secrets to enable the Epigraphi AI Assistant.",
          code: "GEMINI_KEY_MISSING",
        });
      }

      const { messages, language = "ar", activeScan, sitesContext } = req.body ?? {};
      if (!Array.isArray(messages) || messages.length === 0) {
        return res.status(400).json({ error: "Messages array is required.", code: "INVALID_MESSAGES" });
      }

      const contents = normalizeChatContents(messages);
      if (contents.length === 0) {
        return res.status(400).json({ error: "At least one non-empty user message is required.", code: "INVALID_MESSAGES" });
      }

      const systemInstruction = buildAssistantSystemInstruction(language, activeScan, sitesContext, false);

      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders?.();

      let fullReply = "";
      let streamModel = MODEL_ID;
      let streamThinking = ThinkingLevel.LOW;

      const runStream = async (model: string, thinkingLevel: ThinkingLevel) => {
        const stream = await ai.models.generateContentStream({
          model,
          contents,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel },
          },
        });
        for await (const chunk of stream) {
          const piece = chunk.text;
          if (piece) {
            fullReply += piece;
            res.write(`data: ${JSON.stringify({ type: "delta", text: piece })}\n\n`);
          }
        }
      };

      try {
        await runStream(streamModel, streamThinking);
      } catch (primaryErr) {
        const anyErr = primaryErr as { status?: number };
        if (!fullReply && anyErr?.status !== 401 && anyErr?.status !== 403) {
          streamModel = FAST_ASSISTANT_MODEL_ID;
          streamThinking = ThinkingLevel.MINIMAL;
          await runStream(streamModel, streamThinking);
        } else if (!fullReply) {
          throw primaryErr;
        }
      }

      const trimmedReply = fullReply.trim();
      if (!trimmedReply) {
        res.write(`data: ${JSON.stringify({ type: "error", error: "Empty assistant response.", code: "EMPTY_MODEL_RESPONSE" })}\n\n`);
        return res.end();
      }

      const lastUserText = contents[contents.length - 1]?.parts?.[0]?.text || "";
      const suggestedSiteId =
        detectSiteFromText(lastUserText, sitesContext) ??
        detectSiteFromText(trimmedReply, sitesContext);

      const defaultFollowUps = suggestedSiteId
        ? language === "fr"
          ? [`Quelles inscriptions trouve-t-on à ${suggestedSiteId} ?`, `Histoire et monuments de ${suggestedSiteId}`]
          : language === "en"
          ? [`Key inscriptions found at ${suggestedSiteId}`, `History & monuments of ${suggestedSiteId}`]
          : [`أبرز النقوش المكتشفة في ${suggestedSiteId}`, `تاريخ ومعالم موقع ${suggestedSiteId}`]
        : language === "fr"
        ? ["Donnez-moi plus de détails", "Expliquez un exemple connexe"]
        : language === "en"
        ? ["Give me more details", "Explain a related example"]
        : ["أعطني تفاصيل إضافية", "اذكر لي مثالاً توضيحياً"];

      res.write(
        `data: ${JSON.stringify({
          type: "done",
          reply: trimmedReply,
          suggestedSiteId,
          suggestedFollowUps: defaultFollowUps,
        })}\n\n`,
      );
      return res.end();
    } catch (err) {
      const info = extractGeminiError(err);
      if (res.headersSent) {
        res.write(`data: ${JSON.stringify({ type: "error", error: info.message, code: info.code })}\n\n`);
        return res.end();
      }
      return res.status(info.status).json({ error: info.message, code: info.code });
    }
  });



  app.get("/api/sources/status", async (req: Request, res: Response) => {
    try {
      const refresh = req.query.refresh === "1" || req.query.refresh === "true";
      const status = await probeAllExternalSources(refresh);
      return res.json(status);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to probe external epigraphic portals";
      return res.status(500).json({ error: message, code: "SOURCES_STATUS_FAILED" });
    }
  });

  app.post("/api/sources/search", async (req: Request, res: Response) => {
    try {
      const { queryTerms, catalogId, edcsId, site, region, transcription, persons, deities, limit, forceRefresh } = req.body ?? {};
      const result = await searchMultiSourceCorpora({
        queryTerms,
        catalogId,
        edcsId,
        site,
        region,
        transcription,
        persons,
        deities,
        limit: typeof limit === "number" ? limit : 8,
        forceRefresh: Boolean(forceRefresh),
      });
      return res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Multi-source epigraphic search failed";
      return res.json({
        ok: true,
        reachable: false,
        queryUsed: "",
        strategiesUsed: [],
        results: [],
        multiSourceMatches: [],
        searchLog: [],
        verifiedPlaces: [],
        fromCache: false,
        checkedAt: new Date().toISOString(),
        error: message,
      });
    }
  });

  app.post("/api/edcs-search", async (req: Request, res: Response) => {
    try {
      const { queryTerms, edcsId, site, transcription } = req.body ?? {};
      const result = await searchMultiSourceCorpora({
        queryTerms,
        edcsId,
        site,
        transcription,
        limit: 8,
      });
      return res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to reach external databases";
      return res.json({
        ok: true,
        reachable: false,
        queryUsed: "",
        results: [],
        multiSourceMatches: [],
        searchLog: [],
        verifiedPlaces: [],
        error: message,
      });
    }
  });

  app.post("/api/interpret-reading", billing.requireAuthMiddleware, async (req: Request, res: Response) => {
    let reservationId: string | null = null;
    try {
      const caller = (req as Request & { authUser: AuthenticatedCaller }).authUser;
      const ai = getAiClient();
      if (!ai) {
        return res.status(503).json({
          error: "GEMINI_API_KEY is not configured on the server.",
          code: "GEMINI_KEY_MISSING",
        });
      }

      const { transcription, ocrOriginalText, site, region, scriptType, edcsMatches, uiLanguage } = req.body ?? {};
      if (typeof transcription !== "string" || transcription.trim().length < 2) {
        return res.status(400).json({ error: "Transcription text is required.", code: "INVALID_TRANSCRIPTION" });
      }

      const safeText = transcription.trim().slice(0, 6000);
      const safeOrig = typeof ocrOriginalText === "string" ? ocrOriginalText.trim().slice(0, 4000) : "";
      const safeSite = typeof site === "string" ? site.trim().slice(0, 120) : "Unknown";
      const safeRegion = typeof region === "string" ? region.trim().slice(0, 120) : "Algeria / North Africa";
      const safeScript = typeof scriptType === "string" ? scriptType.trim().slice(0, 120) : "Epigraphic script";

      const reservation = billing.reserveTranslationEntitlement(
        caller.uid,
        caller.email,
        "/api/interpret-reading",
        safeSite,
      );
      reservationId = reservation.reservationId;

      const { analysisPatch } = await interpretReadingMultiStage(ai, {
        transcription: safeText,
        ocrOriginalText: safeOrig,
        site: safeSite,
        region: safeRegion,
        scriptType: safeScript,
        edcsMatches: Array.isArray(edcsMatches) ? edcsMatches : undefined,
        uiLanguage: uiLanguage === "fr" || uiLanguage === "en" ? uiLanguage : "ar",
      });

      billing.confirmTranslationReservation(reservation.reservationId, `interpret:${safeSite}`, analysisPatch);
      reservationId = null;

      return res.json({
        source: "AI-Reinterpretation",
        model: MODEL_ID,
        analysisPatch,
        billing: {
          reservationId: reservation.reservationId,
          entitlementSource: reservation.entitlementSource,
        },
      });
    } catch (err) {
      if (err instanceof BillingError) {
        return res.status(err.status).json({ error: err.message, code: err.code, details: err.details });
      }
      const info = extractGeminiError(err);
      if (reservationId) {
        billing.failTranslationReservation(reservationId, info.message);
      }
      return res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  app.post("/api/field-assistant", async (req: Request, res: Response) => {
    try {
      const ai = createAiClient();
      if (!ai) {
        return res.status(503).json({
          error: "GEMINI_API_KEY is not configured on the server.",
          code: "GEMINI_KEY_MISSING",
        });
      }

      const { language = "ar", question = "", fieldRecord = {} } = req.body ?? {};
      const langLabel = language === "fr" ? "French" : language === "en" ? "English" : "Arabic";

      const fieldSummary = JSON.stringify(fieldRecord).slice(0, 3200);
      const safeQuestion = String(question || "").trim().slice(0, 1000);

      const fieldSchema = {
        type: Type.OBJECT,
        properties: {
          epistemicTag: { type: Type.STRING },
          disclaimer: { type: Type.STRING },
          physicalDescriptionDraft: { type: Type.STRING },
          cameraTips: { type: Type.ARRAY, items: { type: Type.STRING } },
          missingFields: { type: Type.ARRAY, items: { type: Type.STRING } },
          letterDocumentationGuidance: { type: Type.ARRAY, items: { type: Type.STRING } },
          researchQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
          directAnswer: { type: Type.STRING },
        },
        required: [
          "epistemicTag",
          "disclaimer",
          "physicalDescriptionDraft",
          "cameraTips",
          "missingFields",
          "letterDocumentationGuidance",
          "researchQuestions",
          "directAnswer",
        ],
      };

      const prompt = `You are the Epigraphi DZ Intelligent Field Documentation Assistant helping an archaeologist/researcher outdoors in Algeria.
Respond in ${langLabel}.

CRITICAL EPISTEMIC SAFETY RULES (NON-NEGOTIABLE):
1. NEVER assert dating, historical period, civilization, stone provenance, authenticity, author identity, or settled reading as confirmed fact.
2. Prefix/frame ALL historical or script observations strictly as unverified hypotheses requiring lab OCR & specialist review.
3. Set epistemicTag to "${language === "fr" ? "Suggestion non vérifiée — À valider par le chercheur" : language === "en" ? "Unverified Suggestion — Requires Researcher Review" : "اقتراح غير مؤكد — للمراجعة العلمية"}".
4. Never advise touching, rubbing, chalking, or cleaning carved stone; always uphold non-contact field photography rules.
5. Help organize the researcher's physical description draft strictly from what the researcher reported, flag incomplete metadata fields in their draft, suggest photography angles (diffuse raking light, perpendicular framing, centimeter scale, undamaged wide context), and propose investigative research questions for later Lab/Translation analysis.

Field draft context (user-supplied, unverified):
${fieldSummary}

Researcher request:
${safeQuestion || "Review my field record draft, suggest missing metadata, photography checklist, and a tentative physical description draft."}`;

      const runFieldModel = async () => {
        try {
          return await ai.models.generateContent({
            model: MODEL_ID,
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: "application/json",
              responseSchema: fieldSchema,
            },
          });
        } catch (err) {
          const anyErr = err as { status?: number };
          if (anyErr?.status === 401 || anyErr?.status === 403) throw err;
          return await ai.models.generateContent({
            model: FAST_ASSISTANT_MODEL_ID,
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              responseMimeType: "application/json",
              responseSchema: fieldSchema,
            },
          });
        }
      };

      const response = await withGeminiRetry(runFieldModel, 1);
      const rawText = response.text?.trim();
      if (!rawText) {
        return res.status(502).json({ error: "Empty response from field assistant.", code: "EMPTY_MODEL_RESPONSE" });
      }
      const parsed = JSON.parse(stripCodeFences(rawText));
      return res.json({
        source: "AI-Field-Assistant",
        model: MODEL_ID,
        suggestion: {
          ...parsed,
          unverified: true,
        },
      });
    } catch (err) {
      const info = extractGeminiError(err);
      return res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  app.post("/api/epigraphi-ai/test-connection", async (req: Request, res: Response) => {
    const requestedModel = String(req.body?.model || MODEL_ID);
    const allowedModels = new Set([MODEL_ID, FAST_ASSISTANT_MODEL_ID, "gemini-4-neon"]);
    const targetModel = allowedModels.has(requestedModel) ? requestedModel : MODEL_ID;

    const ai = createAiClient();
    const t0 = Date.now();
    let geminiOk = false;
    let geminiError: string | null = null;
    let geminiLatencyMs: number | null = null;

    if (!ai) {
      geminiError = "GEMINI_API_KEY is missing in server environment.";
    } else {
      try {
        const pingLevel =
          targetModel === FAST_ASSISTANT_MODEL_ID ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
        const pingRes = await withGeminiRetry(
          () =>
            ai.models.generateContent({
              model: targetModel,
              contents: [{ role: "user", parts: [{ text: "Respond strictly with OK" }] }],
              config: {
                thinkingConfig: { thinkingLevel: pingLevel },
              },
            }),
          1,
        );
        geminiLatencyMs = Date.now() - t0;
        geminiOk = Boolean(pingRes.text?.trim());
        if (!geminiOk) geminiError = "Empty ping response from Gemini model.";
      } catch (err) {
        geminiLatencyMs = Date.now() - t0;
        geminiError = extractGeminiError(err).message;
      }
    }

    const e0 = Date.now();
    let edcsOk = false;
    let edcsLatencyMs: number | null = null;
    let edcsError: string | null = null;
    try {
      await fetchEdcsJson("/data/indexes/lookups.json", 4500);
      edcsLatencyMs = Date.now() - e0;
      edcsOk = true;
    } catch (err) {
      edcsLatencyMs = Date.now() - e0;
      edcsError = err instanceof Error ? err.message : "EDCS unreachable";
    }

    return res.json({
      geminiConfigured: Boolean(ai),
      geminiOk,
      activeModel: targetModel,
      geminiLatencyMs,
      geminiError,
      edcsOk,
      edcsLatencyMs,
      edcsError,
      checkedAt: new Date().toISOString(),
    });
  });

  app.post("/api/epigraphi-ai", async (req: Request, res: Response) => {
    try {
      const ai = createAiClient();
      if (!ai) {
        return res.status(503).json({
          error: "GEMINI_API_KEY is not configured on the server. Configure GEMINI_API_KEY in AI Studio Secrets to enable Epigraphi AI.",
          code: "GEMINI_KEY_MISSING",
        });
      }

      const {
        messages,
        language = "ar",
        targetLanguage = "auto",
        tool = "chat",
        responseMode = "balanced",
        modelPreference = MODEL_ID,
        activeContext = null,
        localRagSnippets = [],
        enableEdcsRag = true,
        imageBase64 = null,
        mimeType = "image/jpeg",
        sitesContext = [],
      } = req.body ?? {};

      if (!Array.isArray(messages) || messages.length === 0) {
        return res.status(400).json({ error: "Messages array is required.", code: "INVALID_MESSAGES" });
      }

      const contents = normalizeChatContents(messages);
      if (contents.length === 0) {
        return res.status(400).json({ error: "At least one non-empty user message is required.", code: "INVALID_MESSAGES" });
      }

      const lastUserText = contents[contents.length - 1]?.parts?.[0]?.text || "";
      const safeContextSummary = activeContext ? JSON.stringify(activeContext).slice(0, 3500) : "None";
      const safeLocalSnippets = Array.isArray(localRagSnippets) ? localRagSnippets.slice(0, 12) : [];

      let edcsLiveResults: Array<{
        edcsId: string;
        url: string;
        title: string;
        publications: string[];
        place?: string;
        province?: string;
        dating?: string;
        rawText: string;
        matchScore: number;
        verificationStatus: string;
      }> = [];
      let edcsReachable = false;

      if (enableEdcsRag) {
        try {
          const ctxObj = (activeContext && typeof activeContext === "object" ? activeContext : {}) as Record<string, unknown>;
          const ctxTranscription = typeof ctxObj.transcription === "string" ? ctxObj.transcription : undefined;
          const ctxSite = typeof ctxObj.site === "string" ? ctxObj.site : undefined;
          const edcsMatchInQuery = lastUserText.match(/\bEDCS-?\d{3,8}\b/i)?.[0];
          const explicitKeywords = lastUserText
            .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
            .split(/\s+/)
            .filter((w) => /^[A-Za-z]{3,}$/.test(w))
            .slice(0, 4);

          if (edcsMatchInQuery || ctxTranscription || ctxSite || explicitKeywords.length > 0 || tool === "find_references") {
            const lookup = await searchMultiSourceCorpora({
              edcsId: edcsMatchInQuery,
              transcription: ctxTranscription || (explicitKeywords.length > 0 ? explicitKeywords.join(" ") : undefined),
              site: ctxSite,
              queryTerms: explicitKeywords,
              limit: 4,
            });
            edcsReachable = lookup.reachable;
            edcsLiveResults = lookup.results;
          }
        } catch {
          edcsReachable = false;
        }
      }

      const allowedTools: Record<string, string> = {
        chat: "General scholarly conversation grounded in the supplied RAG corpus and current app context.",
        explain: "Explain Inscription: Decompose the inscription structure, lines, paleography, Leiden conventions, and historical formulas.",
        abbreviations: "Analyze Abbreviations: Expand every epigraphic abbreviation/siglum in the text; explicitly list ambiguous multiple valid expansions.",
        compare: "Compare Readings: Compare candidate readings or specimens objectively, distinguishing confirmed differences from tentative hypotheses.",
        find_references: "Find References: Surface ONLY real citations retrieved in localRagSnippets or live EDCS matches; mark anything unverified clearly.",
        research_questions: "Build Research Questions: Generate concrete, testable academic epigraphy research questions and archival steps.",
        summarize: "Summarize Research: Synthesize notes, active specimen, and discussion points into a structured executive research summary.",
        translate: "Translate Epigraphic Text: Deliver Literal, Linguistic, and Contextual Interpretive layers preserving lacunae '[---]'.",
        review_interpretation: "Review Historical Interpretation: Audit claims step-by-step against actual epigraphic evidence to catch overclaiming.",
        prepare_report: "Prepare Academic Report Draft: Produce a clear academic report draft separating Provenance, Diplomatic Text, Apparatus, Commentary, and Verified Bibliography.",
      };
      const toolDirective = allowedTools[String(tool)] || allowedTools.chat;

      const replyLanguageInstruction =
        targetLanguage && targetLanguage !== "auto"
          ? `Reply strictly in ${targetLanguage === "fr" ? "French" : targetLanguage === "en" ? "English" : "Arabic"} as explicitly requested, while keeping ancient Latin/Greek/Punic/Libyco-Berber inscription excerpts verbatim.`
          : `Reply in the language the user used (interface fallback: ${language === "fr" ? "French" : language === "en" ? "English" : "Arabic"}), keeping ancient inscription excerpts verbatim.`;

      const lengthNote =
        responseMode === "concise"
          ? "Keep the response concise and scannable (4-6 sentences + key bullets)."
          : responseMode === "scholarly_detailed"
          ? "Provide a deep, comprehensive scholarly response organized cleanly with clear headings."
          : "Provide a balanced, structured scholarly answer.";

      const epigraphiAiSchema = {
        type: Type.OBJECT,
        properties: {
          reply: { type: Type.STRING },
          epistemicClassification: { type: Type.STRING },
          confirmedStatements: { type: Type.ARRAY, items: { type: Type.STRING } },
          hypothesesAndUncertainties: { type: Type.ARRAY, items: { type: Type.STRING } },
          insufficientEvidence: { type: Type.BOOLEAN },
          missingEvidenceNote: { type: Type.STRING },
          citations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                sourceType: { type: Type.STRING },
                citation: { type: Type.STRING },
                url: { type: Type.STRING },
                excerpt: { type: Type.STRING },
                verificationStatus: { type: Type.STRING },
              },
              required: ["title", "sourceType", "citation", "verificationStatus"],
            },
          },
          suggestedSiteId: { type: Type.STRING },
          suggestedFollowUps: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          "reply",
          "epistemicClassification",
          "confirmedStatements",
          "hypothesesAndUncertainties",
          "insufficientEvidence",
          "citations",
          "suggestedFollowUps",
        ],
      };

      const systemInstruction = `You are Epigraphi AI (المساعد الذكي لعلم النقوش) inside Epigraphi DZ.
You operate strictly with Scientific Integrity & Retrieval-Augmented Grounding (RAG).

ACTIVE RESEARCH TOOL MODE: ${tool} — ${toolDirective}
LANGUAGE RULE: ${replyLanguageInstruction}
RESPONSE LENGTH: ${lengthNote}

CRITICAL ANTI-HALLUCINATION & EPISTEMIC RULES (NON-NEGOTIABLE):
1. NEVER invent catalog IDs (CIL, ILAlg, ILAfr, EDCS-...), missing stone letters, personal names, imperial dates, or URLs not present in the retrieved RAG records or confirmed standard epigraphic handbooks (e.g., Cagnat, Lassère, Gsell).
2. Explicitly set 'epistemicClassification' to strictly one of:
   - "confirmed_fact" (only directly verified stone/corpus facts)
   - "scholarly_source" (directly grounded in cited EDCS / scholarly bibliography)
   - "probable_reading" (supported probable epigraphic reading)
   - "interpretive_hypothesis" (scholarly hypothesis requiring further confirmation)
   - "automated_suggestion" (AI draft / working suggestion)
   - "needs_verification" (cannot yet be confirmed)
   - "insufficient_evidence" (user asked for definitive reading/ref/dating without enough legible text or evidence — explicitly explain what evidence is missing!)
3. Separate verified statements ('confirmedStatements') from hypotheses/uncertainties ('hypothesesAndUncertainties').
4. ONLY include citations in 'citations' that actually come from LOCAL RAG SNIPPETS, LIVE EDCS RESULTS below, or explicit verifiable handbook references. For 'sourceType', use one of: "edcs", "local_corpus", "user_scan", "site_profile", "community_post". Set 'verificationStatus' honestly ("verified" | "partial" | "needs_verification").
5. Keep ALL ancient inscription snippets verbatim (never alter or erase '[---]' or Leiden brackets).

ACTIVE APP CONTEXT:
${safeContextSummary}

LOCAL RETRIEVED RAG SNIPPETS (User scans, curated Algerian sites, epigraphic lexicon, published community records):
${safeLocalSnippets.length > 0 ? JSON.stringify(safeLocalSnippets).slice(0, 5000) : "[]"}

LIVE EDCS DATABASE RESULTS (Reachable=${edcsReachable}):
${edcsLiveResults.length > 0 ? JSON.stringify(edcsLiveResults).slice(0, 4000) : "[]"}`;

      // Attach optional image to the latest user turn if provided
      const finalContents = contents.map((turn, idx) => {
        if (idx === contents.length - 1 && turn.role === "user" && typeof imageBase64 === "string" && imageBase64.trim().length > 32) {
          const cleanB64 = imageBase64.includes(",") ? imageBase64.split(",")[1] : imageBase64;
          const allowedMimes = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
          const safeMime = allowedMimes.has(String(mimeType).toLowerCase()) ? String(mimeType).toLowerCase() : "image/jpeg";
          return {
            role: "user" as const,
            parts: [
              { inlineData: { mimeType: safeMime, data: cleanB64 } },
              { text: turn.parts[0].text },
            ],
          };
        }
        return turn;
      });

      const allowedModels = new Set([MODEL_ID, FAST_ASSISTANT_MODEL_ID, "gemini-4-neon"]);
      const primaryModel = allowedModels.has(String(modelPreference)) ? String(modelPreference) : MODEL_ID;

      const executeAi = async () => {
        try {
          return await ai.models.generateContent({
            model: primaryModel,
            contents: finalContents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: primaryModel === MODEL_ID ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW },
              responseMimeType: "application/json",
              responseSchema: epigraphiAiSchema,
            },
          });
        } catch (primaryErr) {
          const anyErr = primaryErr as { status?: number };
          if (anyErr?.status === 401 || anyErr?.status === 403 || primaryModel === FAST_ASSISTANT_MODEL_ID) {
            throw primaryErr;
          }
          return await ai.models.generateContent({
            model: FAST_ASSISTANT_MODEL_ID,
            contents: finalContents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
              responseMimeType: "application/json",
              responseSchema: epigraphiAiSchema,
            },
          });
        }
      };

      const response = await withGeminiRetry(executeAi, 1);
      const rawText = response.text?.trim();
      if (!rawText) {
        return res.status(502).json({ error: "Empty response returned from Epigraphi AI.", code: "EMPTY_MODEL_RESPONSE" });
      }

      const parsed = JSON.parse(stripCodeFences(rawText));
      const rawSite = typeof parsed.suggestedSiteId === "string" ? parsed.suggestedSiteId.trim() : "";
      const replyText = String(parsed.reply ?? "");
      const resolvedSiteId =
        resolveSuggestedSiteId(rawSite, sitesContext) ??
        detectSiteFromText(replyText, sitesContext);

      return res.json({
        reply: replyText,
        epistemicClassification: parsed.epistemicClassification || "automated_suggestion",
        confirmedStatements: Array.isArray(parsed.confirmedStatements) ? parsed.confirmedStatements.slice(0, 12) : [],
        hypothesesAndUncertainties: Array.isArray(parsed.hypothesesAndUncertainties) ? parsed.hypothesesAndUncertainties.slice(0, 12) : [],
        insufficientEvidence: Boolean(parsed.insufficientEvidence),
        missingEvidenceNote: typeof parsed.missingEvidenceNote === "string" ? parsed.missingEvidenceNote : "",
        citations: Array.isArray(parsed.citations) ? parsed.citations.slice(0, 12) : [],
        edcsMatches: edcsLiveResults,
        suggestedSiteId: resolvedSiteId,
        suggestedFollowUps: Array.isArray(parsed.suggestedFollowUps)
          ? parsed.suggestedFollowUps.filter((x: unknown): x is string => typeof x === "string" && x.trim().length > 0).slice(0, 4)
          : [],
        ragMeta: {
          localCount: safeLocalSnippets.length,
          edcsCount: edcsLiveResults.length,
          edcsReachable,
          modelUsed: primaryModel,
          toolUsed: tool,
        },
      });
    } catch (err) {
      const info = extractGeminiError(err);
      return res.status(info.status).json({ error: info.message, code: info.code });
    }
  });

  if (!process.env.VITEST) {
    if (process.env.NODE_ENV !== "production") {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(__dirname, "dist");
      app.use(express.static(distDir));
       app.get("/{*splat}", (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  return { app, billing };
}

async function startServer() {
  const { app } = await createApp();
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Epigraphi DZ Server] Listening on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VITEST) {
  startServer().catch((err) => {
    console.error("Failed to start Epigraphi DZ server:", err);
    process.exit(1);
  });
}
