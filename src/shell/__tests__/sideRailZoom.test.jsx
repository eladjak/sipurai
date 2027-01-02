import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

vi.mock('@/components/i18n/i18nProvider', () => ({
  useI18n: () => ({ t: (k) => k, language: 'hebrew', isRTL: true }),
}));

import SideRail from '../SideRail';

describe('SideRail at 200% text enlargement', () => {
  it('allows vertical scrolling inside the fixed-height sidebar so bottom links are not clipped', () => {
    const { container } = render(
      <MemoryRouter>
        <SideRail />
      </MemoryRouter>
    );
    const aside = container.querySelector('aside');
    expect(aside.className).toContain('overflow-y-auto');
  });
});
