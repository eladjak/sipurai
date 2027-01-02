import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PrintCheckoutView } from './PrintCheckout';

vi.mock('@/components/i18n/i18nProvider', () => ({
  useI18n: () => ({ t: (k) => k, isRTL: true, language: 'hebrew' }),
}));

const makeApi = () => ({
  getConfig: vi.fn().mockResolvedValue({ enabled: true, maxQty: 10, pickup: { enabled: false } }),
  getQuote: vi.fn().mockResolvedValue({ verified: false }),
  createOrder: vi.fn(),
  getMyOrders: vi.fn(),
  getOrder: vi.fn(),
  adminList: vi.fn(),
  adminAction: vi.fn(),
});

const readTextboxValues = (inputs) =>
  inputs
    .map((el) => (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : ''))
    .join(' ');

describe('PrintCheckout draft isolation across accounts', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('does not leak parent A shipping address to parent B on the same browser', async () => {
    const api = makeApi();

    const first = render(
      <MemoryRouter>
        <PrintCheckoutView
          bookId="book-1"
          ownerId="user-a"
          api={api}
          initialStep={2}
          initialAddress={{ fullName: 'Dana Levi', phone: '0501234567', street: 'Herzl', city: 'Tel Aviv' }}
        />
      </MemoryRouter>
    );
    await screen.findAllByRole('textbox');
    first.unmount();

    render(
      <MemoryRouter>
        <PrintCheckoutView
          bookId="book-1"
          ownerId="user-b"
          api={api}
          initialStep={2}
        />
      </MemoryRouter>
    );

    const inputs = await screen.findAllByRole('textbox');
    const values = readTextboxValues(inputs);
    expect(values).not.toContain('Dana Levi');
    expect(values).not.toContain('Herzl');
  });
  it("deletes legacy sipurai.printDraft.<bookId> entries on first open and never shows them", async () => {
    localStorage.setItem(
      "sipurai.printDraft.book-legacy",
      JSON.stringify({ address: { fullName: "Noa Tal", phone: "050-000-0000", street: "HaGalil 5", city: "Haifa" } })
    );
    localStorage.setItem(
      "sipurai.printDraft.v2.user-other.book-legacy",
      JSON.stringify({ address: { fullName: "Other Family" } })
    );
    const api = makeApi();

    render(
      <MemoryRouter>
        <PrintCheckoutView bookId="book-legacy" ownerId="user-a" api={api} initialStep={2} />
      </MemoryRouter>
    );

    const inputs = await screen.findAllByRole("textbox");
    const values = readTextboxValues(inputs);
    expect(values).not.toContain("Noa Tal");
    expect(values).not.toContain("HaGalil 5");
    expect(localStorage.getItem("sipurai.printDraft.book-legacy")).toBeNull();
    expect(localStorage.getItem("sipurai.printDraft.v2.user-other.book-legacy")).not.toBeNull();
  });

  it("resets address state and does not autosave previous owner address when owner or book changes without remount", async () => {
    const api = makeApi();

    const view = render(
      <MemoryRouter>
        <PrintCheckoutView
          bookId="book-1"
          ownerId="user-a"
          api={api}
          initialStep={2}
          initialAddress={{ fullName: "Noa Tal", phone: "050-000-0000", street: "HaGalil 5", city: "Haifa" }}
        />
      </MemoryRouter>
    );
    await screen.findAllByRole("textbox");

    view.rerender(
      <MemoryRouter>
        <PrintCheckoutView bookId="book-1" ownerId="user-b" api={api} initialStep={2} />
      </MemoryRouter>
    );

    const inputs = await screen.findAllByRole("textbox");
    const values = readTextboxValues(inputs);
    expect(values).not.toContain("Noa Tal");
    expect(values).not.toContain("HaGalil 5");
    const savedB = localStorage.getItem("sipurai.printDraft.v2.user-b.book-1") || "";
    expect(savedB).not.toContain("Noa Tal");
    expect(savedB).not.toContain("HaGalil 5");
  });
});
