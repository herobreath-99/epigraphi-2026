# Epigraphi DZ — Security Architecture Specification (Phases 1–7)

## Phase 0 Security Contract & Twelve Dirty Dozen Mitigations

1. **Private Field Records vs. Public Atlas Isolation**:
   - Unapproved `field_records` (`draft`, `submitted`, `under_review`, `needs_more_info`, `rejected`) have `visibility: "private"` enforced by Firestore rules.
   - Only `isAdmin()` can transition `reviewStatus` to `under_review`, `needs_more_info`, `accepted`, or `rejected`, and only when `reviewStatus == 'accepted'` can `visibility` become `'public'` or `verificationLabel` leave `'pending_verification'`.
   - Public Atlas queries ONLY match `visibility == 'public' && reviewStatus == 'accepted'`, preventing any leak of private draft GPS coordinates or sensitive field discoveries.

2. **Ownership & Role-Based Access Control (RBAC)**:
   - Researchers (`request.auth.token.email_verified == true`) can create `field_records`, `notes`, and `media` strictly for their own `userId == request.auth.uid`.
   - Researchers CANNOT self-approve, self-verify, alter `reviewedBy` / `reviewedAt`, or modify accepted records beyond attaching a `linkedScanId` to connect their own Lab scan.
   - Reviewers (`isAdmin()`, bootstrapped admin `haydert469@gmail.com` or `/admins/{uid}`) perform review transitions and write immutable entries to `/field_review_history/{historyId}`.

3. **Schema & Bounds Hardening**:
   - Every rule enforces `isValidId(docId)` (`^[a-zA-Z0-9_-]{1,128}$`) on single-document operations (`get`, `create`, `update`, `delete`).
   - Every string field enforces `.size() <= maxLen`, coordinates enforce geographic ranges (`-90 <= latitude <= 90`, `-180 <= longitude <= 180`), and `affectedKeys().hasOnly(...)` restricts every `update` path.
   - `createdAt == request.time` on creates and `createdAt == existing().createdAt && updatedAt == request.time` on updates.

4. **Master Gate Without List Scaling Issues**:
   - Single-doc subcollection writes (`/field_records/{recordId}/media/{mediaId}`, `/field_records/{recordId}/notes/{noteId}`, `/ai_conversations/{conversationId}/messages/{messageId}`) verify parent record ownership via `get(...)`.
   - `allow list` rules NEVER call `get()` or `exists()`, reading authorization fields directly on the collection document.

5. **Immutability of Audit Trails & Existing Core Collections**:
   - `/field_review_history/{historyId}`, `/wallet_transactions/{txId}`, `/ai_usage_logs/{logId}`, and `/community_moderation_logs/{logId}` are append-only (`update, delete: if false`).
   - Pre-existing `/profiles`, `/scans`, `/research_folders`, `/wallets`, `/ccp_requests`, `/comparison_sessions`, `/admins` rules remain intact with zero relaxation.

6. **API & Client-Side Safety**:
   - `GEMINI_API_KEY` remains strictly server-side in `server.ts` (`/api/epigraphi-ai`, `/api/epigraphi-ai/test-connection`, `/api/field-assistant`, `/api/assistant` validate payloads and never render or store API keys in frontend state or client bundles).
   - Geolocation consent is strictly opt-in; user personal location coordinates are never persisted unless explicitly saved inside a researcher's own field record.

## Phase 7 Epigraphi AI & Scientific Community Security Contract

7. **Private AI Chat Isolation (`ai_conversations` & `ai_conversations/{id}/messages`)**:
   - Every AI conversation thread and message belongs strictly to `userId == request.auth.uid`. No user or community endpoint can read, list, or inject another user's private conversations or private scans/field drafts.
   - RAG retrieval executes strictly over: (a) authorized records already owned by the signed-in researcher in their current session, (b) curated public Algerian site & epigraphic corpus files, (c) `published` public community posts, and (d) live verified EDCS responses.

8. **AI Usage Ledger, Idempotent Credit Handling & Admin Settings**:
   - `/ai_settings/global` is readable by signed-in users (`get` only, `list: if false`) and writable exclusively by `isAdmin()`.
   - Paid AI tool execution (when enabled by admin) uses atomic Firestore `wallets` transactions guarded by unique `clientRequestId` in `/ai_usage_logs/{logId}` so network retries never double-debit and failed AI calls trigger automatic refund transactions.

9. **Community Privacy & Anti-Self-Verification (`community_profiles`)**:
   - Public community profiles strictly omit email, phone numbers, and private settings; visibility of bio, institution, activity, and public passports is governed by opt-in boolean toggles.
   - `verifiedResearcher` and `accountStatus` (`active`, `warned`, `suspended`) are strictly admin-controlled fields; regular users can never self-assign verification badges or clear moderation statuses.

10. **Group Membership Isolation, Peer Review Integrity & Moderation Audit Trail**:
    - Private and approval-required `community_groups` restrict post listing/reading strictly to `memberIds` (maintained by group owners/moderators/admins).
    - `peer_review_requests` never permit external reviewers to overwrite the original author's readings directly; reviewers submit `peer_review_comments` and only the author accepts or declines proposals while preserving prior revisions in `acceptedRevisionHistory`.
    - Content reports (`/community_reports`) create actionable moderation queues; every admin moderation action writes an immutable entry to `/community_moderation_logs`.

## Phase 8 Production Launch Security Contract

11. **Server Hardening, Rate Limiting & Privacy Indexing**:
    - Express sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(self), geolocation=(self), microphone=()` (preserving iFrame embedding without `X-Frame-Options: DENY`).
    - Sliding-window per-IP rate limiting protects `/api/*` endpoints with `429` + `Retry-After`.
    - `public/robots.txt` disallows private workspaces (`/dashboard`, `/scanner`, `/wallet`, `/passport`, `/admin`, etc.); dynamic `<meta name="robots" content="noindex, nofollow">` protects private workspace and unaccepted passport routes.
    - Immutable launch audit snapshots (`/launch_audit_snapshots`) are admin-only (`create`, `get`, `list`).

## Phase 10 Commercial Subscription, Free Trial, Credits & Chargily Pay V2 Security Contract

12. **Account-Bound Free Trial & Server-Authoritative Entitlements (`free_trial_usage`, `user_subscriptions`, `subscription_periods`, `credit_wallets`)**:
    - Every AI translation call (`POST /api/analyze-inscription`, `POST /api/interpret-reading`) requires a valid Firebase ID Token (`Authorization: Bearer <token>`) verified server-side against Google `securetoken@system.gserviceaccount.com` RS256 certificates.
    - The client cannot supply prices, grant credits, reset trial eligibility, or self-activate subscriptions. Firestore rules block all client writes (`allow create, update, delete: if false`) on `free_trial_usage`, `user_subscriptions`, `subscription_periods`, `credit_wallets`, `credit_transactions`, `payment_orders`, `payment_events`, and `subscription_audit_logs`.
    - `free_trial_usage` enforces strict atomic locking (`FREE_TRIAL_AVAILABLE` -> `FREE_TRIAL_PROCESSING` -> `FREE_TRIAL_USED` / `FREE_TRIAL_FAILED`) inside ACID SQLite transactions so concurrent requests never double-grant free runs and failed AI responses reset eligibility safely.

13. **Chargily Pay API V2 Test-Mode Enforcement & Webhook Authenticity (`payment_orders`, `payment_events`)**:
    - `CHARGILY_API_KEY` stays strictly server-side (`process.env`). Checkout pricing is computed exclusively from active `subscription_plans` / `credit_packages` rows in DZD.
    - `CHARGILY_LIVE_ENABLED` defaults to `false` (`CHARGILY_MODE=test`). Orders keep `livemode = false`, and Test-mode `PAID` transactions are strictly excluded from `confirmedLiveRevenueDzd`.
    - `/payments/success` is purely informational and never activates plans or adds credits. Fulfillment executes exclusively inside `POST /api/webhooks/chargily` after timing-safe HMAC-SHA256 verification of the raw unparsed request body (`signature` header), order lookup, amount/currency/livemode equality checks, and idempotent `payment_events.event_id` uniqueness.

## Phase 12 Multilingual Translation & Epigraphic Reference Security Contract

14. **External Epigraphic Research Portals & Honest Availability**:
    - Scholarly portal links in `EdcsReferencesPanel` (`guides.library.harvard.edu`, `libguides.princeton.edu`, `aarome.org`, `mnamon.sns.it`, `edh.ub.uni-heidelberg.de`, `edcs.hist.uzh.ch`, and `www.eagle-network.eu`) report verified vs. unavailable status honestly without scraping or bypassing WAF-restricted endpoints.

