import { useEffect, useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  BookOpen,
  Search,
  Trash2,
  Trash,
  Loader2,
  SlidersHorizontal,
  FolderKanban,
  ChevronLeft,
  ChevronRight,
  FlaskConical,
  X,
  BadgeCheck,
} from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import { SectionFadeIn } from "@/components/layout/PageTransition";
import ProgressiveImage from "@/components/ui/ProgressiveImage";
import { findCoordsForScan } from "@/data/sites";
import {
  buildDigitalPassportFromScan,
  deleteAllUserScans,
  deleteUserScan,
  listUserScans,
  type ScanRecord,
} from "@/lib/firestoreStore";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const PAGE_SIZE = 9;

const Library = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, dir, lang } = useLanguage();

  const [scans, setScans] = useState<ScanRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [scriptFilter, setScriptFilter] = useState("all");
  const [siteFilter, setSiteFilter] = useState("all");
  const [reliabilityFilter, setReliabilityFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    listUserScans(user.id)
      .then((data) => {
        if (!cancelled) setScans(data);
      })
      .catch((err) => console.error("Library fetch error:", err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const scriptOptions = useMemo(
    () => Array.from(new Set(scans.map((s) => s.script_type || s.analysis?.writingSystem).filter(Boolean))) as string[],
    [scans],
  );
  const siteOptions = useMemo(
    () => Array.from(new Set(scans.map((s) => s.site || s.analysis?.site).filter(Boolean))) as string[],
    [scans],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scans.filter((s) => {
      const script = (s.script_type || s.analysis?.writingSystem || "").toLowerCase();
      const site = (s.site || s.analysis?.site || "").toLowerCase();
      const rel = (s.source_reliability || s.analysis?.sourceReliability || "medium").toLowerCase();
      const st = (s.analysis_status || "analyzed").toLowerCase();

      if (scriptFilter !== "all" && script !== scriptFilter.toLowerCase()) return false;
      if (siteFilter !== "all" && site !== siteFilter.toLowerCase()) return false;
      if (reliabilityFilter !== "all" && rel !== reliabilityFilter) return false;
      if (statusFilter !== "all" && st !== statusFilter) return false;

      if (!q) return true;
      const haystack = [
        s.title,
        s.fragment_id,
        s.script_type,
        s.site,
        s.region,
        s.notes,
        s.manual_transcription,
        s.analysis?.fragmentId,
        s.analysis?.ocrOriginalText,
        s.analysis?.estimatedPeriod,
        s.analysis?.translation?.ar,
        s.analysis?.translation?.en,
        s.analysis?.translation?.fr,
        ...(s.tags ?? []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [scans, search, scriptFilter, siteFilter, reliabilityFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginated = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [search, scriptFilter, siteFilter, reliabilityFilter, statusFilter]);

  const handleDelete = async (id: string) => {
    try {
      await deleteUserScan(id);
      setScans((prev) => prev.filter((s) => s.id !== id));
      toast.success(t("history", "deleteSuccess"));
    } catch {
      toast.error(t("history", "deleteFailed"));
    }
  };

  const handleDeleteAll = async () => {
    if (!user) return;
    try {
      await deleteAllUserScans(user.id);
      setScans([]);
      toast.success(t("history", "deleteAllSuccess"));
    } catch {
      toast.error(t("history", "deleteAllFailed"));
    }
  };

  const formatDate = (dateStr: string) => {
    const locale = lang === "ar" ? "ar-DZ" : lang === "fr" ? "fr-FR" : "en-US";
    return new Date(dateStr).toLocaleDateString(locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  const clearFilters = () => {
    setSearch("");
    setScriptFilter("all");
    setSiteFilter("all");
    setReliabilityFilter("all");
    setStatusFilter("all");
  };

  return (
    <AppShell
      title={t("history", "scanHistory")}
      subtitle={t("history", "allScannedInscriptions")}
      headerActions={
        scans.length > 0 ? (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button
                type="button"
                className="p-2 rounded-xl bg-destructive/15 text-red-400 hover:bg-destructive/25 transition-colors"
                title={t("history", "deleteAll")}
              >
                <Trash className="w-4 h-4" />
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent dir={dir} className="bg-[#1B120D] border-[#D5A644]/35 text-[#FFF8E9] backdrop-blur-xl">
              <AlertDialogHeader>
                <AlertDialogTitle>{t("history", "deleteAll")}</AlertDialogTitle>
                <AlertDialogDescription className="text-[#B5A58E]">
                  {t("history", "deleteAllConfirm")}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="gap-2">
                <AlertDialogCancel className="bg-transparent border-[#D5A644]/35 text-[#FFF8E9] hover:bg-[#302014]">
                  {t("common", "cancel")}
                </AlertDialogCancel>
                <AlertDialogAction onClick={handleDeleteAll} className="bg-destructive text-white">
                  {t("history", "deleteAllBtn")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : undefined
      }
    >
      <div className="space-y-4">
        {/* Search & Multi-Filters */}
        <SectionFadeIn className="epigraphi-glass p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-[240px] flex items-center gap-2.5 rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/25 focus-within:border-[#FFD36B]/70 transition-colors px-3.5 h-11">
              <Search className="w-4 h-4 text-[#FFD36B] shrink-0" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("history", "searchHistory")}
                className="bg-transparent text-sm text-[#FFF8E9] flex-1 outline-none placeholder:text-[#B5A58E]/60"
              />
              {search && (
                <button type="button" onClick={() => setSearch("")} className="text-[#B5A58E] hover:text-[#FFF8E9]">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={clearFilters}
              className="epigraphi-btn-secondary h-11 px-4 text-xs"
            >
              {lang === "ar" ? "تصفير الفلاتر" : "Reset Filters"}
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 text-xs">
            <select
              value={scriptFilter}
              onChange={(e) => setScriptFilter(e.target.value)}
              className="h-10 rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/25 px-3 text-[#FFF8E9] focus:outline-none focus:border-[#FFD36B]/70"
            >
              <option value="all">{lang === "ar" ? "كل أنظمة الكتابة" : "All Writing Systems"}</option>
              {scriptOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>

            <select
              value={siteFilter}
              onChange={(e) => setSiteFilter(e.target.value)}
              className="h-10 rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/25 px-3 text-[#FFF8E9] focus:outline-none focus:border-[#FFD36B]/70"
            >
              <option value="all">{lang === "ar" ? "كل المواقع الأثرية" : "All Sites"}</option>
              {siteOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>

            <select
              value={reliabilityFilter}
              onChange={(e) => setReliabilityFilter(e.target.value)}
              className="h-10 rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/25 px-3 text-[#FFF8E9] focus:outline-none focus:border-[#FFD36B]/70"
            >
              <option value="all">{lang === "ar" ? "كل مستويات الموثوقية" : "All Reliability Levels"}</option>
              <option value="high">{lang === "ar" ? "موثوقية عالية" : "High Reliability"}</option>
              <option value="medium">{lang === "ar" ? "موثوقية متوسطة" : "Medium Reliability"}</option>
              <option value="low">{lang === "ar" ? "موثوقية منخفضة" : "Low Reliability"}</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-10 rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/25 px-3 text-[#FFF8E9] focus:outline-none focus:border-[#FFD36B]/70"
            >
              <option value="all">{lang === "ar" ? "كل حالات التحليل" : "All Statuses"}</option>
              <option value="analyzed">{lang === "ar" ? "محلل بالكامل" : "Analyzed"}</option>
              <option value="draft">{lang === "ar" ? "مسودة بحثية" : "Draft"}</option>
            </select>
          </div>
        </SectionFadeIn>

        {/* Records Grid */}
        {loading ? (
          <div className="epigraphi-glass p-14 flex justify-center">
            <Loader2 className="w-8 h-8 animate-spin text-[#FFD36B]" />
          </div>
        ) : filtered.length === 0 ? (
          <SectionFadeIn className="epigraphi-glass p-10 text-center space-y-3">
            <BookOpen className="w-11 h-11 text-[#D5A644]/65 mx-auto" />
            <p className="text-sm font-bold text-[#FFF8E9]">
              {scans.length === 0 ? t("history", "noRecordsYet") : t("history", "noResults")}
            </p>
            <p className="text-xs text-[#B5A58E]">
              {scans.length === 0 ? t("history", "startScanHint") : t("history", "tryDifferentSearch")}
            </p>
            {scans.length === 0 && (
              <button
                type="button"
                onClick={() => navigate("/scanner")}
                className="gold-cta px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2"
              >
                <FlaskConical className="w-4 h-4" />
                <span>{t("dashboard", "startAnalysisBtn")}</span>
              </button>
            )}
          </SectionFadeIn>
        ) : (
          <SectionFadeIn delay={0.05} className="space-y-4">
            <div className="flex items-center justify-between text-xs text-[#B5A58E] font-mono tabular-nums">
              <span>{t("history", "nInscriptions").replace("{n}", String(filtered.length))}</span>
              <span>
                {currentPage} / {totalPages}
              </span>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 3xl:grid-cols-4 gap-4">
              {paginated.map((scan) => (
                <div key={scan.id} className="epigraphi-glass overflow-hidden flex flex-col justify-between h-full">
                  <button
                    type="button"
                    onClick={() =>
                      navigate("/results", {
                        state: { scanRecord: scan, analysis: scan.analysis, imageUrl: scan.image_url },
                      })
                    }
                    className="text-start group"
                  >
                    <div className="relative h-44 bg-[#0B0908] overflow-hidden">
                      {scan.image_url ? (
                        <ProgressiveImage
                          src={scan.image_url}
                          alt=""
                          wrapperClassName="w-full h-full"
                          className="group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#B5A58E]">
                          <BookOpen className="w-8 h-8" />
                        </div>
                      )}
                      {typeof scan.confidence === "number" && (
                        <span className="absolute top-2.5 end-2.5 rounded-lg bg-[#0B0908]/88 border border-[#D5A644]/45 px-2 py-0.5 font-mono text-[11px] font-bold text-[#FFD36B] tabular-nums backdrop-blur-md">
                          {scan.confidence}%
                        </span>
                      )}
                    </div>
                    <div className="p-4 space-y-1.5">
                      <p className="font-mono text-xs font-bold text-[#F3DDAA] truncate">
                        {scan.analysis?.fragmentId ?? scan.title ?? "EP-DZ-SCAN"}
                      </p>
                      <p className="text-sm font-bold text-[#FFF8E9] truncate">
                        {scan.script_type ?? scan.analysis?.writingSystem ?? t("common", "inscription")}
                      </p>
                      <p className="text-xs text-[#B5A58E] truncate">
                        {scan.site ?? scan.analysis?.site ?? "—"}
                        {scan.region ? ` · ${scan.region}` : ""}
                      </p>
                      {scan.analysis?.ocrOriginalText && (
                        <p className="font-mono text-[11px] text-[#B5A58E] line-clamp-2 pt-1" dir="ltr">
                          {scan.analysis.ocrOriginalText}
                        </p>
                      )}
                    </div>
                  </button>

                  <div className="px-4 py-2.5 border-t border-[#D5A644]/18 flex items-center justify-between text-xs bg-[#0B0908]/60">
                    <span className="text-[11px] text-[#B5A58E]">{formatDate(scan.created_at)}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          navigate("/passport", {
                            state: { passport: buildDigitalPassportFromScan(scan, findCoordsForScan(scan)) },
                          })
                        }
                        title={t("nav", "passport")}
                        className="p-1.5 rounded-lg text-[#B5A58E] hover:text-[#FFD36B] hover:bg-[#302014]/60 transition-colors"
                      >
                        <BadgeCheck className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          navigate("/research", {
                            state: { scanId: scan.id, scanRecord: scan, analysis: scan.analysis },
                          })
                        }
                        title={t("nav", "research")}
                        className="p-1.5 rounded-lg text-[#B5A58E] hover:text-[#FFD36B] hover:bg-[#302014]/60 transition-colors"
                      >
                        <FolderKanban className="w-4 h-4" />
                      </button>
                      {scan.image_url && (
                        <button
                          type="button"
                          onClick={() =>
                            navigate("/enhance", {
                              state: {
                                originalUrl: scan.image_url,
                                enhancedUrl: scan.enhanced_image_url ?? scan.image_url,
                                scanId: scan.id,
                              },
                            })
                          }
                          title={t("nav", "enhance")}
                          className="p-1.5 rounded-lg text-[#B5A58E] hover:text-[#FFD36B] hover:bg-[#302014]/60 transition-colors"
                        >
                          <SlidersHorizontal className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(scan.id)}
                        title={t("common", "delete")}
                        className="p-1.5 rounded-lg text-[#B5A58E] hover:text-red-400 hover:bg-red-950/30 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="epigraphi-btn-secondary h-9 px-3 text-xs disabled:opacity-35 flex items-center gap-1"
                >
                  <ChevronRight className="w-4 h-4 rtl:rotate-0 ltr:rotate-180" />
                  <span>{lang === "ar" ? "السابق" : "Prev"}</span>
                </button>
                <span className="font-mono text-xs text-[#FFF8E9] tabular-nums">
                  {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="epigraphi-btn-secondary h-9 px-3 text-xs disabled:opacity-35 flex items-center gap-1"
                >
                  <span>{lang === "ar" ? "التالي" : "Next"}</span>
                  <ChevronLeft className="w-4 h-4 rtl:rotate-0 ltr:rotate-180" />
                </button>
              </div>
            )}
          </SectionFadeIn>
        )}
      </div>
    </AppShell>
  );
};

export default Library;
