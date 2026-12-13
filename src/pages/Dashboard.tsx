import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Clock,
  ArrowUpRight,
  Crown,
  FolderKanban,
  Loader2,
  Sparkles,
  BookOpen,
  MapPin,
  FlaskConical,
  SlidersHorizontal,
  Bot,
} from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import { listUserScans, type ScanRecord } from "@/lib/firestoreStore";
import { getBillingOverview, type EntitlementOverviewDTO } from "@/lib/phase10BillingClient";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { sites } from "@/data/sites";
import { SectionFadeIn } from "@/components/layout/PageTransition";
import ProgressiveImage from "@/components/ui/ProgressiveImage";

const Dashboard = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, lang } = useLanguage();
  const [scans, setScans] = useState<ScanRecord[]>([]);
  const [billingOverview, setBillingOverview] = useState<EntitlementOverviewDTO | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;

    Promise.all([
      listUserScans(user.id, 12),
      getBillingOverview().catch(() => null),
    ])
      .then(([scanData, ovData]) => {
        if (!cancelled) {
          setScans(scanData);
          if (ovData) setBillingOverview(ovData);
        }
      })
      .catch((err) => console.error("Dashboard load error:", err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user]);

  const formatDate = (dateStr: string) => {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.max(0, Math.floor(diff / 60000));
    if (mins < 60) return t("dashboard", "minutesAgo").replace("{n}", String(mins));
    const hours = Math.floor(mins / 60);
    if (hours < 24) return t("dashboard", "hoursAgo").replace("{n}", String(hours));
    const days = Math.floor(hours / 24);
    return t("dashboard", "daysAgo").replace("{n}", String(days));
  };

  const scansWithConfidence = scans.filter((s) => typeof s.confidence === "number");
  const avgConfidence =
    scansWithConfidence.length > 0
      ? Math.round(scansWithConfidence.reduce((acc, s) => acc + (s.confidence ?? 0), 0) / scansWithConfidence.length)
      : 0;

  const stats = [
    {
      label: t("dashboard", "scannedInscriptions"),
      value: loading ? "—" : String(scans.length),
      sub: lang === "ar" ? "سجل محفوظ في حسابك" : "Synced records",
      icon: BookOpen,
    },
    {
      label: t("dashboard", "sites"),
      value: String(sites.length),
      sub: lang === "ar" ? "أطلس مواقع الجزائر" : "Verified Algerian atlas",
      icon: MapPin,
    },
    {
      label: t("dashboard", "avgAccuracy"),
      value: loading ? "—" : scansWithConfidence.length > 0 ? `${avgConfidence}%` : "—",
      sub: lang === "ar" ? "من تحليلاتك الحقيقية" : "From analyzed scans",
      icon: Sparkles,
    },
    {
      label: t("dashboard", "walletCredits"),
      value: billingOverview
        ? String(
            (billingOverview.activeSubscription?.currentPeriod?.quotaRemaining ?? 0) +
              billingOverview.freeTrial.remainingFreeTranslations,
          )
        : "—",
      sub: billingOverview?.activeSubscription
        ? lang === "ar"
          ? `اشتراك: ${billingOverview.activeSubscription.planNameAr}`
          : lang === "fr"
          ? billingOverview.activeSubscription.planNameFr
          : billingOverview.activeSubscription.planNameEn
        : billingOverview?.freeTrial.remainingFreeTranslations
        ? lang === "ar"
          ? "1 ترجمة مجانية متاحة"
          : lang === "fr"
          ? "1 traduction gratuite disponible"
          : "1 Free Trial available"
        : lang === "ar"
        ? "اختر إحدى باقات الاشتراك"
        : lang === "fr"
        ? "Choisissez un abonnement"
        : "Choose a subscription plan",
      icon: Crown,
    },
  ];

  const services = [
    {
      title: t("nav", "lab"),
      desc: lang === "ar" ? "التقاط أو رفع النقوش وتشغيل قراءة الذكاء الاصطناعي" : "Capture or upload inscriptions for AI OCR & decoding",
      icon: FlaskConical,
      path: "/scanner",
    },
    {
      title: t("nav", "enhance"),
      desc: lang === "ar" ? "أدوات CLAHE والضبط الدقيق ومقارنة قبل وبعد" : "CLAHE, denoise, sharpen & before/after inspection",
      icon: SlidersHorizontal,
      path: "/enhance",
    },
    {
      title: t("nav", "research"),
      desc: lang === "ar" ? "مجلدات البحث، محرر ليدن، والمقارنة وتصدير PDF" : "Folders, Leiden editor, comparison & PDF export",
      icon: FolderKanban,
      path: "/research",
    },
    {
      title: t("nav", "map"),
      desc: lang === "ar" ? "استكشاف المواقع الأثرية الجزائرية والمسافات" : "Interactive Algerian atlas & site coordinates",
      icon: MapPin,
      path: "/map",
    },
  ];

  return (
    <AppShell
      title={t("nav", "home")}
      subtitle={lang === "ar" ? "منصة الذكاء الأثري وقراءة النقوش" : "Epigraphic AI Research Platform"}
    >
      <div className="space-y-6">
        <SectionFadeIn delay={0.02}>
          <section className="epigraphi-glass-gold archaeological-pattern relative overflow-hidden rounded-3xl">
            <div
              className="pointer-events-none absolute -top-24 -start-16 w-80 h-80 rounded-full bg-[#D5A644]/[0.09] blur-[90px]"
              aria-hidden="true"
            />
            <div className="grid lg:grid-cols-12 items-stretch">
              <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 space-y-5 relative z-10 flex flex-col justify-center">
                <p className="text-[11px] font-mono font-semibold uppercase tracking-[0.2em] text-[#FFD36B]">
                  EPIGRAPHI DZ · ARCHAEOLOGICAL INTELLIGENCE
                </p>

                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-[#FFF8E9] leading-tight text-balance">
                  {t("dashboard", "heroTitle")}
                </h2>

                <p className="text-sm sm:text-base text-[#B5A58E] leading-relaxed max-w-2xl">
                  {t("dashboard", "heroDesc")}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => navigate("/scanner")}
                    className="gold-cta h-12 px-6 rounded-xl text-sm font-bold flex items-center gap-2.5"
                  >
                    <FlaskConical className="w-4 h-4" />
                    <span>{t("dashboard", "startAnalysisBtn")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate("/library")}
                    className="epigraphi-btn-secondary h-12 px-5 text-sm flex items-center gap-2"
                  >
                    <BookOpen className="w-4 h-4 text-[#FFD36B]" />
                    <span>{t("dashboard", "exploreLibraryBtn")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate("/assistant")}
                    className="epigraphi-btn-secondary h-12 px-4 text-sm flex items-center gap-2"
                  >
                    <Bot className="w-4 h-4 text-[#FFD36B]" />
                    <span>{t("nav", "assistant")}</span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5 relative h-56 sm:h-72 lg:h-auto min-h-[280px] overflow-hidden">
                <ProgressiveImage
                  src="/images/djemila-vista.webp"
                  alt="Ancient Algerian archaeological colonnade vista"
                  loading="eager"
                  wrapperClassName="absolute inset-0 w-full h-full"
                  className="object-cover object-center"
                />
                <div className="absolute inset-0 bg-gradient-to-t lg:bg-gradient-to-l from-transparent via-[#1B120D]/50 to-[#1B120D]" />
                <div className="absolute bottom-4 end-4 start-4 sm:start-auto sm:w-64 rounded-2xl border border-[#D5A644]/45 bg-[#0B0908]/88 backdrop-blur-xl p-3 flex items-center gap-3 shadow-[0_14px_34px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(243,221,170,0.16)]">
                  <ProgressiveImage
                    src="/images/inscription.jpg"
                    alt="Stone epigraphy sample"
                    wrapperClassName="w-12 h-12 rounded-xl border border-[#D5A644]/35 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#F3DDAA] truncate">
                      {lang === "ar" ? "تيمقاد · جميلة · لامبيسيس" : "Timgad · Djemila · Lambaesis"}
                    </p>
                    <p className="text-[11px] text-[#B5A58E] truncate">
                      {lang === "ar" ? "توثيق وفق اصطلاحات ليدن" : "Leiden epigraphic standard"}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </SectionFadeIn>

        <SectionFadeIn delay={0.05}>
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {stats.map((stat, idx) => (
              <div key={idx} className="stat-card flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#B5A58E] truncate">{stat.label}</span>
                  <div className="w-8 h-8 rounded-lg bg-[#D5A644]/15 border border-[#D5A644]/25 flex items-center justify-center shrink-0">
                    <stat.icon className="w-4 h-4 text-[#FFD36B]" />
                  </div>
                </div>
                <p className="text-2xl sm:text-3xl font-bold text-[#F3DDAA] font-mono tabular-nums">{stat.value}</p>
                <p className="text-[11px] text-[#B5A58E]/85 truncate">{stat.sub}</p>
              </div>
            ))}
          </section>
        </SectionFadeIn>

        <SectionFadeIn delay={0.08}>
          <section className="space-y-3">
            <h3 className="text-base sm:text-lg font-bold text-[#FFF8E9]">{t("dashboard", "featuredServices")}</h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {services.map((srv) => (
                <button
                  key={srv.path}
                  type="button"
                  onClick={() => navigate(srv.path)}
                  className="epigraphi-glass w-full h-full p-4 text-start group flex flex-col justify-between gap-3.5"
                >
                  <div className="flex items-center justify-between w-full">
                    <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#302014] to-[#1B120D] border border-[#D5A644]/35 text-[#FFD36B] flex items-center justify-center">
                      <srv.icon className="w-5 h-5" />
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-[#B5A58E] group-hover:text-[#FFD36B] transition-colors" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#FFF8E9] mb-1 group-hover:text-[#FFD36B] transition-colors">{srv.title}</p>
                    <p className="text-xs text-[#B5A58E] leading-relaxed line-clamp-2">{srv.desc}</p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </SectionFadeIn>

        <SectionFadeIn delay={0.12}>
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base sm:text-lg font-bold text-[#FFF8E9]">{t("dashboard", "recentDiscoveries")}</h3>
              {scans.length > 0 && (
                <button
                  type="button"
                  onClick={() => navigate("/library")}
                  className="text-xs font-semibold text-[#D5A644] hover:text-[#FFD36B] transition-colors"
                >
                  {t("common", "viewAll")}
                </button>
              )}
            </div>

            {loading ? (
              <div className="epigraphi-glass p-10 flex justify-center">
                <Loader2 className="w-7 h-7 animate-spin text-[#FFD36B]" />
              </div>
            ) : scans.length === 0 ? (
              <div className="epigraphi-glass p-8 text-center space-y-3">
                <FlaskConical className="w-9 h-9 text-[#D5A644]/60 mx-auto" />
                <p className="text-sm font-bold text-[#FFF8E9]">{t("dashboard", "noInscriptionsYet")}</p>
                <p className="text-xs text-[#B5A58E] max-w-md mx-auto">{t("dashboard", "startScanOrUpload")}</p>
                <button
                  type="button"
                  onClick={() => navigate("/scanner")}
                  className="gold-cta px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2"
                >
                  <FlaskConical className="w-4 h-4" />
                  <span>{t("dashboard", "startAnalysisBtn")}</span>
                </button>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {scans.slice(0, 6).map((scan) => (
                  <button
                    key={scan.id}
                    type="button"
                    onClick={() => navigate("/results", { state: { scanRecord: scan, analysis: scan.analysis, imageUrl: scan.image_url } })}
                    className="epigraphi-glass w-full p-3 flex items-center gap-3.5 text-start group"
                  >
                    <div className="w-16 h-16 rounded-xl bg-[#1B120D] border border-[#D5A644]/25 overflow-hidden shrink-0 flex items-center justify-center">
                      {scan.image_url ? (
                        <ProgressiveImage
                          src={scan.image_url}
                          alt=""
                          wrapperClassName="w-full h-full"
                          className="transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <BookOpen className="w-6 h-6 text-[#B5A58E]" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold font-mono text-[#F3DDAA] truncate">
                          {scan.analysis?.fragmentId ?? scan.title ?? "EP-DZ-SCAN"}
                        </p>
                        {typeof scan.confidence === "number" && (
                          <span className="text-[11px] font-mono font-bold text-[#FFD36B] tabular-nums shrink-0">
                            {scan.confidence}%
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#FFF8E9] truncate">
                        {scan.script_type ?? scan.analysis?.writingSystem ?? t("common", "inscription")}
                        {scan.site ? ` · ${scan.site}` : ""}
                      </p>
                      <p className="text-[11px] text-[#B5A58E] flex items-center gap-1">
                        <Clock className="w-3 h-3 text-[#D5A644]" />
                        <span>{formatDate(scan.created_at)}</span>
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </SectionFadeIn>
      </div>
    </AppShell>
  );
};

export default Dashboard;
