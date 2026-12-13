# The image pool

The game judges **your own** discarded images. No image files ship with
this repo beyond `placeholder.svg` — the pool is the operator's content,
not part of the code release.

To build your pool:

1. Drop your image files in this folder (the live game uses WebP at two
   widths, a full size and a 480px preview, but any web format works).
2. For demo mode, list them in `SLOP_POOL` in `config.js`:
   `{ id, file, alt, category, tier }`.
3. For the real backend, insert the same rows into the `images` table
   (see `schema.sql`; the columns match the manifest fields, plus
   `defects` as a JSON array and `status` starting at `pooled`).

Field notes:

- `alt` — descriptive, verdict-free alt text, including the visible
  flaws. It is written at intake and never hints at the "right" call.
- `tier` — `strong` (likely keeper), `boundary` (genuinely arguable),
  `obvious` (likely slop). The Daily set's pacing opens with consensus
  calls and never runs four boundary images in a row.
- `category` — free text (`portrait`, `cover`, `landscape`, `comic`,
  `other` in the original pool).
