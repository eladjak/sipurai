/** A title with any Hebrew letter reads right to left, also when it opens with a Latin word. */
export const textDirection = (text) => (/[\u0590-\u05FF]/.test(String(text || "")) ? "rtl" : "ltr");
