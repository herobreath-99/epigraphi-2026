import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Coins,
  ArrowUpRight,
  AlertTriangle,
  ShieldCheck,
  History,
  Loader2,
  Crown,
  Gift,
} from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import { SectionFadeIn } from "@/components/layout/PageTransition";
import { useLanguage } from "@/i18n/LanguageContext";
import {
  getBillingOverview,
  getCreditPackages,
  getCreditTransactions,
  type CreditPackageDTO,
  type CreditTransactionDTO,
  type EntitlementOverviewDTO,
} from "@/lib/phase10BillingClient";
import { toast } from "sonner";

const CreditsPage = () => {
  const navigate = useNavigate();
  const { lang, dir } = useLanguage();

  const [packages, setPackages] = useState<CreditPackageDTO[]>([]);
  const [overview, setOverview] = useState<EntitlementOverviewDTO | null>(null);
  const [transactions, setTransactions] = useState<CreditTransactionDTO[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([getCreditPackages(), getBillingOverview(), getCreditTransactions()])
      .then(([pRes, oRes, tRes]) => {
        setPackages(pRes.packages);
        setOverview(oRes);
        setTransactions(tRes.transactions);
      })
      .catch((err) => {
        toast.error(err instanceof Error ? err.message : "Failed to load credits catalog");
      })
      .finally(() => setLoading(false));
  }, []);

  const packName = (pk: CreditPackageDTO) => (lang === "ar" ? pk.nameAr : lang === "fr" ? pk.nameFr : pk.nameEn);
  const packDesc = (pk: CreditPackageDTO) => (lang === "ar" ? pk.descriptionAr : lang === "fr" ? pk.descriptionFr : pk.descriptionEn);

  const hasActiveSub = Boolean(overview?.activeSubscription);
  const frozenBalance = overview?.wallet.frozenPurchasedBalance ?? 0;

  return (
    <AppShell
      title={lang === "ar" ? "حزم رصيد Credits الإضافية" : lang === "fr" ? "Packs Crédits IA" : "Additional AI Credits"}
      subtitle={
        lang === "ar"
          ? "شراء ترجمات إضافية عبر Chargily Pay V2 — منفصلة عن الرصيد الترويجي وتُستهلك بعد حصة اشتراكك النشط"
          : "Purchase add-on AI translations via Chargily Pay V2 — consumed strictly after active monthly subscription quota"
      }
      headerActions={
        <button
          type="button"
          onClick={() => navigate("/subscriptions")}
          className="epigraphi-btn-secondary h-9 px-3 text-xs flex items-center gap-1.5"
        >
          <Crown className="w-3.5 h-3.5 text-[#FFD36B]" />
          <span>{lang === "ar" ? "الاشتراكات" : "Plans"}</span>
        </button>
      }
    >
      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-8 h-8 text-[#FFD36B] animate-spin" />
        </div>
      ) : (
        <div className="space-y-6" dir={dir}>
          {/* Top Balance Cards separating Commercial Purchased vs Promo/Legacy */}
          <SectionFadeIn delay={0.02}>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="epigraphi-glass-gold p-5 flex items-center justify-between">
                <div>
                  <p className="text-xs text-[#B5A58E]">
                    {lang === "ar" ? "الرصيد التجاري المشترى" : lang === "fr" ? "Crédits achetés" : "Commercial Purchased Credits"}
                  </p>
                  <p className="text-3xl font-mono font-bold text-[#FFD36B] tabular-nums mt-1">
                    {overview?.wallet.purchasedBalance ?? 0}
                  </p>
                  <p className="text-[11px] text-[#F3DDAA] mt-1">
                    {hasActiveSub
                      ? lang === "ar"
                        ? "نشط ومتاح بعد نفاد حصة الشهر"
                        : "Active — used after monthly quota"
                      : frozenBalance > 0
                      ? lang === "ar"
                        ? "محفوظ ومجمّد حتى تجديد الاشتراك"
                        : "Preserved — unlocks on renewal"
                      : lang === "ar"
                      ? "يتطلب اشتراكاً نشطاً للاستخدام"
                      : "Requires active subscription to spend"}
                  </p>
                </div>
                <Coins className="w-8 h-8 text-[#FFD36B]" />
              </div>

              <div className="epigraphi-glass p-5 flex items-center justify-between">
                <div>
                  <p className="text-xs text-[#B5A58E]">
                    {lang === "ar" ? "أرصدة ترويجية / منح منفصلة" : "Promotional Credits (Separate)"}
                  </p>
                  <p className="text-2xl font-mono font-bold text-[#FFF8E9] tabular-nums mt-1">
                    {overview?.wallet.promoBalance ?? 0}
                  </p>
                  <p className="text-[11px] text-[#B5A58E] mt-1">
                    {lang === "ar" ? "منفصلة تماماً عن الأرصدة المشتراة" : "Tracked separately from commercial purchases"}
                  </p>
                </div>
                <Gift className="w-6 h-6 text-[#D5A644]" />
              </div>

              <div className="epigraphi-glass p-5 flex flex-col justify-between">
                <div>
                  <p className="text-xs text-[#B5A58E]">{lang === "ar" ? "الاستهلاك الإجمالي" : "Total Spent"}</p>
                  <p className="text-2xl font-mono font-bold text-[#FFF8E9] tabular-nums mt-1">
                    {overview?.wallet.totalSpent ?? 0}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate("/wallet")}
                  className="text-xs text-[#FFD36B] hover:underline text-start mt-2"
                >
                  {lang === "ar" ? "عرض محفظة CCP والرصيد الترحيبي ←" : "View Legacy CCP / Welcome Wallet →"}
                </button>
              </div>
            </div>
          </SectionFadeIn>

          {/* Frozen Credits Notice if No Active Subscription */}
          {!hasActiveSub && (
            <div className="rounded-2xl border border-amber-500/45 bg-amber-950/30 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-start gap-2.5 text-amber-100 max-w-3xl">
                <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                <p>
                  {frozenBalance > 0
                    ? lang === "ar"
                      ? `لديك ${frozenBalance} رصيد مشترى محفوظ ومجمّد الآن بسبب عدم وجود اشتراك نشط. رصيدك لا يضيع وسيُفك تجميده تلقائياً بمجرد تفعيل أو تجديد أي باقة.`
                      : `You have ${frozenBalance} purchased credit(s) safely preserved while your subscription is inactive. Renew any plan to unlock them immediately.`
                    : lang === "ar"
                    ? "قاعدة أولوية الاستهلاك: تُستهلك حصة الاشتراك النشط أولاً، ثم رصيد Credits المشترى ثانياً بشرط وجود اشتراك نشط."
                    : "Priority Policy: Monthly subscription quota is consumed first, then purchased credits are used only while a subscription is active."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate("/subscriptions")}
                className="gold-cta h-9 px-4 rounded-xl text-xs font-bold shrink-0"
              >
                {lang === "ar" ? "اختيار اشتراك" : "View Subscriptions"}
              </button>
            </div>
          )}

          {/* Credit Packs Catalog */}
          <SectionFadeIn delay={0.05}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {packages.map((pk) => (
                <div
                  key={pk.id}
                  className="epigraphi-glass p-5 flex flex-col justify-between space-y-4 border border-[#D5A644]/25 hover:border-[#FFD36B]/55 transition-all"
                >
                  <div className="space-y-2">
                    <span className="text-[11px] font-mono uppercase text-[#D5A644]">{pk.slug}</span>
                    <h2 className="text-base font-bold text-[#FFF8E9]">{packName(pk)}</h2>
                    <p className="text-xs text-[#B5A58E] leading-relaxed">{packDesc(pk)}</p>
                  </div>

                  <div className="space-y-3">
                    <div className="rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/75 p-3">
                      <p className="text-2xl font-mono font-extrabold text-[#FFD36B] tabular-nums">
                        +{pk.creditsAmount} <span className="text-xs font-normal text-[#F3DDAA]">Credits</span>
                      </p>
                      <p className="text-sm font-mono font-bold text-[#FFF8E9] tabular-nums mt-0.5">
                        {pk.priceDzd.toLocaleString()} DZD
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigate(`/checkout?type=credits&packId=${encodeURIComponent(pk.id)}`)}
                      className="gold-cta w-full h-10 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <span>{lang === "ar" ? "شراء عبر Chargily" : "Buy via Chargily"}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </SectionFadeIn>

          {/* Commercial Credit Ledger */}
          <SectionFadeIn delay={0.08}>
            <section className="epigraphi-glass p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
                  <History className="w-4 h-4 text-[#FFD36B]" />
                  <span>{lang === "ar" ? "سجل عمليات Credits الرسمي" : "Server-Verified Commercial Credit Ledger"}</span>
                </h3>
                <span className="text-[11px] text-[#B5A58E] flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#FFD36B]" />
                  Audit Logged
                </span>
              </div>
              {transactions.length === 0 ? (
                <p className="text-xs text-[#B5A58E] py-4">
                  {lang === "ar" ? "لا توجد عمليات مسجلة بعد." : "No commercial credit transactions recorded yet."}
                </p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pe-1">
                  {transactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="rounded-xl border border-[#D5A644]/18 bg-[#0B0908]/65 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#FFF8E9] truncate">{tx.description}</p>
                        <p className="text-[10px] font-mono text-[#B5A58E]">
                          {tx.createdAt.slice(0, 16).replace("T", " ")} • {tx.walletSource} • {tx.txType} • Bal:{" "}
                          {tx.balanceAfter}
                        </p>
                      </div>
                      <span
                        className={`font-mono font-bold tabular-nums shrink-0 ${
                          tx.amount >= 0 ? "text-emerald-300" : "text-amber-300"
                        }`}
                      >
                        {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </SectionFadeIn>
        </div>
      )}
    </AppShell>
  );
};

export default CreditsPage;
