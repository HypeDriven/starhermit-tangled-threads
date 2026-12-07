# Tangled Threads — specification

Tangled Threads is a single-player routing puzzle on a cozy fiber-art worktable. You route coloured strands across a grid without crossings, then reel each one into the spool of its colour. It is a StarHermit engine **script game**: one package (`starhermit.txt`: `engine.version=1.58.0`, `engine.minor=58`, entry `native/main.ts`). The StarHermit client plays it natively, and browsers play it through the engine's web runtime (the loader `index.html` that `npm run package` writes).

## Rules (src/rules.js — pure, deterministic)

- A board is `cols × rows` cells. Each strand has an **anchor** (where its path starts) and a **spool** cell. A strand's path starts as `[anchor]`.
- **Extend** moves a strand's tip into an edge-adjacent cell that no strand occupies. A spool cell belonging to another, unreeled strand is blocked (`wrong-spool`). Outside bridge cells, strands never share or cross a cell.
- **Bridge cells** (`level.bridges`) allow two perpendicular strands to cross (one horizontally over the arch, one vertically underneath). Leaving a bridge cell must continue straight along the same axis (`bridge-straight`), and a second strand cannot cross on the same axis (`cell-occupied`).
- **Warp pairs** (`level.warps`) link two portal cells as the same point on a path. Extending onto either portal places the strand on both cells in a single move and emerges at the partner portal; retracting from the exit pulls out of both portal cells together. Both portal cells must be free to enter.
- **Full Loom (cover)** boards (`level.cover`) require every cell on the grid to lie on some strand before any strand can be reeled (`board-not-covered`).
- **Retract** pulls the tip back one cell (or across a warp pair). **Reel** is allowed when the tip rests on the strand's own spool (and every cell is covered on Full Loom boards), and the strand is then done.
- The board is complete when every strand is reeled. A Challenge also ends at its move limit (`move-limit`), and a Time Trial board ends when its countdown clock reaches zero (`time-up`).
- Moves count extends and reels, but not retracts. Rejected actions count as invalid. Hints count as hints.
- **Score**, all integers:
  - completion = 1000 × reeled / strands;
  - efficiency = max(0, 500 − 25 × moves over par);
  - independence = max(0, 200 − 50 × hints);
  - discipline = max(0, 100 − 10 × invalid);
  - the total is their sum (at most 1800).
- Ties break on completion, then total, then fewer invalid actions, then elapsed time, then session id.
- Replays, state hashes, snapshots and validated commands live in src/session.js: undo by replay, a hint from the authored solution, and crash-recovery snapshots.

## Content (src/content.js)

Every level is generated deterministically from its id:

- `tutorial` (First Stitches, 3×3);
- `stage-1` to `stage-40` (Journey: size, strand count and path lengths grow by tier; every 8th stage is a mastery stage);
- `practice-easy|medium|hard`;
- `challenge-1` to `challenge-12` (move limit = par + 2);
- `cover-1` to `cover-8` (standalone Full Loom boards);
- `daily-YYYY-MM-DD`, `daily-YYYY-MM-DD-2` and `daily-YYYY-MM-DD-3` (Daily pack);
- `pack-<packId>-<n>` — 2,550 boards across 9 named packs (`kids` 250, `starter` 300, `regular` 300, `jumbo` 300, `extreme` 300, `cover` 300, `bridges` 300, `warps` 300, `timed` 200).

Classic levels grow each solution path by a random walk from its spool; Full Loom boards randomize a Hamiltonian path over all cells via seeded backbite moves; Bridge boards place 1–3 interior crossings with disjoint neighborhoods and route perpendicular strands straight across each; Warp boards place 1–2 non-adjacent portal pairs and route a strand through each pair; Time Trial boards pair classic routes with a par-calibrated countdown clock (`timeLimitMs`). The validator replays every solution through the real rules, and par is the solution's move count.

The generator uses named sort implementations to keep the same boards across native, browser and Node. It tries Chrome's binary-insertion sort (`v8Sort`), checked against traces in `tests/fixtures/chrome-sort.json`, then Node's `v8RunSort`. Daily boards that exhaust both use a deterministic set of disjoint routes. The first board of each pack preserves the original Daily ID and generation order for saved scores and replays.

There are five board themes (Walnut Worktable, Rosewood Studio, Sage Sunroom, Indigo Night, Birch Morning) and six strand colours, plus a colour-vision-safe palette (Okabe-Ito). The five lesson steps and five achievements are listed in content.js.

## Modes

- **Learn** — the First Stitches board with five lesson steps in the hint bar: select, extend, reach the spool, reel, then finish alone. Finishing it marks the tutorial done. Not ranked.
- **Journey** — 40 stages, picked from a list that shows each stage's best score. **Next** on the results starts the following stage. Ranked.
- **Packs** — 2,550 puzzles organized into nine independently playable packs: five difficulty bands from **Kids** (4×4) through **Starter**, **Regular**, **Jumbo**, and **Extreme** (7×7–8×8), plus four special packs (**Full Loom**, **Bridges**, **Warps**, and **Time Trial**). Any pack can be opened directly with paginated board browsing (25 boards per page) and a one-tap **Play #N** button for the next unsolved board. Ranked.
- **Daily** — three ranked boards per UTC day. Yesterday's pack stays playable. Each board tracks its own best score. The date comes from the platform clock (`serverNow`), or the device clock when offline. Undo is unavailable.
- **Practice** — easy, medium or hard. Undo is allowed. Not ranked.
- **Challenge** — 12 boards with tight move limits. Ranked.

## Screens and layout (native/screens.ts, starhermit:ui)

The board is always visible behind the UI. The HUD's window rectangles are passed to the renderer, which frames the board in the space left free with a view offset (render.js `applyPlayFrame`, unchanged).

- **Title** — over the live board: a demo board mid-solve under a darkened radial scrim, with a slow camera drift. It shows the title, the tagline, and the **Play**, **Help** and **Settings** buttons. Guests see **Sign in with StarHermit**; signed-in players see **Invite a friend** when there is a link. Below these come Journey progress (or the intro line) and, when signed in, the player's name with the cloud-sync state.
- **Choose a mode** — six mode cards in auto-fit columns (Learn, Journey, Packs, Daily, Practice, Challenge). Picking one scrolls its detail panel into view. Learn offers **Start**, Daily offers **Today** and **Yesterday** with three board choices, Packs lists all nine packs with completion counts and paginated 25-board views, and Journey, Practice and Challenge list their levels. Escape returns to the title.
- **Play**:
  - The HUD pills (level, Reeled n/N, Filled n/N on Full Loom boards, Moves n (par p) or Moves n/limit, elapsed timer or Time countdown on Time Trial boards) are centred at the top and wrap into rows.
  - The **board mirror** sits at the top left (top right when left-handed). Each cell is a button named as the old aria-labels named it, for example "Strand 1 tip, on its spool, row 3 column 1" or "Empty cell, row 2 column 3", plus bridge (`╬`), warp (`◎`), and uncovered Full Loom dot (`·`) markers, including the keyboard cursor's dashed ring.
  - The **action tray** holds Reel (R), Undo (U), Hint (H) and Pause (Esc), reversed when left-handed. It sits above the hint bar, or forms a column at the right on short landscape screens. On phones its buttons share the width and wrap their labels.
  - The **hint bar** shows lesson text, hints and rule explanations. It sits at the bottom, or at the top on short landscape screens.
- **Pause** (Escape, the tray, or a hidden window) — Resume, Restart, Leave round. It also holds the game's settings:
  - Colour-vision-safe palette, Left-handed controls, Tutorial (Replay tutorial);
  - a note that volumes, graphics, language, larger text, high contrast, reduced motion and vibration are in the StarHermit Options, with **Open Options** and **Key bindings** buttons.
  - Opened from the title as **Settings**, it has **Back** only.
- **Results** — Board complete!, Out of moves, or Time's up, then the summary line (level · moves (par) · hints · seconds), the score breakdown table, and the leaderboard line or "Offline — score kept locally" (ranked, signed out). Unlocked achievements follow, then **Next**, **Retry** and **Home**.
- **Help** — the six rule cards (including Special packs) and the keyboard card, built from the current bindings. **Close** returns.

Layouts follow the old media queries:

- phone: at most 480 px wide (26 px mirror cells, tighter tray);
- short landscape: wider than tall and at most 500 px tall (tray column, hint bar at the top);
- the HUD pill text scales between 13.6 and 16.8 px.

Toasts (sign-out, invite copied) show at the bottom, or at the top over a screen.

## Controls

| Action | Keys (default) | Gamepad | Pointer / touch |
|---|---|---|---|
| Cursor left/right/up/down | Arrows | D-pad, left stick | — |
| Select / extend at the cursor | Enter, Space | South | Tap or click a strand to select it. Tap a free neighbouring cell, or drag through cells, to extend. |
| Reel | R | East | Tap the strand's spool when the tip is on it |
| Undo | U | West | Undo (U) button |
| Hint | H | North | Hint (H) button |
| Pause / back | Escape | Start | Pause (Esc) button |
| Reset camera | C | Right stick press | — |

- Tapping the cell behind the tip pulls the strand back. Reaching for another strand switches the selection, and that is not a foul.
- With the mouse, hovering shows the ghost bead on the cell under the pointer: legal targets are opaque, others faint.
- Presses on UI widgets never reach the board (`ui.pointerCaptured()`).
- Players rebind keys and pads in the runtime's Options. Tab moves the UI focus, so the mirror cells and buttons are reachable by keyboard.
- Extending vibrates for 12 ms and reeling for 70 ms (`vibrate`, which the runtime's vibration setting governs).

## Look (native/render.ts, starhermit:scene) and sound (native/audio.ts)

The scene is the browser build's three.js r185 scene, ported almost line for line:

- the camera: 42°, pulled back 1.45× in portrait;
- the table, felt pad and checkered cells (bevelled when detailed);
- the spools: lathe-turned bobbins with wound thread and a label disc when detailed, cylinders when plain;
- each strand: an anchor bead, a yarn tube (Catmull-Rom tube with a stretched twist texture, arching over horizontal bridge crossings and splitting cleanly across warp portals) and an emissive tip bead, lifted when selected, with the breathing selection ring;
- special board markers: miniature wooden loom bridge arches on bridge cells, paired glowing metallic embroidery eyelets on warp pairs, and brass pin-dots on uncovered cells of Full Loom boards;
- the props: needle cushion; pins, brass thimble, yarn ball and the running stitch when detailed;
- dust motes, reel sparks (over-bright, so they bloom), the event shake and the title drift.

At minor 23 the engine follows three r185:

- light intensities are the old page's (key 2.4, rim 0.45, hemisphere 0.85 / 0.5 and ambient 0.25 / 0.08 without / with reflections, no ÷π);
- the key light's shadow uses the old shadow camera (fitShadow: a square box half the board plus 2.2, near 4, far 26), bias −0.0004, normal bias 0.02, radius 3 and PCF, plus engine 1.58.0's contact-hardening PCSS `shadow.penumbra` on High and Ultra tiers;
- reflections are the old page's PMREM RoomEnvironment (sigma 0.04) as `scene.environment` at `environmentIntensity` 0.42. r185's `RoomEnvironment()` is the 900-candela room lowered 3.5, so the port passes the renderer and sets `position.y = -3.5`.

ACES tone mapping runs at exposure 1.05. The procedural textures are baked from render.js's own noise into assets/tex (`npm run textures`) at each texture budget.

Quality follows the runtime's level: shadows, AO, bloom, grade and anti-aliasing are `levelSettings()`'s; the art columns follow the tier (`frame().quality`, native/quality.ts). At the tiers' anchor levels:

| Tier | Shadows | AO | Bloom | Grade | Antialiasing | Reflections | Detail | Particles | Shading |
|---|---|---|---|---|---|---|---|---|---|
| Low | none | off | off | off | off | off | plain | low | Lambert |
| Balanced | 1024 | off | on | on | FXAA | on | detailed | low | Standard |
| High | 2048 | on | on | on | SMAA | on | detailed | high | Physical |
| Ultra | 4096 | high | on | on | MSAA | on | detailed | high | Physical |

- Bloom is 0.5 / 0.45 / threshold 0.88.
- GTAO uses radius 0.5 and 8/16 samples.
- The grade is the old display-space S-curve and tints with a vignette.
- Sparks and motes scale within a tier by `levelIndex` (at most 2×).
- Ambient motion (lamp shimmer, ring breathing, spool pulse, motes, the title drift) runs from Balanced up, unless reduced motion is on.
- The runtime owns render scale, adaptive resolution, the frame-rate limit and its readout.

Sound:

- The authored one-shots in sfx/ map to events per sfx/manifest.json (select, deselect, extend, retract, invalid, reel, complete, fail, uiClick), and each event picks a clip with the old seeded stream.
- The ambience (82 + 123.5 Hz sines with a slow sway) is rendered into a seamless 14-second loop on the music bus at the old ambience-to-music ratio.
- The music stem (pentatonic plucks) runs on the old timer and gets denser as strands are reeled.
- The runtime owns the volumes and the mute.

## Platform (native/platform.ts)

- **Save**: the engine save (schema 1, on the device and in the cloud slot) is `{ v, progress, tutorialDone }` (src/save.js).
  - Two devices' saves merge as the browser build merged them: best score per board, union of days played, earliest unlock per achievement.
  - The browser build's cloud slot (game:<slug>, `{ v, data: { settings, progress }, check }`, djb2 checksum) shows as a foreign save. It is merged in once and replaced, and its palette and handedness options are adopted.
  - The old settings KV keys (volumes, graphics, reduced motion, high contrast, colour-vision palette, larger text, left-handed, haptics, tutorialDone) are read once and then removed: the palette, handedness and tutorial flag carry over, and the rest are runtime Options now.
- **Interrupted round**: a snapshot of the round in progress is kept in device storage (`tt-session-v1`, as before). Starting the game restores it straight into play with "Round restored".
- **Options**: the colour-vision-safe palette and the left-handed tray are engine settings, synced with the account.
- **Scores**: a finished ranked round (Journey, Daily, Challenge) posts its total to the `high-score` board through score-script.js when signed in. The client opens a practice session and sends `{ type: 'result', scores }`; the script range-checks the score (0–1800) and posts it. The results then show the rank. Solo scores are client totals range-checked by the script, as before (user decision). Achievements and progress are local and cloud-saved, as before.
- **Other**: sign-in request, invite link (copied to the clipboard) and the sign-out toast.

## Checks

- `npm run test:unit` — node:test:
  - the rules, content and session tests (tests/rules.test.js);
  - the save model, the foreign slot and the generator's sort against Chrome's traces, with every level id and ten years of Dailies generating and validating (tests/save.test.mjs);
  - every client string in all nine locales with matching placeholders (tests/i18n.test.mjs);
  - the dev server (tests/server.test.mjs).
- `npm run test:native` (tests/native.mjs):
  - the web index is up to date, tsc passes, and `starhermit check .` has zero warnings;
  - the play scripts from `npm run plays` (tools/gen-plays.mjs): Journey 1–2 by keyboard, Learn by finger on a DPR-3 phone, a Challenge lost at its limit, Practice sideways with undo, hint and the pause panel, the menus (help, settings, Daily), and Packs mechanics (Full Loom, Bridges, Warps, Time Trial);
  - hand-measured board scripts: stage 1 by mouse drags and by finger swipes on the 3D board.
- `npm run test:browser` (tools/browser-play.mjs) plays the packaged loader in GPU Chrome:
  - desktop: stage 1 by mouse on the board, pause, stage 2 on the mirror;
  - phone at DPR 3: Learn on the mirror, then stage 1 by swipes;
  - landscape at DPR 3: Practice on the mirror.
- `npm run package` rewrites index.html and starhermit-files.json after every change.

## Known limitations

- The engine does not draw MeshPhysicalMaterial's sheen, so the yarn, felt and thread lose their grazing-angle fibre sheen on High/Ultra.
- The browser build's own Graphics tab (per-effect overrides, render scale, FPS meter) and its sound sliders are replaced by the runtime's Options.
- The haptics toggle is replaced by the runtime's vibration setting.
- Old browser-local (guest) progress in localStorage cannot migrate. Cloud saves do.
- Kept from the browser build:
  - undo replays the command log, so hints and invalid presses before an undo are forgotten (and score as unused);
  - the Daily's ranking is local only for guests.
- Chrome itself does not always run the old shuffle the same way in a long session (about 16% of boards in a loop of 4,000 generations came out differently from a fresh page), so a browser player may have seen a different board for a few Dailies. The port fixes the fresh-page boards for every engine.
- server.cjs is the old development server (static files and replay-validating /api routes). The client never calls it, and it is not in the package.

<!-- regional-localization:start -->

### Regional interface languages

The string tables include complete regional variants for `fr-BE`, `de-BE`, `en-SG`, `en-HK`, `en-BQ`, `es-CO`, `de-IT`, `fr-IT`, `es-CL`, `es-AR`, `es-EC`, `de-BR`. These reuse the corresponding existing translations in their language family. The runtime can resolve the exact regional tag. Language selection is available from the game’s Options panel or F2 and is saved per player in `ui.language`. Changes apply during play. Additional national, regional and indigenous language packs are only shipped once every English message has a translation with intact placeholders and markup. Complete additional language tables: `ja-JP`, `nl-BE`, `zh-SG`, `ms-SG`, `ta-SG`, `zh-HK`, `yue-HK`, `nl-NL`, `fi-FI`, `sv-FI`, `et-EE`, `id-ID`, `vi-VN`, `sl-IT`, `da-DE`, `ru-FI`, `ru-EE`, `lb-BE`, `co-FR`, `eu-FR`, `ca-FR`, `oc-FR`, `fur-IT`, `ca-IT`, `oc-IT`, `ca-ES`, `eu-ES`, `gl-ES`, `su-ID`, `bew-ID`, `km-VN`.

<!-- regional-localization:end -->

Cosmetic particle emitters use native GPU particles with automatic CPU fallback on devices or graphics tiers without GPU particle support.

## Engine 1.58.0

The host provides Auto and Custom graphics in Options. Auto can use a platform recommendation and WebGPU frame timings. Custom can lower the effects requested by the game. Options › Online › Share performance data controls the engine's recommendation and reporting requests. Automatic ray-traced shadows are enabled on supported Vulkan devices, with mapped-shadow fallbacks elsewhere. Packaging creates block-compressed runtime textures and compressed glTF copies, retaining original image fallbacks.

The help screen replays through retained native UI while its contents, options, layout and key bindings are unchanged.

Toasts use native engine stacking, styling, accessibility and lifetime management.

Browser rendering uses the engine's asynchronous pipeline creation so newly encountered materials do not stall the page. Native play retains the engine's synchronous pipeline behavior.

Higher graphics tiers use native per-object motion blur for moving pieces and effects. Camera motion stays sharp, lower tiers omit the effect, and the runtime's Motion blur and Reduce motion preferences remain authoritative.

On engine 1.53.0 and later, browser play through WebGL 2 compiles a frame's shader programs together and holds that frame until they are linked, blends skinned meshes in one pass, reuses the window pass's depth, and uses a hardware WebGL 2 context when WebGPU's adapter is software.

On engine 1.55.0 (host API minor 55), slow devices get the engine's resolution and quality budget at the lowest graphics levels.
