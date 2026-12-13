import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Compass,
  Wifi,
  WifiOff,
  RefreshCw,
  Save,
  Send,
  PlusCircle,
  FlaskConical,
  GitCompare,
  IdCard,
  Loader2,
  Trash2,
  ShieldCheck,
  AlertTriangle,
} from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import { SectionFadeIn } from "@/components/layout/PageTransition";
import { useRegisterAssistantContext } from "@/contexts/AssistantContext";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { SITE_PROFILES, findSiteSlugFromName } from "@/data/algeriaAtlasData";
import {
  buildDigitalPassportFromFieldRecord,
  checkIsAdmin,
  listFieldReviewHistory,
  listPublicFieldRecords,
  listReviewQueueFieldRecordsAdmin,
  listUserFieldRecords,
  listUserScans,
  saveFieldRecordToFirestore,
  type FieldRecord,
  type FieldReviewHistoryEntry,
  type ScanRecord,
} from "@/lib/firestoreStore";
import {
  deleteOfflineFieldDraft,
  getOfflineFieldMedia,
  listOfflineFieldDrafts,
  saveOfflineFieldDraft,
  syncPendingFieldDrafts,
  type OfflineFieldDraft,
  type OfflineFieldMediaItem,
  type OfflineSyncStatus,
} from "@/lib/offlineFieldStore";
import { detectDuplicateFieldRecords } from "@/lib/perceptualHash";
import FieldCameraModal from "@/components/field/FieldCameraModal";
import FieldGpsPicker from "@/components/field/FieldGpsPicker";
import FieldNotesDrawer from "@/components/field/FieldNotesDrawer";
import FieldReviewModerator from "@/components/field/FieldReviewModerator";
import FieldAssistantDrawer from "@/components/field/FieldAssistantDrawer";
import { toast } from "sonner";

function makeNewDraft(
  userId: string,
  prefill?: { siteName?: string; siteSlug?: string },
): OfflineFieldDraft {
  const now = new Date().toISOString();
  const siteMatch = prefill?.siteSlug
    ? SITE_PROFILES.find((s) => s.slug === prefill.siteSlug)
    : SITE_PROFILES.find((s) => s.nameEn.toLowerCase() === (prefill?.siteName || "").toLowerCase());

  return {
    localId: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userId,
    clientRequestId: `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    remoteRecordId: null,
    remoteRevision: null,
    revision: 1,
    title: "",
    description: "",
    siteName: siteMatch?.nameEn || prefill?.siteName || "",
    siteSlug: siteMatch?.slug || prefill?.siteSlug || "",
    region: siteMatch?.wilaya || "",
    discoverySource: "field_survey",
    civilization: "",
    periodEstimate: "",
    scriptType: "",
    language: "",
    material: "",
    surfaceState: "",
    inscriptionOrientation: "",
    researcherNotes: "",
    extractedTextHint: "",
    legacyIdHint: "",
    latitude: siteMatch?.lat ?? 35.4849,
    longitude: siteMatch?.lng ?? 6.4685,
    gpsAccuracyMeters: null,
    capturedAt: now,
    coordinateStatus: siteMatch ? "site_approximate" : "gps_estimated",
    submitForReview: false,
    syncStatus: "local_unsynced",
    lastError: null,
    notes: [],
    mediaCount: 0,
    createdAt: now,
    updatedAt: now,
  };
}

const FieldExplorer = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { lang, dir } = useLanguage();

  const navPrefill = (location.state as { prefillSiteName?: string; prefillSiteSlug?: string } | null) ?? null;

  const [online, setOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);
  const [activeTab, setActiveTab] = useState<"capture" | "queue" | "review">("capture");
  const [isAdmin, setIsAdmin] = useState(false);

  const [draft, setDraft] = useState<OfflineFieldDraft>(() =>
    makeNewDraft(user?.uid || "anonymous", {
      siteName: navPrefill?.prefillSiteName,
      siteSlug: navPrefill?.prefillSiteSlug,
    }),
  );
  const [mediaItems, setMediaItems] = useState<OfflineFieldMediaItem[]>([]);
  const [offlineDrafts, setOfflineDrafts] = useState<OfflineFieldDraft[]>([]);
  const [publicRecords, setPublicRecords] = useState<FieldRecord[]>([]);
  const [remoteRecords, setRemoteRecords] = useState<FieldRecord[]>([]);
  const [userScans, setUserScans] = useState<ScanRecord[]>([]);
  const [historyByRecord, setHistoryByRecord] = useState<Record<string, FieldReviewHistoryEntry[]>>({});

  const [savingDraft, setSavingDraft] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);

  useRegisterAssistantContext({
    contextType: "field",
    refId: draft.localId,
    title: draft.title || "Field Explorer Documentation",
    site: draft.siteName || null,
    scriptType: draft.scriptType || null,
    transcription: draft.extractedTextHint || null,
    extra: {
      activeTab,
      coordinateStatus: draft.coordinateStatus,
      online,
    },
  });

  const loadOfflineDrafts = useCallback(async () => {
    if (!user?.uid) return;
    try {
      const list = await listOfflineFieldDrafts(user.uid);
      setOfflineDrafts(list);
    } catch (err) {
      console.error("Failed loading IndexedDB drafts:", err);
    }
  }, [user?.uid]);

  const loadRemoteData = useCallback(async () => {
    if (!user?.uid) return;
    const adminFlag = await checkIsAdmin({ uid: user.uid, email: user.email });
    setIsAdmin(adminFlag);

    const [pubRows, myOrQueueRows, scanRows] = await Promise.all([
      listPublicFieldRecords().catch(() => [] as FieldRecord[]),
      (adminFlag ? listReviewQueueFieldRecordsAdmin() : listUserFieldRecords(user.uid)).catch(
        () => [] as FieldRecord[],
      ),
      listUserScans(user.uid).catch(() => [] as ScanRecord[]),
    ]);

    setPublicRecords(pubRows);
    setRemoteRecords(myOrQueueRows);
    setUserScans(scanRows);

    const histEntries: Record<string, FieldReviewHistoryEntry[]> = {};
    await Promise.all(
      myOrQueueRows.slice(0, 12).map(async (rec) => {
        histEntries[rec.id] = await listFieldReviewHistory(rec.id).catch(() => []);
      }),
    );
    setHistoryByRecord(histEntries);
  }, [user?.uid, user?.email]);

  useEffect(() => {
    if (!user?.uid) return;
    setDraft((prev) => ({ ...prev, userId: user.uid }));
    void loadOfflineDrafts();
    if (online) {
      void loadRemoteData();
    }
  }, [user?.uid, online, loadOfflineDrafts, loadRemoteData]);

  const runSyncAll = useCallback(async () => {
    if (!user?.uid || !online) return;
    setSyncingAll(true);
    try {
      const summary = await syncPendingFieldDrafts(user.uid, async (item, itemMedia) => {
        const res = await saveFieldRecordToFirestore(user.uid, {
          remoteRecordId: item.remoteRecordId,
          expectedRemoteRevision: item.remoteRevision,
          clientRequestId: item.clientRequestId,
          revision: item.revision,
          title: item.title || "Untitled Field Record",
          description: item.description,
          siteName: item.siteName,
          siteSlug: item.siteSlug || findSiteSlugFromName(item.siteName),
          region: item.region,
          discoverySource: item.discoverySource,
          civilization: item.civilization,
          periodEstimate: item.periodEstimate,
          scriptType: item.scriptType,
          language: item.language,
          material: item.material,
          surfaceState: item.surfaceState,
          inscriptionOrientation: item.inscriptionOrientation,
          researcherNotes: item.researcherNotes,
          latitude: item.latitude,
          longitude: item.longitude,
          gpsAccuracyMeters: item.gpsAccuracyMeters,
          capturedAt: item.capturedAt,
          coordinateStatus: item.coordinateStatus,
          primaryPhotoDataUrl: itemMedia[0]?.originalDataUrl ?? null,
          perceptualHash: itemMedia[0]?.perceptualHash ?? null,
          extractedTextHint: item.extractedTextHint,
          legacyIdHint: item.legacyIdHint,
          reviewStatus: item.submitForReview ? "submitted" : "draft",
          mediaItems: itemMedia.map((m) => ({
            mediaId: m.mediaId,
            role: m.role,
            mimeType: m.mimeType,
            width: m.width,
            height: m.height,
            perceptualHash: m.perceptualHash,
            dataUrl: m.originalDataUrl,
            caption: m.caption,
            capturedAt: m.capturedAt,
          })),
          structuredNotes: item.notes.map((n) => ({
            noteId: n.noteId,
            category: n.category,
            content: n.content,
          })),
          authorName: user.displayName || user.email?.split("@")[0] || "Researcher",
          authorEmail: user.email,
        });
        return {
          status: res.status,
          remoteRecordId: res.recordId,
          remoteRevision: res.revision,
          conflictRemoteUpdatedAt: res.conflictRemoteUpdatedAt,
        };
      });

      await loadOfflineDrafts();
      await loadRemoteData();

      if (summary.syncedCount > 0) {
        toast.success(
          lang === "ar"
            ? `تمت مزامنة ${summary.syncedCount} سجل ميداني بأمان`
            : `Synced ${summary.syncedCount} field record(s) cleanly.`,
        );
      }
      if (summary.conflictCount > 0) {
        toast.warning(
          lang === "ar"
            ? `تم رصد تعارض في ${summary.conflictCount} سجل — تم حفظ التعديلات المحلية دون مسح`
            : `${summary.conflictCount} conflict(s) detected — local edits preserved safely.`,
        );
      }
      if (summary.failedCount > 0) {
        toast.error(
          lang === "ar"
            ? `تعذرت مزامنة ${summary.failedCount} سجل — المحفوظات المحلية آمنة للمحاولة مجدداً`
            : `${summary.failedCount} sync failed — local IndexedDB drafts preserved.`,
        );
      }
    } finally {
      setSyncingAll(false);
    }
  }, [user, online, loadOfflineDrafts, loadRemoteData, lang]);

  useEffect(() => {
    const onUp = () => {
      setOnline(true);
      void runSyncAll();
    };
    const onDown = () => setOnline(false);
    window.addEventListener("online", onUp);
    window.addEventListener("offline", onDown);
    return () => {
      window.removeEventListener("online", onUp);
      window.removeEventListener("offline", onDown);
    };
  }, [runSyncAll]);

  const primaryHash = mediaItems.find((m) => m.perceptualHash)?.perceptualHash || null;

  const duplicates = useMemo(() => {
    const combinedRecords = [...publicRecords];
    for (const r of remoteRecords) {
      if (!combinedRecords.some((x) => x.id === r.id)) combinedRecords.push(r);
    }
    return detectDuplicateFieldRecords(
      {
        id: draft.remoteRecordId,
        title: draft.title,
        latitude: draft.latitude,
        longitude: draft.longitude,
        perceptualHash: primaryHash,
        extractedTextHint: draft.extractedTextHint,
        legacyIdHint: draft.legacyIdHint,
      },
      combinedRecords,
      userScans,
    );
  }, [
    publicRecords,
    remoteRecords,
    userScans,
    draft.remoteRecordId,
    draft.title,
    draft.latitude,
    draft.longitude,
    primaryHash,
    draft.extractedTextHint,
    draft.legacyIdHint,
  ]);

  const saveDraftLocally = async (submitForReview: boolean) => {
    if (!user?.uid) return;
    if (!draft.title.trim()) {
      toast.error(lang === "ar" ? "يرجى إدخال عنوان أولي للسجل الميداني" : "Please provide a tentative record title.");
      return;
    }

    setSavingDraft(true);
    try {
      const nextDraft: OfflineFieldDraft = {
        ...draft,
        userId: user.uid,
        submitForReview,
        syncStatus: "local_unsynced",
        revision: draft.revision + (draft.remoteRecordId ? 1 : 0),
        siteSlug: draft.siteSlug || findSiteSlugFromName(draft.siteName) || "",
      };

      await saveOfflineFieldDraft(nextDraft, mediaItems);
      setDraft(nextDraft);
      await loadOfflineDrafts();

      if (online) {
        await runSyncAll();
      } else {
        toast.success(
          lang === "ar"
            ? "تم حفظ السجل والصور محلياً في IndexedDB — ستتم المزامنة عند عودة الإنترنت."
            : "Saved locally to IndexedDB — ready to sync once online.",
        );
      }
    } catch {
      toast.error(lang === "ar" ? "فشل الحفظ المحلي" : "Failed saving offline draft.");
    } finally {
      setSavingDraft(false);
    }
  };

  const openOfflineDraftForEdit = async (target: OfflineFieldDraft) => {
    const media = await getOfflineFieldMedia(target.localId).catch(() => [] as OfflineFieldMediaItem[]);
    setDraft(target);
    setMediaItems(media);
    setActiveTab("capture");
  };

  const removeOfflineDraft = async (localId: string) => {
    await deleteOfflineFieldDraft(localId);
    await loadOfflineDrafts();
    if (draft.localId === localId && user?.uid) {
      setDraft(makeNewDraft(user.uid));
      setMediaItems([]);
    }
  };

  const pendingSyncCount = offlineDrafts.filter(
    (d) => d.syncStatus === "local_unsynced" || d.syncStatus === "sync_failed" || d.syncStatus === "conflict",
  ).length;

  const syncBadgeLabel = (status: OfflineSyncStatus) => {
    switch (status) {
      case "synced":
        return lang === "ar" ? "متزامن سحابياً" : "Synced";
      case "syncing":
        return lang === "ar" ? "جاري المزامنة..." : "Syncing...";
      case "sync_failed":
        return lang === "ar" ? "فشل المزامنة" : "Sync Failed";
      case "conflict":
        return lang === "ar" ? "تعارض نسخ" : "Revision Conflict";
      default:
        return lang === "ar" ? "محلي غير متزامن" : "Local Unsynced";
    }
  };

  const handleOpenLab = () => {
    const primary = mediaItems[0];
    navigate("/scanner", {
      state: {
        preloadedImage: primary?.originalDataUrl || undefined,
        prefillSite: draft.siteName || undefined,
      },
    });
  };

  const handleOpenPassport = () => {
    const remoteMatch = draft.remoteRecordId
      ? remoteRecords.find((r) => r.id === draft.remoteRecordId)
      : null;
    if (remoteMatch) {
      navigate("/passport", { state: { passport: buildDigitalPassportFromFieldRecord(remoteMatch) } });
      return;
    }
    toast.info(
      lang === "ar"
        ? "احفظ السجل وزامنه أولاً لإنشاء بطاقة الجواز الرقمي المرتبطة."
        : "Save and sync the field record first to generate its Digital Passport.",
    );
  };

  return (
    <AppShell
      title={lang === "ar" ? "المستكشف والتوثيق الميداني" : lang === "fr" ? "Explorateur Terrain & Documentation" : "Field Explorer & Capture"}
      subtitle={
        lang === "ar"
          ? "توثيق أثري ميداني يعمل دون إنترنت مع التقاط GPS وكاميرا احترافية وكشف التكرار"
          : "Offline-capable field documentation, GPS verification, multi-photo capture & duplicate checks"
      }
      headerActions={
        <div className="flex items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono flex items-center gap-1.5 ${
              online
                ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                : "bg-amber-500/15 border-amber-500/40 text-amber-300"
            }`}
          >
            {online ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            <span>{online ? (lang === "ar" ? "متصل" : "Online") : (lang === "ar" ? "دون إنترنت" : "Offline")}</span>
          </span>

          {pendingSyncCount > 0 && online && (
            <button
              type="button"
              onClick={() => void runSyncAll()}
              disabled={syncingAll}
              className="gold-cta px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? "animate-spin" : ""}`} />
              <span>{lang === "ar" ? `مزامنة (${pendingSyncCount})` : `Sync (${pendingSyncCount})`}</span>
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-4" dir={dir}>
        {/* Mobile-friendly Top Tabs */}
        <SectionFadeIn className="flex flex-wrap items-center justify-between gap-2 epigraphi-glass p-2">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab("capture")}
              className={`min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                activeTab === "capture"
                  ? "gold-cta text-[#0B0908]"
                  : "text-[#B5A58E] hover:text-[#FFF8E9]"
              }`}
            >
              <Compass className="w-4 h-4" />
              <span>{lang === "ar" ? "التوثيق الميداني" : "Capture & Document"}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("queue")}
              className={`min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                activeTab === "queue"
                  ? "gold-cta text-[#0B0908]"
                  : "text-[#B5A58E] hover:text-[#FFF8E9]"
              }`}
            >
              <Save className="w-4 h-4" />
              <span>
                {lang === "ar"
                  ? `المسودات والمزامنة (${offlineDrafts.length})`
                  : `Offline Queue (${offlineDrafts.length})`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("review")}
              className={`min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                activeTab === "review"
                  ? "gold-cta text-[#0B0908]"
                  : "text-[#B5A58E] hover:text-[#FFF8E9]"
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>
                {isAdmin
                  ? lang === "ar" ? `المراجعة والتكرار (${remoteRecords.length})` : `Moderation (${remoteRecords.length})`
                  : lang === "ar" ? `حالة المراجعة (${remoteRecords.length})` : `My Submissions (${remoteRecords.length})`}
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setDraft(makeNewDraft(user?.uid || "anonymous"));
              setMediaItems([]);
              setActiveTab("capture");
            }}
            className="epigraphi-btn-secondary min-h-[44px] px-3.5 text-xs flex items-center gap-1.5"
          >
            <PlusCircle className="w-4 h-4 text-[#FFD36B]" />
            <span>{lang === "ar" ? "سجل ميداني جديد" : "New Field Record"}</span>
          </button>
        </SectionFadeIn>

        {activeTab === "capture" && (
          <div className="space-y-4">
            {/* Duplicate Alert Banner */}
            {duplicates.length > 0 && (
              <div className="rounded-xl bg-amber-950/45 border border-amber-500/40 p-3 text-xs text-amber-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    {lang === "ar"
                      ? `رُصد ${duplicates.length} سجل(سجلات) مشابه محتمل (بصمة/GPS/نص). راجع تبويب المراجعة والتكرار للربط دون حذف.`
                      : `${duplicates.length} possible duplicate match(es) detected — inspect in Review tab to link without deleting.`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("review")}
                  className="epigraphi-btn-secondary px-3 py-1.5 text-xs shrink-0"
                >
                  {lang === "ar" ? "فحص التكرار" : "Inspect Matches"}
                </button>
              </div>
            )}

            {/* 1. Camera & Media */}
            <FieldCameraModal
              localId={draft.localId}
              mediaItems={mediaItems}
              onChangeMedia={setMediaItems}
            />

            {/* 2. GPS Coordinates & Mini Map */}
            <FieldGpsPicker
              latitude={draft.latitude}
              longitude={draft.longitude}
              accuracyMeters={draft.gpsAccuracyMeters}
              coordinateStatus={draft.coordinateStatus}
              capturedAt={draft.capturedAt}
              onUpdateCoords={(patch) =>
                setDraft((prev) => ({
                  ...prev,
                  latitude: patch.latitude,
                  longitude: patch.longitude,
                  gpsAccuracyMeters: patch.accuracyMeters ?? prev.gpsAccuracyMeters,
                  coordinateStatus: patch.coordinateStatus,
                  capturedAt: patch.capturedAt ?? prev.capturedAt,
                }))
              }
            />

            {/* 3. Field Documentation Form */}
            <div className="epigraphi-glass p-4 space-y-3 text-xs">
              <h3 className="text-sm font-bold text-[#F3DDAA]">
                {lang === "ar" ? "البيانات الميدانية للنقش / المعلم" : "Field Record Metadata"}
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[#B5A58E] font-semibold">
                    {lang === "ar" ? "اسم أو عنوان أولي للنقش *" : "Tentative Title *"}
                  </span>
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                    placeholder={lang === "ar" ? "مثال: شاهد جنائزي لاتيني قرب المدخل الشرقي" : "e.g. Eroded Latin stele near east gate"}
                    className="w-full h-11 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 px-3 text-[#FFF8E9]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[#B5A58E] font-semibold">
                    {lang === "ar" ? "الموقع أو المنطقة" : "Site / Region"}
                  </span>
                  <select
                    value={draft.siteSlug || ""}
                    onChange={(e) => {
                      const slug = e.target.value;
                      const found = SITE_PROFILES.find((s) => s.slug === slug);
                      setDraft((p) => ({
                        ...p,
                        siteSlug: slug,
                        siteName: found ? found.nameEn : p.siteName,
                        region: found ? found.wilaya : p.region,
                      }));
                    }}
                    className="w-full h-11 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 px-3 text-[#FFF8E9]"
                  >
                    <option value="">{lang === "ar" ? "اختر موقعاً أثرياً أو اكتب أدناه..." : "Select Algerian site or specify below..."}</option>
                    {SITE_PROFILES.map((s) => (
                      <option key={s.slug} value={s.slug}>
                        {lang === "ar" ? s.name : s.nameEn} ({s.wilaya})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[#B5A58E]">{lang === "ar" ? "تفصيل الموقع / البلدية" : "Custom Site / Sector"}</span>
                  <input
                    type="text"
                    value={draft.siteName}
                    onChange={(e) => setDraft((p) => ({ ...p, siteName: e.target.value }))}
                    className="w-full h-11 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 px-3 text-[#FFF8E9]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[#B5A58E]">{lang === "ar" ? "نوع الخط المتوقع" : "Suspected Script Type"}</span>
                  <input
                    type="text"
                    value={draft.scriptType}
                    onChange={(e) => setDraft((p) => ({ ...p, scriptType: e.target.value }))}
                    placeholder="Latin / Punic / Libyco-Berber / Unknown"
                    className="w-full h-11 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 px-3 text-[#FFF8E9]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[#B5A58E]">
                    {lang === "ar" ? "مادة الحجر (اختياري — فرضية مستخدم)" : "Material (Optional Hypothesis)"}
                  </span>
                  <input
                    type="text"
                    value={draft.material}
                    onChange={(e) => setDraft((p) => ({ ...p, material: e.target.value }))}
                    placeholder={lang === "ar" ? "مثال: حجر جيري / غير محدد" : "Limestone / Sandstone / Unknown"}
                    className="w-full h-11 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 px-3 text-[#FFF8E9]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[#B5A58E]">{lang === "ar" ? "حالة السطح" : "Surface Condition"}</span>
                  <input
                    type="text"
                    value={draft.surfaceState}
                    onChange={(e) => setDraft((p) => ({ ...p, surfaceState: e.target.value }))}
                    placeholder={lang === "ar" ? "متآكل جزئياً / حزوز عميقة" : "Partially weathered / Sharp incisions"}
                    className="w-full h-11 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 px-3 text-[#FFF8E9]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[#B5A58E]">{lang === "ar" ? "اتجاه النقش" : "Inscription Orientation"}</span>
                  <input
                    type="text"
                    value={draft.inscriptionOrientation}
                    onChange={(e) => setDraft((p) => ({ ...p, inscriptionOrientation: e.target.value }))}
                    placeholder={lang === "ar" ? "أفقي / مقلوب / عمودي" : "Horizontal / Inverted / Upright"}
                    className="w-full h-11 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 px-3 text-[#FFF8E9]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[#B5A58E]">{lang === "ar" ? "مرجع قديم (CIL / ILAlg إن وُجد)" : "Legacy Catalog ID Hint (Optional)"}</span>
                  <input
                    type="text"
                    value={draft.legacyIdHint}
                    onChange={(e) => setDraft((p) => ({ ...p, legacyIdHint: e.target.value }))}
                    placeholder="e.g. CIL VIII 2355"
                    className="w-full h-11 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 px-3 font-mono text-[#FFF8E9]"
                  />
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="text-[#B5A58E]">{lang === "ar" ? "أحرف أو نص مبدئي مرصود ميدانياً (لكشف التكرار)" : "Observed Epigraphic Text Hint"}</span>
                <textarea
                  rows={2}
                  value={draft.extractedTextHint}
                  onChange={(e) => setDraft((p) => ({ ...p, extractedTextHint: e.target.value }))}
                  placeholder="D M S / IMP CAES..."
                  className="w-full rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 p-3 font-mono text-[#FFF8E9]"
                  dir="ltr"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-[#B5A58E]">{lang === "ar" ? "الوصف الميداني العام" : "Field Description"}</span>
                <textarea
                  rows={3}
                  value={draft.description}
                  onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
                  className="w-full rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 p-3 text-[#FFF8E9]"
                />
              </label>

              {/* Save / Submit / Handoff Actions */}
              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={savingDraft}
                  onClick={() => void saveDraftLocally(false)}
                  className="epigraphi-btn-secondary min-h-[46px] px-4 text-xs font-semibold flex items-center gap-2"
                >
                  {savingDraft ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4 text-[#FFD36B]" />}
                  <span>{lang === "ar" ? "حفظ مسودة (متاح دون إنترنت)" : "Save Draft (Offline Safe)"}</span>
                </button>

                <button
                  type="button"
                  disabled={savingDraft}
                  onClick={() => void saveDraftLocally(true)}
                  className="gold-cta min-h-[46px] px-5 rounded-xl text-xs font-bold flex items-center gap-2"
                >
                  <Send className="w-4 h-4" />
                  <span>{lang === "ar" ? "إرسال للمراجعة والتوثيق" : "Submit for Epigraphic Review"}</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenLab}
                  className="epigraphi-btn-secondary min-h-[46px] px-4 text-xs flex items-center gap-1.5"
                >
                  <FlaskConical className="w-4 h-4 text-[#FFD36B]" />
                  <span>{lang === "ar" ? "إرسال لمختبر النقوش" : "Open in Inscription Lab"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate("/compare")}
                  className="epigraphi-btn-secondary min-h-[46px] px-4 text-xs flex items-center gap-1.5"
                >
                  <GitCompare className="w-4 h-4 text-[#FFD36B]" />
                  <span>{lang === "ar" ? "مختبر المقارنة" : "Comparative Lab"}</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenPassport}
                  className="epigraphi-btn-secondary min-h-[46px] px-4 text-xs flex items-center gap-1.5"
                >
                  <IdCard className="w-4 h-4 text-[#FFD36B]" />
                  <span>{lang === "ar" ? "الجواز الرقمي" : "Digital Passport"}</span>
                </button>
              </div>
            </div>

            {/* 4. Structured Notes */}
            <FieldNotesDrawer
              notes={draft.notes}
              onChangeNotes={(nextNotes) => setDraft((p) => ({ ...p, notes: nextNotes }))}
            />

            {/* 5. Smart Field Assistant */}
            <FieldAssistantDrawer
              fieldContext={{
                title: draft.title,
                siteName: draft.siteName,
                scriptType: draft.scriptType,
                material: draft.material,
                surfaceState: draft.surfaceState,
                orientation: draft.inscriptionOrientation,
                gpsAccuracyMeters: draft.gpsAccuracyMeters,
                mediaCount: mediaItems.length,
                notesCount: draft.notes.length,
                extractedTextHint: draft.extractedTextHint,
              }}
              onApplyDraftDescription={(text) =>
                setDraft((p) => ({ ...p, description: text }))
              }
            />
          </div>
        )}

        {activeTab === "queue" && (
          <div className="epigraphi-glass p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#F3DDAA]">
                  {lang === "ar" ? "قائمة التخزين المحلي والمزامنة (IndexedDB)" : "Offline Drafts & Sync Queue (IndexedDB)"}
                </h3>
                <p className="text-[11px] text-[#B5A58E]">
                  {lang === "ar"
                    ? "تبقى الصور الأصلية والمسودات والإحداثيات محفوظة محلياً حتى إعادة الاتصال أو حل التعارض."
                    : "High-res captures, GPS coordinates, and notes remain safely stored locally until synced."}
                </p>
              </div>
              {online && (
                <button
                  type="button"
                  onClick={() => void runSyncAll()}
                  disabled={syncingAll}
                  className="gold-cta min-h-[42px] px-4 rounded-xl text-xs font-semibold flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-4 h-4 ${syncingAll ? "animate-spin" : ""}`} />
                  <span>{lang === "ar" ? "مزامنة جميع المعلّقات" : "Sync All Pending"}</span>
                </button>
              )}
            </div>

            {offlineDrafts.length === 0 ? (
              <p className="text-xs text-[#B5A58E]">
                {lang === "ar" ? "لا توجد مسودات ميدانية محلية حالياً." : "No local offline drafts yet."}
              </p>
            ) : (
              <div className="space-y-2.5">
                {offlineDrafts.map((item) => (
                  <div
                    key={item.localId}
                    className="rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/25 p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#FFF8E9]">{item.title || "Untitled"}</span>
                        <span
                          className={`px-2 py-0.5 rounded font-mono text-[10px] border ${
                            item.syncStatus === "synced"
                              ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                              : item.syncStatus === "sync_failed" || item.syncStatus === "conflict"
                              ? "bg-red-500/15 border-red-500/40 text-red-300"
                              : "bg-amber-500/15 border-amber-500/40 text-amber-200"
                          }`}
                        >
                          {syncBadgeLabel(item.syncStatus)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#B5A58E] font-mono">
                        {item.siteName || "Custom Location"} • {item.mediaCount} photos • {item.notes.length} notes
                      </p>
                      {item.lastError && <p className="text-[11px] text-amber-300">{item.lastError}</p>}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void openOfflineDraftForEdit(item)}
                        className="epigraphi-btn-secondary px-3 py-2 text-xs"
                      >
                        {lang === "ar" ? "فتح وتحرير" : "Edit"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeOfflineDraft(item.localId)}
                        aria-label="Delete local draft"
                        className="p-2 rounded-lg text-red-400 hover:bg-red-950/30"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === "review" && (
          <FieldReviewModerator
            isAdmin={isAdmin}
            adminUserId={user?.uid || ""}
            adminEmail={user?.email}
            duplicates={duplicates}
            records={remoteRecords}
            historyByRecord={historyByRecord}
            onSelectLinkedExisting={(existingId) => {
              setDraft((p) => ({
                ...p,
                researcherNotes: `${p.researcherNotes}\nLinked candidate existing record: ${existingId}`.trim(),
              }));
              toast.success(
                lang === "ar"
                  ? "تم توثيق رابط السجل المرشح في ملاحظات الباحث دون حذف أي بيانات."
                  : "Linked candidate reference logged without modifying existing record.",
              );
            }}
            onRefreshQueue={loadRemoteData}
          />
        )}
      </div>
    </AppShell>
  );
};

export default FieldExplorer;
