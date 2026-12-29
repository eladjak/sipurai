import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BookCreation from "./BookCreation";

const mocks = vi.hoisted(() => ({
  book: vi.fn(),
  bookList: vi.fn(),
  pages: vi.fn(),
  updatePage: vi.fn(),
  collaborators: vi.fn(),
  image: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/entities/Book", () => ({ Book: { get: mocks.book, filter: mocks.bookList } }));
vi.mock("@/entities/Page", () => ({
  Page: { filter: mocks.pages, update: mocks.updatePage },
  savePageText: vi.fn(),
}));
vi.mock("@/entities/Collaboration", () => ({ Collaboration: { filter: mocks.collaborators } }));
vi.mock("@/hooks/useCurrentUser", () => ({ useCurrentUser: () => ({ user: { id: "owner" }, isLoading: false }) }));
vi.mock("@/hooks/useGamification", () => ({ default: () => ({}) }));
vi.mock("@/hooks/useAutoSave", async (importOriginal) => ({
  ...(await importOriginal()),
  useAutoSave: () => ({}),
}));
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock("@/components/i18n/i18nProvider", () => ({
  useI18n: () => ({ language: "hebrew", isRTL: true, t: (key) => key }),
}));
vi.mock("@/integrations/Core", () => ({ GenerateImage: mocks.image, InvokeLLM: vi.fn() }));
vi.mock("@/components/bookCreation/ShareOptions", () => ({ default: () => null }));
vi.mock("@/components/bookCreation/BookStylingTab", () => ({ default: () => null }));
vi.mock("@/components/bookCreation/DraftView", () => ({ default: () => null }));

describe("BookCreation page picture undo", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.book.mockResolvedValue({
      id: "book-1",
      created_by: "owner",
      title: "סיפור קטן",
      status: "complete",
      language: "hebrew",
    });
    mocks.bookList.mockResolvedValue([]);
    mocks.collaborators.mockResolvedValue([]);
    mocks.pages.mockResolvedValue([
      {
        id: "page-1",
        book_id: "book-1",
        page_number: 1,
        text_content: "פעם היה דוב",
        image_url: "https://cdn.example/old-picture.png",
        image_prompt: "דוב חמוד ביער",
      },
    ]);
    mocks.image.mockResolvedValue({ url: "https://cdn.example/new-picture.png" });
    mocks.updatePage.mockImplementation(async (id, patch) => ({ id, ...patch }));
  });

  afterEach(() => {
    cleanup();
  });

  it("replaces a page picture and restores the old address via Page.update", async () => {
    render(
      <MemoryRouter initialEntries={["/BookCreation?id=book-1"]}>
        <Routes>
          <Route path="/BookCreation" element={<BookCreation />} />
        </Routes>
      </MemoryRouter>
    );

    const summary = await screen.findByText(/אפשרויות מתקדמות|Advanced options|book\.editorAdvanced/);
    fireEvent.click(summary);

    const accordionTrigger = screen.getByRole("button", { name: /עריכת תמונת עמוד|Edit page image|book\.editPageImage/ });
    fireEvent.click(accordionTrigger);

    const regenerateBtn = screen.getByRole("button", { name: /יצירת תמונה מחדש|Regenerate image|book\.regenerateImage/ });
    fireEvent.click(regenerateBtn);

    await waitFor(() => {
      expect(mocks.updatePage).toHaveBeenCalledWith(
        "page-1",
        expect.objectContaining({ image_url: "https://cdn.example/new-picture.png" })
      );
    });

    const restoreBtn = await screen.findByRole("button", { name: /להחזיר את הקודמת/ });
    expect(screen.getByText("התמונה הוחלפה")).toBeTruthy();
    expect(restoreBtn.className).toContain("min-h-11");

    fireEvent.click(restoreBtn);

    await waitFor(() => {
      expect(mocks.updatePage).toHaveBeenLastCalledWith("page-1", {
        image_url: "https://cdn.example/old-picture.png",
        image_prompt: "דוב חמוד ביער",
      });
    });

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /להחזיר את הקודמת/ })).toBeNull();
    });
  });
});
