const marks = '\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7';
const letter = `[א-ת][${marks}]*`;
const hebrewWord = new RegExp(`(?:${letter})+`, 'gu');
const chunks = new RegExp(`(?:${letter})+|[^]`, 'gu');
const letters = new RegExp(letter, 'gu');
const anyMark = new RegExp(`[${marks}]`, 'gu');
const vowelMark = /[\u05B0-\u05BB\u05C7]/u;
// Sheva alone can be left on the prefix when a user replaces the Hebrew name.
const fullVowel = /[\u05B1-\u05BB\u05C7]|ו[\u0591-\u05BB]*ּ/u;

export const withoutNikud = text => text.replace(anyMark, '');
const needsPointing = word => !fullVowel.test(word);

export function needsNikud(text) {
  return (text.match(hebrewWord) || []).some(needsPointing);
}

export function prepareDedicationNikud(text, previous) {
  if (previous === null) return text;
  const oldSpellings = new Set((previous.match(hebrewWord) || []).map(withoutNikud));
  return text.replace(hebrewWord, word => {
    const spelling = withoutNikud(word);
    return fullVowel.test(word) && !oldSpellings.has(spelling) ? spelling : word;
  });
}

export function reconcileDedicationNikud(original, input, suggestion) {
  const inputWords = input.match(hebrewWord) || [];
  const suggestedWords = suggestion.match(hebrewWord) || [];
  let index = 0;
  return original.replace(hebrewWord, word => {
    const before = inputWords[index];
    const after = suggestedWords[index++];
    if (word === before) return after;

    // A changed word may already carry a complete, intentional pronunciation.
    const existing = word.match(letters);
    const missingVowel = after.match(letters).some((letter, i) => fullVowel.test(letter) && !fullVowel.test(existing[i]));
    return missingVowel ? after : word;
  });
}

export function mergeNikud(source, predictions) {
  let offset = 0;
  return source.replace(chunks, chunk => {
    // A word with vowels may carry the author's intended pronunciation.
    if (!/^[א-ת]/u.test(chunk) || !needsPointing(chunk)) {
      offset += [...withoutNikud(chunk)].length;
      return chunk;
    }
    return chunk.replace(letters, grapheme => {
      let extra = predictions[offset++];
      if (vowelMark.test(grapheme)) extra = extra.replace(vowelMark, '');
      if (grapheme.includes('ּ')) extra = extra.replace('ּ', '');
      if (/[ׁׂ]/u.test(grapheme)) extra = extra.replace(/[ׁׂ]/u, '');
      return extra ? (grapheme + extra).normalize('NFC') : grapheme;
    });
  });
}
