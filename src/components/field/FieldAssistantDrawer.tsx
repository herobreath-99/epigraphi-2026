import { useState } from "react";
import { Bot, Loader2, ShieldAlert, Sparkles } from "lucide-react";
import {
  askFieldDocumentationAssistant,
  type FieldAssistantSuggestion,
} from "@/lib/epigraphiApi";
import { useLanguage } from "@/i18n/LanguageContext";
import { toast } from "sonner";

interface FieldAssistantDrawerProps {
  fieldContext: Record<string, unknown>;
  onApplyDraftDescription: (draft: string) => void;
}

const FieldAssistantDrawer = ({
  fieldContext,
  onApplyDraftDescription,
}: FieldAssistantDrawerProps) => {
  const { lang } = useLanguage();
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [suggestion, setSuggestion] = useState<FieldAssistantSuggestion | null>(null);

  const runAssistant = async (customPrompt?: string) => {
    setLoading(true);
    try {
      const res = await askFieldDocumentationAssistant({
        language: lang,
        question: customPrompt ?? question,
        fieldRecord: fieldContext,
      });
      setSuggestion(res.suggestion);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Field Assistant unavailable");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="epigraphi-glass p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
            <Bot className="w-4 h-4 text-[#FFD36B]" />
            <span>{lang === "ar" ? "المساعد الميداني الذكي" : "Smart Field Assistant"}</span>
          </h3>
          <p className="text-[11px] text-[#B5A58E]">
            {lang === "ar"
              ? "يساعدك في صياغة الوصف واقتراح زوايا التصوير واكتشاف الحقول الناقصة دون الجزم بالتأريخ."
              : "Drafts descriptions, suggests photo angles, and spots missing fields without fabricating certainty."}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void runAssistant()}
          disabled={loading}
          className="gold-cta min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          <span>{lang === "ar" ? "مراجعة المسودة ميدانياً" : "Review Field Draft"}</span>
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={
            lang === "ar"
              ? "اسأل عن زاوية التصوير، توثيق الحروف المتآكلة، أو مراجعة الوصف..."
              : "Ask about photo angles, eroded glyph logging, or draft checks..."
          }
          className="flex-1 h-11 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 px-3 text-xs text-[#FFF8E9]"
        />
        <button
          type="button"
          onClick={() => void runAssistant(question)}
          disabled={loading || !question.trim()}
          className="epigraphi-btn-secondary min-h-[44px] px-4 text-xs disabled:opacity-45"
        >
          {lang === "ar" ? "إرسال السؤال" : "Ask Assistant"}
        </button>
      </div>

      {suggestion && (
        <div className="rounded-xl bg-[#0B0908]/85 border border-amber-500/35 p-3.5 space-y-3 text-xs">
          <div className="flex items-center gap-2 text-amber-300 font-semibold">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{suggestion.epistemicTag}</span>
          </div>
          <p className="text-[11px] text-[#B5A58E]">{suggestion.disclaimer}</p>

          {suggestion.directAnswer && (
            <p className="text-[#FFF8E9] leading-relaxed">{suggestion.directAnswer}</p>
          )}

          {suggestion.physicalDescriptionDraft && (
            <div className="rounded-lg bg-[#140F0C] border border-[#D5A644]/25 p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[#F3DDAA]">
                  {lang === "ar" ? "مسودة وصف فيزيائي مقترحة:" : "Tentative Description Draft:"}
                </span>
                <button
                  type="button"
                  onClick={() => onApplyDraftDescription(suggestion.physicalDescriptionDraft)}
                  className="text-[11px] text-[#FFD36B] underline font-semibold"
                >
                  {lang === "ar" ? "تطبيق في الحقل" : "Apply Draft"}
                </button>
              </div>
              <p className="text-[#FFF8E9]">{suggestion.physicalDescriptionDraft}</p>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {suggestion.missingFields.length > 0 && (
              <div className="space-y-1">
                <p className="font-semibold text-[#F3DDAA]">
                  {lang === "ar" ? "حقول ناقصة مقترح استكمالها:" : "Suggested Missing Fields:"}
                </p>
                <ul className="list-disc ps-4 text-[#B5A58E] space-y-0.5">
                  {suggestion.missingFields.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {suggestion.cameraTips.length > 0 && (
              <div className="space-y-1">
                <p className="font-semibold text-[#F3DDAA]">
                  {lang === "ar" ? "نصائح زوايا التصوير:" : "Suggested Camera Angles:"}
                </p>
                <ul className="list-disc ps-4 text-[#B5A58E] space-y-0.5">
                  {suggestion.cameraTips.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {suggestion.researchQuestions.length > 0 && (
            <div className="space-y-1">
              <p className="font-semibold text-[#F3DDAA]">
                {lang === "ar" ? "أسئلة بحثية مقترحة للمرحلة المخبرية:" : "Research Questions for Lab Stage:"}
              </p>
              <ul className="list-disc ps-4 text-[#B5A58E] space-y-0.5">
                {suggestion.researchQuestions.map((q, i) => (
                  <li key={i}>{q}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default FieldAssistantDrawer;
