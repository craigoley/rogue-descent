/**
 * L2 blind-keyboard LIVE smoke — the only check that exercises the actual built
 * artifact + a real browser + the input path END-TO-END (L1 = pure sim, no browser;
 * smoke.spec = render on a frozen frame). It boots the running build, drives scripted
 * keyboard input, and asserts via TELEMETRY (the ?debug [pos] console trace), NOT
 * vision (the canvas wall): input reaches the sim and moves the player, and nothing
 * errors over a real session.
 *
 * CAN assert: boots, keyboard → sim → player moves, zero errors.
 * CANNOT assert: aim (mouse-relative-to-canvas), navigation, or any visual/gameplay
 * outcome — including whether melee/dash actually HIT (no positional signal). So J +
 * Space are exercised for the no-error guarantee only.
 *
 * Failure mode is safe: the core assertion is "the player moved", so a keyboard that
 * doesn't reach the sim makes this RED, never a false green.
 */
import { test, expect, type Page } from '@playwright/test';

/** Console-error + uncaught-page-error collector (mirrors smoke.spec). */
function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

/** Collect player positions from the ?debug `[pos] (x,y) Δ… …` console trace. */
function trackPositions(page: Page): Array<{ x: number; y: number }> {
  const positions: Array<{ x: number; y: number }> = [];
  page.on('console', (m) => {
    const match = /\[pos\] \(([-\d.]+),([-\d.]+)\)/.exec(m.text());
    if (match) positions.push({ x: Number(match[1]), y: Number(match[2]) });
  });
  return positions;
}

test('blind-keyboard live smoke: boots, input moves the player, no errors', async ({ page }) => {
  const errors = trackErrors(page);
  const positions = trackPositions(page);

  // ?debug for the [pos] trace; fixed seed for determinism; NO ?still (the loop must
  // keep running so held input is processed frame after frame).
  await page.goto('/?debug=1&seed=12345');
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1', { timeout: 15_000 });

  // INPUT -> MOVEMENT (the end-to-end proof): hold a move key so intent.moveX stays
  // set across frames; the sim moves the player each step and traces [pos].
  await page.keyboard.down('d');
  await page.waitForTimeout(600);
  await page.keyboard.up('d');
  await page.waitForTimeout(100);

  // The player moved: the trace logged positions, and they span a real distance
  // (well above noise; maxSpeed 7 over ~0.6s ≫ 0.5 world units). Spawn is the open
  // spawn-room centre, so a held direction always has room to move.
  expect(positions.length, 'no [pos] trace captured — keyboard did not reach the sim').toBeGreaterThan(0);
  const first = positions[0];
  const last = positions[positions.length - 1];
  const moved = Math.hypot(last.x - first.x, last.y - first.y);
  expect(moved, `player barely moved (${moved.toFixed(3)}) — input did not drive the sim`).toBeGreaterThan(0.5);

  // Exercise melee + dash through the real input path — no readable hit/positional
  // signal (canvas wall), so this only guarantees they fire WITHOUT erroring.
  await page.keyboard.press('j'); // melee
  await page.keyboard.press(' '); // dash
  await page.waitForTimeout(300);

  // No console errors / uncaught exceptions across the whole driven session.
  expect(errors, errors.join('\n')).toHaveLength(0);
});

test('ROGUEDESCENT-T12 the settings work from the keyboard', async ({ page }) => {
  await page.goto('/?seed=12345');
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1', { timeout: 15_000 });

  const panel = page.locator('.hud-settings-panel');
  const rows = panel.locator('.hud-settings-row');
  const music = rows.nth(1);

  await page.keyboard.press('Escape');
  await expect(panel).toBeVisible();
  await expect(rows.first()).toBeFocused();
  await expect(music).toHaveText('Music: On');

  await page.keyboard.press('ArrowDown');
  await expect(music).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(music).toHaveText('Music: Off');
  await page.keyboard.press('Space');
  await expect(music).toHaveText('Music: On');

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(music).not.toBeFocused();
  await page.keyboard.press('Space');
  await expect(panel).toBeHidden();
  await expect(music).toHaveText('Music: On');
});

test('ROGUEDESCENT-T17 the choice before a run works from the keyboard', async ({ page }) => {
  test.setTimeout(90_000); // The live loop keeps rendering through the choice in software.
  const liveFrameTimeout = 20_000;
  await page.setViewportSize({ width: 640, height: 540 });
  const metaKey = 'rogue-descent:meta';
  await page.addInitScript((key) => {
    if (localStorage.getItem(key) === null) {
      localStorage.setItem(key, JSON.stringify({ unlocked: ['freeze'], runStart: 'burn' }));
    }
  }, metaKey);
  const positions = trackPositions(page);
  await page.goto('/?debug=1');
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1', { timeout: 15_000 });

  const choice = page.locator('.run-start-overlay.is-visible');
  const marked = choice.locator('.run-start-row.is-selected');
  const next = choice.locator('.run-start-row.is-selected + .run-start-row');
  await expect(marked).toContainText('BURN');
  await expect(next).toContainText('CHAIN');

  type Snapshot = { frame: number; player: { x: number; y: number } };
  const read = () => page.evaluate(() => (window as Window & { __validation: () => Snapshot }).__validation());
  const paused = await read();
  await page.keyboard.down('d');
  const heldAt = (await read()).frame;
  await expect.poll(async () => (await read()).frame, { timeout: liveFrameTimeout }).toBeGreaterThanOrEqual(heldAt + 3);
  expect((await read()).player).toEqual(paused.player);
  await page.keyboard.up('d');
  // A simulation step emits an initial position trace even when the hero is idle.
  expect(positions).toHaveLength(0);

  await page.keyboard.press('ArrowDown');
  await expect(next).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(choice).toBeHidden();
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}').runStart, metaKey)).toBe('chain');

  const started = (await read()).player;
  await page.keyboard.down('d');
  await expect.poll(async () => {
    const { player } = await read();
    return Math.hypot(player.x - started.x, player.y - started.y);
  }, { timeout: liveFrameTimeout }).toBeGreaterThan(0.5);
  await page.keyboard.up('d');
});

test.describe('landscape HUD', () => {
  test.use({ hasTouch: true, isMobile: true });

  test('ROGUEDESCENT-T61 nothing at the left edge lies under a notch', async ({ page }) => {
    test.setTimeout(60_000); // Two frozen boots with software rendering.
    const bars = page.locator('.hud-bars');
    const hint = page.locator('.touch-hint');
    const settings = page.locator('.hud-settings-panel');

    for (const { width, height, inset } of [
      { width: 844, height: 390, inset: 47 },
      { width: 812, height: 375, inset: 50 },
    ]) {
      await test.step(`${width} × ${height}, ${inset}px insets`, async () => {
        await page.setViewportSize({ width, height });
        await page.goto('/?seed=12345&still=1');
        await expect(page.locator('body')).toHaveAttribute('data-ready', '1', { timeout: 15_000 });

        await page.evaluate((inset) => {
          const root = document.documentElement;
          root.style.setProperty('--safe-left', `${inset}px`);
          root.style.setProperty('--safe-right', `${inset}px`);
          document.querySelector('.hud-powers')!.classList.add('is-tight');
          document.querySelectorAll('.hud-chip').forEach((chip) => chip.classList.add('is-on'));
          document.querySelector<HTMLElement>('.hud-boss')!.style.removeProperty('display');
          document.querySelector('.hud-boss-label')!.textContent = 'THE HEADSMAN';
          const tip = document.querySelector<HTMLElement>('.hud-boss-tip')!;
          tip.style.removeProperty('display');
          tip.textContent = 'Your sword can stop its long swing';
        }, inset);

        const layout = await page.evaluate((inset) => {
          const boss = Array.from(document.querySelectorAll('.hud-boss-track, .hud-boss-tip'),
            (part) => part.getBoundingClientRect());
          const obscured: string[] = [];
          const overlapping: string[] = [];
          for (const part of document.querySelectorAll('.is-health, .is-dash, .hud-chip.is-on')) {
            const { left, right, top, bottom, width, height } = part.getBoundingClientRect();
            if (left < inset || width === 0 || height === 0) obscured.push(part.className);
            if (boss.some((box) => left < box.right && right > box.left && top < box.bottom && bottom > box.top)) {
              overlapping.push(part.className);
            }
          }
          return { obscured, overlapping };
        }, inset);
        await expect(page.locator('.hud-boss-track')).toBeVisible();
        await expect(page.locator('.hud-boss-tip')).toBeVisible();
        expect(await page.locator('.hud-chip.is-on').count()).toBeGreaterThan(6);
        expect((await bars.boundingBox())?.x).toBe(inset + 10);
        expect(layout.obscured, 'bars or chips under the notch').toEqual([]);
        expect(layout.overlapping, 'bars or chips touching the boss HUD').toEqual([]);

        await expect(page.locator('.touch-hint.is-touch')).toBeVisible();
        expect((await hint.boundingBox())?.x).toBe(inset + 12);

        await page.keyboard.press('d');
        await page.keyboard.press('Escape');
        await expect(settings).toBeVisible();
        await expect(page.locator('.touch-hint.is-held:not(.is-touch)')).toBeVisible();
        expect((await hint.boundingBox())?.x).toBe(inset + 12);

        await page.evaluate(() => {
          document.documentElement.style.setProperty('--safe-left', '0px');
          document.documentElement.style.setProperty('--safe-right', '0px');
        });
        expect((await bars.boundingBox())?.x).toBe(10);
      });
    }
  });
});

test('ROGUEDESCENT-T39 an upright phone shows every power', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem('rogue-descent:meta', JSON.stringify({ unlocked: ['freeze'] }));
  });
  await page.goto('/?debug=1');

  const card = page.locator('.run-start-overlay.is-visible .run-start-card.is-lean');
  const rows = card.locator('.run-start-row');
  await expect(rows.filter({ hasText: 'FREEZE' })).toBeVisible({ timeout: 15_000 });

  const obscuredRows = await card.evaluate((card) => {
    const bounds = card.getBoundingClientRect();
    return Array.from(card.querySelectorAll('.run-start-row'))
      .filter((row) => {
        const { left, right, top, bottom } = row.getBoundingClientRect();
        const insideCard = left >= bounds.left && right <= bounds.right && top >= bounds.top && bottom <= bounds.bottom;
        const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
        return !insideCard || !row.contains(hit);
      })
      .map((row) => row.querySelector('.run-start-row-name')?.textContent);
  });
  expect(obscuredRows, 'rows outside the card or covered at their center').toEqual([]);
});

test('ROGUEDESCENT-T40 the list of unlocks always shows CLOSE', async ({ page }) => {
  await page.goto('/?seed=12345&still=1');
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1', { timeout: 15_000 });

  const settings = page.locator('.hud-settings-panel');
  const openUnlocks = settings.getByRole('button', { name: 'Unlocks…' });
  const overlay = page.locator('.unlocks-overlay');
  const card = overlay.locator('.unlocks-card');
  const list = card.locator('.unlocks-list');
  const close = card.getByRole('button', { name: 'CLOSE' });

  for (const { width, height, columns } of [
    { width: 960, height: 600, columns: 2 },
    { width: 844, height: 390, columns: 2 },
    { width: 390, height: 844, columns: 1 },
  ]) {
    await test.step(`${width} × ${height}`, async () => {
      await page.setViewportSize({ width, height });
      await page.keyboard.press('Escape');
      await expect(settings).toBeVisible();
      await page.keyboard.press('ArrowUp');
      await expect(openUnlocks).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(card).toBeInViewport({ ratio: 1 });
      await expect(close).toBeInViewport({ ratio: 1 });

      const closeInsideCard = await card.evaluate((card) => {
        const bounds = card.getBoundingClientRect();
        const { left, right, top, bottom } = card.querySelector('.unlocks-close')!.getBoundingClientRect();
        return left >= bounds.left && right <= bounds.right && top >= bounds.top && bottom <= bounds.bottom;
      });
      expect(closeInsideCard).toBe(true);

      const layout = await list.evaluate((list) => {
        const rows = Array.from(list.querySelectorAll('.unlocks-row'));
        return {
          columns: new Set(rows.map((row) => row.getBoundingClientRect().left)).size,
          overflowingRows: rows.filter((row) => row.scrollWidth > row.clientWidth).map((row) => row.textContent),
          verticalOverflow: list.scrollHeight - list.clientHeight,
        };
      });
      expect(layout.overflowingRows).toEqual([]);
      expect(layout.columns).toBe(columns);
      if (width === 960) expect(layout.verticalOverflow).toBe(0);
      if (height === 390) {
        expect(layout.verticalOverflow).toBeGreaterThan(0);
        await list.hover();
        await page.mouse.wheel(0, layout.verticalOverflow);
        await expect.poll(() => list.evaluate((list) => list.scrollTop)).toBeGreaterThan(0);
        await expect(close).toBeInViewport({ ratio: 1 });
      }

      await close.click();
      await expect(overlay).toBeHidden();
    });
  }
});

test('ROGUEDESCENT-T23 leaving the game opens the settings and the fight waits', async ({ page }) => {
  test.setTimeout(90_000); // The paused loop keeps rendering in software.
  const liveFrameTimeout = 20_000;
  await page.setViewportSize({ width: 640, height: 540 });
  await page.goto('/?debug=1&seed=12345');
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1', { timeout: 15_000 });

  const panel = page.locator('.hud-settings-panel');
  await expect(panel).toBeHidden();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(panel).toBeVisible();
  await expect(panel.locator('.hud-settings-row:focus')).toHaveCount(0);

  type Snapshot = { frame: number; player: { x: number; y: number } };
  const read = () => page.evaluate(() => (window as Window & { __validation: () => Snapshot }).__validation());
  const paused = await read();
  await page.keyboard.down('d');
  const heldAt = (await read()).frame;
  await expect.poll(async () => (await read()).frame, { timeout: liveFrameTimeout }).toBeGreaterThanOrEqual(heldAt + 3);
  expect((await read()).player).toEqual(paused.player);
  await page.keyboard.up('d');

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await page.keyboard.down('d');
  await expect.poll(async () => (await read()).player.x, { timeout: liveFrameTimeout }).not.toBe(paused.player.x);
  await page.keyboard.up('d');
});
