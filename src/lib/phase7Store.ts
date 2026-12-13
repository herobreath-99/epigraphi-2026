import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { db, handleFirestoreError, isFirestoreOfflineError, OperationType } from "./firebase";
import { ensureWallet } from "./firestoreStore";

function clamp(val: string | null | undefined, maxLen: number): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof (val as { toDate?: () => Date }).toDate === "function") {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === "string") return val;
  return new Date().toISOString();
}

async function retryOffline<T>(fn: () => Promise<T>, retries = 1): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isFirestoreOfflineError(err) || i === retries) throw err;
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
  throw lastErr;
}

/* ───────────────────────────── Epigraphi AI Types ───────────────────────────── */

export type EpigraphiAiContextType =
  | "general"
  | "lab"
  | "results"
  | "compare"
  | "atlas"
  | "field"
  | "passport"
  | "research"
  | "community";

export type EpigraphiAiToolId =
  | "chat"
  | "explain"
  | "abbreviations"
  | "compare"
  | "find_references"
  | "research_questions"
  | "summarize"
  | "translate"
  | "review_interpretation"
  | "prepare_report";

export type EpistemicClassification =
  | "confirmed_fact"
  | "scholarly_source"
  | "probable_reading"
  | "interpretive_hypothesis"
  | "automated_suggestion"
  | "needs_verification"
  | "insufficient_evidence";

export interface RagCitationItem {
  title: string;
  sourceType: "edcs" | "local_corpus" | "user_scan" | "site_profile" | "community_post";
  citation: string;
  url?: string;
  excerpt?: string;
  verificationStatus: "verified" | "partial" | "needs_verification";
}

export interface AiConversationRecord {
  id: string;
  userId: string;
  title: string;
  language: "ar" | "fr" | "en";
  contextRoute: string | null;
  contextType: EpigraphiAiContextType;
  contextRefId: string | null;
  contextSummary: string | null;
  messageCount: number;
  lastMessagePreview: string | null;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AiMessageRecord {
  id: string;
  userId: string;
  role: "user" | "assistant";
  content: string;
  toolUsed: EpigraphiAiToolId | string | null;
  targetLanguage: string | null;
  epistemicLabel: EpistemicClassification | string | null;
  ragSources: RagCitationItem[];
  suggestedSiteId: string | null;
  followUps: string[];
  saved: boolean;
  attachmentLabel: string | null;
  createdAt: string;
}

export interface AiSettingsRecord {
  enabled: boolean;
  defaultModel: "gemini-4-hydrogen" | "gemini-3.1-flash-lite" | "gemini-4-neon";
  maxResponseMode: "concise" | "balanced" | "scholarly_detailed";
  freeChatEnabled: boolean;
  toolCreditCost: number;
  dailyFreeLimitPerUser: number;
  enableLocalRag: boolean;
  enableEdcsRag: boolean;
  enableCommunityRag: boolean;
  showBetaBanner: boolean;
  updatedBy: string | null;
  updatedAt: string;
}

export const DEFAULT_AI_SETTINGS: AiSettingsRecord = {
  enabled: true,
  defaultModel: "gemini-4-hydrogen",
  maxResponseMode: "balanced",
  freeChatEnabled: true,
  toolCreditCost: 0,
  dailyFreeLimitPerUser: 80,
  enableLocalRag: true,
  enableEdcsRag: true,
  enableCommunityRag: true,
  showBetaBanner: true,
  updatedBy: null,
  updatedAt: new Date(0).toISOString(),
};

export interface AiUsageLogRecord {
  id: string;
  userId: string;
  clientRequestId: string;
  tool: string;
  model: string;
  language: "ar" | "fr" | "en";
  creditsCharged: number;
  status: "success" | "error" | "refunded";
  errorMessage: string | null;
  sourceCount: number;
  createdAt: string;
}

/* ───────────────────────────── AI Conversations & Messages ───────────────────────────── */

export async function listAiConversations(userId: string): Promise<AiConversationRecord[]> {
  const path = "ai_conversations";
  try {
    const q = query(collection(db, "ai_conversations"), where("userId", "==", userId));
    const snap = await retryOffline(() => getDocs(q));
    const items: AiConversationRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId ?? userId),
        title: String(data.title ?? "Conversation"),
        language: (data.language as "ar" | "fr" | "en") ?? "ar",
        contextRoute: typeof data.contextRoute === "string" ? data.contextRoute : null,
        contextType: (data.contextType as EpigraphiAiContextType) ?? "general",
        contextRefId: typeof data.contextRefId === "string" ? data.contextRefId : null,
        contextSummary: typeof data.contextSummary === "string" ? data.contextSummary : null,
        messageCount: Number(data.messageCount ?? 0),
        lastMessagePreview: typeof data.lastMessagePreview === "string" ? data.lastMessagePreview : null,
        isPinned: Boolean(data.isPinned),
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      };
    });
    items.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return b.updatedAt > a.updatedAt ? 1 : -1;
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createAiConversation(
  userId: string,
  input: {
    title: string;
    language: "ar" | "fr" | "en";
    contextRoute?: string | null;
    contextType?: EpigraphiAiContextType;
    contextRefId?: string | null;
    contextSummary?: string | null;
  },
): Promise<string> {
  const newRef = doc(collection(db, "ai_conversations"));
  const path = `ai_conversations/${newRef.id}`;
  try {
    await setDoc(newRef, {
      userId,
      title: clamp(input.title, 200) ?? "New Research Thread",
      language: input.language,
      contextRoute: clamp(input.contextRoute, 120),
      contextType: input.contextType ?? "general",
      contextRefId: clamp(input.contextRefId, 128),
      contextSummary: clamp(input.contextSummary, 1000),
      messageCount: 0,
      lastMessagePreview: null,
      isPinned: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAiConversation(
  conversationId: string,
  patch: Partial<{
    title: string;
    isPinned: boolean;
    messageCount: number;
    lastMessagePreview: string | null;
    contextSummary: string | null;
  }>,
): Promise<void> {
  const path = `ai_conversations/${conversationId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.title !== undefined) payload.title = clamp(patch.title, 200) ?? "Conversation";
    if (patch.isPinned !== undefined) payload.isPinned = Boolean(patch.isPinned);
    if (patch.messageCount !== undefined) payload.messageCount = Math.max(0, Math.round(patch.messageCount));
    if (patch.lastMessagePreview !== undefined) payload.lastMessagePreview = clamp(patch.lastMessagePreview, 300);
    if (patch.contextSummary !== undefined) payload.contextSummary = clamp(patch.contextSummary, 1000);
    await updateDoc(doc(db, "ai_conversations", conversationId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAiConversation(conversationId: string): Promise<void> {
  const path = `ai_conversations/${conversationId}`;
  try {
    const msgsSnap = await getDocs(collection(db, "ai_conversations", conversationId, "messages")).catch(() => null);
    if (msgsSnap && !msgsSnap.empty) {
      const batch = writeBatch(db);
      for (const m of msgsSnap.docs) batch.delete(m.ref);
      await batch.commit();
    }
    await deleteDoc(doc(db, "ai_conversations", conversationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listAiMessages(conversationId: string, userId: string): Promise<AiMessageRecord[]> {
  const path = `ai_conversations/${conversationId}/messages`;
  try {
    const q = query(
      collection(db, "ai_conversations", conversationId, "messages"),
      where("userId", "==", userId),
    );
    const snap = await retryOffline(() => getDocs(q));
    const items: AiMessageRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId ?? userId),
        role: data.role === "assistant" ? "assistant" : "user",
        content: String(data.content ?? ""),
        toolUsed: typeof data.toolUsed === "string" ? data.toolUsed : null,
        targetLanguage: typeof data.targetLanguage === "string" ? data.targetLanguage : null,
        epistemicLabel: typeof data.epistemicLabel === "string" ? data.epistemicLabel : null,
        ragSources: Array.isArray(data.ragSources) ? (data.ragSources as RagCitationItem[]) : [],
        suggestedSiteId: typeof data.suggestedSiteId === "string" ? data.suggestedSiteId : null,
        followUps: Array.isArray(data.followUps) ? (data.followUps as string[]) : [],
        saved: Boolean(data.saved),
        attachmentLabel: typeof data.attachmentLabel === "string" ? data.attachmentLabel : null,
        createdAt: toIso(data.createdAt),
      };
    });
    items.sort((a, b) => (a.createdAt > b.createdAt ? 1 : -1));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function appendAiMessage(
  conversationId: string,
  userId: string,
  input: {
    role: "user" | "assistant";
    content: string;
    toolUsed?: string | null;
    targetLanguage?: string | null;
    epistemicLabel?: string | null;
    ragSources?: RagCitationItem[];
    suggestedSiteId?: string | null;
    followUps?: string[];
    attachmentLabel?: string | null;
  },
  currentCount: number,
): Promise<string> {
  const msgRef = doc(collection(db, "ai_conversations", conversationId, "messages"));
  const path = `ai_conversations/${conversationId}/messages/${msgRef.id}`;
  try {
    await setDoc(msgRef, {
      userId,
      role: input.role,
      content: clamp(input.content, 16000) ?? "-",
      toolUsed: clamp(input.toolUsed, 64),
      targetLanguage: clamp(input.targetLanguage, 16),
      epistemicLabel: clamp(input.epistemicLabel, 64),
      ragSources: (input.ragSources ?? []).slice(0, 16),
      suggestedSiteId: clamp(input.suggestedSiteId, 128),
      followUps: (input.followUps ?? []).slice(0, 6),
      saved: false,
      attachmentLabel: clamp(input.attachmentLabel, 200),
      createdAt: serverTimestamp(),
    });
    await updateDoc(doc(db, "ai_conversations", conversationId), {
      messageCount: Math.max(0, currentCount) + 1,
      lastMessagePreview: clamp(input.content.replace(/\s+/g, " "), 280),
      updatedAt: serverTimestamp(),
    });
    return msgRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleSaveAiMessage(
  conversationId: string,
  messageId: string,
  saved: boolean,
): Promise<void> {
  const path = `ai_conversations/${conversationId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, "ai_conversations", conversationId, "messages", messageId), {
      saved,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/* ───────────────────────────── AI Settings & Usage / Credit Policy ───────────────────────────── */

export async function getGlobalAiSettings(): Promise<AiSettingsRecord> {
  const path = "ai_settings/global";
  try {
    const snap = await retryOffline(() => getDoc(doc(db, "ai_settings", "global")));
    if (!snap.exists()) return DEFAULT_AI_SETTINGS;
    const d = snap.data();
    return {
      enabled: d.enabled !== false,
      defaultModel: (d.defaultModel as AiSettingsRecord["defaultModel"]) ?? "gemini-4-hydrogen",
      maxResponseMode: (d.maxResponseMode as AiSettingsRecord["maxResponseMode"]) ?? "balanced",
      freeChatEnabled: d.freeChatEnabled !== false,
      toolCreditCost: typeof d.toolCreditCost === "number" ? d.toolCreditCost : 0,
      dailyFreeLimitPerUser: typeof d.dailyFreeLimitPerUser === "number" ? d.dailyFreeLimitPerUser : 80,
      enableLocalRag: d.enableLocalRag !== false,
      enableEdcsRag: d.enableEdcsRag !== false,
      enableCommunityRag: d.enableCommunityRag !== false,
      showBetaBanner: d.showBetaBanner !== false,
      updatedBy: typeof d.updatedBy === "string" ? d.updatedBy : null,
      updatedAt: toIso(d.updatedAt),
    };
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}

export async function saveGlobalAiSettingsAdmin(
  adminUserId: string,
  settings: Omit<AiSettingsRecord, "updatedBy" | "updatedAt">,
): Promise<void> {
  const path = "ai_settings/global";
  try {
    await setDoc(doc(db, "ai_settings", "global"), {
      enabled: Boolean(settings.enabled),
      defaultModel: settings.defaultModel,
      maxResponseMode: settings.maxResponseMode,
      freeChatEnabled: Boolean(settings.freeChatEnabled),
      toolCreditCost: Math.max(0, Math.min(10, Math.round(settings.toolCreditCost))),
      dailyFreeLimitPerUser: Math.max(1, Math.min(500, Math.round(settings.dailyFreeLimitPerUser))),
      enableLocalRag: Boolean(settings.enableLocalRag),
      enableEdcsRag: Boolean(settings.enableEdcsRag),
      enableCommunityRag: Boolean(settings.enableCommunityRag),
      showBetaBanner: Boolean(settings.showBetaBanner),
      updatedBy: adminUserId,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function listAiUsageLogs(userId: string, isAdmin = false): Promise<AiUsageLogRecord[]> {
  const path = "ai_usage_logs";
  try {
    const q = isAdmin
      ? query(collection(db, "ai_usage_logs"))
      : query(collection(db, "ai_usage_logs"), where("userId", "==", userId));
    const snap = await retryOffline(() => getDocs(q));
    const items: AiUsageLogRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId ?? ""),
        clientRequestId: String(data.clientRequestId ?? ""),
        tool: String(data.tool ?? "chat"),
        model: String(data.model ?? "gemini-4-hydrogen"),
        language: (data.language as "ar" | "fr" | "en") ?? "ar",
        creditsCharged: Number(data.creditsCharged ?? 0),
        status: (data.status as AiUsageLogRecord["status"]) ?? "success",
        errorMessage: typeof data.errorMessage === "string" ? data.errorMessage : null,
        sourceCount: Number(data.sourceCount ?? 0),
        createdAt: toIso(data.createdAt),
      };
    });
    items.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
    return items.slice(0, 120);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function checkDailyUsageAndChargeIfNeeded(
  userId: string,
  clientRequestId: string,
  tool: string,
  settings: AiSettingsRecord,
): Promise<{ chargedCredits: number; alreadyProcessed: boolean }> {
  const todayPrefix = new Date().toISOString().slice(0, 10);
  const existingLogs = await listAiUsageLogs(userId, false).catch(() => []);
  const dup = existingLogs.find((l) => l.clientRequestId === clientRequestId);
  if (dup) {
    return { chargedCredits: dup.creditsCharged, alreadyProcessed: true };
  }

  const todayCount = existingLogs.filter((l) => l.createdAt.startsWith(todayPrefix) && l.status === "success").length;
  if (todayCount >= settings.dailyFreeLimitPerUser) {
    throw new Error("DAILY_AI_LIMIT_REACHED");
  }

  const isFreeChat = tool === "chat" && settings.freeChatEnabled;
  const cost = isFreeChat ? 0 : Math.max(0, Math.min(10, settings.toolCreditCost));
  if (cost <= 0) {
    return { chargedCredits: 0, alreadyProcessed: false };
  }

  await ensureWallet(userId);
  const walletRef = doc(db, "wallets", userId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(walletRef);
    if (!snap.exists()) throw new Error("Wallet not initialized.");
    const d = snap.data();
    const bal = Number(d.balance ?? 0);
    const spent = Number(d.totalSpent ?? 0);
    if (bal < cost) throw new Error("INSUFFICIENT_CREDITS");
    const newBal = bal - cost;
    const txRef = doc(collection(db, "wallet_transactions"));
    tx.update(walletRef, {
      balance: newBal,
      totalSpent: spent + cost,
      updatedAt: serverTimestamp(),
    });
    tx.set(txRef, {
      userId,
      type: "analysis_debit",
      creditsDelta: -cost,
      amountDzd: null,
      balanceAfter: newBal,
      description: `Epigraphi AI tool (${tool}) — ${cost} credit(s)`,
      referenceId: clamp(clientRequestId, 160),
      createdAt: serverTimestamp(),
    });
  });

  return { chargedCredits: cost, alreadyProcessed: false };
}

export async function refundAiToolCredits(
  userId: string,
  clientRequestId: string,
  cost: number,
  reason: string,
): Promise<void> {
  if (cost <= 0) return;
  const walletRef = doc(db, "wallets", userId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(walletRef);
      if (!snap.exists()) return;
      const d = snap.data();
      const bal = Number(d.balance ?? 0);
      const spent = Number(d.totalSpent ?? 0);
      if (spent < cost) return;
      const newBal = bal + cost;
      const txRef = doc(collection(db, "wallet_transactions"));
      tx.update(walletRef, {
        balance: newBal,
        totalSpent: spent - cost,
        updatedAt: serverTimestamp(),
      });
      tx.set(txRef, {
        userId,
        type: "analysis_refund",
        creditsDelta: cost,
        amountDzd: null,
        balanceAfter: newBal,
        description: clamp(`AI Tool refund: ${reason}`, 300) ?? "Automatic AI refund",
        referenceId: clamp(clientRequestId, 160),
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    console.error("Failed to refund AI credits:", err);
  }
}

export async function recordAiUsageLog(
  userId: string,
  entry: {
    clientRequestId: string;
    tool: string;
    model: string;
    language: "ar" | "fr" | "en";
    creditsCharged: number;
    status: "success" | "error" | "refunded";
    errorMessage?: string | null;
    sourceCount: number;
  },
): Promise<void> {
  const newRef = doc(collection(db, "ai_usage_logs"));
  try {
    await setDoc(newRef, {
      userId,
      clientRequestId: clamp(entry.clientRequestId, 128) ?? `req-${Date.now()}`,
      tool: clamp(entry.tool, 64) ?? "chat",
      model: clamp(entry.model, 80) ?? "gemini-4-hydrogen",
      language: entry.language,
      creditsCharged: Math.max(0, Math.round(entry.creditsCharged)),
      status: entry.status,
      errorMessage: clamp(entry.errorMessage, 500),
      sourceCount: Math.max(0, Math.round(entry.sourceCount)),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.error("Failed to write AI usage log:", err);
  }
}

/* ───────────────────────────── Scientific Community Types ───────────────────────────── */

export type CommunityPostCategory =
  | "inscription_reading"
  | "translation"
  | "historical_analysis"
  | "archaeological_discovery"
  | "inscription_comparison"
  | "research_question"
  | "scientific_review"
  | "study_article";

export type CommunityPostKind = "publication" | "discussion" | "question";
export type CommunityReactionType = "helpful" | "insightful" | "needs_source" | "methodological";

export interface LinkedPassportSnapshot {
  sourceKind: "scan" | "field_record" | "site";
  recordId: string;
  passportCode: string;
  title: string;
  site: string | null;
  scriptType: string | null;
  excerpt: string | null;
}

export interface CommunityProfileRecord {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  institution: string | null;
  specializations: string[];
  languages: string[];
  interests: string[];
  verifiedResearcher: boolean;
  verifiedBadgeNote: string | null;
  showBio: boolean;
  showInstitution: boolean;
  showActivity: boolean;
  showPublicPassports: boolean;
  accountStatus: "active" | "warned" | "suspended";
  suspensionReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CommunityPostRecord {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  authorVerifiedSnapshot: boolean;
  status: "draft" | "published" | "hidden" | "removed";
  kind: CommunityPostKind;
  category: CommunityPostCategory;
  groupId: string | null;
  groupVisibility: "public" | "private" | "approval" | null;
  memberIds: string[];
  title: string;
  body: string;
  epigraphicExcerpt: string | null;
  references: string[];
  tags: string[];
  mediaUrls: string[];
  linkedRecordType: "scan" | "field_record" | "passport" | "site" | null;
  linkedRecordId: string | null;
  linkedPassportSnapshot: LinkedPassportSnapshot | null;
  peerReviewRequested: boolean;
  commentCount: number;
  reactionCount: number;
  moderationReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CommunityCommentRecord {
  id: string;
  postId: string;
  parentCommentId: string | null;
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  body: string;
  epigraphicExcerpt: string | null;
  linkedPassportSnapshot: LinkedPassportSnapshot | null;
  status: "published" | "hidden" | "removed";
  moderationReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CommunityGroupRecord {
  id: string;
  creatorId: string;
  creatorName: string;
  name: string;
  description: string;
  topicCategory: string;
  visibility: "public" | "private" | "approval";
  status: "active" | "archived";
  memberIds: string[];
  moderatorIds: string[];
  memberCount: number;
  sharedReferences: Array<{ title: string; citation: string; url?: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface CommunityGroupMemberRecord {
  id: string;
  groupId: string;
  userId: string;
  userName: string;
  role: "owner" | "moderator" | "member";
  status: "active" | "pending" | "invited" | "rejected" | "removed";
  invitedBy: string | null;
  requestMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PeerReviewRequestRecord {
  id: string;
  authorId: string;
  authorName: string;
  title: string;
  linkedScanId: string | null;
  linkedPostId: string | null;
  sourceText: string;
  proposedReading: string;
  proposedTranslation: string | null;
  historicalContext: string | null;
  sources: string[];
  notes: string | null;
  status: "open" | "in_review" | "revisions_suggested" | "closed";
  acceptedRevisionHistory: Array<{
    timestamp: string;
    previousReading: string;
    acceptedCommentId: string;
    reviewerName: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface PeerReviewCommentRecord {
  id: string;
  reviewId: string;
  reviewerId: string;
  reviewerName: string;
  suggestedReading: string | null;
  suggestedTranslation: string | null;
  methodologicalNotes: string;
  verdict: "comment" | "suggest_revision" | "endorse_sources" | "needs_more_evidence";
  status: "open" | "accepted_by_author" | "declined_by_author";
  createdAt: string;
  updatedAt: string;
}

export interface UserNotificationRecord {
  id: string;
  recipientId: string;
  actorId: string;
  actorName: string | null;
  type:
    | "comment"
    | "reply"
    | "group_invite"
    | "group_approved"
    | "peer_review_request"
    | "peer_review_comment"
    | "mention"
    | "reaction"
    | "moderation";
  title: string;
  body: string;
  targetPath: string | null;
  dedupKey: string | null;
  read: boolean;
  createdAt: string;
}

export interface CommunityReportRecord {
  id: string;
  reporterId: string;
  targetType: "post" | "comment" | "user" | "group";
  targetId: string;
  targetOwnerId: string | null;
  reason: "spam" | "misinformation" | "copyright" | "suspicious_link" | "harassment" | "other";
  details: string | null;
  status: "open" | "resolved_action" | "dismissed";
  resolvedBy: string | null;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CommunityModerationLogRecord {
  id: string;
  actorId: string;
  actorEmail: string | null;
  action:
    | "hide_post"
    | "remove_post"
    | "hide_comment"
    | "warn_user"
    | "suspend_user"
    | "restore"
    | "verify_researcher"
    | "unverify_researcher"
    | "dismiss_report";
  targetType: string;
  targetId: string;
  reason: string;
  reportId: string | null;
  createdAt: string;
}

/* ───────────────────────────── Community Profiles ───────────────────────────── */

function mapCommunityProfile(id: string, data: Record<string, unknown>): CommunityProfileRecord {
  return {
    userId: id,
    displayName: String(data.displayName ?? "Researcher"),
    avatarUrl: typeof data.avatarUrl === "string" ? data.avatarUrl : null,
    bio: typeof data.bio === "string" ? data.bio : null,
    institution: typeof data.institution === "string" ? data.institution : null,
    specializations: Array.isArray(data.specializations) ? (data.specializations as string[]) : [],
    languages: Array.isArray(data.languages) ? (data.languages as string[]) : [],
    interests: Array.isArray(data.interests) ? (data.interests as string[]) : [],
    verifiedResearcher: Boolean(data.verifiedResearcher),
    verifiedBadgeNote: typeof data.verifiedBadgeNote === "string" ? data.verifiedBadgeNote : null,
    showBio: data.showBio !== false,
    showInstitution: data.showInstitution !== false,
    showActivity: data.showActivity !== false,
    showPublicPassports: data.showPublicPassports !== false,
    accountStatus: (data.accountStatus as CommunityProfileRecord["accountStatus"]) ?? "active",
    suspensionReason: typeof data.suspensionReason === "string" ? data.suspensionReason : null,
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

export async function ensureCommunityProfile(user: {
  uid: string;
  displayName?: string | null;
  photoURL?: string | null;
}): Promise<CommunityProfileRecord> {
  const path = `community_profiles/${user.uid}`;
  const ref = doc(db, "community_profiles", user.uid);
  try {
    const snap = await retryOffline(() => getDoc(ref));
    if (snap.exists()) {
      return mapCommunityProfile(user.uid, snap.data() as Record<string, unknown>);
    }
    const safeName = clamp(user.displayName, 80) || "Algerian Epigraphy Researcher";
    await setDoc(ref, {
      userId: user.uid,
      displayName: safeName,
      avatarUrl: clamp(user.photoURL, 1000),
      bio: null,
      institution: null,
      specializations: [],
      languages: ["ar", "fr"],
      interests: [],
      verifiedResearcher: false,
      verifiedBadgeNote: null,
      showBio: true,
      showInstitution: true,
      showActivity: true,
      showPublicPassports: true,
      accountStatus: "active",
      suspensionReason: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const fresh = await getDoc(ref);
    return mapCommunityProfile(user.uid, (fresh.data() ?? { displayName: safeName }) as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getCommunityProfile(userId: string): Promise<CommunityProfileRecord | null> {
  const path = `community_profiles/${userId}`;
  try {
    const snap = await retryOffline(() => getDoc(doc(db, "community_profiles", userId)));
    if (!snap.exists()) return null;
    return mapCommunityProfile(userId, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listCommunityProfiles(): Promise<CommunityProfileRecord[]> {
  const path = "community_profiles";
  try {
    const snap = await retryOffline(() => getDocs(collection(db, "community_profiles")));
    return snap.docs.map((d) => mapCommunityProfile(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateCommunityProfile(
  userId: string,
  patch: Partial<{
    displayName: string;
    avatarUrl: string | null;
    bio: string | null;
    institution: string | null;
    specializations: string[];
    languages: string[];
    interests: string[];
    showBio: boolean;
    showInstitution: boolean;
    showActivity: boolean;
    showPublicPassports: boolean;
  }>,
): Promise<void> {
  const path = `community_profiles/${userId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.displayName !== undefined) payload.displayName = clamp(patch.displayName, 80) ?? "Researcher";
    if (patch.avatarUrl !== undefined) payload.avatarUrl = clamp(patch.avatarUrl, 1000);
    if (patch.bio !== undefined) payload.bio = clamp(patch.bio, 1500);
    if (patch.institution !== undefined) payload.institution = clamp(patch.institution, 180);
    if (patch.specializations !== undefined) payload.specializations = patch.specializations.slice(0, 12);
    if (patch.languages !== undefined) payload.languages = patch.languages.slice(0, 6);
    if (patch.interests !== undefined) payload.interests = patch.interests.slice(0, 12);
    if (patch.showBio !== undefined) payload.showBio = Boolean(patch.showBio);
    if (patch.showInstitution !== undefined) payload.showInstitution = Boolean(patch.showInstitution);
    if (patch.showActivity !== undefined) payload.showActivity = Boolean(patch.showActivity);
    if (patch.showPublicPassports !== undefined) payload.showPublicPassports = Boolean(patch.showPublicPassports);
    await updateDoc(doc(db, "community_profiles", userId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/* ───────────────────────────── Community Posts & Comments ───────────────────────────── */

function mapCommunityPost(id: string, data: Record<string, unknown>): CommunityPostRecord {
  return {
    id,
    authorId: String(data.authorId ?? ""),
    authorName: String(data.authorName ?? "Researcher"),
    authorAvatar: typeof data.authorAvatar === "string" ? data.authorAvatar : null,
    authorVerifiedSnapshot: Boolean(data.authorVerifiedSnapshot),
    status: (data.status as CommunityPostRecord["status"]) ?? "published",
    kind: (data.kind as CommunityPostKind) ?? "publication",
    category: (data.category as CommunityPostCategory) ?? "inscription_reading",
    groupId: typeof data.groupId === "string" ? data.groupId : null,
    groupVisibility: (data.groupVisibility as CommunityPostRecord["groupVisibility"]) ?? null,
    memberIds: Array.isArray(data.memberIds) ? (data.memberIds as string[]) : [],
    title: String(data.title ?? ""),
    body: String(data.body ?? ""),
    epigraphicExcerpt: typeof data.epigraphicExcerpt === "string" ? data.epigraphicExcerpt : null,
    references: Array.isArray(data.references) ? (data.references as string[]) : [],
    tags: Array.isArray(data.tags) ? (data.tags as string[]) : [],
    mediaUrls: Array.isArray(data.mediaUrls) ? (data.mediaUrls as string[]) : [],
    linkedRecordType: (data.linkedRecordType as CommunityPostRecord["linkedRecordType"]) ?? null,
    linkedRecordId: typeof data.linkedRecordId === "string" ? data.linkedRecordId : null,
    linkedPassportSnapshot:
      data.linkedPassportSnapshot && typeof data.linkedPassportSnapshot === "object"
        ? (data.linkedPassportSnapshot as LinkedPassportSnapshot)
        : null,
    peerReviewRequested: Boolean(data.peerReviewRequested),
    commentCount: Number(data.commentCount ?? 0),
    reactionCount: Number(data.reactionCount ?? 0),
    moderationReason: typeof data.moderationReason === "string" ? data.moderationReason : null,
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

export async function listCommunityPosts(options?: {
  viewerId?: string;
  isAdmin?: boolean;
  includeDraftsForOwner?: boolean;
  groupId?: string | null;
}): Promise<CommunityPostRecord[]> {
  const path = "community_posts";
  try {
    const colRef = collection(db, "community_posts");
    const snap = options?.groupId
      ? await retryOffline(() => getDocs(query(colRef, where("groupId", "==", options.groupId))))
      : options?.includeDraftsForOwner && options.viewerId
      ? await retryOffline(() => getDocs(query(colRef, where("authorId", "==", options.viewerId))))
      : options?.isAdmin
      ? await retryOffline(() => getDocs(colRef))
      : await retryOffline(() => getDocs(query(colRef, where("status", "==", "published"))));

    const posts = snap.docs.map((d) => mapCommunityPost(d.id, d.data() as Record<string, unknown>));
    const filtered = posts.filter((p) => {
      if (options?.isAdmin) return true;
      if (p.authorId === options?.viewerId) return true;
      if (p.status !== "published") return false;
      if (!p.groupId || p.groupVisibility === "public") return true;
      return options?.viewerId ? p.memberIds.includes(options.viewerId) : false;
    });
    filtered.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
    return filtered;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCommunityPost(
  author: { uid: string; displayName: string; avatarUrl?: string | null; verifiedResearcher?: boolean },
  input: {
    status: "draft" | "published";
    kind: CommunityPostKind;
    category: CommunityPostCategory;
    title: string;
    body: string;
    epigraphicExcerpt?: string | null;
    references?: string[];
    tags?: string[];
    mediaUrls?: string[];
    group?: CommunityGroupRecord | null;
    linkedRecordType?: "scan" | "field_record" | "passport" | "site" | null;
    linkedRecordId?: string | null;
    linkedPassportSnapshot?: LinkedPassportSnapshot | null;
    peerReviewRequested?: boolean;
  },
): Promise<string> {
  const newRef = doc(collection(db, "community_posts"));
  const path = `community_posts/${newRef.id}`;
  try {
    await setDoc(newRef, {
      authorId: author.uid,
      authorName: clamp(author.displayName, 100) ?? "Researcher",
      authorAvatar: clamp(author.avatarUrl, 1000),
      authorVerifiedSnapshot: Boolean(author.verifiedResearcher),
      status: input.status,
      kind: input.kind,
      category: input.category,
      groupId: input.group ? input.group.id : null,
      groupVisibility: input.group ? input.group.visibility : null,
      memberIds: input.group ? input.group.memberIds.slice(0, 200) : [],
      title: clamp(input.title, 200) ?? "Untitled Study",
      body: clamp(input.body, 12000) ?? "-",
      epigraphicExcerpt: clamp(input.epigraphicExcerpt, 4000),
      references: (input.references ?? []).slice(0, 20),
      tags: (input.tags ?? []).slice(0, 15),
      mediaUrls: (input.mediaUrls ?? []).slice(0, 4),
      linkedRecordType: input.linkedRecordType ?? null,
      linkedRecordId: clamp(input.linkedRecordId, 128),
      linkedPassportSnapshot: input.linkedPassportSnapshot ?? null,
      peerReviewRequested: Boolean(input.peerReviewRequested),
      commentCount: 0,
      reactionCount: 0,
      moderationReason: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCommunityPost(
  postId: string,
  patch: Partial<{
    title: string;
    body: string;
    epigraphicExcerpt: string | null;
    category: CommunityPostCategory;
    kind: CommunityPostKind;
    references: string[];
    tags: string[];
    mediaUrls: string[];
    status: "draft" | "published";
    peerReviewRequested: boolean;
  }>,
): Promise<void> {
  const path = `community_posts/${postId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.title !== undefined) payload.title = clamp(patch.title, 200) ?? "Untitled";
    if (patch.body !== undefined) payload.body = clamp(patch.body, 12000) ?? "-";
    if (patch.epigraphicExcerpt !== undefined) payload.epigraphicExcerpt = clamp(patch.epigraphicExcerpt, 4000);
    if (patch.category !== undefined) payload.category = patch.category;
    if (patch.kind !== undefined) payload.kind = patch.kind;
    if (patch.references !== undefined) payload.references = patch.references.slice(0, 20);
    if (patch.tags !== undefined) payload.tags = patch.tags.slice(0, 15);
    if (patch.mediaUrls !== undefined) payload.mediaUrls = patch.mediaUrls.slice(0, 4);
    if (patch.status !== undefined) payload.status = patch.status;
    if (patch.peerReviewRequested !== undefined) payload.peerReviewRequested = Boolean(patch.peerReviewRequested);
    await updateDoc(doc(db, "community_posts", postId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCommunityPost(postId: string): Promise<void> {
  const path = `community_posts/${postId}`;
  try {
    await deleteDoc(doc(db, "community_posts", postId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listPostComments(postId: string): Promise<CommunityCommentRecord[]> {
  const path = "community_comments";
  try {
    const q = query(collection(db, "community_comments"), where("postId", "==", postId));
    const snap = await retryOffline(() => getDocs(q));
    const items: CommunityCommentRecord[] = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          postId: String(data.postId ?? postId),
          parentCommentId: typeof data.parentCommentId === "string" ? data.parentCommentId : null,
          authorId: String(data.authorId ?? ""),
          authorName: String(data.authorName ?? "Researcher"),
          authorAvatar: typeof data.authorAvatar === "string" ? data.authorAvatar : null,
          body: String(data.body ?? ""),
          epigraphicExcerpt: typeof data.epigraphicExcerpt === "string" ? data.epigraphicExcerpt : null,
          linkedPassportSnapshot:
            data.linkedPassportSnapshot && typeof data.linkedPassportSnapshot === "object"
              ? (data.linkedPassportSnapshot as LinkedPassportSnapshot)
              : null,
          status: (data.status as CommunityCommentRecord["status"]) ?? "published",
          moderationReason: typeof data.moderationReason === "string" ? data.moderationReason : null,
          createdAt: toIso(data.createdAt),
          updatedAt: toIso(data.updatedAt),
        };
      })
      .filter((c) => c.status === "published");
    items.sort((a, b) => (a.createdAt > b.createdAt ? 1 : -1));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addCommunityComment(
  author: { uid: string; displayName: string; avatarUrl?: string | null },
  input: {
    post: CommunityPostRecord;
    parentCommentId?: string | null;
    parentAuthorId?: string | null;
    body: string;
    epigraphicExcerpt?: string | null;
    linkedPassportSnapshot?: LinkedPassportSnapshot | null;
  },
): Promise<string> {
  const newRef = doc(collection(db, "community_comments"));
  const path = `community_comments/${newRef.id}`;
  try {
    await setDoc(newRef, {
      postId: input.post.id,
      parentCommentId: clamp(input.parentCommentId, 128),
      authorId: author.uid,
      authorName: clamp(author.displayName, 100) ?? "Researcher",
      authorAvatar: clamp(author.avatarUrl, 1000),
      body: clamp(input.body, 4000) ?? "-",
      epigraphicExcerpt: clamp(input.epigraphicExcerpt, 2000),
      linkedPassportSnapshot: input.linkedPassportSnapshot ?? null,
      status: "published",
      moderationReason: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, "community_posts", input.post.id), {
      commentCount: (input.post.commentCount ?? 0) + 1,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);

    // Notify post author or parent commenter (strictly avoiding self-notification)
    const targetRecipient = input.parentAuthorId && input.parentAuthorId !== author.uid
      ? input.parentAuthorId
      : input.post.authorId !== author.uid
      ? input.post.authorId
      : null;

    if (targetRecipient) {
      await createUserNotification({
        recipientId: targetRecipient,
        actorId: author.uid,
        actorName: author.displayName,
        type: input.parentCommentId ? "reply" : "comment",
        title: input.parentCommentId ? "New reply to your comment" : "New discussion comment",
        body: `${author.displayName}: ${input.body.slice(0, 120)}`,
        targetPath: `/community?post=${input.post.id}`,
        dedupKey: `${input.parentCommentId ? "reply" : "comment"}_${input.post.id}_${author.uid}_${newRef.id.slice(0, 8)}`,
      });
    }

    return newRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleCommunityReaction(
  post: CommunityPostRecord,
  userId: string,
  userName: string,
  type: CommunityReactionType,
): Promise<{ reacted: boolean; nextCount: number }> {
  const id = `${post.id}_${userId}`;
  const ref = doc(db, "community_reactions", id);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await deleteDoc(ref);
      const nextCount = Math.max(0, (post.reactionCount ?? 1) - 1);
      await updateDoc(doc(db, "community_posts", post.id), {
        reactionCount: nextCount,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
      return { reacted: false, nextCount };
    }
    await setDoc(ref, {
      postId: post.id,
      userId,
      type,
      createdAt: serverTimestamp(),
    });
    const nextCount = (post.reactionCount ?? 0) + 1;
    await updateDoc(doc(db, "community_posts", post.id), {
      reactionCount: nextCount,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);

    if (post.authorId !== userId) {
      await createUserNotification({
        recipientId: post.authorId,
        actorId: userId,
        actorName: userName,
        type: "reaction",
        title: "Scientific appreciation on your study",
        body: `${userName} marked "${post.title.slice(0, 80)}" as ${type}`,
        targetPath: `/community?post=${post.id}`,
        dedupKey: `react_${post.id}_${userId}`,
      });
    }
    return { reacted: true, nextCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `community_reactions/${id}`);
  }
}

export async function listUserReactionsAndSaves(userId: string): Promise<{
  reactedPostIds: Record<string, CommunityReactionType>;
  savedPostIds: Set<string>;
}> {
  try {
    const [reactSnap, saveSnap] = await Promise.all([
      getDocs(query(collection(db, "community_reactions"), where("userId", "==", userId))),
      getDocs(query(collection(db, "community_saves"), where("userId", "==", userId))),
    ]);
    const reactedPostIds: Record<string, CommunityReactionType> = {};
    for (const d of reactSnap.docs) {
      const data = d.data();
      if (typeof data.postId === "string") {
        reactedPostIds[data.postId] = (data.type as CommunityReactionType) ?? "helpful";
      }
    }
    const savedPostIds = new Set<string>();
    for (const d of saveSnap.docs) {
      const data = d.data();
      if (typeof data.postId === "string") savedPostIds.add(data.postId);
    }
    return { reactedPostIds, savedPostIds };
  } catch {
    return { reactedPostIds: {}, savedPostIds: new Set() };
  }
}

export async function toggleCommunitySave(postId: string, userId: string): Promise<boolean> {
  const id = `${postId}_${userId}`;
  const ref = doc(db, "community_saves", id);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await deleteDoc(ref);
      return false;
    }
    await setDoc(ref, {
      postId,
      userId,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `community_saves/${id}`);
  }
}

/* ───────────────────────────── Research Groups ───────────────────────────── */

function mapCommunityGroup(id: string, data: Record<string, unknown>): CommunityGroupRecord {
  return {
    id,
    creatorId: String(data.creatorId ?? ""),
    creatorName: String(data.creatorName ?? "Researcher"),
    name: String(data.name ?? ""),
    description: String(data.description ?? ""),
    topicCategory: String(data.topicCategory ?? "General Epigraphy"),
    visibility: (data.visibility as CommunityGroupRecord["visibility"]) ?? "public",
    status: (data.status as CommunityGroupRecord["status"]) ?? "active",
    memberIds: Array.isArray(data.memberIds) ? (data.memberIds as string[]) : [],
    moderatorIds: Array.isArray(data.moderatorIds) ? (data.moderatorIds as string[]) : [],
    memberCount: Number(data.memberCount ?? 1),
    sharedReferences: Array.isArray(data.sharedReferences)
      ? (data.sharedReferences as Array<{ title: string; citation: string; url?: string }>)
      : [],
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  };
}

export async function listCommunityGroups(viewerId: string, isAdmin = false): Promise<CommunityGroupRecord[]> {
  const path = "community_groups";
  try {
    const snap = await retryOffline(() => getDocs(collection(db, "community_groups")));
    const groups = snap.docs.map((d) => mapCommunityGroup(d.id, d.data() as Record<string, unknown>));
    const visible = groups.filter(
      (g) => isAdmin || g.visibility !== "private" || g.memberIds.includes(viewerId) || g.creatorId === viewerId,
    );
    visible.sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1));
    return visible;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getCommunityGroup(groupId: string): Promise<CommunityGroupRecord | null> {
  const path = `community_groups/${groupId}`;
  try {
    const snap = await retryOffline(() => getDoc(doc(db, "community_groups", groupId)));
    if (!snap.exists()) return null;
    return mapCommunityGroup(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createCommunityGroup(
  creator: { uid: string; displayName: string },
  input: {
    name: string;
    description: string;
    topicCategory: string;
    visibility: "public" | "private" | "approval";
  },
): Promise<string> {
  const groupRef = doc(collection(db, "community_groups"));
  const memberRef = doc(db, "community_group_members", `${groupRef.id}_${creator.uid}`);
  const path = `community_groups/${groupRef.id}`;
  try {
    await setDoc(groupRef, {
      creatorId: creator.uid,
      creatorName: clamp(creator.displayName, 100) ?? "Researcher",
      name: clamp(input.name, 140) ?? "Epigraphy Group",
      description: clamp(input.description, 2000) ?? "-",
      topicCategory: clamp(input.topicCategory, 80) ?? "Algerian Epigraphy",
      visibility: input.visibility,
      status: "active",
      memberIds: [creator.uid],
      moderatorIds: [creator.uid],
      memberCount: 1,
      sharedReferences: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(memberRef, {
      groupId: groupRef.id,
      userId: creator.uid,
      userName: clamp(creator.displayName, 100) ?? "Researcher",
      role: "owner",
      status: "active",
      invitedBy: null,
      requestMessage: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return groupRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function joinPublicCommunityGroup(
  group: CommunityGroupRecord,
  user: { uid: string; displayName: string },
): Promise<void> {
  if (group.memberIds.includes(user.uid)) return;
  const groupRef = doc(db, "community_groups", group.id);
  const memberRef = doc(db, "community_group_members", `${group.id}_${user.uid}`);
  try {
    await updateDoc(groupRef, {
      memberIds: [...group.memberIds, user.uid],
      memberCount: group.memberCount + 1,
      updatedAt: serverTimestamp(),
    });
    await setDoc(memberRef, {
      groupId: group.id,
      userId: user.uid,
      userName: clamp(user.displayName, 100) ?? "Researcher",
      role: "member",
      status: "active",
      invitedBy: null,
      requestMessage: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `community_groups/${group.id}`);
  }
}

export async function requestJoinCommunityGroup(
  group: CommunityGroupRecord,
  user: { uid: string; displayName: string },
  message?: string,
): Promise<void> {
  const memberRef = doc(db, "community_group_members", `${group.id}_${user.uid}`);
  try {
    await setDoc(memberRef, {
      groupId: group.id,
      userId: user.uid,
      userName: clamp(user.displayName, 100) ?? "Researcher",
      role: "member",
      status: "pending",
      invitedBy: null,
      requestMessage: clamp(message, 400),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (group.creatorId !== user.uid) {
      await createUserNotification({
        recipientId: group.creatorId,
        actorId: user.uid,
        actorName: user.displayName,
        type: "group_invite",
        title: `Join request: ${group.name}`,
        body: `${user.displayName} requested to join "${group.name}".`,
        targetPath: `/community/groups/${group.id}`,
        dedupKey: `joinreq_${group.id}_${user.uid}`,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `community_group_members/${group.id}_${user.uid}`);
  }
}

export async function inviteMemberToGroup(
  group: CommunityGroupRecord,
  inviter: { uid: string; displayName: string },
  targetUser: { userId: string; displayName: string },
): Promise<void> {
  const memberRef = doc(db, "community_group_members", `${group.id}_${targetUser.userId}`);
  try {
    await setDoc(memberRef, {
      groupId: group.id,
      userId: targetUser.userId,
      userName: clamp(targetUser.displayName, 100) ?? "Researcher",
      role: "member",
      status: "invited",
      invitedBy: inviter.uid,
      requestMessage: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await createUserNotification({
      recipientId: targetUser.userId,
      actorId: inviter.uid,
      actorName: inviter.displayName,
      type: "group_invite",
      title: `Invitation: ${group.name}`,
      body: `${inviter.displayName} invited you to research group "${group.name}".`,
      targetPath: `/community/groups/${group.id}`,
      dedupKey: `invite_${group.id}_${targetUser.userId}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `community_group_members/${group.id}_${targetUser.userId}`);
  }
}

export async function approveOrRejectGroupMember(
  group: CommunityGroupRecord,
  membership: CommunityGroupMemberRecord,
  actorId: string,
  decision: "active" | "rejected" | "removed",
): Promise<void> {
  const memberRef = doc(db, "community_group_members", membership.id);
  const groupRef = doc(db, "community_groups", group.id);
  try {
    await updateDoc(memberRef, {
      status: decision,
      updatedAt: serverTimestamp(),
    });
    const nextMembers =
      decision === "active"
        ? Array.from(new Set([...group.memberIds, membership.userId]))
        : group.memberIds.filter((id) => id !== membership.userId);
    await updateDoc(groupRef, {
      memberIds: nextMembers,
      memberCount: Math.max(1, nextMembers.length),
      updatedAt: serverTimestamp(),
    });
    if (decision === "active") {
      await createUserNotification({
        recipientId: membership.userId,
        actorId,
        actorName: null,
        type: "group_approved",
        title: `Approved: ${group.name}`,
        body: `Your membership in "${group.name}" is now active.`,
        targetPath: `/community/groups/${group.id}`,
        dedupKey: `grp_approved_${group.id}_${membership.userId}`,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `community_group_members/${membership.id}`);
  }
}

export async function listGroupMembers(groupId: string): Promise<CommunityGroupMemberRecord[]> {
  const path = "community_group_members";
  try {
    const q = query(collection(db, "community_group_members"), where("groupId", "==", groupId));
    const snap = await retryOffline(() => getDocs(q));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        groupId: String(data.groupId ?? groupId),
        userId: String(data.userId ?? ""),
        userName: String(data.userName ?? "Researcher"),
        role: (data.role as CommunityGroupMemberRecord["role"]) ?? "member",
        status: (data.status as CommunityGroupMemberRecord["status"]) ?? "active",
        invitedBy: typeof data.invitedBy === "string" ? data.invitedBy : null,
        requestMessage: typeof data.requestMessage === "string" ? data.requestMessage : null,
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function addGroupSharedReference(
  group: CommunityGroupRecord,
  refItem: { title: string; citation: string; url?: string },
): Promise<void> {
  const path = `community_groups/${group.id}`;
  try {
    const nextRefs = [...group.sharedReferences, refItem].slice(0, 30);
    await updateDoc(doc(db, "community_groups", group.id), {
      sharedReferences: nextRefs,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/* ───────────────────────────── Peer Review Workflow ───────────────────────────── */

export async function listPeerReviewRequests(): Promise<PeerReviewRequestRecord[]> {
  const path = "peer_review_requests";
  try {
    const snap = await retryOffline(() => getDocs(collection(db, "peer_review_requests")));
    const items: PeerReviewRequestRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        authorId: String(data.authorId ?? ""),
        authorName: String(data.authorName ?? "Researcher"),
        title: String(data.title ?? ""),
        linkedScanId: typeof data.linkedScanId === "string" ? data.linkedScanId : null,
        linkedPostId: typeof data.linkedPostId === "string" ? data.linkedPostId : null,
        sourceText: String(data.sourceText ?? ""),
        proposedReading: String(data.proposedReading ?? ""),
        proposedTranslation: typeof data.proposedTranslation === "string" ? data.proposedTranslation : null,
        historicalContext: typeof data.historicalContext === "string" ? data.historicalContext : null,
        sources: Array.isArray(data.sources) ? (data.sources as string[]) : [],
        notes: typeof data.notes === "string" ? data.notes : null,
        status: (data.status as PeerReviewRequestRecord["status"]) ?? "open",
        acceptedRevisionHistory: Array.isArray(data.acceptedRevisionHistory)
          ? (data.acceptedRevisionHistory as PeerReviewRequestRecord["acceptedRevisionHistory"])
          : [],
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      };
    });
    items.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createPeerReviewRequest(
  author: { uid: string; displayName: string },
  input: {
    title: string;
    linkedScanId?: string | null;
    linkedPostId?: string | null;
    sourceText: string;
    proposedReading: string;
    proposedTranslation?: string | null;
    historicalContext?: string | null;
    sources?: string[];
    notes?: string | null;
  },
): Promise<string> {
  const newRef = doc(collection(db, "peer_review_requests"));
  const path = `peer_review_requests/${newRef.id}`;
  try {
    await setDoc(newRef, {
      authorId: author.uid,
      authorName: clamp(author.displayName, 100) ?? "Researcher",
      title: clamp(input.title, 200) ?? "Epigraphic Reading Review",
      linkedScanId: clamp(input.linkedScanId, 128),
      linkedPostId: clamp(input.linkedPostId, 128),
      sourceText: clamp(input.sourceText, 4000) ?? "-",
      proposedReading: clamp(input.proposedReading, 4000) ?? "-",
      proposedTranslation: clamp(input.proposedTranslation, 4000),
      historicalContext: clamp(input.historicalContext, 4000),
      sources: (input.sources ?? []).slice(0, 20),
      notes: clamp(input.notes, 2000),
      status: "open",
      acceptedRevisionHistory: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listPeerReviewComments(reviewId: string): Promise<PeerReviewCommentRecord[]> {
  const path = "peer_review_comments";
  try {
    const q = query(collection(db, "peer_review_comments"), where("reviewId", "==", reviewId));
    const snap = await retryOffline(() => getDocs(q));
    const items: PeerReviewCommentRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        reviewId: String(data.reviewId ?? reviewId),
        reviewerId: String(data.reviewerId ?? ""),
        reviewerName: String(data.reviewerName ?? "Reviewer"),
        suggestedReading: typeof data.suggestedReading === "string" ? data.suggestedReading : null,
        suggestedTranslation: typeof data.suggestedTranslation === "string" ? data.suggestedTranslation : null,
        methodologicalNotes: String(data.methodologicalNotes ?? ""),
        verdict: (data.verdict as PeerReviewCommentRecord["verdict"]) ?? "comment",
        status: (data.status as PeerReviewCommentRecord["status"]) ?? "open",
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      };
    });
    items.sort((a, b) => (a.createdAt > b.createdAt ? 1 : -1));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitPeerReviewComment(
  reviewer: { uid: string; displayName: string },
  review: PeerReviewRequestRecord,
  input: {
    suggestedReading?: string | null;
    suggestedTranslation?: string | null;
    methodologicalNotes: string;
    verdict: PeerReviewCommentRecord["verdict"];
  },
): Promise<string> {
  const newRef = doc(collection(db, "peer_review_comments"));
  const path = `peer_review_comments/${newRef.id}`;
  try {
    await setDoc(newRef, {
      reviewId: review.id,
      reviewerId: reviewer.uid,
      reviewerName: clamp(reviewer.displayName, 100) ?? "Reviewer",
      suggestedReading: clamp(input.suggestedReading, 4000),
      suggestedTranslation: clamp(input.suggestedTranslation, 4000),
      methodologicalNotes: clamp(input.methodologicalNotes, 4000) ?? "-",
      verdict: input.verdict,
      status: "open",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (review.authorId !== reviewer.uid) {
      await updateDoc(doc(db, "peer_review_requests", review.id), {
        status: input.verdict === "suggest_revision" ? "revisions_suggested" : "in_review",
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);

      await createUserNotification({
        recipientId: review.authorId,
        actorId: reviewer.uid,
        actorName: reviewer.displayName,
        type: "peer_review_comment",
        title: `Peer review note on "${review.title}"`,
        body: `${reviewer.displayName} submitted collaborative feedback (${input.verdict}).`,
        targetPath: `/community?tab=peer-review&review=${review.id}`,
        dedupKey: `pr_${review.id}_${newRef.id.slice(0, 8)}`,
      });
    }
    return newRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function authorRespondToPeerReview(
  review: PeerReviewRequestRecord,
  comment: PeerReviewCommentRecord,
  decision: "accepted_by_author" | "declined_by_author",
): Promise<void> {
  try {
    await updateDoc(doc(db, "peer_review_comments", comment.id), {
      status: decision,
      updatedAt: serverTimestamp(),
    });
    if (decision === "accepted_by_author" && comment.suggestedReading) {
      const nextHistory = [
        ...review.acceptedRevisionHistory,
        {
          timestamp: new Date().toISOString(),
          previousReading: review.proposedReading,
          acceptedCommentId: comment.id,
          reviewerName: comment.reviewerName,
        },
      ].slice(-30);
      await updateDoc(doc(db, "peer_review_requests", review.id), {
        proposedReading: clamp(comment.suggestedReading, 4000) ?? review.proposedReading,
        proposedTranslation: comment.suggestedTranslation
          ? clamp(comment.suggestedTranslation, 4000)
          : review.proposedTranslation,
        acceptedRevisionHistory: nextHistory,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `peer_review_comments/${comment.id}`);
  }
}

/* ───────────────────────────── Notifications (With Dedup) ───────────────────────────── */

export async function createUserNotification(input: {
  recipientId: string;
  actorId: string;
  actorName?: string | null;
  type: UserNotificationRecord["type"];
  title: string;
  body: string;
  targetPath?: string | null;
  dedupKey?: string | null;
}): Promise<void> {
  if (!input.recipientId || input.recipientId === input.actorId) return;
  try {
    // Deterministic or random ID depending on dedupKey
    const cleanKey = input.dedupKey ? input.dedupKey.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 110) : null;
    const notifRef = cleanKey
      ? doc(db, "user_notifications", cleanKey)
      : doc(collection(db, "user_notifications"));

    if (cleanKey) {
      const existingSnap = await getDoc(notifRef).catch(() => null);
      if (existingSnap?.exists()) return; // Deduplicated!
    }

    await setDoc(notifRef, {
      recipientId: input.recipientId,
      actorId: input.actorId,
      actorName: clamp(input.actorName, 100),
      type: input.type,
      title: clamp(input.title, 180) ?? "Notification",
      body: clamp(input.body, 500) ?? "-",
      targetPath: clamp(input.targetPath, 240),
      dedupKey: clamp(input.dedupKey, 160),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.error("Failed to create notification:", err);
  }
}

export async function listUserNotifications(userId: string): Promise<UserNotificationRecord[]> {
  const path = "user_notifications";
  try {
    const q = query(collection(db, "user_notifications"), where("recipientId", "==", userId));
    const snap = await retryOffline(() => getDocs(q));
    const items: UserNotificationRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        recipientId: String(data.recipientId ?? userId),
        actorId: String(data.actorId ?? ""),
        actorName: typeof data.actorName === "string" ? data.actorName : null,
        type: (data.type as UserNotificationRecord["type"]) ?? "comment",
        title: String(data.title ?? ""),
        body: String(data.body ?? ""),
        targetPath: typeof data.targetPath === "string" ? data.targetPath : null,
        dedupKey: typeof data.dedupKey === "string" ? data.dedupKey : null,
        read: Boolean(data.read),
        createdAt: toIso(data.createdAt),
      };
    });
    items.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeUserNotifications(
  userId: string,
  onData: (items: UserNotificationRecord[]) => void,
): Unsubscribe {
  const q = query(collection(db, "user_notifications"), where("recipientId", "==", userId));
  return onSnapshot(
    q,
    (snap) => {
      const items: UserNotificationRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          recipientId: String(data.recipientId ?? userId),
          actorId: String(data.actorId ?? ""),
          actorName: typeof data.actorName === "string" ? data.actorName : null,
          type: (data.type as UserNotificationRecord["type"]) ?? "comment",
          title: String(data.title ?? ""),
          body: String(data.body ?? ""),
          targetPath: typeof data.targetPath === "string" ? data.targetPath : null,
          dedupKey: typeof data.dedupKey === "string" ? data.dedupKey : null,
          read: Boolean(data.read),
          createdAt: toIso(data.createdAt),
        };
      });
      items.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
      onData(items);
    },
    (err) => console.error("Notification subscription error:", err),
  );
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, "user_notifications", notificationId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `user_notifications/${notificationId}`);
  }
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  try {
    const items = await listUserNotifications(userId);
    const unread = items.filter((n) => !n.read);
    if (unread.length === 0) return;
    const batch = writeBatch(db);
    for (const item of unread.slice(0, 400)) {
      batch.update(doc(db, "user_notifications", item.id), { read: true });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, "user_notifications");
  }
}

/* ───────────────────────────── Moderation & Reporting ───────────────────────────── */

export async function submitCommunityReport(
  reporterId: string,
  input: {
    targetType: CommunityReportRecord["targetType"];
    targetId: string;
    targetOwnerId?: string | null;
    reason: CommunityReportRecord["reason"];
    details?: string | null;
  },
): Promise<string> {
  const newRef = doc(collection(db, "community_reports"));
  const path = `community_reports/${newRef.id}`;
  try {
    await setDoc(newRef, {
      reporterId,
      targetType: input.targetType,
      targetId: input.targetId,
      targetOwnerId: clamp(input.targetOwnerId, 128),
      reason: input.reason,
      details: clamp(input.details, 1500),
      status: "open",
      resolvedBy: null,
      resolutionNote: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listCommunityReports(userId: string, isAdmin = false): Promise<CommunityReportRecord[]> {
  const path = "community_reports";
  try {
    const q = isAdmin
      ? query(collection(db, "community_reports"))
      : query(collection(db, "community_reports"), where("reporterId", "==", userId));
    const snap = await retryOffline(() => getDocs(q));
    const items: CommunityReportRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        reporterId: String(data.reporterId ?? ""),
        targetType: (data.targetType as CommunityReportRecord["targetType"]) ?? "post",
        targetId: String(data.targetId ?? ""),
        targetOwnerId: typeof data.targetOwnerId === "string" ? data.targetOwnerId : null,
        reason: (data.reason as CommunityReportRecord["reason"]) ?? "other",
        details: typeof data.details === "string" ? data.details : null,
        status: (data.status as CommunityReportRecord["status"]) ?? "open",
        resolvedBy: typeof data.resolvedBy === "string" ? data.resolvedBy : null,
        resolutionNote: typeof data.resolutionNote === "string" ? data.resolutionNote : null,
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      };
    });
    items.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listModerationLogsAdmin(): Promise<CommunityModerationLogRecord[]> {
  const path = "community_moderation_logs";
  try {
    const snap = await retryOffline(() => getDocs(collection(db, "community_moderation_logs")));
    const items: CommunityModerationLogRecord[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        actorId: String(data.actorId ?? ""),
        actorEmail: typeof data.actorEmail === "string" ? data.actorEmail : null,
        action: (data.action as CommunityModerationLogRecord["action"]) ?? "hide_post",
        targetType: String(data.targetType ?? ""),
        targetId: String(data.targetId ?? ""),
        reason: String(data.reason ?? ""),
        reportId: typeof data.reportId === "string" ? data.reportId : null,
        createdAt: toIso(data.createdAt),
      };
    });
    items.sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminExecuteModerationAction(
  admin: { uid: string; email?: string | null },
  input: {
    action: CommunityModerationLogRecord["action"];
    targetType: "post" | "comment" | "user" | "report";
    targetId: string;
    reason: string;
    reportId?: string | null;
    targetOwnerId?: string | null;
  },
): Promise<void> {
  try {
    if (input.action === "hide_post" || input.action === "remove_post") {
      await updateDoc(doc(db, "community_posts", input.targetId), {
        status: input.action === "remove_post" ? "removed" : "hidden",
        moderationReason: clamp(input.reason, 500),
        updatedAt: serverTimestamp(),
      });
    } else if (input.action === "hide_comment") {
      await updateDoc(doc(db, "community_comments", input.targetId), {
        status: "hidden",
        moderationReason: clamp(input.reason, 500),
        updatedAt: serverTimestamp(),
      });
    } else if (input.action === "warn_user" || input.action === "suspend_user" || input.action === "restore") {
      await updateDoc(doc(db, "community_profiles", input.targetId), {
        accountStatus: input.action === "suspend_user" ? "suspended" : input.action === "warn_user" ? "warned" : "active",
        suspensionReason: input.action === "restore" ? null : clamp(input.reason, 400),
        updatedAt: serverTimestamp(),
      });
    } else if (input.action === "verify_researcher" || input.action === "unverify_researcher") {
      await updateDoc(doc(db, "community_profiles", input.targetId), {
        verifiedResearcher: input.action === "verify_researcher",
        verifiedBadgeNote: input.action === "verify_researcher" ? clamp(input.reason, 200) : null,
        updatedAt: serverTimestamp(),
      });
    }

    if (input.reportId) {
      await updateDoc(doc(db, "community_reports", input.reportId), {
        status: input.action === "dismiss_report" ? "dismissed" : "resolved_action",
        resolvedBy: admin.uid,
        resolutionNote: clamp(input.reason, 500),
        updatedAt: serverTimestamp(),
      });
    }

    const logRef = doc(collection(db, "community_moderation_logs"));
    await setDoc(logRef, {
      actorId: admin.uid,
      actorEmail: clamp(admin.email, 254),
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: clamp(input.reason, 600) ?? "Moderation action",
      reportId: clamp(input.reportId, 128),
      createdAt: serverTimestamp(),
    });

    if (input.targetOwnerId && input.targetOwnerId !== admin.uid && input.action !== "dismiss_report") {
      await createUserNotification({
        recipientId: input.targetOwnerId,
        actorId: admin.uid,
        actorName: "Community Moderation",
        type: "moderation",
        title: "Moderation update on your account/content",
        body: `Action: ${input.action}. Reason: ${input.reason.slice(0, 180)}`,
        targetPath: "/community",
        dedupKey: `mod_${logRef.id.slice(0, 12)}`,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, "community_moderation_logs");
  }
}
