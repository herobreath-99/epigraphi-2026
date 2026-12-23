import { useEffect, useState } from "react";
import {
  confirmPasswordReset,
  updatePassword,
  verifyPasswordResetCode,
} from "firebase/auth";
import { useNavigate, useSearchParams } from "react-router-dom";
import { auth } from "@/lib/firebase";
import { ACTIVE_AUTH_PROVIDER, formatFirebaseAuthError } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { updatePasswordWithSupabase } from "@/lib/supabaseAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { toast } from "sonner";

const ResetPassword = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const oobCode = searchParams.get("oobCode");
  const { t, lang, dir } = useLanguage();

  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [codeValid, setCodeValid] = useState<boolean | null>(
    ACTIVE_AUTH_PROVIDER === "supabase" ? null : oobCode ? null : Boolean(auth.currentUser),
  );

  useEffect(() => {
    if (ACTIVE_AUTH_PROVIDER === "supabase") {
      if (!supabase) {
        setCodeValid(false);
        return;
      }
      let cancelled = false;
      supabase.auth.getSession().then(({ data }) => {
        if (!cancelled) {
          setCodeValid(Boolean(data.session?.user));
        }
      });
      const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
        if (cancelled) return;
        if (event === "PASSWORD_RECOVERY" || session?.user) {
          setCodeValid(true);
        }
      });
      return () => {
        cancelled = true;
        sub.subscription.unsubscribe();
      };
    }

    if (!oobCode) {
      setCodeValid(Boolean(auth.currentUser));
      return;
    }
    let cancelled = false;
    verifyPasswordResetCode(auth, oobCode)
      .then(() => {
        if (!cancelled) setCodeValid(true);
      })
      .catch(() => {
        if (!cancelled) setCodeValid(false);
      });
    return () => {
      cancelled = true;
    };
  }, [oobCode]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (ACTIVE_AUTH_PROVIDER === "supabase") {
        const { error } = await updatePasswordWithSupabase(password);
        if (error) {
          toast.error(error.message);
        } else {
          toast.success(t("login", "passwordUpdated"));
          navigate("/dashboard", { replace: true });
        }
        return;
      }

      if (oobCode) {
        await confirmPasswordReset(auth, oobCode, password);
        toast.success(t("login", "passwordUpdated"));
        navigate("/login", { replace: true });
      } else if (auth.currentUser) {
        await updatePassword(auth.currentUser, password);
        toast.success(t("login", "passwordUpdated"));
        navigate("/dashboard", { replace: true });
      } else {
        toast.error(t("login", "invalidCredentials"));
        navigate("/login", { replace: true });
      }
    } catch (err: unknown) {
      toast.error(formatFirebaseAuthError(err).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="relative flex min-h-screen items-center justify-center bg-transparent px-6 overflow-hidden"
      dir={dir}
    >
      <div className="pointer-events-none fixed inset-0">
        <div className="absolute inset-0 archaeological-pattern opacity-45" />
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[560px] h-[320px] rounded-full bg-[#FFD36B]/[0.08] blur-[125px]" />
      </div>
      {codeValid === null ? (
        <div className="relative z-10 w-full max-w-sm epigraphi-glass-gold p-7 text-center space-y-3">
          <div className="animate-spin rounded-full h-6 w-6 border-2 border-[#FFD36B] border-t-transparent mx-auto" />
          <p className="text-xs text-[#B5A58E]">{t("common", "loading")}</p>
        </div>
      ) : codeValid === false ? (
        <div className="relative z-10 w-full max-w-sm epigraphi-glass-gold p-7 text-center space-y-4">
          <p className="text-sm text-[#FFF8E9]">
            {lang === "ar"
              ? "انتهت صلاحية رابط إعادة التعيين أو تم إتمام التحديث مسبقاً."
              : "Reset link expired or password already updated."}
          </p>
          <button
            type="button"
            onClick={() => navigate("/login", { replace: true })}
            className="btn-neon w-full h-11 text-sm font-display"
          >
            {t("login", "signIn")}
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="relative z-10 w-full max-w-sm epigraphi-glass-gold p-7 space-y-4">
          <label className="font-mono text-[10px] font-bold text-[#F3DDAA] tracking-wider block uppercase">
            {t("login", "newPassword")}
          </label>
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full h-12 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/80 px-4 text-[#FFF8E9] focus:outline-none focus:border-[#FFD36B]/70 transition-colors"
          />
          <button
            type="submit"
            disabled={loading}
            className="btn-neon w-full h-12 text-sm font-display disabled:opacity-50"
          >
            {t("login", "savePassword")}
          </button>
        </form>
      )}
    </div>
  );
};

export default ResetPassword;
