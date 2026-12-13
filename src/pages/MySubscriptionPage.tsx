import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Crown,
  CalendarClock,
  RefreshCw,
  AlertTriangle,
  Receipt,
  Activity,
  Loader2,
  Sparkles,
  CheckCircle2,
  ShieldCheck,
  Microscope,
} from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import { SectionFadeIn } from "@/components/layout/PageTransition";
import { useLanguage } from "@/i18n/LanguageContext";
import {
  getBillingOverview,
  getTranslationUsage,
  getUserPaymentOrders,
  type EntitlementOverviewDTO,
  type PaymentOrderDTO,
  type TranslationUsageDTO,
} from "@/lib/phase10BillingClient";
import { toast } from "sonner";

const MySubscriptionPage = () => {
  const navigate = useNavigate();
  const { lang, dir } = useLanguage();

  const [overview, setOverview] = useState<EntitlementOverviewDTO | null>(null);
  const [orders, setOrders] = useState<PaymentOrderDTO[]>([]);
  const [usage, setUsage] = useState<TranslationUsageDTO[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [ov, ord, usg] = await Promise.all([
        getBillingOverview(),
        getUserPaymentOrders(),
        getTranslationUsage(),
      ]);
      setOverview(ov);
      setOrders(ord.orders.filter((o) => o.orderType === "subscription"));
      setUsage(usg.usage);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load subscription details");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const activeSub = overview?.activeSubscription ?? null;
  const activePeriod = activeSub?.currentPeriod ?? null;
  const usedPct =
    activePeriod && activePeriod.quotaTotal > 0
      ? Math.min(100, Math.round((activePeriod.quotaUsed / activePeriod.quotaTotal) * 100))
      : 0;

  const formatTrialStatusText = () => {
    if (overview?.settings && !overview.settings.trialEnabled) {
      return lang === "ar"
        ? "الترجمة التجريبية المجانية متوقفة حالياً من الإدارة."
        : lang === "fr"
        ? "L'essai gratuit est actuellement désactivé par l'administration."
        : "Free trial translations are currently paused by administrator.";
    }
    const status = overview?.freeTrial.status;
    if (status === "FREE_TRIAL_AVAILABLE") {
      return lang === "ar"
        ? "متاحة الآن (1 ترجمة علمية مجانية)"
        : lang === "fr"
        ? "Disponible (1 traduction scientifique gratuite)"
        : "Available (1 free scientific translation)";
    }
    if (status === "FREE_TRIAL_FAILED") {
      return lang === "ar"
        ? "متاحة لإعادة المحاولة (تعثر تقني سابق)"
        : lang === "fr"
        ? "Réessayable (échec précédent)"
        : "Retryable (previous technical error)";
    }
    if (status === "FREE_TRIAL_PROCESSING") {
      return lang === "ar" ? "قيد المعالجة حالياً..." : lang === "fr" ? "Traitement en cours..." : "Currently processing...";
    }
    return lang === "ar"
      ? "لقد استخدمت ترجمتك المجانية. اختر إحدى باقات Epigraphi DZ لمواصلة الاستفادة من الترجمة العلمية."
      : lang === "fr"
      ? "Vous avez utilisé votre traduction gratuite. Choisissez l'une des offres Epigraphi DZ pour continuer la traduction scientifique."
      : "You have used your free translation. Choose one of the Epigraphi DZ plans to continue scientific translation.";
  };

  const formatCycleLabel = (cycle: string) => {
    if (cycle === "annual") {
      return lang === "ar" ? "اشتراك سنوي (12 شهراً)" : lang === "fr" ? "Abonnement annuel (12 mois)" : "ANNUAL SUBSCRIPTION";
    }
    return lang === "ar" ? "اشتراك شهري" : lang === "fr" ? "Abonnement mensuel" : "MONTHLY SUBSCRIPTION";
  };

  const formatOrderStatus = (status: string) => {
    if (status === "PAID") return lang === "ar" ? "ناجح" : lang === "fr" ? "Réussi" : "PAID";
    if (status === "PENDING") return lang === "ar" ? "انتظار الدفع" : lang === "fr" ? "En attente" : "PENDING";
    if (status === "FAILED") return lang === "ar" ? "مرفوض" : lang === "fr" ? "Refusé" : "FAILED";
    if (status === "CANCELLED" || status === "EXPIRED") return lang === "ar" ? "ملغى" : lang === "fr" ? "Annulé" : status;
    return status;
  };

  return (
    <AppShell
      title={lang === "ar" ? "اشتراكي واستهلاكي" : lang === "fr" ? "Mon Abonnement" : "My Subscription"}
      subtitle={
        lang === "ar"
          ? "متابعة الباقة الحالية، الدورات الشهرية، التجديد اليدوي، وسجل الطلبات والاستهلاك"
          : lang === "fr"
          ? "Suivez votre abonnement, périodes mensuelles, renouvellement manuel, paiements et analyses"
          : "Track active subscription, monthly quota periods, manual renewals, orders & AI usage logs"
      }
      headerActions={
        <button
          type="button"
          onClick={() => navigate("/subscriptions")}
          className="gold-cta h-9 px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5"
        >
          <Crown className="w-3.5 h-3.5" />
          <span>{lang === "ar" ? "تصفح الباقات" : lang === "fr" ? "Voir les offres" : "Browse Plans"}</span>
        </button>
      }
    >
      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-8 h-8 text-[#FFD36B] animate-spin" />
        </div>
      ) : (
        <div className="space-y-6" dir={dir}>
          {/* Expiry Alert */}
          {overview && overview.expiryWarning.level !== "none" && (
            <div className="rounded-2xl border border-amber-500/45 bg-amber-950/30 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5 text-amber-100">
                <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0" />
                <span>
                  {overview.expiryWarning.level === "expired"
                    ? lang === "ar"
                      ? "انتهى اشتراكك السابق. لا يتم خصم أي مبلغ تلقائياً — يمكنك التجديد يدوياً الآن."
                      : lang === "fr"
                      ? "Votre abonnement précédent a expiré. Aucun débit automatique — renouvelez manuellement."
                      : "Your previous subscription has expired. No automatic charge occurred — renew manually anytime."
                    : lang === "ar"
                    ? `اشتراكك سينتهي خلال ${overview.expiryWarning.daysRemaining ?? 0} يوم (${overview.expiryWarning.expiresAt?.slice(0, 10)}).`
                    : lang === "fr"
                    ? `Votre abonnement expire dans ${overview.expiryWarning.daysRemaining ?? 0} jour(s) (${overview.expiryWarning.expiresAt?.slice(0, 10)}).`
                    : `Your subscription expires in ${overview.expiryWarning.daysRemaining ?? 0} day(s) (${overview.expiryWarning.expiresAt?.slice(0, 10)}).`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const pId = activeSub?.planId || overview.latestExpiredSubscription?.planId || "plan_basic";
                  navigate(`/checkout?type=subscription&planId=${encodeURIComponent(pId)}&cycle=${activeSub?.billingCycle || "monthly"}`);
                }}
                className="gold-cta h-9 px-4 rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{lang === "ar" ? "تجديد يدوي" : lang === "fr" ? "Renouveler" : "Manual Renew"}</span>
              </button>
            </div>
          )}

          {/* Active Subscription & Quota Card + Free Trial & Policies Card */}
          <SectionFadeIn delay={0.02}>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-8 epigraphi-glass-gold archaeological-pattern p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-mono uppercase tracking-wider text-[#D5A644]">
                      {activeSub
                        ? formatCycleLabel(activeSub.billingCycle)
                        : lang === "ar"
                        ? "لا يوجد اشتراك نشط"
                        : lang === "fr"
                        ? "AUCUN ABONNEMENT ACTIF"
                        : "NO ACTIVE SUBSCRIPTION"}
                    </span>
                    <h2 className="text-xl font-bold text-[#FFF8E9] mt-0.5">
                      {activeSub
                        ? lang === "ar"
                          ? activeSub.planNameAr
                          : lang === "fr"
                          ? activeSub.planNameFr
                          : activeSub.planNameEn
                        : lang === "ar"
                        ? "حساب غير مشترك حالياً"
                        : lang === "fr"
                        ? "Compte sans abonnement actif"
                        : "No Active Researcher Subscription"}
                    </h2>
                    {activeSub && (
                      <p className="text-xs font-mono text-[#B5A58E] mt-1" dir="ltr">
                        {activeSub.startsAt.slice(0, 10)} → {activeSub.expiresAt.slice(0, 10)} •{" "}
                        {lang === "ar" ? "تجديد تلقائي: متوقف" : lang === "fr" ? "Renouvellement auto : OFF" : "Auto-Renew: OFF"}
                      </p>
                    )}
                  </div>

                  {activeSub && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `/checkout?type=subscription&planId=${encodeURIComponent(activeSub.planId)}&cycle=${activeSub.billingCycle}`,
                        )
                      }
                      className="epigraphi-btn-secondary h-9 px-3.5 text-xs flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-[#FFD36B]" />
                      <span>
                        {lang === "ar"
                          ? "تجديد مبكر (يبدأ بعد الحالية)"
                          : lang === "fr"
                          ? "Renouveler (file d'attente)"
                          : "Renew / Queue Next Cycle"}
                      </span>
                    </button>
                  )}
                </div>

                {activeSub && activePeriod ? (
                  <div className="rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/75 p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#F3DDAA] font-semibold">
                        {lang === "ar"
                          ? `حصة الدورة الشهرية #${activePeriod.periodIndex}`
                          : lang === "fr"
                          ? `Quota mensuel — Période #${activePeriod.periodIndex}`
                          : `Current Monthly Period #${activePeriod.periodIndex}`}
                      </span>
                      <span className="font-mono text-[#FFD36B] font-bold tabular-nums">
                        {activePeriod.quotaRemaining} / {activePeriod.quotaTotal}{" "}
                        {lang === "ar" ? "متبقي" : lang === "fr" ? "restantes" : "remaining"}
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-[#140D0A] overflow-hidden border border-[#D5A644]/25">
                      <div
                        className="h-full bg-gradient-to-r from-[#D5A644] via-[#FFD36B] to-[#F3DDAA] shadow-[0_0_12px_rgba(255,211,107,0.45)]"
                        style={{ width: `${Math.max(4, 100 - usedPct)}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#B5A58E]">
                      <span dir="ltr" className="font-mono">
                        {activePeriod.startsAt.slice(0, 10)} → {activePeriod.endsAt.slice(0, 10)}
                      </span>
                      {activeSub.nextQuotaResetAt ? (
                        <span>
                          {lang === "ar"
                            ? `إعادة تعيين الحصة القادمة: ${activeSub.nextQuotaResetAt.slice(0, 10)}`
                            : lang === "fr"
                            ? `Prochaine réinitialisation : ${activeSub.nextQuotaResetAt.slice(0, 10)}`
                            : `Next quota reset: ${activeSub.nextQuotaResetAt.slice(0, 10)}`}
                        </span>
                      ) : (
                        <span>
                          {lang === "ar"
                            ? "الترحيل بين الأشهر: غير مفعل"
                            : lang === "fr"
                            ? "Report mensuel : désactivé"
                            : "Rollover: Disabled"}
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/70 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 text-[#FFF8E9]">
                      <Sparkles className="w-4 h-4 text-[#FFD36B] shrink-0" />
                      <span>{formatTrialStatusText()}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate("/subscriptions")}
                      className="gold-cta h-9 px-4 rounded-xl text-xs font-bold shrink-0"
                    >
                      {lang === "ar" ? "اختيار باقة الآن" : lang === "fr" ? "Choisir un plan" : "Choose a Plan"}
                    </button>
                  </div>
                )}

                {/* Scheduled Next Subscriptions */}
                {overview && overview.scheduledSubscriptions.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <p className="text-xs font-bold text-[#F3DDAA] flex items-center gap-1.5">
                      <CalendarClock className="w-4 h-4 text-[#FFD36B]" />
                      <span>
                        {lang === "ar"
                          ? "الاشتراكات المجدولة القادمة"
                          : lang === "fr"
                          ? "Renouvellements planifiés"
                          : "Queued Scheduled Renewals"}
                      </span>
                    </p>
                    {overview.scheduledSubscriptions.map((sub) => (
                      <div
                        key={sub.id}
                        className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="font-semibold text-emerald-200">
                          {lang === "ar" ? sub.planNameAr : lang === "fr" ? sub.planNameFr : sub.planNameEn} ({sub.billingCycle})
                        </span>
                        <span className="font-mono text-emerald-300" dir="ltr">
                          {sub.startsAt.slice(0, 10)} → {sub.expiresAt.slice(0, 10)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Side Free Trial & Subscription Policy Card (V2 — Zero Credits/Wallet) */}
              <div className="lg:col-span-4 epigraphi-glass p-6 flex flex-col justify-between space-y-4">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-[#B5A58E]">
                    <span>
                      {lang === "ar"
                        ? "التجربة المجانية وسياسة الاشتراك"
                        : lang === "fr"
                        ? "Essai gratuit & Politique"
                        : "Free Trial & Policy"}
                    </span>
                    <ShieldCheck className="w-4 h-4 text-[#FFD36B]" />
                  </div>
                  <p className="text-xs font-semibold text-[#FFF8E9] leading-relaxed">{formatTrialStatusText()}</p>
                  <ul className="space-y-1.5 text-[11px] text-[#B5A58E] pt-1">
                    <li>
                      •{" "}
                      {lang === "ar"
                        ? "التجديد يدوي دائماً دون خصم تلقائي"
                        : lang === "fr"
                        ? "Renouvellement 100% manuel sans débit automatique"
                        : "Manual renewal only, zero auto-debit"}
                    </li>
                    <li>
                      •{" "}
                      {lang === "ar"
                        ? "الاشتراك السنوي يجدد الحصة شهرياً بدون ترحيل"
                        : lang === "fr"
                        ? "L'offre annuelle réinitialise le quota chaque mois sans report"
                        : "Annual plans reset monthly quota cleanly with zero rollover"}
                    </li>
                  </ul>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => navigate("/subscriptions")}
                    className="epigraphi-btn-secondary w-full h-10 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Crown className="w-3.5 h-3.5 text-[#FFD36B]" />
                    <span>{lang === "ar" ? "إدارة وترقية الباقة" : lang === "fr" ? "Changer d'offre" : "Manage & Upgrade Plan"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate("/scanner")}
                    className="w-full h-9 rounded-xl border border-[#D5A644]/20 text-[11px] text-[#B5A58E] hover:text-[#FFD36B] flex items-center justify-center gap-1.5"
                  >
                    <Microscope className="w-3.5 h-3.5" />
                    <span>{lang === "ar" ? "الانتقال إلى مختبر النقوش" : lang === "fr" ? "Ouvrir le laboratoire" : "Open Inscription Lab"}</span>
                  </button>
                </div>
              </div>
            </div>
          </SectionFadeIn>

          {/* Monthly Periods Breakdown (especially important for 12-month Annual Subscriptions) */}
          {activeSub && activeSub.periods.length > 0 && (
            <SectionFadeIn delay={0.05}>
              <section className="epigraphi-glass p-5 space-y-3">
                <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-[#FFD36B]" />
                  <span>
                    {lang === "ar"
                      ? "تفصيل الدورات الشهرية (تُصفَّر شهرياً بدون ترحيل)"
                      : lang === "fr"
                      ? "Calendrier des périodes mensuelles (sans report)"
                      : "Monthly Periods Schedule (No Rollover Policy)"}
                  </span>
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
                  {activeSub.periods.map((per) => {
                    const isCurrent = activePeriod?.id === per.id;
                    return (
                      <div
                        key={per.id}
                        className={`rounded-xl border p-3 space-y-1 text-xs ${
                          isCurrent
                            ? "border-[#FFD36B]/70 bg-[#302014]/65"
                            : "border-[#D5A644]/18 bg-[#0B0908]/65"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-[#F3DDAA]">M{per.periodIndex}</span>
                          {isCurrent && <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />}
                        </div>
                        <p className="font-mono text-sm font-bold text-[#FFF8E9] tabular-nums">
                          {per.quotaRemaining} / {per.quotaTotal}
                        </p>
                        <p className="text-[10px] font-mono text-[#B5A58E]" dir="ltr">
                          {per.startsAt.slice(5, 10)} → {per.endsAt.slice(5, 10)}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </section>
            </SectionFadeIn>
          )}

          {/* Orders & Translation Usage History */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="epigraphi-glass p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
                <Receipt className="w-4 h-4 text-[#FFD36B]" />
                <span>
                  {lang === "ar"
                    ? "سجل طلبات الاشتراك (Chargily)"
                    : lang === "fr"
                    ? "Historique des paiements (Chargily)"
                    : "Subscription Orders History"}
                </span>
              </h3>
              {orders.length === 0 ? (
                <p className="text-xs text-[#B5A58E] py-4">
                  {lang === "ar"
                    ? "لا توجد طلبات دفع مسجلة بعد."
                    : lang === "fr"
                    ? "Aucun paiement enregistré."
                    : "No payment orders recorded yet."}
                </p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pe-1">
                  {orders.map((ord) => (
                    <div
                      key={ord.id}
                      className="rounded-xl border border-[#D5A644]/18 bg-[#0B0908]/65 p-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-mono font-semibold text-[#FFF8E9] truncate">
                          {ord.id} · {ord.billingCycle ? ord.billingCycle.toUpperCase() : "SUB"}
                        </p>
                        <p className="text-[10px] font-mono text-[#B5A58E]">
                          {ord.createdAt.slice(0, 16).replace("T", " ")} • {ord.mode.toUpperCase()} • {ord.fulfillmentStatus}
                        </p>
                      </div>
                      <div className="text-end shrink-0">
                        <p className="font-mono font-bold text-[#F3DDAA] tabular-nums">{ord.amountDzd.toLocaleString()} DZD</p>
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded ${
                            ord.status === "PAID"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : ord.status === "PENDING"
                              ? "bg-amber-500/20 text-amber-300"
                              : "bg-rose-500/20 text-rose-300"
                          }`}
                        >
                          {formatOrderStatus(ord.status)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="epigraphi-glass p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#FFD36B]" />
                <span>
                  {lang === "ar"
                    ? "سجل استهلاك الترجمات العلمية"
                    : lang === "fr"
                    ? "Journal des traductions IA"
                    : "AI Translation Usage Log"}
                </span>
              </h3>
              {usage.length === 0 ? (
                <p className="text-xs text-[#B5A58E] py-4">
                  {lang === "ar"
                    ? "لا توجد عمليات ترجمة مسجلة بعد."
                    : lang === "fr"
                    ? "Aucune traduction IA exécutée."
                    : "No AI translations executed yet."}
                </p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pe-1">
                  {usage.map((u) => (
                    <div
                      key={u.id}
                      className="rounded-xl border border-[#D5A644]/18 bg-[#0B0908]/65 p-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-[#FFF8E9] truncate">
                          {u.entitlementSource} · {u.endpoint}
                        </p>
                        <p className="text-[10px] font-mono text-[#B5A58E]">
                          {u.createdAt.slice(0, 16).replace("T", " ")} {u.scanReference ? `• ${u.scanReference}` : ""}
                        </p>
                      </div>
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded shrink-0 ${
                          u.status === "CONFIRMED"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : u.status === "PROCESSING"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-rose-500/20 text-rose-300"
                        }`}
                      >
                        {u.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </AppShell>
  );
};

export default MySubscriptionPage;
