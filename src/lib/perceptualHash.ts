import { distanceM } from "@/data/sites";
import type { FieldRecord, ScanRecord } from "./firestoreStore";

export type DuplicateMatchReason =
  | "visual_hash"
  | "gps_proximity"
  | "text_similarity"
  | "legacy_id";

export interface DuplicateCandidateMatch {
  targetType: "field_record" | "scan";
  targetId: string;
  title: string;
  siteName?: string | null;
  reviewStatus?: string | null;
  score: number; // 0..100
  visualSimilarity?: number | null; // 0..100
  distanceMeters?: number | null;
  textSimilarity?: number | null; // 0..100
  reasons: DuplicateMatchReason[];
  thumbnailUrl?: string | null;
}

function fallbackDeterministicHash64(input: string): string {
  // FNV-1a style 64-bit hex signature fallback ONLY if canvas rendering is unavailable (e.g. headless test DOM)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const step = Math.max(1, Math.floor(input.length / 256));
  for (let i = 0; i < input.length; i += step) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const p2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `${p1}${p2}`;
}

/**
 * Computes a 64-bit Difference Perceptual Hash (dHash) via a 9x8 grayscale Canvas resample.
 * Resistant to minor resizing, compression, and lighting adjustments.
 */
export async function computePerceptualHash(imageDataUrl: string): Promise<string> {
  if (!imageDataUrl || typeof imageDataUrl !== "string") return "";
  if (typeof document === "undefined" || typeof Image === "undefined") {
    return fallbackDeterministicHash64(imageDataUrl);
  }

  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallbackDeterministicHash64(imageDataUrl)), 1500);
    const img = new Image();
    img.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 9;
        canvas.height = 8;
        const ctx = canvas.getContext("2d");
        if (!ctx || typeof ctx.getImageData !== "function") {
          resolve(fallbackDeterministicHash64(imageDataUrl));
          return;
        }
        ctx.drawImage(img, 0, 0, 9, 8);
        const { data } = ctx.getImageData(0, 0, 9, 8);
        if (!data || data.length < 9 * 8 * 4) {
          resolve(fallbackDeterministicHash64(imageDataUrl));
          return;
        }

        const gray: number[] = [];
        for (let i = 0; i < data.length; i += 4) {
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          gray.push(lum);
        }

        let hex = "";
        let nibble = 0;
        let bitCount = 0;
        for (let row = 0; row < 8; row++) {
          for (let col = 0; col < 8; col++) {
            const left = gray[row * 9 + col];
            const right = gray[row * 9 + col + 1];
            nibble = (nibble << 1) | (left > right ? 1 : 0);
            bitCount++;
            if (bitCount === 4) {
              hex += nibble.toString(16);
              nibble = 0;
              bitCount = 0;
            }
          }
        }
        resolve(hex.padStart(16, "0"));
      } catch {
        resolve(fallbackDeterministicHash64(imageDataUrl));
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(fallbackDeterministicHash64(imageDataUrl));
    };
    img.src = imageDataUrl;
  });
}

export function hammingDistanceHex(hexA?: string | null, hexB?: string | null): number | null {
  if (!hexA || !hexB) return null;
  const a = hexA.trim().toLowerCase();
  const b = hexB.trim().toLowerCase();
  if (a.length === 0 || a.length !== b.length) return null;

  let distance = 0;
  for (let i = 0; i < a.length; i++) {
    const va = parseInt(a[i], 16);
    const vb = parseInt(b[i], 16);
    if (Number.isNaN(va) || Number.isNaN(vb)) return null;
    let xor = va ^ vb;
    while (xor > 0) {
      distance += xor & 1;
      xor >>= 1;
    }
  }
  return distance;
}

export function visualSimilarityPercent(hexA?: string | null, hexB?: string | null): number | null {
  const dist = hammingDistanceHex(hexA, hexB);
  if (dist === null || !hexA) return null;
  const totalBits = hexA.length * 4;
  return Math.max(0, Math.min(100, Math.round(((totalBits - dist) / totalBits) * 100)));
}

function tokenizeEpigraphy(text: string): Set<string> {
  const cleaned = text
    .toUpperCase()
    .replace(/[[\]()<>?!·.,:;/"'`-]+/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2);
  return new Set(cleaned);
}

export function computeTextOverlapScore(textA?: string | null, textB?: string | null): number {
  if (!textA || !textB) return 0;
  const a = tokenizeEpigraphy(textA);
  const b = tokenizeEpigraphy(textB);
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const tok of a) {
    if (b.has(tok)) intersection++;
  }
  const union = new Set([...a, ...b]).size;
  return union > 0 ? Math.round((intersection / union) * 100) : 0;
}

export interface DuplicateCheckInput {
  id?: string | null;
  title?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  perceptualHash?: string | null;
  extractedTextHint?: string | null;
  legacyIdHint?: string | null;
}

export function detectDuplicateFieldRecords(
  candidate: DuplicateCheckInput,
  existingRecords: FieldRecord[],
  existingScans: ScanRecord[] = [],
): DuplicateCandidateMatch[] {
  const matches: DuplicateCandidateMatch[] = [];
  const candLegacy = (candidate.legacyIdHint || "").trim().toLowerCase();
  const candText = [candidate.extractedTextHint, candidate.title].filter(Boolean).join(" ").trim();

  for (const rec of existingRecords) {
    if (candidate.id && rec.id === candidate.id) continue;

    const reasons: DuplicateMatchReason[] = [];
    let score = 0;

    const vis = visualSimilarityPercent(candidate.perceptualHash, rec.perceptualHash);
    if (vis !== null && vis >= 68) {
      reasons.push("visual_hash");
      score += vis >= 85 ? 55 : 35;
    }

    let dist: number | null = null;
    if (
      typeof candidate.latitude === "number" &&
      typeof candidate.longitude === "number" &&
      Number.isFinite(rec.latitude) &&
      Number.isFinite(rec.longitude)
    ) {
      dist = Math.round(distanceM(candidate.latitude, candidate.longitude, rec.latitude, rec.longitude));
      if (dist <= 150) {
        reasons.push("gps_proximity");
        score += dist <= 35 ? 40 : 25;
      }
    }

    const recText = [rec.extractedTextHint, rec.title].filter(Boolean).join(" ").trim();
    const textSim = computeTextOverlapScore(candText, recText);
    if (textSim >= 45) {
      reasons.push("text_similarity");
      score += textSim >= 75 ? 35 : 20;
    }

    const recLegacy = (rec.legacyIdHint || rec.digitalPassportId || "").trim().toLowerCase();
    if (candLegacy && recLegacy && (candLegacy === recLegacy || recLegacy.includes(candLegacy))) {
      reasons.push("legacy_id");
      score += 45;
    }

    if (reasons.length > 0 && score >= 30) {
      matches.push({
        targetType: "field_record",
        targetId: rec.id,
        title: rec.title,
        siteName: rec.siteName,
        reviewStatus: rec.reviewStatus,
        score: Math.min(100, score),
        visualSimilarity: vis,
        distanceMeters: dist,
        textSimilarity: textSim > 0 ? textSim : null,
        reasons,
        thumbnailUrl: rec.primaryPhotoThumb,
      });
    }
  }

  for (const scan of existingScans) {
    const reasons: DuplicateMatchReason[] = [];
    let score = 0;
    const scanText = [scan.manual_transcription, scan.analysis?.ocrOriginalText, scan.title]
      .filter(Boolean)
      .join(" ")
      .trim();
    const textSim = computeTextOverlapScore(candText, scanText);
    if (textSim >= 50) {
      reasons.push("text_similarity");
      score += textSim >= 80 ? 45 : 28;
    }

    const scanFrag = (scan.fragment_id || scan.analysis?.fragmentId || "").trim().toLowerCase();
    if (candLegacy && scanFrag && (candLegacy === scanFrag || scanFrag.includes(candLegacy))) {
      reasons.push("legacy_id");
      score += 45;
    }

    if (reasons.length > 0 && score >= 35) {
      matches.push({
        targetType: "scan",
        targetId: scan.id,
        title: scan.title || scan.fragment_id || "Saved Lab Scan",
        siteName: scan.site,
        reviewStatus: scan.analysis_status,
        score: Math.min(100, score),
        visualSimilarity: null,
        distanceMeters: null,
        textSimilarity: textSim,
        reasons,
        thumbnailUrl: scan.image_url,
      });
    }
  }

  return matches.sort((a, b) => b.score - a.score).slice(0, 8);
}
