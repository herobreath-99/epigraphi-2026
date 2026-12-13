import { useState } from "react";
import {
  AlertTriangle,
  Link2,
  ShieldCheck,
  Clock,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Loader2,
} from "lucide-react";
import type { DuplicateCandidateMatch } from "@/lib/perceptualHash";
import {
  transitionFieldRecordReviewAdmin,
  type FieldRecord,
  type FieldReviewHistoryEntry,
} from "@/lib/firestoreStore";
import { useLanguage } from "@/i18n/LanguageContext";
import { toast } from "sonner";

interface FieldReviewModeratorProps {
  isAdmin: boolean;
  adminUserId: string;
  adminEmail?: string | null;
  duplicates: DuplicateCandidateMatch[];
  records: FieldRecord[];
  historyByRecord: Record<string, FieldReviewHistoryEntry[]>;
  onSelectLinkedExisting: (existingId: string) => void;
  onRefreshQueue: () => Promise<void>;
}

const FieldReviewModerator = ({
  isAdmin,
  adminUserId,
  adminEmail,
  duplicates,
  records,
  historyByRecord,
  onSelectLinkedExisting,
  onRefreshQueue,
}: FieldReviewModeratorProps) => {
  const { lang } = useLanguage();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [verifyChecked, setVerifyChecked] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleTransition = async (
    record: FieldRecord,
    toStatus: "under_review" | "needs_more_info" | "accepted" | "rejected",
  ) => {
    const reason = (reasons[record.id] || "").trim();
    if ((toStatus === "rejected" || toStatus === "needs_more_info") && !reason) {
      toast.error(
        lang === "ar"
          ? "يرجى كتابة سبب الرفض أو طلب المعلومات الإضافية."
          : "Please enter a review reason before rejecting or requesting info.",
      );
      return;
    }

    setBusyId(record.id);
    try {
      await transitionFieldRecordReviewAdmin(adminUserId, adminEmail, record.id, {
        toStatus,
        publishPublicly: toStatus === "accepted",
        verificationLabel:
          toStatus === "accepted"
            ? verifyChecked[record.id]
              ? "verified"
              : "accepted_field_discovery"
            : "pending_verification",
        coordinateStatus: toStatus === "accepted" ? "human_reviewed" : record.coordinateStatus,
        reason: reason || `Transitioned to ${toStatus}`,
      });
      toast.success(
        lang === "ar"
          ? `تم تحديث حالة السجل إلى: ${toStatus}`
          : `Updated record review status to ${toStatus}`,
      );
      await onRefreshQueue();
    } catch {
      toast.error(lang === "ar" ? "فشل تحديث حالة المراجعة." : "Review update failed.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Duplicate Detection Alerts */}
      {duplicates.length > 0 && (
        <div className="epigraphi-glass-gold p-4 space-y-3 border border-amber-500/40">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-xs font-bold text-amber-200">
                {lang === "ar"
                  ? "تنبيه ذكي لاحتمال تكرار نقش موثق مسبقاً"
                  : "Duplicate Inscription Candidate Alert"}
              </h4>
              <p className="text-[11px] text-[#B5A58E]">
                {lang === "ar"
                  ? "النظام لا يحذف السجل تلقائياً؛ يمكنك ربطه بسجل قائم مع الحفاظ على مصدره الأصلي."
                  : "No automatic deletion occurs — link to an existing record while preserving source attribution."}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {duplicates.map((dup) => (
              <div
                key={`${dup.targetType}-${dup.targetId}`}
                className="rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {dup.thumbnailUrl && (
                    <img
                      src={dup.thumbnailUrl}
                      alt={dup.title}
                      className="w-12 h-12 rounded-lg object-cover border border-[#D5A644]/30 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="font-bold text-[#FFF8E9] truncate">{dup.title}</p>
                    <p className="text-[11px] text-[#B5A58E] font-mono">
                      {lang === "ar" ? `تطابق ${dup.score}%` : `${dup.score}% match`}
                      {dup.visualSimilarity != null ? ` • Visual ${dup.visualSimilarity}%` : ""}
                      {dup.distanceMeters != null ? ` • GPS ${dup.distanceMeters}m` : ""}
                      {dup.textSimilarity != null ? ` • Text ${dup.textSimilarity}%` : ""}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectLinkedExisting(dup.targetId)}
                  className="epigraphi-btn-secondary px-3 py-1.5 text-[11px] flex items-center gap-1.5"
                >
                  <Link2 className="w-3.5 h-3.5 text-[#FFD36B]" />
                  <span>{lang === "ar" ? "ربط بالسجل القائم" : "Link Existing"}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Review Pipeline Queue */}
      <div className="epigraphi-glass p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#FFD36B]" />
            <span>
              {isAdmin
                ? lang === "ar"
                  ? "طابور المراجعة والاعتماد الميداني (صلاحية المراجع)"
                  : "Reviewer & Moderation Queue (Admin)"
                : lang === "ar"
                ? "سجلاتك الميدانية وحالة المراجعة"
                : "Your Field Records & Review Status"}
            </span>
          </h3>
          <span className="text-[11px] font-mono text-[#B5A58E]">{records.length}</span>
        </div>

        {records.length === 0 ? (
          <p className="text-xs text-[#B5A58E]">
            {lang === "ar" ? "لا توجد سجلات مرفوعة للمراجعة بعد." : "No synced field records yet."}
          </p>
        ) : (
          <div className="space-y-3">
            {records.map((rec) => {
              const hist = historyByRecord[rec.id] || [];
              const isBusy = busyId === rec.id;
              return (
                <div
                  key={rec.id}
                  className="rounded-xl bg-[#0B0908]/80 border border-[#D5A644]/22 p-3.5 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      {rec.primaryPhotoThumb && (
                        <img
                          src={rec.primaryPhotoThumb}
                          alt={rec.title}
                          className="w-14 h-14 rounded-lg object-cover border border-[#D5A644]/30 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="font-bold text-[#FFF8E9] truncate">{rec.title}</p>
                        <p className="text-[11px] text-[#B5A58E]">
                          {[rec.siteName, rec.scriptType, `${rec.latitude.toFixed(4)}, ${rec.longitude.toFixed(4)}`]
                            .filter(Boolean)
                            .join(" • ")}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                      <span className="px-2 py-0.5 rounded bg-[#302014] border border-[#D5A644]/40 text-[#FFD36B]">
                        {rec.reviewStatus}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#140F0C] border border-[#D5A644]/20 text-[#B5A58E]">
                        {rec.visibility}
                      </span>
                    </div>
                  </div>

                  {rec.reviewReason && (
                    <p className="text-[11px] text-amber-200 bg-amber-950/30 border border-amber-500/25 rounded-lg px-2.5 py-1.5">
                      {lang === "ar" ? "ملاحظة المراجعة:" : "Review Note:"} {rec.reviewReason}
                    </p>
                  )}

                  {isAdmin && (
                    <div className="space-y-2 pt-1 border-t border-[#D5A644]/15">
                      <input
                        type="text"
                        value={reasons[rec.id] || ""}
                        onChange={(e) => setReasons((p) => ({ ...p, [rec.id]: e.target.value }))}
                        placeholder={
                          lang === "ar"
                            ? "سبب القرار أو الملاحظة للمستكشف..."
                            : "Review decision rationale / missing info note..."
                        }
                        className="w-full h-9 rounded-lg bg-[#140F0C] border border-[#D5A644]/25 px-3 text-xs text-[#FFF8E9]"
                      />

                      <label className="inline-flex items-center gap-2 text-[11px] text-[#F3DDAA] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(verifyChecked[rec.id])}
                          onChange={(e) =>
                            setVerifyChecked((p) => ({ ...p, [rec.id]: e.target.checked }))
                          }
                          className="accent-[#D5A644]"
                        />
                        <span>
                          {lang === "ar"
                            ? "منح وسم Verified (توثيق علمي مكتمل)"
                            : "Grant Verified status upon acceptance"}
                        </span>
                      </label>

                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleTransition(rec, "under_review")}
                          className="epigraphi-btn-secondary px-2.5 py-1.5 text-[11px] flex items-center gap-1"
                        >
                          <Clock className="w-3 h-3 text-amber-300" />
                          <span>Under Review</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleTransition(rec, "needs_more_info")}
                          className="epigraphi-btn-secondary px-2.5 py-1.5 text-[11px] flex items-center gap-1"
                        >
                          <HelpCircle className="w-3 h-3 text-sky-300" />
                          <span>Needs Info</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleTransition(rec, "accepted")}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600/25 border border-emerald-500/50 text-emerald-200 font-semibold text-[11px] flex items-center gap-1"
                        >
                          {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                          <span>{lang === "ar" ? "اعتماد ونشر بالأطلس" : "Accept & Publish"}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleTransition(rec, "rejected")}
                          className="px-3 py-1.5 rounded-lg bg-red-900/35 border border-red-500/45 text-red-200 font-semibold text-[11px] flex items-center gap-1"
                        >
                          <XCircle className="w-3 h-3" />
                          <span>{lang === "ar" ? "رفض" : "Reject"}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {hist.length > 0 && (
                    <div className="pt-1 space-y-1 text-[10px] font-mono text-[#B5A58E]">
                      {hist.slice(0, 3).map((h) => (
                        <p key={h.id}>
                          [{new Date(h.createdAt).toLocaleDateString()}] {h.fromStatus} → {h.toStatus}
                          {h.reason ? ` (${h.reason})` : ""}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default FieldReviewModerator;
