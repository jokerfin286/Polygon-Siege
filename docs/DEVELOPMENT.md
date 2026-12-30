# Polygon Siege · Player and developer guide

[Play with an account](https://polygon-siege-production.up.railway.app/) · [Play as a guest](https://jokerfin286.github.io/Polygon-Siege/?guest=1) · [Главная · RU](../README.md) · [Changelog · RU](../CHANGELOG.md)

**Polygon Siege** is a single-player survival game for the browser. You start as a Circle that throws spinning discs. Weapons fire automatically. Steer through gaps in enemy waves, collect experience shards and choose upgrades to change your build.

## Playing

- **New Year Siege:** from 16 December 2026 at 07:00 UTC until 11 January 2027 at 00:00 UTC, defeat the Frost Sentinel, Polar Smith and Evil Santa and collect **500 crystals within 8 minutes**. You start without permanent Armory bonuses, and conditions change daily. The first victory earns the Polar Star medal and Winter Guardian title. Each victory unlocks one random cosmetic you do not already own until you have all three: the Northern Lights trail, Frostglow skin and Polar Night arena. The event awards no coins or competitive score.
- **Normal mode:** your first rank in an upgrade card occupies one of six build slots; higher ranks reuse it. Select your shape in Armory → Cores before starting; the shape, main weapon and core rank stay fixed for a normal run. Extra weapons and weapon slots are separate. A defeated boss can drop a Replacement Token. You can carry one and choose a card to replace, then pick from up to three random eligible rank-one upgrades. Only the final choice spends the token. Old ranks do not carry over. On phones, the build summary is in the pause menu and the swap button appears next to dash.
- **Rift (normal mode):** after the first boss, a portal opens on the map for 15 seconds of play. Touch it to enter or let it expire to stay in the campaign. Inside, keep your current health and build and survive 90 seconds; the arena changes at 30 and 60 seconds. Look for gaps in the vertical, horizontal and finally crossed lines. At the start of each phase you have two seconds before the new lines deal damage. Surviving returns you to the paused campaign and doubles only the points and coins earned inside. Death ends the run without the bonus. For a signed-in player, the server verifies the finished run before crediting the extra coins. The final verified score, including the Rift bonus, can set a World record. Guest scores and coins stay local.
- **Profile and rankings:** click your username to view earned medals and choose a title. Signed-in normal runs enter **World** automatically; only your best verified score is listed. Guest results stay local. Players in the top 100 can show their active title, medals and up to three shared personal runs by enabling **Settings → Public Profile**. Balance and purchases stay private.
- **Armory reset is permanent.** A confirmed reset removes Armory purchases, the remaining coin balance, personal run history and records, and the resetting account’s world rankings. Event rewards, collected emblems and previously unlocked purchase access are kept. Each reset awards an emblem and unlocks one random item for purchase while any remain. At least one eligible purchase is required.

- Open a Core Case for 5,000 in-game coins. Circle starts unlocked and can still drop. Duplicates raise core ranks; new normal runs no longer offer shape changes at level-up. **Diamond** fires a piercing beam, **Star** launches pairs of homing missiles and **Cross** combines a wide shockwave with two orbit guards. Core rank and selection are saved with the account.
- In New Year Siege, the previous shape changes at level-up still apply, and collection bonuses do not. Shape masteries work only while that shape is active.
- The first boss arrives at **2:30**. Encounters are scheduled 90 seconds apart and never overlap. At half health each boss changes its attack pattern. Open the **Field Guide** from the menu or pause screen for counters.
- Defeat all twelve campaign bosses in v3.3.0 (nine in previously released v3.1.x rules) to earn a one-time bonus of **5,000 points and 100 coins**. Collect your rewards or take your current build into **Endless mode**. Waves get denser and stronger bosses return at 60-second intervals.
- In Endless mode, choose **Save rewards and return to menu** from pause or the upgrade screen to finish the run. Death also settles the full run.
- From campaign victory onward the game checkpoints the score and earned coins locally. After an interruption, open the same address in the same browser profile. Startup credits the last checkpoint and ends that run. The checkpoint contains no live battlefield state.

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

Use Node.js 24 LTS (tested with 24.13.1) and npm. The account server uses built-in SQLite and direct TypeScript imports. From the project root, install the locked dependencies and start the dev server.

```bash
npm ci
npm run dev
```

Open [the dev server](http://127.0.0.1:5173/). To build and serve the production game with accounts on [port 4174](http://127.0.0.1:4174/), run the following commands.

```bash
npm run build
npm start
```

The dev and production servers use `data/polygon.sqlite` by default. Set `POLYGON_DB` to an isolated path for experiments. Sessions and local guest data are separate for each server address. The static `dist/index.html`, GitHub Pages and `npm run preview` only offer guest mode. Export guest progress as JSON before moving to a new address. Import it during initial profile setup.

## Project map

The game uses React, TypeScript, Vite, Tailwind CSS, Canvas 2D and the Web Audio API.

| Source | Responsibility |
| --- | --- |
| [main.tsx](../src/main.tsx), [App.tsx](../src/App.tsx), [index.css](../src/index.css) | Mount React, route input, drive the animation loop and coordinate menus and rewards. |
| [defs.ts](../src/game/defs.ts), [i18n.ts](../src/i18n.ts) | Define shapes, enemies, weapons, upgrade ranks, bilingual labels and tactics. |
| [engine.ts](../src/game/engine.ts), [aim.ts](../src/game/aim.ts), [bossPatterns.ts](../src/game/bossPatterns.ts) | Update combat, progression, targeting, collision geometry and run state. |
| [render.ts](../src/game/render.ts), [fx.ts](../src/game/fx.ts), [sfx.ts](../src/game/sfx.ts) | Draw the arena and HUD, pool effects and synthesize audio. |
| [meta.ts](../src/game/meta.ts), [storage.ts](../src/game/storage.ts) | Save coins, armory purchases, unlocks, scores and preferences in local storage. |
| [Account dialog](../src/ui/Account.tsx), [sync.ts](../src/account/sync.ts) | Sign in, import guest saves, retry offline changes and resolve competing revisions. |
| [API](../server/api.mjs), [progress.ts](../src/account/progress.ts) | Manage SQLite players and sessions, validate saves and check ownership and revisions. |
| [Screens](../src/ui/Screens.tsx), [Shop](../src/ui/Shop.tsx), [Field Guide](../src/ui/FieldGuide.tsx), [Settings](../src/ui/Settings.tsx) | Render the run screens and dialogs. Send actions back through callbacks. |

## Adding content

- **Shape** — declare it in `SHAPES`. The menu follows declaration order. Supply a normalized `outline` for irregular shapes to share the silhouette across the arena, cards and field guide. Add a core card, two masteries and their translations.
- **Weapon** — add its definition and acquisition card. Implement new behavior in `engine.ts` and draw any new effects in `render.ts`. Check the main mount and auxiliary slots.
- **Enemy** — define its stats, behavior, visuals and tactics. Entries with `boss: true` automatically join the rotation and count toward victory. Use the same geometry for warnings and damage checks. Test both phases, timing and rewards.
- **Armory item** — add the definition in `meta.ts`, connect its stat to the engine and check that buying it affects the next run.

### Verification

The recovery tests in `scripts/regression.ts` cross 13 million points, simulate failed storage writes and replay a pending result. The run ID links the score row to the payout. When changing the payout formula, update `Game.result()` so normal and interrupted runs still use the same calculation.

Run the [tests](../scripts/README.md) and the [simulation](../scripts/sim.ts) from the project root.

```bash
npm run typecheck
npm test
npx --no-install esbuild scripts/sim.ts --bundle --platform=node | node
```

The gameplay tests use a stub canvas. The account tests use a temporary database and local HTTP sessions. Check rendering and input in a real browser, including touch controls, the profile and settings dialogs and both exits from the campaign. Run a production build after source changes.

### Deployment

The [GitHub Pages workflow](../.github/workflows/deploy.yml) publishes a static build. On this project's Pages origin it redirects to [the account server](https://polygon-siege-production.up.railway.app/). Use `?transfer=1` for the old save or `?guest=1` for local play. For a fork, change the Pages URL in [migration.ts](../src/account/migration.ts) and set `POLYGON_ACCOUNT_SITE` to the server's HTTPS origin at build time.

The [input journal](../src/ranking/run.ts) uses 60 simulation ticks per second. Version normal-mode simulation changes in the ticket rules rather than reinterpreting existing replays. Rules 11 introduce the Rift; older tickets retain their original simulations. The server verifies main game runs in [worker threads](../server/verify-worker.mjs). To review a standing record on the matching server revision, run `node server/review.mjs LOGIN`.

Railway builds the [Dockerfile](../Dockerfile) automatically. Attach one persistent volume at `/data`, generate a public domain on port 8080, set `PORT=8080`, and set the service health check to `/healthz`. Keep one replica for SQLite. See [the hosting guide](ACCOUNTS.md) for private backups and trial limits.

After v2.5.0 accepts results, preserve all four ranking tables and their referenced replays in backups and during any rollback. If a rollback is needed, use code that still understands the v3 schema and excludes its best-run replays from periodic cleanup. Redeploying a pre-v2.5 binary on the current database is not a data-safe rollback once v3 results exist; it can try to expire replay rows that the new rankings still reference. Never drop or merge the new tables to make the earlier version boot.

## Project ideas

The existing roadmap includes additional shapes, weapons, enemies and bosses, more themes and effects, balance work, expanded audio and automated tests. A Unity prototype for PC and mobile is also exploratory. This repository contains the browser version.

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
