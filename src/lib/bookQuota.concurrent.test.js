import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/apiAuth", () => ({
  getApiAuthHeaders: vi.fn(async () => ({ Authorization: "Bearer test" })),
}));

import { reserveBookSlot, getActiveBookKey, clearActiveBookKey } from "./bookQuota";
import { invokeLLM } from "./aiProvider";

describe("concurrent book reservation keys", () => {
  beforeEach(() => {
    clearActiveBookKey();
    vi.restoreAllMocks();
  });

  it("keeps generation A reservation active when concurrent generation B clears its own key", async () => {
    const okFetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true }),
    }));

    await reserveBookSlot("book-a", okFetch);
    await reserveBookSlot("book-b", okFetch);
    clearActiveBookKey("book-b");

    expect(getActiveBookKey()).toBe("book-a");
  });

  it("forwards explicit bookKey header on invokeLLM even when another book cleared the global key", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ result: { title: "Ok" } }),
    });

    await reserveBookSlot("book-a", fetchSpy);
    await reserveBookSlot("book-b", fetchSpy);
    clearActiveBookKey("book-b");

    await invokeLLM({ prompt: "write a story", bookKey: "book-a" });

    const aiCall = fetchSpy.mock.calls.find(([url]) => url === "/api/ai/generate");
    expect(aiCall).toBeTruthy();
    expect(aiCall[1].headers["X-Book-Key"]).toBe("book-a");
  });
});
