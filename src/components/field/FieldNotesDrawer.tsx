import { useState } from "react";
import { NotebookPen, Plus, Trash2 } from "lucide-react";
import type { FieldNoteCategory, OfflineStructuredNote } from "@/lib/offlineFieldStore";
import { useLanguage } from "@/i18n/LanguageContext";

interface FieldNotesDrawerProps {
  notes: OfflineStructuredNote[];
  onChangeNotes: (notes: OfflineStructuredNote[]) => void;
}

const NOTE_CATEGORIES: Array<{ id: FieldNoteCategory; ar: string; fr: string; en: string }> = [
  { id: "physical", ar: "الوصف الفيزيائي للحجر", fr: "Description physique", en: "Physical Description" },
  { id: "preservation", ar: "حالة حفظ السطح", fr: "État de conservation", en: "Surface Preservation" },
  { id: "fractures", ar: "الشقوق والتآكل", fr: "Fissures & érosion", en: "Fractures & Erosion" },
  { id: "visible_letters", ar: "الحروف الواضحة", fr: "Lettres lisibles", en: "Visible Letters" },
  { id: "illegible_zones", ar: "المناطق غير المقروءة", fr: "Zones illisibles", en: "Illegible Zones" },
  { id: "lighting", ar: "ظروف الإضاءة والظلال", fr: "Conditions d'éclairage", en: "Lighting Conditions" },
  { id: "capture_difficulty", ar: "صعوبات الالتقاط الميداني", fr: "Difficultés de prise", en: "Capture Difficulties" },
  { id: "general", ar: "ملاحظات ميدانية إضافية", fr: "Observations générales", en: "Extra Observations" },
];

const FieldNotesDrawer = ({ notes, onChangeNotes }: FieldNotesDrawerProps) => {
  const { lang } = useLanguage();
  const [category, setCategory] = useState<FieldNoteCategory>("physical");
  const [content, setContent] = useState("");

  const addNote = () => {
    const clean = content.trim();
    if (!clean) return;
    const entry: OfflineStructuredNote = {
      noteId: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      category,
      content: clean,
      createdAt: new Date().toISOString(),
    };
    onChangeNotes([entry, ...notes]);
    setContent("");
  };

  const getCategoryLabel = (cat: FieldNoteCategory) => {
    const found = NOTE_CATEGORIES.find((c) => c.id === cat);
    if (!found) return cat;
    return lang === "fr" ? found.fr : lang === "en" ? found.en : found.ar;
  };

  return (
    <div className="epigraphi-glass p-4 space-y-3">
      <h3 className="text-sm font-bold text-[#F3DDAA] flex items-center gap-2">
        <NotebookPen className="w-4 h-4 text-[#FFD36B]" />
        <span>{lang === "ar" ? "دفتر الملاحظات الميدانية المنظمة" : "Structured Field Notes Log"}</span>
      </h3>

      <div className="flex flex-col sm:flex-row gap-2">
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as FieldNoteCategory)}
          className="h-11 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 px-3 text-xs text-[#FFF8E9]"
        >
          {NOTE_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {lang === "fr" ? c.fr : lang === "en" ? c.en : c.ar}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder={
            lang === "ar"
              ? "دوّن ملاحظة ميدانية دقيقة مرتبطة بهذا السجل..."
              : "Write a timestamped field observation..."
          }
          className="flex-1 h-11 rounded-xl bg-[#0B0908]/85 border border-[#D5A644]/25 px-3 text-xs text-[#FFF8E9]"
        />

        <button
          type="button"
          onClick={addNote}
          disabled={!content.trim()}
          className="gold-cta min-h-[44px] px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-45"
        >
          <Plus className="w-4 h-4" />
          <span>{lang === "ar" ? "إضافة ملاحظة" : "Add Note"}</span>
        </button>
      </div>

      {notes.length > 0 && (
        <div className="space-y-2 max-h-60 overflow-y-auto pe-1">
          {notes.map((n) => (
            <div
              key={n.noteId}
              className="rounded-xl bg-[#0B0908]/75 border border-[#D5A644]/20 p-3 flex items-start justify-between gap-2 text-xs"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-[#302014] border border-[#D5A644]/35 text-[#FFD36B] text-[10px] font-semibold">
                    {getCategoryLabel(n.category)}
                  </span>
                  <span className="text-[10px] font-mono text-[#B5A58E]">
                    {new Date(n.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="text-[#FFF8E9]">{n.content}</p>
              </div>
              <button
                type="button"
                onClick={() => onChangeNotes(notes.filter((x) => x.noteId !== n.noteId))}
                aria-label="Delete field note"
                className="text-red-400 hover:text-red-300 p-1 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default FieldNotesDrawer;
