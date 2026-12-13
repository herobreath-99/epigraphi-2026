import { useEffect, useState } from "react";
import { Languages, Copy, Check, AlertTriangle, Lock } from "lucide-react";
import type { TranslationLayerSet, TranslationTiers } from "@/lib/firestoreStore";
import type { Language } from "@/i18n/translations";

interface Props {
  lang: Language;
  originalText: string;
  baseTranslation?: { ar?: string; fr?: string; en?: string };
  literalTranslation?: { ar?: string; fr?: string; en?: string };
  interpretiveTranslation?: { ar?: string; fr?: string; en?: string };
  translationNotes?: { ar?: string; fr?: string; en?: string };
  translationTiers?: TranslationTiers;
  onCopy: (text: string, key: string) => void;
  copiedKey: string | null;
}

const LANG_META: Record<"ar" | "fr" | "en", { title: string; dir: "rtl" | "ltr" }> = {
  ar: { title: "العربية (Arabic)", dir: "rtl" },
  fr: { title: "Français (French)", dir: "ltr" },
  en: { title: "English", dir: "ltr" },
};

export default function MultilingualTranslationPanel({
  lang,
  originalText,
  baseTranslation,
  literalTranslation,
  interpretiveTranslation,
  translationNotes,
  translationTiers,
  onCopy,
  copiedKey,
}: Props) {
  const [selectedLang, setSelectedLang] = useState<"ar" | "fr" | "en">(lang);

  useEffect(() => {
    setSelectedLang(lang);
  }, [lang]);

  const hasLostSegments = /\[[-.\s?]+\]|\[\.{2,}\]/.test(originalText);
  const hasRestoredBrackets = /\[[^[\]\-\s]+\]/.test(originalText);

  const getLayerFor = (code: "ar" | "fr" | "en"): TranslationLayerSet | null => {
    const tier = translationTiers?.[code];
    const lit = literalTranslation?.[code]?.trim();
    const interp = interpretiveTranslation?.[code]?.trim();
    const fallbackMain = baseTranslation?.[code]?.trim();
    const fallbackNote = translationNotes?.[code]?.trim();

    if (tier && (tier.literal || tier.linguistic || tier.interpretive)) {
      return {
        ...tier,
        literal: tier.literal || lit || "",
        interpretive: tier.interpretive || interp || "",
      };
    }
    if (lit || interp || fallbackMain) {
      return {
        literal: lit || "",
        linguistic: fallbackMain || interp || "",
        interpretive: interp || "",
        translatorNotes: fallbackNote || undefined,
        alternativeReadings: [],
        uncertaintyFlags: [],
      };
    }
    return null;
  };

  const activeLayer = getLayerFor(selectedLang);
  const meta = LANG_META[selectedLang];

  return (
    <div className="space-y-4">
      {/* Preserved Original Text Reminder + Missing Glyphs Warning */}
      <div className="epigraphi-glass p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#F3DDAA] flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-[#D5A644]" />
            <span>
              {lang === "ar"
                ? "النص الأصلي المرجعي للترجمة (غير مترجم)"
                : lang === "fr"
                ? "Texte source original (non altéré)"
                : "Source Epigraphic Text (Untouched)"}
            </span>
          </span>
        </div>
        <div
          className="rounded-xl bg-[#0B0908]/90 border border-[#D5A644]/20 px-3.5 py-2.5 font-mono text-xs sm:text-sm text-[#FFF8E9] whitespace-pre-wrap"
          dir="ltr"
        >
          {originalText || "—"}
        </div>

        {(hasLostSegments || hasRestoredBrackets) && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 px-3 py-2 text-[11px] text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <span>
              {lang === "ar"
                ? "تنبيه: توجد أجزاء مفقودة [---] أو مستعادة بين معقوفين [abc] في النص الأصلي؛ تُعلَّم في الترجمة كفجوات أو استعادات غير قطعية."
                : lang === "fr"
                ? "Attention : des lacunes [---] ou restitutions [abc] figurent dans l'original ; elles restent signalées comme incertaines dans la traduction."
                : "Notice: The inscription contains lost spans [---] or restorations [abc]; these remain explicitly flagged rather than translated as confirmed words."}
            </span>
          </div>
        )}
      </div>

      {/* Language Switcher + 5-Layer Scholarly Translation Panel */}
      <div className="epigraphi-glass-gold p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-[#FFD36B] flex items-center gap-2">
            <Languages className="w-4 h-4" />
            <span>
              {lang === "ar"
                ? "الترجمة العلمية متعددة الطبقات (العربية · الفرنسية · الإنجليزية)"
                : lang === "fr"
                ? "Traduction Scientifique Multi-Niveaux (AR · FR · EN)"
                : "Multi-Tier Scholarly Translation (AR · FR · EN)"}
            </span>
          </h3>

          <div className="inline-flex rounded-xl bg-[#0B0908] border border-[#D5A644]/25 p-1">
            {(["ar", "fr", "en"] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setSelectedLang(code)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                  selectedLang === code
                    ? "bg-gradient-to-r from-[#F3DDAA] to-[#D5A644] text-[#0B0908]"
                    : "text-[#B5A58E] hover:text-[#FFF8E9]"
                }`}
              >
                {code.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        {!activeLayer ? (
          <div className="rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/75 p-4 text-xs text-[#B5A58E]">
            {lang === "ar"
              ? "لا تتوفر ترجمة مفصلة لهذه اللغة بعد. اضغط «إعادة التحليل بعد التعديل» من تبويب القراءة لتوليد الطبقات الخمس."
              : "No translation data available for this language yet."}
          </div>
        ) : (
          <div className="space-y-3" dir={meta.dir}>
            {activeLayer.literal && (
              <div className="rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 p-3.5 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#D5A644]">
                  <span>
                    {selectedLang === "ar"
                      ? "1. النقل الحرفي (التقيد بالبنية الأصلية)"
                      : selectedLang === "fr"
                      ? "1. Traduction littérale (calque épigraphique)"
                      : "1. Literal Epigraphic Rendering"}
                  </span>
                  <button
                    type="button"
                    onClick={() => onCopy(activeLayer.literal, `lit-${selectedLang}`)}
                    className="text-[#B5A58E] hover:text-[#FFD36B]"
                  >
                    {copiedKey === `lit-${selectedLang}` ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <p className="text-xs sm:text-sm text-[#FFF8E9] leading-relaxed whitespace-pre-wrap">{activeLayer.literal}</p>
              </div>
            )}

            {activeLayer.linguistic && (
              <div className="rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/30 p-3.5 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#FFD36B]">
                  <span>
                    {selectedLang === "ar"
                      ? "2. الترجمة اللغوية الأكاديمية"
                      : selectedLang === "fr"
                      ? "2. Traduction linguistique"
                      : "2. Linguistic Translation"}
                  </span>
                  <button
                    type="button"
                    onClick={() => onCopy(activeLayer.linguistic, `ling-${selectedLang}`)}
                    className="text-[#B5A58E] hover:text-[#FFD36B]"
                  >
                    {copiedKey === `ling-${selectedLang}` ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <p className="text-xs sm:text-sm text-[#FFF8E9] leading-relaxed whitespace-pre-wrap">{activeLayer.linguistic}</p>
              </div>
            )}

            {activeLayer.interpretive && (
              <div className="rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 p-3.5 space-y-1">
                <span className="text-[11px] font-bold text-[#F3DDAA] block">
                  {selectedLang === "ar"
                    ? "3. الترجمة التفسيرية السياقية"
                    : selectedLang === "fr"
                    ? "3. Traduction interprétative (contextuelle)"
                    : "3. Contextual / Interpretive Translation"}
                </span>
                <p className="text-xs sm:text-sm text-[#E4D5BD] leading-relaxed whitespace-pre-wrap">{activeLayer.interpretive}</p>
              </div>
            )}

            {activeLayer.translatorNotes && (
              <div className="rounded-xl bg-[#1B120D]/80 border border-[#D5A644]/20 p-3.5 space-y-1">
                <span className="text-[11px] font-bold text-[#D5A644] block">
                  {selectedLang === "ar"
                    ? "4. ملاحظات المترجم العلمية"
                    : selectedLang === "fr"
                    ? "4. Notes du traducteur"
                    : "4. Translator Notes"}
                </span>
                <p className="text-xs text-[#F3DDAA] leading-relaxed whitespace-pre-wrap">{activeLayer.translatorNotes}</p>
              </div>
            )}

            {activeLayer.alternativeReadings && activeLayer.alternativeReadings.length > 0 && (
              <div className="rounded-xl bg-[#1B120D]/80 border border-amber-500/25 p-3.5 space-y-1.5">
                <span className="text-[11px] font-bold text-amber-300 block">
                  {selectedLang === "ar"
                    ? "5. القراءات والترجمات البديلة المحتملة"
                    : selectedLang === "fr"
                    ? "5. Lectures alternatives possibles"
                    : "5. Alternative Scholarly Readings"}
                </span>
                <ul className="space-y-1 text-xs text-[#FFF8E9] list-disc list-inside">
                  {activeLayer.alternativeReadings.map((alt, i) => (
                    <li key={i}>{alt}</li>
                  ))}
                </ul>
              </div>
            )}

            {activeLayer.uncertaintyFlags && activeLayer.uncertaintyFlags.length > 0 && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 p-3 text-xs text-amber-200 space-y-1">
                <span className="font-bold block">
                  {selectedLang === "ar" ? "عبارات ذات قراءة غير مؤكدة:" : "Uncertain Spans Flagged:"}
                </span>
                <ul className="list-disc list-inside space-y-0.5">
                  {activeLayer.uncertaintyFlags.map((flag, i) => (
                    <li key={i}>{flag}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Synchronized Compact Trilingual Summary Matrix */}
      <div className="grid md:grid-cols-3 gap-3">
        {(["ar", "fr", "en"] as const).map((code) => {
          const item = getLayerFor(code);
          const text = item?.linguistic || item?.literal || baseTranslation?.[code] || "—";
          return (
            <div
              key={code}
              className="epigraphi-glass p-3.5 space-y-1.5"
              dir={code === "ar" ? "rtl" : "ltr"}
            >
              <div className="flex items-center justify-between text-[11px] font-bold text-[#D5A644]">
                <span>{LANG_META[code].title}</span>
                <button type="button" onClick={() => onCopy(text, `sync-${code}`)}>
                  {copiedKey === `sync-${code}` ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
              <p className="text-xs text-[#F3DDAA] leading-relaxed">{text}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
