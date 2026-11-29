import {
  STORY_TEXT_LIMIT, TEXT_LIMITS, canApproveNikud, editPageText, hasHebrew, isSafeStoryText, isReviewCurrent,
  matterReview, needsPageReview, pageDraft, stripNikud,
} from './model.js';

const reviewedBookId = '201398c5-7ce0-4e16-98eb-b2be6ba09daf';
const corrections = [
  { pageNumber: 3, before: 'בְּעֵינַיִים', after: 'בְּעֵינַיִם' },
  { pageNumber: 12, before: 'אוֹזְנַיִים', after: 'אָזְנַיִם' },
  { pageNumber: 18, before: 'הִתְיַישֵּׁב', after: 'הִתְיַשֵּׁב' },
];

function correctReviewedWords(text, bookId, pageNumber) {
  if (bookId !== reviewedBookId) return text;
  const candidates = corrections.filter(note => pageNumber === note.pageNumber || pageNumber === note.pageNumber - 1);
  if (!candidates.length) return text;
  return text.replace(/[א-ת\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]+/gu, word =>
    candidates.find(note => stripNikud(word) === stripNikud(note.before))?.after ?? word);
}

/** Text inputs only, so changing art, crop or page navigation leaves a running check alone. */
export function reviewPlan(edition, book, pages) {
  const words = pages.flatMap((page, index) => {
    const draft = pageDraft(edition, page, index);
    if (!needsPageReview(draft, book.language) || !isSafeStoryText(draft.text)) return [];
    const text = correctReviewedWords(draft.text, book.id, page.page_number);
    return text === draft.text && isReviewCurrent(draft) ? [] : [{ id: page.id, text }];
  });
  const matter = matterReview(edition, book);
  const fields = !matter.approved
    ? Object.entries(TEXT_LIMITS).flatMap(([field, limit]) => {
      const text = edition[field] || (field === 'printTitle' ? book.title : '');
      return text && hasHebrew(text) && isSafeStoryText(text) ? [{ field, text, limit }] : [];
    }) : [];
  return { words, fields };
}

const standardCredits = new Map([
  ['נוצר בסיפוראי', 'נוֹצַר בְּסִיפּוּרַאי'],
  ['נוצר בסיוע בינה מלאכותית', 'נוֹצַר בְּסִיּוּעַ בִּינָה מְלָאכוּתִית'],
  ['עיצוב והפקת המהדורה © 2026 סיפוראי\nנוצר בסיוע בינה מלאכותית',
    'עִיצּוּב וַהֲפָקַת הַמַּהֲדוּרָה © 2026 סִיפּוּרַאי\nנוֹצַר בְּסִיּוּעַ בִּינָה מְלָאכוּתִית'],
]);

export async function runReview(plan, suggest, needsNikud, cancelled, onProgress) {
  const words = [];
  const fields = [];
  const issues = [];
  for (const item of [...plan.words, ...plan.fields]) {
    if (cancelled()) return null;
    const needsMarks = needsNikud(item.text);
    const credit = ['creator', 'copyright'].includes(item.field) && standardCredits.get(item.text);
    const text = credit || (needsMarks ? await suggest(item.text) : item.text);
    if (cancelled()) return null;
    if (typeof text !== 'string' || stripNikud(text) !== stripNikud(item.text) || (needsMarks && needsNikud(text))) {
      throw new Error(`Invalid vowel check response for ${item.field || words.length + 1}`);
    }
    if (text.length > (item.limit ?? STORY_TEXT_LIMIT)) {
      issues.push(item.field ? { field: item.field } : { id: item.id });
    } else {
      if (!isSafeStoryText(text)) throw new Error('Invalid print text');
      (item.field ? fields : words).push({ ...item, text });
    }
    onProgress?.(words.length + fields.length + issues.length);
  }
  return { words, fields, issues };
}

export function applyReview(edition, book, pages, result) {
  if (!result.words.length && !result.fields.length) return edition;
  const next = { ...edition, pages: { ...edition.pages } };
  for (const { id, text } of result.words) {
    const index = pages.findIndex(page => page.id === id);
    const draft = pageDraft(edition, pages[index], index);
    const checked = { ...draft, ...editPageText(draft, text) };
    if (!canApproveNikud(checked)) throw new Error('A story page was not pointed');
    next.pages[id] = { ...checked, approval: { mode: 'approved', text } };
  }
  for (const { field, text } of result.fields) {
    if (field !== 'printTitle' || next.printTitle || text !== book.title) next[field] = text;
  }
  if (result.fields.length && !result.issues.some(item => item.field)) next.matterApproval = matterReview(next, book).snapshot;
  return next;
}
