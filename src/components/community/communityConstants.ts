import type {
  CommunityPostCategory,
  CommunityPostKind,
  CommunityReactionType,
  CommunityReportRecord,
  LinkedPassportSnapshot,
  PeerReviewCommentRecord,
} from "@/lib/phase7Store";
import type { FieldRecord, ScanRecord } from "@/lib/firestoreStore";
import { findSiteProfileByAnyName } from "@/lib/epigraphiAiRag";

export const POST_CATEGORIES: Array<{
  id: CommunityPostCategory;
  ar: string;
  fr: string;
  en: string;
}> = [
  { id: "inscription_reading", ar: "قراءة نقش", fr: "Lecture d'inscription", en: "Inscription Reading" },
  { id: "translation", ar: "ترجمة", fr: "Traduction", en: "Translation" },
  { id: "historical_analysis", ar: "تحليل تاريخي", fr: "Analyse historique", en: "Historical Analysis" },
  { id: "archaeological_discovery", ar: "اكتشاف أثري", fr: "Découverte archéologique", en: "Archaeological Discovery" },
  { id: "inscription_comparison", ar: "مقارنة نقوش", fr: "Comparaison épigraphique", en: "Inscription Comparison" },
  { id: "research_question", ar: "سؤال بحثي", fr: "Question de recherche", en: "Research Question" },
  { id: "scientific_review", ar: "مراجعة علمية", fr: "Revue scientifique", en: "Scientific Review" },
  { id: "study_article", ar: "مقال أو دراسة", fr: "Article / Étude", en: "Study / Article" },
];

export const POST_KINDS: Array<{
  id: CommunityPostKind;
  ar: string;
  fr: string;
  en: string;
}> = [
  { id: "publication", ar: "منشور علمي", fr: "Publication", en: "Publication" },
  { id: "discussion", ar: "نقاش منهجي", fr: "Discussion", en: "Discussion" },
  { id: "question", ar: "سؤال وجواب", fr: "Question Q&R", en: "Q&A Question" },
];

export const REACTION_TYPES: Array<{
  id: CommunityReactionType;
  ar: string;
  fr: string;
  en: string;
}> = [
  { id: "helpful", ar: "مفيد علمياً", fr: "Utile", en: "Helpful" },
  { id: "insightful", ar: "تحليل معمّق", fr: "Pertinent", en: "Insightful" },
  { id: "needs_source", ar: "يحتاج مصدراً", fr: "Source requise", en: "Needs Source" },
  { id: "methodological", ar: "ملاحظة منهجية", fr: "Méthodologique", en: "Methodological" },
];

export const REPORT_REASONS: Array<{
  id: CommunityReportRecord["reason"];
  ar: string;
  fr: string;
  en: string;
}> = [
  { id: "spam", ar: "محتوى مزعج أو إعلاني", fr: "Spam / Publicité", en: "Spam / Promotional" },
  { id: "misinformation", ar: "معلومات مضللة أو مراجع مختلقة", fr: "Désinformation / Fausses sources", en: "Misinformation / Fabricated refs" },
  { id: "copyright", ar: "انتهاك حقوق نشر أو ملكية", fr: "Droits d'auteur", en: "Copyright Issue" },
  { id: "suspicious_link", ar: "روابط مشبوهة", fr: "Lien suspect", en: "Suspicious Link" },
  { id: "harassment", ar: "إساءة أو سلوك غير لائق", fr: "Harcèlement", en: "Harassment / Abuse" },
  { id: "other", ar: "سبب آخر", fr: "Autre", en: "Other" },
];

export const GROUP_TOPICS = [
  { id: "Algerian Latin Epigraphy", ar: "النقوش اللاتينية في الجزائر", fr: "Épigraphie latine algérienne", en: "Algerian Latin Epigraphy" },
  { id: "Libyco-Berber & Tifinagh", ar: "النقوش الليبية البربرية والتيفيناغ", fr: "Libyco-berbère & Tifinagh", en: "Libyco-Berber & Tifinagh" },
  { id: "Punic & Neo-Punic", ar: "النقوش البونيقية والنيو-بونيقية", fr: "Punique & Néo-punique", en: "Punic & Neo-Punic" },
  { id: "Paleography & Stone Carving", ar: "الباليوغرافيا وتقنيات النحت", fr: "Paléographie & Gravure", en: "Paleography & Stone Carving" },
  { id: "Field Survey & Conservation", ar: "المسح الميداني وصيانة التراث", fr: "Terrain & Conservation", en: "Field Survey & Conservation" },
];

export const REVIEW_VERDICTS: Array<{
  id: PeerReviewCommentRecord["verdict"];
  ar: string;
  fr: string;
  en: string;
}> = [
  { id: "comment", ar: "ملاحظة عامة", fr: "Commentaire", en: "General Comment" },
  { id: "suggest_revision", ar: "اقتراح تعديل قراءة", fr: "Suggérer révision", en: "Suggest Revision" },
  { id: "endorse_sources", ar: "تأييد سلامة المصادر", fr: "Approuver sources", en: "Endorse Sources" },
  { id: "needs_more_evidence", ar: "يحتاج أدلة أو مقارنة إضافية", fr: "Preuves requises", en: "Needs More Evidence" },
];

export function localizeLabel(
  item: { ar: string; fr: string; en: string } | undefined,
  lang: "ar" | "fr" | "en",
  fallback = "",
): string {
  if (!item) return fallback;
  return lang === "ar" ? item.ar : lang === "fr" ? item.fr : item.en;
}

export function buildPassportSnapshotFromScan(scan: ScanRecord): LinkedPassportSnapshot {
  return {
    sourceKind: "scan",
    recordId: scan.id,
    passportCode: scan.fragment_id || scan.analysis?.fragmentId || `EP-DZ-LAB-${scan.id.slice(0, 8).toUpperCase()}`,
    title: scan.title || scan.fragment_id || "Epigraphic Scan",
    site: scan.site || scan.analysis?.site || null,
    scriptType: scan.script_type || scan.analysis?.scriptType || null,
    excerpt: (scan.manual_transcription || scan.analysis?.ocrOriginalText || "").slice(0, 260) || null,
  };
}

export function buildPassportSnapshotFromField(rec: FieldRecord): LinkedPassportSnapshot {
  return {
    sourceKind: "field_record",
    recordId: rec.id,
    passportCode: rec.digitalPassportId || `EP-DZ-FLD-${rec.id.slice(0, 8).toUpperCase()}`,
    title: rec.title,
    site: rec.siteName,
    scriptType: rec.scriptType,
    excerpt: (rec.extractedTextHint || rec.description || "").slice(0, 260) || null,
  };
}

export function buildPassportSnapshotFromSiteName(siteNameOrSlug: string): LinkedPassportSnapshot | null {
  const site = findSiteProfileByAnyName(siteNameOrSlug);
  if (!site) return null;
  return {
    sourceKind: "site",
    recordId: site.slug,
    passportCode: `SITE-${site.slug.toUpperCase()}`,
    title: `${site.nameEn} (${site.name})`,
    site: site.wilaya,
    scriptType: site.scripts.join(", "),
    excerpt: site.historyEn.slice(0, 220),
  };
}

export async function compressCommunityImageFile(file: File): Promise<string> {
  const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
  if (!allowed.includes(file.type.toLowerCase())) {
    throw new Error("INVALID_IMAGE_TYPE");
  }
  if (file.size > 4 * 1024 * 1024) {
    throw new Error("IMAGE_TOO_LARGE");
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("READ_FAILED"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("DECODE_FAILED"));
      img.onload = () => {
        const maxSide = 960;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL("image/jpeg", 0.78);
        if (compressed.length > 520_000) {
          reject(new Error("IMAGE_TOO_LARGE"));
          return;
        }
        resolve(compressed);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
