import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PrintCheckoutView } from './PrintCheckout';

vi.mock('@/components/i18n/i18nProvider', () => ({
  useI18n: () => ({ t: (k) => k, isRTL: true, language: 'hebrew' }),
}));

describe('PrintCheckout draft isolation across accounts', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('does not leak parent A shipping address to parent B on the same browser', async () => {
    const api = {
      getConfig: vi.fn().mockResolvedValue({ enabled: true, maxQty: 10, pickup: { enabled: false } }),
      getQuote: vi.fn().mockResolvedValue({ verified: false }),
    };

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
    const values = inputs.map((el) => el.value).join(' ');
    expect(values).not.toContain('Dana Levi');
    expect(values).not.toContain('Herzl');
  });
});
