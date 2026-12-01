export function LogoMark({ className = "" }) {
  return (
    <img
      alt=""
      aria-hidden="true"
      width={432}
      height={339}
      src="/images/brand/storybook-emblem.webp"
      className={`object-contain ${className}`}
    />
  );
}
