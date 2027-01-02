import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  setIndex: vi.fn(),
  book: { id: '1', title: 'English Story', language: 'english' },
  pages: [
    { id: 'p0', page_number: 0, text_content: 'Hello world!' },
    { id: 'p1', page_number: 1, text_content: 'Second page.' },
  ],
}));

vi.mock('../useNightReader', () => ({
  useNightReader: () => ({
    state: 'complete',
    book: mocks.book,
    pages: mocks.pages,
    index: 0,
    setIndex: mocks.setIndex,
  }),
}));
vi.mock('@/components/i18n/i18nProvider', () => ({
  useI18n: () => ({ t: (k) => k, language: 'hebrew', isRTL: true }),
}));

import NightReader from '../NightReader';

describe('NightReader phone swipe and book text direction', () => {
  it('does not turn the page during a mostly-vertical scroll gesture', () => {
    mocks.setIndex.mockReset();
    const { container } = render(
      <MemoryRouter initialEntries={['/book/1/read']}>
        <Routes>
          <Route path="/book/:id/read" element={<NightReader />} />
        </Routes>
      </MemoryRouter>
    );
    const main = container.querySelector('.night-reader');
    fireEvent.touchStart(main, { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchEnd(main, { touches: [], changedTouches: [{ clientX: 170, clientY: 360 }] });
    expect(mocks.setIndex).not.toHaveBeenCalled();
  });

  it('sets dir=ltr on English book text even when the parent UI is Hebrew RTL', () => {
    render(
      <MemoryRouter initialEntries={['/book/1/read']}>
        <Routes>
          <Route path="/book/:id/read" element={<NightReader />} />
        </Routes>
      </MemoryRouter>
    );
    const textEl = screen.getByText('Hello world!');
    expect(textEl.getAttribute('dir')).toBe('ltr');
    expect(textEl.getAttribute('lang')).toBe('en');
  });
  it("sets dir=ltr on an English book title with punctuation inside a Hebrew RTL interface", () => {
    mocks.book.title = "Max's Adventure!";
    mocks.book.language = "english";
    render(
      <MemoryRouter initialEntries={["/book/1/read"]}>
        <Routes>
          <Route path="/book/:id/read" element={<NightReader />} />
        </Routes>
      </MemoryRouter>
    );
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.getAttribute("dir")).toBe("ltr");
    expect(heading.getAttribute("lang")).toBe("en");
  });
});
