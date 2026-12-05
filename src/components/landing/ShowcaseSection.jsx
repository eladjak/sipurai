import { Link } from 'react-router-dom';
import { useI18n } from '@/components/i18n/i18nProvider';
import demoBooks from '@/data/demoBooks';
import './ShowcaseSection.css';

export default function ShowcaseSection() {
  const { language, isRTL, t } = useI18n();
  const en = language === 'english' || language === 'en';

  return (
    <section id="showcase" dir={isRTL ? 'rtl' : 'ltr'} className="bg-[#f8f1e3] px-5 py-8 text-[#202b3c] sm:py-14">
      <div className="mx-auto max-w-6xl">
        <div
          className="overflow-hidden rounded-[2rem] bg-[#262337] bg-cover bg-center text-[#fff9ed]"
          style={{
            backgroundImage: `linear-gradient(${isRTL ? '270deg' : '90deg'}, rgba(30, 28, 43, .96) 0%, rgba(30, 28, 43, .82) 42%, rgba(30, 28, 43, .73) 100%), url('/images/spx/storybook/library.webp')`,
          }}
        >
          <div className="max-w-2xl px-6 py-6 sm:px-12 sm:py-9">
            <p className="text-sm font-bold tracking-widest text-[#f4d5a9]">{t('spxLibrary.shelfEyebrow')}</p>
            <h2 className="mt-3 text-3xl font-bold sm:text-5xl">{t('spxLibrary.shelfTitle')}</h2>
            <p className="mt-2 text-base leading-relaxed sm:mt-3 sm:text-lg">{t('spxLibrary.shelfBody')}</p>
          </div>
        </div>

        <div className="showcase-shelf relative mt-5 rounded-t-[2rem] sm:mt-7 border border-[#d9c6a9] bg-[#eee2cd] px-3 pb-4 pt-3 shadow-[inset_0_2px_12px_rgba(87,58,37,0.08)] sm:px-8 sm:pt-5">
          <div className="grid grid-cols-1 items-stretch gap-6 sm:grid-cols-3 sm:gap-8">
            {demoBooks.map(book => (
              <Link key={book.id} to={`/samples/${book.id}`} className="group relative z-10 block min-w-0 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8a6244]">
                <article className="flex h-full flex-col items-stretch gap-0">
                  <div className="w-full shrink-0 overflow-hidden rounded-s-md rounded-e-lg bg-[#d7c6ad] shadow-[3px_6px_12px_rgba(64,43,30,0.25)] ring-1 ring-[#72543d]/20 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:-translate-y-1 motion-safe:group-focus-visible:-translate-y-1">
                    <img src={book.cover_image} alt="" loading="lazy" className="aspect-[4/5] w-full object-cover" />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col px-1 py-4">
                    <h3 className="text-base font-bold leading-snug sm:text-xl">{en ? book.title.en : book.title.he}</h3>
                    <span className="mt-auto inline-flex min-h-11 items-center whitespace-nowrap pt-1 text-sm font-semibold underline decoration-[#a57043] underline-offset-4 sm:text-base">{t('spxLibrary.shelfRead')}</span>
                  </div>
                </article>
              </Link>
            ))}
          </div>
          <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-3 border-t border-[#a77e5f] bg-[#bd9874] shadow-[0_6px_0_#8a6244]" />
        </div>
      </div>
    </section>
  );
}
