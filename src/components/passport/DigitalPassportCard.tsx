import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ShieldCheck,
  Clock,
  Lock,
  MapPin,
  Copy,
  Check,
  Fingerprint,
  Landmark,
  FlaskConical,
  ScanText,
  ExternalLink,
  AlertTriangle,
} from "lucide-react";
import type { DigitalPassportData } from "@/lib/firestoreStore";
import { findSiteSlugFromName } from "@/data/algeriaAtlasData";
import { useLanguage } from "@/i18n/LanguageContext";
import { toast } from "sonner";

interface DigitalPassportCardProps {
  passport: DigitalPassportData;
  onClose?: () => void;
}

const DigitalPassportCard = ({ passport, onClose }: DigitalPassportCardProps) => {
  const navigate = useNavigate();
  const { lang, dir } = useLanguage();
  const [copiedId, setCopiedId] = useState(false);

  const siteSlug = passport.siteSlug || findSiteSlugFromName(passport.siteName);

  const badgeMeta = (() => {
    if (passport.verificationLabel === "verified") {
      return {
        label: lang === "ar" ? "موثق علمياً (Verified)" : lang === "fr" ? "Vérifié scientifiquement" : "Verified Inscription",
        cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
        Icon: ShieldCheck,
      };
    }
    if (passport.verificationLabel === "accepted_field_discovery" || passport.reviewStatus === "accepted") {
      return {
        label: lang === "ar" ? "اكتشاف ميداني مقبول" : lang === "fr" ? "Découverte terrain acceptée" : "Accepted Field Discovery",
        cls: "bg-sky-500/15 text-sky-300 border-sky-500/40",
        Icon: ShieldCheck,
      };
    }
    if (passport.sourceKind === "lab_scan") {
      return {
        label: lang === "ar" ? "سجل مختبر خاص" : lang === "fr" ? "Archive labo privée" : "Private Lab Archive",
        cls: "bg-[#302014] text-[#F3DDAA] border-[#D5A644]/40",
        Icon: Lock,
      };
    }
    return {
      label: lang === "ar" ? "قيد المراجعة / غير منشور" : lang === "fr" ? "En attente de validation" : "Pending Verification",
      cls: "bg-amber-500/15 text-amber-300 border-amber-500/40",
      Icon: Clock,
    };
  })();

  const coordStatusLabel = (() => {
    if (passport.coordinateStatus === "human_reviewed") {
      return lang === "ar" ? "إحداثيات مراجَعة بشرياً" : lang === "fr" ? "Coordonnées révisées" : "Human-Reviewed Coordinates";
    }
    if (passport.coordinateStatus === "site_approximate") {
      return lang === "ar" ? "مركز الموقع الأثري (تقريبي)" : lang === "fr" ? "Centre du site (approximatif)" : "Site Center (Approximate)";
    }
    return lang === "ar" ? "GPS ميداني مُقدَّر" : lang === "fr" ? "GPS terrain estimé" : "GPS Estimated";
  })();

  const handleCopyId = () => {
    navigator.clipboard.writeText(passport.passportId);
    setCopiedId(true);
    toast.success(lang === "ar" ? "تم نسخ المعرف الرقمي" : "Digital ID copied");
    setTimeout(() => setCopiedId(false), 1600);
  };

  const handleCopyShareLink = () => {
    if (!passport.isPublicShareAllowed) {
      toast.error(
        lang === "ar"
          ? "لا يمكن مشاركة السجلات الخاصة أو غير المعتمدة علنياً"
          : "Private or unapproved records cannot be shared publicly.",
      );
      return;
    }
    const shareUrl = `${window.location.origin}/passport/field/${passport.sourceId}`;
    navigator.clipboard.writeText(shareUrl);
    toast.success(lang === "ar" ? "تم نسخ رابط الجواز الرقمي العام" : "Public passport link copied");
  };

  return (
    <div dir={dir} className="epigraphi-glass-gold p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          {passport.imageUrl && (
            <img
              src={passport.imageUrl}
              alt={passport.title}
              className="w-20 h-24 rounded-xl object-cover border border-[#D5A644]/40 shrink-0 bg-[#0B0908]"
            />
          )}
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyId}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0B0908]/85 border border-[#D5A644]/40 text-xs font-mono font-bold text-[#FFD36B] hover:border-[#FFD36B]"
              >
                <span>{passport.passportId}</span>
                {copiedId ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              </button>
              <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${badgeMeta.cls}`}>
                <badgeMeta.Icon className="w-3.5 h-3.5" />
                {badgeMeta.label}
              </span>
            </div>
            <h3 className="text-base font-bold text-[#FFF8E9]">{passport.title}</h3>
            <p className="text-xs text-[#B5A58E]">
              {[passport.siteName, passport.region, passport.scriptType, passport.language]
                .filter(Boolean)
                .join(" • ") || (lang === "ar" ? "بيانات غير مكتملة" : "Metadata incomplete")}
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="epigraphi-btn-secondary px-3 py-1.5 text-xs"
          >
            {lang === "ar" ? "إغلاق" : "Close"}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
        <div className="rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/20 p-3 space-y-1">
          <p className="text-[11px] text-[#B5A58E] flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5 text-[#FFD36B]" />
            <span>{coordStatusLabel}</span>
          </p>
          <p className="font-mono text-[#FFF8E9] tabular-nums">
            {typeof passport.latitude === "number" && typeof passport.longitude === "number"
              ? `${passport.latitude.toFixed(5)}, ${passport.longitude.toFixed(5)}`
              : lang === "ar"
              ? "غير محددة"
              : "Unassigned"}
          </p>
          {typeof passport.gpsAccuracyMeters === "number" && (
            <p className="text-[10px] font-mono text-[#B5A58E]">
              {lang === "ar" ? `دقة GPS: ±${passport.gpsAccuracyMeters}م` : `Accuracy: ±${passport.gpsAccuracyMeters}m`}
            </p>
          )}
        </div>

        <div className="rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/20 p-3 space-y-1">
          <p className="text-[11px] text-[#B5A58E] flex items-center gap-1.5">
            <Fingerprint className="w-3.5 h-3.5 text-[#FFD36B]" />
            <span>{lang === "ar" ? "البصمة البصرية والمرجعية" : "Visual & Source Provenance"}</span>
          </p>
          <p className="font-mono text-[#F3DDAA] truncate">
            dHash: {passport.perceptualHash || "—"}
          </p>
          <p className="text-[11px] text-[#B5A58E] truncate">
            {passport.discoverySource || "Field documentation"}
          </p>
        </div>

        <div className="rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/20 p-3 space-y-1">
          <p className="text-[11px] text-[#B5A58E]">
            {lang === "ar" ? "الفترة والحالة التوثيقية" : "Period & Review Status"}
          </p>
          <p className="text-[#FFF8E9] font-medium">
            {passport.periodEstimate || (lang === "ar" ? "غير مؤرخة / تحتاج مراجعة" : "Undated / Requires review")}
          </p>
          <p className="text-[10px] font-mono text-[#B5A58E]">
            {new Date(passport.capturedOrCreatedAt).toLocaleDateString(
              lang === "ar" ? "ar-DZ" : lang === "fr" ? "fr-FR" : "en-US",
            )}
          </p>
        </div>
      </div>

      {passport.transcriptionExcerpt && (
        <div className="rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/20 p-3 space-y-1">
          <p className="text-[11px] font-semibold text-[#D5A644]">
            {lang === "ar" ? "مقتطف النص الأصلي" : "Transcription Excerpt"}
          </p>
          <pre className="font-mono text-xs text-[#FFF8E9] whitespace-pre-wrap break-words" dir="ltr">
            {passport.transcriptionExcerpt}
          </pre>
        </div>
      )}

      {!passport.isPublicShareAllowed && (
        <div className="rounded-xl bg-amber-950/35 border border-amber-500/30 px-3 py-2 text-[11px] text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
          <span>
            {lang === "ar"
              ? "سجل خاص / قيد المراجعة — لا تظهر إحداثياته أو رابط مشاركته للعموم إلا بعد الاعتماد."
              : "Private or unapproved record — coordinates and public share links remain restricted until accepted."}
          </span>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {siteSlug && (
          <button
            type="button"
            onClick={() => navigate(`/sites/${siteSlug}`)}
            className="epigraphi-btn-secondary px-3 py-2 text-xs flex items-center gap-1.5"
          >
            <Landmark className="w-3.5 h-3.5 text-[#FFD36B]" />
            <span>{lang === "ar" ? "ملف الموقع الأثري" : "Site Profile"}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() =>
            navigate("/scanner", {
              state: {
                preloadedImage: passport.imageUrl || undefined,
                prefillSite: passport.siteName || undefined,
                prefillFieldRecordId: passport.sourceKind === "field_record" ? passport.sourceId : undefined,
              },
            })
          }
          className="epigraphi-btn-secondary px-3 py-2 text-xs flex items-center gap-1.5"
        >
          <FlaskConical className="w-3.5 h-3.5 text-[#FFD36B]" />
          <span>{lang === "ar" ? "فتح في مختبر النقوش" : "Open in Inscription Lab"}</span>
        </button>

        {passport.linkedScanId && (
          <button
            type="button"
            onClick={() => navigate("/results", { state: { scanId: passport.linkedScanId } })}
            className="epigraphi-btn-secondary px-3 py-2 text-xs flex items-center gap-1.5"
          >
            <ScanText className="w-3.5 h-3.5 text-[#FFD36B]" />
            <span>{lang === "ar" ? "صفحة القراءة والترجمة" : "Reading & Translation"}</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleCopyShareLink}
          disabled={!passport.isPublicShareAllowed}
          className="gold-cta px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>{lang === "ar" ? "نسخ رابط الجواز العام" : "Share Public Passport"}</span>
        </button>
      </div>
    </div>
  );
};

export default DigitalPassportCard;
