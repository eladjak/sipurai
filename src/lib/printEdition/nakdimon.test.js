// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { addNikud } from './nakdimon';
import * as client from './localNikudClient';
import * as pointing from './pointing';

beforeAll(() => {
  vi.stubGlobal('fetch', async url => {
    const path = String(url);
    if (!path.startsWith('/models/nakdimon/')) throw new Error(`Unexpected fetch: ${path}`);
    return new Response(await readFile(new URL(`../../../public${path}`, import.meta.url)));
  });
});
afterAll(() => vi.unstubAllGlobals());

test('points a changed dedication name and preserves existing vowels, spelling and punctuation', async () => {
  const remainder = '  עִם חִבּוּק לִפְנֵי כָּל לַיְלָה טוֹב!\r\n🦉';
  const input = `לירדן,${remainder}`;
  expect(await addNikud(input)).toBe(`לְיַרְדֵּן,${remainder}`);
});

test('keeps unusual but intentional vowels in the original spelling', async () => {
  const result = await addNikud('  דָנַה הלכה… ״הַבַּיְתָה״  ');
  expect(result).toContain('דָנַה');
  expect(result).toContain('״הַבַּיְתָה״');
  expect(result.replace(/[\u05B0-\u05BD\u05C1\u05C2\u05C7]/g, '')).toBe('  דנה הלכה… ״הביתה״  ');
  expect(result).toMatch(/ה[\u05B0-\u05BB]+ל/);
});

test('detects Hebrew words without vowels even if neighboring words are already pointed', () => {
  expect(client.needsNikud('לירדן, עִם חִבּוּק')).toBe(true);
  expect(client.needsNikud('לְיַרְדֵּן, עִם חִבּוּק')).toBe(false);
  expect(client.needsNikud('Hello 12')).toBe(false);
});

test('fills an edited name when the already-pointed prefix was left in place', async () => {
  const input = 'לְירדן, עִם חִבּוּק לִפְנֵי כָּל לַיְלָה טוֹב';
  expect(client.needsNikud(input)).toBe(true);
  expect(await addNikud(input)).toBe('לְיַרְדֵּן, עִם חִבּוּק לִפְנֵי כָּל לַיְלָה טוֹב');
});

test('corrects retained non-sheva marks after a dedication name edit', async () => {
  const sentence = ', עִם חִבּוּק לִפְנֵי כָּל לַיְלָה טוֹב';
  const previous = `נֹעַם${sentence}`;
  const edited = `יָרדן${sentence}`;
  expect(client.needsNikud(edited)).toBe(false);
  const input = pointing.prepareDedicationNikud(edited, previous);
  expect(input).toBe(`ירדן${sentence}`);
  const suggestion = await addNikud(input);
  expect(pointing.reconcileDedicationNikud(edited, input, suggestion)).toBe(`יַרְדֵּן${sentence}`);
});

test('preserves the parent’s fully pointed pronunciation of a newly entered name', async () => {
  const edited = 'יָרְדָּן, עִם חִבּוּק';
  const input = pointing.prepareDedicationNikud(edited, 'נֹעַם, עִם חִבּוּק');
  expect(pointing.reconcileDedicationNikud(edited, input, await addNikud(input))).toBe(edited);
});
