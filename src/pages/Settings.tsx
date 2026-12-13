import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  LogOut,
  Globe,
  Shield,
  Info,
  Loader2,
  Save,
  Settings2,
  ChevronRight,
  ChevronLeft,
  Scale,
  ShieldCheck,
  Crown,
  BookOpen,
  Users,
  Bot,
  User,
} from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import {
  checkIsAdmin,
  getUserProfile,
  listResearchFolders,
  listUserScans,
  saveUserProfile,
} from "@/lib/firestoreStore";
import { getBillingOverview } from "@/lib/phase10BillingClient";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import type { Language } from "@/i18n/translations";
import { motion } from "framer-motion";
import { SectionFadeIn } from "@/components/layout/PageTransition";

const Settings = () => {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { t, lang, setLang, dir } = useLanguage();
  const [fullName, setFullName] = useState("");
  const [institution, setInstitution] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [autoEnhance, setAutoEnhance] = useState(true);
  const [scanCount, setScanCount] = useState(0);
  const [folderCount, setFolderCount] = useState(0);
  const [remainingQuota, setRemainingQuota] = useState<number>(0);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (!user?.uid) return;
    let cancelled = false;
    const fetchProfile = async () => {
      try {
        const [profile, scans, folders, overview, adminFlag] = await Promise.all([
          getUserProfile(user.uid),
          listUserScans(user.uid),
          listResearchFolders(user.uid),
          getBillingOverview().catch(() => null),
          checkIsAdmin({ uid: user.uid, email: user.email }),
        ]);
        if (!cancelled) {
          setFullName(profile?.fullName ?? user.displayName ?? "");
          setInstitution(profile?.institution ?? "");
          setScanCount(scans.length);
          setFolderCount(folders.length);
          setRemainingQuota(
            overview
              ? (overview.activeSubscription?.currentPeriod?.quotaRemaining ?? 0) +
                  overview.freeTrial.remainingFreeTranslations
              : 0,
          );
          setIsAdmin(adminFlag);
        }
      } catch (err) {
        console.error("Failed to load settings profile:", err);
        if (!cancelled) {
          setFullName(user.displayName ?? "");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchProfile();
    setAutoEnhance(localStorage.getItem("autoEnhance") !== "false");
    return () => {
      cancelled = true;
    };
  }, [user]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid) return;
    setSaving(true);
    try {
      await saveUserProfile(user.uid, {
        fullName: fullName || null,
        institution: institution || null,
        email: user.email,
        avatarUrl: user.photoURL,
      });
      toast.success(t("settings", "profileSaved"));
    } catch {
      toast.error(t("settings", "profileSaveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };

  const toggleAutoEnhance = (checked: boolean) => {
    setAutoEnhance(checked);
    localStorage.setItem("autoEnhance", String(checked));
  };

  const langOptions: { code: Language; label: string }[] = [
    { code: "ar", label: t("settings", "arabic") },
    { code: "en", label: t("settings", "english") },
    { code: "fr", label: t("settings", "french") },
  ];

  const ArrowIcon = dir === "rtl" ? ChevronLeft : ChevronRight;

  return (
    <AppShell title={t("settings", "title")} subtitle={t("settings", "manageAccount")}>
      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-8 h-8 text-[#FFD36B] animate-spin" />
        </div>
      ) : (
        <div className="max-w-4xl 3xl:max-w-5xl mx-auto space-y-6" dir={dir}>
          {/* Researcher Profile Banner */}
          <SectionFadeIn delay={0.02}>
          <div className="epigraphi-glass-gold archaeological-pattern p-6 flex flex-col sm:flex-row items-center gap-5">
            <div className="w-20 h-20 rounded-full p-0.5 bg-gradient-to-br from-[#F3DDAA] via-[#FFD36B] to-[#D5A644] shadow-[0_0_24px_rgba(213,166,68,0.28)] shrink-0">
              <div className="w-full h-full rounded-full bg-[#1B120D] flex items-center justify-center overflow-hidden">
                {user?.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={fullName || "Profile"}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <User className="w-9 h-9 text-[#F3DDAA]" />
                )}
              </div>
            </div>

            <div className="flex-1 text-center sm:text-start min-w-0">
              <h2 className="font-display text-2xl font-bold text-[#F3DDAA] truncate">
                {fullName || t("settings", "user")}
              </h2>
              {user?.email && <p className="text-xs text-[#B5A58E] font-mono mt-0.5 truncate">{user.email}</p>}
              <p className="text-xs text-[#D5A644] mt-1 font-medium">
                {institution || (lang === "ar" ? "باحث في النقوش الأثرية" : "Epigraphy Researcher")}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 w-full sm:w-auto">
              <div className="stat-card text-center px-3 py-2.5">
                <p className="text-xl font-mono font-bold text-[#FFD36B] tabular-nums">{scanCount}</p>
                <p className="text-[10px] text-[#B5A58E]">{t("dashboard", "scannedInscriptions")}</p>
              </div>
              <div className="stat-card text-center px-3 py-2.5">
                <p className="text-xl font-mono font-bold text-[#F3DDAA] tabular-nums">{folderCount}</p>
                <p className="text-[10px] text-[#B5A58E]">{lang === "ar" ? "المجلدات" : "Folders"}</p>
              </div>
              <div className="stat-card text-center px-3 py-2.5">
                <p className="text-xl font-mono font-bold text-[#FFD36B] tabular-nums">{remainingQuota}</p>
                <p className="text-[10px] text-[#B5A58E]">{t("dashboard", "walletCredits")}</p>
              </div>
            </div>
          </div>
          </SectionFadeIn>

          <SectionFadeIn delay={0.06}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Edit Researcher Profile */}
            <form onSubmit={saveProfile} className="lg:col-span-6 epigraphi-glass p-5 space-y-4">
              <h3 className="text-sm font-bold text-[#F3DDAA]">{t("settings", "manageAccount")}</h3>
              <div>
                <label className="text-xs text-[#B5A58E] block mb-1.5">{t("settings", "fullName")}</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={t("settings", "enterName")}
                  className="w-full h-11 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/80 px-3.5 text-sm text-[#FFF8E9] outline-none focus:border-[#FFD36B]/70 transition-colors"
                />
              </div>
              <div>
                <label className="text-xs text-[#B5A58E] block mb-1.5">{t("settings", "institution")}</label>
                <input
                  type="text"
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  placeholder={t("settings", "institutionPlaceholder")}
                  className="w-full h-11 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/80 px-3.5 text-sm text-[#FFF8E9] outline-none focus:border-[#FFD36B]/70 transition-colors"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="gold-cta w-full h-11 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>{t("settings", "saveChanges")}</span>
              </button>
            </form>

            {/* Preferences & Language */}
            <div className="lg:col-span-6 space-y-4">
              <div className="epigraphi-glass p-5 space-y-4">
                <h3 className="text-sm font-bold text-[#F3DDAA]">{t("settings", "preferences")}</h3>

                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-[#D5A644]/15 border border-[#D5A644]/30 flex items-center justify-center">
                      <Settings2 className="w-4 h-4 text-[#FFD36B]" />
                    </div>
                    <span className="text-sm text-[#FFF8E9]">{t("settings", "autoEnhance")}</span>
                  </div>
                  <Switch checked={autoEnhance} onCheckedChange={toggleAutoEnhance} />
                </div>

                <div className="space-y-2.5 pt-2 border-t border-[#D5A644]/15">
                  <div className="flex items-center gap-2.5">
                    <Globe className="w-4 h-4 text-[#FFD36B]" />
                    <span className="text-sm text-[#FFF8E9]">{t("settings", "language")}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/75 p-1">
                    {langOptions.map((l) => {
                      const active = lang === l.code;
                      return (
                        <button
                          key={l.code}
                          type="button"
                          onClick={() => setLang(l.code)}
                          className={`relative py-2 rounded-lg text-xs font-semibold transition-colors ${
                            active ? "text-[#0B0908]" : "text-[#B5A58E] hover:text-[#FFF8E9]"
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="settings-lang-pill"
                              transition={{ type: "spring", stiffness: 420, damping: 32 }}
                              className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#F3DDAA] via-[#FFD36B] to-[#D5A644] shadow-[0_4px_12px_rgba(213,166,68,0.28)]"
                            />
                          )}
                          <span className="relative z-10">{l.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Quick Navigation & Security */}
              <div className="epigraphi-glass p-4 space-y-2">
                <button
                  type="button"
                  onClick={() => navigate("/library")}
                  className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-[#302014]/50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <BookOpen className="w-4 h-4 text-[#FFD36B]" />
                    <div className="text-start">
                      <p className="text-sm font-medium text-[#FFF8E9]">{t("nav", "library")}</p>
                      <p className="text-[11px] text-[#B5A58E]">{scanCount} records synced</p>
                    </div>
                  </div>
                  <ArrowIcon className="w-4 h-4 text-[#B5A58E]" />
                </button>

                <button
                  type="button"
                  onClick={() => navigate("/my-subscription")}
                  className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-[#302014]/50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <Crown className="w-4 h-4 text-[#FFD36B]" />
                    <div className="text-start">
                      <p className="text-sm font-medium text-[#FFF8E9]">{t("nav", "mySubscription")}</p>
                      <p className="text-[11px] text-[#B5A58E]">
                        {lang === "ar"
                          ? "التجربة المجانية، الاشتراك، وتجديد الباقة"
                          : lang === "fr"
                          ? "Essai gratuit, abonnement et renouvellement"
                          : "Free trial, subscription status & renewal"}
                      </p>
                    </div>
                  </div>
                  <ArrowIcon className="w-4 h-4 text-[#B5A58E]" />
                </button>

                <button
                  type="button"
                  onClick={() => navigate("/subscriptions")}
                  className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-[#302014]/50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <Crown className="w-4 h-4 text-[#D5A644]" />
                    <div className="text-start">
                      <p className="text-sm font-medium text-[#FFF8E9]">{t("nav", "subscriptions")}</p>
                      <p className="text-[11px] text-[#B5A58E]">
                        {lang === "ar"
                          ? "مقارنة باقات الباحثين والترقية"
                          : lang === "fr"
                          ? "Comparer et choisir un abonnement"
                          : "Compare plans & subscribe"}
                      </p>
                    </div>
                  </div>
                  <ArrowIcon className="w-4 h-4 text-[#B5A58E]" />
                </button>

                {user?.uid && (
                  <button
                    type="button"
                    onClick={() => navigate(`/community/profile/${user.uid}`)}
                    className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-[#302014]/50 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <Users className="w-4 h-4 text-[#FFD36B]" />
                      <div className="text-start">
                        <p className="text-sm font-medium text-[#FFF8E9]">
                          {lang === "ar" ? "ملفي العلمي والخصوصية" : lang === "fr" ? "Profil Scientifique & Confidentialité" : "My Scientific Profile & Privacy"}
                        </p>
                        <p className="text-[11px] text-[#B5A58E]">
                          {lang === "ar" ? "إدارة الظهور العام في المجتمع العلمي" : "Manage community visibility controls"}
                        </p>
                      </div>
                    </div>
                    <ArrowIcon className="w-4 h-4 text-[#B5A58E]" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => navigate("/legal")}
                  className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-[#302014]/50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <Scale className="w-4 h-4 text-[#FFD36B]" />
                    <div className="text-start">
                      <p className="text-sm font-medium text-[#FFF8E9]">{t("nav", "legal")}</p>
                      <p className="text-[11px] text-[#B5A58E]">
                        {lang === "ar" ? "سياسة الخصوصية، شروط الاستخدام، وإخلاء مسؤولية الذكاء الاصطناعي" : "Privacy, Terms & AI disclaimers"}
                      </p>
                    </div>
                  </div>
                  <ArrowIcon className="w-4 h-4 text-[#B5A58E]" />
                </button>

                {isAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() => navigate("/assistant?tab=admin")}
                      className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-[#302014]/50 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <Bot className="w-4 h-4 text-[#FFD36B]" />
                        <div className="text-start">
                          <p className="text-sm font-medium text-[#FFF8E9]">
                            {lang === "ar" ? "إعدادات Epigraphi AI (المسؤول)" : "Epigraphi AI Admin Settings"}
                          </p>
                          <p className="text-[11px] text-[#B5A58E]">
                            {lang === "ar" ? "النماذج، RAG، وحدود الاستخدام" : "Models, RAG & usage limits"}
                          </p>
                        </div>
                      </div>
                      <ArrowIcon className="w-4 h-4 text-[#B5A58E]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => navigate("/admin/launch")}
                      className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-[#302014]/50 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <ShieldCheck className="w-4 h-4 text-[#FFD36B]" />
                        <div className="text-start">
                          <p className="text-sm font-medium text-[#FFF8E9]">{t("nav", "launchAudit")}</p>
                          <p className="text-[11px] text-[#B5A58E]">
                            {lang === "ar" ? "تدقيق الأمان، النسخ الاحتياطي، وجاهزية الإطلاق" : "Security audit, backup & release gate"}
                          </p>
                        </div>
                      </div>
                      <ArrowIcon className="w-4 h-4 text-[#B5A58E]" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
          </SectionFadeIn>

          {/* Security & Sign Out */}
          <SectionFadeIn delay={0.1}>
          <div className="epigraphi-glass p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center gap-2 text-[#FFF8E9]">
                <Shield className="w-4 h-4 text-[#FFD36B]" />
                <span>{t("settings", "privacy")}:</span>
                <span className="text-[#F3DDAA] font-mono">{t("settings", "dataProtected")}</span>
              </div>
              <div className="flex items-center gap-2 text-[#B5A58E]">
                <Info className="w-4 h-4 text-[#D5A644]" />
                <span>
                  {t("settings", "version")}: <span className="font-mono text-[#FFF8E9]">2.0.0-darkgold</span>
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              className="px-5 h-11 rounded-xl border border-rose-500/40 bg-rose-950/40 hover:bg-rose-900/55 hover:border-rose-400/60 text-rose-200 text-sm font-semibold flex items-center justify-center gap-2 shrink-0 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>{t("settings", "signOut")}</span>
            </button>
          </div>
          </SectionFadeIn>
        </div>
      )}
    </AppShell>
  );
};

export default Settings;
