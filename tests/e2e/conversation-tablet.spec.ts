import { expect, test } from '@playwright/test';

// The shared closing call is a single column on tablets. Its four steps used to become
// four narrow 2×2 cards with long descriptions; at 761–1180 px they read as four rows.
// Phone disclosure and wide desktop title-block are deliberately unchanged.
for (const width of [768, 820, 1024, 1180]) {
  test(`conversation journey at ${width}px reads as four full-width rows`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile-chromium', 'explicit widths under desktop-chromium');
    await page.setViewportSize({ width, height: 1024 });
    await page.goto('/', { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);

    const steps = page.locator('#inquiry .conversation-journey li');
    await expect(steps).toHaveCount(4);
    const positions = await steps.evaluateAll((nodes) => nodes.map((node) => {
      const number = node.querySelector('.conversation-journey-number')!.getBoundingClientRect();
      const title = node.querySelector('h3')!.getBoundingClientRect();
      const detail = node.querySelector('p')!.getBoundingClientRect();
      const row = node.getBoundingClientRect();
      return { top: row.top, bottom: row.bottom, numberLeft: number.left, titleLeft: title.left, detailLeft: detail.left, detailTop: detail.top };
    }));

    for (let index = 0; index < positions.length; index += 1) {
      const current = positions[index];
      expect(current.titleLeft, 'title follows the step number').toBeGreaterThan(current.numberLeft + 30);
      expect(current.detailLeft, 'description has its own readable column').toBeGreaterThan(current.titleLeft + 120);
      if (index) expect(current.top, 'steps follow vertically, not in two side-by-side cards').toBeGreaterThanOrEqual(positions[index - 1].bottom - 1);
    }

    await expect(page.locator('#inquiry .conversation-form-toggle')).toBeVisible();
    await expect(page.locator('#inquiry .conversation-journey-toggle')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'no horizontal overflow').toBeLessThanOrEqual(1);
  });
}

for (const width of [390, 1440]) {
  test(`conversation journey at ${width}px retains its phone/desktop behavior`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile-chromium', 'explicit widths under desktop-chromium');
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/', { waitUntil: 'load' });
    const list = page.locator('#inquiry .conversation-journey');
    await expect(list.locator('li')).toHaveCount(4);
    if (width === 390) {
      await expect(page.locator('#inquiry .conversation-journey-toggle')).toBeVisible();
      await expect(page.locator('#inquiry .conversation-form-toggle')).toBeVisible();
    } else {
      await expect(page.locator('#inquiry .conversation-journey-toggle')).toBeHidden();
      await expect(page.locator('#inquiry .conversation-form-toggle')).toBeHidden();
    }
  });
}
