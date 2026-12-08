import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { stubTurnstile } from './turnstile.helpers';

const viewports = [
  { name: 'mobile-375', width: 375, height: 812 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'desktop-1440', width: 1440, height: 900 },
] as const;

async function preparePage(page: Page, path: string) {
  await page.route(/\.mp4(?:\?|$)/, (route) => route.abort());
  // Screenshots must not depend on live Cloudflare; the stub renders nothing until a challenge.
  await stubTurnstile(page);
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });

  const response = await page.goto(path, { waitUntil: 'load' });
  expect(response?.status()).toBe(200);

  // These client-only state changes prove the interactive tree has hydrated.
  const essentialCookiesButton = page.getByRole('button', { name: 'Лише необхідні', exact: true });
  await expect(essentialCookiesButton).toBeVisible({ timeout: 10_000 });
  await essentialCookiesButton.click();

  // The form's own state proves it hydrated too — where it shows. Phones and tablets fold it behind «Залишити запит»
  // (ConversationFormToggle, UX pass 2026-10) and the shots record that default: unfolding it here timed every shot out
  // on the hidden radios.
  const form = page.locator('form.inquiry-form');
  if (await form.isVisible()) {
    // the reply-method radios, by their group: the comment's hint has a «Telegram» link of its own (W2-04 · PDO-31)
    const contact = form.getByLabel('Контакт', { exact: true });
    await contact.getByText('Telegram', { exact: true }).click();
    await expect(form.getByRole('radio', { name: 'Telegram', exact: true })).toBeChecked();
    await contact.getByText('Дзвінок', { exact: true }).click();
    await expect(form.getByRole('radio', { name: 'Дзвінок', exact: true })).toBeChecked();
    await expect(form.getByRole('button', { name: 'Надіслати запит', exact: true })).toBeVisible();
  } else {
    await expect(page.locator('#inquiry .conversation-form-toggle')).toBeVisible();
  }

  await page.addStyleTag({
    content: `
      *, *::before, *::after {
        animation: none !important;
        caret-color: transparent !important;
        transition: none !important;
      }
      html { scroll-behavior: auto !important; }
      .direction-hero-video { display: none !important; }
      .direction-hero-poster { opacity: 1 !important; }
    `,
  });
  await page.evaluate(() => document.fonts.ready);
}

async function expectStableScreenshot(
  locator: Locator,
  name: string,
  { includeSiteChrome = false }: { includeSiteChrome?: boolean } = {},
) {
  if (!includeSiteChrome) {
    await locator.page().addStyleTag({
      content: '.site-header, .skip-link { display: none !important; }',
    });
  }
  await locator.scrollIntoViewIfNeeded();
  await expect(locator).toBeVisible();
  const images = locator.locator('img');
  for (let index = 0; index < await images.count(); index += 1) {
    const image = images.nth(index);
    if (!await image.isVisible()) continue;
    await image.scrollIntoViewIfNeeded();
    await image.evaluate(async (element) => {
      const htmlImage = element as HTMLImageElement;
      if (!htmlImage.complete) {
        await new Promise<void>((resolve) => {
          htmlImage.addEventListener('load', () => resolve(), { once: true });
          htmlImage.addEventListener('error', () => resolve(), { once: true });
        });
      }
      await htmlImage.decode().catch(() => undefined);
    });
  }

  // A screenshot records the default state. preparePage's last click leaves the pointer mid-page, where cards and links
  // react to hover, so park it at the page's edge (outside every shell); a hover or focus shot requests that state itself.
  await locator.page().mouse.move(0, 0);
  await expect(locator).toHaveScreenshot(name, {
    animations: 'disabled',
    caret: 'hide',
    maxDiffPixelRatio: 0.02,
    scale: 'css',
    threshold: 0.25,
  });
}

for (const viewport of viewports) {
  test.describe(viewport.name, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('homepage hero', async ({ page }) => {
      await preparePage(page, '/');
      await expectStableScreenshot(
        page.locator('.hero'),
        `homepage-hero-${viewport.name}.png`,
        { includeSiteChrome: true },
      );
    });

    test('homepage directions grid', async ({ page }) => {
      await preparePage(page, '/');
      await expectStableScreenshot(
        page.locator('.directions > .shell'),
        `homepage-directions-${viewport.name}.png`,
      );
    });

    // HOME v2: the real object (one sheet: the photo and its contour, 04.10), its facts and the two roles.
    test('homepage real object', async ({ page }) => {
      await preparePage(page, '/');
      await expectStableScreenshot(page.locator('#real-object'), `homepage-real-object-${viewport.name}.png`);
    });

    test('homepage inquiry form', async ({ page }, testInfo) => {
      await preparePage(page, '/');
      try {
        await expectStableScreenshot(
          page.locator('#inquiry .conversation-grid'),
          `homepage-inquiry-${viewport.name}.png`,
        );
      } catch (error) {
        if (process.env.GITHUB_ACTIONS === 'true' && viewport.name === 'tablet-768' && testInfo.retry === 0) {
          const snapshot = await readFile(testInfo.outputPath('homepage-inquiry-tablet-768-actual.png'));
          const chunks = snapshot.toString('base64').match(/.{1,2048}/g)!;
          console.log(`PR340_PNG_SHA256 ${createHash('sha256').update(snapshot).digest('hex')} ${chunks.length}`);
          chunks.forEach((chunk, index) => console.log(`PR340_PNG_PART ${index} ${chunk}`));
        }
        throw error;
      }
    });

    test('directions hub list', async ({ page }) => {
      await preparePage(page, '/napryamky');
      await expectStableScreenshot(
        page.locator('main > section.page-section > .shell').first(),
        `directions-hub-${viewport.name}.png`,
      );
    });

    test('representative direction cost', async ({ page }) => {
      // /angary now has its own editorial architecture; keep cost coverage on a
      // representative direction page that still renders the shared cost section.
      await preparePage(page, '/betonni-roboty');
      await expectStableScreenshot(
        page.locator('.cost-section > .shell'),
        `direction-cost-${viewport.name}.png`,
      );
    });

    test('representative direction FAQ', async ({ page }) => {
      await preparePage(page, '/angary');
      await expectStableScreenshot(
        page.locator('.faq-section > .shell'),
        `direction-faq-${viewport.name}.png`,
      );
    });

    // /yak-pratsyuiemo v2: the four zones that carry the page's meaning.
    for (const [name, selector] of [
      ['process-route', '#etapy > .shell'],
      ['process-scope', '#obsiah > .shell'],
      ['process-responsibility', '#vidpovidalnist > .shell'],
      ['process-terms', '#koshtorys > .shell'],
    ] as const) {
      test(`process page — ${name}`, async ({ page }) => {
        await preparePage(page, '/yak-pratsyuiemo');
        await expectStableScreenshot(page.locator(selector), `${name}-${viewport.name}.png`);
      });
    }
  });
}
