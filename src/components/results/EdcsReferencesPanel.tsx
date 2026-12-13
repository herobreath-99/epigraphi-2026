import { useEffect, useState } from "react";
import {
  Database,
  Search,
  ExternalLink,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  GitCompareArrows,
  BookMarked,
  RefreshCw,
  Globe,
} from "lucide-react";
import {
  fetchExternalSourcesStatus,
  type ExternalSourceStatusEntry,
} from "@/lib/epigraphiApi";
import type {
  EdcsReferenceRecord,
  LocalizedTextBlock,
  MultiSourceMatchRecord,
  SourceReferenceEntry,
  SourceSearchLogEntry,
} from "@/lib/firestoreStore";
import type { Language } from "@/i18n/translations";

interface Props {
  lang: Language;
  activeText: string;
  siteHint?: string;
  edcsReferences: EdcsReferenceRecord[];
  multiSourceMatches?: MultiSourceMatchRecord[];
  sourceSearchLog?: SourceSearchLogEntry[];
  sourceReferences?: SourceReferenceEntry[];
  noConfirmedSourceMatch?: boolean;
  noConfirmedSourceNote?: LocalizedTextBlock;
  structuredReferences?: Array<{
    sourceTitle: string;
    citation: string;
    supportedClaim: string;
    verificationStatus: string;
    url?: string;
  }>;
  legacyReferences?: string[];
  queryingEdcs: boolean;
  onQueryEdcs: (customQuery?: string) => Promise<void>;
  onImportEdcsReading: (record: EdcsReferenceRecord) => void;
}

function statusBadgeStyle(status: string) {
  switch (status) {
    case "ACTIVE":
      return "border-emerald-500/45 bg-emerald-500/15 text-emerald-200";
    case "LIMITED":
      return "border-sky-400/45 bg-sky-500/15 text-sky-200";
    case "ACCESS_RESTRICTED":
      return "border-amber-500/45 bg-amber-500/15 text-amber-200";
    default:
      return "border-rose-500/45 bg-rose-500/15 text-rose-200";
  }
}

export default function EdcsReferencesPanel({
  lang,
  activeText,
  siteHint,
  edcsReferences,
  multiSourceMatches = [],
  sourceSearchLog = [],
  sourceReferences = [],
  noConfirmedSourceMatch,
  noConfirmedSourceNote,
  structuredReferences = [],
  legacyReferences = [],
  queryingEdcs,
  onQueryEdcs,
  onImportEdcsReading,
}: Props) {
  const [customQuery, setCustomQuery] = useState("");
  const [livePortals, setLivePortals] = useState<ExternalSourceStatusEntry[]>([]);
  const [loadingPortals, setLoadingPortals] = useState(false);

  const loadPortals = async (refresh = false) => {
    setLoadingPortals(true);
    try {
      const data = await fetchExternalSourcesStatus(refresh);
      setLivePortals(data.sources);
    } catch {
      // Isolated unit test env without backend server: silently leave livePortals empty
    } finally {
      setLoadingPortals(false);
    }
  };

  useEffect(() => {
    if (typeof window !== "undefined" && typeof fetch === "function") {
      void loadPortals(false);
    }
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void onQueryEdcs(customQuery.trim() || undefined);
  };

  const hasMatches = edcsReferences.length > 0 || multiSourceMatches.length > 0;

  return (
    <div className="space-y-4">
      {/* Live Multi-Source Epigraphic Database Query Box */}
      <div className="epigraphi-glass-gold p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#FFD36B] flex items-center gap-2">
              <Database className="w-4 h-4" />
              <span>
                {lang === "ar"
                  ? "البحث المباشر عبر قواعد النقوش الأثرية (EDCS · EDH · Arachne · Pleiades)"
                  : lang === "fr"
                  ? "Recherche Directe Multi-Corpus (EDCS · EDH · Arachne · Pleiades)"
                  : "Live Multi-Source Epigraphic Search (EDCS · EDH · Arachne · Pleiades)"}
              </span>
            </h3>
            <p className="text-[11px] text-[#B5A58E]">
              {lang === "ar"
                ? "بحث متعدد الاستراتيجيات (النص، الكلمات المفتاحية، الأعلام، المواقع، وأرقام CIL/ILAlg/EDCS/HD). السجلات غير المطابقة تظل غير موثقة."
                : lang === "fr"
                ? "Interrogation multi-stratégies en direct. Aucun identifiant ou lien n'est jamais inventé."
                : "Live multi-strategy corpus search across epigraphic databases. Unmatched inscriptions remain honestly marked Unverified."}
            </p>
          </div>
          <a
            href="https://edcs.hist.uzh.ch/fr/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] text-[#F3DDAA] hover:text-[#FFD36B] inline-flex items-center gap-1 underline"
          >
            <span>edcs.hist.uzh.ch/fr/</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-[#B5A58E] absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={customQuery}
              onChange={(e) => setCustomQuery(e.target.value)}
              placeholder={
                lang === "ar"
                  ? "كلمة مفتاحية، اسم موقع (Thamugadi)، رقم كتالوج (CIL 08)، أو معرف (EDCS-06100609 / HD000480)..."
                  : "Keyword, site (Thamugadi), catalog ID (CIL 08), or EDCS/HD ID..."
              }
              className="w-full h-10 rounded-xl bg-[#0B0908]/90 border border-[#D5A644]/30 ps-8 pe-3 text-xs text-[#FFF8E9] placeholder:text-[#B5A58E]/60 focus:outline-none focus:border-[#FFD36B]"
            />
          </div>
          <button
            type="submit"
            disabled={queryingEdcs || (!customQuery.trim() && !activeText.trim() && !siteHint?.trim())}
            className="gold-cta px-4 h-10 rounded-xl text-xs font-bold flex items-center gap-2 disabled:opacity-50"
          >
            {queryingEdcs ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5" />}
            <span>
              {queryingEdcs
                ? lang === "ar"
                  ? "جاري البحث عبر المصادر..."
                  : "Searching Corpora..."
                : lang === "ar"
                ? "تشغيل البحث الأثري الحي"
                : lang === "fr"
                ? "Interroger les corpus"
                : "Search Live Corpora"}
            </span>
          </button>
        </form>

        {/* Honest No-Confirmed-Match Alert */}
        {noConfirmedSourceMatch && noConfirmedSourceNote && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-950/30 p-3 text-xs text-amber-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <span>{noConfirmedSourceNote[lang] || noConfirmedSourceNote.ar}</span>
          </div>
        )}

        {/* Live Search Matches */}
        {!hasMatches ? (
          <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 p-3.5 flex items-start gap-2.5 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                {lang === "ar"
                  ? "الحالة: غير موثق — لم يتم العثور على تطابق موثق كافٍ في المصادر بعد"
                  : lang === "fr"
                  ? "Statut : Non vérifié — aucune notice vérifiée associée pour l'instant"
                  : "Status: Unverified — No verified corpus match loaded yet"}
              </p>
              <p className="text-[11px] text-amber-200/80 mt-0.5">
                {lang === "ar"
                  ? "اضغط زر البحث أعلاه لاستعلام قواعد EDCS وEDH وArachne الحية. إذا لم تتطابق المصادر، يظل النقش مصنفاً بصدق كغير موثق."
                  : "Run a live query above across EDCS, EDH, and Arachne. Unmatched readings remain honestly flagged Unverified."}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {edcsReferences.map((rec) => {
              const badge =
                rec.verificationStatus === "verified"
                  ? { label: lang === "ar" ? "مطابقة موثقة" : "Verified Match", cls: "border-emerald-500/45 bg-emerald-500/15 text-emerald-200", icon: CheckCircle2 }
                  : rec.verificationStatus === "partial"
                  ? { label: lang === "ar" ? "مطابقة جزئية" : "Partial Match", cls: "border-amber-500/45 bg-amber-500/15 text-amber-200", icon: AlertTriangle }
                  : { label: lang === "ar" ? "شاهد مشابه غير مؤكد" : "Similar Unconfirmed", cls: "border-rose-500/45 bg-rose-500/15 text-rose-200", icon: AlertTriangle };
              const StatusIcon = badge.icon;

              return (
                <div key={`${rec.sourceId || "edcs"}-${rec.edcsId}`} className="rounded-2xl bg-[#0B0908]/90 border border-[#D5A644]/25 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {rec.sourceName && (
                        <span className="px-1.5 py-0.5 rounded bg-[#1B120D] border border-[#D5A644]/30 text-[10px] font-bold text-[#F3DDAA]">
                          {rec.sourceName}
                        </span>
                      )}
                      <span className="font-mono text-xs font-bold text-[#FFD36B]">{rec.edcsId}</span>
                      <span className="text-xs font-semibold text-[#FFF8E9]">{rec.title}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-[#F3DDAA] tabular-nums">{rec.matchScore}% match</span>
                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold inline-flex items-center gap-1 ${badge.cls}`}>
                        <StatusIcon className="w-3 h-3" />
                        <span>{badge.label}</span>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3 text-[11px] text-[#B5A58E]">
                    {rec.place && <span>{lang === "ar" ? "الموقع: " : "Place: "}<strong className="text-[#FFF8E9]">{rec.place}</strong></span>}
                    {rec.province && <span>{lang === "ar" ? "المقاطعة: " : "Province: "}<strong className="text-[#FFF8E9]">{rec.province}</strong></span>}
                    {rec.dating && <span>{lang === "ar" ? "التأريخ: " : "Dating: "}<strong className="font-mono text-[#F3DDAA]">{rec.dating}</strong></span>}
                    {rec.material && <span>{lang === "ar" ? "المادة: " : "Material: "}{rec.material}</span>}
                  </div>

                  {rec.publications.length > 0 && (
                    <p className="font-mono text-[11px] text-[#D5A644]">
                      {rec.publications.join(" • ")}
                    </p>
                  )}

                  <div className="rounded-xl bg-[#1B120D]/80 border border-[#D5A644]/15 p-2.5 font-mono text-[11px] text-[#F1E8D5] max-h-28 overflow-y-auto whitespace-pre-wrap" dir="ltr">
                    {rec.rawText}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <a
                      href={rec.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-[#FFD36B] hover:underline"
                    >
                      <span>{rec.url}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>

                    <button
                      type="button"
                      onClick={() => onImportEdcsReading(rec)}
                      className="px-3 py-1 rounded-lg border border-[#D5A644]/40 bg-[#1B120D] text-[11px] font-bold text-[#F3DDAA] hover:border-[#FFD36B] flex items-center gap-1.5"
                    >
                      <GitCompareArrows className="w-3.5 h-3.5 text-[#FFD36B]" />
                      <span>{lang === "ar" ? "استيراد للمقارنة" : "Import to Comparison"}</span>
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Additional Arachne / Museum Archaeological Parallels */}
            {multiSourceMatches
              .filter((m) => m.sourceId !== "edcs" && m.sourceId !== "edh")
              .slice(0, 4)
              .map((m) => (
                <div key={`${m.sourceId}-${m.recordId}`} className="rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/20 p-3 space-y-1 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#F3DDAA]">
                      [{m.sourceName}] {m.title}
                    </span>
                    <span className="font-mono text-[10px] text-[#B5A58E]">{m.recordId}</span>
                  </div>
                  {m.place && <p className="text-[11px] text-[#B5A58E]">{m.place}</p>}
                  <a href={m.directUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] text-[#FFD36B] hover:underline">
                    <span>{m.directUrl}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* Scan-level Search Log across External Databases */}
      {sourceSearchLog.length > 0 && (
        <div className="epigraphi-glass p-4 sm:p-5 space-y-3">
          <h4 className="text-xs font-bold text-[#F3DDAA] flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#D5A644]" />
            <span>
              {lang === "ar"
                ? "سجل البحث الفعلي عبر قواعد البيانات الأثرية"
                : lang === "fr"
                ? "Journal de recherche sur les bases épigraphiques"
                : "External Corpus Search Execution Log"}
            </span>
          </h4>
          <div className="grid sm:grid-cols-2 gap-2 text-[11px]">
            {sourceSearchLog.map((entry) => (
              <div key={entry.sourceId} className="rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/20 p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#FFF8E9]">{entry.sourceName}</span>
                  <span className={`px-1.5 py-0.5 rounded font-mono text-[10px] border ${statusBadgeStyle(entry.status)}`}>
                    {entry.status}
                  </span>
                </div>
                <div className="text-[#B5A58E] flex flex-wrap gap-2">
                  <span>strategy: <code className="text-[#F3DDAA]">{entry.strategyUsed}</code></span>
                  <span>hits: <strong className="text-[#FFD36B]">{entry.resultsCount}</strong></span>
                  {entry.fromCache && <span className="text-sky-300">(cached)</span>}
                </div>
                {entry.queryTerms.length > 0 && (
                  <p className="font-mono text-[10px] text-[#D5A644] truncate" dir="ltr">
                    q: {entry.queryTerms.join(", ")}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Independent Academic Bibliography & Citations (separate from translations) */}
      {(sourceReferences.length > 0 || structuredReferences.length > 0 || legacyReferences.length > 0) && (
        <div className="epigraphi-glass p-4 sm:p-5 space-y-3">
          <h4 className="text-xs font-bold text-[#F3DDAA] flex items-center gap-2">
            <BookMarked className="w-4 h-4 text-[#D5A644]" />
            <span>
              {lang === "ar"
                ? "قسم المراجع والمصادر العلمية الموثقة"
                : lang === "fr"
                ? "Bibliographie Scientifique & Références"
                : "Independent Academic Bibliography & Citations"}
            </span>
          </h4>

          {sourceReferences.length > 0 ? (
            <div className="space-y-2.5">
              {sourceReferences.map((ref, i) => (
                <div key={i} className="rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/20 p-3 space-y-1 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#F3DDAA]">
                      {ref.sourceName} — {ref.recordTitle}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#1B120D] text-[#B5A58E] border border-[#D5A644]/20">
                        {ref.sourceType}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-mono border ${
                          ref.verificationStatus === "verified"
                            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                            : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                        }`}
                      >
                        {ref.verificationStatus}
                      </span>
                    </div>
                  </div>
                  <p className="text-[#FFF8E9]">{ref.supportedClaim}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#B5A58E]">
                    <span>
                      {lang === "ar" ? "تاريخ الفحص:" : "Access Date:"} <strong className="font-mono">{ref.accessDate}</strong>
                    </span>
                    {ref.directUrl && (
                      <a
                        href={ref.directUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-[#FFD36B] hover:underline"
                      >
                        <span>{ref.directUrl}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : structuredReferences.length > 0 ? (
            <div className="space-y-2.5">
              {structuredReferences.map((r, i) => (
                <div key={i} className="rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/20 p-3 space-y-1 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#F3DDAA]">{r.sourceTitle}</span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-mono border ${
                        r.verificationStatus === "verified"
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                          : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                      }`}
                    >
                      {r.verificationStatus}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-[#B5A58E]">{r.citation}</p>
                  <p className="text-[#FFF8E9]">{r.supportedClaim}</p>
                  {r.url && (
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-[#D5A644] hover:underline"
                    >
                      <span>{r.url}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-1.5">
              {legacyReferences.map((r, i) => (
                <div key={i} className="rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/15 px-3 py-2 font-mono text-xs text-[#F1E8D5]">
                  {r}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Live 10-Portal Connectivity Status Matrix */}
      <div className="epigraphi-glass p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold text-[#F3DDAA] flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#D5A644]" />
            <span>
              {lang === "ar"
                ? "حالة البوابات الإبيغرافية العالمية (فحص حي تلقائي)"
                : lang === "fr"
                ? "Statut en direct des 10 portails épigraphiques"
                : "Live Connectivity Status of External Epigraphic Portals"}
            </span>
          </h4>
          <button
            type="button"
            disabled={loadingPortals}
            onClick={() => loadPortals(true)}
            className="inline-flex items-center gap-1 text-[11px] text-[#FFD36B] hover:underline disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${loadingPortals ? "animate-spin" : ""}`} />
            <span>{lang === "ar" ? "تحديث الحالة" : "Refresh"}</span>
          </button>
        </div>

        {livePortals.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {livePortals.map((portal) => (
              <div
                key={portal.sourceId}
                className="rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/20 p-3 flex flex-col justify-between gap-1.5"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-bold text-[#F3DDAA]">{portal.name}</span>
                    <span className={`px-1.5 py-0.5 rounded font-mono text-[10px] border ${statusBadgeStyle(portal.status)}`}>
                      {portal.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#B5A58E] leading-relaxed">
                    {lang === "ar" ? portal.noteAr : lang === "fr" ? portal.noteFr : portal.noteEn}
                  </p>
                </div>
                <div className="flex items-center justify-between text-[10px] text-[#B5A58E]">
                  <a
                    href={portal.portalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#FFD36B] hover:underline truncate"
                  >
                    <span className="truncate">{portal.portalUrl}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                  {portal.latencyMs !== null && <span className="font-mono shrink-0">{portal.latencyMs}ms</span>}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-[#B5A58E]">
            {loadingPortals
              ? lang === "ar"
                ? "جاري فحص حالة البوابات..."
                : "Checking portal availability..."
              : lang === "ar"
              ? "اضغط «تحديث الحالة» لفحص توافر قواعد EDCS وEDH وArachne وPleiades وTrismegistos الحية."
              : "Click Refresh to inspect live status of EDCS, EDH, Arachne, Pleiades, Trismegistos, PHI, EAGLE, IRT, and EDR."}
          </p>
        )}
      </div>

      {/* Curated Academic Epigraphy Guides & Directory */}
      <div className="epigraphi-glass p-4 sm:p-5 space-y-3">
        <h4 className="text-xs font-bold text-[#F3DDAA] flex items-center gap-2">
          <BookMarked className="w-4 h-4 text-[#D5A644]" />
          <span>
            {lang === "ar"
              ? "دليل البوابات الأكاديمية المعتمدة في الإبيغرافيا"
              : lang === "fr"
              ? "Répertoire des Portails Académiques d'Épigraphie"
              : "Academic Epigraphy Research Guides & Portals"}
          </span>
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {[
            {
              name: "Harvard Library — InterLibros Epigraphy",
              url: "https://guides.library.harvard.edu/epigraphy",
              status: "ACTIVE",
              note: "Harvard research directory for Latin, Greek, and North African inscriptions.",
            },
            {
              name: "Princeton University — Epigraphy LibGuide",
              url: "https://libguides.princeton.edu/c.php?g=84162",
              status: "ACTIVE",
              note: "Index of CIL, AE, IRT, and epigraphic palaeography corpora.",
            },
            {
              name: "American Academy in Rome — Research Databases",
              url: "https://www.aarome.org/research/epigraphy",
              status: "ACTIVE",
              note: "Roman & Mediterranean epigraphic squeeze archives and scholarly guides.",
            },
            {
              name: "Mnamon (Scuola Normale Superiore)",
              url: "https://mnamon.sns.it/",
              status: "ACTIVE",
              note: "Ancient Mediterranean writing systems (Punic, Libyco-Berber, Greek, Latin).",
            },
            {
              name: "EAGLE Europeana Network",
              url: "https://www.eagle-network.eu/",
              status: "UNAVAILABLE",
              note: "Federated portal currently unavailable / restricted for automated queries.",
            },
          ].map((portal) => (
            <div
              key={portal.name}
              className="rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/20 p-3 flex flex-col justify-between gap-1.5"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-bold text-[#F3DDAA]">{portal.name}</span>
                  <span className={`px-1.5 py-0.5 rounded font-mono text-[10px] border ${statusBadgeStyle(portal.status)}`}>
                    {portal.status}
                  </span>
                </div>
                <p className="text-[11px] text-[#B5A58E]">{portal.note}</p>
              </div>
              <a
                href={portal.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[10px] text-[#FFD36B] hover:underline truncate"
              >
                <span className="truncate">{portal.url}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
