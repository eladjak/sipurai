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
  llm: vi.fn(),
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
  loadAutoSaved: () => ({ data: { useRhyming: true } }),
}));
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock("@/components/i18n/i18nProvider", () => ({
  useI18n: () => ({ language: "hebrew", isRTL: true, t: (key) => key }),
}));
vi.mock("@/integrations/Core", () => ({ GenerateImage: mocks.image, InvokeLLM: mocks.llm }));
vi.mock("@/components/bookCreation/ShareOptions", () => ({ default: () => null }));
vi.mock("@/components/bookCreation/BookStylingTab", () => ({ default: () => null }));
vi.mock("@/components/bookCreation/DraftView", () => ({ default: () => null }));

describe("BookCreation explicit bookKey isolation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.book.mockResolvedValue({
      id: "book-edit-1",
      created_by: "owner",
      title: "סיפור קטן",
      status: "complete",
      language: "hebrew",
      use_rhyming: true,
    });
    mocks.bookList.mockResolvedValue([]);
    mocks.collaborators.mockResolvedValue([]);
    mocks.pages.mockResolvedValue([
      {
        id: "page-1",
        book_id: "book-edit-1",
        page_number: 1,
        text_content: "פעם היה דוב קטן",
        image_url: "https://cdn.example/old.png",
        image_prompt: "דוב קטן ביער",
      },
    ]);
    mocks.image.mockResolvedValue({ url: "https://cdn.example/new.png" });
    mocks.llm.mockResolvedValue({ text_with_nikud: "פַּעַם הָיָה דֹּב קָטָן", rhyming_text: "פעם היה דוב, ביער הקרוב" });
    mocks.updatePage.mockImplementation(async (id, patch) => ({ id, ...patch }));
  });

  afterEach(() => {
    cleanup();
  });

  it("passes explicit bookKey on redraw, nikud, and rhyme calls", async () => {
    render(
      <MemoryRouter initialEntries={["/BookCreation?id=book-edit-1"]}>
        <Routes>
          <Route path="/BookCreation" element={<BookCreation />} />
        </Routes>
      </MemoryRouter>
    );

    const nikudBtn = await screen.findByRole("button", { name: /הוסף ניקוד/ });
    fireEvent.click(nikudBtn);
    await waitFor(() => expect(mocks.llm).toHaveBeenCalledTimes(1));
    expect(mocks.llm).toHaveBeenNthCalledWith(1, expect.objectContaining({ bookKey: "book-edit-1" }));

    const rhymeBtn = screen.getByRole("button", { name: /בנה חריזה/ });
    fireEvent.click(rhymeBtn);
    await waitFor(() => expect(mocks.llm).toHaveBeenCalledTimes(2));
    expect(mocks.llm).toHaveBeenNthCalledWith(2, expect.objectContaining({ bookKey: "book-edit-1" }));

    const summary = screen.getByText(/איור ופריסת העמוד/);
    fireEvent.click(summary);
    const accordionTrigger = screen.getByRole("button", { name: /עריכת תמונת עמוד|Edit page image|book\.editPageImage/ });
    fireEvent.click(accordionTrigger);
    const regenerateBtn = screen.getByRole("button", { name: /ציור תמונה חדשה/ });
    fireEvent.click(regenerateBtn);

    await waitFor(() => expect(mocks.image).toHaveBeenCalledTimes(1));
    expect(mocks.image).toHaveBeenCalledWith(expect.objectContaining({ bookKey: "book-edit-1" }));
  });
});
