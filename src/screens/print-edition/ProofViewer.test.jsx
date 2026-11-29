import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ProofViewer from './ProofViewer';

afterEach(cleanup);

const proof = {
  coverUrl: '/raster/wrap.png',
  trimWidthMm: 220,
  trimHeightMm: 220,
  bleedMm: 3,
  spineMm: 2,
  pages: [
    { kind: 'title', url: '/raster/title.png' },
    { kind: 'story', storyIndex: 0, text: 'שָׁלוֹם', url: '/raster/first.png' },
    { kind: 'story', storyIndex: 1, text: 'לַיְלָה טוֹב', url: '/raster/second.png' },
    { kind: 'closing', url: '/raster/closing.png' },
  ],
  pdfs: { interior: '/proof/interior.pdf', cover: '/proof/cover.pdf' },
};

it('opens one proof leaf in a labelled modal, changes the selected leaf, and returns focus on close', () => {
  const { container } = render(<ProofViewer proof={proof} status="ready" isRTL />);
  fireEvent.change(screen.getByRole('combobox', { name: 'מעבר לכפולה' }), { target: { value: '2' } });
  const trigger = screen.getByRole('button', { name: 'הגדלה' });
  const dialog = container.querySelector('dialog');
  dialog.showModal = () => { dialog.open = true; };
  dialog.close = () => {
    dialog.open = false;
    fireEvent(dialog, new Event('close'));
  };
  fireEvent.click(trigger);
  const zoom = screen.getByRole('dialog', { name: 'הגדלת עמוד' });
  expect(within(zoom).getAllByRole('img')).toHaveLength(1);
  expect(within(zoom).getByRole('img')).toHaveAttribute('src', '/raster/first.png');
  fireEvent.change(within(zoom).getByRole('combobox', { name: 'בחירת עמוד להגדלה' }), { target: { value: '1' } });
  expect(within(zoom).getByRole('img')).toHaveAttribute('src', '/raster/second.png');
  fireEvent.click(within(zoom).getByRole('button', { name: 'סגירה' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
});

it('separates view options from downloads and associates help with each file', () => {
  const onDownload = vi.fn();
  render(<ProofViewer proof={proof} status="ready" isRTL onDownload={onDownload} />);
  const view = within(screen.getByRole('region', { name: 'אפשרויות תצוגה' }));
  const downloads = within(screen.getByRole('region', { name: 'הורדת קובצי הדפסה' }));
  const bleed = view.getByRole('button', { name: 'גלישה לחיתוך' });
  const paper = view.getByRole('button', { name: 'הדמיית גוון נייר' });
  expect(bleed).toHaveAttribute('aria-pressed', 'false');
  expect(paper).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(bleed);
  fireEvent.click(paper);
  expect(bleed).toHaveAttribute('aria-pressed', 'true');
  expect(paper).toHaveAttribute('aria-pressed', 'true');
  expect(bleed).toHaveAccessibleDescription(/גבול החיתוך/);
  expect(downloads.getByRole('button', { name: 'הסבר על קובץ תוכן' })).toBeVisible();
  expect(downloads.getByRole('button', { name: 'הסבר על קובץ כריכה' })).toBeVisible();
  const interior = downloads.getByRole('button', { name: 'קובץ תוכן' });
  expect(interior).toHaveAccessibleDescription(/הדפים שבפנים/);
  fireEvent.click(interior);
  expect(onDownload).toHaveBeenCalledWith('interior');
});
