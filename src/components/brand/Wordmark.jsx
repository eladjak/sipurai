import he from "@/components/i18n/locales/he";
import en from "@/components/i18n/locales/en";

const sizes = {
  sm: 'w-28',
  md: 'w-36',
  lg: 'w-48',
};

export function Wordmark({ language = 'he', size = 'md' }) {
  return (
    <span role="img" aria-label={language === 'en' ? en.common.brandName : he.common.brandName} className="inline-flex max-w-full items-center">
      <picture>
        <source type="image/webp" srcSet="/images/brand/sipurai-wordmark-gold.webp" />
        <img
          alt=""
          aria-hidden="true"
          width={600}
          height={200}
          src="/images/brand/sipurai-wordmark-gold.png"
          className={`h-auto max-w-full object-contain motion-safe:animate-[logo-enter_150ms_cubic-bezier(0.22,1,0.36,1)_backwards] ${sizes[size] || sizes.md}`}
        />
      </picture>
    </span>
  );
}
