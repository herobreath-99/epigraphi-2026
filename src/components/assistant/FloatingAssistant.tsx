import { useState, useRef, useEffect, useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Bot,
  Send,
  X,
  Maximize2,
  MapPin,
  Sparkles,
  Loader2,
  AlertCircle,
  RotateCcw,
  Copy,
  Check,
  Trash2,
  BookOpen,
  ExternalLink,
  Compass,
} from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import {
  askEpigraphiAssistant,
  askEpigraphiAiStructured,
  type AssistantChatMessage,
} from "@/lib/epigraphiApi";
import { useAssistantContext, detectRouteContextType } from "@/contexts/AssistantContext";
import { retrieveLocalRagSnippets } from "@/lib/epigraphiAiRag";
import { sites } from "@/data/sites";
import { toast } from "sonner";
import { AnimatePresence, motion } from "framer-motion";
import type { RagCitationItem } from "@/lib/phase7Store";
import { LUXURY_EASE } from "@/components/layout/PageTransition";

export interface FloatingChatEntry extends AssistantChatMessage {
  suggestedSiteId?: string | null;
  followUps?: string[];
  citations?: RagCitationItem[];
  epistemicClassification?: string;
  isError?: boolean;
  retryPrompt?: string;
}

interface FloatingAssistantProps {
  activeScanContext?: Record<string, unknown> | null;
}

const FloatingAssistant = ({ activeScanContext = null }: FloatingAssistantProps) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { lang, dir, t } = useLanguage();
  const { pageContext } = useAssistantContext();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [streamingReply, setStreamingReply] = useState("");
  const [messages, setMessages] = useState<FloatingChatEntry[]>([]);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [selectedTool, setSelectedTool] = useState<string>("chat");
  const scrollRef = useRef<HTMLDivElement>(null);

  const routeContextType = pageContext?.contextType ?? detectRouteContextType(pathname);

  const mergedContext = useMemo(() => {
    if (!activeScanContext && !pageContext) return null;
    return {
      ...(activeScanContext ?? {}),
      ...(pageContext
        ? {
            contextType: pageContext.contextType,
            refId: pageContext.refId ?? undefined,
            title: pageContext.title ?? undefined,
            site: pageContext.site ?? undefined,
            scriptType: pageContext.scriptType ?? undefined,
            transcription: pageContext.transcription ?? undefined,
            translation: pageContext.translation ?? undefined,
            ...(pageContext.extra ?? {}),
          }
        : {}),
    } as Record<string, unknown>;
  }, [activeScanContext, pageContext]);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, streamingReply, open]);

  const starterPrompts = useMemo(() => {
    if (routeContextType === "lab") {
      return lang === "ar"
        ? [
            "اقترح إعدادات CLAHE والعتبة المناسبة لنقش حجري متآكل",
            "اشرح كيفية تمييز الفجوات [---] عن الحروف المؤكدة في المختبر",
            "كيف أجهز صورة نقش لتمريرها للـ OCR بأعلى دقة؟",
          ]
        : lang === "fr"
        ? [
            "Quels réglages CLAHE/seuillage pour une pierre érodée ?",
            "Comment marquer les lacunes [---] vs lettres sûres ?",
            "Comment optimiser le cadrage avant OCR ?",
          ]
        : [
            "Suggest CLAHE and thresholding settings for weathered stone",
            "How do I separate [---] lacunae from confirmed glyphs?",
            "Best preparation before running line OCR?",
          ];
    }
    if (routeContextType === "results" || routeContextType === "passport") {
      return lang === "ar"
        ? [
            "اشرح الاختصارات اللاتينية في هذا النقش ووسّعها باحتمالاتها",
            "ميّز في هذا التحليل بين الحقائق المؤكدة والفرضيات",
            "ابحث عن مراجع EDCS وموازيات علمية لهذه القراءة",
          ]
        : lang === "fr"
        ? [
            "Développez les sigles épigraphiques de cette inscription",
            "Distinguez faits confirmés et hypothèses dans ce rapport",
            "Trouvez des notices EDCS parallèles à cette lecture",
          ]
        : [
            "Expand all epigraphic abbreviations in this inscription",
            "Separate confirmed facts from scholarly hypotheses here",
            "Search EDCS parallels and verify bibliography",
          ];
    }
    if (routeContextType === "compare") {
      return lang === "ar"
        ? [
            "قارن منهجياً بين القراءتين واذكر حدود التشابه النصي",
            "هل الصيغ المشتركة تكفي لإثبات نفس الورشة أو التاريخ؟",
            "اقترح أسئلة بحثية لاختبار العلاقة بين النقشين",
          ]
        : [
            "Compare these two readings and state limits of textual similarity",
            "Do shared formulas prove identical workshop or date?",
            "Generate research questions to test the relationship",
          ];
    }
    if (routeContextType === "atlas" || routeContextType === "field") {
      return lang === "ar"
        ? [
            "لخّص الأهمية النقوشية للموقع الأثري المفتوح ومراجعه",
            "ما البيانات الميدانية الإلزامية قبل إرسال توثيق جديد للمراجعة؟",
            "اذكر أبرز النقوش اللاتينية في تيمقاد وجميلة",
          ]
        : [
            "Summarize the epigraphic profile and sources for this Algerian site",
            "Checklist of required field metadata before curator review",
            "Key Roman & Numidian inscriptions of Timgad and Djemila",
          ];
    }
    return lang === "ar"
      ? [
          "اشرح لي قواعد ليدن (Leiden) في قراءة النقوش",
          "ما هي أبرز النقوش اللاتينية في تيمقاد؟",
          "كيف أحسّن صورة نقش متآكل قبل التحليل؟",
        ]
      : lang === "fr"
      ? [
          "Expliquez les conventions de Leiden",
          "Quelles inscriptions trouve-t-on à Timgad ?",
          "Comment améliorer une pierre érodée ?",
        ]
      : [
          "Explain Leiden conventions for epigraphy",
          "Tell me about Timgad inscriptions",
          "How should I enhance eroded stone text?",
        ];
  }, [routeContextType, lang]);

  const contextLabel = useMemo(() => {
    const labels: Record<string, { ar: string; fr: string; en: string }> = {
      lab: { ar: "سياق: مختبر النقوش", fr: "Contexte : Labo", en: "Context: Inscription Lab" },
      results: { ar: "سياق: تقرير التحليل والترجمة", fr: "Contexte : Analyse", en: "Context: Results Report" },
      compare: { ar: "سياق: مختبر المقارنة", fr: "Contexte : Comparaison", en: "Context: Comparative Lab" },
      atlas: { ar: "سياق: الأطلس الأثري", fr: "Contexte : Atlas", en: "Context: Archaeological Atlas" },
      field: { ar: "سياق: المستكشف الميداني", fr: "Contexte : Terrain", en: "Context: Field Explorer" },
      passport: { ar: "سياق: جواز الهوية الرقمية", fr: "Contexte : Passeport", en: "Context: Digital Passport" },
      research: { ar: "سياق: مساحة البحث", fr: "Contexte : Recherche", en: "Context: Research Workspace" },
      community: { ar: "سياق: المجتمع العلمي", fr: "Contexte : Communauté", en: "Context: Scientific Community" },
      general: { ar: "مساعدة عامة وموسوعة RAG", fr: "Mode général & RAG", en: "General Epigraphy + RAG" },
    };
    const entry = labels[routeContextType] ?? labels.general;
    return lang === "ar" ? entry.ar : lang === "fr" ? entry.fr : entry.en;
  }, [routeContextType, lang]);

  const handleSend = async (promptText?: string, replaceErrorIndex?: number) => {
    const content = (promptText ?? input).trim();
    if (!content || loading) return;
    if (replaceErrorIndex === undefined) {
      setInput("");
    }

    const baseMessages =
      replaceErrorIndex !== undefined
        ? messages.filter((_, idx) => idx !== replaceErrorIndex)
        : [...messages, { role: "user" as const, content }];

    setMessages(baseMessages);
    setStreamingReply("");
    setLoading(true);

    const validHistory: AssistantChatMessage[] = baseMessages
      .filter((m) => !m.isError)
      .map((m) => ({ role: m.role, content: m.content }));

    try {
      if (selectedTool !== "chat") {
        const localSnippets = retrieveLocalRagSnippets({
          queryText: content,
          activeContext: mergedContext,
        });
        const res = await askEpigraphiAiStructured({
          messages: validHistory,
          language: lang,
          tool: selectedTool,
          activeContext: mergedContext,
          localRagSnippets: localSnippets,
          enableEdcsRag: true,
        });
        setStreamingReply("");
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: res.reply,
            suggestedSiteId: res.suggestedSiteId,
            followUps: res.suggestedFollowUps,
            citations: res.citations,
            epistemicClassification: res.epistemicClassification,
          },
        ]);
      } else {
        const res = await askEpigraphiAssistant(
          {
            messages: validHistory,
            language: lang,
            activeScan: mergedContext,
          },
          {
            onChunk: (partial) => setStreamingReply(partial),
          },
        );
        setStreamingReply("");
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: res.reply,
            suggestedSiteId: res.suggestedSiteId,
            followUps: res.suggestedFollowUps,
          },
        ]);
      }
    } catch (err) {
      setStreamingReply("");
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: err instanceof Error ? err.message : "Assistant request failed.",
          isError: true,
          retryPrompt: content,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyReply = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1600);
      toast.success(t("common", "copied"));
    } catch {
      toast.error(lang === "ar" ? "تعذر النسخ" : "Copy failed");
    }
  };

  return (
    <>
      <AnimatePresence>
        {!open && (
          <motion.button
            key="assistant-launcher"
            type="button"
            initial={{ opacity: 0, scale: 0.9, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: 8 }}
            transition={{ duration: 0.2, ease: LUXURY_EASE }}
            onClick={() => setOpen(true)}
            aria-label="Open Epigraphi AI Assistant"
            className="fixed bottom-[5.35rem] lg:bottom-6 end-3.5 lg:end-6 z-40 flex items-center gap-2 rounded-full border border-[#D5A644]/50 bg-gradient-to-r from-[#302014] to-[#1B120D] px-3.5 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#F3DDAA] shadow-[0_14px_34px_rgba(0,0,0,0.68),0_0_22px_rgba(213,166,68,0.2)] backdrop-blur-xl hover:border-[#FFD36B] hover:text-[#FFF8E9] transition-all"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0B0908] border border-[#D5A644]/50">
              <Bot className="w-4 h-4 text-[#FFD36B]" />
            </span>
            <span className="hidden sm:inline tracking-wide">Epigraphi AI</span>
          </motion.button>
        )}

        {open && (
          <motion.div
            key="assistant-panel"
            dir={dir}
            initial={{ opacity: 0, y: 14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ duration: 0.22, ease: LUXURY_EASE }}
            className="fixed inset-x-2.5 bottom-[5.2rem] top-16 sm:inset-auto sm:bottom-20 lg:bottom-6 sm:end-6 z-50 sm:w-[calc(100vw-2rem)] sm:max-w-md sm:h-[74vh] sm:max-h-[620px] flex flex-col epigraphi-glass-gold overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#D5A644]/25 bg-gradient-to-r from-[#302014]/90 via-[#1B120D]/95 to-[#0B0908]/98">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-full bg-[#0B0908] border border-[#D5A644]/50 flex items-center justify-center shrink-0">
                  <Bot className="w-5 h-5 text-[#FFD36B]" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#FFF8E9] truncate flex items-center gap-1.5">
                    <span>{lang === "ar" ? "Epigraphi AI · المساعد الأثري" : "Epigraphi AI"}</span>
                  </p>
                  <p className="text-[10px] font-mono text-[#FFD36B] flex items-center gap-1 truncate">
                    <Compass className="w-3 h-3 shrink-0 text-[#D5A644]" />
                    <span>{contextLabel}</span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setMessages([])}
                    title={lang === "ar" ? "محادثة جديدة" : "Clear chat"}
                    aria-label="Clear chat"
                    className="p-2 rounded-lg text-[#B5A58E] hover:text-[#FFD36B] hover:bg-white/5 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    navigate("/assistant", {
                      state: {
                        initialMessages: messages.filter((m) => !m.isError),
                        activeScan: mergedContext,
                      },
                    });
                  }}
                  title="Open full workspace"
                  aria-label="Open full assistant workspace"
                  className="p-2 rounded-lg text-[#B5A58E] hover:text-[#FFD36B] hover:bg-white/5 transition-colors"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close assistant"
                  className="p-2 rounded-lg text-[#B5A58E] hover:text-[#FFF8E9] hover:bg-white/5 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="px-3 py-2 border-b border-[#D5A644]/15 bg-[#0B0908]/75 flex items-center gap-1.5 overflow-x-auto text-[11px]">
              {[
                { id: "chat", label: lang === "ar" ? "محادثة" : "Chat" },
                { id: "explain", label: lang === "ar" ? "شرح النقش" : "Explain" },
                { id: "abbreviations", label: lang === "ar" ? "الاختصارات" : "Abbr." },
                { id: "find_references", label: lang === "ar" ? "المراجع EDCS" : "Refs" },
                { id: "translate", label: lang === "ar" ? "ترجمة" : "Translate" },
              ].map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => setSelectedTool(tool.id)}
                  className={`whitespace-nowrap px-2.5 py-1 rounded-lg border transition-colors ${
                    selectedTool === tool.id
                      ? "border-[#FFD36B]/70 bg-[#D5A644]/20 text-[#FFD36B] font-semibold"
                      : "border-[#D5A644]/20 text-[#B5A58E] hover:text-[#FFF8E9]"
                  }`}
                >
                  {tool.label}
                </button>
              ))}
            </div>

            <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.length === 0 && (
                <div className="space-y-3">
                  <div className="rounded-xl border border-[#D5A644]/25 bg-[#1B120D]/80 p-3.5 text-xs text-[#FFF8E9] leading-relaxed">
                    <div className="flex items-center gap-1.5 text-[#FFD36B] font-semibold mb-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {lang === "ar"
                          ? "المساعد العلمي للنقوش · مدرك للسياق"
                          : lang === "fr"
                          ? "Assistant Épigraphique Contextuel"
                          : "Context-Aware Epigraphy Assistant"}
                      </span>
                    </div>
                    <p className="text-[#B5A58E]">
                      {pageContext?.title
                        ? `${lang === "ar" ? "النقش/السجل المفتوح:" : "Active record:"} ${pageContext.title}`
                        : lang === "ar"
                        ? "اسألني عن تفسير الرموز النقوشية، اصطلاحات ليدن، تحسين الصورة، أو المواقع الأثرية الجزائرية."
                        : lang === "fr"
                        ? "Posez des questions sur les inscriptions, conventions de Leiden ou sites algériens."
                        : "Ask about epigraphic readings, Leiden conventions, image enhancement, or Algerian sites."}
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    {starterPrompts.map((p, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => handleSend(p)}
                        className="w-full text-start text-xs px-3 py-2.5 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/75 hover:border-[#FFD36B]/60 hover:bg-[#302014]/55 text-[#F3DDAA] transition-colors"
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((m, idx) => {
                const matchedSite = m.suggestedSiteId
                  ? sites.find((s) => s.nameEn.toLowerCase() === m.suggestedSiteId!.toLowerCase())
                  : null;

                return (
                  <div key={idx} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
                    <div
                      dir="auto"
                      className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                        m.role === "user"
                          ? "bg-gradient-to-br from-[#F3DDAA] via-[#FFD36B] to-[#D5A644] text-[#0B0908] font-medium"
                          : m.isError
                          ? "bg-destructive/15 border border-destructive/40 text-red-200"
                          : "bg-[#1B120D]/90 border border-[#D5A644]/25 text-[#FFF8E9]"
                      }`}
                    >
                      {m.epistemicClassification && m.role === "assistant" && !m.isError && (
                        <p className="text-[10px] font-mono uppercase tracking-wider text-[#FFD36B] mb-1">
                          {m.epistemicClassification.replace(/_/g, " ")}
                        </p>
                      )}
                      {m.isError && <AlertCircle className="w-3.5 h-3.5 inline me-1.5" />}
                      {m.content}

                      {m.citations && m.citations.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-[#D5A644]/20 space-y-1">
                          <p className="text-[10px] font-semibold text-[#F3DDAA] flex items-center gap-1">
                            <BookOpen className="w-3 h-3 text-[#D5A644]" />
                            {lang === "ar" ? "المصادر المسترجعة:" : "Grounded Sources:"}
                          </p>
                          {m.citations.slice(0, 3).map((cit, ci) => (
                            <div key={ci} className="text-[10px] text-[#B5A58E] flex items-center justify-between gap-2">
                              <span className="truncate">{cit.title} — {cit.citation}</span>
                              {cit.url && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (cit.url!.startsWith("/")) {
                                      setOpen(false);
                                      navigate(cit.url!);
                                    } else {
                                      window.open(cit.url, "_blank", "noopener,noreferrer");
                                    }
                                  }}
                                  className="text-[#FFD36B] shrink-0"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {m.isError && m.retryPrompt && (
                        <div className="mt-2 pt-2 border-t border-red-400/20">
                          <button
                            type="button"
                            onClick={() => handleSend(m.retryPrompt, idx)}
                            className="inline-flex items-center gap-1 rounded-lg bg-red-500/20 border border-red-400/40 px-2.5 py-1 text-[11px] font-semibold text-red-100 hover:bg-red-500/30"
                          >
                            <RotateCcw className="w-3 h-3" />
                            {lang === "ar" ? "إعادة المحاولة" : "Retry"}
                          </button>
                        </div>
                      )}

                      {m.role === "assistant" && !m.isError && (
                        <div className="mt-2 flex items-center justify-end">
                          <button
                            type="button"
                            onClick={() => handleCopyReply(m.content, idx)}
                            aria-label="Copy response"
                            className="inline-flex items-center gap-1 text-[10px] text-[#B5A58E] hover:text-[#F3DDAA]"
                          >
                            {copiedIdx === idx ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedIdx === idx ? t("common", "copied") : t("common", "copy")}</span>
                          </button>
                        </div>
                      )}

                      {matchedSite && (
                        <div className="mt-2 pt-2 border-t border-[#D5A644]/20 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold text-[#F3DDAA] truncate">
                              {lang === "ar" ? matchedSite.name : matchedSite.nameEn}
                            </p>
                            <p className="text-[10px] text-[#B5A58E] truncate">{matchedSite.type}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setOpen(false);
                              navigate("/map", { state: { focusSite: matchedSite.nameEn } });
                            }}
                            className="shrink-0 flex items-center gap-1 rounded-lg bg-[#D5A644]/20 border border-[#D5A644]/40 px-2.5 py-1.5 text-[10px] font-semibold text-[#F3DDAA] hover:bg-[#D5A644]/30 hover:border-[#FFD36B]/60 transition-colors"
                          >
                            <MapPin className="w-3 h-3" />
                            {lang === "ar" ? "عرض على الخريطة" : "Map"}
                          </button>
                        </div>
                      )}
                    </div>

                    {m.followUps && m.followUps.length > 0 && idx === messages.length - 1 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {m.followUps.map((q, fi) => (
                          <button
                            key={fi}
                            type="button"
                            onClick={() => handleSend(q)}
                            className="text-[11px] px-2.5 py-1 rounded-lg border border-[#D5A644]/30 bg-[#1B120D]/85 text-[#F3DDAA] hover:border-[#FFD36B]/60 transition-colors"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              {loading && streamingReply && (
                <div className="flex flex-col items-start">
                  <div
                    dir="auto"
                    className="max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap bg-[#1B120D]/90 border border-[#D5A644]/30 text-[#FFF8E9]"
                  >
                    {streamingReply}
                    <span className="inline-block w-1.5 h-3.5 ms-1 align-middle bg-[#FFD36B] animate-pulse rounded-sm" />
                  </div>
                </div>
              )}

              {loading && !streamingReply && (
                <div className="flex items-center gap-2 text-xs text-[#FFD36B]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#FFD36B]" />
                  <span>{lang === "ar" ? "جاري الاسترجاع والتحليل..." : "Retrieving sources & analyzing..."}</span>
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="p-3 border-t border-[#D5A644]/20 bg-[#0B0908]/95 flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  lang === "ar" ? "اكتب سؤالك العلمي..." : lang === "fr" ? "Posez votre question..." : "Ask a question..."
                }
                className="flex-1 h-10 rounded-xl border border-[#D5A644]/28 bg-[#1B120D]/80 px-3 text-xs text-[#FFF8E9] placeholder:text-[#B5A58E]/60 focus:outline-none focus:border-[#FFD36B]/70 transition-colors"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Send message"
                className="h-10 w-10 rounded-xl gold-cta flex items-center justify-center disabled:opacity-40"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default FloatingAssistant;
