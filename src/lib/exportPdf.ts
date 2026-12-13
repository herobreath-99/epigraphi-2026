import jsPDF from "jspdf";
import type { ScanAnalysis, ScanRecord } from "./firestoreStore";
import { computeRealConfidenceBreakdown } from "./epigraphicConfidence";

export interface ExportReportOptions {
  analysis: ScanAnalysis;
  scanRecord?: ScanRecord | null;
  originalImageUrl?: string | null;
  enhancedImageUrl?: string | null;
  manualTranscription?: string | null;
  notes?: string | null;
  tags?: string[];
  reportId?: string;
}

function hasArabicChars(text: string): boolean {
  return /[\u0600-\u06FF]/.test(text);
}

function requiresUnicodeCanvas(text: string): boolean {
  // jsPDF built-in helvetica only supports WinAnsi / Latin-1 (printable ASCII + A0..FF).
  // Arabic, Greek, Tifinagh, Punic, epigraphic diacritics (macrons/underdots), arrows, and bullets must go through Unicode Canvas rendering.
  return /[^\x20-\x7E\xA0-\xFF\r\n\t]/.test(text);
}

/**
 * Renders Arabic, Ancient Greek, Tifinagh, Punic, French & Latin epigraphic text via HTML5 Canvas,
 * splitting automatically into page-sized chunks so multi-page reports never clip or lose references.
 */
function renderTextBlockChunks(
  text: string,
  options: { widthMm: number; rtl: boolean; maxChunkHeightMm: number; color?: string; fontSizePx?: number },
): Array<{ dataUrl: string; heightMm: number }> {
  const scale = 2;
  const pxPerMm = 3.78 * scale;
  const canvasW = Math.round(options.widthMm * pxPerMm);
  const fontSize = (options.fontSizePx ?? 13) * scale;
  const lineH = Math.round(fontSize * 1.52);
  const padding = 10 * scale;
  const fontFamily = `${fontSize}px "Cairo", "IBM Plex Sans Arabic", "Noto Sans", "Noto Sans Arabic", "Noto Sans Greek", "DejaVu Sans", "Liberation Sans", "Inter", sans-serif`;

  const probe = document.createElement("canvas");
  probe.width = canvasW;
  probe.height = 100;
  const pCtx = probe.getContext("2d");
  if (!pCtx) {
    return [];
  }
  pCtx.font = fontFamily;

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
        // Handle extra-long unbroken tokens (e.g. URLs) by slicing if wider than maxLineW
        if (pCtx.measureText(word).width > maxLineW) {
          let remaining = word;
          while (remaining.length > 0) {
            let cut = remaining.length;
            while (cut > 1 && pCtx.measureText(remaining.slice(0, cut)).width > maxLineW) {
              cut--;
            }
            wrappedLines.push(remaining.slice(0, cut));
            remaining = remaining.slice(cut);
          }
          current = "";
        } else {
          current = word;
        }
      }
    }
    if (current) wrappedLines.push(current);
  }

  const maxLinesPerChunk = Math.max(
    4,
    Math.floor((options.maxChunkHeightMm * pxPerMm - padding * 2) / lineH),
  );
  const chunks: Array<{ dataUrl: string; heightMm: number }> = [];

  for (let start = 0; start < wrappedLines.length; start += maxLinesPerChunk) {
    const slice = wrappedLines.slice(start, start + maxLinesPerChunk);
    const canvasH = Math.max(lineH + padding * 2, slice.length * lineH + padding * 2);
    const canvas = document.createElement("canvas");
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;

    ctx.fillStyle = "#1B130E";
    ctx.fillRect(0, 0, canvasW, canvasH);
    ctx.strokeStyle = "rgba(198, 154, 72, 0.35)";
    ctx.lineWidth = scale;
    ctx.strokeRect(scale / 2, scale / 2, canvasW - scale, canvasH - scale);

    ctx.font = fontFamily;
    ctx.fillStyle = options.color ?? "#F1E8D5";
    ctx.direction = options.rtl ? "rtl" : "ltr";
    ctx.textAlign = options.rtl ? "right" : "left";
    ctx.textBaseline = "top";

    const xPos = options.rtl ? canvasW - padding : padding;
    slice.forEach((line, idx) => {
      ctx.fillText(line, xPos, padding + idx * lineH);
    });

    chunks.push({
      dataUrl: canvas.toDataURL("image/jpeg", 0.92),
      heightMm: canvasH / pxPerMm,
    });
  }

  return chunks;
}

/**
 * Generates an ordered, data-driven 14-section scientific epigraphic PDF report.
 * Sections without real data are cleanly omitted (no empty placeholders).
 */
export function buildReportSections(opts: ExportReportOptions): Array<{
  number: number;
  title: string;
  body: string;
  rtl?: boolean;
}> {
  const analysis = opts.analysis;
  const sections: Array<{ number: number; title: string; body: string; rtl?: boolean }> = [];

  // 4. Verbatim Extracted OCR Text
  const ocrRaw = (analysis.original_text ?? analysis.ocrOriginalText ?? analysis.diplomatic?.content ?? "").trim();
  if (ocrRaw) {
    sections.push({
      number: 4,
      title: "4. VERBATIM EXTRACTED OCR TEXT (LOCKED BASELINE)",
      body: ocrRaw,
    });
  }

  // 5. Scientific Reading (Manual Edition, Scientific Transcription, Line Breakdown, Leiden & Expanded)
  const readingParts: string[] = [];
  const manual = opts.manualTranscription?.trim();
  if (manual && manual !== ocrRaw) {
    readingParts.push(`Researcher Edition:\n${manual}`);
  }
  const sciTranscription = (analysis.scientific_transcription ?? analysis.scientificTranscription ?? "").trim();
  if (sciTranscription) {
    readingParts.push(`Scientific Transcription (Diplomatic / Leiden):\n${sciTranscription}`);
  }
  if (analysis.diplomatic?.content?.trim() && analysis.diplomatic.content.trim() !== sciTranscription) {
    readingParts.push(`Diplomatic Reading:\n${analysis.diplomatic.content.trim()}`);
  }
  if (analysis.ocrLines?.length) {
    readingParts.push(
      "Line-by-Line Epigraphic Breakdown:\n" +
        analysis.ocrLines
          .map(
            (ln) =>
              `L${ln.lineNumber}: ${ln.text} [${ln.status ?? "confirmed"}, ${ln.confidence}%]${ln.notes ? ` — ${ln.notes}` : ""}`,
          )
          .join("\n"),
    );
  }
  const normalizedTxt = analysis.normalized?.content?.trim();
  if (normalizedTxt) {
    readingParts.push(`Normalized Reading:\n${normalizedTxt}`);
  }
  const expandedTxt = analysis.expanded?.content?.trim();
  if (expandedTxt) {
    readingParts.push(`Expanded Reading:\n${expandedTxt}`);
  }
  if (analysis.uncertaintyNotesLocalized?.en?.length) {
    readingParts.push(
      `Epigraphic Uncertainty Notes:\n- ${analysis.uncertaintyNotesLocalized.en.join("\n- ")}`,
    );
  }
  if (readingParts.length > 0) {
    const body = readingParts.join("\n\n");
    sections.push({
      number: 5,
      title: "5. SCIENTIFIC EPIGRAPHIC READING (LEIDEN)",
      body,
      rtl: hasArabicChars(body),
    });
  }

  // 6. Arabic Translation (RTL)
  const arTier = analysis.translationTiers?.ar;
  const arLiteral = analysis.literal_translation?.ar || arTier?.literal;
  const arInterpretive = analysis.interpretive_translation?.ar || arTier?.interpretive;
  const arLinguistic = arTier?.linguistic || analysis.translation?.ar;
  const arParts = [
    arLiteral ? `النقل الحرفي:\n${arLiteral}` : null,
    arLinguistic && arLinguistic !== arLiteral ? `الترجمة اللغوية:\n${arLinguistic}` : null,
    arInterpretive && arInterpretive !== arLinguistic ? `الترجمة التفسيرية:\n${arInterpretive}` : null,
    arTier?.translatorNotes || analysis.translationNotes?.ar
      ? `ملاحظات المترجم:\n${arTier?.translatorNotes || analysis.translationNotes?.ar}`
      : null,
    arTier?.alternativeReadings?.length
      ? `قراءات بديلة:\n- ${arTier.alternativeReadings.join("\n- ")}`
      : null,
  ].filter(Boolean);
  if (arParts.length > 0) {
    sections.push({
      number: 6,
      title: "6. ARABIC SCHOLARLY TRANSLATION (RTL)",
      body: arParts.join("\n\n"),
      rtl: true,
    });
  }

  // 7. French Translation
  const frTier = analysis.translationTiers?.fr;
  const frLiteral = analysis.literal_translation?.fr || frTier?.literal;
  const frInterpretive = analysis.interpretive_translation?.fr || frTier?.interpretive;
  const frLinguistic = frTier?.linguistic || analysis.translation?.fr;
  const frParts = [
    frLiteral ? `Traduction littérale:\n${frLiteral}` : null,
    frLinguistic && frLinguistic !== frLiteral ? `Traduction linguistique:\n${frLinguistic}` : null,
    frInterpretive && frInterpretive !== frLinguistic ? `Traduction interprétative:\n${frInterpretive}` : null,
    frTier?.translatorNotes || analysis.translationNotes?.fr
      ? `Notes:\n${frTier?.translatorNotes || analysis.translationNotes?.fr}`
      : null,
  ].filter(Boolean);
  if (frParts.length > 0) {
    sections.push({
      number: 7,
      title: "7. FRENCH SCHOLARLY TRANSLATION",
      body: frParts.join("\n\n"),
    });
  }

  // 8. English Translation
  const enTier = analysis.translationTiers?.en;
  const enLiteral = analysis.literal_translation?.en || enTier?.literal;
  const enInterpretive = analysis.interpretive_translation?.en || enTier?.interpretive;
  const enLinguistic = enTier?.linguistic || analysis.translation?.en;
  const enParts = [
    enLiteral ? `Literal Rendering:\n${enLiteral}` : null,
    enLinguistic && enLinguistic !== enLiteral ? `Linguistic Translation:\n${enLinguistic}` : null,
    enInterpretive && enInterpretive !== enLinguistic ? `Interpretive Translation:\n${enInterpretive}` : null,
    enTier?.translatorNotes || analysis.translationNotes?.en
      ? `Translator Notes:\n${enTier?.translatorNotes || analysis.translationNotes?.en}`
      : null,
  ].filter(Boolean);
  if (enParts.length > 0) {
    sections.push({
      number: 8,
      title: "8. ENGLISH SCHOLARLY TRANSLATION",
      body: enParts.join("\n\n"),
    });
  }

  // 9. Abbreviations & Lexicon Analysis
  if (analysis.lexiconEntries?.length) {
    const body = analysis.lexiconEntries
      .map(
        (e) =>
          `• ${e.term} [${e.category}${e.ambiguous ? " — POLYSEMOUS / AMBIGUOUS" : ""}]: ${e.literalMeaning}\n  Possibilities: ${e.linguisticPossibilities.join(" | ")}${e.source ? `\n  Source: ${e.source}` : ""}`,
      )
      .join("\n\n");
    sections.push({
      number: 9,
      title: "9. EPIGRAPHIC ABBREVIATIONS & LEXICON ANALYSIS",
      body,
      rtl: hasArabicChars(body),
    });
  } else if (analysis.epigraphicBreakdown?.abbreviations?.length) {
    const body = analysis.epigraphicBreakdown.abbreviations
      .map((a) => `• ${a.abbr} → ${a.expansion}${a.confidence ? ` (${a.confidence}%)` : ""}`)
      .join("\n");
    sections.push({
      number: 9,
      title: "9. EPIGRAPHIC ABBREVIATIONS",
      body,
      rtl: hasArabicChars(body),
    });
  }

  // 10. Structured Historical, Linguistic, Prosopographical & Archaeological Analysis
  const histParts: string[] = [];
  if (analysis.persons?.length) {
    histParts.push(
      "Prosopography (Identified Persons):\n" +
        analysis.persons
          .map(
            (p) =>
              `• ${p.expandedName || p.attestedForm} [${p.historicalMatchStatus}]${p.role ? ` — ${p.role}` : ""}\n  Evidence: "${p.evidenceExcerpt}"${p.historicalNote?.en ? `\n  Note: ${p.historicalNote.en}` : ""}`,
          )
          .join("\n"),
    );
  }
  if (analysis.historicalEntities?.length) {
    histParts.push(
      analysis.historicalEntities
        .map(
          (h) =>
            `• [${h.category.toUpperCase()} | ${h.epistemicStatus.toUpperCase()}] ${h.name} — "${h.evidenceExcerpt}"${h.supportingRef ? ` (${h.supportingRef})` : ""}`,
        )
        .join("\n"),
    );
  }
  if (analysis.linguistic_analysis) {
    const ling = analysis.linguistic_analysis;
    const lingLines = [
      ling.scriptAndDialect?.en || ling.scriptAndDialect?.ar
        ? `Script & Dialect: ${ling.scriptAndDialect.en || ling.scriptAndDialect.ar}`
        : null,
      ling.grammarAndSyntax?.en || ling.grammarAndSyntax?.ar
        ? `Grammar & Syntax: ${ling.grammarAndSyntax.en || ling.grammarAndSyntax.ar}`
        : null,
      ling.vocabularyAndFormulas?.en || ling.vocabularyAndFormulas?.ar
        ? `Vocabulary & Formulas: ${ling.vocabularyAndFormulas.en || ling.vocabularyAndFormulas.ar}`
        : null,
      ling.paleographicFeatures?.en || ling.paleographicFeatures?.ar
        ? `Paleographic Features: ${ling.paleographicFeatures.en || ling.paleographicFeatures.ar}`
        : null,
    ].filter(Boolean);
    if (lingLines.length > 0) {
      histParts.push(`Linguistic Analysis:\n${lingLines.join("\n")}`);
    }
  }
  if (analysis.archaeological_context) {
    const arch = analysis.archaeological_context;
    const archLines = [
      arch.monumentType?.en || arch.monumentType?.ar
        ? `Monument Type: ${arch.monumentType.en || arch.monumentType.ar}`
        : null,
      arch.material?.en || arch.material?.ar
        ? `Material / Support: ${arch.material.en || arch.material.ar}`
        : null,
      arch.epigraphicGenre?.en || arch.epigraphicGenre?.ar
        ? `Genre: ${arch.epigraphicGenre.en || arch.epigraphicGenre.ar}`
        : null,
      arch.summary?.en || arch.summary?.ar
        ? `Regional Context: ${arch.summary.en || arch.summary.ar}`
        : null,
    ].filter(Boolean);
    if (archLines.length > 0) {
      histParts.push(`Archaeological Context:\n${archLines.join("\n")}`);
    }
  }
  if (analysis.confirmedFacts?.length) {
    histParts.push(`Explicit Facts:\n- ${analysis.confirmedFacts.join("\n- ")}`);
  }
  if (analysis.scholarlyHypotheses?.length) {
    histParts.push(`Scholarly Hypotheses:\n- ${analysis.scholarlyHypotheses.join("\n- ")}`);
  }
  if (analysis.aiCommentary) {
    histParts.push(`Historical Commentary:\n${analysis.aiCommentary}`);
  }
  if (histParts.length > 0) {
    const body = histParts.join("\n\n");
    sections.push({
      number: 10,
      title: "10. LINGUISTIC, ARCHAEOLOGICAL & HISTORICAL ANALYSIS",
      body,
      rtl: hasArabicChars(body),
    });
  }

  // 11. Historical Dating & Pleiades-Verified Toponyms
  const datingParts: string[] = [];
  if (analysis.datingAnalysis) {
    const d = analysis.datingAnalysis;
    datingParts.push(
      [
        `Period: ${d.periodLabel}`,
        `Date Range: ${d.dateRangeText} (${d.precision})`,
        `Justification: ${d.justificationLocalized?.en || d.justification || d.justificationLocalized?.ar || ""}`,
        d.sources?.length ? `Sources: ${d.sources.join(", ")}` : null,
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }
  if (analysis.places?.length) {
    datingParts.push(
      "Toponyms & Provenance:\n" +
        analysis.places
          .map(
            (pl) =>
              `• ${pl.ancientName || pl.attestedForm}${pl.modernName ? ` / ${pl.modernName}` : ""} [${pl.coordinatesVerified && pl.lat !== null && pl.lat !== undefined && pl.lon !== null && pl.lon !== undefined ? `Verified GPS: ${pl.lat.toFixed(4)}, ${pl.lon.toFixed(4)}` : "Coordinates unverified"}]${pl.pleiadesUrl ? ` (${pl.pleiadesUrl})` : ""}`,
          )
          .join("\n"),
    );
  }
  if (datingParts.length > 0) {
    const body = datingParts.join("\n\n");
    sections.push({
      number: 11,
      title: "11. HISTORICAL DATING & VERIFIED TOPONYMS",
      body,
      rtl: hasArabicChars(body),
    });
  }

  // 12. Verified References (EDCS, Multi-Source Corpus & Structured Bibliography)
  const refParts: string[] = [];
  if (analysis.edcsReferences?.length) {
    refParts.push(
      analysis.edcsReferences
        .map(
          (ed) =>
            `• ${ed.edcsId} [${ed.verificationStatus.toUpperCase()} · ${ed.matchScore}% match] — ${ed.publications.join("; ") || ed.title}\n  Place: ${ed.place ?? "—"} (${ed.province ?? "—"}) | Dating: ${ed.dating ?? "—"}\n  URL: ${ed.url}`,
        )
        .join("\n\n"),
    );
  }
  if (analysis.source_references?.length) {
    refParts.push(
      "Multi-Source Corpus Citations:\n" +
        analysis.source_references
          .map(
            (sr) =>
              `• ${sr.sourceName} [${sr.sourceType.toUpperCase()} · ${sr.verificationStatus.toUpperCase()}]${sr.inscriptionId ? ` (${sr.inscriptionId})` : ""}\n  Access Date: ${sr.accessDate}${sr.directUrl ? ` | URL: ${sr.directUrl}` : ""}\n  Supports: ${sr.supportedClaim}`,
          )
          .join("\n\n"),
    );
  }
  if (analysis.source_search_log?.length) {
    refParts.push(
      "Live Portal Audit Log:\n" +
        analysis.source_search_log
          .map((log) => `• ${log.sourceName}: ${log.status} (${log.resultsCount} hits${log.latencyMs ? `, ${log.latencyMs}ms` : ""})`)
          .join("\n"),
    );
  }
  if (analysis.referencesStructured?.length) {
    refParts.push(
      analysis.referencesStructured
        .map(
          (r) =>
            `• ${r.sourceTitle} (${r.verificationStatus}) — ${r.citation}\n  Supports: ${r.supportedClaim}${r.url ? `\n  URL: ${r.url}` : ""}`,
        )
        .join("\n\n"),
    );
  } else if (analysis.references?.length) {
    refParts.push(analysis.references.map((r) => `• ${r}`).join("\n"));
  }
  if (refParts.length > 0) {
    const body = refParts.join("\n\n");
    sections.push({
      number: 12,
      title: "12. SCIENTIFIC & CORPUS REFERENCES (MULTI-SOURCE RAG)",
      body,
      rtl: hasArabicChars(body),
    });
  }

  // 13. Researcher Notes & Reading Comparison Rationale
  const noteParts = [
    opts.notes?.trim() ? `Researcher Notes:\n${opts.notes.trim()}` : null,
    analysis.researcherRationale?.trim()
      ? `Adopted Reading Rationale:\n${analysis.researcherRationale.trim()}`
      : null,
    analysis.readingComparisons?.length
      ? `Compared Readings:\n${analysis.readingComparisons.map((c) => `• ${c.label} (${c.sourceType}): ${c.text}`).join("\n")}`
      : null,
  ].filter(Boolean);
  if (noteParts.length > 0) {
    const body = noteParts.join("\n\n");
    sections.push({
      number: 13,
      title: "13. RESEARCHER NOTES & READING COMPARISON",
      body,
      rtl: hasArabicChars(body),
    });
  }

  // 14. Multi-Dimensional Confidence Metrics, Script Capability & Limitations
  const conf = computeRealConfidenceBreakdown(
    opts.scanRecord ?? null,
    analysis,
    analysis.edcsReferences ?? [],
  );
  const limText =
    analysis.limitationsLocalized?.en || analysis.limitations || analysis.limitationsLocalized?.ar || null;
  const confBody = [
    conf.dimensions
      .map((d) => `• ${d.key}: ${d.score !== null ? `${d.score}%` : "Unverified"} — ${d.basisEn}`)
      .join("\n"),
    analysis.scriptCapability
      ? `\nScript Capability Tier: ${analysis.scriptCapability.family} (${analysis.scriptCapability.supportLevel})${analysis.scriptCapability.capabilityNote?.en ? ` — ${analysis.scriptCapability.capabilityNote.en}` : ""}`
      : null,
    analysis.imageQualityAssessment
      ? `Image Quality Score: ${analysis.imageQualityAssessment.score}/100 (Blur: ${analysis.imageQualityAssessment.sharpnessScore}, Contrast: ${analysis.imageQualityAssessment.contrastScore}, Tilt: ${analysis.imageQualityAssessment.estimatedTiltDeg}°)`
      : null,
    limText ? `\nLimitations: ${limText}` : null,
    analysis.uncertaintyNotesLocalized?.en?.length
      ? `Uncertainty Notice: ${analysis.uncertaintyNotesLocalized.en.join("; ")}`
      : null,
    analysis.illegibleAreas?.length ? `Illegible Areas: ${analysis.illegibleAreas.join("; ")}` : null,
    analysis.ambiguities?.length ? `Ambiguities: ${analysis.ambiguities.join("; ")}` : null,
  ]
    .filter(Boolean)
    .join("\n");
  sections.push({
    number: 14,
    title: "14. MULTI-DIMENSIONAL CONFIDENCE & LIMITATIONS",
    body: confBody,
    rtl: hasArabicChars(confBody),
  });

  return sections;
}

export async function exportAnalysisPdf(
  analysisOrOpts: ScanAnalysis | ExportReportOptions,
  legacyImageUrl?: string | null,
) {
  const opts: ExportReportOptions =
    "analysis" in analysisOrOpts && analysisOrOpts.analysis && typeof analysisOrOpts.analysis === "object"
      ? (analysisOrOpts as ExportReportOptions)
      : { analysis: analysisOrOpts as ScanAnalysis, originalImageUrl: legacyImageUrl ?? null };

  const analysis = opts.analysis;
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

  const reportId =
    opts.reportId ||
    `RPT-${(analysis.fragmentId ?? "EPDZ").toString().slice(0, 10)}-${Date.now().toString().slice(-4)}`;

  // Header
  doc.setTextColor(...gold);
  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.text("EPIGRAPHI DZ — SCIENTIFIC EPIGRAPHIC REPORT", margin, y + 6);
  doc.setFontSize(8);
  doc.setTextColor(...muted);
  doc.setFont("helvetica", "normal");
  doc.text(`Report ID: ${reportId}   •   Generated: ${new Date().toISOString().slice(0, 10)}`, margin, y + 12);

  y += 16;
  doc.setDrawColor(...gold);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageW - margin, y);
  y += 7;

  // Sections 2 & 3: Original Image & Enhanced Laboratory Image
  const imgs: Array<{ label: string; url: string }> = [];
  if (opts.originalImageUrl) imgs.push({ label: "2. Original Capture", url: opts.originalImageUrl });
  if (opts.enhancedImageUrl && opts.enhancedImageUrl !== opts.originalImageUrl) {
    imgs.push({ label: "3. Enhanced Laboratory Image", url: opts.enhancedImageUrl });
  }

  if (imgs.length > 0) {
    const colW = imgs.length === 2 ? (contentW - 4) / 2 : contentW;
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
      const maxImgH = Math.min(68, Math.max(...valid.map((v) => Math.min(68, (colW * v.height) / v.width))));
      ensureSpace(maxImgH + 12);
      valid.forEach((v, idx) => {
        const x = margin + idx * (colW + 4);
        const h = Math.min(maxImgH, (colW * v.height) / v.width);
        doc.setDrawColor(...gold);
        doc.setLineWidth(0.4);
        doc.roundedRect(x, y, colW, h, 2, 2, "S");
        doc.addImage(v.dataUrl, "JPEG", x, y, colW, h);
        doc.setFontSize(7.5);
        doc.setTextColor(...muted);
        doc.text(v.label, x, y + h + 4);
      });
      y += maxImgH + 10;
    }
  }

  // Section 1: Inscription Metadata & Provenance
  const drawKV = (label: string, value: string) => {
    const cleanVal = value || "—";
    if (requiresUnicodeCanvas(cleanVal)) {
      const chunks = renderTextBlockChunks(`${label} ${cleanVal}`, {
        widthMm: contentW,
        rtl: hasArabicChars(cleanVal),
        maxChunkHeightMm: 45,
        fontSizePx: 11.5,
      });
      for (const ch of chunks) {
        ensureSpace(ch.heightMm + 3);
        doc.addImage(ch.dataUrl, "JPEG", margin, y, contentW, ch.heightMm);
        y += ch.heightMm + 2;
      }
      return;
    }
    const wrapped = doc.setFontSize(8.5).setFont("helvetica", "normal").splitTextToSize(cleanVal, contentW - 44);
    const neededH = Math.max(5.5, wrapped.length * 4.2 + 1.5);
    ensureSpace(neededH + 2);
    doc.setFontSize(8.5);
    doc.setTextColor(...muted);
    doc.setFont("helvetica", "bold");
    doc.text(label, margin, y);
    doc.setTextColor(...ivory);
    doc.setFont("helvetica", "normal");
    doc.text(wrapped, margin + 42, y);
    y += neededH;
  };

  ensureSpace(34);
  doc.setFontSize(10);
  doc.setTextColor(...gold);
  doc.setFont("helvetica", "bold");
  doc.text("1. INSCRIPTION METADATA & PROVENANCE", margin, y);
  y += 6;
  drawKV("Fragment ID:", String(analysis.fragmentId ?? "—"));
  drawKV("Writing System:", String(analysis.writingSystem ?? analysis.scriptType ?? "—"));
  if (analysis.scriptCapability?.supportLevel) {
    drawKV("Script Capability:", `${analysis.scriptCapability.family} (${analysis.scriptCapability.supportLevel.toUpperCase()})`);
  }
  drawKV("Language:", String(analysis.languageDetected ?? "—"));
  drawKV("Period / Dating:", String(analysis.datingAnalysis?.dateRangeText ?? analysis.estimatedPeriod ?? "—"));
  drawKV("Site / Region:", `${analysis.site ?? "—"} · ${analysis.provinceOrRegion ?? analysis.region ?? "—"}`);
  drawKV("Verification:", String(analysis.verificationStatus ?? analysis.sourceReliability ?? "AI"));
  if (analysis.lastAnalyzedAt) {
    drawKV("Analyzed At:", String(analysis.lastAnalyzedAt).slice(0, 19).replace("T", " "));
  }
  if (analysis.engineVersion) {
    drawKV("Pipeline Engine:", String(analysis.engineVersion));
  }
  y += 4;

  // Sections 4..14 (data-driven, empty omitted, paginated without clipping across Arabic/Greek/Latin/French)
  const sections = buildReportSections(opts);
  const maxBodyPerPageMm = pageH - margin - 24;
  for (const sec of sections) {
    ensureSpace(22);
    doc.setFontSize(9.5);
    doc.setTextColor(...gold);
    doc.setFont("helvetica", "bold");
    doc.text(sec.title, margin, y);
    y += 4;

    if (sec.rtl || hasArabicChars(sec.body) || requiresUnicodeCanvas(sec.body)) {
      const chunks = renderTextBlockChunks(sec.body, {
        widthMm: contentW,
        rtl: Boolean(sec.rtl || hasArabicChars(sec.body)),
        maxChunkHeightMm: maxBodyPerPageMm,
      });
      for (const chunk of chunks) {
        ensureSpace(chunk.heightMm + 4);
        doc.addImage(chunk.dataUrl, "JPEG", margin, y, contentW, chunk.heightMm);
        y += chunk.heightMm + 4;
      }
    } else {
      const allLines: string[] = doc
        .setFontSize(9)
        .setFont("helvetica", "normal")
        .splitTextToSize(sec.body, contentW - 8);
      const lineSpacing = 4.4;
      let cursor = 0;
      while (cursor < allLines.length) {
        const availableMm = pageH - 20 - y;
        const maxLinesHere = Math.floor((availableMm - 8) / lineSpacing);
        if (maxLinesHere < 2) {
          doc.addPage();
          paintBg();
          y = margin;
          continue;
        }
        const slice = allLines.slice(cursor, cursor + maxLinesHere);
        const boxH = slice.length * lineSpacing + 6;
        doc.setFillColor(27, 18, 13);
        doc.setDrawColor(100, 75, 42);
        doc.roundedRect(margin, y, contentW, boxH, 2, 2, "FD");
        doc.setTextColor(...ivory);
        doc.text(slice, margin + 4, y + 5);
        y += boxH + 4;
        cursor += slice.length;
      }
    }
  }

  // Stamp clean footer & page numbering on EVERY page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...gold);
    doc.setLineWidth(0.3);
    doc.line(margin, pageH - 12, pageW - margin, pageH - 12);
    doc.setFontSize(7.5);
    doc.setTextColor(...muted);
    doc.text(
      `EPIGRAPHI DZ • Archaeological Intelligence Platform • ${reportId}`,
      margin,
      pageH - 7,
    );
    doc.text(`Page ${p} / ${totalPages}`, pageW - margin - 20, pageH - 7);
  }

  doc.save(`epigraphi-${reportId}.pdf`);
}

function loadImage(url: string): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.min(img.width, 900);
      canvas.height = Math.round((canvas.width * img.height) / img.width);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve({ dataUrl: canvas.toDataURL("image/jpeg", 0.85), width: canvas.width, height: canvas.height });
    };
    img.onerror = reject;
    img.src = url;
  });
}
