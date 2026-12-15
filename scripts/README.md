# Gameplay and account checks

Run `npm test` with Node.js 24 to execute the standard suites. For the account tests alone, use `node --test scripts/accounts.test.mjs`. They spin up a loopback HTTP server with a temporary SQLite database, check session lifetime, login, isolation, conflicting saves, delayed responses and offline retries, then close it.

Run `node --test scripts/ranking.test.mjs` to check transfers, replay validation, two devices, retries, public fields, tied ranks and a player outside the top 100. Run `npm run test:long` to play through all eight bosses with scripted controls, check the campaign checkpoint and replay the same run beyond 13 million points in Endless.

Run `node --test scripts/hosting.test.mjs` to verify local settings and the public domain and volume requirements on Railway.

## Gameplay

Run `node scripts/regression.mjs` from the project root. The runner bundles the TypeScript tests with Vite's installed esbuild dependency and executes them in Node with a stub canvas and isolated in-memory storage. No saved browser progress is modified.

The suite checks adjacent weapon mounts at short and long ranges, even-numbered laser arrays, independent secondary weapons, every shape's native weapon, swept projectile collision, all shape masteries and rank caps, bounded damage cascades, all enemy and boss behaviors, boss rotation, rendering in every arena, and Russian translation coverage.

The suite also exercises queued level-ups and rerolls, phase-specific safe zones for Eclipse and the Weaver, shake persistence across resets, and the single payout when leaving Endless mode. Check the Settings dialog in a browser from both the main menu and pause screen. Toggle Screen shake, reload, and confirm the switch retains its state.

The recovery checks cover the 13 million point boundary, the checkpoint timer, multiple level-ups in one frame, pause, recovery after an interrupted write and duplicate payouts. For a browser check, use a separate test profile. After starting Endless mode, pause and note the score. Reload the page and check the recovery message, coin balance and score. Reload again and confirm that the balance and ranking stay unchanged. Repeat with a normal exit and verify that no recovery message appears.

These checks do not replace real browser playtesting or desktop/mobile frame-rate profiling.
