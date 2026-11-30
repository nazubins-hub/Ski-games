# Ski Fundamentals Learning Games — Plan
_Last audited: 2026-11-30 by weekly-project-audit_

## Snapshot
Five small browser games, one per PSIA Alpine fundamental, each a single `index.html`, published with GitHub Pages from this public repo. All five load and play without errors; the last week polished the Edging and Magnitude of Pressure views. A browser smoke test (`tools/smoke-test.js`) checks every game in one command, and Rotary now shows its fundamental on the skier itself (the legs turn the skis under a torso that keeps facing down the hill) plus a dashed ideal line ahead. Every game now has the house-style pause. What matters most now: Nicholas picks the next teaching gap (Open decision 1).

## How to run
- No install, no build, no dependencies. From the repo root: `python3 -m http.server 8000`, then open http://localhost:8000/ (opening the `.html` files directly also works).
- Test: `node tools/smoke-test.js` (about 20 s; exit 0 pass, 1 a check failed, 2 couldn't run). It serves the repo, opens the home page and every game in three setups (desktop; 360×740 dark phone with touch; `localStorage` throwing) and checks: no script or console errors, no outside requests but Google Fonts, no sideways scroll, the right theme, Enter starts a run, Esc pauses and resumes, the arrows and a mouse or touch drag move the control, the canvas isn't blank, and every game folder has a home card and a README row. `--only <folder>` runs one game; `--shots DIR` saves screenshots. Needs Playwright's Chromium (preinstalled in cloud sessions; locally `npm install --no-save playwright && npx playwright install chromium`). Passing on 2026-11-30 ✅.
- Rotary's ideal line: `node tools/rotary-ideal-check.js` (instant, no browser; exit 0 pass, 1 fail). Run it after touching Rotary's physics, trails or `IDEAL_*` settings. Passing on 2026-11-30 ✅.
- Deploy: push to `main`; GitHub Pages serves the repo root as-is (`.nojekyll`). The Pages source branch couldn't be checked from the cloud session; assumed `main`.

## Next up (max 5, in order)
1. **Smoke test: check auto-pause on a hidden tab.** Why: every game pauses on `visibilitychange`, but only a one-off check (2026-11-30) has tested it. | Files: `tools/smoke-test.js` (`checkGame`). | Done when: after the Esc checks, the test makes `document.hidden` true, fires `visibilitychange`, expects `#overlay` shown, then Esc resumes; it passes on all five games and fails on a copy with the listener removed.
2. **Then the next game, once Nicholas answers Open decision 1.** Write its plan here first (folder, fundamental, mechanic, Done when).

## Open decisions
1. **Which teaching gap next** (context §4: turn phases, integration, movement analysis). Options: *Phase call* (tap when each phase starts on a replay; small, and it builds the one shared phase function that `psia-core.md` §6 requires) · *MA eye* (build a movement-analysis statement from cards; largest, needs replays and the phase function) · *Integration checks* in Magnitude of Pressure (needs a legs-and-torso body the sandbox doesn't have). **Recommend Phase call**, reusing Edging's turn data, because the other two depend on what it builds.
2. **Level 1 phase wording conflict** (`psia-core.md` §4.2): "within all phases of the turn" (CS, PG) vs "in a specific phase of the turn" (NAG, L1 form). Only matters once a game names phases. **Recommend** deciding before Phase call copy is written; until then no copy says what Level 1 requires.
3. **Ski-to-Ski early transfer target.** The early timing comes from the retired RM IDP. The game now presents it as its own target (menu: "In this game, aim to…"; README). Options: keep as labelled, or grade only on time vs late. **Recommend keep as labelled.**
4. **Corrections for the originals of `claude-context/web-learning-games.md`** (can't be edited here; Nicholas edits and re-syncs). **Recommend applying all:**
   - §2 Spelling: player copy is now American (*center*, *centered*); British survives only in code names (`centred` is also a saved-score field).
   - §2 Storage: keys use camelCase ids (`edgeRate`, `foreAft`, `skiToSki`, `rotary`), not folder names; Magnitude of Pressure stores `pressure.speed`.
   - §2 Controls: Magnitude of Pressure uses A/D (Edge) and arrows (Rotate), Slow/Medium/Fast chips instead of trails, and a `?` help card. Since 2026-11-30 it pauses like the others (Esc or P, a pause button, auto-pause on a hidden tab) and its skis hold still under any card. On phones its top-bar link shows just ←.
   - §3 Rotary: the review's opportunity is done: the slope skier is drawn 3.4× life size with legs, pelvis and shoulders, and the legs turn the skis under a torso that keeps facing down the hill (the game's rule, `stepBody`: follows 15% of the skis' turn, at most 55° apart; Nicholas confirmed these numbers 2026-11-30). The menu says the wheel turns the legs. Dashed "ideal" tracks ahead show round turns that hold the target speed. The torso isn't player-controlled.
   - §3 Fore/Aft: the stance label is now *lower leg ∥ spine*, not *shin ∥ trunk*.
   - §3 Ski-to-Ski: the early-timing review item is resolved (labelled as the game's target).
   - §3 Edging: re-read 2026-11-30; a Balance panel shows both skis from behind, tipped to the edge angle.
   - §7: `scripts/sync-context.sh` isn't in this repo. If it also writes `CLAUDE.md`, add this audit's top line ("Start every session by reading PLAN.md…") to the original, or the next sync drops it.

## Known issues
- `tools/smoke-test.js` doesn't cover: auto-pause on a hidden tab, reaching the Fell and Run complete cards, saving a best score, or how anything looks (use `--shots` and look).
- `rotary/index.html`: the torso follows a fixed rule, not the player, and nothing scores it. The ideal line can ask for up to about 120°/s of turning on Blue and Black, faster than the arrow keys alone (90°/s; Shift gives 240°/s); the touch wheel has no limit. It is re-simulated every frame (about 1 ms).
- `fore-aft/index.html`: the control is labelled hips, but the fundamental is about the Center of Mass over the base of support; keep feedback about the CM. *Nose press* / *Tail press* are freestyle game terms, never present them as PSIA.
- `edge-rate/index.html`: the Balance panel sits over the top right of the course; on Blue and Black, right-hand gates pass under its see-through background (intended, commit ef3ecb7). Worth a look on small phones.
- Cloud sessions can't reach Nicholas's source library (`~/Documents/Ski-Instruction/`): any PSIA wording beyond `psia-core.md` must be flagged for him, not shipped.

## Architecture & conventions
- `index.html`: home page, one card per game (colour stripe, fundamental tag, plain description, the fundamental quoted). `README.md`: one table row per game. Adding a game = new folder + `index.html` + home card + README row.
- `<game>/index.html`: the whole game in one file: CSS custom properties (light default, dark via `prefers-color-scheme` and `[data-theme]`), markup, one IIFE. No libraries, no build; Google Fonts is the only external resource.
- Folders: `edge-rate/` Edging · `rotary/` Rotary · `fore-aft/` Fore/Aft Pressure · `ski-to-ski/` Ski-to-Ski Pressure · `pressure/` Magnitude of Pressure (3D sandbox, no score).
- `claude-context/`: read-only copies of Nicholas's originals, loaded through `CLAUDE.md`. Never edit them; propose changes (Open decision 4).
- Magnitude of Pressure (`pressure/`) keeps `mode` ('intro', 'run', 'paused', 'help'); `step()` runs only in 'run', so every card freezes the skis. `releaseInput()` drops held keys, pad fingers and view drags whenever a card comes up.
- `tools/`: developer scripts, not games (no `index.html`). The smoke test finds games as top-level folders with an `index.html`, and relies on each game having `#overlay` (hidden while running), at least one `role="slider"` control with a live `aria-valuenow`, Enter to start, Esc to pause, and arrow keys. Keep those in new games. Run it before every commit.
- `localStorage`: `<id>.trail` and `<id>.best.<trail>` with ids `edgeRate`, `rotary`, `foreAft`, `skiToSki`; plus `pressure.speed`. Every access in try/catch. Don't rename keys or the stored fields (e.g. Fore/Aft's `{centred}`): saved bests would be lost.
- Player copy: American spelling; PSIA quotes verbatim in double quotes; each menu quotes its fundamental on a line labelled "PSIA-AASI Alpine fundamental". Feedback: body movement as cause, ski action as effect, a DIRT word, no grades in words (`psia-core.md` §4.3, §9).
- Visuals are drawn from the same state the physics uses (e.g. Edging's Balance panel draws `s.edge` and `s.bal`); the UI never just asserts an effect. Rotary's `s.torso` (`stepBody`) and `s.ideal` / `s.idealSide` (`stepIdeal`) are the exceptions: drawing-only state the speed physics never reads; `s.h` stays the one ski direction. `idealStep` copies `step()`'s speed physics so the ideal line obeys the same rules: change both together, then run `node tools/rotary-ideal-check.js` (a skier steering exactly along the line must stay in the speed band at least 95% of each trail; now 98–100%).
- No game names turn phases yet. The first that does puts the phase convention in one function (`psia-core.md` §6).
- Commits: `<Game>: <plain sentence of what changed>`, with a body saying why; one game per commit where possible.

## Recent changes (last 4 weeks)
- 2026-11-30: Magnitude of Pressure pauses like the other games: Esc or P, a pause button in the top bar, auto-pause on a hidden tab; a Paused card (*In a carve at 34 km/h.*, Resume, How it works); Esc closes How it works; the skis hold still under every card (they used to glide on behind the intro). Pausing lets go of held keys, so a key whose release is lost can't leave the skis tipping. On phones the top-bar link shows just ← so the title fits at 320–414 px (it was cut off at 320 and 390 before). The smoke test's pause check now covers all five games (`NO_PAUSE` is empty). (Was Next up 1.)
- 2026-11-30: Rotary: separation drawn on the skier (3.4× life size: legs, pelvis, shoulders), replacing the short-lived "From above" corner panel; the menu says the wheel turns the legs; tracks spaced to match the drawn skis. Torso rule unchanged (15% follow, 55° max), confirmed by Nicholas.
- 2026-11-30: Rotary: dashed "ideal" tracks ahead of the skier, re-skied every frame from the skier's position, speed and ski direction with the game's own physics: round linked turns 9 m wide whose sweep is calibrated per pitch to hold the target speed. A skier steering exactly along it stays in the band 98–100% (Green 100, Blue 98, Black 100). Speed physics (`accel`, `step`, `stepFall`, trail settings) unchanged.
- 2026-11-30: Added `tools/smoke-test.js` (was Next up 1). Checked against 13 deliberate faults (script error, unguarded storage, no dark theme, sideways scroll, outside script, Enter, Esc, arrows, mouse and touch drags, a missing README row): each caught, only in the setups it affects. Three clean runs in a row pass.
- 2026-11-30: Edging: a Balance panel of both skis seen from behind, tipped to the edge angle, replaces the balance bar (ef3ecb7).
- 2026-11-30: Magnitude of Pressure: the view starts from behind the skis, tighter camera follow, horizon in the start view (66ea6c7, 6601801).
- 2026-11-30: Home page cards tagged with their fundamental (0f31906).
- 2026-11-04: Shared PSIA context added (`claude-context/`, `CLAUDE.md`); PSIA-AASI language in every game, each menu quotes its fundamental; review fixes to Ski-to-Ski's fall cause and Fore/Aft's press and advice; Edging, Rotary and Fore/Aft made a little more forgiving.
- 2026-11-03: Simpler controls in Edging, Rotary, Fore/Aft and Ski-to-Ski.
- 2026-11-02: Added Ski-to-Ski Pressure and Magnitude of Pressure; Fore/Aft got a jointed skier, Stance panel, takeoffs and presses; games renamed Edging, Rotary, Fore/Aft Pressure; Rotary can turn a full circle.
- 2026-10-30 to 11-01 (collapsed): home page, Edge rate and Rotary games, All games link, pause button, bug-fix pass.

## Parked
- Pass-the-phone two-player mode for MA eye: waits on MA eye itself (Open decision 1).

## Audit log
- 2026-11-30: first audit, no previous PLAN.md (looked back 14 days: 4 commits). 2 context review items found resolved (Ski-to-Ski early timing labelled, copy spelling unified), 0 moved, 0 archived; added `.gitignore` and the CLAUDE.md top line; smoke checks ✅
