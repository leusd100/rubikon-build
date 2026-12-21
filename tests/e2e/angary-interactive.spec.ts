import { expect, test, type Locator, type Page } from '@playwright/test';
import { directionHeroTraces } from '../../app/data/directionHeroTraceManifest';
import { chooseSeparateWorks, openControlGroup, openThree, scrollToMiniHold } from './configurator.helpers';
import { nextFrames } from './frames.helpers';

// The configurator's tests are about the configurator: they open /angary as a visitor who has seen the hero's first-view
// drawing (direction-hero-trace.spec holds the drawing). Its 3 s intro took 5–10 % of the first seconds' frames at CPU ×4
// (no GPU: 135–168 frames against 168–171 without it), and on CI that was the gate glide's frames (Nightly 44891291892).
const HERO_SEEN_KEY = `rubikon-hero-trace:${directionHeroTraces.angary.landscape.split('/').pop()}`;

async function openHangarPage(page: Page, dismissCookies = true) {
  await page.addInitScript((key) => { try { sessionStorage.setItem(key, '1'); } catch { /* storage unavailable: the intro plays */ } }, HERO_SEEN_KEY);
  await page.goto('/angary', { waitUntil: 'load' });
  const essentialCookies = page.getByRole('button', { name: 'Лише необхідні', exact: true });
  await expect(essentialCookies).toBeVisible({ timeout: 10_000 });
  if (dismissCookies) await essentialCookies.click();
}

async function setWidth(page: Page, value: string) {
  await openControlGroup(page, 'dimensions');
  const input = page.locator('#hc-dimension-width');
  await input.fill(value);
  await input.blur();
}

function attachmentCard(page: Page) {
  return page.locator('form.inquiry-form .inquiry-config-brief');
}

async function setLength(page: Page, value: string) {
  await openControlGroup(page, 'dimensions');
  const input = page.locator('#hc-dimension-length');
  await input.fill(value);
  await input.blur();
}

/** The configurator's drawing sheet (/angary's preview) */
function previewSheet(page: Page) {
  return page.locator('#configurator .hc-preview-sheet');
}

/** One fact of the stamp under the configurator, by its name */
function stampFact(page: Page, label: string): Locator {
  return page.locator('.hc-summary-flagship .hc-summary-facts > div').filter({ has: page.locator('dt', { hasText: label }) }).locator('dd');
}

/**
 * The frame drawing is no longer a section of its own under the configurator (07.10): it is the configurator's «Каркас»
 * step — the sheet shows the frame (ConfiguratorFrameView), and the step's panel lists what to show of it.
 */
async function openFrame(page: Page) {
  await openControlGroup(page, 'space');
  const frame = previewSheet(page).locator('.hc-frame');
  await expect(frame).toBeVisible();
  return {
    frame,
    items: page.locator('#hc-step-frame .hc-frame-item'),
    text: page.locator('#hc-step-frame .hc-frame-text'),
  };
}

/** Brings the configurator's sheet back to its own place (on a phone the mini drawing lets go of it) */
async function showWholeSheet(page: Page) {
  await page.locator('#configurator .hc-layout').evaluate((layout) => {
    window.scrollTo(0, window.scrollY + layout.getBoundingClientRect().top - 120);
  });
  await expect(page.locator('#configurator .hc-layout')).not.toHaveAttribute('data-configuring', '');
}

// The two presentation-only demos («Подивитись каркас», «Порівняти із сендвіч-панеллю») are gone (UX review 2026-10). The
// frame drawing was the section «Каркас вашого ангара» until 07.10; it is now the configurator's «Каркас» step.
test('the frame drawing follows the configuration and walks a snow and a wind load through it', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the state contract is viewport-independent');
  await openHangarPage(page);
  let { frame, items, text } = await openFrame(page);
  const stamp = previewSheet(page).locator('.sheet-stamp');
  await expect(stamp).toContainText('Приклад · 24 × 60 × 8 м');
  await expect(page.getByRole('button', { name: /Подивитись каркас|Порівняти із сендвіч-панеллю/ })).toHaveCount(0);
  // the title block's capitals keep the metre a lower-case «м» (04.10)
  await expect(stamp.locator('.sheet-unit')).toHaveText('м');
  await expect(stamp.locator('.sheet-unit')).toHaveCSS('text-transform', 'none');
  // the example's openings (two gates and a door since 19.11) are drawn on the end wall, as the configurator places them
  await expect(frame.locator('path.ft-opening')).toHaveCount(1);
  // nothing chosen yet: the whole frame, and the panel says what it offers
  await expect(items).toHaveText(['Ширина L', 'Ферма', 'Прогони й в’язі', 'Сніг на покрівлі', 'Вітер у торець']);
  // the line above the list says what it is for; under it nothing until an item is chosen (10.10)
  await expect(page.locator('#hc-step-frame .hc-frame-intro')).toContainText('Для довідки');
  await expect(text).toHaveText('');
  await expect(frame).not.toHaveAttribute('data-step', /.*/);
  // 24 m has the centre row: the width between the outer axes is not «the span»; the axes are lettered А, Б, В across it
  // and numbered for the drawn frames along it
  await items.nth(0).click();
  await expect(text).toHaveText('L — 24 м між осями крайніх колон А і В у прикладі. Центральний ряд Б ділить її на два прольоти. H — висота стіни.');
  await expect(frame.locator('[data-part~="1"] .ft-bubble')).toHaveText(['А', 'Б', 'В']);
  await expect(frame.locator('[data-part~="1"] .ft-bubble').first()).toBeVisible();
  // one numbering on the screen (07.10): the axes are shown only on «Ширина L» / «Проліт L», whose words name them; the
  // frames' numbers along the building are not drawn at all (09.10, audit F89: hidden, they still pulled the bays'
  // camera back)
  await expect(frame.locator('[data-part~="3"] :is(.ft-bubble, .ft-axis)')).toHaveCount(0);
  // the sizes by their words along their lines (10.10, owner): «L = 24 м», «H = 8 м», the frame spacing a letter alone;
  // with the centre row the span is dimensioned in two rows — the spans «12 м | 12 м», then L under them
  await expect(frame.locator('[data-part~="1"] .ft-dim-text')).toHaveText(['12 м', '12 м', 'L = 24 м', 'H = 8 м']);
  await expect(frame.locator('[data-part~="3"] .ft-dim-text')).toHaveText(['a']);
  // L names the whole width (09.10, audit F126; owner: «навести лад з a L H»): at the middle of its line, between the
  // spans' row and the axes' bubbles — Б's bubble under it, not beside it («Б L») — and Б's column lit with the outer ones
  const span = await frame.evaluate((root) => {
    const box = (element: Element) => element.getBoundingClientRect();
    const words = [...root.querySelectorAll('[data-part~="1"] .ft-dim-text')];
    const letter = box(words.find((element) => element.textContent?.startsWith('L'))!);
    const spans = words.filter((element) => /^\d/.test(element.textContent ?? '')).map(box);
    const bubbles = [...root.querySelectorAll('[data-part~="1"] .ft-bubble circle')].map(box);
    return {
      at: (letter.left + letter.right) / 2,
      top: letter.top,
      bottom: letter.bottom,
      // the rows slope, so a span's words may stand lower on the screen than L's: what counts is that they never meet
      spansOnL: spans.filter((rect) => rect.left < letter.right && rect.right > letter.left && rect.top < letter.bottom && rect.bottom > letter.top).length,
      a: bubbles[0].x + bubbles[0].width / 2, c: bubbles[2].x + bubbles[2].width / 2,
      bTop: bubbles[1].top,
      columns: root.querySelector('[data-part="1 2"] .ft-member')!.getAttribute('d')!.split('M').filter(Boolean).length,
    };
  });
  expect(Math.abs(span.at - (span.a + span.c) / 2)).toBeLessThanOrEqual(3);
  expect(span.spansOnL).toBe(0);
  expect(span.bottom).toBeLessThanOrEqual(span.bTop);
  expect(span.columns).toBe(3);
  // one way for the three dimensions (10.10: L measured between the outer columns' axes, its own extension lines down
  // from under the footings): H and a with their line, a 45° tick at each end and two extension lines; L in two rows —
  // the spans' line, its three ticks and Б's extension line, then L's line, its two ticks and the two extension lines
  const runs = await frame.evaluate((root) => [...root.querySelectorAll('.ft-dim')].map((path) => path.getAttribute('d')!.split('M').filter(Boolean).length));
  expect(runs.sort((x, y) => x - y)).toEqual([5, 5, 10]);
  // the shown item pressed again goes back to the whole frame
  await items.nth(0).click();
  await expect(items.nth(0)).toHaveAttribute('aria-pressed', 'false');
  await expect(frame).not.toHaveAttribute('data-step', /.*/);
  await expect(frame.locator('[data-part~="1"] .ft-bubble').first()).toBeHidden();

  await setWidth(page, '16');
  // the configurator's stamp marks the value that changed
  await expect(page.locator('.hc-stamp-row .hc-summary-dimensions')).toHaveClass(/is-changed/);
  ({ frame, items, text } = await openFrame(page));
  await expect(stamp).toContainText('Ваш ангар · 16 × 60 × 8 м');
  await expect(items.nth(1)).toHaveText('Рама');
  await items.nth(1).click();
  await expect(text).toContainText('Для ширини 16 м на попередній схемі показано портальну раму');
  // a clear span's two axes are lettered in sequence, А and Б (04.10: А and В skipped Б)
  await items.nth(0).click();
  await expect(text).toHaveText('Проліт L — відстань між осями крайніх колон А і Б: 16 м у вашій конфігурації. Усередині колон немає. H — висота стіни.');
  await expect(frame.locator('[data-part~="1"] .ft-bubble')).toHaveText(['А', 'Б']);
  // a clear span: L in one row, no spans' row over it
  await expect(frame.locator('[data-part~="1"] .ft-dim-text')).toHaveText(['L = 16 м', 'H = 8 м']);
  // a short building is drawn whole and a long one to a break after three bays: four frames at 18 m as at 60 m, three at
  // 12 m — counted by their footings, a frame's two (the frames' axis numbers are not drawn since 09.10)
  const footings = () => frame.locator('.ft-footing').count();
  await setLength(page, '18');
  ({ frame, items, text } = await openFrame(page));
  const fourFrames = await footings();
  await setLength(page, '12');
  ({ frame, items, text } = await openFrame(page));
  expect(await footings()).toBe(fourFrames - 2);
  await setLength(page, '60');
  ({ frame, items, text } = await openFrame(page));
  expect(await footings()).toBe(fourFrames);

  // each step holds as long as it builds, and its progress bar fills as long
  const durations = ['4200ms', '4800ms', '5200ms', '6400ms', '7600ms'];
  for (const index of [0, 1, 2, 3, 4]) {
    await items.nth(index).click();
    await expect(items.nth(index)).toHaveAttribute('aria-pressed', 'true');
    await expect(frame).toHaveAttribute('data-step', String(index + 1));
    expect(await frame.evaluate((element) => (element as HTMLElement).style.getPropertyValue('--dn-step-ms'))).toBe(durations[index]);
  }
  // step 3 names the end wall's posts with the other members
  await items.nth(2).click();
  await expect(frame.locator('[data-tags="3"] .ft-tag')).toHaveCount(4);
  await expect(frame.locator('[data-tags="3"] .ft-tag').filter({ hasText: 'фахверку' })).toHaveCount(1);
  // steps 4 and 5 follow a load through the frame, with the chain it takes over the drawing; the other steps do not
  const snow = frame.locator('g[data-load="snow"]');
  const wind = frame.locator('g[data-load="wind"]');
  const snowChain = frame.locator('.ft-chain[data-load="snow"]');
  const windChain = frame.locator('.ft-chain[data-load="wind"]');
  await items.nth(3).click();
  await expect(snow).toHaveCSS('opacity', '1');
  await expect(wind).toHaveCSS('opacity', '0');
  await expect(snowChain).toBeVisible();
  await expect(windChain).toBeHidden();
  await expect(snowChain.locator('li')).toHaveText(['Покрівля', 'Прогони', 'Ригель рами', 'Колони', 'Фундаменти', 'Ґрунт']);
  await items.nth(4).click();
  await expect(wind).toHaveCSS('opacity', '1');
  await expect(windChain).toBeVisible();
  await expect(snowChain).toBeHidden();
  await expect(windChain.locator('li')).toHaveText(['Торцева стіна', 'Стійки фахверку', 'В’язі покрівлі', 'В’язі стін', 'Фундаменти']);
  // …then, once the chain has lit, the first bay leans as it would without the bracing, with the note that says so
  await expect(text).toContainText('Без в’язей рами схилилися б уздовж будівлі, як доміно, — в’язі тримають їх рівно.');
  await expect(frame.locator('.ft-note')).toHaveText('Деформацію показано умовно, у збільшеному масштабі');
  await expect(wind.locator('.ft-ghost')).toHaveCSS('animation-name', 'ft-ghost');
  await expect(frame.locator('.ft-note')).toHaveCSS('animation-name', 'ft-ghost');
  await expect(wind.locator('.ft-link[data-brace]').first()).toHaveCSS('animation-name', 'ft-light, ft-unbraced');
  await items.nth(0).click();
  await expect(snow).toHaveCSS('opacity', '0');
  await expect(wind).toHaveCSS('opacity', '0');
  await expect(snowChain).toBeHidden();
  await expect(windChain).toBeHidden();
  // it attaches nothing: the brief is attached by the width edit, not by the drawing
  await expect(attachmentCard(page)).toContainText('16 × 60 × 8 м');
});

// Owner decision, 04.10: reduced motion makes the wind step static and complete — the leaning bay is drawn, and its note
// shows in a row of its own under the chain, so the step shows what its text says. Nothing animates.
test('without motion the wind step stands complete: the leaning bay and its note drawn, nothing moving', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the motion contract is viewport-independent');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHangarPage(page);
  const { frame, items } = await openFrame(page);
  // without motion there is nothing to play
  await expect(page.locator('#hc-step-frame .dn-control')).toHaveCount(0);
  await items.nth(4).click();
  await expect(frame.locator('.ft-chain[data-load="wind"]')).toBeVisible();
  for (const selector of ['[data-load="wind"] .ft-ghost', '.ft-note']) {
    await expect(frame.locator(selector)).toHaveCSS('animation-name', 'none');
    await expect(frame.locator(selector)).toHaveCSS('opacity', '1');
  }
  await expect(frame.locator('[data-load="wind"] .ft-link[data-brace]').first()).toHaveCSS('opacity', '1');
  // the note under the chain, not over it
  const chain = await frame.locator('.ft-chain[data-load="wind"]').boundingBox();
  const note = await frame.locator('.ft-note').boundingBox();
  expect(note!.y).toBeGreaterThanOrEqual(chain!.y + chain!.height - 1);
  expect(await frame.evaluate((root) => root.getAnimations({ subtree: true }).filter((animation) => animation.playState === 'running').length)).toBe(0);
});

// Owner decision, 04.10: «Пауза» stops every motion of the tour — the falling snow, the gusts and the running drops
// included — and none of it runs while the drawing is out of view; a step the visitor chooses settles once built. On
// the configurator's «Каркас» (07.10) nothing plays by itself: «Показати по черзі» plays the steps once.
test('«Пауза» stops all the frame tour\'s motion, and nothing loops out of view or on a chosen step', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the motion contract is viewport-independent');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  // the page's timers on a clock the test can run ahead: time flows as usual until it does
  await page.clock.install();
  await openHangarPage(page);
  const { frame, items } = await openFrame(page);
  const control = page.locator('#hc-step-frame .dn-control');
  const looping = () => page.evaluate(() => document.getAnimations().filter((animation) => animation.playState === 'running'
    && animation.effect?.getTiming().iterations === Infinity
    && (animation.effect as KeyframeEffect).target?.closest('#configurator .hc-frame')).length);
  // the visitor came to set up a hangar, not to watch: past the moment a tour would start (useDrawingTour's first beat
  // is 1.2 s) — every timer due in 2 s fired — the frame still waits
  await page.clock.runFor(2000);
  await expect(frame).not.toHaveAttribute('data-touring', /.*/);
  await expect(frame).not.toHaveAttribute('data-step', /.*/);
  // the words are the button's own name (09.10, audit F44), and a click on them plays — the button says what it does,
  // «Зупинити показ» while the tour plays (it said the state, «Показуємо по черзі», beside the button)
  await expect(control).toHaveAccessibleName('Показати по черзі');
  // played from a load step: it runs, and loops while it does
  await items.nth(3).click();
  await page.locator('#hc-step-frame .hc-frame-play').getByText('Показати по черзі', { exact: true }).click();
  await expect(frame).toHaveAttribute('data-touring', 'true');
  await expect(frame).toHaveAttribute('data-step', '4');
  await expect(control).toHaveAccessibleName('Зупинити показ');
  await expect.poll(looping, { timeout: 5_000 }).toBeGreaterThan(0);
  await control.click();
  await expect(frame).not.toHaveAttribute('data-touring', /.*/);
  await expect(frame).toHaveAttribute('data-step', '4');
  await expect.poll(looping).toBe(0);
  // played again, then scrolled out of view: the tour pauses and its loops stop with it
  await control.click();
  await expect(frame).toHaveAttribute('data-touring', 'true');
  await expect.poll(looping, { timeout: 5_000 }).toBeGreaterThan(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(frame).not.toHaveAttribute('data-touring', /.*/);
  await expect.poll(looping).toBe(0);
  // a chosen load step builds its chain, then stands complete
  await page.locator('#hc-step-frame').scrollIntoViewIfNeeded();
  await items.nth(4).click();
  await expect(frame.locator('.ft-chain[data-load="wind"]')).toBeVisible();
  // Past the step's own time (7.6 s) every timer of the page has fired; a loop counts as soon as its rule applies, through
  // its delay too
  await page.clock.runFor(8000);
  expect(await looping()).toBe(0);
});

/** Every CSS transition in it — what it changes, on which element — with its whole time, ms, delay included; then each
 *  waited out, for `bound` ms at most (one replaced by a newer change is cancelled, not finished): what still runs then is
 *  named in `pending` */
function transitionsOut(target: Locator, bound = 5_000) {
  return target.evaluate(async (element, most) => {
    const name = (animation: Animation) => {
      const effect = animation.effect as KeyframeEffect | null;
      const on = effect?.target as Element | null;
      return `${on ? [on.tagName.toLowerCase(), ...on.classList].join('.') : '?'}${effect?.pseudoElement ?? ''} ${(animation as CSSTransition).transitionProperty}`;
    };
    const transitions = element.getAnimations({ subtree: true }).filter((animation) => animation instanceof CSSTransition);
    const seen = transitions.map((animation) => ({ what: name(animation), length: Number(animation.effect?.getComputedTiming().endTime) }));
    const timeout = new Promise<void>((resolve) => { setTimeout(resolve, most); });
    await Promise.race([Promise.all(transitions.map((animation) => animation.finished.catch(() => undefined))), timeout]);
    return { seen, pending: transitions.filter((animation) => animation.playState === 'running' || animation.playState === 'paused').map(name) };
  }, bound);
}

/** All but instant, as the site's reduced-motion rule makes every transition (.01 ms, globals.css), and none left running */
function expectInstant(settled: Awaited<ReturnType<typeof transitionsOut>>, what: string) {
  expect(settled.seen.filter((transition) => !(transition.length < 1)), what).toEqual([]);
  expect(settled.pending, what).toEqual([]);
}

/** contrastOf reads three channels and drops any alpha: a colour it is given must be an opaque rgb() */
const expectOpaque = (colour: string, what: string) => expect(colour, what).toMatch(/^rgb\(\d+, \d+, \d+\)$/);

/** WCAG contrast of two computed rgb() colours */
function contrastOf(foreground: string, background: string) {
  const luminance = (color: string) => {
    const [r, g, b] = color.match(/\d+(\.\d+)?/g)!.slice(0, 3).map((value) => {
      const channel = Number(value) / 255;
      return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

// The node numbers on «Ферма» take the pointer (09.10, audit F09): the invisible snow and wind layers, drawn after them,
// caught every click at a number's centre (0 of 5), so only the buttons under the drawing opened a node. The chosen node
// is filled in the copper of text, its name and number at 4.5 : 1 or more (audit F47: 3.78 : 1 on --color-accent).
for (const theme of ['light', 'dark'] as const) {
  test(`a node's number on the frame opens the node from its centre, in ${theme}`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile-chromium', 'the pointer contract is viewport-independent');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript((value) => window.localStorage.setItem('rubikon-theme', value), theme);
    await openHangarPage(page);
    const { frame, items } = await openFrame(page);
    await items.nth(1).click();
    await showWholeSheet(page);
    const buttons = page.locator('#hc-step-frame .hc-frame-node');
    await expect(buttons).toHaveCount(5);
    for (let index = 0; index < 5; index += 1) {
      const ring = (await frame.locator('.ft-node-ring').nth(index).boundingBox())!;
      const centre = [ring.x + ring.width / 2, ring.y + ring.height / 2] as const;
      const hit = await page.evaluate(([x, y]) => {
        const element = document.elementFromPoint(x, y);
        return { node: Boolean(element?.closest('g.ft-node')), cursor: element ? getComputedStyle(element).cursor : '' };
      }, centre);
      expect(hit, `node ${index + 1}`).toEqual({ node: true, cursor: 'pointer' });
      // a mark lights under the pointer already (:hover and [data-on] share its fills): that change is all but instant too
      await page.mouse.move(...centre);
      expectInstant(await transitionsOut(frame), `node ${index + 1}'s mark under the pointer`);
      await page.mouse.click(...centre);
      await expect(buttons.nth(index)).toHaveAttribute('aria-pressed', 'true');
      await expect(frame).toHaveAttribute('data-node', /.+/);
      // Pressed, the button changes colour by CSS transitions only because the site's reduced-motion rule gives every
      // property one (.01 ms, globals.css; the button declares none), and Chrome starts them a frame or more later — up to
      // three, ~90 ms, unloaded. Read before that, the button is still the one not pressed: Deep Graphite words on no fill,
      // which contrastOf read as black, 1.30 : 1 (Main Regression, 16.10, light; in Dark the same misread passed, 18.8 : 1).
      // So its colours are read once its own transitions are through, each all but instant, and each colour that goes into
      // contrastOf is an opaque one — the words, the fill and the node's number on it
      expectInstant(await transitionsOut(buttons.nth(index)), `node ${index + 1}'s button`);
      const colours = await buttons.nth(index).evaluate((button) => ({ text: getComputedStyle(button).color, fill: getComputedStyle(button).backgroundColor }));
      expectOpaque(colours.text, `node ${index + 1}'s button`);
      expectOpaque(colours.fill, `node ${index + 1}'s button`);
      expect(contrastOf(colours.text, colours.fill), `node ${index + 1}'s button`).toBeGreaterThanOrEqual(4.5);
      const number = await buttons.nth(index).locator('.hc-frame-node-number').evaluate((digit) => getComputedStyle(digit).color);
      expectOpaque(number, `node ${index + 1}'s number`);
      expect(contrastOf(number, colours.fill), `node ${index + 1}'s number`).toBeGreaterThanOrEqual(4.5);
      expectInstant(await transitionsOut(frame.locator('.ft-node[data-on]')), `node ${index + 1}'s mark`);
      const mark = await frame.locator('.ft-node[data-on]').evaluate((node) => ({
        number: getComputedStyle(node.querySelector('.ft-node-number')!).fill, ring: getComputedStyle(node.querySelector('.ft-node-ring')!).fill,
      }));
      expectOpaque(mark.number, `node ${index + 1}'s mark`);
      expectOpaque(mark.ring, `node ${index + 1}'s mark`);
      expect(contrastOf(mark.number, mark.ring), `node ${index + 1}'s mark`).toBeGreaterThanOrEqual(4.5);
      // back to the whole frame, from its button
      await buttons.nth(index).click();
      await expect(frame).not.toHaveAttribute('data-node', /.*/);
    }
  });
}

// The title block keeps its geometry through the frame's steps (04.10): at 1100 px «Що показано» broke a letter a line and
// the sheet changed height on every step; at 1440 the cells jumped ~40 px as the tour started; at 320–360 the caption
// grew a line on some steps. The configurator's sheet carries the frame's caption in the same cell (07.10).
// 08.10: at 360 and 320 px «Металева ферма · Центральний ряд опор» took a second line in «Що показано» (cell 42 → 57 px,
// sheet 403 → 418 px) — the configurator's sheet shows one caption at a time; a phone now keeps two lines for every
// frame caption (configurator-sheet.css), so the title block holds still from step to step.
for (const width of [1440, 1280, 1100, 768, 360, 320]) {
  test(`the frame's title block keeps its size and place from step to step at ${width}px`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile-chromium', 'the explicit viewport matrix runs once');
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/angary', { waitUntil: 'load' });
    const { frame, items } = await openFrame(page);
    const sheet = previewSheet(page);
    const measure = () => sheet.evaluate((element) => {
      const stamp = element.querySelector('.sheet-stamp')!;
      return {
        // on a phone the sheet may be held as the mini drawing: the same sheet in either state, step to step
        mini: element.closest('.hc-layout')!.hasAttribute('data-configuring'),
        height: Math.round(element.getBoundingClientRect().height),
        cells: [...stamp.children].map((cell) => `${Math.round(cell.getBoundingClientRect().left)}:${Math.round(cell.getBoundingClientRect().width)}:${Math.round(cell.getBoundingClientRect().height)}`).join(' '),
      };
    });
    await showWholeSheet(page);
    // never a letter a line: the caption keeps a readable column
    expect(await sheet.locator('.sheet-cell-main').evaluate((element) => element.getBoundingClientRect().width)).toBeGreaterThanOrEqual(150);
    const overview = await measure();
    for (const index of [0, 1, 2, 3, 4]) {
      await items.nth(index).click();
      await expect(frame).toHaveAttribute('data-step', String(index + 1));
      await showWholeSheet(page);
      expect(await measure(), `step ${index + 1}`).toEqual(overview);
    }
    // and the shown step's caption is the one in the title block
    await expect(sheet.locator('.sheet-cell-main')).toContainText('Шлях навантаження від вітру');
  });
}

// The frame's own section stacked on a tablet (04.10: beside the copy the camera was 268 × 164 px at 768). On the
// configurator (07.10) the sheet and the controls stack the same way: the frame's camera takes the sheet's full width,
// and the step's list of what to show follows it.
test('on a tablet the frame view stacks: the sheet takes the full width, the step\'s list follows it', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the explicit viewport runs once');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [768, 1000]) {
    await page.setViewportSize({ width, height: 1024 });
    await page.goto('/angary', { waitUntil: 'load' });
    await openFrame(page);
    const camera = await previewSheet(page).locator('.ft-window').boundingBox();
    const list = await page.locator('#hc-step-frame .hc-frame-list').boundingBox();
    expect(camera!.width, `${width}`).toBeGreaterThan(width - 160);
    expect(list!.y).toBeGreaterThan(camera!.y + camera!.height);
  }
});

// «Змінити габарити ↑» under the frame drawing (04.10) went with the frame's own section (07.10): the frame is a step of
// the configurator now. The way between the steps is the step's own «Далі» / «←», which brings the tabs back into view.
test('on a wide screen «Далі» under a step opens the next one and brings its tab back into view', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the phone has its own test (under the mini drawing)');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHangarPage(page);
  for (const viewport of [{ width: 1440, height: 900 }, { width: 820, height: 1180 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/angary', { waitUntil: 'load' });
    await openControlGroup(page, 'dimensions');
    const next = page.locator('#hc-step-size .hc-step-next');
    await expect(next).toHaveText(/Далі: Стіни й ворота/);
    await next.scrollIntoViewIfNeeded();
    await next.click();
    const tab = page.locator('#hc-step-shell-tab');
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await expect(tab).toBeFocused();
    await expect(page.locator('#hc-step-shell')).toBeVisible();
    await expect(page.locator('#hc-step-size')).toBeHidden();
    // the tabs just under the site header, the step's first answers on the screen. On a portrait tablet the whole sheet
    // stays stuck under the header (09.10, audit F22): the tabs land right under it, the drawing in view.
    const header = await page.locator('.site-header').evaluate((element) => element.getBoundingClientRect().bottom);
    const sheet = page.locator('#configurator .hc-preview-surface');
    const tabTop = () => tab.evaluate((element) => element.getBoundingClientRect().top);
    if (viewport.width < 1024) {
      expect(await sheet.evaluate((element) => element.getBoundingClientRect().top)).toBeCloseTo(header, 0);
      const sheetBottom = await sheet.evaluate((element) => element.getBoundingClientRect().bottom);
      await expect.poll(tabTop).toBeGreaterThanOrEqual(sheetBottom - 1);
      expect(await tabTop()).toBeLessThanOrEqual(sheetBottom + 16);
    } else {
      await expect.poll(tabTop).toBeGreaterThanOrEqual(header - 1);
      expect(await tabTop()).toBeLessThan(viewport.height / 2);
    }
    const first = await page.locator('#hc-step-shell input[name="hc-envelope"]').first().locator('xpath=..').boundingBox();
    expect(first!.y + first!.height).toBeLessThan(viewport.height);
  }
});

// Every name, axis bubble and dimension's words a step shows sits whole inside that step's camera window, clear of the
// others the step shows and of the footings — at a phone's sizes too (03.10). The legend sits in its own band above the
// window. Since 10.10 the sizes are words along their lines («L = 24 м», turned with a slanted or upright line), and
// step 3 places «прогони» above the roof (owner).
for (const [width, length] of [['24', '60'], ['12', '18'], ['50', '120']] as const) {
  test(`the frame's labels stay inside each step's camera at ${width} × ${length} m`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openHangarPage(page);
    await setWidth(page, width);
    await setLength(page, length);
    const { frame, items } = await openFrame(page);
    for (const step of [1, 2, 3]) {
      await items.nth(step - 1).click();
      await showWholeSheet(page);
      await expect(frame).toHaveAttribute('data-step', String(step));
      // the names fade in over 0.3 s, the other steps' words fade out: measured once the drawing stands still
      if (step > 1) await expect(frame.locator(`[data-tags="${step}"]`)).toHaveCSS('opacity', '1');
      await expect.poll(() => frame.evaluate((root) => root.getAnimations({ subtree: true }).filter((animation) => animation.playState === 'running').length)).toBe(0);
      const { count, problems } = await frame.evaluate((root, shown) => {
        const camera = root.querySelector('.ft-window')!.getBoundingClientRect();
        const context = document.createElement('canvas').getContext('2d')!;
        // a text's inked box (its em box is a third taller than the letters), turned as the text is — a dimension's words
        // lie along its line (10.10) — and a bubble's circle's
        const box = (element: Element) => {
          if (element.tagName !== 'text') return element.querySelector('circle')!.getBoundingClientRect();
          const style = getComputedStyle(element);
          context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const matrix = (element as SVGTextElement).getScreenCTM()!;
          const onScreen = (x: number, y: number) => [matrix.a * x + matrix.c * y + matrix.e, matrix.b * x + matrix.d * y + matrix.f] as const;
          // a name on two rows is measured row by row; a dimension's letter and its value are one row
          const rows = element.querySelectorAll('tspan[x]').length ? [...element.querySelectorAll('tspan')] : [element];
          const rects = rows.map((row) => {
            const text = row as SVGTextContentElement;
            const first = text.getStartPositionOfChar(0);
            const last = text.getEndPositionOfChar(text.getNumberOfChars() - 1);
            const metrics = context.measureText(row.textContent ?? '');
            const top = first.y - metrics.actualBoundingBoxAscent;
            const bottom = first.y + metrics.actualBoundingBoxDescent;
            const corners = [onScreen(first.x, top), onScreen(last.x, top), onScreen(first.x, bottom), onScreen(last.x, bottom)];
            const [xs, ys] = [corners.map(([x]) => x), corners.map(([, y]) => y)];
            return new DOMRect(Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
          });
          const left = Math.min(...rects.map((rect) => rect.left));
          const top = Math.min(...rects.map((rect) => rect.top));
          return new DOMRect(left, top, Math.max(...rects.map((rect) => rect.right)) - left, Math.max(...rects.map((rect) => rect.bottom)) - top);
        };
        const selectors: Record<number, string> = {
          1: '[data-part~="1"] :is(.ft-bubble, .ft-letter)',
          2: '[data-tags="2"] .ft-tag',
          3: ':is([data-tags="3"] .ft-tag, [data-part~="3"] .ft-bubble, [data-part~="3"] .ft-letter)',
        };
        // only what is drawn: the configurator's sheet does not show the frames' axis numbers (07.10, one numbering)
        const drawn = (element: Element) => {
          for (let node: Element | null = element; node && node !== root; node = node.parentElement) if (getComputedStyle(node).display === 'none') return false;
          return true;
        };
        // …and what this step shows: another step's words stand faded out (opacity 0) where they are, so a name may lie
        // over them — «стійки фахверку» over L's «L = 50 м», hidden on «Прогони й в’язі»
        const visible = (element: Element) => {
          for (let node: Element | null = element; node && node !== root; node = node.parentElement) {
            const style = getComputedStyle(node);
            if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
          }
          return true;
        };
        const labels = [...root.querySelectorAll(selectors[shown])].filter(drawn);
        const others = [...root.querySelectorAll('.ft-bubble, .ft-letter')].filter(visible);
        const name = (element: Element) => element.textContent;
        const found: string[] = [];
        const footings = [...root.querySelectorAll<SVGPathElement>('.ft-footing')].map((path) => path.getBoundingClientRect());
        for (const label of labels) {
          const rect = box(label);
          if (rect.left < camera.left - 1 || rect.top < camera.top - 1 || rect.right > camera.right + 1 || rect.bottom > camera.bottom + 1) found.push(`${name(label)} leaves the camera`);
          for (const other of [...labels, ...others]) {
            if (other === label || other.contains(label) || label.contains(other)) continue;
            const against = box(other);
            if (label.classList.contains('ft-bubble') && other.classList.contains('ft-bubble')) {
              // two circles: apart by more than their radii, with a little air
              const apart = Math.hypot(rect.x + rect.width / 2 - against.x - against.width / 2, rect.y + rect.height / 2 - against.y - against.height / 2);
              if (apart < (rect.width + against.width) / 2 + 2) found.push(`${name(label)} × ${name(other)}`);
              continue;
            }
            if (rect.left + 1 < against.right && against.left + 1 < rect.right && rect.top + 1 < against.bottom && against.top + 1 < rect.bottom) found.push(`${name(label)} × ${name(other)}`);
          }
          // a footing's own box is generous (a dashed cube): a name may not reach into it
          if (label.classList.contains('ft-tag') && footings.some((footing) => rect.left + 1 < footing.right && footing.left + 1 < rect.right && rect.top + 1 < footing.bottom && footing.top + 1 < rect.bottom)) found.push(`${name(label)} × a footing`);
        }
        return { count: labels.length, problems: [...new Set(found)] };
      }, step);
      // never vacuous: each step draws names to check
      expect(count, `step ${step}`).toBeGreaterThan(0);
      expect(problems, `step ${step}`).toEqual([]);
    }
  });
}

/** The walls and the roof one by one: folded under «Налаштувати окремо», below «Який ангар потрібен?» (10.10) */
async function openShellApart(page: Page) {
  await openControlGroup(page, 'envelope');
  const apart = page.locator('#hc-step-shell details.hc-more');
  if (!(await apart.evaluate((details) => (details as HTMLDetailsElement).open))) await apart.locator('summary').click();
  await expect(page.getByRole('radiogroup', { name: 'Стіни', exact: true })).toBeVisible();
}

// «Чому це важливо» under the groups is gone (07.10, simplicity pass: one way round the configurator) — the summary half
// of this test stays.
test('the summary carries the scope-aware choices; the foundation is not the visitor\'s choice', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the state contract is viewport-independent');
  await openHangarPage(page);

  await openShellApart(page);
  await page.getByRole('radiogroup', { name: 'Стіни', exact: true }).getByText('Сендвіч-панель', { exact: true }).click();
  // 07.10: «Утеплення» stays the thermal answer, and says where the panels bring insulation; the materials one by one
  await expect(stampFact(page, 'Утеплення')).toHaveText('Лише в стінах (сендвіч-панелі)');
  // the cladding by its surfaces (10.10, audit F36), each named when they differ
  await expect(stampFact(page, 'Стіни й покрівля')).toHaveText('Стіни — сендвіч-панель, покрівля — профнастил');
  // the answer whose materials were changed one by one no longer promises them on its tile (10.10)
  await expect(page.locator('#hc-envelope-panel label:has(input[name="hc-envelope"]:checked) .hc-tile-detail')).toContainText('налаштовано окремо');

  await chooseSeparateWorks(page);
  await page.getByRole('checkbox', { name: 'Стіни', exact: true }).uncheck();
  await expect(page.locator('.hc-summary-flagship .hc-summary-facts')).not.toContainText('Ворота');
  // the one surface asked for names the row
  await expect(stampFact(page, 'Покрівля')).toHaveText('Профнастил');
  // the foundation type is not the visitor's choice on /angary (owner, 03.10)
  await expect(page.locator('#hc-foundation-heading, input[name="hc-foundation-type"]')).toHaveCount(0);
});

// Beauty pass (07.10): a chosen answer is filled graphite, with a copper tick; the filled copper stays the actions'.
test('a chosen option is graphite with a copper tick; a copper fill is left for actions', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the state contract is viewport-independent');
  await openHangarPage(page);
  // an answer: «Ще не знаю», chosen from the start on «Задача», is outlined, not filled (10.10, audit F110;
  // configurator-polish.spec) — the walls' step has answers chosen from the start
  await openControlGroup(page, 'openings');
  const chosen = page.locator('#configurator .hc-option-card input:checked:not([value="unknown"], [value=""]) + span').first();
  await expect(chosen).toBeVisible();
  const text = await page.locator('body').evaluate((element) => getComputedStyle(element).color);
  const accent = await page.evaluate(() => {
    const probe = document.createElement('i');
    probe.style.color = 'var(--color-accent)';
    document.body.appendChild(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });
  await expect(chosen).toHaveCSS('background-color', text);
  expect(await chosen.evaluate((element) => getComputedStyle(element, '::before').borderLeftColor)).toBe(accent);
  expect(await chosen.evaluate((element) => getComputedStyle(element, '::before').opacity)).toBe('1');
  const action = page.locator('.hc-summary-action');
  expect(await action.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(text);
});

for (const safeTop of [0, 47]) test(`on a phone the model stays under the header while the parameters are set, never covers the summary, and lets go above the controls${safeTop ? ' with a simulated safe area' : ''}`, async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the explicit mobile viewport runs once');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHangarPage(page);
  if (safeTop) await page.addStyleTag({ content: `body { --phone-hero-safe-top: ${safeTop}px !important; }` });
  await expect(page.locator('.site-header')).toHaveCSS('height', `${67 + safeTop}px`);
  const stage = page.locator('#configurator .hc-preview-surface');
  const header = await page.locator('.site-header').evaluate((element) => Math.round(element.getBoundingClientRect().height));

  await openControlGroup(page, 'scope');
  // into the step: the mini drawing holds once the sheet's bottom edge, not its top, reaches its line (09.10, audit F120)
  await scrollToMiniHold(page);
  expect(await stage.evaluate((element) => Math.round(element.getBoundingClientRect().top))).toBe(header);
  const stageHeight = await stage.evaluate((element) => element.getBoundingClientRect().height);
  expect(stageHeight).toBeLessThan(844 * 0.3);
  // the mini drawing folds to its sizes' line on request, and comes back (07.10)
  const fold = stage.getByRole('button', { name: 'Згорнути', exact: true });
  await fold.click();
  await expect(stage).toHaveClass(/is-folded/);
  await expect(stage.locator('.sheet-image')).toBeHidden();
  await expect(stage.locator('.hc-sheet-readout')).toContainText('24 × 60 × 8 м');
  expect(await stage.evaluate((element) => element.getBoundingClientRect().height)).toBeLessThan(stageHeight);
  const unfold = stage.getByRole('button', { name: 'Показати креслення', exact: true });
  // its words are its state, said once (10.10, audit F131)
  await expect(unfold).not.toHaveAttribute('aria-expanded');
  await unfold.click();
  await expect(stage.locator('.sheet-image')).toBeVisible();
  await expect(stage.getByRole('button', { name: 'Згорнути', exact: true })).not.toHaveAttribute('aria-expanded');

  // Past the controls the model stays small, out of sight: grown back above the screen it pushed the summary down
  // under the finger (03.10). It cannot stick beyond the layout, so nothing covers the summary, and nothing moves.
  await page.locator('.hc-summary-disclaimer').scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 200));
  const summary = page.locator('.hc-summary-flagship');
  const summaryTop = await summary.evaluate((element) => element.getBoundingClientRect().top);
  expect(await stage.evaluate((element) => element.getBoundingClientRect().bottom)).toBeLessThanOrEqual(summaryTop);
  // what would move it is the mini drawing letting go: observers and a frame (useMiniPreview), so a span in frames, 300 ms at 60 Hz
  await nextFrames(page, 18);
  expect(await summary.evaluate((element) => element.getBoundingClientRect().top)).toBeCloseTo(summaryTop, 0);
  // Back above the controls it lets go, and the model grows in view
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator('#configurator .hc-layout')).not.toHaveAttribute('data-configuring', '');
});

test('the mini preview rebuilds its hold line when only the header safe area changes', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the explicit phone viewport runs once');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHangarPage(page);
  const safeArea = await page.addStyleTag({ content: 'body { --phone-hero-safe-top: 47px !important; }' });
  await expect(page.locator('.site-header')).toHaveCSS('height', '114px');
  await openControlGroup(page, 'scope');
  await scrollToMiniHold(page, 10);
  // The controls are just above the old hold line. Removing only header padding puts them below the new line;
  // the whole sheet must return even though no step, viewport, or drawing size has changed.
  await safeArea.evaluate((element) => { element.parentNode?.removeChild(element); });
  await expect(page.locator('.site-header')).toHaveCSS('height', '67px');
  await expect(page.locator('#configurator .hc-layout')).not.toHaveAttribute('data-configuring', '');
});

/** Scrolls just past the configurator's stamp, where the phone's «До заявки» may show */
async function scrollPastSummary(page: Page) {
  await page.evaluate(() => {
    const element = document.querySelector('.hc-summary-flagship');
    if (element) window.scrollTo(0, window.scrollY + element.getBoundingClientRect().bottom + 1);
  });
}

test('mobile inquiry CTA follows attachment, form and overlay conditions', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the explicit mobile viewport runs once');
  await page.setViewportSize({ width: 390, height: 844 });
  await openHangarPage(page, false);
  await setWidth(page, '30');

  const stickyCta = page.getByRole('link', { name: /До заявки/ });
  await expect(stickyCta).toBeHidden();
  // The cookie strip no longer hides the shortcut (08.10, from main #160): past the summary it stands above the strip,
  // never under or over it
  await scrollPastSummary(page);
  await expect(stickyCta).toBeVisible();
  const banner = page.locator('.cookie-banner');
  await expect(banner).toBeVisible();
  const bannerTop = await banner.evaluate((element) => element.getBoundingClientRect().top);
  await expect.poll(() => stickyCta.evaluate((element) => element.getBoundingClientRect().bottom)).toBeLessThanOrEqual(bannerTop + 1);
  await page.getByRole('button', { name: 'Лише необхідні', exact: true }).click();
  await expect(banner).toBeHidden();
  await expect(stickyCta).toBeVisible();
  // the strip gone, the shortcut goes down to the screen's edge
  await expect.poll(() => stickyCta.evaluate((element) => Math.round(element.getBoundingClientRect().bottom))).toBe(844);

  // A direct jump can skip every IntersectionObserver transition. The CTA must still derive its
  // state from the summary's real viewport position on the resulting scroll frame.
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(stickyCta).toBeHidden();
  await page.evaluate(() => {
    const target = document.getElementById('process');
    if (target) window.scrollTo(0, window.scrollY + target.getBoundingClientRect().top);
  });
  await expect(stickyCta).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(stickyCta).toBeHidden();

  const summary = page.locator('.hc-summary-flagship');
  await summary.scrollIntoViewIfNeeded();
  await expect(stickyCta).toBeHidden();
  await scrollPastSummary(page);
  await expect(stickyCta).toBeVisible();

  await page.locator('#hc-dimension-length').focus();
  await expect(stickyCta).toBeHidden();
  await page.locator('#hc-dimension-length').blur();
  await expect(stickyCta).toBeHidden();
  await scrollPastSummary(page);
  await expect(stickyCta).toBeVisible();

  const mobileMenu = page.locator('.mobile-menu');
  await mobileMenu.locator('summary').click();
  await expect(stickyCta).toBeHidden();
  await mobileMenu.locator('summary').click();
  await expect(stickyCta).toBeVisible();

  // 3D is a chip on the drawing now (07.10); its fullscreen is an overlay the shortcut keeps out of
  await showWholeSheet(page);
  await openThree(page);
  await expect(page.locator('canvas')).toHaveCount(1);
  await page.getByRole('button', { name: 'Розгорнути', exact: true }).evaluate((button: HTMLButtonElement) => button.click());
  await expect(stickyCta).toBeHidden();
  await page.getByRole('button', { name: /Закрити/ }).click();
  await scrollPastSummary(page);
  await expect(stickyCta).toBeVisible();

  await page.locator('#inquiry').scrollIntoViewIfNeeded();
  await expect(stickyCta).toBeHidden();
  // Past the form — /angary closes with the separate stages after it (03.10) — a «↓» would point the wrong way
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  expect(await page.locator('#inquiry').evaluate((element) => element.getBoundingClientRect().bottom)).toBeLessThan(0);
  // the CTA measures on the next frame: let it, so a stale «hidden» cannot pass for the answer
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(stickyCta).toBeHidden();
  await page.locator('#inquiry').scrollIntoViewIfNeeded();
  await attachmentCard(page).getByRole('button', { name: 'Не додавати', exact: true }).click();
  await page.locator('#configurator').scrollIntoViewIfNeeded();
  await expect(stickyCta).toHaveCount(0);
  const overflow = await page.evaluate(() => ({
    difference: document.documentElement.scrollWidth - window.innerWidth,
    offenders: Array.from(document.querySelectorAll<HTMLElement>('body *'))
      .filter((element) => element.getBoundingClientRect().right > window.innerWidth + 1)
      .slice(0, 10)
      .map((element) => ({
        className: element.className,
        right: Math.round(element.getBoundingClientRect().right),
        width: Math.round(element.getBoundingClientRect().width),
      })),
  }));
  expect(overflow.difference, JSON.stringify(overflow.offenders)).toBeLessThanOrEqual(1);
});

test('sticky inquiry CTA honours the /angary 760/761 breakpoint', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the explicit boundary runs once');
  await page.setViewportSize({ width: 760, height: 1024 });
  await openHangarPage(page);
  await setWidth(page, '30');
  const stickyCta = page.getByRole('link', { name: /До заявки/ });
  await scrollPastSummary(page);
  await expect(stickyCta).toBeVisible();
  await page.setViewportSize({ width: 761, height: 1024 });
  await expect(stickyCta).toBeHidden();
});

// ── The steps (07.10) ───────────────────────────────────────────────────────────────────────────────────────────────
// The groups are walked as five steps, one open at a time on every width. They replace the phone accordion and the
// all-open groups of a wide screen (03.10); «Об’єкт» is split into «Задача» (need), «Простір усередині» (space, on
// «Каркас») and «Проєкт» (with the scope, last).

const STEPS = [
  { id: 'task', title: 'Задача' },
  { id: 'size', title: 'Габарити' },
  { id: 'shell', title: 'Стіни й ворота' },
  { id: 'frame', title: 'Каркас' },
  { id: 'check', title: 'Обсяг' },
] as const;

test('on a phone the steps walk one panel at a time: numbered tabs, the open step named, «Далі» landing under the mini drawing', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the explicit phone viewport runs once');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHangarPage(page);
  const controls = page.locator('#configurator .hc-controls');
  await expect(controls).toHaveAttribute('data-steps', '');
  expect(await controls.evaluate((element) => element.hasAttribute('data-accordion'))).toBe(false);
  await expect(controls.locator('.hc-group-toggle')).toHaveCount(0);
  const tabs = controls.getByRole('tab');
  await expect(tabs).toHaveText(STEPS.map((step, index) => `${index + 1}${step.title}`));
  // a phone shows the tabs' numbers; the step on show is named under them
  await expect(tabs.first().locator('.hc-step-number')).toBeVisible();
  await expect(controls.locator('.hc-step-current')).toBeVisible();
  await expect(controls.locator('.hc-step-current')).toHaveText('Крок 1 з 5 · Задача');
  for (const [index, step] of STEPS.entries()) {
    const tab = page.locator(`#hc-step-${step.id}-tab`);
    await expect(tab).toHaveAttribute('aria-controls', `hc-step-${step.id}`);
    await expect(tab).toHaveAttribute('aria-selected', index === 0 ? 'true' : 'false');
    await expect(page.locator(`#hc-step-${step.id}`)).toBeVisible({ visible: index === 0 });
  }
  // a group is no named region (10.10, audit F133: «Задача» was heard as the tab, the region and the heading), and its
  // heading says the tab's word
  await expect(page.locator('section[data-group="dimensions"]')).not.toHaveAttribute('aria-labelledby', /./);
  await expect(page.locator('#hc-dimensions-heading')).toHaveText('Габарити');

  // one at a time: «Далі» opens «Габарити», closes «Задача», and the tabs are not left under the mini drawing
  const next = page.locator('#hc-step-task .hc-step-next');
  await expect(next).toHaveText(/Далі: Габарити/);
  await next.scrollIntoViewIfNeeded();
  await next.click();
  await expect(page.locator('#hc-step-size-tab')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#hc-step-size-tab')).toBeFocused();
  await expect(page.locator('#hc-step-task')).toBeHidden();
  await expect(page.locator('#hc-step-size')).toBeVisible();
  await expect(controls.locator('.hc-step-current')).toHaveText('Крок 2 з 5 · Габарити');
  await expect(page.locator('#configurator .hc-layout')).toHaveAttribute('data-configuring', '');
  await expect.poll(async () => {
    const stageBottom = await page.locator('#configurator .hc-preview-surface').evaluate((element) => element.getBoundingClientRect().bottom);
    const tabsTop = await controls.getByRole('tablist').evaluate((element) => element.getBoundingClientRect().top);
    return tabsTop - stageBottom;
  }).toBeGreaterThanOrEqual(-1);
  expect(await controls.getByRole('tablist').evaluate((element) => element.getBoundingClientRect().top)).toBeLessThan(844 / 2);
  // «←» goes back, named for what it opens
  await expect(page.locator('#hc-step-size .hc-step-back')).toHaveAccessibleName('Назад: Задача');

  // the folded headers' values went with the accordion: the mini drawing says the sizes, the stamp the task
  await setWidth(page, '30');
  await expect(page.locator('#configurator .hc-preview-surface .hc-sheet-readout')).toContainText('30 × 60 × 8 м');
  await openControlGroup(page, 'need');
  await page.locator('label:has(input[name="hc-purpose"][value="storage"])').click();
  await page.getByLabel('Де будуємо?', { exact: true }).selectOption('Київська область');
  await expect(stampFact(page, 'Задача')).toHaveText('Склад · Київська обл.');
  // a step the visitor answered is marked once left; one merely passed is not (07.10)
  await expect(page.locator('#hc-step-size-tab')).toHaveAttribute('data-done', '');
  await expect(page.locator('#hc-step-task-tab')).not.toHaveAttribute('data-done', /.*/);
  await expect(page.locator('#hc-step-shell-tab')).not.toHaveAttribute('data-done', /.*/);
  // a step takes well under a screen and a half (the groups were 2 screens, 1734 px, open together before 03.10)
  for (const step of STEPS) {
    await page.locator(`#hc-step-${step.id}-tab`).click();
    await expect(page.locator(`#hc-step-${step.id}`)).toBeVisible();
    expect(await controls.evaluate((element) => element.getBoundingClientRect().height), step.id).toBeLessThan(844 * 1.5);
  }
});

test('on a wide screen the configurator walks the same steps, one panel at a time', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'a wide-screen contract');
  await openHangarPage(page);
  const controls = page.locator('#configurator .hc-controls');
  await expect(controls.locator('.hc-group-toggle')).toHaveCount(0);
  await expect(controls).toHaveAttribute('data-steps', '');
  await expect(controls.locator('.hc-step-title')).toHaveText(STEPS.map((step) => step.title));
  // wider than a phone the tabs carry their names
  for (const title of await controls.locator('.hc-step-title').all()) await expect(title).toBeVisible();
  await expect(controls.locator('.hc-step-panel:visible')).toHaveCount(1);
  await expect(page.locator('#hc-step-task')).toBeVisible();
  await expect(page.locator('#hc-step-task h3')).toHaveText(['Задача']);
  // each step's groups under their plain headings; no foundation on /angary (owner, 03.10). «Стіни й ворота» asks one
  // question for the shell, «Який ангар потрібен?» (10.10): the walls and the roof one by one are folded under it
  await openControlGroup(page, 'envelope');
  await expect(page.locator('#hc-step-shell h3')).toHaveText(['Який ангар потрібен?', 'Ворота й двері']);
  const apart = page.locator('#hc-step-shell details.hc-more');
  await expect(apart.locator('summary')).toHaveText('Налаштувати окремо');
  await expect(apart).not.toHaveAttribute('open', /.*/);
  await expect(page.getByRole('radiogroup', { name: 'Стіни', exact: true })).toBeHidden();
  await expect(controls.locator('.hc-step-panel:visible')).toHaveCount(1);
  await openControlGroup(page, 'scope');
  await expect(page.locator('#hc-step-check h3')).toHaveText(['Обсяг робіт', 'Чи є у вас проєкт?']);
  // the arrow keys move between the tabs (the tabs pattern)
  await page.locator('#hc-step-check-tab').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#hc-step-frame-tab')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#hc-step-frame-tab')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(page.locator('#hc-step-task-tab')).toHaveAttribute('aria-selected', 'true');
  // the 760/761 px boundary changes nothing about the steps
  for (const width of [761, 760]) {
    await page.setViewportSize({ width, height: 1024 });
    await expect(controls.getByRole('tab')).toHaveCount(5);
    await expect(controls.getByRole('tablist')).toBeVisible();
    await expect(controls.locator('.hc-group-toggle')).toHaveCount(0);
    await expect(controls.locator('.hc-step-panel:visible')).toHaveCount(1);
  }
});

test('«Задача» and the other optional answers reach the stamp and the brief only once given', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the state contract is viewport-independent');
  await openHangarPage(page);
  const facts = page.locator('.hc-summary-flagship .hc-summary-facts');
  await expect(facts).not.toContainText('Задача');
  await expect(attachmentCard(page)).toHaveCount(0);

  await openControlGroup(page, 'need');
  await page.locator('label:has(input[name="hc-purpose"][value="machinery"])').click();
  await expect(stampFact(page, 'Задача')).toHaveText('Техніка');
  // the answers are added, the drawn hangar's sizes are not the visitor's (04.10): the title block names it the
  // visitor's hangar on the example's sizes (10.10: «Приклад» stood over the visitor's own answers)
  await expect(attachmentCard(page)).toContainText('До заявки додано відповіді про об’єкт');
  await expect(previewSheet(page).locator('.sheet-stamp')).toContainText('Ваш ангар · 24 × 60 × 8 м з прикладу');
  // «Ще не знаю» takes the answer back (07.10: a chip of its own — a chosen chip pressed again took it back before), and
  // with nothing answered the title block is the example's again
  await page.locator('label:has(input[name="hc-purpose"][value=""])').click();
  await expect(page.locator('input[name="hc-purpose"]:checked')).toHaveValue('');
  await expect(facts).not.toContainText('Задача');
  await expect(previewSheet(page).locator('.sheet-stamp')).toContainText('Приклад · 24 × 60 × 8 м');

  // the project is asked with the scope, the lifting equipment with the frame (07.10)
  await openControlGroup(page, 'project');
  await page.locator('label:has(input[name="hc-project"][value="inProgress"])').click();
  await openControlGroup(page, 'space');
  await page.locator('label:has(input[name="hc-lifting"][value="craneOrHoist"])').click();
  const brief = attachmentCard(page);
  await expect(brief).toContainText('До заявки додано відповіді про об’єкт');
  await brief.getByText('Переглянути параметри', { exact: true }).click();
  await expect(brief.locator('dl > div').first()).toHaveText('ПроєктГотується');
  await expect(brief).toContainText('Підйомне обладнанняКран-балка або тельфер');
  await expect(brief).not.toContainText('Область');
  await expect(brief).not.toContainText('Призначення');
});

test('an unedited ridge keeps the span rule’s slope as the width changes; an edited one is kept', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the state contract is viewport-independent');
  await openHangarPage(page);
  await openControlGroup(page, 'dimensions');
  const ridge = page.locator('#hc-dimension-ridge');
  const area = page.locator('.hc-stamp-row .hc-summary-area');
  await expect(area).toContainText('коник 10,6 м · ухил ≈ 12°');
  // the range and the slope, no repeated number and no percent (10.10, audit F102)
  await expect(page.locator('#hc-dimension-ridge-hint')).toContainText('Від 9,1 до 12,3 м. Ухил ≈ 12° — підібраний за шириною ангара.');
  // the ridge is a refinement, not a first question (07.10): folded until asked for
  await expect(ridge).toBeHidden();
  await page.locator('#hc-step-size details.hc-more summary').click();
  await expect(ridge).toBeVisible();

  // it used to stay 10.6 m: 19.3° at 12 m and 5.9° at 50 m
  await setWidth(page, '12');
  await expect(ridge).toHaveValue('9,5');
  await expect(area).toContainText('коник 9,5 м · ухил ≈ 14°');
  await setWidth(page, '50');
  await expect(ridge).toHaveValue('11,7');
  await expect(area).toContainText('коник 11,7 м · ухил ≈ 8°');

  await ridge.fill('13');
  await ridge.blur();
  await expect(page.locator('#hc-dimension-ridge-hint')).toContainText('за вашою висотою в конику');
  await setWidth(page, '40');
  await expect(ridge).toHaveValue('13');
  // an edited ridge stays unfolded, with the way back to the span rule
  await expect(ridge).toBeVisible();
  await expect(page.getByRole('button', { name: 'Повернути ухил за шириною', exact: true })).toBeVisible();
  const brief = attachmentCard(page);
  await brief.getByText('Переглянути параметри', { exact: true }).click();
  await expect(brief).toContainText('Висота в конику13 м · ухил ≈ 14°');
});

const frameModule = /\/ConfiguratorFrameView(?:-[\w-]+\.js|\.tsx)(?:\?.*)?$/;

test('the optional frame loads once on demand and the research drawing stays off /angary', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (/\/(ConfiguratorFrameView|FrameTour|HangarPreview)(?:-[\w-]+\.js|\.tsx)(?:\?.*)?$/.test(request.url())) {
      requests.push(request.url());
    }
  });
  await openHangarPage(page);
  await previewSheet(page).scrollIntoViewIfNeeded();
  expect(requests).toEqual([]);
  await openFrame(page);
  await openControlGroup(page, 'dimensions');
  await openFrame(page);
  expect(requests.filter(url => frameModule.test(url))).toHaveLength(1);
  expect(requests.some(url => url.includes('/HangarPreview'))).toBe(false);
});

test('an unavailable frame drawing preserves the editable configuration', async ({ page }) => {
  await page.route(frameModule, route => route.abort());
  await openHangarPage(page);
  await setWidth(page, '30');
  await openControlGroup(page, 'space');
  await expect(previewSheet(page).getByText(/Схема каркаса недоступна/)).toBeVisible();
  await openControlGroup(page, 'dimensions');
  await expect(page.locator('#hc-dimension-width')).toHaveValue('30');
});

// 08.10: only «Задача» showed without JavaScript — the fallback `.hc-step-panel[hidden] { display: block }` lost to
// Tailwind's layered `[hidden] { display: none !important }`; it now sits in the same layer (configurator-controls.css).
test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });

  test('every step panel shows under its headings, without the tabs and the step buttons', async ({ page }) => {
    await page.goto('/angary', { waitUntil: 'load' });
    const controls = page.locator('#configurator .hc-controls');
    await expect(controls.locator('.hc-group-toggle')).toHaveCount(0);
    for (const step of STEPS) await expect(page.locator(`#hc-step-${step.id}`)).toBeVisible();
    await expect(controls.locator('.hc-steps')).toBeHidden();
    await expect(controls.locator('.hc-step-nav:visible')).toHaveCount(0);
    // «Стіни й покрівля» is folded under «Який ангар потрібен?» since 10.10 — a fold that works without a script
    await expect(controls.locator('.hc-control-group h3')).toHaveText([
      'Задача', 'Габарити', 'Який ангар потрібен?', 'Ворота й двері', 'Простір усередині', 'Обсяг робіт', 'Чи є у вас проєкт?',
    ]);
    for (const heading of await controls.locator('.hc-control-group h3').all()) await expect(heading).toBeVisible();
    const apart = page.locator('#hc-step-shell details.hc-more');
    await expect(apart.locator('summary')).toHaveText('Налаштувати окремо');
    await apart.locator('summary').click();
    await expect(page.getByRole('radiogroup', { name: 'Стіни', exact: true })).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Покрівля', exact: true })).toBeVisible();
  });
});

/** The gap between what stays over the steps (the held mini drawing, or the header) and the steps' tabs */
async function tabsUnderCover(page: Page) {
  return page.locator('#configurator .hc-layout').evaluate((layout) => {
    const tabs = layout.querySelector('[role="tablist"]')!.getBoundingClientRect().top;
    const over = 'configuring' in (layout as HTMLElement).dataset
      ? layout.querySelector('.hc-preview-surface')!.getBoundingClientRect().bottom
      : document.querySelector('.site-header')!.getBoundingClientRect().bottom;
    return tabs - over;
  });
}

// 09.10, audit F52: «Каркас» holds a taller mini drawing (a node pushed in on still reads). A tab tap left the tabs where
// they were — under it — and the next tap on «Обсяг» hit «Згорнути»; back on a shorter one a 50–80 px gap stayed. A tab
// tapped under the held mini drawing lands the steps as «Далі» does, right under it.
test('on a phone a tab tapped under the mini drawing lands the steps right under it, the taller «Каркас» too', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the explicit phone viewport runs once');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHangarPage(page);
  await scrollToMiniHold(page);
  // a finger on the middle of the tab, where it is on the screen: no scrolling it into view first
  for (const id of ['frame', 'check', 'size', 'frame', 'task']) {
    const box = (await page.locator(`#hc-step-${id}-tab`).boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator(`#hc-step-${id}-tab`), id).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#configurator .hc-layout')).toHaveAttribute('data-configuring', '');
    await expect.poll(() => tabsUnderCover(page), id).toBeGreaterThanOrEqual(0);
    expect(await tabsUnderCover(page), id).toBeLessThanOrEqual(16);
  }
});

// 09.10, audit F24: both same-page links to the configurator landed on its heading and lede, a phone's tabs below the
// screen. The hero's «Зібрати конфігурацію» lands a phone on the whole drawing with the tabs under it.
test('on a phone «Зібрати конфігурацію» lands on the whole drawing with the steps under it', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the explicit phone viewports run once');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHangarPage(page);
  for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 640 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/angary', { waitUntil: 'load' });
    // hydrated: without JS the link stays a plain anchor to the heading
    await expect.poll(() => page.locator('#configurator .hc-layout').evaluate((element: HTMLElement) => element.style.getPropertyValue('--hc-mini-h'))).not.toBe('');
    await page.locator('a[href="#configurator"]', { hasText: 'Зібрати конфігурацію' }).first().click();
    await expect(page).toHaveURL(/#configurator$/);
    const header = await page.locator('.site-header').evaluate((element) => element.getBoundingClientRect().bottom);
    const sheet = page.locator('#configurator .hc-preview-surface');
    await expect.poll(() => sheet.evaluate((element) => element.getBoundingClientRect().top)).toBeCloseTo(header, 0);
    await expect(page.locator('#configurator .hc-layout')).not.toHaveAttribute('data-configuring', '');
    const tabs = (await page.locator('#configurator [role="tablist"]').boundingBox())!;
    expect(tabs.y + tabs.height, `${viewport.width}×${viewport.height}`).toBeLessThanOrEqual(viewport.height);
  }
});

// …and the attached brief's «Змінити у конфігураторі ↑» brings back the steps, on the step the visitor left: under the
// mini drawing on a phone, under the header beside the drawing on a wide screen, the open step's tab focused
for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`«Змінити у конфігураторі ↑» lands on the steps without changing the step at ${viewport.width} px`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile-chromium', 'the explicit viewports run once');
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openHangarPage(page);
    await openControlGroup(page, 'envelope');
    await page.locator('.hc-summary').getByRole('link', { name: /Обговорити цю конфігурацію/ }).click();
    const card = attachmentCard(page);
    await expect(card).toBeVisible();
    await expect(card.locator('.inquiry-config-brief-toggle')).toHaveCSS('min-height', '44px');
    await card.locator('.inquiry-config-brief-toggle').click();
    await card.getByRole('link', { name: 'Змінити у конфігураторі' }).click();
    await expect(page).toHaveURL(/#configurator$/);
    const tab = page.locator('#hc-step-shell-tab');
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await expect(tab).toBeFocused();
    if (viewport.width <= 760) await expect(page.locator('#configurator .hc-layout')).toHaveAttribute('data-configuring', '');
    await expect.poll(() => tabsUnderCover(page)).toBeGreaterThanOrEqual(0);
    expect(await tabsUnderCover(page)).toBeLessThanOrEqual(16);
  });
}

// The columns' answer moves the gate on «Каркас» (09.10, owner: «так» — плавно, not in one frame): its outline glides.
// «Колони всередині: Можна / Не можна» is asked from the client's side since 10.10: «Потрібен простір без колон
// усередині?» — «Так, без колон» / «Колони можна» / «Ще не знаю».
test('the gate glides to its new place when the columns\' answer («Так, без колон») changes', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile-chromium', 'the motion contract is viewport-independent');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openHangarPage(page);
  await openControlGroup(page, 'space');
  await expect(page.getByRole('radiogroup', { name: 'Потрібен простір без колон усередині?' }).locator('label'))
    .toHaveText(['Так, без колон', 'Колони можна', 'Ще не знаю']);
  const opening = previewSheet(page).locator('path.ft-opening');
  await expect(opening).toHaveCount(1);
  const before = await opening.evaluate((path) => (path as SVGPathElement).getBBox().x);
  // The glide is a .45 s transition of the path (configurator-sheet.css --hcs-for-glide). It is read on the page's own
  // clock, not by a count of frames: on a busy CI runner the frames are fewer while the glide takes as long
  // (Main Regression 44896229264: 4 positions between, against 5 required, on a glide that did travel)
  await opening.evaluate(() => {
    const samples: [number, number][] = [];
    (window as unknown as { gateXs: [number, number][] }).gateXs = samples;
    const start = performance.now();
    let moved = 0;
    // until .9 s after the gate first moves (twice the glide), whenever the click lands; 5 s at most
    const read = (now: number) => {
      const x = (document.querySelector('#configurator path.ft-opening') as SVGPathElement).getBBox().x;
      if (!moved && samples.length && Math.abs(x - samples[0][1]) > 0.5) moved = now;
      samples.push([now, x]);
      if ((moved && now - moved > 900) || now - start > 5000) (window as unknown as { gateDone: boolean }).gateDone = true;
      else requestAnimationFrame(read);
    };
    requestAnimationFrame(read);
  });
  await page.locator('#hc-step-frame label:has(input[name="hc-supports"][value="not-allowed"])').click();
  await expect(page.locator('input[name="hc-supports"][value="not-allowed"]')).toBeChecked();
  await expect.poll(() => page.evaluate(() => (window as unknown as { gateDone?: boolean }).gateDone === true)).toBe(true);
  const samples = await page.evaluate(() => (window as unknown as { gateXs: [number, number][] }).gateXs);
  const after = samples.at(-1)![1];
  expect(Math.abs(after - before)).toBeGreaterThan(5);
  // it travelled, not jumped: from leaving its place to arriving within half a pixel of the new one takes ~200 ms of the
  // eased .45 s (the rest is under a pixel) and a jump one frame, ~16 ms; and it is seen on the way at two places at least
  const left = samples.find(([, x]) => Math.abs(x - before) > 0.5)!;
  const arrived = samples.find(([, x]) => Math.abs(x - after) <= 0.5)!;
  expect(arrived[0] - left[0]).toBeGreaterThan(100);
  const between = new Set(samples.filter(([, x]) => Math.abs(x - before) > 0.5 && Math.abs(x - after) > 0.5).map(([, x]) => Math.round(x)));
  expect(between.size).toBeGreaterThanOrEqual(2);
  // the answer is said on the frame too: one clear span, «· без колон» after L (10.10, owner)
  const frame = previewSheet(page).locator('.hc-frame');
  await expect(frame.locator('[data-part~="1"] .ft-bubble')).toHaveText(['А', 'Б']);
  await expect(frame.locator('[data-part~="1"] .ft-dim-text')).toHaveText(['L = 24 м · без колон', 'H = 8 м']);
});

// «Прогони й в’язі» (owner, 10.10: there «текст налазить»; on «Ферма» it only adds to the drawing): every name stands
// clear of the step's lit members — its thin leader may cross one, as a drawing's leaders do — for small and large hangars
for (const [width, length, height] of [[24, 60, 8], [12, 18, 4], [18, 36, 6]] as const) {
  test(`on «Прогони й в’язі» no name lies on a lit member at ${width} × ${length} × ${height} m`, async ({ page }) => {
    await openHangarPage(page);
    await openControlGroup(page, 'dimensions');
    for (const [id, value] of [['width', width], ['length', length], ['height', height]] as const) {
      const field = page.locator(`#hc-dimension-${id}`);
      await field.click();
      await field.press('ControlOrMeta+a');
      await field.pressSequentially(String(value));
      await field.press('Tab');
    }
    await openControlGroup(page, 'space');
    await page.locator('.hc-frame-item').nth(2).click();
    const drawing = page.locator('#configurator .ft-drawing');
    await expect(drawing.locator('[data-tags="3"] .ft-tag').first()).toBeVisible();
    const onLit = await drawing.evaluate((svg) => {
      // (without a tail, the part of a long line fading out past the last bay: it has dissolved by the name beside it)
      const lit = [...svg.querySelectorAll('[data-part~="3"] :is(.ft-thin, .ft-post, .ft-brace):not(.ft-tail)')] as SVGGeometryElement[];
      return [...svg.querySelectorAll('[data-tags="3"] .ft-tag')].filter((tag) => {
        const box = tag.getBoundingClientRect();
        return lit.some((path) => {
          const matrix = path.getScreenCTM()!;
          for (let at = 0; at <= path.getTotalLength(); at += 2) {
            const point = path.getPointAtLength(at);
            const x = matrix.a * point.x + matrix.c * point.y + matrix.e;
            const y = matrix.b * point.x + matrix.d * point.y + matrix.f;
            if (x > box.left + 1 && x < box.right - 1 && y > box.top + 1 && y < box.bottom - 1) return true;
          }
          return false;
        });
      }).map((tag) => tag.textContent);
    });
    expect(onLit).toEqual([]);
  });
}
