import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Loader2, ShieldAlert } from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import { useRegisterAssistantContext } from "@/contexts/AssistantContext";
import DigitalPassportCard from "@/components/passport/DigitalPassportCard";
import {
  buildDigitalPassportFromFieldRecord,
  buildDigitalPassportFromScan,
  getFieldRecordById,
  listUserScans,
  type DigitalPassportData,
} from "@/lib/firestoreStore";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/i18n/LanguageContext";
import { findCoordsForScan } from "@/data/sites";

const PassportPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { sourceKind, recordId } = useParams<{ sourceKind?: string; recordId?: string }>();
  const { user } = useAuth();
  const { lang, dir } = useLanguage();

  const navPassport = (location.state as { passport?: DigitalPassportData } | null)?.passport ?? null;
  const [passport, setPassport] = useState<DigitalPassportData | null>(navPassport);
  const [loading, setLoading] = useState(!navPassport && Boolean(recordId));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useRegisterAssistantContext(
    passport
      ? {
          contextType: "passport",
          refId: passport.passportId,
          title: passport.title,
          site: passport.siteName,
          scriptType: passport.scriptType,
          transcription: passport.transcriptionExcerpt,
          translation: passport.translationExcerpt,
          extra: {
            reviewStatus: passport.reviewStatus,
            verificationLabel: passport.verificationLabel,
          },
        }
      : null,
  );

  useEffect(() => {
    if (navPassport || !recordId) return;
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        if (sourceKind === "scan" && user?.uid) {
          const scans = await listUserScans(user.uid);
          const found = scans.find((s) => s.id === recordId);
          if (!cancelled) {
            if (found) {
              setPassport(buildDigitalPassportFromScan(found, findCoordsForScan(found)));
            } else {
              setErrorMsg(lang === "ar" ? "تعذر العثور على هذا السجل." : "Scan record not found.");
            }
          }
        } else {
          const rec = await getFieldRecordById(recordId);
          if (!cancelled) {
            if (rec) {
              setPassport(buildDigitalPassportFromFieldRecord(rec));
            } else {
              setErrorMsg(
                lang === "ar"
                  ? "السجل غير متاح أو خاص بصاحبه."
                  : "Record unavailable or private.",
              );
            }
          }
        }
      } catch {
        if (!cancelled) {
          setErrorMsg(
            lang === "ar"
              ? "تعذر الوصول إلى الجواز الرقمي (قد يكون خاصاً أو يتطلب صلاحية)."
              : "Unable to access passport record.",
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [navPassport, sourceKind, recordId, user?.uid, lang]);

  return (
    <AppShell
      title={lang === "ar" ? "جواز الهوية الرقمية للنقش" : lang === "fr" ? "Passeport Numérique d'Inscription" : "Digital Inscription Passport"}
      subtitle={passport?.passportId || "EPIGRAPHI DZ"}
    >
      <div className="space-y-4" dir={dir}>
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="epigraphi-btn-secondary px-3 py-2 text-xs inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{lang === "ar" ? "رجوع" : "Back"}</span>
        </button>

        {loading && (
          <div className="epigraphi-glass p-8 flex items-center justify-center gap-3 text-sm text-[#F3DDAA]">
            <Loader2 className="w-5 h-5 animate-spin text-[#FFD36B]" />
            <span>{lang === "ar" ? "جاري تحميل الجواز الرقمي..." : "Loading digital passport..."}</span>
          </div>
        )}

        {!loading && errorMsg && (
          <div className="epigraphi-glass p-6 text-center space-y-2 border border-amber-500/35">
            <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
            <p className="text-sm text-[#FFF8E9] font-semibold">{errorMsg}</p>
          </div>
        )}

        {!loading && passport && <DigitalPassportCard passport={passport} />}
      </div>
    </AppShell>
  );
};

export default PassportPage;
