/**
 * Public /pricing route — exposes the existing PricingSection landing component
 * as a stand-alone page so marketing/footer/social can deep-link to it.
 *
 * Created 2026-05-08 night per Sipurai audit gap #1 (no public pricing page).
 */

import React, { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { isNewShell } from '@/lib/flags';
import PricingSection from '@/components/landing/PricingSection';
import { useI18n } from '@/components/i18n/i18nProvider';

export default function Pricing() {
  const { t, isRTL } = useI18n();
  const { user } = useAuth();
  const [params] = useSearchParams();
  const selected = ['free', 'lite', 'premium', 'family'].includes(params.get('plan')) ? params.get('plan') : null;
  const names = { free: t('landing.pricing.free.name'), lite: t('landing.pricing.lite.name'), premium: t('landing.pricing.premium.name'), family: t('landing.pricing.family.name') };

  useEffect(() => {
    document.title = `${t('landing.pricing.sectionTitle') || 'תמחור'} · Sipurai`;
  }, [t]);

  const heading = t('landing.pricing.heading') || t('landing.pricing.sectionTitle') || (isRTL ? 'מסלולים פשוטים, ערך גדול' : 'Simple plans, big value');
  const subheading = t('landing.pricing.subheading') || t('landing.pricing.sectionSubtitle') || (isRTL ? 'התחילו חינם, שדרגו כשהילדים יוצרים יותר.' : 'Start free, upgrade as you go.');
  const guaranteeNote = t('landing.pricing.guaranteeNote') || (isRTL ? 'ניתן לבטל מתי שרוצים. החיוב מתבצע בדולרים, התצוגה בש״ח להתמצאות בלבד.' : 'Cancel any time. Charged in USD, NIS shown for reference.');
  const haveQuestions = t('common.haveQuestions') || (isRTL ? 'יש שאלות? דברו איתנו' : 'Questions? Get in touch');
  const homeLabel = t('common.home') || (isRTL ? 'דף הבית' : 'Home');

  return (
    <main
      dir={isRTL ? 'rtl' : 'ltr'}
      className="min-h-screen bg-[#f8f1e3] dark:bg-gray-950 pb-16 pt-8 md:pt-12"
    >
      <div className="max-w-5xl mx-auto px-4">
        <header className="relative mb-8 overflow-hidden rounded-3xl border border-amber-200/25 bg-gradient-to-br from-[#1b2b38] via-[#263c4c] to-[#182733] p-6 md:p-10 text-[#fff8eb] shadow-xl">
          <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6 md:gap-8 text-center md:text-start">
            <div className="flex-1">
              <Link
                to="/"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-medium text-[#fdeacc] hover:bg-white/20 hover:text-white underline transition-colors"
              >
                <span aria-hidden="true">{isRTL ? "→" : "←"}</span>{homeLabel}
              </Link>
              <h1 className="mt-4 font-sp-display text-3xl font-semibold md:text-4xl lg:text-5xl text-[#fff8eb]">
                {heading}
              </h1>
              <p className="mt-3 max-w-xl text-base md:text-lg leading-relaxed text-[#f5e6c8]/90">
                {subheading}
              </p>
            </div>
            <div className="w-full max-w-[240px] md:max-w-[280px] shrink-0">
              <div className="overflow-hidden rounded-2xl border-2 border-amber-200/30 bg-[#182733]/60 p-1.5 shadow-lg">
                <img
                  src="/images/spx/topics/family.webp"
                  alt=""
                  className="h-40 md:h-48 w-full rounded-xl object-cover"
                  loading="eager"
                  decoding="async"
                />
              </div>
            </div>
          </div>
        </header>

        {user && selected && <section role="status" className="mb-8 rounded-2xl border border-purple-200 bg-white p-6 text-start shadow-sm">
          <h2 className="text-xl font-bold">{t('spxLibrary.selectedPlan')}</h2>
          <p className="mt-2">{names[selected]}</p>
          <p className="mt-2">{t('spxLibrary.planReview')}</p>
          <Link className="mt-4 inline-flex min-h-12 items-center rounded-full bg-[#263c4c] px-5 font-semibold text-white" to={(isNewShell() ? '/parents/billing' : '/Settings') + '?tab=billing&plan=' + encodeURIComponent(selected)}>{t('spxLibrary.accountSettings')}</Link>
        </section>}
        <PricingSection showIntro={false} />

        <section className="mt-12 max-w-2xl mx-auto text-center text-sm text-slate-500">
          <p>{guaranteeNote}</p>
          <p className="mt-3">
            <Link to="/contact" className="text-purple-700 hover:text-purple-900 underline">
              {haveQuestions}
            </Link>
          </p>
        </section>
      </div>
    </main>
  );
}
