# Rogue Descent roadmap

A goal under **Decided** comes from a ruling or from this repository's own documents. Goals are in order. A goal added
later under **Proposed** comes after them, and the owner may strike it. Check what is already live before you plan, because
this page says where the product is going and not what is built. Each task should change something a player can see, do or
rely on.

**How far to go:** on 2026-12-30 the owner asked for this game to get the same full treatment as the other games. A
better-looking or more enjoyable run is reason enough for a task. Judge from the run as a player sees it: is it clear what to
do, does it look good, is it fun, where would I stop? A play report has pictures of it. Plan one or two tasks at a time, the
ones a player gains most from, and leave a goal alone once it is reached. If every goal here is reached, plan nothing.

**Who it is for:** someone with a phone or a keyboard and five minutes, who likes a fight that is hard and fair, and who
wants the next run to go differently.

## Decided

1. **It always opens and always says what is wrong.** A device that cannot draw the game gets a plain sentence.
2. **It plays on a phone as well as with a mouse and keys.** Every control works by touch and by key, every hint names the
   control that the player really has, and nothing keeps moving or firing after the player lets go.
3. **Death is permanent, and it is fair.** A player who dies can say what killed them. Every attack that hurts shows itself
   first, and the dash is a way out of each one.
4. **Every run takes another shape.** Progress between runs opens new choices and ways to play. It never makes the player
   stronger, and nothing rewards grinding.
5. **What was earned is never lost.** Unlocks, the deepest floor and the settings stay on the device through every update,
   and through storage that is full, blocked or damaged.
6. **It feels good to hit and to dodge.** Each action has its own sound, sight and moment, and less motion means less of it.

Always: `src/game/` never imports three or touches the page, tuning values live in `src/utils/constants.ts`, shapes and
sounds are made in code, and a run stays the same for the same seed.

## Proposed

7. **A player can stop for a moment.** There is no pause today: the settings open while the enemies go on fighting.
8. **The sound comes back.** After a call, a locked screen or another app, the next tap brings it back.

## Not now

- Accounts, a server, network calls, ads or purchases. The game keeps player data on the device.
- Power that grows from run to run.
- On 2026-12-30 a person's session began to rework how the game looks and plays (`src/rendering/`, `src/style.css`,
  `index.html`, and rooms, enemies and fights in `src/game/`). Until this line is gone, plan nothing in those files.

## For whoever builds a task

- Put each new test in one of the existing test folders: `src/audio/__tests__/`, `src/game/__tests__/`,
  `src/input/__tests__/`, `src/rendering/__tests__/`, `src/state/__tests__/` or `src/utils/__tests__/`. The fleet's review
  looks for tests only there. They run in Node without a page: there is no jsdom, so give the code a stand-in.
- Unit tests cannot see the canvas. Put the rule in a pure function and test that. `npm run play` takes pictures of a run.
- The fleet cannot push `.github/workflows/` files. A person or a Claude Code session opens those pull requests.
