import React, { useState, useEffect } from 'react';
import { MoonStar } from 'lucide-react';
import { textDirection } from '@/lib/textDirection';

const BOOK_LANG_CODE = { hebrew: 'he', english: 'en', yiddish: 'yi' };

export default function ReaderPage({ page, bookLanguage, t }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [page?.image_url]);
  const dir = bookLanguage === 'hebrew' || bookLanguage === 'yiddish'
    ? 'rtl'
    : bookLanguage === 'english'
      ? 'ltr'
      : textDirection(page?.text_content);
  const lang = BOOK_LANG_CODE[bookLanguage];
  return <article className="reader-page">
    <div className="reader-art">{page?.image_url && !broken ? <img src={page.image_url} alt="" onError={() => setBroken(true)} /> : <div className="reader-placeholder"><MoonStar size={64} aria-hidden="true"/><span>{t('nightReader.missingArt')}</span></div>}</div>
    <p className="reader-text" dir={dir} lang={lang}>{page?.text_content}</p>
  </article>;
}
