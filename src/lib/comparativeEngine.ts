import { extractLexiconMatchesForText, type EpigraphicLexiconItem } from "@/data/epigraphicLexicon";
import type {
  ComparisonLetterAnnotation,
  ComparisonSpecimenItem,
  ComparisonSpecimenSource,
  EdcsReferenceRecord,
  EpistemicStatus,
  ScanRecord,
  SimilarityDimensionSnapshot,
} from "./firestoreStore";

export type TextSpanKind = "confirmed" | "probable" | "uncertain" | "missing" | "restored" | "expanded";

export interface ParsedEpigraphicToken {
  raw: string;
  normalized: string;
  kind: TextSpanKind;
}

export type SimilarityDimensionKey =
  | "lexicalOverlap"
  | "sequenceOrder"
  | "abbreviationOverlap"
  | "letterMorphology"
  | "structuralLayout"
  | "metadataSimilarity";

export interface SeparatedSimilarityMetric extends SimilarityDimensionSnapshot {
  key: SimilarityDimensionKey;
  labelAr: string;
  labelFr: string;
  labelEn: string;
  formulaAr: string;
  formulaFr: string;
  formulaEn: string;
  limitationsAr: string;
  limitationsFr: string;
  limitationsEn: string;
  insufficientReasonAr?: string;
  insufficientReasonFr?: string;
  insufficientReasonEn?: string;
}

export interface WordComparisonEntry {
  word: string;
  specimenIds: string[];
  shared: boolean;
}

export interface LineComparisonRow {
  lineNumber: number;
  cells: Array<{
    specimenId: string;
    specimenTitle: string;
    text: string;
    tokens: ParsedEpigraphicToken[];
    ocrText: string;
    researcherText: string;
    hasResearcherDiff: boolean;
  }>;
  sharedWordsInLine: string[];
}

export interface TextualComparisonResult {
  lineRows: LineComparisonRow[];
  sharedWords: string[];
  uniqueWordsBySpecimen: Record<string, string[]>;
  wordEntries: WordComparisonEntry[];
  spanCountsBySpecimen: Record<
    string,
    { confirmed: number; uncertain: number; missing: number; restored: number; expanded: number }
  >;
}

export interface AbbreviationComparisonRow {
  term: string;
  category: string;
  expansions: string[];
  ambiguous: boolean;
  meaningAr: string;
  meaningFr: string;
  meaningEn: string;
  source: string;
  matchedSpecimenIds: string[];
  matchedSpecimenTitles: string[];
  alternativeReadings: string[];
}

export interface HistoricalMatrixCell {
  specimenId: string;
  specimenTitle: string;
  entries: Array<{
    value: string;
    source: string;
    epistemicTier: "explicit" | "deduction" | "hypothesis";
    verificationStatus: "verified" | "unverified" | "user_provided";
    evidenceExcerpt?: string;
  }>;
}

export interface HistoricalComparisonRow {
  domainKey: string;
  labelAr: string;
  labelFr: string;
  labelEn: string;
  cells: HistoricalMatrixCell[];
}

export function scanToComparisonSpecimen(
  scan: ScanRecord,
  sourceType: ComparisonSpecimenSource = "library",
): ComparisonSpecimenItem {
  const analysis = scan.analysis ?? null;
  const site = scan.site || analysis?.site || null;
  const region = scan.region || analysis?.region || null;
  const province = analysis?.provinceOrRegion || null;
  const period = analysis?.datingAnalysis?.dateRangeText || analysis?.estimatedPeriod || null;
  const scriptType = scan.script_type || analysis?.writingSystem || analysis?.scriptType || null;
  const edcsRefs = Array.isArray(analysis?.edcsReferences) ? analysis!.edcsReferences! : [];
  const topEdcs = edcsRefs.find((e) => e.verificationStatus === "verified") || edcsRefs[0] || null;
  const rel = (scan.source_reliability || analysis?.sourceReliability || "").toLowerCase();

  let verificationStatus: ComparisonSpecimenItem["verificationStatus"] = "unverified";
  if (topEdcs?.verificationStatus === "verified" || analysis?.verifiedMatch) {
    verificationStatus = "verified";
  } else if (rel === "high" || topEdcs?.verificationStatus === "partial") {
    verificationStatus = "partial";
  }

  return {
    slotId: `scan-${scan.id}`,
    sourceType,
    scanId: scan.id,
    edcsId: topEdcs?.edcsId ?? null,
    title: scan.title || scan.fragment_id || analysis?.fragmentId || site || "Saved Inscription",
    site,
    region,
    province,
    period,
    civilization: analysis?.writingSystem || null,
    scriptType,
    languageDetected: analysis?.languageDetected || null,
    dateAdded: scan.created_at || null,
    verificationStatus,
    imageUrl: scan.image_url || null,
    enhancedImageUrl: scan.enhanced_image_url || null,
    ocrOriginalText: analysis?.ocrOriginalText || analysis?.diplomatic?.content || null,
    manualTranscription: scan.manual_transcription || null,
    edcsPublishedText: topEdcs?.rawText || null,
    ocrTokens: Array.isArray(analysis?.ocrTokens) ? analysis!.ocrTokens! : [],
    ocrLines: Array.isArray(analysis?.ocrLines) ? analysis!.ocrLines! : [],
    historicalEntities: Array.isArray(analysis?.historicalEntities) ? analysis!.historicalEntities! : [],
    lexiconEntries: Array.isArray(analysis?.lexiconEntries) ? analysis!.lexiconEntries! : [],
    epigraphicAbbreviations: Array.isArray(analysis?.epigraphicBreakdown?.abbreviations)
      ? analysis!.epigraphicBreakdown!.abbreviations!
      : [],
    notes: scan.notes || null,
  };
}

export function edcsToComparisonSpecimen(rec: EdcsReferenceRecord): ComparisonSpecimenItem {
  return {
    slotId: `edcs-${rec.edcsId}-${Date.now().toString().slice(-4)}`,
    sourceType: "edcs",
    scanId: null,
    edcsId: rec.edcsId,
    title: rec.title || rec.edcsId,
    site: rec.place || null,
    region: null,
    province: rec.province || null,
    period: rec.dating || null,
    civilization: null,
    scriptType: "Latin Epigraphy",
    languageDetected: "Latin",
    dateAdded: new Date().toISOString(),
    verificationStatus: rec.verificationStatus === "verified" ? "verified" : "partial",
    imageUrl: null,
    enhancedImageUrl: null,
    ocrOriginalText: null,
    manualTranscription: null,
    edcsPublishedText: rec.rawText || null,
    ocrTokens: [],
    ocrLines: [],
    historicalEntities: [],
    lexiconEntries: [],
    epigraphicAbbreviations: [],
    notes: rec.publications.length ? `EDCS Publications: ${rec.publications.join("; ")}` : null,
  };
}

export function parseEpigraphicSpanTokens(text: string): ParsedEpigraphicToken[] {
  if (!text || !text.trim()) return [];
  const rawParts = text.trim().split(/\s+/);
  return rawParts.map((raw) => {
    let kind: TextSpanKind = "confirmed";
    if (/\[[-.\s?]*\]|\[\.+\]|\[---\]/.test(raw) || raw === "---" || raw === "...") {
      kind = "missing";
    } else if (/^\[[^\]]+\]$/.test(raw) || /\[[^\]]+\]/.test(raw)) {
      kind = "restored";
    } else if (/\u0323|\?|\(\?\)/.test(raw)) {
      kind = "uncertain";
    } else if (/\([^)]+\)/.test(raw)) {
      kind = "expanded";
    }

    const normalized = raw
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[[\]()<>?!·.,:;/"'`]/g, "")
      .toUpperCase()
      .trim();

    return { raw, normalized, kind };
  });
}

export function getSpecimenEffectiveText(
  item: ComparisonSpecimenItem,
  mode: "effective" | "ocr" | "researcher" | "edcs" = "effective",
): string {
  if (mode === "ocr") return (item.ocrOriginalText || "").trim();
  if (mode === "researcher") return (item.manualTranscription || "").trim();
  if (mode === "edcs") return (item.edcsPublishedText || "").trim();
  return (item.manualTranscription || item.ocrOriginalText || item.edcsPublishedText || "").trim();
}

export function normalizeLegibleWords(text: string): string[] {
  return parseEpigraphicSpanTokens(text)
    .filter((tok) => tok.kind !== "missing" && tok.normalized.length > 0 && !/^-+$/.test(tok.normalized))
    .map((tok) => tok.normalized);
}

export function computeTextualComparisonMatrix(
  specimens: ComparisonSpecimenItem[],
  mode: "effective" | "ocr" | "researcher" | "edcs" = "effective",
): TextualComparisonResult {
  const splitLinesById = new Map<string, string[]>();
  const ocrLinesById = new Map<string, string[]>();
  const resLinesById = new Map<string, string[]>();
  let maxLines = 0;

  for (const s of specimens) {
    const active = getSpecimenEffectiveText(s, mode);
    const lines = active ? active.split(/\r?\n/) : [];
    splitLinesById.set(s.slotId, lines);
    ocrLinesById.set(s.slotId, (s.ocrOriginalText || "").split(/\r?\n/));
    resLinesById.set(s.slotId, (s.manualTranscription || "").split(/\r?\n/));
    if (lines.length > maxLines) maxLines = lines.length;
  }

  const lineRows: LineComparisonRow[] = [];
  for (let i = 0; i < maxLines; i++) {
    const cells = specimens.map((s) => {
      const lineText = splitLinesById.get(s.slotId)?.[i] ?? "";
      const ocrText = ocrLinesById.get(s.slotId)?.[i] ?? "";
      const researcherText = resLinesById.get(s.slotId)?.[i] ?? "";
      return {
        specimenId: s.slotId,
        specimenTitle: s.title,
        text: lineText,
        tokens: parseEpigraphicSpanTokens(lineText),
        ocrText,
        researcherText,
        hasResearcherDiff: Boolean(
          researcherText.trim() && ocrText.trim() && researcherText.trim() !== ocrText.trim(),
        ),
      };
    });

    const wordSetCounts = new Map<string, number>();
    for (const c of cells) {
      const uniqueLineWords = new Set(normalizeLegibleWords(c.text));
      for (const w of uniqueLineWords) {
        wordSetCounts.set(w, (wordSetCounts.get(w) ?? 0) + 1);
      }
    }
    const sharedWordsInLine = Array.from(wordSetCounts.entries())
      .filter(([, count]) => count >= 2)
      .map(([w]) => w);

    lineRows.push({
      lineNumber: i + 1,
      cells,
      sharedWordsInLine,
    });
  }

  // Whole-text word comparison
  const wordMembership = new Map<string, Set<string>>();
  const spanCountsBySpecimen: TextualComparisonResult["spanCountsBySpecimen"] = {};

  for (const s of specimens) {
    const text = getSpecimenEffectiveText(s, mode);
    const tokens = parseEpigraphicSpanTokens(text);
    const counts = { confirmed: 0, uncertain: 0, missing: 0, restored: 0, expanded: 0 };
    for (const tok of tokens) {
      if (tok.kind === "confirmed") counts.confirmed++;
      else if (tok.kind === "uncertain") counts.uncertain++;
      else if (tok.kind === "missing") counts.missing++;
      else if (tok.kind === "restored") counts.restored++;
      else if (tok.kind === "expanded") counts.expanded++;

      if (tok.kind !== "missing" && tok.normalized.length > 0 && !/^-+$/.test(tok.normalized)) {
        if (!wordMembership.has(tok.normalized)) wordMembership.set(tok.normalized, new Set());
        wordMembership.get(tok.normalized)!.add(s.slotId);
      }
    }
    spanCountsBySpecimen[s.slotId] = counts;
  }

  const wordEntries: WordComparisonEntry[] = Array.from(wordMembership.entries()).map(([word, set]) => ({
    word,
    specimenIds: Array.from(set),
    shared: set.size >= 2,
  }));

  const sharedWords = wordEntries.filter((w) => w.shared).map((w) => w.word);
  const uniqueWordsBySpecimen: Record<string, string[]> = {};
  for (const s of specimens) {
    uniqueWordsBySpecimen[s.slotId] = wordEntries
      .filter((w) => !w.shared && w.specimenIds.includes(s.slotId))
      .map((w) => w.word);
  }

  return {
    lineRows,
    sharedWords,
    uniqueWordsBySpecimen,
    wordEntries,
    spanCountsBySpecimen,
  };
}

export function compareAbbreviationsAcrossSpecimens(
  specimens: ComparisonSpecimenItem[],
): AbbreviationComparisonRow[] {
  const rowMap = new Map<string, AbbreviationComparisonRow>();

  const ensureEntry = (
    key: string,
    seed: {
      term: string;
      category: string;
      expansions: string[];
      ambiguous: boolean;
      meaningAr: string;
      meaningFr: string;
      meaningEn: string;
      source: string;
    },
    specimen: ComparisonSpecimenItem,
  ) => {
    const existing = rowMap.get(key);
    if (!existing) {
      rowMap.set(key, {
        term: seed.term,
        category: seed.category,
        expansions: Array.from(new Set(seed.expansions.filter(Boolean))),
        ambiguous: seed.ambiguous || seed.expansions.length > 1,
        meaningAr: seed.meaningAr,
        meaningFr: seed.meaningFr,
        meaningEn: seed.meaningEn,
        source: seed.source,
        matchedSpecimenIds: [specimen.slotId],
        matchedSpecimenTitles: [specimen.title],
        alternativeReadings: seed.expansions.length > 1 ? seed.expansions.slice(1) : [],
      });
    } else {
      for (const exp of seed.expansions) {
        if (exp && !existing.expansions.includes(exp)) {
          existing.expansions.push(exp);
        }
      }
      if (existing.expansions.length > 1) {
        existing.ambiguous = true;
        existing.alternativeReadings = existing.expansions.slice(1);
      }
      if (!existing.matchedSpecimenIds.includes(specimen.slotId)) {
        existing.matchedSpecimenIds.push(specimen.slotId);
        existing.matchedSpecimenTitles.push(specimen.title);
      }
    }
  };

  for (const s of specimens) {
    const fullText = [s.manualTranscription, s.ocrOriginalText, s.edcsPublishedText].filter(Boolean).join("\n");
    const lexiconMatches: EpigraphicLexiconItem[] = extractLexiconMatchesForText(fullText);
    for (const lex of lexiconMatches) {
      ensureEntry(
        lex.term.toUpperCase(),
        {
          term: lex.term,
          category: lex.category,
          expansions: lex.possibleExpansions,
          ambiguous: lex.ambiguous,
          meaningAr: lex.meanings.ar,
          meaningFr: lex.meanings.fr,
          meaningEn: lex.meanings.en,
          source: lex.scholarlySource,
        },
        s,
      );
    }

    for (const aiLex of s.lexiconEntries ?? []) {
      const k = (aiLex.normalized || aiLex.term).toUpperCase().trim();
      if (!k) continue;
      ensureEntry(
        k,
        {
          term: aiLex.term,
          category: aiLex.category,
          expansions: aiLex.linguisticPossibilities?.length
            ? aiLex.linguisticPossibilities
            : [aiLex.literalMeaning],
          ambiguous: aiLex.ambiguous,
          meaningAr: aiLex.explanationAr || aiLex.literalMeaning,
          meaningFr: aiLex.explanationFr || aiLex.literalMeaning,
          meaningEn: aiLex.explanationEn || aiLex.literalMeaning,
          source: aiLex.source || "AI Lexicon Entry (Needs scholarly verification)",
        },
        s,
      );
    }

    for (const abbr of s.epigraphicAbbreviations ?? []) {
      const k = abbr.abbr.toUpperCase().replace(/\./g, "").trim();
      if (!k) continue;
      ensureEntry(
        k,
        {
          term: abbr.abbr,
          category: "abbreviation",
          expansions: [abbr.expansion],
          ambiguous: false,
          meaningAr: abbr.expansion,
          meaningFr: abbr.expansion,
          meaningEn: abbr.expansion,
          source: "OCR Epigraphic Breakdown",
        },
        s,
      );
    }
  }

  return Array.from(rowMap.values()).sort(
    (a, b) => b.matchedSpecimenIds.length - a.matchedSpecimenIds.length || a.term.localeCompare(b.term),
  );
}

function mapEpistemicStatus(status?: EpistemicStatus): "explicit" | "deduction" | "hypothesis" {
  if (status === "explicit") return "explicit";
  if (status === "deduced") return "deduction";
  return "hypothesis";
}

function normalizeVerification(v: ComparisonSpecimenItem["verificationStatus"]): "verified" | "unverified" | "user_provided" {
  if (v === "verified") return "verified";
  if (v === "user_provided") return "user_provided";
  return "unverified";
}

export function buildHistoricalComparisonMatrix(
  specimens: ComparisonSpecimenItem[],
): HistoricalComparisonRow[] {
  const getEntityCells = (
    categories: string[],
    fallbackField?: (s: ComparisonSpecimenItem) => string | null | undefined,
    extraMilitary?: boolean,
  ): HistoricalMatrixCell[] => {
    return specimens.map((s) => {
      const entries: HistoricalMatrixCell["entries"] = [];
      const ver = normalizeVerification(s.verificationStatus);
      const sourceLabel =
        s.edcsId ||
        (s.sourceType === "upload" ? "Researcher Upload (Unverified)" : s.sourceType === "lab" ? "Lab Scan" : "Saved Archive");

      for (const ent of s.historicalEntities ?? []) {
        if (categories.includes(ent.category)) {
          entries.push({
            value: ent.name,
            source: ent.supportingRef || sourceLabel,
            epistemicTier: mapEpistemicStatus(ent.epistemicStatus),
            verificationStatus: ent.epistemicStatus === "explicit" && ver === "verified" ? "verified" : ver,
            evidenceExcerpt: ent.evidenceExcerpt,
          });
        }
      }

      if (extraMilitary) {
        const text = getSpecimenEffectiveText(s, "effective");
        const milTerms = extractLexiconMatchesForText(text).filter((m) => m.category === "military");
        for (const m of milTerms) {
          if (!entries.some((e) => e.value.toUpperCase() === m.term.toUpperCase())) {
            entries.push({
              value: `${m.term} (${m.possibleExpansions[0]})`,
              source: m.scholarlySource,
              epistemicTier: "explicit",
              verificationStatus: "verified",
            });
          }
        }
      }

      if (entries.length === 0 && fallbackField) {
        const val = fallbackField(s)?.trim();
        if (val) {
          entries.push({
            value: val,
            source: sourceLabel,
            epistemicTier: s.sourceType === "edcs" ? "explicit" : "deduction",
            verificationStatus: ver,
          });
        }
      }

      return {
        specimenId: s.slotId,
        specimenTitle: s.title,
        entries,
      };
    });
  };

  return [
    {
      domainKey: "site",
      labelAr: "الموقع الأثري",
      labelFr: "Site archéologique",
      labelEn: "Archaeological Site",
      cells: getEntityCells([], (s) => [s.site, s.region].filter(Boolean).join(" · ")),
    },
    {
      domainKey: "province",
      labelAr: "الولاية / المقاطعة التاريخية",
      labelFr: "Province / Région",
      labelEn: "Province / Region",
      cells: getEntityCells([], (s) => s.province || s.region),
    },
    {
      domainKey: "civilization",
      labelAr: "الحضارة / الوسط التاريخي",
      labelFr: "Civilisation / Horizon",
      labelEn: "Civilization / Horizon",
      cells: getEntityCells([], (s) => s.civilization),
    },
    {
      domainKey: "period",
      labelAr: "الفترة الزمنية الموثقة",
      labelFr: "Datation / Période",
      labelEn: "Documented Period",
      cells: getEntityCells([], (s) => s.period),
    },
    {
      domainKey: "language",
      labelAr: "اللغة ونظام الكتابة",
      labelFr: "Langue et écriture",
      labelEn: "Language & Script",
      cells: getEntityCells([], (s) => [s.languageDetected, s.scriptType].filter(Boolean).join(" / ")),
    },
    {
      domainKey: "persons",
      labelAr: "الأشخاص المذكورون",
      labelFr: "Personnes mentionnées",
      labelEn: "Persons Mentioned",
      cells: getEntityCells(["person"]),
    },
    {
      domainKey: "titles",
      labelAr: "الألقاب والوظائف",
      labelFr: "Titres et fonctions",
      labelEn: "Titles & Offices",
      cells: getEntityCells(["title", "office"]),
    },
    {
      domainKey: "deities",
      labelAr: "الآلهة / المعبودات",
      labelFr: "Divinités",
      labelEn: "Deities",
      cells: getEntityCells(["deity"]),
    },
    {
      domainKey: "places",
      labelAr: "الأماكن والمعالم",
      labelFr: "Lieux et monuments",
      labelEn: "Places & Monuments",
      cells: getEntityCells(["place", "monument"]),
    },
    {
      domainKey: "military",
      labelAr: "المؤسسات والوحدات العسكرية",
      labelFr: "Institutions & unités militaires",
      labelEn: "Institutions & Military Units",
      cells: getEntityCells(["affiliation"], undefined, true),
    },
    {
      domainKey: "formulas",
      labelAr: "الصيغ الدينية أو الرسمية",
      labelFr: "Formules religieuses / officielles",
      labelEn: "Religious / Official Formulas",
      cells: specimens.map((s) => {
        const text = getSpecimenEffectiveText(s, "effective");
        const formulas = extractLexiconMatchesForText(text).filter((m) => m.category === "formula");
        return {
          specimenId: s.slotId,
          specimenTitle: s.title,
          entries: formulas.map((f) => ({
            value: `${f.term} — ${f.possibleExpansions[0]}`,
            source: f.scholarlySource,
            epistemicTier: "explicit",
            verificationStatus: "verified",
          })),
        };
      }),
    },
    {
      domainKey: "context",
      labelAr: "السياق الأثري والملاحظات",
      labelFr: "Contexte archéologique",
      labelEn: "Archaeological Context",
      cells: getEntityCells(["event", "socioHistorical"], (s) => s.notes || (s.edcsId ? `EDCS Reference: ${s.edcsId}` : null)),
    },
  ];
}

function jaccardSet(a: Set<string>, b: Set<string>): number | null {
  const union = new Set([...a, ...b]);
  if (union.size === 0) return null;
  let inter = 0;
  for (const item of a) {
    if (b.has(item)) inter++;
  }
  return (inter / union.size) * 100;
}

function lcsLength(a: string[], b: string[]): number {
  const m = a.length;
  const n = b.length;
  if (m === 0 || n === 0) return 0;
  let prev = new Array<number>(n + 1).fill(0);
  let curr = new Array<number>(n + 1).fill(0);
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        curr[j] = prev[j - 1] + 1;
      } else {
        curr[j] = Math.max(prev[j], curr[j - 1]);
      }
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
    curr.fill(0);
  }
  return prev[n];
}

function meanPairwise(values: Array<number | null>): number | null {
  const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (valid.length === 0) return null;
  return Math.round(valid.reduce((s, v) => s + v, 0) / valid.length);
}

/**
 * Computes strictly separated, formula-transparent similarity metrics.
 * NEVER produces a single combined similarity percentage.
 */
export function computeSeparatedSimilarityMetrics(
  specimens: ComparisonSpecimenItem[],
  letterAnnotations: ComparisonLetterAnnotation[] = [],
): SeparatedSimilarityMetric[] {
  const wordSeqs = specimens.map((s) => normalizeLegibleWords(getSpecimenEffectiveText(s, "effective")));
  const wordSets = wordSeqs.map((seq) => new Set(seq));

  // 1. Lexical Overlap
  const lexicalPairs: Array<number | null> = [];
  for (let i = 0; i < specimens.length; i++) {
    for (let j = i + 1; j < specimens.length; j++) {
      if (wordSets[i].size > 0 && wordSets[j].size > 0) {
        lexicalPairs.push(jaccardSet(wordSets[i], wordSets[j]));
      }
    }
  }
  const lexicalScore = meanPairwise(lexicalPairs);

  // 2. Word Sequence Similarity (LCS)
  const seqPairs: Array<number | null> = [];
  for (let i = 0; i < specimens.length; i++) {
    for (let j = i + 1; j < specimens.length; j++) {
      if (wordSeqs[i].length > 0 && wordSeqs[j].length > 0) {
        const lcs = lcsLength(wordSeqs[i], wordSeqs[j]);
        seqPairs.push(((2 * lcs) / (wordSeqs[i].length + wordSeqs[j].length)) * 100);
      }
    }
  }
  const seqScore = meanPairwise(seqPairs);

  // 3. Abbreviation Overlap
  const abbrRows = compareAbbreviationsAcrossSpecimens(specimens);
  const abbrSets = specimens.map(
    (s) => new Set(abbrRows.filter((r) => r.matchedSpecimenIds.includes(s.slotId)).map((r) => r.term.toUpperCase())),
  );
  const abbrPairs: Array<number | null> = [];
  for (let i = 0; i < specimens.length; i++) {
    for (let j = i + 1; j < specimens.length; j++) {
      if (abbrSets[i].size > 0 && abbrSets[j].size > 0) {
        abbrPairs.push(jaccardSet(abbrSets[i], abbrSets[j]));
      }
    }
  }
  const abbrScore = meanPairwise(abbrPairs);

  // 4. Letter Morphology / Aspect-Ratio Similarity (ONLY when real OCR/manual boxes exist!)
  const ratioVectors = specimens.map((s) => {
    const map = new Map<string, number[]>();
    for (const tok of s.ocrTokens ?? []) {
      if (tok.box && tok.box.h > 0 && tok.box.w > 0) {
        const key = tok.text.trim().slice(0, 2).toUpperCase();
        if (key) {
          if (!map.has(key)) map.set(key, []);
          map.get(key)!.push(tok.box.w / tok.box.h);
        }
      }
    }
    for (const ann of letterAnnotations) {
      if (ann.slotId === s.slotId && ann.box.h > 0 && ann.box.w > 0) {
        const key = ann.letter.trim().toUpperCase();
        if (key) {
          if (!map.has(key)) map.set(key, []);
          map.get(key)!.push(ann.box.w / ann.box.h);
        }
      }
    }
    return map;
  });
  const specimensWithBoxes = ratioVectors.filter((m) => m.size > 0).length;
  const morphPairs: Array<number | null> = [];
  if (specimensWithBoxes >= 2) {
    for (let i = 0; i < specimens.length; i++) {
      for (let j = i + 1; j < specimens.length; j++) {
        if (ratioVectors[i].size === 0 || ratioVectors[j].size === 0) continue;
        const sharedKeys = Array.from(ratioVectors[i].keys()).filter((k) => ratioVectors[j].has(k));
        if (sharedKeys.length > 0) {
          const sims = sharedKeys.map((k) => {
            const a = ratioVectors[i].get(k)!.reduce((p, c) => p + c, 0) / ratioVectors[i].get(k)!.length;
            const b = ratioVectors[j].get(k)!.reduce((p, c) => p + c, 0) / ratioVectors[j].get(k)!.length;
            return Math.max(0, 1 - Math.abs(a - b) / Math.max(a, b)) * 100;
          });
          morphPairs.push(sims.reduce((p, c) => p + c, 0) / sims.length);
        }
      }
    }
  }
  const morphScore = meanPairwise(morphPairs);

  // 5. Epigraphic Line & Structural Similarity
  const lineCounts = specimens.map((s) => {
    const eff = getSpecimenEffectiveText(s, "effective");
    return eff ? eff.split(/\r?\n/).filter((l) => l.trim().length > 0).length : 0;
  });
  const structPairs: Array<number | null> = [];
  for (let i = 0; i < specimens.length; i++) {
    for (let j = i + 1; j < specimens.length; j++) {
      if (lineCounts[i] > 0 && lineCounts[j] > 0) {
        const lineRatio = (Math.min(lineCounts[i], lineCounts[j]) / Math.max(lineCounts[i], lineCounts[j])) * 100;
        const fA = new Set(extractLexiconMatchesForText(getSpecimenEffectiveText(specimens[i], "effective")).filter((m) => m.category === "formula").map((m) => m.term));
        const fB = new Set(extractLexiconMatchesForText(getSpecimenEffectiveText(specimens[j], "effective")).filter((m) => m.category === "formula").map((m) => m.term));
        const formulaRatio = fA.size > 0 && fB.size > 0 ? jaccardSet(fA, fB) : null;
        structPairs.push(formulaRatio !== null ? lineRatio * 0.6 + formulaRatio * 0.4 : lineRatio);
      }
    }
  }
  const structScore = meanPairwise(structPairs);

  // 6. Metadata Similarity (strictly ONLY over populated fields!)
  const metaPairs: Array<number | null> = [];
  for (let i = 0; i < specimens.length; i++) {
    for (let j = i + 1; j < specimens.length; j++) {
      const a = specimens[i];
      const b = specimens[j];
      const fields: Array<[string | null | undefined, string | null | undefined]> = [
        [a.site, b.site],
        [a.province || a.region, b.province || b.region],
        [a.period, b.period],
        [a.scriptType || a.civilization, b.scriptType || b.civilization],
      ];
      let comparable = 0;
      let matching = 0;
      for (const [va, vb] of fields) {
        if (va?.trim() && vb?.trim()) {
          comparable++;
          const na = va.trim().toLowerCase();
          const nb = vb.trim().toLowerCase();
          if (na === nb || na.includes(nb) || nb.includes(na)) matching++;
        }
      }
      if (comparable > 0) {
        metaPairs.push((matching / comparable) * 100);
      }
    }
  }
  const metaScore = meanPairwise(metaPairs);

  return [
    {
      key: "lexicalOverlap",
      score: lexicalScore,
      labelAr: "التشابه اللفظي (المعجمي)",
      labelFr: "Chevauchement lexical",
      labelEn: "Lexical Word Overlap",
      formulaDesc: "Jaccard(|A ∩ B| / |A ∪ B|) over normalized legible words excluding [---] lacunae.",
      formulaAr: "معامل جاكارد |A ∩ B| / |A ∪ B| على الكلمات المقروءة بعد استبعاد الفجوات [---].",
      formulaFr: "Indice de Jaccard |A ∩ B| / |A ∪ B| sur les mots lisibles normalisés (hors lacunes).",
      formulaEn: "Pairwise Jaccard |A ∩ B| / |A ∪ B| over normalized legible tokens excluding [---] gaps.",
      inputsUsed: {
        specimensWithText: wordSets.filter((s) => s.size > 0).length,
        totalUniqueWords: new Set(wordSeqs.flat()).size,
      },
      limitations: "Lexical overlap measures vocabulary reuse only and never proves shared author or origin.",
      limitationsAr: "يقيس اشتراك المفردات فقط؛ ولا يُثبت وحدة النقّاش أو المصدر أو التاريخ.",
      limitationsFr: "Mesure uniquement le vocabulaire partagé ; ne prouve ni même lapicide ni même origine.",
      limitationsEn: "Reflects shared Latin/epigraphic vocabulary only; standard Roman formulas naturally inflate overlap.",
      insufficientReasonAr: lexicalScore === null ? "يتطلب وجود نص مقروء في نقشين على الأقل." : undefined,
      insufficientReasonFr: lexicalScore === null ? "Nécessite du texte lisible dans au moins 2 inscriptions." : undefined,
      insufficientReasonEn: lexicalScore === null ? "Requires legible text in at least 2 inscriptions." : undefined,
    },
    {
      key: "sequenceOrder",
      score: seqScore,
      labelAr: "تشابه تسلسل الكلمات",
      labelFr: "Similarité de séquence",
      labelEn: "Word Sequence Similarity",
      formulaDesc: "2 * LCS(A, B) / (|A| + |B|) across ordered word tokens.",
      formulaAr: "أطول تسلسل مشترك مرتب 2 × LCS / (طول أ + طول ب) عبر الكلمات المتتالية.",
      formulaFr: "Plus longue sous-séquence commune 2 × LCS / (|A| + |B|) sur l'ordre des mots.",
      formulaEn: "Longest Common Subsequence ratio 2 * LCS(A, B) / (|A| + |B|) over ordered tokens.",
      inputsUsed: {
        specimensCompared: wordSeqs.filter((s) => s.length > 0).length,
        maxTokenLength: Math.max(0, ...wordSeqs.map((s) => s.length)),
      },
      limitations: "Formulaic honorifics (IMP CAES DIVI F) yield high sequence scores across unrelated monuments.",
      limitationsAr: "الصيغ الإمبراطورية والجنائزية القياسية ترفع تشابه التسلسل حتى بين نقوش متباعدة زمنياً.",
      limitationsFr: "Les titulatures officielles augmentent mécaniquement l'ordre des mots entre sites distincts.",
      limitationsEn: "Standard imperial/funerary titulatures produce high sequence scores across independent sites.",
      insufficientReasonAr: seqScore === null ? "يتطلب تسلسل كلمات في نقشين على الأقل." : undefined,
      insufficientReasonFr: seqScore === null ? "Nécessite des séquences de mots dans 2 inscriptions minimum." : undefined,
      insufficientReasonEn: seqScore === null ? "Requires token sequences in at least 2 inscriptions." : undefined,
    },
    {
      key: "abbreviationOverlap",
      score: abbrScore,
      labelAr: "تشابه الاختصارات الإبيغرافية",
      labelFr: "Chevauchement des sigles",
      labelEn: "Abbreviation Overlap",
      formulaDesc: "Jaccard(|AbbrA ∩ AbbrB| / |AbbrA ∪ AbbrB|) from detected corpus abbreviations.",
      formulaAr: "نسبة اشتراك الاختصارات الإبيغرافية المكتشفة في القاموس العلمي عبر النقوش.",
      formulaFr: "Jaccard sur les abréviations et sigles épigraphiques identifiés dans chaque texte.",
      formulaEn: "Jaccard ratio over recognized epigraphic abbreviations & corpus sigles per specimen.",
      inputsUsed: {
        totalRecognizedAbbreviations: abbrRows.length,
        specimensWithAbbreviations: abbrSets.filter((s) => s.size > 0).length,
      },
      limitations: "Shared sigles can conceal distinct regional expansions (polysemous abbreviations).",
      limitationsAr: "اشتراك رمز الاختصار (مثل P P أو F) لا يعني بالضرورة تطابق توسعه النحوي في النقشين.",
      limitationsFr: "Des sigles identiques peuvent recouvrir des développements différents selon le contexte.",
      limitationsEn: "Identical sigles may carry different grammatical expansions depending on monument context.",
      insufficientReasonAr: abbrScore === null ? "لم يُرصد عدد كافٍ من الاختصارات في نقشين." : undefined,
      insufficientReasonFr: abbrScore === null ? "Données d'abréviations insuffisantes sur 2 spécimens." : undefined,
      insufficientReasonEn: abbrScore === null ? "Insufficient abbreviation data across at least 2 specimens." : undefined,
    },
    {
      key: "letterMorphology",
      score: morphScore,
      labelAr: "التشابه الباليوغرافي لشكل الحروف",
      labelFr: "Morphologie des lettres",
      labelEn: "Letter Morphology Similarity",
      formulaDesc: "Mean 1 - |ratioA - ratioB|/max over real bounding-box w/h ratios of matching glyphs.",
      formulaAr: "مقارنة نسب أبعاد الحروف (العرض/الارتفاع) انطلاقاً من صناديق OCR الحقيقية أو التحديد اليدوي للباحث فقط.",
      formulaFr: "Comparaison des ratios largeur/hauteur des boîtes réelles OCR ou annotées manuellement.",
      formulaEn: "Comparison of real bounding-box aspect ratios (w/h) from OCR tokens or manual boxes only.",
      inputsUsed: {
        specimensWithBoxes,
        manualBoxesMarked: letterAnnotations.length,
      },
      limitations: "Perspective distortion and photography angles affect bounding-box aspect ratios; never proof of hand.",
      limitationsAr: "تؤثر زاوية التصوير والتشوه المنظوري على أبعاد الصناديق؛ لا يُعد قياساً حاسماً ليد النقّاش.",
      limitationsFr: "La perspective photographique altère les ratios ; ne prouve jamais l'identité du graveur.",
      limitationsEn: "Camera angle and perspective warp bounding-box ratios; does not identify individual stonecutters.",
      insufficientReasonAr:
        morphScore === null
          ? "بيانات غير كافية — يتطلب وجود إحداثيات حروف OCR أو تحديد مربعات حروف يدوياً على صورتين."
          : undefined,
      insufficientReasonFr:
        morphScore === null
          ? "Données insuffisantes — annotez des boîtes de lettres sur au moins 2 images."
          : undefined,
      insufficientReasonEn:
        morphScore === null
          ? "Insufficient data — requires real OCR token boxes or manual letter boxes on at least 2 specimens."
          : undefined,
    },
    {
      key: "structuralLayout",
      score: structScore,
      labelAr: "التشابه البنيوي والسطور",
      labelFr: "Structure et mise en page",
      labelEn: "Epigraphic Layout Similarity",
      formulaDesc: "60% min/max line-count ratio + 40% shared opening/closing formula tags.",
      formulaAr: "نسبة تقارب عدد الأسطر (60%) وتطابق الصيغ الافتتاحية والختامية المعيارية (40%).",
      formulaFr: "60 % ratio du nombre de lignes + 40 % formules d'ouverture/clôture partagées.",
      formulaEn: "60% line-count ratio min/max + 40% shared structural opening/closing formulas.",
      inputsUsed: {
        lineCounts: lineCounts.join(" / "),
      },
      limitations: "Broken or fragmented stones have artificially reduced line counts.",
      limitationsAr: "الكسر أو التآكل يغيّر عدد الأسطر المتبقية مقارنة باللوحة الأصلية الكاملة.",
      limitationsFr: "Les fragments incomplets faussent le décompte réel des lignes originelles.",
      limitationsEn: "Fragmentary or eroded monuments under-represent original complete line counts.",
      insufficientReasonAr: structScore === null ? "لا تتوفر سطور نصية كافية للمقارنة البنيوية." : undefined,
      insufficientReasonFr: structScore === null ? "Nombre de lignes insuffisant pour comparer la structure." : undefined,
      insufficientReasonEn: structScore === null ? "Insufficient line data for structural comparison." : undefined,
    },
    {
      key: "metadataSimilarity",
      score: metaScore,
      labelAr: "تشابه البيانات الوصفية والسياق",
      labelFr: "Similarité des métadonnées",
      labelEn: "Metadata Context Overlap",
      formulaDesc: "Exact/substring match ratio over populated fields ONLY (site, province, period, script).",
      formulaAr: "نسبة التطابق عبر الحقول الموثقة فعلياً فقط (الموقع، المقاطعة، الفترة، الخط) دون احتساب الحقول الفارغة.",
      formulaFr: "Ratio de correspondance calculé uniquement sur les métadonnées réellement renseignées.",
      formulaEn: "Match ratio strictly across non-empty documented fields (site, province, period, script).",
      inputsUsed: {
        comparablePairs: metaPairs.length,
      },
      limitations: "User-entered metadata may reflect preliminary guesses rather than verified excavation provenance.",
      limitationsAr: "قد تعتمد البيانات الوصفية على مدخلات أولية للباحث وليست كلها موثقة أثرياً.",
      limitationsFr: "Les métadonnées saisies par l'utilisateur peuvent être provisoires ou non vérifiées.",
      limitationsEn: "User-provided metadata may be preliminary; missing fields are excluded from denominator.",
      insufficientReasonAr: metaScore === null ? "لا توجد حقول وصفية موثقة مشتركة للمقارنة." : undefined,
      insufficientReasonFr: metaScore === null ? "Aucun champ de métadonnées renseigné en commun." : undefined,
      insufficientReasonEn: metaScore === null ? "No comparable populated metadata fields available." : undefined,
    },
  ];
}
