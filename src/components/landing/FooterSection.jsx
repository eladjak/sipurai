import { Wordmark } from "@/components/brand/Wordmark";
import { Link } from 'react-router-dom';
import { Heart, Linkedin, Mail } from 'lucide-react';
import { useI18n } from '@/components/i18n/i18nProvider';

const FooterSection = () => {
  const { t, isRTL } = useI18n();

  const links = [
    { label: t('landing.pricing.sectionTitle') || (isRTL ? 'מחירים' : 'Pricing'), href: '/Pricing', external: false },
    { label: t('landing.footer.blog'), href: '/blog', external: false },
    { label: t('landing.footer.privacy'), href: '/privacy', external: false },
    { label: t('landing.footer.terms'), href: '/terms', external: false },
    { label: t('landing.footer.accessibility'), href: '/accessibility', external: false },
    { label: t('landing.footer.contact'), href: '/Contact', external: false },
    { label: t('cancelSubscription.footerLink'), href: '/cancel-subscription', external: false },
    { label: isRTL ? 'קורות חיים' : 'CV', href: isRTL ? '/cv-elad-yaakobovitch-he.pdf' : '/cv-elad-yaakobovitch.pdf', external: true },
  ];

  const socialLinks = [{ label: 'LinkedIn', href: 'https://www.linkedin.com/company/sipurai/', icon: Linkedin }];

  return (
    <footer
      className="bg-gray-900 text-gray-300 py-12 sm:py-16"
      dir={isRTL ? 'rtl' : 'ltr'}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid md:grid-cols-3 gap-8 mb-8">
          {/* Logo + Description */}
          <div>
            <div className="flex items-center gap-2 mb-4">
              <Wordmark language={isRTL ? "he" : "en"} tone="dark" />
            </div>
            <p className="text-gray-400 text-sm leading-relaxed max-w-xs">
              {t('landing.footer.description')}
            </p>
            <a
              href="mailto:support@sipurai.ai"
              className="inline-flex items-center gap-2 mt-3 text-sm text-purple-400 hover:text-purple-300 transition-colors"
            >
              <Mail className="h-4 w-4" />
              support@sipurai.ai
            </a>
            {/* Consumer Protection Law s.14T(e)(2): cancellation routes next to the dedicated link, on the home page. */}
            <div className="mt-4 max-w-xs rounded-xl border border-purple-400/60 bg-gray-800/60 p-4">
              <Link
                to="/cancel-subscription"
                className="inline-flex min-h-[44px] items-center rounded-lg bg-white px-4 text-base font-bold text-gray-900 hover:bg-purple-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-300"
              >
                {t('cancelSubscription.footerLink')}
              </Link>
              <p className="mt-3 text-sm leading-relaxed text-gray-200">
                {t('cancelSubscription.footerRoutes')}{' '}
                <a href="mailto:support@sipurai.ai" className="text-purple-200 underline underline-offset-2"><bdi dir="ltr">support@sipurai.ai</bdi></a>
              </p>
              <p className="mt-1 text-sm leading-relaxed text-gray-200">{t('cancelSubscription.footerPostal')}</p>
              <p className="mt-1 text-sm leading-relaxed text-gray-200">{t('cancelSubscription.footerNotice')}</p>
            </div>
            <p className="mt-3 text-xs text-gray-400 max-w-xs">{t('cancelSubscription.footerOperator')}</p>
          </div>

          {/* Links */}
          <div>
            <h4 className="text-white font-semibold mb-4">{t('landing.footer.linksTitle')}</h4>
            <ul className="space-y-2">
              {links.map((link) => (
                <li key={link.label}>
                  {link.external ? (
                    <a
                      href={link.href}
                      className="text-gray-400 hover:text-purple-400 transition-colors text-sm"
                    >
                      {link.label}
                    </a>
                  ) : (
                    <Link
                      to={link.href}
                      className="text-gray-400 hover:text-purple-400 transition-colors text-sm"
                    >
                      {link.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>

          {/* Social */}
          <div>
            <h4 className="text-white font-semibold mb-4">{t('landing.footer.followUs')}</h4>
            <div className="flex gap-3">
              {socialLinks.map((social) => {
                const Icon = social.icon;
                return (
                  <a
                    key={social.label}
                    href={social.href}
                    aria-label={social.label}
                    className="min-h-[44px] min-w-[44px] px-3 rounded-lg bg-gray-800 hover:bg-purple-600 flex items-center justify-center gap-2 text-sm transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-300"
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{social.label}</span>
                  </a>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="border-t border-gray-800 pt-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-gray-400 text-sm">
            &copy; {new Date().getFullYear()} Sipurai Playground. {t('landing.footer.rights')}
          </p>
          <div className="flex flex-col sm:flex-row items-center gap-3 sm:gap-6">
            <p className="text-gray-400 text-sm flex items-center gap-1">
              {t('landing.footer.madeWith')} <Heart className="h-3.5 w-3.5 text-red-400 fill-red-400 inline" /> {t('landing.footer.madeWithEnd')}
            </p>
            <a
              href="https://eladjak.com"
              target="_blank"
              rel="noopener noreferrer"
              className="text-gray-400 hover:text-purple-300 transition-colors text-xs"
            >
              Created by Elad Yaakobovitch
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default FooterSection;
