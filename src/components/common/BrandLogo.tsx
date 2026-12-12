/** The LetStyle logo mark (public/brand), used in headers and loading screens. */
export function BrandLogo({ size = 36, className = '' }: { size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/logo-96.png"
      alt="LetStyle logo"
      width={size}
      height={size}
      className={`shrink-0 rounded-[22%] object-cover ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
