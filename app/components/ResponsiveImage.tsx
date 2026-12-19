/* eslint-disable @next/next/no-img-element -- deliberate: next/image's /_next/image
   resizing is a no-op in this vinext/Cloudflare deployment (redirects to the original
   file — see the Step 02 design report), so this component uses <picture>/<img> with
   pre-generated variants instead. Not an accidental regression. */
import { webpSrcSet } from '../lib/responsiveImages';

type ResponsiveImageProps = {
  src: string;
  alt: string;
  sizes: string;
  className?: string;
  /** Match the CSS breakpoint where the entire picture is hidden. */
  hiddenMedia?: string;
};

/**
 * Drop-in replacement for `<Image fill sizes=... />` on the Step 02 responsive-image
 * call sites, used only for the 12 images that have pre-generated WebP variants
 * (see app/data/responsiveImageManifest.ts). Reproduces next/image's `fill` layout
 * (absolute, inset:0, 100%/100%) so the existing `.direction-card img` /
 * `.direction-editorial-media img` CSS (object-fit,
 * object-position, filters, transitions) keeps working unchanged — only the
 * source-selection mechanism changes, not the visual result.
 *
 * Falls back to a plain unresized `<img>` (no srcSet) if `src` has no known
 * variants, so this component is safe to reuse even for images outside the
 * Step 02 scope without silently breaking them.
 */
export default function ResponsiveImage({ src, alt, sizes, className, hiddenMedia }: Readonly<ResponsiveImageProps>) {
  const srcSet = webpSrcSet(src);

  const image = (
    <img
      className={className}
      src={src}
      sizes={srcSet ? sizes : undefined}
      alt={alt}
      loading="lazy"
      decoding="async"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
    />
  );

  if (!srcSet && !hiddenMedia) return image;

  return (
    <picture>
      {/* CSS hiding and lazy loading alone still allow downloads, especially without JS.
          Match a transparent pixel first so neither WebP nor the original needs a request. */}
      {hiddenMedia && <source media={hiddenMedia} srcSet="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" />}
      {srcSet && <source type="image/webp" srcSet={srcSet} sizes={sizes} />}
      {image}
    </picture>
  );
}
