import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';

const fixture = vi.hoisted(() => ({ user: null }));
vi.mock('@/components/i18n/i18nProvider', () => ({
  useI18n: () => ({ t: key => key, isRTL: true, language: 'hebrew' }),
  I18nProvider: ({ children }) => children,
}));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: fixture.user, isLoadingAuth: false, isLoadingPublicSettings: false }),
  AuthProvider: ({ children }) => children,
}));
vi.mock('@/components/privacy/PrivacyGate', () => ({ default: ({ children }) => children }));
vi.mock('@/lib/analytics', () => ({ trackPageView: vi.fn() }));
vi.mock('@/shell/AppShell', () => ({ default: ({ children }) => children }));
vi.mock('@/screens/parents/ParentsHub', () => ({ default: () => <h1>Parents hub</h1> }));
vi.mock('@/screens/tonight/Tonight', () => ({ default: () => <h1>Home</h1> }));
vi.mock('@/pages.config', () => ({
  pagesConfig: {
    Pages: {
      ...Object.fromEntries(['Blog', 'BlogPost', 'PrivacyPolicy', 'TermsOfService', 'Pricing', 'PrintEdition',
        'CharacterEditor', 'BookCreation', 'Feedback'].map(name => [name, () => null])),
      Home: () => <h1>Home</h1>,
      Settings: () => <h1>Settings</h1>,
      Profile: () => {
        const { pathname, search, hash } = useLocation();
        return <h1>{pathname + search + hash}</h1>;
      },
      LandingPage: () => <h1>Guest home</h1>,
      Contact: () => <h1>Contact</h1>,
      Accessibility: () => <h1>Accessibility</h1>,
      BookView: () => <h1>Public book</h1>,
    },
    mainPage: 'Home',
    Layout: ({ children }) => children,
  },
}));

afterEach(() => {
  cleanup();
  fixture.user = null;
  vi.unstubAllEnvs();
});

describe.each(['new', 'legacy'])('%s navigation', shell => {
  async function open(path, signedIn = false) {
    fixture.user = signedIn ? { id: 'fixture' } : null;
    vi.stubEnv('VITE_NEW_SHELL', 'true');
    const { NewShellRoutes, LegacyAuthenticatedApp } = await import('@/App.jsx');
    const Router = shell === 'new' ? NewShellRoutes : LegacyAuthenticatedApp;
    return render(<MemoryRouter initialEntries={[path]}><Router /></MemoryRouter>);
  }

  it('preserves the old profile URL and renders a distinct profile screen', async () => {
    await open('/Profile?from=account#details', true);
    const profilePath = shell === 'legacy' ? '/Profile' : '/profile';
    expect(await screen.findByRole('heading', { name: `${profilePath}?from=account#details` })).toBeInTheDocument();
  });

  it.each(['/Community', '/CommunityPost?id=old', '/leaderboard/'])('redirects %s to guest home', async path => {
    await open(path);
    expect(await screen.findByRole('heading', { name: 'Guest home' })).toBeInTheDocument();
  });

  it('keeps independent public book links available', async () => {
    await open('/BookView?id=public');
    expect(await screen.findByRole('heading', { name: 'Public book' })).toBeInTheDocument();
  });

  it('keeps the help menu usable for guests as they navigate between support pages', async () => {
    await open('/Contact');
    expect(await screen.findByRole('heading', { name: 'Contact' })).toBeInTheDocument();
    const trigger = screen.getByRole('button', { name: 'nav.openMenu' });
    fireEvent.click(trigger);
    const menu = screen.getByRole('dialog', { name: 'shell.navigation' });
    expect(within(menu).getByRole('link', { name: 'common.home' })).toHaveAttribute('href', '/');
    expect(within(menu).queryByRole('link', { name: 'common.myProfile' })).not.toBeInTheDocument();
    fireEvent.click(within(menu).getByRole('link', { name: 'common.accessibilityStatement' }));
    expect(await screen.findByRole('heading', { name: 'Accessibility' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'nav.openMenu' })).toHaveLength(1);
  });

  it('restores focus after button, Escape and outside dismissal', async () => {
    await open('/help/contact');
    const trigger = await screen.findByRole('button', { name: 'nav.openMenu' });
    fireEvent.click(trigger);
    const close = screen.getByRole('button', { name: 'nav.closeMenu' });
    expect(close).toHaveFocus();
    fireEvent.click(close);
    await waitFor(() => expect(trigger).toHaveFocus());

    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(trigger).toHaveFocus());

    fireEvent.click(trigger);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    // Radix defers registration of outside-pointer detection to the next task.
    await new Promise(resolve => setTimeout(resolve, 0));
    fireEvent.pointerDown(document.body, { pointerType: 'mouse', button: 0 });
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('opens the canonical parents hub from the signed-in menu', async () => {
    await open('/help/accessibility', true);
    fireEvent.click(await screen.findByRole('button', { name: 'nav.openMenu' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'common.settings' }));
    expect(await screen.findByRole('heading', { name: 'Parents hub' })).toBeInTheDocument();
  });

  it.each(['/parents/settings', '/parents/billing'])('keeps %s reachable from signed-in support', async path => {
    await open(path, true);
    expect(await screen.findByRole('heading', { name: 'Settings' })).toBeInTheDocument();
  });
});
