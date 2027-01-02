import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  filter: vi.fn(),
}));
vi.mock('@/entities/Book', () => ({ Book: { filter: mocks.filter } }));
vi.mock('@/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user: { id: 'parent-1' } }) }));
vi.mock('@/components/i18n/i18nProvider', () => ({
  useI18n: () => ({ t: (k) => k, isRTL: true, language: 'hebrew' }),
}));
vi.mock('@/hooks/useDeferredBookDelete', () => ({
  useDeferredBookDelete: () => ({ scheduleDelete: vi.fn(), isHidden: () => false }),
}));

import Library from './Library';

describe('Library ordering when returning after a week', () => {
  it('shows newest books first even when backend returns unsorted rows', async () => {
    mocks.filter.mockResolvedValue([
      { id: 'old-1', title: 'Old Story', created_by: 'parent-1', status: 'complete', created_date: '2026-10-01T10:00:00Z' },
      { id: 'new-1', title: 'Recent Story', created_by: 'parent-1', status: 'complete', created_date: '2026-10-20T10:00:00Z' },
    ]);

    render(
      <MemoryRouter>
        <Library />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getAllByText('Recent Story').length).toBeGreaterThan(0));
    const recentEl = screen.getAllByText('Recent Story')[0];
    const oldEl = screen.getAllByText('Old Story')[0];
    expect(recentEl.compareDocumentPosition(oldEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(mocks.filter).toHaveBeenCalledWith({ created_by: 'parent-1' }, '-created_date');
  });
});
