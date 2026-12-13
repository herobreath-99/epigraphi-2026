import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { XCircle, ArrowLeft, ArrowRight, RefreshCw, Lock } from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import { useLanguage } from "@/i18n/LanguageContext";
import { getPaymentOrderStatus, type PaymentOrderDTO } from "@/lib/phase10BillingClient";

const PaymentCancelPage = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { lang, dir } = useLanguage();
  const orderId = params.get("orderId") || "";
  const [order, setOrder] = useState<PaymentOrderDTO | null>(null);

  useEffect(() => {
    if (!orderId) return;
    getPaymentOrderStatus(orderId)
      .then((res) => setOrder(res.order))
      .catch(() => {});
  }, [orderId]);

  const BackIcon = dir === "rtl" ? ArrowRight : ArrowLeft;
  const isDeclined = order?.status === "FAILED";

  return (
    <AppShell
      title={
        isDeclined
          ? lang === "ar"
            ? "مرفوض — تعذر إتمام الدفع"
            : lang === "fr"
            ? "Paiement refusé"
            : "Payment Declined"
          : lang === "ar"
          ? "ملغى — إلغاء عملية الدفع"
          : lang === "fr"
          ? "Paiement annulé"
          : "Payment Cancelled"
      }
    >
      <div className="max-w-xl mx-auto py-8" dir={dir}>
        <div className="epigraphi-glass p-6 space-y-5 text-center">
          <div className="w-16 h-16 mx-auto rounded-full bg-rose-500/20 border border-rose-400/45 flex items-center justify-center">
            <XCircle className="w-8 h-8 text-rose-300" />
          </div>
          <h2 className="text-xl font-bold text-[#FFF8E9]">
            {isDeclined
              ? lang === "ar"
                ? "مرفوض — لم تكتمل عملية الدفع ولم يتم تفعيل أي اشتراك"
                : lang === "fr"
                ? "Paiement refusé — aucun abonnement activé"
                : "Payment Declined — Nothing Was Activated"
              : lang === "ar"
              ? "ملغى — لم تكتمل عملية الدفع ولم يتم تفعيل أي اشتراك"
              : lang === "fr"
              ? "Paiement annulé — aucun abonnement activé"
              : "Payment Cancelled — Nothing Was Charged or Activated"}
          </h2>
          <p className="text-xs text-[#B5A58E] leading-relaxed">
            {lang === "ar"
              ? "تم إلغاء عملية الدفع أو رفضها في بوابة Chargily Pay. يظل حسابك وبياناتك كما هي ويمكنك إعادة المحاولة في أي وقت."
              : lang === "fr"
              ? "Votre paiement a été annulé ou refusé sur Chargily Pay. Votre compte reste inchangé."
              : "Your checkout was cancelled or declined on Chargily Pay. Your account and existing status remain untouched."}
          </p>
          {order && (
            <p className="text-xs font-mono text-[#F3DDAA]">
              Order: {order.id} • Status: {order.status} • {order.amountDzd.toLocaleString()} DZD
            </p>
          )}
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-amber-500/35 bg-amber-950/30 text-[11px] font-mono text-amber-200">
            <Lock className="w-3 h-3" />
            <span>CHARGILY TEST MODE ONLY</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate("/subscriptions")}
              className="gold-cta h-10 px-5 rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{lang === "ar" ? "العودة للباقات" : lang === "fr" ? "Retour aux offres" : "Back to Plans"}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/dashboard")}
              className="epigraphi-btn-secondary h-10 px-4 text-xs flex items-center gap-1.5"
            >
              <BackIcon className="w-3.5 h-3.5" />
              <span>{lang === "ar" ? "الرئيسية" : lang === "fr" ? "Tableau de bord" : "Dashboard"}</span>
            </button>
          </div>
        </div>
      </div>
    </AppShell>
  );
};

export default PaymentCancelPage;
