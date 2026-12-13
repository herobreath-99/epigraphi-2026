/**
 * Epigraphi DZ Real-Time Canvas Image Enhancement Engine
 * Operates strictly on a cloned offscreen canvas copy — NEVER mutates the original image.
 *
 * Supports:
 * 1. Brightness (-100..100)
 * 2. Contrast (-100..100)
 * 3. Gamma correction LUT (0.4..2.4)
 * 4. Grayscale conversion
 * 5. CLAHE adaptive contrast enhancement (0..100)
 * 6. Bilateral-style edge-preserving denoise (0..100)
 * 7. Unsharp Mask sharpening (0..100)
 * 8. Carved edge enhancement / Sobel luminescence (0..100)
 * 9. 90-degree rotation (0 | 90 | 180 | 270)
 * 10. Normalized region cropping ({ x, y, w, h })
 */

import type { EnhancementSettings, ImageQualityMetrics, OpenCvDiagnostics } from "./firestoreStore";
import {
  applyOpenCvAdaptiveThresholdRgba,
  applyOpenCvBilateralDenoiseRgba,
  applyOpenCvClaheRgba,
  applyOpenCvDeskewRgba,
  applyOpenCvSharpenRgba,
} from "./opencvVision";

export const DEFAULT_ENHANCEMENT_SETTINGS: EnhancementSettings = {
  brightness: 0,
  contrast: 0,
  gamma: 1.0,
  grayscale: false,
  clahe: 0,
  denoise: 0,
  sharpen: 0,
  edgeEnhance: 0,
  threshold: 0,
  rotation: 0,
  deskewDeg: 0,
  crop: null,
};

export const AI_PRESET_SETTINGS: EnhancementSettings = {
  brightness: 8,
  contrast: 24,
  gamma: 1.12,
  grayscale: false,
  clahe: 65,
  denoise: 35,
  sharpen: 55,
  edgeEnhance: 45,
  threshold: 0,
  rotation: 0,
  deskewDeg: 0,
  crop: null,
};

export const WEATHERED_PRESET_SETTINGS: EnhancementSettings = {
  brightness: 10,
  contrast: 38,
  gamma: 1.18,
  grayscale: true,
  clahe: 88,
  denoise: 42,
  sharpen: 72,
  edgeEnhance: 78,
  threshold: 0,
  rotation: 0,
  deskewDeg: 0,
  crop: null,
};

export const LOW_LIGHT_PRESET_SETTINGS: EnhancementSettings = {
  brightness: 28,
  contrast: 32,
  gamma: 1.45,
  grayscale: false,
  clahe: 92,
  denoise: 48,
  sharpen: 58,
  edgeEnhance: 55,
  threshold: 0,
  rotation: 0,
  deskewDeg: 0,
  crop: null,
};

export const ADAPTIVE_INK_PRESET_SETTINGS: EnhancementSettings = {
  brightness: 12,
  contrast: 45,
  gamma: 1.2,
  grayscale: true,
  clahe: 80,
  denoise: 55,
  sharpen: 65,
  edgeEnhance: 35,
  threshold: 82,
  rotation: 0,
  deskewDeg: 0,
  crop: null,
};

export function computeSettingsSignature(s: EnhancementSettings): string {
  const cropKey = s.crop
    ? `${s.crop.x.toFixed(3)},${s.crop.y.toFixed(3)},${s.crop.w.toFixed(3)},${s.crop.h.toFixed(3)}`
    : "full";
  return [
    s.brightness,
    s.contrast,
    Number(s.gamma).toFixed(2),
    s.grayscale ? 1 : 0,
    s.clahe,
    s.denoise,
    s.sharpen,
    s.edgeEnhance,
    s.threshold ?? 0,
    s.rotation,
    Number(s.deskewDeg ?? 0).toFixed(1),
    cropKey,
  ].join("|");
}

export interface EnhancementStep {
  name: string;
  label: string;
  apply: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
}

function clamp(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function applyBrightnessContrastGammaGrayscale(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  s: EnhancementSettings,
) {
  if (s.brightness === 0 && s.contrast === 0 && Math.abs(s.gamma - 1) < 0.01 && !s.grayscale) {
    return;
  }
  const imageData = ctx.getImageData(0, 0, w, h);
  const d = imageData.data;

  const brightOffset = (s.brightness / 100) * 110;
  const cVal = (s.contrast / 100) * 128;
  const contrastFactor = (259 * (cVal + 255)) / (255 * (259 - cVal));
  const invGamma = 1 / Math.max(0.35, Math.min(2.5, s.gamma));

  const gammaLut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    gammaLut[i] = clamp(255 * Math.pow(i / 255, invGamma));
  }

  for (let i = 0; i < d.length; i += 4) {
    let r = gammaLut[d[i]];
    let g = gammaLut[d[i + 1]];
    let b = gammaLut[d[i + 2]];

    r = clamp(contrastFactor * (r + brightOffset - 128) + 128);
    g = clamp(contrastFactor * (g + brightOffset - 128) + 128);
    b = clamp(contrastFactor * (b + brightOffset - 128) + 128);

    if (s.grayscale) {
      const lum = clamp(0.299 * r + 0.587 * g + 0.114 * b);
      r = lum;
      g = lum;
      b = lum;
    }

    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = b;
  }
  ctx.putImageData(imageData, 0, 0);
}

function applyBilateralDenoise(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  strengthPct = 70,
) {
  if (strengthPct <= 0) return;
  const blend = Math.min(1, strengthPct / 100);
  const imageData = ctx.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(imageData.data);
  const d = imageData.data;
  const sigmaR = 16 + 24 * blend;
  const sigmaR2 = 2 * sigmaR * sigmaR;
  const radius = strengthPct > 55 ? 2 : 1;

  for (let y = radius; y < h - radius; y++) {
    for (let x = radius; x < w - radius; x++) {
      const ci = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const center = src[ci + c];
        let sum = 0;
        let wsum = 0;
        for (let ky = -radius; ky <= radius; ky++) {
          for (let kx = -radius; kx <= radius; kx++) {
            const ni = ((y + ky) * w + (x + kx)) * 4 + c;
            const diff = src[ni] - center;
            const wr = Math.exp(-(diff * diff) / sigmaR2);
            sum += src[ni] * wr;
            wsum += wr;
          }
        }
        const filtered = wsum > 0 ? sum / wsum : center;
        d[ci + c] = clamp(center * (1 - blend) + filtered * blend);
      }
    }
  }
  ctx.putImageData(imageData, 0, 0);
}

function applyCLAHE(ctx: CanvasRenderingContext2D, w: number, h: number, strengthPct = 80) {
  if (strengthPct <= 0) return;
  const blend = Math.min(1, strengthPct / 100);
  const imageData = ctx.getImageData(0, 0, w, h);
  const d = imageData.data;
  const tilesX = 8;
  const tilesY = 8;
  const tileW = Math.ceil(w / tilesX);
  const tileH = Math.ceil(h / tilesY);
  const clipLimit = 0.008 + 0.015 * blend;

  const cdfs: Uint8Array[] = [];
  for (let ty = 0; ty < tilesY; ty++) {
    for (let tx = 0; tx < tilesX; tx++) {
      const x0 = tx * tileW;
      const y0 = ty * tileH;
      const x1 = Math.min(w, x0 + tileW);
      const y1 = Math.min(h, y0 + tileH);
      const hist = new Uint32Array(256);
      let count = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4;
          const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) | 0;
          hist[lum]++;
          count++;
        }
      }
      const limit = Math.max(1, Math.floor(clipLimit * count));
      let excess = 0;
      for (let i = 0; i < 256; i++) {
        if (hist[i] > limit) {
          excess += hist[i] - limit;
          hist[i] = limit;
        }
      }
      const add = Math.floor(excess / 256);
      for (let i = 0; i < 256; i++) hist[i] += add;
      const cdf = new Uint8Array(256);
      let acc = 0;
      const norm = count > 0 ? 255 / count : 0;
      for (let i = 0; i < 256; i++) {
        acc += hist[i];
        cdf[i] = clamp(acc * norm);
      }
      cdfs.push(cdf);
    }
  }

  for (let y = 0; y < h; y++) {
    const fy = y / tileH - 0.5;
    const ty0 = Math.max(0, Math.min(tilesY - 1, Math.floor(fy)));
    const ty1 = Math.max(0, Math.min(tilesY - 1, ty0 + 1));
    const wy = Math.max(0, Math.min(1, fy - ty0));
    for (let x = 0; x < w; x++) {
      const fx = x / tileW - 0.5;
      const tx0 = Math.max(0, Math.min(tilesX - 1, Math.floor(fx)));
      const tx1 = Math.max(0, Math.min(tilesX - 1, tx0 + 1));
      const wx = Math.max(0, Math.min(1, fx - tx0));

      const i = (y * w + x) * 4;
      const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) | 0;
      const v00 = cdfs[ty0 * tilesX + tx0][lum];
      const v01 = cdfs[ty0 * tilesX + tx1][lum];
      const v10 = cdfs[ty1 * tilesX + tx0][lum];
      const v11 = cdfs[ty1 * tilesX + tx1][lum];
      const top = v00 * (1 - wx) + v01 * wx;
      const bot = v10 * (1 - wx) + v11 * wx;
      const eqLum = top * (1 - wy) + bot * wy;
      const targetLum = lum * (1 - blend) + eqLum * blend;
      const ratio = lum > 0 ? targetLum / lum : 1;

      d[i] = clamp(d[i] * ratio);
      d[i + 1] = clamp(d[i + 1] * ratio);
      d[i + 2] = clamp(d[i + 2] * ratio);
    }
  }
  ctx.putImageData(imageData, 0, 0);
}

function applyUnsharpMask(ctx: CanvasRenderingContext2D, w: number, h: number, strengthPct = 70) {
  if (strengthPct <= 0) return;
  const amount = (strengthPct / 100) * 1.1;
  const imageData = ctx.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(imageData.data);
  const d = imageData.data;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const di = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const blur =
          (src[((y - 1) * w + (x - 1)) * 4 + c] +
            src[((y - 1) * w + x) * 4 + c] * 2 +
            src[((y - 1) * w + (x + 1)) * 4 + c] +
            src[(y * w + (x - 1)) * 4 + c] * 2 +
            src[di + c] * 4 +
            src[(y * w + (x + 1)) * 4 + c] * 2 +
            src[((y + 1) * w + (x - 1)) * 4 + c] +
            src[((y + 1) * w + x) * 4 + c] * 2 +
            src[((y + 1) * w + (x + 1)) * 4 + c]) /
          16;
        d[di + c] = clamp(src[di + c] + (src[di + c] - blur) * amount);
      }
    }
  }
  ctx.putImageData(imageData, 0, 0);
}

function applyEdgeEnhancement(ctx: CanvasRenderingContext2D, w: number, h: number, strengthPct = 65) {
  if (strengthPct <= 0) return;
  const blend = Math.min(1.2, (strengthPct / 100) * 1.15);
  const imageData = ctx.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(imageData.data);
  const d = imageData.data;
  const sx = [-1, 0, 1, -2, 0, 2, -1, 0, 1];
  const sy = [-1, -2, -1, 0, 0, 0, 1, 2, 1];
  const edges = new Float32Array(w * h);
  let maxEdge = 1;

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      let gx = 0;
      let gy = 0;
      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          const idx = ((y + ky) * w + (x + kx)) * 4;
          const lum = 0.299 * src[idx] + 0.587 * src[idx + 1] + 0.114 * src[idx + 2];
          const ki = (ky + 1) * 3 + (kx + 1);
          gx += lum * sx[ki];
          gy += lum * sy[ki];
        }
      }
      const mag = Math.sqrt(gx * gx + gy * gy);
      edges[y * w + x] = mag;
      if (mag > maxEdge) maxEdge = mag;
    }
  }

  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    const e = edges[p] / maxEdge;
    if (e > 0.08) {
      const lift = e * 125 * blend;
      d[i] = clamp(d[i] + lift);
      d[i + 1] = clamp(d[i + 1] + lift * 0.85);
      d[i + 2] = clamp(d[i + 2] + lift * 0.45);
    }
  }
  ctx.putImageData(imageData, 0, 0);
}

/**
 * Local adaptive thresholding using a fast 2D Integral Image (mean neighborhood).
 * Blends smoothly from 0% (disabled) to 100% (pure crisp stone-ink separation) without
 * fabricating synthetic characters.
 */
export function applyAdaptiveThreshold(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  strengthPct = 0,
) {
  if (strengthPct <= 0 || w < 4 || h < 4) return;
  const blend = Math.min(1, Math.max(0, strengthPct / 100));
  const imageData = ctx.getImageData(0, 0, w, h);
  const d = imageData.data;

  const gray = new Float32Array(w * h);
  for (let p = 0, i = 0; p < w * h; p++, i += 4) {
    gray[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  }

  // Build 2D summed-area table (stride w + 1)
  const stride = w + 1;
  const sat = new Float64Array((w + 1) * (h + 1));
  for (let y = 1; y <= h; y++) {
    let rowSum = 0;
    const rowOff = (y - 1) * w;
    const satRow = y * stride;
    const prevSatRow = (y - 1) * stride;
    for (let x = 1; x <= w; x++) {
      rowSum += gray[rowOff + (x - 1)];
      sat[satRow + x] = sat[prevSatRow + x] + rowSum;
    }
  }

  const radius = Math.max(6, Math.min(28, Math.round(Math.min(w, h) * 0.03)));
  const sensitivityBias = 6 + (1 - blend) * 8; // local luminance bias to ignore broad gentle shadows

  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h - 1, y + radius);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w - 1, x + radius);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum =
        sat[(y1 + 1) * stride + (x1 + 1)] -
        sat[y0 * stride + (x1 + 1)] -
        sat[(y1 + 1) * stride + x0] +
        sat[y0 * stride + x0];
      const localMean = sum / area;
      const idx = y * w + x;
      const lum = gray[idx];
      const binary = lum < localMean - sensitivityBias ? 18 : 242;
      const pi = idx * 4;
      d[pi] = clamp(d[pi] * (1 - blend) + binary * blend);
      d[pi + 1] = clamp(d[pi + 1] * (1 - blend) + binary * blend);
      d[pi + 2] = clamp(d[pi + 2] * (1 - blend) + binary * blend);
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

/**
 * Render an enhanced version of originalDataUrl onto an isolated canvas according to settings.
 * Never mutates the source image.
 */
export async function processImageWithSettings(
  originalDataUrl: string,
  settings: EnhancementSettings,
  maxEdgePx = 1280,
): Promise<{ processedDataUrl: string; width: number; height: number }> {
  const img = await loadImage(originalDataUrl);

  const crop = settings.crop ?? null;
  const sx = crop ? Math.max(0, Math.round(crop.x * img.width)) : 0;
  const sy = crop ? Math.max(0, Math.round(crop.y * img.height)) : 0;
  const sw = crop ? Math.max(16, Math.round(crop.w * img.width)) : img.width;
  const sh = crop ? Math.max(16, Math.round(crop.h * img.height)) : img.height;

  const rot = ((settings.rotation % 360) + 360) % 360;
  const fineTilt = Math.max(-22, Math.min(22, Number(settings.deskewDeg ?? 0)));
  const swapped = rot === 90 || rot === 270;
  let targetW = swapped ? sh : sw;
  let targetH = swapped ? sw : sh;

  if (Math.max(targetW, targetH) > maxEdgePx) {
    const r = maxEdgePx / Math.max(targetW, targetH);
    targetW = Math.max(16, Math.round(targetW * r));
    targetH = Math.max(16, Math.round(targetH * r));
  }

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D context unavailable.");

  ctx.save();
  ctx.fillStyle = "#1a1714";
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.translate(targetW / 2, targetH / 2);
  ctx.rotate((rot * Math.PI) / 180);
  const drawW = swapped ? targetH : targetW;
  const drawH = swapped ? targetW : targetH;
  ctx.drawImage(img, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  applyBrightnessContrastGammaGrayscale(ctx, targetW, targetH, settings);

  // Use OpenCV WASM pipeline when available, falling back seamlessly to Canvas 2D filters
  const useOpenCv =
    Math.abs(fineTilt) >= 0.6 ||
    settings.clahe > 0 ||
    settings.denoise > 0 ||
    settings.sharpen > 0 ||
    (settings.threshold ?? 0) > 0;

  if (useOpenCv) {
    const imgData = ctx.getImageData(0, 0, targetW, targetH);
    let buf: Uint8ClampedArray = new Uint8ClampedArray(imgData.data);
    let processedWithCv = false;

    if (Math.abs(fineTilt) >= 0.6) {
      const rotated = await applyOpenCvDeskewRgba(buf, targetW, targetH, fineTilt);
      if (rotated !== buf) {
        buf = rotated;
        processedWithCv = true;
      }
    }
    if (settings.denoise > 0) {
      const denoised = await applyOpenCvBilateralDenoiseRgba(buf, targetW, targetH, settings.denoise);
      if (denoised !== buf) {
        buf = denoised;
        processedWithCv = true;
      } else {
        applyBilateralDenoise(ctx, targetW, targetH, settings.denoise);
      }
    }
    if (settings.clahe > 0) {
      const claheRes = await applyOpenCvClaheRgba(buf, targetW, targetH, settings.clahe);
      if (claheRes !== buf) {
        buf = claheRes;
        processedWithCv = true;
      } else {
        applyCLAHE(ctx, targetW, targetH, settings.clahe);
      }
    }
    if (settings.sharpen > 0) {
      const sharpRes = await applyOpenCvSharpenRgba(buf, targetW, targetH, settings.sharpen);
      if (sharpRes !== buf) {
        buf = sharpRes;
        processedWithCv = true;
      } else {
        applyUnsharpMask(ctx, targetW, targetH, settings.sharpen);
      }
    }
    if (processedWithCv) {
      const nextImg = ctx.createImageData(targetW, targetH);
      nextImg.data.set(buf);
      ctx.putImageData(nextImg, 0, 0);
    }
    if (!processedWithCv && Math.abs(fineTilt) >= 0.6) {
      // Canvas fallback tilt rotation
      const tmp = document.createElement("canvas");
      tmp.width = targetW;
      tmp.height = targetH;
      const tctx = tmp.getContext("2d");
      if (tctx) {
        tctx.drawImage(canvas, 0, 0);
        ctx.save();
        ctx.translate(targetW / 2, targetH / 2);
        ctx.rotate((-fineTilt * Math.PI) / 180);
        ctx.drawImage(tmp, -targetW / 2, -targetH / 2);
        ctx.restore();
      }
    }
  }

  applyEdgeEnhancement(ctx, targetW, targetH, settings.edgeEnhance);

  if ((settings.threshold ?? 0) > 0) {
    const cur = ctx.getImageData(0, 0, targetW, targetH);
    const cvThresh = await applyOpenCvAdaptiveThresholdRgba(
      new Uint8ClampedArray(cur.data),
      targetW,
      targetH,
      settings.threshold ?? 0,
    );
    if (cvThresh.length === cur.data.length && cvThresh !== cur.data) {
      cur.data.set(cvThresh);
      ctx.putImageData(cur, 0, 0);
    } else {
      applyAdaptiveThreshold(ctx, targetW, targetH, settings.threshold ?? 0);
    }
  }

  return {
    processedDataUrl: canvas.toDataURL("image/jpeg", 0.92),
    width: targetW,
    height: targetH,
  };
}

export interface RecoveryImageVariant {
  presetId: string;
  label: string;
  imageBase64: string;
  mimeType: string;
}

/**
 * Generates up to 3 complementary OpenCV-processed recovery variants strictly from the
 * untouched original image so the server pipeline can recover faint, tilted, dim, or
 * weathered epigraphy automatically without mutating the original archival asset.
 */
export async function generateRecoveryVariants(
  originalDataUrl: string,
  quality?: ImageQualityMetrics | null,
  cvDiagnostics?: OpenCvDiagnostics | null,
  activeCrop?: EnhancementSettings["crop"],
  maxEdgePx = 1400,
): Promise<RecoveryImageVariant[]> {
  const autoTilt =
    Math.abs(cvDiagnostics?.estimatedTiltDeg ?? 0) >= 2
      ? -(cvDiagnostics?.estimatedTiltDeg ?? 0)
      : Math.abs(quality?.estimatedTiltDeg ?? 0) >= 2
      ? -(quality?.estimatedTiltDeg ?? 0)
      : 0;

  const isLowLight = (quality?.brightnessMean ?? 128) < 68 || (quality?.underexposedPct ?? 0) > 18;
  const roiCrop = activeCrop ?? cvDiagnostics?.detectedRoiBox ?? quality?.writingZoneBox ?? null;

  const jobs: Array<{ presetId: string; label: string; settings: EnhancementSettings }> = [
    {
      presetId: isLowLight ? "opencv_low_light_clahe" : "opencv_clahe_deskew",
      label: isLowLight ? "OpenCV Low-Light + CLAHE" : "OpenCV CLAHE + Deskew",
      settings: {
        ...(isLowLight ? LOW_LIGHT_PRESET_SETTINGS : AI_PRESET_SETTINGS),
        deskewDeg: autoTilt,
        crop: activeCrop ?? null,
      },
    },
    {
      presetId: "opencv_weathered_relief",
      label: "OpenCV Weathered Groove Relief",
      settings: {
        ...WEATHERED_PRESET_SETTINGS,
        deskewDeg: autoTilt,
        crop: activeCrop ?? null,
      },
    },
  ];

  // If OpenCV / Quality identified a localized writing ROI narrower than 82% of the frame,
  // include an ROI-cropped high-relief variant for the recovery loop.
  if (roiCrop && (roiCrop.w < 0.85 || roiCrop.h < 0.85)) {
    jobs.push({
      presetId: "opencv_roi_adaptive",
      label: "OpenCV ROI Crop + Adaptive Groove",
      settings: {
        ...ADAPTIVE_INK_PRESET_SETTINGS,
        threshold: 55,
        deskewDeg: autoTilt,
        crop: roiCrop,
      },
    });
  } else {
    jobs.push({
      presetId: "opencv_adaptive_ink",
      label: "OpenCV Adaptive Groove Threshold",
      settings: {
        ...ADAPTIVE_INK_PRESET_SETTINGS,
        threshold: 65,
        deskewDeg: autoTilt,
        crop: activeCrop ?? null,
      },
    });
  }

  const results = await Promise.all(
    jobs.map(async (job) => {
      try {
        const rendered = await processImageWithSettings(originalDataUrl, job.settings, maxEdgePx);
        const b64 = rendered.processedDataUrl.includes(",")
          ? rendered.processedDataUrl.split(",")[1]
          : rendered.processedDataUrl;
        return {
          presetId: job.presetId,
          label: job.label,
          imageBase64: b64,
          mimeType: "image/jpeg",
        };
      } catch {
        return null;
      }
    }),
  );

  return results.filter((v): v is RecoveryImageVariant => Boolean(v && v.imageBase64.length > 32));
}

export interface ComparisonVariants {
  original: string;
  enhanced: string;
  grayscale: string;
  highContrast: string;
  edgeDetection: string;
}

/**
 * Generates genuinely processed comparison images from the untouched original image
 * so every comparison card reflects authentic pixel processing.
 */
export async function generateComparisonVariants(
  originalDataUrl: string,
  activeSettings: EnhancementSettings,
  maxEdgePx = 760,
): Promise<ComparisonVariants> {
  const baseOrientation: Pick<EnhancementSettings, "rotation" | "crop"> = {
    rotation: activeSettings.rotation,
    crop: activeSettings.crop ?? null,
  };

  const [enhancedRes, grayscaleRes, contrastRes, edgeRes] = await Promise.all([
    processImageWithSettings(originalDataUrl, activeSettings, maxEdgePx),
    processImageWithSettings(
      originalDataUrl,
      {
        ...DEFAULT_ENHANCEMENT_SETTINGS,
        ...baseOrientation,
        grayscale: true,
        clahe: 25,
      },
      maxEdgePx,
    ),
    processImageWithSettings(
      originalDataUrl,
      {
        ...DEFAULT_ENHANCEMENT_SETTINGS,
        ...baseOrientation,
        contrast: 52,
        clahe: 80,
        sharpen: 40,
      },
      maxEdgePx,
    ),
    processImageWithSettings(
      originalDataUrl,
      {
        ...DEFAULT_ENHANCEMENT_SETTINGS,
        ...baseOrientation,
        grayscale: true,
        denoise: 25,
        edgeEnhance: 95,
        contrast: 35,
      },
      maxEdgePx,
    ),
  ]);

  return {
    original: originalDataUrl,
    enhanced: enhancedRes.processedDataUrl,
    grayscale: grayscaleRes.processedDataUrl,
    highContrast: contrastRes.processedDataUrl,
    edgeDetection: edgeRes.processedDataUrl,
  };
}

export const enhancementSteps: EnhancementStep[] = [
  {
    name: "levels",
    label: "تحسين المستويات والسطوع",
    apply: (ctx, w, h) =>
      applyBrightnessContrastGammaGrayscale(ctx, w, h, {
        ...DEFAULT_ENHANCEMENT_SETTINGS,
        brightness: 6,
        contrast: 18,
        gamma: 1.08,
      }),
  },
  {
    name: "denoise",
    label: "تنقية ثنائية حافظة للحواف",
    apply: (ctx, w, h) => applyBilateralDenoise(ctx, w, h, 45),
  },
  {
    name: "clahe",
    label: "تباين تكيّفي CLAHE",
    apply: (ctx, w, h) => applyCLAHE(ctx, w, h, 70),
  },
  {
    name: "sharpen",
    label: "إبراز النقوش (Unsharp Mask)",
    apply: (ctx, w, h) => applyUnsharpMask(ctx, w, h, 60),
  },
  {
    name: "glow",
    label: "تعزيز حواف الحروف المحفورة",
    apply: (ctx, w, h) => applyEdgeEnhancement(ctx, w, h, 50),
  },
];

export interface EnhanceResult {
  originalDataUrl: string;
  enhancedDataUrl: string;
}

export async function enhanceImage(
  dataUrl: string,
  onProgress?: (step: number, label: string) => void,
): Promise<EnhanceResult> {
  const img = await loadImage(dataUrl);
  const MAX_INPUT = 1280;
  let iw = img.width;
  let ih = img.height;
  if (Math.max(iw, ih) > MAX_INPUT) {
    const r = MAX_INPUT / Math.max(iw, ih);
    iw = Math.round(iw * r);
    ih = Math.round(ih * r);
  }

  const canvas = document.createElement("canvas");
  canvas.width = iw;
  canvas.height = ih;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas context unavailable");
  ctx.drawImage(img, 0, 0, iw, ih);

  for (let i = 0; i < enhancementSteps.length; i++) {
    onProgress?.(i, enhancementSteps[i].label);
    await new Promise((r) => setTimeout(r, 60));
    enhancementSteps[i].apply(ctx, canvas.width, canvas.height);
  }

  onProgress?.(enhancementSteps.length, "اكتمل التحسين");

  return {
    originalDataUrl: dataUrl,
    enhancedDataUrl: canvas.toDataURL("image/jpeg", 0.92),
  };
}