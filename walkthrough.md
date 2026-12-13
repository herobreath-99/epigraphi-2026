# Epigraphi DZ — Phase 8 Security Audit & Production Walkthrough

# Security Summary

## 1. Threat Modeling & Risk Posture
Epigraphi DZ processes researcher-owned epigraphic scans, private field GPS drafts, manual CCP credit verification records, server-side Google Gemini API proxies, external EDCS lookups, and Phase 8 Epigraphi Academy learning/certificate records. Primary threats mitigated:
- **Client-Side Secret Exposure**: Ensure `GEMINI_API_KEY` and server configuration never enter `VITE_*` bundles or frontend responses. Verified zero occurrences of `AIza` / `sk-` / raw Gemini keys in `src/`.
- **Authorization & RBAC Bypass**: Prevent non-admin users from publishing Academy lessons, modifying `academy_progress` completion without meeting `completionRule`, issuing certificates without completed progress, un-revoking revoked certificates, reading private `field_records`, or accessing `/admin/launch`.
- **API Abuse & Missing HTTP Security Headers**: Enforce per-IP sliding-window rate limiting on `/api/*` and set browser security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), geolocation=(self), microphone=()`) without setting `X-Frame-Options: DENY` so AI Studio iFrame embedding remains functional.
- **Crawler / Privacy Leakage**: Restrict `public/robots.txt` and dynamic `<meta name="robots" content="noindex, nofollow">` so search engines index only public entry/Academy/legal routes and never index `/dashboard`, `/wallet`, `/passport`, `/field-explorer`, or `/admin`.

## 2. Static & Dependency Security Scan (`bun audit`)
Ran `bun audit` against `bun.lock`:
- **Total Upstream Advisories Reported**: 20 (2 critical, 3 high, 13 moderate, 2 low):
  - Dev/test-only: `vitest` -> `tinypool` (2 critical), `vite` / `esbuild` / `@vitest/mocker` (moderate/high). These packages execute strictly in local dev/test workflows, not production server request handlers.
  - Runtime transitive/direct: `zod@3.25.76` (high `<4.6.6` oversized collection DOS), `react-router@6.30.6` (moderate `<7.18.0`), `@grpc/grpc-js@1.9.16` (via Firebase SDK). Documented in `/admin/launch` as open upstream dependency advisories because upgrading across major breaking semvers (`zod@4`, `react-router@7`) requires planned framework migration.
- **Code Pattern Scan**: Zero `eval()`, zero `new Function()`, zero `document.write()`, zero `innerHTML`; the only `dangerouslySetInnerHTML` in `/src/components/ui/chart.tsx` generates scoped `<style>` rules from internal `ChartConfig` tokens.

## 3. Remediated Findings in Phase 8
| Finding | Risk | Resolution Applied | File(s) |
| :--- | :--- | :--- | :--- |
| Missing HTTP security headers | Medium | Added `nosniff`, `Referrer-Policy`, `Permissions-Policy`, disabled `X-Powered-By` | `/server.ts` |
| Unthrottled `/api/*` AI routes | Medium | Added sliding-window per-IP rate limiter (`429` + `Retry-After`) | `/server.ts` |
| Permissive `robots.txt` (`Allow: /`) | Medium | Explicitly disallowed all private/admin/passport/API routes + added `SeoHead.tsx` `noindex` | `/public/robots.txt`, `/src/components/SeoHead.tsx` |
| Missing Academy & Certificate RBAC | Critical | Added schema-validated `firestore.rules`, quiz-gated completion enforcement, terminal revocation lock, linted via `@firebase/eslint-plugin-security-rules`, and deployed | `/firestore.rules`, `/firebase-blueprint.json`, `/security_spec.md` |
| Unverified workspace backup integrity | Low | Implemented SHA-256 checksummed JSON export + restore validator | `/src/lib/backupAndAudit.ts` |

---

## PoC Verification

### Verification 1 — Firestore Rules Lint & Cloud Deployment
1. Executed `npx eslint firestore.rules` (`@firebase/eslint-plugin-security-rules`): exited `0` with zero warnings or errors.
2. Deployed updated rules to Cloud Firestore database `ai-studio-epigraphia-1871353c-e6de-4ef2-938f-1ba683304f21` via `deploy_firebase`: succeeded.

### Verification 2 — Server Security Headers, Health Audit & Rate Limiter
1. `GET /api/health` and `GET /api/launch-audit/health` return `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `X-RateLimit-Remaining` headers with zero secret exposure.
2. Exceeding window limit returns HTTP `429` JSON `{ code: "RATE_LIMIT_EXCEEDED" }` with `Retry-After`.

### Verification 3 — Release-Gate Automated Test Suite (`npx vitest run`)
Executed full Phase 1–8 Vitest suite verifying empty-state honesty, multi-reading grading tolerance, certificate revocation rendering, non-admin 403 rejection on `/admin/launch`, SHA-256 backup tampering detection, and `robots.txt` / `sitemap.xml` / `firestore.rules` invariants.
