import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  BadgeCheck,
  BookOpen,
  Check,
  FileCheck2,
  Filter,
  HelpCircle,
  History,
  ImagePlus,
  Loader2,
  Lock,
  MessageSquare,
  Plus,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import { SectionFadeIn } from "@/components/layout/PageTransition";
import PostCard from "@/components/community/PostCard";
import {
  GROUP_TOPICS,
  POST_CATEGORIES,
  POST_KINDS,
  REPORT_REASONS,
  REVIEW_VERDICTS,
  buildPassportSnapshotFromField,
  buildPassportSnapshotFromScan,
  buildPassportSnapshotFromSiteName,
  compressCommunityImageFile,
  localizeLabel,
} from "@/components/community/communityConstants";
import { useRegisterAssistantContext } from "@/contexts/AssistantContext";
import { SITE_PROFILES } from "@/data/algeriaAtlasData";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import {
  checkIsAdmin,
  listPublicFieldRecords,
  listUserScans,
  type FieldRecord,
  type ScanRecord,
} from "@/lib/firestoreStore";
import {
  adminExecuteModerationAction,
  authorRespondToPeerReview,
  createCommunityGroup,
  createCommunityPost,
  createPeerReviewRequest,
  deleteCommunityPost,
  ensureCommunityProfile,
  joinPublicCommunityGroup,
  listCommunityGroups,
  listCommunityPosts,
  listCommunityProfiles,
  listCommunityReports,
  listModerationLogsAdmin,
  listPeerReviewComments,
  listPeerReviewRequests,
  listUserReactionsAndSaves,
  requestJoinCommunityGroup,
  submitCommunityReport,
  submitPeerReviewComment,
  toggleCommunityReaction,
  toggleCommunitySave,
  updateCommunityPost,
  type CommunityGroupRecord,
  type CommunityModerationLogRecord,
  type CommunityPostCategory,
  type CommunityPostKind,
  type CommunityPostRecord,
  type CommunityProfileRecord,
  type CommunityReactionType,
  type CommunityReportRecord,
  type LinkedPassportSnapshot,
  type PeerReviewCommentRecord,
  type PeerReviewRequestRecord,
} from "@/lib/phase7Store";
import { toast } from "sonner";

type CommunityTab = "feed" | "qa" | "groups" | "peer-review" | "researchers" | "moderation";

const CommunityPage = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { lang, dir } = useLanguage();
  const isAr = lang === "ar";
  const isFr = lang === "fr";

  const initialTab = (searchParams.get("tab") as CommunityTab) || "feed";
  const focusedReviewId = searchParams.get("review");

  const [activeTab, setActiveTab] = useState<CommunityTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [myProfile, setMyProfile] = useState<CommunityProfileRecord | null>(null);

  // Shared Community State
  const [posts, setPosts] = useState<CommunityPostRecord[]>([]);
  const [reactedPostIds, setReactedPostIds] = useState<Record<string, CommunityReactionType>>({});
  const [savedPostIds, setSavedPostIds] = useState<Set<string>>(new Set());
  const [groups, setGroups] = useState<CommunityGroupRecord[]>([]);
  const [peerReviews, setPeerReviews] = useState<PeerReviewRequestRecord[]>([]);
  const [profiles, setProfiles] = useState<CommunityProfileRecord[]>([]);
  const [userScans, setUserScans] = useState<ScanRecord[]>([]);
  const [publicFields, setPublicFields] = useState<FieldRecord[]>([]);

  // Feed Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<CommunityPostCategory | "all">("all");
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [showMyDrafts, setShowMyDrafts] = useState(false);

  // Composer State
  const [composerOpen, setComposerOpen] = useState(false);
  const [postKind, setPostKind] = useState<CommunityPostKind>("publication");
  const [postCategory, setPostCategory] = useState<CommunityPostCategory>("inscription_reading");
  const [postTitle, setPostTitle] = useState("");
  const [postBody, setPostBody] = useState("");
  const [postExcerpt, setPostExcerpt] = useState("");
  const [postRefsText, setPostRefsText] = useState("");
  const [postTagsText, setPostTagsText] = useState("");
  const [postMediaUrls, setPostMediaUrls] = useState<string[]>([]);
  const [linkChoice, setLinkChoice] = useState("");
  const [peerReviewReq, setPeerReviewReq] = useState(false);
  const [submittingPost, setSubmittingPost] = useState(false);

  // Group Creation State
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupDesc, setGroupDesc] = useState("");
  const [groupTopic, setGroupTopic] = useState(GROUP_TOPICS[0].id);
  const [groupVisibility, setGroupVisibility] = useState<"public" | "approval" | "private">("public");
  const [creatingGroup, setCreatingGroup] = useState(false);

  // Peer Review State
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [revTitle, setRevTitle] = useState("");
  const [revScanId, setRevScanId] = useState("");
  const [revSourceText, setRevSourceText] = useState("");
  const [revProposedReading, setRevProposedReading] = useState("");
  const [revProposedTrans, setRevProposedTrans] = useState("");
  const [revContext, setRevContext] = useState("");
  const [revSourcesText, setRevSourcesText] = useState("");
  const [revNotes, setRevNotes] = useState("");
  const [creatingReview, setCreatingReview] = useState(false);
  const [expandedReviewId, setExpandedReviewId] = useState<string | null>(focusedReviewId);
  const [reviewCommentsById, setReviewCommentsById] = useState<Record<string, PeerReviewCommentRecord[]>>({});
  const [loadingReviewComments, setLoadingReviewComments] = useState<string | null>(null);
  const [revCommentNotes, setRevCommentNotes] = useState("");
  const [revCommentReading, setRevCommentReading] = useState("");
  const [revCommentTrans, setRevCommentTrans] = useState("");
  const [revCommentVerdict, setRevCommentVerdict] = useState<PeerReviewCommentRecord["verdict"]>("comment");
  const [submittingReviewComment, setSubmittingReviewComment] = useState(false);

  // Researchers Search
  const [researcherSearch, setResearcherSearch] = useState("");

  // Report Modal State
  const [reportTarget, setReportTarget] = useState<{
    targetType: "post" | "comment" | "user" | "group";
    targetId: string;
    targetOwnerId: string | null;
  } | null>(null);
  const [reportReason, setReportReason] = useState<CommunityReportRecord["reason"]>("misinformation");
  const [reportDetails, setReportDetails] = useState("");
  const [submittingReport, setSubmittingReport] = useState(false);

  // Admin Moderation State
  const [reports, setReports] = useState<CommunityReportRecord[]>([]);
  const [modLogs, setModLogs] = useState<CommunityModerationLogRecord[]>([]);
  const [modReasonByReport, setModReasonByReport] = useState<Record<string, string>>({});
  const [modActionByReport, setModActionByReport] = useState<
    Record<string, CommunityModerationLogRecord["action"]>
  >({});
  const [executingModId, setExecutingModId] = useState<string | null>(null);

  useRegisterAssistantContext({
    contextType: "community",
    title: isAr ? "المجتمع العلمي للنقوش" : isFr ? "Communauté Scientifique" : "Scientific Community",
    extra: {
      activeTab,
      totalPosts: posts.length,
      totalGroups: groups.length,
      openPeerReviews: peerReviews.filter((r) => r.status !== "closed").length,
    },
  });

  const hydrateCommunity = useCallback(async () => {
    if (!user?.uid) return;
    setLoading(true);
    try {
      const [profile, adminFlag] = await Promise.all([
        ensureCommunityProfile({
          uid: user.uid,
          displayName: user.displayName,
          photoURL: user.photoURL,
        }),
        checkIsAdmin({ uid: user.uid, email: user.email }),
      ]);
      setMyProfile(profile);
      setIsAdmin(adminFlag);

      const [
        publishedPosts,
        ownerDrafts,
        reactSaves,
        groupList,
        reviewList,
        profileList,
        scans,
        pubFields,
      ] = await Promise.all([
        listCommunityPosts({ viewerId: user.uid, isAdmin: adminFlag, includeDraftsForOwner: false }).catch(
          () => [] as CommunityPostRecord[],
        ),
        listCommunityPosts({ viewerId: user.uid, isAdmin: adminFlag, includeDraftsForOwner: true }).catch(
          () => [] as CommunityPostRecord[],
        ),
        listUserReactionsAndSaves(user.uid),
        listCommunityGroups(user.uid, adminFlag).catch(() => [] as CommunityGroupRecord[]),
        listPeerReviewRequests().catch(() => [] as PeerReviewRequestRecord[]),
        listCommunityProfiles().catch(() => [] as CommunityProfileRecord[]),
        listUserScans(user.uid).catch(() => [] as ScanRecord[]),
        listPublicFieldRecords().catch(() => [] as FieldRecord[]),
      ]);

      const postMap = new Map<string, CommunityPostRecord>();
      for (const p of [...publishedPosts, ...ownerDrafts]) postMap.set(p.id, p);
      const mergedPosts = Array.from(postMap.values()).sort((a, b) =>
        b.createdAt > a.createdAt ? 1 : -1,
      );

      setPosts(mergedPosts);
      setReactedPostIds(reactSaves.reactedPostIds);
      setSavedPostIds(reactSaves.savedPostIds);
      setGroups(groupList);
      setPeerReviews(reviewList);
      setProfiles(profileList);
      setUserScans(scans);
      setPublicFields(pubFields);

      if (adminFlag) {
        const [reps, logs] = await Promise.all([
          listCommunityReports(user.uid, true).catch(() => [] as CommunityReportRecord[]),
          listModerationLogsAdmin().catch(() => [] as CommunityModerationLogRecord[]),
        ]);
        setReports(reps);
        setModLogs(logs);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load Scientific Community");
    } finally {
      setLoading(false);
    }
  }, [user?.uid, user?.displayName, user?.photoURL, user?.email]);

  useEffect(() => {
    void hydrateCommunity();
  }, [hydrateCommunity]);

  const handleSelectTab = (tab: CommunityTab) => {
    setActiveTab(tab);
    setSearchParams(tab === "feed" ? {} : { tab });
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (postMediaUrls.length >= 2) {
      toast.error(isAr ? "الحد الأقصى صورتان لكل منشور" : "Max 2 images per post");
      return;
    }
    try {
      const compressed = await compressCommunityImageFile(file);
      setPostMediaUrls((prev) => [...prev, compressed]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "INVALID";
      if (msg === "INVALID_IMAGE_TYPE") {
        toast.error(isAr ? "صيغ الصور المسموحة: JPG, PNG, WEBP" : "Only JPG, PNG, or WEBP images allowed.");
      } else {
        toast.error(isAr ? "حجم الصورة يتجاوز الحد المسموح (4 MB)" : "Image exceeds allowed size limit (4 MB).");
      }
    }
  };

  const buildSelectedLinkedSnapshot = (): {
    linkedRecordType: CommunityPostRecord["linkedRecordType"];
    linkedRecordId: string | null;
    linkedPassportSnapshot: LinkedPassportSnapshot | null;
  } => {
    if (!linkChoice) {
      return { linkedRecordType: null, linkedRecordId: null, linkedPassportSnapshot: null };
    }
    const [kind, id] = linkChoice.split(":");
    if (kind === "scan") {
      const scan = userScans.find((s) => s.id === id);
      if (scan) {
        return {
          linkedRecordType: "scan",
          linkedRecordId: scan.id,
          linkedPassportSnapshot: buildPassportSnapshotFromScan(scan),
        };
      }
    }
    if (kind === "field") {
      const rec = publicFields.find((f) => f.id === id);
      if (rec) {
        return {
          linkedRecordType: "field_record",
          linkedRecordId: rec.id,
          linkedPassportSnapshot: buildPassportSnapshotFromField(rec),
        };
      }
    }
    if (kind === "site") {
      const snap = buildPassportSnapshotFromSiteName(id);
      if (snap) {
        return {
          linkedRecordType: "site",
          linkedRecordId: snap.recordId,
          linkedPassportSnapshot: snap,
        };
      }
    }
    return { linkedRecordType: null, linkedRecordId: null, linkedPassportSnapshot: null };
  };

  const handleCreatePost = async (status: "draft" | "published") => {
    if (!user?.uid || !myProfile) return;
    if (myProfile.accountStatus === "suspended") {
      toast.error(isAr ? "حسابك موقوف مؤقتاً عن النشر" : "Your account is currently suspended.");
      return;
    }
    if (!postTitle.trim() || !postBody.trim()) {
      toast.error(isAr ? "يرجى إدخال العنوان ونص الدراسة" : "Title and body are required.");
      return;
    }
    setSubmittingPost(true);
    try {
      const refs = postRefsText
        .split(/\n|;/)
        .map((r) => r.trim())
        .filter(Boolean);
      const tags = postTagsText
        .split(/[,،\s]+/)
        .map((tg) => tg.replace(/^#/, "").trim())
        .filter(Boolean);
      const linked = buildSelectedLinkedSnapshot();

      await createCommunityPost(
        {
          uid: user.uid,
          displayName: myProfile.displayName,
          avatarUrl: myProfile.avatarUrl,
          verifiedResearcher: myProfile.verifiedResearcher,
        },
        {
          status,
          kind: postKind,
          category: postCategory,
          title: postTitle.trim(),
          body: postBody.trim(),
          epigraphicExcerpt: postExcerpt.trim() || null,
          references: refs,
          tags,
          mediaUrls: postMediaUrls,
          linkedRecordType: linked.linkedRecordType,
          linkedRecordId: linked.linkedRecordId,
          linkedPassportSnapshot: linked.linkedPassportSnapshot,
          peerReviewRequested: peerReviewReq,
        },
      );
      setPostTitle("");
      setPostBody("");
      setPostExcerpt("");
      setPostRefsText("");
      setPostTagsText("");
      setPostMediaUrls([]);
      setLinkChoice("");
      setPeerReviewReq(false);
      setComposerOpen(false);
      toast.success(
        status === "draft"
          ? isAr
            ? "تم حفظ المسودة الخاصة"
            : "Draft saved privately"
          : isAr
          ? "تم نشر الدراسة في المجتمع العلمي"
          : "Published to Scientific Community",
      );
      await hydrateCommunity();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save post");
    } finally {
      setSubmittingPost(false);
    }
  };

  const handleReact = async (post: CommunityPostRecord, type: CommunityReactionType) => {
    if (!user?.uid || !myProfile) return;
    try {
      const res = await toggleCommunityReaction(post, user.uid, myProfile.displayName, type);
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, reactionCount: res.nextCount } : p)),
      );
      setReactedPostIds((prev) => {
        const next = { ...prev };
        if (res.reacted) next[post.id] = type;
        else delete next[post.id];
        return next;
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Reaction failed");
    }
  };

  const handleToggleSave = async (postId: string) => {
    if (!user?.uid) return;
    try {
      const saved = await toggleCommunitySave(postId, user.uid);
      setSavedPostIds((prev) => {
        const next = new Set(prev);
        if (saved) next.add(postId);
        else next.delete(postId);
        return next;
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bookmark failed");
    }
  };

  const handleDeletePost = async (postId: string) => {
    try {
      await deleteCommunityPost(postId);
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      toast.success(isAr ? "تم حذف المنشور" : "Post deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const handlePublishDraft = async (postId: string) => {
    try {
      await updateCommunityPost(postId, { status: "published" });
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, status: "published" } : p)));
      toast.success(isAr ? "تم نشر المسودة" : "Draft published");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Publish failed");
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid || !myProfile || !groupName.trim() || !groupDesc.trim()) return;
    setCreatingGroup(true);
    try {
      const id = await createCommunityGroup(
        { uid: user.uid, displayName: myProfile.displayName },
        {
          name: groupName.trim(),
          description: groupDesc.trim(),
          topicCategory: groupTopic,
          visibility: groupVisibility,
        },
      );
      setGroupModalOpen(false);
      setGroupName("");
      setGroupDesc("");
      toast.success(isAr ? "تم إنشاء المجموعة البحثية" : "Research group created");
      navigate(`/community/groups/${id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Group creation failed");
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleJoinOrRequestGroup = async (group: CommunityGroupRecord) => {
    if (!user?.uid || !myProfile) return;
    try {
      if (group.visibility === "public") {
        await joinPublicCommunityGroup(group, { uid: user.uid, displayName: myProfile.displayName });
        toast.success(isAr ? "انضممت إلى المجموعة" : "Joined group");
        await hydrateCommunity();
      } else {
        await requestJoinCommunityGroup(group, { uid: user.uid, displayName: myProfile.displayName });
        toast.success(isAr ? "تم إرسال طلب الانضمام للمشرف" : "Join request sent to moderator");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Membership action failed");
    }
  };

  const toggleExpandReview = async (reviewId: string) => {
    const next = expandedReviewId === reviewId ? null : reviewId;
    setExpandedReviewId(next);
    if (next && !reviewCommentsById[next]) {
      setLoadingReviewComments(next);
      try {
        const list = await listPeerReviewComments(next);
        setReviewCommentsById((prev) => ({ ...prev, [next]: list }));
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to load peer review notes");
      } finally {
        setLoadingReviewComments(null);
      }
    }
  };

  useEffect(() => {
    if (focusedReviewId && activeTab === "peer-review" && !reviewCommentsById[focusedReviewId]) {
      listPeerReviewComments(focusedReviewId)
        .then((list) => setReviewCommentsById((prev) => ({ ...prev, [focusedReviewId]: list })))
        .catch(() => undefined);
    }
  }, [focusedReviewId, activeTab, reviewCommentsById]);

  const handleCreatePeerReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid || !myProfile || !revTitle.trim() || !revSourceText.trim() || !revProposedReading.trim()) {
      toast.error(isAr ? "يرجى إدخال العنوان والنص المصدري والقراءة المقترحة" : "Title, source text, and proposed reading are required.");
      return;
    }
    setCreatingReview(true);
    try {
      const id = await createPeerReviewRequest(
        { uid: user.uid, displayName: myProfile.displayName },
        {
          title: revTitle.trim(),
          linkedScanId: revScanId || null,
          sourceText: revSourceText.trim(),
          proposedReading: revProposedReading.trim(),
          proposedTranslation: revProposedTrans.trim() || null,
          historicalContext: revContext.trim() || null,
          sources: revSourcesText
            .split(/\n|;/)
            .map((s) => s.trim())
            .filter(Boolean),
          notes: revNotes.trim() || null,
        },
      );
      setReviewModalOpen(false);
      setRevTitle("");
      setRevScanId("");
      setRevSourceText("");
      setRevProposedReading("");
      setRevProposedTrans("");
      setRevContext("");
      setRevSourcesText("");
      setRevNotes("");
      setExpandedReviewId(id);
      toast.success(isAr ? "تم فتح طلب مراجعة الأقران التعاوني" : "Collaborative peer review opened");
      await hydrateCommunity();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create review request");
    } finally {
      setCreatingReview(false);
    }
  };

  const handleSubmitReviewComment = async (review: PeerReviewRequestRecord) => {
    if (!user?.uid || !myProfile || !revCommentNotes.trim()) return;
    setSubmittingReviewComment(true);
    try {
      await submitPeerReviewComment(
        { uid: user.uid, displayName: myProfile.displayName },
        review,
        {
          suggestedReading: revCommentReading.trim() || null,
          suggestedTranslation: revCommentTrans.trim() || null,
          methodologicalNotes: revCommentNotes.trim(),
          verdict: revCommentVerdict,
        },
      );
      setRevCommentNotes("");
      setRevCommentReading("");
      setRevCommentTrans("");
      const updated = await listPeerReviewComments(review.id);
      setReviewCommentsById((prev) => ({ ...prev, [review.id]: updated }));
      toast.success(isAr ? "تم تسجيل ملاحظة المراجعة" : "Peer review note submitted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit review note");
    } finally {
      setSubmittingReviewComment(false);
    }
  };

  const handleAuthorDecision = async (
    review: PeerReviewRequestRecord,
    comment: PeerReviewCommentRecord,
    decision: "accepted_by_author" | "declined_by_author",
  ) => {
    try {
      await authorRespondToPeerReview(review, comment, decision);
      const [updatedComments, refreshedReviews] = await Promise.all([
        listPeerReviewComments(review.id),
        listPeerReviewRequests(),
      ]);
      setReviewCommentsById((prev) => ({ ...prev, [review.id]: updatedComments }));
      setPeerReviews(refreshedReviews);
      toast.success(
        decision === "accepted_by_author"
          ? isAr
            ? "تم قبول التعديل مع حفظ القراءة السابقة في السجل"
            : "Revision accepted and prior reading preserved in history"
          : isAr
          ? "تم رفض الاقتراح"
          : "Suggestion declined",
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Decision failed");
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid || !reportTarget) return;
    setSubmittingReport(true);
    try {
      await submitCommunityReport(user.uid, {
        targetType: reportTarget.targetType,
        targetId: reportTarget.targetId,
        targetOwnerId: reportTarget.targetOwnerId,
        reason: reportReason,
        details: reportDetails.trim() || null,
      });
      setReportTarget(null);
      setReportDetails("");
      toast.success(isAr ? "تم إرسال البلاغ للإشراف العلمي" : "Report submitted to moderation team");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit report");
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleExecuteModeration = async (report: CommunityReportRecord) => {
    if (!user?.uid) return;
    const action = modActionByReport[report.id] || "hide_post";
    const reason = (modReasonByReport[report.id] || "").trim();
    if (!reason) {
      toast.error(isAr ? "يرجى إدخال سبب الإجراء الإداري لتسجيله" : "Moderation reason is required for audit trail.");
      return;
    }
    setExecutingModId(report.id);
    try {
      const targetType =
        action === "warn_user" || action === "suspend_user"
          ? "user"
          : report.targetType === "comment"
          ? "comment"
          : action === "dismiss_report"
          ? "report"
          : "post";
      const targetId =
        targetType === "user" && report.targetOwnerId ? report.targetOwnerId : report.targetId;
      await adminExecuteModerationAction(
        { uid: user.uid, email: user.email },
        {
          action,
          targetType,
          targetId,
          reason,
          reportId: report.id,
          targetOwnerId: report.targetOwnerId,
        },
      );
      toast.success(isAr ? "تم تنفيذ إجراء الإشراف وتوثيقه" : "Moderation action logged and applied");
      await hydrateCommunity();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Moderation action failed");
    } finally {
      setExecutingModId(null);
    }
  };

  const filteredPosts = useMemo(() => {
    return posts.filter((p) => {
      if (activeTab === "qa") {
        if (p.kind !== "question" && p.kind !== "discussion") return false;
      } else if (activeTab === "feed") {
        if (showMyDrafts) {
          if (p.authorId !== user?.uid || p.status !== "draft") return false;
        } else if (p.status === "draft") {
          return false;
        }
      }
      if (selectedCategory !== "all" && p.category !== selectedCategory) return false;
      if (showSavedOnly && !savedPostIds.has(p.id)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${p.title} ${p.body} ${p.authorName} ${p.epigraphicExcerpt || ""} ${p.tags.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [posts, activeTab, showMyDrafts, user?.uid, selectedCategory, showSavedOnly, savedPostIds, searchQuery]);

  const filteredResearchers = useMemo(() => {
    const q = researcherSearch.trim().toLowerCase();
    return profiles.filter((p) => {
      if (!q) return true;
      const hay = `${p.displayName} ${p.institution || ""} ${p.specializations.join(" ")} ${p.languages.join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [profiles, researcherSearch]);

  const tabs: Array<{ id: CommunityTab; label: string; icon: typeof BookOpen }> = [
    { id: "feed", label: isAr ? "المنشورات والأبحاث" : isFr ? "Publications" : "Feed & Studies", icon: BookOpen },
    { id: "qa", label: isAr ? "النقاشات والأسئلة" : isFr ? "Discussions & Q&R" : "Discussions & Q&A", icon: HelpCircle },
    { id: "groups", label: isAr ? "المجموعات البحثية" : isFr ? "Groupes" : "Research Groups", icon: Users },
    { id: "peer-review", label: isAr ? "مراجعة الأقران" : isFr ? "Évaluation" : "Peer Review", icon: FileCheck2 },
    { id: "researchers", label: isAr ? "الباحثون" : isFr ? "Chercheurs" : "Researchers", icon: BadgeCheck },
  ];
  if (isAdmin) {
    tabs.push({
      id: "moderation",
      label: isAr ? "الإشراف والسلامة" : isFr ? "Modération" : "Moderation",
      icon: ShieldAlert,
    });
  }

  return (
    <AppShell
      title={isAr ? "المجتمع العلمي" : isFr ? "Communauté Scientifique" : "Scientific Community"}
      subtitle={
        isAr
          ? "شبكة باحثي النقوش الأثرية وتبادل القراءات والمراجعات العلمية"
          : isFr
          ? "Réseau collaboratif de recherche épigraphique"
          : "Collaborative Algerian epigraphic research network"
      }
      headerActions={
        myProfile && (
          <button
            type="button"
            onClick={() => navigate(`/community/profile/${myProfile.userId}`)}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[#D5A644]/30 bg-[#1B120D]/80 px-3 py-1.5 text-xs font-semibold text-[#F3DDAA] hover:border-[#FFD36B]/55"
          >
            <Users className="w-3.5 h-3.5 text-[#FFD36B]" />
            <span>{isAr ? "ملفي العلمي" : isFr ? "Mon Profil" : "My Profile"}</span>
          </button>
        )
      }
    >
      <div className="space-y-5" dir={dir}>
        {/* Account Warning / Suspension Banner */}
        {myProfile?.accountStatus === "suspended" && (
          <div className="rounded-xl border border-rose-500/45 bg-rose-950/50 p-3.5 text-xs text-rose-200 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">{isAr ? "الحساب موقوف مؤقتاً عن النشر والتعليق" : "Account temporarily suspended from posting"}</p>
              {myProfile.suspensionReason && <p className="mt-0.5 text-rose-300/90">{myProfile.suspensionReason}</p>}
            </div>
          </div>
        )}

        {/* Primary Tab Bar */}
        <SectionFadeIn delay={0.02}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5 p-1 rounded-2xl border border-[#D5A644]/25 bg-[#0B0908]/85 backdrop-blur-lg">
              {tabs.map((tb) => {
                const active = activeTab === tb.id;
                return (
                  <button
                    key={tb.id}
                    type="button"
                    onClick={() => handleSelectTab(tb.id)}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all ${
                      active
                        ? "bg-gradient-to-r from-[#F3DDAA] via-[#FFD36B] to-[#D5A644] text-[#0B0908] shadow-[0_4px_12px_rgba(213,166,68,0.28)]"
                        : "text-[#B5A58E] hover:text-[#FFF8E9]"
                    }`}
                  >
                    <tb.icon className="w-3.5 h-3.5" />
                    <span>{tb.label}</span>
                  </button>
                );
              })}
            </div>

            {(activeTab === "feed" || activeTab === "qa") && myProfile?.accountStatus !== "suspended" && (
              <button
                type="button"
                onClick={() => {
                  setPostKind(activeTab === "qa" ? "question" : "publication");
                  setPostCategory(activeTab === "qa" ? "research_question" : "inscription_reading");
                  setComposerOpen((o) => !o);
                }}
                className="gold-cta px-4 h-10 rounded-xl text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {activeTab === "qa"
                    ? isAr
                      ? "طرح سؤال / نقاش"
                      : isFr
                      ? "Poser une question"
                      : "Ask / Start Discussion"
                    : isAr
                    ? "نشر دراسة أو قراءة"
                    : isFr
                    ? "Publier une étude"
                    : "New Scientific Post"}
                </span>
              </button>
            )}
          </div>
        </SectionFadeIn>

        {loading ? (
          <div className="epigraphi-glass p-12 flex items-center justify-center gap-3 text-sm text-[#F3DDAA]">
            <Loader2 className="w-5 h-5 animate-spin text-[#FFD36B]" />
            <span>{isAr ? "جاري تحميل المجتمع العلمي..." : "Loading Scientific Community..."}</span>
          </div>
        ) : (
          <>
            {/* ───────────────── FEED & Q&A TABS ───────────────── */}
            {(activeTab === "feed" || activeTab === "qa") && (
              <div className="space-y-4">
                {/* Explicit Non-Proof Reaction Disclaimer */}
                <div className="epigraphi-glass px-3.5 py-2.5 text-[11px] text-[#B5A58E] flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-[#FFD36B] shrink-0" />
                  <span>
                    {isAr
                      ? "ملاحظة منهجية: التفاعلات والإعجابات داخل المجتمع تعبّر عن تقدير الباحثين ولا تُعدّ أبداً إثباتاً لصحة القراءة الإبيغرافية."
                      : isFr
                      ? "Note méthodologique : Les réactions communautaires ne prouvent jamais l'exactitude d'une lecture épigraphique."
                      : "Methodological notice: Community reactions & upvotes reflect engagement and never prove epigraphic reading accuracy."}
                  </span>
                </div>

                {/* Post Composer Drawer */}
                {composerOpen && (
                  <div className="epigraphi-glass-gold p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-bold text-[#F3DDAA]">
                        {isAr ? "إنشاء منشور علمي أو مناقشة" : isFr ? "Nouvelle publication scientifique" : "Compose Scientific Post"}
                      </h2>
                      <button
                        type="button"
                        onClick={() => setComposerOpen(false)}
                        className="text-[#B5A58E] hover:text-[#FFF8E9]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] text-[#B5A58E] block mb-1">
                          {isAr ? "نوع المساهمة" : "Contribution Kind"}
                        </label>
                        <select
                          value={postKind}
                          onChange={(e) => setPostKind(e.target.value as CommunityPostKind)}
                          className="w-full h-10 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 px-3 text-xs text-[#FFF8E9]"
                        >
                          {POST_KINDS.map((k) => (
                            <option key={k.id} value={k.id}>
                              {localizeLabel(k, lang)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] text-[#B5A58E] block mb-1">
                          {isAr ? "التصنيف العلمي" : "Scientific Category"}
                        </label>
                        <select
                          value={postCategory}
                          onChange={(e) => setPostCategory(e.target.value as CommunityPostCategory)}
                          className="w-full h-10 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 px-3 text-xs text-[#FFF8E9]"
                        >
                          {POST_CATEGORIES.map((c) => (
                            <option key={c.id} value={c.id}>
                              {localizeLabel(c, lang)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <input
                      type="text"
                      value={postTitle}
                      onChange={(e) => setPostTitle(e.target.value)}
                      placeholder={isAr ? "عنوان الدراسة أو النقش أو السؤال البحثي..." : "Title of reading, study, or question..."}
                      className="w-full h-10 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 px-3.5 text-sm text-[#FFF8E9] outline-none focus:border-[#FFD36B]/60"
                    />

                    <textarea
                      rows={4}
                      value={postBody}
                      onChange={(e) => setPostBody(e.target.value)}
                      placeholder={
                        isAr
                          ? "اكتب تفاصيل القراءة أو التحليل التاريخي أو الفرضية مع التوثيق المنهجي..."
                          : "Write your detailed reading, historical commentary, or methodological question..."
                      }
                      className="w-full rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 p-3 text-xs sm:text-sm text-[#FFF8E9] outline-none focus:border-[#FFD36B]/60"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <textarea
                        rows={2}
                        value={postExcerpt}
                        onChange={(e) => setPostExcerpt(e.target.value)}
                        placeholder={isAr ? "اقتباس النص النقشي (Leiden / مثل: [D(is)] M(anibus)...)" : "Optional verbatim Leiden epigraphic text..."}
                        className="w-full rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/85 p-2.5 font-mono text-xs text-[#FFD36B] outline-none"
                      />
                      <textarea
                        rows={2}
                        value={postRefsText}
                        onChange={(e) => setPostRefsText(e.target.value)}
                        placeholder={isAr ? "المراجع العلمية (سطر لكل مرجع، مثل CIL VIII أو EDCS)" : "References (one per line, e.g., CIL VIII, ILAlg, EDCS)..."}
                        className="w-full rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/85 p-2.5 text-xs text-[#F3DDAA] outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] text-[#B5A58E] block mb-1">
                          {isAr ? "ربط بسجل محفوظ أو جواز رقمي أو موقع (اختياري)" : "Link Scan / Public Passport / Site (Optional)"}
                        </label>
                        <select
                          value={linkChoice}
                          onChange={(e) => setLinkChoice(e.target.value)}
                          className="w-full h-9 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 px-2.5 text-xs text-[#FFF8E9]"
                        >
                          <option value="">{isAr ? "بدون ربط" : "None"}</option>
                          {userScans.slice(0, 20).map((s) => (
                            <option key={`scan:${s.id}`} value={`scan:${s.id}`}>
                              [Lab Scan] {s.title || s.fragment_id}
                            </option>
                          ))}
                          {publicFields.slice(0, 20).map((f) => (
                            <option key={`field:${f.id}`} value={`field:${f.id}`}>
                              [Public Field Passport] {f.title}
                            </option>
                          ))}
                          {SITE_PROFILES.map((site) => (
                            <option key={`site:${site.slug}`} value={`site:${site.slug}`}>
                              [Atlas Site] {isAr ? site.name : site.nameEn}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] text-[#B5A58E] block mb-1">
                          {isAr ? "الوسوم العلمية (مفصولة بفاصلة)" : "Tags (comma separated)"}
                        </label>
                        <input
                          type="text"
                          value={postTagsText}
                          onChange={(e) => setPostTagsText(e.target.value)}
                          placeholder="Timgad, Latin, III_Augusta"
                          className="w-full h-9 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 px-3 text-xs text-[#FFF8E9] outline-none"
                        />
                      </div>
                    </div>

                    {/* Image Attachment & Peer Review Request */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D5A644]/30 bg-[#0B0908]/80 text-xs text-[#F3DDAA] hover:border-[#FFD36B]/55">
                          <ImagePlus className="w-3.5 h-3.5 text-[#FFD36B]" />
                          <span>{isAr ? "إرفاق صورة نقش" : "Attach Image (JPG/PNG/WEBP)"}</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={handleImagePick}
                            className="hidden"
                          />
                        </label>

                        <label className="flex items-center gap-2 text-xs text-[#F3DDAA] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={peerReviewReq}
                            onChange={(e) => setPeerReviewReq(e.target.checked)}
                            className="accent-[#D5A644]"
                          />
                          <span>{isAr ? "طلب مراجعة أقران تعاونية" : "Request Collaborative Peer Review"}</span>
                        </label>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={submittingPost}
                          onClick={() => handleCreatePost("draft")}
                          className="px-3.5 h-9 rounded-xl border border-[#D5A644]/30 bg-[#1B120D] text-xs font-semibold text-[#F3DDAA] hover:border-[#FFD36B]/50 disabled:opacity-50"
                        >
                          {isAr ? "حفظ كمسودة" : "Save Draft"}
                        </button>
                        <button
                          type="button"
                          disabled={submittingPost}
                          onClick={() => handleCreatePost("published")}
                          className="gold-cta px-4 h-9 rounded-xl text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                        >
                          {submittingPost ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                          <span>{isAr ? "نشر الآن" : "Publish"}</span>
                        </button>
                      </div>
                    </div>

                    {postMediaUrls.length > 0 && (
                      <div className="flex gap-2 pt-1">
                        {postMediaUrls.map((url, idx) => (
                          <div key={idx} className="relative w-20 h-20 rounded-lg overflow-hidden border border-[#D5A644]/35">
                            <img src={url} alt="" className="w-full h-full object-cover" />
                            <button
                              type="button"
                              onClick={() => setPostMediaUrls((prev) => prev.filter((_, i) => i !== idx))}
                              className="absolute top-1 end-1 w-5 h-5 rounded-full bg-black/75 text-white flex items-center justify-center"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Search & Filters */}
                <div className="epigraphi-glass p-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-[#D5A644] absolute start-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={isAr ? "ابحث في العناوين، النقوش، الوسوم، أو الباحثين..." : "Search titles, inscriptions, tags, or researchers..."}
                      className="w-full h-9 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/85 ps-9 pe-3 text-xs text-[#FFF8E9] outline-none focus:border-[#FFD36B]/55"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <Filter className="w-3.5 h-3.5 text-[#D5A644]" />
                      <select
                        value={selectedCategory}
                        onChange={(e) => setSelectedCategory(e.target.value as CommunityPostCategory | "all")}
                        className="h-9 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/85 px-2.5 text-xs text-[#F3DDAA]"
                      >
                        <option value="all">{isAr ? "جميع التخصصات" : "All Categories"}</option>
                        {POST_CATEGORIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {localizeLabel(c, lang)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSavedOnly((s) => !s)}
                      className={`h-9 px-3 rounded-xl border text-xs font-semibold transition-colors ${
                        showSavedOnly
                          ? "border-[#FFD36B]/60 bg-[#D5A644]/20 text-[#F3DDAA]"
                          : "border-[#D5A644]/25 bg-[#0B0908]/85 text-[#B5A58E]"
                      }`}
                    >
                      {isAr ? "المحفوظة" : "Saved"}
                    </button>
                    {activeTab === "feed" && (
                      <button
                        type="button"
                        onClick={() => setShowMyDrafts((d) => !d)}
                        className={`h-9 px-3 rounded-xl border text-xs font-semibold transition-colors ${
                          showMyDrafts
                            ? "border-amber-400/60 bg-amber-950/50 text-amber-200"
                            : "border-[#D5A644]/25 bg-[#0B0908]/85 text-[#B5A58E]"
                        }`}
                      >
                        {isAr ? "مسوداتي" : "My Drafts"}
                      </button>
                    )}
                  </div>
                </div>

                {/* Posts Stream */}
                {filteredPosts.length === 0 ? (
                  <div className="epigraphi-glass p-10 text-center space-y-2">
                    <Users className="w-9 h-9 text-[#D5A644]/70 mx-auto" />
                    <p className="text-sm font-semibold text-[#F3DDAA]">
                      {isAr ? "لا توجد منشورات مطابقة حالياً" : isFr ? "Aucune publication correspondante" : "No matching community posts yet"}
                    </p>
                    <p className="text-xs text-[#B5A58E]">
                      {isAr
                        ? "جميع المنشورات هنا حقيقية من الباحثين المسجلين. كن أول من ينشر دراسة أو سؤالاً بحثياً."
                        : "Only authentic posts by registered researchers are shown. Share the first study or question."}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {filteredPosts.map((post) => (
                      <PostCard
                        key={post.id}
                        post={post}
                        currentUserId={user?.uid || ""}
                        currentUserName={myProfile?.displayName || "Researcher"}
                        currentUserAvatar={myProfile?.avatarUrl}
                        myReaction={reactedPostIds[post.id]}
                        isSaved={savedPostIds.has(post.id)}
                        isSuspended={myProfile?.accountStatus === "suspended"}
                        onReact={handleReact}
                        onToggleSave={handleToggleSave}
                        onDelete={handleDeletePost}
                        onPublishDraft={handlePublishDraft}
                        onReport={(targetType, targetId, ownerId) =>
                          setReportTarget({ targetType, targetId, targetOwnerId: ownerId })
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ───────────────── RESEARCH GROUPS TAB ───────────────── */}
            {activeTab === "groups" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-[#F3DDAA]">
                      {isAr ? "المجموعات البحثية المتخصصة" : isFr ? "Groupes de Recherche" : "Specialized Research Groups"}
                    </h2>
                    <p className="text-xs text-[#B5A58E]">
                      {isAr
                        ? "أنشئ مجموعة بحثية عامة أو خاصة أو بموافقة، وشارك النقوش والمراجع الببليوغرافية."
                        : "Create open, approval-gated, or private working groups with shared references."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGroupModalOpen((o) => !o)}
                    className="gold-cta px-4 h-10 rounded-xl text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{isAr ? "إنشاء مجموعة" : isFr ? "Nouveau groupe" : "Create Group"}</span>
                  </button>
                </div>

                {groupModalOpen && (
                  <form onSubmit={handleCreateGroup} className="epigraphi-glass-gold p-5 space-y-3.5">
                    <h3 className="text-sm font-bold text-[#F3DDAA]">
                      {isAr ? "مجموعة بحثية جديدة" : "New Research Group"}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        value={groupName}
                        onChange={(e) => setGroupName(e.target.value)}
                        placeholder={isAr ? "اسم المجموعة (مثال: فريق نقوش لامبيز)" : "Group title..."}
                        className="h-10 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 px-3 text-xs text-[#FFF8E9]"
                      />
                      <select
                        value={groupTopic}
                        onChange={(e) => setGroupTopic(e.target.value)}
                        className="h-10 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 px-3 text-xs text-[#FFF8E9]"
                      >
                        {GROUP_TOPICS.map((tp) => (
                          <option key={tp.id} value={tp.id}>
                            {localizeLabel(tp, lang)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <textarea
                      rows={3}
                      required
                      value={groupDesc}
                      onChange={(e) => setGroupDesc(e.target.value)}
                      placeholder={isAr ? "وصف نطاق البحث والأهداف العلمية للمجموعة..." : "Describe group research focus and objectives..."}
                      className="w-full rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 p-3 text-xs text-[#FFF8E9]"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <select
                        value={groupVisibility}
                        onChange={(e) => setGroupVisibility(e.target.value as "public" | "approval" | "private")}
                        className="h-9 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 px-3 text-xs text-[#F3DDAA]"
                      >
                        <option value="public">{isAr ? "عامة (انضمام مباشر)" : "Public (Open Join)"}</option>
                        <option value="approval">{isAr ? "بموافقة المشرف" : "Approval Required"}</option>
                        <option value="private">{isAr ? "خاصة (للمدعوين فقط)" : "Private (Invite Only)"}</option>
                      </select>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setGroupModalOpen(false)}
                          className="px-3.5 h-9 rounded-xl border border-[#D5A644]/25 text-xs text-[#B5A58E]"
                        >
                          {isAr ? "إلغاء" : "Cancel"}
                        </button>
                        <button
                          type="submit"
                          disabled={creatingGroup}
                          className="gold-cta px-4 h-9 rounded-xl text-xs font-semibold flex items-center gap-1.5"
                        >
                          {creatingGroup && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>{isAr ? "حفظ المجموعة" : "Create"}</span>
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                {groups.length === 0 ? (
                  <div className="epigraphi-glass p-10 text-center space-y-2">
                    <Users className="w-8 h-8 text-[#D5A644]/70 mx-auto" />
                    <p className="text-sm font-semibold text-[#F3DDAA]">
                      {isAr ? "لا توجد مجموعات بحثية بعد" : "No research groups created yet"}
                    </p>
                    <p className="text-xs text-[#B5A58E]">
                      {isAr ? "أنشئ أول مجموعة بحثية حول موقع أثري أو نظام كتابة." : "Create the first working group for a site or script tradition."}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {groups.map((grp) => {
                      const isMember = user?.uid ? grp.memberIds.includes(user.uid) : false;
                      return (
                        <div key={grp.id} className="epigraphi-glass p-4.5 flex flex-col justify-between gap-3">
                          <div className="space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <h3 className="text-sm font-bold text-[#F3DDAA]">{grp.name}</h3>
                                <p className="text-[11px] text-[#D5A644]">{grp.topicCategory}</p>
                              </div>
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#D5A644]/25 bg-[#0B0908] text-[10px] font-mono text-[#B5A58E]">
                                {grp.visibility === "private" && <Lock className="w-2.5 h-2.5 text-amber-300" />}
                                {grp.visibility}
                              </span>
                            </div>
                            <p className="text-xs text-[#FFF8E9]/85 line-clamp-3">{grp.description}</p>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-[#D5A644]/15 text-xs">
                            <span className="font-mono text-[#B5A58E] tabular-nums">
                              {grp.memberCount} {isAr ? "عضو" : "member(s)"}
                            </span>
                            <div className="flex items-center gap-2">
                              {!isMember && grp.visibility !== "private" && (
                                <button
                                  type="button"
                                  onClick={() => handleJoinOrRequestGroup(grp)}
                                  className="px-3 py-1.5 rounded-lg border border-[#D5A644]/35 bg-[#1B120D] text-[11px] font-semibold text-[#FFD36B] hover:border-[#FFD36B]/60"
                                >
                                  {grp.visibility === "public"
                                    ? isAr
                                      ? "انضمام"
                                      : "Join"
                                    : isAr
                                    ? "طلب انضمام"
                                    : "Request Join"}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => navigate(`/community/groups/${grp.id}`)}
                                className="gold-cta px-3 py-1.5 rounded-lg text-[11px] font-semibold"
                              >
                                {isAr ? "فتح مساحة المجموعة" : "Open Group"}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ───────────────── COLLABORATIVE PEER REVIEW TAB ───────────────── */}
            {activeTab === "peer-review" && (
              <div className="space-y-4">
                <div className="rounded-xl border border-sky-500/35 bg-sky-950/35 p-3.5 text-xs text-sky-100 flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      {isAr
                        ? "مراجعة أقران مجتمعية تعاونية — ليست تحكيماً أكاديمياً مجهولاً رسمياً"
                        : isFr
                        ? "Évaluation collaborative par les pairs — pas une revue académique anonyme officielle"
                        : "Collaborative Community Review — Not formal blind academic journal refereeing"}
                    </p>
                    <p className="text-[11px] text-sky-200/80 mt-0.5">
                      {isAr
                        ? "لا يمكن لأي مراجع تعديل قراءة الباحث تلقائياً؛ يحتفظ صاحب الطلب بقبول أو رفض المقترحات مع حفظ سجل القراءات السابقة."
                        : "External reviewers cannot overwrite an author's reading; the author accepts or declines revisions with preserved history."}
                    </p>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setReviewModalOpen((o) => !o)}
                    className="gold-cta px-4 h-10 rounded-xl text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{isAr ? "طلب مراجعة قراءة نقش" : "Submit Reading for Peer Review"}</span>
                  </button>
                </div>

                {reviewModalOpen && (
                  <form onSubmit={handleCreatePeerReview} className="epigraphi-glass-gold p-5 space-y-3">
                    <h3 className="text-sm font-bold text-[#F3DDAA]">
                      {isAr ? "طلب مراجعة علمية لقراءة وترجمة" : "New Collaborative Review Request"}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        value={revTitle}
                        onChange={(e) => setRevTitle(e.target.value)}
                        placeholder={isAr ? "عنوان النقش أو الملف..." : "Inscription / study title..."}
                        className="h-10 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 px-3 text-xs text-[#FFF8E9]"
                      />
                      <select
                        value={revScanId}
                        onChange={(e) => {
                          const sid = e.target.value;
                          setRevScanId(sid);
                          const scan = userScans.find((s) => s.id === sid);
                          if (scan && !revSourceText) {
                            setRevSourceText(scan.analysis?.ocrOriginalText || "");
                            setRevProposedReading(scan.manual_transcription || scan.analysis?.diplomatic?.content || "");
                          }
                        }}
                        className="h-10 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 px-3 text-xs text-[#FFF8E9]"
                      >
                        <option value="">{isAr ? "ربط بسجل مختبر (اختياري)" : "Link Lab Scan (Optional)"}</option>
                        {userScans.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.title || s.fragment_id}
                          </option>
                        ))}
                      </select>
                    </div>
                    <textarea
                      rows={2}
                      required
                      value={revSourceText}
                      onChange={(e) => setRevSourceText(e.target.value)}
                      placeholder={isAr ? "النص المصدري المرصود (حروف أصلية + [---] للفجوات)..." : "Observed source epigraphic text (verbatim + [---] lacunae)..."}
                      className="w-full rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 p-2.5 font-mono text-xs text-[#FFD36B]"
                    />
                    <textarea
                      rows={2}
                      required
                      value={revProposedReading}
                      onChange={(e) => setRevProposedReading(e.target.value)}
                      placeholder={isAr ? "القراءة المقترحة والتوسيع (Leiden)..." : "Author's proposed reading & expansions..."}
                      className="w-full rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 p-2.5 text-xs text-[#FFF8E9]"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={revProposedTrans}
                        onChange={(e) => setRevProposedTrans(e.target.value)}
                        placeholder={isAr ? "الترجمة المقترحة (اختياري)..." : "Proposed translation (optional)..."}
                        className="h-9 rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/85 px-3 text-xs text-[#FFF8E9]"
                      />
                      <input
                        type="text"
                        value={revSourcesText}
                        onChange={(e) => setRevSourcesText(e.target.value)}
                        placeholder={isAr ? "المصادر المعتمدة (مثل CIL VIII; EDCS)..." : "Cited sources (semicolon separated)..."}
                        className="h-9 rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/85 px-3 text-xs text-[#F3DDAA]"
                      />
                    </div>
                    <input
                      type="text"
                      value={revNotes}
                      onChange={(e) => setRevNotes(e.target.value)}
                      placeholder={isAr ? "الأسئلة أو المواضع التي تحتاج رأي المراجعين..." : "Specific questions for reviewers..."}
                      className="w-full h-9 rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/85 px-3 text-xs text-[#FFF8E9]"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setReviewModalOpen(false)}
                        className="px-3.5 h-9 rounded-xl border border-[#D5A644]/25 text-xs text-[#B5A58E]"
                      >
                        {isAr ? "إلغاء" : "Cancel"}
                      </button>
                      <button
                        type="submit"
                        disabled={creatingReview}
                        className="gold-cta px-4 h-9 rounded-xl text-xs font-semibold flex items-center gap-1.5"
                      >
                        {creatingReview && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>{isAr ? "فتح للمراجعة" : "Open Review"}</span>
                      </button>
                    </div>
                  </form>
                )}

                {peerReviews.length === 0 ? (
                  <div className="epigraphi-glass p-10 text-center space-y-2">
                    <FileCheck2 className="w-8 h-8 text-[#D5A644]/70 mx-auto" />
                    <p className="text-sm font-semibold text-[#F3DDAA]">
                      {isAr ? "لا توجد طلبات مراجعة أقران حالياً" : "No peer review requests yet"}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {peerReviews.map((rev) => {
                      const isExpanded = expandedReviewId === rev.id;
                      const isAuthor = rev.authorId === user?.uid;
                      const comments = reviewCommentsById[rev.id] ?? [];
                      return (
                        <div key={rev.id} className="epigraphi-glass p-4 sm:p-5 space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <h3 className="text-base font-bold text-[#F3DDAA]">{rev.title}</h3>
                              <p className="text-xs text-[#B5A58E]">
                                {rev.authorName} · <span className="font-mono">{rev.createdAt.slice(0, 10)}</span>
                              </p>
                            </div>
                            <span className="px-2.5 py-1 rounded-lg border border-[#D5A644]/35 bg-[#1B120D] text-[11px] font-mono text-[#FFD36B]">
                              {rev.status}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                            <div className="rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/85 p-3 space-y-1">
                              <p className="text-[10px] font-bold uppercase text-[#B5A58E]">
                                {isAr ? "النص المصدري المرصود" : "Observed Source Text"}
                              </p>
                              <p className="font-mono text-[#FFD36B] whitespace-pre-wrap">{rev.sourceText}</p>
                            </div>
                            <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3 space-y-1">
                              <p className="text-[10px] font-bold uppercase text-emerald-300">
                                {isAr ? "قراءة الباحث الحالية" : "Author's Current Proposed Reading"}
                              </p>
                              <p className="text-[#FFF8E9] whitespace-pre-wrap">{rev.proposedReading}</p>
                              {rev.proposedTranslation && (
                                <p className="text-[11px] text-[#B5A58E] pt-1 border-t border-emerald-500/15">
                                  {rev.proposedTranslation}
                                </p>
                              )}
                            </div>
                          </div>

                          {rev.acceptedRevisionHistory.length > 0 && (
                            <div className="rounded-xl border border-[#D5A644]/20 bg-[#150E0A]/80 p-2.5 space-y-1 text-[11px]">
                              <p className="font-semibold text-[#F3DDAA] flex items-center gap-1.5">
                                <History className="w-3.5 h-3.5 text-[#D5A644]" />
                                <span>{isAr ? "سجل القراءات السابقة المحفوظة:" : "Preserved Prior Readings:"}</span>
                              </p>
                              {rev.acceptedRevisionHistory.map((h, i) => (
                                <p key={i} className="font-mono text-[#B5A58E]">
                                  [{h.timestamp.slice(0, 10)} · accepted from {h.reviewerName}] {h.previousReading}
                                </p>
                              ))}
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() => toggleExpandReview(rev.id)}
                            className="text-xs font-semibold text-[#FFD36B] hover:underline flex items-center gap-1.5"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>
                              {isExpanded
                                ? isAr
                                  ? "إخفاء ملاحظات المراجعين"
                                  : "Hide Review Feedback"
                                : isAr
                                ? "عرض وإضافة ملاحظات المراجعة"
                                : "View & Submit Peer Feedback"}
                            </span>
                          </button>

                          {isExpanded && (
                            <div className="pt-3 border-t border-[#D5A644]/20 space-y-3">
                              {loadingReviewComments === rev.id ? (
                                <Loader2 className="w-4 h-4 animate-spin text-[#FFD36B]" />
                              ) : comments.length === 0 ? (
                                <p className="text-xs text-[#B5A58E]">
                                  {isAr ? "لا توجد ملاحظات مراجعة بعد." : "No reviewer feedback yet."}
                                </p>
                              ) : (
                                <div className="space-y-2.5">
                                  {comments.map((cm) => (
                                    <div key={cm.id} className="rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/80 p-3 space-y-1.5 text-xs">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="font-bold text-[#F3DDAA]">{cm.reviewerName}</span>
                                        <div className="flex items-center gap-2">
                                          <span className="px-2 py-0.5 rounded-md border border-[#D5A644]/25 text-[10px] font-mono text-[#FFD36B]">
                                            {localizeLabel(REVIEW_VERDICTS.find((v) => v.id === cm.verdict), lang, cm.verdict)}
                                          </span>
                                          <span className="text-[10px] font-mono text-[#B5A58E]">{cm.status}</span>
                                        </div>
                                      </div>
                                      <p className="text-[#FFF8E9]/90 whitespace-pre-wrap">{cm.methodologicalNotes}</p>
                                      {cm.suggestedReading && (
                                        <p className="font-mono text-[11px] text-sky-200 bg-sky-950/30 border border-sky-500/25 rounded-lg p-2">
                                          {isAr ? "القراءة المقترحة: " : "Suggested reading: "}
                                          {cm.suggestedReading}
                                        </p>
                                      )}
                                      {isAuthor && cm.status === "open" && (
                                        <div className="flex gap-2 pt-1">
                                          <button
                                            type="button"
                                            onClick={() => handleAuthorDecision(rev, cm, "accepted_by_author")}
                                            className="px-2.5 py-1 rounded-lg border border-emerald-500/45 bg-emerald-950/40 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-900/50 flex items-center gap-1"
                                          >
                                            <Check className="w-3 h-3" />
                                            <span>{isAr ? "قبول مع حفظ الأصل" : "Accept (Preserve History)"}</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleAuthorDecision(rev, cm, "declined_by_author")}
                                            className="px-2.5 py-1 rounded-lg border border-rose-500/35 bg-rose-950/30 text-[11px] text-rose-200"
                                          >
                                            {isAr ? "رفض" : "Decline"}
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}

                              <div className="rounded-xl border border-[#D5A644]/25 bg-[#150E0A]/80 p-3 space-y-2">
                                <p className="text-xs font-bold text-[#F3DDAA]">
                                  {isAr ? "إضافة مراجعة علمية" : "Submit Reviewer Feedback"}
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <select
                                    value={revCommentVerdict}
                                    onChange={(e) =>
                                      setRevCommentVerdict(e.target.value as PeerReviewCommentRecord["verdict"])
                                    }
                                    className="h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-2.5 text-xs text-[#FFF8E9]"
                                  >
                                    {REVIEW_VERDICTS.map((v) => (
                                      <option key={v.id} value={v.id}>
                                        {localizeLabel(v, lang)}
                                      </option>
                                    ))}
                                  </select>
                                  <input
                                    type="text"
                                    value={revCommentReading}
                                    onChange={(e) => setRevCommentReading(e.target.value)}
                                    placeholder={isAr ? "قراءة بديلة مقترحة (اختياري)..." : "Optional suggested reading..."}
                                    className="h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-2.5 font-mono text-xs text-[#FFD36B]"
                                  />
                                </div>
                                <textarea
                                  rows={2}
                                  value={revCommentNotes}
                                  onChange={(e) => setRevCommentNotes(e.target.value)}
                                  placeholder={isAr ? "الملاحظات المنهجية والمراجع المؤيدة أو المعارضة..." : "Methodological notes and supporting evidence..."}
                                  className="w-full rounded-lg border border-[#D5A644]/25 bg-[#0B0908] p-2.5 text-xs text-[#FFF8E9]"
                                />
                                <button
                                  type="button"
                                  disabled={submittingReviewComment || !revCommentNotes.trim()}
                                  onClick={() => handleSubmitReviewComment(rev)}
                                  className="gold-cta px-3.5 h-8 rounded-lg text-xs font-semibold disabled:opacity-45"
                                >
                                  {isAr ? "إرسال المراجعة" : "Submit Note"}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ───────────────── RESEARCHERS DIRECTORY TAB ───────────────── */}
            {activeTab === "researchers" && (
              <div className="space-y-4">
                <div className="epigraphi-glass p-3.5 flex items-center gap-2.5">
                  <Search className="w-4 h-4 text-[#D5A644]" />
                  <input
                    type="text"
                    value={researcherSearch}
                    onChange={(e) => setResearcherSearch(e.target.value)}
                    placeholder={isAr ? "ابحث عن باحث بالاسم، المؤسسة، أو التخصص..." : "Search registered researchers by name, institution, or specialty..."}
                    className="flex-1 bg-transparent text-xs text-[#FFF8E9] outline-none"
                  />
                </div>

                {filteredResearchers.length === 0 ? (
                  <div className="epigraphi-glass p-10 text-center text-xs text-[#B5A58E]">
                    {isAr ? "لا يوجد باحثون مطابقون حالياً." : "No matching registered researchers."}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredResearchers.map((prof) => (
                      <button
                        key={prof.userId}
                        type="button"
                        onClick={() => navigate(`/community/profile/${prof.userId}`)}
                        className="epigraphi-glass p-4 text-start space-y-2.5 hover:border-[#FFD36B]/55 transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-full border border-[#D5A644]/40 bg-[#1B120D] overflow-hidden flex items-center justify-center shrink-0">
                            {prof.avatarUrl ? (
                              <img src={prof.avatarUrl} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                            ) : (
                              <span className="font-display font-bold text-[#FFD36B]">
                                {prof.displayName.slice(0, 1).toUpperCase()}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <p className="text-sm font-bold text-[#FFF8E9] truncate">{prof.displayName}</p>
                              {prof.verifiedResearcher && (
                                <BadgeCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                              )}
                            </div>
                            {prof.showInstitution && prof.institution && (
                              <p className="text-[11px] text-[#B5A58E] truncate">{prof.institution}</p>
                            )}
                          </div>
                        </div>
                        {prof.showBio && prof.bio && (
                          <p className="text-xs text-[#B5A58E] line-clamp-2">{prof.bio}</p>
                        )}
                        {prof.specializations.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {prof.specializations.slice(0, 3).map((sp, i) => (
                              <span
                                key={i}
                                className="px-2 py-0.5 rounded-md border border-[#D5A644]/20 bg-[#0B0908] text-[10px] text-[#F3DDAA]"
                              >
                                {sp}
                              </span>
                            ))}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ───────────────── ADMIN MODERATION & SAFETY TAB ───────────────── */}
            {activeTab === "moderation" && isAdmin && (
              <div className="space-y-5">
                <div className="epigraphi-glass p-4 sm:p-5 space-y-3">
                  <h2 className="text-sm font-bold text-[#F3DDAA]">
                    {isAr ? "بلاغات المجتمع ومراجعة المحتوى" : "Community Reports Queue"}
                  </h2>
                  {reports.length === 0 ? (
                    <p className="text-xs text-[#B5A58E]">
                      {isAr ? "لا توجد بلاغات مفتوحة أو مسجلة." : "No moderation reports submitted."}
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {reports.map((rep) => (
                        <div key={rep.id} className="rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/80 p-3.5 space-y-2.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-[#FFD36B]">
                              [{rep.targetType}] {rep.targetId} · Reason: {rep.reason}
                            </span>
                            <span className="px-2 py-0.5 rounded-md border border-[#D5A644]/25 text-[10px] font-mono text-[#F3DDAA]">
                              {rep.status}
                            </span>
                          </div>
                          {rep.details && <p className="text-[#FFF8E9]/85">{rep.details}</p>}
                          {rep.status === "open" ? (
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
                              <select
                                value={modActionByReport[rep.id] || "hide_post"}
                                onChange={(e) =>
                                  setModActionByReport((prev) => ({
                                    ...prev,
                                    [rep.id]: e.target.value as CommunityModerationLogRecord["action"],
                                  }))
                                }
                                className="sm:col-span-4 h-9 rounded-lg border border-[#D5A644]/25 bg-[#150E0A] px-2 text-xs text-[#FFF8E9]"
                              >
                                <option value="hide_post">Hide Post</option>
                                <option value="remove_post">Remove Post</option>
                                <option value="hide_comment">Hide Comment</option>
                                <option value="warn_user">Warn User</option>
                                <option value="suspend_user">Suspend User</option>
                                <option value="dismiss_report">Dismiss Report</option>
                              </select>
                              <input
                                type="text"
                                value={modReasonByReport[rep.id] || ""}
                                onChange={(e) =>
                                  setModReasonByReport((prev) => ({ ...prev, [rep.id]: e.target.value }))
                                }
                                placeholder={isAr ? "سبب الإجراء الإداري (إلزامي للسجل)..." : "Mandatory audit reason..."}
                                className="sm:col-span-5 h-9 rounded-lg border border-[#D5A644]/25 bg-[#150E0A] px-2.5 text-xs text-[#FFF8E9]"
                              />
                              <button
                                type="button"
                                disabled={executingModId === rep.id}
                                onClick={() => handleExecuteModeration(rep)}
                                className="sm:col-span-3 gold-cta h-9 rounded-lg text-xs font-semibold"
                              >
                                {executingModId === rep.id ? "..." : isAr ? "تنفيذ الإجراء" : "Execute"}
                              </button>
                            </div>
                          ) : (
                            rep.resolutionNote && (
                              <p className="text-[11px] font-mono text-emerald-300">
                                Resolved: {rep.resolutionNote}
                              </p>
                            )
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Immutable Audit Log */}
                <div className="epigraphi-glass p-4 sm:p-5 space-y-3">
                  <h3 className="text-sm font-bold text-[#F3DDAA]">
                    {isAr ? "سجل إجراءات الإشراف (غير قابل للتعديل)" : "Moderation Audit Log (Immutable)"}
                  </h3>
                  {modLogs.length === 0 ? (
                    <p className="text-xs text-[#B5A58E]">No moderation actions recorded.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-[11px] text-start border-collapse">
                        <thead>
                          <tr className="border-b border-[#D5A644]/20 text-[#B5A58E]">
                            <th className="py-2 pe-3 text-start">Time</th>
                            <th className="py-2 pe-3 text-start">Action</th>
                            <th className="py-2 pe-3 text-start">Target</th>
                            <th className="py-2 text-start">Reason</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#D5A644]/10 font-mono">
                          {modLogs.map((log) => (
                            <tr key={log.id}>
                              <td className="py-2 pe-3 text-[#B5A58E]">{log.createdAt.slice(0, 16).replace("T", " ")}</td>
                              <td className="py-2 pe-3 text-[#FFD36B]">{log.action}</td>
                              <td className="py-2 pe-3 text-[#FFF8E9]">
                                {log.targetType}:{log.targetId.slice(0, 10)}
                              </td>
                              <td className="py-2 text-[#FFF8E9] font-sans">{log.reason}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {/* Report Modal */}
        {reportTarget && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <form
              onSubmit={handleSubmitReport}
              className="w-full max-w-md epigraphi-glass-gold p-5 space-y-3.5"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#F3DDAA]">
                  {isAr ? "إبلاغ عن محتوى مخالف" : "Report Content to Moderation"}
                </h3>
                <button type="button" onClick={() => setReportTarget(null)} className="text-[#B5A58E]">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value as CommunityReportRecord["reason"])}
                className="w-full h-10 rounded-xl border border-[#D5A644]/25 bg-[#0B0908] px-3 text-xs text-[#FFF8E9]"
              >
                {REPORT_REASONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {localizeLabel(r, lang)}
                  </option>
                ))}
              </select>
              <textarea
                rows={3}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder={isAr ? "تفاصيل إضافية توضح سبب البلاغ..." : "Additional context for reviewers..."}
                className="w-full rounded-xl border border-[#D5A644]/25 bg-[#0B0908] p-3 text-xs text-[#FFF8E9]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReportTarget(null)}
                  className="px-3.5 h-9 rounded-xl border border-[#D5A644]/25 text-xs text-[#B5A58E]"
                >
                  {isAr ? "إلغاء" : "Cancel"}
                </button>
                <button
                  type="submit"
                  disabled={submittingReport}
                  className="gold-cta px-4 h-9 rounded-xl text-xs font-semibold"
                >
                  {submittingReport ? "..." : isAr ? "إرسال البلاغ" : "Submit Report"}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
};

export default CommunityPage;
