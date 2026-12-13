import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ShieldCheck,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  Loader2,
  Lock,
  CalendarClock,
  CreditCard,
} from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import { SectionFadeIn } from "@/components/layout/PageTransition";
import { useLanguage } from "@/i18n/LanguageContext";
import {
  createChargilyCheckout,
  formatEntitlementError,
  previewBillingCheckout,
  type BillingCycle,
  type CheckoutPreviewDTO,
} from "@/lib/phase10BillingClient";
import { toast } from "sonner";

const CheckoutPage = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { lang, dir } = useLanguage();

  const rawType = params.get("type");
  const isLegacyCreditsUrl = rawType === "credits";
  const planId = params.get("planId") || "";
  const cycleParam: BillingCycle = params.get("cycle") === "annual" ? "annual" : "monthly";

  const [preview, setPreview] = useState<CheckoutPreviewDTO | null>(null);
  const [loading, setLoading] = useState(!isLegacyCreditsUrl);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isLegacyCreditsUrl) {
      setLoading(false);
      setPreview(null);
      setErrorMsg(
        lang === "ar"
          ? "شراء حزم Credits معطّل في نظام الاشتراكات V2. يرجى اختيار إحدى الباقات الشهرية أو السنوية."
          : lang === "fr"
          ? "Les packs de crédits autonomes sont désactivés dans le système V2. Choisissez un abonnement."
          : "Standalone Credits purchases are disabled in Subscription System V2. Please select a subscription plan.",
      );
      return;
    }

    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    previewBillingCheckout({
      orderType: "subscription",
      planId,
      billingCycle: cycleParam,
    })
      .then((data) => {
        if (!cancelled) setPreview(data);
      })
      .catch((err) => {
        if (!cancelled) {
          const formatted = formatEntitlementError(err, lang);
          setErrorMsg(formatted.message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isLegacyCreditsUrl, planId, cycleParam, lang]);

  const handleProceedPayment = async () => {
    if (!preview) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await createChargilyCheckout({
        orderType: "subscription",
        planId: preview.plan?.id || planId,
        billingCycle: preview.billingCycle || cycleParam,
        locale: lang,
      });
      if (!res.checkoutUrl) {
        throw new Error("Chargily Pay did not return a valid checkout URL.");
      }
      window.location.assign(res.checkoutUrl);
    } catch (err) {
      const formatted = formatEntitlementError(err, lang);
      setErrorMsg(formatted.message);
      toast.error(formatted.message);
      setSubmitting(false);
    }
  };

  const BackIcon = dir === "rtl" ? ArrowRight : ArrowLeft;

  return (
    <AppShell
      title={lang === "ar" ? "تأكيد الاشتراك والدفع الآمن" : lang === "fr" ? "Paiement sécurisé" : "Secure Subscription Checkout"}
      subtitle={
        lang === "ar"
          ? "مراجعة شفافة للسعر والتواريخ قبل التوجيه إلى بوابة Chargily Pay V2 (وضع الاختبار)"
          : lang === "fr"
          ? "Récapitulatif serveur avant redirection vers Chargily Pay V2 (Mode Test)"
          : "Server-verified review before redirecting to hosted Chargily Pay V2 checkout (TEST MODE)"
      }
    >
      <div className="max-w-3xl mx-auto space-y-5" dir={dir}>
        <button
          type="button"
          onClick={() => navigate("/subscriptions")}
          className="inline-flex items-center gap-1.5 text-xs text-[#B5A58E] hover:text-[#FFD36B]"
        >
          <BackIcon className="w-3.5 h-3.5" />
          <span>
            {lang === "ar"
              ? "العودة لاختيار الباقة"
              : lang === "fr"
              ? "Retour aux offres"
              : "Back to Subscription Plans"}
          </span>
        </button>

        {loading ? (
          <div className="epigraphi-glass p-12 flex justify-center">
            <Loader2 className="w-8 h-8 text-[#FFD36B] animate-spin" />
          </div>
        ) : !preview ? (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-6 space-y-3 text-sm text-rose-200">
            <div className="flex items-center gap-2 font-bold">
              <AlertTriangle className="w-5 h-5 text-rose-400" />
              <span>
                {lang === "ar"
                  ? "تعذر تجهيز ملخص الاشتراك"
                  : lang === "fr"
                  ? "Impossible de préparer la commande"
                  : "Cannot build subscription checkout"}
              </span>
            </div>
            <p className="text-xs opacity-90">
              {errorMsg ||
                (lang === "ar" ? "معرف الباقة غير صالح." : "Invalid subscription plan parameters.")}
            </p>
            <button
              type="button"
              onClick={() => navigate("/subscriptions")}
              className="epigraphi-btn-secondary h-9 px-4 text-xs"
            >
              {lang === "ar" ? "عرض الباقات" : lang === "fr" ? "Voir les offres" : "Browse Plans"}
            </button>
          </div>
        ) : (
          <SectionFadeIn delay={0.03}>
            <div className="epigraphi-glass-gold p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#D5A644]/20 pb-4">
                <div>
                  <span className="text-[11px] font-mono uppercase tracking-wider text-[#D5A644]">
                    {lang === "ar" ? "طلب اشتراك علمي" : lang === "fr" ? "COMMANDE D'ABONNEMENT" : "SUBSCRIPTION ORDER"}
                  </span>
                  <h2 className="text-xl font-bold text-[#FFF8E9] mt-0.5">
                    {lang === "ar"
                      ? preview.plan?.nameAr
                      : lang === "fr"
                      ? preview.plan?.nameFr
                      : preview.plan?.nameEn}
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-amber-500/40 bg-amber-950/35 text-xs font-mono text-amber-200">
                  <Lock className="w-3.5 h-3.5 text-amber-300" />
                  <span>CHARGILY TEST MODE ONLY</span>
                </span>
              </div>

              {/* Price & Allocation */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/80 p-4 space-y-1">
                  <p className="text-xs text-[#B5A58E]">
                    {lang === "ar"
                      ? "المبلغ المحسوب على الخادم"
                      : lang === "fr"
                      ? "Montant officiel (Serveur)"
                      : "Server-Verified Total"}
                  </p>
                  <p className="text-3xl font-mono font-extrabold text-[#FFD36B] tabular-nums">
                    {preview.amountDzd.toLocaleString()} <span className="text-base">DZD</span>
                  </p>
                  <p className="text-[11px] text-[#B5A58E]">
                    {preview.billingCycle === "annual"
                      ? lang === "ar"
                        ? "اشتراك سنوي (دفعة واحدة لـ 12 دورة شهرية)"
                        : lang === "fr"
                        ? "Facturation annuelle (12 périodes mensuelles)"
                        : "Annual billing (12 monthly cycles)"
                      : lang === "ar"
                      ? "اشتراك شهري (دورة شهر واحد)"
                      : lang === "fr"
                      ? "Facturation mensuelle (1 mois)"
                      : "Monthly billing (1 month)"}
                  </p>
                </div>

                <div className="rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/80 p-4 space-y-1">
                  <p className="text-xs text-[#B5A58E]">
                    {lang === "ar"
                      ? "الحصة الشهرية والتواريخ"
                      : lang === "fr"
                      ? "Quota mensuel & validité"
                      : "Quota & Validity Dates"}
                  </p>
                  <p className="text-lg font-mono font-bold text-[#F3DDAA] tabular-nums">
                    {preview.monthlyQuota}{" "}
                    {lang === "ar" ? "ترجمة / شهر" : lang === "fr" ? "traductions / mois" : "translations / mo"}
                  </p>
                  <p className="text-[11px] font-mono text-[#B5A58E]" dir="ltr">
                    {preview.startsAt?.slice(0, 10)} → {preview.expiresAt?.slice(0, 10)}
                  </p>
                </div>
              </div>

              {/* Queued Renewal Notice */}
              {preview.willQueueAfterExisting && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 p-3.5 flex items-start gap-2.5 text-xs text-emerald-100">
                  <CalendarClock className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                  <p>
                    {lang === "ar"
                      ? `لديك اشتراك نشط حالياً. سيتم جدولة هذه الباقة (SCHEDULED) لتبدأ تلقائياً يوم ${preview.startsAt?.slice(0, 10)} فور انتهاء اشتراكك الحالي دون أي فقدان لأيامك المتبقية.`
                      : lang === "fr"
                      ? `Vous avez déjà un abonnement actif. Ce renouvellement démarrera automatiquement le ${preview.startsAt?.slice(0, 10)} sans perte de jours.`
                      : `You already have an active subscription. This renewal will queue as SCHEDULED starting ${preview.startsAt?.slice(0, 10)} so no active days are lost.`}
                  </p>
                </div>
              )}

              {/* Mandatory Transparency & Security Disclosures */}
              <div className="rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/60 p-4 space-y-2 text-xs text-[#B5A58E]">
                <p className="font-semibold text-[#F3DDAA] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#FFD36B]" />
                  <span>
                    {lang === "ar"
                      ? "سياسات الفوترة والأمان:"
                      : lang === "fr"
                      ? "Politiques de facturation et sécurité :"
                      : "Billing & Security Policy:"}
                  </span>
                </p>
                <ul className="list-disc ps-5 space-y-1">
                  <li>
                    {lang === "ar"
                      ? "التجديد يدوي بالكامل: لا يوجد خصم تلقائي مستقبلي، ولا تُحفظ بيانات البطاقة الذهبية أو البنكية على خوادم المنصة."
                      : lang === "fr"
                      ? "Renouvellement manuel : aucun prélèvement automatique futur et aucune donnée bancaire stockée."
                      : "Manual renewal only: zero automatic future charges and zero card/CVV/PIN storage on Epigraphi DZ."}
                  </li>
                  <li>
                    {lang === "ar"
                      ? "الحصة الشهرية غير مُرحّلة (No Rollover): يتم تصفير الحصة شهرياً عند نهاية كل دورة شهرية."
                      : lang === "fr"
                      ? "Pas de report de quota : les traductions non utilisées expirent à la fin de chaque mois."
                      : "No quota rollover: unused monthly quota expires cleanly at the end of each monthly period."}
                  </li>
                  <li>
                    {lang === "ar"
                      ? "يتم تفعيل الباقة حصرياً بعد تحقق الخادم من توقيع Webhook الرسمي من Chargily Pay (وضع الاختبار TEST MODE)."
                      : lang === "fr"
                      ? "L'activation intervient uniquement après vérification serveur HMAC-SHA256 du webhook Chargily Pay (TEST)."
                      : "Activation occurs strictly upon server-verified HMAC-SHA256 Chargily Pay V2 TEST webhook confirmation."}
                  </li>
                </ul>
              </div>

              {!preview.chargilyConfigured && (
                <div className="rounded-xl border border-amber-500/45 bg-amber-950/35 p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <p>
                    {lang === "ar"
                      ? "ملاحظة بيئة الخادم: متغير البيئة CHARGILY_API_KEY (Test Secret Key) غير مضاف حالياً على الخادم. عند الضغط سيُظهر النظام تنبيهاً تقنياً واضحاً دون تفعيل وهمي."
                      : lang === "fr"
                      ? "Avis serveur : la clé CHARGILY_API_KEY (Test) n'est pas configurée. Aucune activation fictive ne sera effectuée."
                      : "Server notice: CHARGILY_API_KEY (Test Secret Key) is not configured yet on the backend. Attempting checkout returns 503 honestly without mock activation."}
                  </p>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-xl border border-rose-500/45 bg-rose-950/35 p-3 text-xs text-rose-200">
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                disabled={submitting}
                onClick={handleProceedPayment}
                className="gold-cta w-full h-12 rounded-xl text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
                <span>
                  {lang === "ar"
                    ? `الدفع عبر Chargily Pay (وضع الاختبار) — ${preview.amountDzd.toLocaleString()} DZD`
                    : lang === "fr"
                    ? `Payer via Chargily Pay V2 (TEST) — ${preview.amountDzd.toLocaleString()} DZD`
                    : `Pay via Chargily Pay V2 (TEST) — ${preview.amountDzd.toLocaleString()} DZD`}
                </span>
                <Lock className="w-3.5 h-3.5 opacity-80" />
              </button>
            </div>
          </SectionFadeIn>
        )}
      </div>
    </AppShell>
  );
};

export default CheckoutPage;
