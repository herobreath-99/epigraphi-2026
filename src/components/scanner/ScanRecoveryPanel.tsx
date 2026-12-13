import {
  AlertTriangle,
  Crop,
  Lightbulb,
  Loader2,
  Microscope,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import type {
  ImageQualityMetrics,
  OpenCvDiagnostics,
  ScanAnalysis,
} from "@/lib/firestoreStore";

interface ScanRecoveryPanelProps {
  recoveryAnalysis: ScanAnalysis;
  quality?: ImageQualityMetrics | null;
  cvDiagnostics?: OpenCvDiagnostics | null;
  lang: "ar" | "fr" | "en";
  isBusy: boolean;
  onReprocess: () => void;
  onApplyBestEnhancement: () => void;
  onStartManualCrop: () => void;
  onContinuePartial: () => void;
  onDismiss: () => void;
}

const ScanRecoveryPanel = ({
  recoveryAnalysis,
  quality,
  cvDiagnostics,
  lang,
  isBusy,
  onReprocess,
  onApplyBestEnhancement,
  onStartManualCrop,
  onContinuePartial,
  onDismiss,
}: ScanRecoveryPanelProps) => {
  const cls = recoveryAnalysis.classification ?? "non_inscription";
  const isIllegible = cls === "illegible_inscription";
  const isUncertain = cls === "uncertain";

  const borderTone = isIllegible
    ? "border-amber-400/50 bg-[#1B140C]/95"
    : isUncertain
    ? "border-sky-400/45 bg-[#10161D]/95"
    : "border-red-500/45 bg-[#1E1010]/95";

  const titleTone = isIllegible
    ? "text-[#FFD36B]"
    : isUncertain
    ? "text-sky-300"
    : "text-red-300";

  const titleText =
    cls === "illegible_inscription"
      ? lang === "ar"
        ? "تم رصد آثار نقش أثري — النص متعذّر القراءة حالياً"
        : lang === "fr"
        ? "Zone gravée détectée — texte actuellement illisible"
        : "Carved Inscription Detected — Currently Illegible"
      : cls === "uncertain"
      ? lang === "ar"
        ? "علامات أثرية غير محسومة — يلزم التحقق البصري"
        : lang === "fr"
        ? "Traces ambiguës — vérification visuelle requise"
        : "Ambiguous Surface Markings — Verification Needed"
      : lang === "ar"
      ? "لم يُعثر على نقش أثري مقروء في هذه الصورة"
      : lang === "fr"
      ? "Aucune inscription archéologique détectée"
      : "No Readable Archaeological Inscription Detected";

  const probableCause =
    recoveryAnalysis.probableCause?.[lang] ||
    recoveryAnalysis.nonInscriptionReason?.[lang] ||
    recoveryAnalysis.probableCause?.ar ||
    recoveryAnalysis.nonInscriptionReason?.ar ||
    "";

  const tips =
    recoveryAnalysis.photographyTips?.[lang] ||
    recoveryAnalysis.photographyTips?.ar ||
    [];

  const attempts = recoveryAnalysis.recoveryAttempts ?? [];
  const diag = cvDiagnostics ?? recoveryAnalysis.cvDiagnostics ?? null;

  return (
    <div className={`rounded-2xl border p-4 space-y-3 text-xs shadow-xl ${borderTone}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <AlertTriangle className={`w-4 h-4 shrink-0 mt-0.5 ${titleTone}`} />
          <div className="space-y-1">
            <h4 className={`font-bold text-xs sm:text-sm ${titleTone}`}>{titleText}</h4>
            <div className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              <ShieldCheck className="w-3 h-3" />
              <span>
                {lang === "ar"
                  ? "تم حفظ/إرجاع رصيدك تلقائياً دون خصم"
                  : lang === "fr"
                  ? "Quota remboursé automatiquement"
                  : "Quota automatically refunded"}
              </span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="p-1 rounded-lg text-[#B5A58E] hover:text-[#FFF8E9]"
          aria-label="Dismiss recovery panel"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {probableCause && (
        <p className="text-[11px] text-[#E6DCC8] leading-relaxed bg-[#0B0908]/60 rounded-xl border border-[#D5A644]/15 p-2.5">
          {probableCause}
        </p>
      )}

      {/* Diagnostic Telemetry Grid */}
      {(quality || diag) && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px] font-mono tabular-nums">
          {quality && (
            <>
              <div className="rounded-lg bg-[#0B0908]/70 border border-[#D5A644]/15 px-2 py-1.5">
                <span className="block text-[#B5A58E]">{lang === "ar" ? "الحدة" : "Sharp"}</span>
                <strong className="text-[#FFF8E9]">{quality.sharpnessScore}%</strong>
              </div>
              <div className="rounded-lg bg-[#0B0908]/70 border border-[#D5A644]/15 px-2 py-1.5">
                <span className="block text-[#B5A58E]">{lang === "ar" ? "التباين" : "Contrast"}</span>
                <strong className="text-[#FFF8E9]">{quality.contrastScore}%</strong>
              </div>
              <div className="rounded-lg bg-[#0B0908]/70 border border-[#D5A644]/15 px-2 py-1.5">
                <span className="block text-[#B5A58E]">{lang === "ar" ? "الميل" : "Tilt"}</span>
                <strong className="text-[#FFF8E9]">{quality.estimatedTiltDeg}°</strong>
              </div>
            </>
          )}
          {diag && (
            <div className="rounded-lg bg-[#0B0908]/70 border border-[#D5A644]/15 px-2 py-1.5">
              <span className="block text-[#B5A58E]">OpenCV ROI</span>
              <strong className={diag.hasCarvedRegion ? "text-[#FFD36B]" : "text-[#B5A58E]"}>
                {diag.hasCarvedRegion
                  ? `${diag.glyphCandidateCount} glyphs`
                  : `${diag.carvedDensityScore}% edge`}
              </strong>
            </div>
          )}
        </div>
      )}

      {/* Bounded Auto-Recovery Loop Log */}
      {attempts.length > 0 && (
        <div className="space-y-1">
          <p className="text-[10px] font-semibold text-[#B5A58E]">
            {lang === "ar"
              ? `محاولات الاستعادة التلقائية (${attempts.length}/3):`
              : `Bounded Auto-Recovery Passes (${attempts.length}/3):`}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {attempts.map((a) => (
              <span
                key={`${a.attempt}-${a.variantId}`}
                className="rounded-md border border-[#D5A644]/20 bg-[#0B0908]/75 px-2 py-0.5 text-[10px] font-mono text-[#E6DCC8]"
              >
                #{a.attempt} {a.label} ({a.usableChars} ch)
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Actionable Photography Guidance */}
      {tips.length > 0 && (
        <div className="space-y-1">
          <p className="text-[10px] font-bold text-[#F3DDAA] flex items-center gap-1">
            <Lightbulb className="w-3 h-3 text-[#FFD36B]" />
            <span>{lang === "ar" ? "توصيات التصوير والاستعادة:" : "Capture & Recovery Guidance:"}</span>
          </p>
          <ul className="space-y-1 ps-4 list-disc text-[11px] text-[#CFC4AE]">
            {tips.slice(0, 3).map((tip, i) => (
              <li key={i}>{tip}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Interactive Recovery Actions */}
      <div className="grid grid-cols-2 gap-2 pt-1">
        <button
          type="button"
          disabled={isBusy}
          onClick={onApplyBestEnhancement}
          className="h-9 px-2.5 rounded-xl border border-[#FFD36B]/45 bg-[#302014] hover:bg-[#3e2919] text-[#FFD36B] font-bold text-[11px] flex items-center justify-center gap-1.5 disabled:opacity-40"
        >
          <Wand2 className="w-3.5 h-3.5" />
          <span>{lang === "ar" ? "تحسين الصورة (OpenCV)" : "Enhance (OpenCV)"}</span>
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={onStartManualCrop}
          className="h-9 px-2.5 rounded-xl border border-[#D5A644]/35 bg-[#0B0908]/85 hover:border-[#FFD36B] text-[#F3DDAA] font-bold text-[11px] flex items-center justify-center gap-1.5 disabled:opacity-40"
        >
          <Crop className="w-3.5 h-3.5 text-[#FFD36B]" />
          <span>{lang === "ar" ? "تحديد وقص منطقة النقش" : "Manual ROI Crop"}</span>
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={onReprocess}
          className="h-9 px-2.5 rounded-xl border border-[#D5A644]/35 bg-[#0B0908]/85 hover:border-[#FFD36B] text-[#FFF8E9] font-bold text-[11px] flex items-center justify-center gap-1.5 disabled:opacity-40"
        >
          {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5 text-[#FFD36B]" />}
          <span>{lang === "ar" ? "إعادة المعالجة" : "Reprocess"}</span>
        </button>

        {recoveryAnalysis.canProceedPartialAnalysis ? (
          <button
            type="button"
            disabled={isBusy}
            onClick={onContinuePartial}
            className="h-9 px-2.5 rounded-xl border border-emerald-400/45 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 font-bold text-[11px] flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            <Microscope className="w-3.5 h-3.5" />
            <span>{lang === "ar" ? "متابعة التحليل الجزئي" : "Continue Partial"}</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              onApplyBestEnhancement();
              onReprocess();
            }}
            className="h-9 px-2.5 rounded-xl border border-[#FFD36B]/40 bg-gradient-to-r from-[#302014] to-[#1B120D] text-[#FFD36B] font-bold text-[11px] flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{lang === "ar" ? "تحسين وإعادة فحص" : "Enhance & Retry"}</span>
          </button>
        )}
      </div>
    </div>
  );
};

export default ScanRecoveryPanel;
