// Run from the repo root after changing the masters. Copy the printed hashes into
// directionsHeroSequenceManifest and directionHeroImageManifest. Dark landscapes
// already share the individual direction pages' AVIF files.
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sharp = require(require.resolve('sharp', { paths: [require.resolve('next')] }));

async function encode(image, name, width, height, quality, effort) {
  const bytes = await image.resize(width, height, { fit: 'fill' })
    .avif({ quality, effort, chromaSubsampling: '4:2:0' }).toBuffer();
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 8);
  const filename = `${name}-${width}w.${hash}.avif`;
  await writeFile(`public/media-responsive/${filename}`, bytes);
  console.log(filename, bytes.length);
}

// The smallest tested setting that matched each existing WebP's luma SSIM.
const higherQuality = new Set(['betonni-roboty-768', 'betonni-roboty-1536', 'pokrivelni-roboty-480',
  'pokrivelni-roboty-768', 'zernoskhovyshcha-768']);
for (const name of ['angary', 'zernoskhovyshcha', 'metalokonstruktsii', 'betonni-roboty', 'pokrivelni-roboty']) {
  const master = sharp(`design-assets/directions-sequence-concepts/daylight/${name}.png`);
  const { width, height } = await master.metadata();
  for (const w of new Set([480, 768, 1200, 1536, width])) {
    const quality = higherQuality.has(`${name}-${w}`) ? 79 : 76;
    await encode(master.clone(), `directions-sequence-daylight-${name}`, w, Math.round(height * w / width), quality, 6);
  }
}

// Same 62% focal position and 784px phone window as generate-direction-hero-images.py.
const grain = 'direction-hero-photo-variant-zernoskhovyshcha';
const photo = sharp('design-assets/direction-hero-photo-variant/zernoskhovyshcha.png');
await encode(photo.clone(), grain, 1536, 1024, 70, 8);
const phone = photo.extract({ left: Math.round((1536 - 784) * 0.62), top: 0, width: 784, height: 1024 });
await encode(phone, grain + '-portrait', 784, 1024, 68, 8);
