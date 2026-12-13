/**
 * Epigraphi DZ Real OpenCV Archaeological Vision Engine (@techstark/opencv-js)
 *
 * Provides pure-RGBA (and browser-safe) OpenCV acceleration for:
 * - Local contrast enhancement (cv.CLAHE on LAB L-channel / grayscale)
 * - Edge-preserving bilateral denoising (cv.bilateralFilter)
 * - Carving relief / Unsharp Mask sharpening (cv.GaussianBlur + cv.addWeighted)
 * - Adaptive stone-groove thresholding (cv.adaptiveThreshold)
 * - Geometric tilt/deskew affine correction (cv.getRotationMatrix2D + cv.warpAffine)
 * - Archaeological ROI & carved glyph contour detection (Canny + dilation + findContours)
 *
 * Always cleans up every cv.Mat / cv.MatVector in finally blocks to avoid WASM heap leaks.
 */

import type { NormalizedBox, OpenCvDiagnostics } from "./firestoreStore";

type OpenCvApi = typeof import("@techstark/opencv-js");

let cachedCvPromise: Promise<OpenCvApi | null> | null = null;

export async function getOpenCv(): Promise<OpenCvApi | null> {
  if (cachedCvPromise) return cachedCvPromise;
  cachedCvPromise = (async () => {
    try {
      // In Node/Vitest SSR, CommonJS modules whose factory returns a Promise trigger
      // `Proxy.then called on incompatible receiver [object Module]` under dynamic `import()`.
      // Calling Node's built-in `createRequire` avoids Vite's ESM Proxy wrapper without adding
      // any `node:module` static import to the browser bundle.
      const proc = typeof process !== "undefined" ? (process as unknown as {
        versions?: { node?: string };
        getBuiltinModule?: (id: string) => { createRequire?: (url: string) => NodeRequire } | undefined;
      }) : undefined;
      if (proc?.versions?.node && typeof proc.getBuiltinModule === "function") {
        const modApi = proc.getBuiltinModule("module");
        if (typeof modApi?.createRequire === "function") {
          const req = modApi.createRequire(import.meta.url);
          let cur: unknown = req("@techstark/opencv-js");
          for (let depth = 0; depth < 4 && cur; depth++) {
            if (typeof (cur as { Mat?: unknown }).Mat === "function") {
              return cur as OpenCvApi;
            }
            if (typeof (cur as PromiseLike<unknown>).then === "function") {
              cur = await (cur as PromiseLike<unknown>);
              continue;
            }
            if (typeof cur === "function") {
              cur = await (cur as () => Promise<unknown>)();
              continue;
            }
            if (typeof cur === "object" && "default" in (cur as Record<string, unknown>)) {
              cur = (cur as Record<string, unknown>).default;
              continue;
            }
            break;
          }
          if (typeof (cur as { Mat?: unknown })?.Mat === "function") {
            return cur as OpenCvApi;
          }
        }
      }

      let cur: unknown = await import("@techstark/opencv-js");
      for (let depth = 0; depth < 4 && cur; depth++) {
        if (typeof (cur as { Mat?: unknown }).Mat === "function") {
          return cur as OpenCvApi;
        }
        if (typeof (cur as PromiseLike<unknown>).then === "function") {
          cur = await (cur as PromiseLike<unknown>);
          continue;
        }
        if (typeof cur === "function") {
          cur = await (cur as () => Promise<unknown>)();
          continue;
        }
        if (typeof cur === "object" && "default" in (cur as Record<string, unknown>)) {
          cur = (cur as Record<string, unknown>).default;
          continue;
        }
        break;
      }
      return typeof (cur as { Mat?: unknown })?.Mat === "function" ? (cur as OpenCvApi) : null;
    } catch {
      return null;
    }
  })();
  return cachedCvPromise;
}

function makeMatFromRgba(cv: OpenCvApi, rgba: Uint8ClampedArray | Uint8Array, w: number, h: number) {
  const mat = new cv.Mat(h, w, cv.CV_8UC4);
  mat.data.set(rgba);
  return mat;
}

/**
 * Applies OpenCV CLAHE on grayscale/luminance while preserving color channels proportionally.
 */
export async function applyOpenCvClaheRgba(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  strengthPct = 70,
): Promise<Uint8ClampedArray> {
  if (strengthPct <= 0 || w < 8 || h < 8) return rgba;
  const cv = await getOpenCv();
  if (!cv || typeof cv.CLAHE !== "function") return rgba;

  const mats: Array<{ delete: () => void }> = [];
  try {
    const src = makeMatFromRgba(cv, rgba, w, h);
    const rgb = new cv.Mat();
    const lab = new cv.Mat();
    const planes = new cv.MatVector();
    const claheDst = new cv.Mat();
    const mergedLab = new cv.Mat();
    const outRgb = new cv.Mat();
    const outRgba = new cv.Mat();
    mats.push(src, rgb, lab, planes, claheDst, mergedLab, outRgb, outRgba);

    cv.cvtColor(src, rgb, cv.COLOR_RGBA2RGB);
    cv.cvtColor(rgb, lab, cv.COLOR_RGB2Lab);
    cv.split(lab, planes);

    const lChan = planes.get(0);
    mats.push(lChan);

    // If dynamic range is tightly compressed (low-light or weathered flat stone), normalize L channel first
    const minMax = cv.minMaxLoc(lChan);
    const lRange = (minMax.maxVal ?? 255) - (minMax.minVal ?? 0);
    let sourceL = lChan;
    if (lRange > 5 && lRange < 120) {
      const normL = new cv.Mat();
      mats.push(normL);
      cv.normalize(lChan, normL, 12, 245, cv.NORM_MINMAX);
      sourceL = normL;
    }

    const clipLimit = 1.4 + (Math.min(100, Math.max(0, strengthPct)) / 100) * 3.6;
    const tileGrid = new cv.Size(8, 8);
    const clahe = new cv.CLAHE(clipLimit, tileGrid);
    clahe.apply(sourceL, claheDst);
    clahe.delete();

    // Blend CLAHE lightness smoothly with original lightness
    const blend = Math.min(1, Math.max(0, strengthPct / 100));
    const blendedL = new cv.Mat();
    mats.push(blendedL);
    cv.addWeighted(lChan, 1 - blend, claheDst, blend, 0, blendedL);

    const aChan = planes.get(1);
    const bChan = planes.get(2);
    mats.push(aChan, bChan);
    const mergeVec = new cv.MatVector();
    mats.push(mergeVec);
    mergeVec.push_back(blendedL);
    mergeVec.push_back(aChan);
    mergeVec.push_back(bChan);

    cv.merge(mergeVec, mergedLab);
    cv.cvtColor(mergedLab, outRgb, cv.COLOR_Lab2RGB);
    cv.cvtColor(outRgb, outRgba, cv.COLOR_RGB2RGBA);

    return new Uint8ClampedArray(outRgba.data);
  } catch {
    return rgba;
  } finally {
    for (const m of mats) {
      try {
        m.delete();
      } catch {
        // ignore cleanup error
      }
    }
  }
}

/**
 * Edge-preserving bilateral denoise using OpenCV cv.bilateralFilter.
 */
export async function applyOpenCvBilateralDenoiseRgba(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  strengthPct = 45,
): Promise<Uint8ClampedArray> {
  if (strengthPct <= 0 || w < 8 || h < 8) return rgba;
  const cv = await getOpenCv();
  if (!cv || typeof cv.bilateralFilter !== "function") return rgba;

  const mats: Array<{ delete: () => void }> = [];
  try {
    const src = makeMatFromRgba(cv, rgba, w, h);
    const rgb = new cv.Mat();
    const filtered = new cv.Mat();
    const blended = new cv.Mat();
    const out = new cv.Mat();
    mats.push(src, rgb, filtered, blended, out);

    cv.cvtColor(src, rgb, cv.COLOR_RGBA2RGB);
    const d = strengthPct > 60 ? 7 : 5;
    const sigmaColor = 18 + (strengthPct / 100) * 42;
    const sigmaSpace = 5 + (strengthPct / 100) * 8;
    cv.bilateralFilter(rgb, filtered, d, sigmaColor, sigmaSpace, cv.BORDER_DEFAULT);

    const blend = Math.min(1, Math.max(0, strengthPct / 100));
    cv.addWeighted(rgb, 1 - blend, filtered, blend, 0, blended);
    cv.cvtColor(blended, out, cv.COLOR_RGB2RGBA);
    return new Uint8ClampedArray(out.data);
  } catch {
    return rgba;
  } finally {
    for (const m of mats) {
      try {
        m.delete();
      } catch {
        // ignore
      }
    }
  }
}

/**
 * Unsharp-mask carving groove sharpening via OpenCV GaussianBlur + addWeighted.
 */
export async function applyOpenCvSharpenRgba(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  strengthPct = 55,
): Promise<Uint8ClampedArray> {
  if (strengthPct <= 0 || w < 8 || h < 8) return rgba;
  const cv = await getOpenCv();
  if (!cv || typeof cv.GaussianBlur !== "function") return rgba;

  const mats: Array<{ delete: () => void }> = [];
  try {
    const src = makeMatFromRgba(cv, rgba, w, h);
    const rgb = new cv.Mat();
    const blurred = new cv.Mat();
    const sharp = new cv.Mat();
    const out = new cv.Mat();
    mats.push(src, rgb, blurred, sharp, out);

    cv.cvtColor(src, rgb, cv.COLOR_RGBA2RGB);
    cv.GaussianBlur(rgb, blurred, new cv.Size(0, 0), 1.4, 1.4, cv.BORDER_DEFAULT);
    const alpha = 1 + (Math.min(100, strengthPct) / 100) * 1.15;
    const beta = 1 - alpha;
    cv.addWeighted(rgb, alpha, blurred, beta, 0, sharp);
    cv.cvtColor(sharp, out, cv.COLOR_RGB2RGBA);
    return new Uint8ClampedArray(out.data);
  } catch {
    return rgba;
  } finally {
    for (const m of mats) {
      try {
        m.delete();
      } catch {
        // ignore
      }
    }
  }
}

/**
 * Adaptive Gaussian stone-groove thresholding blended with original image.
 */
export async function applyOpenCvAdaptiveThresholdRgba(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  strengthPct = 75,
): Promise<Uint8ClampedArray> {
  if (strengthPct <= 0 || w < 16 || h < 16) return rgba;
  const cv = await getOpenCv();
  if (!cv || typeof cv.adaptiveThreshold !== "function") return rgba;

  const mats: Array<{ delete: () => void }> = [];
  try {
    const src = makeMatFromRgba(cv, rgba, w, h);
    const gray = new cv.Mat();
    const thresh = new cv.Mat();
    const threshRgba = new cv.Mat();
    const blended = new cv.Mat();
    mats.push(src, gray, thresh, threshRgba, blended);

    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
    let blockSize = Math.max(11, Math.round(Math.min(w, h) * 0.045));
    if (blockSize % 2 === 0) blockSize += 1;
    blockSize = Math.min(51, blockSize);

    cv.adaptiveThreshold(gray, thresh, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY, blockSize, 7);
    cv.cvtColor(thresh, threshRgba, cv.COLOR_GRAY2RGBA);

    const blend = Math.min(1, Math.max(0, strengthPct / 100));
    cv.addWeighted(src, 1 - blend, threshRgba, blend, 0, blended);
    return new Uint8ClampedArray(blended.data);
  } catch {
    return rgba;
  } finally {
    for (const m of mats) {
      try {
        m.delete();
      } catch {
        // ignore
      }
    }
  }
}

/**
 * Deskews tilted stone inscription rows via OpenCV affine rotation with border replication
 * (never paints black borders that look like heavy shadows).
 */
export async function applyOpenCvDeskewRgba(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  angleDeg: number,
): Promise<Uint8ClampedArray> {
  if (Math.abs(angleDeg) < 0.6 || w < 16 || h < 16) return rgba;
  const cv = await getOpenCv();
  if (!cv || typeof cv.warpAffine !== "function") return rgba;

  const mats: Array<{ delete: () => void }> = [];
  try {
    const src = makeMatFromRgba(cv, rgba, w, h);
    const dst = new cv.Mat();
    const rotMat = cv.getRotationMatrix2D(new cv.Point(w / 2, h / 2), -angleDeg, 1.0);
    mats.push(src, dst, rotMat);

    cv.warpAffine(
      src,
      dst,
      rotMat,
      new cv.Size(w, h),
      cv.INTER_CUBIC,
      cv.BORDER_REPLICATE,
      new cv.Scalar(),
    );
    return new Uint8ClampedArray(dst.data);
  } catch {
    return rgba;
  } finally {
    for (const m of mats) {
      try {
        m.delete();
      } catch {
        // ignore
      }
    }
  }
}

/**
 * Detects whether an archaeological carved zone / glyph-like contour cluster exists inside the frame,
 * even when lighting is low, contrast is faint, or rows are skewed.
 *
 * Uses normalized local CLAHE -> Gaussian denoise -> adaptive edges + Canny -> contour geometry filtering
 * to separate blank flat stone from real carved grooves without false-rejecting low-contrast inscriptions.
 */
export async function detectInscriptionRoiAndGlyphsFromRgba(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
): Promise<OpenCvDiagnostics> {
  if (w < 24 || h < 24) {
    return {
      hasCarvedRegion: false,
      carvedDensityScore: 0,
      rowStructureScore: 0,
      estimatedTiltDeg: 0,
      contoursCount: 0,
      glyphCandidateCount: 0,
      detectedRoiBox: null,
      glyphBoxes: [],
      engine: "pixel_fallback",
    };
  }

  const cv = await getOpenCv();
  if (cv && typeof cv.findContours === "function" && typeof cv.CLAHE === "function") {
    const mats: Array<{ delete: () => void }> = [];
    try {
      const src = makeMatFromRgba(cv, rgba, w, h);
      const gray = new cv.Mat();
      const normGray = new cv.Mat();
      const meanMat = new cv.Mat();
      const stdMat = new cv.Mat();
      const claheOut = new cv.Mat();
      const blurred = new cv.Mat();
      const edges = new cv.Mat();
      const dilated = new cv.Mat();
      const kernel = cv.Mat.ones(2, 2, cv.CV_8U);
      const contours = new cv.MatVector();
      const hierarchy = new cv.Mat();
      mats.push(src, gray, normGray, meanMat, stdMat, claheOut, blurred, edges, dilated, kernel, contours, hierarchy);

      cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
      const minMax = cv.minMaxLoc(gray);
      cv.meanStdDev(gray, meanMat, stdMat);
      const dynRange = (minMax.maxVal ?? 0) - (minMax.minVal ?? 0);
      const stddev = stdMat.data64F?.[0] ?? 0;

      // Pure uniform/blank stone with practically zero structural contrast -> immediate negative without noise amplification
      if (dynRange < 5 || stddev < 1.8) {
        return {
          hasCarvedRegion: false,
          carvedDensityScore: 0,
          rowStructureScore: 0,
          estimatedTiltDeg: 0,
          contoursCount: 0,
          glyphCandidateCount: 0,
          detectedRoiBox: null,
          glyphBoxes: [],
          engine: "opencv",
        };
      }

      let workGray = gray;
      if (dynRange < 160) {
        cv.normalize(gray, normGray, 0, 255, cv.NORM_MINMAX);
        workGray = normGray;
      }

      const clahe = new cv.CLAHE(3.2, new cv.Size(8, 8));
      clahe.apply(workGray, claheOut);
      clahe.delete();

      cv.GaussianBlur(claheOut, blurred, new cv.Size(3, 3), 0);
      cv.Canny(blurred, edges, 30, 95);
      cv.dilate(edges, dilated, kernel);

      cv.findContours(dilated, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);

      const minGlyphW = Math.max(3, Math.round(w * 0.01));
      const minGlyphH = Math.max(5, Math.round(h * 0.015));
      const maxGlyphW = Math.round(w * 0.78);
      const maxGlyphH = Math.round(h * 0.65);

      const glyphBoxes: NormalizedBox[] = [];
      let minX = w;
      let minY = h;
      let maxX = 0;
      let maxY = 0;
      let weightedArea = 0;

      const totalContours = contours.size();
      for (let i = 0; i < totalContours; i++) {
        const cnt = contours.get(i);
        const rect = cv.boundingRect(cnt);
        cnt.delete();

        const aspect = rect.width / Math.max(1, rect.height);
        const area = rect.width * rect.height;
        const looksGlyphLike =
          rect.width >= minGlyphW &&
          rect.height >= minGlyphH &&
          rect.width <= maxGlyphW &&
          rect.height <= maxGlyphH &&
          area >= 20 &&
          aspect >= 0.14 &&
          aspect <= 14;

        if (looksGlyphLike) {
          weightedArea += area;
          minX = Math.min(minX, rect.x);
          minY = Math.min(minY, rect.y);
          maxX = Math.max(maxX, rect.x + rect.width);
          maxY = Math.max(maxY, rect.y + rect.height);

          if (glyphBoxes.length < 48) {
            glyphBoxes.push({
              x: Number((rect.x / w).toFixed(4)),
              y: Number((rect.y / h).toFixed(4)),
              w: Number((rect.width / w).toFixed(4)),
              h: Number((rect.height / h).toFixed(4)),
            });
          }
        }
      }

      // Compute horizontal vs vertical row structure from CLAHE-normalized edges
      const edgeData = edges.data;
      const rowSums = new Float32Array(h);
      let activeEdgePixels = 0;
      for (let y = 0; y < h; y++) {
        let rSum = 0;
        const rowOff = y * w;
        for (let x = 0; x < w; x++) {
          if (edgeData[rowOff + x] > 0) {
            rSum++;
            activeEdgePixels++;
          }
        }
        rowSums[y] = rSum;
      }

      const edgeRatio = activeEdgePixels / Math.max(1, w * h);
      const meanRow = rowSums.reduce((a, b) => a + b, 0) / Math.max(1, h);
      let rowVar = 0;
      for (let y = 0; y < h; y++) {
        const d = rowSums[y] - meanRow;
        rowVar += d * d;
      }
      const rowStdRatio = meanRow > 0.2 ? Math.sqrt(rowVar / Math.max(1, h)) / meanRow : 0;

      // Tilt estimation from rotated edge projection (-15..+15 deg), breaking ties toward 0 deg
      let bestTiltDeg = 0;
      let maxProjVar = -1;
      if (activeEdgePixels > 16) {
        const cx = w / 2;
        const candidateDegs = [0, -3, 3, -6, 6, -9, 9, -12, 12, -15, 15];
        for (const deg of candidateDegs) {
          const tanT = Math.tan((deg * Math.PI) / 180);
          const prof = new Float32Array(h);
          for (let y = 2; y < h - 2; y += 2) {
            for (let x = 2; x < w - 2; x += 2) {
              if (edgeData[y * w + x] > 0) {
                const py = Math.round(y - (x - cx) * tanT);
                if (py >= 0 && py < h) prof[py] += 1;
              }
            }
          }
          let pm = 0;
          for (let y = 0; y < h; y++) pm += prof[y];
          pm /= h;
          let pv = 0;
          for (let y = 0; y < h; y++) {
            const diff = prof[y] - pm;
            pv += diff * diff;
          }
          if (pv > maxProjVar) {
            maxProjVar = pv;
            bestTiltDeg = deg;
          }
        }
      }

      const carvedDensityScore = Math.max(0, Math.min(100, Math.round(edgeRatio * 950 + glyphBoxes.length * 1.4)));
      const rowStructureScore = Math.max(0, Math.min(100, Math.round(rowStdRatio * 90)));

      let detectedRoiBox: NormalizedBox | null = null;
      if (glyphBoxes.length >= 3 && maxX > minX && maxY > minY) {
        const padX = Math.round(w * 0.03);
        const padY = Math.round(h * 0.03);
        const rx = Math.max(0, minX - padX);
        const ry = Math.max(0, minY - padY);
        const rw = Math.min(w - rx, maxX - minX + padX * 2);
        const rh = Math.min(h - ry, maxY - minY + padY * 2);
        detectedRoiBox = {
          x: Number((rx / w).toFixed(4)),
          y: Number((ry / h).toFixed(4)),
          w: Number(Math.max(0.08, rw / w).toFixed(4)),
          h: Number(Math.max(0.08, rh / h).toFixed(4)),
        };
      }

      const hasCarvedRegion =
        glyphBoxes.length >= 4 &&
        carvedDensityScore >= 16 &&
        weightedArea / Math.max(1, w * h) >= 0.004;

      return {
        hasCarvedRegion,
        carvedDensityScore,
        rowStructureScore,
        estimatedTiltDeg: bestTiltDeg,
        contoursCount: totalContours,
        glyphCandidateCount: glyphBoxes.length,
        detectedRoiBox,
        glyphBoxes,
        engine: "opencv",
      };
    } catch {
      // Fall through to deterministic pixel fallback
    } finally {
      for (const m of mats) {
        try {
          m.delete();
        } catch {
          // ignore
        }
      }
    }
  }

  // Pure pixel fallback if OpenCV runtime is unavailable
  const n = w * h;
  const gray = new Float32Array(n);
  let sumLum = 0;
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
    gray[p] = lum;
    sumLum += lum;
  }
  const mean = sumLum / Math.max(1, n);
  let sq = 0;
  let edgeCount = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const diff = gray[idx] - mean;
      sq += diff * diff;
      const g = Math.abs(gray[idx + 1] - gray[idx - 1]) + Math.abs(gray[(y + 1) * w + x] - gray[(y - 1) * w + x]);
      if (g > 28) edgeCount++;
    }
  }
  const std = Math.sqrt(sq / Math.max(1, n));
  const edgeRatio = edgeCount / Math.max(1, n);
  const density = Math.max(0, Math.min(100, Math.round(edgeRatio * 450 + std * 0.45)));
  return {
    hasCarvedRegion: edgeRatio >= 0.025 && std >= 10,
    carvedDensityScore: density,
    rowStructureScore: Math.round(Math.min(100, edgeRatio * 280)),
    estimatedTiltDeg: 0,
    contoursCount: Math.round(edgeCount / 12),
    glyphCandidateCount: Math.round(edgeCount / 16),
    detectedRoiBox: edgeRatio >= 0.025 ? { x: 0.06, y: 0.06, w: 0.88, h: 0.88 } : null,
    glyphBoxes: [],
    engine: "pixel_fallback",
  };
}
