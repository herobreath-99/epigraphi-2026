import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { LUXURY_EASE } from "@/components/layout/PageTransition";

const Index = () => {
  const navigate = useNavigate();
  const { t, dir } = useLanguage();

  const handleStart = () => {
    localStorage.setItem("epigraphi-splash-seen", "true");
    const onboarded = localStorage.getItem("epigraphi-onboarded");
    navigate(onboarded ? "/login" : "/onboarding", { replace: true });
  };

  return (
    <div dir={dir} className="relative flex min-h-screen w-full flex-col overflow-hidden bg-[#0B0908]">
      {/* High-Resolution 4K Responsive Timgad Twilight Backdrop */}
      <picture className="pointer-events-none absolute inset-0" aria-hidden="true">
        <source media="(min-width: 768px)" srcSet="/images/hero-timgad-4k.webp" type="image/webp" />
        <img
          src="/images/hero-timgad-mobile.webp"
          alt=""
          loading="eager"
          decoding="async"
          className="h-full w-full object-cover object-center scale-[1.01] opacity-75"
        />
      </picture>

      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#0B0908]/78 via-[#1B120D]/62 to-[#0B0908]/96"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_48%_at_50%_42%,rgba(213,166,68,0.12),transparent_72%)]"
        aria-hidden="true"
      />

      <div className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
        <div className="absolute inset-0 archaeological-pattern opacity-50" />
        <div className="scanning-line opacity-55" />
      </div>

      <div className="absolute inset-4 sm:inset-8 2xl:inset-12 sci-fi-frame sci-fi-frame-bottom pointer-events-none z-10 opacity-75 max-w-[1800px] mx-auto" />

      <motion.header
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: LUXURY_EASE }}
        className="relative z-30 flex items-center justify-between px-6 sm:px-12 pt-7 sm:pt-10 max-w-[1800px] w-full mx-auto"
      >
        <span className="font-mono text-[10px] sm:text-xs font-semibold text-[#F3DDAA]/90 tracking-[0.22em] uppercase truncate">
          EPIGRAPHI DZ · ARCHAEOLOGICAL LAB
        </span>
        <LanguageSwitcher />
      </motion.header>

      <main className="relative z-20 flex flex-1 flex-col items-center justify-center px-6 py-8 text-center max-w-4xl mx-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.45, ease: LUXURY_EASE }}
          className="relative mb-8"
        >
          <div
            aria-hidden="true"
            className="absolute -inset-4 rounded-3xl bg-[#FFD36B]/15 blur-2xl pointer-events-none"
          />
          <div
            className="relative w-28 h-28 sm:w-32 sm:h-32 2xl:w-36 2xl:h-36 rounded-2xl overflow-hidden border border-[#FFD36B]/55 bg-[#1B120D]/92 shadow-[0_24px_60px_rgba(0,0,0,0.78),0_0_38px_rgba(213,166,68,0.28),inset_0_1px_0_rgba(255,248,233,0.22)]"
            style={{ aspectRatio: "1 / 1" }}
          >
            <picture>
              <source
                type="image/webp"
                srcSet="/images/logo-256.webp 1x, /images/logo-384.webp 2x, /images/logo-512.webp 3x"
                sizes="(max-width: 640px) 112px, (max-width: 1536px) 128px, 144px"
              />
              <img
                src="/images/logo-256.webp"
                alt="Epigraphi Dz"
                width={256}
                height={256}
                loading="eager"
                {...({ fetchpriority: "high" } as Record<string, string>)}
                decoding="async"
                className="w-full h-full object-contain"
                style={{ aspectRatio: "1 / 1" }}
              />
            </picture>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.1, ease: LUXURY_EASE }}
          className="space-y-4 max-w-3xl"
        >
          <h1 className="font-display text-4xl sm:text-6xl 2xl:text-7xl font-bold tracking-[0.14em] text-[#FFF8E9] drop-shadow-[0_6px_24px_rgba(0,0,0,0.85)]">
            EPIGRAPHI <span className="gold-text">DZ</span>
          </h1>
          <p className="text-base sm:text-xl 2xl:text-2xl text-[#F3DDAA] font-medium leading-relaxed">
            {t("landing", "heroAr")}
          </p>
        </motion.div>
      </main>

      <motion.footer
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.2, ease: LUXURY_EASE }}
        className="relative z-20 px-6 pb-9 space-y-5 max-w-md w-full mx-auto"
      >
        <button
          type="button"
          onClick={handleStart}
          className="btn-neon w-full h-14 flex items-center justify-center gap-3 text-base font-display"
        >
          <span>{t("landing", "startExploring")}</span>
          <ArrowRight className="w-5 h-5 rtl:rotate-180" />
        </button>

        <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] font-mono text-[#B5A58E]">
          <button
            type="button"
            onClick={() => navigate("/privacy")}
            className="min-h-[36px] px-2 hover:text-[#FFD36B] transition-colors"
          >
            PRIVACY POLICY
          </button>
          <span aria-hidden="true">•</span>
          <button
            type="button"
            onClick={() => navigate("/terms")}
            className="min-h-[36px] px-2 hover:text-[#FFD36B] transition-colors"
          >
            TERMS OF USE
          </button>
        </div>
      </motion.footer>
    </div>
  );
};

export default Index;
