import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import he from "@/components/i18n/locales/he";
import heNewStory from "@/components/i18n/locales/he/newStory";
const heAll = { ...he, ...heNewStory };
import { saveParentalControls } from "@/utils/content-moderation";
import { recordBookCreation } from "@/utils/bookRateLimit";

const mocks = vi.hoisted(() => ({
  reserve: vi.fn(),
  generate: vi.fn(),
}));

const getText = (key, params = {}) => {
  let value = key.split(".").reduce((acc, part) => acc?.[part], heAll) ?? key;
  for (const [k, v] of Object.entries(params)) {
    value = String(value).replace(new RegExp(`\\{\\{${k}\\}\\}`, "g"), String(v));
  }
  return value;
};

vi.mock("@/components/i18n/i18nProvider", () => ({
  useI18n: () => ({ t: getText, language: "hebrew", isRTL: true }),
}));
vi.mock("@/hooks/useCurrentUser", () => ({
  useCurrentUser: () => ({ user: { id: "family-a", email: "family.a@example.test" } }),
}));
vi.mock("@/screens/heroes/useHeroes", () => ({
  useHeroes: () => ({
    loading: false,
    error: false,
    heroes: [{ id: "h1", name: "נועה", age: 6, gender: "girl", appearance: "" }],
  }),
}));
vi.mock("@/lib/bookQuota", async () => ({
  ...(await vi.importActual("@/lib/bookQuota")),
  newBookKey: () => "book-key-1",
  reserveBookSlot: mocks.reserve,
  clearActiveBookKey: vi.fn(),
}));
vi.mock("@/lib/bookGeneration", () => ({
  generateBookIncremental: mocks.generate,
}));
vi.mock("@/entities/Book", () => ({
  Book: { generationStore: false, filter: vi.fn(async () => []) },
}));
vi.mock("@/entities/Page", () => ({ Page: {} }));
vi.mock("@/integrations/Core", () => ({ InvokeLLM: vi.fn(), GenerateImage: vi.fn() }));

import NewStory from "../NewStory";

describe("NewStory parental daily limit", () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.reserve.mockReset().mockResolvedValue({ ok: true });
    mocks.generate.mockReset().mockResolvedValue({ bookId: "b1", status: "complete" });
  });

  it("blocks starting a story with the same book.rateLimit wording when parent daily limit is reached", async () => {
    saveParentalControls({ maxDailyBooks: 1 }, "family-a");
    recordBookCreation({ id: "family-a", email: "family.a@example.test" });

    render(
      <MemoryRouter>
        <NewStory />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByText("נועה"));
    fireEvent.click(screen.getByText(getText("newStory.next")));
    fireEvent.change(screen.getByLabelText(getText("newStory.topic")), {
      target: { value: "מסע לירח" },
    });
    fireEvent.click(screen.getByText(getText("newStory.next")));
    fireEvent.click(screen.getByText(getText("newStory.start")));

    expect(await screen.findByText(getText("book.rateLimit", { limit: 1 }))).toBeInTheDocument();
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: getText("newStory.upgrade") })).toBeNull();
  });
  it("records a completed story against the daily limit so the next story on the same day is blocked", async () => {
    saveParentalControls({ maxDailyBooks: 1 }, "family-a");

    const first = render(
      <MemoryRouter>
        <NewStory />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByText("נועה"));
    fireEvent.click(screen.getByText(getText("newStory.next")));
    fireEvent.change(screen.getByLabelText(getText("newStory.topic")), {
      target: { value: "מסע לירח" },
    });
    fireEvent.click(screen.getByText(getText("newStory.next")));
    fireEvent.click(screen.getByText(getText("newStory.start")));

    expect(await screen.findByText(getText("newStory.success"))).toBeInTheDocument();
    expect(mocks.reserve).toHaveBeenCalledTimes(1);
    first.unmount();

    mocks.reserve.mockClear();
    mocks.generate.mockClear();

    render(
      <MemoryRouter>
        <NewStory />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByText(getText("newStory.start")));

    expect(await screen.findByText(getText("book.rateLimit", { limit: 1 }))).toBeInTheDocument();
    expect(mocks.reserve).not.toHaveBeenCalled();
    expect(mocks.generate).not.toHaveBeenCalled();
  });
});
