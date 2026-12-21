import { expect, test, type Page } from '@playwright/test';
import { directions } from '../../app/data/directions';

type PublicRoute = {
  path: string;
  hasProjectCta: boolean;
  hasHeroMedia: boolean;
  hasResponsiveImages: boolean;
};

const staticDirectionPaths = new Set([
  '/angary',
  '/zernoskhovyshcha',
  '/metalokonstruktsii',
  '/betonni-roboty',
  '/pokrivelni-roboty',
]);

/**
 * Pages whose hero names the inquiry CTA after their own conversation; the rest say «Обговорити задачу» (never
 * «проєкт»: the site invites a visitor who has only an idea).
 * The homepage leads with the call, so its link to #inquiry is the written path.
 */
const heroInquiryCta: Partial<Record<string, string>> = {
  '/': 'Написати або залишити запит',
  '/napryamky': 'Обговорити задачу',
  '/zernoskhovyshcha': 'Обговорити зерносховище',
  '/yak-pratsyuiemo': 'Обговорити задачу',
  '/pro-nas': 'Обговорити задачу',
};

const publicRoutes: PublicRoute[] = [
  { path: '/', hasProjectCta: true, hasHeroMedia: true, hasResponsiveImages: true },
  { path: '/napryamky', hasProjectCta: true, hasHeroMedia: true, hasResponsiveImages: false },
  { path: '/angary', hasProjectCta: true, hasHeroMedia: true, hasResponsiveImages: true },
  { path: '/zernoskhovyshcha', hasProjectCta: true, hasHeroMedia: true, hasResponsiveImages: true },
  { path: '/metalokonstruktsii', hasProjectCta: true, hasHeroMedia: true, hasResponsiveImages: true },
  { path: '/betonni-roboty', hasProjectCta: true, hasHeroMedia: true, hasResponsiveImages: true },
  { path: '/pokrivelni-roboty', hasProjectCta: true, hasHeroMedia: true, hasResponsiveImages: true },
  // /pro-nas: its one responsive picture (the practice tour) is a vector drawing now (UX pass 2026-10)
  { path: '/pro-nas', hasProjectCta: true, hasHeroMedia: true, hasResponsiveImages: false },
  { path: '/yak-pratsyuiemo', hasProjectCta: true, hasHeroMedia: false, hasResponsiveImages: false },
  {
    path: '/polityka-konfidentsiinosti',
    hasProjectCta: false,
    hasHeroMedia: false,
    hasResponsiveImages: false,
  },
];

function collectRuntimeErrors(page: Page) {
  const errors: string[] = [];

  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`page: ${error.message}`));

  return errors;
}

function collectImageFailures(page: Page) {
  const failures: string[] = [];

  page.on('response', (response) => {
    if (response.request().resourceType() === 'image' && response.status() >= 400) {
      failures.push(`${response.status()} ${response.url()}`);
    }
  });
  page.on('requestfailed', (request) => {
    if (request.resourceType() === 'image') {
      failures.push(`${request.failure()?.errorText ?? 'request failed'} ${request.url()}`);
    }
  });

  return failures;
}

async function loadAndInspectImages(page: Page) {
  const images = page.locator('img');
  const currentSources: string[] = [];

  for (let index = 0; index < await images.count(); index += 1) {
    const image = images.nth(index);

    const result = await image.evaluate(async (element) => {
      const htmlImage = element as HTMLImageElement;

      htmlImage.loading = 'eager';
      htmlImage.scrollIntoView({ block: 'center' });

      try {
        await htmlImage.decode();
      } catch {
        // Report a concise assertion below using the browser's final image state.
      }

      return {
        alt: htmlImage.alt,
        complete: htmlImage.complete,
        currentSrc: htmlImage.currentSrc,
        hasSource: Boolean(htmlImage.getAttribute('src') || htmlImage.currentSrc),
        naturalWidth: htmlImage.naturalWidth,
      };
    });

    if (!result.hasSource) continue;

    expect(
      result.complete && result.naturalWidth > 0,
      `image should load: ${result.alt || result.currentSrc}`,
    ).toBe(true);
    currentSources.push(result.currentSrc);
  }

  return currentSources;
}

test.describe('public route smoke tests', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  for (const route of publicRoutes) {
    test(`${route.path} renders its critical shell`, async ({ page }) => {
      const runtimeErrors = collectRuntimeErrors(page);
      const imageFailures = collectImageFailures(page);
      const response = await page.goto(route.path, { waitUntil: 'load' });

      expect(response?.status(), `${route.path} should return HTTP 200`).toBe(200);

      const header = page.locator('header.site-header');
      const main = page.locator('main#main-content');
      const hero = main.locator(':scope > section').first();
      const footer = page.locator('footer');

      await expect(header).toBeVisible();
      await expect(main).toBeVisible();
      await expect(hero).toBeVisible();
      await expect(hero.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(footer).toBeVisible();
      await expect(footer.locator('a[href="tel:+380682614264"]')).toHaveAttribute(
        'href',
        'tel:+380682614264',
      );

      if (route.hasProjectCta) {
        // The call leads every hero (DEC-41, PROPOSED). On a phone /napryamky, /angary and the grain page keep their
        // written link in the DOM but hide it (one call, one tool — the conversation block below carries the written path).
        const callLeads = (page.viewportSize()?.width ?? 0) <= 760;
        const ctaName = route.path === '/' && callLeads
          ? 'Обговорити задачу'
          : heroInquiryCta[route.path] ?? 'Обговорити задачу';
        // A hidden link has no accessible name to match, so the hidden case is found by its text.
        const projectCta = callLeads
          ? hero.locator('a[href="#inquiry"]').filter({ hasText: ctaName })
          : hero.getByRole('link', { name: ctaName, exact: true });

        if (callLeads) await expect(projectCta).toBeAttached();
        else await expect(projectCta).toBeVisible();
        await expect(projectCta).toHaveAttribute('href', '#inquiry');
        await expect(page.locator('#inquiry')).toBeAttached();
      }

      if (route.hasHeroMedia) {
        expect(
          await hero.locator('img, video').count(),
          `${route.path} should retain its hero media`,
        ).toBeGreaterThan(0);

        const heroPoster = hero.locator('img.direction-hero-poster, img.direction-hero-image, img.directions-hero-sequence-image').first();

        // HomeV2HeroMedia/AboutHeroVideo default to the desktop variant on first render (an
        // SSR-safe placeholder — the real viewport isn't known server-side) and correct
        // themselves once their viewport-detection effect resolves. That correction is
        // real but currently slow — around 500-900ms observed locally, well past a single
        // immediate check — so this polls for the actual expected source rather than just
        // "non-empty", matching the pattern the homepage's own dedicated phone-montage test
        // already uses successfully elsewhere in this file. The slow correction itself is a
        // separate, known finding (not fixed here — it lives in the shared
        // DirectionHeroVideo/key-remount pattern both hero components use identically).
        let expectedHeroPosterMessage: string;
        let expectedHeroPosterSubstring: string;
        let heroPosterShouldMatch: boolean;

        if (route.path === '/napryamky') {
          // Up to 760 px the scenes are their 3:2 phone windows, mobile-directions-* (#243, 24.10)
          expectedHeroPosterMessage = 'Directions should use its responsive static hero sequence';
          expectedHeroPosterSubstring = (page.viewportSize()?.width ?? 0) <= 760
            ? '/media-responsive/mobile-directions-'
            : '/media-responsive/directions-sequence-';
          heroPosterShouldMatch = true;
        } else if (staticDirectionPaths.has(route.path)) {
          expectedHeroPosterMessage = `${route.path} should use its responsive static hero`;
          expectedHeroPosterSubstring = '/media-responsive/direction-hero-';
          heroPosterShouldMatch = true;
        } else if ((page.viewportSize()?.width ?? 0) <= 760) {
          if (route.path === '/') {
            // Owner-selected construction-frame photo illustration instead of the phone montage.
            expectedHeroPosterMessage = 'Home should use its static phone still';
            expectedHeroPosterSubstring = '/media/home-v2/concepts/hero-frame-photo-v1-';
          } else if (route.path === '/pro-nas') {
            // Owner-selected planning photo illustration instead of the phone montage or HOME scene.
            expectedHeroPosterMessage = 'About should use its static phone still';
            expectedHeroPosterSubstring = '/media/about/about-planning-photo-v1-';
          } else {
            expectedHeroPosterMessage = `${route.path} should use its mobile hero poster`;
            expectedHeroPosterSubstring = '-768w.webp';
          }
          heroPosterShouldMatch = true;
        } else {
          expectedHeroPosterMessage = `${route.path} should retain its desktop hero poster`;
          expectedHeroPosterSubstring = '-768w.webp';
          heroPosterShouldMatch = false;
        }

        await expect
          .poll(
            async () => {
              const currentSrc = await heroPoster.evaluate((element) => (element as HTMLImageElement).currentSrc);
              return currentSrc !== '' && currentSrc.includes(expectedHeroPosterSubstring) === heroPosterShouldMatch;
            },
            { message: expectedHeroPosterMessage, timeout: 10_000 },
          )
          .toBe(true);
      }

      const essentialCookiesButton = page.getByRole('button', {
        name: 'Лише необхідні',
        exact: true,
      });
      await expect(essentialCookiesButton).toBeVisible({ timeout: 10_000 });
      await essentialCookiesButton.click();

      const currentImageSources = await loadAndInspectImages(page);

      if (route.path === '/' && (page.viewportSize()?.width ?? 0) <= 760) {
        // The phone hero has its own responsive assets. The hidden grid must not supply a photo,
        // even when loadAndInspectImages forces all lazy images to load.
        const still = hero.locator('img.hv2-hero-still');
        await expect(still).toBeVisible();
        const { avif, webp, selected } = await still.evaluate((image: HTMLImageElement) => ({
          avif: image.closest('picture')?.querySelector<HTMLSourceElement>('source[type="image/avif"]')?.srcset ?? '',
          webp: image.srcset,
          selected: new URL(image.currentSrc).pathname,
        }));
        for (const [format, srcset] of Object.entries({ avif, webp })) {
          const candidates = srcset.split(',').map(candidate => candidate.trim().split(' '));
          expect(candidates.map(([, width]) => width)).toEqual(['480w', '768w', '1024w']);
          const paths = candidates.map(([path]) => path);
          expect(paths.every(path => path.endsWith(`.${format}`))).toBe(true);
          if (format === 'avif') expect(paths).toContain(selected);
        }
        expect(currentImageSources.some((source) => source.includes('/media-responsive/direction-'))).toBe(false);
      } else if (route.hasResponsiveImages) {
        expect(
          currentImageSources.some((source) => source.includes('/media-responsive/')),
          `${route.path} should deliver at least one generated responsive image variant`,
        ).toBe(true);
      }

      expect(runtimeErrors, `${route.path} should not emit browser runtime errors`).toEqual([]);
      expect(imageFailures, `${route.path} should not request broken images`).toEqual([]);
    });
  }

  test('homepage excludes styles specific to other routes', async ({ page }) => {
    await page.goto('/', { waitUntil: 'load' });
    const unexpected = await page.evaluate(() => {
      const css = Array.from(document.styleSheets)
        .filter(sheet => !sheet.href || new URL(sheet.href).origin === location.origin)
        .flatMap(sheet => Array.from(sheet.cssRules, rule => rule.cssText))
        .join('\n');
      // The shared light theme declares the shade. Only the directions hero consumes it.
      return ['.logo-lab', '.team-stories', '.inquiry-config-brief', '.inquiry-config-detached', '--route-bleed', 'var(--directions-phone-early-shade)']
        .filter(marker => css.includes(marker));
    });
    expect(unexpected).toEqual([]);
  });

  test('homepage written-contact CTA reaches the inquiry form', async ({ page }) => {
    await page.goto('/', { waitUntil: 'load' });
    const ctaName = (page.viewportSize()?.width ?? 0) <= 760
      ? 'Обговорити задачу'
      : 'Написати або залишити запит';

    await page
      .locator('main > section')
      .first()
      .getByRole('link', { name: ctaName, exact: true })
      .click();

    await expect(page).toHaveURL(/\/#inquiry$/);
    await expect(page.locator('#inquiry')).toBeVisible();
  });

  test('homepage hero preserves poster-only media preferences', async ({ page }) => {
    await page.goto('/', { waitUntil: 'load' });

    const hero = page.locator('.hero');
    const videos = hero.locator('video.direction-hero-video');
    // HOME v2: phones (≤ 760 px) get a still and no video element at all.
    const expectedVideoCount = (page.viewportSize()?.width ?? 0) <= 760 ? 0 : 5;

    await expect(videos).toHaveCount(expectedVideoCount);
    expect(await videos.evaluateAll((elements) => elements.map((video) => video.getAttribute('src'))))
      .toEqual(Array.from({ length: expectedVideoCount }, () => null));
    await expect(hero.locator('img.direction-hero-poster')).not.toHaveClass(/is-hidden/);
  });

  test('homepage hero remains poster-only when Save-Data is enabled', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
      Object.defineProperty(window.navigator, 'connection', {
        configurable: true,
        value: { saveData: true },
      });
    });
    await page.goto('/', { waitUntil: 'load' });

    const hero = page.locator('.hero');
    const videos = hero.locator('video.direction-hero-video');
    // HOME v2: phones (≤ 760 px) get a still and no video element at all.
    const expectedVideoCount = (page.viewportSize()?.width ?? 0) <= 760 ? 0 : 5;

    await expect(videos).toHaveCount(expectedVideoCount);
    expect(await videos.evaluateAll((elements) => elements.map((video) => video.getAttribute('src'))))
      .toEqual(Array.from({ length: expectedVideoCount }, () => null));
    await expect(hero.locator('img.direction-hero-poster')).not.toHaveClass(/is-hidden/);
  });

  test('homepage hero advances the five-clip montage before a clip can end', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) <= 760, 'Phone and portrait tablet use baked montages.');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/', { waitUntil: 'load' });

    const videos = page.locator('.hero video.direction-hero-video');
    const expectedSources = [
      '/media/about/straight-line-14377591-v4.mp4',
      '/media/about/blueprint-v4.mp4',
      '/media/about/drilling-29913842-v4.mp4',
      '/media/about/welding-v4.mp4',
      '/media/about/structure-v4.mp4',
    ];

    await expect.poll(
      () => videos.evaluateAll((elements) => elements.map((video) => video.getAttribute('src'))),
      { timeout: 10_000 },
    ).toEqual(expectedSources);
    expect(
      await videos.evaluateAll((elements) => elements.map((video) => getComputedStyle(video).position)),
    ).toEqual(['absolute', 'absolute', 'absolute', 'absolute', 'absolute']);
    expect(
      await videos.evaluateAll((elements) => elements.map((video) => getComputedStyle(video).transitionDuration)),
    ).toEqual(['0.8s', '0.8s', '0.8s', '0.8s', '0.8s']);
    expect(
      await page.locator('.hero').evaluate((hero) => ({
        grid: getComputedStyle(hero.querySelector('.hero-grid') as Element).zIndex,
        layout: getComputedStyle(hero.querySelector('.hero-layout') as Element).zIndex,
        media: getComputedStyle(hero.querySelector('.hero-media') as Element).zIndex,
        shade: getComputedStyle(hero.querySelector('.hero-shade') as Element).zIndex,
      })),
    // .hero-media is deliberately not a stacking context (z-index auto): the pause control inside it (z-index 3)
    // must rise above .hero-layout. The clips (z-index 1) still paint beneath the shade and grid, which share
    // z-index 1 but come later in the DOM.
    ).toEqual({ grid: '1', layout: '2', media: 'auto', shade: '1' });
    await expect.poll(
      () => videos.nth(1).evaluate((video) => video.classList.contains('is-active')),
      { timeout: 10_000 },
    ).toBe(true);

    const firstClip = await videos.first().evaluate((element) => {
      const video = element as HTMLVideoElement;
      return { currentTime: video.currentTime, duration: video.duration, ended: video.ended };
    });

    expect(firstClip.ended).toBe(false);
    expect(firstClip.currentTime).toBeLessThan(firstClip.duration);
    expect(await videos.evaluateAll((elements) => elements.map((video) => (video as HTMLVideoElement).loop))).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  test('about hero advances the requested five-clip sequence before a clip can end', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) <= 760, 'Phones use the dedicated portrait montage.');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/pro-nas', { waitUntil: 'load' });

    const videos = page.locator('.about-subhero video.direction-hero-video');
    const expectedSources = [
      '/media/about/about-precision-9617516-v3.mp4',
      '/media/about/about-floor-plan-8725798-v3.mp4',
      '/media/about/about-grinder-14488798-v3.mp4',
      '/media/about/about-welding-20507417-v3.mp4',
      '/media/about/about-structure-40721-v3.mp4',
    ];

    await expect(videos).toHaveCount(5);
    await expect.poll(
      () => videos.evaluateAll((elements) => elements.map((video) => video.getAttribute('src'))),
      { timeout: 10_000 },
    ).toEqual(expectedSources);
    expect(
      await videos.evaluateAll((elements) => elements.map((video) => getComputedStyle(video).transitionDuration)),
    ).toEqual(['1.1s', '1.1s', '1.1s', '1.1s', '1.1s']);
    expect(
      await page.locator('.about-subhero').evaluate((hero) => ({
        grid: getComputedStyle(hero.querySelector('.subhero-grid') as Element).zIndex,
        layout: getComputedStyle(hero.querySelector('.subhero-layout') as Element).zIndex,
        overlay: getComputedStyle(hero.querySelector('.subhero-overlay') as Element).zIndex,
        video: getComputedStyle(hero.querySelector('.direction-hero-video') as Element).zIndex,
      })),
    ).toEqual({ grid: '1', layout: '2', overlay: '1', video: '1' });
    await expect.poll(
      () => videos.nth(1).evaluate((video) => video.classList.contains('is-active')),
      { timeout: 10_000 },
    ).toBe(true);

    const firstClip = await videos.first().evaluate((element) => {
      const video = element as HTMLVideoElement;
      return { currentTime: video.currentTime, duration: video.duration, ended: video.ended };
    });

    expect(firstClip.ended).toBe(false);
    expect(firstClip.currentTime).toBeLessThan(firstClip.duration);
    expect(await videos.evaluateAll((elements) => elements.map((video) => (video as HTMLVideoElement).loop))).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
    await expect.poll(
      () => videos.evaluateAll((elements) => elements.map((element) => {
        const video = element as HTMLVideoElement;
        return {
          duration: Number(video.duration.toFixed(1)),
          height: video.videoHeight,
          width: video.videoWidth,
        };
      })),
      { timeout: 20_000 },
    // 4.8 s of footage each, slowed to 0.85 in the file: 169 frames at 30 fps = 5.63 s
    ).toEqual(Array.from({ length: 5 }, () => ({ duration: 5.6, height: 720, width: 1280 })));
  });

  test('about hero preserves poster-only reduced-motion preferences', async ({ page }) => {
    await page.goto('/pro-nas', { waitUntil: 'load' });

    const hero = page.locator('.about-subhero');
    const videos = hero.locator('video.direction-hero-video');
    const expectedVideoCount = (page.viewportSize()?.width ?? 0) <= 600 ? 0 : 5;

    await expect(videos).toHaveCount(expectedVideoCount);
    expect(await videos.evaluateAll((elements) => elements.map((video) => video.getAttribute('src'))))
      .toEqual(Array.from({ length: expectedVideoCount }, () => null));
    await expect(hero.locator('img.direction-hero-poster')).not.toHaveClass(/is-hidden/);
  });

  test('about hero remains poster-only when Save-Data is enabled', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
      Object.defineProperty(window.navigator, 'connection', {
        configurable: true,
        value: { saveData: true },
      });
    });
    await page.goto('/pro-nas', { waitUntil: 'load' });

    const hero = page.locator('.about-subhero');
    const videos = hero.locator('video.direction-hero-video');
    const expectedVideoCount = (page.viewportSize()?.width ?? 0) <= 600 ? 0 : 5;

    await expect(videos).toHaveCount(expectedVideoCount);
    expect(await videos.evaluateAll((elements) => elements.map((video) => video.getAttribute('src'))))
      .toEqual(Array.from({ length: expectedVideoCount }, () => null));
    await expect(hero.locator('img.direction-hero-poster')).not.toHaveClass(/is-hidden/);
  });

  test('about hero uses one still on phones, never the video', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) > 600, 'Phone hero test.');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/pro-nas', { waitUntil: 'load' });

    const hero = page.locator('.about-subhero');
    await expect(hero.locator('video')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Пауза відео' })).toHaveCount(0);
    const still = hero.locator('img.about-hero-still');
    await expect(still).toBeVisible();
    await expect.poll(() => still.evaluate((element) => (element as HTMLImageElement).currentSrc), { timeout: 10_000 })
      .toContain('/media/about/about-planning-photo-v1-');
    // The still is decorative for a screen reader (no alt), but a sighted visitor is told it is an illustration.
    // The people-free candidate preserves the provenance decision of 20.10 (OD-PX-12 A; PDO-04). The stamp sits in the first screen,
    // under the compact header, clear of the crumbs and the title
    await expect(still).toHaveAttribute('alt', '');
    const stamp = hero.locator('.about-hero-provenance');
    await expect(stamp).toBeVisible();
    await expect(stamp).toHaveText('Ілюстрація');
    const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!;
    const [stampBox, headerBox, crumbsBox, titleBox] = await Promise.all(['.about-subhero .about-hero-provenance', '.site-header', '.about-subhero .breadcrumb', '.about-subhero h1'].map(box));
    const viewport = page.viewportSize()!;
    expect(stampBox.y).toBeGreaterThanOrEqual(headerBox.y + headerBox.height);
    expect(stampBox.y + stampBox.height).toBeLessThanOrEqual(viewport.height);
    expect(stampBox.x + stampBox.width).toBeLessThanOrEqual(viewport.width);
    for (const other of [crumbsBox, titleBox]) {
      const apart = stampBox.y + stampBox.height <= other.y || other.y + other.height <= stampBox.y || stampBox.x + stampBox.width <= other.x || other.x + other.width <= stampBox.x;
      expect(apart).toBe(true);
    }
  });

  test('about hero stamp belongs to the phone still only', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) <= 600, 'Wider than the phone still.');
    await page.goto('/pro-nas', { waitUntil: 'load' });
    // The footage above 600 px has its own media policy (review 18.10, PDO-39), so the phone still's stamp stays hidden
    await expect(page.locator('.about-subhero .about-hero-provenance')).toBeHidden();
  });

  test('about hero switches between portrait tablet and landscape media', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'Desktop browser viewport test.');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/pro-nas', { waitUntil: 'load' });

    const videos = page.locator('.about-subhero video.direction-hero-video');

    await expect(videos).toHaveCount(1);
    await expect.poll(() => videos.first().getAttribute('src'), { timeout: 10_000 })
      .toBe('/media/about/about-tablet-montage-v2.mp4');
    await expect.poll(
      () => videos.first().evaluate((element) => ({
        duration: Number((element as HTMLVideoElement).duration.toFixed(1)),
        height: (element as HTMLVideoElement).videoHeight,
        width: (element as HTMLVideoElement).videoWidth,
      })),
      { timeout: 10_000 },
    ).toEqual({ duration: 10.1, height: 960, width: 720 });
    expect(await videos.first().evaluate((element) => (element as HTMLVideoElement).loop)).toBe(true);

    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(videos).toHaveCount(5);
    await expect.poll(
      () => videos.evaluateAll((elements) => elements.map((video) => video.getAttribute('src'))),
      { timeout: 10_000 },
    ).toEqual([
      '/media/about/about-precision-9617516-v3.mp4',
      '/media/about/about-floor-plan-8725798-v3.mp4',
      '/media/about/about-grinder-14488798-v3.mp4',
      '/media/about/about-welding-20507417-v3.mp4',
      '/media/about/about-structure-40721-v3.mp4',
    ]);
  });

  test('homepage hero uses the selected frame photo on phones, never the video', async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) > 600, 'Phone hero test.');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/', { waitUntil: 'load' });

    const hero = page.locator('.hero');
    await expect(hero.locator('video')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Пауза відео' })).toHaveCount(0);
    const still = hero.locator('img.hv2-hero-still');
    await expect(still).toBeVisible();
    await expect.poll(() => still.evaluate((element) => (element as HTMLImageElement).currentSrc), { timeout: 10_000 })
      .toContain('/media/home-v2/concepts/hero-frame-photo-v1-');
    // It is a concept image, so it says so.
    await expect(hero.locator('.hv2-hero-provenance')).toHaveText('Ілюстрація');
  });

  test('homepage hero switches between portrait tablet and landscape media', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'Desktop browser viewport test.');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/', { waitUntil: 'load' });

    const videos = page.locator('.hero video.direction-hero-video');

    await expect(videos).toHaveCount(1);
    await expect.poll(() => videos.first().getAttribute('src'), { timeout: 10_000 })
      .toBe('/media/about/home-tablet-montage-v3.mp4');
    await expect.poll(
      () => videos.first().evaluate((element) => ({
        height: (element as HTMLVideoElement).videoHeight,
        width: (element as HTMLVideoElement).videoWidth,
      })),
      { timeout: 10_000 },
    ).toEqual({ height: 960, width: 720 });
    expect(await videos.first().evaluate((element) => (element as HTMLVideoElement).loop)).toBe(true);

    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(videos).toHaveCount(5);
    await expect.poll(
      () => videos.evaluateAll((elements) => elements.map((video) => video.getAttribute('src'))),
      { timeout: 10_000 },
    ).toEqual([
      '/media/about/straight-line-14377591-v4.mp4',
      '/media/about/blueprint-v4.mp4',
      '/media/about/drilling-29913842-v4.mp4',
      '/media/about/welding-v4.mp4',
      '/media/about/structure-v4.mp4',
    ]);
  });

  test('directions page links to every direction route', async ({ page }) => {
    const directionPaths = [
      '/angary',
      '/zernoskhovyshcha',
      '/metalokonstruktsii',
      '/betonni-roboty',
      '/pokrivelni-roboty',
    ];

    await page.goto('/napryamky', { waitUntil: 'load' });

    for (const path of directionPaths) {
      await expect(page.locator(`main a[href="${path}"]`).first()).toBeVisible();
    }
  });

  // A page without its own Open Graph block inherits the home page's (layout.tsx): a shared link then previews as the
  // home page while the canonical names the page itself.
  test('every public page is shared under its own canonical URL', async ({ page }) => {
    for (const route of publicRoutes) {
      await page.goto(route.path, { waitUntil: 'load' });
      const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
      const ogUrl = await page.locator('meta[property="og:url"]').getAttribute('content');

      expect(canonical, `${route.path} canonical`).toBeTruthy();
      expect(new URL(ogUrl ?? '', page.url()).href, `${route.path} og:url`).toBe(new URL(canonical ?? '', page.url()).href);
    }
  });

  // The 404 is not a page to share, but a broken link still gets pasted: inherited, its card said the home page's
  // title and og:url.
  test('the 404 describes itself, not the home page, to search and to a shared link', async ({ page }) => {
    await page.goto('/tse-ne-isnuie', { waitUntil: 'load' });
    const meta = (selector: string) => page.locator(selector).getAttribute('content');

    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
    await expect(page.locator('meta[property="og:url"]')).toHaveCount(0);
    expect(await meta('meta[property="og:title"]')).toBe(await page.title());
    expect(await meta('meta[name="twitter:title"]')).toBe(await page.title());
    expect(await meta('meta[name="description"]')).toBe(await page.locator('.not-found-lead').textContent());
  });

  // Heading parts set as display:block spans with nothing between them are apart only on screen: a reader that does
  // not apply CSS — a crawler reading the HTML, a link preview — joins them into one word (/napryamky «фундаментудо»,
  // /pro-nas «відповідаємосвоїми»). It does break at <br> and at block tags, so read the heading that way and compare it
  // with innerText, which follows the layout.
  test('every heading reads the same words without CSS as on screen', async ({ page }) => {
    const glued: string[] = [];
    for (const route of publicRoutes) {
      await page.goto(route.path, { waitUntil: 'load' });
      const found = await page.locator('main h1, main h2, main h3').evaluateAll((headings) => {
        const inline = new Set(['A', 'ABBR', 'B', 'CODE', 'EM', 'I', 'MARK', 'S', 'SMALL', 'SPAN', 'STRONG', 'SUB', 'SUP', 'TIME', 'U']);
        const words = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();
        const withoutCss = (node: Node): string => {
          if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
          if (!(node instanceof Element)) return '';
          if (node.tagName === 'BR') return ' ';
          const inner = Array.from(node.childNodes, withoutCss).join('');
          return inline.has(node.tagName) ? inner : ` ${inner} `;
        };
        return headings.flatMap((heading) => {
          const shown = words((heading as HTMLElement).innerText);
          const read = words(withoutCss(heading));
          return shown === read ? [] : [`«${read}» vs on screen «${shown}»`];
        });
      });
      glued.push(...found.map((line) => `${route.path}: ${line}`));
    }
    expect(glued).toEqual([]);
  });

  // The business node is the one LocalBusiness on the site: Google expects an address on it. The city only, as
  // geographyShort says on every page; no street (company.ts). A service is named by its name, not the hero sentence.
  test('structured data: the business has its city, each service its own name', async ({ page }) => {
    const nodes = async (path: string) => {
      await page.goto(path, { waitUntil: 'load' });
      const scripts = await page.locator('script[type="application/ld+json"]').allTextContents();
      return scripts.map((json) => JSON.parse(json) as Record<string, unknown>);
    };

    const business = (await nodes('/')).find((node) => node['@type'] === 'HomeAndConstructionBusiness');
    expect(business?.address).toEqual({
      '@type': 'PostalAddress',
      addressLocality: 'Дніпро',
      addressRegion: 'Дніпропетровська область',
      addressCountry: 'UA',
    });

    for (const direction of directions) {
      const service = (await nodes(direction.href)).find((node) => node['@type'] === 'Service');
      expect(service?.name, direction.href).toBe(direction.serviceTitle);
      expect(service?.serviceType, direction.href).toBe(direction.serviceTitle);
    }
  });

  // A renamed section id leaves every link to it landing at the top of the page with no error anywhere
  // (/napryamky kept /yak-pratsyuiemo#formaty after /yak v2 renamed the section to #obsiah), and the header's
  // page-relative «Контакти» (#inquiry) needs a target on every page, the 404 included.
  test('every in-site link with a fragment lands on an element that exists', async ({ page }) => {
    const targets = new Map<string, Set<string>>();

    for (const path of [...publicRoutes.map((route) => route.path), '/tse-ne-isnuie']) {
      await page.goto(path, { waitUntil: 'load' });
      const origin = new URL(page.url()).origin;
      const hrefs = await page.locator('a[href*="#"]').evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));

      for (const href of hrefs) {
        const url = new URL(href);
        if (url.origin !== origin || url.hash.length < 2) continue;
        const ids = targets.get(url.pathname) ?? new Set<string>();
        ids.add(decodeURIComponent(url.hash.slice(1)));
        targets.set(url.pathname, ids);
      }
    }

    expect(targets.size).toBeGreaterThan(1);
    for (const [path, ids] of targets) {
      await page.goto(path, { waitUntil: 'load' });
      for (const id of ids) {
        await expect(page.locator(`[id="${id}"]`), `${path}#${id}`).toHaveCount(1);
      }
    }
  });
});
