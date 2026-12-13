import { Layers } from "lucide-react";
import type { CivilizationLayerId, ScriptLayerId } from "@/data/algeriaAtlasData";
import { useLanguage } from "@/i18n/LanguageContext";

export interface AtlasLayerFilterState {
  civilizations: CivilizationLayerId[];
  scripts: ScriptLayerId[];
  showArchaeologicalSites: boolean;
  showAcceptedDiscoveries: boolean;
  showVerifiedInscriptions: boolean;
  showMyRecordsAndScans: boolean;
}

interface AtlasLayerPanelProps {
  filters: AtlasLayerFilterState;
  onChange: (next: AtlasLayerFilterState) => void;
}

const CIVILIZATION_OPTIONS: Array<{ id: CivilizationLayerId; ar: string; fr: string; en: string }> = [
  { id: "roman", ar: "الرومانية", fr: "Romaine", en: "Roman" },
  { id: "numidian", ar: "النوميدية", fr: "Numide", en: "Numidian" },
  { id: "punic", ar: "البونيقية", fr: "Punique", en: "Punic" },
  { id: "libyco_punic", ar: "الليبية-البونيقية", fr: "Libyco-punique", en: "Libyco-Punic" },
  { id: "byzantine", ar: "البيزنطية", fr: "Byzantine", en: "Byzantine" },
  { id: "islamic", ar: "الإسلامية التاريخية", fr: "Islamique historique", en: "Islamic Historical" },
];

const SCRIPT_OPTIONS: Array<{ id: ScriptLayerId; ar: string; fr: string; en: string }> = [
  { id: "latin", ar: "نقوش لاتينية", fr: "Inscriptions latines", en: "Latin" },
  { id: "punic", ar: "نقوش بونيقية", fr: "Inscriptions puniques", en: "Punic" },
  { id: "libyco_berber", ar: "ليبية-بربرية", fr: "Libyco-berbère", en: "Libyco-Berber" },
  { id: "greek", ar: "يونانية قديمة", fr: "Grec antique", en: "Ancient Greek" },
  { id: "arabic", ar: "عربية / كوفية", fr: "Arabe / Coufique", en: "Arabic / Kufic" },
  { id: "unknown", ar: "غير محددة", fr: "Indéterminée", en: "Unknown" },
];

const AtlasLayerPanel = ({ filters, onChange }: AtlasLayerPanelProps) => {
  const { lang } = useLanguage();

  const toggleCiv = (id: CivilizationLayerId) => {
    const exists = filters.civilizations.includes(id);
    onChange({
      ...filters,
      civilizations: exists ? filters.civilizations.filter((x) => x !== id) : [...filters.civilizations, id],
    });
  };

  const toggleScript = (id: ScriptLayerId) => {
    const exists = filters.scripts.includes(id);
    onChange({
      ...filters,
      scripts: exists ? filters.scripts.filter((x) => x !== id) : [...filters.scripts, id],
    });
  };

  const clearLayerFilters = () => {
    onChange({
      civilizations: [],
      scripts: [],
      showArchaeologicalSites: true,
      showAcceptedDiscoveries: true,
      showVerifiedInscriptions: true,
      showMyRecordsAndScans: true,
    });
  };

  return (
    <div className="rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/22 p-3 space-y-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-[#F3DDAA] flex items-center gap-1.5">
          <Layers className="w-3.5 h-3.5 text-[#FFD36B]" />
          <span>{lang === "ar" ? "الطبقات الأثرية والخطوط (تفعيل متعدد)" : lang === "fr" ? "Couches archéologiques (multi-sélection)" : "Archaeological & Script Layers"}</span>
        </span>
        <button
          type="button"
          onClick={clearLayerFilters}
          className="text-[11px] text-[#B5A58E] hover:text-[#FFD36B] underline"
        >
          {lang === "ar" ? "إظهار الكل" : lang === "fr" ? "Tout afficher" : "Reset Layers"}
        </button>
      </div>

      {/* Source / Verification Layers */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => onChange({ ...filters, showArchaeologicalSites: !filters.showArchaeologicalSites })}
          className={`px-2.5 py-1.5 rounded-lg border transition-colors ${
            filters.showArchaeologicalSites
              ? "bg-[#D5A644]/20 border-[#FFD36B]/60 text-[#FFD36B]"
              : "bg-[#140F0C] border-[#D5A644]/15 text-[#B5A58E]"
          }`}
        >
          ● {lang === "ar" ? "المواقع الأثرية المعروفة" : "Known Archaeological Sites"}
        </button>
        <button
          type="button"
          onClick={() => onChange({ ...filters, showAcceptedDiscoveries: !filters.showAcceptedDiscoveries })}
          className={`px-2.5 py-1.5 rounded-lg border transition-colors ${
            filters.showAcceptedDiscoveries
              ? "bg-sky-500/20 border-sky-400/60 text-sky-200"
              : "bg-[#140F0C] border-[#D5A644]/15 text-[#B5A58E]"
          }`}
        >
          ◆ {lang === "ar" ? "الاكتشافات الميدانية المقبولة" : "Accepted Field Discoveries"}
        </button>
        <button
          type="button"
          onClick={() => onChange({ ...filters, showVerifiedInscriptions: !filters.showVerifiedInscriptions })}
          className={`px-2.5 py-1.5 rounded-lg border transition-colors ${
            filters.showVerifiedInscriptions
              ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-200"
              : "bg-[#140F0C] border-[#D5A644]/15 text-[#B5A58E]"
          }`}
        >
          ✓ {lang === "ar" ? "النقوش الموثقة" : "Verified Inscriptions"}
        </button>
        <button
          type="button"
          onClick={() => onChange({ ...filters, showMyRecordsAndScans: !filters.showMyRecordsAndScans })}
          className={`px-2.5 py-1.5 rounded-lg border transition-colors ${
            filters.showMyRecordsAndScans
              ? "bg-amber-500/20 border-amber-400/60 text-amber-200"
              : "bg-[#140F0C] border-[#D5A644]/15 text-[#B5A58E]"
          }`}
        >
          ◷ {lang === "ar" ? "مسوحاتي وسجلاتي الخاصة" : "My Scans & Drafts"}
        </button>
      </div>

      {/* Civilizations */}
      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#D5A644]/12">
        <span className="text-[10px] text-[#B5A58E] me-1">
          {lang === "ar" ? "الحضارات:" : "Periods:"}
        </span>
        {CIVILIZATION_OPTIONS.map((opt) => {
          const active = filters.civilizations.includes(opt.id);
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => toggleCiv(opt.id)}
              className={`px-2 py-1 rounded-md text-[11px] border transition-colors ${
                active
                  ? "bg-gradient-to-r from-[#F3DDAA] to-[#D5A644] text-[#0B0908] font-bold border-[#FFD36B]"
                  : "bg-[#140F0C] border-[#D5A644]/18 text-[#B5A58E] hover:text-[#FFF8E9]"
              }`}
            >
              {lang === "fr" ? opt.fr : lang === "en" ? opt.en : opt.ar}
            </button>
          );
        })}
      </div>

      {/* Script Types */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] text-[#B5A58E] me-1">
          {lang === "ar" ? "الخطوط:" : "Scripts:"}
        </span>
        {SCRIPT_OPTIONS.map((opt) => {
          const active = filters.scripts.includes(opt.id);
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => toggleScript(opt.id)}
              className={`px-2 py-1 rounded-md text-[11px] border transition-colors ${
                active
                  ? "bg-gradient-to-r from-[#F3DDAA] to-[#D5A644] text-[#0B0908] font-bold border-[#FFD36B]"
                  : "bg-[#140F0C] border-[#D5A644]/18 text-[#B5A58E] hover:text-[#FFF8E9]"
              }`}
            >
              {lang === "fr" ? opt.fr : lang === "en" ? opt.en : opt.ar}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default AtlasLayerPanel;
