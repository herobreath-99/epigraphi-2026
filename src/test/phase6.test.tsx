import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { LanguageProvider } from "@/i18n/LanguageContext";
import {
  SITE_PROFILES,
  findSiteSlugFromName,
  getSiteProfileBySlug,
} from "@/data/algeriaAtlasData";
import {
  clusterAtlasMarkers,
  type AtlasMarkerItem,
} from "@/components/atlas/atlasClustering";
import AtlasLayerPanel, { type AtlasLayerFilterState } from "@/components/atlas/AtlasLayerPanel";
import AtlasMarkerCard from "@/components/atlas/AtlasMarkerCard";
import AtlasNearbyPanel from "@/components/atlas/AtlasNearbyPanel";
import FieldGpsPicker from "@/components/field/FieldGpsPicker";
import DigitalPassportCard from "@/components/passport/DigitalPassportCard";
import {
  computePerceptualHash,
  computeTextOverlapScore,
  detectDuplicateFieldRecords,
  hammingDistanceHex,
  visualSimilarityPercent,
} from "@/lib/perceptualHash";
import {
  clearOfflineStoreForTests,
  deleteOfflineFieldDraft,
  getOfflineFieldMedia,
  listOfflineFieldDrafts,
  saveOfflineFieldDraft,
  syncPendingFieldDrafts,
  type OfflineFieldDraft,
  type OfflineFieldMediaItem,
} from "@/lib/offlineFieldStore";
import {
  buildDigitalPassportFromFieldRecord,
  type FieldRecord,
  type ScanRecord,
} from "@/lib/firestoreStore";

vi.mock("leaflet", () => {
  const mockMarker = {
    addTo: vi.fn().mockReturnThis(),
    on: vi.fn().mockReturnThis(),
    setLatLng: vi.fn().mockReturnThis(),
    getLatLng: vi.fn(() => ({ lat: 35.4849, lng: 6.4685 })),
  };
  const mockMap = {
    setView: vi.fn().mockReturnThis(),
    on: vi.fn().mockReturnThis(),
    remove: vi.fn(),
    getZoom: vi.fn(() => 11),
  };
  return {
    default: {
      map: vi.fn(() => mockMap),
      tileLayer: vi.fn(() => ({ addTo: vi.fn() })),
      divIcon: vi.fn(() => ({})),
      marker: vi.fn(() => mockMarker),
    },
  };
});

const SAMPLE_FIELD_PRIVATE: FieldRecord = {
  id: "fld-priv-001",
  userId: "user-researcher-1",
  clientRequestId: "req-1",
  revision: 1,
  digitalPassportId: null,
  title: "Thamugadi North Gate Altar Stone",
  description: "Weathered limestone dedication near north cardo",
  siteName: "Timgad",
  siteSlug: "timgad",
  region: "Batna",
  discoverySource: "field_capture",
  civilization: "Roman",
  periodEstimate: "2nd Century CE (tentative)",
  scriptType: "Latin",
  language: "Latin",
  material: "Limestone",
  surfaceState: "Eroded top right corner",
  inscriptionOrientation: "Horizontal",
  researcherNotes: "Captured under oblique afternoon sun",
  latitude: 35.4852,
  longitude: 6.4689,
  gpsAccuracyMeters: 18,
  capturedAt: "2026-11-22T09:15:00.000Z",
  coordinateStatus: "gps_estimated",
  primaryPhotoThumb: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
  perceptualHash: "a1b2c3d4e5f60718",
  photoCount: 2,
  extractedTextHint: "IMP CAESAR TRAIANO LEG III AVG",
  legacyIdHint: "CIL VIII 2355",
  reviewStatus: "submitted",
  visibility: "private",
  verificationLabel: "pending_verification",
  reviewReason: null,
  reviewedBy: null,
  reviewedAt: null,
  linkedExistingId: null,
  linkedScanId: null,
  createdAt: "2026-11-22T09:15:00.000Z",
  updatedAt: "2026-11-22T09:20:00.000Z",
};

const SAMPLE_FIELD_ACCEPTED: FieldRecord = {
  ...SAMPLE_FIELD_PRIVATE,
  id: "fld-pub-002",
  digitalPassportId: "EP-DZ-FLD-PUB002",
  reviewStatus: "accepted",
  visibility: "public",
  verificationLabel: "accepted_field_discovery",
  coordinateStatus: "human_reviewed",
  reviewedBy: "admin-1",
  reviewedAt: "2026-11-22T12:00:00.000Z",
};

const SAMPLE_SCAN: ScanRecord = {
  id: "scan-archive-99",
  user_id: "user-researcher-1",
  title: "Timgad Legio III Fragment",
  script_type: "Latin",
  fragment_id: "CIL VIII 2355",
  region: "Batna",
  site: "Timgad",
  confidence: 91,
  image_url: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
  enhanced_image_url: null,
  enhanced_settings: null,
  folder_id: null,
  notes: null,
  tags: ["Timgad"],
  manual_transcription: "IMP CAESAR TRAIANO LEG III AVG",
  ocr_versions: [],
  analysis: {
    ocrOriginalText: "IMP CAESAR TRAIANO LEG III AVG",
    fragmentId: "CIL VIII 2355",
  },
  analysis_status: "analyzed",
  source_reliability: "high",
  created_at: "2026-11-20T10:00:00.000Z",
  updated_at: "2026-11-20T10:00:00.000Z",
};

describe("Phase 6: Archaeological Atlas & Intelligent Field Explorer", () => {
  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem("epigraphi-lang", "en");
    await clearOfflineStoreForTests();
  });

  it("1. Verified Algerian Site Profiles contain rich scholarly data without fabricated gaps", () => {
    expect(SITE_PROFILES.length).toBeGreaterThanOrEqual(10);
    for (const site of SITE_PROFILES) {
      expect(site.slug).toBeTruthy();
      expect(Number.isFinite(site.lat)).toBe(true);
      expect(Number.isFinite(site.lng)).toBe(true);
      expect(site.scholarlyReferences.length).toBeGreaterThan(0);
      expect(site.preservationNoteEn.length).toBeGreaterThan(10);
    }

    expect(findSiteSlugFromName("Thamugadi / Timgad")).toBe("timgad");
    expect(findSiteSlugFromName("Cuicul (جميلة)")).toBe("djemila");
    expect(findSiteSlugFromName("Cirta Constantine")).toBe("cirta");
    expect(getSiteProfileBySlug("tiddis")?.wilaya).toContain("Constantine");
  });

  it("2. Spatial clustering groups adjacent markers at low zoom and splits them at zoom >= 11", () => {
    const markers: AtlasMarkerItem[] = [
      {
        uid: "m1",
        kind: "archaeological_site",
        isPrivateUserItem: false,
        lat: 35.4849,
        lng: 6.4685,
        title: "Timgad",
        subtitle: "Batna",
        civilizations: ["roman"],
        scripts: ["latin"],
        siteSlug: "timgad",
        updatedAt: "2026-11-22T00:00:00.000Z",
      },
      {
        uid: "m2",
        kind: "accepted_field_discovery",
        isPrivateUserItem: false,
        lat: 35.4935,
        lng: 6.2585,
        title: "Lambaesis",
        subtitle: "Batna",
        civilizations: ["roman"],
        scripts: ["latin"],
        siteSlug: "lambaesis",
        updatedAt: "2026-11-22T00:00:00.000Z",
      },
      {
        uid: "m3",
        kind: "archaeological_site",
        isPrivateUserItem: false,
        lat: 36.5892,
        lng: 2.4483,
        title: "Tipaza",
        subtitle: "Tipaza",
        civilizations: ["punic", "roman"],
        scripts: ["punic", "latin"],
        siteSlug: "tipaza",
        updatedAt: "2026-11-22T00:00:00.000Z",
      },
    ];

    const clusteredLow = clusterAtlasMarkers(markers, 6);
    expect(clusteredLow.length).toBe(2);
    expect(clusteredLow.some((c) => c.items.length === 2)).toBe(true);

    const splitHigh = clusterAtlasMarkers(markers, 12);
    expect(splitHigh.length).toBe(3);
    expect(splitHigh.every((c) => c.items.length === 1)).toBe(true);
  });

  it("3. AtlasLayerPanel toggles simultaneous multi-select civilization, script, and source layers", () => {
    let latest: AtlasLayerFilterState = {
      civilizations: [],
      scripts: [],
      showArchaeologicalSites: true,
      showAcceptedDiscoveries: true,
      showVerifiedInscriptions: true,
      showMyRecordsAndScans: true,
    };
    const onChange = vi.fn((next: AtlasLayerFilterState) => {
      latest = next;
    });

    const { rerender } = render(
      <LanguageProvider>
        <AtlasLayerPanel filters={latest} onChange={onChange} />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /^Roman$/i }));
    expect(latest.civilizations).toEqual(["roman"]);

    rerender(
      <LanguageProvider>
        <AtlasLayerPanel filters={latest} onChange={onChange} />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /^Numidian$/i }));
    expect(latest.civilizations).toEqual(["roman", "numidian"]);

    rerender(
      <LanguageProvider>
        <AtlasLayerPanel filters={latest} onChange={onChange} />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /^Libyco-Berber$/i }));
    expect(latest.scripts).toEqual(["libyco_berber"]);
  });

  it("4. AtlasMarkerCard enforces privacy share lock, heritage alert, and zero fake travel times", () => {
    const privateMarker: AtlasMarkerItem = {
      uid: "priv-1",
      kind: "private_user_record",
      isPrivateUserItem: true,
      lat: SAMPLE_FIELD_PRIVATE.latitude,
      lng: SAMPLE_FIELD_PRIVATE.longitude,
      title: SAMPLE_FIELD_PRIVATE.title,
      subtitle: "Timgad • Batna",
      civilizations: ["roman"],
      scripts: ["latin"],
      siteSlug: "timgad",
      fieldRecord: SAMPLE_FIELD_PRIVATE,
      updatedAt: SAMPLE_FIELD_PRIVATE.updatedAt,
    };

    const { rerender } = render(
      <MemoryRouter>
        <LanguageProvider>
          <AtlasMarkerCard
            marker={privateMarker}
            distanceMeters={2450}
            userPos={{ lat: 35.46, lng: 6.45 }}
            onClose={vi.fn()}
          />
        </LanguageProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Straight-line: 2.5 km/i)).toBeInTheDocument();
    expect(screen.getByText(/Heritage Alert:/i)).toBeInTheDocument();
    expect(screen.queryByTitle("Share Location")).not.toBeInTheDocument();

    // Accepted public marker unlocks share action
    rerender(
      <MemoryRouter>
        <LanguageProvider>
          <AtlasMarkerCard
            marker={{
              ...privateMarker,
              uid: "pub-2",
              kind: "accepted_field_discovery",
              isPrivateUserItem: false,
              fieldRecord: SAMPLE_FIELD_ACCEPTED,
            }}
            distanceMeters={null}
            userPos={null}
            onClose={vi.fn()}
          />
        </LanguageProvider>
      </MemoryRouter>,
    );
    expect(screen.getByTitle("Share Location")).toBeInTheDocument();
  });

  it("5. AtlasNearbyPanel computes Haversine distances and handles denied GPS fallback cleanly", () => {
    const timgadMarker: AtlasMarkerItem = {
      uid: "site-timgad",
      kind: "archaeological_site",
      isPrivateUserItem: false,
      lat: 35.4849,
      lng: 6.4685,
      title: "Timgad",
      subtitle: "Batna",
      civilizations: ["roman"],
      scripts: ["latin"],
      siteSlug: "timgad",
      updatedAt: "2026-11-22T00:00:00.000Z",
    };

    const { rerender } = render(
      <LanguageProvider>
        <AtlasNearbyPanel
          userPos={null}
          locating={false}
          geoError="Location permission denied"
          markers={[timgadMarker]}
          onRequestLocation={vi.fn()}
          onSelectMarker={vi.fn()}
        />
      </LanguageProvider>,
    );

    expect(screen.getByText(/Location permission denied/i)).toBeInTheDocument();
    expect(screen.getByText(/select any Algerian site manually/i)).toBeInTheDocument();

    rerender(
      <LanguageProvider>
        <AtlasNearbyPanel
          userPos={{ lat: 35.49, lng: 6.47, accuracy: 22, updatedAt: "2026-11-22T10:00:00.000Z" }}
          locating={false}
          geoError={null}
          markers={[timgadMarker]}
          onRequestLocation={vi.fn()}
          onSelectMarker={vi.fn()}
        />
      </LanguageProvider>,
    );

    expect(screen.getByText("Timgad")).toBeInTheDocument();
    expect(screen.getByText(/^\d+(\.\d+)?\s*(m|km)$/i)).toBeInTheDocument();
  });

  it("6. FieldGpsPicker shows weak GPS warning above 50m and flips coordinateStatus to human_reviewed on edit", () => {
    const onUpdateCoords = vi.fn();

    render(
      <LanguageProvider>
        <FieldGpsPicker
          latitude={35.4849}
          longitude={6.4685}
          accuracyMeters={88}
          coordinateStatus="gps_estimated"
          capturedAt="2026-11-22T10:00:00.000Z"
          onUpdateCoords={onUpdateCoords}
        />
      </LanguageProvider>,
    );

    expect(screen.getByText(/Weak GPS signal \(±88m accuracy\)/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /GPS Estimated/i })).toBeInTheDocument();

    const latInput = screen.getByLabelText(/Latitude/i);
    fireEvent.change(latInput, { target: { value: "35.485123" } });
    expect(onUpdateCoords).toHaveBeenCalledWith(
      expect.objectContaining({
        latitude: 35.485123,
        coordinateStatus: "human_reviewed",
      }),
    );
  });

  it("7. Offline-first draft store preserves local edits on failure, detects conflicts, and syncs idempotently", async () => {
    const draft: OfflineFieldDraft = {
      localId: "local-draft-1",
      userId: "user-1",
      clientRequestId: "cid-100",
      revision: 1,
      title: "Offline Cuicul Stele",
      description: "Saved inside offline canyon sector",
      siteName: "Djemila",
      siteSlug: "djemila",
      region: "Sétif",
      discoverySource: "field_capture",
      civilization: "Roman",
      periodEstimate: "",
      scriptType: "Latin",
      language: "Latin",
      material: "Limestone",
      surfaceState: "Intact face",
      inscriptionOrientation: "Horizontal",
      researcherNotes: "Raking light applied",
      extractedTextHint: "D M S",
      legacyIdHint: "",
      latitude: 36.3214,
      longitude: 5.7369,
      gpsAccuracyMeters: 12,
      capturedAt: "2026-11-22T11:00:00.000Z",
      coordinateStatus: "gps_estimated",
      submitForReview: false,
      syncStatus: "local_unsynced",
      notes: [{ noteId: "n1", category: "physical", content: "Height 85cm", createdAt: "2026-11-22T11:00:00.000Z" }],
      mediaCount: 1,
      createdAt: "2026-11-22T11:00:00.000Z",
      updatedAt: "2026-11-22T11:00:00.000Z",
    };

    const originalMedia: OfflineFieldMediaItem = {
      mediaId: "media-1",
      localId: "local-draft-1",
      role: "overview",
      mimeType: "image/jpeg",
      originalDataUrl: "data:image/jpeg;base64,ORIGINALUNEDITEDPIXELDATA",
      perceptualHash: "a1b2c3d4e5f60718",
      capturedAt: "2026-11-22T11:00:00.000Z",
    };

    await saveOfflineFieldDraft(draft, [originalMedia]);
    const loadedMedia = await getOfflineFieldMedia("local-draft-1");
    expect(loadedMedia).toHaveLength(1);
    expect(loadedMedia[0].originalDataUrl).toBe("data:image/jpeg;base64,ORIGINALUNEDITEDPIXELDATA");

    // Failed sync keeps local draft intact as sync_failed
    const failSummary = await syncPendingFieldDrafts("user-1", async () => {
      throw new Error("Network timeout");
    });
    expect(failSummary.failedCount).toBe(1);
    let afterFail = await listOfflineFieldDrafts("user-1");
    expect(afterFail[0].syncStatus).toBe("sync_failed");
    expect(afterFail[0].title).toBe("Offline Cuicul Stele");

    // Successful retry syncs cleanly with preserved clientRequestId
    let capturedCid = "";
    const okSummary = await syncPendingFieldDrafts("user-1", async (d) => {
      capturedCid = d.clientRequestId;
      return { status: "synced", remoteRecordId: "remote-123", remoteRevision: 1 };
    });
    expect(okSummary.syncedCount).toBe(1);
    expect(capturedCid).toBe("cid-100");

    // Conflict scenario flags conflict without deleting local edits
    await saveOfflineFieldDraft({ ...afterFail[0], syncStatus: "local_unsynced", revision: 2 });
    const conflictSummary = await syncPendingFieldDrafts("user-1", async () => ({
      status: "conflict",
      conflictRemoteUpdatedAt: "2026-11-22T15:00:00.000Z",
    }));
    expect(conflictSummary.conflictCount).toBe(1);
    afterFail = await listOfflineFieldDrafts("user-1");
    expect(afterFail[0].syncStatus).toBe("conflict");

    await deleteOfflineFieldDraft("local-draft-1");
    expect(await listOfflineFieldDrafts("user-1")).toHaveLength(0);
  });

  it("8. Perceptual hash & duplicate detector flag visual, GPS, text & legacy matches without auto-deleting", async () => {
    const hash1 = await computePerceptualHash("data:image/jpeg;base64,TESTIMAGE_A");
    const hash2 = await computePerceptualHash("data:image/jpeg;base64,TESTIMAGE_A");
    expect(hash1).toHaveLength(16);
    expect(hash1).toBe(hash2);
    expect(hammingDistanceHex("ffff0000ffff0000", "fffe0000ffff0000")).toBe(1);
    expect(visualSimilarityPercent("ffff0000ffff0000", "ffff0000ffff0000")).toBe(100);
    expect(computeTextOverlapScore("IMP CAESAR LEG III AVG", "IMP CAESAR LEG III AVG")).toBe(100);

    const matches = detectDuplicateFieldRecords(
      {
        title: "Thamugadi North Gate Altar Stone",
        latitude: 35.48521,
        longitude: 6.46891,
        perceptualHash: SAMPLE_FIELD_PRIVATE.perceptualHash,
        extractedTextHint: "IMP CAESAR TRAIANO LEG III AVG",
        legacyIdHint: "CIL VIII 2355",
      },
      [SAMPLE_FIELD_ACCEPTED],
      [SAMPLE_SCAN],
    );

    expect(matches.length).toBeGreaterThanOrEqual(2);
    const fieldMatch = matches.find((m) => m.targetType === "field_record");
    expect(fieldMatch?.reasons).toEqual(
      expect.arrayContaining(["visual_hash", "gps_proximity", "text_similarity", "legacy_id"]),
    );
    expect(fieldMatch?.score).toBeGreaterThanOrEqual(80);
  });

  it("9. Digital Inscription Passport locks public sharing for private/pending records and unlocks when accepted+public", () => {
    const privatePassport = buildDigitalPassportFromFieldRecord(SAMPLE_FIELD_PRIVATE);
    expect(privatePassport.isPublicShareAllowed).toBe(false);

    const { rerender } = render(
      <MemoryRouter>
        <LanguageProvider>
          <DigitalPassportCard passport={privatePassport} />
        </LanguageProvider>
      </MemoryRouter>,
    );

    const shareBtnPrivate = screen.getByRole("button", { name: /Share Public Passport/i });
    expect(shareBtnPrivate).toBeDisabled();
    expect(screen.getByText(/Private or unapproved record/i)).toBeInTheDocument();

    const acceptedPassport = buildDigitalPassportFromFieldRecord(SAMPLE_FIELD_ACCEPTED);
    expect(acceptedPassport.isPublicShareAllowed).toBe(true);

    rerender(
      <MemoryRouter>
        <LanguageProvider>
          <DigitalPassportCard passport={acceptedPassport} />
        </LanguageProvider>
      </MemoryRouter>,
    );

    const shareBtnPublic = screen.getByRole("button", { name: /Share Public Passport/i });
    expect(shareBtnPublic).not.toBeDisabled();
  });

  it("10. RTL Arabic rendering and static security/epistemic invariants hold cleanly", () => {
    localStorage.setItem("epigraphi-lang", "ar");
    const passport = buildDigitalPassportFromFieldRecord(SAMPLE_FIELD_ACCEPTED);
    const { container } = render(
      <MemoryRouter>
        <LanguageProvider>
          <DigitalPassportCard passport={passport} />
        </LanguageProvider>
      </MemoryRouter>,
    );
    expect(container.querySelector('[dir="rtl"]')).toBeTruthy();

    // Check MapPage & FieldGpsPicker use Satellite Imagery directly without Dark Gold Atlas
    const mapCode = readFileSync(resolve(process.cwd(), "src/pages/MapPage.tsx"), "utf-8");
    const pickerCode = readFileSync(resolve(process.cwd(), "src/components/field/FieldGpsPicker.tsx"), "utf-8");
    expect(mapCode).not.toContain("estimateTime");
    expect(mapCode).not.toContain("Dark Gold Atlas");
    expect(mapCode).not.toContain("basemaps.cartocdn.com/dark_all");
    expect(mapCode).toContain("World_Imagery");
    expect(pickerCode).not.toContain("basemaps.cartocdn.com/dark_all");
    expect(pickerCode).toContain("World_Imagery");

    // Check Service Worker avoids bulk tile scraping / caching external CARTO/OSM/Esri tile servers
    const swCode = readFileSync(resolve(process.cwd(), "public/sw.js"), "utf-8");
    expect(swCode).toContain("url.origin !== self.location.origin");
    expect(swCode).not.toContain("basemaps.cartocdn.com");

    // Check Firestore rules strictly enforce private isolation & admin-only publication
    const rules = readFileSync(resolve(process.cwd(), "firestore.rules"), "utf-8");
    expect(rules).toContain("match /field_records/{recordId}");
    expect(rules).toContain("resource.data.visibility == 'public'");
    expect(rules).toContain("resource.data.reviewStatus == 'accepted'");
    expect(rules).toContain("resource.data.reviewStatus in ['draft', 'rejected', 'needs_more_info']");
    expect(rules).toContain("match /field_review_history/{historyId}");

    // Check server Field Assistant enforces unverified suggestion framing
    const serverCode = readFileSync(resolve(process.cwd(), "server.ts"), "utf-8");
    expect(serverCode).toContain("/api/field-assistant");
    expect(serverCode).toContain("unverified: true");
    expect(serverCode).toContain("Unverified Suggestion");
  });
});
