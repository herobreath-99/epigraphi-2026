import type {
  EdcsReferenceRecord,
  ScanAnalysis,
  ScanRecord,
} from "./firestoreStore";

export type ConfidenceDimensionKey =
  | "imageClarity"
  | "ocrQuality"
  | "characterCertainty"
  | "wordConfidence"
  | "translationConfidence"
  | "historicalStrength";

export interface ConfidenceDimensionDetail {
  key: ConfidenceDimensionKey;
  score: number | null; // 0..100 or null when insufficient data
  status: "high" | "moderate" | "low" | "unverified";
  basisAr: string;
  basisFr: string;
  basisEn: string;
  measurableInputs: Record<string, number | string>;
}

export interface MultiDimensionalConfidence {
  dimensions: ConfidenceDimensionDetail[];
  verifiedDimensionsCount: number;
  unverifiedWarningsAr: string[];
  unverifiedWarningsFr: string[];
  unverifiedWarningsEn: string[];
}

function clampPct(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, Math.round(val)));
}

function classifyScore(score: number | null): "high" | "moderate" | "low" | "unverified" {
  if (score === null) return "unverified";
  if (score >= 78) return "high";
  if (score >= 52) return "moderate";
  return "low";
}

/**
 * Computes 6 strictly separated, evidence-driven confidence dimensions
 * from real measurable scan & OCR metrics rather than presenting a single
 * misleading overall percentage as a verdict on translation or history.
 */
export function computeRealConfidenceBreakdown(
  scan: ScanRecord | null,
  analysis: ScanAnalysis | null,
  edcsRefs: EdcsReferenceRecord[] = [],
): MultiDimensionalConfidence {
  const tokens = Array.isArray(analysis?.ocrTokens) ? analysis!.ocrTokens! : [];
  const lines = Array.isArray(analysis?.ocrLines) ? analysis!.ocrLines! : [];
  const damageRegions = Array.isArray(analysis?.damageRegions) ? analysis!.damageRegions! : [];
  const hasEnhanced = Boolean(scan?.enhanced_image_url || scan?.enhanced_settings);
  const rawText = (scan?.manual_transcription || analysis?.ocrOriginalText || analysis?.diplomatic?.content || "").trim();

  // 1. Image Clarity (from surface damage coverage, enhancement settings, line detection count, illegible regions)
  const damageArea = damageRegions.reduce((acc, reg) => acc + Math.max(0, reg.box.w * reg.box.h), 0);
  const illegibleCount = Array.isArray(analysis?.illegibleAreas) ? analysis!.illegibleAreas!.length : 0;
  const baseImageSignals =
    lines.length > 0 || damageRegions.length > 0 || hasEnhanced || typeof analysis?.overallConfidence === "number";

  let imageScore: number | null = null;
  if (baseImageSignals) {
    const start = typeof analysis?.overallConfidence === "number" ? Math.min(92, Math.max(35, analysis.overallConfidence)) : 65;
    const damagePenalty = Math.min(35, Math.round(damageArea * 95) + illegibleCount * 4);
    const enhancementBoost = hasEnhanced ? 6 : 0;
    const segmentationBoost = lines.length >= 2 ? 4 : 0;
    imageScore = clampPct(start - damagePenalty + enhancementBoost + segmentationBoost);
  }

  // 2. OCR Extraction Quality (mean line & token OCR confidences)
  const lineConfs = lines.map((l) => l.confidence).filter((c) => typeof c === "number" && Number.isFinite(c));
  const tokenConfs = tokens.map((t) => t.confidence).filter((c) => typeof c === "number" && Number.isFinite(c));
  let ocrScore: number | null = null;
  if (lineConfs.length > 0 || tokenConfs.length > 0) {
    const lineAvg = lineConfs.length ? lineConfs.reduce((a, b) => a + b, 0) / lineConfs.length : null;
    const tokAvg = tokenConfs.length ? tokenConfs.reduce((a, b) => a + b, 0) / tokenConfs.length : null;
    if (lineAvg !== null && tokAvg !== null) {
      ocrScore = clampPct(lineAvg * 0.45 + tokAvg * 0.55);
    } else {
      ocrScore = clampPct((lineAvg ?? tokAvg)!);
    }
  } else if (typeof analysis?.diplomatic?.confidence === "number") {
    ocrScore = clampPct(analysis.diplomatic.confidence);
  }

  // 3. Character Certainty (confirmed chars/tokens vs uncertain, missing lacunae `[---]`, underdotted glyphs)
  const confirmedToks = tokens.filter((t) => t.classification === "confirmed").length;
  const uncertainToks = tokens.filter((t) => t.classification === "uncertain").length;
  const missingToks = tokens.filter((t) => t.classification === "missing").length;
  const suggestedToks = tokens.filter((t) => t.classification === "suggested").length;
  const lacunaMarkers = (rawText.match(/\[[-.\s?]*\]|\[\.+\]|\[---\]/g) || []).length;
  const bracketedRestorations = (rawText.match(/\[[^[\]\-\s]+\]/g) || []).length;

  let charScore: number | null = null;
  if (tokens.length > 0) {
    const ratio = (confirmedToks * 1.0 + uncertainToks * 0.5 + suggestedToks * 0.35) / tokens.length;
    const penalty = Math.min(25, lacunaMarkers * 5 + missingToks * 4);
    charScore = clampPct(ratio * 100 - penalty);
  } else if (rawText.length > 0) {
    const baseChar = typeof ocrScore === "number" ? ocrScore : 65;
    charScore = clampPct(baseChar - lacunaMarkers * 8 - bracketedRestorations * 4);
  }

  // 4. Word Reading Confidence (word-level clarity & ambiguity count)
  const ambiguitiesCount = Array.isArray(analysis?.ambiguities) ? analysis!.ambiguities!.length : 0;
  const lexiconAmbiguousCount = Array.isArray(analysis?.lexiconEntries)
    ? analysis!.lexiconEntries!.filter((e) => e.ambiguous).length
    : 0;
  let wordScore: number | null = null;
  if (tokens.length > 0) {
    const avgTok = tokenConfs.length ? tokenConfs.reduce((a, b) => a + b, 0) / tokenConfs.length : 60;
    wordScore = clampPct(avgTok - ambiguitiesCount * 4 - lexiconAmbiguousCount * 3 - suggestedToks * 3);
  } else if (rawText.length > 0 && typeof charScore === "number") {
    wordScore = clampPct(charScore - ambiguitiesCount * 5 - lexiconAmbiguousCount * 3);
  }

  // 5. Translation Confidence (depends on visible reading certainty, lacuna rate, and whether alt readings exist)
  const hasAnyTranslation = Boolean(
    analysis?.translation?.ar?.trim() || analysis?.translation?.fr?.trim() || analysis?.translation?.en?.trim(),
  );
  let translationScore: number | null = null;
  if (hasAnyTranslation) {
    const readingAnchor = wordScore ?? charScore ?? ocrScore ?? 55;
    const lostFraction = tokens.length > 0 ? (missingToks + suggestedToks) / tokens.length : Math.min(0.4, lacunaMarkers * 0.08);
    translationScore = clampPct(readingAnchor * (1 - lostFraction * 0.45) - (ambiguitiesCount > 0 ? 4 : 0));
  }

  // 6. Historical Deduction Strength (explicit evidence vs probable/needs_verification + verified EDCS refs)
  const entities = Array.isArray(analysis?.historicalEntities) ? analysis!.historicalEntities! : [];
  const explicitCount = entities.filter((e) => e.epistemicStatus === "explicit").length;
  const deducedCount = entities.filter((e) => e.epistemicStatus === "deduced").length;
  const verifiedEdcsCount = edcsRefs.filter((r) => r.verificationStatus === "verified").length;
  const structuredVerifiedRefs = Array.isArray(analysis?.referencesStructured)
    ? analysis!.referencesStructured!.filter((r) => r.verificationStatus === "verified").length
    : 0;
  const confirmedFactsCount = Array.isArray(analysis?.confirmedFacts) ? analysis!.confirmedFacts!.length : 0;

  let historicalScore: number | null = null;
  if (entities.length > 0 || confirmedFactsCount > 0 || verifiedEdcsCount > 0) {
    const evidenceBase =
      30 +
      Math.min(28, (explicitCount + confirmedFactsCount) * 6) +
      Math.min(16, deducedCount * 4) +
      Math.min(24, (verifiedEdcsCount + structuredVerifiedRefs) * 14);
    const hypothesisPenalty = entities.filter((e) => e.epistemicStatus === "needs_verification").length * 3;
    historicalScore = clampPct(evidenceBase - hypothesisPenalty);
  }

  const dimensions: ConfidenceDimensionDetail[] = [
    {
      key: "imageClarity",
      score: imageScore,
      status: classifyScore(imageScore),
      basisAr:
        imageScore === null
          ? "لا توجد قياسات صورية كافية بعد."
          : `مبنية على مناطق الضرر (${damageRegions.length}) والمناطق المتآكلة (${illegibleCount}) وحالة التحسين البصري.`,
      basisFr:
        imageScore === null
          ? "Données d'image insuffisantes."
          : `Calculé selon les zones dégradées (${damageRegions.length}), zones illisibles (${illegibleCount}) et préréglages labo.`,
      basisEn:
        imageScore === null
          ? "Insufficient image telemetry."
          : `Derived from detected surface damage (${damageRegions.length}), illegible zones (${illegibleCount}), and enhancement state.`,
      measurableInputs: {
        damageRegions: damageRegions.length,
        illegibleAreas: illegibleCount,
        enhancedCopy: hasEnhanced ? "yes" : "no",
      },
    },
    {
      key: "ocrQuality",
      score: ocrScore,
      status: classifyScore(ocrScore),
      basisAr:
        ocrScore === null
          ? "لا توجد مخرجات OCR مفصلة."
          : `متوسط ثقة الاستخراج عبر ${lines.length} سطراً و${tokens.length} وحدة نصية.`,
      basisFr:
        ocrScore === null
          ? "Aucune donnée OCR structurée."
          : `Moyenne mesurée sur ${lines.length} ligne(s) et ${tokens.length} segment(s) OCR.`,
      basisEn:
        ocrScore === null
          ? "No structured OCR extraction data."
          : `Measured mean across ${lines.length} line(s) and ${tokens.length} OCR token(s).`,
      measurableInputs: {
        linesCount: lines.length,
        tokensCount: tokens.length,
      },
    },
    {
      key: "characterCertainty",
      score: charScore,
      status: classifyScore(charScore),
      basisAr:
        charScore === null
          ? "لم يُصنّف مستوى وضوح الحروف."
          : `${confirmedToks} مؤكد، ${uncertainToks} محتمل، ${missingToks} مفقود، ${suggestedToks} مقترح، فجوات [---]: ${lacunaMarkers}.`,
      basisFr:
        charScore === null
          ? "Certitude des caractères non mesurée."
          : `${confirmedToks} confirmés, ${uncertainToks} incertains, ${missingToks} lacunaires, ${suggestedToks} restitués.`,
      basisEn:
        charScore === null
          ? "Character certainty not yet classified."
          : `${confirmedToks} confirmed, ${uncertainToks} uncertain, ${missingToks} missing, ${suggestedToks} restored.`,
      measurableInputs: {
        confirmed: confirmedToks,
        uncertain: uncertainToks,
        missing: missingToks,
        suggested: suggestedToks,
        lacunaMarkers,
      },
    },
    {
      key: "wordConfidence",
      score: wordScore,
      status: classifyScore(wordScore),
      basisAr:
        wordScore === null
          ? "لا توجد قراءات معجمية مقاسة."
          : `معدل وضوح الكلمات مع خصم الاختصارات المتعددة الاحتمالات (${lexiconAmbiguousCount}) ومواضع الغموض (${ambiguitiesCount}).`,
      basisFr:
        wordScore === null
          ? "Confiance lexicale non mesurée."
          : `Clarté des mots ajustée selon ${lexiconAmbiguousCount} sigle(s) polysémique(s) et ${ambiguitiesCount} ambiguïté(s).`,
      basisEn:
        wordScore === null
          ? "Lexical reading confidence unavailable."
          : `Token clarity adjusted for ${lexiconAmbiguousCount} ambiguous abbreviation(s) and ${ambiguitiesCount} flagged ambiguities.`,
      measurableInputs: {
        ambiguousTerms: lexiconAmbiguousCount,
        ambiguities: ambiguitiesCount,
      },
    },
    {
      key: "translationConfidence",
      score: translationScore,
      status: classifyScore(translationScore),
      basisAr:
        translationScore === null
          ? "لا توجد ترجمة محررة بعد."
          : `مربوطة بثقة قراءة الكلمات ونسبة النص المفقود/المفترض (${missingToks + suggestedToks}).`,
      basisFr:
        translationScore === null
          ? "Traduction absente."
          : `Corrélée à la clarté lexicale et à la part de lacunes/restitutions (${missingToks + suggestedToks}).`,
      basisEn:
        translationScore === null
          ? "No translation available."
          : `Coupled to word reading clarity and lost/restored span count (${missingToks + suggestedToks}).`,
      measurableInputs: {
        lostOrRestoredTokens: missingToks + suggestedToks,
      },
    },
    {
      key: "historicalStrength",
      score: historicalScore,
      status: classifyScore(historicalScore),
      basisAr:
        historicalScore === null
          ? "لا تتوفر قرائن تاريخية كافية للتقييم."
          : `بناءً على ${explicitCount + confirmedFactsCount} دليل صريح ومطابقات EDCS الموثقة (${verifiedEdcsCount}).`,
      basisFr:
        historicalScore === null
          ? "Indices historiques insuffisants."
          : `Basé sur ${explicitCount + confirmedFactsCount} fait(s) explicite(s) et ${verifiedEdcsCount} notice(s) EDCS vérifiée(s).`,
      basisEn:
        historicalScore === null
          ? "Insufficient historical evidence to score."
          : `Based on ${explicitCount + confirmedFactsCount} explicit textual evidence item(s) and ${verifiedEdcsCount} verified EDCS match(es).`,
      measurableInputs: {
        explicitEvidence: explicitCount + confirmedFactsCount,
        verifiedEdcs: verifiedEdcsCount,
        verifiedRefs: structuredVerifiedRefs,
      },
    },
  ];

  const warningsAr: string[] = [];
  const warningsFr: string[] = [];
  const warningsEn: string[] = [];

  if (verifiedEdcsCount === 0) {
    warningsAr.push("لم يتم تأكيد مطابقة موثقة في قاعدة بيانات EDCS بعد؛ المراجع المعتمدة على الذكاء الاصطناعي تحتاج مراجعة بشرية.");
    warningsFr.push("Aucune correspondance EDCS vérifiée ; les références extraites requièrent une vérification directe.");
    warningsEn.push("No verified EDCS database match confirmed yet; corpus citations require manual verification.");
  }
  if (missingToks + suggestedToks > 0 || lacunaMarkers > 0) {
    warningsAr.push("يحتوي النقش على أجزاء مفقودة أو مقترحة [---]/[abc]؛ يجب عدم التعامل معها كحروف مقطوع بقراءتها.");
    warningsFr.push("Le texte comporte des lacunes ou restitutions [---]/[abc] qui ne constituent pas des lectures assurées.");
    warningsEn.push("The reading contains missing or restored spans [---]/[abc] which must not be treated as confirmed text.");
  }
  if (lexiconAmbiguousCount > 0) {
    warningsAr.push(`يحتوي النص على ${lexiconAmbiguousCount} اختصار/مصطلح متعدد الدلالات يعتمد ترجيحه على السياق.`);
    warningsFr.push(`${lexiconAmbiguousCount} sigle(s) polysémique(s) identifié(s) ; l'expansion dépend du contexte.`);
    warningsEn.push(`${lexiconAmbiguousCount} polysemous abbreviation(s) detected; expansion remains context-dependent.`);
  }

  return {
    dimensions,
    verifiedDimensionsCount: dimensions.filter((d) => d.score !== null).length,
    unverifiedWarningsAr: warningsAr,
    unverifiedWarningsFr: warningsFr,
    unverifiedWarningsEn: warningsEn,
  };
}
