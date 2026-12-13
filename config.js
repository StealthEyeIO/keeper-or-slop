// Keeper or Slop — site configuration for this copy of the game.
//
// demo: true runs the whole game in the browser against the sample pool
// below (votes tally in localStorage; there is no crowd, so the splits
// you see are your own calls coming back). Set demo: false when the
// reference backend (worker.js + schema.sql) is deployed and serving
// /api/slop/* on the same origin.
//
// shareUrl: where the verdict-grid share text points. Empty = this page.
// epoch: your launch date (YYYY-MM-DD); the share grid numbers days
// from it. Empty = day numbers stay at 1.
window.SLOP_CONFIG = {
  demo: true,
  shareUrl: "",
  epoch: ""
};

// The sample pool for demo mode. Replace with your own images: drop the
// files in images/, then list them here (and, for the real backend, in
// the images table — see schema.sql). tier is one of "strong",
// "boundary", "obvious" and drives the Daily set's pacing.
window.SLOP_POOL = [
  { id: "demo-001", file: "images/placeholder.svg", alt: "Placeholder image one. Replace with your own discard.", category: "other", tier: "strong" },
  { id: "demo-002", file: "images/placeholder.svg", alt: "Placeholder image two. Replace with your own discard.", category: "other", tier: "boundary" },
  { id: "demo-003", file: "images/placeholder.svg", alt: "Placeholder image three. Replace with your own discard.", category: "other", tier: "obvious" },
  { id: "demo-004", file: "images/placeholder.svg", alt: "Placeholder image four. Replace with your own discard.", category: "other", tier: "strong" },
  { id: "demo-005", file: "images/placeholder.svg", alt: "Placeholder image five. Replace with your own discard.", category: "other", tier: "boundary" },
  { id: "demo-006", file: "images/placeholder.svg", alt: "Placeholder image six. Replace with your own discard.", category: "other", tier: "obvious" }
];
