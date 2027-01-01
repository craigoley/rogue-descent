/**
 * Owns the three.js scene, the OrthographicCamera, and the WebGL renderer. The
 * camera views its focus from a classic ISOMETRIC offset (equal offsetX/offsetZ
 * for a 45° yaw, +offsetY for the downward pitch) — so it looks down the body
 * diagonal: the floor renders as a 45° DIAMOND and cubes show three faces (top +
 * two sides, a hexagonal silhouette), i.e. true 3D height, not flat top-down.
 *
 * The focus smoothly FOLLOWS the player: each frame it eases toward the
 * player's interpolated position at TUNING.camLerp (a subtle follow — not
 * locked rigid, not floaty). This layer only READS game state; world
 * coordinates map to three.js as (game x -> three x, game y -> three z).
 */

import {
  AmbientLight,
  Color,
  DirectionalLight,
  LinearToneMapping,
  OrthographicCamera,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { GameState } from '../game/GameState';
import {
  BLOOM,
  CAMERA,
  KEY_LIGHT_POS,
  LIGHTING,
  PALETTE,
  RIM_LIGHT_POS,
  TUNING,
  type FloorTheme,
} from '../utils/constants';
import { deadZoneFollow, lerp, type Vec2 } from '../utils/math';
import { fightLean, followDeadZone, viewBox } from './viewFrame';
import { watchSize } from './watchSize';

/** Bloom quality / auto-downgrade tier. 'off' bypasses the composer (the exact
 *  PR-A/B direct-render path — zero bloom cost). */
export type BloomQuality = 'full' | 'half' | 'off';

export class SceneManager {
  readonly scene = new Scene();
  readonly camera: OrthographicCamera;
  private readonly renderer: WebGLRenderer;
  private readonly container: HTMLElement;
  private readonly target = new Vector3(0, 0, 0);
  /** Camera focus point on the floor plane (game x, game y). */
  private focusX = 0;
  private focusY = 0;
  private lean = 0;
  private viewWidth = 0;
  private viewHeight = 0;
  /** Reused scratch for the dead-zone follow result (no per-frame allocation). */
  private readonly _focusOut: Vec2 = { x: 0, y: 0 };

  /** Bloom (PR-C): post chain + current quality tier. `bloomQuality` is PUBLIC so
   *  the ?debug HUD can show the live tier (incl. an auto-downgrade). */
  private composer!: EffectComposer;
  private bloomPass!: UnrealBloomPass;
  bloomQuality: BloomQuality = BLOOM.defaultQuality as BloomQuality;
  /** Seconds the smoothed FPS has sustained below the downgrade trigger (anti-flap). */
  private bloomBelowSec = 0;

  constructor(container: HTMLElement) {
    this.container = container;
    this.scene.background = new Color(PALETTE.background);

    const { offsetX, offsetY, offsetZ, near, far } = CAMERA;
    this.camera = new OrthographicCamera(-1, 1, 1, -1, near, far);
    this.camera.position.set(offsetX, offsetY, offsetZ);

    this.renderer = new WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    // Exposure via LinearToneMapping (a flat ×exposure, NOT ACES — ACES would
    // desaturate the neon palette). At exposure 1.0 this matches no tone mapping;
    // LIGHTING.exposure gives a gentle phone-tunable lift. Curves wait for bloom.
    this.renderer.toneMapping = LinearToneMapping;
    this.renderer.toneMappingExposure = LIGHTING.exposure;
    container.appendChild(this.renderer.domElement);

    // Three-light rig (all static — no animation, so no reduce-motion gating):
    //  - low AMBIENT fill so the key actually shapes the iso cubes (lit vs
    //    shadowed face = form), not a flat wash;
    //  - a warm KEY from above-and-to-one-side (wall tops + the lit cube face);
    //  - a low cool RIM from the far side for separation + depth.
    // Entities self-glow via emissive (light-independent), so the lower ambient
    // deepens floor shadow WITHOUT crushing enemies — it sharpens enemy↔floor
    // contrast rather than hiding the dark-side faces.
    this.scene.add(new AmbientLight(0xffffff, LIGHTING.ambient));
    const key = new DirectionalLight(LIGHTING.keyColor, LIGHTING.keyIntensity);
    key.position.set(KEY_LIGHT_POS.x, KEY_LIGHT_POS.y, KEY_LIGHT_POS.z);
    this.scene.add(key);
    const rim = new DirectionalLight(LIGHTING.rimColor, LIGHTING.rimIntensity);
    rim.position.set(RIM_LIGHT_POS.x, RIM_LIGHT_POS.y, RIM_LIGHT_POS.z);
    this.scene.add(rim);

    this.initBloom();
    this.resize();
    window.addEventListener('resize', this.resize);
    // A phone browser can settle the page's size without a window resize event, or
    // send the event before the page has its new size. So watch the page itself too.
    watchSize(container, () => {
      if (this.containerWidth() === this.viewWidth && this.containerHeight() === this.viewHeight) return;
      this.resize();
      this.render(); // a new size clears the canvas after this frame was drawn
    });
  }

  /** Take over the void colour of the floor that was just built. */
  setTheme(theme: FloorTheme): void {
    (this.scene.background as Color).setHex(theme.background);
  }

  /** Build the post chain: RenderPass (scene → linear RT) → UnrealBloom (threshold
   *  + blur) → OutputPass (tone map + sRGB). The composer is sized in resize().
   *  Bloom only runs when quality !== 'off' (see render). */
  private initBloom(): void {
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // resolution is set properly in resize(); a placeholder here.
    this.bloomPass = new UnrealBloomPass(
      new Vector2(1, 1),
      BLOOM.strength,
      BLOOM.radius,
      BLOOM.threshold,
    );
    this.composer.addPass(this.bloomPass);
    // OutputPass applies renderer.toneMapping (LinearToneMapping + exposure) and
    // the sRGB encode at the end of the chain — so the scene RT stays linear for
    // a correct bloom, and the composite is tone-mapped exactly like direct render.
    this.composer.addPass(new OutputPass());
  }

  /** Jump the focus to a world position with no easing (use at init so the
   *  first frame isn't a slide-in from the origin). */
  snapFocus(worldX: number, worldY: number): void {
    this.focusX = worldX;
    this.focusY = worldY;
    this.lean = 0;
    this.place();
  }

  /** Ease the focus toward the player's interpolated position, but only once the
   *  player leaves the dead-zone — within it the focus holds still so the cube
   *  drifts on screen. `dt` is the real frame delta (camera smoothing is a
   *  render-side effect, not a sim step). */
  updateFollow(state: GameState, alpha: number, dt: number): void {
    const p = state.player;
    const px = lerp(p.prevX, p.x, alpha);
    const py = lerp(p.prevY, p.y, alpha);
    const k = 1 - Math.exp(-TUNING.camLerp * dt);
    const deadZone = followDeadZone(this.viewWidth, this.viewHeight);
    const f = deadZoneFollow(this.focusX, this.focusY, px, py, deadZone, k, this._focusOut);
    this.focusX = f.x;
    this.focusY = f.y;

    const targetLean = this.viewHeight > this.viewWidth ? fightLean(px, py, state.enemies) : 0;
    this.lean = lerp(this.lean, targetLean, 1 - Math.exp(-CAMERA.fightLeanRate * dt));
    this.place();
  }

  /** Screen-shake magnitude (world units) for THIS frame; set by the loop from
   *  the game's shake timer. Applied as a transient camera jitter in place(). */
  private shakeMag = 0;
  setShake(mag: number): void {
    this.shakeMag = mag;
  }

  /** Project a floor world position to SCREEN pixels (for mouse-aim). Reused
   *  scratch — read immediately. */
  private readonly _projP = new Vector3();
  private readonly _screenPx = { x: 0, y: 0 };
  worldToScreenPx(worldX: number, worldY: number): { x: number; y: number } {
    this._projP.set(worldX, 0, worldY).project(this.camera);
    const w = this.containerWidth();
    const h = this.containerHeight();
    this._screenPx.x = (this._projP.x * 0.5 + 0.5) * w;
    this._screenPx.y = (-this._projP.y * 0.5 + 0.5) * h;
    return this._screenPx;
  }

  render(): void {
    // 'off' bypasses the composer entirely → the exact PR-A/B direct-render path
    // (zero bloom cost). Otherwise the post chain composites the glow.
    if (this.bloomQuality === 'off') {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.render();
    }
  }

  /**
   * Auto-downgrade watchdog (the perf safety net). Keys off the ALWAYS-ON smoothed
   * FPS EMA (not the debug-only 1%-low): if it sustains below BLOOM.downgradeFps
   * for BLOOM.downgradeSustainSec, step quality full → half → off so a weak device
   * degrades gracefully instead of stuttering. Downgrade-only (sticky) within a
   * session — anti-flap. Called once per frame from the loop with the real dt.
   */
  tickBloom(fps: number, dtSec: number): void {
    if (this.bloomQuality === 'off') return; // nothing lower to drop to
    if (fps > 0 && fps < BLOOM.downgradeFps) {
      this.bloomBelowSec += dtSec;
      if (this.bloomBelowSec >= BLOOM.downgradeSustainSec) {
        this.setBloomQuality(this.bloomQuality === 'full' ? 'half' : 'off');
        this.bloomBelowSec = 0;
        console.info(`[bloom] auto-downgraded → ${this.bloomQuality} (fps ${fps.toFixed(0)})`);
      }
    } else {
      // Recover the budget slowly so a single dip doesn't trip the step.
      this.bloomBelowSec = Math.max(0, this.bloomBelowSec - dtSec);
    }
  }

  /** Set the bloom tier and re-apply the matching composite pixel-ratio cap (the
   *  resolution control). 'off' needs no composer sizing. */
  setBloomQuality(q: BloomQuality): void {
    this.bloomQuality = q;
    if (q !== 'off') this.sizeComposer();
  }

  /** Size the composer + bloom pass to the viewport at the current tier's capped
   *  pixel ratio (below the renderer's DPR-2 — the #1 mobile cost control). */
  private sizeComposer(): void {
    const w = this.containerWidth();
    const h = this.containerHeight();
    const cap = this.bloomQuality === 'half' ? BLOOM.halfPixelRatio : BLOOM.fullPixelRatio;
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, cap));
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  // --- Diagnostics ----------------------------------------------------------
  // Project through the REAL camera (no re-derived basis). Reused scratch so the
  // hot loop allocates nothing; the returned object is overwritten each call, so
  // read it immediately. Returns the NDC screen delta of a world vector
  // (ax, ay, az) based at world (ox, oy, oz): x = screen-right, y = screen-UP
  // (NDC y is up-positive). DIAGNOSTIC ONLY — nothing in the sim reads this.
  private readonly _projA = new Vector3();
  private readonly _projB = new Vector3();
  private readonly _screenDelta = { x: 0, y: 0 };
  screenDelta(
    ox: number,
    oy: number,
    oz: number,
    ax: number,
    ay: number,
    az: number,
  ): { x: number; y: number } {
    this._projA.set(ox, oy, oz).project(this.camera);
    this._projB.set(ox + ax, oy + ay, oz + az).project(this.camera);
    this._screenDelta.x = this._projB.x - this._projA.x;
    this._screenDelta.y = this._projB.y - this._projA.y;
    return this._screenDelta;
  }

  /** Reposition the camera so it views the current focus from the iso offset
   *  (equal x/z for the 45° yaw, +y above for the downward pitch), plus a
   *  transient shake jitter (render-only random). */
  private place(): void {
    const { offsetX, offsetY, offsetZ } = CAMERA;
    const sideways = this.lean * Math.SQRT1_2;
    this.target.set(this.focusX + sideways, 0, this.focusY - sideways);
    let jx = 0;
    let jz = 0;
    if (this.shakeMag > 0) {
      jx = (Math.random() * 2 - 1) * this.shakeMag;
      jz = (Math.random() * 2 - 1) * this.shakeMag;
    }
    this.camera.position.set(this.target.x + offsetX + jx, offsetY, this.target.z + offsetZ + jz);
    this.camera.lookAt(this.target);
  }

  private containerWidth(): number {
    return this.container.clientWidth || window.innerWidth;
  }

  private containerHeight(): number {
    return this.container.clientHeight || window.innerHeight;
  }

  private resize = (): void => {
    const w = this.containerWidth();
    const h = this.containerHeight();
    this.viewWidth = w;
    this.viewHeight = h;
    const { left, right, top, bottom } = viewBox(w, h);
    this.camera.left = left;
    this.camera.right = right;
    this.camera.top = top;
    this.camera.bottom = bottom;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    // Keep the post chain in sync (no-op cost when bloom is 'off' — it just resizes
    // the RTs; they aren't rendered until quality leaves 'off').
    this.sizeComposer();
  };
}
