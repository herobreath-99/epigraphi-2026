import { useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Calendar,
  Check,
  Database,
  ExternalLink,
  ImagePlus,
  Loader2,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  edcsToComparisonSpecimen,
  scanToComparisonSpecimen,
} from "@/lib/comparativeEngine";
import {
  searchEdcsInscriptions,
  type EdcsSearchResponse,
} from "@/lib/epigraphiApi";
import {
  compressImageThumbnail,
  type ComparisonSpecimenItem,
  type EdcsReferenceRecord,
  type ScanRecord,
} from "@/lib/firestoreStore";
import { toast } from "sonner";

interface Props {
  lang: "ar" | "fr" | "en";
  savedScans: ScanRecord[];
  loadingScans: boolean;
  selectedSpecimens: ComparisonSpecimenItem[];
  onAddSpecimen: (specimen: ComparisonSpecimenItem) => void;
  onRemoveSpecimen: (slotId: string) => void;
}

export default function SpecimenSelectorDrawer({
  lang,
  savedScans,
  loadingScans,
  selectedSpecimens,
  onAddSpecimen,
  onRemoveSpecimen,
}: Props) {
  const isAr = lang === "ar";
  const isFr = lang === "fr";
  const [sourceTab, setSourceTab] = useState<"library" | "upload" | "edcs">("library");
  const [searchTerm, setSearchTerm] = useState("");

  // Device upload form
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadSite, setUploadSite] = useState("");
  const [uploadPeriod, setUploadPeriod] = useState("");
  const [uploadScript, setUploadScript] = useState("");
  const [uploadText, setUploadText] = useState("");
  const [uploadPreview, setUploadPreview] = useState<string | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Live EDCS lookup inside selector
  const [edcsQuery, setEdcsQuery] = useState("");
  const [edcsSearching, setEdcsSearching] = useState(false);
  const [edcsResults, setEdcsResults] = useState<EdcsSearchResponse["results"]>([]);
  const [edcsError, setEdcsError] = useState<string | null>(null);

  const selectedScanIds = useMemo(
    () => new Set(selectedSpecimens.map((s) => s.scanId).filter(Boolean) as string[]),
    [selectedSpecimens],
  );

  const filteredScans = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return savedScans;
    return savedScans.filter((s) => {
      const hay = [
        s.title,
        s.fragment_id,
        s.site,
        s.region,
        s.script_type,
        s.analysis?.ocrOriginalText,
        s.manual_transcription,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [savedScans, searchTerm]);

  const handleToggleScan = (scan: ScanRecord) => {
    const existing = selectedSpecimens.find((sp) => sp.scanId === scan.id);
    if (existing) {
      onRemoveSpecimen(existing.slotId);
      return;
    }
    if (selectedSpecimens.length >= 8) {
      toast.info(isAr ? "الحد الأقصى 8 نقوش في الجلسة الواحدة." : "Maximum 8 specimens per comparison session.");
      return;
    }
    const source = scan.enhanced_settings ? "lab" : "library";
    onAddSpecimen(scanToComparisonSpecimen(scan, source));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    try {
      const reader = new FileReader();
      const rawUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const compressed = await compressImageThumbnail(rawUrl);
      setUploadPreview(compressed || rawUrl);
      if (!uploadTitle.trim()) {
        setUploadTitle(file.name.replace(/\.[^/.]+$/, ""));
      }
    } catch {
      toast.error(isAr ? "تعذر قراءة الصورة." : "Could not read image file.");
    } finally {
      setUploadingFile(false);
    }
  };

  const handleAddUploadedSpecimen = () => {
    if (!uploadPreview && !uploadText.trim()) {
      toast.error(isAr ? "يرجى اختيار صورة أو إدخال نص على الأقل." : "Select an image or provide transcription text.");
      return;
    }
    const item: ComparisonSpecimenItem = {
      slotId: `upload-${Date.now().toString(36)}`,
      sourceType: "upload",
      scanId: null,
      edcsId: null,
      title: uploadTitle.trim() || (isAr ? "نقش مرفوع من الجهاز" : "Uploaded Specimen"),
      site: uploadSite.trim() || null,
      region: null,
      province: null,
      period: uploadPeriod.trim() || null,
      civilization: null,
      scriptType: uploadScript.trim() || null,
      languageDetected: null,
      dateAdded: new Date().toISOString(),
      verificationStatus: "user_provided",
      imageUrl: uploadPreview,
      enhancedImageUrl: null,
      ocrOriginalText: null,
      manualTranscription: uploadText.trim() || null,
      edcsPublishedText: null,
      ocrTokens: [],
      ocrLines: [],
      historicalEntities: [],
      lexiconEntries: [],
      epigraphicAbbreviations: [],
      notes: null,
    };
    onAddSpecimen(item);
    setUploadTitle("");
    setUploadSite("");
    setUploadPeriod("");
    setUploadScript("");
    setUploadText("");
    setUploadPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSearchEdcs = async () => {
    const q = edcsQuery.trim();
    if (!q) return;
    setEdcsSearching(true);
    setEdcsError(null);
    try {
      const isId = /^edcs[-_\s]?\d+$/i.test(q);
      const res = await searchEdcsInscriptions({
        edcsId: isId ? q : undefined,
        transcription: !isId ? q : undefined,
        site: !isId ? q : undefined,
      });
      setEdcsResults(res.results || []);
      if (!res.reachable) {
        setEdcsError(isAr ? "تعذر الوصول إلى خادم EDCS حالياً." : "EDCS server is currently unreachable.");
      }
    } catch (err) {
      setEdcsError(err instanceof Error ? err.message : "EDCS query failed");
    } finally {
      setEdcsSearching(false);
    }
  };

  const handleImportEdcs = (rec: EdcsReferenceRecord) => {
    if (selectedSpecimens.some((s) => s.edcsId === rec.edcsId)) {
      toast.info(isAr ? "هذا السجل مضاف مسبقاً للمقارنة." : "EDCS record already added.");
      return;
    }
    onAddSpecimen(edcsToComparisonSpecimen(rec));
    toast.success(isAr ? `تمت إضافة ${rec.edcsId} إلى المقارنة` : `Added ${rec.edcsId} to comparison`);
  };

  return (
    <div className="space-y-4">
      {/* Active Selected Specimens Strip */}
      <div className="rounded-3xl bg-[#140F0C]/90 border border-[#D5A644]/25 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#FFD36B]">
              {isAr
                ? `النقوش المختارة للمقارنة (${selectedSpecimens.length})`
                : isFr
                  ? `Inscriptions sélectionnées (${selectedSpecimens.length})`
                  : `Selected Specimens (${selectedSpecimens.length})`}
            </h2>
            <p className="text-xs text-[#C7B89D]">
              {isAr
                ? "تُعرض في البطاقات البيانات الموثقة والموجودة فعلياً فقط دون أي حشو أو تخمين."
                : "Cards strictly render documented, non-empty metadata fields only."}
            </p>
          </div>
          {selectedSpecimens.length < 2 && (
            <span className="text-xs font-medium text-amber-300">
              {isAr ? "يلزم نقشين (2+) لبدء المقارنة" : "Select 2+ inscriptions"}
            </span>
          )}
        </div>

        {selectedSpecimens.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#D5A644]/25 p-5 text-center text-xs text-[#A39278]">
            {isAr
              ? "اختر نقشين أو أكثر من المكتبة أو ارفع صوراً جديدة أو استورد سجلات EDCS أدناه."
              : "Pick 2 or more inscriptions from Library, Device Upload, or Live EDCS below."}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {selectedSpecimens.map((sp, idx) => (
              <div
                key={sp.slotId}
                className="rounded-2xl bg-[#0B0908]/85 border border-[#D5A644]/25 p-3 flex gap-3 items-start"
              >
                <div className="w-16 h-16 rounded-xl bg-[#1B120D] border border-[#D5A644]/20 overflow-hidden shrink-0 flex items-center justify-center">
                  {sp.imageUrl || sp.enhancedImageUrl ? (
                    <img
                      src={sp.enhancedImageUrl || sp.imageUrl || ""}
                      alt={sp.title}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <Database className="w-5 h-5 text-[#D5A644]/60" />
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#FFF8E9] truncate">
                        #{idx + 1} · {sp.title}
                      </p>
                      <p className="text-[11px] text-[#C7B89D] truncate">
                        {sp.sourceType.toUpperCase()}
                        {sp.edcsId ? ` · ${sp.edcsId}` : sp.scanId ? ` · ID:${sp.scanId.slice(0, 6)}` : ""}
                        {" · "}
                        <span
                          className={
                            sp.verificationStatus === "verified"
                              ? "text-emerald-400"
                              : sp.verificationStatus === "user_provided"
                                ? "text-amber-300"
                                : "text-[#A39278]"
                          }
                        >
                          {sp.verificationStatus === "verified"
                            ? isAr ? "موثق" : "Verified"
                            : sp.verificationStatus === "user_provided"
                              ? isAr ? "مدخل من الباحث" : "User-provided"
                              : isAr ? "غير موثق" : "Unverified"}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveSpecimen(sp.slotId)}
                      aria-label={`Remove ${sp.title}`}
                      className="p-1.5 rounded-lg text-[#A39278] hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Strictly real, populated metadata fields only */}
                  <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] text-[#C7B89D]">
                    {sp.site && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#D5A644]" />
                        {sp.site}
                      </span>
                    )}
                    {sp.period && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-[#D5A644]" />
                        {sp.period}
                      </span>
                    )}
                    {sp.scriptType && <span>{sp.scriptType}</span>}
                    {sp.dateAdded && (
                      <span className="font-mono tabular-nums text-[10px] text-[#8E7D64]">
                        {sp.dateAdded.slice(0, 10)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Source Tabs: Library | Device Upload | Live EDCS */}
      <div className="rounded-3xl bg-[#140F0C]/90 border border-[#D5A644]/20 p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-2 border-b border-[#D5A644]/15 pb-3">
          <button
            type="button"
            onClick={() => setSourceTab("library")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
              sourceTab === "library"
                ? "bg-[#D5A644] text-[#0B0908]"
                : "bg-[#1B120D] text-[#E6DAC3] border border-[#D5A644]/20 hover:border-[#D5A644]/50"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            {isAr ? "من المكتبة والمختبر" : isFr ? "Bibliothèque & Labo" : "Library & Lab Archive"}
          </button>

          <button
            type="button"
            onClick={() => setSourceTab("upload")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
              sourceTab === "upload"
                ? "bg-[#D5A644] text-[#0B0908]"
                : "bg-[#1B120D] text-[#E6DAC3] border border-[#D5A644]/20 hover:border-[#D5A644]/50"
            }`}
          >
            <ImagePlus className="w-3.5 h-3.5" />
            {isAr ? "رفع نقش جديد" : isFr ? "Importer une image" : "Upload New Inscription"}
          </button>

          <button
            type="button"
            onClick={() => setSourceTab("edcs")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
              sourceTab === "edcs"
                ? "bg-[#D5A644] text-[#0B0908]"
                : "bg-[#1B120D] text-[#E6DAC3] border border-[#D5A644]/20 hover:border-[#D5A644]/50"
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            {isAr ? "بحث واستيراد EDCS المباشر" : isFr ? "Importer depuis EDCS" : "Live EDCS Corpus Search"}
          </button>
        </div>

        {/* Tab 1: Library & Lab Scans */}
        {sourceTab === "library" && (
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#A39278] absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={
                  isAr
                    ? "ابحث في نقوشك المحفوظة حسب العنوان، الموقع، النص..."
                    : "Search saved archive by title, site, script, OCR text..."
                }
                className="w-full ps-9 pe-9 py-2.5 rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/25 text-xs text-[#FFF8E9] placeholder:text-[#8E7D64] focus:outline-none focus:border-[#FFD36B]"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="absolute top-1/2 -translate-y-1/2 end-2.5 text-[#A39278] hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {loadingScans ? (
              <div className="flex items-center justify-center py-6 gap-2 text-xs text-[#C7B89D]">
                <Loader2 className="w-4 h-4 animate-spin text-[#FFD36B]" />
                {isAr ? "جاري جلب نقوش المكتبة..." : "Loading saved scans..."}
              </div>
            ) : filteredScans.length === 0 ? (
              <p className="text-xs text-[#A39278] text-center py-4">
                {isAr ? "لا توجد نقوش مطابقة في مكتبتك حالياً." : "No matching saved scans found."}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto pe-1">
                {filteredScans.map((scan) => {
                  const isPicked = selectedScanIds.has(scan.id);
                  return (
                    <button
                      key={scan.id}
                      type="button"
                      onClick={() => handleToggleScan(scan)}
                      className={`text-start p-2.5 rounded-2xl border transition-all flex items-center gap-2.5 ${
                        isPicked
                          ? "bg-[#D5A644]/15 border-[#FFD36B] text-[#FFF8E9]"
                          : "bg-[#0B0908]/70 border-[#D5A644]/20 text-[#E6DAC3] hover:border-[#D5A644]/50"
                      }`}
                    >
                      <div className="w-12 h-12 rounded-xl bg-[#1B120D] overflow-hidden shrink-0 border border-[#D5A644]/15">
                        {scan.image_url || scan.enhanced_image_url ? (
                          <img
                            src={scan.enhanced_image_url || scan.image_url || ""}
                            alt={scan.title || "Inscription"}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#8E7D64]">
                            <Sparkles className="w-4 h-4" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold truncate">
                          {scan.title || scan.fragment_id || scan.site || "Saved Scan"}
                        </p>
                        <p className="text-[11px] text-[#A39278] truncate">
                          {[scan.site || scan.analysis?.site, scan.script_type || scan.analysis?.writingSystem]
                            .filter(Boolean)
                            .join(" · ") || scan.created_at.slice(0, 10)}
                        </p>
                      </div>
                      <span
                        className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                          isPicked ? "bg-[#FFD36B] text-[#0B0908]" : "bg-[#1B120D] text-[#D5A644]"
                        }`}
                      >
                        {isPicked ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 2: New Device Upload */}
        {sourceTab === "upload" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-[#FFD36B]">
                {isAr ? "صورة النقش من الجهاز" : "Inscription Image File"}
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="block w-full text-xs text-[#C7B89D] file:me-3 file:py-2 file:px-3.5 file:rounded-xl file:border file:border-[#D5A644]/40 file:bg-[#1B120D] file:text-[#FFD36B] file:text-xs file:font-semibold hover:file:bg-[#D5A644]/15"
              />
              {uploadingFile && (
                <div className="flex items-center gap-2 text-xs text-[#FFD36B]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {isAr ? "جاري تحضير الصورة..." : "Preparing image..."}
                </div>
              )}
              {uploadPreview && (
                <img
                  src={uploadPreview}
                  alt="Preview"
                  className="max-h-40 rounded-2xl border border-[#D5A644]/30 object-contain bg-black/50"
                />
              )}
            </div>

            <div className="space-y-2.5">
              <input
                type="text"
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder={isAr ? "عنوان النقش / الرقم التعريفي" : "Specimen title or inventory ID"}
                className="w-full px-3 py-2 rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/25 text-xs text-[#FFF8E9]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={uploadSite}
                  onChange={(e) => setUploadSite(e.target.value)}
                  placeholder={isAr ? "الموقع (اختياري)" : "Site (optional)"}
                  className="px-3 py-2 rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/25 text-xs text-[#FFF8E9]"
                />
                <input
                  type="text"
                  value={uploadPeriod}
                  onChange={(e) => setUploadPeriod(e.target.value)}
                  placeholder={isAr ? "الفترة (اختياري)" : "Period (optional)"}
                  className="px-3 py-2 rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/25 text-xs text-[#FFF8E9]"
                />
              </div>
              <input
                type="text"
                value={uploadScript}
                onChange={(e) => setUploadScript(e.target.value)}
                placeholder={isAr ? "نظام الكتابة (اختياري، مثل: لاتينية)" : "Script system (e.g. Latin Capitals)"}
                className="w-full px-3 py-2 rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/25 text-xs text-[#FFF8E9]"
              />
              <textarea
                rows={2}
                value={uploadText}
                onChange={(e) => setUploadText(e.target.value)}
                placeholder={isAr ? "القراءة الأولية للنقش (اختياري)..." : "Transcription text (optional)..."}
                className="w-full px-3 py-2 rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/25 text-xs text-[#FFF8E9] font-mono"
              />
              <button
                type="button"
                onClick={handleAddUploadedSpecimen}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#D5A644] to-[#FFD36B] text-[#0B0908] text-xs font-bold hover:brightness-105 transition-all"
              >
                {isAr ? "إضافة إلى المقارنة (يُوسَم كبيانات باحث)" : "Add Uploaded Specimen to Comparison"}
              </button>
            </div>
          </div>
        )}

        {/* Tab 3: Live EDCS Search */}
        {sourceTab === "edcs" && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={edcsQuery}
                onChange={(e) => setEdcsQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearchEdcs()}
                placeholder={isAr ? "ابحث برقم EDCS-06100609 أو كلمة مثل Timgad / LEG III AVG" : "Search EDCS ID (EDCS-06100609), site (Thamugadi), or text..."}
                className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/25 text-xs text-[#FFF8E9]"
              />
              <button
                type="button"
                disabled={edcsSearching}
                onClick={handleSearchEdcs}
                className="px-4 py-2 rounded-xl bg-[#D5A644] text-[#0B0908] text-xs font-bold hover:bg-[#FFD36B] disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                {edcsSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                {isAr ? "استعلام مباشر" : "Query EDCS"}
              </button>
              <a
                href="https://edcs.hist.uzh.ch/fr/"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2 rounded-xl bg-[#1B120D] border border-[#D5A644]/30 text-xs text-[#FFD36B] inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                edcs.hist.uzh.ch
              </a>
            </div>

            {edcsError && <p className="text-xs text-amber-300">{edcsError}</p>}

            {edcsResults.length > 0 && (
              <div className="space-y-2 max-h-60 overflow-y-auto pe-1">
                {edcsResults.map((rec) => (
                  <div
                    key={rec.edcsId}
                    className="rounded-2xl bg-[#0B0908]/80 border border-[#D5A644]/25 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-[#FFD36B]">{rec.edcsId}</span>
                        <span className="text-[#C7B89D] truncate">{rec.publications[0] || rec.title}</span>
                        {rec.place && <span className="text-[#A39278]">· {rec.place}</span>}
                        {rec.dating && <span className="text-[#A39278]">· {rec.dating}</span>}
                      </div>
                      {rec.rawText && (
                        <p className="text-[11px] font-mono text-[#E6DAC3] line-clamp-2">{rec.rawText}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleImportEdcs(rec)}
                      className="px-3 py-1.5 rounded-xl bg-[#D5A644]/20 border border-[#D5A644]/40 text-xs font-semibold text-[#FFD36B] hover:bg-[#D5A644]/30 shrink-0"
                    >
                      {isAr ? "إضافة للمقارنة" : "Import"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
