# WEB APOCALYPSE — Smart Bricks

> **BREAK THE CODE. DESTROY THE VIRUS.**

A cyberpunk brick breaker for the Capgemini **“Casse-site”** challenge of the **Nuit de l’Info 2026**, built only with HTML5, CSS3, vanilla JavaScript (ES modules), the Canvas API and native browser APIs.

**Nothing to install.** No framework, library, game engine, build step, npm package, backend, remote font or image. Artwork is drawn with Canvas, CSS and inline SVG; every sound is synthesised with the Web Audio API.

## Run it

| Platform | How to start |
|---|---|
| **macOS** | Double-click `start.command` |
| **Windows** | Double-click `start.bat` |
| **Android, iOS** | Open the game’s HTTPS address, then add it to the home screen |

### macOS

`start.command` serves the folder to this computer only and opens your browser. **The server stops by itself about 6–10 seconds after you close the game** (tab, window or browser); closing the Terminal window or pressing `Ctrl+C` also stops it. It uses Python 3 if installed, otherwise the Ruby included with macOS.

- First launch of a downloaded copy: if macOS blocks it, open **System Settings → Privacy & Security** and choose **Open Anyway**.
- If it opens as a text file or says it lacks permission, run `chmod +x start.command` once.

### Windows

`start.bat` runs `tools\serve.ps1` with the PowerShell included in Windows; nothing needs installing. Keep its window open while playing: the server stops and the window closes by itself a few seconds after you close the game.

- If SmartScreen appears for a downloaded copy, choose **More info → Run anyway**.

### Android and iOS (installable app, works offline)

Phones only allow installing and offline play from a **secure (HTTPS) address**. Upload the whole folder to any static HTTPS host (GitHub Pages, Netlify, Cloudflare Pages…), then:

- **Android (Chrome):** open the address → menu **⋮** → **Add to Home screen** → **Install**.
- **iPhone and iPad (Safari):** open the address → **Share** (on iOS 26 it is behind **⋯**) → **Add to Home Screen** → keep **Open as Web App** on → **Add**.

Then **open the installed app once while online**. After that it starts and plays without a connection, and picks up new versions the next time it is online.

> Opening your computer’s network address (`http://192.168.x.x:8000`) from a phone lets you play, but cannot install or work offline because it is not HTTPS. The launchers deliberately accept connections from the computer only.

For development, an Android phone connected by USB can use the local server as a secure address: `adb reverse tcp:8000 tcp:8000`, then open `http://localhost:8000`.

### How the automatic stop works

The window opened by a launcher has `?launcher` in its address and keeps one request open to the local server. The browser drops it when the game is closed. Reloading, pausing, extra game windows and background tabs keep it open (tested in Chrome with a frozen tab). If a browser discards a sleeping tab to save memory, the server stops too; reopening the game then loads the saved offline copy. If no window ever connects, the server stops after 90 seconds.

### Any other system

Browsers do not load ES modules from `file://`, so use any static web server, for example `python3 -m http.server 8000`, then open <http://localhost:8000>.

## The idea

A hostile virus has taken over the web. As the **Cyber Defender** you smash the infected components with an energy ball. The twist on the classic brick breaker: **every brick is a piece of the digital world and behaves like it.** Scripts move, firewalls shield themselves, viruses spread, repair processes heal, explosions and electricity chain.

## Technologies

| Technology | Used for |
|---|---|
| HTML5 | Semantic structure, native `<dialog>` windows, inline SVG icons and logo |
| CSS3 | Themes through custom properties, Grid and Flexbox layouts, transitions and keyframes |
| JavaScript ES2022 modules | All game logic and interface, without transpiling |
| Canvas 2D | Playfield, bricks, particles and menu background |
| Browser APIs | `requestAnimationFrame`, Pointer Events, Web Audio, `localStorage`, `matchMedia`, `ResizeObserver`, `Intl`, Page Visibility |
| Web app manifest and service worker | Home-screen install and offline play |

## Features

- 10 smart brick types, each with its own look, durability and behaviour
- 6 levels with progressive mechanics: HTML Structure, CSS Dimension, JavaScript Chaos, Database Core, Security Breach, System Collapse
- 6 power-ups plus one hazard dropped by viruses
- Combos, score multipliers, chain bonuses, perfect-level bonus, saved best score
- **System Purge**: destroying bricks charges an energy bar that can be spent to damage the whole board
- Arabic (full right-to-left), French and English, switchable at any time
- Dark and light themes, following the device until you choose
- Mouse, keyboard and touch controls; layouts for phones, tablets and large screens
- Particles, shockwaves, lightning, beams, screen shake and transitions, all optional
- Synthesised sound effects and background music
- Three difficulty levels, ball speed and paddle sensitivity settings

## Controls

| Action | Computer | Phone / tablet |
|---|---|---|
| Move the paddle | Mouse, `←` `→`, `A` `D` | Slide a finger anywhere on the game screen |
| Launch the ball | Click the playfield or `Space` | Tap |
| System Purge (full energy bar) | `E` or the Purge button | Purge button |
| Pause / resume | `Escape` or `P` | Pause button |
| Menus | `Tab`, `Enter`, arrow keys | Tap |

Restarting a level and leaving a run always ask for confirmation. The game pauses by itself when the tab is hidden or a phone is rotated.

## Smart Bricks

| Brick | Hits | Points | Behaviour |
|---|---|---|---|
| **HTML** | 1 | 100 | The basic structure. |
| **CSS** | 2 | 200 | Its styling visibly breaks when damaged; health pips. |
| **JavaScript** | 2 | 300 | Blinks a warning arrow, then glides 1–2 cells sideways into free space. Never jumps onto a ball or into another brick. |
| **Database** | 4 | 500 | Segmented data bar; bursts into binary digits. |
| **Firewall** | shield ×2 + 1 | 400 | The shield blocks all damage. If left alone after losing it, restores it once (10 s). |
| **Virus** | 2 | 350 | Infects a nearby HTML, CSS or JS brick (+1 durability). An ignored infection (10 s) becomes a new virus. Drops malware that shrinks the paddle. |
| **Explosive** | 1 | 250 | Deals 2 damage to all adjacent bricks; chains. |
| **Electric** | 2 | 300 | A hit shocks 2 connected bricks, destruction shocks 4. |
| **Invisible** | 1 | 350 | Visible 3.8 s, hidden 2.2 s, with fades. Intangible while hidden; waits for the ball to leave before reappearing. |
| **Regeneration** | 2 | 400 | Every 6 s repairs 1 health on a neighbour. |

**Fairness limits** (all tested): at most 6 viruses and infected bricks at once, at most 4 new viruses per level and 2 generations; 3 repair charges per healer and 2 repairs received per brick, never on healers; chain reactions run through a delayed queue and a destroyed brick can never be hit again; electricity cannot re-trigger itself.

## Power-ups

Special bricks can drop capsules (with bad-luck protection). Some marked bricks always carry one. Catch them with the paddle.

| Power-up | Duration | Effect |
|---|---|---|
| Multi-Ball | instant | Each ball splits into three (8 balls maximum). A life is lost only when the last ball falls. |
| Mega Ball | 8 s | Ploughs through bricks; breaks a shield in one touch. |
| Wide Paddle | 12 s | Paddle ×1.5. Cancels malware. |
| Laser | 9 s | The paddle fires twin beams automatically. |
| Slow Motion | 8 s | Ball speed ×0.65. |
| Shield | 20 s | A floor barrier saves one ball. |
| Malware (hazard) | 6 s | Paddle ×0.65. Cancels Wide Paddle. Dodge it. |

Catching an active power-up restarts its timer; effects never stack. All effects freeze during pause and are cleared by a lost life, a restart or the end of a level.

## Scoring

- Non-lethal hit: 20. Destroyed brick: its points × combo multiplier.
- Combo: each destruction within 3.5 s of the previous one. +0.5 multiplier every 5, up to ×4.
- Chain reactions: +50 × chain depth.
- Level clear: 1000 × level number; 500 per remaining life; **Perfect** (no life lost) 2500.
- Difficulty multiplies points: Easy ×0.8, Normal ×1, Hard ×1.25.

All numbers live in [`js/core/game-config.js`](js/core/game-config.js) and [`js/bricks/brick-types.js`](js/bricks/brick-types.js).

## Difficulty

| | Ball speed | Lives | Paddle | Power-up drops | Threat pace |
|---|---|---|---|---|---|
| Easy | ×0.85 | 5 | ×1.16 | ×1.35 | ×0.75 |
| Normal | ×1 | 3 | ×1 | ×1 | ×1 |
| Hard | ×1.14 | 3 | ×0.88 | ×0.85 | ×1.25 |

Changes apply immediately during a game, except starting lives, which apply from the next new game.

## Languages and themes

- **First visit:** Arabic or French if that is the browser's primary language (`navigator.languages`), otherwise English. Theme from `prefers-color-scheme`.
- **Manual choice:** saved in `localStorage` and preferred from then on. Untouched preferences keep following the device, including live system theme changes. *Settings → Use device language and theme* forgets the choices.
- **Right-to-left:** `lang` and `dir` are set on the document and layouts use logical CSS properties. The canvas, physics and arrow keys are never mirrored.
- **Translations:** one file per language in `js/localization/`; a test keeps their keys and placeholders identical.
- If storage is blocked, the game works normally and keeps settings until the page is closed.

## Accessibility

Semantic HTML, labelled controls, visible keyboard focus, native `<dialog>` focus trapping, touch targets of about 44 px, WCAG AA text contrast in both themes (tested), symbols and patterns in addition to colour on bricks and capsules. With `prefers-reduced-motion`, interface animation is removed and screen shake and heavy effects start switched off.

## Architecture

```
input ─► GameController ─► GameEngine ──events──► Effects · Audio · Notifications
                 │              │
                 │              ├─ physics ─ collision
                 │              ├─ DamageSystem ─ brick abilities
                 │              ├─ PowerUpSystem
                 │              └─ ScoringSystem
                 └─► GameRenderer (canvas) · GameHud (DOM)
```

- **Simulation has no DOM.** `GameEngine` and the systems run headless in Node, which is how most tests work.
- **One state machine** (`MENU, SETTINGS, HOW_TO_PLAY, ABOUT, READY, PLAYING, PAUSED, LEVEL_COMPLETED, GAME_OVER`) rejects invalid transitions. Time advances only in `READY` and `PLAYING`, so pause freezes everything.
- **One `requestAnimationFrame` loop**, delta time capped at 50 ms; the ball moves in sub-steps no longer than half its radius, so it cannot tunnel.
- **Logical world of 720×960 units**, independent of screen size and pixel density.
- **Composition for bricks.** A type is data plus a list of abilities (`create / update / filterDamage / onHit / onDestroyed`).
- **Bounded resources:** pooled particles (360), capped effect lists, balls, shots and queued damage.

### Adding a brick type

1. Add an entry to `js/bricks/brick-types.js` (code, health, points, colour, abilities).
2. If it needs new behaviour, add an ability to `js/bricks/brick-behaviors.js`.
3. Add its look to `js/rendering/brick-painters.js`.
4. Add `bricks.<type>.name` and `.description` to the three language files.
5. Use its code in `js/levels/level-data.js`.

The engine does not change, and the in-game guide picks up the new type automatically.

## Project structure

```
index.html              markup for screens and dialogs
start.command           macOS launcher
start.bat               Windows launcher
tools/                  local servers: serve.py and serve.rb (macOS), serve.ps1 (Windows)
manifest.json           installable app description
sw.js                   offline play (service worker)
assets/icons/           favicon (SVG) and app icons (PNG)
css/                    themes, main, layout, components, game, animations, responsive
js/
  main.js               composition root
  core/                 engine, state machine, loop, events, configuration, app controller
  entities/             ball, paddle, brick, laser shot and capsule
  bricks/               types, factory, board, abilities
  systems/              physics, collision, damage, scoring, levels, power-ups,
                        particles, effects, audio, sound recipes
  rendering/            game, brick, painter, effect and icon renderers, menu background
  ui/                   screens, menu, settings, HUD, dialogs, notifications, guide, logo
  input/                keyboard, mouse, touch
  settings/             device detection, preferences, theme
  localization/         i18n service, ar, fr, en
  levels/               level layouts
  utils/                math, canvas, safe storage
tests/
  unit/                 headless tests (Node)
  browser/              tests driving a real Chrome
```

## Tests

The tests use only Node’s built-in runner (**Node 22 or newer**) and a small DevTools Protocol client included in the repository. They are not needed to play.

```bash
# Logic, physics, bricks, power-ups, levels, translations, contrast, project rules
node --test 'tests/unit/*.test.mjs'

# Real browser (needs Google Chrome; set CHROME_PATH if it is elsewhere)
node --test --test-concurrency=1 'tests/browser/*.test.mjs'
```

Screenshots go to `tests/.shots/`, or to the folder in `SHOT_DIR`. The `start.command` tests run on macOS only; set `PWSH_PATH` to a PowerShell executable to test `tools/serve.ps1`.

When you add, rename or remove a game file, update the `FILES` list in `sw.js`; a unit test reports any difference.

| Area | What is verified |
|---|---|
| Physics | Contacts on every side and corner, paddle aiming, walls, no tunnelling, similar paths at 30 and 144 fps, exact pause and resume |
| Bricks | Durability and behaviour of all 10 types, chain termination, virus and repair limits |
| Power-ups and score | Pickup, expiry, interaction, multi-ball lives, combo, bonuses, randomised stress runs |
| Levels | An automated player with unlimited lives completes all 6 levels on every difficulty |
| Browser | Menus, mouse, keyboard, touch, confirmations, restarts, game over, full campaign, storage blocked |
| Languages and themes | Detection, saved choices, RTL, live changes during a game |
| Responsive | Every screen and dialog in three languages at 11 sizes from 320×568 to 2560×1440 |
| Performance | Frame pacing during chain reactions (desktop, and emulated phone with 4× CPU slowdown), single loop, no listener growth |
| Audio | Nothing before a user gesture; every sound renders to audible, unclipped samples |
| Launchers | `start.command` run for real (Python and Ruby, busy port, folder with spaces and Arabic letters); `serve.ps1` on PowerShell 7. For all three servers: stop after closing the tab, quitting or crashing the browser; no stop on reload, frozen tab, second window or second launch; no process left behind |
| Installable app | Chrome installability checks, every file saved, update when online, full offline play |

Adding `?debug` to the URL exposes the live objects as `window.__apocalypse` for testing and balancing.

## Known limits

- Automated browser testing was done in **headless Chrome on macOS**; rotation and CPU slowdown were emulated.
- Installing, standalone launch and offline play were checked by hand-driven automation on an **iOS 26.4 Simulator** and an **Android 16 emulator** (Chrome 134), served from `localhost`. **Physical phones, a real HTTPS host and Firefox have not been tested.**
- `start.bat` has **not been run on Windows**. `serve.ps1` was tested with PowerShell 7 on macOS and passed a static compatibility check for Windows PowerShell 5.1.
- Frame-rate figures come from that emulation and do not replace measurements on low-end hardware.
- Levels are proven winnable by a bot; the human difficulty curve has not been play-tested with players.
- The best score is local to the browser.
- A local web server is required because of ES modules.

## Future ideas

Boss level (the core virus), a level editor, gamepad support, daily seeded challenge, shareable score card.
