/**
 * The impure input adapter: owns every DOM listener and folds them into the pure
 * `InputIntent` the game layer reads. The ONLY place that touches window/DOM for
 * input, so src/game/ stays Node-testable.
 *
 * Twin-stick scheme:
 *  - Desktop: WASD/arrows move; the mouse aims. Hold left click or K to fire,
 *    hold right click or J to keep swinging, and press Space to dash. With the mouse at rest,
 *    a fresh press of J or K aims along the last step.
 *  - Mobile: LEFT half = move stick; RIGHT half = aim stick — auto-fires ranged
 *    while AIM IS ENGAGED (thumb on the ring) and for a brief persistence window
 *    after lift; hold the on-screen MELEE button to swing and tap DASH to dash.
 *
 * Keyboard and touch are at PARITY: both feed the same intent through the same
 * pure rotation in Player. The sim consumes dash and melee presses. A separate
 * melee hold keeps swinging at the sword's cooldown rate.
 */

import { createIntent, dragAxes, keyAxes, MOVE_KEYS, trailOrigin, type InputIntent, type MoveAxes } from '../game/Input';
import { AIM, TOUCH } from '../utils/constants';
import { aimHomeTop } from './aimHome';

const KEYS_HINT = 'WASD move · Mouse aim · L-click FIRE · R-click MELEE · Space DASH';
const KEYS_ONLY_HINT = 'WASD move and aim · K FIRE · J MELEE · Space DASH';
const MOVEMENT_KEYS = new Set<string>(Object.values(MOVE_KEYS).flat());

function keyName(e: { key: string; code?: string }): string {
  const key = e.key.toLowerCase();
  if (/^[wasdjk]$/.test(key)) return key;

  const code = e.code ?? '';
  return /^Key[WASDJK]$/.test(code) ? code.slice('Key'.length).toLowerCase() : key;
}

export class Controls {
  readonly intent: InputIntent = createIntent();

  /** Latest mouse position (client px) and whether the mouse currently controls aim.
   *  The loop reads these to compute aim from the player's screen position. */
  mouseX = 0;
  mouseY = 0;
  hasMouse = false;
  private lastMouseEventMs = 0;

  private readonly pressed = new Set<string>();
  private leftMouseDown = false;
  private rightMouseDown = false;
  private kHeld = false;
  private jHeld = false;
  private meleeTouchHeld = false;
  private hasPressedAttackKeyOrMouseButton = false;
  private hintHasFaded = false;

  // --- Phase 6.6 touch auto-fire (AIM-ENGAGED gated) ------------------------
  /** True on a touch device (decided once in the constructor). The auto-fire
   *  gating and aim-persistence below apply ONLY here — desktop is unchanged. */
  private isTouch = false;
  /** Seconds of fire remaining AFTER the aim thumb lifts (the persistence
   *  window). While > 0, fire continues toward the retained last-aim so lifting
   *  the thumb to tap MELEE/DASH doesn't kill the burst. Ticked in tickFire(). */
  private firePersistTimer = 0;

  // Two independent touches: move (left half) and aim (right half).
  private moveTouchId: number | null = null;
  private moveOX = 0;
  private moveOY = 0;
  private moveTouchAxes: MoveAxes | null = null;
  private aimTouchId: number | null = null;
  private aimOX = 0;
  private aimOY = 0;

  private readonly moveBase: HTMLDivElement;
  private readonly moveThumb: HTMLDivElement;
  private readonly aimBase: HTMLDivElement;
  private readonly aimThumb: HTMLDivElement;
  private readonly hint: HTMLDivElement;
  private readonly byFinger: boolean;
  private fingerHint: boolean;
  private readonly target: HTMLElement;

  constructor(target: HTMLElement = document.body) {
    this.target = target;
    // Menus can intercept these presses before the gameplay listeners see them.
    window.addEventListener('keydown', (e) => {
      if (this.hasPressedAttackKeyOrMouseButton || e.repeat) return;
      const key = keyName(e);
      if (key === 'j' || key === 'k') this.hasPressedAttackKeyOrMouseButton = true;
    }, { capture: true });
    // A menu can cancel pointerdown and prevent mousedown from being sent at all.
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') this.hasPressedAttackKeyOrMouseButton = true;
    }, { capture: true });
    window.addEventListener('mousedown', () => {
      this.lastMouseEventMs = Date.now();
      this.hasPressedAttackKeyOrMouseButton = true;
    }, { capture: true });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', () => this.releaseKeys());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.releaseKeys();
    });
    target.addEventListener('touchstart', this.onTouchStart, { passive: false });
    target.addEventListener('touchmove', this.onTouchMove, { passive: false });
    target.addEventListener('touchend', this.onTouchEnd);
    target.addEventListener('touchcancel', this.onTouchEnd);

    this.moveBase = Controls.makeStick('touch-stick-base');
    this.moveThumb = Controls.makeStick('touch-stick-thumb');
    this.aimBase = Controls.makeStick('touch-stick-base touch-aim');
    this.aimThumb = Controls.makeStick('touch-stick-thumb touch-aim');
    // The aim stick is the ranged AIM control: engaging it (thumb on the ring)
    // auto-fires toward the aim, and fire persists briefly after lift (Phase 6.6
    // — gated on aim, not the encounter phase). Labelled "AIM"; rests at a
    // visible "home" (placeAimHome).
    const aimLabel = document.createElement('span');
    aimLabel.className = 'touch-aim-label';
    aimLabel.textContent = 'AIM';
    this.aimBase.appendChild(aimLabel);
    target.append(this.moveBase, this.moveThumb, this.aimBase, this.aimThumb);

    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const keysFirst = typeof window.matchMedia === 'function'
      && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const byFinger = isTouch && !keysFirst;
    this.isTouch = isTouch;
    this.byFinger = byFinger;
    this.fingerHint = byFinger;

    // Controls only — the dodge lesson lives solely in the transient centre
    // banner (HUD .combat-tutorial), so we don't teach "dash = dodge" twice.
    this.hint = document.createElement('div');
    this.hint.className = byFinger ? 'touch-hint is-touch' : 'touch-hint';
    this.hint.textContent = byFinger ? 'Drag here to MOVE' : KEYS_HINT;
    target.appendChild(this.hint);

    if (isTouch) {
      this.makeButton('MELEE', 'touch-btn-melee', (e) => {
        this.intent.melee = true;
        if (e.type === 'touchstart') {
          this.meleeTouchHeld = true;
          this.updateMeleeHeld();
        }
      }, () => {
        this.meleeTouchHeld = false;
        this.updateMeleeHeld();
      });
      // DASH is also the DODGE (i-frames) — label it so dash=dodge is learnable.
      this.makeButton(
        'DASH',
        'touch-btn-dash',
        () => {
          this.intent.dash = true;
        },
        undefined,
        'DODGE',
      );
      window.addEventListener('resize', this.onResize);
    }
    if (byFinger) this.placeAimHome();
    else this.fadeHint();
  }

  get keysLead(): boolean {
    return !this.fingerHint;
  }

  private onResize = (): void => {
    if (this.aimTouchId === null && this.aimBase.classList.contains('is-home')) this.placeAimHome();
  };

  private fadeHint(): void {
    window.setTimeout(() => {
      this.hint.classList.add('is-hidden');
      this.hintHasFaded = true;
    }, TOUCH.hintFadeMs);
  }

  holdHint(on: boolean): void {
    this.hint.classList.toggle('is-held', on);
  }

  private static makeStick(className: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = className;
    return el;
  }

  private makeButton(
    label: string,
    className: string,
    onPress: (e: Event) => void,
    onRelease?: () => void,
    sub?: string,
  ): void {
    const b = document.createElement('button');
    b.className = `touch-action ${className}`;
    if (sub) {
      const main = document.createElement('span');
      main.className = 'touch-action-label';
      main.textContent = label;
      const s = document.createElement('span');
      s.className = 'touch-action-sub';
      s.textContent = sub;
      b.append(main, s);
    } else {
      b.textContent = label;
    }
    const press = (e: Event): void => {
      e.preventDefault();
      e.stopPropagation();
      onPress(e);
    };
    b.addEventListener('touchstart', press, { passive: false });
    b.addEventListener('mousedown', press);
    if (onRelease) {
      const release = (e: TouchEvent): void => {
        if (e.targetTouches.length === 0) onRelease();
      };
      b.addEventListener('touchend', release);
      b.addEventListener('touchcancel', release);
    }
    this.target.appendChild(b);
  }

  releaseKeys(mouseToo = true): void {
    this.pressed.clear();
    if (mouseToo) {
      this.leftMouseDown = false;
      this.rightMouseDown = false;
    }
    this.kHeld = false;
    this.jHeld = false;
    this.meleeTouchHeld = false;
    this.applyKeys();
    // Restore the active drag if a key event had overwritten the shared axes.
    if (this.moveTouchAxes) {
      this.intent.moveX = this.moveTouchAxes.moveX;
      this.intent.moveY = this.moveTouchAxes.moveY;
    }
    this.updateRanged();
    this.updateMeleeHeld();
  }

  // --- Keyboard -------------------------------------------------------------
  private onKeyDown = (e: KeyboardEvent): void => {
    const k = keyName(e);
    this.pressed.add(k);
    this.applyKeys();
    if (e.repeat) return; // edge actions ignore OS key-repeat
    const dash = k === ' ' || k === 'spacebar';
    const melee = k === 'j';
    const ranged = k === 'k';
    if ((melee || ranged) && this.hasMouse && !this.leftMouseDown
      && Date.now() - this.lastMouseEventMs >= AIM.mouseRestMs) {
      this.hasMouse = false;
      this.intent.aimX = 0;
      this.intent.aimY = 0;
    }
    if (dash) this.intent.dash = true;
    if (melee) {
      this.intent.melee = true;
      this.jHeld = true;
      this.updateMeleeHeld();
    }
    if (ranged) {
      this.kHeld = true;
      this.updateRanged();
    }
    const walking = MOVEMENT_KEYS.has(k);
    const firstPlayKey = this.fingerHint && (dash || melee || ranged || walking);
    const afterMouseHint = walking && this.hintHasFaded && !this.hasPressedAttackKeyOrMouseButton
      && this.hint.textContent === KEYS_HINT;
    if (firstPlayKey || afterMouseHint) {
      this.fingerHint = false;
      this.hint.textContent = KEYS_ONLY_HINT;
      this.hint.classList.remove('is-touch', 'is-hidden');
      this.fadeHint();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    const k = keyName(e);
    if (k === 'meta') {
      // macOS can suppress other keyup events while Command is held.
      this.releaseKeys(false);
      return;
    }
    this.pressed.delete(k);
    this.applyKeys();
    if (k === 'k') {
      this.kHeld = false;
      this.updateRanged();
    }
    if (k === 'j') {
      this.jHeld = false;
      this.updateMeleeHeld();
    }
  };

  private applyKeys(): void {
    const a = keyAxes(this.pressed);
    this.intent.moveX = a.moveX;
    this.intent.moveY = a.moveY;
  }

  private updateMeleeHeld(): void {
    this.intent.meleeHeld = this.jHeld || this.rightMouseDown || this.meleeTouchHeld;
  }

  /** True while touch fire is on: the aim thumb is engaged, or we're still in the
   *  post-lift persistence window. Touch only — desktop never sets these. */
  private fireEngaged(): boolean {
    return this.aimTouchId !== null || this.firePersistTimer > 0;
  }

  private updateRanged(): void {
    // Desktop: held L-mouse or K (UNCHANGED — isTouch is false, so the touch term
    // drops and this is byte-for-byte the old behaviour). Touch (Phase 6.6):
    // auto-fire while AIM IS ENGAGED (thumb on the ring) or within the brief
    // persistence window after lift — NOT gated on the encounter phase, so the
    // player fires when they choose to aim and melee is the no-aim option.
    this.intent.ranged = this.leftMouseDown || this.kHeld || (this.isTouch && this.fireEngaged());
  }

  /** Reflect actual firing on the aim ring (blue "is-firing" pulse). Touch only. */
  private updateFireIndicator(): void {
    this.aimBase.classList.toggle('is-firing', this.isTouch && this.fireEngaged());
  }

  /**
   * Per-frame tick from the loop (main.ts passes the real frame dt, seconds).
   * Counts down the post-lift fire-persistence window and refreshes the ranged
   * intent + indicator so fire stops cleanly when the window expires. Desktop is
   * a no-op (its fire path is event-driven and untouched).
   */
  tickFire(dt: number): void {
    if (!this.isTouch) return;
    if (this.aimTouchId === null && this.firePersistTimer > 0) {
      this.firePersistTimer = Math.max(0, this.firePersistTimer - dt);
      // When the persist window EXPIRES, return aim to IDLE so the movement ->
      // facing fallback re-engages (aimDirection's else branch + Player.facing).
      // The aim is intentionally RETAINED while the thumb is down and through the
      // persist window (#25's flick-aim-then-tap-melee ergonomics) — we release
      // it only HERE, the moment the persisted burst ends. Without this, retained
      // aim was never cleared after #25 removed the per-fight cold-start, freezing
      // facing at the last aim (melee fired that direction regardless of
      // movement). Desktop is unaffected: main.ts recomputes aim from the cursor
      // every frame.
      if (this.firePersistTimer === 0) {
        this.intent.aimX = 0;
        this.intent.aimY = 0;
      }
    }
    this.updateRanged();
    this.updateFireIndicator();
  }

  // ?debug telemetry (read by the HUD readout). Cheap getters; no allocation.
  /** Whether the aim thumb is currently down on the ring. */
  get aimEngaged(): boolean {
    return this.aimTouchId !== null;
  }
  /** Milliseconds of fire left after the thumb lifted (0 when not persisting). */
  get firePersistRemainingMs(): number {
    return Math.round(this.firePersistTimer * 1000);
  }

  // --- Mouse ----------------------------------------------------------------
  private onMouseMove = (e: MouseEvent): void => {
    this.lastMouseEventMs = Date.now();
    if (e.clientX === this.mouseX && e.clientY === this.mouseY) return;
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;
    this.hasMouse = true;
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (e.button !== 0 && e.button !== 2) return;
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;
    this.hasMouse = true;
    if (e.button === 0) {
      this.leftMouseDown = true;
      this.updateRanged();
    } else {
      this.intent.melee = true;
      this.rightMouseDown = true;
      this.updateMeleeHeld();
      e.preventDefault();
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    this.lastMouseEventMs = Date.now();
    if (e.button === 0) {
      this.leftMouseDown = false;
      this.updateRanged();
    } else if (e.button === 2) {
      this.rightMouseDown = false;
      this.updateMeleeHeld();
    }
  };

  private onContextMenu = (e: Event): void => {
    e.preventDefault(); // right-click is melee, not a context menu
  };

  // --- Touch: move stick (left) + aim stick (right) -------------------------
  private onTouchStart = (e: TouchEvent): void => {
    if (Controls.onMenu(e.target)) {
      // Suppress compatibility mouse events that would switch aim to the cursor.
      e.preventDefault();
      return;
    }

    if (this.hasMouse) {
      this.hasMouse = false;
      this.intent.aimX = 0;
      this.intent.aimY = 0;
    }

    for (const t of e.changedTouches) {
      const leftHalf = t.clientX < window.innerWidth / 2;
      if (leftHalf && this.moveTouchId === null) {
        this.moveTouchId = t.identifier;
        this.moveOX = t.clientX;
        this.moveOY = t.clientY;
        Controls.showStick(this.moveBase, this.moveThumb, t.clientX, t.clientY);
        this.hint.classList.add('is-hidden');
        e.preventDefault();
      } else if (!leftHalf && this.aimTouchId === null) {
        this.aimTouchId = t.identifier;
        this.aimOX = t.clientX;
        this.aimOY = t.clientY;
        this.showAim(t.clientX, t.clientY);
        // Aim engaged -> fire starts now (toward retained aim / facing until a
        // deflect). Clear any leftover persistence; we're holding again.
        this.firePersistTimer = 0;
        this.updateRanged();
        this.updateFireIndicator();
        e.preventDefault();
      }
    }
  };

  private static onMenu(target: EventTarget | null): boolean {
    const element = target as Element | null;
    return typeof element?.closest === 'function' && element.closest('button, .hud-settings-panel') !== null;
  }

  private onTouchMove = (e: TouchEvent): void => {
    for (const t of e.changedTouches) {
      if (t.identifier === this.moveTouchId) {
        const o = trailOrigin(this.moveOX, this.moveOY, t.clientX, t.clientY, TOUCH.range);
        this.moveOX = o.x;
        this.moveOY = o.y;
        Controls.placeBase(this.moveBase, o.x, o.y);
        const a = dragAxes(t.clientX - o.x, t.clientY - o.y, TOUCH.range);
        this.moveTouchAxes = a;
        this.intent.moveX = a.moveX;
        this.intent.moveY = a.moveY;
        Controls.moveThumbTo(this.moveThumb, this.moveOX, this.moveOY, a.moveX, a.moveY);
        e.preventDefault();
      } else if (t.identifier === this.aimTouchId) {
        const o = trailOrigin(this.aimOX, this.aimOY, t.clientX, t.clientY, TOUCH.range);
        this.aimOX = o.x;
        this.aimOY = o.y;
        Controls.placeBase(this.aimBase, o.x, o.y);
        const a = dragAxes(t.clientX - o.x, t.clientY - o.y, TOUCH.range);
        // Only a DEFLECTED ring changes aim; resting at the origin keeps the last
        // direction. intent.aim is the RETAINED aim — it is not zeroed on release
        // (see onTouchEnd), so the thumb is free to tap MELEE/DASH without
        // stopping fire or losing the aimed direction.
        if (a.moveX !== 0 || a.moveY !== 0) {
          this.intent.aimX = a.moveX;
          this.intent.aimY = a.moveY;
        }
        Controls.moveThumbTo(this.aimThumb, this.aimOX, this.aimOY, a.moveX, a.moveY);
        e.preventDefault();
      }
    }
  };

  private onTouchEnd = (e: TouchEvent): void => {
    for (const t of e.changedTouches) {
      if (t.identifier === this.moveTouchId) {
        this.moveTouchId = null;
        this.moveTouchAxes = null;
        this.intent.moveX = 0;
        this.intent.moveY = 0;
        Controls.hideStick(this.moveBase, this.moveThumb);
      } else if (t.identifier === this.aimTouchId) {
        this.aimTouchId = null;
        // Phase 6.6: keep firing toward the retained aim for a brief window after
        // lift, so a flick-to-aim then lift-to-tap-melee/dash doesn't kill the
        // burst (the 6.5 thumb-overload fix). The aim direction itself is NOT
        // zeroed, so the persisted shots keep their heading.
        this.firePersistTimer = AIM.firePersistMs / 1000;
        this.restAim();
        this.updateRanged();
        this.updateFireIndicator();
      }
    }
  };

  // --- Aim stick: persistent "home" affordance + live drag ------------------
  /** Activate the aim stick at the touch point (floats from its resting home). */
  private showAim(x: number, y: number): void {
    this.aimBase.style.left = `${x}px`;
    this.aimBase.style.top = `${y}px`;
    this.aimBase.classList.remove('is-home');
    this.aimBase.classList.add('is-active');
    this.aimThumb.style.left = `${x}px`;
    this.aimThumb.style.top = `${y}px`;
    this.aimThumb.classList.add('is-active');
  }

  /** Release the aim stick and restore its home on touch-first devices. */
  private restAim(): void {
    Controls.hideStick(this.aimBase, this.aimThumb);
    if (this.byFinger) this.placeAimHome();
  }

  /** Park the aim base at the lower-right home position. */
  private placeAimHome(): void {
    this.aimBase.style.left = `${window.innerWidth - TOUCH.range - TOUCH.aimHomeMargin}px`;
    this.aimBase.style.top = `${aimHomeTop(window.innerHeight)}px`;
    this.aimBase.classList.add('is-home');
  }

  // --- Stick visuals --------------------------------------------------------
  private static showStick(base: HTMLDivElement, thumb: HTMLDivElement, x: number, y: number): void {
    base.style.left = `${x}px`;
    base.style.top = `${y}px`;
    base.classList.add('is-active');
    thumb.style.left = `${x}px`;
    thumb.style.top = `${y}px`;
    thumb.classList.add('is-active');
  }

  private static placeBase(base: HTMLDivElement, x: number, y: number): void {
    base.style.left = `${x}px`;
    base.style.top = `${y}px`;
  }

  private static moveThumbTo(
    thumb: HTMLDivElement,
    ox: number,
    oy: number,
    nx: number,
    ny: number,
  ): void {
    thumb.style.left = `${ox + nx * TOUCH.range}px`;
    thumb.style.top = `${oy + ny * TOUCH.range}px`;
  }

  private static hideStick(base: HTMLDivElement, thumb: HTMLDivElement): void {
    base.classList.remove('is-active');
    thumb.classList.remove('is-active');
  }
}
