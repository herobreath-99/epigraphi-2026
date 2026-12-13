import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  BookOpen,
  Check,
  Loader2,
  Lock,
  Plus,
  Send,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import PostCard from "@/components/community/PostCard";
import { POST_CATEGORIES, localizeLabel } from "@/components/community/communityConstants";
import { useRegisterAssistantContext } from "@/contexts/AssistantContext";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { checkIsAdmin } from "@/lib/firestoreStore";
import {
  addGroupSharedReference,
  approveOrRejectGroupMember,
  createCommunityPost,
  deleteCommunityPost,
  ensureCommunityProfile,
  getCommunityGroup,
  inviteMemberToGroup,
  joinPublicCommunityGroup,
  listCommunityPosts,
  listCommunityProfiles,
  listGroupMembers,
  listUserReactionsAndSaves,
  requestJoinCommunityGroup,
  submitCommunityReport,
  toggleCommunityReaction,
  toggleCommunitySave,
  type CommunityGroupMemberRecord,
  type CommunityGroupRecord,
  type CommunityPostCategory,
  type CommunityPostRecord,
  type CommunityProfileRecord,
  type CommunityReactionType,
} from "@/lib/phase7Store";
import { toast } from "sonner";

const GroupDetailPage = () => {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { lang, dir } = useLanguage();
  const isAr = lang === "ar";
  const isFr = lang === "fr";

  const [loading, setLoading] = useState(true);
  const [group, setGroup] = useState<CommunityGroupRecord | null>(null);
  const [members, setMembers] = useState<CommunityGroupMemberRecord[]>([]);
  const [posts, setPosts] = useState<CommunityPostRecord[]>([]);
  const [profiles, setProfiles] = useState<CommunityProfileRecord[]>([]);
  const [myProfile, setMyProfile] = useState<CommunityProfileRecord | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [reactedPostIds, setReactedPostIds] = useState<Record<string, CommunityReactionType>>({});
  const [savedPostIds, setSavedPostIds] = useState<Set<string>>(new Set());

  // Composer
  const [postTitle, setPostTitle] = useState("");
  const [postBody, setPostBody] = useState("");
  const [postCategory, setPostCategory] = useState<CommunityPostCategory>("inscription_reading");
  const [posting, setPosting] = useState(false);

  // Invite + Reference
  const [inviteUserId, setInviteUserId] = useState("");
  const [refTitle, setRefTitle] = useState("");
  const [refCitation, setRefCitation] = useState("");
  const [addingRef, setAddingRef] = useState(false);

  useRegisterAssistantContext(
    group
      ? {
          contextType: "community",
          refId: group.id,
          title: group.name,
          extra: {
            topicCategory: group.topicCategory,
            memberCount: group.memberCount,
            sharedReferences: group.sharedReferences,
          },
        }
      : null,
  );

  const loadGroup = useCallback(async () => {
    if (!groupId || !user?.uid) return;
    setLoading(true);
    try {
      const [adminFlag, prof, grp] = await Promise.all([
        checkIsAdmin({ uid: user.uid, email: user.email }),
        ensureCommunityProfile({
          uid: user.uid,
          displayName: user.displayName,
          photoURL: user.photoURL,
        }),
        getCommunityGroup(groupId),
      ]);
      setIsAdmin(adminFlag);
      setMyProfile(prof);
      setGroup(grp);

      if (grp) {
        const [memList, grpPosts, reactSaves, allProfs] = await Promise.all([
          listGroupMembers(grp.id).catch(() => [] as CommunityGroupMemberRecord[]),
          listCommunityPosts({ viewerId: user.uid, isAdmin: adminFlag, groupId: grp.id }).catch(
            () => [] as CommunityPostRecord[],
          ),
          listUserReactionsAndSaves(user.uid),
          listCommunityProfiles().catch(() => [] as CommunityProfileRecord[]),
        ]);
        setMembers(memList);
        setPosts(grpPosts);
        setReactedPostIds(reactSaves.reactedPostIds);
        setSavedPostIds(reactSaves.savedPostIds);
        setProfiles(allProfs);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load group workspace");
    } finally {
      setLoading(false);
    }
  }, [groupId, user?.uid, user?.email, user?.displayName, user?.photoURL]);

  useEffect(() => {
    void loadGroup();
  }, [loadGroup]);

  const myMembership = members.find((m) => m.userId === user?.uid);
  const isActiveMember = Boolean(
    group && user?.uid && (group.memberIds.includes(user.uid) || group.creatorId === user.uid || isAdmin),
  );
  const canModerateGroup = Boolean(
    group &&
      user?.uid &&
      (group.creatorId === user.uid || group.moderatorIds.includes(user.uid) || isAdmin),
  );

  const handleCreateGroupPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid || !myProfile || !group || !postTitle.trim() || !postBody.trim()) return;
    setPosting(true);
    try {
      await createCommunityPost(
        {
          uid: user.uid,
          displayName: myProfile.displayName,
          avatarUrl: myProfile.avatarUrl,
          verifiedResearcher: myProfile.verifiedResearcher,
        },
        {
          status: "published",
          kind: "discussion",
          category: postCategory,
          title: postTitle.trim(),
          body: postBody.trim(),
          group,
        },
      );
      setPostTitle("");
      setPostBody("");
      toast.success(isAr ? "تم نشر المساهمة في المجموعة" : "Posted inside group");
      await loadGroup();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to post in group");
    } finally {
      setPosting(false);
    }
  };

  const handleInviteMember = async () => {
    if (!group || !user?.uid || !myProfile || !inviteUserId) return;
    const target = profiles.find((p) => p.userId === inviteUserId);
    if (!target) return;
    try {
      await inviteMemberToGroup(
        group,
        { uid: user.uid, displayName: myProfile.displayName },
        { userId: target.userId, displayName: target.displayName },
      );
      setInviteUserId("");
      toast.success(isAr ? `تمت دعوة ${target.displayName}` : `Invited ${target.displayName}`);
      await loadGroup();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invite failed");
    }
  };

  const handleMembershipDecision = async (
    mem: CommunityGroupMemberRecord,
    decision: "active" | "rejected" | "removed",
  ) => {
    if (!group || !user?.uid) return;
    try {
      await approveOrRejectGroupMember(group, mem, user.uid, decision);
      toast.success(isAr ? "تم تحديث العضوية" : "Membership updated");
      await loadGroup();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Membership update failed");
    }
  };

  const handleAddReference = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!group || !refTitle.trim() || !refCitation.trim()) return;
    setAddingRef(true);
    try {
      await addGroupSharedReference(group, {
        title: refTitle.trim(),
        citation: refCitation.trim(),
      });
      setRefTitle("");
      setRefCitation("");
      toast.success(isAr ? "تمت إضافة المرجع المشترك" : "Shared reference added");
      await loadGroup();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add reference");
    } finally {
      setAddingRef(false);
    }
  };

  return (
    <AppShell
      title={group?.name || (isAr ? "مجموعة بحثية" : "Research Group")}
      subtitle={group?.topicCategory || "EPIGRAPHI DZ"}
    >
      <div className="space-y-5" dir={dir}>
        <button
          type="button"
          onClick={() => navigate("/community?tab=groups")}
          className="epigraphi-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{isAr ? "العودة إلى المجموعات البحثية" : isFr ? "Retour aux groupes" : "Back to Groups"}</span>
        </button>

        {loading ? (
          <div className="epigraphi-glass p-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#FFD36B]" />
          </div>
        ) : !group ? (
          <div className="epigraphi-glass p-8 text-center text-sm text-[#B5A58E]">
            {isAr ? "المجموعة غير متاحة أو خاصة." : "Research group unavailable or private."}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Main Discussion & References */}
            <div className="lg:col-span-8 space-y-4">
              <div className="epigraphi-glass-gold p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#F3DDAA]">{group.name}</h2>
                    <p className="text-xs text-[#FFD36B]">{group.topicCategory}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#D5A644]/30 bg-[#0B0908] text-xs font-mono text-[#F3DDAA]">
                    {group.visibility === "private" && <Lock className="w-3 h-3 text-amber-300" />}
                    {group.visibility}
                  </span>
                </div>
                <p className="text-sm text-[#FFF8E9]/90">{group.description}</p>

                {myMembership?.status === "invited" && (
                  <button
                    type="button"
                    onClick={() => handleMembershipDecision(myMembership, "active")}
                    className="gold-cta px-4 h-9 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{isAr ? "قبول الدعوة والانضمام" : "Accept Group Invitation"}</span>
                  </button>
                )}

                {!isActiveMember && !myMembership && group.visibility !== "private" && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!user?.uid || !myProfile) return;
                      if (group.visibility === "public") {
                        await joinPublicCommunityGroup(group, { uid: user.uid, displayName: myProfile.displayName });
                      } else {
                        await requestJoinCommunityGroup(group, { uid: user.uid, displayName: myProfile.displayName });
                      }
                      await loadGroup();
                    }}
                    className="gold-cta px-4 h-9 rounded-xl text-xs font-semibold"
                  >
                    {group.visibility === "public"
                      ? isAr
                        ? "انضمام للمجموعة"
                        : "Join Group"
                      : isAr
                      ? "طلب الانضمام"
                      : "Request Approval to Join"}
                  </button>
                )}
              </div>

              {/* Group Composer */}
              {isActiveMember && myProfile?.accountStatus !== "suspended" && (
                <form onSubmit={handleCreateGroupPost} className="epigraphi-glass p-4 space-y-3">
                  <p className="text-xs font-bold text-[#F3DDAA]">
                    {isAr ? "مشاركة بحث أو ملاحظة داخل المجموعة" : "Post inside Research Group"}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      required
                      value={postTitle}
                      onChange={(e) => setPostTitle(e.target.value)}
                      placeholder={isAr ? "عنوان المناقشة..." : "Topic title..."}
                      className="sm:col-span-2 h-9 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 px-3 text-xs text-[#FFF8E9]"
                    />
                    <select
                      value={postCategory}
                      onChange={(e) => setPostCategory(e.target.value as CommunityPostCategory)}
                      className="h-9 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 px-2.5 text-xs text-[#F3DDAA]"
                    >
                      {POST_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {localizeLabel(c, lang)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    rows={3}
                    required
                    value={postBody}
                    onChange={(e) => setPostBody(e.target.value)}
                    placeholder={isAr ? "اكتب التحليل أو الملاحظة للمجموعة..." : "Share analysis or references with group members..."}
                    className="w-full rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 p-2.5 text-xs text-[#FFF8E9]"
                  />
                  <button
                    type="submit"
                    disabled={posting}
                    className="gold-cta px-4 h-9 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    {posting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    <span>{isAr ? "نشر في المجموعة" : "Post to Group"}</span>
                  </button>
                </form>
              )}

              {/* Group Feed */}
              {posts.length === 0 ? (
                <div className="epigraphi-glass p-8 text-center text-xs text-[#B5A58E]">
                  {isAr ? "لا توجد منشورات داخل هذه المجموعة بعد." : "No posts in this group yet."}
                </div>
              ) : (
                <div className="space-y-4">
                  {posts.map((post) => (
                    <PostCard
                      key={post.id}
                      post={post}
                      currentUserId={user?.uid || ""}
                      currentUserName={myProfile?.displayName || "Researcher"}
                      currentUserAvatar={myProfile?.avatarUrl}
                      myReaction={reactedPostIds[post.id]}
                      isSaved={savedPostIds.has(post.id)}
                      onReact={async (p, type) => {
                        if (!user?.uid || !myProfile) return;
                        const res = await toggleCommunityReaction(p, user.uid, myProfile.displayName, type);
                        setPosts((prev) => prev.map((x) => (x.id === p.id ? { ...x, reactionCount: res.nextCount } : x)));
                        setReactedPostIds((prev) => {
                          const next = { ...prev };
                          if (res.reacted) next[p.id] = type;
                          else delete next[p.id];
                          return next;
                        });
                      }}
                      onToggleSave={async (id) => {
                        if (!user?.uid) return;
                        const saved = await toggleCommunitySave(id, user.uid);
                        setSavedPostIds((prev) => {
                          const next = new Set(prev);
                          if (saved) next.add(id);
                          else next.delete(id);
                          return next;
                        });
                      }}
                      onDelete={async (id) => {
                        await deleteCommunityPost(id);
                        setPosts((prev) => prev.filter((x) => x.id !== id));
                      }}
                      onReport={async (targetType, targetId, ownerId) => {
                        if (!user?.uid) return;
                        await submitCommunityReport(user.uid, {
                          targetType,
                          targetId,
                          targetOwnerId: ownerId,
                          reason: "other",
                          details: `Reported from group ${group.id}`,
                        });
                        toast.success(isAr ? "تم إرسال البلاغ" : "Report submitted");
                      }}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Right Column: Members, Requests, Invites & Shared References */}
            <aside className="lg:col-span-4 space-y-4">
              <div className="epigraphi-glass p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#F3DDAA]">
                  <Users className="w-4 h-4 text-[#FFD36B]" />
                  <span>{isAr ? "أعضاء المجموعة والطلبات" : "Group Members & Requests"}</span>
                </div>

                {canModerateGroup && (
                  <div className="flex gap-1.5">
                    <select
                      value={inviteUserId}
                      onChange={(e) => setInviteUserId(e.target.value)}
                      className="flex-1 h-9 rounded-lg border border-[#D5A644]/25 bg-[#0B0908] px-2 text-xs text-[#FFF8E9]"
                    >
                      <option value="">{isAr ? "اختر باحثاً لدعوته..." : "Select researcher to invite..."}</option>
                      {profiles
                        .filter((p) => !group.memberIds.includes(p.userId))
                        .map((p) => (
                          <option key={p.userId} value={p.userId}>
                            {p.displayName}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={!inviteUserId}
                      onClick={handleInviteMember}
                      className="gold-cta px-2.5 h-9 rounded-lg text-xs disabled:opacity-45"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {members.map((mem) => (
                    <div key={mem.id} className="rounded-lg border border-[#D5A644]/15 bg-[#0B0908]/80 px-2.5 py-2 flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => navigate(`/community/profile/${mem.userId}`)}
                        className="text-start min-w-0"
                      >
                        <p className="font-semibold text-[#FFF8E9] truncate hover:text-[#FFD36B]">{mem.userName}</p>
                        <p className="text-[10px] font-mono text-[#B5A58E]">
                          {mem.role} · {mem.status}
                        </p>
                      </button>

                      {canModerateGroup && mem.role !== "owner" && (
                        <div className="flex items-center gap-1">
                          {mem.status === "pending" && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleMembershipDecision(mem, "active")}
                                className="p-1 rounded bg-emerald-950/60 text-emerald-300"
                                title="Approve"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMembershipDecision(mem, "rejected")}
                                className="p-1 rounded bg-rose-950/60 text-rose-300"
                                title="Reject"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </>
                          )}
                          {mem.status === "active" && (
                            <button
                              type="button"
                              onClick={() => handleMembershipDecision(mem, "removed")}
                              className="p-1 rounded bg-rose-950/50 text-rose-300"
                              title="Remove member"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Shared References */}
              <div className="epigraphi-glass p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#F3DDAA]">
                  <BookOpen className="w-4 h-4 text-[#FFD36B]" />
                  <span>{isAr ? "المراجع العلمية المشتركة" : "Shared Group References"}</span>
                </div>

                {group.sharedReferences.length === 0 ? (
                  <p className="text-[11px] text-[#B5A58E]">
                    {isAr ? "لا توجد مراجع مضافة بعد." : "No shared references yet."}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {group.sharedReferences.map((r, i) => (
                      <div key={i} className="rounded-lg border border-[#D5A644]/18 bg-[#0B0908]/80 p-2 text-[11px]">
                        <p className="font-semibold text-[#F3DDAA]">{r.title}</p>
                        <p className="font-mono text-[#B5A58E] mt-0.5">{r.citation}</p>
                      </div>
                    ))}
                  </div>
                )}

                {isActiveMember && (
                  <form onSubmit={handleAddReference} className="space-y-2 pt-2 border-t border-[#D5A644]/15">
                    <input
                      type="text"
                      value={refTitle}
                      onChange={(e) => setRefTitle(e.target.value)}
                      placeholder={isAr ? "عنوان المرجع (مثل CIL VIII)..." : "Reference title..."}
                      className="w-full h-8 rounded-lg border border-[#D5A644]/20 bg-[#0B0908] px-2.5 text-xs text-[#FFF8E9]"
                    />
                    <input
                      type="text"
                      value={refCitation}
                      onChange={(e) => setRefCitation(e.target.value)}
                      placeholder={isAr ? "الاستشهاد أو المعرف..." : "Citation / EDCS number..."}
                      className="w-full h-8 rounded-lg border border-[#D5A644]/20 bg-[#0B0908] px-2.5 text-xs font-mono text-[#F3DDAA]"
                    />
                    <button
                      type="submit"
                      disabled={addingRef || !refTitle.trim() || !refCitation.trim()}
                      className="gold-cta w-full h-8 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 disabled:opacity-45"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isAr ? "إضافة مرجع" : "Add Reference"}</span>
                    </button>
                  </form>
                )}
              </div>
            </aside>
          </div>
        )}
      </div>
    </AppShell>
  );
};

export default GroupDetailPage;
