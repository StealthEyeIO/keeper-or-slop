// Keeper or Slop — game client. Daily 20 + Endless, verdict grid, streak.
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var CFG = window.SLOP_CONFIG || {};
  var gameEl = $("game"), imgEl = $("slop-img"), progEl = $("slop-progress"),
      revealEl = $("slop-reveal"), btnK = $("btn-keeper"), btnS = $("btn-slop"),
      completeEl = $("complete");
  var state = { mode: null, daily: null, idx: 0, current: null, calls: [], busy: false,
                endlessDone: false, tsToken: null, tsKey: null };
  var LS = { streak: "slop.streak", ever: "slop.everDone" };

  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function todayKey() {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
  }
  function yesterdayKey() {
    var d = new Date(Date.now() - 864e5);
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);
  }
  function dayBeforeKey() {
    var d = new Date(Date.now() - 2 * 864e5);
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);
  }
  function preload(file) { var i = new Image(); i.src = file; }

  function setButtons(on) { btnK.disabled = !on; btnS.disabled = !on; }

  function showImage(item, label) {
    state.current = item;
    imgEl.src = item.file;
    imgEl.alt = item.alt || "";
    progEl.textContent = label;
    revealEl.hidden = true;
    revealEl.innerHTML = "";
    setButtons(true);
    btnK.focus({ preventScroll: true });
  }

  function revealText(vote, r) {
    var mine = vote === "slop" ? r.pct_slop : 100 - r.pct_slop;
    var said = vote === "slop" ? "SLOP" : "KEEPER";
    if (mine <= 10) {
      var line = vote === "keeper"
        ? "You were the " + mine + "% who saved this one."
        : "You were the " + mine + "% who buried this one.";
      return "<span class='big'>" + line + "</span><br>" + r.total + " votes · the split: " +
        r.pct_slop + "% slop / " + (100 - r.pct_slop) + "% keeper";
    }
    if (mine < 50) {
      return "<span class='big'>You said " + said + " — against the crowd.</span><br>Only " +
        mine + "% agree with you · " + r.total + " votes";
    }
    return "<span class='big'>You said " + said + " · " + mine + "% agree with you</span><br>" +
      r.total + " votes · the split: " + r.pct_slop + "% slop / " + (100 - r.pct_slop) + "% keeper";
  }

  function castVote(vote) {
    if (state.busy || !state.current) return;
    state.busy = true;
    setButtons(false);
    var item = state.current;
    var body = { token: item.token, image_id: item.id, vote: vote, mode: state.mode, website: "" };
    if (state.tsToken) body.turnstile_token = state.tsToken;
    fetch("/api/slop/vote", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify(body) }).then(function (r) {
        return r.json().then(function (j) { return { status: r.status, j: j }; });
      }).then(function (res) {
        state.busy = false;
        if (res.status === 429 && res.j.error === "challenge_required") { loadTurnstile(item, vote); return; }
        if (!res.j.ok) { progEl.textContent = "That call did not land — the pile is still here. Try the next one."; advance(); return; }
        if (state.mode === "daily") {
          state.calls.push(vote);
          lsSet("slop.calls." + state.daily.day, state.calls);
        }
        revealEl.innerHTML = revealText(vote, res.j) +
          "<br><button class='slop-next' id='btn-next' type='button'>NEXT →</button>";
        revealEl.hidden = false;
        $("btn-next").addEventListener("click", advance);
        $("btn-next").focus({ preventScroll: true });
        preloadNext();
      }).catch(function () {
        state.busy = false;
        progEl.textContent = "The call could not be sent. Check your connection and vote again.";
        setButtons(true);
      });
  }

  function loadTurnstile(item, vote) {
    progEl.textContent = "One quick check, then your call lands.";
    fetch("/api/slop/config").then(function (r) { return r.json(); }).then(function (cfg) {
      if (!cfg.turnstile_sitekey) { progEl.textContent = "Too many calls at once — give it a minute."; return; }
      state.tsKey = cfg.turnstile_sitekey;
      var s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
      s.async = true;
      s.onload = function () {
        window.turnstile.render("#ts-slot", { sitekey: state.tsKey, callback: function (tok) {
          state.tsToken = tok; state.current = item; castVote(vote);
        } });
      };
      document.head.appendChild(s);
    });
  }

  function preloadNext() {
    if (state.mode === "daily" && state.daily) {
      var imgs = state.daily.images;
      for (var k = 1; k <= 2; k++) {
        var n = imgs[state.idx + k];
        if (n && !n.judged) preload(n.file);
      }
    }
  }

  function advance() {
    if (state.mode === "daily") {
      var imgs = state.daily.images;
      state.idx++;
      while (state.idx < imgs.length && imgs[state.idx].judged) state.idx++;
      if (state.idx >= imgs.length) { finishDaily(); return; }
      var shown = Math.max(state.daily.done || 0, countCalls()) + 1;
      showImage(imgs[state.idx], "DAILY 20 · " + shown + " OF 20");
      preloadNext();
    } else {
      fetch("/api/slop/next").then(function (r) { return r.json(); }).then(function (j) {
        if (j.done) { progEl.textContent = "You have judged the whole pile. The boards keep the record."; setButtons(false); return; }
        showImage(j.image, "ENDLESS · THE WHOLE PILE");
      });
    }
  }

  function countCalls() { return state.calls.length; }

  function startDaily() {
    fetch("/api/slop/daily").then(function (r) { return r.json(); }).then(function (j) {
      state.mode = "daily";
      state.daily = j;
      state.calls = lsGet("slop.calls." + j.day, []);
      gameEl.hidden = false;
      completeEl.hidden = true;
      state.idx = 0;
      var imgs = j.images;
      while (state.idx < imgs.length && imgs[state.idx].judged) state.idx++;
      if (state.idx >= imgs.length) { finishDaily(); return; }
      showImage(imgs[state.idx], "DAILY 20 · " + (j.done + 1) + " OF 20");
      preloadNext();
    }).catch(function () { progEl.textContent = "The pile could not be loaded. Refresh and try again."; gameEl.hidden = false; });
  }

  function startEndless() {
    if (!lsGet(LS.ever, false)) {
      $("endless-state").textContent = "Finish a Daily 20 first — it takes two minutes, and it starts your streak.";
      return;
    }
    state.mode = "endless";
    gameEl.hidden = false;
    completeEl.hidden = true;
    state.idx = 0;
    advance();
  }

  /* Share grid: spoiler-free — verdict squares only, never which images
     they were. Day number counts from the configured epoch (CFG.epoch,
     the game's launch date) against the server's day string; with no
     epoch configured it stays at 1. */
  var EPOCH = CFG.epoch || null;
  function dayNumber() {
    if (!EPOCH || !state.daily || !state.daily.day) return 1;
    var a = Date.parse(EPOCH + "T00:00:00Z"), b = Date.parse(state.daily.day + "T00:00:00Z");
    return Math.max(1, Math.round((b - a) / 864e5) + 1);
  }
  function gridRows(calls) {
    var cells = calls.map(function (c) { return c === "slop" ? "🟫" : "🟩"; }), rows = [];
    for (var i = 0; i < cells.length; i += 5) rows.push(cells.slice(i, i + 5).join(""));
    return rows.join("\n");
  }
  function finishDaily() {
    gameEl.hidden = true;
    completeEl.hidden = false;
    lsSet(LS.ever, true);
    var calls = state.calls;
    var slops = calls.filter(function (c) { return c === "slop"; }).length;
    var grid = calls.map(function (c) { return c === "slop" ? "🟫" : "🟩"; }).join("");
    $("verdict-grid").textContent = grid;
    $("complete-stats").textContent = "You called " + slops + " of 20 slop. The crowd's splits are on the boards.";
    var streak = bumpStreak();
    var share = "Keeper or Slop #" + dayNumber() + "\n" + gridRows(calls) + "\n" +
      slops + "/20 called slop" + (streak.count > 0 ? " · streak day " + streak.count : "") +
      "\n" + (CFG.shareUrl || location.href);
    $("copy-grid").onclick = function () {
      if (navigator.clipboard) navigator.clipboard.writeText(share);
      $("copy-grid").textContent = "COPIED — PASTE IT ANYWHERE";
    };
    var sx = $("share-x"), sf = $("share-fb");
    if (sx) sx.href = "https://twitter.com/intent/tweet?text=" + encodeURIComponent(share);
    if (sf) sf.href = "https://www.facebook.com/sharer/sharer.php?u=" +
      encodeURIComponent(CFG.shareUrl || location.href) + "&quote=" + encodeURIComponent(share);
    $("streak-line").textContent = "Streak: " + streak.count + " day" + (streak.count === 1 ? "" : "s") +
      (streak.froze ? " · a freeze covered yesterday" : "") +
      (streak.freezeHeld ? " · one freeze in hand" : " · this month's freeze is spent");
    $("endless-state").textContent = "Unlocked. The whole pile, your order.";
  }

  function bumpStreak() {
    var s = lsGet(LS.streak, { count: 0, last: "", freezeMonth: "" });
    var today = todayKey(), month = today.slice(0, 7);
    var freezeHeld = s.freezeMonth !== month;
    var froze = false;
    if (s.last === today) { /* already counted */ }
    else if (s.last === yesterdayKey()) { s.count += 1; }
    else if (s.last === dayBeforeKey() && freezeHeld) { s.count += 1; froze = true; s.freezeMonth = month; freezeHeld = false; }
    else { s.count = 1; }
    s.last = today;
    lsSet(LS.streak, s);
    return { count: s.count, froze: froze, freezeHeld: freezeHeld };
  }

  btnK.addEventListener("click", function () { castVote("keeper"); });
  btnS.addEventListener("click", function () { castVote("slop"); });
  document.addEventListener("keydown", function (e) {
    if (gameEl.hidden || state.busy) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (!revealEl.hidden) { if (e.key === "Enter" || e.key === " ") { var n = $("btn-next"); if (n) { e.preventDefault(); n.click(); } } return; }
    if (e.key === "k" || e.key === "K" || e.key === "ArrowLeft") castVote("keeper");
    if (e.key === "s" || e.key === "S" || e.key === "ArrowRight") castVote("slop");
  });
  $("mode-daily").addEventListener("click", startDaily);
  $("mode-endless").addEventListener("click", startEndless);
  if (lsGet(LS.ever, false)) $("endless-state").textContent = "Unlocked. The whole pile, your order.";
})();
