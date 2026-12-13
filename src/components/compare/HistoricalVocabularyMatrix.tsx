import { useMemo, useState } from "react";
import {
  AlertCircle,
  BookMarked,
  Database,
  ExternalLink,
  Landmark,
  Loader2,
  Plus,
  Search,
} from "lucide-react";
import {
  buildHistoricalComparisonMatrix,
  compareAbbreviationsAcrossSpecimens,
} from "@/lib/comparativeEngine";
import { searchEdcsInscriptions } from "@/lib/epigraphiApi";
import type {
  ComparisonSpecimenItem,
  EdcsReferenceRecord,
} from "@/lib/firestoreStore";
import { toast } from "sonner";

interface Props {
  lang: "ar" | "fr" | "en";
  specimens: ComparisonSpecimenItem[];
  edcsLinks: EdcsReferenceRecord[];
  onAddEdcsLink: (rec: EdcsReferenceRecord) => void;
  onImportEdcsAsSpecimen: (rec: EdcsReferenceRecord) => void;
}

export default function HistoricalVocabularyMatrix({
  lang,
  specimens,
  edcsLinks,
  onAddEdcsLink,
  onImportEdcsAsSpecimen,
}: Props) {
  const isAr = lang === "ar";
  const isFr = lang === "fr";
  const [subTab, setSubTab] = useState<"historical" | "abbreviations" | "edcs">("historical");

  const [edcsQuery, setEdcsQuery] = useState("");
  const [edcsSearching, setEdcsSearching] = useState(false);
  const [edcsResults, setEdcsResults] = useState<EdcsReferenceRecord[]>([]);
  const [edcsError, setEdcsError] = useState<string | null>(null);

  const histRows = useMemo(() => buildHistoricalComparisonMatrix(specimens), [specimens]);
  const abbrRows = useMemo(() => compareAbbreviationsAcrossSpecimens(specimens), [specimens]);

  const handleEdcsSearch = async () => {
    const q = edcsQuery.trim();
    if (!q) return;
    setEdcsSearching(true);
    setEdcsError(null);
    try {
      const isId = /^edcs[-_\s]?\d+$/i.test(q);
      const res = await searchEdcsInscriptions({
        edcsId: isId ? q : undefined,
        transcription: !isId ? q : undefined,
      });
      setEdcsResults(res.results || []);
      if (!res.reachable) {
        setEdcsError(
          isAr
            ? "تعذر الاتصال بخادم EDCS حالياً — يمكنك البحث يدوياً عبر الرابط الرسمي."
            : "EDCS server is unreachable right now — use the official external link.",
        );
      }
    } catch (err) {
      setEdcsError(err instanceof Error ? err.message : "EDCS query failed");
    } finally {
      setEdcsSearching(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubTab("historical")}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
            subTab === "historical"
              ? "bg-[#D5A644] text-[#0B0908]"
              : "bg-[#1B120D] text-[#E6DAC3] border border-[#D5A644]/25"
          }`}
        >
          <Landmark className="w-3.5 h-3.5" />
          {isAr ? "المقارنة التاريخية والأثرية" : isFr ? "Matrice Historique" : "Historical & Archaeological Matrix"}
        </button>

        <button
          type="button"
          onClick={() => setSubTab("abbreviations")}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
            subTab === "abbreviations"
              ? "bg-[#D5A644] text-[#0B0908]"
              : "bg-[#1B120D] text-[#E6DAC3] border border-[#D5A644]/25"
          }`}
        >
          <BookMarked className="w-3.5 h-3.5" />
          {isAr
            ? `الاختصارات والمفردات (${abbrRows.length})`
            : isFr
              ? `Abréviations (${abbrRows.length})`
              : `Abbreviations & Vocabulary (${abbrRows.length})`}
        </button>

        <button
          type="button"
          onClick={() => setSubTab("edcs")}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
            subTab === "edcs"
              ? "bg-[#D5A644] text-[#0B0908]"
              : "bg-[#1B120D] text-[#E6DAC3] border border-[#D5A644]/25"
          }`}
        >
          <Database className="w-3.5 h-3.5" />
          {isAr
            ? `مراجع EDCS (${edcsLinks.length})`
            : isFr
              ? `Références EDCS (${edcsLinks.length})`
              : `Live EDCS References (${edcsLinks.length})`}
        </button>
      </div>

      {/* Sub-tab 1: Historical & Archaeological Comparison Matrix */}
      {subTab === "historical" && (
        <div className="rounded-3xl bg-[#140F0C]/90 border border-[#D5A644]/25 p-4 space-y-3">
          <div className="rounded-2xl bg-[#0B0908]/85 border border-[#D5A644]/20 p-3 text-xs text-[#C7B89D] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-[#FFD36B] shrink-0 mt-0.5" />
            <span>
              {isAr
                ? "يعرض الجدول فقط المعطيات الموثقة المرتبطة بكل نقش على حدة، مع تصنيف صارم (صريح / استنتاج / فرضية) وحالة التوثيق، ولا يفترض صلة تاريخية دون دليل."
                : "Displays strictly specimen-linked historical data tagged by epistemic tier (Explicit / Deduction / Hypothesis) and verification status without inventing historical links."}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-start border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#D5A644]/25 text-[#FFD36B]">
                  <th className="py-2.5 px-3 font-bold text-start min-w-[160px]">
                    {isAr ? "البُعد التاريخي / الأثري" : isFr ? "Domaine" : "Domain"}
                  </th>
                  {specimens.map((sp) => (
                    <th key={sp.slotId} className="py-2.5 px-3 font-bold text-start min-w-[200px]">
                      {sp.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {histRows.map((row) => (
                  <tr key={row.domainKey} className="align-top hover:bg-white/[0.02]">
                    <td className="py-3 px-3 font-semibold text-[#E6DAC3]">
                      {isAr ? row.labelAr : isFr ? row.labelFr : row.labelEn}
                    </td>
                    {row.cells.map((cell) => (
                      <td key={cell.specimenId} className="py-3 px-3">
                        {cell.entries.length === 0 ? (
                          <span className="text-[#786A54]">—</span>
                        ) : (
                          <div className="space-y-2">
                            {cell.entries.map((ent, idx) => (
                              <div
                                key={idx}
                                className="rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/15 p-2 space-y-1"
                              >
                                <p className="text-[#FFF8E9] font-medium">{ent.value}</p>
                                <p className="text-[11px] text-[#A39278]">
                                  <span>{ent.source}</span>
                                  {" · "}
                                  <span className="text-[#FFD36B]">
                                    {ent.epistemicTier === "explicit"
                                      ? isAr ? "صريح" : "Explicit"
                                      : ent.epistemicTier === "deduction"
                                        ? isAr ? "استنتاج" : "Deduction"
                                        : isAr ? "فرضية" : "Hypothesis"}
                                  </span>
                                  {" · "}
                                  <span
                                    className={
                                      ent.verificationStatus === "verified"
                                        ? "text-emerald-400"
                                        : ent.verificationStatus === "user_provided"
                                          ? "text-amber-300"
                                          : "text-[#8E7D64]"
                                    }
                                  >
                                    {ent.verificationStatus === "verified"
                                      ? isAr ? "موثق" : "Verified"
                                      : ent.verificationStatus === "user_provided"
                                        ? isAr ? "مدخل باحث" : "User Input"
                                        : isAr ? "غير موثق" : "Unverified"}
                                  </span>
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-tab 2: Abbreviation & Vocabulary Comparison */}
      {subTab === "abbreviations" && (
        <div className="rounded-3xl bg-[#140F0C]/90 border border-[#D5A644]/25 p-4 space-y-3">
          {abbrRows.length === 0 ? (
            <p className="text-xs text-[#A39278] py-6 text-center">
              {isAr
                ? "لم تُكتشف اختصارات لاتينية/إبيغرافية معروفة في نصوص النقوش المختارة."
                : "No recognized epigraphic abbreviations found in the current specimens' transcriptions."}
            </p>
          ) : (
            <div className="space-y-3">
              {abbrRows.map((row) => (
                <div
                  key={row.term}
                  className="rounded-2xl bg-[#0B0908]/85 border border-[#D5A644]/20 p-3.5 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[#FFD36B]">{row.term}</span>
                      <span className="text-[11px] uppercase tracking-wide text-[#A39278]">
                        {row.category}
                      </span>
                      {row.ambiguous && (
                        <span className="text-[11px] text-amber-300 font-semibold">
                          · {isAr ? "توسيعات متعددة محتملة" : "Multiple Scholarly Expansions"}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-emerald-300 font-medium">
                      {isAr ? "النقوش الحاملة له:" : "Found in:"}{" "}
                      {row.matchedSpecimenTitles.join(" | ")}
                    </span>
                  </div>

                  <p className="text-xs text-[#FFF8E9]">
                    <span className="text-[#C7B89D] font-semibold">
                      {isAr ? "التوسيع المحتمل:" : "Expansions:"}{" "}
                    </span>
                    {row.expansions.join(" / ")}
                  </p>

                  <p className="text-xs text-[#E6DAC3]">
                    {isAr ? row.meaningAr : isFr ? row.meaningFr : row.meaningEn}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#A39278] pt-1 border-t border-white/10">
                    <span>
                      {isAr ? "المرجع العلمي:" : "Reference:"} {row.source}
                    </span>
                    {row.alternativeReadings.length > 0 && (
                      <span className="text-amber-200">
                        {isAr ? "قراءات بديلة:" : "Alt readings:"} {row.alternativeReadings.join(" | ")}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Sub-tab 3: Live EDCS Cross-References */}
      {subTab === "edcs" && (
        <div className="rounded-3xl bg-[#140F0C]/90 border border-[#D5A644]/25 p-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={edcsQuery}
              onChange={(e) => setEdcsQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleEdcsSearch()}
              placeholder={isAr ? "ابحث في EDCS للمقارنة والربط الموثق..." : "Query edcs.hist.uzh.ch by ID, site, or formula..."}
              className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 text-xs text-[#FFF8E9]"
            />
            <button
              type="button"
              disabled={edcsSearching}
              onClick={handleEdcsSearch}
              className="px-4 py-2 rounded-xl bg-[#D5A644] text-[#0B0908] text-xs font-bold inline-flex items-center gap-1.5"
            >
              {edcsSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              {isAr ? "بحث في EDCS" : "Search EDCS"}
            </button>
            <a
              href="https://edcs.hist.uzh.ch/fr/"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 rounded-xl bg-[#1B120D] border border-[#D5A644]/30 text-xs text-[#FFD36B] inline-flex items-center gap-1"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              edcs.hist.uzh.ch/fr/
            </a>
          </div>

          {edcsError && <p className="text-xs text-amber-300">{edcsError}</p>}

          {edcsResults.length > 0 && (
            <div className="space-y-2">
              {edcsResults.map((rec) => (
                <div
                  key={rec.edcsId}
                  className="rounded-2xl bg-[#0B0908]/85 border border-[#D5A644]/20 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <a
                        href={rec.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono font-bold text-[#FFD36B] hover:underline inline-flex items-center gap-1"
                      >
                        {rec.edcsId}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <span className="text-[#C7B89D]">{rec.publications[0] || rec.title}</span>
                      {rec.dating && <span className="text-[#A39278]">· {rec.dating}</span>}
                    </div>
                    {rec.rawText && (
                      <p className="text-[11px] font-mono text-[#E6DAC3] line-clamp-2">{rec.rawText}</p>
                    )}
                  </div>
                  <div className="flex gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onAddEdcsLink(rec);
                        toast.success(isAr ? "تم ربط المرجع بالجلسة" : "Reference linked to session");
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-[#1B120D] border border-[#D5A644]/35 text-[11px] font-semibold text-[#FFD36B]"
                    >
                      {isAr ? "ربط كمرجع" : "Link Ref"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onImportEdcsAsSpecimen(rec)}
                      className="px-2.5 py-1.5 rounded-xl bg-[#D5A644]/20 border border-[#D5A644]/40 text-[11px] font-semibold text-[#FFD36B] inline-flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      {isAr ? "إضافة للمقارنة" : "Compare"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {edcsLinks.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-[#D5A644]/15">
              <p className="text-xs font-bold text-[#FFD36B]">
                {isAr ? "السجلات المربوطة بهذه الجلسة" : "Attached EDCS Citations"}
              </p>
              {edcsLinks.map((link) => (
                <div
                  key={link.edcsId}
                  className="rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/20 px-3 py-2 flex items-center justify-between text-xs"
                >
                  <div>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono font-bold text-[#FFD36B] hover:underline"
                    >
                      {link.edcsId}
                    </a>
                    <span className="text-[#C7B89D] ms-2">{link.publications.join("; ") || link.title}</span>
                  </div>
                  <span className="text-[11px] text-emerald-400">{link.verificationStatus}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
