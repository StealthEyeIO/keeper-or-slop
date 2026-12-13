# Keeper or Slop

A rapid-fire judgment game over your own discarded AI images. One image
at a time: **KEEPER** if it should have shipped, **SLOP** if the bin
was right. The crowd's split is revealed only after each call locks.

Live original: https://stealtheye.io/slop

## Modes

- **The Daily 20** — the same twenty images for every visitor, that
  day only, with a streak (and one streak freeze a month) for finishing.
- **Endless** — the whole pile in the visitor's own order; unlocks
  after a first Daily 20.
- **The Boards** — Top 10 Sloppiest and Top 10 Keepers plus a seasonal
  Hall of Fame, ranked by Wilson score, never raw percentages.

## Run it standalone (demo mode)

Serve this folder with any static file server and open `index.html`:

```
python3 -m http.server 8000
```

Then open http://localhost:8000/ in a browser.

Out of the box the game runs in **demo mode** (`config.js`): a sample
pool of placeholder images, votes tallied in the visitor's
localStorage, splits computed from those local tallies. There is no
crowd in demo mode — it exists so the game can be evaluated and
developed without a backend.

## Run it for real

1. Put your own images in `images/` and list them (see
   `images/README.md` for the manifest fields).
2. Create a Cloudflare D1 database, apply `schema.sql`, and seed the
   `images` table with your pool.
3. Deploy `worker.js` with the D1 binding named `DB`, routed at
   `/api/slop/*` on the same origin as the pages.
4. Set `demo: false` in `config.js`, and set `shareUrl` and `epoch`
   (your launch date) while you are there.

The full endpoint contract is in `api-contract.md`. Design rules worth
keeping if you fork it: the split is never shown before the vote; one
vote per visitor per image is a database constraint, not a counter;
vote tokens are single-use; boards rank by Wilson score with vote
minimums, so a lucky streak cannot crown a winner.

## What's in the repo

- `index.html` — the game page. `hall.html` — the boards page.
- `slop.js` — the game client. `style.css` — page base styles.
- `config.js` — site config and the demo pool manifest.
- `demo-adapter.js` — the in-browser implementation of the API
  contract used in demo mode.
- `worker.js` — the reference backend (Cloudflare Worker).
- `schema.sql` — the D1 schema.
- `api-contract.md` — the five endpoints, their shapes and rules.
- `images/` — where your pool lives; only a placeholder ships.

## What was changed for release

The live game's site chrome (navigation, footer, newsletter capture)
was stripped; the pages here carry only the game. The client's two
hardcoded references to the original site (the share URL and the
launch-date epoch) became `config.js` settings. The image pool itself
(the original's 438 house-generated files and their seed data) is not
included — the code is the release, not the operator's image library.
The backend's day boundary is set to America/New_York in `worker.js`;
change that one line to your audience's timezone.

## Licence

MIT. See `LICENSE`.
