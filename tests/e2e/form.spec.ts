import { expect, test, type Locator, type Page } from '@playwright/test';
import { deliveryModel } from '../../app/data/deliveryModel';
import { PRODUCTION_ORIGIN, serveProductionHostLocally } from './production-host.helpers';
import { setTurnstileMode, solveTurnstile, stubTurnstile, turnstileLog } from './turnstile.helpers';

// The consent banner is client-only, so seeing either button proves hydration is complete.
async function acceptOnlyEssentialCookies(page: Page) {
  const essentialCookiesButton = page.getByRole('button', { name: 'Лише необхідні', exact: true });
  await expect(essentialCookiesButton).toBeVisible({ timeout: 10_000 });
  await essentialCookiesButton.click();
}

async function acceptAllCookies(page: Page) {
  const acceptAllButton = page.getByRole('button', { name: 'Прийняти все', exact: true });
  await expect(acceptAllButton).toBeVisible({ timeout: 10_000 });
  await acceptAllButton.click();
}

async function fillInquiryFields(page: Page) {
  const form = page.locator('form.inquiry-form');

  // the reply-method radios, by their group: the comment's hint has a «Telegram» link of its own (W2-04 · PDO-31)
  const contact = form.getByLabel('Контакт', { exact: true });
  await contact.getByText('Telegram', { exact: true }).click();
  await expect(form.getByRole('radio', { name: 'Telegram', exact: true })).toBeChecked();
  await contact.getByText('Дзвінок', { exact: true }).click();
  await expect(form.getByRole('radio', { name: 'Дзвінок', exact: true })).toBeChecked();
  await expect(form.getByRole('button', { name: 'Надіслати запит', exact: true })).toBeVisible();

  await form.getByLabel(/Ваше ім’я/).fill('Іван Петренко');
  await form.getByLabel(/Телефон/).fill('+380671234567');
  await form.getByLabel(/Напрям робіт/).selectOption({ index: 1 });
  await form.getByLabel('Коротко про завдання', { exact: true }).fill('Потрібен виробничий ангар');
  await form.getByLabel(/Погоджуюся на обробку персональних даних/).check();
}

// A saved request is replaced by «Запит надіслано» (08.10, audit F155): sending another one goes through its button,
// which brings the filled fields back
async function sendAnother(page: Page) {
  await page.getByRole('button', { name: 'Виправити номер або надіслати ще один запит', exact: true }).click();
  await expect(page.locator('form.inquiry-form').getByLabel(/Телефон/)).toBeFocused();
}

async function fillValidInquiry(page: Page) {
  await acceptOnlyEssentialCookies(page);
  await fillInquiryFields(page);
}

// The form fetches a Turnstile token before every submit; serve a controlled stub, never live Cloudflare.
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/[^/]*(?:google|doubleclick)[^/]*\//, (route) => route.fulfill({ status: 200, body: '' }));
  await stubTurnstile(page);
});

test.describe('project inquiry form', () => {
  test('shows the saved state after a successful API response', async ({ page }) => {
    let submittedPayload: Record<string, unknown> | undefined;

    await page.route('**/api/leads', async (route) => {
      submittedPayload = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, id: 42, isNew: true }),
      });
    });
    await page.goto('/', { waitUntil: 'load' });
    await fillValidInquiry(page);

    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();

    // what happens next, without the opening request to tell it all again (UX review 2026-10)
    await expect(page.locator('.inquiry-status')).toHaveText(`Дякуємо! Запит надіслано. ${deliveryModel.statements.firstContact.replace(/^[^.!?]*[.!?]\s*/, '')}`);
    expect(submittedPayload).toMatchObject({
      name: 'Іван Петренко',
      phone: '+380671234567',
      contactMethod: 'Дзвінок',
      sourcePage: '/',
      details: {
        comment: 'Потрібен виробничий ангар',
      },
    });
  });

  test('offers the three Delivery Model formats and submits the chosen label', async ({ page }) => {
    let submittedPayload: { details?: { cooperation?: string } } | undefined;
    await page.route('**/api/leads', async (route) => {
      submittedPayload = route.request().postDataJSON() as typeof submittedPayload;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 7, isNew: true }) });
    });
    await page.goto('/', { waitUntil: 'load' });
    await fillValidInquiry(page);

    const form = page.locator('form.inquiry-form');
    await form.getByText('Додати параметри об’єкта', { exact: true }).click();
    // A <select> inside its <label> takes the chosen option into its accessible name, so match the start.
    const cooperation = form.getByLabel(/^Який обсяг робіт вас цікавить\?/);
    await expect(cooperation.locator('option')).toHaveText(['Ще не визначено', ...deliveryModel.formats.map((format) => format.label)]);
    await cooperation.selectOption('Окремий підряд');
    await form.getByRole('button', { name: 'Надіслати запит', exact: true }).click();

    await expect(page.locator('.inquiry-status')).toContainText('Дякуємо!');
    expect(submittedPayload?.details?.cooperation).toBe('Окремий підряд');
  });

  test('shows the short task field immediately and keeps secondary parameters progressive', async ({ page }) => {
    await page.goto('/', { waitUntil: 'load' });
    await acceptOnlyEssentialCookies(page);

    const form = page.locator('form.inquiry-form');
    await expect(form.getByLabel('Коротко про завдання', { exact: true })).toBeVisible();
    await expect(form.getByLabel('Місто або область', { exact: true })).toBeHidden();
    await form.getByText('Додати параметри об’єкта', { exact: true }).click();
    await expect(form.getByLabel('Місто або область', { exact: true })).toBeVisible();
  });

  test('shows the recoverable error state after a failed API response', async ({ page }) => {
    await page.route('**/api/leads', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ ok: false, error: 'server' }),
      });
    });
    await page.goto('/', { waitUntil: 'load' });
    await fillValidInquiry(page);

    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();

    const status = page.locator('.inquiry-status');
    await expect(status).toContainText('Не вдалося підтвердити збереження запиту');
    await expect(status).toHaveClass(/is-error/);
    await expect(status.locator('a[href="tel:+380682614264"]')).toBeVisible();
  });

  test('keeps one submissionId through retries, then rotates it after confirmed success', async ({ page }) => {
    const ids: string[] = [];
    await page.route('**/api/leads', async (route) => {
      ids.push((route.request().postDataJSON() as { submissionId: string }).submissionId);
      const ok = ids.length > 1;
      await route.fulfill({
        status: ok ? 200 : 500,
        contentType: 'application/json',
        body: JSON.stringify(ok ? { ok: true, id: ids.length, isNew: true } : { ok: false, error: 'server' }),
      });
    });
    await page.goto('/', { waitUntil: 'load' });
    await fillValidInquiry(page);
    const submit = page.getByRole('button', { name: 'Надіслати запит', exact: true });

    await submit.click();
    await expect(page.locator('.inquiry-status')).toContainText('Не вдалося');
    await submit.click();
    await expect(page.locator('.inquiry-status')).toContainText('Дякуємо!');
    await sendAnother(page);
    await submit.click();
    await expect.poll(() => ids.length).toBe(3);

    expect(ids[0]).toBe(ids[1]);
    expect(ids[2]).not.toBe(ids[1]);
  });

  test('a double click while one request is in flight sends one lead', async ({ page }) => {
    const ids: string[] = [];
    await page.route('**/api/leads', async (route) => {
      ids.push((route.request().postDataJSON() as { submissionId: string }).submissionId);
      await new Promise((resolve) => setTimeout(resolve, 150));
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 1, isNew: true }) });
    });
    await page.goto('/', { waitUntil: 'load' });
    await fillValidInquiry(page);

    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).dblclick();
    await expect(page.locator('.inquiry-status')).toContainText('Дякуємо!');
    expect(ids).toHaveLength(1);
  });
});

test.describe('advertising-gated attribution on submit', () => {
  test('gclid is stripped from the lead payload when Advertising consent is denied', async ({ page }) => {
    let submittedPayload: Record<string, unknown> | undefined;
    await page.route('**/api/leads', async (route) => {
      submittedPayload = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, id: 1, isNew: true }),
      });
    });

    await page.goto('/?gclid=test-click-id&utm_source=google&utm_medium=cpc', { waitUntil: 'load' });
    await acceptOnlyEssentialCookies(page);
    await fillInquiryFields(page);
    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();

    await expect(page.locator('.inquiry-status')).toContainText('Дякуємо!');
    expect(submittedPayload?.clickIds).toEqual({ gclid: '', gbraid: '', wbraid: '' });
    // Lead-context fields are never gated on cookie consent, only the click IDs are.
    expect((submittedPayload?.utm as { source?: string } | undefined)?.source).toBe('google');
  });

  test('gclid reaches the lead payload once Advertising consent is granted', async ({ page }) => {
    let submittedPayload: Record<string, unknown> | undefined;
    await page.route('**/api/leads', async (route) => {
      submittedPayload = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, id: 2, isNew: true }),
      });
    });

    await page.goto('/?gclid=test-click-id', { waitUntil: 'load' });
    await acceptAllCookies(page);
    await fillInquiryFields(page);
    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();

    await expect(page.locator('.inquiry-status')).toContainText('Дякуємо!');
    expect((submittedPayload?.clickIds as { gclid?: string } | undefined)?.gclid).toBe('test-click-id');
  });
});

// ── Turnstile + «Ще не визначено» (Sprint 2) ──────────────────────────────────────────────────────

const VERIFICATION_FAILED = 'Не вдалося надіслати запит. Спробуйте ще раз або зателефонуйте нам: +38 068 261 42 64';
const SAVE_FAILED = 'Не вдалося підтвердити збереження запиту';

function leadEvents(page: Page, name: string) {
  return page.evaluate((eventName) => (window.dataLayer ?? [])
    .map((entry) => Array.from(entry as ArrayLike<unknown>))
    .filter((entry) => entry[0] === 'event' && entry[1] === eventName).length, name);
}

function turnstileRequests(page: Page) {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith('https://challenges.cloudflare.com/')) urls.push(request.url());
  });
  return urls;
}

// Two frames after the form's section meets the window: a proximity observer has fired by then and React has committed
// what it started, so the checks after this see it without a fixed wait.
async function scrollPastForm(page: Page) {
  await page.evaluate(async () => {
    const section = document.getElementById('inquiry')!;
    await new Promise<void>((resolve) => {
      const seen = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        seen.disconnect();
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
      seen.observe(section);
      section.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
  });
}

/** Past the point where the page's own observers have had their say on the form: two frames alone raced the old proximity start */
async function formInViewReported(page: Page) {
  await page.evaluate(async () => {
    const section = document.getElementById('inquiry')!;
    await new Promise<void>((resolve) => {
      const seen = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        seen.disconnect();
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      });
      seen.observe(section);
    });
  });
}

async function tabTo(page: Page, target: Locator) {
  for (let stop = 0; stop < 40; stop += 1) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error('Tab never reached the field');
}

// Answers api.js only when told to, as a slow network does. A path of its own, so it can be unrouted without the stub.
const TURNSTILE_SCRIPT_ROUTE = 'https://challenges.cloudflare.com/turnstile/**';

async function holdTurnstileScript(page: Page) {
  let answer!: (outcome: 'load' | 'fail') => void;
  const answered = new Promise<'load' | 'fail'>((resolve) => { answer = resolve; });
  await page.route(TURNSTILE_SCRIPT_ROUTE, async (route) => {
    if (await answered === 'fail') return route.abort('failed');
    return route.fallback();
  });
  return answer;
}

async function acceptLeads(page: Page) {
  const leads: Array<{ name: string; turnstileToken: string }> = [];
  await page.route('**/api/leads', async (route) => {
    leads.push(route.request().postDataJSON() as { name: string; turnstileToken: string });
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: leads.length, isNew: true }) });
  });
  return leads;
}

test('the home form offers every direction without loading the full catalogue or the brief provider', async ({ page }) => {
  const extraModules: string[] = [];
  page.on('request', (request) => {
    if (/\/(?:directions|InquiryAttachmentProvider)(?:-[\w-]+\.js|\.tsx?)(?:\?.*)?$/.test(request.url())) {
      extraModules.push(request.url());
    }
  });
  await page.goto('/', { waitUntil: 'load' });
  await acceptOnlyEssentialCookies(page);
  const field = page.locator('form.inquiry-form select[name="direction"]');
  const labels = await page.locator('.footer-directions a').allTextContents();
  expect(labels).toHaveLength(5);
  await expect(field.locator('option:not([disabled])')).toHaveText([
    ...labels, 'Комплексне будівництво', 'Інше', 'Ще не визначено',
  ]);
  await expect(field).toHaveValue('Ще не визначено');
  expect(extraModules).toEqual([]);
});

test.describe('Turnstile on the inquiry form', () => {
  test('scrolling past the form loads nothing; the first focus loads the widget, invisible and on-demand for lead_submit', async ({ page }) => {
    const scriptRequests = turnstileRequests(page);
    await page.goto('/', { waitUntil: 'load' });
    await acceptOnlyEssentialCookies(page);
    const container = page.locator('.inquiry-turnstile');
    await expect(container).toHaveAttribute('data-turnstile-state', 'idle');
    expect(scriptRequests).toEqual([]);

    // main started here: Safari's 120–150 ms iframe stall fell on everyone who passed the form (turnstileGate.ts)
    await scrollPastForm(page);
    await expect(container).toHaveAttribute('data-turnstile-state', 'idle');
    expect(scriptRequests).toEqual([]);

    await page.locator('form.inquiry-form').getByLabel(/Ваше ім’я/).focus();
    await expect(container).toHaveAttribute('data-turnstile-state', 'ready');
    expect(scriptRequests).toEqual(['https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit']);
    expect((await turnstileLog(page)).renders).toEqual([expect.objectContaining({
      sitekey: '1x00000000000000000000AA',
      action: 'lead_submit',
      execution: 'execute',
      appearance: 'interaction-only',
      size: 'flexible',
    })]);
    expect((await container.boundingBox())?.height ?? 0).toBe(0);
    expect((await turnstileLog(page)).executes).toBe(0);
  });

  test('sends a fresh token with every submit and never reuses one', async ({ page }) => {
    const tokens: string[] = [];
    await page.route('**/api/leads', async (route) => {
      tokens.push((route.request().postDataJSON() as { turnstileToken: string }).turnstileToken);
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: tokens.length, isNew: true }) });
    });
    await page.goto('/', { waitUntil: 'load' });
    await fillValidInquiry(page);
    const submit = page.getByRole('button', { name: 'Надіслати запит', exact: true });

    await submit.click();
    await expect(page.locator('.inquiry-status')).toContainText('Дякуємо!');
    await sendAnother(page);
    await submit.click();
    await expect.poll(() => tokens.length).toBe(2);

    expect(tokens).toEqual(['stub-token-1', 'stub-token-2']);
    expect((await turnstileLog(page)).resets).toBeGreaterThanOrEqual(2);
  });

  for (const [mode, label] of [['error', 'a challenge error'], ['expire', 'an expired token'], ['unavailable', 'a blocked Turnstile script']] as const) {
    test(`${label} sends nothing, explains generically, and a later submit recovers with a new token`, async ({ page }) => {
      const payloads: Array<{ submissionId: string; turnstileToken: string }> = [];
      await page.route('**/api/leads', async (route) => {
        payloads.push(route.request().postDataJSON() as { submissionId: string; turnstileToken: string });
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 5, isNew: true }) });
      });
      // A blocker drops the script from the start; the other failures happen inside a loaded widget.
      if (mode === 'unavailable') await setTurnstileMode(page, mode);
      await page.goto('/', { waitUntil: 'load' });
      await fillValidInquiry(page);
      await setTurnstileMode(page, mode);
      const submit = page.getByRole('button', { name: 'Надіслати запит', exact: true });
      const status = page.locator('.inquiry-status');

      await submit.click();
      await expect(status).toContainText(VERIFICATION_FAILED);
      await expect(status).toHaveClass(/is-error/);
      await expect(status.locator('a[href="tel:+380682614264"]')).toBeVisible();
      await expect(submit).toBeEnabled();
      expect(payloads).toEqual([]);

      await setTurnstileMode(page, 'pass');
      await submit.click();
      await expect(status).toContainText('Дякуємо!');
      expect(payloads).toHaveLength(1);
      expect(payloads[0]?.turnstileToken).toBe('stub-token-1');
    });
  }

  for (const [status, error] of [[403, 'verification'], [503, 'verification_unavailable']] as const) {
    test(`a server-side ${error} (${status}) resets the widget and the retry keeps the submissionId with a new token`, async ({ page }) => {
      const payloads: Array<{ submissionId: string; turnstileToken: string }> = [];
      await page.route('**/api/leads', async (route) => {
        payloads.push(route.request().postDataJSON() as { submissionId: string; turnstileToken: string });
        const ok = payloads.length > 1;
        await route.fulfill({
          status: ok ? 200 : status,
          contentType: 'application/json',
          body: JSON.stringify(ok ? { ok: true, id: 9, isNew: true } : { ok: false, error }),
        });
      });
      await page.goto('/', { waitUntil: 'load' });
      await fillValidInquiry(page);
      const submit = page.getByRole('button', { name: 'Надіслати запит', exact: true });

      await submit.click();
      await expect(page.locator('.inquiry-status')).toContainText(VERIFICATION_FAILED);
      await submit.click();
      await expect(page.locator('.inquiry-status')).toContainText('Дякуємо!');

      expect(payloads.map((payload) => payload.turnstileToken)).toEqual(['stub-token-1', 'stub-token-2']);
      expect(payloads[1]?.submissionId).toBe(payloads[0]?.submissionId);
    });
  }

  test('a rate-limited submission keeps the existing generic save error, not the verification one', async ({ page }) => {
    await page.route('**/api/leads', (route) => route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'rate_limited' }) }));
    await page.goto('/', { waitUntil: 'load' });
    await fillValidInquiry(page);

    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();

    await expect(page.locator('.inquiry-status')).toContainText(SAVE_FAILED);
  });

  test('a double click while the challenge is still running sends one lead with one token', async ({ page }) => {
    const tokens: string[] = [];
    await page.route('**/api/leads', async (route) => {
      tokens.push((route.request().postDataJSON() as { turnstileToken: string }).turnstileToken);
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 1, isNew: true }) });
    });
    await page.goto('/', { waitUntil: 'load' });
    await fillValidInquiry(page);
    await setTurnstileMode(page, 'interactive');

    const submit = page.locator('form.inquiry-form .inquiry-submit');
    await submit.dblclick();
    await page.locator('form.inquiry-form input[name="name"]').press('Enter');
    await expect(submit).toBeDisabled();
    await solveTurnstile(page);
    await expect(page.locator('.inquiry-status')).toContainText('Дякуємо!');

    expect(tokens).toEqual(['stub-token-1']);
    expect((await turnstileLog(page)).executes).toBe(1);
  });

  test('a retry clears the previous error while the new challenge runs', async ({ page }) => {
    await page.route('**/api/leads', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 1, isNew: true }) }));
    await page.goto('/', { waitUntil: 'load' });
    await fillValidInquiry(page);
    const submit = page.locator('form.inquiry-form .inquiry-submit');
    const status = page.locator('.inquiry-status');

    await setTurnstileMode(page, 'error');
    await submit.click();
    await expect(status).toContainText(VERIFICATION_FAILED);

    await setTurnstileMode(page, 'interactive');
    await submit.click();
    await expect(page.locator('.inquiry-turnstile')).toHaveAttribute('data-turnstile-state', 'verifying');
    await expect(status).toHaveText('');
    await expect(status).not.toHaveClass(/is-visible/);

    await solveTurnstile(page);
    await expect(status).toContainText('Дякуємо!');
  });

  test('an interactive challenge shows full-width above the button, then the layout returns to normal', async ({ page }) => {
    test.skip(test.info().project.name !== 'desktop-chromium', 'the two-column submit layout exists on desktop only');
    await page.route('**/api/leads', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 1, isNew: true }) }));
    await page.goto('/', { waitUntil: 'load' });
    await fillValidInquiry(page);
    await setTurnstileMode(page, 'interactive');
    const layout = page.locator('.inquiry-form-submit-layout');
    const submit = page.locator('form.inquiry-form .inquiry-submit');

    await submit.click();
    await expect(layout).toHaveClass(/has-turnstile-challenge/);
    const challenge = await page.locator('.inquiry-turnstile').boundingBox();
    const button = await submit.boundingBox();
    expect(challenge?.width ?? 0).toBeGreaterThanOrEqual(300);
    expect((challenge?.y ?? 0) + (challenge?.height ?? 0)).toBeLessThanOrEqual(button?.y ?? 0);

    await solveTurnstile(page);
    await expect(page.locator('.inquiry-status')).toContainText('Дякуємо!');
    await expect(layout).not.toHaveClass(/has-turnstile-challenge/);
  });

  test('submits from the keyboard alone and announces the result in the status region', async ({ page }) => {
    await page.route('**/api/leads', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 1, isNew: true }) }));
    await page.goto('/', { waitUntil: 'load' });
    await fillValidInquiry(page);

    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).focus();
    await page.keyboard.press('Enter');

    const status = page.getByRole('status').filter({ hasText: 'Дякуємо!' });
    await expect(status).toHaveAttribute('aria-live', 'polite');
  });
});

// The browser's validation bubble speaks Ukrainian whatever the visitor's system language (an audit browser showed
// «Заполните это поле»): each field sets its own message when found invalid and drops it on the next edit.
test.describe('validation messages', () => {
  test('are Ukrainian for every required field, and clear once the field is fixed', async ({ page }) => {
    // /pro-nas: its form starts with no direction chosen. HOME preselects «Ще не визначено» since the UX pass 2026-10.
    await page.goto('/pro-nas', { waitUntil: 'load' });
    await acceptOnlyEssentialCookies(page);
    const form = page.locator('form.inquiry-form');
    await expect(form).toHaveAttribute('aria-label', 'Короткий запит');
    const message = (label: RegExp) => form.getByLabel(label).evaluate((field) => (field as HTMLInputElement).validationMessage);

    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();
    await expect(form.getByLabel(/Ваше ім’я/)).toBeFocused();
    expect(await message(/Ваше ім’я/)).toBe('Вкажіть, як до вас звертатися.');
    // nothing after +380 asks for the number itself (08.10, audit F142); the format is named once digits are there
    expect(await message(/Телефон/)).toBe('Вкажіть номер телефону.');
    expect(await message(/Напрям робіт/)).toBe('Оберіть напрям робіт або «Ще не визначено».');
    expect(await message(/Погоджуюся на обробку персональних даних/)).toBe('Підтвердьте згоду на обробку персональних даних.');

    // One letter is still too short: the next submit names that, in Ukrainian too
    await form.getByLabel(/Ваше ім’я/).fill('І');
    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();
    expect(await message(/Ваше ім’я/)).toBe('Ім’я — щонайменше 2 літери.');
    await form.getByLabel(/Телефон/).fill('+38067');
    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();
    expect(await message(/Телефон/)).toBe('Номер у форматі +380XXXXXXXXX: після +380 — 9 цифр, перша не 0.');

    await form.getByLabel(/Ваше ім’я/).fill('Іван Петренко');
    await form.getByLabel(/Телефон/).fill('+380671234567');
    await form.getByLabel(/Напрям робіт/).selectOption('Ще не визначено');
    await form.getByLabel(/Погоджуюся на обробку персональних даних/).check();
    for (const label of [/Ваше ім’я/, /Телефон/, /Напрям робіт/, /Погоджуюся на обробку персональних даних/]) expect(await message(label)).toBe('');
  });
});

// The field starts with «+380»; people type the number as it is written, «067…», after it, or paste it with spaces.
// «0671234567» typed there was sent as «+380067123456» — the 0 kept, the last digit cut by the 13-character limit, the
// field valid (review 18.10, PDO-01). Typed and pasted keys go through the keyboard, so the browser's own length limit
// applies as it does for a visitor. Only fictitious numbers.
async function captureLeads(page: Page) {
  const phones: string[] = [];
  await page.route('**/api/leads', async (route) => {
    phones.push((route.request().postDataJSON() as { phone: string }).phone);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 51, isNew: true }) });
  });
  return phones;
}

/** Types or pastes `keys` into the phone field: after its «+380», or over all of it */
async function enterPhone(page: Page, keys: string, { paste = false, over = false } = {}) {
  const phone = page.locator('form.inquiry-form').getByLabel(/Телефон/);
  await phone.fill('+380');
  await phone.focus();
  await phone.press(over ? 'ControlOrMeta+A' : 'End');
  if (paste) await page.keyboard.insertText(keys);
  else await phone.pressSequentially(keys);
  return phone;
}

test.describe('phone number as people type it', () => {
  for (const send of ['button', 'Enter in the field', 'after leaving the field'] as const) {
    test(`«0XX…» typed after +380 goes out as +380XXXXXXXXX — ${send}`, async ({ page }) => {
      const phones = await captureLeads(page);
      await page.goto('/', { waitUntil: 'load' });
      await fillValidInquiry(page);
      const phone = await enterPhone(page, '0671234567');

      if (send === 'Enter in the field') await phone.press('Enter');
      else {
        if (send === 'after leaving the field') {
          await phone.press('Tab');
          // corrected where the visitor can see it, before anything is sent
          await expect(phone).toHaveValue('+380671234567');
        }
        await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();
      }

      await expect(page.locator('.inquiry-status')).toContainText('Дякуємо!');
      expect(phones).toEqual(['+380671234567']);
      await expect(page.locator('.inquiry-sent')).toContainText('+380671234567');
    });
  }

  test('a number pasted with spaces, without the prefix or after it goes out as +380XXXXXXXXX', async ({ page }) => {
    const phones = await captureLeads(page);
    await page.goto('/', { waitUntil: 'load' });
    await fillValidInquiry(page);
    for (const [keys, over] of [['+38 067 123 45 67', true], ['0671234567', true], ['+380671234567', false]] as const) {
      const phone = await enterPhone(page, keys, { paste: true, over });
      await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();
      await expect(page.locator('.inquiry-status')).toContainText('Дякуємо!');
      expect(phones.at(-1), keys).toBe('+380671234567');
      await sendAnother(page);
      await expect(phone).toHaveValue('+380671234567');
    }
    expect(phones).toHaveLength(3);
  });

  // «067 123 456» typed after the «+380», a digit short, read «+380067123456»: 9 digits after +380, so the field and the
  // server took it, and a lead nobody could call back was saved with «Дякуємо!» (22.11, 1C). A national number never
  // starts with 0, so nothing can be restored from it: the field names the format, nothing is sent.
  test('a digit short after the trunk 0 is not taken as a number: the field names the format, nothing is sent', async ({ page }) => {
    const phones = await captureLeads(page);
    await page.goto('/', { waitUntil: 'load' });
    await fillValidInquiry(page);
    const phone = await enterPhone(page, '067123456');

    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();

    await expect(phone).toBeFocused();
    await expect(phone).toHaveValue('+380067123456');
    expect(await phone.evaluate((field) => (field as HTMLInputElement).validationMessage)).toBe('Номер у форматі +380XXXXXXXXX: після +380 — 9 цифр, перша не 0.');
    await expect(page.locator('#inquiry-phone-error')).toHaveText('Номер у форматі +380XXXXXXXXX: після +380 — 9 цифр, перша не 0.');
    expect((await turnstileLog(page)).executes).toBe(0);
    expect(phones).toHaveLength(0);
  });

  test('a digit too many is not cut off into a valid-looking number: the field names the format, nothing is sent', async ({ page }) => {
    const phones = await captureLeads(page);
    await page.goto('/', { waitUntil: 'load' });
    await fillValidInquiry(page);
    const phone = await enterPhone(page, '6712345678');

    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();

    await expect(phone).toBeFocused();
    await expect(phone).toHaveValue('+3806712345678');
    expect(await phone.evaluate((field) => (field as HTMLInputElement).validationMessage)).toBe('Номер у форматі +380XXXXXXXXX: після +380 — 9 цифр, перша не 0.');
    await expect(page.locator('#inquiry-phone-error')).toHaveText('Номер у форматі +380XXXXXXXXX: після +380 — 9 цифр, перша не 0.');
    expect((await turnstileLog(page)).executes).toBe(0);
    expect(phones).toHaveLength(0);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test('«0XX…» typed after +380 goes out as +380XXXXXXXXX', async ({ page }) => {
      const phones = await captureLeads(page);
      await page.goto('/', { waitUntil: 'load' });
      await acceptOnlyEssentialCookies(page);
      // a phone folds the form behind «Залишити запит» (ConversationFormToggle)
      await page.getByRole('button', { name: /^Залишити запит/ }).tap();
      const form = page.locator('form.inquiry-form');
      await form.getByLabel(/Ваше ім’я/).fill('Іван Петренко');
      await enterPhone(page, '0671234567');
      await form.getByLabel(/Погоджуюся на обробку персональних даних/).check();
      await form.getByRole('button', { name: 'Надіслати запит', exact: true }).tap();

      await expect(page.locator('.inquiry-status')).toContainText('Дякуємо!');
      expect(phones).toEqual(['+380671234567']);
    });
  });
});

test.describe('«Ще не визначено» direction', () => {
  test('is offered after the other directions and submitted as a normal value', async ({ page }) => {
    let submittedPayload: { direction?: string } | undefined;
    await page.route('**/api/leads', async (route) => {
      submittedPayload = route.request().postDataJSON() as typeof submittedPayload;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 3, isNew: true }) });
    });
    await page.goto('/', { waitUntil: 'load' });
    await fillValidInquiry(page);
    const direction = page.locator('form.inquiry-form').getByLabel(/Напрям робіт/);

    await expect(direction.locator('option').last()).toHaveText('Ще не визначено');
    await direction.selectOption('Ще не визначено');
    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();

    await expect(page.locator('.inquiry-status')).toContainText('Дякуємо!');
    expect(submittedPayload?.direction).toBe('Ще не визначено');
  });

  test('the field stays required: the placeholder alone does not submit', async ({ page }) => {
    let requests = 0;
    await page.route('**/api/leads', async (route) => {
      requests += 1;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 1, isNew: true }) });
    });
    // A page whose form starts with no direction chosen (HOME preselects «Ще не визначено»)
    await page.goto('/pro-nas', { waitUntil: 'load' });
    await acceptOnlyEssentialCookies(page);
    const form = page.locator('form.inquiry-form');
    await form.getByLabel(/Ваше ім’я/).fill('Іван Петренко');
    await form.getByLabel(/Телефон/).fill('+380671234567');
    await form.getByLabel(/Погоджуюся на обробку персональних даних/).check();
    const direction = form.getByLabel(/Напрям робіт/);
    await expect(direction).toHaveValue('');

    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();

    // Native validation stops the submit and moves focus to the first invalid control.
    await expect(direction).toBeFocused();
    expect(await direction.evaluate((select) => select instanceof HTMLSelectElement && select.validity.valueMissing)).toBe(true);
    expect((await turnstileLog(page)).executes).toBe(0);
    expect(requests).toBe(0);
  });
});

test.describe('Turnstile starts with the first interaction, and a lead never goes without a token', () => {
  const form = (page: Page) => page.locator('form.inquiry-form');
  const container = (page: Page) => page.locator('.inquiry-turnstile');

  test('a press on the form that focuses nothing starts it', async ({ page }) => {
    await page.goto('/', { waitUntil: 'load' });
    await acceptOnlyEssentialCookies(page);
    await expect(container(page)).toHaveAttribute('data-turnstile-state', 'idle');
    await form(page).locator('.inquiry-form-kicker').click();
    await expect(container(page)).toHaveAttribute('data-turnstile-state', 'ready');
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BODY');
  });

  test('a link that opens the form starts it', async ({ page }) => {
    await page.goto('/', { waitUntil: 'load' });
    await acceptOnlyEssentialCookies(page);
    await expect(container(page)).toHaveAttribute('data-turnstile-state', 'idle');
    await page.locator('a[data-open-inquiry]:visible').first().click();
    await expect(form(page)).toBeVisible();
    await expect(container(page)).toHaveAttribute('data-turnstile-state', 'ready');
  });

  test('a submit before the script answers waits for it: one lead, with a token, nothing typed lost', async ({ page }) => {
    const leads = await acceptLeads(page);
    const answer = await holdTurnstileScript(page);
    await page.goto('/', { waitUntil: 'load' });
    await acceptOnlyEssentialCookies(page);
    // the visitor who reaches the form with nothing loaded: main had started by now
    await scrollPastForm(page);
    await expect(container(page)).toHaveAttribute('data-turnstile-state', 'idle');
    await fillInquiryFields(page);
    await expect(container(page)).toHaveAttribute('data-turnstile-state', 'loading');

    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();
    const name = form(page).getByLabel(/Ваше ім’я/);
    const submit = form(page).locator('button.inquiry-submit');
    await expect(submit).toHaveText(/Надсилаємо…/);
    await expect(submit).toHaveAttribute('aria-disabled', 'true');
    // the second press of someone in a hurry; the button stays pressable and the focus stays where it was
    await name.press('Enter');
    await expect(name).toHaveValue('Іван Петренко');
    expect(leads).toEqual([]);
    expect((await turnstileLog(page)).executes).toBe(0);

    answer('load');
    await expect(page.getByRole('heading', { name: 'Запит надіслано', exact: true })).toBeVisible();
    expect(leads).toEqual([expect.objectContaining({ name: 'Іван Петренко', turnstileToken: 'stub-token-1' })]);
    expect((await turnstileLog(page)).executes).toBe(1);
  });

  test('a submit waiting on a script that fails says so, keeps the text, and the next press works', async ({ page }) => {
    const leads = await acceptLeads(page);
    const answer = await holdTurnstileScript(page);
    await page.goto('/', { waitUntil: 'load' });
    await fillValidInquiry(page);
    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();
    await expect(form(page).locator('button.inquiry-submit')).toHaveText(/Надсилаємо…/);

    answer('fail');
    await expect(page.locator('.inquiry-status')).toHaveText(VERIFICATION_FAILED);
    expect(leads).toEqual([]);
    await expect(form(page).getByLabel(/Ваше ім’я/)).toHaveValue('Іван Петренко');
    await expect(form(page).getByLabel('Коротко про завдання', { exact: true })).toHaveValue('Потрібен виробничий ангар');

    await page.unroute(TURNSTILE_SCRIPT_ROUTE);
    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Запит надіслано', exact: true })).toBeVisible();
    expect(leads).toEqual([expect.objectContaining({ turnstileToken: 'stub-token-1' })]);
  });

  test('a form filled with no interaction at all, as autofill or a restored page leaves it, still gets a token on submit', async ({ page }) => {
    const leads = await acceptLeads(page);
    const scriptRequests = turnstileRequests(page);
    await page.goto('/', { waitUntil: 'load' });
    await acceptOnlyEssentialCookies(page);
    await scrollPastForm(page);
    await form(page).evaluate((element: HTMLFormElement) => {
      const set = (selector: string, value: string) => {
        const field = element.querySelector<HTMLInputElement>(selector)!;
        field.value = value;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
      };
      set('input[name="name"]', 'Іван Петренко');
      set('input[name="phone"]', '+380671234567');
      element.querySelector<HTMLInputElement>('input[name="privacyConsent"]')!.checked = true;
    });
    expect(scriptRequests).toEqual([]);

    await form(page).evaluate((element: HTMLFormElement) => element.requestSubmit());
    await expect.poll(() => leads.length).toBe(1);
    expect(leads[0]?.turnstileToken).toBe('stub-token-1');
    expect(scriptRequests).toHaveLength(1);
  });

  test('keyboard alone: from the #inquiry anchor to a saved lead', async ({ page }) => {
    const leads = await acceptLeads(page);
    const scriptRequests = turnstileRequests(page);
    await page.goto('/', { waitUntil: 'load' });
    await acceptOnlyEssentialCookies(page);
    // following the anchor sets where Tab starts from; the hash is cleared first or the same anchor would not count
    await page.evaluate(() => {
      window.location.hash = '';
      window.location.hash = 'inquiry';
    });
    expect(scriptRequests).toEqual([]);

    await tabTo(page, form(page).getByLabel(/Ваше ім’я/));
    await expect(container(page)).toHaveAttribute('data-turnstile-state', 'ready');
    await page.keyboard.type('Іван Петренко');
    await page.keyboard.press('Tab');
    await page.keyboard.type('+380671234567');
    await tabTo(page, form(page).getByLabel(/Погоджуюся на обробку персональних даних/));
    await page.keyboard.press('Space');
    await tabTo(page, form(page).locator('button.inquiry-submit'));
    await page.keyboard.press('Enter');

    await expect(page.getByRole('heading', { name: 'Запит надіслано', exact: true })).toBeVisible();
    expect(leads).toEqual([expect.objectContaining({ name: 'Іван Петренко', turnstileToken: 'stub-token-1' })]);
  });

  test('arriving at #inquiry loads nothing until the visitor starts, and the form sends as usual', async ({ page }) => {
    const leads = await acceptLeads(page);
    const scriptRequests = turnstileRequests(page);
    await page.goto('/#inquiry', { waitUntil: 'load' });
    await expect(form(page)).toBeVisible();
    await acceptOnlyEssentialCookies(page);
    await formInViewReported(page);
    await expect(container(page)).toHaveAttribute('data-turnstile-state', 'idle');
    expect(scriptRequests).toEqual([]);

    await fillInquiryFields(page);
    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Запит надіслано', exact: true })).toBeVisible();
    expect(leads).toEqual([expect.objectContaining({ turnstileToken: 'stub-token-1' })]);
  });
});

test.describe('Turnstile on a phone, where the form starts folded', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const form = (page: Page) => page.locator('form.inquiry-form');
  const container = (page: Page) => page.locator('.inquiry-turnstile');

  test('passing the folded form loads nothing; «Залишити запит» starts it, and the lead carries a token', async ({ page }) => {
    const leads = await acceptLeads(page);
    const scriptRequests = turnstileRequests(page);
    await page.goto('/', { waitUntil: 'load' });
    await acceptOnlyEssentialCookies(page);
    await scrollPastForm(page);
    await expect(container(page)).toHaveAttribute('data-turnstile-state', 'idle');
    expect(scriptRequests).toEqual([]);

    await page.locator('.conversation-form-toggle').tap();
    await expect(form(page).getByLabel(/Ваше ім’я/)).toBeFocused();
    await expect(container(page)).toHaveAttribute('data-turnstile-state', 'ready');
    await fillInquiryFields(page);
    await form(page).locator('button.inquiry-submit').tap();
    await expect(page.getByRole('heading', { name: 'Запит надіслано', exact: true })).toBeVisible();
    expect(leads).toEqual([expect.objectContaining({ turnstileToken: 'stub-token-1' })]);
  });

  test('a touch on the form that arrived at #inquiry starts it', async ({ page }) => {
    const scriptRequests = turnstileRequests(page);
    await page.goto('/#inquiry', { waitUntil: 'load' });
    await acceptOnlyEssentialCookies(page);
    await expect(form(page)).toBeVisible();
    await expect(container(page)).toHaveAttribute('data-turnstile-state', 'idle');
    expect(scriptRequests).toEqual([]);

    await form(page).locator('.inquiry-form-kicker').tap();
    await expect(container(page)).toHaveAttribute('data-turnstile-state', 'ready');
  });

  // api.js stays on the page across a client navigation, so the widget can render in the same task as the click. The link
  // reaches the gate before ConversationFormToggle opens the form: rendered then, it would go into a display:none container.
  test('with api.js already on the page, a link that opens the form renders the widget into the opened form', async ({ page }) => {
    await page.goto('/', { waitUntil: 'load' });
    await acceptOnlyEssentialCookies(page);
    await page.addScriptTag({ url: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit' });
    await page.evaluate(() => {
      const api = window.turnstile!;
      const render = api.render;
      api.render = (element, options) => {
        document.documentElement.dataset.widgetShown = String(element.checkVisibility());
        return render(element, options);
      };
    });
    await page.locator('a[data-open-inquiry]:visible').first().tap();
    await expect(container(page)).toHaveAttribute('data-turnstile-state', 'ready');
    await expect(page.locator('html')).toHaveAttribute('data-widget-shown', 'true');
  });
});

test.describe('generate_lead with Turnstile', () => {
  test.use({ baseURL: PRODUCTION_ORIGIN });
  test.beforeEach(async ({ context }, testInfo) => { await serveProductionHostLocally(context, testInfo); });

  test('fires once for one saved lead and never for a verification, API, rate-limit or network failure', async ({ page }) => {
    const responses: Array<() => Parameters<import('@playwright/test').Route['fulfill']>[0] | 'abort'> = [
      () => ({ status: 403, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'verification' }) }),
      () => ({ status: 400, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'validation', fields: ['phone'] }) }),
      () => ({ status: 429, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'rate_limited' }) }),
      () => 'abort',
      () => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 11, isNew: true }) }),
      () => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 11, isNew: false }) }),
    ];
    let call = 0;
    await page.route('**/api/leads', async (route) => {
      const response = responses[call++]?.();
      if (!response || response === 'abort') return route.abort('failed');
      return route.fulfill(response);
    });
    await page.goto('/', { waitUntil: 'load' });
    await acceptAllCookies(page);
    await fillInquiryFields(page);
    const submit = page.getByRole('button', { name: 'Надіслати запит', exact: true });
    const status = page.locator('.inquiry-status');

    // A challenge that never yields a token: no request, no conversion.
    await setTurnstileMode(page, 'error');
    await submit.click();
    await expect(status).toContainText(VERIFICATION_FAILED);
    await setTurnstileMode(page, 'pass');

    for (const [index, expected] of [VERIFICATION_FAILED, SAVE_FAILED, SAVE_FAILED, SAVE_FAILED].entries()) {
      await submit.click();
      await expect.poll(() => call).toBe(index + 1);
      await expect(submit).toBeEnabled();
      await expect(status).toContainText(expected);
    }
    expect(await leadEvents(page, 'generate_lead')).toBe(0);

    await submit.click();
    await expect.poll(() => call).toBe(5);
    await expect(status).toContainText('Дякуємо!');
    await expect.poll(() => leadEvents(page, 'generate_lead')).toBe(1);

    // An idempotent replay of the same lead (isNew: false) is not a second conversion.
    await sendAnother(page);
    await submit.click();
    await expect.poll(() => call).toBe(6);
    await expect(page.getByRole('heading', { name: 'Запит надіслано' })).toBeVisible();
    expect(await leadEvents(page, 'generate_lead')).toBe(1);
    expect(await leadEvents(page, 'inquiry_contact_attempt')).toBe(7);
  });
});

// After a saved request the filled fields go and «Запит надіслано» takes their place. The form is taller than a phone's
// screen, so the panel was left above the window (390: −423…−266 px), under the header at 1024 and 1440, and the focus
// fell to the page from the hidden button (review 18.10, PDO-03). The panel comes into view under the header and takes
// the focus. The lead API is mocked.
/**
 * Until the page stops moving: it scrolls smoothly (scroll-behavior; from 1181 px through Lenis), and a click while it
 * still moves can land beside its target. Polled through expect.poll: page.waitForFunction resolves once a returned
 * promise settles, even with false.
 */
async function pageAtRest(page: Page) {
  await expect.poll(() => page.evaluate(() => new Promise<boolean>((resolve) => {
    const before = window.scrollY;
    window.setTimeout(() => resolve(window.scrollY === before && !document.documentElement.classList.contains('lenis-scrolling')), 300);
  })), { timeout: 10_000 }).toBe(true);
}

/** Name, phone and consent — the consent from the keyboard, which a page still scrolling cannot make miss */
async function fillForSaving(page: Page) {
  const form = page.locator('form.inquiry-form');
  await form.getByLabel(/Ваше ім’я/).fill('Іван Петренко');
  await form.getByLabel(/Телефон/).fill('+380671234567');
  const consent = form.getByLabel(/Погоджуюся на обробку персональних даних/);
  await consent.focus();
  await page.keyboard.press('Space');
  await expect(consent).toBeChecked();
}

async function submitSaved(page: Page, press: 'click' | 'tap' | 'Enter' = 'click') {
  await page.route('**/api/leads', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 61, isNew: true }) }));
  const submit = page.locator('form.inquiry-form').getByRole('button', { name: 'Надіслати запит', exact: true });
  await submit.scrollIntoViewIfNeeded();
  await pageAtRest(page);
  if (press === 'Enter') {
    await submit.focus();
    await page.keyboard.press('Enter');
  } else if (press === 'tap') await submit.tap();
  else await submit.click();
  await expect(page.locator('.inquiry-status')).toContainText('Дякуємо!');
}

async function expectSentPanelInView(page: Page) {
  const panel = page.locator('.inquiry-sent');
  await expect(panel).toBeFocused();
  // a smooth scroll on most screens: once it settles the whole panel is in the window, clear of the header
  await expect.poll(() => panel.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const header = document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0;
    return box.top >= header && box.bottom <= window.innerHeight;
  }), { timeout: 5_000 }).toBe(true);
  await expect(panel.getByRole('heading', { name: 'Запит надіслано' })).toBeInViewport();
}

test.describe('«Запит надіслано» after a saved request', () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }]) {
    test(`at ${viewport.width} px comes into view under the header and takes the focus`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto('/', { waitUntil: 'load' });
      await acceptOnlyEssentialCookies(page);
      // up to 1180 px the form folds behind «Залишити запит» (ConversationFormToggle)
      if (viewport.width <= 1180) await page.getByRole('button', { name: /^Залишити запит/ }).click();
      await fillForSaving(page);
      await submitSaved(page);
      await expectSentPanelInView(page);
    });
  }

  test('sent from the keyboard, the panel takes the focus where the keyboard can see it, and its button still leads back', async ({ page }) => {
    await page.goto('/', { waitUntil: 'load' });
    await acceptOnlyEssentialCookies(page);
    await fillForSaving(page);
    await submitSaved(page, 'Enter');
    await expectSentPanelInView(page);
    expect(await page.locator('.inquiry-sent').evaluate((panel) => panel.matches(':focus-visible'))).toBe(true);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Виправити номер або надіслати ще один запит', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('form.inquiry-form').getByLabel(/Телефон/)).toBeFocused();
  });

  // Tab to «Надіслати запит» and Enter at once: the browser's smooth scroll to the button, set for the long form, is still
  // under way when the request is saved — with the panel already in view, `scrollIntoView({ block: 'nearest' })` had
  // nothing to do and left it running, and the page coasted on past the panel (found on /angary, 19.10)
  test('a scroll still under way when the request is saved does not carry the panel away', async ({ page }) => {
    await page.goto('/', { waitUntil: 'load' });
    await acceptOnlyEssentialCookies(page);
    await fillForSaving(page);
    const form = page.locator('form.inquiry-form');
    // the form's top well under the header, so the panel that takes the fields' place is already in view
    await form.evaluate((element) => window.scrollTo({ top: element.getBoundingClientRect().top + window.scrollY - 400, behavior: 'instant' }));
    await pageAtRest(page);
    await page.route('**/api/leads', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: 62, isNew: true }) }));
    // a smooth scroll on down starts as the request goes out: the page is still moving when it is saved
    await page.evaluate(() => {
      const send = window.fetch;
      window.fetch = (...request: Parameters<typeof fetch>) => {
        if (String(request[0]).includes('/api/leads')) window.scrollBy({ top: 1500, behavior: 'smooth' });
        return send(...request);
      };
    });
    await form.getByRole('button', { name: 'Надіслати запит', exact: true }).evaluate((button) => (button as HTMLButtonElement).click());
    await expect(page.locator('.inquiry-status')).toContainText('Дякуємо!');
    await expectSentPanelInView(page);
    // and it stays there once every scroll has ended
    await pageAtRest(page);
    await expectSentPanelInView(page);
  });

  test('with reduced motion the panel is there at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/', { waitUntil: 'load' });
    await acceptOnlyEssentialCookies(page);
    await fillForSaving(page);
    await submitSaved(page);
    await expect(page.locator('.inquiry-sent')).toBeFocused();
    await expect(page.locator('.inquiry-sent')).toBeInViewport({ ratio: 1 });
  });

  test('under the configurator’s stamp on /angary as well', async ({ page }) => {
    await page.goto('/angary', { waitUntil: 'load' });
    await acceptOnlyEssentialCookies(page);
    await page.locator('.hc-summary').getByRole('link', { name: /Обговорити цю конфігурацію/ }).click();
    await expect(page.locator('#hc-inquiry form.inquiry-form .inquiry-config-brief')).toBeFocused();
    // the jump to the form is a smooth one at this width: let the page come to rest before the form is used
    await pageAtRest(page);
    await fillForSaving(page);
    await submitSaved(page);
    await expectSentPanelInView(page);
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test('the panel, above the window once the form folds, comes into view under the header and takes the focus', async ({ page }) => {
      await page.goto('/', { waitUntil: 'load' });
      await acceptOnlyEssentialCookies(page);
      // a phone folds the form behind «Залишити запит» (ConversationFormToggle)
      await page.getByRole('button', { name: /^Залишити запит/ }).tap();
      await fillForSaving(page);
      await submitSaved(page, 'tap');
      await expectSentPanelInView(page);
    });
  });
});


// generate_lead and the retry key on the production host: the tag and its events run only there (DEC-06,
// production-host.helpers.ts); the rest of this file stays on the local origin, where no event is ever queued.
test.describe('on the production host', () => {
  test.use({ baseURL: PRODUCTION_ORIGIN });
  test.beforeEach(async ({ context }, testInfo) => { await serveProductionHostLocally(context, testInfo); });

  /**
   * Until a failed send's error line has come into the window and the page has stopped: the line comes into view with a
   * smooth scroll (1C, 22.11), and its text is there before that scroll ends. A press while the page still moves fails
   * Playwright's stability check, and its retries scroll the button with `scrollIntoView({ block: 'end' | 'center' |
   * 'start' })` — smooth here as well (`scroll-behavior`): begun just before the press point is taken and still running
   * as the press is made. The press went down on the button and came up on the comment field 221 px above it; Playwright
   * checks the target on the way down only, so the click "succeeded", the browser made no submit and the retry never
   * reached /api/leads (22.11: «Received 1» once in 7 suite runs of the change-retry test). With every press held 150 ms
   * the four tests below lost a press in 33 of 40 runs, none of 40 with these waits; under CPU load, unheld, the
   * phone-edit test lost its press 2 of 10 times.
   */
  async function failedSendSettled(page: Page) {
    const line = page.locator('.inquiry-status.is-error');
    await expect(line).toContainText('Не вдалося');
    // Its scroll has begun once the line's top is in the window: it usually appears below the window, under the button
    // just pressed at the window's foot (already in view, nothing moves and both waits pass at once). Only begun — whether all of it gets there is 1C's own test, below; here the press
    // needs the page still, which the rest check gives once the scroll is under way.
    await expect.poll(() => line.evaluate((element) => element.getBoundingClientRect().top < window.innerHeight)).toBe(true);
    await pageAtRest(page);
  }

  test('lost acknowledgement retries the same lead and counts its first confirmed success once', async ({ page }) => {
    const ids: string[] = [];
    await page.route('**/api/leads', async (route) => {
      ids.push(route.request().postDataJSON().submissionId);
      if (ids.length === 1) return route.abort('failed');
      return route.fulfill({ json: { ok: true, id: 42, isNew: false } });
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Прийняти все', exact: true }).click();
    await fillInquiryFields(page);
    const conversions = () => page.evaluate(() => window.dataLayer.filter(
      (entry) => entry[0] === 'event' && entry[1] === 'generate_lead',
    ).length);
    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();
    await failedSendSettled(page);
    expect(await conversions()).toBe(0);
    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();
    await expect(page.locator('.inquiry-status')).toContainText('Дякуємо');
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
    expect(await conversions()).toBe(1);
  });

  test('a stalled lead request times out, preserving fields and the retry ID', async ({ page }) => {
    // Accelerate only the production 20s lead deadline; leave Turnstile's own deadline intact.
    await page.addInitScript(() => {
      const timeout = AbortSignal.timeout.bind(AbortSignal);
      AbortSignal.timeout = (ms: number) => timeout(ms === 20_000 ? 200 : ms);
    });
    const ids: string[] = [];
    await page.route('**/api/leads', async (route) => {
      ids.push(route.request().postDataJSON().submissionId);
      if (ids.length === 1) return;
      await route.fulfill({ json: { ok: true, id: 42, isNew: true } });
    });
    await page.goto('/');
    await fillValidInquiry(page);
    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();
    await failedSendSettled(page);
    await expect(page.getByLabel(/Ваше ім’я/)).toHaveValue('Іван Петренко');
    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();
    await expect(page.locator('.inquiry-status')).toContainText('Дякуємо');
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });

  test('editing after a lost acknowledgement sends a distinct payload with a new ID', async ({ page }) => {
    const saved = new Map<string, Record<string, unknown>>();
    const ids: string[] = [];
    await page.route('**/api/leads', async (route) => {
      const payload = route.request().postDataJSON();
      ids.push(payload.submissionId);
      if (!saved.has(payload.submissionId)) saved.set(payload.submissionId, payload);
      if (ids.length === 1) return route.abort('failed');
      return route.fulfill({ json: { ok: true, id: saved.size, isNew: true } });
    });
    await page.goto('/');
    await fillValidInquiry(page);
    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();
    await expect(page.locator('.inquiry-status')).toContainText('Якщо зміните дані, надішлемо окремий запит');
    await failedSendSettled(page);
    await page.locator('form.inquiry-form').getByLabel(/Телефон/).fill('+380681234567');
    // the focused phone field is scrolled clear of the header (its scroll-margin-top), smoothly too, and a press during
    // that scroll is lost the same way (4 of 10 runs with the press held 150 ms, before this wait)
    await pageAtRest(page);
    await page.getByRole('button', { name: 'Надіслати запит', exact: true }).click();
    await expect(page.locator('.inquiry-status')).toContainText('Дякуємо');
    expect(ids[0]).not.toBe(ids[1]);
    expect(saved.get(ids[0])?.phone).toBe('+380671234567');
    expect(saved.get(ids[1])?.phone).toBe('+380681234567');
  });

  test('a changed retry keeps its new ID if that attempt also fails', async ({ page }) => {
    const ids: string[] = [];
    await page.route('**/api/leads', async (route) => {
      ids.push(route.request().postDataJSON().submissionId);
      if (ids.length < 3) return route.abort('failed');
      return route.fulfill({ json: { ok: true, id: 42, isNew: true } });
    });
    await page.goto('/');
    await fillValidInquiry(page);
    const submit = page.getByRole('button', { name: 'Надіслати запит', exact: true });
    await submit.click();
    await failedSendSettled(page);
    await page.getByLabel('Коротко про завдання', { exact: true }).fill('Інший обсяг робіт');
    await submit.click();
    await expect.poll(() => ids.length).toBe(2);
    await failedSendSettled(page);
    await submit.click();
    await expect(page.locator('.inquiry-status')).toContainText('Дякуємо');
    expect(ids[0]).not.toBe(ids[1]);
    expect(ids[1]).toBe(ids[2]);
  });

  test('accepted lead queues its conversion without gtag and repeated acknowledgement stays deduplicated', async ({ page }) => {
    await page.route('**/api/leads', route => route.fulfill({ json: { ok: true, id: 42, isNew: false } }));
    await page.goto('/');
    await page.getByRole('button', { name: 'Прийняти все', exact: true }).click();
    await fillInquiryFields(page);
    await page.evaluate(() => { window.gtag = undefined; });
    const submit = page.getByRole('button', { name: 'Надіслати запит', exact: true });
    await submit.click();
    await expect(page.locator('.inquiry-status')).toContainText('Дякуємо');
    await sendAnother(page);
    await submit.click();
    await expect(page.getByRole('heading', { name: 'Запит надіслано' })).toBeVisible();
    await expect.poll(() => leadEvents(page, 'generate_lead')).toBe(1);
  });

  test('a broken analytics queue cannot prevent saving or rotate retry behavior incorrectly', async ({ page }) => {
    await page.route('**/api/leads', route => route.fulfill({ json: { ok: true, id: 42, isNew: false } }));
    await page.goto('/');
    await page.getByRole('button', { name: 'Прийняти все', exact: true }).click();
    await fillInquiryFields(page);
    await page.evaluate(() => { Object.freeze(window.dataLayer); });
    const submit = page.getByRole('button', { name: 'Надіслати запит', exact: true });
    await submit.click();
    await expect(page.locator('.inquiry-status')).toContainText('Дякуємо');
    await page.evaluate(() => { window.dataLayer = []; });
    await sendAnother(page);
    await submit.click();
    await expect.poll(() => leadEvents(page, 'generate_lead')).toBe(1);
  });
});

// A failed save or check is said under the button, with the number to call. Pressed by a visitor who had scrolled just
// far enough to see the button, that line landed wholly below the window on every page with the form, at 390 and 1440
// (22.11, 1C: 73 px below a 844 px window): the button came back as if nothing had happened. It comes into view now.
test.describe('a failed send is seen where the button was pressed', () => {
  const PAGES = ['/', '/napryamky', '/angary', '/zernoskhovyshcha', '/metalokonstruktsii', '/betonni-roboty', '/pokrivelni-roboty', '/pro-nas', '/yak-pratsyuiemo'];
  const inWindow = (page: Page, selector: string) => page.locator(selector).evaluate((element) => {
    const box = element.getBoundingClientRect();
    // `nearest` brings it flush with the window's bottom edge: a fraction of a pixel over is still in the window
    return box.height > 0 && box.top >= 0 && box.bottom <= window.innerHeight + 1;
  });

  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    test(`at ${viewport.width} px the save error and its call are in the window on every page with the form`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize(viewport);
      await page.route('**/api/leads', (route) => route.fulfill({ status: 500, json: { ok: false, error: 'server' } }));
      for (const path of PAGES) {
        await page.goto(path, { waitUntil: 'load' });
        if (path === PAGES[0]) await acceptOnlyEssentialCookies(page);
        const toggle = page.locator('#inquiry .conversation-form-toggle');
        if (await toggle.isVisible()) await toggle.click();
        await fillInquiryFields(page);
        const submit = page.getByRole('button', { name: 'Надіслати запит', exact: true });
        // just far enough to see the button, at the window's bottom edge
        await submit.evaluate((button) => button.scrollIntoView({ block: 'end', behavior: 'instant' }));
        await submit.click();
        await expect(page.locator('.inquiry-status.is-error'), path).toContainText(SAVE_FAILED);
        await expect.poll(() => inWindow(page, '.inquiry-status'), `${path}: the error line in the window`).toBe(true);
        await expect.poll(() => inWindow(page, '.inquiry-status-actions a[href^="tel:"]'), `${path}: its call in the window`).toBe(true);
        // the focus stays on the button, for the retry the message asks for
        await expect(submit, path).toBeFocused();
      }
    });
  }

  test('a failed check comes into view the same way, with its call', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'load' });
    await acceptOnlyEssentialCookies(page);
    const toggle = page.locator('#inquiry .conversation-form-toggle');
    if (await toggle.isVisible()) await toggle.click();
    await fillInquiryFields(page);
    await setTurnstileMode(page, 'error');
    const submit = page.getByRole('button', { name: 'Надіслати запит', exact: true });
    await submit.evaluate((button) => button.scrollIntoView({ block: 'end', behavior: 'instant' }));
    await submit.click();
    await expect(page.locator('.inquiry-status.is-error')).toContainText(VERIFICATION_FAILED.slice(0, 30));
    await expect.poll(() => inWindow(page, '.inquiry-status a[href^="tel:"]')).toBe(true);
  });
});

// Owner, 03.10: the form card is a drawing sheet on every page with #inquiry — square corners, no floating shadow, a
// strong outline and the copper top rule — and still parts from the desk photo behind it, in both themes and on a phone.
const INQUIRY_PAGES = ['/', '/napryamky', '/angary', '/zernoskhovyshcha', '/metalokonstruktsii', '/betonni-roboty', '/pokrivelni-roboty', '/pro-nas', '/yak-pratsyuiemo'];
for (const path of INQUIRY_PAGES) {
  test(`${path}: the form card is a sheet — square, flat, outlined, copper on top`, async ({ page }) => {
    for (const [width, theme] of [[1440, 'light'], [390, 'dark']] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript((value) => window.localStorage.setItem('rubikon-theme', value), theme);
      await page.goto(path, { waitUntil: 'load' });
      const card = page.locator('#inquiry form.inquiry-form');
      const style = await card.evaluate((element) => {
        // the theme's own colours, resolved the same way as the card's
        const resolve = (token: string) => {
          const probe = document.createElement('i');
          probe.style.color = `var(${token})`;
          element.appendChild(probe);
          const color = getComputedStyle(probe).color;
          probe.remove();
          return color;
        };
        const css = getComputedStyle(element);
        const paper = getComputedStyle(element).backgroundColor;
        const behind = getComputedStyle(element.closest('.conversation')!).backgroundColor;
        return {
          radii: [css.borderTopLeftRadius, css.borderTopRightRadius, css.borderBottomRightRadius, css.borderBottomLeftRadius],
          shadow: css.boxShadow,
          top: [css.borderTopWidth, css.borderTopColor],
          side: [css.borderRightWidth, css.borderRightColor],
          accent: resolve('--color-accent'),
          strong: resolve('--color-border-strong'),
          paper,
          behind,
        };
      });
      expect(style.radii, `${path} ${theme}`).toEqual(['0px', '0px', '0px', '0px']);
      expect(style.shadow, `${path} ${theme}`).toBe('none');
      expect(style.top, `${path} ${theme}`).toEqual(['2px', style.accent]);
      expect(style.side, `${path} ${theme}`).toEqual(['1px', style.strong]);
      // its own paper, not the band's colour
      expect(style.paper, `${path} ${theme}`).not.toBe(style.behind);
    }
  });
}
