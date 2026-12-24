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

The browser tests use one worker and start a local Pages server with a temporary D1 database. Set `ARCADE_SHOTS` to save screenshots. For a static preview, serve `dist/` after `npm run build`.

## Signal Drift leaderboard

`GET /api/leaderboard` reads the Signal Drift top 10. The explicit `?game=signal-drift` query also works. `POST /api/leaderboard` accepts JSON with `game_slug`, `player_name`, `score`, and `wave`. Scores are client-reported. The function validates their shape and rate-limits submissions to five per IP per minute with a transactional D1 write. A missing binding returns local mode, and the browser uses Local Best when the service is unavailable.

Production uses the `knowhy-games-site` Worker on `game.knowhy.net`. Build with `npm run build` and deploy with `wrangler deploy --config wrangler.worker.jsonc`. That config binds `LEADERBOARD_DB` to `knowhy-games-leaderboard-prod`. The `knowhy-games-r4` Pages preview uses `knowhy-games-r4-preview` through `env.preview` in `wrangler.jsonc`. The D1 schema is in `migrations/0001_leaderboard.sql`. Production uses `LEADERBOARD_RATE_SECRET` for HMAC-based rate-limit keys.
