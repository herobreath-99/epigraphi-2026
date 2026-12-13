import { useState } from "react";
import {
  AlertTriangle,
  Download,
  FolderOpen,
  History,
  Loader2,
  Save,
  Trash2,
} from "lucide-react";
import type { SeparatedSimilarityMetric } from "@/lib/comparativeEngine";
import type { ComparisonSessionRecord } from "@/lib/firestoreStore";

interface Props {
  lang: "ar" | "fr" | "en";
  metrics: SeparatedSimilarityMetric[];
  sessionTitle: string;
  onChangeTitle: (v: string) => void;
  sessionDescription: string;
  onChangeDescription: (v: string) => void;
  confirmedNotes: string;
  onChangeConfirmedNotes: (v: string) => void;
  hypotheses: string;
  onChangeHypotheses: (v: string) => void;
  activeSessionId: string | null;
  savingSession: boolean;
  exportingPdf: boolean;
  savedSessions: ComparisonSessionRecord[];
  loadingSessions: boolean;
  onSaveSession: () => Promise<void>;
  onNewSession: () => void;
  onOpenSession: (session: ComparisonSessionRecord) => void;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onExportPdf: (pdfLang: "ar" | "fr" | "en") => Promise<void>;
}

export default function SimilarityAndSessionPanel({
  lang,
  metrics,
  sessionTitle,
  onChangeTitle,
  sessionDescription,
  onChangeDescription,
  confirmedNotes,
  onChangeConfirmedNotes,
  hypotheses,
  onChangeHypotheses,
  activeSessionId,
  savingSession,
  exportingPdf,
  savedSessions,
  loadingSessions,
  onSaveSession,
  onNewSession,
  onOpenSession,
  onDeleteSession,
  onExportPdf,
}: Props) {
  const isAr = lang === "ar";
  const isFr = lang === "fr";
  const [pdfLang, setPdfLang] = useState<"ar" | "fr" | "en">(lang);

  return (
    <div className="space-y-5">
      {/* 1. Separated Multi-Metric Similarity Engine Cards */}
      <div className="rounded-3xl bg-[#140F0C]/90 border border-[#D5A644]/25 p-4 space-y-4">
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-[#FFD36B]">
            {isAr
              ? "مؤشرات التشابه المفصلة (دون درجة إجمالية مضللة)"
              : isFr
                ? "Métriques de similarité séparées (sans score global trompeur)"
                : "Separated Similarity Metrics (No Single Blanket Score)"}
          </h3>
          <p className="text-xs text-[#C7B89D]">
            {isAr
              ? "كل مؤشر محسوب بمعادلة رياضية مستقلة ويعرض مدخلاته وقيوده العلمية صراحةً."
              : "Every dimension computes an independent mathematical formula, documenting exact inputs and limitations."}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {metrics.map((m) => {
            const label = isAr ? m.labelAr : isFr ? m.labelFr : m.labelEn;
            const formula = isAr ? m.formulaAr : isFr ? m.formulaFr : m.formulaEn;
            const limits = isAr ? m.limitationsAr : isFr ? m.limitationsFr : m.limitationsEn;
            const insufficient = isAr
              ? m.insufficientReasonAr
              : isFr
                ? m.insufficientReasonFr
                : m.insufficientReasonEn;

            return (
              <div
                key={m.key}
                className="rounded-2xl bg-[#0B0908]/85 border border-[#D5A644]/20 p-3.5 flex flex-col justify-between space-y-2.5"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-bold text-[#FFF8E9]">{label}</span>
                    <span
                      className={`text-sm font-mono tabular-nums font-bold shrink-0 ${
                        m.score === null
                          ? "text-[#8E7D64]"
                          : m.score >= 70
                            ? "text-emerald-400"
                            : m.score >= 40
                              ? "text-[#FFD36B]"
                              : "text-amber-300"
                      }`}
                    >
                      {m.score !== null ? `${m.score}%` : isAr ? "غير كافٍ" : "N/A"}
                    </span>
                  </div>

                  {m.score !== null ? (
                    <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#D5A644] to-[#FFD36B]"
                        style={{ width: `${Math.max(4, m.score)}%` }}
                      />
                    </div>
                  ) : (
                    <p className="text-[11px] text-amber-300">{insufficient}</p>
                  )}
                </div>

                <div className="space-y-1 text-[11px] text-[#A39278] border-t border-white/10 pt-2">
                  <p>
                    <span className="text-[#C7B89D] font-semibold">
                      {isAr ? "المعادلة:" : "Formula:"}{" "}
                    </span>
                    {formula}
                  </p>
                  <p>
                    <span className="text-[#C7B89D] font-semibold">
                      {isAr ? "القيود:" : "Limits:"}{" "}
                    </span>
                    {limits}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Researcher Notes vs Hypotheses & Save / Export */}
      <div className="rounded-3xl bg-[#140F0C]/90 border border-[#D5A644]/25 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#FFD36B]">
            {isAr
              ? "توثيق جلسة المقارنة وملاحظات الباحث وفرضياته"
              : isFr
                ? "Documentation de la session, notes & hypothèses"
                : "Session Documentation, Notes & PDF Report"}
          </h3>
          {activeSessionId && (
            <button
              type="button"
              onClick={onNewSession}
              className="text-xs text-[#C7B89D] hover:text-[#FFD36B] underline"
            >
              {isAr ? "بدء جلسة جديدة" : "Start New Session"}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-[#C7B89D] mb-1">
              {isAr ? "عنوان جلسة المقارنة *" : "Comparison Session Title *"}
            </label>
            <input
              type="text"
              value={sessionTitle}
              onChange={(e) => onChangeTitle(e.target.value)}
              placeholder={isAr ? "مثال: مقارنة نقشي تيمقاد ولامبيسيس حول الفرقة الثالثة" : "e.g. Thamugadi vs Lambaesis LEG III AVG comparison"}
              className="w-full px-3 py-2 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 text-xs text-[#FFF8E9]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#C7B89D] mb-1">
              {isAr ? "وصف مختصر (اختياري)" : "Brief Description (Optional)"}
            </label>
            <input
              type="text"
              value={sessionDescription}
              onChange={(e) => onChangeDescription(e.target.value)}
              placeholder={isAr ? "هدف المقارنة والسياق الأثري..." : "Objective and archaeological context..."}
              className="w-full px-3 py-2 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 text-xs text-[#FFF8E9]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-emerald-300 mb-1">
              {isAr
                ? "١. الملاحظات المؤكدة والوصف المباشر"
                : "1. Confirmed Observations (Direct Visual/Textual Facts)"}
            </label>
            <textarea
              rows={4}
              value={confirmedNotes}
              onChange={(e) => onChangeConfirmedNotes(e.target.value)}
              placeholder={isAr ? "سجّل الملاحظات المؤكدة القابلة للتحقق فقط..." : "Record strictly observable facts..."}
              className="w-full px-3 py-2 rounded-xl bg-[#0B0908]/85 border border-emerald-500/30 text-xs text-[#FFF8E9]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-amber-300 mb-1">
              {isAr
                ? "٢. فرضيات الباحث العلمية (مفصولة — تحتاج تحققاً)"
                : "2. Researcher Hypotheses (Strictly Separated · Unverified)"}
            </label>
            <textarea
              rows={4}
              value={hypotheses}
              onChange={(e) => onChangeHypotheses(e.target.value)}
              placeholder={isAr ? "اكتب الفرضيات والتأويلات المحتملة هنا..." : "Record tentative scholarly hypotheses..."}
              className="w-full px-3 py-2 rounded-xl bg-[#0B0908]/85 border border-amber-400/35 text-xs text-[#FFF8E9]"
            />
          </div>
        </div>

        <div className="rounded-xl bg-amber-500/10 border border-amber-400/25 px-3 py-2 flex items-center gap-2 text-[11px] text-amber-200">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
          <span>
            {isAr
              ? "يتم فصل الفرضيات عن الملاحظات المؤكدة داخل قاعدة البيانات وفي تقرير PDF النهائي لضمان الأمانة العلمية."
              : "Hypotheses remain strictly separated from confirmed observations in both Firestore records and exported PDF reports."}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            disabled={savingSession}
            onClick={onSaveSession}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D5A644] to-[#FFD36B] text-[#0B0908] text-xs font-bold hover:brightness-105 disabled:opacity-60"
          >
            {savingSession ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {activeSessionId
              ? isAr ? "تحديث الجلسة المحفوظة" : "Update Saved Session"
              : isAr ? "حفظ جلسة المقارنة في السحابة" : "Save Comparison Session"}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={pdfLang}
              onChange={(e) => setPdfLang(e.target.value as "ar" | "fr" | "en")}
              aria-label="PDF Export Language"
              className="px-2.5 py-2 rounded-xl bg-[#0B0908] border border-[#D5A644]/30 text-xs text-[#FFF8E9]"
            >
              <option value="ar">PDF العربية (RTL)</option>
              <option value="fr">PDF Français (LTR)</option>
              <option value="en">PDF English (LTR)</option>
            </select>
            <button
              type="button"
              disabled={exportingPdf}
              onClick={() => onExportPdf(pdfLang)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B120D] border border-[#D5A644]/40 text-xs font-bold text-[#FFD36B] hover:bg-[#D5A644]/15 disabled:opacity-60"
            >
              {exportingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              {isAr ? "تصدير تقرير PDF" : "Export Comparison PDF"}
            </button>
          </div>
        </div>
      </div>

      {/* 3. Saved Comparison Sessions History (Owner-Only) */}
      <div className="rounded-3xl bg-[#140F0C]/90 border border-[#D5A644]/25 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#FFD36B] flex items-center gap-2">
            <History className="w-4 h-4" />
            {isAr
              ? `سجل جلسات المقارنة الخاصة بك (${savedSessions.length})`
              : `Your Saved Comparison Sessions (${savedSessions.length})`}
          </h3>
        </div>

        {loadingSessions ? (
          <div className="flex items-center justify-center py-6 gap-2 text-xs text-[#C7B89D]">
            <Loader2 className="w-4 h-4 animate-spin text-[#FFD36B]" />
            {isAr ? "جاري تحميل الجلسات..." : "Loading saved sessions..."}
          </div>
        ) : savedSessions.length === 0 ? (
          <p className="text-xs text-[#A39278] text-center py-4">
            {isAr
              ? "لم تحفظ أي جلسة مقارنة بعد. اضغط «حفظ جلسة المقارنة» أعلاه لأرشفة مقارنة حالية."
              : "No saved comparison sessions yet. Save your active workspace above to reopen it anytime."}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {savedSessions.map((sess) => {
              const isActive = activeSessionId === sess.id;
              return (
                <div
                  key={sess.id}
                  className={`rounded-2xl p-3.5 border transition-colors flex flex-col justify-between gap-2.5 ${
                    isActive
                      ? "bg-[#D5A644]/12 border-[#FFD36B]"
                      : "bg-[#0B0908]/85 border-[#D5A644]/20"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-[#FFF8E9]">{sess.title}</p>
                      <span className="text-[10px] font-mono text-[#A39278] shrink-0">
                        {sess.updatedAt.slice(0, 10)}
                      </span>
                    </div>
                    {sess.description && (
                      <p className="text-[11px] text-[#C7B89D] line-clamp-2">{sess.description}</p>
                    )}
                    <p className="text-[11px] text-[#A39278]">
                      {sess.items.length} {isAr ? "نقوش" : "specimens"} · {sess.letterAnnotations.length}{" "}
                      {isAr ? "تحديدات حروف" : "letter marks"}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => onOpenSession(sess)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D5A644]/20 border border-[#D5A644]/40 text-xs font-semibold text-[#FFD36B] hover:bg-[#D5A644]/30"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      {isAr ? "إعادة فتح" : "Reopen"}
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteSession(sess.id)}
                      aria-label={`Delete session ${sess.title}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs text-[#A39278] hover:text-rose-400 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {isAr ? "حذف" : "Delete"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
