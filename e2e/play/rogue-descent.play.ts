import { expect, test, type Page } from '@playwright/test';
import { aimHomeTop } from '../../src/input/aimHome';
import { ISO_YAW, TOUCH } from '../../src/utils/constants';
import { Player, type Seen as Sight, type Wish } from './player';
import { PlayRecorder } from './recorder';

// Plays a whole run the way a person does: clears rooms, opens chests, beats the boss of each floor and goes down,
// until the run ends, then starts the next one. player.ts decides, from what `?debug=1` shows; this file has the hands.
//
// GitHub draws the scene in software, a few frames a second, and nobody can fight by that. There the game's clock waits
// for the player: it moves one step, the player looks and acts, and it moves again. So a slow machine takes longer over
// a run, and does not play it worse.

const STEP_MS = 65;
const REAL_TIME_STEP_MS = 30;
const STOP_AHEAD_MS = 1000;
/** After this long in the game, or this long on the wall, the player lets go of everything in a fight, to see how a run ends. */
const LONGEST_RUN_MS = 150_000;
const LONGEST_WALL_MS = 240_000;
/** A run that still goes on this much later never ends. */
const LONGEST_END_MS = 60_000;
/** The screen is dark for a moment on the way down. */
const ARRIVAL_MS = 900;
/** Below this part of a full push a key stays up. */
const KEY_DEADBAND = 0.38;
const MOUSE_REACH_PX = 130;

interface Seen extends Sight {
  /** The page's own time, in ms. */
  now: number;
  error?: string;
  won: boolean;
  kills: number;
  playerOnScreen: { x: number; y: number };
}
const look = async (page: Page): Promise<Seen> => {
  const seen = await page.evaluate(() => {
    const read = (window as unknown as { __validation?: () => Omit<Seen, 'now'> }).__validation;
    return read ? { ...read(), now: performance.now() } : null;
  });
  if (!seen || seen.error) throw new Error(`the page shows no position: ${seen?.error ?? 'nothing there'}`);
  return seen;
};

/** From a direction on the floor to the same one on the screen: the game turns it the other way (isoRotate). */
const onScreen = ({ x, y }: { x: number; y: number }) => ({
  x: x * Math.cos(ISO_YAW) - y * Math.sin(ISO_YAW),
  y: x * Math.sin(ISO_YAW) + y * Math.cos(ISO_YAW),
});

interface Hands {
  act(wish: Wish, seen: Seen): Promise<void>;
  letGo(): Promise<void>;
  press(selector: string): Promise<void>;
}

async function keysAndMouse(page: Page): Promise<Hands> {
  const held = new Set<string>();
  let firing = false;
  const hold = async (key: string, down: boolean) => {
    if (down === held.has(key)) return;
    await (down ? page.keyboard.down(key) : page.keyboard.up(key));
    if (down) held.add(key);
    else held.delete(key);
  };
  const walk = async (x: number, y: number) => {
    await hold('d', x > KEY_DEADBAND);
    await hold('a', x < -KEY_DEADBAND);
    await hold('s', y > KEY_DEADBAND);
    await hold('w', y < -KEY_DEADBAND);
  };
  const fire = async (on: boolean) => {
    if (on === firing) return;
    await (on ? page.mouse.down() : page.mouse.up());
    firing = on;
  };
  return {
    act: async (wish, { playerOnScreen: at }) => {
      const move = onScreen(wish.move);
      await walk(move.x, move.y);
      if (wish.aim) {
        const aim = onScreen(wish.aim);
        await page.mouse.move(at.x + aim.x * MOUSE_REACH_PX, at.y + aim.y * MOUSE_REACH_PX);
      }
      await fire(wish.fire);
      if (wish.melee) await page.keyboard.press('j');
      if (wish.dash) await page.keyboard.press('Space');
    },
    letGo: async () => {
      await walk(0, 0);
      await fire(false);
    },
    press: (selector) => page.locator(selector).first().click(),
  };
}

/** Two thumbs, one on each stick, that also tap the two buttons. */
async function thumbs(page: Page): Promise<Hands> {
  const client = await page.context().newCDPSession(page);
  const size = page.viewportSize()!;
  const left = { x: Math.round(size.width * 0.25), y: Math.round(size.height * 0.75) };
  const right = { x: size.width - TOUCH.range - TOUCH.aimHomeMargin, y: aimHomeTop(size.height) };
  const button = async (selector: string) => {
    const box = await page.locator(selector).boundingBox();
    if (!box) throw new Error(`no ${selector} to tap`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const melee = await button('.touch-btn-melee');
  const dash = await button('.touch-btn-dash');
  interface Touch {
    id: number;
    x: number;
    y: number;
  }
  let down: Touch[] = [];
  const touch = async (points: Touch[]) => {
    if (points.length === 0) {
      if (down.length > 0) await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      const added = points.some((p) => !down.some((d) => d.id === p.id));
      await client.send('Input.dispatchTouchEvent', { type: added ? 'touchStart' : 'touchMove', touchPoints: points });
    }
    down = points;
  };
  const pushed = (id: number, from: { x: number; y: number }, way: { x: number; y: number }): Touch => ({
    id,
    x: Math.round(from.x + way.x * TOUCH.range),
    y: Math.round(from.y + way.y * TOUCH.range),
  });
  return {
    act: async (wish) => {
      const next: Touch[] = [];
      const move = onScreen(wish.move);
      // A stick starts where the thumb lands, so it lands first and is pushed after that
      const lands = (id: number, at: { x: number; y: number }) => {
        if (!down.some((d) => d.id === id)) next.push({ id, ...at });
      };
      const walks = move.x !== 0 || move.y !== 0;
      if (walks) lands(1, left);
      if (wish.fire && wish.aim) lands(2, right);
      if (next.length > 0) await touch([...down.filter((d) => d.id < 3), ...next]);
      const thumbsNow: Touch[] = [];
      if (walks) thumbsNow.push(pushed(1, left, move));
      if (wish.fire && wish.aim) thumbsNow.push(pushed(2, right, onScreen(wish.aim)));
      await touch(thumbsNow);
      for (const [wanted, at] of [[wish.melee, melee], [wish.dash, dash]] as const) {
        if (!wanted) continue;
        await touch([...thumbsNow, { id: 3, ...at }]);
        await touch(thumbsNow);
      }
    },
    letGo: () => touch([]),
    press: (selector) => page.locator(selector).first().tap(),
  };
}

interface Clock {
  start(): Promise<void>;
  step(): Promise<void>;
  stop(): Promise<void>;
}

/** The game's clock while the player plays. Call it before the page loads. */
async function gameClock(page: Page): Promise<Clock> {
  const software = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return !gl || !info || /swiftshader|llvmpipe|software/i.test(String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)));
  });
  // A real graphics card keeps up, and there the recorder measures the frame rate: leave the time alone.
  if (!software) return { start: async () => {}, step: () => page.waitForTimeout(REAL_TIME_STEP_MS), stop: async () => {} };
  await page.clock.install();
  return {
    // The page goes on until the order reaches it, and it can only be stopped at a time that is still to come
    start: async () => page.clock.pauseAt((await page.evaluate(() => Date.now())) + STOP_AHEAD_MS),
    // One frame a step. `runFor` would draw every frame in between, which takes four times as long
    step: () => page.clock.fastForward(STEP_MS),
    stop: () => page.clock.resume(),
  };
}

interface Run {
  /** The game's own time. */
  ms: number;
  depth: number;
  kills: number;
  won: boolean;
}

/** Plays until the run ends. */
async function play(page: Page, recorder: PlayRecorder, clock: Clock, hands: Hands): Promise<Run> {
  const player = new Player();
  const pictures = new Set<string>();
  const picture = async (caption: string) => {
    if (pictures.has(caption)) return;
    pictures.add(caption);
    await recorder.shot(caption);
  };
  const wallStart = Date.now();
  await clock.start();
  const first = await look(page);
  let depth = first.depth;
  let inRoomSince = -1;
  let bossSince = -1;
  let downSince = -1;
  let gaveUpAt = -1;
  try {
    for (;;) {
      const seen = await look(page);
      const lasted = seen.now - first.now;
      if (seen.runOver || seen.won) return { ms: lasted, depth: seen.depth, kills: seen.kills, won: seen.won };
      if (gaveUpAt < 0 && (lasted > LONGEST_RUN_MS || Date.now() - wallStart > LONGEST_WALL_MS)) {
        gaveUpAt = lasted;
        recorder.saw(`stopped fighting on floor ${seen.depth}, to see how a run ends`);
      }
      if (gaveUpAt >= 0 && lasted - gaveUpAt > LONGEST_END_MS) throw new Error(`the run never ended (floor ${seen.depth}, seed ${seen.seed})`);
      if (seen.depth !== depth) {
        depth = seen.depth;
        recorder.saw(`went down to floor ${depth}, with ${Math.round(seen.player.health)} health`);
        downSince = lasted;
      }
      if (downSince >= 0 && lasted - downSince > ARRIVAL_MS) await picture(`floor ${depth}`);
      if (seen.activeRoom < 0) inRoomSince = -1;
      else if (inRoomSince < 0) inRoomSince = lasted;
      if (!seen.boss) bossSince = -1;
      else if (bossSince < 0) {
        bossSince = lasted;
        recorder.saw(`met the boss of floor ${depth}, with ${Math.round(seen.player.health)} health`);
      }
      if (bossSince >= 0 && lasted - bossSince > 2000) await picture(`the boss of floor ${depth}`);
      else if (inRoomSince >= 0 && !seen.boss && lasted - inRoomSince > 900) await picture(`a fight on floor ${depth}`);

      const wish = player.decide(seen);
      // It still walks to the next fight, and there it stands still
      if (gaveUpAt >= 0 && seen.activeRoom >= 0) await hands.letGo();
      else await hands.act(wish, seen);
      await clock.step();
    }
  } finally {
    await hands.letGo();
    await clock.stop();
  }
}

const text = async (page: Page, selector: string) => (await page.locator(selector).allInnerTexts()).join(' ').replace(/\s+/g, ' ').trim();

async function open(page: Page): Promise<void> {
  await page.goto('/?debug=1');
  await page.waitForFunction(() => document.body.dataset.ready === '1');
  // The debug panel lies over the game, and a player doesn't have it
  await page.addStyleTag({ content: '.hud-panel { display: none !important }' });
}

/** What a player can unlock, and how far it is. */
async function unlocks(page: Page, recorder: PlayRecorder, hands: Hands, caption: string): Promise<string> {
  await hands.press('.hud-settings-btn');
  await page.locator('.hud-settings-panel.is-open').waitFor();
  await page.waitForTimeout(300);
  await recorder.shot(`${caption}: the settings`);
  await hands.press('.hud-settings-row:has-text("Unlocks")');
  await page.locator('.unlocks-overlay.is-visible').waitFor();
  await page.waitForTimeout(300);
  await recorder.shot(`${caption}: the unlocks`);
  const list = await text(page, '.unlocks-list .unlocks-row-status');
  await hands.press('.unlocks-close');
  await page.waitForFunction(() => !document.querySelector('.unlocks-overlay')?.classList.contains('is-visible'));
  return list;
}

const PLAYERS = [
  { name: 'phone, touch', device: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, hands: thumbs },
  // A small window, because the scene is drawn in software here and a large one takes long to draw
  { name: 'computer, keyboard and mouse', device: { viewport: { width: 960, height: 600 } }, hands: keysAndMouse },
];

for (const { name, device, hands: handsOf } of PLAYERS) {
  test.describe(name, () => {
    test.use(device);

    test('plays a run to its end, and goes again', async ({ page }) => {
      const recorder = await PlayRecorder.start(page, name);
      const facts: Record<string, string | number | boolean> = {};
      const clock = await gameClock(page);
      let outcome = 'could not start';
      let finished = false;
      try {
        await open(page);
        outcome = 'started and did not get to the end';
        const hands = await handsOf(page);
        await page.waitForTimeout(500);
        await recorder.shot('the start');
        await unlocks(page, recorder, hands, 'before the first run');

        const run = await play(page, recorder, clock, hands);
        await page.locator('.run-summary.is-visible').waitFor();
        await page.waitForTimeout(800);
        await recorder.shot('the end of the run');
        const summary = await text(page, '.run-summary');
        recorder.saw(`the run ended: ${summary}`);
        facts['seconds the run lasted'] = Math.round(run.ms / 1000);
        facts['floor reached'] = run.depth;
        facts['enemies beaten'] = run.kills;
        facts['the end screen'] = summary;

        await hands.press('.run-summary-restart');
        // A player who has unlocked something first chooses what to look for in the next run
        const card = page.locator('.run-start-overlay.is-visible');
        await page.waitForTimeout(500);
        if (await card.isVisible()) {
          await recorder.shot('the choice before the next run');
          await hands.press('.run-start-overlay.is-visible .run-start-row:nth-child(2)');
          await card.waitFor({ state: 'hidden' });
        }
        await page.waitForFunction(() => {
          const seen = (window as unknown as { __validation: () => { runOver: boolean; depth: number; player: { health: number } } }).__validation();
          return !seen.runOver && seen.depth === 1 && seen.player.health > 0;
        });
        recorder.saw('the next run began');
        await page.waitForTimeout(1000);
        await recorder.shot('the next run');

        await open(page);
        const kept = page.locator('.run-start-overlay.is-visible');
        if (await kept.isVisible()) await hands.press('.run-start-overlay.is-visible .run-start-row:first-child');
        facts['the unlocks after a reload'] = await unlocks(page, recorder, hands, 'after a reload');
        outcome = run.won ? 'won the run' : `got to floor ${run.depth} and beat ${run.kills} enemies`;
        finished = true;
      } catch (error) {
        recorder.saw(`stopped: ${String(error).split('\n')[0]}`);
        await recorder.shot('where it stopped').catch(() => {});
      } finally {
        const session = await recorder.finish({ outcome, finished, facts });
        // Everything else is written down for the fleet to judge. Only a game that can't be played fails.
        expect(session.crashes, 'uncaught errors').toEqual([]);
        expect(session.finished, session.outcome).toBe(true);
      }
    });
  });
}
