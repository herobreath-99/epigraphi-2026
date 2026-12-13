import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { LanguageProvider } from "@/i18n/LanguageContext";
import FloatingAssistant from "@/components/assistant/FloatingAssistant";
import * as epigraphiApi from "@/lib/epigraphiApi";

describe("FloatingAssistant", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("sends user question, renders answer + suggested site link, and filters failed turns on retry", async () => {
    const spy = vi
      .spyOn(epigraphiApi, "askEpigraphiAssistant")
      .mockRejectedValueOnce(new Error("Temporary upstream error"))
      .mockResolvedValueOnce({
        reply: "Timgad was founded in 100 AD under Trajan.",
        suggestedSiteId: "Timgad",
        suggestedFollowUps: ["What was Legio III Augusta?"],
      });

    render(
      <MemoryRouter>
        <LanguageProvider>
          <FloatingAssistant />
        </LanguageProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: /Open Epigraphi AI Assistant/i }));

    const input = screen.getByPlaceholderText(/اكتب سؤالك العلمي/i);
    fireEvent.change(input, { target: { value: "Tell me about Timgad" } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(() => {
      expect(screen.getByText(/Temporary upstream error/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /إعادة المحاولة|Retry/i }));

    await waitFor(() => {
      expect(screen.getByText(/Timgad was founded in 100 AD/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /عرض على الخريطة|Map/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /What was Legio III Augusta\?/i })).toBeInTheDocument();
    });

    // Ensure failed error message was NOT sent back in retry payload
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls[1][0].messages).toEqual([
      { role: "user", content: "Tell me about Timgad" },
    ]);
  });
});
