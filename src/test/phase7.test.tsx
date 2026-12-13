import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { LanguageProvider } from "@/i18n/LanguageContext";
import { detectRouteContextType, AssistantProvider } from "@/contexts/AssistantContext";
import { retrieveLocalRagSnippets } from "@/lib/epigraphiAiRag";
import FloatingAssistant from "@/components/assistant/FloatingAssistant";
import CommunityPage from "@/pages/CommunityPage";
import CommunityProfilePage from "@/pages/CommunityProfilePage";
import * as epigraphiApi from "@/lib/epigraphiApi";
import * as phase7Store from "@/lib/phase7Store";
import * as firestoreStore from "@/lib/firestoreStore";
import type { FieldRecord, ScanRecord } from "@/lib/firestoreStore";
import type { CommunityPostRecord, CommunityProfileRecord, PeerReviewRequestRecord } from "@/lib/phase7Store";

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    user: {
      uid: "user-test-1",
      email: "researcher.private@example.com",
      displayName: "Dr. Amine Belkacem",
      photoURL: null,
    },
    loading: false,
    signOut: vi.fn(),
  }),
}));

const SAMPLE_SCAN: ScanRecord = {
  id: "scan-timgad-01",
  user_id: "user-test-1",
  fragment_id: "TMG-2026-01",
  title: "Timgad Legio III Augusta Dedication",
  site: "Timgad",
  region: "Batna",
  script_type: "Latin",
  manual_transcription: "D(is) M(anibus) s(acrum) L(ucio) Valerio LEG III AVG",
  image_url: null,
  enhanced_image_url: null,
  notes: "Clear incised capitals",
  source_reliability: "high",
  created_at: "2026-11-20T10:00:00Z",
  updated_at: "2026-11-20T10:00:00Z",
  analysis: {
    ocrOriginalText: "D M S L VALERIO LEG III AVG",
    scriptType: "Latin",
    site: "Timgad",
  } as ScanRecord["analysis"],
};

const SAMPLE_FIELD: FieldRecord = {
  id: "fld-101",
  userId: "user-test-1",
  clientRequestId: "req-101",
  revision: 1,
  digitalPassportId: "EP-DZ-FLD-101",
  title: "Lambaesis Altar Fragment",
  description: "Weathered limestone inscription near praetorium",
  siteName: "Lambaesis",
  siteSlug: "lambaesis",
  region: "Batna",
  discoverySource: "field_capture",
  civilization: "Roman",
  periodEstimate: "2nd Century CE",
  scriptType: "Latin",
  language: "Latin",
  material: "Limestone",
  surfaceState: "Eroded",
  inscriptionOrientation: "Horizontal",
  researcherNotes: "",
  latitude: 35.487,
  longitude: 6.256,
  gpsAccuracyMeters: 12,
  capturedAt: "2026-11-20T08:00:00Z",
  coordinateStatus: "human_reviewed",
  primaryPhotoThumb: null,
  perceptualHash: null,
  photoCount: 1,
  extractedTextHint: "IMP CAESARI TRAIANO HADRIANO",
  legacyIdHint: null,
  reviewStatus: "accepted",
  visibility: "public",
  verificationLabel: "accepted_field_discovery",
  reviewReason: null,
  reviewedBy: "admin-1",
  reviewedAt: "2026-11-20T09:00:00Z",
  linkedExistingId: null,
  linkedScanId: null,
  createdAt: "2026-11-20T08:00:00Z",
  updatedAt: "2026-11-20T09:00:00Z",
};

const SAMPLE_PUBLISHED_POST: CommunityPostRecord = {
  id: "post-pub-1",
  authorId: "user-other-2",
  authorName: "Prof. Nadia Khelifi",
  authorAvatar: null,
  authorVerifiedSnapshot: true,
  status: "published",
  kind: "publication",
  category: "inscription_reading",
  groupId: null,
  groupVisibility: null,
  memberIds: [],
  title: "Notes on Timgad Honorary Base",
  body: "Comparison of Trajanic lettering across Timgad forum slabs.",
  epigraphicExcerpt: "IMP CAES DIVI NERVAE F TRAIANO",
  references: ["CIL VIII 2355"],
  tags: ["Timgad", "Latin"],
  mediaUrls: [],
  linkedRecordType: null,
  linkedRecordId: null,
  linkedPassportSnapshot: null,
  peerReviewRequested: true,
  commentCount: 0,
  reactionCount: 2,
  moderationReason: null,
  createdAt: "2026-11-22T12:00:00Z",
  updatedAt: "2026-11-22T12:00:00Z",
};

const SAMPLE_DRAFT_POST: CommunityPostRecord = {
  ...SAMPLE_PUBLISHED_POST,
  id: "post-draft-9",
  status: "draft",
  title: "Secret Unpublished Timgad Draft",
};

const SAMPLE_PRIVATE_GROUP_POST: CommunityPostRecord = {
  ...SAMPLE_PUBLISHED_POST,
  id: "post-group-8",
  groupId: "grp-private-1",
  groupVisibility: "private",
  title: "Private Group Timgad Note",
};

describe("Phase 7: Epigraphi AI Assistant & Scientific Community", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("retrieves authorized local RAG snippets from scans, sites, lexicon, and published posts only", () => {
    const snippets = retrieveLocalRagSnippets({
      queryText: "Timgad D M LEG III AVG honorary base",
      activeContext: { scanId: "scan-timgad-01", site: "Timgad" },
      scans: [SAMPLE_SCAN],
      fieldRecords: [SAMPLE_FIELD],
      communityPosts: [SAMPLE_PUBLISHED_POST, SAMPLE_DRAFT_POST, SAMPLE_PRIVATE_GROUP_POST],
      enableLocalRag: true,
      enableCommunityRag: true,
    });

    expect(snippets.length).toBeGreaterThan(0);
    expect(snippets.some((s) => s.sourceType === "user_scan" && s.title.includes("TMG-2026-01"))).toBe(true);
    expect(snippets.some((s) => s.sourceType === "site_profile" && s.title.includes("Timgad"))).toBe(true);
    expect(snippets.some((s) => s.sourceType === "local_corpus")).toBe(true);
    expect(snippets.some((s) => s.title === "Notes on Timgad Honorary Base")).toBe(true);
    // Must NEVER leak drafts or group-scoped posts into global RAG
    expect(snippets.some((s) => s.title === "Secret Unpublished Timgad Draft")).toBe(false);
    expect(snippets.some((s) => s.title === "Private Group Timgad Note")).toBe(false);

    const disabledCommunity = retrieveLocalRagSnippets({
      queryText: "Timgad honorary base",
      scans: [SAMPLE_SCAN],
      communityPosts: [SAMPLE_PUBLISHED_POST],
      enableLocalRag: false,
      enableCommunityRag: false,
    });
    expect(disabledCommunity).toEqual([]);
  });

  it("detects accurate route context types for all Epigraphi DZ workspaces", () => {
    expect(detectRouteContextType("/scanner")).toBe("lab");
    expect(detectRouteContextType("/enhance")).toBe("lab");
    expect(detectRouteContextType("/results")).toBe("results");
    expect(detectRouteContextType("/compare")).toBe("compare");
    expect(detectRouteContextType("/map")).toBe("atlas");
    expect(detectRouteContextType("/sites/timgad")).toBe("atlas");
    expect(detectRouteContextType("/field-explorer")).toBe("field");
    expect(detectRouteContextType("/passport/scan/123")).toBe("passport");
    expect(detectRouteContextType("/community")).toBe("community");
    expect(detectRouteContextType("/dashboard")).toBe("general");
  });

  it("FloatingAssistant structured research tool invokes askEpigraphiAiStructured with epistemic classification", async () => {
    const structuredSpy = vi
      .spyOn(epigraphiApi, "askEpigraphiAiStructured")
      .mockResolvedValueOnce({
        reply: "D(is) M(anibus) is a standard Roman funerary formula; missing lines cannot be confirmed without stone inspection.",
        epistemicClassification: "scholarly_source",
        targetLanguage: "en",
        suggestedSiteId: "timgad",
        suggestedFollowUps: ["Check Legio III Augusta parallels"],
        citations: [
          {
            title: "Timgad / Thamugadi",
            sourceType: "site_profile",
            citation: "Algeria Atlas · timgad",
            verificationStatus: "verified",
          },
        ],
        edcsUsed: false,
        modelUsed: "gemini-4-hydrogen",
      });

    localStorage.setItem("epigraphi-lang", "en");
    render(
      <MemoryRouter initialEntries={["/scanner"]}>
        <LanguageProvider>
          <AssistantProvider>
            <FloatingAssistant activeScanContext={{ site: "Timgad", transcription: "D M [---]" }} />
          </AssistantProvider>
        </LanguageProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Open Epigraphi AI Assistant/i }));
    fireEvent.click(screen.getByRole("button", { name: /Abbr\.|الاختصارات/i }));

    const input = screen.getByPlaceholderText(/Ask a question/i);
    fireEvent.change(input, { target: { value: "Expand D M on this Timgad fragment" } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(() => {
      expect(structuredSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/standard Roman funerary formula/i)).toBeInTheDocument();
      expect(screen.getByText(/scholarly source/i)).toBeInTheDocument();
    });
  }, 15000);

  it("CommunityPage renders authentic posts, disclaimers, zero-mock empty groups, and hides admin moderation from non-admin", async () => {
    const profile: CommunityProfileRecord = {
      userId: "user-test-1",
      displayName: "Dr. Amine Belkacem",
      avatarUrl: null,
      bio: "Numidian epigraphy specialist",
      institution: "University of Algiers 2",
      specializations: ["Latin", "Numidian"],
      languages: ["ar", "fr"],
      interests: ["Timgad"],
      verifiedResearcher: false,
      verifiedBadgeNote: null,
      showBio: true,
      showInstitution: true,
      showActivity: true,
      showPublicPassports: true,
      accountStatus: "active",
      suspensionReason: null,
      createdAt: "2026-11-20T00:00:00Z",
      updatedAt: "2026-11-20T00:00:00Z",
    };

    const reviewItem: PeerReviewRequestRecord = {
      id: "rev-1",
      authorId: "user-test-1",
      authorName: "Dr. Amine Belkacem",
      title: "Cuicul Altar Reading Check",
      linkedScanId: null,
      linkedPostId: null,
      sourceText: "D M [---] AVG",
      proposedReading: "D(is) M(anibus) [---] Aug(usto)",
      proposedTranslation: null,
      historicalContext: "Cuicul forum area",
      sources: ["ILAlg II"],
      notes: "Check line 2 restoration",
      status: "revisions_suggested",
      acceptedRevisionHistory: [
        {
          timestamp: "2026-11-21T10:00:00Z",
          previousReading: "D M AVG",
          acceptedCommentId: "cm-0",
          reviewerName: "Prof. Nadia Khelifi",
        },
      ],
      createdAt: "2026-11-20T10:00:00Z",
      updatedAt: "2026-11-21T10:00:00Z",
    };

    vi.spyOn(phase7Store, "ensureCommunityProfile").mockResolvedValue(profile);
    vi.spyOn(firestoreStore, "checkIsAdmin").mockResolvedValue(false);
    vi.spyOn(phase7Store, "listCommunityPosts").mockResolvedValue([SAMPLE_PUBLISHED_POST]);
    vi.spyOn(phase7Store, "listUserReactionsAndSaves").mockResolvedValue({
      reactedPostIds: {},
      savedPostIds: new Set(),
    });
    vi.spyOn(phase7Store, "listCommunityGroups").mockResolvedValue([]);
    vi.spyOn(phase7Store, "listPeerReviewRequests").mockResolvedValue([reviewItem]);
    vi.spyOn(phase7Store, "listPeerReviewComments").mockResolvedValue([
      {
        id: "prc-1",
        reviewId: "rev-1",
        reviewerId: "user-other-2",
        reviewerName: "Prof. Nadia Khelifi",
        suggestedReading: "D(is) M(anibus) s(acrum) Aug(usti)",
        suggestedTranslation: null,
        methodologicalNotes: "Check comparative formula in Cuicul",
        verdict: "suggest_revision",
        status: "open",
        createdAt: "2026-11-22T09:00:00Z",
        updatedAt: "2026-11-22T09:00:00Z",
      },
    ]);
    vi.spyOn(phase7Store, "listCommunityProfiles").mockResolvedValue([profile]);
    vi.spyOn(firestoreStore, "listUserScans").mockResolvedValue([SAMPLE_SCAN]);
    vi.spyOn(firestoreStore, "listPublicFieldRecords").mockResolvedValue([SAMPLE_FIELD]);
    vi.spyOn(firestoreStore, "ensureWallet").mockResolvedValue({
      userId: "user-test-1",
      balance: 20,
      totalCredited: 20,
      totalSpent: 0,
      updatedAt: "2026-11-20T00:00:00Z",
    });
    vi.spyOn(firestoreStore, "subscribeWallet").mockImplementation(() => () => undefined);
    vi.spyOn(phase7Store, "subscribeUserNotifications").mockImplementation(() => () => undefined);

    localStorage.setItem("epigraphi-lang", "en");
    render(
      <MemoryRouter initialEntries={["/community"]}>
        <LanguageProvider>
          <AssistantProvider>
            <CommunityPage />
          </AssistantProvider>
        </LanguageProvider>
      </MemoryRouter>,
    );

    await waitFor(
      () => {
        expect(screen.getByText(/Notes on Timgad Honorary Base/i)).toBeInTheDocument();
        expect(screen.getByText(/never prove epigraphic reading accuracy/i)).toBeInTheDocument();
      },
      { timeout: 5000 },
    );

    // Moderation tab must NOT appear for non-admin researcher
    expect(screen.queryByRole("button", { name: /^Moderation$/i })).not.toBeInTheDocument();

    // Switch to Research Groups tab -> verifies honest empty state (no mock groups)
    fireEvent.click(screen.getByRole("button", { name: /Research Groups/i }));
    await waitFor(() => {
      expect(screen.getByText(/No research groups created yet/i)).toBeInTheDocument();
    });

    // Switch to Peer Review tab -> verifies collaborative notice + preserved history + author accept button
    fireEvent.click(screen.getByRole("button", { name: /Peer Review/i }));
    await waitFor(() => {
      expect(screen.getByText(/Not formal blind academic journal refereeing/i)).toBeInTheDocument();
      expect(screen.getByText(/Cuicul Altar Reading Check/i)).toBeInTheDocument();
      expect(screen.getByText(/Preserved Prior Readings/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /View & Submit Peer Feedback/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Accept \(Preserve History\)/i })).toBeInTheDocument();
    });
  }, 15000);

  it("CommunityProfilePage enforces visitor privacy toggles and exposes zero PII", async () => {
    const privateResearcher: CommunityProfileRecord = {
      userId: "user-other-99",
      displayName: "Dr. Salima Rahmani",
      avatarUrl: null,
      bio: "HIDDEN BIO SHOULD NOT RENDER FOR VISITORS",
      institution: "HIDDEN INSTITUTION SHOULD NOT RENDER",
      specializations: ["Punic"],
      languages: ["ar", "fr"],
      interests: ["Cirta"],
      verifiedResearcher: true,
      verifiedBadgeNote: "Verified by Admin",
      showBio: false,
      showInstitution: false,
      showActivity: false,
      showPublicPassports: false,
      accountStatus: "active",
      suspensionReason: null,
      createdAt: "2026-11-20T00:00:00Z",
      updatedAt: "2026-11-20T00:00:00Z",
    };

    vi.spyOn(firestoreStore, "checkIsAdmin").mockResolvedValue(false);
    vi.spyOn(phase7Store, "getCommunityProfile").mockResolvedValue(privateResearcher);
    vi.spyOn(phase7Store, "listCommunityPosts").mockResolvedValue([]);
    vi.spyOn(firestoreStore, "listPublicFieldRecords").mockResolvedValue([]);
    vi.spyOn(firestoreStore, "ensureWallet").mockResolvedValue({
      userId: "user-test-1",
      balance: 10,
      totalCredited: 10,
      totalSpent: 0,
      updatedAt: "2026-11-20T00:00:00Z",
    });
    vi.spyOn(firestoreStore, "subscribeWallet").mockImplementation(() => () => undefined);
    vi.spyOn(phase7Store, "subscribeUserNotifications").mockImplementation(() => () => undefined);

    localStorage.setItem("epigraphi-lang", "en");
    render(
      <MemoryRouter initialEntries={["/community/profile/user-other-99"]}>
        <LanguageProvider>
          <AssistantProvider>
            <Routes>
              <Route path="/community/profile/:userId" element={<CommunityProfilePage />} />
            </Routes>
          </AssistantProvider>
        </LanguageProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText(/Dr\. Salima Rahmani/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/Verified Researcher/i)).toBeInTheDocument();
    });

    expect(screen.queryByText(/HIDDEN BIO SHOULD NOT RENDER/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/HIDDEN INSTITUTION SHOULD NOT RENDER/i)).not.toBeInTheDocument();
    expect(screen.getByText(/set published activity to private/i)).toBeInTheDocument();
    expect(screen.getByText(/hidden field passports/i)).toBeInTheDocument();
    expect(within(screen.getByRole("main")).queryByText(/researcher\.private@example\.com/i)).not.toBeInTheDocument();
  });

  it("enforces Phase 7 Firestore rules and security invariants", () => {
    const rules = readFileSync(resolve(process.cwd(), "firestore.rules"), "utf8");
    const spec = readFileSync(resolve(process.cwd(), "security_spec.md"), "utf8");

    expect(rules).toContain("match /ai_conversations/{conversationId}");
    expect(rules).toContain("match /ai_settings/{settingId}");
    expect(rules).toContain("match /ai_usage_logs/{logId}");
    expect(rules).toContain("match /community_profiles/{userId}");
    expect(rules).toContain("match /community_posts/{postId}");
    expect(rules).toContain("match /community_groups/{groupId}");
    expect(rules).toContain("match /peer_review_requests/{reviewId}");
    expect(rules).toContain("match /community_moderation_logs/{logId}");
    expect(rules).toContain("allow update, delete: if false;");
    expect(spec).toContain("Phase 7");
  });
});
