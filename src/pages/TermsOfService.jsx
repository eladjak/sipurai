import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ScrollText, ArrowLeft, ArrowRight } from 'lucide-react';
import { useI18n } from '@/components/i18n/i18nProvider';
import { Wordmark } from '@/components/brand/Wordmark';
import { updateMeta, resetMeta } from '@/lib/seo';
import '@/styles/sp-tokens.css';
import '@/styles/sp-fonts.css';

import englishLegal from '@/components/i18n/locales/en/legal';
import { termsContent } from '@/data/termsContent';

const TermsOfService = () => {
  const { language, isRTL, t } = useI18n();
  const c = termsContent;

  useEffect(() => {
    updateMeta({ title: c.metaTitle, description: c.metaDesc });
    return () => resetMeta();
  }, [c]);

  const BackIcon = isRTL ? ArrowRight : ArrowLeft;

  return (
    <div className="sp-shell min-h-screen bg-[#f8f1e3] dark:bg-sp-night-900 font-sp-body text-sp-ink-900 dark:text-sp-on-night" dir={isRTL ? 'rtl' : 'ltr'}>
      {/* Warm night-book header with one logo and one way home */}
      <header className="bg-[#151a39] text-[#fff7e6] border-b border-[#f5d5a2]/20">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
            <Wordmark language={isRTL ? "he" : "en"} layout="compact" tone="dark" />
            <Link
              to="/"
              className="inline-flex min-h-11 items-center gap-2 rounded-sp-sm px-3 text-[#f5d5a2] hover:bg-white/10 hover:text-[#fff7e6] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sp-gold-400 motion-safe:transition-colors text-sm font-medium"
            >
              <BackIcon className="h-4 w-4" aria-hidden="true" />
              {t('legal.backHome')}
            </Link>
          </div>
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2.5 bg-[#f5d5a2]/15 border border-[#f5d5a2]/30 rounded-xl text-[#f5d5a2]">
              <ScrollText className="h-6 w-6" aria-hidden="true" />
            </div>
          </div>
          <h1 className="font-sp-display text-3xl sm:text-4xl font-bold mb-2 text-[#fff7e6]">{t('legal.termsTitle')}</h1>
          <p className="text-[#fff0d5] text-sm">{t('legal.termsUpdated')}</p>
        </div>
      </header>

      <main>
        {language !== 'hebrew' && (
          <p className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 text-sm text-sp-ink-600 dark:text-sp-on-night-muted" lang="en" dir="ltr">{language === 'yiddish' ? englishLegal.legal.bindingTerms : t('legal.bindingTerms')}</p>
        )}
        {/* Intro */}
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 pt-8" lang="he" dir="rtl">
          <div className="bg-[#fff9eb] dark:bg-sp-night-800 border border-[#e6dac4] dark:border-[#f5d5a2]/20 rounded-sp-sm p-5 text-sm text-sp-ink-900 dark:text-[#fff0d5] leading-relaxed">
            {c.intro}
          </div>
        </div>

        {/* Content */}
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12" lang="he" dir="rtl">
          <div className="bg-sp-card dark:bg-sp-night-800 rounded-sp-md shadow-sp-1 border border-[#e6dac4] dark:border-white/10 overflow-hidden">
            {c.sections.map((section, idx) => (
              <section
                key={idx}
                className={`px-6 sm:px-8 py-8 ${idx < c.sections.length - 1 ? 'border-b border-[#efe5d2] dark:border-white/10' : ''}`}
              >
                <h2 className="font-sp-display text-lg sm:text-xl font-bold text-sp-ink-900 dark:text-[#fff7e6] mb-4">
                  {section.heading}
                </h2>
                <div className="text-sp-ink-600 dark:text-sp-on-night-muted text-sm sm:text-base leading-relaxed space-y-3">
                  {section.body.split('\n\n').map((para, pIdx) => {
                    if (!para.trim()) return null;
                    if (para.includes('\n•')) {
                      const lines = para.split('\n');
                      return (
                        <div key={pIdx}>
                          {lines.map((line, lIdx) => {
                            if (line.startsWith('•')) {
                              return (
                                <p key={lIdx} className="flex gap-2 leading-relaxed">
                                  <span className="text-[#9a6b2f] dark:text-[#f5d5a2] mt-1 shrink-0" aria-hidden="true">•</span>
                                  <span>{line.slice(1).trim()}</span>
                                </p>
                              );
                            }
                            return <p key={lIdx}>{renderBold(line)}</p>;
                          })}
                        </div>
                      );
                    }
                    return <p key={pIdx}>{renderBold(para)}</p>;
                  })}
                </div>
              </section>
            ))}
          </div>

          {/* Footer links */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-sp-ink-600 dark:text-sp-on-night-muted">
            <Link to="/privacy" className="inline-flex min-h-11 items-center rounded-md px-2 hover:text-[#151a39] dark:hover:text-[#f5d5a2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] motion-safe:transition-colors underline underline-offset-4">
              {t('legal.privacy')}
            </Link>
            <span aria-hidden="true">·</span>
            <a href="mailto:support@sipurai.ai" dir="ltr" className="inline-flex min-h-11 items-center rounded-md px-2 hover:text-[#151a39] dark:hover:text-[#f5d5a2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a56c36] motion-safe:transition-colors">
              support@sipurai.ai
            </a>
          </div>
        </div>
      </main>
    </div>
  );
};

function renderBold(text) {
  if (!text.includes('**')) return text;
  const parts = text.split(/\*\*(.*?)\*\*/g);
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold text-sp-ink-900 dark:text-[#fff7e6]">
        {part}
      </strong>
    ) : (
      part
    )
  );
}

export default TermsOfService;
