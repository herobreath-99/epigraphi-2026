import { useCallback, useMemo, useState } from "react";
import { BookOpen, AlertTriangle, Search, Sparkles } from "lucide-react";
import {
  EPIGRAPHIC_LEXICON,
  extractLexiconMatchesForText,
  lookupEpigraphicTerm,
} from "@/data/epigraphicLexicon";
import type { LexiconTermAnalysis } from "@/lib/firestoreStore";
import type { Language } from "@/i18n/translations";

interface Props {
  lang: Language;
  activeText: string;
  aiLexiconEntries?: LexiconTermAnalysis[];
}

export default function InteractiveLexiconPanel({ lang, activeText, aiLexiconEntries = [] }: Props) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  // Tokenize text so clicking any word/abbreviation opens real lexicon analysis
  const clickableTokens = useMemo(() => {
    const rawParts = activeText
      .replace(/\[[^\]]*\]/g, (m) => ` ${m} `)
      .split(/[\s·•/|]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !/^\[[-.\s?]*\]$/.test(s));
    return [...new Set(rawParts)].slice(0, 48);
  }, [activeText]);

  const localMatchedPhrases = useMemo(() => extractLexiconMatchesForText(activeText), [activeText]);

  // Build unified map of clickable tokens -> LexiconTermAnalysis
  const unifiedLookup = useMemo(() => {
    const map = new Map<string, LexiconTermAnalysis>();

    for (const item of aiLexiconEntries) {
      map.set(item.term.toUpperCase(), item);
      if (item.normalized) map.set(item.normalized.toUpperCase(), item);
    }

    for (const lex of localMatchedPhrases) {
      const key = lex.term.toUpperCase();
      if (!map.has(key)) {
        map.set(key, {
          term: lex.term,
          normalized: lex.possibleExpansions[0],
          category: lex.category,
          literalMeaning: lex.meanings[lang],
          linguisticPossibilities: lex.possibleExpansions,
          ambiguous: lex.ambiguous,
          grammaticalType: lex.grammaticalRole[lang],
          explanationAr: lex.contextNote.ar,
          explanationFr: lex.contextNote.fr,
          explanationEn: lex.contextNote.en,
          contextExcerpt: activeText.slice(0, 140),
          source: lex.scholarlySource,
        });
      }
    }

    return map;
  }, [aiLexiconEntries, localMatchedPhrases, lang, activeText]);

  const inspectToken = useCallback(
    (rawToken: string): LexiconTermAnalysis | null => {
      const clean = rawToken.replace(/[[\]()<>?!.,:;/"'`]/g, "").trim().toUpperCase();
      if (!clean) return null;

      if (unifiedLookup.has(clean)) return unifiedLookup.get(clean)!;
      for (const entry of aiLexiconEntries) {
        if (entry.term.toUpperCase() === clean || clean.includes(entry.term.toUpperCase())) {
          return entry;
        }
      }

      const staticHit = lookupEpigraphicTerm(clean);
      if (staticHit) {
        return {
          term: staticHit.term,
          normalized: staticHit.possibleExpansions[0],
          category: staticHit.category,
          literalMeaning: staticHit.meanings[lang],
          linguisticPossibilities: staticHit.possibleExpansions,
          ambiguous: staticHit.ambiguous,
          grammaticalType: staticHit.grammaticalRole[lang],
          explanationAr: staticHit.contextNote.ar,
          explanationFr: staticHit.contextNote.fr,
          explanationEn: staticHit.contextNote.en,
          contextExcerpt: rawToken,
          source: staticHit.scholarlySource,
        };
      }

      return null;
    },
    [unifiedLookup, aiLexiconEntries, lang],
  );

  const activeEntry = useMemo(() => {
    if (selectedKey) {
      const hit = inspectToken(selectedKey);
      if (hit) return hit;
    }
    const firstAi = aiLexiconEntries[0];
    if (firstAi) return firstAi;
    if (localMatchedPhrases[0]) {
      return inspectToken(localMatchedPhrases[0].term);
    }
    return null;
  }, [selectedKey, aiLexiconEntries, localMatchedPhrases, inspectToken]);

  const filteredGlossary = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = EPIGRAPHIC_LEXICON.filter((item) => {
      if (!q) return true;
      return (
        item.term.toLowerCase().includes(q) ||
        item.possibleExpansions.some((e) => e.toLowerCase().includes(q)) ||
        item.meanings[lang].toLowerCase().includes(q)
      );
    });
    return list.slice(0, 12);
  }, [searchQuery, lang]);

  return (
    <div className="epigraphi-glass p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#FFD36B]" />
            <span>
              {lang === "ar"
                ? "القاموس النقوشي والأثري التفاعلي"
                : lang === "fr"
                ? "Lexique Épigraphique & Archéologique Interactif"
                : "Interactive Epigraphic & Archaeological Lexicon"}
            </span>
          </h3>
          <p className="text-[11px] text-[#B5A58E]">
            {lang === "ar"
              ? "انقر على أي كلمة أو اختصار لعرض المعنى والاحتمالات اللغوية والسياق والمصدر العلمي."
              : lang === "fr"
              ? "Cliquez sur un mot ou sigle pour explorer sens, développements possibles, contexte et source."
              : "Click any inscription token or abbreviation to inspect meaning, alternative expansions, and source."}
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[#B5A58E] absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={lang === "ar" ? "ابحث في المعجم (IMP, LEG, D M S)..." : "Search lexicon (IMP, LEG III, COS)..."}
            className="w-full h-9 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 ps-8 pe-3 text-xs text-[#FFF8E9] placeholder:text-[#B5A58E]/60 focus:outline-none focus:border-[#FFD36B]"
          />
        </div>
      </div>

      {/* Clickable Tokens Bar from Active Inscription */}
      {clickableTokens.length > 0 && (
        <div className="space-y-1.5">
          <span className="text-[11px] font-semibold text-[#D5A644] block">
            {lang === "ar" ? "كلمات واختصارات النقش الحالي:" : "Tokens in active reading:"}
          </span>
          <div className="flex flex-wrap gap-1.5" dir="ltr">
            {clickableTokens.map((tok) => {
              const hit = inspectToken(tok);
              const isSelected = selectedKey?.toUpperCase() === tok.toUpperCase();
              return (
                <button
                  key={tok}
                  type="button"
                  onClick={() => setSelectedKey(tok)}
                  className={`px-2.5 py-1 rounded-lg border font-mono text-xs transition-all ${
                    isSelected
                      ? "border-[#FFD36B] bg-[#FFD36B]/20 text-[#FFD36B] font-bold"
                      : hit
                      ? hit.ambiguous
                        ? "border-amber-400/45 bg-amber-500/10 text-amber-200 hover:border-[#FFD36B]"
                        : "border-[#D5A644]/40 bg-[#1B120D]/90 text-[#F3DDAA] hover:border-[#FFD36B]"
                      : "border-[#D5A644]/15 bg-[#0B0908]/70 text-[#B5A58E] hover:text-[#FFF8E9]"
                  }`}
                >
                  {tok}
                  {hit?.ambiguous && <span className="ms-1 text-[10px] text-amber-300">?</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Selected Term Scientific Detail Card */}
      <div className="grid lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 rounded-2xl bg-[#0B0908]/90 border border-[#D5A644]/30 p-4 space-y-3">
          {activeEntry ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D5A644]/15 pb-2.5">
                <div>
                  <span className="font-mono text-lg font-bold text-[#FFD36B]" dir="ltr">
                    {activeEntry.term}
                  </span>
                  {activeEntry.normalized && (
                    <span className="ms-2 font-mono text-xs text-[#B5A58E]" dir="ltr">
                      → {activeEntry.normalized}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-[10px] font-semibold">
                  <span className="px-2 py-0.5 rounded-md border border-[#D5A644]/30 bg-[#1B120D] text-[#F3DDAA] uppercase">
                    {activeEntry.category}
                  </span>
                  {activeEntry.ambiguous && (
                    <span className="px-2 py-0.5 rounded-md border border-amber-500/45 bg-amber-500/15 text-amber-200 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      <span>
                        {lang === "ar" ? "توسيع محتمل" : lang === "fr" ? "Polysémique" : "Multiple Expansions"}
                      </span>
                    </span>
                  )}
                </div>
              </div>

              {activeEntry.ambiguous && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-950/30 px-3 py-2 text-[11px] text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <span>
                    {lang === "ar"
                      ? "تنبيه منهجي: لهذا الاختصار أكثر من توسيع ممكن لغوياً في الإبيغرافيا؛ لا يجوز تقديم احتمال واحد كحقيقة محسومة دون قرينة نحوية حاسمة."
                      : lang === "fr"
                      ? "Avertissement : ce sigle admet plusieurs développements ; aucune expansion ne doit être présentée comme certaine sans preuve syntaxique."
                      : "Methodological caution: this abbreviation supports multiple valid expansions and must not be presented as a single settled reading without syntactic proof."}
                  </span>
                </div>
              )}

              <div className="space-y-1">
                <span className="text-[10px] font-bold text-[#D5A644] uppercase">
                  {lang === "ar" ? "المعنى والدلالة" : lang === "fr" ? "Sens & Définition" : "Meaning"}
                </span>
                <p className="text-xs sm:text-sm text-[#FFF8E9] leading-relaxed">{activeEntry.literalMeaning}</p>
              </div>

              {activeEntry.linguisticPossibilities.length > 0 && (
                <div className="space-y-1">
                  <span className="text-[10px] font-bold text-[#D5A644] uppercase">
                    {lang === "ar" ? "الاحتمالات اللغوية والموسّعات" : "Possible Linguistic Expansions"}
                  </span>
                  <ul className="space-y-1 text-xs text-[#F3DDAA] list-disc list-inside" dir="ltr">
                    {activeEntry.linguisticPossibilities.map((p, i) => (
                      <li key={i} className="font-mono">
                        {p}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-2.5 pt-1 text-xs">
                {activeEntry.grammaticalType && (
                  <div className="rounded-xl bg-[#1B120D]/80 border border-[#D5A644]/15 p-2.5">
                    <span className="text-[10px] text-[#B5A58E] block">
                      {lang === "ar" ? "النوع النحوي / النقوشي" : "Epigraphic Type"}
                    </span>
                    <span className="text-[#FFF8E9] font-medium">{activeEntry.grammaticalType}</span>
                  </div>
                )}
                {activeEntry.contextExcerpt && (
                  <div className="rounded-xl bg-[#1B120D]/80 border border-[#D5A644]/15 p-2.5">
                    <span className="text-[10px] text-[#B5A58E] block">
                      {lang === "ar" ? "سياق الورود" : "Context"}
                    </span>
                    <span className="font-mono text-[#F3DDAA] truncate block" dir="ltr">
                      {activeEntry.contextExcerpt}
                    </span>
                  </div>
                )}
              </div>

              {(activeEntry.explanationAr || activeEntry.explanationFr || activeEntry.explanationEn) && (
                <p className="text-xs text-[#E4D5BD] leading-relaxed border-t border-[#D5A644]/15 pt-2">
                  {lang === "ar"
                    ? activeEntry.explanationAr || activeEntry.explanationEn
                    : lang === "fr"
                    ? activeEntry.explanationFr || activeEntry.explanationEn
                    : activeEntry.explanationEn || activeEntry.explanationAr}
                </p>
              )}

              {activeEntry.source && (
                <p className="text-[11px] font-mono text-[#B5A58E]">
                  <span className="text-[#D5A644]">{lang === "ar" ? "المصدر المرجعي: " : "Reference: "}</span>
                  {activeEntry.source}
                </p>
              )}
            </>
          ) : selectedKey ? (
            <div className="space-y-2 text-xs text-[#B5A58E]">
              <p className="font-mono text-sm font-bold text-[#F3DDAA]">{selectedKey}</p>
              <p>
                {lang === "ar"
                  ? "لا يوجد مدخل معجمي مطابق لهذا الرمز محلياً بعد. استخدم «إعادة التحليل بعد التعديل» للحصول على تفكيك صرفي وتاريخي موثق لهذا السطر."
                  : "No local lexicon entry for this specific token yet. Run 'Re-analyze After Edit' to inspect morphology and onomastics."}
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-[#B5A58E] py-4">
              <Sparkles className="w-4 h-4 text-[#D5A644]" />
              <span>
                {lang === "ar"
                  ? "اختر كلمة من النص أعلاه أو من القاموس المرجعي للاطلاع على التفصيل."
                  : "Select a token above or from the reference glossary to inspect scholarly notes."}
              </span>
            </div>
          )}
        </div>

        {/* Standard Epigraphic Reference Directory */}
        <div className="lg:col-span-5 rounded-2xl bg-[#0B0908]/75 border border-[#D5A644]/20 p-3 space-y-2 max-h-80 overflow-y-auto">
          <p className="text-[11px] font-bold text-[#D5A644]">
            {lang === "ar" ? "مرجع الاختصارات والمصطلحات المغاربية" : "North African Epigraphic Reference Index"}
          </p>
          <div className="divide-y divide-[#D5A644]/12">
            {filteredGlossary.map((item) => (
              <button
                key={item.term}
                type="button"
                onClick={() => setSelectedKey(item.term)}
                className="w-full text-start py-2 px-1.5 hover:bg-[#1B120D]/80 rounded-lg transition-colors flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <span className="font-mono text-xs font-bold text-[#FFD36B]">{item.term}</span>
                  <p className="text-[11px] text-[#E4D5BD] line-clamp-1">{item.possibleExpansions[0]}</p>
                </div>
                <span className="text-[10px] text-[#B5A58E] shrink-0 uppercase">{item.category}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
