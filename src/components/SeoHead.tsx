import { useEffect } from "react";
import { useLocation } from "react-router-dom";

const PRIVATE_PREFIXES = [
  "/dashboard",
  "/scanner",
  "/enhance",
  "/results",
  "/compare",
  "/research",
  "/library",
  "/history",
  "/settings",
  "/wallet",
  "/assistant",
  "/field-explorer",
  "/passport",
  "/community/profile",
  "/community/groups",
  "/admin",
  "/login",
  "/reset-password",
];

const ROUTE_TITLES: Array<{ prefix: string; title: string; description: string }> = [
  {
    prefix: "/legal",
    title: "Legal & Scientific Governance | Epigraphi DZ",
    description: "Privacy Policy, Terms of Use, AI Epigraphic Disclaimer, and Data Retention Policy for Epigraphi DZ.",
  },
  {
    prefix: "/privacy",
    title: "Privacy Policy | Epigraphi DZ",
    description: "Privacy policy and real data processing disclosures for Epigraphi DZ.",
  },
  {
    prefix: "/terms",
    title: "Terms of Use | Epigraphi DZ",
    description: "Terms of use, manual CCP verification disclosure, and archaeological stewardship rules for Epigraphi DZ.",
  },
  {
    prefix: "/admin/launch",
    title: "Launch Readiness Audit | Epigraphi DZ Admin",
    description: "Administrative production readiness, security, backup, and release-gate console.",
  },
  {
    prefix: "/dashboard",
    title: "Research Dashboard | Epigraphi DZ",
    description: "Personal Algerian epigraphic research overview and laboratory workspace.",
  },
  {
    prefix: "/scanner",
    title: "Inscription Lab | Epigraphi DZ",
    description: "AI vision OCR, line segmentation, and epigraphic surface inspection.",
  },
  {
    prefix: "/compare",
    title: "Comparative Epigraphy Lab | Epigraphi DZ",
    description: "Visual, textual, and paleographic multi-inscription comparison workspace.",
  },
  {
    prefix: "/map",
    title: "Algerian Archaeological Atlas | Epigraphi DZ",
    description: "Interactive archaeological atlas of Algerian epigraphic heritage sites.",
  },
];

export default function SeoHead() {
  const { pathname } = useLocation();

  useEffect(() => {
    const matched = ROUTE_TITLES.find((r) => pathname === r.prefix || pathname.startsWith(`${r.prefix}/`));
    const defaultTitle = "Epigraphi Dz - حيث تنطق الحجارة بالتاريخ";
    const defaultDesc =
      "منصة Epigraphi DZ لعلم النقوش الأثرية الجزائرية — مختبر تحليل، ترجمة علمية، أطلس أثري، ومجتمع بحثي.";

    document.title = matched ? matched.title : defaultTitle;

    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) {
      descMeta.setAttribute("content", matched ? matched.description : defaultDesc);
    }

    const isPrivate = PRIVATE_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    );

    let robotsMeta = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (!robotsMeta) {
      robotsMeta = document.createElement("meta");
      robotsMeta.name = "robots";
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.content = isPrivate ? "noindex, nofollow" : "index, follow";
  }, [pathname]);

  return null;
}
