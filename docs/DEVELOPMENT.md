# Polygon Siege · Player and developer guide

[Play the published build](https://jokerfin286.github.io/Polygon-Siege/) · [Главная · RU](../README.md) · [Патчноут v2.0 · RU](../CHANGELOG.md)

**Polygon Siege** is a single-player survival game for the browser. You start as a Circle that throws spinning discs. Weapons fire automatically. Steer through gaps in enemy waves, collect experience shards and choose upgrades to change your build.

## Playing v2.0

- Pick a core to change your shape and primary weapon. **Diamond** fires a piercing beam, **Star** launches pairs of homing missiles and **Cross** combines a wide shockwave with two orbit guards. These cores can appear on the first level-up.
- Every fifth level offers at least one eligible core while any remain. Rerolling preserves the guarantee. Each of the ten shapes has two masteries that work only while that shape is active.
- The first boss arrives at **2:30**. Encounters are scheduled 90 seconds apart and never overlap. At half health each boss changes its attack pattern. Open the **Field Guide** from the menu or pause screen for counters.
- Defeat all eight bosses to earn a one-time bonus of **5,000 points and 100 coins**. Collect your rewards or take your current build into **Endless mode**. Waves get denser and stronger bosses return at 60-second intervals.
- In Endless mode, choose **Save rewards and return to menu** from pause or the upgrade screen to finish the run. Death also settles the full run. Closing the tab loses the active run.

| Action | Keyboard | Pointer or touch |
| --- | --- | --- |
| Move | WASD or arrows | Drag on the arena |
| Dash after unlocking Dash Drive | Space or Shift | Dash button |
| Choose an upgrade | 1, 2, 3 | Select a card |
| Spend a reroll token | R | Reroll button |
| Pause or resume | Esc or P | Pause or resume button |
| Toggle sound | M | Speaker icon |

**Settings** is available from the main menu and pause screen. Screen shake starts enabled. Changes to shake, sound and language apply immediately and persist in the browser. Escape closes the dialog.

## Local development

Use Node.js matching Vite's engine range `^20.19.0 || >=22.12.0` and npm. From the project root, install the locked dependencies and start the dev server.

```bash
npm ci
npm run dev
```

Open the local URL Vite prints. The single-file plugin uses a relative base, so the local server serves the game at `/`. Use the following commands to build and serve the production version.

```bash
npm run build
npm run preview
```

Vite bundles the app into `dist/index.html`. You can also open the file directly. Fonts fall back to local system fonts when Google Fonts is unavailable. The dev server, preview server, hosted game and local file can each have separate browser storage. If progress seems missing, reopen the original address in the same browser profile.

## Project map

The game uses React, TypeScript, Vite, Tailwind CSS, Canvas 2D and the Web Audio API.

| Source | Responsibility |
| --- | --- |
| [main.tsx](../src/main.tsx), [App.tsx](../src/App.tsx), [index.css](../src/index.css) | Mount React, route input, drive the animation loop and coordinate menus and rewards. |
| [defs.ts](../src/game/defs.ts), [i18n.ts](../src/i18n.ts) | Define shapes, enemies, weapons, upgrade ranks, bilingual labels and tactics. |
| [engine.ts](../src/game/engine.ts), [aim.ts](../src/game/aim.ts), [bossPatterns.ts](../src/game/bossPatterns.ts) | Update combat, progression, targeting, collision geometry and run state. |
| [render.ts](../src/game/render.ts), [fx.ts](../src/game/fx.ts), [sfx.ts](../src/game/sfx.ts) | Draw the arena and HUD, pool effects and synthesize audio. |
| [meta.ts](../src/game/meta.ts), [storage.ts](../src/game/storage.ts) | Save coins, armory purchases, unlocks, scores and preferences in local storage. |
| [Screens](../src/ui/Screens.tsx), [Shop](../src/ui/Shop.tsx), [Field Guide](../src/ui/FieldGuide.tsx), [Settings](../src/ui/Settings.tsx) | Render the run screens and dialogs. Send actions back through callbacks. |

## Adding content

- **Shape** — declare it in `SHAPES`. The menu follows declaration order. Supply a normalized `outline` for irregular shapes to share the silhouette across the arena, cards and field guide. Add a core card, two masteries and their translations.
- **Weapon** — add its definition and acquisition card. Implement new behavior in `engine.ts` and draw any new effects in `render.ts`. Check the main mount and auxiliary slots.
- **Enemy** — define its stats, behavior, visuals and tactics. Entries with `boss: true` automatically join the rotation and count toward victory. Use the same geometry for warnings and damage checks. Test both phases, timing and rewards.
- **Armory item** — add the definition in `meta.ts`, connect its stat to the engine and check that buying it affects the next run.

### Verification

Run the [regression suite](../scripts/README.md) and the [simulation](../scripts/sim.ts) with the locally installed esbuild binary.

```bash
node scripts/regression.mjs
npx --no-install esbuild scripts/sim.ts --bundle --platform=node | node
```

Both use isolated storage and a stub canvas. Check rendering and input in a real browser, including touch controls, the settings dialog and both exits from the campaign. Run a production build after source changes.

### Deployment

The [GitHub Pages workflow](../.github/workflows/deploy.yml) builds with `npm ci` and `npm run build`, then deploys `dist/`. It runs on pushes to `main` and supports manual dispatch. See [vite.config.ts](../vite.config.ts) for the plugin configuration.

## Project ideas

The existing roadmap includes additional shapes, weapons, enemies and bosses, more themes and effects, balance work, expanded audio, automated tests and possible online leaderboards. A Unity prototype for PC and mobile is also exploratory. This repository contains the browser version.

<details>
<summary>Possible Unity port</summary>

Keep the content definitions and gameplay rules as references when rebuilding the runtime in C#.

| Web system | Possible Unity equivalent |
| --- | --- |
| Engine and boss patterns | C# gameplay systems |
| Content definitions | ScriptableObjects or data assets |
| Canvas renderer | 2D Renderer, sprites and shaders |
| Effects and sound | Particle System, AudioSource and AudioMixer |
| Browser storage | JSON or platform storage |
| React screens | UI Toolkit or Canvas UI |

</details>

Created by [jokerfin286](https://github.com/jokerfin286). The repository currently specifies no license.
