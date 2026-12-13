import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Bot,
  Check,
  Copy,
  Database,
  ExternalLink,
  FileText,
  FlaskConical,
  GitCompare,
  HelpCircle,
  ImagePlus,
  Languages,
  Loader2,
  MapPin,
  MessageSquarePlus,
  Pencil,
  Pin,
  RotateCcw,
  Scale,
  Search,
  Send,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import AiAdminSettingsPanel from "@/components/assistant/AiAdminSettingsPanel";
import { useLanguage } from "@/i18n/LanguageContext";
import { useAuth } from "@/hooks/useAuth";
import { askEpigraphiAiStructured, type AssistantChatMessage } from "@/lib/epigraphiApi";
import { checkIsAdmin, listPublicFieldRecords, listUserScans, type FieldRecord, type ScanRecord } from "@/lib/firestoreStore";
import {
  appendAiMessage,
  checkDailyUsageAndChargeIfNeeded,
  createAiConversation,
  DEFAULT_AI_SETTINGS,
  deleteAiConversation,
  getGlobalAiSettings,
  listAiConversations,
  listAiMessages,
  listCommunityPosts,
  recordAiUsageLog,
  refundAiToolCredits,
  toggleSaveAiMessage,
  updateAiConversation,
  type AiConversationRecord,
  type AiSettingsRecord,
  type EpigraphiAiToolId,
  type EpistemicClassification,
  type RagCitationItem,
} from "@/lib/phase7Store";
import { retrieveLocalRagSnippets } from "@/lib/epigraphiAiRag";
import { sites } from "@/data/sites";
import { toast } from "sonner";

interface WorkspaceMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolUsed?: string | null;
  targetLanguage?: string | null;
  epistemicLabel?: EpistemicClassification | string | null;
  confirmedStatements?: string[];
  hypothesesAndUncertainties?: string[];
  insufficientEvidence?: boolean;
  missingEvidenceNote?: string;
  ragSources?: RagCitationItem[];
  suggestedSiteId?: string | null;
  followUps?: string[];
  saved?: boolean;
  attachmentLabel?: string | null;
  isError?: boolean;
  retryPrompt?: string;
  timestamp: string;
}

const RESEARCH_TOOLS: Array<{
  id: EpigraphiAiToolId;
  icon: typeof BookOpen;
  ar: string;
  fr: string;
  en: string;
  defaultPromptAr: string;
  defaultPromptEn: string;
  defaultPromptFr: string;
}> = [
  {
    id: "chat",
    icon: Sparkles,
    ar: "استشارة عامة + RAG",
    fr: "Chat RAG",
    en: "General + RAG",
    defaultPromptAr: "",
    defaultPromptEn: "",
    defaultPromptFr: "",
  },
  {
    id: "explain",
    icon: BookOpen,
    ar: "شرح النقش",
    fr: "Expliquer",
    en: "Explain Inscription",
    defaultPromptAr: "اشرح بنية هذا النقش وسطراً بسطر وفق اصطلاحات ليدن.",
    defaultPromptEn: "Explain this inscription line by line using Leiden conventions.",
    defaultPromptFr: "Expliquez cette inscription ligne par ligne selon Leiden.",
  },
  {
    id: "abbreviations",
    icon: Search,
    ar: "تحليل الاختصارات",
    fr: "Sigles & Abrév.",
    en: "Analyze Abbreviations",
    defaultPromptAr: "حلّل جميع الاختصارات والرموز الإبيغرافية في هذا النص مع ذكر كل التوسيعات المحتملة.",
    defaultPromptEn: "Expand all epigraphic abbreviations and list every valid alternative expansion.",
    defaultPromptFr: "Analysez tous les sigles épigraphiques et leurs développements possibles.",
  },
  {
    id: "compare",
    icon: GitCompare,
    ar: "مقارنة القراءات",
    fr: "Comparer",
    en: "Compare Readings",
    defaultPromptAr: "قارن بين القراءات المتاحة أو السجل المرجعي وميّز الفروق المؤكدة عن الفرضيات.",
    defaultPromptEn: "Compare candidate readings objectively separating confirmed differences from hypotheses.",
    defaultPromptFr: "Comparez les lectures disponibles en distinguant faits et hypothèses.",
  },
  {
    id: "find_references",
    icon: Database,
    ar: "إيجاد المراجع و EDCS",
    fr: "Références EDCS",
    en: "Find References",
    defaultPromptAr: "ابحث في المصادر المتاحة وقاعدة EDCS عن مراجع موثقة تطابق هذا النقش أو الموقع.",
    defaultPromptEn: "Find grounded scholarly references and EDCS parallels for this inscription or site.",
    defaultPromptFr: "Recherchez des références scientifiques et parallèles EDCS.",
  },
  {
    id: "research_questions",
    icon: HelpCircle,
    ar: "بناء أسئلة بحثية",
    fr: "Questions",
    en: "Research Questions",
    defaultPromptAr: "اقترح أسئلة بحثية ومنهجية اختبار علمي لهذا النقش.",
    defaultPromptEn: "Propose rigorous, testable epigraphic research questions for this inscription.",
    defaultPromptFr: "Proposez des questions de recherche épigraphique testables.",
  },
  {
    id: "summarize",
    icon: FileText,
    ar: "تلخيص البحث",
    fr: "Résumer",
    en: "Summarize Research",
    defaultPromptAr: "قدّم ملخصاً بحثياً منظماً يضم المعطيات المؤكدة والثغرات الحالية.",
    defaultPromptEn: "Produce a structured research summary highlighting confirmed facts and gaps.",
    defaultPromptFr: "Produisez un résumé scientifique structuré des faits et lacunes.",
  },
  {
    id: "translate",
    icon: Languages,
    ar: "ترجمة نص نقوشي",
    fr: "Traduire",
    en: "Translate Text",
    defaultPromptAr: "قدّم ترجمة علمية متعددة المستويات (حرفية، لغوية، وتفسيرية) مع الحفاظ على الفجوات [---].",
    defaultPromptEn: "Provide a multi-tier scholarly translation (literal, linguistic, contextual) preserving [---].",
    defaultPromptFr: "Fournissez une traduction scientifique à plusieurs niveaux en conservant [---].",
  },
  {
    id: "review_interpretation",
    icon: Scale,
    ar: "مراجعة التفسير التاريخي",
    fr: "Auditer l'interpr.",
    en: "Review Interpretation",
    defaultPromptAr: "راجع هذا التفسير التاريخي نقدياً وتحقق مما إذا كان يتجاوز الأدلة المنقوشة الفعلية.",
    defaultPromptEn: "Critically audit this historical interpretation against the physical inscription evidence.",
    defaultPromptFr: "Auditez de façon critique cette interprétation historique face aux preuves.",
  },
  {
    id: "prepare_report",
    icon: FlaskConical,
    ar: "تجهيز مسودة تقرير",
    fr: "Rapport académique",
    en: "Academic Report",
    defaultPromptAr: "جهّز مسودة تقرير أكاديمي متكامل (السياق، النص الدبلوماسي، التعليق، المراجع الموثقة).",
    defaultPromptEn: "Draft a structured academic epigraphy report separating evidence, apparatus, and references.",
    defaultPromptFr: "Rédigez une ébauche de rapport épigraphique académique.",
  },
];

function epistemicBadgeMeta(label: string | null | undefined, lang: "ar" | "fr" | "en") {
  const map: Record<string, { ar: string; fr: string; en: string; cls: string }> = {
    confirmed_fact: {
      ar: "معلومة موثقة",
      fr: "Fait confirmé",
      en: "Confirmed Fact",
      cls: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
    },
    scholarly_source: {
      ar: "معلومة من مصدر علمي",
      fr: "Source scientifique",
      en: "Scholarly Source",
      cls: "border-sky-500/40 bg-sky-500/15 text-sky-300",
    },
    probable_reading: {
      ar: "قراءة محتملة",
      fr: "Lecture probable",
      en: "Probable Reading",
      cls: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    },
    interpretive_hypothesis: {
      ar: "فرضية تفسيرية",
      fr: "Hypothèse interprétative",
      en: "Interpretive Hypothesis",
      cls: "border-orange-500/40 bg-orange-500/15 text-orange-300",
    },
    automated_suggestion: {
      ar: "اقتراح آلي",
      fr: "Suggestion automatique",
      en: "Automated Suggestion",
      cls: "border-[#D5A644]/40 bg-[#D5A644]/15 text-[#FFD36B]",
    },
    needs_verification: {
      ar: "معلومة تحتاج إلى تحقق",
      fr: "À vérifier",
      en: "Needs Verification",
      cls: "border-amber-400/45 bg-amber-900/30 text-amber-200",
    },
    insufficient_evidence: {
      ar: "أدلة غير كافية",
      fr: "Preuves insuffisantes",
      en: "Insufficient Evidence",
      cls: "border-rose-500/45 bg-rose-950/40 text-rose-200",
    },
  };
  const item = (label && map[label]) || map.automated_suggestion;
  return {
    text: lang === "ar" ? item.ar : lang === "fr" ? item.fr : item.en,
    cls: item.cls,
  };
}

const AssistantPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { lang, dir, t } = useLanguage();
  const isAr = lang === "ar";

  const navState = (location.state as {
    initialMessages?: Array<{ role: "user" | "assistant"; content: string; suggestedSiteId?: string | null; followUps?: string[] }>;
    activeScan?: Record<string, unknown> | null;
  } | null) ?? null;

  const [isAdmin, setIsAdmin] = useState(false);
  const [pageTab, setPageTab] = useState<"workspace" | "admin">("workspace");
  const [aiSettings, setAiSettings] = useState<AiSettingsRecord>(DEFAULT_AI_SETTINGS);

  const [conversations, setConversations] = useState<AiConversationRecord[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [convSearch, setConvSearch] = useState("");
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");

  const [recentScans, setRecentScans] = useState<ScanRecord[]>([]);
  const [fieldRecords, setFieldRecords] = useState<FieldRecord[]>([]);
  const [selectedScanId, setSelectedScanId] = useState<string>("");
  const [activeTool, setActiveTool] = useState<EpigraphiAiToolId>("chat");
  const [targetLanguage, setTargetLanguage] = useState<"auto" | "ar" | "fr" | "en">("auto");

  const [messages, setMessages] = useState<WorkspaceMessage[]>(() => {
    if (!navState?.initialMessages?.length) return [];
    const now = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return navState.initialMessages.map((m, i) => ({
      id: `init-${i}`,
      role: m.role,
      content: m.content,
      suggestedSiteId: m.suggestedSiteId,
      followUps: m.followUps,
      timestamp: now,
    }));
  });

  const [input, setInput] = useState("");
  const [attachedImage, setAttachedImage] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [ragStatusText, setRagStatusText] = useState<string | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const hydrateWorkspace = useCallback(async () => {
    if (!user?.uid) return;
    try {
      const [cfg, adminFlag, scans, fields, convs] = await Promise.all([
        getGlobalAiSettings(),
        checkIsAdmin({ uid: user.uid, email: user.email }),
        listUserScans(user.uid, 20).catch(() => []),
        listPublicFieldRecords().catch(() => []),
        listAiConversations(user.uid).catch(() => []),
      ]);
      setAiSettings(cfg);
      setIsAdmin(adminFlag);
      setRecentScans(scans);
      setFieldRecords(fields);
      setConversations(convs);
    } catch (err) {
      console.error("Assistant workspace init error:", err);
    }
  }, [user?.uid, user?.email]);

  useEffect(() => {
    hydrateWorkspace();
  }, [hydrateWorkspace]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const activeContext = useMemo(() => {
    if (selectedScanId) {
      const found = recentScans.find((s) => s.id === selectedScanId);
      if (found) {
        return {
          scanId: found.id,
          fragmentId: found.fragment_id,
          title: found.title || found.fragment_id,
          site: found.site || found.analysis?.site,
          scriptType: found.script_type || found.analysis?.scriptType,
          transcription: found.manual_transcription || found.analysis?.diplomatic?.content || found.analysis?.ocrOriginalText,
          translation: found.analysis?.translation,
          notes: found.notes,
        } as Record<string, unknown>;
      }
    }
    return navState?.activeScan ?? null;
  }, [selectedScanId, recentScans, navState?.activeScan]);

  const loadConversationThread = async (conv: AiConversationRecord) => {
    if (!user?.uid) return;
    setActiveConvId(conv.id);
    setShowSavedOnly(false);
    try {
      const msgs = await listAiMessages(conv.id, user.uid);
      setMessages(
        msgs.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          toolUsed: m.toolUsed,
          targetLanguage: m.targetLanguage,
          epistemicLabel: m.epistemicLabel,
          ragSources: m.ragSources,
          suggestedSiteId: m.suggestedSiteId,
          followUps: m.followUps,
          saved: m.saved,
          attachmentLabel: m.attachmentLabel,
          timestamp: m.createdAt.slice(11, 16),
        })),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load conversation");
    }
  };

  const handleNewConversation = () => {
    setActiveConvId(null);
    setMessages([]);
    setShowSavedOnly(false);
  };

  const handleRenameConversation = async (convId: string) => {
    if (!renameText.trim()) {
      setRenamingId(null);
      return;
    }
    try {
      await updateAiConversation(convId, { title: renameText.trim() });
      setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, title: renameText.trim() } : c)));
      setRenamingId(null);
      toast.success(isAr ? "تمت إعادة تسمية المحادثة" : "Conversation renamed");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Rename failed");
    }
  };

  const handleTogglePin = async (conv: AiConversationRecord) => {
    try {
      await updateAiConversation(conv.id, { isPinned: !conv.isPinned });
      setConversations((prev) => prev.map((c) => (c.id === conv.id ? { ...c, isPinned: !c.isPinned } : c)));
    } catch {
      // ignore
    }
  };

  const handleDeleteConversation = async (convId: string) => {
    try {
      await deleteAiConversation(convId);
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConvId === convId) {
        handleNewConversation();
      }
      toast.success(isAr ? "تم حذف المحادثة" : "Conversation deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const handleImageAttachment = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error(isAr ? "يُسمح فقط بصور JPG أو PNG أو WEBP." : "Only JPG, PNG, or WEBP images allowed.");
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      toast.error(isAr ? "حجم الصورة يتجاوز الحد المسموح (6 ميجابايت)." : "Image exceeds 6MB limit.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setAttachedImage({ base64: reader.result, mimeType: file.type, name: file.name });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSend = async (
    promptOverride?: string,
    toolOverride?: EpigraphiAiToolId,
    replaceErrorIdx?: number,
  ) => {
    if (!aiSettings.enabled) {
      toast.error(isAr ? "المساعد الذكي معطّل مؤقتاً من إعدادات المشرف." : "Epigraphi AI is currently disabled by administrator.");
      return;
    }
    const chosenTool = toolOverride ?? activeTool;
    const text = (promptOverride ?? input).trim();
    if (!text || loading) return;
    if (replaceErrorIdx === undefined) setInput("");

    const clientRequestId = `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const nowLabel = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    const baseList =
      replaceErrorIdx !== undefined
        ? messages.filter((_, i) => i !== replaceErrorIdx)
        : [
            ...messages,
            {
              id: `u-${Date.now()}`,
              role: "user" as const,
              content: text,
              toolUsed: chosenTool,
              targetLanguage,
              attachmentLabel: attachedImage?.name ?? null,
              timestamp: nowLabel,
            },
          ];

    setMessages(baseList);
    setLoading(true);

    let chargedCredits = 0;

    try {
      // 1. Check daily usage + idempotent credit check
      if (user?.uid) {
        const creditOutcome = await checkDailyUsageAndChargeIfNeeded(user.uid, clientRequestId, chosenTool, aiSettings);
        chargedCredits = creditOutcome.chargedCredits;
      }

      // 2. Real local + community RAG retrieval
      setRagStatusText(isAr ? "استرجاع المصادر العلمية وقاعدة EDCS..." : "Retrieving corpus, user records & live EDCS...");
      const publicPosts = aiSettings.enableCommunityRag && user?.uid
        ? await listCommunityPosts({ viewerId: user.uid, isAdmin: false }).catch(() => [])
        : [];
      const localSnippets = retrieveLocalRagSnippets({
        queryText: text,
        activeContext,
        scans: recentScans,
        fieldRecords,
        communityPosts: publicPosts,
        enableLocalRag: aiSettings.enableLocalRag,
        enableCommunityRag: aiSettings.enableCommunityRag,
      });

      const validHistory: AssistantChatMessage[] = baseList
        .filter((m) => !m.isError)
        .map((m) => ({ role: m.role, content: m.content }));

      // 3. Call server AI endpoint
      const res = await askEpigraphiAiStructured({
        messages: validHistory,
        language: lang,
        targetLanguage,
        tool: chosenTool,
        responseMode: aiSettings.maxResponseMode,
        modelPreference: aiSettings.defaultModel,
        activeContext,
        localRagSnippets: localSnippets,
        enableEdcsRag: aiSettings.enableEdcsRag,
        imageBase64: attachedImage?.base64 ?? null,
        mimeType: attachedImage?.mimeType,
      });

      setAttachedImage(null);
      setRagStatusText(null);

      // 4. Persist conversation + messages to Firestore
      let convId = activeConvId;
      let persistedMsgId = `a-${Date.now()}`;
      if (user?.uid) {
        if (!convId) {
          convId = await createAiConversation(user.uid, {
            title: text.slice(0, 72),
            language: lang,
            contextRoute: "/assistant",
            contextType: selectedScanId ? "results" : "general",
            contextRefId: selectedScanId || null,
            contextSummary: activeContext ? String(activeContext.title || activeContext.site || "") : null,
          });
          setActiveConvId(convId);
        }
        const startCount = baseList.length - 1;
        await appendAiMessage(
          convId,
          user.uid,
          {
            role: "user",
            content: text,
            toolUsed: chosenTool,
            targetLanguage,
            attachmentLabel: attachedImage?.name ?? null,
          },
          startCount,
        );
        persistedMsgId = await appendAiMessage(
          convId,
          user.uid,
          {
            role: "assistant",
            content: res.reply,
            toolUsed: chosenTool,
            targetLanguage,
            epistemicLabel: res.epistemicClassification,
            ragSources: res.citations,
            suggestedSiteId: res.suggestedSiteId,
            followUps: res.suggestedFollowUps,
          },
          startCount + 1,
        );
        await recordAiUsageLog(user.uid, {
          clientRequestId,
          tool: chosenTool,
          model: res.ragMeta?.modelUsed || aiSettings.defaultModel,
          language: lang,
          creditsCharged: chargedCredits,
          status: "success",
          sourceCount: res.citations.length + (res.edcsMatches?.length ?? 0),
        });
        listAiConversations(user.uid).then(setConversations).catch(() => undefined);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: persistedMsgId,
          role: "assistant",
          content: res.reply,
          toolUsed: chosenTool,
          targetLanguage,
          epistemicLabel: res.epistemicClassification,
          confirmedStatements: res.confirmedStatements,
          hypothesesAndUncertainties: res.hypothesesAndUncertainties,
          insufficientEvidence: res.insufficientEvidence,
          missingEvidenceNote: res.missingEvidenceNote,
          ragSources: res.citations,
          suggestedSiteId: res.suggestedSiteId,
          followUps: res.suggestedFollowUps,
          saved: false,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
    } catch (err) {
      setRagStatusText(null);
      const errMsg = err instanceof Error ? err.message : "Assistant request failed.";
      if (user?.uid && chargedCredits > 0) {
        await refundAiToolCredits(user.uid, clientRequestId, chargedCredits, errMsg);
        await recordAiUsageLog(user.uid, {
          clientRequestId,
          tool: chosenTool,
          model: aiSettings.defaultModel,
          language: lang,
          creditsCharged: 0,
          status: "refunded",
          errorMessage: errMsg,
          sourceCount: 0,
        });
      } else if (user?.uid) {
        await recordAiUsageLog(user.uid, {
          clientRequestId,
          tool: chosenTool,
          model: aiSettings.defaultModel,
          language: lang,
          creditsCharged: 0,
          status: "error",
          errorMessage: errMsg,
          sourceCount: 0,
        });
      }

      const humanError =
        errMsg === "INSUFFICIENT_CREDITS"
          ? isAr
            ? "الرصيد غير كافٍ لتشغيل هذه الأداة المتخصصة. يمكنك شحن المحفظة أو استخدام الدردشة المجانية."
            : "Insufficient wallet credits for this specialized tool."
          : errMsg === "DAILY_AI_LIMIT_REACHED"
          ? isAr
            ? "بلغت الحد اليومي للطلبات الذكية."
            : "Daily AI usage limit reached."
          : errMsg;

      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: humanError,
          isError: true,
          retryPrompt: text,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleToggleBookmark = async (msg: WorkspaceMessage, idx: number) => {
    const nextSaved = !msg.saved;
    setMessages((prev) => prev.map((m, i) => (i === idx ? { ...m, saved: nextSaved } : m)));
    if (activeConvId && !msg.id.startsWith("init-") && !msg.id.startsWith("a-")) {
      await toggleSaveAiMessage(activeConvId, msg.id, nextSaved).catch(() => undefined);
    }
    toast.success(nextSaved ? (isAr ? "تم حفظ الإجابة في المفضلة" : "Response bookmarked") : (isAr ? "أزيلت من المفضلة" : "Removed bookmark"));
  };

  const handleCopy = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1600);
      toast.success(t("common", "copied"));
    } catch {
      toast.error(isAr ? "تعذر النسخ" : "Copy failed");
    }
  };

  const filteredConversations = useMemo(() => {
    const q = convSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        (c.lastMessagePreview && c.lastMessagePreview.toLowerCase().includes(q)),
    );
  }, [conversations, convSearch]);

  const displayedMessages = showSavedOnly ? messages.filter((m) => m.saved) : messages;

  const toolCostBadge =
    activeTool === "chat" && aiSettings.freeChatEnabled
      ? isAr
        ? "مجاني"
        : "Free"
      : aiSettings.toolCreditCost > 0
      ? `${aiSettings.toolCreditCost} ${t("common", "credits")}`
      : isAr
      ? "مجاني"
      : "Free";

  return (
    <AppShell
      title={isAr ? "Epigraphi AI · المساعد الذكي لعلم النقوش" : "Epigraphi AI Workspace"}
      subtitle={
        isAr
          ? "مساعد بحثي معزز بالاسترجاع (RAG) ومرتبط بمكتبتك وقاعدة EDCS والمجتمع العلمي"
          : "RAG-grounded epigraphic research workspace linked to your archive, site corpus & EDCS"
      }
      hideFloatingAssistant
      headerActions={
        <div className="flex items-center gap-2">
          {isAdmin && (
            <button
              type="button"
              onClick={() => setPageTab((p) => (p === "workspace" ? "admin" : "workspace"))}
              className="epigraphi-btn-secondary flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs"
            >
              <Settings2 className="w-3.5 h-3.5 text-[#FFD36B]" />
              <span className="hidden sm:inline">
                {pageTab === "admin"
                  ? isAr
                    ? "العودة للمحادثة"
                    : "Back to Chat"
                  : isAr
                  ? "إدارة AI"
                  : "AI Admin"}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={handleNewConversation}
            className="epigraphi-btn-secondary flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs"
          >
            <MessageSquarePlus className="w-3.5 h-3.5 text-[#FFD36B]" />
            <span className="hidden sm:inline">{isAr ? "محادثة جديدة" : "New Thread"}</span>
          </button>
        </div>
      }
    >
      {pageTab === "admin" && isAdmin && user?.uid ? (
        <AiAdminSettingsPanel adminUserId={user.uid} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[calc(100vh-11rem)]" dir={dir}>
          {/* Left Sidebar: Saved Conversation Threads */}
          <aside className="lg:col-span-3 epigraphi-glass p-3.5 flex flex-col gap-3 max-h-[340px] lg:max-h-[calc(100vh-11.5rem)]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#F3DDAA]">
                {isAr ? "سجل الجلسات" : lang === "fr" ? "Discussions" : "Research Threads"}
              </p>
              <button
                type="button"
                onClick={handleNewConversation}
                className="text-[11px] text-[#FFD36B] hover:underline flex items-center gap-1"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                {isAr ? "جديدة" : "New"}
              </button>
            </div>

            <input
              type="text"
              value={convSearch}
              onChange={(e) => setConvSearch(e.target.value)}
              placeholder={isAr ? "ابحث في السجل..." : "Search history..."}
              className="h-9 rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/75 px-3 text-xs text-[#FFF8E9] outline-none focus:border-[#FFD36B]/60"
            />

            <div className="flex-1 overflow-y-auto space-y-1.5">
              {filteredConversations.length === 0 ? (
                <p className="text-[11px] text-[#B5A58E] py-6 text-center">
                  {isAr ? "لا توجد محادثات محفوظة بعد" : "No saved conversations yet"}
                </p>
              ) : (
                filteredConversations.map((c) => {
                  const active = c.id === activeConvId;
                  return (
                    <div
                      key={c.id}
                      className={`rounded-xl border px-3 py-2 text-xs transition-colors ${
                        active
                          ? "border-[#FFD36B]/55 bg-[#302014]/75"
                          : "border-[#D5A644]/15 bg-[#0B0908]/50 hover:border-[#D5A644]/35"
                      }`}
                    >
                      {renamingId === c.id ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={renameText}
                            onChange={(e) => setRenameText(e.target.value)}
                            className="flex-1 h-7 rounded-md bg-[#0B0908] border border-[#D5A644]/30 px-2 text-xs text-[#FFF8E9]"
                          />
                          <button
                            type="button"
                            onClick={() => handleRenameConversation(c.id)}
                            className="text-emerald-300 p-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => loadConversationThread(c)}
                            className="w-full text-start"
                          >
                            <p className="font-semibold text-[#FFF8E9] truncate flex items-center gap-1">
                              {c.isPinned && <Pin className="w-3 h-3 text-[#FFD36B] shrink-0" />}
                              <span className="truncate">{c.title}</span>
                            </p>
                            <p className="text-[10px] text-[#B5A58E] truncate mt-0.5">
                              {c.messageCount} msg · {c.updatedAt.slice(0, 10)}
                            </p>
                          </button>
                          <div className="flex items-center justify-end gap-1 mt-1">
                            <button
                              type="button"
                              onClick={() => handleTogglePin(c)}
                              title="Pin"
                              className="p-1 text-[#B5A58E] hover:text-[#FFD36B]"
                            >
                              <Pin className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(c.id);
                                setRenameText(c.title);
                              }}
                              title="Rename"
                              className="p-1 text-[#B5A58E] hover:text-[#FFD36B]"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteConversation(c.id)}
                              title="Delete"
                              className="p-1 text-[#B5A58E] hover:text-rose-400"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {/* Main Workspace */}
          <div className="lg:col-span-9 flex flex-col gap-3 min-h-[560px] lg:max-h-[calc(100vh-11.5rem)]">
            {/* Context + Tool Ribbon */}
            <div className="epigraphi-glass-gold p-3.5 space-y-3">
              {aiSettings.showBetaBanner && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#F3DDAA]">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#FFD36B]" />
                    {isAr
                      ? "مخرجات الذكاء الاصطناعي أدوات مساعدة وموسومة بدرجة التحقق؛ لا تحل محل المراجعة الأثرية المباشرة."
                      : "AI outputs display epistemic status labels and retrieved citations; never rely solely on automated readings."}
                  </span>
                  <span className="font-mono text-[10px] text-[#FFD36B]">
                    {aiSettings.defaultModel} · {toolCostBadge}
                  </span>
                </div>
              )}

              {/* Context Binding + Target Language + Bookmarks Filter */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={selectedScanId}
                  onChange={(e) => setSelectedScanId(e.target.value)}
                  aria-label="Bind scan context"
                  className="h-9 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/80 px-3 text-xs text-[#F3DDAA] max-w-xs"
                >
                  <option value="">
                    {navState?.activeScan
                      ? isAr
                        ? "استخدام سياق الصفحة الحالية"
                        : "Using current page context"
                      : isAr
                      ? "استشارة حرة + بحث RAG في المكتبة"
                      : "General RAG search across archive"}
                  </option>
                  {recentScans.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fragment_id || s.title || s.id.slice(0, 8)} — {s.site || s.script_type || "Scan"}
                    </option>
                  ))}
                </select>

                <select
                  value={targetLanguage}
                  onChange={(e) => setTargetLanguage(e.target.value as "auto" | "ar" | "fr" | "en")}
                  aria-label="Target answer language"
                  className="h-9 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/80 px-2.5 text-xs text-[#F3DDAA]"
                >
                  <option value="auto">{isAr ? "لغة الرد: تلقائي" : "Reply Lang: Auto"}</option>
                  <option value="ar">العربية</option>
                  <option value="fr">Français</option>
                  <option value="en">English</option>
                </select>

                <button
                  type="button"
                  onClick={() => setShowSavedOnly((s) => !s)}
                  className={`h-9 px-3 rounded-xl border text-xs flex items-center gap-1.5 transition-colors ${
                    showSavedOnly
                      ? "border-[#FFD36B]/70 bg-[#FFD36B]/15 text-[#FFD36B]"
                      : "border-[#D5A644]/25 bg-[#0B0908]/70 text-[#B5A58E]"
                  }`}
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>{isAr ? "المحفوظة" : "Saved"}</span>
                </button>
              </div>

              {/* 9 Research Tools Strip */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {RESEARCH_TOOLS.map((tool) => {
                  const active = activeTool === tool.id;
                  const label = isAr ? tool.ar : lang === "fr" ? tool.fr : tool.en;
                  const defaultPrompt = isAr ? tool.defaultPromptAr : lang === "fr" ? tool.defaultPromptFr : tool.defaultPromptEn;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => {
                        setActiveTool(tool.id);
                        if (defaultPrompt && !input.trim()) {
                          setInput(defaultPrompt);
                        }
                      }}
                      className={`whitespace-nowrap flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                        active
                          ? "border-[#FFD36B]/75 bg-[#FFD36B]/15 text-[#FFD36B]"
                          : "border-[#D5A644]/20 bg-[#0B0908]/60 text-[#B5A58E] hover:text-[#FFF8E9]"
                      }`}
                    >
                      <tool.icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Conversation Stream */}
            <div className="flex-1 epigraphi-glass p-4 overflow-y-auto space-y-4">
              {displayedMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto py-8 space-y-4">
                  <div className="w-16 h-16 rounded-full border border-[#D5A644]/35 bg-[#1B120D]/80 flex items-center justify-center">
                    <Bot className="w-8 h-8 text-[#FFD36B]" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-[#FFF8E9]">
                      {showSavedOnly
                        ? isAr
                          ? "لا توجد إجابات محفوظة في هذه المحادثة"
                          : "No bookmarked answers in this thread"
                        : isAr
                        ? "ابدأ تحليلاً علمياً مدعوماً بالمصادر"
                        : "Start a RAG-grounded Epigraphic Inquiry"}
                    </h3>
                    <p className="text-xs text-[#B5A58E]">
                      {isAr
                        ? "يسترجع المساعد نقوشك المحفوظة ومعطيات الأطلس والقاموس وقاعدة EDCS الحية قبل الإجابة."
                        : "Retrieves from your saved scans, Algerian Atlas corpus, Lexicon, and live EDCS before responding."}
                    </p>
                  </div>
                  {!showSavedOnly && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full text-start">
                      {[
                        isAr
                          ? "اشرح الفرق بين D.M.S و H.S.E في النقوش الجنائزية الجزائرية"
                          : "Explain D.M.S vs H.S.E in Algerian Latin funerary inscriptions",
                        isAr
                          ? "لخص النقوش والمصادر العلمية المرتبطة بتيمقاد (Thamugadi)"
                          : "Summarize epigraphic corpus & bibliography for Timgad",
                      ].map((sample, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => handleSend(sample, "chat")}
                          className="rounded-xl border border-[#D5A644]/22 bg-[#0B0908]/65 px-3 py-2.5 text-xs text-[#F3DDAA] hover:border-[#FFD36B]/55"
                        >
                          {sample}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                displayedMessages.map((m, idx) => {
                  const badge = epistemicBadgeMeta(m.epistemicLabel, lang);
                  const matchedSite = m.suggestedSiteId
                    ? sites.find((s) => s.nameEn.toLowerCase() === m.suggestedSiteId!.toLowerCase())
                    : null;
                  return (
                    <div key={m.id} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
                      <div
                        dir="auto"
                        className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                          m.role === "user"
                            ? "bg-gradient-to-br from-[#F3DDAA] via-[#FFD36B] to-[#D5A644] text-[#0B0908] font-medium"
                            : m.isError
                            ? "bg-destructive/15 border border-destructive/40 text-red-200"
                            : "bg-[#302014]/82 border border-[#D5A644]/28 text-[#FFF8E9]"
                        }`}
                      >
                        {m.attachmentLabel && m.role === "user" && (
                          <p className="text-[11px] font-mono opacity-80 mb-1">📎 {m.attachmentLabel}</p>
                        )}
                        {m.role === "assistant" && !m.isError && (
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-2 pb-1.5 border-b border-[#D5A644]/15">
                            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${badge.cls}`}>
                              {badge.text}
                            </span>
                            {m.toolUsed && m.toolUsed !== "chat" && (
                              <span className="text-[10px] font-mono text-[#B5A58E]">{m.toolUsed}</span>
                            )}
                          </div>
                        )}

                        {m.isError && <AlertCircle className="w-4 h-4 inline me-1.5" />}
                        {m.content}

                        {m.insufficientEvidence && m.missingEvidenceNote && (
                          <div className="mt-2.5 rounded-xl border border-rose-500/35 bg-rose-950/35 px-3 py-2 text-xs text-rose-200 flex items-start gap-2">
                            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>{m.missingEvidenceNote}</span>
                          </div>
                        )}

                        {(m.confirmedStatements?.length || m.hypothesesAndUncertainties?.length) ? (
                          <div className="mt-3 pt-2.5 border-t border-[#D5A644]/20 grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                            {m.confirmedStatements && m.confirmedStatements.length > 0 && (
                              <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-2.5 space-y-1">
                                <p className="font-bold text-emerald-300">
                                  {isAr ? "معطيات موثقة / مباشرة:" : "Confirmed Evidence:"}
                                </p>
                                {m.confirmedStatements.map((s, si) => (
                                  <p key={si} className="text-[11px] text-[#E6E0D4]">• {s}</p>
                                ))}
                              </div>
                            )}
                            {m.hypothesesAndUncertainties && m.hypothesesAndUncertainties.length > 0 && (
                              <div className="rounded-xl border border-amber-500/25 bg-amber-950/20 p-2.5 space-y-1">
                                <p className="font-bold text-amber-300">
                                  {isAr ? "فرضيات ونقاط غير مؤكدة:" : "Hypotheses & Uncertainties:"}
                                </p>
                                {m.hypothesesAndUncertainties.map((s, si) => (
                                  <p key={si} className="text-[11px] text-[#E6E0D4]">• {s}</p>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : null}

                        {m.ragSources && m.ragSources.length > 0 && (
                          <div className="mt-3 pt-2.5 border-t border-[#D5A644]/20 space-y-1.5 text-xs">
                            <p className="font-bold text-[#F3DDAA] flex items-center gap-1.5">
                              <BookOpen className="w-3.5 h-3.5 text-[#FFD36B]" />
                              <span>{isAr ? "المصادر والمراجع القابلة للفتح:" : "Citations & Grounded Sources:"}</span>
                            </p>
                            {m.ragSources.map((cit, ci) => (
                              <div
                                key={ci}
                                className="flex items-center justify-between gap-2 rounded-lg border border-[#D5A644]/18 bg-[#0B0908]/60 px-2.5 py-1.5 text-[11px]"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-[#FFF8E9] truncate">{cit.title}</p>
                                  <p className="text-[10px] text-[#B5A58E] truncate">
                                    {cit.citation} · {cit.verificationStatus}
                                  </p>
                                </div>
                                {cit.url && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (cit.url!.startsWith("/")) navigate(cit.url!);
                                      else window.open(cit.url, "_blank", "noopener,noreferrer");
                                    }}
                                    className="shrink-0 text-[#FFD36B] hover:underline flex items-center gap-1 text-[10px]"
                                  >
                                    <span>{isAr ? "فتح" : "Open"}</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {m.isError && m.retryPrompt && (
                          <div className="mt-2.5 pt-2 border-t border-red-400/20">
                            <button
                              type="button"
                              onClick={() => handleSend(m.retryPrompt, undefined, idx)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-red-500/20 border border-red-400/40 px-3 py-1.5 text-xs font-semibold text-red-100"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              {isAr ? "إعادة المحاولة" : "Retry"}
                            </button>
                          </div>
                        )}

                        {m.role === "assistant" && !m.isError && (
                          <div className="mt-2.5 flex items-center justify-end gap-3">
                            <button
                              type="button"
                              onClick={() => handleToggleBookmark(m, idx)}
                              className="inline-flex items-center gap-1 text-[11px] text-[#A99B86] hover:text-[#FFD36B]"
                            >
                              {m.saved ? (
                                <BookmarkCheck className="w-3.5 h-3.5 text-[#FFD36B]" />
                              ) : (
                                <Bookmark className="w-3.5 h-3.5" />
                              )}
                              <span>{m.saved ? (isAr ? "محفوظ" : "Saved") : (isAr ? "حفظ" : "Save")}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopy(m.content, idx)}
                              className="inline-flex items-center gap-1 text-[11px] text-[#A99B86] hover:text-[#E9D4A5]"
                            >
                              {copiedIdx === idx ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                              <span>{copiedIdx === idx ? t("common", "copied") : t("common", "copy")}</span>
                            </button>
                          </div>
                        )}

                        {matchedSite && (
                          <div className="mt-2.5 pt-2.5 border-t border-[#D5A644]/20 flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-xs font-bold text-[#F3DDAA]">{isAr ? matchedSite.name : matchedSite.nameEn}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => navigate("/map", { state: { focusSite: matchedSite.nameEn } })}
                              className="flex items-center gap-1 rounded-lg bg-[#D5A644]/20 border border-[#D5A644]/40 px-2.5 py-1 text-xs text-[#F3DDAA]"
                            >
                              <MapPin className="w-3 h-3" />
                              {isAr ? "عرض على الخريطة" : "View on Map"}
                            </button>
                          </div>
                        )}
                      </div>

                      <span className="mt-1 px-1 text-[10px] font-mono text-[#B5A58E]">{m.timestamp}</span>

                      {m.followUps && m.followUps.length > 0 && idx === displayedMessages.length - 1 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {m.followUps.map((q, fi) => (
                            <button
                              key={fi}
                              type="button"
                              onClick={() => handleSend(q)}
                              className="text-xs px-3 py-1.5 rounded-xl border border-[#D5A644]/28 bg-[#1B120D]/85 text-[#F3DDAA] hover:border-[#FFD36B]/60"
                            >
                              {q}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              {loading && (
                <div className="flex items-center gap-2 text-xs text-[#B5A58E]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#FFD36B]" />
                  <span>{ragStatusText || (isAr ? "جاري التحليل بالاسترجاع العلمي..." : "Synthesizing grounded response...")}</span>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Composer with Optional Safe Image Attachment */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="epigraphi-glass p-2.5 space-y-2"
            >
              {attachedImage && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#D5A644]/25 bg-[#0B0908]/75 px-3 py-1.5 text-xs">
                  <span className="text-[#F3DDAA] truncate">📷 {attachedImage.name}</span>
                  <button type="button" onClick={() => setAttachedImage(null)} className="text-[#B5A58E] hover:text-rose-300">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              <div className="flex items-center gap-2">
                <label className="h-11 px-3 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/80 flex items-center justify-center cursor-pointer text-[#F3DDAA] hover:border-[#FFD36B]/60">
                  <ImagePlus className="w-4 h-4" />
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImageAttachment} className="hidden" />
                </label>
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={
                    isAr
                      ? "اسأل عن نقش، اختصار، مرجع EDCS، أو اطلب استخدام الأداة المحددة..."
                      : "Ask about an inscription, abbreviation, EDCS parallel, or run selected tool..."
                  }
                  className="flex-1 h-11 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 px-4 text-sm text-[#FFF8E9] placeholder:text-[#B5A58E]/60 focus:outline-none focus:border-[#FFD36B]/70"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  className="h-11 px-5 rounded-xl gold-cta flex items-center justify-center gap-2 text-sm font-bold disabled:opacity-40"
                >
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline">{isAr ? "إرسال" : "Send"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
};

export default AssistantPage;
