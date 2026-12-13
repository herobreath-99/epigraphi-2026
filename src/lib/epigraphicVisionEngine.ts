/**
 * Epigraphi DZ Real Computer-Vision Engine (Canvas 2D Pixel Analysis)
 *
 * Implements real, deterministic image-processing algorithms:
 * 1. Damage & Surface Anomaly Detection (grid analysis combining local luminance variance,
 *    Sobel directional sharpness, fracture spikes, and shadow-distinction logic so uniform
 *    dark stone shadows are NOT misclassified as missing/damaged glyphs).
 * 2. Tilt-Aware Line Segmentation (horizontal Sobel edge projection profile with configurable
 *    angle compensation, suitability gate, and cropped row extraction).
 * 3. Region Cropper (renders normalized region/line box into an isolated JPEG Data URL).
 */

import type {
  DamageCategory,
  DamageRegionAnnotation,
  LineSegmentEntry,
  NormalizedBox,
  OpenCvDiagnostics,
} from "./firestoreStore";
import { detectInscriptionRoiAndGlyphsFromRgba } from "./opencvVision";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function getAnalysisCanvas(img: HTMLImageElement, maxDim = 560) {
  let w = img.width;
  let h = img.height;
  if (Math.max(w, h) > maxDim) {
    const r = maxDim / Math.max(w, h);
    w = Math.max(24, Math.round(w * r));
    h = Math.max(24, Math.round(h * r));
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D context unavailable.");
  ctx.drawImage(img, 0, 0, w, h);
  return { canvas, ctx, w, h };
}

export interface DamageDetectionResult {
  regions: DamageRegionAnnotation[];
  diagnostics: {
    analyzedWidth: number;
    analyzedHeight: number;
    meanLuminance: number;
    meanContrastStd: number;
  };
}

/**
 * Pure pixel-level analyzer (testable both in browser Canvas and unit tests without DOM Image decode).
 */
export function analyzeDamageFromRgba(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
): DamageDetectionResult {
  const n = w * h;
  const gray = new Float32Array(n);
  let totalLum = 0;

  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
    gray[p] = lum;
    totalLum += lum;
  }

  const meanLuminance = n > 0 ? totalLum / n : 128;

  // Compute global contrast standard deviation
  let sqDiffSum = 0;
  for (let p = 0; p < n; p++) {
    const diff = gray[p] - meanLuminance;
    sqDiffSum += diff * diff;
  }
  const meanContrastStd = Math.sqrt(sqDiffSum / Math.max(1, n));

  // Compute Sobel gradient magnitude per pixel
  const gradMag = new Float32Array(n);
  const gradDirVert = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const tl = gray[(y - 1) * w + (x - 1)];
      const tc = gray[(y - 1) * w + x];
      const tr = gray[(y - 1) * w + (x + 1)];
      const ml = gray[y * w + (x - 1)];
      const mr = gray[y * w + (x + 1)];
      const bl = gray[(y + 1) * w + (x - 1)];
      const bc = gray[(y + 1) * w + x];
      const br = gray[(y + 1) * w + (x + 1)];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const idx = y * w + x;
      gradMag[idx] = Math.sqrt(gx * gx + gy * gy);
      gradDirVert[idx] = Math.abs(gx) - Math.abs(gy);
    }
  }

  // Divide image into a 10x10 adaptive grid
  const cols = 10;
  const rows = 10;
  const cellW = w / cols;
  const cellH = h / rows;

  const candidates: Array<{
    gx: number;
    gy: number;
    category: DamageCategory;
    score: number;
  }> = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor(c * cellW);
      const y0 = Math.floor(r * cellH);
      const x1 = Math.min(w, Math.floor((c + 1) * cellW));
      const y1 = Math.min(h, Math.floor((r + 1) * cellH));

      let sumLum = 0;
      let sumGrad = 0;
      let highSpikeCount = 0;
      let count = 0;

      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const idx = y * w + x;
          sumLum += gray[idx];
          const g = gradMag[idx];
          sumGrad += g;
          if (g > 180) highSpikeCount++;
          count++;
        }
      }
      if (count === 0) continue;

      const cellMeanLum = sumLum / count;
      const cellMeanGrad = sumGrad / count;
      const spikeRatio = highSpikeCount / count;

      let cellVarSum = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const d = gray[y * w + x] - cellMeanLum;
          cellVarSum += d * d;
        }
      }
      const cellStd = Math.sqrt(cellVarSum / count);

      // Crucial Rule: Do NOT blindly label smooth dark areas (natural stone shadow/cast shadow)
      // as missing/damaged characters! A uniform low-std dark zone is labeled "shadow" only
      // when luminance is critically crushed AND gradient structure is absent.
      let detectedCategory: DamageCategory | null = null;
      let score = 0;

      if (spikeRatio > 0.14 && cellStd > Math.max(26, meanContrastStd * 1.35)) {
        detectedCategory = cellMeanGrad > 72 ? "fracture" : "crack";
        score = Math.min(92, Math.round(52 + spikeRatio * 180));
      } else if (cellMeanLum < 38 && cellStd < 12 && cellMeanGrad < 16) {
        // Uniform deep shadow — distinguish as "shadow", not missing glyph
        detectedCategory = "shadow";
        score = Math.min(85, Math.round(55 + (38 - cellMeanLum)));
      } else if (cellStd < Math.max(8, meanContrastStd * 0.38) && cellMeanGrad < 14 && meanContrastStd > 18) {
        // Smooth washed-out/abraded region compared to readable textured parts of the stone
        detectedCategory = cellMeanLum > 205 ? "blur" : "erosion";
        score = Math.min(82, Math.round(48 + (16 - cellMeanGrad) * 1.8));
      } else if (cellStd > 42 && cellMeanGrad > 65 && spikeRatio > 0.08) {
        detectedCategory = "illegible";
        score = Math.min(78, Math.round(45 + cellMeanGrad * 0.35));
      }

      if (detectedCategory && score >= 52) {
        candidates.push({ gx: c, gy: r, category: detectedCategory, score });
      }
    }
  }

  // Merge horizontally adjacent candidates of the same category to avoid noisy micro-boxes
  const merged: DamageRegionAnnotation[] = [];
  const used = new Set<number>();

  for (let i = 0; i < candidates.length; i++) {
    if (used.has(i)) continue;
    const seed = candidates[i];
    let minC = seed.gx;
    let maxC = seed.gx;
    let minR = seed.gy;
    let maxR = seed.gy;
    let maxScore = seed.score;
    used.add(i);

    let expanded = true;
    while (expanded) {
      expanded = false;
      for (let j = 0; j < candidates.length; j++) {
        if (used.has(j)) continue;
        const other = candidates[j];
        if (other.category !== seed.category) continue;
        const touchesX = other.gx >= minC - 1 && other.gx <= maxC + 1 && other.gy >= minR && other.gy <= maxR;
        const touchesY = other.gy >= minR - 1 && other.gy <= maxR + 1 && other.gx >= minC && other.gx <= maxC;
        if (touchesX || touchesY) {
          minC = Math.min(minC, other.gx);
          maxC = Math.max(maxC, other.gx);
          minR = Math.min(minR, other.gy);
          maxR = Math.max(maxR, other.gy);
          maxScore = Math.max(maxScore, other.score);
          used.add(j);
          expanded = true;
        }
      }
    }

    // Ignore giant full-frame merges (> 45% area) which indicate global exposure rather than localized damage
    const areaFrac = ((maxC - minC + 1) / cols) * ((maxR - minR + 1) / rows);
    if (areaFrac > 0.45 && seed.category !== "shadow") continue;

    merged.push({
      id: `dmg-${seed.category}-${minR}-${minC}`,
      category: seed.category,
      box: {
        x: Number((minC / cols).toFixed(4)),
        y: Number((minR / rows).toFixed(4)),
        w: Number(((maxC - minC + 1) / cols).toFixed(4)),
        h: Number(((maxR - minR + 1) / rows).toFixed(4)),
      },
      confidence: maxScore,
      source: "auto",
    });
  }

  // Keep highest-confidence distinct regions (cap at 12)
  merged.sort((a, b) => b.confidence - a.confidence);
  return {
    regions: merged.slice(0, 12),
    diagnostics: {
      analyzedWidth: w,
      analyzedHeight: h,
      meanLuminance: Math.round(meanLuminance),
      meanContrastStd: Number(meanContrastStd.toFixed(1)),
    },
  };
}

export async function detectSurfaceDamage(imageDataUrl: string): Promise<DamageDetectionResult> {
  const img = await loadImage(imageDataUrl);
  const { ctx, w, h } = getAnalysisCanvas(img, 500);
  const imageData = ctx.getImageData(0, 0, w, h);
  return analyzeDamageFromRgba(imageData.data, w, h);
}

export interface LineSegmentationResult {
  suitable: boolean;
  reason?: string;
  segments: LineSegmentEntry[];
  bestTiltDeg: number;
}

/**
 * Pure pixel-level pre-OCR image quality assessment (resolution, sharpness via Laplacian variance,
 * brightness/exposure clipping, contrast, writing-zone bounds, and multi-angle tilt estimation).
 */
export function assessQualityFromRgba(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  naturalWidth = w,
  naturalHeight = h,
): import("./firestoreStore").ImageQualityMetrics {
  const n = w * h;
  const gray = new Float32Array(n);
  let sumLum = 0;
  let overexposed = 0;
  let underexposed = 0;

  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
    gray[p] = lum;
    sumLum += lum;
    if (lum >= 245) overexposed++;
    if (lum <= 14) underexposed++;
  }

  const brightnessMean = Math.round(sumLum / Math.max(1, n));
  const overexposedPct = Number(((overexposed / Math.max(1, n)) * 100).toFixed(1));
  const underexposedPct = Number(((underexposed / Math.max(1, n)) * 100).toFixed(1));

  let varLum = 0;
  for (let p = 0; p < n; p++) {
    const d = gray[p] - brightnessMean;
    varLum += d * d;
  }
  const contrastStd = Math.sqrt(varLum / Math.max(1, n));
  const contrastScore = Math.max(0, Math.min(100, Math.round((contrastStd / 64) * 100)));

  // Laplacian variance for focus/sharpness + Sobel edge energy for writing-zone bounds
  let lapSum = 0;
  let lapSqSum = 0;
  let interiorCount = 0;
  const edgeMap = new Float32Array(n);

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const c = gray[idx];
      const lap = gray[(y - 1) * w + x] + gray[(y + 1) * w + x] + gray[idx - 1] + gray[idx + 1] - 4 * c;
      lapSum += lap;
      lapSqSum += lap * lap;
      interiorCount++;

      const dx = Math.abs(gray[idx + 1] - gray[idx - 1]);
      const dy = Math.abs(gray[(y + 1) * w + x] - gray[(y - 1) * w + x]);
      edgeMap[idx] = dx * 0.65 + dy * 0.55;
    }
  }

  const lapMean = lapSum / Math.max(1, interiorCount);
  const lapVar = Math.max(0, lapSqSum / Math.max(1, interiorCount) - lapMean * lapMean);
  // Typical carved stone sharpness falls between 40 (soft) and 1200+ (very crisp)
  const sharpnessScore = Math.max(0, Math.min(100, Math.round(Math.min(1, Math.sqrt(lapVar) / 30) * 100)));

  // Estimate dominant text line tilt by maximizing variance of row edge projection over -12..+12 deg
  let bestTiltDeg = 0;
  let bestProjScore = -1;
  const cx = w / 2;
  for (let deg = -12; deg <= 12; deg += 2) {
    const tanTilt = Math.tan((deg * Math.PI) / 180);
    const prof = new Float32Array(h);
    const cnt = new Uint32Array(h);
    for (let y = 2; y < h - 2; y += 2) {
      for (let x = 2; x < w - 2; x += 2) {
        const py = Math.round(y - (x - cx) * tanTilt);
        if (py >= 0 && py < h) {
          prof[py] += edgeMap[y * w + x];
          cnt[py]++;
        }
      }
    }
    let m = 0;
    let validRows = 0;
    for (let y = 0; y < h; y++) {
      if (cnt[y] > 0) {
        prof[y] /= cnt[y];
        m += prof[y];
        validRows++;
      }
    }
    m /= Math.max(1, validRows);
    let v = 0;
    for (let y = 0; y < h; y++) {
      if (cnt[y] > 0) {
        const d = prof[y] - m;
        v += d * d;
      }
    }
    const projVar = v / Math.max(1, validRows);
    if (projVar > bestProjScore) {
      bestProjScore = projVar;
      bestTiltDeg = deg;
    }
  }

  // Locate probable writing zone using a 12x12 edge energy grid
  const grid = 12;
  const gw = w / grid;
  const gh = h / grid;
  const cellEdges: number[] = [];
  let maxCellEdge = 0;
  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      let s = 0;
      let k = 0;
      const y0 = Math.floor(r * gh);
      const y1 = Math.min(h - 1, Math.floor((r + 1) * gh));
      const x0 = Math.floor(c * gw);
      const x1 = Math.min(w - 1, Math.floor((c + 1) * gw));
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          s += edgeMap[y * w + x];
          k++;
        }
      }
      const avg = k > 0 ? s / k : 0;
      cellEdges.push(avg);
      if (avg > maxCellEdge) maxCellEdge = avg;
    }
  }

  let writingZoneBox: NormalizedBox | null = null;
  if (maxCellEdge > 4) {
    const activeThresh = maxCellEdge * 0.42;
    let minC = grid;
    let maxC = -1;
    let minR = grid;
    let maxR = -1;
    for (let r = 0; r < grid; r++) {
      for (let c = 0; c < grid; c++) {
        if (cellEdges[r * grid + c] >= activeThresh) {
          minC = Math.min(minC, c);
          maxC = Math.max(maxC, c);
          minR = Math.min(minR, r);
          maxR = Math.max(maxR, r);
        }
      }
    }
    if (maxC >= minC && maxR >= minR) {
      writingZoneBox = {
        x: Number((minC / grid).toFixed(4)),
        y: Number((minR / grid).toFixed(4)),
        w: Number(Math.max(0.08, (maxC - minC + 1) / grid).toFixed(4)),
        h: Number(Math.max(0.08, (maxR - minR + 1) / grid).toFixed(4)),
      };
    }
  }

  const resolutionOk = Math.min(naturalWidth, naturalHeight) >= 320 && Math.max(naturalWidth, naturalHeight) >= 480;
  const warnings: import("./firestoreStore").ImageQualityWarning[] = [];

  if (!resolutionOk) {
    warnings.push({
      code: "LOW_RESOLUTION",
      severity: "critical",
      ar: `الدقة منخفضة (${naturalWidth}×${naturalHeight}) — يُنصح بصورة لا تقل عن 480px لقراءة النقوش المتآكلة.`,
      fr: `Résolution faible (${naturalWidth}×${naturalHeight}) — une image ≥ 480px est recommandée.`,
      en: `Low resolution (${naturalWidth}×${naturalHeight}) — at least 480px recommended for carved glyphs.`,
    });
  }
  if (sharpnessScore < 24) {
    warnings.push({
      code: "BLUR_OR_SOFT_FOCUS",
      severity: sharpnessScore < 14 ? "critical" : "warning",
      ar: "حدة الصورة منخفضة أو يوجد اهتزاز — طبّق فلتر التحديد (Sharpen) أو أعد التصوير.",
      fr: "Image floue ou mise au point douce — appliquez la netteté (Sharpen) ou reprenez la photo.",
      en: "Low edge sharpness / soft focus — apply unsharp sharpening or recapture closer.",
    });
  }
  if (overexposedPct > 18) {
    warnings.push({
      code: "OVEREXPOSED_GLARE",
      severity: overexposedPct > 35 ? "critical" : "warning",
      ar: `توهّج ضوئي مرتفع (${overexposedPct}%) قد يطمس الحروف — خفّض السطوع أو اضبط جاما.`,
      fr: `Surexposition (${overexposedPct}%) risquant d'effacer les gravures — réduisez la luminosité.`,
      en: `High glare / overexposure (${overexposedPct}%) may wash out shallow lettering.`,
    });
  }
  if (underexposedPct > 28 || brightnessMean < 42) {
    warnings.push({
      code: "CRUSHED_SHADOWS",
      severity: brightnessMean < 28 ? "critical" : "warning",
      ar: "الإضاءة داكنة جداً — فعّل تحسين CLAHE والسطوع لإبراز النقش في الظل.",
      fr: "Zone très sombre — activez CLAHE et la luminosité pour révéler la gravure.",
      en: "Image is heavily underexposed — enable CLAHE & brightness before OCR.",
    });
  }
  if (contrastScore < 22) {
    warnings.push({
      code: "LOW_CONTRAST",
      severity: "warning",
      ar: "تباين السطح ضعيف — يُنصح برفع التباين المحلي (CLAHE) وإبراز الحواف قبل التحليل.",
      fr: "Faible contraste de surface — augmentez le CLAHE et la netteté avant l'OCR.",
      en: "Low surface contrast — apply CLAHE local contrast enhancement before OCR.",
    });
  }
  if (Math.abs(bestTiltDeg) >= 6) {
    warnings.push({
      code: "TILTED_LINES",
      severity: "warning",
      ar: `رُصد ميلان في سطور النقش (~${bestTiltDeg}°) — يُنصح بتفعيل تعويض الميلان عند تقسيم الأسطر.`,
      fr: `Inclinaison détectée (~${bestTiltDeg}°) — activez la compensation d'angle dans le découpage.`,
      en: `Inscription row skew detected (~${bestTiltDeg}°) — tilt compensation is recommended.`,
    });
  }

  const score = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        sharpnessScore * 0.4 +
          contrastScore * 0.3 +
          (resolutionOk ? 20 : 4) +
          Math.max(0, 10 - Math.round((overexposedPct + underexposedPct) * 0.18)),
      ),
    ),
  );

  const suitableForOcr = resolutionOk && sharpnessScore >= 14 && contrastScore >= 12;

  return {
    score,
    resolutionOk,
    naturalWidth,
    naturalHeight,
    sharpnessScore,
    brightnessMean,
    overexposedPct,
    underexposedPct,
    contrastScore,
    estimatedTiltDeg: bestTiltDeg,
    writingZoneBox,
    suitableForOcr,
    warnings,
  };
}

export async function assessInscriptionImageQuality(
  imageDataUrl: string,
): Promise<import("./firestoreStore").ImageQualityMetrics> {
  const img = await loadImage(imageDataUrl);
  const { ctx, w, h } = getAnalysisCanvas(img, 420);
  const imageData = ctx.getImageData(0, 0, w, h);
  return assessQualityFromRgba(imageData.data, w, h, img.width, img.height);
}

export async function detectInscriptionRoiOpenCv(imageDataUrl: string): Promise<OpenCvDiagnostics> {
  const img = await loadImage(imageDataUrl);
  const { ctx, w, h } = getAnalysisCanvas(img, 520);
  const imageData = ctx.getImageData(0, 0, w, h);
  return detectInscriptionRoiAndGlyphsFromRgba(new Uint8ClampedArray(imageData.data), w, h);
}

/**
 * Pure pixel-level projection-profile line segmenter with optional automatic tilt sweep (-12..+12 deg).
 */
export function segmentLinesFromRgba(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  tiltDeg = 0,
  autoDetectTilt = false,
): LineSegmentationResult {
  if (w < 24 || h < 24) {
    return { suitable: false, reason: "Image resolution too small for line projection.", segments: [], bestTiltDeg: 0 };
  }

  const n = w * h;
  const gray = new Float32Array(n);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    gray[p] = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
  }

  // Carved strokes produce high horizontal & vertical edge transitions
  const edgeMap = new Float32Array(n);
  let totalEdge = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const dx = Math.abs(gray[idx + 1] - gray[idx - 1]);
      const dy = Math.abs(gray[(y + 1) * w + x] - gray[(y - 1) * w + x]);
      const e = dx * 0.65 + dy * 0.55;
      edgeMap[idx] = e;
      totalEdge += e;
    }
  }

  const avgEdge = totalEdge / Math.max(1, n);
  if (avgEdge < 2.2) {
    return {
      suitable: false,
      reason: "Low carved stroke contrast — try CLAHE / Edge enhancement or draw lines manually.",
      segments: [],
      bestTiltDeg: tiltDeg,
    };
  }

  const cx = w / 2;
  let effectiveTilt = Math.max(-18, Math.min(18, tiltDeg));
  if (autoDetectTilt) {
    let maxVar = -1;
    for (let deg = -12; deg <= 12; deg += 2) {
      const tanT = Math.tan((deg * Math.PI) / 180);
      const testProf = new Float32Array(h);
      const testCnt = new Uint32Array(h);
      for (let y = 2; y < h - 2; y += 2) {
        for (let x = 2; x < w - 2; x += 2) {
          const py = Math.round(y - (x - cx) * tanT);
          if (py >= 0 && py < h) {
            testProf[py] += edgeMap[y * w + x];
            testCnt[py]++;
          }
        }
      }
      let m = 0;
      let vr = 0;
      for (let y = 0; y < h; y++) {
        if (testCnt[y] > 0) {
          testProf[y] /= testCnt[y];
          m += testProf[y];
          vr++;
        }
      }
      m /= Math.max(1, vr);
      let v = 0;
      for (let y = 0; y < h; y++) {
        if (testCnt[y] > 0) {
          const d = testProf[y] - m;
          v += d * d;
        }
      }
      const pv = v / Math.max(1, vr);
      if (pv > maxVar) {
        maxVar = pv;
        effectiveTilt = deg;
      }
    }
  }

  // Project edge density onto rows compensated by effectiveTilt
  const clampedTilt = effectiveTilt;
  const tanTilt = Math.tan((clampedTilt * Math.PI) / 180);
  const profile = new Float32Array(h);
  const counts = new Uint32Array(h);

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const projY = Math.round(y - (x - cx) * tanTilt);
      if (projY >= 0 && projY < h) {
        profile[projY] += edgeMap[y * w + x];
        counts[projY]++;
      }
    }
  }

  for (let y = 0; y < h; y++) {
    profile[y] = counts[y] > 0 ? profile[y] / counts[y] : 0;
  }

  // Smooth profile with a 5-px Gaussian-like kernel
  const smooth = new Float32Array(h);
  for (let y = 0; y < h; y++) {
    let acc = 0;
    let wsum = 0;
    for (let k = -2; k <= 2; k++) {
      const yy = y + k;
      if (yy >= 0 && yy < h) {
        const wt = 3 - Math.abs(k);
        acc += profile[yy] * wt;
        wsum += wt;
      }
    }
    smooth[y] = acc / Math.max(1, wsum);
  }

  let meanP = 0;
  let maxP = 0;
  for (let y = 0; y < h; y++) {
    meanP += smooth[y];
    if (smooth[y] > maxP) maxP = smooth[y];
  }
  meanP /= h;

  const threshold = meanP * 1.12;
  const minLineH = Math.max(6, Math.round(h * 0.025));

  const bands: Array<{ y0: number; y1: number }> = [];
  let inBand = false;
  let startY = 0;
  for (let y = 0; y < h; y++) {
    if (smooth[y] >= threshold && !inBand) {
      inBand = true;
      startY = y;
    } else if ((smooth[y] < threshold || y === h - 1) && inBand) {
      const endY = smooth[y] >= threshold && y === h - 1 ? y : y - 1;
      inBand = false;
      if (endY - startY + 1 >= minLineH) {
        bands.push({ y0: startY, y1: endY });
      }
    }
  }

  // Merge very tiny gaps (< 1.4% image height)
  const gapTol = Math.max(2, Math.round(h * 0.014));
  const mergedBands: Array<{ y0: number; y1: number }> = [];
  for (const b of bands) {
    const prev = mergedBands[mergedBands.length - 1];
    if (prev && b.y0 - prev.y1 <= gapTol) {
      prev.y1 = b.y1;
    } else {
      mergedBands.push({ ...b });
    }
  }

  if (mergedBands.length === 0 || (mergedBands.length === 1 && (mergedBands[0].y1 - mergedBands[0].y0) / h > 0.86)) {
    return {
      suitable: false,
      reason: "Could not isolate distinct inscription rows automatically — draw manual line boxes.",
      segments: [],
      bestTiltDeg: clampedTilt,
    };
  }

  // Estimate tight horizontal bounds for each detected row
  const segments: LineSegmentEntry[] = mergedBands.slice(0, 18).map((b, idx) => {
    const padY = Math.max(2, Math.round((b.y1 - b.y0) * 0.14));
    const py0 = Math.max(0, b.y0 - padY);
    const py1 = Math.min(h - 1, b.y1 + padY);

    let minX = w - 1;
    let maxX = 0;
    const colThreshold = meanP * 0.85;
    for (let x = 2; x < w - 2; x++) {
      let colSum = 0;
      let colN = 0;
      for (let y = py0; y <= py1; y++) {
        colSum += edgeMap[y * w + x];
        colN++;
      }
      if (colN > 0 && colSum / colN >= colThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
      }
    }

    if (maxX <= minX + 12) {
      minX = Math.round(w * 0.04);
      maxX = Math.round(w * 0.96);
    } else {
      minX = Math.max(0, minX - Math.round(w * 0.02));
      maxX = Math.min(w - 1, maxX + Math.round(w * 0.02));
    }

    return {
      id: `line-auto-${idx + 1}-${Date.now().toString().slice(-4)}`,
      order: idx + 1,
      angleDeg: clampedTilt,
      source: "auto",
      box: {
        x: Number((minX / w).toFixed(4)),
        y: Number((py0 / h).toFixed(4)),
        w: Number(Math.max(0.05, (maxX - minX + 1) / w).toFixed(4)),
        h: Number(Math.max(0.03, (py1 - py0 + 1) / h).toFixed(4)),
      },
    };
  });

  return {
    suitable: segments.length > 0,
    segments,
    bestTiltDeg: clampedTilt,
  };
}

export async function detectInscriptionLines(
  imageDataUrl: string,
  tiltDeg = 0,
  autoDetectTilt = tiltDeg === 0,
): Promise<LineSegmentationResult> {
  const img = await loadImage(imageDataUrl);
  const { ctx, w, h } = getAnalysisCanvas(img, 560);
  const imageData = ctx.getImageData(0, 0, w, h);
  return segmentLinesFromRgba(imageData.data, w, h, tiltDeg, autoDetectTilt);
}

/**
 * Crops any normalized box (0..1) from an image onto a clean isolated Canvas copy.
 * Optionally compensates tiltDeg for skewed stone lines before OCR.
 */
export async function cropRegionToDataUrl(
  imageDataUrl: string,
  box: NormalizedBox,
  angleDeg = 0,
  maxEdgePx = 1024,
): Promise<string> {
  const img = await loadImage(imageDataUrl);
  const sx = Math.max(0, Math.min(img.width - 8, Math.round(box.x * img.width)));
  const sy = Math.max(0, Math.min(img.height - 8, Math.round(box.y * img.height)));
  const sw = Math.max(12, Math.min(img.width - sx, Math.round(box.w * img.width)));
  const sh = Math.max(12, Math.min(img.height - sy, Math.round(box.h * img.height)));

  let outW = sw;
  let outH = sh;
  if (Math.max(outW, outH) > maxEdgePx) {
    const r = maxEdgePx / Math.max(outW, outH);
    outW = Math.max(12, Math.round(outW * r));
    outH = Math.max(12, Math.round(outH * r));
  }

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable.");

  if (Math.abs(angleDeg) > 0.25) {
    ctx.save();
    ctx.translate(outW / 2, outH / 2);
    ctx.rotate((-angleDeg * Math.PI) / 180);
    ctx.drawImage(img, sx, sy, sw, sh, -outW / 2, -outH / 2, outW, outH);
    ctx.restore();
  } else {
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
  }

  return canvas.toDataURL("image/jpeg", 0.94);
}
