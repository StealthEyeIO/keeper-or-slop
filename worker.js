// Keeper or Slop — vote + boards worker (serves /api/slop/*).
// Reference backend: a Cloudflare Worker with a D1 binding named DB.
// Create the database, apply schema.sql, and seed the images table
// with your own pool (see images/README.md in this repo).
// No secrets in code: the cookie signing key lives in the config table,
// generated on first use. Turnstile activates when config turnstile_secret
// is set (Control Plane); until then the velocity brake answers 429.
const JSON_H = { "content-type": "application/json" };

async function signingKey(env) {
  const row = await env.DB.prepare("SELECT value FROM config WHERE key='sign_key'").first();
  if (row) return row.value;
  const key = crypto.randomUUID() + crypto.randomUUID();
  await env.DB.prepare("INSERT OR IGNORE INTO config (key, value) VALUES ('sign_key', ?)").bind(key).run();
  return key;
}
async function hmac(key, msg) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, "0")).join("");
}
async function visitor(req, env) {
  const key = await signingKey(env);
  const cookie = req.headers.get("cookie") || "";
  const m = cookie.match(/slop_vid=([0-9a-f-]{36})\.([0-9a-f]{64})/);
  if (m && (await hmac(key, m[1])) === m[2]) return { id: m[1], setCookie: null };
  const id = crypto.randomUUID();
  const sig = await hmac(key, id);
  return { id, setCookie: `slop_vid=${id}.${sig}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax` };
}
function dayKey() {
  // The game's "day" boundary. Set this to your own audience's timezone.
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
}
function seededShuffle(arr, seed) {
  let h = 2166136261;
  for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  const rnd = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; };
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
async function dailySet(env, day) {
  const row = await env.DB.prepare("SELECT image_ids FROM daily_sets WHERE day=?").bind(day).first();
  if (row) return JSON.parse(row.image_ids);
  const { results } = await env.DB.prepare(
    "SELECT id, tier FROM images WHERE status='pooled'").all();
  const byTier = t => seededShuffle(results.filter(r => r.tier === t).map(r => r.id), day + t);
  const strong = byTier("strong"), boundary = byTier("boundary"), obvious = byTier("obvious");
  // pacing (PLAN §4): open with consensus calls, then boundary alternates
  // with a consensus item every 3-4 votes; never 4+ boundary in a row.
  const set = [];
  const take = (arr) => arr.length ? arr.shift() : null;
  for (let i = 0; i < 3; i++) { const x = take(strong) || take(obvious); if (x) set.push(x); }
  let bRun = 0;
  while (set.length < 20) {
    let x = null;
    if (bRun >= 3) { x = take(strong) || take(obvious); bRun = 0; }
    else { x = take(boundary); if (x) bRun++; else { x = take(strong) || take(obvious); bRun = 0; } }
    if (!x) break;
    set.push(x);
  }
  await env.DB.prepare("INSERT OR IGNORE INTO daily_sets (day, image_ids) VALUES (?, ?)")
    .bind(day, JSON.stringify(set)).run();
  return set;
}
async function imageRows(env, ids) {
  if (!ids.length) return [];
  const ph = ids.map(() => "?").join(",");
  const { results } = await env.DB.prepare(
    `SELECT id, file, alt, category FROM images WHERE id IN (${ph})`).bind(...ids).all();
  const byId = Object.fromEntries(results.map(r => [r.id, r]));
  return ids.map(id => byId[id]).filter(Boolean);
}
async function mintTokens(env, vid, ids) {
  const out = {};
  for (const id of ids) {
    const t = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO tokens (token, visitor_id, image_id) VALUES (?, ?, ?)")
      .bind(t, vid, id).run();
    out[id] = t;
  }
  return out;
}
function wilson(pos, n) {
  if (!n) return 0;
  const z = 1.96, p = pos / n, d = 1 + z * z / n;
  return Math.max(0, (p + z * z / (2 * n) - z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d);
}
async function computeBoards(env) {
  const { results } = await env.DB.prepare(
    `SELECT i.id, i.file, i.alt,
       SUM(CASE WHEN v.vote='slop' THEN 1 ELSE 0 END) AS slop,
       SUM(CASE WHEN v.vote='keeper' THEN 1 ELSE 0 END) AS keeper,
       COUNT(v.id) AS total, COUNT(DISTINCT v.day) AS days
     FROM images i LEFT JOIN votes v ON v.image_id = i.id
     WHERE i.status IN ('pooled','vaulted') GROUP BY i.id`).all();
  const scored = results.map(r => ({ ...r,
    wSlop: wilson(r.slop || 0, r.total || 0), wKeep: wilson(r.keeper || 0, r.total || 0) }));
  const elig = scored.filter(r => r.total >= 25);
  const topSlop = [...elig].sort((a, b) => b.wSlop - a.wSlop).slice(0, 10);
  const topKeep = [...elig].sort((a, b) => b.wKeep - a.wKeep).slice(0, 10);
  const hall = scored.filter(r => r.total >= 50 && r.days >= 2)
    .sort((a, b) => b.wSlop - a.wSlop);
  const strip = r => ({ id: r.id, file: r.file, alt: r.alt, slop: r.slop || 0,
    keeper: r.keeper || 0, total: r.total || 0,
    pct_slop: r.total ? Math.round(100 * (r.slop || 0) / r.total) : 0 });
  return { computed_at: Date.now(), season: 1,
    top_sloppiest: topSlop.map(strip), top_keepers: topKeep.map(strip),
    hall_of_fame: hall.map(strip),
    pool_votes: scored.reduce((a, r) => a + (r.total || 0), 0) };
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname;
    try {
      if (path === "/api/slop/daily" && req.method === "GET") {
        const v = await visitor(req, env);
        const day = dayKey();
        const ids = await dailySet(env, day);
        const images = await imageRows(env, ids);
        const { results: judged } = await env.DB.prepare(
          "SELECT image_id FROM votes WHERE visitor_id=? AND image_id IN (" +
          ids.map(() => "?").join(",") + ")").bind(v.id, ...ids).all();
        const judgedIds = new Set(judged.map(r => r.image_id));
        const fresh = images.filter(i => !judgedIds.has(i.id));
        const tokens = await mintTokens(env, v.id, fresh.map(i => i.id));
        const headers = { ...JSON_H };
        if (v.setCookie) headers["set-cookie"] = v.setCookie;
        return Response.json({ day, total: ids.length, done: judgedIds.size,
          images: images.map(i => ({ ...i, judged: judgedIds.has(i.id), token: tokens[i.id] || null })) },
          { headers });
      }
      if (path === "/api/slop/next" && req.method === "GET") {
        const v = await visitor(req, env);
        const { results } = await env.DB.prepare(
          `SELECT i.id, i.file, i.alt, i.category FROM images i
           WHERE i.status='pooled' AND i.id NOT IN
             (SELECT image_id FROM votes WHERE visitor_id=?)
           ORDER BY RANDOM() LIMIT 1`).bind(v.id).all();
        const headers = { ...JSON_H };
        if (v.setCookie) headers["set-cookie"] = v.setCookie;
        if (!results.length) return Response.json({ done: true }, { headers });
        const tokens = await mintTokens(env, v.id, [results[0].id]);
        return Response.json({ image: { ...results[0], token: tokens[results[0].id] } }, { headers });
      }
      if (path === "/api/slop/vote" && req.method === "POST") {
        const body = await req.json().catch(() => ({}));
        if (body.website) return Response.json({ ok: true }); // honeypot: silent drop
        const v = await visitor(req, env);
        const { token, image_id, vote } = body;
        if (!token || !image_id || !["slop", "keeper"].includes(vote))
          return Response.json({ error: "bad vote" }, { status: 400 });
        // velocity brake: >30 votes in the last minute trips the gate
        const recent = await env.DB.prepare(
          "SELECT COUNT(*) AS n FROM votes WHERE visitor_id=? AND created_at > datetime('now','-1 minute')"
        ).bind(v.id).first();
        if (recent && recent.n > 30) {
          const ts = await env.DB.prepare("SELECT value FROM config WHERE key='turnstile_secret'").first();
          if (!ts || !body.turnstile_token)
            return Response.json({ error: "challenge_required" }, { status: 429 });
          const vr = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
            method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ secret: ts.value, response: body.turnstile_token }) });
          const vj = await vr.json();
          if (!vj.success) return Response.json({ error: "challenge_failed" }, { status: 403 });
        }
        const tok = await env.DB.prepare(
          "SELECT used FROM tokens WHERE token=? AND visitor_id=? AND image_id=?")
          .bind(token, v.id, image_id).first();
        if (!tok || tok.used) return Response.json({ error: "token_spent" }, { status: 409 });
        await env.DB.prepare("UPDATE tokens SET used=1 WHERE token=?").bind(token).run();
        const day = dayKey();
        try {
          await env.DB.prepare(
            "INSERT INTO votes (image_id, visitor_id, vote, mode, day) VALUES (?, ?, ?, ?, ?)")
            .bind(image_id, v.id, vote, body.mode === "daily" ? "daily" : "endless", day).run();
        } catch (e) {
          return Response.json({ error: "already_voted" }, { status: 409 });
        }
        const agg = await env.DB.prepare(
          "SELECT SUM(CASE WHEN vote='slop' THEN 1 ELSE 0 END) AS slop, " +
          "SUM(CASE WHEN vote='keeper' THEN 1 ELSE 0 END) AS keeper, COUNT(*) AS total " +
          "FROM votes WHERE image_id=?").bind(image_id).first();
        const mine = vote === "slop" ? agg.slop : agg.keeper;
        return Response.json({ ok: true, slop: agg.slop, keeper: agg.keeper, total: agg.total,
          pct_slop: Math.round(100 * agg.slop / agg.total),
          agree_pct: Math.round(100 * mine / agg.total) });
      }
      if (path === "/api/slop/boards" && req.method === "GET") {
        const row = await env.DB.prepare("SELECT json, computed_at FROM boards_cache WHERE key='boards'").first();
        if (row && Date.now() - row.computed_at < 3600e3)
          return Response.json(JSON.parse(row.json), { headers: JSON_H });
        const boards = await computeBoards(env);
        await env.DB.prepare("INSERT OR REPLACE INTO boards_cache (key, json, computed_at) VALUES ('boards', ?, ?)")
          .bind(JSON.stringify(boards), Date.now()).run();
        return Response.json(boards, { headers: JSON_H });
      }
      if (path === "/api/slop/config" && req.method === "GET") {
        const ts = await env.DB.prepare("SELECT value FROM config WHERE key='turnstile_sitekey'").first();
        return Response.json({ turnstile_sitekey: ts ? ts.value : null }, { headers: JSON_H });
      }
      return new Response("not found", { status: 404 });
    } catch (e) {
      return Response.json({ error: "server_error", detail: String(e).slice(0, 200) }, { status: 500 });
    }
  }
};
