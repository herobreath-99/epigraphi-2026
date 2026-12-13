import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock, Loader2, RefreshCw, ShieldCheck, WifiOff, XCircle } from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import { useLanguage } from "@/i18n/LanguageContext";
import { getPaymentOrderStatus, type PaymentOrderDTO } from "@/lib/phase10BillingClient";

const PaymentSuccessPage = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { lang, dir } = useLanguage();
  const orderId = params.get("orderId") || "";

  const [order, setOrder] = useState<PaymentOrderDTO | null>(null);
  const [loading, setLoading] = useState(Boolean(orderId));
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const pollStatus = async () => {
    if (!orderId) return;
    try {
      const res = await getPaymentOrderStatus(orderId);
      setOrder(res.order);
      setConnectionError(null);
    } catch (err) {
      setConnectionError(err instanceof Error ? err.message : "Could not check order status");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!orderId) {
      setLoading(false);
      return;
    }
    void pollStatus();
    let count = 0;
    const timer = setInterval(() => {
      count += 1;
      if (count > 12) {
        clearInterval(timer);
        return;
      }
      void pollStatus();
    }, 2500);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  const isConfirmedPaid = order?.status === "PAID" && order?.fulfillmentStatus === "fulfilled";
  const isRejectedOrCancelled =
    order?.status === "FAILED" || order?.status === "CANCELLED" || order?.status === "EXPIRED";

  return (
    <AppShell
      title={
        lang === "ar"
          ? "حالة تأكيد الدفع"
          : lang === "fr"
          ? "Statut du paiement"
          : "Payment Confirmation Status"
      }
    >
      <div className="max-w-xl mx-auto py-8" dir={dir}>
        <div className="epigraphi-glass-gold p-6 space-y-5 text-center">
          {loading ? (
            <div className="py-8 flex flex-col items-center gap-3">
              <Loader2 className="w-10 h-10 text-[#FFD36B] animate-spin" />
              <h2 className="text-lg font-bold text-[#FFF8E9]">
                {lang === "ar" ? "قيد التحقق" : lang === "fr" ? "Vérification en cours" : "Verifying Payment"}
              </h2>
              <p className="text-xs text-[#B5A58E]">
                {lang === "ar"
                  ? "جاري التحقق من حالة الطلب وتوقيع Webhook على الخادم..."
                  : lang === "fr"
                  ? "Vérification de la commande et du webhook sur le serveur..."
                  : "Checking verified order and webhook status on server..."}
              </p>
            </div>
          ) : connectionError && !order ? (
            <>
              <div className="w-16 h-16 mx-auto rounded-full bg-rose-500/20 border border-rose-400/50 flex items-center justify-center">
                <WifiOff className="w-8 h-8 text-rose-300" />
              </div>
              <h2 className="text-xl font-bold text-[#FFF8E9]">
                {lang === "ar" ? "تعذر الاتصال" : lang === "fr" ? "Erreur de connexion" : "Connection Error"}
              </h2>
              <p className="text-xs text-rose-200">{connectionError}</p>
            </>
          ) : isConfirmedPaid ? (
            <>
              <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center">
                <CheckCircle2 className="w-8 h-8 text-emerald-300" />
              </div>
              <h2 className="text-xl font-bold text-[#FFF8E9]">
                {lang === "ar"
                  ? "ناجح — تم تأكيد الدفع وتفعيل الاشتراك عبر Webhook"
                  : lang === "fr"
                  ? "Réussi — Paiement confirmé et abonnement activé via Webhook"
                  : "Paid — Payment Confirmed & Activated via Webhook"}
              </h2>
              <p className="text-xs text-[#B5A58E]">
                Order <span className="font-mono text-[#F3DDAA]">{order?.id}</span> •{" "}
                <span className="font-mono text-[#FFD36B]">{order?.amountDzd.toLocaleString()} DZD</span> •{" "}
                {order?.mode.toUpperCase()}
              </p>
            </>
          ) : isRejectedOrCancelled ? (
            <>
              <div className="w-16 h-16 mx-auto rounded-full bg-rose-500/20 border border-rose-400/50 flex items-center justify-center">
                <XCircle className="w-8 h-8 text-rose-300" />
              </div>
              <h2 className="text-xl font-bold text-[#FFF8E9]">
                {order?.status === "FAILED"
                  ? lang === "ar"
                    ? "مرفوض — لم تكتمل عملية الدفع"
                    : lang === "fr"
                    ? "Refusé — Paiement échoué"
                    : "Declined — Payment Failed"
                  : lang === "ar"
                  ? "ملغى — تم إلغاء عملية الدفع"
                  : lang === "fr"
                  ? "Annulé — Paiement annulé"
                  : "Cancelled — Payment Not Completed"}
              </h2>
              <p className="text-xs text-[#B5A58E]">
                {lang === "ar" ? "الحالة:" : "Status:"} <span className="font-mono">{order?.status}</span>
              </p>
            </>
          ) : (
            <>
              <div className="w-16 h-16 mx-auto rounded-full bg-amber-500/20 border border-amber-400/50 flex items-center justify-center">
                <Clock className="w-8 h-8 text-amber-300" />
              </div>
              <h2 className="text-xl font-bold text-[#FFF8E9]">
                {lang === "ar"
                  ? "انتظار الدفع / قيد التحقق من Webhook الرسمي"
                  : lang === "fr"
                  ? "En attente de paiement / Confirmation Webhook Chargily"
                  : "Awaiting Payment / Verified Chargily Webhook"}
              </h2>
              <p className="text-xs text-[#B5A58E] leading-relaxed">
                {lang === "ar"
                  ? "لا تقوم هذه الصفحة بتفعيل الاشتراك تلقائياً أبداً؛ يتم التفعيل حصراً بعد استلام وتوقيع Webhook الرسمي على الخادم."
                  : lang === "fr"
                  ? "Par sécurité financière, cette page est en lecture seule et n'active jamais l'abonnement sans webhook vérifié."
                  : "For financial security, this redirect page is read-only and never activates plans; activation happens exclusively upon verified Chargily webhook delivery."}
              </p>
              {order && (
                <p className="text-xs font-mono text-[#F3DDAA]">
                  Order: {order.id} · Status: {order.status} · Fulfillment: {order.fulfillmentStatus}
                </p>
              )}
              {connectionError && <p className="text-xs text-rose-300">{connectionError}</p>}
            </>
          )}

          <div className="rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/65 p-3 text-[11px] text-[#B5A58E] flex items-center justify-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#FFD36B] shrink-0" />
            <span>
              {lang === "ar"
                ? "وضع الاختبار TEST MODE ONLY — تفعيل محكوم بالخادم وتوقيع HMAC"
                : lang === "fr"
                ? "Mode TEST uniquement — Activation contrôlée par le serveur"
                : "TEST MODE ONLY — Server-Verified HMAC Fulfillment Guard"}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {orderId && !isConfirmedPaid && (
              <button
                type="button"
                onClick={pollStatus}
                className="epigraphi-btn-secondary h-10 px-4 text-xs flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{lang === "ar" ? "تحديث الحالة" : lang === "fr" ? "Actualiser" : "Refresh Status"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate("/my-subscription")}
              className="gold-cta h-10 px-5 rounded-xl text-xs font-bold"
            >
              {lang === "ar" ? "الانتقال إلى اشتراكي" : lang === "fr" ? "Mon Abonnement" : "Go to My Subscription"}
            </button>
            <button
              type="button"
              onClick={() => navigate("/scanner")}
              className="epigraphi-btn-secondary h-10 px-4 text-xs"
            >
              {lang === "ar" ? "مختبر النقوش" : lang === "fr" ? "Laboratoire" : "Open Lab"}
            </button>
          </div>
        </div>
      </div>
    </AppShell>
  );
};

export default PaymentSuccessPage;
