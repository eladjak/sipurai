import { describe, expect, it } from "vitest";
import { textDirection } from "./textDirection";

describe("textDirection", () => {
  it("reads Hebrew right to left, also after a Latin word", () => {
    expect(textDirection("איך AI משנה את הקריאה")).toBe("rtl");
    expect(textDirection("AI בגן הילדים")).toBe("rtl");
  });
  it("keeps English and empty text left to right", () => {
    expect(textDirection("How AI helps")).toBe("ltr");
    expect(textDirection(undefined)).toBe("ltr");
  });
});
