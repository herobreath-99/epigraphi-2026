import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  BadgeCheck,
  BookOpen,
  Building2,
  EyeOff,
  IdCard,
  Loader2,
  Save,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import { useRegisterAssistantContext } from "@/contexts/AssistantContext";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { checkIsAdmin, listPublicFieldRecords, type FieldRecord } from "@/lib/firestoreStore";
import {
  adminExecuteModerationAction,
  ensureCommunityProfile,
  getCommunityProfile,
  listCommunityPosts,
  updateCommunityProfile,
  type CommunityPostRecord,
  type CommunityProfileRecord,
} from "@/lib/phase7Store";
import { toast } from "sonner";

const CommunityProfilePage = () => {
  const { userId } = useParams<{ userId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { lang, dir } = useLanguage();
  const isAr = lang === "ar";
  const isFr = lang === "fr";

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<CommunityProfileRecord | null>(null);
  const [posts, setPosts] = useState<CommunityPostRecord[]>([]);
  const [publicPassports, setPublicPassports] = useState<FieldRecord[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);

  // Owner edit fields
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [institution, setInstitution] = useState("");
  const [specializationsText, setSpecializationsText] = useState("");
  const [languagesText, setLanguagesText] = useState("");
  const [interestsText, setInterestsText] = useState("");
  const [showBio, setShowBio] = useState(true);
  const [showInstitution, setShowInstitution] = useState(true);
  const [showActivity, setShowActivity] = useState(true);
  const [showPublicPassports, setShowPublicPassports] = useState(true);
  const [saving, setSaving] = useState(false);

  // Admin action state
  const [adminReason, setAdminReason] = useState("");
  const [adminBusy, setAdminBusy] = useState(false);

  const isOwner = Boolean(user?.uid && userId === user.uid);

  useRegisterAssistantContext(
    profile
      ? {
          contextType: "community",
          refId: profile.userId,
          title: profile.displayName,
          extra: {
            institution: profile.showInstitution ? profile.institution : null,
            specializations: profile.specializations,
          },
        }
      : null,
  );

  const loadData = useCallback(async () => {
    if (!userId || !user?.uid) return;
    setLoading(true);
    try {
      const adminFlag = await checkIsAdmin({ uid: user.uid, email: user.email });
      setIsAdmin(adminFlag);

      let prof = await getCommunityProfile(userId);
      if (!prof && userId === user.uid) {
        prof = await ensureCommunityProfile({
          uid: user.uid,
          displayName: user.displayName,
          photoURL: user.photoURL,
        });
      }
      setProfile(prof);
      if (prof) {
        setDisplayName(prof.displayName);
        setBio(prof.bio || "");
        setInstitution(prof.institution || "");
        setSpecializationsText(prof.specializations.join(", "));
        setLanguagesText(prof.languages.join(", "));
        setInterestsText(prof.interests.join(", "));
        setShowBio(prof.showBio);
        setShowInstitution(prof.showInstitution);
        setShowActivity(prof.showActivity);
        setShowPublicPassports(prof.showPublicPassports);
      }

      const [allPosts, pubFields] = await Promise.all([
        listCommunityPosts({ viewerId: user.uid, isAdmin: adminFlag, includeDraftsForOwner: false }).catch(
          () => [] as CommunityPostRecord[],
        ),
        listPublicFieldRecords().catch(() => [] as FieldRecord[]),
      ]);
      setPosts(allPosts.filter((p) => p.authorId === userId && p.status === "published"));
      setPublicPassports(pubFields.filter((f) => f.userId === userId));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load researcher profile");
    } finally {
      setLoading(false);
    }
  }, [userId, user?.uid, user?.email, user?.displayName, user?.photoURL]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid || !isOwner) return;
    setSaving(true);
    try {
      await updateCommunityProfile(user.uid, {
        displayName: displayName.trim() || "Researcher",
        bio: bio.trim() || null,
        institution: institution.trim() || null,
        specializations: specializationsText
          .split(/[,،]+/)
          .map((s) => s.trim())
          .filter(Boolean),
        languages: languagesText
          .split(/[,،]+/)
          .map((s) => s.trim())
          .filter(Boolean),
        interests: interestsText
          .split(/[,،]+/)
          .map((s) => s.trim())
          .filter(Boolean),
        showBio,
        showInstitution,
        showActivity,
        showPublicPassports,
      });
      setEditing(false);
      toast.success(isAr ? "تم تحديث الملف العلمي وإعدادات الخصوصية" : "Profile and privacy settings saved");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handleAdminAction = async (
    action: "verify_researcher" | "unverify_researcher" | "warn_user" | "suspend_user" | "restore",
  ) => {
    if (!user?.uid || !profile) return;
    if (!adminReason.trim()) {
      toast.error(isAr ? "أدخل سبب الإجراء الإداري أولاً" : "Please enter an audit reason first.");
      return;
    }
    setAdminBusy(true);
    try {
      await adminExecuteModerationAction(
        { uid: user.uid, email: user.email },
        {
          action,
          targetType: "user",
          targetId: profile.userId,
          reason: adminReason.trim(),
          targetOwnerId: profile.userId,
        },
      );
      setAdminReason("");
      toast.success(isAr ? "تم تنفيذ الإجراء وتوثيقه" : "Admin action applied and logged");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Admin action failed");
    } finally {
      setAdminBusy(false);
    }
  };

  return (
    <AppShell
      title={profile?.displayName || (isAr ? "ملف الباحث" : "Researcher Profile")}
      subtitle={isAr ? "الملف العلمي للباحث في Epigraphi DZ" : "Scientific Community Researcher Profile"}
    >
      <div className="max-w-4xl mx-auto space-y-5" dir={dir}>
        <button
          type="button"
          onClick={() => navigate("/community")}
          className="epigraphi-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{isAr ? "العودة إلى المجتمع العلمي" : isFr ? "Retour à la communauté" : "Back to Community"}</span>
        </button>

        {loading ? (
          <div className="epigraphi-glass p-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#FFD36B]" />
          </div>
        ) : !profile ? (
          <div className="epigraphi-glass p-8 text-center text-sm text-[#B5A58E]">
            {isAr ? "ملف الباحث غير موجود." : "Researcher profile not found."}
          </div>
        ) : (
          <>
            {/* Profile Header (Strictly Zero PII: No Email, No Phone) */}
            <div className="epigraphi-glass-gold p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-full border-2 border-[#FFD36B]/60 bg-[#1B120D] overflow-hidden flex items-center justify-center shrink-0">
                    {profile.avatarUrl ? (
                      <img src={profile.avatarUrl} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <span className="font-display text-xl font-bold text-[#FFD36B]">
                        {profile.displayName.slice(0, 1).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-xl font-bold text-[#F3DDAA]">{profile.displayName}</h2>
                      {profile.verifiedResearcher && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-emerald-500/45 bg-emerald-950/45 text-[11px] font-semibold text-emerald-300">
                          <BadgeCheck className="w-3.5 h-3.5" />
                          <span>{isAr ? "باحث موثّق" : isFr ? "Chercheur Vérifié" : "Verified Researcher"}</span>
                        </span>
                      )}
                      {profile.accountStatus !== "active" && (
                        <span className="px-2 py-0.5 rounded-md border border-rose-500/45 bg-rose-950/45 text-[10px] font-mono text-rose-200">
                          {profile.accountStatus}
                        </span>
                      )}
                    </div>
                    {(profile.showInstitution || isOwner) && profile.institution && (
                      <p className="text-xs text-[#FFF8E9]/85 flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-[#D5A644]" />
                        <span>{profile.institution}</span>
                        {!profile.showInstitution && isOwner && (
                          <span className="text-[10px] text-amber-300">(Hidden from visitors)</span>
                        )}
                      </p>
                    )}
                  </div>
                </div>

                {isOwner && (
                  <button
                    type="button"
                    onClick={() => setEditing((v) => !v)}
                    className="gold-cta px-4 h-9 rounded-xl text-xs font-semibold shrink-0"
                  >
                    {editing ? (isAr ? "إغلاق التحرير" : "Close Editor") : isAr ? "تعديل الملف والخصوصية" : "Edit Profile & Privacy"}
                  </button>
                )}
              </div>

              {(profile.showBio || isOwner) && profile.bio && (
                <p className="text-sm text-[#FFF8E9]/90 leading-relaxed">
                  {profile.bio}
                  {!profile.showBio && isOwner && (
                    <span className="ms-2 text-[11px] text-amber-300">(Hidden from visitors)</span>
                  )}
                </p>
              )}

              <div className="flex flex-wrap gap-2 text-xs">
                {profile.specializations.map((sp, i) => (
                  <span key={i} className="px-2.5 py-1 rounded-lg border border-[#D5A644]/30 bg-[#0B0908]/80 text-[#F3DDAA]">
                    {sp}
                  </span>
                ))}
                {profile.languages.map((l, i) => (
                  <span key={i} className="px-2 py-1 rounded-lg border border-[#D5A644]/15 bg-[#0B0908]/60 font-mono text-[11px] text-[#B5A58E]">
                    {l}
                  </span>
                ))}
              </div>
            </div>

            {/* Owner Profile & Privacy Editor */}
            {isOwner && editing && (
              <form onSubmit={handleSaveProfile} className="epigraphi-glass p-5 space-y-4">
                <h3 className="text-sm font-bold text-[#F3DDAA]">
                  {isAr ? "إعدادات الملف الشخصي والخصوصية" : "Edit Researcher Profile & Privacy Controls"}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-[#B5A58E] block mb-1">{isAr ? "الاسم الظاهر" : "Display Name"}</label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full h-10 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 px-3 text-xs text-[#FFF8E9]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#B5A58E] block mb-1">{isAr ? "المؤسسة العلمية" : "Institution"}</label>
                    <input
                      type="text"
                      value={institution}
                      onChange={(e) => setInstitution(e.target.value)}
                      className="w-full h-10 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 px-3 text-xs text-[#FFF8E9]"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[11px] text-[#B5A58E] block mb-1">{isAr ? "نبذة علمية" : "Research Bio"}</label>
                  <textarea
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    className="w-full rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 p-3 text-xs text-[#FFF8E9]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] text-[#B5A58E] block mb-1">{isAr ? "التخصصات (فاصلة)" : "Specializations"}</label>
                    <input
                      type="text"
                      value={specializationsText}
                      onChange={(e) => setSpecializationsText(e.target.value)}
                      className="w-full h-9 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 px-3 text-xs text-[#FFF8E9]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#B5A58E] block mb-1">{isAr ? "اللغات" : "Languages"}</label>
                    <input
                      type="text"
                      value={languagesText}
                      onChange={(e) => setLanguagesText(e.target.value)}
                      className="w-full h-9 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 px-3 text-xs text-[#FFF8E9]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#B5A58E] block mb-1">{isAr ? "الاهتمامات البحثية" : "Interests"}</label>
                    <input
                      type="text"
                      value={interestsText}
                      onChange={(e) => setInterestsText(e.target.value)}
                      className="w-full h-9 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 px-3 text-xs text-[#FFF8E9]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[#D5A644]/15 text-xs text-[#F3DDAA]">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={showBio} onChange={(e) => setShowBio(e.target.checked)} className="accent-[#D5A644]" />
                    <span>{isAr ? "إظهار النبذة العلمية للزوار" : "Show Bio publicly"}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={showInstitution} onChange={(e) => setShowInstitution(e.target.checked)} className="accent-[#D5A644]" />
                    <span>{isAr ? "إظهار المؤسسة للزوار" : "Show Institution publicly"}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={showActivity} onChange={(e) => setShowActivity(e.target.checked)} className="accent-[#D5A644]" />
                    <span>{isAr ? "إظهار النشاط العلمي المنشور" : "Show Published Activity"}</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={showPublicPassports} onChange={(e) => setShowPublicPassports(e.target.checked)} className="accent-[#D5A644]" />
                    <span>{isAr ? "إظهار الجوازات الميدانية العامة" : "Show Public Field Passports"}</span>
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="gold-cta px-5 h-10 rounded-xl text-xs font-semibold flex items-center gap-1.5"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{isAr ? "حفظ التغييرات" : "Save Profile"}</span>
                </button>
              </form>
            )}

            {/* Admin Verification & Safety Panel */}
            {isAdmin && (
              <div className="epigraphi-glass p-4 sm:p-5 space-y-3 border-amber-500/35">
                <div className="flex items-center gap-2 text-xs font-bold text-[#FFD36B]">
                  <ShieldCheck className="w-4 h-4" />
                  <span>{isAr ? "لوحة توثيق الباحث وإجراءات الإدارة" : "Admin Researcher Verification & Safety Controls"}</span>
                </div>
                <input
                  type="text"
                  value={adminReason}
                  onChange={(e) => setAdminReason(e.target.value)}
                  placeholder={isAr ? "ملاحظة التوثيق أو سبب الإجراء الإداري (إلزامي)..." : "Verification note or moderation reason..."}
                  className="w-full h-9 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/90 px-3 text-xs text-[#FFF8E9]"
                />
                <div className="flex flex-wrap gap-2">
                  {!profile.verifiedResearcher ? (
                    <button
                      type="button"
                      disabled={adminBusy}
                      onClick={() => handleAdminAction("verify_researcher")}
                      className="px-3 py-1.5 rounded-lg border border-emerald-500/45 bg-emerald-950/40 text-xs font-semibold text-emerald-200"
                    >
                      {isAr ? "منح شارة باحث موثّق" : "Grant Verified Badge"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={adminBusy}
                      onClick={() => handleAdminAction("unverify_researcher")}
                      className="px-3 py-1.5 rounded-lg border border-amber-500/45 bg-amber-950/40 text-xs text-amber-200"
                    >
                      {isAr ? "إزالة التوثيق" : "Revoke Verified Badge"}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={adminBusy}
                    onClick={() => handleAdminAction("warn_user")}
                    className="px-3 py-1.5 rounded-lg border border-amber-500/35 bg-[#1B120D] text-xs text-amber-200"
                  >
                    {isAr ? "إنذار" : "Warn"}
                  </button>
                  {profile.accountStatus !== "suspended" ? (
                    <button
                      type="button"
                      disabled={adminBusy}
                      onClick={() => handleAdminAction("suspend_user")}
                      className="px-3 py-1.5 rounded-lg border border-rose-500/45 bg-rose-950/40 text-xs text-rose-200 flex items-center gap-1"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>{isAr ? "إيقاف مؤقت" : "Suspend"}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={adminBusy}
                      onClick={() => handleAdminAction("restore")}
                      className="px-3 py-1.5 rounded-lg border border-emerald-500/45 bg-emerald-950/40 text-xs text-emerald-200"
                    >
                      {isAr ? "إعادة تفعيل الحساب" : "Restore Account"}
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Published Studies (Respecting showActivity) */}
            <div className="epigraphi-glass p-5 space-y-3">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#FFD36B]" />
                <h3 className="text-sm font-bold text-[#F3DDAA]">
                  {isAr ? "المنشورات والأبحاث العلمية" : "Published Studies & Discussions"}
                </h3>
              </div>
              {!profile.showActivity && !isOwner && !isAdmin ? (
                <p className="text-xs text-[#B5A58E] flex items-center gap-1.5">
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>{isAr ? "أخفى الباحث سجل النشاط العام." : "Researcher has set published activity to private."}</span>
                </p>
              ) : posts.length === 0 ? (
                <p className="text-xs text-[#B5A58E]">{isAr ? "لا توجد منشورات بعد." : "No published posts yet."}</p>
              ) : (
                <div className="space-y-2">
                  {posts.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => navigate("/community")}
                      className="cursor-pointer rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/80 p-3 hover:border-[#FFD36B]/50 transition-colors"
                    >
                      <p className="text-xs font-bold text-[#F3DDAA]">{p.title}</p>
                      <p className="text-[11px] text-[#B5A58E] line-clamp-2 mt-0.5">{p.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Public Accepted Field Passports (Respecting showPublicPassports) */}
            <div className="epigraphi-glass p-5 space-y-3">
              <div className="flex items-center gap-2">
                <IdCard className="w-4 h-4 text-[#FFD36B]" />
                <h3 className="text-sm font-bold text-[#F3DDAA]">
                  {isAr ? "الجوازات الميدانية المعتمدة العامة" : "Public Accepted Field Passports"}
                </h3>
              </div>
              {!profile.showPublicPassports && !isOwner && !isAdmin ? (
                <p className="text-xs text-[#B5A58E] flex items-center gap-1.5">
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>{isAr ? "أخفى الباحث عرض الجوازات الميدانية." : "Researcher has hidden field passports."}</span>
                </p>
              ) : publicPassports.length === 0 ? (
                <p className="text-xs text-[#B5A58E]">
                  {isAr ? "لا توجد جوازات ميدانية عامة مرتبطة بهذا الملف." : "No public accepted field passports."}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {publicPassports.map((rec) => (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => navigate(`/passport/field_record/${rec.id}`)}
                      className="rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/80 p-3 text-start hover:border-[#FFD36B]/55"
                    >
                      <p className="text-xs font-bold text-[#F3DDAA] truncate">{rec.title}</p>
                      <p className="text-[11px] font-mono text-[#B5A58E]">
                        {rec.digitalPassportId || rec.id.slice(0, 8)} · {rec.siteName || "Algeria"}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
};

export default CommunityProfilePage;
