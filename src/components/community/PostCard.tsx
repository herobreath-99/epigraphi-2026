import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BadgeCheck,
  Bookmark,
  MessageSquare,
  Flag,
  Trash2,
  Send,
  CornerDownRight,
  IdCard,
  Loader2,
  FileCheck2,
  BookOpen,
  Edit3,
  Globe,
} from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import ProgressiveImage from "@/components/ui/ProgressiveImage";
import {
  addCommunityComment,
  listPostComments,
  type CommunityCommentRecord,
  type CommunityPostRecord,
  type CommunityReactionType,
} from "@/lib/phase7Store";
import {
  POST_CATEGORIES,
  POST_KINDS,
  REACTION_TYPES,
  localizeLabel,
} from "./communityConstants";
import { toast } from "sonner";

interface PostCardProps {
  post: CommunityPostRecord;
  currentUserId: string;
  currentUserName: string;
  currentUserAvatar?: string | null;
  myReaction?: CommunityReactionType;
  isSaved: boolean;
  isSuspended?: boolean;
  onReact: (post: CommunityPostRecord, type: CommunityReactionType) => Promise<void>;
  onToggleSave: (postId: string) => Promise<void>;
  onDelete?: (postId: string) => Promise<void>;
  onPublishDraft?: (postId: string) => Promise<void>;
  onReport: (targetType: "post" | "comment", targetId: string, ownerId: string) => void;
}

const PostCard = ({
  post,
  currentUserId,
  currentUserName,
  currentUserAvatar,
  myReaction,
  isSaved,
  isSuspended = false,
  onReact,
  onToggleSave,
  onDelete,
  onPublishDraft,
  onReport,
}: PostCardProps) => {
  const navigate = useNavigate();
  const { lang, dir } = useLanguage();
  const isAr = lang === "ar";
  const isFr = lang === "fr";

  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<CommunityCommentRecord[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentBody, setCommentBody] = useState("");
  const [commentExcerpt, setCommentExcerpt] = useState("");
  const [replyTarget, setReplyTarget] = useState<CommunityCommentRecord | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [localCommentCount, setLocalCommentCount] = useState(post.commentCount);

  const isOwner = post.authorId === currentUserId;
  const categoryLabel = localizeLabel(
    POST_CATEGORIES.find((c) => c.id === post.category),
    lang,
    post.category,
  );
  const kindLabel = localizeLabel(
    POST_KINDS.find((k) => k.id === post.kind),
    lang,
    post.kind,
  );

  const toggleComments = async () => {
    const next = !commentsOpen;
    setCommentsOpen(next);
    if (next && comments.length === 0) {
      setLoadingComments(true);
      try {
        const list = await listPostComments(post.id);
        setComments(list);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to load comments");
      } finally {
        setLoadingComments(false);
      }
    }
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim() || submittingComment || isSuspended) return;
    setSubmittingComment(true);
    try {
      await addCommunityComment(
        { uid: currentUserId, displayName: currentUserName, avatarUrl: currentUserAvatar },
        {
          post,
          parentCommentId: replyTarget?.id ?? null,
          parentAuthorId: replyTarget?.authorId ?? null,
          body: commentBody.trim(),
          epigraphicExcerpt: commentExcerpt.trim() || null,
        },
      );
      setCommentBody("");
      setCommentExcerpt("");
      setReplyTarget(null);
      const list = await listPostComments(post.id);
      setComments(list);
      setLocalCommentCount(list.length);
      toast.success(isAr ? "تمت إضافة التعليق" : isFr ? "Commentaire ajouté" : "Comment posted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to post comment");
    } finally {
      setSubmittingComment(false);
    }
  };

  const navigateToLinkedRecord = () => {
    if (!post.linkedPassportSnapshot) return;
    const snap = post.linkedPassportSnapshot;
    if (snap.sourceKind === "site") {
      navigate(`/sites/${snap.recordId}`);
      return;
    }
    navigate(`/passport/${snap.sourceKind}/${snap.recordId}`);
  };

  const topLevelComments = comments.filter((c) => !c.parentCommentId);
  const repliesByParent = new Map<string, CommunityCommentRecord[]>();
  for (const c of comments) {
    if (c.parentCommentId) {
      const arr = repliesByParent.get(c.parentCommentId) ?? [];
      arr.push(c);
      repliesByParent.set(c.parentCommentId, arr);
    }
  }

  return (
    <article
      dir={dir}
      className="epigraphi-glass p-4 sm:p-5 space-y-3.5 transition-colors hover:border-[#D5A644]/40"
    >
      {/* Header: Author & Metadata */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(`/community/profile/${post.authorId}`)}
          className="flex items-center gap-2.5 text-start group"
        >
          <div className="w-10 h-10 rounded-full border border-[#D5A644]/40 bg-[#1B120D] overflow-hidden flex items-center justify-center shrink-0">
            {post.authorAvatar ? (
              <img
                src={post.authorAvatar}
                alt={post.authorName}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span className="font-display text-sm font-bold text-[#FFD36B]">
                {post.authorName.slice(0, 1).toUpperCase()}
              </span>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-bold text-[#FFF8E9] group-hover:text-[#FFD36B] transition-colors truncate">
                {post.authorName}
              </span>
              {post.authorVerifiedSnapshot && (
                <span
                  title={isAr ? "باحث موثّق من الإدارة" : "Admin-verified researcher"}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-emerald-500/40 bg-emerald-950/50 text-[10px] font-semibold text-emerald-300"
                >
                  <BadgeCheck className="w-3 h-3" />
                  <span>{isAr ? "باحث موثّق" : isFr ? "Vérifié" : "Verified"}</span>
                </span>
              )}
            </div>
            <p className="text-[11px] font-mono text-[#B5A58E]">
              {post.createdAt.slice(0, 16).replace("T", " ")}
            </p>
          </div>
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          {post.status === "draft" && (
            <span className="px-2 py-0.5 rounded-md border border-amber-500/45 bg-amber-950/50 text-[10px] font-semibold text-amber-200">
              {isAr ? "مسودة خاصة" : isFr ? "Brouillon" : "Draft"}
            </span>
          )}
          <span className="px-2 py-0.5 rounded-md border border-[#D5A644]/30 bg-[#1B120D] text-[10px] font-semibold text-[#F3DDAA]">
            {kindLabel}
          </span>
          <span className="px-2 py-0.5 rounded-md border border-[#D5A644]/20 bg-[#0B0908]/80 text-[10px] text-[#B5A58E]">
            {categoryLabel}
          </span>
          {post.peerReviewRequested && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-sky-500/40 bg-sky-950/40 text-[10px] font-semibold text-sky-200">
              <FileCheck2 className="w-3 h-3" />
              <span>{isAr ? "يطلب مراجعة الأقران" : isFr ? "Évaluation demandée" : "Peer Review Open"}</span>
            </span>
          )}
        </div>
      </div>

      {/* Title & Body */}
      <div className="space-y-2">
        <h3 className="text-base sm:text-lg font-bold text-[#F3DDAA] leading-snug">{post.title}</h3>
        <p className="text-sm text-[#FFF8E9]/90 whitespace-pre-wrap leading-relaxed">{post.body}</p>
      </div>

      {/* Verbatim Epigraphic Excerpt */}
      {post.epigraphicExcerpt && (
        <div className="rounded-xl border border-[#D5A644]/28 bg-[#0B0908]/85 p-3 space-y-1">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#D5A644]">
            {isAr ? "النص الإبيغرافي المقتبس (Leiden)" : isFr ? "Extrait épigraphique (Leiden)" : "Epigraphic Excerpt (Leiden)"}
          </p>
          <p className="font-mono text-xs sm:text-sm text-[#FFD36B] whitespace-pre-wrap select-text">
            {post.epigraphicExcerpt}
          </p>
        </div>
      )}

      {/* Uploaded Images */}
      {post.mediaUrls.length > 0 && (
        <div className={`grid gap-2.5 ${post.mediaUrls.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
          {post.mediaUrls.map((src, i) => (
            <div key={i} className="rounded-xl overflow-hidden border border-[#D5A644]/28 bg-[#0B0908] h-64 sm:h-72">
              <ProgressiveImage
                src={src}
                alt={`${post.title} #${i + 1}`}
                wrapperClassName="w-full h-full"
                className="object-contain"
              />
            </div>
          ))}
        </div>
      )}

      {/* Linked Passport / Scan / Site Card */}
      {post.linkedPassportSnapshot && (
        <button
          type="button"
          onClick={navigateToLinkedRecord}
          className="w-full text-start rounded-xl border border-[#D5A644]/35 bg-gradient-to-r from-[#1B120D]/90 to-[#0B0908]/95 p-3 flex items-center justify-between gap-3 hover:border-[#FFD36B]/60 transition-all"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg border border-[#D5A644]/35 bg-[#D5A644]/15 flex items-center justify-center shrink-0">
              <IdCard className="w-4 h-4 text-[#FFD36B]" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#F3DDAA] truncate">
                {post.linkedPassportSnapshot.title}
              </p>
              <p className="text-[11px] font-mono text-[#B5A58E] truncate">
                {post.linkedPassportSnapshot.passportCode}
                {post.linkedPassportSnapshot.site ? ` · ${post.linkedPassportSnapshot.site}` : ""}
              </p>
            </div>
          </div>
          <span className="text-[11px] font-semibold text-[#FFD36B] shrink-0">
            {isAr ? "فتح السجل" : isFr ? "Ouvrir" : "Open Record"}
          </span>
        </button>
      )}

      {/* References & Tags */}
      {(post.references.length > 0 || post.tags.length > 0) && (
        <div className="space-y-1.5 pt-1 border-t border-[#D5A644]/12">
          {post.references.length > 0 && (
            <div className="flex items-start gap-2 text-xs text-[#B5A58E]">
              <BookOpen className="w-3.5 h-3.5 text-[#D5A644] shrink-0 mt-0.5" />
              <div className="flex flex-wrap gap-1.5">
                {post.references.map((r, idx) => (
                  <span key={idx} className="font-mono text-[11px] text-[#F3DDAA] bg-[#0B0908] border border-[#D5A644]/20 px-2 py-0.5 rounded-md">
                    {r}
                  </span>
                ))}
              </div>
            </div>
          )}
          {post.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {post.tags.map((tg, idx) => (
                <span key={idx} className="text-[11px] text-[#B5A58E] font-mono">
                  #{tg}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#D5A644]/18">
        <div className="flex flex-wrap items-center gap-1.5">
          {REACTION_TYPES.map((rt) => {
            const active = myReaction === rt.id;
            return (
              <button
                key={rt.id}
                type="button"
                onClick={() => onReact(post, rt.id)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                  active
                    ? "border-[#FFD36B]/65 bg-[#D5A644]/20 text-[#FFD36B]"
                    : "border-[#D5A644]/20 bg-[#0B0908]/75 text-[#B5A58E] hover:text-[#FFF8E9]"
                }`}
              >
                {localizeLabel(rt, lang)}
              </button>
            );
          })}
          <span className="text-[11px] font-mono text-[#B5A58E] px-1.5 tabular-nums">
            {post.reactionCount}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleComments}
            className="px-2.5 py-1 rounded-lg border border-[#D5A644]/25 bg-[#0B0908]/80 text-[11px] font-semibold text-[#F3DDAA] hover:border-[#FFD36B]/50 flex items-center gap-1.5"
          >
            <MessageSquare className="w-3.5 h-3.5 text-[#FFD36B]" />
            <span className="tabular-nums font-mono">{localCommentCount}</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleSave(post.id)}
            aria-label={isAr ? "حفظ المنشور" : "Bookmark post"}
            className={`p-1.5 rounded-lg border transition-colors ${
              isSaved
                ? "border-[#FFD36B]/60 bg-[#D5A644]/20 text-[#FFD36B]"
                : "border-[#D5A644]/20 bg-[#0B0908]/80 text-[#B5A58E] hover:text-[#FFF8E9]"
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
          </button>

          {isOwner && post.status === "draft" && onPublishDraft && (
            <button
              type="button"
              onClick={() => onPublishDraft(post.id)}
              className="px-2.5 py-1 rounded-lg border border-emerald-500/45 bg-emerald-950/40 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-900/50 flex items-center gap-1"
            >
              <Globe className="w-3 h-3" />
              <span>{isAr ? "نشر الآن" : isFr ? "Publier" : "Publish"}</span>
            </button>
          )}

          {isOwner && onDelete && (
            <button
              type="button"
              onClick={() => onDelete(post.id)}
              title={isAr ? "حذف المنشور" : "Delete post"}
              className="p-1.5 rounded-lg border border-rose-500/30 bg-rose-950/30 text-rose-300 hover:bg-rose-900/40"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          {!isOwner && (
            <button
              type="button"
              onClick={() => onReport("post", post.id, post.authorId)}
              title={isAr ? "إبلاغ عن مخالفة" : "Report post"}
              className="p-1.5 rounded-lg border border-[#D5A644]/20 bg-[#0B0908]/80 text-[#B5A58E] hover:text-amber-300"
            >
              <Flag className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Expandable Comments & Threaded Replies */}
      {commentsOpen && (
        <div className="pt-3 border-t border-[#D5A644]/20 space-y-3">
          {loadingComments ? (
            <div className="flex items-center gap-2 text-xs text-[#B5A58E] py-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#FFD36B]" />
              <span>{isAr ? "جاري تحميل التعليقات..." : "Loading comments..."}</span>
            </div>
          ) : topLevelComments.length === 0 ? (
            <p className="text-xs text-[#B5A58E]">
              {isAr ? "لا توجد تعليقات بعد. ابدأ النقاش العلمي." : "No comments yet. Start the discussion."}
            </p>
          ) : (
            <div className="space-y-2.5">
              {topLevelComments.map((c) => {
                const replies = repliesByParent.get(c.id) ?? [];
                return (
                  <div key={c.id} className="space-y-2">
                    <div className="rounded-xl border border-[#D5A644]/18 bg-[#0B0908]/75 p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => navigate(`/community/profile/${c.authorId}`)}
                          className="text-xs font-bold text-[#F3DDAA] hover:underline"
                        >
                          {c.authorName}
                        </button>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono text-[#B5A58E]">
                            {c.createdAt.slice(0, 16).replace("T", " ")}
                          </span>
                          <button
                            type="button"
                            onClick={() => setReplyTarget(c)}
                            className="text-[10px] font-semibold text-[#FFD36B] hover:underline"
                          >
                            {isAr ? "رد" : isFr ? "Répondre" : "Reply"}
                          </button>
                          {c.authorId !== currentUserId && (
                            <button
                              type="button"
                              onClick={() => onReport("comment", c.id, c.authorId)}
                              aria-label="Report comment"
                              className="text-[#B5A58E] hover:text-amber-300"
                            >
                              <Flag className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-[#FFF8E9]/90 whitespace-pre-wrap">{c.body}</p>
                      {c.epigraphicExcerpt && (
                        <p className="font-mono text-[11px] text-[#FFD36B] bg-[#150E0A] border border-[#D5A644]/20 rounded-lg px-2 py-1">
                          {c.epigraphicExcerpt}
                        </p>
                      )}
                    </div>

                    {replies.length > 0 && (
                      <div className="ps-4 sm:ps-6 space-y-1.5 border-s border-[#D5A644]/25">
                        {replies.map((r) => (
                          <div key={r.id} className="rounded-xl border border-[#D5A644]/15 bg-[#120D0A]/80 p-2.5 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#F3DDAA]">
                                <CornerDownRight className="w-3 h-3 text-[#D5A644]" />
                                {r.authorName}
                              </span>
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] font-mono text-[#B5A58E]">
                                  {r.createdAt.slice(0, 16).replace("T", " ")}
                                </span>
                                {r.authorId !== currentUserId && (
                                  <button
                                    type="button"
                                    onClick={() => onReport("comment", r.id, r.authorId)}
                                    aria-label="Report reply"
                                    className="text-[#B5A58E] hover:text-amber-300"
                                  >
                                    <Flag className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                            <p className="text-xs text-[#FFF8E9]/90 whitespace-pre-wrap">{r.body}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {!isSuspended && (
            <form onSubmit={handleSubmitComment} className="space-y-2 pt-1">
              {replyTarget && (
                <div className="flex items-center justify-between text-[11px] text-[#FFD36B] bg-[#D5A644]/10 border border-[#D5A644]/30 rounded-lg px-2.5 py-1">
                  <span>
                    {isAr ? `رد على ${replyTarget.authorName}` : `Replying to ${replyTarget.authorName}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setReplyTarget(null)}
                    className="underline text-[#FFF8E9]"
                  >
                    {isAr ? "إلغاء" : "Cancel"}
                  </button>
                </div>
              )}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder={isAr ? "اكتب تعليقاً أو ملاحظة إبيغرافية..." : isFr ? "Ajouter un commentaire..." : "Write a scientific comment..."}
                  className="flex-1 h-9 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/85 px-3 text-xs text-[#FFF8E9] outline-none focus:border-[#FFD36B]/60"
                />
                <button
                  type="submit"
                  disabled={submittingComment || !commentBody.trim()}
                  className="gold-cta px-3.5 h-9 rounded-xl text-xs font-semibold flex items-center gap-1.5 disabled:opacity-45"
                >
                  {submittingComment ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline">{isAr ? "إرسال" : "Send"}</span>
                </button>
              </div>
              <input
                type="text"
                value={commentExcerpt}
                onChange={(e) => setCommentExcerpt(e.target.value)}
                placeholder={isAr ? "اقتباس نص نقش اختياري (مثال: D(is) M(anibus))" : "Optional epigraphic reading snippet..."}
                className="w-full h-8 rounded-lg border border-[#D5A644]/18 bg-[#0B0908]/65 px-2.5 text-[11px] font-mono text-[#F3DDAA] outline-none focus:border-[#FFD36B]/50"
              />
            </form>
          )}
        </div>
      )}
    </article>
  );
};

export default PostCard;
