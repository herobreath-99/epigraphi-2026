import { useNavigate, useParams, useLocation } from "react-router-dom";
import { ArrowLeft, Scale, ShieldCheck } from "lucide-react";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { useLanguage } from "@/i18n/LanguageContext";
import { getLegalDocument, LEGAL_DOCUMENTS, type LegalDocSlug } from "@/lib/legalDocuments";

export default function LegalPage() {
  const { docSlug } = useParams<{ docSlug?: string }>();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { lang, dir } = useLanguage();

  const resolvedSlug: LegalDocSlug =
    pathname === "/privacy"
      ? "privacy"
      : pathname === "/terms"
      ? "terms"
      : (getLegalDocument(docSlug).slug);

  const activeDoc = getLegalDocument(resolvedSlug);
  const activeSections = activeDoc.sections[lang] ?? activeDoc.sections.en;

  return (
    <div dir={dir} className="min-h-screen bg-transparent text-[#FFF8E9] flex flex-col">
      <header className="sticky top-0 z-20 border-b border-[#D5A644]/22 bg-[#0B0908]/90 backdrop-blur-2xl px-4 sm:px-8 h-16 flex items-center justify-between">
        <button type="button" onClick={() => navigate("/")} className="flex items-center gap-2.5 min-w-0">
          <picture className="shrink-0">
            <source type="image/webp" srcSet="/images/logo-256.webp 1x, /images/logo-384.webp 2x" />
            <img src="/images/logo-256.webp" alt="Epigraphi DZ" className="w-8 h-8 rounded-lg border border-[#D5A644]/45 bg-[#1B120D]" />
          </picture>
          <span className="font-display font-bold gold-text tracking-wider truncate">EPIGRAPHI DZ · GOVERNANCE</span>
        </button>
        <div className="flex items-center gap-2 shrink-0">
          <LanguageSwitcher />
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#D5A644]/32 bg-[#1B120D]/80 hover:border-[#FFD36B]/55 hover:text-[#FFF8E9] text-xs text-[#F3DDAA] inline-flex items-center gap-1.5 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
            <span>{lang === "ar" ? "رجوع" : "Back"}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl min-[1920px]:max-w-7xl w-full mx-auto px-4 sm:px-8 py-8 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sidebar Document Index */}
        <aside className="lg:col-span-4 space-y-2">
          <div className="epigraphi-glass p-4 rounded-2xl space-y-2">
            <div className="flex items-center gap-2 text-xs font-mono text-[#FFD36B] uppercase pb-2 border-b border-[#D5A644]/15">
              <Scale className="w-4 h-4" />
              <span>{lang === "ar" ? "الوثائق القانونية والحوكمة" : "Legal & Governance Docs"}</span>
            </div>
            <nav className="space-y-1">
              {LEGAL_DOCUMENTS.map((docItem) => {
                const isActive = docItem.slug === activeDoc.slug;
                return (
                  <button
                    key={docItem.slug}
                    type="button"
                    onClick={() => navigate(`/legal/${docItem.slug}`)}
                    className={`w-full text-start px-3 py-2 rounded-xl text-xs transition-colors ${
                      isActive
                        ? "gold-cta text-[#0B0908] font-bold"
                        : "text-[#B5A58E] hover:text-[#FFF8E9] hover:bg-[#D5A644]/10"
                    }`}
                  >
                    {docItem.title[lang]}
                  </button>
                );
              })}
            </nav>
          </div>
        </aside>

        {/* Active Legal Document Reader */}
        <article className="lg:col-span-8 space-y-5">
          <div className="epigraphi-glass-gold p-6 rounded-2xl space-y-2">
            <div className="flex items-center justify-between text-[11px] font-mono text-[#FFD36B]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                <span>EPIGRAPHI DZ TRANSPARENCY RECORD</span>
              </span>
              <span dir="ltr">REV {activeDoc.updatedLabel}</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-[#FFF8E9]">{activeDoc.title[lang]}</h1>
          </div>

          <div className="space-y-4">
            {activeSections.map((sec) => (
              <section key={sec.heading} className="epigraphi-glass p-5 rounded-2xl space-y-2">
                <h2 className="text-sm font-bold text-[#F3DDAA]">{sec.heading}</h2>
                <p className="text-sm text-[#FFF8E9]/90 leading-relaxed">{sec.body}</p>
              </section>
            ))}
          </div>

          <div className="epigraphi-glass p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs text-[#B5A58E]">
            <span>
              {lang === "ar"
                ? "تمت صياغة هذه البنود بناءً على سلوك التطبيق الفعلي دون ادعاءات وهمية."
                : "Drafted strictly to match verified technical behaviors inside Epigraphi DZ."}
            </span>
          </div>
        </article>
      </main>
    </div>
  );
}
