import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Home,
  FlaskConical,
  SlidersHorizontal,
  ScanText,
  GitCompare,
  FolderKanban,
  BookOpen,
  MapPin,
  Compass,
  Bot,
  Users,
  Settings,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Scale,
  ShieldCheck,
  Crown,
  CalendarClock,
  CreditCard,
  User,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { checkIsAdmin } from "@/lib/firestoreStore";
import { getBillingOverview, type EntitlementOverviewDTO } from "@/lib/phase10BillingClient";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import BottomNav from "@/components/BottomNav";
import FloatingAssistant from "@/components/assistant/FloatingAssistant";
import NotificationsMenu from "@/components/community/NotificationsMenu";
import { PageTransition, LUXURY_EASE } from "@/components/layout/PageTransition";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

interface AppShellProps {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  headerActions?: ReactNode;
  hideFloatingAssistant?: boolean;
  activeScanContext?: Record<string, unknown> | null;
}

const navGroups = [
  {
    groupKey: "groupCore",
    items: [
      { id: "home", icon: Home, labelKey: "home", path: "/dashboard", matches: ["/dashboard"] },
      { id: "lab", icon: FlaskConical, labelKey: "lab", path: "/scanner", matches: ["/scanner"] },
      { id: "enhance", icon: SlidersHorizontal, labelKey: "enhance", path: "/enhance", matches: ["/enhance"] },
      { id: "analysis", icon: ScanText, labelKey: "analysis", path: "/results", matches: ["/results"] },
      { id: "compare", icon: GitCompare, labelKey: "compare", path: "/compare", matches: ["/compare"] },
    ],
  },
  {
    groupKey: "groupArchive",
    items: [
      { id: "research", icon: FolderKanban, labelKey: "research", path: "/research", matches: ["/research"] },
      { id: "library", icon: BookOpen, labelKey: "library", path: "/library", matches: ["/library", "/history"] },
      { id: "map", icon: MapPin, labelKey: "map", path: "/map", matches: ["/map"] },
      { id: "field", icon: Compass, labelKey: "fieldExplorer", path: "/field-explorer", matches: ["/field-explorer", "/sites", "/passport"] },
      { id: "assistant", icon: Bot, labelKey: "assistant", path: "/assistant", matches: ["/assistant"] },
      { id: "community", icon: Users, labelKey: "community", path: "/community", matches: ["/community"] },
    ],
  },
  {
    groupKey: "groupAccount",
    items: [
      { id: "subscriptions", icon: Crown, labelKey: "subscriptions", path: "/subscriptions", matches: ["/subscriptions", "/checkout", "/payments"] },
      { id: "mySubscription", icon: CalendarClock, labelKey: "mySubscription", path: "/my-subscription", matches: ["/my-subscription"] },
      { id: "settings", icon: Settings, labelKey: "settings", path: "/settings", matches: ["/settings"] },
      { id: "legal", icon: Scale, labelKey: "legal", path: "/legal", matches: ["/legal", "/privacy", "/terms"] },
    ],
  },
];

const AppShell = ({
  children,
  title,
  subtitle,
  headerActions,
  hideFloatingAssistant = false,
  activeScanContext = null,
}: AppShellProps) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user } = useAuth();
  const { t, dir, lang } = useLanguage();
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [billingOverview, setBillingOverview] = useState<EntitlementOverviewDTO | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (!user?.uid) return;
    checkIsAdmin({ uid: user.uid, email: user.email }).then(setIsAdmin).catch(() => setIsAdmin(false));
    getBillingOverview()
      .then((ov) => setBillingOverview(ov))
      .catch(() => {});
  }, [user?.uid, user?.email, pathname]);

  const entitlementDisplayCount = billingOverview
    ? (billingOverview.activeSubscription?.currentPeriod?.quotaRemaining ?? 0) +
      billingOverview.freeTrial.remainingFreeTranslations
    : null;

  const isPathActive = (matches: string[]) =>
    matches.some((m) => pathname === m || pathname.startsWith(m + "/"));

  const NavItemsList = ({
    compact = false,
    onNavigate,
    layoutPrefix = "sidebar",
  }: {
    compact?: boolean;
    onNavigate?: () => void;
    layoutPrefix?: string;
  }) => (
    <div className="space-y-5">
      {navGroups.map((group) => (
        <div key={group.groupKey} className="space-y-1">
          {!compact && (
            <p className="px-3 text-[10px] font-mono font-semibold uppercase tracking-[0.16em] text-[#B5A58E]/70">
              {t("nav", group.groupKey)}
            </p>
          )}
          <div className="space-y-1">
            {group.items.map((item) => {
              const active = isPathActive(item.matches);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    navigate(item.path);
                    onNavigate?.();
                  }}
                  title={compact ? t("nav", item.labelKey) : undefined}
                  className={`relative w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200 ${
                    compact ? "justify-center" : ""
                  } ${
                    active
                      ? "text-[#FFF8E9]"
                      : "text-[#B5A58E] hover:text-[#FFF8E9] hover:bg-[#D5A644]/[0.08]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={`${layoutPrefix}-nav-active`}
                      transition={{ duration: 0.2, ease: LUXURY_EASE }}
                      className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#D5A644]/22 via-[#302014]/45 to-transparent border border-[#D5A644]/42"
                      aria-hidden="true"
                    />
                  )}
                  <item.icon
                    className={`relative z-10 w-[17px] h-[17px] shrink-0 transition-colors ${
                      active ? "text-[#FFD36B]" : ""
                    }`}
                  />
                  {!compact && <span className="relative z-10 truncate">{t("nav", item.labelKey)}</span>}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {isAdmin && (
        <div className="pt-1 space-y-1 border-t border-[#D5A644]/15">
          <button
            type="button"
            onClick={() => {
              navigate("/admin/billing");
              onNavigate?.();
            }}
            className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
              compact ? "justify-center" : ""
            } ${
              pathname === "/admin/billing"
                ? "text-[#FFD36B] bg-[#D5A644]/15 border border-[#D5A644]/40"
                : "text-amber-300/85 hover:text-[#FFD36B] hover:bg-[#D5A644]/[0.08]"
            }`}
          >
            <CreditCard className="w-4 h-4 shrink-0" />
            {!compact && <span className="truncate">{t("nav", "adminBilling")}</span>}
          </button>
          <button
            type="button"
            onClick={() => {
              navigate("/admin/launch");
              onNavigate?.();
            }}
            className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
              compact ? "justify-center" : ""
            } ${
              pathname === "/admin/launch"
                ? "text-[#FFD36B] bg-[#D5A644]/15 border border-[#D5A644]/40"
                : "text-amber-300/85 hover:text-[#FFD36B] hover:bg-[#D5A644]/[0.08]"
            }`}
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            {!compact && <span className="truncate">{t("nav", "launchAudit")}</span>}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div dir={dir} className="relative min-h-screen flex bg-transparent text-[#FFF8E9] overflow-x-hidden">
      {/* Subtle Ambient Gold Atlas Glow */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden" aria-hidden="true">
        <div className="hidden sm:block absolute -top-28 start-1/3 w-[520px] h-[360px] rounded-full bg-[#D5A644]/[0.06] blur-[125px]" />
      </div>

      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex flex-col sticky top-0 h-screen shrink-0 border-e border-[#D5A644]/20 bg-gradient-to-b from-[#1B120D]/95 via-[#140E0B]/96 to-[#0B0908]/98 backdrop-blur-2xl transition-all duration-200 z-30 shadow-[6px_0_32px_rgba(0,0,0,0.48)] ${
          collapsed ? "w-[78px]" : "w-[264px]"
        }`}
      >
        <div className="flex items-center justify-between px-4 h-16 border-b border-[#D5A644]/18">
          <button
            type="button"
            onClick={() => navigate("/dashboard")}
            className="flex items-center gap-2.5 min-w-0 text-start group"
          >
            <picture className="shrink-0">
              <source
                type="image/webp"
                srcSet="/images/logo-256.webp 1x, /images/logo-384.webp 2x, /images/logo-512.webp 3x"
              />
              <img
                src="/images/logo-256.webp"
                alt="Epigraphi DZ"
                width={36}
                height={36}
                loading="eager"
                decoding="async"
                className="w-9 h-9 rounded-xl border border-[#D5A644]/50 object-contain shrink-0 bg-[#1B120D] shadow-[0_4px_14px_rgba(213,166,68,0.18)]"
              />
            </picture>
            {!collapsed && (
              <div className="min-w-0">
                <p className="font-display text-sm font-bold tracking-wider gold-text truncate">EPIGRAPHI DZ</p>
                <p className="text-[10px] text-[#B5A58E] truncate">{t("common", "appTagline")}</p>
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label="Toggle sidebar"
            className="p-1.5 rounded-lg text-[#B5A58E] hover:text-[#FFD36B] hover:bg-[#D5A644]/10 transition-colors"
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4">
          <NavItemsList compact={collapsed} layoutPrefix="desktop-sidebar" />
        </div>

        <div className="p-3 border-t border-[#D5A644]/18 space-y-2.5 bg-[#0E0A08]/90">
          <button
            type="button"
            onClick={() => navigate("/my-subscription")}
            className={`w-full flex items-center gap-2.5 rounded-xl border border-[#D5A644]/28 bg-gradient-to-r from-[#302014]/75 to-[#1B120D]/90 px-3 py-2 text-start hover:border-[#FFD36B]/55 transition-all ${
              collapsed ? "justify-center px-2" : "justify-between"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Crown className="w-4 h-4 text-[#FFD36B] shrink-0" />
              {!collapsed && (
                <span className="text-xs text-[#F3DDAA] truncate">{t("dashboard", "walletCredits")}</span>
              )}
            </div>
            {!collapsed && (
              <span className="font-mono text-sm font-bold text-[#FFD36B] tabular-nums">
                {entitlementDisplayCount !== null ? entitlementDisplayCount : "—"}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => navigate("/settings")}
            className={`w-full flex items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-[#D5A644]/[0.08] transition-colors ${
              collapsed ? "justify-center" : ""
            }`}
          >
            <div className="w-8 h-8 rounded-full border border-[#D5A644]/50 bg-[#1B120D] overflow-hidden flex items-center justify-center shrink-0">
              {user?.photoURL ? (
                <img src={user.photoURL} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
              ) : (
                <User className="w-4 h-4 text-[#FFD36B]" />
              )}
            </div>
            {!collapsed && (
              <div className="min-w-0 text-start">
                <p className="text-xs font-semibold text-[#FFF8E9] truncate">
                  {user?.displayName || user?.email?.split("@")[0] || "Researcher"}
                </p>
                <p className="text-[10px] text-[#B5A58E] truncate font-mono">{user?.email || ""}</p>
              </div>
            )}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-14 border-b border-[#D5A644]/20 bg-[#0B0908]/88 backdrop-blur-2xl px-3 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
              <SheetTrigger asChild>
                <button
                  type="button"
                  aria-label="Open navigation menu"
                  className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#FFD36B] hover:bg-[#D5A644]/10 transition-all"
                >
                  <Menu className="w-5 h-5" />
                </button>
              </SheetTrigger>
              <SheetContent
                side={dir === "rtl" ? "right" : "left"}
                className="w-[290px] flex flex-col border-[#D5A644]/25 bg-[#1B120D]/96 backdrop-blur-2xl"
              >
                <SheetHeader className="border-b border-[#D5A644]/20 pb-3 text-start">
                  <SheetTitle className="flex items-center gap-2.5 gold-text font-display">
                    <img src="/images/logo-256.webp" alt="" className="w-8 h-8 rounded-lg border border-[#D5A644]/40 bg-[#1B120D]" />
                    <span>EPIGRAPHI DZ</span>
                  </SheetTitle>
                </SheetHeader>
                <div className="flex-1 overflow-y-auto py-4">
                  <NavItemsList layoutPrefix="mobile-drawer" onNavigate={() => setDrawerOpen(false)} />
                </div>
                <div className="pt-3 border-t border-[#D5A644]/20 flex items-center justify-between text-xs">
                  <span className="text-[#B5A58E]">{t("dashboard", "walletCredits")}</span>
                  <span className="font-mono font-bold text-[#FFD36B] tabular-nums">
                    {entitlementDisplayCount !== null ? entitlementDisplayCount : "—"}
                  </span>
                </div>
              </SheetContent>
            </Sheet>

            <div className="flex items-center gap-2 min-w-0">
              <img
                src="/images/logo-256.webp"
                alt=""
                className="lg:hidden w-7 h-7 rounded-lg border border-[#D5A644]/35 shrink-0 bg-[#1B120D]"
              />
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-bold text-[#FFF8E9] truncate">
                  {title || "EPIGRAPHI DZ"}
                </h1>
                {subtitle && <p className="hidden sm:block text-[11px] text-[#B5A58E] truncate">{subtitle}</p>}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerActions}
            <button
              type="button"
              onClick={() => navigate("/library")}
              className="hidden sm:flex items-center gap-1.5 rounded-xl border border-[#D5A644]/25 bg-[#1B120D]/85 px-3 py-1.5 text-xs text-[#B5A58E] hover:text-[#FFF8E9] hover:border-[#FFD36B]/50 transition-all"
            >
              <Search className="w-3.5 h-3.5 text-[#D5A644]" />
              <span>{t("common", "search")}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/my-subscription")}
              className="flex items-center gap-1.5 rounded-xl border border-[#D5A644]/32 bg-gradient-to-r from-[#302014]/80 to-[#1B120D]/90 px-2.5 py-1.5 text-xs font-mono font-semibold text-[#FFD36B] hover:border-[#FFD36B]/58 tabular-nums transition-all"
              title={lang === "ar" ? "الحصة المتاحة في اشتراكك" : lang === "fr" ? "Quota de traductions disponible" : "Available Translation Quota"}
            >
              <Crown className="w-3.5 h-3.5 text-[#FFD36B]" />
              <span>{entitlementDisplayCount !== null ? entitlementDisplayCount : "—"}</span>
            </button>
            <NotificationsMenu />
            <LanguageSwitcher />
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl min-[1920px]:max-w-[1520px] min-[2560px]:max-w-[1720px] mx-auto px-3 sm:px-6 lg:px-8 3xl:px-12 py-5 pb-28 lg:pb-10">
          <PageTransition routeKey={pathname}>{children}</PageTransition>
        </main>
      </div>

      <BottomNav />

      {!hideFloatingAssistant && <FloatingAssistant activeScanContext={activeScanContext} />}
    </div>
  );
};

export default AppShell;
