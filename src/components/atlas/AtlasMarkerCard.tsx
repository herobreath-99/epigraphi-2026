import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  X,
  Landmark,
  FlaskConical,
  ScanText,
  Navigation,
  Copy,
  Check,
  ShieldAlert,
  IdCard,
  Share2,
  ExternalLink,
} from "lucide-react";
import { motion } from "framer-motion";
import {
  buildDigitalPassportFromFieldRecord,
  buildDigitalPassportFromScan,
} from "@/lib/firestoreStore";
import type { AtlasMarkerItem } from "./atlasClustering";
import { useLanguage } from "@/i18n/LanguageContext";
import { toast } from "sonner";

interface AtlasMarkerCardProps {
  marker: AtlasMarkerItem;
  distanceMeters: number | null;
  userPos: { lat: number; lng: number } | null;
  onClose: () => void;
}

const AtlasMarkerCard = ({ marker, distanceMeters, userPos, onClose }: AtlasMarkerCardProps) => {
  const navigate = useNavigate();
  const { lang } = useLanguage();
  const [copiedCoords, setCopiedCoords] = useState(false);

  const formatDist = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`);

  const mapsHref = userPos
    ? `https://www.google.com/maps/dir/${userPos.lat},${userPos.lng}/${marker.lat},${marker.lng}`
    : `https://www.google.com/maps?q=${marker.lat},${marker.lng}`;

  const handleCopyCoords = () => {
    navigator.clipboard.writeText(`${marker.lat.toFixed(6)}, ${marker.lng.toFixed(6)}`);
    setCopiedCoords(true);
    toast.success(lang === "ar" ? "تم نسخ الإحداثيات" : "Coordinates copied");
    setTimeout(() => setCopiedCoords(false), 1600);
  };

  const handleShareLocation = () => {
    if (marker.isPrivateUserItem) {
      toast.error(
        lang === "ar"
          ? "السجلات الخاصة غير المعتمدة لا تُشارك للعموم"
          : "Private unapproved records cannot be shared publicly.",
      );
      return;
    }
    const url = marker.siteSlug
      ? `${window.location.origin}/sites/${marker.siteSlug}`
      : `${window.location.origin}/passport/field/${marker.fieldRecord?.id}`;
    navigator.clipboard.writeText(url);
    toast.success(lang === "ar" ? "تم نسخ رابط المشاركة" : "Share link copied");
  };

  const statusBadge = (() => {
    if (marker.kind === "archaeological_site") {
      return {
        label: lang === "ar" ? "موقع أثري موثق (مركز الموقع)" : "Known Archaeological Site (Center)",
        cls: "bg-[#302014] text-[#FFD36B] border-[#D5A644]/40",
      };
    }
    if (marker.fieldRecord?.verificationLabel === "verified") {
      return {
        label: lang === "ar" ? "نقش موثق (Verified)" : "Verified Inscription",
        cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
      };
    }
    if (marker.kind === "accepted_field_discovery") {
      return {
        label: lang === "ar" ? "اكتشاف ميداني مقبول" : "Accepted Field Discovery",
        cls: "bg-sky-500/15 text-sky-300 border-sky-500/40",
      };
    }
    return {
      label: lang === "ar" ? "سجل خاص / قيد التحقق" : "Private / Pending Verification",
      cls: "bg-amber-500/15 text-amber-300 border-amber-500/40",
    };
  })();

  const passportData = marker.fieldRecord
    ? buildDigitalPassportFromFieldRecord(marker.fieldRecord)
    : marker.scanRecord
    ? buildDigitalPassportFromScan(marker.scanRecord, [marker.lat, marker.lng])
    : null;

  const thumbnail =
    marker.fieldRecord?.primaryPhotoThumb ||
    marker.scanRecord?.enhanced_image_url ||
    marker.scanRecord?.image_url ||
    marker.siteRecord?.photos[0]?.src ||
    null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="absolute bottom-3 start-3 end-3 sm:start-auto sm:w-[430px] z-[500] epigraphi-glass-gold p-4 shadow-2xl space-y-3"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close marker card"
        className="absolute top-2.5 end-2.5 w-8 h-8 rounded-full bg-[#0B0908]/85 border border-[#D5A644]/25 flex items-center justify-center text-[#B5A58E] hover:text-[#FFD36B]"
      >
        <X className="w-4 h-4" />
      </button>

      <div className="flex gap-3 pe-7">
        {thumbnail && (
          <img
            src={thumbnail}
            alt={marker.title}
            className="w-20 h-24 rounded-xl object-cover border border-[#D5A644]/35 shrink-0 bg-[#0B0908]"
          />
        )}
        <div className="min-w-0 flex-1 space-y-1.5">
          <span className={`inline-block px-2 py-0.5 rounded-md border text-[10px] font-semibold ${statusBadge.cls}`}>
            {statusBadge.label}
          </span>
          <h3 className="text-sm font-bold text-[#FFF8E9] truncate">{marker.title}</h3>
          <p className="text-xs text-[#B5A58E] line-clamp-2">{marker.subtitle}</p>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            {passportData && (
              <span className="text-[#F3DDAA]">{passportData.passportId}</span>
            )}
            {distanceMeters != null && (
              <span className="text-sky-300 font-semibold tabular-nums">
                • {lang === "ar" ? "خط مستقيم:" : "Straight-line:"} {formatDist(distanceMeters)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Heritage Protection & Access Disclaimer */}
      <div className="rounded-xl bg-[#0B0908]/75 border border-amber-500/25 px-3 py-2 text-[11px] text-amber-200/90 flex items-start gap-2">
        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <span>
          {lang === "ar"
            ? "تحذير حماية التراث: لا تلمس الحجارة الأثرية أو تنظفها أو تنقلها. الإحداثيات لا تعني تلقائياً إمكانية الدخول العام."
            : "Heritage Alert: Never touch, clean, or move stones. Coordinates do not imply public access rights."}
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        {marker.siteSlug && (
          <button
            type="button"
            onClick={() => navigate(`/sites/${marker.siteSlug}`)}
            className="epigraphi-btn-secondary px-3 py-2 text-xs flex items-center gap-1.5"
          >
            <Landmark className="w-3.5 h-3.5 text-[#FFD36B]" />
            <span>{lang === "ar" ? "ملف الموقع" : "Site Profile"}</span>
          </button>
        )}

        {passportData && (
          <button
            type="button"
            onClick={() =>
              navigate("/passport", {
                state: { passport: passportData },
              })
            }
            className="epigraphi-btn-secondary px-3 py-2 text-xs flex items-center gap-1.5"
          >
            <IdCard className="w-3.5 h-3.5 text-[#FFD36B]" />
            <span>{lang === "ar" ? "الجواز الرقمي" : "Passport"}</span>
          </button>
        )}

        {marker.scanRecord ? (
          <button
            type="button"
            onClick={() =>
              navigate("/results", {
                state: {
                  scanId: marker.scanRecord!.id,
                  scanRecord: marker.scanRecord,
                  analysis: marker.scanRecord!.analysis,
                  imageUrl: marker.scanRecord!.image_url,
                  enhancedImageUrl: marker.scanRecord!.enhanced_image_url,
                },
              })
            }
            className="gold-cta px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
          >
            <ScanText className="w-3.5 h-3.5" />
            <span>{lang === "ar" ? "القراءة والترجمة" : "Reading"}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() =>
              navigate("/scanner", {
                state: {
                  prefillSite: marker.siteRecord?.nameEn || marker.fieldRecord?.siteName || marker.title,
                  preloadedImage: thumbnail || undefined,
                },
              })
            }
            className="gold-cta px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            <span>{lang === "ar" ? "فتح المختبر" : "Open Lab"}</span>
          </button>
        )}

        <a
          href={mapsHref}
          target="_blank"
          rel="noopener noreferrer"
          className="epigraphi-btn-secondary px-2.5 py-2 text-xs flex items-center gap-1"
        >
          <Navigation className="w-3.5 h-3.5 text-[#FFD36B]" />
          <span>Maps</span>
          <ExternalLink className="w-3 h-3" />
        </a>

        <button
          type="button"
          onClick={handleCopyCoords}
          className="epigraphi-btn-secondary px-2.5 py-2 text-xs flex items-center gap-1"
          title="Copy GPS Coordinates"
        >
          {copiedCoords ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
        </button>

        {!marker.isPrivateUserItem && (
          <button
            type="button"
            onClick={handleShareLocation}
            className="epigraphi-btn-secondary px-2.5 py-2 text-xs flex items-center gap-1"
            title="Share Location"
          >
            <Share2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </motion.div>
  );
};

export default AtlasMarkerCard;
