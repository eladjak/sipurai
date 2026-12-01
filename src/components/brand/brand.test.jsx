import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { LogoMark } from './LogoMark';
import { Wordmark } from './Wordmark';

const readPublic = (url) => readFileSync(`public${url}`);

describe('illustrated Sipurai identity', () => {
  it('uses the storybook emblem as decorative art', () => {
    const { container } = render(<LogoMark />);
    const art = container.querySelector('img');
    expect(art.getAttribute('alt')).toBe('');
    expect(art.getAttribute('aria-hidden')).toBe('true');
    const image = readPublic(art.getAttribute('src'));
    expect(image.subarray(8, 12).toString()).toBe('WEBP');
  });

  it.each([
    ['he', 'סיפוראי', 'rtl', 'compact', 'light'],
    ['en', 'Sipurai', 'ltr', 'stacked', 'dark'],
  ])('pairs the emblem and the original painterly lettering with one accessible name (%s)', (language, name, dir, layout, tone) => {
    render(<Wordmark language={language} layout={layout} tone={tone} />);
    const lockup = screen.getByRole('img', { name });
    expect(screen.getAllByRole('img')).toHaveLength(1);
    expect(lockup).toHaveAttribute('dir', dir);
    expect(lockup).toHaveAttribute('data-tone', tone);
    expect(lockup).toHaveClass(`sp-wordmark--${layout}`);
    expect(lockup.querySelector('img')).toHaveAttribute('src', '/images/brand/storybook-emblem.webp');
    const picture = lockup.querySelector('.sp-wordmark__name');
    expect(picture.querySelector('source')).toHaveAttribute('srcset', '/images/brand/sipurai-wordmark-gold.webp');
    expect(picture.querySelector('img')).toHaveAttribute('src', '/images/brand/sipurai-wordmark-gold.png');
    expect(picture.querySelector('img')).toHaveAttribute('alt', '');
  });

  it('serves consistent icons and social art in the HTML and install manifest', () => {
    const manifest = JSON.parse(readPublic('/manifest.json'));
    const favicon = '/icons/storybook-favicon.svg';
    const index = readFileSync('index.html', 'utf8');
    const worker = readPublic('/sw.js').toString();
    for (const shortcut of manifest.shortcuts) expect(shortcut.icons[0].src).toBe(favicon);
    expect(manifest.icons.some(icon => icon.src === favicon)).toBe(true);
    expect(index).toContain(`href="${favicon}"`);
    for (const icon of manifest.icons.filter(icon => icon.type === 'image/png')) {
      const png = readPublic(icon.src);
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(icon.sizes);
    }
    expect(manifest.icons.find(icon => icon.purpose === 'maskable')?.src).toBe('/icons/storybook-maskable-512.png');
    expect(index).toContain('/icons/storybook-apple-180.png');
    expect(index).toContain('/images/brand/sipurai-painterly-social.jpg');
    expect(index).toContain('/images/brand/sipurai-painterly-stacked-dark.webp');
    expect(worker).toContain("const CACHE_VERSION = 'sipurai-v6'");
    expect(worker).toContain('/images/brand/sipurai-painterly-stacked-light.webp');
    expect(readPublic('/offline.html').toString()).toContain('/images/brand/sipurai-painterly-stacked-light.webp');
  });
});
