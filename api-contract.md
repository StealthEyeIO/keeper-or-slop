# The /api/slop contract

The game client (`slop.js`) talks to five endpoints. `worker.js` in
this repo is the reference implementation (Cloudflare Worker + D1,
schema in `schema.sql`); `demo-adapter.js` implements the same contract
in the browser for standalone use. Any backend that honours these
shapes can serve the game.

All responses are JSON. Image objects carry
`{ id, file, alt, category }` plus the fields noted per endpoint.

## GET /api/slop/daily

The day's set: the same images for every visitor, chosen by the
backend (the reference paces tiers: consensus openers first, boundary
images interleaved, never four boundary calls in a row).

Response: `{ day, total, done, images: [...] }` — each image adds
`judged` (has this visitor already called it) and `token` (a fresh
single-use vote token, or null when already judged). `done` is the
visitor's judged count for the day.

## GET /api/slop/next

Endless mode. Response: `{ image: {...image, token} }`, or
`{ done: true }` when the visitor has judged the whole pool.

## POST /api/slop/vote

Body: `{ token, image_id, vote, mode, website }` — `vote` is `"slop"`
or `"keeper"`; `mode` is `"daily"` or `"endless"`; `website` is a
honeypot field and must stay empty.

Rules the backend enforces (the reference uses D1 constraints):

- The token must exist, belong to this visitor and this image, and be
  unused; it is consumed by the vote. A spent or foreign token gets
  `409 { error: "token_spent" }`.
- One vote per visitor per image, enforced by a
  `UNIQUE(visitor_id, image_id)` constraint, not by a counter. A
  repeat gets `409 { error: "already_voted" }`.
- A non-empty honeypot returns `200 { ok: true }` and records nothing.
- Velocity brake: past a per-visitor burst threshold the backend may
  answer `429 { error: "challenge_required" }`; the client then loads
  a Turnstile challenge (site key from `/api/slop/config`) and retries
  with `turnstile_token` in the body.

Success: `200 { ok: true, slop, keeper, total, pct_slop, agree_pct }`
— the image's split **after** this vote lands. The split is never
served before the vote; that is the game's core rule.

## GET /api/slop/boards

Response: `{ computed_at, season, pool_votes, top_sloppiest,
top_keepers, hall_of_fame }`. Rows: `{ id, file, alt, slop, keeper,
total, pct_slop }`.

Ranking: Wilson score lower bound (z = 1.96) on the slop proportion
for Sloppiest, on the keeper proportion for Keepers. Top 10 requires
25+ votes. Hall of Fame requires 50+ votes spanning 2+ distinct days.
The reference caches the computed boards for an hour.

## GET /api/slop/config

Response: `{ turnstile_sitekey }` — the public Turnstile site key, or
null when no challenge is configured.

## Visitor identity

The reference backend sets one signed, HttpOnly first-party cookie
carrying a random visitor ID (HMAC-signed with a server-side key that
is generated on first use and stored in the config table — never in
code). A salted IP hash may be kept short-term as a rate-limit key
only; it is never a one-vote-per-IP rule.
