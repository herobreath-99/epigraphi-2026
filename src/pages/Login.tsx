import { useState, useEffect } from "react";
import { sendPasswordResetEmail } from "firebase/auth";
import { useNavigate } from "react-router-dom";
import { LogIn, Eye, EyeOff, AtSign, Lock, AlertCircle } from "lucide-react";
import { auth } from "@/lib/firebase";
import { ACTIVE_AUTH_PROVIDER, useAuth, formatFirebaseAuthError } from "@/hooks/useAuth";
import { resetPasswordWithSupabase } from "@/lib/supabaseAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { toast } from "sonner";
import LanguageSwitcher from "@/components/LanguageSwitcher";

const Login = () => {
  const navigate = useNavigate();
  const { signIn, signUp, signInWithGoogle, user } = useAuth();
  const { t, lang, dir } = useLanguage();
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [isSignUp, setIsSignUp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (user) navigate("/dashboard", { replace: true });
  }, [user, navigate]);

  const handleForgot = async () => {
    setAuthError(null);
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      const msg = t("login", "enterEmailFirst");
      setAuthError(msg);
      toast.error(msg);
      return;
    }
    if (ACTIVE_AUTH_PROVIDER === "supabase") {
      const { error } = await resetPasswordWithSupabase(cleanEmail);
      if (error) {
        setAuthError(error.message);
        toast.error(error.message);
      } else {
        toast.success(t("login", "resetSent"));
      }
      return;
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail, {
        url: `${window.location.origin}/reset-password`,
      });
      toast.success(t("login", "resetSent"));
    } catch (err: unknown) {
      const formatted = formatFirebaseAuthError(err).message;
      setAuthError(formatted);
      toast.error(formatted);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setGoogleLoading(true);
    try {
      const { error } = await signInWithGoogle();
      if (error) {
        setAuthError(error.message || t("login", "invalidCredentials"));
        toast.error(error.message || t("login", "invalidCredentials"));
      } else {
        toast.success(t("login", "signInSuccess"));
        navigate("/dashboard", { replace: true });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t("login", "invalidCredentials");
      setAuthError(msg);
      toast.error(msg);
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setLoading(true);
    try {
      if (isSignUp) {
        const { error, needsVerification } = await signUp(email, password, fullName);
        if (error) {
          setAuthError(error.message);
          toast.error(error.message);
        } else {
          toast.success(
            needsVerification
              ? lang === "ar"
                ? "تم إنشاء الحساب! يرجى تأكيد بريدك الإلكتروني."
                : "Account created! Please verify your email."
              : t("login", "signUpSuccess"),
          );
          navigate("/dashboard", { replace: true });
        }
      } else {
        const { error } = await signIn(email, password);
        if (error) {
          setAuthError(error.message || t("login", "invalidCredentials"));
          toast.error(error.message || t("login", "invalidCredentials"));
        } else {
          toast.success(t("login", "signInSuccess"));
          navigate("/dashboard", { replace: true });
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Network error";
      setAuthError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const isBusy = loading || googleLoading;

  return (
    <div className="relative flex min-h-screen flex-col bg-[#0B0908] overflow-hidden">
      {/* High-Resolution Responsive Hero Backdrop */}
      <picture className="pointer-events-none absolute inset-0" aria-hidden="true">
        <source media="(min-width: 768px)" srcSet="/images/hero-timgad-4k.webp" type="image/webp" />
        <img
          src="/images/hero-timgad-mobile.webp"
          alt=""
          loading="eager"
          decoding="async"
          className="h-full w-full object-cover object-center opacity-70"
        />
      </picture>
      <div
        className="absolute inset-0 bg-gradient-to-b from-[#0B0908]/82 via-[#1B120D]/80 to-[#0B0908]/98"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute top-12 left-1/2 -translate-x-1/2 w-[560px] h-[340px] rounded-full bg-[#D5A644]/[0.11] blur-[120px]"
        aria-hidden="true"
      />

      <div className="relative z-10 flex flex-1 flex-col items-center px-6 pt-16">
        <div className="absolute top-4 end-4 z-30"><LanguageSwitcher /></div>

        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border border-[#FFD36B]/50 bg-[#1B120D] shadow-[0_14px_38px_rgba(213,166,68,0.26),inset_0_1px_0_rgba(255,248,233,0.18)] mb-5">
          <picture>
            <source
              type="image/webp"
              srcSet="/images/logo-256.webp 1x, /images/logo-384.webp 2x, /images/logo-512.webp 3x"
            />
            <img
              src="/images/logo-256.webp"
              alt="Epigraphi Dz"
              loading="eager"
              decoding="async"
              className="w-full h-full object-contain"
            />
          </picture>
        </div>

        <h1 className="font-display text-4xl sm:text-5xl font-bold gold-text tracking-wider mb-2">EPIGRAPHI DZ</h1>
        <p className="text-[#B5A58E] text-sm sm:text-base mb-8 tracking-wide text-center max-w-md">{t("landing", "heroAr")}</p>

        {/* Form card */}
        <div className="w-full max-w-sm epigraphi-glass-gold p-6 space-y-5 animate-fade-in">
          {/* Google Sign-In shortcut */}
          <button
            type="button"
            disabled={isBusy}
            onClick={handleGoogleSignIn}
            className="epigraphi-btn-secondary flex items-center justify-center h-12 w-full font-semibold gap-2.5 disabled:opacity-50"
          >
            {googleLoading ? (
              <div className="animate-spin rounded-full h-4 w-4 border-2 border-[#FFD36B] border-t-transparent" />
            ) : (
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
            )}
            <span>{t("login", "google")}</span>
          </button>

          {/* Divider */}
          <div className="flex items-center gap-4">
            <div className="flex-1 h-px bg-[#D5A644]/20" />
            <span className="font-mono text-[10px] text-[#B5A58E] tracking-wider uppercase">{t("login", "or")}</span>
            <div className="flex-1 h-px bg-[#D5A644]/20" />
          </div>

          {authError && (
            <div
              role="alert"
              dir={dir}
              className="rounded-xl border border-destructive/45 bg-destructive/15 px-3 py-2.5 text-xs text-red-200 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{authError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" dir={dir}>
            {isSignUp && (
              <div>
                <label className="font-mono text-[10px] font-bold text-[#B5A58E] tracking-wider mb-2 block uppercase">{t("login", "fullName")}</label>
                <input
                  type="text"
                  placeholder={t("login", "fullNamePlaceholder")}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full h-12 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/65 px-4 text-[#FFF8E9] placeholder:text-[#B5A58E]/50 focus:outline-none focus:border-[#FFD36B]/70 focus:ring-2 focus:ring-[#D5A644]/20 transition-all"
                />
              </div>
            )}

            <div>
              <label className="font-mono text-[10px] font-bold text-[#B5A58E] tracking-wider mb-2 block uppercase">
                {t("login", "email")}
              </label>
              <div className="relative" dir="ltr">
                <AtSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#B5A58E]" />
                <input
                  type="email"
                  autoComplete="email"
                  placeholder={t("login", "emailPlaceholder")}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full h-12 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/65 pl-10 pr-4 text-[#FFF8E9] placeholder:text-[#B5A58E]/50 focus:outline-none focus:border-[#FFD36B]/70 focus:ring-2 focus:ring-[#D5A644]/20 transition-all"
                />
              </div>
            </div>

            <div>
              <label className="font-mono text-[10px] font-bold text-[#B5A58E] tracking-wider mb-2 block uppercase">
                {t("login", "password")}
              </label>
              <div className="relative" dir="ltr">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#B5A58E]" />
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete={isSignUp ? "new-password" : "current-password"}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                  className="w-full h-12 rounded-xl border border-[#D5A644]/25 bg-[#0B0908]/65 pl-10 pr-12 text-[#FFF8E9] placeholder:text-[#B5A58E]/50 focus:outline-none focus:border-[#FFD36B]/70 focus:ring-2 focus:ring-[#D5A644]/20 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label="Toggle password visibility"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#B5A58E] hover:text-[#FFD36B] transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {!isSignUp && (
                <div className="flex justify-end mt-2">
                  <button type="button" onClick={handleForgot} className="text-xs text-[#FFD36B] hover:underline">{t("login", "forgotPassword")}</button>
                </div>
              )}
            </div>

            <button type="submit" disabled={isBusy} className="btn-neon w-full h-14 flex items-center justify-center gap-2 text-sm font-display disabled:opacity-50">
              {loading ? (
                <div className="animate-spin rounded-full h-5 w-5 border-2 border-[#0B0908] border-t-transparent" />
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  {isSignUp ? t("login", "createAccount") : t("login", "signIn")}
                </>
              )}
            </button>
          </form>
        </div>

        {/* Toggle sign up/in */}
        <button
          type="button"
          onClick={() => {
            setAuthError(null);
            setIsSignUp(!isSignUp);
          }}
          className="mt-6 text-sm text-[#B5A58E] hover:text-[#FFF8E9] transition-colors"
        >
          {isSignUp ? (
            t("login", "switchToSignIn")
          ) : (
            <span className="text-[#FFD36B] font-bold">{t("login", "switchToSignUp")}</span>
          )}
        </button>

        {/* Footer */}
        <div className="mt-auto pb-8 pt-6 flex flex-wrap items-center justify-center gap-4 text-[10px] font-mono text-[#B5A58E]/75">
          <button type="button" onClick={() => navigate("/privacy")} className="hover:text-[#FFD36B]">
            PRIVACY
          </button>
          <span>•</span>
          <button type="button" onClick={() => navigate("/terms")} className="hover:text-[#FFD36B]">
            TERMS
          </button>
        </div>
      </div>
    </div>
  );
};

export default Login;
