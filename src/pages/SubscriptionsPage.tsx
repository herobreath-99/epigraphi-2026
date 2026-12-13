import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Crown,
  CalendarClock,
  ArrowUpRight,
  Loader2,
  ShieldCheck,
  RefreshCw,
  Lock,
} from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import { SectionFadeIn } from "@/components/layout/PageTransition";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import {
  getBillingOverview,
  getBillingPlans,
  getBillingSettings,
  type BillingCycle,
  type EntitlementOverviewDTO,
  type SubscriptionPlanDTO,
  type SubscriptionSettingsDTO,
} from "@/lib/phase10BillingClient";
import { toast } from "sonner";

const SubscriptionsPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { lang, dir } = useLanguage();

  const [plans, setPlans] = useState<SubscriptionPlanDTO[]>([]);
  const [overview, setOverview] = useState<EntitlementOverviewDTO | null>(null);
  const [publicSettings, setPublicSettings] = useState<SubscriptionSettingsDTO | null>(null);
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const [plansRes, settingsRes, ovRes] = await Promise.all([
        getBillingPlans(),
        getBillingSettings().catch(() => null),
        user?.uid ? getBillingOverview().catch(() => null) : Promise.resolve(null),
      ]);
      setPlans(plansRes.plans);
      if (settingsRes?.settings) setPublicSettings(settingsRes.settings);
      setOverview(ovRes);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load subscription catalog");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  const effectiveSettings = overview?.settings ?? publicSettings;
  const trialEnabled = effectiveSettings ? effectiveSettings.trialEnabled : true;
  const systemEnabled = effectiveSettings ? effectiveSettings.subscriptionSystemEnabled : true;

  const planName = (p: SubscriptionPlanDTO) => (lang === "ar" ? p.nameAr : lang === "fr" ? p.nameFr : p.nameEn);
  const planDesc = (p: SubscriptionPlanDTO) => (lang === "ar" ? p.descriptionAr : lang === "fr" ? p.descriptionFr : p.descriptionEn);
  const planFeatures = (p: SubscriptionPlanDTO) => (lang === "ar" ? p.featuresAr : lang === "fr" ? p.featuresFr : p.featuresEn);
  const planBadge = (p: SubscriptionPlanDTO) => {
    const custom = lang === "ar" ? p.badgeAr : lang === "fr" ? p.badgeFr : p.badgeEn;
    if (custom?.trim()) return custom.trim();
    return lang === "ar" ? "الأكثر اختياراً" : lang === "fr" ? "Recommandé" : "Recommended";
  };

  const goCheckout = (plan: SubscriptionPlanDTO) => {
    navigate(`/checkout?type=subscription&planId=${encodeURIComponent(plan.id)}&cycle=${cycle}`);
  };

  const trialStatusLabel = (status: string) => {
    if (!trialEnabled) {
      return lang === "ar"
        ? "الترجمة التجريبية متوقفة حالياً من الإدارة"
        : lang === "fr"
        ? "Essai gratuit désactivé par l'administration"
        : "Free trial currently paused by administrator";
    }
    if (status === "FREE_TRIAL_AVAILABLE") {
      return lang === "ar"
        ? "متاحة الآن (1 ترجمة علمية مجانية)"
        : lang === "fr"
        ? "Disponible (1 traduction scientifique gratuite)"
        : "Available (1 Free Scientific Translation)";
    }
    if (status === "FREE_TRIAL_FAILED") {
      return lang === "ar"
        ? "متاحة لإعادة المحاولة (تعثر تقني سابق)"
        : lang === "fr"
        ? "Réessayable (échec technique précédent)"
        : "Retryable (Previous AI Error)";
    }
    if (status === "FREE_TRIAL_PROCESSING") {
      return lang === "ar" ? "قيد المعالجة..." : lang === "fr" ? "En cours de traitement..." : "Processing...";
    }
    return lang === "ar"
      ? "لقد استخدمت ترجمتك المجانية. اختر إحدى باقات Epigraphi DZ لمواصلة الاستفادة من الترجمة العلمية."
      : lang === "fr"
      ? "Vous avez utilisé votre traduction gratuite. Choisissez l'une des offres Epigraphi DZ pour continuer la traduction scientifique."
      : "You have used your free translation. Choose one of the Epigraphi DZ plans to continue scientific translation.";
  };

  return (
    <AppShell
      title={
        lang === "ar"
          ? "اختر خطة الباحث المناسبة لك"
          : lang === "fr"
          ? "Choisissez l'offre chercheur qui vous convient"
          : "Choose the Researcher Plan That Fits You"
      }
      subtitle={
        lang === "ar"
          ? "اشتراكات شهرية وسنوية شفافة بالدينار الجزائري عبر Chargily Pay V2 — بدون سحب تلقائي أو ترحيل للحصة"
          : lang === "fr"
          ? "Abonnements mensuels et annuels transparents en DZD via Chargily Pay V2 — sans prélèvement automatique ni report"
          : "Transparent monthly & annual plans in DZD via Chargily Pay V2 — manual renewal, zero auto-debit, zero quota rollover"
      }
      headerActions={
        <button
          type="button"
          onClick={() => navigate("/my-subscription")}
          className="epigraphi-btn-secondary h-9 px-3 text-xs flex items-center gap-1.5"
        >
          <CalendarClock className="w-3.5 h-3.5 text-[#FFD36B]" />
          <span>{lang === "ar" ? "اشتراكي" : lang === "fr" ? "Mon Abonnement" : "My Subscription"}</span>
        </button>
      }
    >
      <div className="space-y-6" dir={dir}>
        {/* System Disabled Warning */}
        {!systemEnabled && (
          <div className="rounded-2xl border border-rose-500/45 bg-rose-950/35 p-4 flex items-center gap-3 text-xs text-rose-100">
            <AlertTriangle className="w-5 h-5 text-rose-300 shrink-0" />
            <span>
              {lang === "ar"
                ? "تم إيقاف عمليات الاشتراك الجديدة مؤقتاً من لوحة الإدارة. تبقى الاشتراكات النشطة الحالية صالحة حتى نهايتها."
                : lang === "fr"
                ? "Les nouvelles souscriptions sont temporairement suspendues par l'administration."
                : "New subscription checkouts are temporarily paused by the administrator."}
            </span>
          </div>
        )}

        {/* Test Mode Only + Manual Renewal Transparency Strip */}
        <SectionFadeIn delay={0.02}>
          <div className="epigraphi-glass-gold archaeological-pattern p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#FFD36B] shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs">
                <p className="font-bold text-[#F3DDAA]">
                  {lang === "ar"
                    ? "تجديد يدوي 100% — لا يوجد سحب تلقائي أو حفظ لبيانات البطاقة"
                    : lang === "fr"
                    ? "Renouvellement 100% manuel — aucun prélèvement automatique ni stockage de carte"
                    : "100% Manual Renewal — Zero Auto-Debit & Zero Card Storage"}
                </p>
                <p className="text-[#B5A58E]">
                  {lang === "ar"
                    ? "تتجدد الحصة كل شهر في الباقة السنوية دون ترحيل الرصيد غير المستخدم. عند الشراء أثناء اشتراك نشط، تبدأ الباقة الجديدة تلقائياً بعد انتهاء الحالية."
                    : lang === "fr"
                    ? "En formule annuelle, le quota est réinitialisé chaque mois sans report. Tout renouvellement anticipé démarre automatiquement après l'échéance en cours."
                    : "Annual subscriptions create 12 separate monthly periods with monthly quota resets and no rollover. Early renewals queue cleanly after expiry."}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-950/40 text-[11px] font-mono text-amber-200">
                <Lock className="w-3.5 h-3.5 text-amber-300" />
                <span>CHARGILY TEST MODE ONLY</span>
              </span>
            </div>
          </div>
        </SectionFadeIn>

        {/* Account Entitlement Summary (2 clean V2 cards: Free Trial + Active Subscription Quota) */}
        {overview && (
          <SectionFadeIn delay={0.04}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Free Trial Status */}
              <div className="epigraphi-glass p-5 space-y-2">
                <div className="flex items-center justify-between text-xs text-[#B5A58E]">
                  <span>
                    {lang === "ar"
                      ? "الترجمة المجانية الواحدة للحساب"
                      : lang === "fr"
                      ? "Traduction gratuite unique du compte"
                      : "Single Account Free Trial"}
                  </span>
                  <Sparkles className="w-4 h-4 text-[#FFD36B]" />
                </div>
                <p
                  className={`text-sm font-bold leading-relaxed ${
                    overview.freeTrial.status === "FREE_TRIAL_USED" ? "text-amber-200" : "text-[#FFF8E9]"
                  }`}
                >
                  {trialStatusLabel(overview.freeTrial.status)}
                </p>
                <p className="text-[11px] text-[#B5A58E]">
                  {lang === "ar"
                    ? "تُستهلك مرة واحدة فقط على الخادم بعد نجاح أول ترجمة علمية وحفظها في سجلك."
                    : lang === "fr"
                    ? "Vérifiée côté serveur : consommée uniquement après le succès complet de votre première traduction."
                    : "Server-verified once per account — deducted strictly after successful AI completion & record save."}
                </p>
              </div>

              {/* Active Subscription & Monthly Quota */}
              <div className="epigraphi-glass p-5 space-y-2">
                <div className="flex items-center justify-between text-xs text-[#B5A58E]">
                  <span>
                    {lang === "ar"
                      ? "الاشتراك النشط وحصة الشهر"
                      : lang === "fr"
                      ? "Abonnement actif & quota mensuel"
                      : "Active Subscription & Monthly Quota"}
                  </span>
                  <Crown className="w-4 h-4 text-[#FFD36B]" />
                </div>
                {overview.activeSubscription ? (
                  <>
                    <p className="text-sm font-bold text-[#F3DDAA]">
                      {lang === "ar"
                        ? overview.activeSubscription.planNameAr
                        : lang === "fr"
                        ? overview.activeSubscription.planNameFr
                        : overview.activeSubscription.planNameEn}
                    </p>
                    <p className="text-xs font-mono text-[#FFD36B] tabular-nums">
                      {overview.activeSubscription.currentPeriod?.quotaRemaining ?? 0} /{" "}
                      {overview.activeSubscription.currentPeriod?.quotaTotal ?? overview.activeSubscription.monthlyQuota}{" "}
                      {lang === "ar"
                        ? "متبقي هذا الشهر"
                        : lang === "fr"
                        ? "restantes ce mois"
                        : "remaining this month"}
                    </p>
                    {overview.activeSubscription.nextQuotaResetAt && (
                      <p className="text-[11px] text-[#B5A58E]" dir="ltr">
                        {lang === "ar" ? "التصفير الشهري القادم:" : lang === "fr" ? "Prochaine réinitialisation:" : "Next monthly reset:"}{" "}
                        <span className="font-mono text-[#F3DDAA]">
                          {overview.activeSubscription.nextQuotaResetAt.slice(0, 10)}
                        </span>
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <p className="text-sm font-bold text-[#FFF8E9]">
                      {overview.expiryWarning.level === "expired"
                        ? lang === "ar"
                          ? "انتهى الاشتراك السابق"
                          : lang === "fr"
                          ? "Abonnement expiré"
                          : "Previous Subscription Expired"
                        : lang === "ar"
                        ? "لا يوجد اشتراك نشط حالياً"
                        : lang === "fr"
                        ? "Aucun abonnement actif"
                        : "No Active Subscription"}
                    </p>
                    <p className="text-[11px] text-[#B5A58E]">
                      {lang === "ar"
                        ? "اختر إحدى باقات الباحثين بالأسفل للتفعيل الآمن عبر Chargily."
                        : lang === "fr"
                        ? "Choisissez une offre ci-dessous pour activer votre accès via Chargily."
                        : "Select a researcher plan below to activate via Chargily TEST checkout."}
                    </p>
                  </>
                )}
              </div>
            </div>
          </SectionFadeIn>
        )}

        {/* Near Expiry or Expired Warning */}
        {overview && overview.expiryWarning.level !== "none" && (
          <div className="rounded-2xl border border-amber-500/45 bg-amber-950/30 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 text-amber-100">
              <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0" />
              <span>
                {overview.expiryWarning.level === "expired"
                  ? lang === "ar"
                    ? "انتهى اشتراكك السابق. لا يتم خصم أي مبلغ تلقائياً — يمكنك تجديد باقتك يدوياً الآن."
                    : lang === "fr"
                    ? "Votre abonnement précédent a expiré. Aucun débit automatique n'a eu lieu — renouvelez manuellement."
                    : "Your previous subscription has expired. Zero auto-debit occurred — renew manually anytime."
                  : lang === "ar"
                  ? `تنبيه قرب الانتهاء: تبقى ${overview.expiryWarning.daysRemaining ?? 0} يوم على انتهاء اشتراكك الحالي.`
                  : lang === "fr"
                  ? `Rappel d'échéance : ${overview.expiryWarning.daysRemaining ?? 0} jour(s) restant(s).`
                  : `Renewal reminder: ${overview.expiryWarning.daysRemaining ?? 0} day(s) left before expiration.`}
              </span>
            </div>
            {(overview.latestExpiredSubscription || overview.activeSubscription) && systemEnabled ? (
              <button
                type="button"
                onClick={() => {
                  const targetPlanId =
                    overview.activeSubscription?.planId || overview.latestExpiredSubscription?.planId || plans[0]?.id;
                  if (targetPlanId) navigate(`/checkout?type=subscription&planId=${encodeURIComponent(targetPlanId)}&cycle=${cycle}`);
                }}
                className="gold-cta h-9 px-4 rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>
                  {lang === "ar" ? "تجديد الاشتراك يدوياً" : lang === "fr" ? "Renouveler manuellement" : "Renew Manually"}
                </span>
              </button>
            ) : null}
          </div>
        )}

        {/* Billing Cycle Toggle */}
        <div className="flex items-center justify-center">
          <div className="inline-flex rounded-2xl border border-[#D5A644]/30 bg-[#1B120D]/90 p-1.5 gap-1">
            {(["monthly", "annual"] as const).map((c) => {
              const active = cycle === c;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCycle(c)}
                  className={`px-5 py-2 rounded-xl text-xs font-bold transition-all ${
                    active
                      ? "bg-gradient-to-r from-[#F3DDAA] via-[#FFD36B] to-[#D5A644] text-[#0B0908] shadow"
                      : "text-[#B5A58E] hover:text-[#FFF8E9]"
                  }`}
                >
                  {c === "monthly"
                    ? lang === "ar"
                      ? "اشتراك شهري (دورة شهر واحد)"
                      : lang === "fr"
                      ? "Mensuel (1 mois)"
                      : "Monthly (1 Month)"
                    : lang === "ar"
                    ? "اشتراك سنوي (12 شهراً — خصم 17%)"
                    : lang === "fr"
                    ? "Annuel (12 périodes mensuelles)"
                    : "Annual (12 Monthly Periods)"}
                </button>
              );
            })}
          </div>
        </div>

        {/* Plans Grid (DB-driven from Admin Catalog) */}
        {loading ? (
          <div className="py-16 flex justify-center">
            <Loader2 className="w-8 h-8 text-[#FFD36B] animate-spin" />
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {plans.map((plan, idx) => {
              const isFeatured = Boolean(plan.isFeatured);
              const priceDzd = cycle === "annual" ? plan.annualPriceDzd : plan.monthlyPriceDzd;
              const quota = cycle === "annual" ? plan.annualMonthlyQuota : plan.monthlyQuota;
              const isCurrent = overview?.activeSubscription?.planId === plan.id;

              return (
                <SectionFadeIn key={plan.id} delay={0.05 * (idx + 1)}>
                  <div
                    className={`relative h-full flex flex-col justify-between p-6 rounded-2xl border transition-all ${
                      isFeatured
                        ? "epigraphi-glass-gold border-[#FFD36B]/65 shadow-[0_24px_56px_rgba(213,166,68,0.18)]"
                        : "epigraphi-glass border-[#D5A644]/28"
                    }`}
                  >
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-mono uppercase tracking-wider text-[#D5A644]">
                              {plan.slug}
                            </span>
                            {isFeatured && (
                              <span className="px-2.5 py-0.5 rounded-md bg-[#FFD36B]/15 border border-[#FFD36B]/45 text-[11px] font-bold text-[#FFD36B]">
                                {planBadge(plan)}
                              </span>
                            )}
                          </div>
                          <h2 className="text-xl font-bold text-[#FFF8E9] mt-1">{planName(plan)}</h2>
                        </div>
                        {isCurrent && (
                          <span className="px-2.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/45 text-[11px] font-mono text-emerald-300 shrink-0">
                            {lang === "ar" ? "باقتك الحالية" : lang === "fr" ? "ACTIF" : "ACTIVE"}
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-[#B5A58E] leading-relaxed">{planDesc(plan)}</p>

                      <div className="rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/85 p-4 space-y-1.5 shadow-[inset_0_1px_0_rgba(243,221,170,0.08)]">
                        <div className="flex items-baseline gap-2">
                          <span className="text-3xl font-mono font-extrabold text-[#F3DDAA] tabular-nums">
                            {priceDzd.toLocaleString()}
                          </span>
                          <span className="text-xs font-mono text-[#D5A644]">
                            DZD /{" "}
                            {cycle === "annual"
                              ? lang === "ar"
                                ? "سنة"
                                : lang === "fr"
                                ? "an"
                                : "year"
                              : lang === "ar"
                              ? "شهر"
                              : lang === "fr"
                              ? "mois"
                              : "month"}
                          </span>
                        </div>
                        <p className="text-xs font-mono text-[#FFF8E9] tabular-nums">
                          {quota}{" "}
                          {lang === "ar"
                            ? "ترجمة علمية شهرياً (بدون ترحيل)"
                            : lang === "fr"
                            ? "traductions IA / mois (sans report)"
                            : "AI translations / month (no rollover)"}
                        </p>
                        {cycle === "annual" && (
                          <p className="text-[11px] text-[#B5A58E]">
                            {lang === "ar"
                              ? `مقسمة إلى 12 دورة شهرية مستقلة (${quota} ترجمة تتجدد كل شهر × 12)`
                              : lang === "fr"
                              ? `Divisé en 12 périodes mensuelles distinctes (${quota}/mois × 12)`
                              : `12 separate monthly periods (${quota}/mo reset monthly × 12)`}
                          </p>
                        )}
                      </div>

                      <ul className="space-y-2 text-xs text-[#FFF8E9]/90">
                        {planFeatures(plan).map((feat, fIdx) => (
                          <li key={fIdx} className="flex items-start gap-2">
                            <CheckCircle2 className="w-4 h-4 text-[#FFD36B] shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="pt-6">
                      <button
                        type="button"
                        disabled={!systemEnabled}
                        onClick={() => goCheckout(plan)}
                        className={`w-full h-11 rounded-xl text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50 ${
                          isFeatured ? "gold-cta" : "epigraphi-btn-secondary"
                        }`}
                      >
                        <span>
                          {isCurrent
                            ? lang === "ar"
                              ? "تجديد وجدولة دورة قادمة"
                              : lang === "fr"
                              ? "Renouveler (cycle suivant)"
                              : "Renew & Queue Next Cycle"
                            : overview?.activeSubscription
                            ? lang === "ar"
                              ? "اشترك (تبدأ بعد انتهاء الحالية)"
                              : lang === "fr"
                              ? "S'abonner (après échéance)"
                              : "Subscribe (Starts After Current)"
                            : lang === "ar"
                            ? "اشترك الآن"
                            : lang === "fr"
                            ? "S'abonner maintenant"
                            : "Subscribe Now"}
                        </span>
                        <ArrowUpRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </SectionFadeIn>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
};

export default SubscriptionsPage;
