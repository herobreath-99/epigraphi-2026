import { useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { Home, FlaskConical, BookOpen, MapPin, Crown } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageContext";
import { LUXURY_EASE } from "@/components/layout/PageTransition";

interface BottomNavProps {
  active?: string;
}

const navItems = [
  { id: "home", icon: Home, labelKey: "home", path: "/dashboard", matches: ["/dashboard"] },
  { id: "lab", icon: FlaskConical, labelKey: "scan", path: "/scanner", matches: ["/scanner", "/enhance", "/results"] },
  { id: "library", icon: BookOpen, labelKey: "history", path: "/library", matches: ["/library", "/history", "/research"] },
  { id: "map", icon: MapPin, labelKey: "map", path: "/map", matches: ["/map"] },
  { id: "subscriptions", icon: Crown, labelKey: "subscriptions", path: "/subscriptions", matches: ["/subscriptions", "/my-subscription", "/checkout", "/payments"] },
];

const BottomNav = ({ active }: BottomNavProps) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { t, dir } = useLanguage();

  return (
    <div
      dir={dir}
      className="lg:hidden fixed inset-x-3 bottom-[max(0.6rem,env(safe-area-inset-bottom))] z-40 pointer-events-none flex justify-center"
    >
      <nav
        aria-label="Mobile navigation"
        className="pointer-events-auto w-full max-w-lg rounded-2xl border border-[#D5A644]/35 bg-gradient-to-b from-[#1F150F]/95 to-[#0D0A08]/96 backdrop-blur-2xl px-1.5 py-1 shadow-[0_20px_44px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(243,221,170,0.18)]"
      >
        <div className="grid grid-cols-5 items-center gap-0.5">
          {navItems.map((item) => {
            const isActive =
              active === item.id ||
              item.matches.some((m) => pathname === m || pathname.startsWith(m + "/"));

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.path)}
                className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-1 transition-colors duration-200 ${
                  isActive ? "text-[#FFD36B]" : "text-[#B5A58E] hover:text-[#FFF8E9]"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="mobile-bottom-nav-pill"
                    transition={{ duration: 0.22, ease: LUXURY_EASE }}
                    className="absolute inset-0.5 rounded-xl bg-gradient-to-b from-[#D5A644]/22 to-[#302014]/30 border border-[#D5A644]/40"
                    aria-hidden="true"
                  />
                )}
                <item.icon
                  className={`relative z-10 w-[19px] h-[19px] transition-transform duration-200 ${
                    isActive ? "text-[#FFD36B]" : ""
                  }`}
                />
                <span className="relative z-10 text-[10px] font-semibold leading-none truncate max-w-full">
                  {t("nav", item.labelKey)}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};

export default BottomNav;
