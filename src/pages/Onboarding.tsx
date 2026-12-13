import { useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import { LUXURY_EASE } from "@/components/layout/PageTransition";

const slides = [
  {
    image: "/images/onboarding-studio.webp",
    titleKey: "onboardingScan",
    titleAccentKey: "onboardingScanAccent",
    subtitleKey: "onboardingScanSub",
    descKey: "onboardingScanDesc",
    ctaKey: "beginExtraction",
  },
  {
    image: "/images/onboarding-atlas.webp",
    titleKey: "onboardingMap",
    titleAccentKey: "onboardingMapAccent",
    subtitleKey: "onboardingMapSub",
    descKey: "onboardingMapDesc",
    ctaKey: "next",
  },
  {
    image: "/images/onboarding-archive.webp",
    titleKey: "onboardingResearch",
    titleAccentKey: "onboardingResearchAccent",
    subtitleKey: "onboardingResearchSub",
    descKey: "onboardingResearchDesc",
    ctaKey: "enterVault",
  },
];

const imageVariants = {
  enter: (dir: number) => ({
    x: dir > 0 ? 180 : -180,
    scale: 0.94,
    opacity: 0,
  }),
  center: {
    x: 0,
    scale: 1,
    opacity: 1,
    transition: { duration: 0.48, ease: LUXURY_EASE },
  },
  exit: (dir: number) => ({
    x: dir > 0 ? -140 : 140,
    scale: 0.96,
    opacity: 0,
    transition: { duration: 0.28, ease: "easeIn" as const },
  }),
};

const textVariants = {
  enter: (dir: number) => ({
    y: 22,
    opacity: 0,
    x: dir > 0 ? 40 : -40,
  }),
  center: {
    y: 0,
    opacity: 1,
    x: 0,
    transition: { duration: 0.42, delay: 0.1, ease: LUXURY_EASE },
  },
  exit: (dir: number) => ({
    y: -12,
    opacity: 0,
    x: dir > 0 ? -24 : 24,
    transition: { duration: 0.22 },
  }),
};

const Onboarding = () => {
  const navigate = useNavigate();
  const { t, dir } = useLanguage();
  const [current, setCurrent] = useState(0);
  const [[page, direction], setPage] = useState([0, 0]);

  const paginate = useCallback(
    (newDir: number) => {
      const nextIndex = current + newDir;
      if (nextIndex < 0 || nextIndex >= slides.length) return;
      setPage([page + newDir, newDir]);
      setCurrent(nextIndex);
    },
    [current, page],
  );

  const finish = () => {
    localStorage.setItem("epigraphi-onboarded", "true");
    navigate("/login", { replace: true });
  };

  const next = () => {
    if (current < slides.length - 1) {
      paginate(1);
    } else {
      finish();
    }
  };

  const prev = () => paginate(-1);

  const slide = slides[current];

  return (
    <div dir={dir} className="relative flex min-h-screen flex-col bg-[#0B0908] overflow-hidden">
      <motion.div
        animate={{ x: current * -60, scale: 1 + current * 0.06 }}
        transition={{ duration: 0.65, ease: "easeOut" }}
        className="absolute top-0 left-1/2 -translate-x-1/2 w-[560px] h-[320px] rounded-full bg-[#D5A644]/[0.1] blur-[120px] pointer-events-none"
        aria-hidden="true"
      />

      <div className="relative z-20 flex items-center justify-between px-6 pt-6 sm:pt-8 max-w-3xl 2xl:max-w-4xl w-full mx-auto">
        <div className="flex items-center gap-2">
          <img
            src="/images/logo-256.webp"
            alt="Epigraphi DZ"
            className="w-7 h-7 rounded-lg border border-[#D5A644]/40 bg-[#1B120D]"
          />
          <span className="font-mono text-[10px] font-semibold tracking-[0.2em] text-[#F3DDAA]/80 uppercase">
            EPIGRAPHI DZ
          </span>
        </div>
        <button
          type="button"
          onClick={finish}
          className="min-h-[40px] px-3 font-mono text-xs font-bold text-[#B5A58E] tracking-[0.2em] hover:text-[#FFD36B] transition-colors"
        >
          SKIP
        </button>
      </div>

      <div className="flex-1 flex flex-col justify-center px-6 py-4 max-w-3xl 2xl:max-w-4xl w-full mx-auto">
        <div className="relative rounded-2xl overflow-hidden mb-6 border border-[#D5A644]/35 bg-[#140E0B] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.86),inset_0_1px_0_rgba(243,221,170,0.16)]">
          <AnimatePresence initial={false} custom={direction} mode="wait">
            <motion.div
              key={`img-${current}`}
              custom={direction}
              variants={imageVariants}
              initial="enter"
              animate="center"
              exit="exit"
              className="relative aspect-[4/3] sm:aspect-[16/10] w-full overflow-hidden"
            >
              <img
                src={slide.image}
                alt={t("onboarding", slide.titleKey)}
                loading="eager"
                decoding="async"
                className="w-full h-full object-cover object-center"
              />
            </motion.div>
          </AnimatePresence>
          <div className="absolute inset-4 viewfinder-overlay opacity-55 pointer-events-none" />
          <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0B0908]/95 via-[#0B0908]/45 to-transparent pointer-events-none" />
        </div>

        {/* Dots */}
        <div className="flex items-center gap-2 mb-5">
          {slides.map((_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Slide ${i + 1}`}
              onClick={() => {
                if (i !== current) {
                  setPage([page + (i - current), i > current ? 1 : -1]);
                  setCurrent(i);
                }
              }}
              className="py-2 focus:outline-none"
            >
              <motion.span
                animate={{
                  width: i === current ? 34 : 10,
                  backgroundColor: i === current ? "#FFD36B" : "rgba(213, 166, 68, 0.28)",
                }}
                transition={{ duration: 0.3, ease: "easeOut" }}
                className="block h-1.5 rounded-full"
              />
            </button>
          ))}
        </div>

        {/* Text with parallax offset */}
        <AnimatePresence initial={false} custom={direction} mode="wait">
          <motion.div
            key={`text-${current}`}
            custom={direction}
            variants={textVariants}
            initial="enter"
            animate="center"
            exit="exit"
          >
            <h2 className="font-display text-2xl sm:text-3xl md:text-4xl font-bold text-[#FFF8E9] leading-tight mb-2">
              {t("onboarding", slide.titleKey)}{" "}
              <span className="gold-text italic">{t("onboarding", slide.titleAccentKey)}</span>
            </h2>
            <p className="font-mono text-xs text-[#D5A644] tracking-[0.15em] uppercase mb-3">
              {t("onboarding", slide.subtitleKey)}
            </p>
            <p className="text-[#B5A58E] text-sm sm:text-base leading-relaxed max-w-2xl">
              {t("onboarding", slide.descKey)}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Bottom controls */}
      <div className="relative z-20 px-6 pb-8 pt-2 space-y-4 max-w-3xl 2xl:max-w-4xl w-full mx-auto">
        <div className="flex items-center gap-4">
          <motion.button
            type="button"
            onClick={next}
            whileTap={{ scale: 0.985 }}
            className="btn-neon flex-1 h-14 flex items-center justify-center gap-3 text-sm sm:text-base font-display"
          >
            <span>{t("onboarding", slide.ctaKey)}</span>
            <ArrowRight className="w-5 h-5 rtl:rotate-180" />
          </motion.button>
        </div>

        <div className="flex items-center justify-between">
          {current > 0 ? (
            <button
              type="button"
              onClick={prev}
              className="min-h-[40px] px-2 font-mono text-xs text-muted-foreground tracking-[0.15em] hover:text-foreground transition-colors"
            >
              BACK
            </button>
          ) : (
            <button
              type="button"
              onClick={finish}
              className="min-h-[40px] px-2 font-mono text-xs text-muted-foreground tracking-[0.15em] hover:text-foreground transition-colors"
            >
              SKIP TO ARCHIVE
            </button>
          )}
          <span className="font-mono text-[10px] text-muted-foreground/55 tracking-wider tabular-nums">
            PHASE {String(current + 1).padStart(2, "0")}/{String(slides.length).padStart(2, "0")}
          </span>
        </div>
      </div>
    </div>
  );
};

export default Onboarding;
