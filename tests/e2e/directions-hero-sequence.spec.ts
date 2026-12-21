import { expect, test, type Page } from '@playwright/test';

const sequenceNames = [
  'angary',
  'zernoskhovyshcha',
  'metalokonstruktsii',
  'betonni-roboty',
  'pokrivelni-roboty',
];

// Which art a slide is wired to: its src, or — the server's System picture has no src (MD-01) — its daylight landscape
// source; null while the slide has no source at all
function attachedArt(images: Element[]) {
  return images.map((image) => image.getAttribute('src')
    ?? image.parentElement?.querySelector('source:not([data-dark]):not([media])')?.getAttribute('srcset')?.split(' ')[0]
    ?? null);
}

test('directions static hero sequence crossfades in the approved order without video', async ({ page }) => {
  const mediaRequests: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'media' || /directions-montage\.mp4/i.test(request.url())) {
      mediaRequests.push(request.url());
    }
  });

  await page.clock.install();
  await page.goto('/napryamky', { waitUntil: 'load' });
  const hero = page.locator('.directions-subhero');
  // Deferred loading starts after hydration, which can take longer than the old 2 s
  // source assertion under parallel load. Freeze only once the real carousel is ready.
  await expect(hero.getByRole('button', { name: 'Пауза показу напрямів', exact: true })).toBeVisible();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  const frames = hero.locator('img.directions-hero-sequence-image');
  await expect(frames).toHaveCount(5);
  await expect(hero.locator('video')).toHaveCount(0);

  await expect.poll(
    () => frames.evaluateAll((images) => images.map((image) => image.classList.contains('is-active'))),
    { timeout: 2_000 },
  ).toEqual([true, false, false, false, false]);

  // Progressive loading, one slide ahead of whatever's active — not all 5 at once. Only the
  // active slide (0) and the next one up (1) should have a real source this early.
  await expect.poll(
    () => frames.evaluateAll(attachedArt),
    { timeout: 2_000 },
  ).toEqual([
    expect.stringContaining(`directions-sequence-daylight-${sequenceNames[0]}`),
    expect.stringContaining(`directions-sequence-daylight-${sequenceNames[1]}`),
    null,
    null,
    null,
  ]);

  // Advance one complete slide interval without depending on the machine's speed.
  await page.clock.fastForward(6000);
  await expect.poll(
    () => frames.evaluateAll((images) => images.map((image) => image.classList.contains('is-active'))),
  ).toEqual([false, true, false, false, false]);

  // By the time slide 1 becomes active, slide 2 should already be unlocked one step ahead of
  // it (same monotonic rule) — slides 3/4 still shouldn't have loaded yet.
  await expect.poll(
    () => frames.evaluateAll(attachedArt),
  ).toEqual([
    expect.stringContaining(`directions-sequence-daylight-${sequenceNames[0]}`),
    expect.stringContaining(`directions-sequence-daylight-${sequenceNames[1]}`),
    expect.stringContaining(`directions-sequence-daylight-${sequenceNames[2]}`),
    null,
    null,
  ]);

  expect(mediaRequests).toEqual([]);
});

test('directions static hero sequence remains on the first image for reduced motion and Save-Data', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    Object.defineProperty(window.navigator, 'connection', {
      configurable: true,
      value: { saveData: true },
    });
  });

  await page.clock.install();
  await page.goto('/napryamky', { waitUntil: 'load' });
  const frames = page.locator('.directions-subhero img.directions-hero-sequence-image');

  // Longer than one 6 s slide on the page's own clock: a sequence that moved would have moved by now
  await page.clock.runFor(7_500);
  expect(await frames.evaluateAll((images) => images.map((image) => image.classList.contains('is-active'))))
    .toEqual([true, false, false, false, false]);
  expect(await frames.evaluateAll(attachedArt))
    .toEqual([
      expect.stringContaining('directions-sequence-daylight-angary'),
      null,
      null,
      null,
      null,
    ]);
});

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
] as const) {
  test(`all five evening slides remain visible and decoded at ${viewport.width}x${viewport.height}`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await page.addInitScript(() => localStorage.setItem('rubikon-theme', 'dark'));
    await page.clock.install();
    await page.goto('/napryamky', { waitUntil: 'load' });
    const hero = page.locator('.directions-subhero');
    await expect(hero.getByRole('button', { name: 'Пауза показу напрямів' })).toBeVisible();
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    const frames = hero.locator('img.directions-hero-sequence-image');

    for (let index = 0; index < sequenceNames.length; index++) {
      const frame = frames.nth(index);
      await expect(frame).toHaveClass(/is-active/);
      await expect(frame).toHaveAttribute('data-art-theme', 'dark');
      await expect.poll(() => frame.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
      const src = await frame.evaluate((node: HTMLImageElement) => node.currentSrc);
      expect(src).toContain(`${viewport.width <= 760 ? 'mobile-directions' : 'direction-hero'}-blue-hour-${sequenceNames[index]}-`);
      expect(src.includes('-portrait-')).toBe(viewport.width > 760 && viewport.width < viewport.height);
      if (index < sequenceNames.length - 1) await page.clock.fastForward(6000);
    }
  });
}

/**
 * Changes the theme through the control a visitor sees, as theme.spec.ts does: the header's switch on a laptop, the
 * phone menu's options on a phone, where the switch is hidden (the phone run waited for the switch until its timeout on
 * every Main Regression since #190).
 */
async function chooseTheme(page: Page, theme: 'light' | 'dark') {
  const toggle = page.getByRole('switch', { name: 'Темна тема' });
  if (await toggle.isVisible()) {
    await toggle.click();
    return;
  }
  const menu = page.locator('.mobile-menu');
  if (!(await menu.evaluate((element) => (element as HTMLDetailsElement).open))) await menu.locator('summary').click();
  await menu.locator('.theme-options').getByLabel(theme === 'dark' ? 'Темна' : 'Світла', { exact: true }).check();
}

test('changing theme while the carousel is paused preserves the slide and pause state', async ({ page }) => {
  await page.goto('/napryamky', { waitUntil: 'load' });
  const hero = page.locator('.directions-subhero');
  const pause = hero.getByRole('button', { name: 'Пауза показу напрямів' });
  await expect(pause).toBeVisible();
  await pause.click();
  const first = hero.locator('img.directions-hero-sequence-image').first();
  await expect(first).toHaveClass(/is-active/);

  for (const [theme, style] of [['dark', 'blue-hour'], ['light', 'daylight']] as const) {
    await chooseTheme(page, theme);
    await expect(first).toHaveAttribute('data-art-theme', theme);
    await expect.poll(() => first.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
    const landscape = theme === 'dark' ? 'direction-hero' : 'directions-sequence';
    const family = page.viewportSize()!.width <= 760 ? 'mobile-directions' : landscape;
    expect(await first.evaluate((node: HTMLImageElement) => node.currentSrc)).toContain(`${family}-${style}-angary-`);
    await expect(first).toHaveClass(/is-active/);
    await expect(hero.getByRole('button', { name: 'Відтворити показ напрямів' })).toBeVisible();
  }
});

// Exercise actual decoded images, including later slides: a missing hashed variant or a landscape
// selected on a tall screen otherwise looks like a blank/soft background without any build error.
for (const viewport of [
  { width: 320, height: 568 },
  { width: 375, height: 812 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 820, height: 1180 },
  { width: 844, height: 390 },
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 1366, height: 657 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1080 },
]) {
  test(`all five hero photographs load and fit at ${viewport.width}x${viewport.height}`, async ({ page }, testInfo) => {
    // Five full crossfades and native-size screenshots need more than a single-route budget.
    test.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.clock.install();
    await page.goto('/napryamky', { waitUntil: 'load' });

    const hero = page.locator('.directions-subhero');
    await expect(hero.getByRole('button', { name: 'Пауза показу напрямів', exact: true })).toBeVisible();
    // Let hydration and deferred loading complete first, then freeze between explicit ticks:
    // screenshot encoding must not advance the real-time carousel on slower CI machines.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    const necessaryCookies = page.getByRole('button', { name: 'Лише необхідні', exact: true });
    if (await necessaryCookies.isVisible()) await necessaryCookies.click();
    const frames = hero.locator('img.directions-hero-sequence-image');
    const phone = viewport.width <= 760;
    const portrait = !phone && viewport.width <= 1050 && viewport.height >= viewport.width;

    for (let index = 0; index < sequenceNames.length; index++) {
      const frame = frames.nth(index);
      await expect(frame).toHaveClass(/is-active/);
      await expect.poll(() => frame.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
      await frame.evaluate((image: HTMLImageElement) => image.decode());
      // Loading and the active class alone can pass before the crossfade has painted.
      await expect(frame).toHaveCSS('opacity', '1');
      const source = await frame.evaluate((image: HTMLImageElement) => image.currentSrc);
      expect(source).toContain(`${phone ? 'mobile-directions' : 'directions-sequence'}-daylight-${sequenceNames[index]}-`);
      expect(source.includes('-portrait-')).toBe(portrait);
      expect(source.endsWith('.avif')).toBe(!portrait);
      if (phone) {
        expect(source).toMatch(/-(480|960)w\.[0-9a-f]{8}\.avif$/);
        const image = await frame.evaluate((node: HTMLImageElement) => {
          const box = node.getBoundingClientRect();
          return { sourceRatio: node.naturalWidth / node.naturalHeight, boxRatio: box.width / box.height };
        });
        expect(image.sourceRatio, 'the mobile file preserves its 3:2 window').toBeCloseTo(1.5, 2);
        expect(image.boxRatio, 'each mobile slide displays that full window').toBeCloseTo(1.5, 2);
      }

      const suffix = index === 0 ? '' : `-${sequenceNames[index]}`;
      await page.screenshot({
        path: testInfo.outputPath(`directions-${viewport.width}x${viewport.height}${suffix}.png`),
        animations: 'disabled',
        scale: 'css',
      });
      if (index < sequenceNames.length - 1) await page.clock.fastForward(6000);
    }

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    const heroBox = await hero.boundingBox();
    for (const link of await hero.locator('.directions-hero-actions a:visible').all()) {
      const box = await link.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
      expect(box!.y + box!.height).toBeLessThanOrEqual(heroBox!.y + heroBox!.height);
    }
    const pause = hero.locator('.hero-video-control');
    expect((await pause.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await pause.click();
    await expect(pause).toHaveAccessibleName('Відтворити показ напрямів');
    await page.clock.fastForward(12_000);
    await expect(frames.last()).toHaveClass(/is-active/);
    await pause.press('Space');
    await expect(pause).toHaveAccessibleName('Пауза показу напрямів');
    await page.clock.fastForward(6000);
    await expect(frames.first()).toHaveClass(/is-active/);
  });
}
