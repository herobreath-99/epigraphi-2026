import { describe, it, expect } from "vitest";
import { sites, findCoordsForScan, findNearbySite, distanceM } from "@/data/sites";
import { CREDIT_PACKAGES, CCP_BENEFICIARY_INFO } from "@/lib/firestoreStore";
import { DEFAULT_ENHANCEMENT_SETTINGS, AI_PRESET_SETTINGS } from "@/lib/imageEnhancer";
import { EpigraphiApiError } from "@/lib/epigraphiApi";

describe("Epigraphi DZ domain helpers", () => {
  it("resolves coordinates for known Algerian archaeological sites", () => {
    expect(sites.length).toBeGreaterThanOrEqual(10);
    expect(findCoordsForScan({ site: "Timgad" })).toEqual([35.4849, 6.4685]);
    expect(findCoordsForScan({ analysis: { site: "Djemila" } })).toEqual([36.3214, 5.7369]);
    expect(findCoordsForScan({ site: "Unknown ruins XYZ" })).toBeNull();
  });

  it("computes Haversine distance accurately and detects nearby site", () => {
    const dZero = distanceM(35.4849, 6.4685, 35.4849, 6.4685);
    expect(dZero).toBeCloseTo(0, 3);

    const nearby = findNearbySite(35.485, 6.4686);
    expect(nearby?.site.nameEn).toBe("Timgad");
    expect(findNearbySite(0, 0)).toBeNull();
  });

  it("exposes valid CCP packages and non-destructive enhancement presets", () => {
    expect(CREDIT_PACKAGES.length).toBe(3);
    for (const pkg of CREDIT_PACKAGES) {
      expect(pkg.credits).toBeGreaterThan(0);
      expect(pkg.amountDzd).toBeGreaterThan(0);
    }
    expect(CCP_BENEFICIARY_INFO.ccpNumber).toBeTruthy();

    expect(DEFAULT_ENHANCEMENT_SETTINGS.rotation).toBe(0);
    expect(AI_PRESET_SETTINGS.clahe).toBeGreaterThan(0);
  });

  it("constructs EpigraphiApiError with status and code", () => {
    const err = new EpigraphiApiError("Key missing", 503, "GEMINI_KEY_MISSING");
    expect(err.status).toBe(503);
    expect(err.code).toBe("GEMINI_KEY_MISSING");
    expect(err.message).toBe("Key missing");
  });
});
