import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LanguageProvider } from "@/i18n/LanguageContext";
import { DEFAULT_ENHANCEMENT_SETTINGS, computeSettingsSignature } from "@/lib/imageEnhancer";
import { analyzeDamageFromRgba, segmentLinesFromRgba } from "@/lib/epigraphicVisionEngine";
import ComparisonSlider from "@/components/scanner/ComparisonSlider";
import { LabOcrMapPanel, LabHistoryPanel } from "@/components/lab/LabToolsPanels";
import type { OcrTokenEntry, ScanRecord } from "@/lib/firestoreStore";

describe("Phase 2 Advanced AI Epigraphic Laboratory", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("computes deterministic enhancement signatures including adaptive threshold and crop", () => {
    const s1 = { ...DEFAULT_ENHANCEMENT_SETTINGS, threshold: 40, clahe: 60 };
    const s2 = { ...DEFAULT_ENHANCEMENT_SETTINGS, threshold: 40, clahe: 60 };
    const s3 = { ...DEFAULT_ENHANCEMENT_SETTINGS, threshold: 75, clahe: 60 };

    expect(computeSettingsSignature(s1)).toBe(computeSettingsSignature(s2));
    expect(computeSettingsSignature(s1)).not.toBe(computeSettingsSignature(s3));
  });

  it("distinguishes uniform dark natural stone shadow from physical fracture/crack damage", () => {
    const w = 100;
    const h = 100;
    // Uniform dark stone (RGB = 22, 20, 18) -> smooth natural shadow, zero fractures
    const darkUniform = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < darkUniform.length; i += 4) {
      darkUniform[i] = 22;
      darkUniform[i + 1] = 20;
      darkUniform[i + 2] = 18;
      darkUniform[i + 3] = 255;
    }
    const darkRes = analyzeDamageFromRgba(darkUniform, w, h);
    expect(darkRes.regions.some((r) => r.category === "fracture" || r.category === "crack" || r.category === "illegible")).toBe(false);

    // Now simulate clean textured limestone with a localized jagged fracture in center cell
    const fractured = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        let v = 160;
        if (x >= 40 && x < 60 && y >= 40 && y < 60) {
          // Jagged 2px fissure steps simulating broken/fractured stone
          v = (Math.floor(x / 2) + Math.floor(y / 3)) % 2 === 0 ? 250 : 10;
        }
        fractured[idx] = v;
        fractured[idx + 1] = v;
        fractured[idx + 2] = v;
        fractured[idx + 3] = 255;
      }
    }
    const fracRes = analyzeDamageFromRgba(fractured, w, h);
    expect(fracRes.regions.some((r) => r.category === "fracture" || r.category === "crack")).toBe(true);
  });

  it("segments distinct horizontal inscription bands and rejects flat low-contrast surfaces", () => {
    const w = 120;
    const h = 120;
    const flat = new Uint8ClampedArray(w * h * 4).fill(140);
    for (let i = 3; i < flat.length; i += 4) flat[i] = 255;
    const flatRes = segmentLinesFromRgba(flat, w, h, 0);
    expect(flatRes.suitable).toBe(false);
    expect(flatRes.segments).toHaveLength(0);

    // Create 3 distinct carved text-like bands separated by blank stone gaps
    const banded = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      const inBand = (y >= 15 && y <= 28) || (y >= 48 && y <= 61) || (y >= 82 && y <= 95);
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const val = inBand && x > 10 && x < 110 ? (x % 4 < 2 ? 235 : 30) : 150;
        banded[idx] = val;
        banded[idx + 1] = val;
        banded[idx + 2] = val;
        banded[idx + 3] = 255;
      }
    }
    const segRes = segmentLinesFromRgba(banded, w, h, 0);
    expect(segRes.suitable).toBe(true);
    expect(segRes.segments.length).toBeGreaterThanOrEqual(2);
    expect(segRes.segments[0].order).toBe(1);
  });

  it("keeps ComparisonSlider Original/Enhanced labels anchored left/right under RTL Arabic mode", () => {
    render(
      <LanguageProvider>
        <ComparisonSlider originalUrl="data:image/jpeg;base64,AA==" enhancedUrl="data:image/jpeg;base64,AA==" />
      </LanguageProvider>,
    );
    const origLabel = screen.getByText("الأصلية");
    const enhLabel = screen.getByText("المحسّنة");
    expect(origLabel.className).toContain("left-3");
    expect(enhLabel.className).toContain("right-3");
  });

  it("renders OCR token classifications, displays suggested reconstruction warning, and fires token click", () => {
    const tokens: OcrTokenEntry[] = [
      { id: "t1", text: "IMP", classification: "confirmed", confidence: 98, lineNumber: 1 },
      { id: "t2", text: "[AVG]", classification: "suggested", confidence: 45, lineNumber: 1, note: "Restored" },
    ];
    const onSelectToken = vi.fn();
    const onManualChange = vi.fn();

    render(
      <LanguageProvider>
        <LabOcrMapPanel
          ocrText="IMP [AVG]"
          ocrTokens={tokens}
          showLayer={true}
          onToggleLayer={vi.fn()}
          selectedTokenId={null}
          onSelectToken={onSelectToken}
          manualReading="IMP CAES"
          onManualReadingChange={onManualChange}
          researchNotes=""
          onResearchNotesChange={vi.fn()}
        />
      </LanguageProvider>,
    );

    expect(screen.getByText(/الحروف المقترحة فرضيات علمية/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /\[AVG\]/i }));
    expect(onSelectToken).toHaveBeenCalledWith(tokens[1]);
  });

  it("shows Hash cache deduplication option when matching cached scan exists", () => {
    const cachedScan = {
      id: "scan-123",
      user_id: "u1",
      title: "EP-TIMGAD-01",
      script_type: "Latin",
      fragment_id: "HASH123",
      region: "Batna",
      site: "Timgad",
      confidence: 94,
      image_url: null,
      enhanced_image_url: null,
      analysis: { fragmentId: "EP-TIMGAD-01", ocrOriginalText: "IMP CAES" },
      folder_id: null,
      notes: null,
      tags: [],
      manual_transcription: null,
      ocr_versions: [],
      enhanced_settings: null,
      analysis_status: "analyzed",
      source_reliability: "high",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    } as ScanRecord;

    const onOpenCached = vi.fn();

    render(
      <LanguageProvider>
        <LabHistoryPanel
          currentHash="HASH123"
          currentSettingsSig="0|0|1.00|0|0|0|0|0|0|0|full"
          currentEngineVersion="epigraphi-gemini-4-hydrogen-v2"
          recentScans={[cachedScan]}
          matchedCachedScan={cachedScan}
          onOpenCachedScan={onOpenCached}
          onLoadScanIntoLab={vi.fn()}
        />
      </LanguageProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: /عرض التحليل المحفوظ/i }));
    expect(onOpenCached).toHaveBeenCalledWith(cachedScan);
  });
});
