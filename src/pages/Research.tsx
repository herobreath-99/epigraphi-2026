import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  FolderPlus,
  Folder,
  Trash2,
  Save,
  Download,
  FileJson,
  Columns2,
  FileText,
  Quote,
  Tag,
  Plus,
  X,
  Loader2,
  Copy,
  Check,
  BookOpen,
} from "lucide-react";
import { motion } from "framer-motion";
import AppShell from "@/components/layout/AppShell";
import { SectionFadeIn } from "@/components/layout/PageTransition";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import {
  listUserScans,
  listResearchFolders,
  createResearchFolder,
  deleteResearchFolder,
  updateScanResearch,
  type ScanRecord,
  type ResearchFolderRecord,
  type ScanAnalysis,
} from "@/lib/firestoreStore";
import { exportAnalysisPdf } from "@/lib/exportPdf";
import { toast } from "sonner";

const Research = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, lang } = useLanguage();
  const navState = (location.state as { scanId?: string; scanRecord?: ScanRecord; analysis?: ScanAnalysis } | null) ?? null;

  const [scans, setScans] = useState<ScanRecord[]>([]);
  const [folders, setFolders] = useState<ResearchFolderRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedFolderId, setSelectedFolderId] = useState<string>("all");
  const [selectedScanId, setSelectedScanId] = useState<string>(navState?.scanId ?? navState?.scanRecord?.id ?? "");
  const [compareScanId, setCompareScanId] = useState<string>("");

  const [newFolderName, setNewFolderName] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);

  const [activeTab, setActiveTab] = useState<"editor" | "compare" | "cite">("editor");
  const [leidenText, setLeidenText] = useState("");
  const [notes, setNotes] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [newTag, setNewTag] = useState("");
  const [folderAssign, setFolderAssign] = useState<string>("");
  const [customRef, setCustomRef] = useState("");
  const [saving, setSaving] = useState(false);

  const [citationStyle, setCitationStyle] = useState<"apa" | "bibtex" | "chicago">("apa");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    Promise.all([listUserScans(user.id), listResearchFolders(user.id)])
      .then(([scanData, folderData]) => {
        if (cancelled) return;
        setScans(scanData);
        setFolders(folderData);
        const initial =
          scanData.find((s) => s.id === (navState?.scanId ?? navState?.scanRecord?.id)) ?? scanData[0] ?? null;
        if (initial) {
          setSelectedScanId(initial.id);
          hydrateEditor(initial);
          if (scanData.length > 1) setCompareScanId(scanData.find((s) => s.id !== initial.id)?.id ?? "");
        }
      })
      .catch(console.error)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const hydrateEditor = (scan: ScanRecord) => {
    setLeidenText(
      scan.manual_transcription ?? scan.analysis?.diplomatic?.content ?? scan.analysis?.ocrOriginalText ?? "",
    );
    setNotes(scan.notes ?? "");
    setTags(scan.tags ?? []);
    setFolderAssign(scan.folder_id ?? "");
  };

  const selectedScan = scans.find((s) => s.id === selectedScanId) ?? null;
  const compareScan = scans.find((s) => s.id === compareScanId) ?? null;

  const visibleScans =
    selectedFolderId === "all"
      ? scans
      : selectedFolderId === "unfiled"
      ? scans.filter((s) => !s.folder_id)
      : scans.filter((s) => s.folder_id === selectedFolderId);

  const handleSelectScan = (scan: ScanRecord) => {
    setSelectedScanId(scan.id);
    hydrateEditor(scan);
  };

  const handleCreateFolder = async () => {
    if (!user || !newFolderName.trim()) return;
    setCreatingFolder(true);
    try {
      const id = await createResearchFolder(user.id, { name: newFolderName.trim() });
      const created: ResearchFolderRecord = {
        id,
        userId: user.id,
        name: newFolderName.trim(),
        description: null,
        color: "#C69A48",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setFolders((prev) => [created, ...prev]);
      setNewFolderName("");
      toast.success(lang === "ar" ? "تم إنشاء مجلد البحث" : "Folder created");
    } catch {
      toast.error(lang === "ar" ? "تعذر إنشاء المجلد" : "Failed to create folder");
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleDeleteFolder = async (folderId: string) => {
    try {
      await deleteResearchFolder(folderId);
      setFolders((prev) => prev.filter((f) => f.id !== folderId));
      if (selectedFolderId === folderId) setSelectedFolderId("all");
      toast.success(lang === "ar" ? "تم حذف المجلد" : "Folder deleted");
    } catch {
      toast.error(lang === "ar" ? "فشل حذف المجلد" : "Delete failed");
    }
  };

  const handleSaveWorkspace = async () => {
    if (!selectedScan) return;
    setSaving(true);
    try {
      const existingRefs = selectedScan.analysis?.references ?? [];
      const updatedAnalysis = customRef.trim()
        ? {
            ...(selectedScan.analysis ?? {}),
            references: [...existingRefs, customRef.trim()],
          }
        : selectedScan.analysis;

      await updateScanResearch(selectedScan.id, {
        manualTranscription: leidenText,
        notes,
        tags,
        folderId: folderAssign || null,
        analysis: updatedAnalysis,
      });

      setScans((prev) =>
        prev.map((s) =>
          s.id === selectedScan.id
            ? {
                ...s,
                manual_transcription: leidenText,
                notes,
                tags,
                folder_id: folderAssign || null,
                analysis: updatedAnalysis,
              }
            : s,
        ),
      );
      setCustomRef("");
      toast.success(lang === "ar" ? "تم حفظ الملاحظات والتحرير في السحابة" : "Research changes saved");
    } catch {
      toast.error(lang === "ar" ? "تعذر الحفظ" : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handleAddTag = () => {
    const clean = newTag.trim();
    if (!clean || tags.includes(clean)) return;
    setTags((prev) => [...prev, clean].slice(0, 20));
    setNewTag("");
  };

  const generateCitation = () => {
    const fid = selectedScan?.analysis?.fragmentId ?? selectedScan?.fragment_id ?? "EP-DZ-SCAN";
    const site = selectedScan?.site ?? selectedScan?.analysis?.site ?? "Algeria";
    const year = new Date().getFullYear();
    if (citationStyle === "bibtex") {
      return `@misc{epigraphi_${fid.toLowerCase().replace(/[^a-z0-9]/g, "_")},\n  title = {Epigraphic Analysis: ${fid}},\n  author = {Epigraphi DZ Research Platform},\n  year = {${year}},\n  note = {Provenance: ${site}}\n}`;
    }
    if (citationStyle === "chicago") {
      return `Epigraphi DZ. "${fid}: Epigraphic Analysis." ${site}. Accessed ${new Date().toISOString().slice(0, 10)}.`;
    }
    return `Epigraphi DZ (${year}). Epigraphic Analysis: ${fid} [${site}]. Epigraphi DZ Platform.`;
  };

  const handleExportJson = () => {
    if (!selectedScan) return;
    const blob = new Blob([JSON.stringify(selectedScan, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `epigraphi-${selectedScan.fragment_id ?? selectedScan.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(lang === "ar" ? "تم تصدير ملف JSON العلمي" : "Structured JSON exported");
  };

  return (
    <AppShell
      title={t("research", "researchMode")}
      subtitle={
        lang === "ar"
          ? "إدارة المجلدات، التدوين وفق ليدن، الملاحظات الخاصة، والمقارنة والتصدير العلمي"
          : "Folders, Leiden transcription, private notes, multi-scan comparison & PDF/JSON export"
      }
      activeScanContext={(selectedScan?.analysis as Record<string, unknown>) ?? null}
    >
      {loading ? (
        <div className="epigraphi-glass p-14 flex justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#FFD36B]" />
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-5">
          {/* Left Column: Folders & Saved Scans */}
          <SectionFadeIn className="lg:col-span-4 space-y-4">
            {/* Folder Creator */}
            <div className="epigraphi-glass p-4 space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#FFD36B]">
                {lang === "ar" ? "مجلدات البحث" : "Research Folders"}
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder={lang === "ar" ? "اسم مجلد جديد..." : "New folder name..."}
                  className="flex-1 h-9 rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/25 px-3 text-xs text-[#FFF8E9] focus:outline-none focus:border-[#FFD36B]/70 transition-colors"
                />
                <button
                  type="button"
                  disabled={creatingFolder || !newFolderName.trim()}
                  onClick={handleCreateFolder}
                  className="h-9 px-3 rounded-xl gold-cta flex items-center justify-center disabled:opacity-40"
                >
                  <FolderPlus className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1 max-h-48 overflow-y-auto">
                <button
                  type="button"
                  onClick={() => setSelectedFolderId("all")}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-colors ${
                    selectedFolderId === "all"
                      ? "bg-[#302014] border border-[#D5A644]/35 text-[#FFD36B] font-semibold"
                      : "text-[#B5A58E] hover:bg-[#302014]/40 hover:text-[#FFF8E9]"
                  }`}
                >
                  <span>{lang === "ar" ? "جميع النقوش المحفوظة" : "All Saved Inscriptions"}</span>
                  <span className="font-mono tabular-nums">{scans.length}</span>
                </button>
                {folders.map((f) => (
                  <div key={f.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setSelectedFolderId(f.id)}
                      className={`flex-1 flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-colors ${
                        selectedFolderId === f.id
                          ? "bg-[#302014] border border-[#D5A644]/35 text-[#FFD36B] font-semibold"
                          : "text-[#B5A58E] hover:bg-[#302014]/40 hover:text-[#FFF8E9]"
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Folder className="w-3.5 h-3.5 text-[#FFD36B] shrink-0" />
                        <span className="truncate">{f.name}</span>
                      </span>
                      <span className="font-mono tabular-nums">{scans.filter((s) => s.folder_id === f.id).length}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteFolder(f.id)}
                      className="p-1.5 rounded-lg text-[#B5A58E] hover:text-red-400 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Inscription Selector List */}
            <div className="epigraphi-glass p-4 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-[#FFD36B]">
                {lang === "ar" ? "السجلات" : "Archived Scans"} ({visibleScans.length})
              </p>
              {visibleScans.length === 0 ? (
                <div className="py-6 text-center space-y-2 text-xs text-[#B5A58E]">
                  <p>{lang === "ar" ? "لا توجد نقوش في هذا المجلد" : "No scans in this view"}</p>
                  <button
                    type="button"
                    onClick={() => navigate("/scanner")}
                    className="text-[#F3DDAA] underline"
                  >
                    {t("dashboard", "startAnalysisBtn")}
                  </button>
                </div>
              ) : (
                <div className="space-y-2 max-h-[400px] overflow-y-auto">
                  {visibleScans.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectScan(s)}
                      className={`w-full p-2.5 rounded-xl border text-start flex items-center gap-2.5 transition-all ${
                        selectedScanId === s.id
                          ? "border-[#FFD36B]/65 bg-gradient-to-r from-[#302014] to-[#1B120D] shadow-[0_0_20px_-8px_rgba(213,166,68,0.3)]"
                          : "border-[#D5A644]/18 bg-[#0B0908]/65 hover:border-[#D5A644]/45"
                      }`}
                    >
                      <div className="w-11 h-11 rounded-lg bg-[#1B120D] border border-[#D5A644]/20 overflow-hidden shrink-0 flex items-center justify-center">
                        {s.image_url ? (
                          <img src={s.image_url} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                        ) : (
                          <BookOpen className="w-4 h-4 text-[#B5A58E]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-mono font-bold text-[#F3DDAA] truncate">
                          {s.analysis?.fragmentId ?? s.title ?? "SCAN"}
                        </p>
                        <p className="text-[11px] text-[#B5A58E] truncate">
                          {s.site ?? s.script_type ?? "—"}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </SectionFadeIn>

          {/* Right Workspace */}
          <SectionFadeIn delay={0.05} className="lg:col-span-8 space-y-4">
            {!selectedScan ? (
              <div className="epigraphi-glass-gold p-10 text-center space-y-3">
                <BookOpen className="w-10 h-10 text-[#FFD36B]/65 mx-auto" />
                <p className="text-sm font-bold text-[#FFF8E9]">
                  {lang === "ar" ? "قم بتحليل نقش أولاً لفتحه في مساحة البحث" : "Analyze an inscription first to edit it here"}
                </p>
                <button
                  type="button"
                  onClick={() => navigate("/scanner")}
                  className="gold-cta px-5 py-2.5 rounded-xl text-xs font-bold"
                >
                  {t("dashboard", "startAnalysisBtn")}
                </button>
              </div>
            ) : (
              <>
                {/* Workspace Sub-tabs */}
                <div className="flex flex-wrap items-center justify-between gap-2 epigraphi-glass p-2.5">
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        { id: "editor", icon: FileText, label: t("research", "leidenEditor") },
                        { id: "compare", icon: Columns2, label: t("research", "compare") },
                        { id: "cite", icon: Quote, label: t("research", "cite") },
                      ] as const
                    ).map((tb) => {
                      const active = activeTab === tb.id;
                      return (
                        <button
                          key={tb.id}
                          type="button"
                          onClick={() => setActiveTab(tb.id)}
                          className={`relative flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                            active ? "text-[#0B0908]" : "text-[#B5A58E] hover:text-[#FFF8E9]"
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="research-tab-pill"
                              transition={{ type: "spring", stiffness: 380, damping: 32 }}
                              className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#F3DDAA] via-[#FFD36B] to-[#D5A644] shadow-[0_4px_12px_rgba(213,166,68,0.28)]"
                            />
                          )}
                          <tb.icon className="relative z-10 w-3.5 h-3.5" />
                          <span className="relative z-10">{tb.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveWorkspace}
                    className="gold-cta px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>{t("common", "save")}</span>
                  </button>
                </div>

                {activeTab === "editor" && (
                  <div className="space-y-4">
                    {/* Folder + Tags */}
                    <div className="epigraphi-glass p-4 grid sm:grid-cols-2 gap-4">
                      <div>
                        <label className="text-[11px] font-semibold text-[#C69A48] block mb-1.5">
                          {lang === "ar" ? "تعيين لمجلد البحث" : "Assign to Folder"}
                        </label>
                        <select
                          value={folderAssign}
                          onChange={(e) => setFolderAssign(e.target.value)}
                          className="w-full h-10 rounded-xl bg-[#100D0B] border border-[#C69A48]/25 px-3 text-xs text-[#F1E8D5]"
                        >
                          <option value="">{lang === "ar" ? "بدون مجلد" : "No folder"}</option>
                          {folders.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-[#C69A48] block mb-1.5">
                          {lang === "ar" ? "الوسوم البحثية (Tags)" : "Research Tags"}
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={newTag}
                            onChange={(e) => setNewTag(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleAddTag();
                              }
                            }}
                            placeholder={lang === "ar" ? "مثال: جنائزي، تراجان..." : "e.g. funerary, Trajan..."}
                            className="flex-1 h-10 rounded-xl bg-[#100D0B] border border-[#C69A48]/25 px-3 text-xs text-[#F1E8D5]"
                          />
                          <button
                            type="button"
                            onClick={handleAddTag}
                            className="h-10 px-3 rounded-xl border border-[#C69A48]/35 bg-[#241810] text-[#E9D4A5]"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </div>
                        {tags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {tags.map((tg) => (
                              <span
                                key={tg}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#C69A48]/15 border border-[#C69A48]/30 px-2 py-0.5 text-[11px] text-[#E9D4A5]"
                              >
                                <Tag className="w-3 h-3" />
                                {tg}
                                <button type="button" onClick={() => setTags((p) => p.filter((x) => x !== tg))}>
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Manual Leiden Editor */}
                    <div className="epigraphi-glass p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-[#E9D4A5]">
                          {t("research", "diplomaticText")}
                        </h3>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(leidenText);
                            toast.success(t("common", "copied"));
                          }}
                          className="text-xs text-[#A99B86] hover:text-[#E9D4A5] flex items-center gap-1"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>{t("common", "copy")}</span>
                        </button>
                      </div>
                      <textarea
                        value={leidenText}
                        onChange={(e) => setLeidenText(e.target.value)}
                        dir="ltr"
                        rows={5}
                        placeholder={t("research", "enterLeidenText")}
                        className="w-full rounded-xl bg-[#100D0B] border border-[#C69A48]/30 p-3.5 font-mono text-sm text-[#F1E8D5] focus:outline-none focus:border-[#C69A48]"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {["[---]", "[ ]", "( )", "⌜ ⌝", "{{ }}", "vac.", "sic", "·"].map((sym) => (
                          <button
                            key={sym}
                            type="button"
                            onClick={() => setLeidenText((prev) => `${prev}${prev ? " " : ""}${sym}`)}
                            className="px-2.5 py-1 rounded-lg border border-[#C69A48]/25 bg-[#1B130E] font-mono text-xs text-[#E9D4A5] hover:border-[#C69A48]"
                          >
                            {sym}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Private Notes + Attach Ref */}
                    <div className="epigraphi-glass p-4 space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#E9D4A5]">
                        {t("research", "normalizedReading")}
                      </h3>
                      <textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        rows={4}
                        placeholder={
                          lang === "ar"
                            ? "سجّل ملاحظاتك الميدانية ومقارناتك العلمية هنا..."
                            : "Record private archaeological field notes and hypothesis commentary..."
                        }
                        className="w-full rounded-xl bg-[#100D0B] border border-[#C69A48]/25 p-3.5 text-sm text-[#F1E8D5] focus:outline-none focus:border-[#C69A48]"
                      />

                      <div>
                        <label className="text-[11px] font-semibold text-[#C69A48] block mb-1">
                          {lang === "ar" ? "إرفاق مرجع علمي إضافي" : "Attach Additional Reference"}
                        </label>
                        <input
                          type="text"
                          value={customRef}
                          onChange={(e) => setCustomRef(e.target.value)}
                          placeholder="e.g. CIL VIII 2394 — Corpus Inscriptionum Latinarum"
                          className="w-full h-10 rounded-xl bg-[#100D0B] border border-[#C69A48]/25 px-3 text-xs font-mono text-[#F1E8D5]"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === "compare" && (
                  <div className="space-y-4">
                    {/* Compare Multiple Inscriptions */}
                    <div className="epigraphi-glass p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-bold text-[#E9D4A5]">
                          {lang === "ar" ? "مقارنة نقوش متعددة جنباً إلى جنب" : "Compare Two Saved Inscriptions"}
                        </h3>
                        <select
                          value={compareScanId}
                          onChange={(e) => setCompareScanId(e.target.value)}
                          className="h-9 rounded-lg bg-[#100D0B] border border-[#C69A48]/30 px-2.5 text-xs text-[#F1E8D5]"
                        >
                          <option value="">{lang === "ar" ? "اختر نقشاً للمقارنة..." : "Select scan to compare..."}</option>
                          {scans
                            .filter((s) => s.id !== selectedScan.id)
                            .map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.analysis?.fragmentId ?? s.title ?? s.id} ({s.site ?? "—"})
                              </option>
                            ))}
                        </select>
                      </div>

                      <div className="grid md:grid-cols-2 gap-4">
                        {[selectedScan, compareScan].map((item, idx) => (
                          <div
                            key={idx}
                            className="rounded-xl border border-[#C69A48]/20 bg-[#100D0B]/70 p-3 space-y-2.5"
                          >
                            {!item ? (
                              <p className="text-xs text-[#A99B86] py-8 text-center">
                                {lang === "ar" ? "اختر نقشاً ثانياً من القائمة للمقارنة" : "Select a second scan above"}
                              </p>
                            ) : (
                              <>
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-mono font-bold text-[#E9D4A5]">
                                    {item.analysis?.fragmentId ?? item.title}
                                  </span>
                                  <span className="text-[#A99B86]">{item.site ?? "—"}</span>
                                </div>
                                {item.image_url && (
                                  <img
                                    src={item.image_url}
                                    alt=""
                                    className="w-full h-36 object-contain rounded-lg bg-black/50"
                                  />
                                )}
                                <div className="rounded-lg bg-[#1B130E] p-2.5 font-mono text-xs text-[#F1E8D5] whitespace-pre-wrap" dir="ltr">
                                  {item.manual_transcription ??
                                    item.analysis?.ocrOriginalText ??
                                    item.analysis?.diplomatic?.content ??
                                    "—"}
                                </div>
                                <p className="text-xs text-[#A99B86] leading-relaxed">
                                  {lang === "fr"
                                    ? item.analysis?.translation?.fr
                                    : lang === "en"
                                    ? item.analysis?.translation?.en
                                    : item.analysis?.translation?.ar}
                                </p>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* OCR Version History Comparison */}
                    {selectedScan.ocr_versions && selectedScan.ocr_versions.length > 0 && (
                      <div className="epigraphi-glass p-4 space-y-2.5">
                        <h3 className="text-xs font-bold text-[#E9D4A5]">
                          {lang === "ar" ? "سجل إصدارات القراءة (OCR Versions)" : "Saved OCR Versions"}
                        </h3>
                        <div className="space-y-2">
                          {selectedScan.ocr_versions.map((ver) => (
                            <div
                              key={ver.id}
                              className="rounded-xl border border-[#C69A48]/20 bg-[#100D0B]/70 p-3 space-y-1"
                            >
                              <div className="flex items-center justify-between text-[11px] text-[#C69A48] font-mono">
                                <span>{ver.label}</span>
                                <span>{ver.confidence != null ? `${ver.confidence}%` : ""}</span>
                              </div>
                              <p className="font-mono text-xs text-[#F1E8D5] whitespace-pre-wrap" dir="ltr">
                                {ver.text}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === "cite" && (
                  <div className="epigraphi-glass p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-[#E9D4A5]">{t("research", "generateCitation")}</h3>
                      <div className="flex gap-1.5">
                        {(["apa", "bibtex", "chicago"] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setCitationStyle(st)}
                            className={`px-3 py-1 rounded-lg text-xs font-mono uppercase ${
                              citationStyle === st ? "bg-[#C69A48] text-[#100D0B] font-bold" : "bg-[#1B130E] text-[#A99B86]"
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="relative rounded-xl border border-[#C69A48]/25 bg-[#100D0B] p-4 font-mono text-xs text-[#F1E8D5] whitespace-pre-wrap" dir="ltr">
                      {generateCitation()}
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(generateCitation());
                          setCopied(true);
                          toast.success(t("research", "copiedToClipboard"));
                          setTimeout(() => setCopied(false), 1800);
                        }}
                        className="absolute top-3 right-3 p-1.5 rounded-lg bg-[#241810] text-[#E9D4A5]"
                      >
                        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3 pt-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await exportAnalysisPdf({
                            analysis: selectedScan.analysis ?? { fragmentId: selectedScan.title ?? selectedScan.id },
                            originalImageUrl: selectedScan.image_url,
                            enhancedImageUrl: selectedScan.enhanced_image_url,
                            manualTranscription: leidenText,
                            notes,
                            tags,
                          });
                          toast.success(t("research", "reportExported"));
                        }}
                        className="gold-cta h-12 rounded-xl text-xs font-bold flex items-center justify-center gap-2"
                      >
                        <Download className="w-4 h-4" />
                        <span>{t("research", "exportFullReport")}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleExportJson}
                        className="epigraphi-btn-secondary h-12 text-xs font-bold flex items-center justify-center gap-2"
                      >
                        <FileJson className="w-4 h-4 text-[#FFD36B]" />
                        <span>{lang === "ar" ? "تصدير ملف بيانات JSON" : "Export Structured JSON"}</span>
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </SectionFadeIn>
        </div>
      )}
    </AppShell>
  );
};

export default Research;
