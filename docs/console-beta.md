# The pack and the beta bar

The aim: previous-generation console quality, fit to put in a beta, ready to port forward. The schedule and
ship gate are in `beta-plan.md`; this is only where the fx pack stands against them.

**Status, 2026-12-25: not beta-ready, but it runs.** On one PC (RTX 2080 SUPER, Godot 4.7.2):

- All 67 scripts load, all 66 shaders compile, and `--smoke-test --fx` passes headless.
- Free skate, a showcase and the opening of a pairs event ran with no module dropped (`problems=[]`).
- The black ice at 1920x1080: 8.8 ms of GPU time a frame at the median, 9.9 ms at the 95th percentile. Only this
  venue was measured over a whole programme.
- Named test files pass: 7 in Ice Lab, 24 in the Godot bridge with Godot itself left out (10 of their tests need
  Godot and were skipped). The full suites have not been run on this work.

## Written

- Render tiers from handheld to next generation, with a hand on render scale (`fx/quality.gd`).
- Pad settings (dead zones, response curve, trigger dead zone, rumble) and a controller workshop.
- The breath meter reads by length, shape and word, not colour alone.
- Flashing effects follow the arena's flash policy.
- Pairs pauses when a player's controller goes missing.
- Every module loads guarded, so a broken one costs that effect and not the game.
- Saves are written to a temporary file and renamed into place.

## Not done

- **Not played.** Everything so far was driven by scripts and the computer's skater. Nobody has held a pad.
- **Frame time is known for one venue on one PC.** The other budgets and tiers are targets.
- **Pairs seen only at "Offer hands together".** Hand-holding, lifts, throws and the tether have not been.
- **No new sound.** The pack's effects are silent; the venues only have reverb settings.
- **English only**, strings in the scripts.
- **No art pass.** The national venues are generated geometry and shaders.
- **Few poses have been seen.** Ten were checked on the trick book's drawn figure. On the skater herself, most
  lines, jump shapes and character gestures are still authored blind.
- **The computer's spin lasts 0.28 s** in a showcase, too short to read as one. That is the pilot or the
  simulation, not the effects.
- **Two controllers, not three.** Connected on 2026-12-25: Xbox Elite Series 2 (`045e:0b00`, four separate
  paddles) and PowerA FUSION Pro 4 (`20d6:400b`, paddles that copy other buttons). No third one appeared.
- **Tests cover the rules, not the picture.** Boost, breath, trick book, route, pack, contact and venues have
  them. The effects are checked by eye.
- **Godot only.** The browser and Unreal clients do not draw the pack.
- **History lines and base values are unverified.**

## First session with it, in order

1. `node games/ice-run-godot/tools/prepare.mjs`, then open the project once so Godot imports.
2. Run the suites and compare with the baseline taken before this work: Ice Lab exit 0; Godot bridge 179
   tests, 158 pass, 21 skipped; Unreal 50 tests, 47 pass, 3 skipped.
3. Open and close each new menu with a pad alone.
4. One free skate in each of the nine national venues, watching frame time.
5. A pairs programme with two pads, pulling one mid-element.
6. Then the playtest waves in `beta-plan.md` §5.

## Before a port

`next-gen-port.md`. The rule that matters: nothing about skating moves into the client.
