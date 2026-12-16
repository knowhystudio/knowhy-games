# KNOWHY GAMES catalog

This game catalog is adapted from [Formwork Isometria](https://github.com/shellcat-com/formwork-isometria) under its MIT license (`LICENSE`). The six itch.io games have direct play links and local detail pages. Signal Drift is a playable, original arcade stage at `/signal-drift/`. The older licensed Three.js files remain in `vendor/` for source provenance and are excluded from the build.

`/classroom-snacks/` describes Classroom Snacks and links to [itch.io](https://knowhy.itch.io/classroom-snacks) and [Playgama](https://playgama.ai/play/3tqjeyv6y7). Gameplay and scores are handled on the game platforms. The catalog's data practices are described at `/privacy/`.

The catalog supports 14 locales. Signal Drift has English and Simplified Chinese controls and follows the catalog's saved language choice. Arcade progress and local scores are saved on the current browser.

## Local checks

```sh
npm ci
npm test
npm run check:functions
npx playwright install chromium
npm run test:browser
```

The browser tests use one worker and start a local Pages server with a temporary D1 database. Set `ARCADE_SHOTS` to save screenshots. For a static preview, serve `dist/` after `npm run build`. The previous Workers static asset configuration is available in `wrangler.worker.jsonc`.

## Signal Drift leaderboard

`GET /api/leaderboard?game=signal-drift` reads the top 10. `POST /api/leaderboard` accepts JSON with `game_slug`, `player_name`, `score`, and `wave`. Scores are client-reported. The function validates their shape and rate-limits submissions to five per IP per minute with a transactional D1 write. A missing binding returns local mode, and the browser uses Local Best when the service is unavailable.

The branch preview uses the isolated `knowhy-games-r4` Pages project and `knowhy-games-r4-preview` D1 database, configured only in `env.preview`. The D1 schema is in `migrations/0001_leaderboard.sql`. Production activation requires a separate binding and migration. `LEADERBOARD_RATE_SECRET` is an optional secret binding for HMAC-based rate-limit keys.
