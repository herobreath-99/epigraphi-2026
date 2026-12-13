import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { MapPin, ChevronUp, ChevronDown, Navigation, Compass, X } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import type { Site, Landmark } from "@/data/sites";

interface SiteContextOverlayProps {
  site: Site;
  distance: number;
  nearestLandmark: Landmark | null;
  landmarkDistance: number | null;
  onDismiss: () => void;
}

const SiteContextOverlay = ({ site, distance, nearestLandmark, landmarkDistance, onDismiss }: SiteContextOverlayProps) => {
  const { lang, t } = useLanguage();
  const [expanded, setExpanded] = useState(false);

  const siteName = lang === "ar" ? site.name : site.nameEn;
  const siteDesc = lang === "fr" ? site.descFr : lang === "en" ? site.descEn : site.desc;

  const getLmName = (lm: Landmark) => lang === "fr" ? lm.nameFr : lang === "en" ? lm.nameEn : lm.nameAr;
  const getLmDesc = (lm: Landmark) => lang === "fr" ? lm.descFr : lang === "en" ? lm.descEn : lm.descAr;

  return (
    <div className="absolute top-16 left-3 right-3 z-30" dir={lang === "ar" ? "rtl" : "ltr"}>
      {/* Site banner */}
      <motion.div
        initial={{ opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="epigraphi-glass-gold rounded-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center gap-3 p-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#D5A644]/25 to-[#A87532]/15 border border-[#D5A644]/35 flex items-center justify-center shrink-0">
            <MapPin className="w-5 h-5 text-[#FFD36B]" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[9px] font-bold uppercase tracking-wider text-[#FFD36B] bg-[#302014]/80 border border-[#D5A644]/30 px-2 py-0.5 rounded-md">
                {t("scanner", "fieldGuide")}
              </span>
              <span className="text-[10px] font-mono text-[#B5A58E] tabular-nums">
                {distance < 1000 ? `${distance}m` : `${(distance / 1000).toFixed(1)}km`}
              </span>
            </div>
            <h3 className="text-sm font-bold text-[#FFF8E9] truncate font-display">{siteName}</h3>
            <p className="text-[10px] text-[#B5A58E] truncate">{siteDesc}</p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setExpanded(!expanded)}
              className="p-1.5 rounded-lg hover:bg-[#302014]/70 text-[#F3DDAA] transition-colors"
            >
              {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="p-1.5 rounded-lg hover:bg-[#302014]/70 text-[#B5A58E] hover:text-[#FFF8E9] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Type badge */}
        <div className="px-3 pb-2.5 flex flex-wrap gap-2">
          <span className="text-[9px] bg-[#0B0908]/75 border border-[#D5A644]/20 text-[#F3DDAA] px-2 py-0.5 rounded-md font-semibold">
            {site.type}
          </span>
          <span className="text-[9px] bg-[#0B0908]/75 border border-[#D5A644]/20 text-[#B5A58E] px-2 py-0.5 rounded-md font-semibold">
            {site.count}+ {t("common", "inscription")}
          </span>
        </div>

        {/* Expanded: Landmarks list */}
        <AnimatePresence>
          {expanded && site.landmarks.length > 0 && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="border-t border-[#D5A644]/20 overflow-hidden"
            >
              <div className="p-3 space-y-2 max-h-60 overflow-y-auto">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#FFD36B] flex items-center gap-1">
                  <Compass className="w-3 h-3" />
                  {t("scanner", "landmarks")} ({site.landmarks.length})
                </p>
                {site.landmarks.map((lm) => (
                  <div key={lm.id} className="bg-[#0B0908]/70 border border-[#D5A644]/15 rounded-xl p-2.5 flex gap-2.5">
                    <span className="text-lg shrink-0">{lm.icon}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-[#FFF8E9]">{getLmName(lm)}</p>
                      {lm.era && <p className="text-[9px] text-[#FFD36B] font-bold">{lm.era}</p>}
                      <p className="text-[10px] text-[#B5A58E] leading-relaxed line-clamp-2">{getLmDesc(lm)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Nearest landmark indicator */}
      <AnimatePresence>
        {nearestLandmark && !expanded && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="mt-2 epigraphi-glass rounded-xl p-3 flex items-center gap-3"
          >
            <span className="text-xl">{nearestLandmark.icon}</span>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <Navigation className="w-3 h-3 text-[#FFD36B]" />
                <span className="text-[10px] text-[#FFD36B] font-bold uppercase">
                  {t("scanner", "nearestLandmark")}
                </span>
              </div>
              <p className="text-xs font-bold text-[#FFF8E9] truncate">{getLmName(nearestLandmark)}</p>
              {nearestLandmark.era && <p className="text-[9px] text-[#B5A58E]">{nearestLandmark.era}</p>}
            </div>
            <div className="text-end shrink-0">
              <p className="text-sm font-mono font-bold text-[#FFD36B] tabular-nums">
                {landmarkDistance != null && landmarkDistance < 1000
                  ? `${landmarkDistance}m`
                  : landmarkDistance != null
                    ? `${(landmarkDistance / 1000).toFixed(1)}km`
                    : "—"}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default SiteContextOverlay;
