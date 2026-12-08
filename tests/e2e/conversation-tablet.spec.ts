import { expect, test } from '@playwright/test';

// Responsive contact composition: narrow tablet = centered editorial list;
// wide tablet = call/form on the left, process on the right, not a long left-only stack.
// The shared block also appears on pages with no journey and must stay one column there.
for (const width of [768, 820, 860, 861, 880, 900, 960, 961, 1024, 1032, 1180]) {
  test(`conversation at ${width}px uses its intended tablet composition`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile-chromium', 'explicit widths under desktop-chromium');
    await page.setViewportSize({ width, height: 1024 });
    await page.goto('/', { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);

    const steps = page.locator('#inquiry .conversation-journey li');
    await expect(steps).toHaveCount(4);
    const result = await page.locator('#inquiry .conversation-grid').evaluate((grid) => {
      const intro = grid.querySelector('.conversation-intro')!.getBoundingClientRect();
      const form = grid.querySelector('.conversation-form-wrap')!.getBoundingClientRect();
      const journey = grid.querySelector('.conversation-journey-wrap')!.getBoundingClientRect();
      const rows = [...grid.querySelectorAll('.conversation-journey li')].map((node) => {
        const box = node.getBoundingClientRect();
        const number = node.querySelector('.conversation-journey-number')!.getBoundingClientRect();
        const title = node.querySelector('h3')!.getBoundingClientRect();
        const detail = node.querySelector('p')!.getBoundingClientRect();
        return { top: box.top, bottom: box.bottom, numberLeft: number.left,
          titleLeft: title.left, titleTop: title.top, titleBottom: title.bottom,
          detailLeft: detail.left, detailTop: detail.top };
      });
      return { grid: grid.getBoundingClientRect().toJSON(),
        intro: intro.toJSON(), form: form.toJSON(), journey: journey.toJSON(), rows };
    });

    for (let index = 0; index < result.rows.length; index += 1) {
      const row = result.rows[index];
      expect(row.titleLeft, 'title is after the step number').toBeGreaterThan(row.numberLeft + 25);
      if (index) expect(row.top, 'steps are sequential rows').toBeGreaterThanOrEqual(result.rows[index - 1].bottom - 1);
      if (width <= 860) {
        expect(row.detailLeft, 'description uses its own wide column on narrow tablets')
          .toBeGreaterThan(row.titleLeft + 100);
      } else {
        expect(Math.abs(row.detailLeft - row.titleLeft), 'description aligns beneath title on wide tablets').toBeLessThanOrEqual(1);
        expect(row.detailTop, 'description follows the title on wide tablets').toBeGreaterThanOrEqual(row.titleBottom - 1);
      }
    }

    if (width <= 860) {
      expect(result.journey.top, 'narrow tablet steps follow form').toBeGreaterThanOrEqual(result.form.bottom - 1);
      expect(result.journey.left, 'narrow tablet steps align to intro').toBeCloseTo(result.intro.left, 0);
    } else {
      expect(result.journey.left, 'wide tablet journey is right of the call').toBeGreaterThan(result.intro.right + 12);
      expect(Math.abs(result.journey.top - result.intro.top), 'columns share the same top edge').toBeLessThanOrEqual(2);
      expect(Math.abs(result.form.left - result.intro.left), 'form stays with the call').toBeLessThanOrEqual(2);
      expect(result.form.right, 'form stays in the left column').toBeLessThanOrEqual(result.intro.right + 2);
    }

    // Both calls to action use the available column width, rather than a 520px
    // fixed-width button floating against a large empty area.
    const sizes = await page.locator('#inquiry').evaluate((section) => {
      const contact = section.querySelector('.conversation-contact')!.getBoundingClientRect();
      const primary = section.querySelector('.conversation-call')!.getBoundingClientRect();
      const formToggle = section.querySelector('.conversation-form-toggle')!.getBoundingClientRect();
      return { contact: contact.width, primary: primary.width, formToggle: formToggle.width };
    });
    expect(Math.abs(sizes.primary - sizes.formToggle), 'phone and form CTAs have matching widths').toBeLessThanOrEqual(2);
    if (width <= 860) expect(sizes.primary, 'narrow tablet CTA uses its available width').toBeGreaterThan(600);

    await expect(page.locator('#inquiry .conversation-form-toggle')).toBeVisible();
    await expect(page.locator('#inquiry .conversation-journey-toggle')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
      'no horizontal overflow').toBeLessThanOrEqual(1);
  });
}

for (const width of [390, 1440]) {
  test(`conversation at ${width}px retains its phone/desktop behavior`, async ({ page }, testInfo) => {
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

test('tablet page without journey remains a single-column inquiry', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'explicit tablet viewport');
  await page.setViewportSize({ width: 1032, height: 1376 });
  await page.goto('/yak-pratsyuiemo', { waitUntil: 'load' });
  await expect(page.locator('#inquiry .conversation-journey')).toHaveCount(0);
  const { intro, form } = await page.locator('#inquiry .conversation-grid').evaluate((grid) => ({
    intro: grid.querySelector('.conversation-intro')!.getBoundingClientRect().toJSON(),
    form: grid.querySelector('.conversation-form-wrap')!.getBoundingClientRect().toJSON(),
  }));
  expect(form.top).toBeGreaterThanOrEqual(intro.bottom - 1);
  expect(Math.abs(form.left - intro.left)).toBeLessThanOrEqual(2);
});

test('on a wide tablet the form still opens without obscuring the process', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'explicit tablet viewport');
  await page.setViewportSize({ width: 1032, height: 1376 });
  await page.goto('/', { waitUntil: 'load' });
  const toggle = page.locator('#inquiry .conversation-form-toggle');
  const journey = page.locator('#inquiry .conversation-journey');
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(page.locator('#inquiry form.inquiry-form')).toBeVisible();
  await expect(journey).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))
    .toBeLessThanOrEqual(1);
});

for (const width of [880, 1032]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`option A at ${width}px is two aligned columns in ${theme} theme`, async ({ page }, testInfo) => {
      test.skip(testInfo.project.name === 'mobile-chromium', 'explicit tablet viewport');
      await page.setViewportSize({ width, height: 1376 });
      // Each test has one deterministic pre-navigation theme selection. Multiple init scripts
      // in a single page would run in unspecified order and could hide real regressions.
      await page.addInitScript((selected) => localStorage.setItem('rubikon-theme', selected), theme);
      await page.goto('/', { waitUntil: 'load' });
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const boxes = await page.locator('#inquiry .conversation-grid').evaluate((grid) => {
        const intro = grid.querySelector('.conversation-intro')!.getBoundingClientRect();
        const journey = grid.querySelector('.conversation-journey-wrap')!.getBoundingClientRect();
        const call = grid.querySelector('.conversation-call')!.getBoundingClientRect();
        const formToggle = grid.querySelector('.conversation-form-toggle')!.getBoundingClientRect();
        return { intro: intro.toJSON(), journey: journey.toJSON(), call: call.toJSON(), formToggle: formToggle.toJSON() };
      });
      expect(boxes.journey.left, `${width}px ${theme}: journey is on the right`).toBeGreaterThan(boxes.intro.right + 12);
      expect(Math.abs(boxes.journey.top - boxes.intro.top)).toBeLessThanOrEqual(2);
      expect(Math.abs(boxes.call.width - boxes.formToggle.width)).toBeLessThanOrEqual(2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    });
  }
}
