# Rogue Descent

Real-time twin-stick isometric roguelike dungeon crawler. Permadeath, with
**lateral** meta-progression (new options and playstyles between runs — NOT flat
power growth). TypeScript + Three.js + Vite. Deployed to Vercel as a static
site. Part of OleyArcade.

## Architecture
- src/game/ — pure TypeScript, ZERO three.js imports, Node-testable
- src/rendering/ — three.js layer, reads game state, never mutates it
- src/input/ — DOM keyboard/touch adapters that emit a pure InputIntent
- src/audio/ — Web Audio API, synthesized only, no audio files
- src/state/ — persistence (localStorage), Safari-Private-safe
- src/utils/ — constants (all tuning) + pure helpers
Loop: gather input -> game.update(dt) -> render -> repeat (fixed timestep).

## Hard rules
- NEVER import 'three' (or touch the DOM) anywhere under src/game/
- The player and every entity move via game STATE, never via input wired
  directly into the rAF loop in main.ts
- ALL tuning constants in utils/constants.ts — no magic numbers
- No external art assets — geometry is procedural (rooms, props, entities)
- No external audio files — sound is synthesized (Web Audio)
- Bounded object pools; no per-frame allocation in the game loop
- Mobile required: touch controls at parity with keyboard
- `?debug=1` is the funnel/telemetry surface — instrument through it
- Palette lives in constants.ts (PALETTE as 0xRRGGBB, CSS_PALETTE as hex)
- `npm run build` must pass before any PR
- Node pinned to 24.x (engines + .nvmrc)

## Working method
- Diagnose before patching: find the root cause, don't paper over symptoms
- Tests pin BEHAVIOR (expected values), not "it ran"
- Touch + keyboard parity is part of "done", not a follow-up

## Testing
Vitest runs `src/**/*.test.ts`. A new test goes in an existing `__tests__` folder under src/audio,
src/game, src/input, src/rendering, src/state or src/utils.
No WebGL tests needed — game logic is pure and deterministic.

## Playing the game
`npm run play` plays the built game in a real browser, by touch and by mouse and keyboard, and
writes what it saw to `play-report/`: `report.json` and pictures. Each player clears rooms, opens
chests, beats the boss of each floor, plays until the run ends and starts the next one. It takes
about five minutes. Run it when a change touches how the game looks or plays, and look at the
pictures. `play.yml` runs the same on GitHub for every change to the game, and the fleet can start
it there at any time. It is not a required check, but
a Dependabot update waits for it. The scene is drawn in software there, so its
frame times say nothing about how smooth the game is.

`e2e/play/player.ts` decides what the player does, from what `window.__validation()` shows under
`?debug=1`. A change to that function, to the names of the screens it opens (`.run-summary`,
`.hud-settings-*`, `.unlocks-*`, `.run-start-*`) or to the rules of a fight changes the player too.

## Deployment
Vercel auto-deploys on merge to main. Framework preset: Vite.
No server routes, no API endpoints — this is a static client app.

## PR workflow
Branch from latest main, PR, never commit to main directly. The **Remudero fleet**
builds the tasks in `plan/tasks.d/`, reviews every pull request and merges it when
the required checks pass: `Lint`, `Test`, `Build`, `E2E smoke` and
`remudero-review`. A pull request needs an `Acceptance:` block (claim and proof)
and a `Remudero-Task:` line, or that review cannot pass.

The Claude review only comments. The fleet cannot push `.github/workflows/` files,
so a person or a session opens those PRs. Dependabot's minor and patch updates
merge themselves once every check passes. The fleet decides on a major one and on any
update of a package that ships in the game (`three`).

A change to how the game looks or feels merges like any other, and gets tuned
afterwards against the live site. Look at the pictures of `npm run play` before you
open its PR. They can't show how smooth the game is or how the sticks feel, so say
in the PR when it was not tried on a phone.
