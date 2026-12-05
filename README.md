# KNOWHY GAMES catalog

This static game catalog is adapted from [Formwork Isometria](https://github.com/shellcat-com/formwork-isometria) under its MIT license (`LICENSE`). The homepage gives each game a direct itch.io play link and a separate link to its local detail page. The older licensed Three.js files remain in `vendor/` for source provenance and are excluded from static deployment assets.

`/classroom-snacks/` describes Classroom Snacks and links to [itch.io](https://knowhy.itch.io/classroom-snacks) and [Playgama](https://playgama.ai/play/3tqjeyv6y7). Gameplay and scores are handled on the game platforms. The catalog's data practices are described at `/privacy/`.

All routes support 14 locales: Simplified Chinese, English, Japanese, Korean, Spanish, Brazilian Portuguese, French, German, Russian, Thai, Vietnamese, Indonesian, Turkish, and Polish. The visible site-language control persists an explicit choice in localStorage; without one, the site starts in English regardless of browser language. Page metadata and accessible labels use the same locale catalog.

The catalog serves static files directly. After changing translation values, run `node scripts/sync-english-fallback.mjs` to keep the homepage, Classroom Snacks, and privacy page HTML in sync with English. Run `node scripts/check-i18n.mjs` and `node --test` for locale and catalog checks. For a local preview, run `python3 -m http.server 5199 --bind 127.0.0.1 --directory .` and visit `http://127.0.0.1:5199/`. Use `wrangler deploy --dry-run` to validate the Cloudflare asset deployment configuration locally.
