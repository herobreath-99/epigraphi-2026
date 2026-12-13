import { useState } from "react";
import {
  Copy,
  Check,
  Edit3,
  Save,
  Sparkles,
  Loader2,
  History,
  Lock,
  Plus,
  RotateCcw,
} from "lucide-react";
import type {
  LineAnnotationEntry,
  OcrTokenClassification,
  OcrTokenEntry,
  ReadingRevisionEntry,
} from "@/lib/firestoreStore";
import type { Language } from "@/i18n/translations";

interface Props {
  lang: Language;
  ocrOriginalText: string;
  manualTranscription: string;
  lines: LineAnnotationEntry[];
  tokens: OcrTokenEntry[];
  revisions: ReadingRevisionEntry[];
  engineVersion?: string;
  canPersist: boolean;
  saving: boolean;
  reanalyzing: boolean;
  onSaveEdition: (payload: {
    manualText: string;
    lines: LineAnnotationEntry[];
    summary: string;
  }) => Promise<void>;
  onReanalyzeReading: (activeText: string) => Promise<void>;
  onCopy: (text: string, key: string) => void;
  copiedKey: string | null;
}

const LEIDEN_PALETTE = [
  { snippet: "[---]", labelAr: "فقدان غير محدد", labelFr: "Lacune", labelEn: "Lost span" },
  { snippet: "[abc]", labelAr: "استعادة", labelFr: "Restitution", labelEn: "Restored" },
  { snippet: "(abc)", labelAr: "توسيع اختصار", labelFr: "Développement", labelEn: "Expanded" },
  { snippet: "\u0323", labelAr: "نقطة تحت حرف غامض", labelFr: "Lettre incertaine", labelEn: "Underdot" },
  { snippet: "⟦abc⟧", labelAr: "كشط مقصود", labelFr: "Martelage", labelEn: "Erasure" },
  { snippet: " vac. ", labelAr: "فراغ متعمد", labelFr: "Vacat", labelEn: "Vacat" },
];

const STATUS_BADGE: Record<OcrTokenClassification, { ar: string; fr: string; en: string; cls: string }> = {
  confirmed: {
    ar: "مؤكد",
    fr: "Confirmé",
    en: "Confirmed",
    cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  },
  uncertain: {
    ar: "غير مؤكد",
    fr: "Incertain",
    en: "Uncertain",
    cls: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  },
  missing: {
    ar: "مفقود / غير مقروء",
    fr: "Manquant",
    en: "Missing",
    cls: "border-rose-500/40 bg-rose-500/10 text-rose-200",
  },
  suggested: {
    ar: "استعادة مقترحة",
    fr: "Suggéré",
    en: "Suggested",
    cls: "border-violet-400/50 border-dashed bg-violet-500/10 text-violet-200",
  },
};

export default function EpigraphicTranscriptionEditor({
  lang,
  ocrOriginalText,
  manualTranscription,
  lines,
  tokens,
  revisions,
  engineVersion,
  canPersist,
  saving,
  reanalyzing,
  onSaveEdition,
  onReanalyzeReading,
  onCopy,
  copiedKey,
}: Props) {
  const initialDraft = (manualTranscription || ocrOriginalText || "").trim();
  const [editing, setEditing] = useState(false);
  const [draftText, setDraftText] = useState(initialDraft);
  const [draftLines, setDraftLines] = useState<LineAnnotationEntry[]>(() =>
    lines.length > 0
      ? lines
      : initialDraft
      ? initialDraft.split(/\r?\n/).map((txt, idx) => ({
          lineNumber: idx + 1,
          text: txt,
          confidence: 80,
          status: txt.includes("[---]") ? "missing" : "confirmed",
        }))
      : [],
  );
  const [editSummary, setEditSummary] = useState("");
  const [showRevisions, setShowRevisions] = useState(false);

  const activeText = (manualTranscription || ocrOriginalText || "").trim();
  const hasManualDiff = Boolean(manualTranscription.trim() && manualTranscription.trim() !== ocrOriginalText.trim());

  const startEditing = () => {
    const seedText = activeText;
    setDraftText(seedText);
    if (lines.length > 0) {
      setDraftLines(lines);
    } else if (seedText) {
      setDraftLines(
        seedText.split(/\r?\n/).map((txt, idx) => ({
          lineNumber: idx + 1,
          text: txt,
          confidence: 80,
          status: txt.includes("[---]") ? "missing" : "confirmed",
        })),
      );
    }
    setEditing(true);
  };

  const syncLinesFromDraft = (text: string) => {
    setDraftText(text);
    const split = text.split(/\r?\n/);
    setDraftLines(
      split.map((t, idx) => ({
        lineNumber: idx + 1,
        text: t,
        notes: draftLines[idx]?.notes,
        confidence: draftLines[idx]?.confidence ?? 80,
        status: draftLines[idx]?.status ?? (t.includes("[---]") ? "missing" : "confirmed"),
        box: draftLines[idx]?.box ?? null,
      })),
    );
  };

  const updateSingleLine = (idx: number, patch: Partial<LineAnnotationEntry>) => {
    setDraftLines((prev) => {
      const next = prev.map((ln, i) => (i === idx ? { ...ln, ...patch } : ln));
      setDraftText(next.map((n) => n.text).join("\n"));
      return next;
    });
  };

  const addLineRow = () => {
    setDraftLines((prev) => {
      const next: LineAnnotationEntry[] = [
        ...prev,
        { lineNumber: prev.length + 1, text: "", confidence: 0, status: "uncertain", notes: "" },
      ];
      return next;
    });
  };

  const handleSave = async () => {
    const cleanText = draftText.trim();
    const summary =
      editSummary.trim() ||
      (lang === "ar"
        ? "تعديل يدوي للقراءة النقوشية"
        : lang === "fr"
        ? "Édition manuelle de la lecture"
        : "Manual epigraphic reading edit");
    await onSaveEdition({ manualText: cleanText, lines: draftLines, summary });
    setEditSummary("");
    setEditing(false);
  };

  return (
    <div className="space-y-4">
      {/* 1. Preserved Automated OCR Text (Immutable Reference) */}
      <div className="epigraphi-glass p-4 sm:p-5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#D5A644]" />
              <span>
                {lang === "ar"
                  ? "النص الآلي المستخرج (OCR الأصلي محفوظ)"
                  : lang === "fr"
                  ? "OCR automatique original (conservé intact)"
                  : "Original Automated OCR (Preserved Verbatim)"}
              </span>
            </h3>
            <p className="text-[11px] text-[#B5A58E]">
              {lang === "ar"
                ? "لا يُمس النص الآلي الأصلي عند تحرير الباحث لضمان التتبع العلمي والمقارنة."
                : lang === "fr"
                ? "Le relevé OCR brut reste intact lors des révisions manuelles pour assurer la traçabilité."
                : "Automated extraction remains locked separately from researcher edits for full auditability."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {engineVersion && (
              <span className="font-mono text-[10px] text-[#B5A58E] hidden sm:inline">{engineVersion}</span>
            )}
            <button
              type="button"
              onClick={() => onCopy(ocrOriginalText, "orig-ocr")}
              className="p-2 rounded-lg border border-[#D5A644]/25 text-[#B5A58E] hover:text-[#FFD36B]"
              aria-label="Copy original OCR"
            >
              {copiedKey === "orig-ocr" ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div
          className="rounded-xl bg-[#0B0908]/95 border border-[#D5A644]/20 p-3.5 font-mono text-sm text-[#F1E8D5] whitespace-pre-wrap"
          dir="ltr"
        >
          {ocrOriginalText || "—"}
        </div>
      </div>

      {/* 2. Researcher Scientific Reading Editor + Leiden Tools */}
      <div className="epigraphi-glass-gold p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#FFD36B]">
              {lang === "ar"
                ? "محرر القراءة النقوشية العلمية (Leiden)"
                : lang === "fr"
                ? "Éditeur de Lecture Épigraphique (Leiden)"
                : "Scientific Epigraphic Reading Editor (Leiden)"}
            </h3>
            <p className="text-[11px] text-[#B5A58E]">
              {hasManualDiff
                ? lang === "ar"
                  ? "توجد قراءة محررة من الباحث مفصولة عن مخرجات OCR."
                  : lang === "fr"
                  ? "Édition chercheur active distincte du relevé OCR."
                  : "Active researcher edition stored independently from automated OCR."
                : lang === "ar"
                ? "عرض الأسطر الأصلية مع تصنيف الحروف وإضافة الملاحظات."
                : lang === "fr"
                ? "Affichage ligne par ligne avec statut critique et notes."
                : "Line-by-line display with Leiden epistemic markers & line notes."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowRevisions((v) => !v)}
              className="px-3 py-1.5 rounded-xl border border-[#D5A644]/30 text-xs text-[#F3DDAA] hover:border-[#FFD36B] flex items-center gap-1.5"
            >
              <History className="w-3.5 h-3.5" />
              <span>
                {lang === "ar" ? "سجل المراجعات" : lang === "fr" ? "Révisions" : "Revisions"} ({revisions.length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => (editing ? setEditing(false) : startEditing())}
              className="px-3 py-1.5 rounded-xl border border-[#D5A644]/40 bg-[#1B120D]/80 text-xs font-semibold text-[#FFD36B] hover:border-[#FFD36B] flex items-center gap-1.5"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>
                {editing
                  ? lang === "ar"
                    ? "إلغاء التحرير"
                    : "Cancel Edit"
                  : lang === "ar"
                  ? "تحرير القراءة"
                  : lang === "fr"
                  ? "Éditer la lecture"
                  : "Edit Reading"}
              </span>
            </button>

            <button
              type="button"
              disabled={reanalyzing || !activeText}
              onClick={() => onReanalyzeReading(editing ? draftText : activeText)}
              className="gold-cta px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              {reanalyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>
                {reanalyzing
                  ? lang === "ar"
                    ? "جاري إعادة التفسير..."
                    : "Re-analyzing..."
                  : lang === "ar"
                  ? "إعادة التحليل بعد التعديل"
                  : lang === "fr"
                  ? "Réanalyser après édition"
                  : "Re-analyze After Edit"}
              </span>
            </button>
          </div>
        </div>

        {editing ? (
          <div className="space-y-3 pt-1">
            {/* Leiden quick insert palette */}
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/20 p-2">
              <span className="text-[10px] font-bold text-[#D5A644] px-1">Leiden:</span>
              {LEIDEN_PALETTE.map((item) => (
                <button
                  key={item.snippet}
                  type="button"
                  onClick={() => syncLinesFromDraft(`${draftText}${item.snippet}`)}
                  className="px-2 py-1 rounded-lg border border-[#D5A644]/25 bg-[#1B120D] text-[11px] font-mono text-[#F3DDAA] hover:border-[#FFD36B] transition-colors"
                  title={lang === "ar" ? item.labelAr : lang === "fr" ? item.labelFr : item.labelEn}
                >
                  {item.snippet === "\u0323" ? "a\u0323" : item.snippet}{" "}
                  <span className="font-sans text-[10px] text-[#B5A58E]">
                    ({lang === "ar" ? item.labelAr : lang === "fr" ? item.labelFr : item.labelEn})
                  </span>
                </button>
              ))}
            </div>

            <textarea
              value={draftText}
              onChange={(e) => syncLinesFromDraft(e.target.value)}
              dir="ltr"
              rows={4}
              aria-label="Edit scientific epigraphic reading"
              className="w-full rounded-xl bg-[#0B0908] border border-[#D5A644]/40 p-3 font-mono text-sm text-[#FFF8E9] focus:outline-none focus:border-[#FFD36B]"
            />

            {/* Per-line scientific editing & tagging */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold text-[#F3DDAA]">
                  {lang === "ar" ? "الأسطر وحالتها الإبيغرافية" : lang === "fr" ? "Lignes & statut critique" : "Line-by-Line Epistemic Tags"}
                </span>
                <button
                  type="button"
                  onClick={addLineRow}
                  className="text-[#FFD36B] hover:underline flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{lang === "ar" ? "إضافة سطر" : "Add line"}</span>
                </button>
              </div>
              {draftLines.map((ln, idx) => (
                <div
                  key={`${ln.lineNumber}-${idx}`}
                  className="grid sm:grid-cols-12 gap-2 rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/20 p-2.5 items-center"
                >
                  <span className="sm:col-span-1 font-mono text-[11px] font-bold text-[#D5A644]">L{idx + 1}</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={ln.text}
                    onChange={(e) => updateSingleLine(idx, { text: e.target.value })}
                    className="sm:col-span-5 rounded-lg bg-[#1B120D] border border-[#D5A644]/25 px-2.5 py-1.5 font-mono text-xs text-[#FFF8E9]"
                  />
                  <select
                    value={ln.status ?? "confirmed"}
                    onChange={(e) => updateSingleLine(idx, { status: e.target.value as OcrTokenClassification })}
                    className="sm:col-span-3 rounded-lg bg-[#1B120D] border border-[#D5A644]/25 px-2 py-1.5 text-[11px] text-[#F3DDAA]"
                  >
                    <option value="confirmed">{STATUS_BADGE.confirmed[lang]}</option>
                    <option value="uncertain">{STATUS_BADGE.uncertain[lang]}</option>
                    <option value="missing">{STATUS_BADGE.missing[lang]}</option>
                    <option value="suggested">{STATUS_BADGE.suggested[lang]}</option>
                  </select>
                  <input
                    type="text"
                    value={ln.notes ?? ""}
                    onChange={(e) => updateSingleLine(idx, { notes: e.target.value })}
                    placeholder={lang === "ar" ? "ملاحظة على السطر..." : "Line note..."}
                    className="sm:col-span-3 rounded-lg bg-[#1B120D] border border-[#D5A644]/25 px-2.5 py-1.5 text-[11px] text-[#FFF8E9] placeholder:text-[#B5A58E]/60"
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="text"
                value={editSummary}
                onChange={(e) => setEditSummary(e.target.value)}
                placeholder={
                  lang === "ar"
                    ? "سبب التعديل (مثال: تصحيح قراءة S[A]RM في السطر 3)..."
                    : lang === "fr"
                    ? "Motif de la révision..."
                    : "Edit rationale (logged with your researcher identity)..."
                }
                className="flex-1 min-w-[200px] h-9 rounded-xl bg-[#0B0908] border border-[#D5A644]/30 px-3 text-xs text-[#FFF8E9] placeholder:text-[#B5A58E]/60"
              />
              <button
                type="button"
                onClick={() => syncLinesFromDraft(ocrOriginalText)}
                className="px-3 h-9 rounded-xl border border-[#D5A644]/25 text-xs text-[#B5A58E] hover:text-[#FFF8E9] flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{lang === "ar" ? "استعادة OCR" : "Reset to OCR"}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="gold-cta px-4 h-9 rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>
                  {canPersist
                    ? lang === "ar"
                      ? "حفظ القراءة في السجل"
                      : "Save Edition"
                    : lang === "ar"
                    ? "تطبيق مؤقتاً"
                    : "Apply Locally"}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div
              className="rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 p-3.5 font-mono text-sm sm:text-base text-[#FFF8E9] whitespace-pre-wrap"
              dir="ltr"
            >
              {activeText || "—"}
            </div>

            {lines.length > 0 && (
              <div className="divide-y divide-[#D5A644]/15 rounded-xl border border-[#D5A644]/20 bg-[#0B0908]/65">
                {lines.map((ln, idx) => {
                  const statusKey: OcrTokenClassification = ln.status ?? (ln.text.includes("[---]") ? "missing" : "confirmed");
                  const st = STATUS_BADGE[statusKey] ?? STATUS_BADGE.confirmed;
                  return (
                    <div key={`${ln.lineNumber}-${idx}`} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono text-[10px] font-bold text-[#D5A644] shrink-0">L{ln.lineNumber}</span>
                        <span className="font-mono text-[#FFF8E9] break-all" dir="ltr">
                          {ln.text}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {ln.notes && <span className="text-[11px] text-[#B5A58E]">{ln.notes}</span>}
                        <span className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${st.cls}`}>
                          {st[lang]}
                        </span>
                        <span className="font-mono text-[11px] text-[#F3DDAA] tabular-nums">{ln.confidence}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {tokens.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="text-[11px] font-semibold text-[#D5A644]">
                  {lang === "ar" ? "تمييز الكلمات والرموز:" : "Token-Level Certainty:"}
                </p>
                <div className="flex flex-wrap gap-1.5" dir="ltr">
                  {tokens.map((tok) => {
                    const meta = STATUS_BADGE[tok.classification] ?? STATUS_BADGE.uncertain;
                    return (
                      <span
                        key={tok.id}
                        title={tok.note || `${meta[lang]} · ${tok.confidence}%`}
                        className={`px-2 py-0.5 rounded-lg border font-mono text-xs inline-flex items-center gap-1 ${meta.cls}`}
                      >
                        <span>{tok.text}</span>
                        <span className="text-[9px] opacity-80 tabular-nums">{tok.confidence}%</span>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Revision History Timeline */}
        {showRevisions && (
          <div className="rounded-xl bg-[#0B0908]/90 border border-[#D5A644]/25 p-3 space-y-2">
            <p className="text-xs font-bold text-[#F3DDAA]">
              {lang === "ar" ? "سجل التعديلات والمراجعة العلمية" : "Scientific Revision Log"}
            </p>
            {revisions.length === 0 ? (
              <p className="text-[11px] text-[#B5A58E]">
                {lang === "ar"
                  ? "لم تُسجَّل تعديلات يدوية بعد؛ السجل يحفظ اسم الباحث والتوقيت تلقائياً عند كل تعديل."
                  : "No manual revisions logged yet. Edits are stamped with researcher identity & timestamp."}
              </p>
            ) : (
              <div className="divide-y divide-[#D5A644]/15 space-y-1">
                {revisions.map((rev) => (
                  <div key={rev.id} className="pt-2 first:pt-0 space-y-1 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-[#FFD36B]">
                        {rev.authorName || rev.authorEmail || "Researcher"}
                      </span>
                      <span className="font-mono text-[#B5A58E] tabular-nums">
                        {rev.timestamp.slice(0, 16).replace("T", " ")}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#F1E8D5]">{rev.summary}</p>
                    <p className="font-mono text-[11px] text-[#B5A58E] bg-[#1B120D] px-2 py-1 rounded-lg" dir="ltr">
                      {rev.text}
                    </p>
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
