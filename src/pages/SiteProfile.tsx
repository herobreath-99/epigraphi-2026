import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Landmark,
  MapPin,
  BookOpen,
  ShieldAlert,
  ArrowLeft,
  FlaskConical,
  Compass,
  MessageSquarePlus,
  Trash2,
  Loader2,
  IdCard,
} from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import ProgressiveImage from "@/components/ui/ProgressiveImage";
import { useRegisterAssistantContext } from "@/contexts/AssistantContext";
import { getSiteProfileBySlug } from "@/data/algeriaAtlasData";
import {
  buildDigitalPassportFromFieldRecord,
  createSiteNote,
  deleteSiteNote,
  listPublicFieldRecords,
  listSiteNotes,
  type FieldRecord,
  type SiteResearchNote,
} from "@/lib/firestoreStore";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { toast } from "sonner";

const SiteProfile = () => {
  const { siteSlug } = useParams<{ siteSlug: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { lang, dir } = useLanguage();

  const site = getSiteProfileBySlug(siteSlug);

  const [acceptedDiscoveries, setAcceptedDiscoveries] = useState<FieldRecord[]>([]);
  const [notes, setNotes] = useState<SiteResearchNote[]>([]);
  const [noteInput, setNoteInput] = useState("");
  const [postingNote, setPostingNote] = useState(false);
  const [loadingData, setLoadingData] = useState(true);

  useRegisterAssistantContext(
    site
      ? {
          contextType: "atlas",
          refId: site.slug,
          title: site.nameEn,
          site: `${site.nameEn} (${site.name}) — ${site.wilaya}`,
          scriptType: site.scripts.join(", "),
          extra: {
            ancientNames: site.ancientNames,
            periodRange: site.periodRangeEn,
            historicalSummary: site.historyEn.slice(0, 400),
          },
        }
      : null,
  );

  useEffect(() => {
    if (!site) {
      setLoadingData(false);
      return;
    }
    let cancelled = false;
    setLoadingData(true);
    Promise.all([
      listPublicFieldRecords()
        .then((rows) =>
          rows.filter(
            (r) =>
              r.siteSlug === site.slug ||
              (r.siteName || "").toLowerCase().includes(site.nameEn.toLowerCase()),
          ),
        )
        .catch(() => [] as FieldRecord[]),
      listSiteNotes(site.slug).catch(() => [] as SiteResearchNote[]),
    ])
      .then(([finds, siteNotes]) => {
        if (!cancelled) {
          setAcceptedDiscoveries(finds);
          setNotes(siteNotes);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingData(false);
      });
    return () => {
      cancelled = true;
    };
  }, [site]);

  if (!site) {
    return (
      <AppShell title={lang === "ar" ? "ملف الموقع" : "Site Profile"}>
        <div className="epigraphi-glass p-8 text-center space-y-3" dir={dir}>
          <p className="text-sm text-[#FFF8E9] font-semibold">
            {lang === "ar" ? "لم يتم العثور على هذا الموقع الأثري الموثق." : "Documented site profile not found."}
          </p>
          <button
            type="button"
            onClick={() => navigate("/map")}
            className="gold-cta px-4 py-2 rounded-xl text-xs font-semibold"
          >
            {lang === "ar" ? "العودة إلى الأطلس الأثري" : "Back to Archaeological Atlas"}
          </button>
        </div>
      </AppShell>
    );
  }

  const historyText = lang === "fr" ? site.historyFr : lang === "en" ? site.historyEn : site.historyAr;
  const periodRange = lang === "fr" ? site.periodRangeFr : lang === "en" ? site.periodRangeEn : site.periodRangeAr;
  const preservationNote =
    lang === "fr" ? site.preservationNoteFr : lang === "en" ? site.preservationNoteEn : site.preservationNoteAr;

  const handleAddSiteNote = async () => {
    if (!user?.uid) {
      toast.error(lang === "ar" ? "سجّل الدخول لإضافة ملاحظة بحثية" : "Sign in to post a research note.");
      return;
    }
    const clean = noteInput.trim();
    if (clean.length < 2) return;
    setPostingNote(true);
    try {
      const id = await createSiteNote(
        user.uid,
        site.slug,
        user.displayName || user.email?.split("@")[0] || "Researcher",
        clean,
      );
      setNotes((prev) => [
        {
          id,
          userId: user.uid,
          siteSlug: site.slug,
          authorName: user.displayName || user.email?.split("@")[0] || "Researcher",
          content: clean,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      setNoteInput("");
      toast.success(lang === "ar" ? "تم نشر الملاحظة في ملف الموقع" : "Site research note added");
    } catch {
      toast.error(lang === "ar" ? "تعذر حفظ الملاحظة" : "Failed to save note");
    } finally {
      setPostingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    try {
      await deleteSiteNote(noteId);
      setNotes((prev) => prev.filter((n) => n.id !== noteId));
    } catch {
      toast.error(lang === "ar" ? "تعذر الحذف" : "Delete failed");
    }
  };

  return (
    <AppShell
      title={lang === "ar" ? site.name : site.nameEn}
      subtitle={`${site.wilaya} • ${site.ancientNames.join(" / ")}`}
    >
      <div className="space-y-4" dir={dir}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate("/map", { state: { focusSite: site.slug } })}
            className="epigraphi-btn-secondary px-3 py-2 text-xs flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{lang === "ar" ? "عرض على الأطلس الأثري" : "View on Archaeological Atlas"}</span>
          </button>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                navigate("/field-explorer", {
                  state: { prefillSiteName: site.nameEn, prefillSiteSlug: site.slug },
                })
              }
              className="epigraphi-btn-secondary px-3 py-2 text-xs flex items-center gap-1.5"
            >
              <Compass className="w-3.5 h-3.5 text-[#FFD36B]" />
              <span>{lang === "ar" ? "توثيق ميداني بالموقع" : "Field Document Here"}</span>
            </button>

            <button
              type="button"
              onClick={() => navigate("/scanner", { state: { prefillSite: site.nameEn } })}
              className="gold-cta px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
            >
              <FlaskConical className="w-3.5 h-3.5" />
              <span>{lang === "ar" ? "تحليل نقش في المختبر" : "Analyze in Lab"}</span>
            </button>
          </div>
        </div>

        {/* Overview & Attribution Card */}
        <div className="epigraphi-glass-gold p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                <span className="px-2 py-0.5 rounded bg-[#302014] border border-[#D5A644]/40 text-[#FFD36B]">
                  {site.documentationStatus === "unesco_documented"
                    ? "UNESCO World Heritage"
                    : site.documentationStatus === "national_heritage_documented"
                    ? "National Documented Heritage"
                    : "Active Regional Survey"}
                </span>
                <span className="px-2 py-0.5 rounded bg-[#0B0908]/80 border border-[#D5A644]/20 text-[#B5A58E] tabular-nums">
                  <MapPin className="w-3 h-3 inline me-1 text-[#FFD36B]" />
                  {site.lat.toFixed(4)}, {site.lng.toFixed(4)} ({lang === "ar" ? "مركز الموقع تقريباً" : "Site Center"})
                </span>
              </div>
              <h2 className="text-lg font-bold text-[#FFF8E9]">
                {lang === "ar" ? site.name : site.nameEn}
              </h2>
              <p className="text-xs text-[#F3DDAA]">{periodRange}</p>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-[#FFF8E9]/90">{historyText}</p>

          <div className="rounded-xl bg-amber-950/35 border border-amber-500/30 px-3.5 py-2.5 text-xs text-amber-200 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>{preservationNote}</span>
          </div>

          {site.photos.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {site.photos.map((ph, idx) => (
                <div key={idx} className="rounded-xl overflow-hidden border border-[#D5A644]/28 bg-[#0B0908]/85">
                  <ProgressiveImage
                    src={ph.src}
                    alt={ph.captionEn}
                    wrapperClassName="w-full h-48"
                    className="object-cover"
                  />
                  <div className="p-2.5 text-[11px] space-y-0.5">
                    <p className="text-[#FFF8E9] font-medium">
                      {lang === "fr" ? ph.captionFr : lang === "en" ? ph.captionEn : ph.captionAr}
                    </p>
                    <p className="text-[#B5A58E] font-mono">
                      {ph.attribution}
                      {ph.isRepresentativeIllustration
                        ? lang === "ar"
                          ? " • صورة مرجعية توضيحية للموقع"
                          : " • Representative site illustration"
                        : ""}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Landmarks & References Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="epigraphi-glass p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
              <Landmark className="w-4 h-4 text-[#FFD36B]" />
              <span>{lang === "ar" ? "المعالم الرئيسية بالموقع" : "Key Archaeological Landmarks"}</span>
            </h3>
            {site.landmarks.length === 0 ? (
              <p className="text-xs text-[#B5A58E]">
                {lang === "ar"
                  ? "الإحداثيات المسجلة تمثل مركز الموقع الأثري العام."
                  : "Recorded coordinates mark the general archaeological site center."}
              </p>
            ) : (
              <div className="space-y-2">
                {site.landmarks.map((lm) => (
                  <div key={lm.id} className="rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/20 p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#FFF8E9]">
                        {lm.icon || "•"} {lang === "fr" ? lm.nameFr : lang === "en" ? lm.nameEn : lm.nameAr}
                      </span>
                      {lm.era && <span className="text-[10px] font-mono text-[#FFD36B]">{lm.era}</span>}
                    </div>
                    <p className="text-xs text-[#B5A58E]">
                      {lang === "fr" ? lm.descFr : lang === "en" ? lm.descEn : lm.descAr}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="epigraphi-glass p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#FFD36B]" />
              <span>{lang === "ar" ? "المراجع العلمية والأرشيفية" : "Scholarly References"}</span>
            </h3>
            <div className="space-y-2">
              {site.scholarlyReferences.map((ref, idx) => (
                <div key={idx} className="rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/20 p-3 text-xs space-y-1">
                  <p className="font-semibold text-[#FFF8E9]">{ref.title}</p>
                  <p className="text-[#B5A58E] font-mono">{ref.citation}</p>
                  {ref.url && (
                    <a
                      href={ref.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#FFD36B] underline inline-block text-[11px]"
                    >
                      {ref.url}
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Linked Accepted Field Discoveries */}
        <div className="epigraphi-glass p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
              <IdCard className="w-4 h-4 text-[#FFD36B]" />
              <span>
                {lang === "ar"
                  ? "الاكتشافات الميدانية المعتمدة المرتبطة بالموقع"
                  : "Accepted Field Inscriptions Linked to This Site"}
              </span>
            </h3>
            {loadingData && <Loader2 className="w-4 h-4 animate-spin text-[#FFD36B]" />}
          </div>
          {acceptedDiscoveries.length === 0 ? (
            <p className="text-xs text-[#B5A58E]">
              {lang === "ar"
                ? "لا توجد اكتشافات ميدانية منشورة لهذا الموقع بعد. السجلات الخاصة قيد المراجعة لا تُعرض للعموم."
                : "No public accepted field records linked to this site yet. Pending/private records remain hidden."}
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {acceptedDiscoveries.map((rec) => {
                const passport = buildDigitalPassportFromFieldRecord(rec);
                return (
                  <div
                    key={rec.id}
                    className="rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/25 p-3 flex gap-3 items-start"
                  >
                    {rec.primaryPhotoThumb && (
                      <ProgressiveImage
                        src={rec.primaryPhotoThumb}
                        alt={rec.title}
                        wrapperClassName="w-16 h-16 rounded-lg border border-[#D5A644]/30 shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-[11px] font-mono text-[#FFD36B]">{passport.passportId}</p>
                      <p className="text-xs font-bold text-[#FFF8E9] truncate">{rec.title}</p>
                      <p className="text-[11px] text-[#B5A58E] truncate">
                        {[rec.scriptType, rec.periodEstimate].filter(Boolean).join(" • ")}
                      </p>
                      <button
                        type="button"
                        onClick={() => navigate("/passport", { state: { passport } })}
                        className="text-[11px] text-[#FFD36B] underline"
                      >
                        {lang === "ar" ? "عرض الجواز الرقمي" : "View Digital Passport"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Public Site Researcher Notes */}
        <div className="epigraphi-glass p-4 space-y-3">
          <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
            <MessageSquarePlus className="w-4 h-4 text-[#FFD36B]" />
            <span>{lang === "ar" ? "ملاحظات الباحثين حول الموقع" : "Public Researcher Notes"}</span>
          </h3>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder={
                lang === "ar"
                  ? "أضف ملاحظة ميدانية أو ببليوغرافية حول حالة الموقع..."
                  : "Add a public observation or reference note about this site..."
              }
              className="flex-1 h-11 rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/25 px-3 text-xs text-[#FFF8E9]"
            />
            <button
              type="button"
              onClick={handleAddSiteNote}
              disabled={postingNote || noteInput.trim().length < 2}
              className="gold-cta h-11 px-4 rounded-xl text-xs font-semibold disabled:opacity-50"
            >
              {postingNote ? <Loader2 className="w-4 h-4 animate-spin" /> : (lang === "ar" ? "نشر الملاحظة" : "Post Note")}
            </button>
          </div>

          <div className="space-y-2">
            {notes.map((n) => (
              <div
                key={n.id}
                className="rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/18 p-3 flex items-start justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <p className="text-[#FFF8E9]">{n.content}</p>
                  <p className="text-[10px] font-mono text-[#B5A58E]">
                    {n.authorName || "Researcher"} • {new Date(n.createdAt).toLocaleDateString()}
                  </p>
                </div>
                {user?.uid === n.userId && (
                  <button
                    type="button"
                    onClick={() => handleDeleteNote(n.id)}
                    aria-label="Delete note"
                    className="text-red-400 hover:text-red-300 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
};

export default SiteProfile;
