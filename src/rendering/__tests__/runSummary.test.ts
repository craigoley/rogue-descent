import { afterEach, expect, it, vi } from 'vitest';
import { createBossState } from '../../game/Boss';
import { damagePlayer } from '../../game/Combat';
import { dayOf, startDayRun } from '../../game/DayRun';
import { BASE_RUN_CONFIG, createGameState, endRun, startNewRun } from '../../game/GameState';
import { NO_HEAT } from '../../game/Heat';
import { applyPickup } from '../../game/Pickup';
import { loadBest } from '../../state/Best';
import { loadDayBest, recordDayResult } from '../../state/DayBest';
import { applyRunResult, defaultMeta, loadMeta, saveMeta } from '../../state/Meta';
import { BOSS_NAME, deathText } from '../foeText';
import { HeatCard } from '../HeatCard';
import { DROP_COLOR } from '../powerText';
import { RunStartCard } from '../RunStartCard';
import { RunSummary } from '../RunSummary';

class ElementStub extends EventTarget {
  className = '';
  textContent = '';
  scrollTop = 0;
  scrollIntoView = vi.fn<(options: ScrollIntoViewOptions) => void>();
  style = { color: '' };
  children: ElementStub[] = [];

  classList = {
    add: (name: string) => {
      if (!this.className.split(' ').includes(name)) this.className += ` ${name}`;
    },
    contains: (name: string) => this.className.split(' ').includes(name),
    remove: (name: string) => {
      this.className = this.className.split(' ').filter((part) => part !== name).join(' ');
    },
    toggle: (name: string, on: boolean) => {
      if (on) this.classList.add(name);
      else this.classList.remove(name);
    },
  };

  append(...children: ElementStub[]) {
    this.children.push(...children);
  }

  appendChild(child: ElementStub) {
    this.append(child);
  }

  replaceChildren(...children: ElementStub[]) {
    this.children = children;
  }

  child(className: string) {
    const element = this.children.find((child) => child.className === className);
    if (!element) throw new Error(`Missing .${className}`);
    return element;
  }
}

function setupDocument() {
  vi.stubGlobal('document', { createElement: () => new ElementStub() });
  return new ElementStub();
}

function setup(onRestart: () => void = () => {}, onDay: () => void = () => {}) {
  const app = setupDocument();
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  vi.stubGlobal('window', new EventTarget());

  const summary = new RunSummary(app as unknown as HTMLElement, onRestart, onDay);
  return { summary, root: app.child('run-summary'), state: createGameState() };
}

afterEach(() => vi.unstubAllGlobals());

it('ROGUEDESCENT-T27 the end screen names what ended the run', () => {
  const { summary, root, state } = setup();
  damagePlayer(state.player, state.player.health, state, 'bruiser');
  state.runOver = true;
  summary.update(state);
  expect(root.child('run-summary-cause').textContent).toBe("Killed by an ogre's leap");
  expect(root.child('run-summary-tip').textContent).toBe('It leaps straight ahead. Dash to its side.');
});

it('ROGUEDESCENT-T49 the end screen names the mimic', () => {
  const { summary, root, state } = setup();
  damagePlayer(state.player, state.player.health, state, 'mimic');
  state.runOver = true;
  summary.update(state);
  expect(root.child('run-summary-cause').textContent).toBe('Killed by a mimic');
  expect(root.child('run-summary-tip').textContent).toBe('Some chests bite. Open them with health to spare.');
});

it('ROGUEDESCENT-T27 a boss is named as in its health bar', () => {
  const { summary, root, state } = setup();
  state.boss = createBossState(0, 3);
  damagePlayer(state.player, state.player.health, state, 'cleave');
  state.runOver = true;
  summary.update(state);
  expect(root.child('run-summary-cause').textContent).toBe(`Killed by the cleave of ${BOSS_NAME.knockback}`);
  expect(root.child('run-summary-tip').textContent).toBe('A long wind-up and a wide swing. Dash as it lands.');
  expect(deathText('slam', null)?.what).toBe('Killed by the slam of the boss');
});

it('ROGUEDESCENT-T27 the end screen lists the powers the player held', () => {
  const { summary, root, state } = setup();
  for (const kind of ['health', 'dashStrike', 'fasterRecharge', 'freeze', 'freeze', 'freeze', 'melee', 'melee'] as const) {
    applyPickup(state.player, kind);
  }
  state.runOver = true;
  summary.update(state);
  const powers = root.child('run-summary-powers');
  expect(powers.children.map((tag) => tag.textContent)).toEqual(['MELEE II', 'FAST DASH', 'DASH STRIKE', 'FREEZE III']);
  expect(powers.children[0].style.color).toBe(`#${DROP_COLOR.melee.toString(16).padStart(6, '0')}`);

  const tags = powers.children;
  summary.update(state);
  expect(powers.children).toBe(tags);

  startNewRun(state, state.seed);
  summary.update(state);
  applyPickup(state.player, 'ranged');
  state.runWon = true;
  summary.update(state);
  expect(powers.children.map((tag) => tag.textContent)).toEqual(['RANGED']);
});

it('ROGUEDESCENT-T27 a won run names no killer', () => {
  const { summary, root, state } = setup();
  damagePlayer(state.player, 20, state, 'chaser');
  state.runWon = true;
  summary.update(state);
  expect(root.child('run-summary-title').textContent).toBe('VICTORY');
  expect(root.child('run-summary-cause').textContent).toBe('');
  expect(root.child('run-summary-tip').textContent).toBe('');
});

it('ROGUEDESCENT-T27 the end screen still saves the best floor and the unlock', () => {
  const { summary, root, state } = setup();
  state.run.depth = 2;
  state.run.floorsCleared = 1;
  state.runOver = true;
  summary.update(state);
  expect(root.children.filter((child) => child.className === 'run-summary-best').map((child) => child.textContent))
    .toEqual(['BEST: DEPTH 2', '🔓 UNLOCKED: Freeze']);
  expect(loadBest().depth).toBe(2);
  expect(loadMeta().unlocked).toContain('freeze');
});

const earlier = { depth: 1, bossDefeated: false, wildfireKills: 0, heat: 0, reachedWinDepth: false };

/** The unlock line (second .run-summary-best, may carry is-next) and the line under it. */
function unlockLines(root: ElementStub) {
  const bests = root.children.filter((child) => child.classList.contains('run-summary-best'));
  return { head: bests[1], what: root.child('run-summary-unlock-what') };
}

it('ROGUEDESCENT-T68 the end screen says what a new unlock does', () => {
  const { summary, root, state } = setup();
  saveMeta(applyRunResult(defaultMeta(), { ...earlier, depth: 2, bossDefeated: true }));
  state.run.depth = 3;
  state.runOver = true;
  summary.update(state);
  const { head, what } = unlockLines(root);
  expect(head.textContent).toBe('🔓 UNLOCKED: New foe: the Knight');
  expect(what.textContent).toBe('An enemy in heavy armor joins the deeper floors.');
  expect(head.classList.contains('is-next')).toBe(false);
  expect(head.style.color).not.toBe('');
});

it('ROGUEDESCENT-T68 two unlocks get a line each', () => {
  const { summary, root, state } = setup();
  state.run.depth = 3;
  state.run.floorsCleared = 1;
  state.runOver = true;
  summary.update(state);
  const { head, what } = unlockLines(root);
  expect(head.textContent).toBe('🔓 UNLOCKED: New foe: the Knight, Freeze');
  expect(what.textContent.split('\n')).toEqual([
    'New foe: the Knight · An enemy in heavy armor joins the deeper floors.',
    'Freeze · A new power: your hits slow enemies down.',
  ]);

  // Three or more: the names, and where to read the rest.
  startNewRun(state, state.seed);
  summary.update(state);
  saveMeta(defaultMeta());
  state.run.depth = 5;
  state.run.floorsCleared = 1;
  state.runOver = true;
  summary.update(state);
  expect(head.textContent).toBe('🔓 UNLOCKED: The Altar, New foe: the Knight, Freeze');
  expect(what.textContent).toBe('Settings › Unlocks says what each one does.');
});

it('ROGUEDESCENT-T68 the end screen names the next deed', () => {
  const { summary, root, state } = setup();
  saveMeta(applyRunResult(defaultMeta(), { ...earlier, depth: 3, bossDefeated: true, cleanBossKill: true }));
  state.run.depth = 3;
  state.runOver = true;
  summary.update(state);
  const { head, what } = unlockLines(root);
  expect(head.textContent).toBe('NEXT UNLOCK: The Altar');
  expect(what.textContent).toBe('Reach depth 5 · 3/5');
  expect(head.classList.contains('is-next')).toBe(true);
  expect(head.style.color).toBe('');
  expect(root.child('run-summary-best').textContent).toBe('BEST: DEPTH 3');

  // A deed with no count names only the deed.
  startNewRun(state, state.seed);
  summary.update(state);
  saveMeta(defaultMeta());
  state.run.depth = 1;
  state.runOver = true;
  summary.update(state);
  expect(head.textContent).toBe('NEXT UNLOCK: Freeze');
  expect(what.textContent).toBe('Beat the boss');

  // The line comes back in the gained colour after the next unlock opens.
  startNewRun(state, state.seed);
  summary.update(state);
  state.run.floorsCleared = 1;
  state.runOver = true;
  summary.update(state);
  expect(head.classList.contains('is-next')).toBe(false);
  expect(head.textContent).toBe('🔓 UNLOCKED: Freeze');
});

it('ROGUEDESCENT-T68 no line about unlocks when all are open', () => {
  const { summary, root, state } = setup();
  saveMeta(applyRunResult(defaultMeta(), { ...earlier, depth: 5, bossDefeated: true, cleanBossKill: true, wildfireKills: 5 }));
  state.run.depth = 2;
  state.runOver = true;
  summary.update(state);
  const { head, what } = unlockLines(root);
  expect(head.textContent).toBe('');
  expect(what.textContent).toBe('');
});

it('ROGUEDESCENT-T62 the end screen names the heat of the run', () => {
  const { summary, root, state } = setup();
  const stats = root.child('run-summary-stats');
  const depthRow = stats.children[0];
  const config = { ...BASE_RUN_CONFIG, heat: { ...NO_HEAT, hardLabor: 3 } };

  startNewRun(state, state.seed, config);
  state.run.depth = 5;
  state.runOver = true;
  summary.update(state);
  expect(stats.children.map((row) => row.child('run-summary-label').textContent))
    .toEqual(['DEPTH', 'FLOORS CLEARED', 'KILLS', 'TIME']);
  expect(depthRow.child('run-summary-value').textContent).toBe('5 · HEAT 3');

  startNewRun(state, state.seed, { ...config, heat: { ...config.heat, swiftDeath: 1 } });
  summary.update(state);
  state.run.depth = 8;
  state.runWon = true;
  summary.update(state);
  expect(depthRow.child('run-summary-value').textContent).toBe('8 · HEAT 4');
});

it('ROGUEDESCENT-T62 the record is the best heat won', () => {
  const { summary, root, state } = setup();
  const config = { ...BASE_RUN_CONFIG, heat: { ...NO_HEAT, hardLabor: 3, swiftDeath: 1 } };
  startNewRun(state, state.seed, config);
  state.run.depth = 8;
  state.runWon = true;
  summary.update(state);

  const best = root.child('run-summary-best');
  expect(best.textContent).toBe('BEST: WON AT HEAT 4');
  expect(loadBest().depth).toBe(8);

  startNewRun(state, state.seed, { ...config, heat: { ...config.heat, crowd: 1 } });
  summary.update(state);
  state.run.depth = 8;
  state.runOver = true;
  summary.update(state);
  expect(best.textContent).toBe('BEST: WON AT HEAT 4');
});

it('ROGUEDESCENT-T62 a run without heat ends as before', () => {
  const { summary, root, state } = setup();
  const depth = root.child('run-summary-stats').children[0].child('run-summary-value');
  const best = root.child('run-summary-best');
  state.run.depth = 5;
  state.runOver = true;
  summary.update(state);
  expect(depth.textContent).toBe('5');
  expect(best.textContent).toBe('BEST: DEPTH 5');

  startNewRun(state, state.seed);
  summary.update(state);
  state.run.depth = 8;
  state.runWon = true;
  summary.update(state);
  expect(depth.textContent).toBe('8');
  expect(best.textContent).toBe('BEST: DEPTH 8');
});

it('ROGUEDESCENT-T31 the marked choice is in view when the card opens', () => {
  const app = setupDocument();
  const choice = new RunStartCard(app as unknown as HTMLElement);
  const overlay = app.child('run-start-overlay');
  const card = overlay.child('run-start-card is-lean');
  const list = card.child('run-start-list');
  const kinds = ['freeze', 'damageReduction'];
  card.scrollTop = 80;

  choice.offer(kinds, 'damageReduction', vi.fn());

  expect(overlay.classList.contains('is-visible')).toBe(true);
  expect(card.scrollTop).toBe(0);
  const [noLean, freeze, armor] = list.children;
  expect(armor.classList.contains('is-selected')).toBe(true);
  expect(armor.scrollIntoView).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
  expect(noLean.scrollIntoView).not.toHaveBeenCalled();
  expect(freeze.scrollIntoView).not.toHaveBeenCalled();

  armor.dispatchEvent(new Event('click', { cancelable: true }));
  card.scrollTop = 80;
  choice.offer(['damageReduction'], 'freeze', vi.fn());

  expect(card.scrollTop).toBe(0);
  for (const row of list.children) {
    expect(row.classList.contains('is-selected')).toBe(false);
    expect(row.scrollIntoView).not.toHaveBeenCalled();
  }
});

it('ROGUEDESCENT-T31 a press on a row still gives its power', () => {
  const app = setupDocument();
  const choice = new RunStartCard(app as unknown as HTMLElement);
  const overlay = app.child('run-start-overlay');
  const card = overlay.child('run-start-card is-lean');
  const onChoose = vi.fn();
  choice.offer(['freeze', 'damageReduction'], 'damageReduction', onChoose);

  const rows = card.child('run-start-list').children;
  expect(rows.map((row) => row.child('run-start-row-name').textContent)).toEqual(['NO LEAN', 'FREEZE', 'ARMOR']);
  rows[1].dispatchEvent(new Event('click', { cancelable: true }));

  expect(onChoose).toHaveBeenCalledExactlyOnceWith('freeze');
  expect(overlay.classList.contains('is-visible')).toBe(false);
});

it('ROGUEDESCENT-T31 the heat card keeps its own shape', () => {
  const app = setupDocument();
  const heat = new HeatCard(app as unknown as HTMLElement);
  const overlay = app.child('run-start-overlay');
  heat.offer(NO_HEAT, vi.fn());

  expect(overlay.classList.contains('is-visible')).toBe(true);
  const card = overlay.child('run-start-card heat-card');
  expect(card.child('run-start-list').children[0].className).toBe('run-start-row heat-row');
  expect(card.child('heat-footer').child('heat-confirm').textContent).toBe('DESCEND');
});

it('ROGUEDESCENT-T62 the heat card names the best win', () => {
  const app = setupDocument();
  const card = new HeatCard(app as unknown as HTMLElement);
  const subtitle = app.child('run-start-overlay').child('run-start-card heat-card').child('run-start-sub');
  const intro = 'Make the enemies harder. You stay as strong as you are.';
  const reward = ' Win at Heat 2+ to unlock Fire Rate.';
  const confirm = vi.fn();

  card.offer(NO_HEAT, confirm);
  expect(subtitle.textContent).toBe(intro + reward);
  card.offer(NO_HEAT, confirm, 1);
  expect(subtitle.textContent).toBe(intro + reward + ' Your best win: Heat 1.');
  card.offer(NO_HEAT, confirm, 2);
  expect(subtitle.textContent).toBe(intro + ' Your best win: Heat 2.');
  card.offer(NO_HEAT, confirm, 4);
  expect(subtitle.textContent).toBe(intro + ' Your best win: Heat 4.');
  card.offer(NO_HEAT, confirm, 0);
  expect(subtitle.textContent).toBe(intro + reward);
});

const press = (target: EventTarget): void => void target.dispatchEvent(new Event('click', { cancelable: true }));
const enter = (): void => {
  const e = new Event('keydown', { cancelable: true });
  Object.assign(e, { key: 'Enter' });
  window.dispatchEvent(e);
};
const today = (): string => dayOf(new Date());

it('formats the local date as the daily dungeon key', () => {
  expect(dayOf(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  expect(dayOf(new Date(2026, 11, 31))).toBe('2026-12-31');
});

it('ROGUEDESCENT-T34 the end screen offers the dungeon of the day', () => {
  const onRestart = vi.fn();
  const onDay = vi.fn();
  const { summary, root, state } = setup(onRestart, onDay);
  const dayBtn = root.child('run-summary-buttons').child('run-summary-day-btn');
  expect(dayBtn.child('run-summary-day-name').textContent).toBe('DUNGEON OF THE DAY');

  state.runOver = true;
  summary.update(state);
  expect(dayBtn.child('run-summary-day-note').textContent).toBe('Same for everyone');
  expect(root.child('run-summary-day').textContent).toBe('');

  press(dayBtn);
  expect(onDay).toHaveBeenCalledTimes(1);
  dayBtn.dispatchEvent(new Event('touchstart', { cancelable: true }));
  expect(onDay).toHaveBeenCalledTimes(2);
  expect(onRestart).not.toHaveBeenCalled();

  // Enter with the focus on the day button starts the day; the shown note is the best of today.
  vi.stubGlobal('document', { activeElement: dayBtn });
  enter();
  expect(onDay).toHaveBeenCalledTimes(3);
  expect(onRestart).not.toHaveBeenCalled();

  // After a day's run: the result is recorded first, then written in the note.
  state.runOver = false;
  summary.update(state);
  startDayRun(state, today());
  state.run.depth = 4;
  state.run.kills = 63;
  state.runOver = true;
  summary.update(state);
  expect(root.child('run-summary-day').textContent).toBe(`DUNGEON OF THE DAY · ${today()}`);
  expect(dayBtn.child('run-summary-day-note').textContent).toBe('Best: floor 4, 63 kills');
  expect(loadDayBest(today())).toEqual({ day: today(), depth: 4, kills: 63, won: false });

  // The screen stays open through local midnight: the button starts the NEW date's dungeon,
  // so the note beside it must show the best of the new date, not yesterday's.
  vi.useFakeTimers();
  try {
    recordDayResult({ day: '2098-05-05', depth: 6, kills: 90, won: false });
    vi.setSystemTime(new Date(2098, 4, 5, 23, 59, 0));
    summary.update(state);
    expect(dayBtn.child('run-summary-day-note').textContent).toBe('Best: floor 6, 90 kills');

    vi.setSystemTime(new Date(2098, 4, 6, 0, 1, 0));
    summary.update(state);
    expect(dayBtn.child('run-summary-day-note').textContent).toBe('Same for everyone');
    // The refresh only writes the note: the kept result is untouched.
    expect(loadDayBest('2098-05-05')).toEqual({ day: '2098-05-05', depth: 6, kills: 90, won: false });

    // The next midnight refreshes again, and a result kept for that date shows.
    recordDayResult({ day: '2098-05-07', depth: 2, kills: 5, won: false });
    vi.setSystemTime(new Date(2098, 4, 7, 0, 1, 0));
    summary.update(state);
    expect(dayBtn.child('run-summary-day-note').textContent).toBe('Best: floor 2, 5 kills');
  } finally {
    vi.useRealTimers();
  }
});

it('ROGUEDESCENT-T34 restart still starts a normal run', () => {
  const onRestart = vi.fn();
  const onDay = vi.fn();
  const { summary, root, state } = setup(onRestart, onDay);
  state.runOver = true;
  summary.update(state);

  const restart = root.child('run-summary-buttons').child('run-summary-restart');
  press(restart);
  expect(onRestart).toHaveBeenCalledTimes(1);
  vi.stubGlobal('document', { activeElement: undefined });
  enter();
  expect(onRestart).toHaveBeenCalledTimes(2);
  vi.stubGlobal('document', { activeElement: restart });
  enter();
  expect(onRestart).toHaveBeenCalledTimes(3);
  expect(onDay).not.toHaveBeenCalled();

  // And a normal start drops the day from the config.
  startDayRun(state, today());
  expect(state.config.day).toBe(today());
  startNewRun(state, 1234, BASE_RUN_CONFIG);
  expect(state.config.day).toBeUndefined();
});

it('ROGUEDESCENT-T34 a normal run leaves the day alone', () => {
  const { summary, root, state } = setup();
  recordDayResult({ day: today(), depth: 5, kills: 77, won: false });
  state.run.depth = 2;
  state.run.kills = 9;
  state.runOver = true;
  summary.update(state);
  expect(loadDayBest(today())).toEqual({ day: today(), depth: 5, kills: 77, won: false });
  expect(root.child('run-summary-day').textContent).toBe('');
  expect(root.child('run-summary-buttons').child('run-summary-day-btn').child('run-summary-day-note').textContent)
    .toBe('Best: floor 5, 77 kills');
});

it("ROGUEDESCENT-T34 a day's run counts like any other", () => {
  const { summary, state } = setup();
  startDayRun(state, today());
  state.run.depth = 2;
  state.run.floorsCleared = 1;
  state.run.kills = 12;
  state.runOver = true;
  summary.update(state);
  expect(loadBest().depth).toBe(2);
  expect(loadMeta().unlocked).toContain('freeze');
  expect(loadDayBest(today())?.kills).toBe(12);

  // A win is recorded as a win, and the note says so.
  const won = setup();
  startDayRun(won.state, today());
  won.state.run.depth = 8;
  won.state.run.kills = 210;
  won.state.runWon = true;
  won.summary.update(won.state);
  expect(loadDayBest(today())).toEqual({ day: today(), depth: 8, kills: 210, won: true });
  expect(won.root.child('run-summary-buttons').child('run-summary-day-btn').child('run-summary-day-note').textContent)
    .toBe('Best: won, 210 kills');
});

it('ROGUEDESCENT-T34 the choice before a run offers the dungeon of the day', () => {
  const app = setupDocument();
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  const choice = new RunStartCard(app as unknown as HTMLElement);
  const overlay = app.child('run-start-overlay');
  const list = overlay.child('run-start-card is-lean').child('run-start-list');
  const onChoose = vi.fn();
  const onDay = vi.fn();

  choice.offer(['freeze', 'damageReduction'], 'freeze', onChoose);
  expect(list.children).toHaveLength(3);

  choice.offer(['freeze', 'damageReduction'], 'freeze', onChoose, onDay);
  const names = list.children.map((row) => row.child('run-start-row-name').textContent);
  expect(names).toEqual(['NO LEAN', 'FREEZE', 'ARMOR', 'DUNGEON OF THE DAY']);
  const last = list.children[3];
  expect(last.child('run-start-row-note').textContent).toBe('Same for everyone');
  expect(list.children[1].classList.contains('is-selected')).toBe(true);

  // Only `click` answers; the lean is not chosen.
  last.dispatchEvent(new Event('touchstart', { cancelable: true }));
  expect(onDay).not.toHaveBeenCalled();
  press(last);
  expect(onDay).toHaveBeenCalledTimes(1);
  expect(onChoose).not.toHaveBeenCalled();
  expect(overlay.classList.contains('is-visible')).toBe(false);
});

it('ROGUEDESCENT-T63 an ended run counts like any other', () => {
  const { summary, root, state } = setup();
  state.run.depth = 2;
  state.run.floorsCleared = 1;
  state.run.kills = 12;
  applyPickup(state.player, 'melee');
  state.run.lastHitBy = 'bruiser';
  endRun(state);
  summary.update(state);
  expect(root.child('run-summary-title').textContent).toBe('RUN OVER');
  expect(root.child('run-summary-cause').textContent).toBe('');
  expect(root.child('run-summary-tip').textContent).toBe('');
  expect(root.child('run-summary-powers').children.length).toBeGreaterThan(0);
  expect(root.child('run-summary-stats').children[1].child('run-summary-value').textContent).toBe('1');
  expect(loadBest().depth).toBe(2);
  expect(loadMeta().unlocked).toContain('freeze');
});

it('ROGUEDESCENT-T63 a held Enter does not restart', () => {
  const onRestart = vi.fn();
  const { summary, state } = setup(onRestart);
  state.runOver = true;
  summary.update(state);
  vi.stubGlobal('document', { activeElement: undefined });
  const e = new Event('keydown', { cancelable: true });
  Object.assign(e, { key: 'Enter', repeat: true });
  window.dispatchEvent(e);
  expect(onRestart).not.toHaveBeenCalled();
  expect(e.defaultPrevented).toBe(true);
  enter();
  expect(onRestart).toHaveBeenCalledTimes(1);
});
