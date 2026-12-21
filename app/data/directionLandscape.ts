export const WIDTHS = [480, 768, 1200, 1536] as const;

/** The landscape widths' AVIF twins, hashes in WIDTHS order */
export const avifSrcSet = (prefix: string, name: string, hashes: readonly string[], widths: readonly number[] = WIDTHS) =>
  widths.map((width, index) => `/media-responsive/${prefix}-${name}-${width}w.${hashes[index]}.avif ${width}w`).join(', ');

// Dark sequence slides and direction pages use identical landscape masters. Share the URL and browser cache.
export const darkLandscape = {
  'angary': avifSrcSet('direction-hero-blue-hour', 'angary', ['23c010de', '5abcc76b', 'e51dc977', 'c83446d7']),
  'zernoskhovyshcha': avifSrcSet('direction-hero-blue-hour', 'zernoskhovyshcha', ['f79ec25f', '781dec8c', '9ca825d4', '9c0af657']),
  'metalokonstruktsii': avifSrcSet('direction-hero-blue-hour', 'metalokonstruktsii', ['22dbb640', '5e9f5db9', '72d5704a', 'a22f5617']),
  'betonni-roboty': avifSrcSet('direction-hero-blue-hour', 'betonni-roboty', ['4ad8a1d9', '38e2815e', '2fc3e6ea', '9a614acc']),
  'pokrivelni-roboty': avifSrcSet('direction-hero-blue-hour', 'pokrivelni-roboty', ['aa7cdb46', 'ed9c8a53', '3ba39d8b', '292cdcba']),
};
