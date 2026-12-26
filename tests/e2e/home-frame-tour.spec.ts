import { expect, test } from '@playwright/test';

// HOME's frame tour (HomeFrameTour.tsx) and the row of direction cards (home-v2.css), owner 02.11: the tour is /angary's own
// drawing, comes only as the visitor nears it, says it is an example, and the computer's row keeps every direction reachable.

test('the tour is not fetched on the first screen and plays by itself as it comes into view', async ({ page, isMobile }) => {
  const tourFiles: string[] = [];
  const inquiryFiles: string[] = [];
  page.on('request', (request) => {
    if (/\/(HangarInquiryContext|InquiryAttachmentProvider)-[^/]+\.js/.test(request.url())) inquiryFiles.push(request.url());
  });
  page.on('request', (request) => { if (/\/(HomeFrameTour|FrameTour)-[^/]+\.js/.test(request.url())) tourFiles.push(request.url()); });
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('.hv2-frame-slot')?.hasAttribute('data-armed'));
  expect(tourFiles, 'nothing of the tour on the first screen').toHaveLength(0);

  await page.locator('.hv2-frame-slot').scrollIntoViewIfNeeded();
  const tour = page.locator('.hv2-frame-tour');
  await expect(tour).toBeVisible();
  await expect(tour).toHaveAttribute('data-touring', 'true', { timeout: 6000 });
  await expect(page.locator('.hv2-frame-stamp')).toContainText('Приклад');
  await expect(page.locator('.hv2-frame-steps button')).toHaveCount(5);
  expect(inquiryFiles).toEqual([]);
  const timings = await tour.evaluate((element) => [document.documentElement, element].map((node) => {
    const style = getComputedStyle(node);
    return ['--ft-for-step-light', '--dn-for-camera'].map((name) => Boolean(style.getPropertyValue(name)));
  }));
  expect(timings).toEqual([[false, false], [true, true]]);
  expect(isMobile || (await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 1).toBe(true);
});

// The tour comes in with its control, not a frame later: the control (44 px) came in after the tour's first paint and the
// step's words under it dropped 62 px, a layout shift on screen (CI, Linux, 22.11: home-proof-contour.spec.ts:2173). And
// the control's words change as it plays by itself («Показати по черзі» → «Зупинити показ»): its icon stays put.
// Neither depends on a slow machine: the tour's insertion is read in the very mutation batch that puts it in the page.
test('the tour comes in with its control in place, and the control\'s icon stays put as the tour starts', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the same component; the desktop row is the one measured');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    const seen: { control: boolean | null } = { control: null };
    Object.assign(window, { tourArrival: seen });
    new MutationObserver((records) => {
      if (seen.control !== null) return;
      for (const record of records) for (const node of record.addedNodes) {
        const tour = node instanceof Element ? (node.matches('.hv2-frame-tour') ? node : node.querySelector('.hv2-frame-tour')) : null;
        if (tour) { seen.control = Boolean(tour.querySelector('.hv2-frame-side > .dn-control')); return; }
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/', { waitUntil: 'load' });
  await page.locator('.hv2-frame-slot').scrollIntoViewIfNeeded();
  const tour = page.locator('.hv2-frame-tour');
  await expect(tour).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { tourArrival: { control: boolean | null } }).tourArrival.control), 'the control was in the tour as it came in').toBe(true);

  const icon = page.locator('.hv2-frame-side .dn-control-icon');
  const left = () => icon.evaluate((element) => element.getBoundingClientRect().left);
  const label = page.locator('.hv2-frame-side .dn-control-label');
  // Both words, however the timing falls: playing by itself, then paused by the control
  await expect(tour).toHaveAttribute('data-touring', 'true', { timeout: 6000 });
  await expect(label).toHaveText('Зупинити показ');
  const playing = await left();
  await page.locator('.hv2-frame-side .dn-control').click();
  await expect(label).toHaveText('Показати по черзі');
  expect(Math.abs((await left()) - playing), 'the icon did not move with its words').toBeLessThanOrEqual(0.5);
});

test('with reduced motion the tour stands still and a step switches at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/', { waitUntil: 'load' });
  await page.locator('.hv2-frame-slot').scrollIntoViewIfNeeded();
  const tour = page.locator('.hv2-frame-tour');
  await expect(tour).toBeVisible();
  await expect(tour).not.toHaveAttribute('data-touring', 'true');
  const steps = page.locator('.hv2-frame-steps button');
  const snow = tour.locator('.ft-load[data-load="snow"]');
  const wind = tour.locator('.ft-load[data-load="wind"]');
  await expect(tour.locator('.ft-load')).toHaveCount(2);
  await expect(tour.locator('.ft-load path')).toHaveCount(0);
  await steps.nth(2).click();
  await expect(tour).toHaveAttribute('data-step', '3');
  await expect(tour.locator('.ft-load path')).toHaveCount(0);

  // A direct jump must draw wind without constructing snow. Keep it mounted when switching away.
  await steps.nth(4).click();
  await expect(wind.locator('.ft-ghost')).toHaveCount(1);
  await expect(wind).toHaveCSS('opacity', '1');
  await expect(snow.locator('path')).toHaveCount(0);
  await steps.nth(3).click();
  await expect(snow.locator('.ft-arrows').first()).toBeVisible();
  await expect(wind.locator('.ft-ghost')).toHaveCount(1);
  await expect(wind).toHaveCSS('opacity', '0');
  await expect(tour).toHaveAttribute('data-step', '4');
  await expect(page.locator('.hv2-frame-text p[aria-live]')).toContainText('Сніг');
});

// Above the sheet: a tour that came in with another height moved it under a visitor who arrived at it by a link
for (const viewport of [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1200, height: 800 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
  test(`at ${viewport.width}px the tour takes exactly the room kept for it`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/', { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('.hv2-frame-slot')?.hasAttribute('data-armed'));
    const sheetTop = () => page.locator('#real-object').evaluate((sheet) => sheet.getBoundingClientRect().top + window.scrollY);
    const slotHeight = () => page.locator('.hv2-frame-slot').evaluate((slot) => slot.getBoundingClientRect().height);
    const before = { top: await sheetTop(), height: await slotHeight() };
    await page.locator('.hv2-frame-slot').scrollIntoViewIfNeeded();
    await expect(page.locator('.hv2-frame-tour')).toBeVisible();
    expect(await slotHeight()).toBeCloseTo(before.height, 0);
    expect(await sheetTop()).toBeCloseTo(before.top, 0);
    // …and it fits that room: nothing of the tour hangs out of it
    const overflow = await page.locator('.hv2-frame-slot').evaluate((slot) => {
      const bottom = slot.getBoundingClientRect().bottom;
      return Math.max(...[...slot.querySelectorAll('.hv2-frame-picture, .hv2-frame-side, .hv2-frame-text, .hv2-frame-stamp')].map((part) => part.getBoundingClientRect().bottom)) - bottom;
    });
    expect(overflow).toBeLessThanOrEqual(1);
  });
}

// An engine that paints a line of text glyph by glyph laid each glyph's stroke over the one before: «12 м» read «:2 м» in
// the owner's browser, never in Chromium, so this pins the cause: the words carry no stroke, their halo is its own text
test('the drawing\'s words carry no stroke of their own', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/', { waitUntil: 'load' });
  await page.locator('.hv2-frame-slot').scrollIntoViewIfNeeded();
  await expect(page.locator('.hv2-frame-tour')).toBeVisible();
  const strokes = await page.locator('.hv2-frame-tour').locator('.ft-letter, .ft-tag').evaluateAll((words) => [...new Set(words.map((word) => getComputedStyle(word).stroke))]);
  expect(strokes).toEqual(['none']);
  await expect(page.locator('.hv2-frame-tour .ft-dim-halo')).toHaveCount(await page.locator('.hv2-frame-tour .ft-dim-text').count());
});

// 10.11: the room used to come at hydration ([data-armed]), so a visitor who had scrolled on before it — a slow phone —
// saw the sheet and all under it jump by the slot's height (CLS 0.46 at 1440, 0.99 on a Pixel 7, production)
test('with script the room and its label are there from the first paint, before the page’s code runs', async ({ page }) => {
  await page.route(/\/_next\/static\/chunks\/.*\.js(?:\?|$)/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await route.continue();
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const room = () => page.evaluate(() => ({
    armed: document.querySelector('.hv2-frame-slot')!.hasAttribute('data-armed'),
    height: Math.round(document.querySelector('.hv2-frame-slot')!.getBoundingClientRect().height),
    label: getComputedStyle(document.querySelector('.hv2-frame-label')!).display,
    sheet: Math.round(document.querySelector('#real-object')!.getBoundingClientRect().top + window.scrollY),
  }));
  const early = await room();
  expect(early.armed, 'the page has not hydrated yet').toBe(false);
  expect(early.height).toBeGreaterThan(200);
  expect(early.label).toBe('block');
  await page.waitForFunction(() => document.querySelector('.hv2-frame-slot')?.hasAttribute('data-armed'), undefined, { timeout: 20_000 });
  const hydrated = await room();
  expect(hydrated.height).toBe(early.height);
  expect(hydrated.sheet).toBe(early.sheet);
});

test('without script the block reads on and leaves no empty room for the tour', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/', { waitUntil: 'load' });
  expect(await page.locator('.hv2-frame-slot').evaluate((slot) => (slot as HTMLElement).offsetHeight)).toBe(0);
  await expect(page.locator('#real-object')).toBeVisible();
  await context.close();
});

test('the row of cards opens the one the keyboard reaches', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a computer\'s row; a phone has the index of sheets');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'load' });
  const cards = page.locator('.hv2-directions .direction-card');
  await expect(cards).toHaveCount(5);
  await cards.nth(3).focus();
  await expect.poll(() => cards.evaluateAll((all) => all.map((card) => Math.round(card.getBoundingClientRect().width)).indexOf(Math.max(...all.map((card) => Math.round(card.getBoundingClientRect().width)))))).toBe(3);
  await expect(cards.nth(3).locator('small')).toBeVisible();
});
