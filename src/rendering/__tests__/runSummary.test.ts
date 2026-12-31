import { afterEach, expect, it, vi } from 'vitest';
import { createBossState } from '../../game/Boss';
import { damagePlayer } from '../../game/Combat';
import { createGameState, startNewRun } from '../../game/GameState';
import { NO_HEAT } from '../../game/Heat';
import { applyPickup } from '../../game/Pickup';
import { loadBest } from '../../state/Best';
import { loadMeta } from '../../state/Meta';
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

function setup() {
  const app = setupDocument();
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  vi.stubGlobal('window', new EventTarget());

  const summary = new RunSummary(app as unknown as HTMLElement, () => {});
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
