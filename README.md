# Ski games

Small browser games and tools for teaching skiing, published with GitHub Pages.

| Game | What it teaches |
| --- | --- |
| [Edging](edge-rate/) | Edge control, and the rate of edging: tip and flatten the skis progressively, not abruptly. |
| [Rotary](rotary/) | Turn shape and speed: skis toward the fall line speed up, across it slow down. Hold a steady speed as the pitch changes. Dashed tracks ahead show round turns that would hold the target speed from where you are, and the skier's legs turn the skis while the torso turns less, toward the apex of the next turn on them (the torso follows a fixed rule; you steer only the skis). |
| [Fore/Aft Pressure](fore-aft/) | Fore/aft pressure: keep the center of mass over the feet. Move forward as the slope drops away over a crest, let the feet come forward into a dip, and be centered at takeoff, because in the air you can barely move. |
| [Ski-to-Ski Pressure](ski-to-ski/) | Pressure from ski to ski: more weight on the outside ski the harder the turn. The game's own timing target is an early move onto the new outside ski at each transition. The rear view shows the long outside leg and short inside leg. |
| [Magnitude of Pressure](pressure/) | A sandbox with no score: edging and rotation, alone and combined, and the pressure they build against the snow. Carve, skid, pivot slip and edge set, with the skis bending and leaving tracks in a 3D view. |

## Pausing to study a moment

Pause any game (Esc, P or the pause button) and the picture freezes with
nothing covering it. A panel then steps back and forth through the last
5 seconds (◀ ▶ or the arrow keys, Shift for 10 frames), with labels for
what the skis are doing and the body movement causing it. After a fall,
*Look at the fall* on the Fell card opens the same view on the moment the
fall was judged, to step back through what led to it.

## Layout

Each game is a folder with its own `index.html`, so its link is
`https://<user>.github.io/Ski-games/<folder>/`. The home page (`index.html`)
lists them all.

To add a game: create a folder, put the game in it as `index.html`, and add a
card for it to `index.html` and a row to the table above.

To check every game in a browser (desktop, dark phone with touch, storage
blocked), run `node tools/smoke-test.js`; `node tools/study-check.js` checks
the pause's frame stepping, labels and *Look at the fall*. It needs Playwright's Chromium:
`npm install --no-save playwright && npx playwright install chromium`.

Game text follows the PSIA-AASI language and rules in `claude-context/`
(loaded through `CLAUDE.md`). Those files are copies; changes go to the
originals, not here.
