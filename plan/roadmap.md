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

The fight stands still while a menu is open and while the player is away, and the sound comes back after another app. Both were
goals 7 and 8, reached on 2026-12-31. The look, the rooms, the bosses and the music were redone on 2026-12-30: build on them, and
do not redo them.

## Proposed

Goals 9 to 14 come from the pictures of a whole run on 2026-12-31 and from reading the code. Take them in this order.

9. **The end says what happened.** The end screen shows only floors, kills and time. It should name the enemy or the attack that
   ended the run, and show the powers the player held, so that the next try starts with an idea (goal 3).
10. **An upright phone shows the fight.** The hero stands near the right edge and enemies fight half outside the picture or under the
    aim ring, while the upper half of the screen is empty. What can hurt the player should be in view and clear of the thumbs.
    T19 moved the ring. What is left is the camera: where it puts the hero on an upright screen. Changing that is in scope.
11. **No message lies over another.** On a phone, the line about a new power is drawn across the name and the bar of the boss.
12. **There is more to discover than one run gives.** The first long run opens two of the three unlocks, and one of those is an enemy.
    Later runs need new ways to play, such as a power that changes how one moves or fights, or a room with a choice in it. Each opens
    by doing something once, never by adding up, and none makes the player stronger.
13. **A harder run plays differently.** All four Heat options only raise a number: damage, speed, health or how many. At least two
    should ask for another way to fight, such as enemies that do something new when they are nearly dead. Heat off stays as it is.
14. **A dungeon of the day.** One seed a day, made from the date and the same for everyone, with the best result of that day kept on
    the device. It needs no server. The normal run stays the first thing a player gets.

## Not now

- Accounts, a server, network calls, ads or purchases. The game keeps player data on the device.
- Power that grows from run to run.

## For whoever builds a task

- Put each new test in one of the existing test folders: `src/audio/__tests__/`, `src/game/__tests__/`,
  `src/input/__tests__/`, `src/rendering/__tests__/`, `src/state/__tests__/` or `src/utils/__tests__/`. The fleet's review
  looks for tests only there. They run in Node without a page: there is no jsdom, so give the code a stand-in.
- Unit tests cannot see the canvas. Put the rule in a pure function and test that. `npm run play` takes pictures of a run.
- The browser test compares the opening screen and the settings panel with six stored pictures
  (`tests/e2e/hud-baselines.spec.ts`). A task that changes either one must bring new pictures, made on Linux with
  `npx playwright test hud-baselines --update-snapshots=all`. Without `=all` a small change keeps the old picture and says
  nothing. Prefer a change that shows only later in a run.
- A change to a fight must keep a run winnable. Say in the task how that was checked, for example with a simulated run in a test.
- The fleet cannot push `.github/workflows/` files. A person or a Claude Code session opens those pull requests.
