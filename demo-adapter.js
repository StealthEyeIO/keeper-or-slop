// Keeper or Slop — demo adapter.
//
// When SLOP_CONFIG.demo is true (see config.js), this shim answers the
// game's /api/slop/* calls in the browser, implementing the same
// contract as the reference backend (worker.js): single-use vote
// tokens, one vote per visitor per image, splits revealed only after a
// vote, Wilson-ranked boards. Votes and tallies live in localStorage,
// so the "crowd" is only ever this browser — demo mode exists so the
// game runs standalone for evaluation and development. Deploy the
// worker and set demo: false for real crowd numbers.
(function () {
  "use strict";
  var CFG = window.SLOP_CONFIG || {};
  if (!CFG.demo) return;
  var POOL = window.SLOP_POOL || [];
  var KEY = "slop.demo.v1";

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }
  function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  function state() {
    var s = load();
    s.votes = s.votes || {}; s.tallies = s.tallies || {}; s.tokens = s.tokens || {};
    return s;
  }
  function dayKey() {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
  }
  function uid() {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0, v = c === "x" ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }
  function seededShuffle(arr, seed) {
    var h = 2166136261;
    for (var i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
    function rnd() { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; }
    var a = arr.slice();
    for (var j = a.length - 1; j > 0; j--) { var k = Math.floor(rnd() * (j + 1)); var t = a[j]; a[j] = a[k]; a[k] = t; }
    return a;
  }
  function dailyIds(day) {
    var byTier = function (t) {
      return seededShuffle(POOL.filter(function (p) { return p.tier === t; }).map(function (p) { return p.id; }), day + t);
    };
    var strong = byTier("strong"), boundary = byTier("boundary"), obvious = byTier("obvious");
    var set = [];
    function take(arr) { return arr.length ? arr.shift() : null; }
    var i, x;
    for (i = 0; i < 3; i++) { x = take(strong) || take(obvious); if (x) set.push(x); }
    var bRun = 0;
    while (set.length < 20) {
      if (bRun >= 3) { x = take(strong) || take(obvious); bRun = 0; }
      else { x = take(boundary); if (x) bRun++; else { x = take(strong) || take(obvious); bRun = 0; } }
      if (!x) break;
      set.push(x);
    }
    return set;
  }
  function byId(id) {
    for (var i = 0; i < POOL.length; i++) if (POOL[i].id === id) return POOL[i];
    return null;
  }
  function mint(s, ids) {
    var out = {};
    ids.forEach(function (id) { var t = uid(); s.tokens[t] = { img: id, used: 0 }; out[id] = t; });
    return out;
  }
  function tally(s, id) {
    var t = s.tallies[id] || { slop: 0, keeper: 0, days: [] };
    return { slop: t.slop, keeper: t.keeper, total: t.slop + t.keeper };
  }
  function wilson(pos, n) {
    if (!n) return 0;
    var z = 1.96, p = pos / n, d = 1 + z * z / n;
    return Math.max(0, (p + z * z / (2 * n) - z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d);
  }
  function json(obj, status) {
    return new Response(JSON.stringify(obj), { status: status || 200,
      headers: { "content-type": "application/json" } });
  }

  function handle(path, opts) {
    var s = state();
    var day = dayKey();
    if (path === "/api/slop/daily") {
      var ids = dailyIds(day);
      var judged = {};
      ids.forEach(function (id) { if (s.votes[id]) judged[id] = true; });
      var fresh = ids.filter(function (id) { return !judged[id]; });
      var tokens = mint(s, fresh);
      save(s);
      return json({ day: day, total: ids.length, done: Object.keys(judged).length,
        images: ids.map(function (id) {
          var p = byId(id);
          return { id: p.id, file: p.file, alt: p.alt, category: p.category,
            judged: !!judged[id], token: tokens[id] || null };
        }) });
    }
    if (path === "/api/slop/next") {
      var left = POOL.filter(function (p) { return !s.votes[p.id]; });
      if (!left.length) return json({ done: true });
      var pick = left[Math.floor(Math.random() * left.length)];
      var tk = mint(s, [pick.id]);
      save(s);
      return json({ image: { id: pick.id, file: pick.file, alt: pick.alt,
        category: pick.category, token: tk[pick.id] } });
    }
    if (path === "/api/slop/vote") {
      var body = {};
      try { body = JSON.parse(opts.body || "{}"); } catch (e) {}
      if (body.website) return json({ ok: true }); // honeypot: silent drop, as the worker does
      if (!body.token || !body.image_id || ["slop", "keeper"].indexOf(body.vote) < 0)
        return json({ error: "bad vote" }, 400);
      var tok = s.tokens[body.token];
      if (!tok || tok.used || tok.img !== body.image_id) return json({ error: "token_spent" }, 409);
      s.tokens[body.token].used = 1;
      if (s.votes[body.image_id]) { save(s); return json({ error: "already_voted" }, 409); }
      s.votes[body.image_id] = { vote: body.vote, day: day };
      var t = s.tallies[body.image_id] || { slop: 0, keeper: 0, days: [] };
      t[body.vote] += 1;
      if (t.days.indexOf(day) < 0) t.days.push(day);
      s.tallies[body.image_id] = t;
      save(s);
      var agg = tally(s, body.image_id);
      var mine = body.vote === "slop" ? agg.slop : agg.keeper;
      return json({ ok: true, slop: agg.slop, keeper: agg.keeper, total: agg.total,
        pct_slop: Math.round(100 * agg.slop / agg.total),
        agree_pct: Math.round(100 * mine / agg.total) });
    }
    if (path === "/api/slop/boards") {
      var rows = POOL.map(function (p) {
        var t = s.tallies[p.id] || { slop: 0, keeper: 0, days: [] };
        var total = t.slop + t.keeper;
        return { id: p.id, file: p.file, alt: p.alt, slop: t.slop, keeper: t.keeper,
          total: total, days: t.days.length,
          pct_slop: total ? Math.round(100 * t.slop / total) : 0,
          wSlop: wilson(t.slop, total), wKeep: wilson(t.keeper, total) };
      });
      var elig = rows.filter(function (r) { return r.total >= 25; });
      var strip = function (r) { return { id: r.id, file: r.file, alt: r.alt, slop: r.slop,
        keeper: r.keeper, total: r.total, pct_slop: r.pct_slop }; };
      return json({ computed_at: Date.now(), season: 1,
        top_sloppiest: elig.slice().sort(function (a, b) { return b.wSlop - a.wSlop; }).slice(0, 10).map(strip),
        top_keepers: elig.slice().sort(function (a, b) { return b.wKeep - a.wKeep; }).slice(0, 10).map(strip),
        hall_of_fame: rows.filter(function (r) { return r.total >= 50 && r.days >= 2; })
          .sort(function (a, b) { return b.wSlop - a.wSlop; }).map(strip),
        pool_votes: rows.reduce(function (a, r) { return a + r.total; }, 0) });
    }
    if (path === "/api/slop/config") return json({ turnstile_sitekey: null });
    return null;
  }

  var origFetch = window.fetch.bind(window);
  window.fetch = function (input, opts) {
    var url = typeof input === "string" ? input : (input && input.url) || "";
    var path = url.replace(/^https?:\/\/[^/]+/, "");
    if (path.indexOf("/api/slop/") === 0) {
      var res = handle(path, opts || {});
      if (res) return Promise.resolve(res);
    }
    return origFetch(input, opts);
  };
})();
