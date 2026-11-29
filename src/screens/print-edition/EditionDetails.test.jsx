import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import { EditionDetails } from './EditionDetails';
import { editionLabels } from './labels';

const fixture = vi.hoisted(() => ({ suggest: vi.fn(), close: vi.fn(), rewrite: vi.fn() }));
vi.mock('@/lib/printEdition/localNikudClient', async importOriginal => ({
  ...await importOriginal(),
  createNikudClient: () => fixture,
}));
vi.mock('./EditionArtField', () => ({ EditionArtField: () => null }));
vi.mock('@/integrations/Core', () => ({ InvokeLLM: fixture.rewrite }));

const labels = editionLabels(true);
const pointed = 'לְיַרְדֵּן, עִם חִבּוּק לִפְנֵי כָּל לַיְלָה טוֹב';
const partiallyPointed = 'לירדן, עִם חִבּוּק לִפְנֵי כָּל לַיְלָה טוֹב';

function Details({ suggestEnabled = false }) {
  const [dedication, setDedication] = useState(partiallyPointed.replace('ירדן', 'נועם'));
  const [busy, setBusy] = useState(false);
  const edition = { creator: 'עדן כהן', artwork: {}, printTitle: '', blurb: '', aboutAuthor: '', copyright: '', dedication };
  return <EditionDetails book={{ title: 'סיפור', description: 'סיפור על ינשוף', language: 'hebrew' }} edition={edition}
    labels={labels} busy={busy} suggestEnabled={suggestEnabled}
    change={(field, value) => { if (field === 'dedication') setDedication(value); }}
    onBusy={direction => { setBusy(direction > 0); return true; }} />;
}

beforeEach(() => vi.clearAllMocks());

test('adds local vowels to the edited dedication even with AI suggestions turned off', async () => {
  fixture.suggest.mockResolvedValueOnce(pointed);
  render(<Details />);
  const field = screen.getByLabelText(labels.dedication);
  fireEvent.change(field, { target: { value: partiallyPointed } });
  fireEvent.click(screen.getByRole('button', { name: labels.dedicationImprove }));
  expect(await screen.findByText(labels.dedicationImproved)).toBeVisible();
  expect(fixture.suggest).toHaveBeenCalledWith(partiallyPointed);
  expect(field).toHaveValue(pointed);
});

test('a model failure leaves the dedication available for editing and retry', async () => {
  fixture.suggest.mockRejectedValueOnce(new Error('unavailable'));
  render(<Details />);
  const field = screen.getByLabelText(labels.dedication);
  fireEvent.change(field, { target: { value: partiallyPointed } });
  fireEvent.click(screen.getByRole('button', { name: labels.dedicationImprove }));
  expect(await screen.findByText(labels.nikudFailed)).toHaveAttribute('role', 'status');
  expect(field).toHaveValue(partiallyPointed);
  expect(screen.getByRole('button', { name: labels.dedicationImprove })).toBeEnabled();
});

test('the dedication action completes an edited name that still contains a vowel from the previous word', async () => {
  fixture.suggest.mockResolvedValueOnce(pointed);
  render(<Details />);
  const field = screen.getByLabelText(labels.dedication);
  fireEvent.change(field, { target: { value: partiallyPointed.replace('לירדן', 'לָירדן') } });
  fireEvent.click(screen.getByRole('button', { name: labels.dedicationImprove }));
  expect(await screen.findByText(labels.dedicationImproved)).toBeVisible();
  expect(fixture.suggest).toHaveBeenCalledWith(partiallyPointed);
  expect(field).toHaveValue(pointed);
});

test('focusing the creator suggestion keeps the completed blurb until the next request starts', async () => {
  fixture.rewrite.mockResolvedValueOnce({ text: 'לינשוף יש סוד.' }).mockResolvedValueOnce({ text: 'את הספר יצר עדן כהן.' });
  render(<Details suggestEnabled />);
  fireEvent.click(screen.getByRole('button', { name: labels.suggestMatter(labels.blurb) }));
  expect(await screen.findByText('לינשוף יש סוד.')).toBeVisible();

  const proposeCreator = screen.getByRole('button', { name: labels.suggestMatter(labels.about) });
  fireEvent.focusIn(proposeCreator);
  expect(screen.getByText('לינשוף יש סוד.')).toBeVisible();
  fireEvent.click(proposeCreator);
  expect(await screen.findByText('את הספר יצר עדן כהן.')).toBeVisible();
  expect(screen.queryByText('לינשוף יש סוד.')).not.toBeInTheDocument();
});
