import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  owner: 'user-a',
  filter: vi.fn(),
  reserve: vi.fn(),
  generate: vi.fn(),
  key: vi.fn(),
}));
vi.mock('@/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user: { id: mocks.owner } }) }));
vi.mock('@/entities/Book', () => ({ Book: { generationStore: {}, filter: mocks.filter } }));
vi.mock('@/entities/Page', () => ({ Page: {} }));
vi.mock('@/integrations/Core', () => ({ InvokeLLM: vi.fn(), GenerateImage: vi.fn() }));
vi.mock('@/lib/bookQuota', () => ({
  newBookKey: mocks.key,
  reserveBookSlot: mocks.reserve,
  clearActiveBookKey: vi.fn(),
  QuotaError: class extends Error {},
}));
vi.mock('@/lib/bookGeneration', () => ({ generateBookIncremental: mocks.generate }));

import { useNewStory } from '../useNewStory';

const id = '33333333-3333-4333-8333-333333333333';

describe('useNewStory language and hero personality preservation', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.key.mockReset().mockReturnValue(id);
    mocks.filter.mockReset().mockResolvedValue([]);
    mocks.reserve.mockReset().mockResolvedValue({ ok: true });
    mocks.generate.mockReset().mockResolvedValue({ bookId: id, status: 'complete' });
  });

  it('preserves yiddish language instead of overwriting it with english', async () => {
    const { result } = renderHook(() => useNewStory('yiddish', 'leave'));
    act(() => {
      result.current.setHero({ id: 'h1', name: 'Moishi', appearance: 'curly hair', personality: 'curious and kind' });
      result.current.setTopic('A forest adventure');
      result.current.setStep(2);
    });
    await act(async () => {
      await result.current.start();
    });
    const recipe = mocks.generate.mock.calls[0][0].recipe;
    expect(recipe.bookFields.language).toBe('yiddish');
    expect(recipe.outlinePrompt).toContain('יידיש');
  });

  it('carries hero personality from HeroEditor into persisted characters and outline prompt alongside appearance', async () => {
    const { result } = renderHook(() => useNewStory('english', 'leave'));
    act(() => {
      result.current.setHero({ id: 'h1', name: 'Noa', appearance: 'red boots', personality: 'brave and curious' });
      result.current.setTopic('Space trip');
      result.current.setStep(2);
    });
    await act(async () => {
      await result.current.start();
    });
    const recipe = mocks.generate.mock.calls[0][0].recipe;
    expect(recipe.bookFields.selectedCharacters[0].traits).toBe('brave and curious');
    expect(recipe.outlinePrompt).toContain('red boots');
    expect(recipe.outlinePrompt).toContain('brave and curious');
  });
});
