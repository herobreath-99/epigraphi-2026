import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import MultilingualTranslationPanel from "@/components/results/MultilingualTranslationPanel";
import EdcsReferencesPanel from "@/components/results/EdcsReferencesPanel";

describe("Phase 12 — Multilingual Scientific Translation & Global Epigraphic Portals", () => {
  it("1. Renders Harvard, Princeton, AARome & Mnamon portals in EdcsReferencesPanel while flagging EAGLE UNAVAILABLE", () => {
    render(
      <EdcsReferencesPanel
        lang="en"
        activeText="D M S"
        edcsReferences={[]}
        queryingEdcs={false}
        onQueryEdcs={async () => {}}
        onImportEdcsReading={() => {}}
      />,
    );

    expect(screen.getByText(/Harvard Library — InterLibros Epigraphy/i)).toBeInTheDocument();
    expect(screen.getByText(/Princeton University — Epigraphy LibGuide/i)).toBeInTheDocument();
    expect(screen.getByText(/American Academy in Rome — Research Databases/i)).toBeInTheDocument();
    expect(screen.getByText(/Mnamon \(Scuola Normale Superiore\)/i)).toBeInTheDocument();
    expect(screen.getByText(/EAGLE Europeana Network/i)).toBeInTheDocument();
    expect(screen.getByText("UNAVAILABLE")).toBeInTheDocument();
  });

  it("2. Syncs MultilingualTranslationPanel selectedLang whenever application lang prop changes", () => {
    const props = {
      originalText: "D · M · S",
      baseTranslation: {
        ar: "مقدس لأرواح الراحلين",
        fr: "Consacré aux dieux Mânes",
        en: "Sacred to the Spirits of the Departed",
      },
      onCopy: () => {},
      copiedKey: null,
    };

    const { rerender } = render(<MultilingualTranslationPanel lang="en" {...props} />);
    expect(screen.getByText(/2\. Linguistic Translation/i)).toBeInTheDocument();

    rerender(<MultilingualTranslationPanel lang="fr" {...props} />);
    expect(screen.getByText(/2\. Traduction linguistique/i)).toBeInTheDocument();

    rerender(<MultilingualTranslationPanel lang="ar" {...props} />);
    expect(screen.getByText(/2\. الترجمة اللغوية الأكاديمية/i)).toBeInTheDocument();
  });
});
