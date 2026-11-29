// Phase-one aliases. Matching is case-sensitive so canonical lowercase URLs
// never redirect to themselves in React Router's case-insensitive matcher.
export const redirects = {
  '/Library': '/shelf', '/Characters': '/heroes', '/Settings': '/parents',
  '/Profile': '/profile', '/BookWizard': '/new', '/StoryIdeas': '/new',
  '/Contact': '/help/contact', '/contact': '/help/contact',
  '/Accessibility': '/help/accessibility', '/accessibility': '/help/accessibility',
  '/Pricing': '/pricing', '/Blog': '/blog', '/PrivacyPolicy': '/privacy',
  '/TermsOfService': '/terms', '/Home': '/', '/Dashboard': '/', '/LandingPage': '/',
};
export const resolveRedirect = (path, search = '', hash = '') => {
  const params = new URLSearchParams(search);
  const destination = path === '/Settings' && (params.has('tab') || params.has('checkout'))
    ? '/parents/settings'
    : redirects[path];
  return destination + search + hash;
};

export const hiddenAreaRoutes = ['/community/*', '/communitypost/*', '/leaderboard/*'];
