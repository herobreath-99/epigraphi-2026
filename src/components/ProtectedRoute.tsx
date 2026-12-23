import { useState } from "react";
import { Navigate } from "react-router-dom";
import { MailCheck, RefreshCw, Send, LogOut, Loader2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { toast } from "sonner";

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, firebaseUser, authProvider, loading, refreshUser, resendVerificationEmail, signOut } = useAuth();
  const { lang, dir } = useLanguage();
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#100D0B]">
        <div className="animate-spin rounded-full h-8 w-8 border-2 border-[#C69A48] border-t-transparent" />
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  const isPasswordOnlyAccount =
    authProvider === "supabase"
      ? !user.emailVerified
      : !user.emailVerified &&
        Boolean(firebaseUser?.providerData?.some((p) => p.providerId === "password")) &&
        !firebaseUser?.providerData?.some((p) => p.providerId === "google.com");

  if (isPasswordOnlyAccount) {
    const handleCheck = async () => {
      setChecking(true);
      try {
        const verified = await refreshUser();
        if (verified) {
          toast.success(lang === "ar" ? "تم تأكيد البريد الإلكتروني بنجاح!" : "Email verified successfully!");
        } else {
          toast.error(
            lang === "ar"
              ? "لم يتم تأكيد البريد الإلكتروني بعد. يرجى فتح رابط التفعيل في بريدك."
              : "Email is not verified yet. Please click the verification link sent to your inbox.",
          );
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Verification check failed");
      } finally {
        setChecking(false);
      }
    };

    const handleResend = async () => {
      setResending(true);
      const { error } = await resendVerificationEmail();
      setResending(false);
      if (error) {
        toast.error(error.message);
      } else {
        toast.success(
          lang === "ar"
            ? "تم إرسال رابط التفعيل إلى بريدك الإلكتروني."
            : "Verification email sent.",
        );
      }
    };

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#100D0B] px-4" dir={dir}>
        <div className="w-full max-w-md epigraphi-glass-gold p-6 space-y-5 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#C69A48]/20 border border-[#C69A48]/40 flex items-center justify-center mx-auto">
            <MailCheck className="w-7 h-7 text-[#E9D4A5]" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-xl font-bold text-[#E9D4A5]">
              {lang === "ar"
                ? "تأكيد البريد الإلكتروني مطلوب"
                : lang === "fr"
                ? "Vérification de l'e-mail requise"
                : "Email Verification Required"}
            </h1>
            <p className="text-xs text-[#A99B86] leading-relaxed">
              {lang === "ar"
                ? `تم إرسال رابط تفعيل إلى ${user.email}. يرجى تأكيد بريدك الإلكتروني لفتح قاعدة بيانات الباحثين بشكل آمن، أو العودة لتسجيل الدخول مباشرة عبر Google.`
                : `A verification link was sent to ${user.email}. Please verify your email before accessing the research workspace, or sign in directly via Google.`}
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={checking}
              onClick={handleCheck}
              className="gold-cta w-full h-11 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {checking ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              <span>
                {lang === "ar" ? "لقد فعّلت بريدي — تحقق الآن" : "I verified my email — Refresh"}
              </span>
            </button>

            <button
              type="button"
              disabled={resending}
              onClick={handleResend}
              className="w-full h-11 rounded-xl border border-[#C69A48]/35 bg-[#1B130E] text-xs font-semibold text-[#E9D4A5] flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {resending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>{lang === "ar" ? "إعادة إرسال رابط التفعيل" : "Resend verification email"}</span>
            </button>

            <button
              type="button"
              onClick={() => signOut()}
              className="w-full h-10 rounded-xl text-xs text-[#A99B86] hover:text-[#F1E8D5] flex items-center justify-center gap-2"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{lang === "ar" ? "تسجيل الخروج / الدخول عبر Google" : "Sign out / Use Google"}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

export default ProtectedRoute;
