import { useLanguage } from "@/i18n/LanguageContext";
import { Globe, Check } from "lucide-react";
import { useState, useRef, useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { Language } from "@/i18n/translations";

const langs: { code: Language; label: string }[] = [
  { code: "ar", label: "العربية" },
  { code: "en", label: "English" },
  { code: "fr", label: "Français" },
];

const LanguageSwitcher = () => {
  const { lang, setLang } = useLanguage();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-xl bg-[#1B120D]/80 backdrop-blur-xl border border-[#D5A644]/30 text-[#F3DDAA] hover:border-[#FFD36B]/55 hover:text-[#FFF8E9] transition-all text-xs font-bold shadow-[0_6px_16px_rgba(0,0,0,0.35)] active:scale-[0.98]"
      >
        <Globe className="w-3.5 h-3.5 text-[#D5A644]" />
        <span>{langs.find((l) => l.code === lang)?.label}</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.96 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="absolute top-full mt-1.5 end-0 bg-[#1B120D]/95 backdrop-blur-2xl border border-[#D5A644]/35 rounded-xl overflow-hidden shadow-[0_18px_40px_rgba(0,0,0,0.65)] z-50 min-w-[136px] p-1"
          >
            {langs.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => {
                  setLang(l.code);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 rounded-lg text-xs text-start flex items-center justify-between transition-colors ${
                  lang === l.code
                    ? "bg-[#D5A644]/18 text-[#FFD36B] font-bold"
                    : "text-[#FFF8E9]/85 hover:bg-white/[0.05] hover:text-[#FFF8E9]"
                }`}
              >
                <span>{l.label}</span>
                {lang === l.code && <Check className="w-3.5 h-3.5 text-[#FFD36B]" />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default LanguageSwitcher;
