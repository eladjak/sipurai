import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('BookCreation quota key cleanup', () => {
  it('imports clearActiveBookKey and calls it in generateBook finally block', () => {
    const src = fs.readFileSync(path.resolve(__dirname, 'BookCreation.jsx'), 'utf8');
    expect(src).toMatch(/import\s*\{[^}]*clearActiveBookKey[^}]*\}\s*from\s*["']@\/lib\/bookQuota["']/);
    const genStart = src.indexOf('const generateBook = async');
    const finallyIdx = src.indexOf('finally {', genStart);
    const finallyBlock = src.slice(finallyIdx, finallyIdx + 200);
    expect(finallyBlock).toContain('clearActiveBookKey(bookId)');
    expect(src.slice(genStart, finallyIdx)).toContain('bookKey: bookId');
  });
});
