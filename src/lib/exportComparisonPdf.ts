import jsPDF from "jspdf";
import {
  buildHistoricalComparisonMatrix,
  compareAbbreviationsAcrossSpecimens,
  computeSeparatedSimilarityMetrics,
  computeTextualComparisonMatrix,
  getSpecimenEffectiveText,
} from "./comparativeEngine";
import type {
  ComparisonLetterAnnotation,
  ComparisonSpecimenItem,
  ComparisonVisualSettings,
  EdcsReferenceRecord,
} from "./firestoreStore";

export interface ComparisonPdfOptions {
  title: string;
  description?: string | null;
  language: "ar" | "fr" | "en";
  researcherName?: string | null;
  createdAt?: string | null;
  specimens: ComparisonSpecimenItem[];
  visualSettings?: ComparisonVisualSettings | null;
  letterAnnotations?: ComparisonLetterAnnotation[];
  confirmedNotes?: string | null;
  hypotheses?: string | null;
  edcsLinks?: EdcsReferenceRecord[];
}

export interface ComparisonPdfSection {
  number: number;
  title: string;
  body: string;
  rtl: boolean;
}

function hasArabicChars(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

function renderTextBlockImage(
  text: string,
  options: { widthMm: number; rtl: boolean; color?: string; fontSizePx?: number },
): { dataUrl: string; heightMm: number } {
  const scale = 2;
  const pxPerMm = 3.78 * scale;
  const canvasW = Math.round(options.widthMm * pxPerMm);
  const fontSize = (options.fontSizePx ?? 13.5) * scale;
  const lineH = Math.round(fontSize * 1.55);
  const padding = 11 * scale;

  const probe = document.createElement("canvas");
  probe.width = canvasW;
  probe.height = 100;
  const pCtx = probe.getContext("2d");
  if (!pCtx) return { dataUrl: "", heightMm: 10 };
  pCtx.font = `${fontSize}px "Cairo", "IBM Plex Sans Arabic", "Inter", sans-serif`;

  const maxLineW = canvasW - padding * 2;
  const paragraphs = text.split(/\r?\n/);
  const wrappedLines: string[] = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      wrappedLines.push("");
      continue;
    }
    const words = para.split(" ");
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (pCtx.measureText(candidate).width <= maxLineW) {
        current = candidate;
      } else {
        if (current) wrappedLines.push(current);
        current = word;
      }
    }
    if (current) wrappedLines.push(current);
  }

  const canvasH = Math.max(lineH + padding * 2, wrappedLines.length * lineH + padding * 2);
  const canvas = document.createElement("canvas");
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#1B130E";
  ctx.fillRect(0, 0, canvasW, canvasH);
  ctx.strokeStyle = "rgba(198, 154, 72, 0.35)";
  ctx.lineWidth = scale;
  ctx.strokeRect(scale / 2, scale / 2, canvasW - scale, canvasH - scale);

  ctx.font = `${fontSize}px "Cairo", "IBM Plex Sans Arabic", "Inter", sans-serif`;
  ctx.fillStyle = options.color ?? "#F1E8D5";
  ctx.direction = options.rtl ? "rtl" : "ltr";
  ctx.textAlign = options.rtl ? "right" : "left";
  ctx.textBaseline = "top";

  const xPos = options.rtl ? canvasW - padding : padding;
  wrappedLines.forEach((line, idx) => {
    ctx.fillText(line, xPos, padding + idx * lineH);
  });

  return {
    dataUrl: canvas.toDataURL("image/png"),
    heightMm: canvasH / pxPerMm,
  };
}

export function buildComparisonPdfSections(opts: ComparisonPdfOptions): ComparisonPdfSection[] {
  const isAr = opts.language === "ar";
  const isFr = opts.language === "fr";
  const sections: ComparisonPdfSection[] = [];

  // 1. Specimen Cards (Strictly real documented data)
  const cardsBody = opts.specimens
    .map((s, idx) => {
      const verTag =
        s.verificationStatus === "verified"
          ? isAr ? "موثق" : isFr ? "Vérifié" : "Verified"
          : s.verificationStatus === "user_provided"
            ? isAr ? "بيانات مدخلة من الباحث (غير موثقة)" : isFr ? "Saisi par chercheur (non vérifié)" : "User-provided (Unverified)"
            : isAr ? "غير موثق بعد" : isFr ? "Non vérifié" : "Unverified";

      const lines = [
        `${idx + 1}. ${s.title} [${verTag}]`,
        s.edcsId ? `EDCS ID: ${s.edcsId}` : null,
        s.scanId ? `Scan ID: ${s.scanId}` : null,
        s.site ? `${isAr ? "الموقع" : isFr ? "Site" : "Site"}: ${s.site}` : null,
        s.province || s.region ? `${isAr ? "المنطقة" : isFr ? "Région" : "Region"}: ${s.province || s.region}` : null,
        s.period ? `${isAr ? "الفترة" : isFr ? "Période" : "Period"}: ${s.period}` : null,
        s.scriptType || s.languageDetected
          ? `${isAr ? "الكتابة/اللغة" : isFr ? "Écriture/Langue" : "Script/Lang"}: ${[s.languageDetected, s.scriptType].filter(Boolean).join(" · ")}`
          : null,
        s.dateAdded ? `${isAr ? "تاريخ الإضافة" : isFr ? "Date" : "Date Added"}: ${s.dateAdded.slice(0, 10)}` : null,
        `${isAr ? "المصدر" : isFr ? "Source" : "Source"}: ${s.sourceType.toUpperCase()}`,
      ].filter(Boolean);
      return lines.join("\n   ");
    })
    .join("\n\n");

  sections.push({
    number: 1,
    title: isAr ? "1. بطاقات النقوش المقارنة" : isFr ? "1. Fiches des inscriptions comparées" : "1. COMPARED INSCRIPTION CARDS",
    body: cardsBody,
    rtl: isAr,
  });

  // 2. Visual Comparison Parameters & Caveat
  if (opts.visualSettings) {
    const modeLabel = opts.visualSettings.viewMode;
    const panelLines = opts.specimens.map((s) => {
      const p = opts.visualSettings?.panels?.[s.slotId];
      if (!p) return `• ${s.title}: Default view`;
      return `• ${s.title}: Zoom ${Math.round(p.zoom * 100)}% | Rot ${p.rotation}° | Bright ${p.brightness}% | Contrast ${p.contrast}% | Copy: ${p.useEnhanced ? "Enhanced" : "Original"}`;
    });
    const visualDisclaimer = isAr
      ? "تنبيه منهجي: التراكب البصري (Overlay) وضبط السطوع والتكبير أدوات فحص بصري فقط ولا يُعدّ التطابق البصري إثباتاً لتطابق النقوش."
      : isFr
        ? "Avertissement : La superposition visuelle est un outil d'inspection uniquement et ne prouve jamais l'identité des gravures."
        : "Methodological Note: Visual overlay & zoom controls are inspection aids only and never serve as proof of identity.";

    sections.push({
      number: 2,
      title: isAr ? "2. إعدادات المقارنة البصرية" : isFr ? "2. Paramètres visuels utilisés" : "2. VISUAL COMPARISON SETTINGS",
      body: `${isAr ? "وضع العرض" : isFr ? "Mode" : "View Mode"}: ${modeLabel} (Sync Zoom/Pan: ${opts.visualSettings.syncZoomPan ? "ON" : "OFF"})\n${panelLines.join("\n")}\n\n${visualDisclaimer}`,
      rtl: isAr,
    });
  }

  // 3. Textual & Diff Comparison
  const textMatrix = computeTextualComparisonMatrix(opts.specimens, "effective");
  const textLines: string[] = [];
  for (const s of opts.specimens) {
    const eff = getSpecimenEffectiveText(s, "effective");
    const ocr = (s.ocrOriginalText || "").trim();
    textLines.push(`[${s.title}]`);
    if (eff) textLines.push(`  Text: ${eff.replace(/\r?\n/g, " / ")}`);
    if (ocr && ocr !== eff) textLines.push(`  OCR Original: ${ocr.replace(/\r?\n/g, " / ")}`);
    if (s.edcsPublishedText && s.edcsPublishedText.trim() !== eff) {
      textLines.push(`  EDCS Published: ${s.edcsPublishedText.trim().replace(/\r?\n/g, " / ")}`);
    }
  }
  if (textMatrix.sharedWords.length > 0) {
    textLines.push(
      `\n${isAr ? "الكلمات المشتركة" : isFr ? "Mots partagés" : "Shared Words"}: ${textMatrix.sharedWords.join(", ")}`,
    );
  }
  for (const s of opts.specimens) {
    const uniq = textMatrix.uniqueWordsBySpecimen[s.slotId] ?? [];
    if (uniq.length > 0) {
      textLines.push(
        `${isAr ? "كلمات خاصة بـ" : isFr ? "Mots distinctifs de" : "Distinctive in"} ${s.title}: ${uniq.join(", ")}`,
      );
    }
  }
  textLines.push(
    isAr
      ? "\nتحذير علمي: التشابه النصي أو اللفظي لا يثبت وحدة الكاتب أو الشخصية أو الفترة الزمنية."
      : isFr
        ? "\nAvertissement : La similarité textuelle seule ne prouve ni même graveur, ni même personne, ni même datation."
        : "\nCaution: Textual similarity alone does not prove same scribe, same person, or same date.",
  );

  sections.push({
    number: 3,
    title: isAr ? "3. المقارنة النصية والفروق الإبيغرافية" : isFr ? "3. Comparaison textuelle & divergences" : "3. TEXTUAL & DIFFERENTIAL COMPARISON",
    body: textLines.join("\n"),
    rtl: isAr,
  });

  // 4. Letter-by-Letter Annotations
  if (opts.letterAnnotations && opts.letterAnnotations.length > 0) {
    const letterLines = opts.letterAnnotations.map((a) => {
      const sp = opts.specimens.find((x) => x.slotId === a.slotId);
      const ratio = a.box.h > 0 ? (a.box.w / a.box.h).toFixed(2) : "—";
      return `• [${sp?.title || a.slotId}] Glyph "${a.letter}" — Box(${Math.round(a.box.x * 100)}%,${Math.round(a.box.y * 100)}%), W/H=${ratio}${a.carvingStyle ? ` | Carving: ${a.carvingStyle}` : ""}${a.directionality ? ` | Dir: ${a.directionality}` : ""}${a.damageNote ? ` | Damage: ${a.damageNote}` : ""}`;
    });
    sections.push({
      number: 4,
      title: isAr ? "4. ملاحظات مقارنة الحروف والنقش" : isFr ? "4. Analyse paléographique lettre par lettre" : "4. LETTER-BY-LETTER PALEOGRAPHIC NOTES",
      body: letterLines.join("\n"),
      rtl: isAr,
    });
  }

  // 5. Separated Similarity Metrics (NEVER combined score)
  const metrics = computeSeparatedSimilarityMetrics(opts.specimens, opts.letterAnnotations ?? []);
  const metricLines = metrics.map((m) => {
    const label = isAr ? m.labelAr : isFr ? m.labelFr : m.labelEn;
    const scoreStr =
      m.score !== null
        ? `${m.score}%`
        : isAr
          ? `غير محسوب (${m.insufficientReasonAr})`
          : isFr
            ? `Données insuffisantes (${m.insufficientReasonFr})`
            : `Insufficient Data (${m.insufficientReasonEn})`;
    const formula = isAr ? m.formulaAr : isFr ? m.formulaFr : m.formulaEn;
    const limits = isAr ? m.limitationsAr : isFr ? m.limitationsFr : m.limitationsEn;
    return `• ${label}: ${scoreStr}\n  ${isAr ? "المعادلة" : isFr ? "Formule" : "Formula"}: ${formula}\n  ${isAr ? "القيود" : isFr ? "Limites" : "Limitations"}: ${limits}`;
  });
  sections.push({
    number: 5,
    title: isAr ? "5. مؤشرات التشابه المنفصلة (دون دمج مضلل)" : isFr ? "5. Métriques de similarité séparées" : "5. SEPARATED SIMILARITY METRICS",
    body: metricLines.join("\n\n"),
    rtl: isAr,
  });

  // 6. Abbreviations & Vocabulary Comparison
  const abbrs = compareAbbreviationsAcrossSpecimens(opts.specimens);
  if (abbrs.length > 0) {
    const abbrBody = abbrs
      .map(
        (r) =>
          `• ${r.term} [${r.category}${r.ambiguous ? " — POLYSEMOUS" : ""}] → ${r.expansions.join(" / ")}\n  ${isAr ? "النقوش" : isFr ? "Inscriptions" : "Specimens"}: ${r.matchedSpecimenTitles.join(", ")} | ${isAr ? "المرجع" : "Source"}: ${r.source}`,
      )
      .join("\n\n");
    sections.push({
      number: 6,
      title: isAr ? "6. مقارنة الاختصارات والمفردات" : isFr ? "6. Abréviations & vocabulaire" : "6. ABBREVIATIONS & VOCABULARY COMPARISON",
      body: abbrBody,
      rtl: isAr,
    });
  }

  // 7. Historical & Archaeological Comparison Matrix
  const matrix = buildHistoricalComparisonMatrix(opts.specimens);
  const nonEmptyRows = matrix.filter((row) => row.cells.some((c) => c.entries.length > 0));
  if (nonEmptyRows.length > 0) {
    const histBody = nonEmptyRows
      .map((row) => {
        const domainTitle = isAr ? row.labelAr : isFr ? row.labelFr : row.labelEn;
        const cellLines = row.cells
          .map((c) => {
            if (c.entries.length === 0) return `  - ${c.specimenTitle}: —`;
            const vals = c.entries
              .map((e) => `${e.value} [${e.epistemicTier} · ${e.verificationStatus} · ${e.source}]`)
              .join("; ");
            return `  - ${c.specimenTitle}: ${vals}`;
          })
          .join("\n");
        return `${domainTitle}:\n${cellLines}`;
      })
      .join("\n\n");
    sections.push({
      number: 7,
      title: isAr ? "7. المصفوفة التاريخية والأثرية" : isFr ? "7. Matrice historique et archéologique" : "7. HISTORICAL & ARCHAEOLOGICAL MATRIX",
      body: histBody,
      rtl: isAr,
    });
  }

  // 8. Confirmed Researcher Notes vs Hypotheses (Strictly Separated)
  const noteBlocks: string[] = [];
  if (opts.confirmedNotes?.trim()) {
    noteBlocks.push(
      `${isAr ? "أولاً: الملاحظات المؤكدة والوصف المباشر" : isFr ? "Observations vérifiées" : "Confirmed Observations"}:\n${opts.confirmedNotes.trim()}`,
    );
  }
  if (opts.hypotheses?.trim()) {
    noteBlocks.push(
      `${isAr ? "ثانياً: فرضيات الباحث العلمية (غير مؤكدة — للتحقق)" : isFr ? "Hypothèses du chercheur (non confirmées)" : "Researcher Hypotheses (Unverified — For Verification)"}:\n${opts.hypotheses.trim()}`,
    );
  }
  if (noteBlocks.length > 0) {
    const body = noteBlocks.join("\n\n");
    sections.push({
      number: 8,
      title: isAr ? "8. ملاحظات الباحث وفرضياته (مفصولة علمياً)" : isFr ? "8. Notes & hypothèses séparées" : "8. RESEARCHER NOTES & SEPARATED HYPOTHESES",
      body,
      rtl: isAr,
    });
  }

  // 9. EDCS & Scholarly Links
  const edcsLines: string[] = [];
  for (const s of opts.specimens) {
    if (s.edcsId) {
      edcsLines.push(`• ${s.edcsId} (${s.title}): https://edcs.hist.uzh.ch/monument/${s.edcsId.replace(/^EDCS-/i, "")}`);
    }
  }
  for (const link of opts.edcsLinks ?? []) {
    edcsLines.push(`• ${link.edcsId} [${link.verificationStatus}] — ${link.publications.join("; ") || link.title} (${link.url})`);
  }
  if (edcsLines.length > 0) {
    sections.push({
      number: 9,
      title: isAr ? "9. المراجع العلمية وروابط EDCS" : isFr ? "9. Bibliographie & liens EDCS" : "9. EDCS & BIBLIOGRAPHIC REFERENCES",
      body: Array.from(new Set(edcsLines)).join("\n"),
      rtl: isAr,
    });
  }

  return sections;
}

export async function exportComparisonPdf(opts: ComparisonPdfOptions): Promise<void> {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;
  let y = margin;

  const gold: [number, number, number] = [213, 166, 68];
  const obsidian: [number, number, number] = [11, 9, 8];
  const ivory: [number, number, number] = [255, 248, 233];
  const muted: [number, number, number] = [181, 165, 142];

  const paintBg = () => {
    doc.setFillColor(...obsidian);
    doc.rect(0, 0, pageW, pageH, "F");
  };

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 18) {
      doc.addPage();
      paintBg();
      y = margin;
    }
  };

  paintBg();

  const reportDate = (opts.createdAt || new Date().toISOString()).slice(0, 10);
  const researcher = opts.researcherName?.trim() || "Epigraphi DZ Researcher";

  doc.setTextColor(...gold);
  doc.setFontSize(15);
  doc.setFont("helvetica", "bold");
  doc.text("EPIGRAPHI DZ — COMPARATIVE EPIGRAPHY REPORT", margin, y + 6);
  doc.setFontSize(8);
  doc.setTextColor(...muted);
  doc.setFont("helvetica", "normal");
  doc.text(`Date: ${reportDate}  •  Researcher: ${researcher}  •  Specimens: ${opts.specimens.length}`, margin, y + 12);
  y += 16;

  doc.setDrawColor(...gold);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 6;

  // Report title + description
  const headerText = opts.description?.trim() ? `${opts.title}\n${opts.description.trim()}` : opts.title;
  if (hasArabicChars(headerText) || opts.language === "ar") {
    const rendered = renderTextBlockImage(headerText, { widthMm: contentW, rtl: opts.language === "ar" || hasArabicChars(headerText), color: "#FFD36B", fontSizePx: 15 });
    if (rendered.dataUrl) {
      ensureSpace(rendered.heightMm + 4);
      doc.addImage(rendered.dataUrl, "PNG", margin, y, contentW, rendered.heightMm);
      y += rendered.heightMm + 5;
    }
  } else {
    doc.setFontSize(12);
    doc.setTextColor(...ivory);
    doc.setFont("helvetica", "bold");
    doc.text(opts.title, margin, y + 4);
    y += 7;
    if (opts.description?.trim()) {
      doc.setFontSize(9);
      doc.setTextColor(...muted);
      doc.setFont("helvetica", "normal");
      const descLines = doc.splitTextToSize(opts.description.trim(), contentW);
      doc.text(descLines, margin, y + 3);
      y += descLines.length * 4.5 + 4;
    }
  }

  // Specimen Images Grid
  const imgs: Array<{ label: string; url: string }> = [];
  for (const s of opts.specimens.slice(0, 4)) {
    const p = opts.visualSettings?.panels?.[s.slotId];
    const url = (p?.useEnhanced && s.enhancedImageUrl) ? s.enhancedImageUrl : (s.imageUrl || s.enhancedImageUrl);
    if (url) imgs.push({ label: s.title, url });
  }
  if (imgs.length > 0) {
    const loaded = await Promise.all(
      imgs.map(async (item) => {
        try {
          const res = await loadImage(item.url);
          return { ...item, ...res };
        } catch {
          return null;
        }
      }),
    );
    const valid = loaded.filter((x): x is NonNullable<typeof x> => x !== null);
    if (valid.length > 0) {
      const cols = Math.min(2, valid.length);
      const colW = (contentW - (cols - 1) * 4) / cols;
      for (let i = 0; i < valid.length; i += cols) {
        const row = valid.slice(i, i + cols);
        const maxH = Math.min(58, Math.max(...row.map((v) => Math.min(58, (colW * v.height) / v.width))));
        ensureSpace(maxH + 12);
        row.forEach((v, colIdx) => {
          const x = margin + colIdx * (colW + 4);
          const h = Math.min(maxH, (colW * v.height) / v.width);
          doc.setDrawColor(...gold);
          doc.setLineWidth(0.35);
          doc.roundedRect(x, y, colW, h, 2, 2, "S");
          doc.addImage(v.dataUrl, "JPEG", x, y, colW, h);
          doc.setFontSize(7);
          doc.setTextColor(...muted);
          doc.text(v.label.slice(0, 42), x, y + h + 4);
        });
        y += maxH + 10;
      }
    }
  }

  // Ordered sections
  const sections = buildComparisonPdfSections(opts);
  for (const sec of sections) {
    ensureSpace(20);
    if (hasArabicChars(sec.title) || opts.language === "ar") {
      const titleImg = renderTextBlockImage(sec.title, { widthMm: contentW, rtl: opts.language === "ar", color: "#FFD36B", fontSizePx: 14 });
      if (titleImg.dataUrl) {
        ensureSpace(titleImg.heightMm + 4);
        doc.addImage(titleImg.dataUrl, "PNG", margin, y, contentW, titleImg.heightMm);
        y += titleImg.heightMm + 2;
      }
    } else {
      doc.setFontSize(9.5);
      doc.setTextColor(...gold);
      doc.setFont("helvetica", "bold");
      doc.text(sec.title, margin, y);
      y += 4;
    }

    if (sec.rtl || hasArabicChars(sec.body)) {
      const rendered = renderTextBlockImage(sec.body, { widthMm: contentW, rtl: sec.rtl });
      if (rendered.dataUrl) {
        ensureSpace(rendered.heightMm + 6);
        doc.addImage(rendered.dataUrl, "PNG", margin, y, contentW, rendered.heightMm);
        y += rendered.heightMm + 5;
      }
    } else {
      const lines = doc.setFontSize(8.5).setFont("helvetica", "normal").splitTextToSize(sec.body, contentW - 8);
      const boxH = lines.length * 4.2 + 6;
      ensureSpace(boxH + 4);
      doc.setFillColor(27, 18, 13);
      doc.setDrawColor(100, 75, 42);
      doc.roundedRect(margin, y, contentW, boxH, 2, 2, "FD");
      doc.setTextColor(...ivory);
      doc.text(lines, margin + 4, y + 5);
      y += boxH + 5;
    }
  }

  doc.setDrawColor(...gold);
  doc.setLineWidth(0.3);
  doc.line(margin, pageH - 12, pageW - margin, pageH - 12);
  doc.setFontSize(7.5);
  doc.setTextColor(...muted);
  doc.text(`EPIGRAPHI DZ • Comparative Epigraphy Lab • ${reportDate}`, margin, pageH - 7);

  const safeFile = opts.title.replace(/[^a-zA-Z0-9_-]+/g, "-").slice(0, 32) || "comparison";
  doc.save(`epigraphi-compare-${safeFile}.pdf`);
}

function loadImage(url: string): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.min(img.width, 840);
      canvas.height = Math.round((canvas.width * img.height) / img.width);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve({ dataUrl: canvas.toDataURL("image/jpeg", 0.85), width: canvas.width, height: canvas.height });
    };
    img.onerror = reject;
    img.src = url;
  });
}
