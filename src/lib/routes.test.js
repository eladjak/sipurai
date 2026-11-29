import { describe, it, expect } from 'vitest';
import { redirects, resolveRedirect } from './routes';

describe('phase 1 routes', () => {
  it.each(Object.entries({ '/Library':'/shelf', '/Characters':'/heroes', '/Settings':'/parents', '/Profile':'/profile', '/BookWizard':'/new', '/StoryIdeas':'/new', '/Contact':'/help/contact', '/contact':'/help/contact', '/Accessibility':'/help/accessibility', '/accessibility':'/help/accessibility', '/Pricing':'/pricing', '/Blog':'/blog', '/PrivacyPolicy':'/privacy', '/TermsOfService':'/terms', '/Home':'/', '/Dashboard':'/', '/LandingPage':'/' }))('%s redirects to %s', (from, to) => expect(redirects[from]).toBe(to));
  it('keeps settings deep links and checkout callbacks on the settings screen', () => {
    expect(resolveRedirect('/Settings', '?tab=parental', '#pin')).toBe('/parents/settings?tab=parental#pin');
    expect(resolveRedirect('/Settings', '?checkout=success&plan=lite')).toBe('/parents/settings?checkout=success&plan=lite');
  });
  it('preserves query and hash', () => expect(resolveRedirect('/Library', '?tab=drafts', '#x')).toBe('/shelf?tab=drafts#x'));
});
