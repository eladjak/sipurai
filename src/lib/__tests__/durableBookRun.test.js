import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { generateDurableBook } from "../durableBookRun";
import { generateBookIncremental } from "../bookGeneration";
import { buildRecipe } from "../bookRecipe";
import { reserveBookSlot } from "../bookQuota";

vi.mock("../bookQuota", () => ({
  newBookKey: () => crypto.randomUUID(),
  reserveBookSlot: vi.fn(async () => ({ ok: true })),
}));
const id = "11111111-1111-4111-8111-111111111111";
function fixture() {
  let book = null,
    checkpoint = null,
    held = false,
    fence = 0,
    seq = 0;
  const rows = new Map();
  const Book = {
    create: vi.fn(async (data) => (book = { ...data })),
    get: vi.fn(async () => book),
    update: vi.fn(async (_id, patch) => (book = { ...book, ...patch })),
  };
  const Page = {
    filter: vi.fn(async () => [...rows.values()].map((r) => ({ ...r }))),
  };
  const storage = {
    acquire: vi.fn(async ({ newQuotaKey, seed, createBook }) => {
      if (held) throw Object.assign(Error("busy"), { code: "busy" });
      if (!seed && !checkpoint)
        throw Object.assign(Error("missing"), { code: "provenance_missing" });
      held = true;
      fence++;
      if (createBook && !book)
        book = {
          ...createBook,
          id,
          status: "generating",
          is_public: false,
          cover_image: "",
        };
      if (seed && !checkpoint) checkpoint = structuredClone(seed);
      return {
        fence,
        book: structuredClone(book),
        checkpoint: structuredClone(checkpoint),
        quotaKey: newQuotaKey || id,
      };
    }),
    renew: vi.fn(async () => {}),
    release: vi.fn(async () => {
      held = false;
    }),
    savePlan: vi.fn(async ({ checkpoint: c, skeletons }) => {
      checkpoint = structuredClone(c);
      for (const p of skeletons) {
        let found = [...rows.values()].find(
          (r) => r.page_number === p.page_number,
        );
        const rid = found?.id || `p${++seq}`;
        rows.set(rid, {
          id: rid,
          book_id: id,
          image_url: null,
          ...found,
          ...p,
        });
      }
    }),
    listRows: vi.fn(async () => [...rows.values()].map((r) => ({ ...r }))),
    bookWrite: vi.fn(async ({ patch }) => {
      book = { ...book, ...patch };
    }),
    commitPages: vi.fn(async ({ items }) => {
      for (const { id: rid, expected, patch } of items) {
        const old = rows.get(rid);
        if (Object.keys(expected).some((k) => (old[k] ?? null) !== expected[k]))
          throw Object.assign(Error("conflict"), { code: "conflict" });
        rows.set(rid, { ...old, ...patch });
      }
    }),
  };
  return {
    entities: { Book, Page },
    storage,
    get book() {
      return book;
    },
    get checkpoint() {
      return checkpoint;
    },
    rows,
    hold: () => {
      held = true;
    },
    free: () => {
      held = false;
    },
    setBook: (x) => {
      book = x;
    },
  };
}
const inputs = {
  bookData: {
    title: "A family title",
    description: "Journey",
    language: "english",
    art_style: "watercolor",
    length: "short",
    print_size: "square-200",
  },
  characters: [{ id: "hero", name: "Maya", traits: "kind" }],
  scenes: [{ title: "Beginning", description: "Find the key" }],
  topic: "forest",
  pageCount: 2,
};
function makeRecipe() {
  return buildRecipe(structuredClone(inputs));
}
function makeAI({ failCover = false, failPage = false } = {}) {
  let calls = [];
  return {
    calls,
    InvokeLLM: vi.fn(async (req) => {
      calls.push(req.prompt);
      if (req.prompt.includes("copy editor"))
        return {
          pages: [0, 1].map((i) => ({
            page_number: i,
            text_content: `Edited ${i}`,
            image_prompt: `Scene ${i}`,
          })),
        };
      return {
        title: "Unapproved title",
        outline: [{ description: "Beginning" }, { description: "Ending" }],
        cast: [],
      };
    }),
    GenerateImage: vi.fn(async (req) => {
      calls.push(req);
      if (failCover && !req.referenceImageBase64)
        throw Error("cover unavailable");
      if (failPage && req.referenceImageBase64)
        throw Error("image unavailable");
      return { url: "https://example.test/image", base64: "COVER" };
    }),
  };
}
const run = (f, ai, extra = {}) =>
  generateDurableBook({
    storage: f.storage,
    entities: f.entities,
    ai,
    recipe: makeRecipe(),
    newBookId: id,
    lock: () => () => {},
    fetchReference: async () => "validated pixels",
    ...extra,
  });
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      headers: { get: () => "image/png" },
      arrayBuffer: async () => new Uint8Array([137, 80, 78, 71]).buffer,
    })),
  );
});
afterEach(() => vi.unstubAllGlobals());
describe("durable book generation", () => {
  it("uses permanent reserved id and checkpoints family plan and edited text", async () => {
    const f = fixture(),
      ai = makeAI();
    await run(f, ai);
    expect(f.book.id).toBe(id);
    expect(f.storage.acquire.mock.calls[0][0].newQuotaKey).toBe(id);
    expect(f.checkpoint.recipe.bookData.art_style).toBe("watercolor");
    expect(f.checkpoint.recipe.characters[0].name).toBe("Maya");
    expect(f.checkpoint.recipe.scenes[0].title).toBe("Beginning");
    expect(f.checkpoint.manuscriptSaved).toBe(true);
    expect(f.checkpoint.scenes[0].title).toBe("Beginning");
    expect(f.checkpoint.drawingPrompts[0]).toContain("Scene 0");
    expect(f.checkpoint.manuscript[0].text_content).toBe("Edited 0");
    expect(
      f.storage.savePlan.mock.calls[0][0].skeletons.map((p) => p.text_content),
    ).toEqual(["Edited 0", "Edited 1"]);
    expect([...f.rows.values()].map((p) => p.text_content)).toEqual([
      "Edited 0",
      "Edited 1",
    ]);
    expect(f.book.title).toBe("A family title");
  });
  it("does not start a second device while a lease is busy", async () => {
    const f = fixture();
    f.setBook({ id, status: "partial", total_pages: 2 });
    f.hold();
    await expect(run(f, makeAI(), { bookId: id })).rejects.toMatchObject({
      code: "busy",
    });
    expect(reserveBookSlot).not.toHaveBeenCalled();
  });
  it("publishes an outline's pointed title only when the family wording matches", async () => {
    const f = fixture();
    const ai = makeAI();
    const pointed = "הֶחָבֵר הַנִּסְתָּר";
    ai.InvokeLLM.mockResolvedValueOnce({
      title: pointed,
      outline: [{ description: "Beginning" }, { description: "Ending" }],
      cast: [],
    });
    const draft = structuredClone(inputs);
    draft.bookData.language = "hebrew";
    draft.bookData.title = "החבר הנסתר";
    await run(f, ai, { recipe: buildRecipe(draft) });
    expect(f.storage.acquire.mock.calls[0][0].createBook.title.normalize("NFC")).toBe(pointed.normalize("NFC"));
    expect(f.book.title.normalize("NFC")).toBe(pointed.normalize("NFC"));
  });
  it("fences an overlapping second device while first device is editing", async () => {
    const f = fixture(),
      ai = makeAI();
    let release;
    const pending = new Promise((resolve) => {
      release = resolve;
    });
    let started;
    const editing = new Promise((resolve) => {
      started = resolve;
    });
    const answer = ai.InvokeLLM;
    ai.InvokeLLM = vi.fn(async (req) => {
      if (req.prompt.includes("copy editor")) {
        started();
        await pending;
      }
      return answer(req);
    });
    const first = run(f, ai);
    await editing;
    await expect(run(f, makeAI(), { bookId: id })).rejects.toMatchObject({
      code: "busy",
    });
    expect(reserveBookSlot).not.toHaveBeenCalled();
    release();
    await first;
  });
  it("requires explicit consent before reserving for old books without provenance", async () => {
    const f = fixture();
    f.setBook({ id, status: "partial", total_pages: 2 });
    await expect(run(f, makeAI(), { bookId: id })).rejects.toMatchObject({
      code: "provenance_missing",
    });
    expect(reserveBookSlot).not.toHaveBeenCalled();
  });
  it("reopens a historical complete book before saving its plan, keeping the parent's words", async () => {
    const f = fixture();
    f.setBook({ id, title: "Old book", total_pages: 2, status: "complete", cover_image: "cover" });
    for (const i of [0, 1]) {
      f.rows.set("old-" + i, { id: "old-" + i, book_id: id, page_number: i,
        text_content: "Original page " + i, image_url: i ? "bad-art" : "old-art", image_prompt: "Original scene", layout_type: "standard" });
    }
    const publishPlan = f.storage.savePlan.getMockImplementation();
    f.storage.savePlan.mockImplementation(args => {
      if (f.book.status === "complete") throw Error("book_complete");
      return publishPlan(args);
    });
    const ai = makeAI();
    const result = await run(f, ai, { bookId: id, allowLegacyReservation: true, repairPages: [1] });
    expect(result.status).toBe("complete");
    expect(f.storage.bookWrite.mock.calls[0][0].patch).toEqual({status: "partial"});
    expect(ai.InvokeLLM).not.toHaveBeenCalled();
    expect(ai.GenerateImage).toHaveBeenCalledTimes(1);
    expect(f.rows.get("old-1").text_content).toBe("Original page 1");
    expect(reserveBookSlot).toHaveBeenCalledExactlyOnceWith(id);
  });

  it("recovers a completed manuscript's real length when a legacy editor omitted total_pages", async () => {
    const f = fixture();
    f.setBook({ id, title: "Three pages", total_pages: null, status: "complete", cover_image: "cover" });
    for (const i of [0, 1, 2]) {
      f.rows.set("old-" + i, { id: "old-" + i, book_id: id, page_number: i,
        text_content: "Original " + i, image_url: i === 1 ? "bad-art" : "old-art", image_prompt: "Scene " + i, layout_type: "standard" });
    }
    const ai = makeAI();
    const result = await run(f, ai, { bookId: id, allowLegacyReservation: true, repairPages: [1] });
    expect(result.status).toBe("complete");
    expect(f.book.total_pages).toBe(3);
    expect(f.checkpoint.plan).toHaveLength(3);
    expect(f.storage.bookWrite.mock.calls[1][0]).toMatchObject({
      expected: { status: "partial", total_pages: null }, patch: { total_pages: 3 },
    });
    expect([...f.rows.values()].map(p => p.text_content)).toEqual(["Original 0", "Original 1", "Original 2"]);
    expect(ai.GenerateImage).toHaveBeenCalledTimes(1);
    expect(ai.InvokeLLM).not.toHaveBeenCalled();
    expect(reserveBookSlot).toHaveBeenCalledExactlyOnceWith(id);
  });

  it("does not reserve for a finished legacy book whose original length cannot be inferred", async () => {
    const f = fixture();
    f.setBook({ id, total_pages: null, status: "complete", cover_image: "cover" });
    f.rows.set("gap", {id: "gap", page_number: 2, text_content: "Last surviving page"});
    await expect(run(f, makeAI(), { bookId: id, allowLegacyReservation: true })).rejects.toMatchObject({ code: "legacy_count_unknown" });
    expect(reserveBookSlot).not.toHaveBeenCalled();
  });

  it("requires a deliberate legacy reservation before accepting an unproven old book", async () => {
    const f = fixture();
    f.setBook({ id, status: "partial", total_pages: 2, title: "Old book" });
    await run(f, makeAI(), { bookId: id, allowLegacyReservation: true });
    expect(reserveBookSlot).toHaveBeenCalledTimes(1);
    expect(reserveBookSlot).toHaveBeenCalledWith(id);
  });
  it("retries a failed picture with its original scene prompt and cover reference", async () => {
    const f = fixture();
    await run(f, makeAI({ failPage: true }));
    const failed = [...f.rows.values()][0];
    const previous = failed.image_prompt.replace(
      /^\[Image generation failed\] /,
      "",
    );
    const ai = makeAI();
    await run(f, ai, { bookId: id });
    const retries = ai.GenerateImage.mock.calls
      .map(([args]) => args)
      .filter((x) => x.referenceImageBase64);
    expect(retries.length).toBeGreaterThan(0);
    expect(retries[0].prompt).toBe(previous);
    expect(retries[0].referenceImageBase64).toBeTruthy();
  });
  it("does not overwrite a parent edit made after a worker read the page", async () => {
    const f = fixture(),
      ai = makeAI(),
      events = [];
    const generate = ai.GenerateImage;
    ai.GenerateImage = vi.fn(async (args) => {
      if (args.referenceImageBase64) {
        const row = [...f.rows.values()].find((p) => p.page_number === 0);
        if (row) f.rows.set(row.id, { ...row, text_content: "Parent edit" });
      }
      return generate(args);
    });
    await run(f, ai, { onEvent: (e) => events.push(e) });
    expect(
      [...f.rows.values()].find((p) => p.page_number === 0).text_content,
    ).toBe("Parent edit");
    expect(
      events.some(
        (e) => e.type === "page-image-failed" && /conflict/.test(e.message),
      ),
    ).toBe(true);
  });
  it("returns partial if cover is missing, then allows repair", async () => {
    const f = fixture();
    const first = await run(f, makeAI({ failCover: true }));
    expect(first.status).toBe("partial");
    const second = await run(f, makeAI(), { bookId: id, repairCover: true });
    expect(second.status).toBe("complete");
  });
  it.each(["missing", "rejected"])("resumes a %s private character reference, then uses the cover for body art", async (failure) => {
    const f = fixture();
    const drawing = "/api/img?p=generated%2Fphoto-characters%2Fmaya.png";
    const cover = "/api/img?p=generated%2Fcover.png";
    const page = "/api/img?p=generated%2Fpage.png";
    const recipe = buildRecipe({
      ...inputs,
      characters: [{ ...inputs.characters[0], primary_image_url: drawing }],
    });
    const firstAI = makeAI();
    const firstFetch = vi.fn(async () => {
      if (failure === "rejected") throw Error("Image unavailable");
      return null;
    });
    const onEvent = vi.fn();
    const first = await run(f, firstAI, { recipe, fetchReference: firstFetch, onEvent });
    expect(first.status).toBe("partial");
    expect(firstFetch.mock.calls).toEqual([[drawing]]);
    expect(firstAI.GenerateImage).not.toHaveBeenCalled();
    expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({ type: "cover-failed" }));
    expect(f.checkpoint.recipe.coverCharacterReference.url).toBe(drawing);
    expect(f.book.cover_image).toBe("");
    const savedText = [...f.rows.values()].map((row) => row.text_content);

    const ai = makeAI();
    ai.GenerateImage.mockResolvedValue({ url: page });
    ai.GenerateImage.mockResolvedValueOnce({ url: cover });
    const fetchReference = vi.fn(async (url) => ({ [drawing]: "drawing", [cover]: "cover", [page]: "page" })[url]);
    const resumed = await run(f, ai, { bookId: id, fetchReference });
    expect(resumed.status).toBe("complete");
    expect(ai.InvokeLLM).not.toHaveBeenCalled();
    expect([...f.rows.values()].map((row) => row.text_content)).toEqual(savedText);
    expect(ai.GenerateImage).toHaveBeenNthCalledWith(1, expect.objectContaining({
      prompt: expect.stringContaining("watercolor style"), referenceImageBase64: "drawing",
    }));
    for (const [request] of ai.GenerateImage.mock.calls.slice(1)) {
      expect(request.referenceImageBase64).toBe("cover");
    }
    expect(ai.GenerateImage).toHaveBeenCalledTimes(3);

    f.rows.get("p2").image_url = null;
    fetchReference.mockClear();
    ai.GenerateImage.mockClear();
    await run(f, ai, { bookId: id, fetchReference });
    expect(fetchReference).toHaveBeenCalledWith(cover);
    expect(fetchReference).not.toHaveBeenCalledWith(drawing);
    expect(ai.GenerateImage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ referenceImageBase64: "cover" }));
  });
  it.each([undefined, "https://external.test/api/img?p=generated/photo-characters/maya.png"])("keeps ordinary cover generation for an ineligible or absent drawing (%s)", async (avatar) => {
    const f = fixture();
    const ai = makeAI();
    const recipe = buildRecipe({ ...inputs, characters: [{ ...inputs.characters[0], avatar }] });
    const fetchReference = vi.fn(async () => "cover");
    const result = await run(f, ai, { recipe, fetchReference });

    expect(result.status).toBe("complete");
    expect(f.checkpoint.recipe).not.toHaveProperty("coverCharacterReference");
    expect(ai.GenerateImage.mock.calls[0][0]).not.toHaveProperty("referenceImageBase64");
    expect(fetchReference.mock.calls.every(([url]) => url === "https://example.test/image")).toBe(true);
  });
  it("after interruption resumes the saved words using the same slot key", async () => {
    const f = fixture(),
      controller = new AbortController();
    await reserveBookSlot(id);
    await run(f, makeAI(), {
      signal: controller.signal,
      onEvent: (e) => {
        if (e.type === "plan-saved") controller.abort();
      },
    });
    const before = [...f.rows.values()].map((p) => p.text_content);
    expect(before).toEqual(["Edited 0", "Edited 1"]);
    const ai = makeAI();
    await run(f, ai, { bookId: id });
    expect([...f.rows.values()].map((p) => p.text_content)).toEqual(before);
    expect(ai.InvokeLLM).not.toHaveBeenCalled();
    expect(
      vi.mocked(reserveBookSlot).mock.calls.map((args) => args[0]),
    ).toEqual([id, id]);
  });
  it("resumes saved manuscript without another edit or outline and keeps the reservation key", async () => {
    const f = fixture();
    await run(f, makeAI({ failCover: true }));
    const before = [...f.rows.values()].map((p) => p.text_content);
    const ai = makeAI();
    await run(f, ai, { bookId: id, repairCover: true });
    expect([...f.rows.values()].map((p) => p.text_content)).toEqual(before);
    expect(ai.InvokeLLM).not.toHaveBeenCalled();
    expect(reserveBookSlot).toHaveBeenCalledWith(id);
  });
});

describe("automatic illustration recovery", () => {
  const owner = "owner-fixture";
  async function interrupted() {
    const f = fixture();
    await run(f, makeAI());
    f.setBook({ ...f.book, created_by: owner, cover_image: "https://example.test/saved-cover" });
    for (const row of f.rows.values()) {
      row.image_url = row.page_number === 0 ? "https://example.test/saved-art" : null;
    }
    vi.clearAllMocks();
    return f;
  }

  const recover = (f, ai, options = {}) =>
    run(f, ai, { bookId: id, automaticRecoveryOwnerId: owner, ...options });

  it("uses an existing fenced reservation to draw only missing illustrations", async () => {
    const f = await interrupted();
    const ai = makeAI();
    const fetchReference = vi.fn(async (url) => {
      // Existing art cannot be overwritten, even if a fetch would fail.
      if (url === "https://example.test/saved-art") return null;
      return "validated pixels";
    });
    const result = await recover(f, ai, { fetchReference, repairPages: [0], repairCover: true });
    expect(result.status).toBe("complete");
    expect(f.storage.acquire).toHaveBeenCalledWith({
      bookId: id,
      runId: expect.any(String),
    });
    expect(f.storage.listRows).toHaveBeenCalledOnce();
    expect(f.storage.renew).toHaveBeenCalledWith({
      bookId: id, runId: expect.any(String), fence: expect.any(Number),
    });
    expect(f.storage.renew.mock.invocationCallOrder[0]).toBeLessThan(ai.GenerateImage.mock.invocationCallOrder[0]);
    expect(ai.GenerateImage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      bookKey: id, modelId: "gemini-2-5-flash-image", referenceImageBase64: "validated pixels",
    }));
    expect(fetchReference).not.toHaveBeenCalledWith("https://example.test/saved-art");
    expect(f.rows.get("p1").image_url).toBe("https://example.test/saved-art");
    expect(f.rows.get("p2").image_url).toBe("https://example.test/image");
    expect(f.storage.release).toHaveBeenCalledOnce();
    expect(f.storage.savePlan).not.toHaveBeenCalled();
    expect(ai.InvokeLLM).not.toHaveBeenCalled();
    expect(reserveBookSlot).not.toHaveBeenCalled();
  });

  it("fails closed with no durable generation store", async () => {
    const f = fixture();
    const ai = makeAI();
    await expect(generateBookIncremental({
      entities: f.entities,
      ai,
      recipe: makeRecipe(),
      bookId: id,
      automaticRecoveryOwnerId: owner,
    })).rejects.toMatchObject({ code: "automatic_recovery_unavailable" });
    expect(f.entities.Book.get).not.toHaveBeenCalled();
    expect(reserveBookSlot).not.toHaveBeenCalled();
    expect(ai.InvokeLLM).not.toHaveBeenCalled();
    expect(ai.GenerateImage).not.toHaveBeenCalled();
  });

  it.each([
    ["another owner", (f) => f.setBook({ ...f.book, created_by: "other" }), "automatic_recovery_unavailable"],
    ["public book", (f) => f.setBook({ ...f.book, is_public: true }), "automatic_recovery_unavailable"],
    ["missing provenance", (f) => f.storage.acquire.mockRejectedValueOnce(Object.assign(Error(), { code: "provenance_missing" })), "provenance_missing"],
    ["another live lease", (f) => f.storage.acquire.mockRejectedValueOnce(Object.assign(Error(), { code: "lease_busy" })), "lease_busy"],
    ["lease lost before drawing", (f) => f.storage.renew.mockRejectedValueOnce(Object.assign(Error(), { code: "lease_lost" })), "lease_lost"],
    ["page failed to persist", (f) => f.rows.delete("p2"), "automatic_recovery_unavailable"],
    ["page missing its words", (f) => { f.rows.get("p2").text_content = ""; }, "automatic_recovery_unavailable"],
    ["page already recovered", (f) => { f.rows.get("p2").image_url = "https://example.test/complete"; }, "automatic_recovery_unavailable"],
    ["legacy opt-in", () => {}, "automatic_recovery_unavailable"],
  ])("skips %s with zero provider calls or new reservation", async (label, prepare, code) => {
    const f = await interrupted();
    const ai = makeAI();
    prepare(f);
    await expect(recover(f, ai, { allowLegacyReservation: label === "legacy opt-in" })).rejects.toMatchObject({ code });
    expect(reserveBookSlot).not.toHaveBeenCalled();
    expect(ai.InvokeLLM).not.toHaveBeenCalled();
    expect(ai.GenerateImage).not.toHaveBeenCalled();
    expect(f.storage.savePlan).not.toHaveBeenCalled();
  });
});
