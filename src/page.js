// The search page. Text from CellarTracker and the AI is only ever inserted as text, never as HTML.

export function servePage() {
  const nonce = crypto.randomUUID();
  return new Response(HTML.replaceAll("NONCE", nonce), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src data:; ` +
        "connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex",
    },
  });
}

const HTML = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tasting notes</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%237a1f3d'/%3E%3Cpath d='M10 6h12c0 8-2 11-5 11.8V24h4v2H11v-2h4v-6.200C12 17 10 14 10 6z' fill='white'/%3E%3C/svg%3E">
<style nonce="NONCE">
:root { color-scheme: light dark; --bg:#fbfaf9; --ink:#211c1e; --soft:#6d6468; --line:#e3dddf; --wine:#7a1f3d; --on-wine:#fff; --field:#fff; --bad:#a3261b; }
@media (prefers-color-scheme: dark) { :root { --bg:#171315; --ink:#efe9eb; --soft:#a89ea2; --line:#3a3236; --wine:#e08aa6; --on-wine:#2a0d17; --field:#211b1e; --bad:#ff9a8c; } }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
body { margin:0; background:var(--bg); color:var(--ink); font:16px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif; }
main { max-width: 680px; margin: 0 auto; padding: 40px 20px 72px; }
h1 { font-size: 1.15rem; margin: 0 0 16px; }
h2 { font: 600 1.75rem/1.2 Georgia, "Times New Roman", serif; margin: 0; text-wrap: balance; }
h3 { font-size: 1rem; margin: 36px 0 4px; }
label { display:block; font-weight:600; margin-bottom:6px; }
.row { display:flex; gap:8px; }
input { flex:1; min-width:0; font:inherit; color:inherit; background:var(--field); border:1px solid var(--line); border-radius:8px; padding:11px 13px; }
button { font:inherit; cursor:pointer; }
.main-btn { font-weight:600; color:var(--on-wine); background:var(--wine); border:0; border-radius:8px; padding:11px 18px; }
.main-btn:disabled { opacity:.55; cursor:default; }
.link { background:none; border:0; padding:4px 0; color:var(--wine); text-decoration:underline; text-underline-offset:3px; text-align:left; }
:focus-visible { outline:2px solid var(--wine); outline-offset:2px; }
a { color:var(--wine); text-underline-offset:3px; }
.hint, .soft { color:var(--soft); font-size:.9rem; }
.hint { margin:8px 0 0; }
#message { margin-top:28px; }
#message.bad { color:var(--bad); }
#result { margin-top:36px; }
.scores { display:flex; flex-wrap:wrap; gap:8px 32px; margin:18px 0 24px; padding:0; }
.scores div { display:flex; flex-direction:column-reverse; }
.scores dt { color:var(--soft); font-size:.9rem; }
.scores dd { margin:0; font-size:1.6rem; font-weight:600; line-height:1.2; font-variant-numeric:tabular-nums; }
.summary { font-size:1.08rem; line-height:1.65; margin:0 0 6px; }
#readout { margin:0 0 4px; min-height:1.55em; }
.chart svg { display:block; width:100%; touch-action:pan-y; }
.chart text { font-size:12px; fill:var(--soft); }
ol, ul { list-style:none; margin:0; padding:0; }
ol li { display:grid; grid-template-columns:44px 1fr; gap:0 12px; padding:16px 0; border-bottom:1px solid var(--line); }
ol li:last-child { border-bottom:0; }
.pts { font-weight:600; font-size:1.1rem; font-variant-numeric:tabular-nums; }
.note { margin:4px 0 0; white-space:pre-line; overflow-wrap:anywhere; }
footer { margin-top:44px; padding-top:14px; border-top:1px solid var(--line); }
@media (max-width:480px) { main { padding-top:24px; } h2 { font-size:1.45rem; } }
</style>
</head>
<body>
<main>
  <h1>Tasting notes</h1>

  <form id="token-form" hidden>
    <label for="token">Your access token</label>
    <div class="row">
      <input id="token" type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false" required>
      <button class="main-btn">Save</button>
    </div>
    <p class="hint">You only need to do this once. It is saved in this browser.</p>
  </form>

  <form id="search-form" hidden>
    <label for="wine">Vintage and wine name</label>
    <div class="row">
      <input id="wine" type="search" placeholder="2019 Chateau Leoville Barton" maxlength="150" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="search" required>
      <button class="main-btn" id="go">Search</button>
    </div>
  </form>

  <div id="message" role="status" hidden></div>
  <article id="result" hidden></article>
  <footer id="footer" hidden><button class="link" id="forget">Remove my token from this browser</button></footer>
</main>
<script nonce="NONCE">
(function () {
  "use strict";
  var KEY = "cellartracker-token";
  var $ = function (id) { return document.getElementById(id); };
  var memory = null; // used when the browser blocks saving
  function getToken() { try { return localStorage.getItem(KEY) || memory; } catch (e) { return memory; } }
  function setToken(t) { memory = t; try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch (e) {} }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function say(text, bad) {
    $("message").hidden = !text;
    $("message").className = bad ? "bad" : "";
    $("message").textContent = text || "";
  }
  function show() {
    var has = !!getToken();
    $("token-form").hidden = has;
    $("search-form").hidden = !has;
    $("footer").hidden = !has;
    $(has ? "wine" : "token").focus();
  }
  function day(iso) {
    var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
    return p ? new Date(+p[1], p[2] - 1, +p[3]).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "No date";
  }

  function svg(parent, tag, attrs, text) {
    var n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text !== undefined) n.textContent = text;
    if (parent) parent.append(n);
    return n;
  }

  // Draws the score trend. Returns a function that redraws it at the current width.
  function addTrend(box, d) {
    var trend = d.score_trend, yearly = trend.type === "yearly", avg = d.community_average_score;
    var P = trend.points.map(function (p) {
      if (yearly) return { x: p.year, v: p.average, thin: p.count < 5, l: p.year + ": " + p.average.toFixed(1) + " average from " + p.count + (p.count === 1 ? " score" : " scores") };
      var a = p.date.split("-"), t = new Date(+a[0], a[1] - 1, +a[2], 12);
      return { x: +a[0] + (t - new Date(+a[0], 0, 1)) / 31622400000, v: p.score, l: day(p.date) + ": " + p.score + " points" };
    });
    var values = P.map(function (p) { return p.v; });
    if (!yearly && avg) values.push(avg);
    var lo = Math.floor(Math.min.apply(null, values)) - 1, hi = Math.min(100, Math.ceil(Math.max.apply(null, values)) + 1);
    var x0 = yearly ? P[0].x : Math.floor(P[0].x), x1 = yearly ? P[P.length - 1].x : Math.floor(P[P.length - 1].x) + 1;
    var rest = yearly ? P[P.length - 1].l : "Hover or tap a point for details";

    box.append(el("h3", "", yearly ? "Average score by year" : "Every score so far"));
    var readout = el("p", "", rest), chart = el("div", "chart");
    readout.id = "readout";
    box.append(readout, chart, el("p", "hint",
      (yearly ? (P.some(function (p) { return p.thin; }) ? "Hollow points have fewer than 5 scores. " : "") : avg ? "Dashed line: community score, " + avg + ". " : "") +
      "The scale is zoomed in to " + lo + "–" + hi + "."));

    return function draw() {
      var W = Math.max(260, chart.clientWidth), H = 220, L = 32, R = 14, T = 12, B = 26;
      var X = function (v) { return L + 12 + (v - x0) / (x1 - x0) * (W - L - R - 24); };
      var Y = function (v) { return T + (hi - v) / (hi - lo) * (H - T - B); };
      var s = svg(null, "svg", { viewBox: "0 0 " + W + " " + H, height: H, role: "img", "aria-label": P.map(function (p) { return p.l; }).join("; ") });
      var gap = hi - lo <= 12 ? 2 : hi - lo <= 30 ? 5 : 10;
      for (var v = gap === 2 ? lo : Math.ceil(lo / gap) * gap; v <= hi; v += gap) {
        svg(s, "line", { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: "var(--line)" });
        svg(s, "text", { x: L - 8, y: Y(v) + 4, "text-anchor": "end" }, v);
      }
      var skip = Math.max(1, Math.ceil((x1 - x0) / ((W - L) / 62)));
      for (var y = yearly ? x1 : x1 - 1; y >= x0; y -= skip) svg(s, "text", { x: X(yearly ? y : y + 0.5), y: H - 6, "text-anchor": "middle" }, y);
      if (yearly) {
        for (var i = 1; i < P.length; i++) svg(s, "line", { x1: X(P[i - 1].x), y1: Y(P[i - 1].v), x2: X(P[i].x), y2: Y(P[i].v), stroke: "var(--wine)", "stroke-width": 2, "stroke-linecap": "round", opacity: P[i].thin || P[i - 1].thin ? 0.3 : 1 });
      } else if (avg) {
        svg(s, "line", { x1: L, x2: W - R, y1: Y(avg), y2: Y(avg), stroke: "var(--soft)", "stroke-width": 1.5, "stroke-dasharray": "6 4" });
      }
      var dots = P.map(function (p) {
        return svg(s, "circle", { cx: X(p.x), cy: Y(p.v), r: 4, fill: p.thin ? "var(--bg)" : "var(--wine)", stroke: p.thin ? "var(--wine)" : "var(--bg)", "stroke-width": p.thin ? 1.5 : 2 });
      });
      function pick(e) {
        var b = s.getBoundingClientRect(), k = W / b.width, mx = (e.clientX - b.left) * k, my = (e.clientY - b.top) * k, z = 0, best = Infinity;
        P.forEach(function (p, i) { var dist = yearly ? Math.abs(X(p.x) - mx) : Math.hypot(X(p.x) - mx, Y(p.v) - my); if (dist < best) { best = dist; z = i; } });
        dots.forEach(function (c, i) { c.setAttribute("r", i === z ? 6 : 4); });
        readout.textContent = P[z].l;
      }
      s.addEventListener("pointermove", pick);
      s.addEventListener("pointerdown", pick);
      s.addEventListener("pointerleave", function (e) {
        if (e.pointerType === "touch") return; // keep the tapped point's details on phones
        dots.forEach(function (c) { c.setAttribute("r", 4); }); readout.textContent = rest;
      });
      chart.replaceChildren(s);
    };
  }

  var redraw = null;
  window.addEventListener("resize", function () { if (redraw) redraw(); });

  function showWine(d) {
    var box = $("result");
    box.append(el("h2", "", d.matched_wine_name));

    var scores = el("dl", "scores");
    [["Community score", d.community_average_score], ["Newest 10 average", d.recent_average_score], ["Notes", d.note_count]].forEach(function (s) {
      if (s[1] === null || s[1] === undefined) return;
      var g = el("div"); g.append(el("dt", "", s[0]), el("dd", "", s[1].toLocaleString())); scores.append(g);
    });
    box.append(scores);

    if (d.summary) {
      box.append(el("p", "summary", d.summary));
      var used = d.summary_notes_used, all = d.written_notes;
      box.append(el("p", "soft", "AI summary of " + (used < all ? used + " of the " + all + " written notes, from newest to oldest." : "all " + all + " written notes.")));
    } else {
      box.append(el("p", "soft", d.written_notes < 3 ? "Not enough written notes for a summary." : "The summary isn't available right now. The notes are below."));
    }
    if (/^https:\/\/www\.cellartracker\.com\//.test(d.wine_url || "")) {
      var a = el("a", "", "See it on CellarTracker"); a.href = d.wine_url; a.target = "_blank"; a.rel = "noopener noreferrer"; box.append(a);
    }

    redraw = d.score_trend ? addTrend(box, d) : null;

    var notes = d.recent_notes || [];
    if (notes.length) {
      box.append(el("h3", "", "Newest notes"));
      var list = el("ol");
      notes.forEach(function (n) {
        var li = el("li"), body = el("div");
        body.append(el("div", "soft", day(n.tasting_date) + (n.author ? ", " + n.author : "")));
        body.append(el("p", n.note_text ? "note" : "note soft", n.note_text || "Score only"));
        li.append(el("div", "pts", n.score === null || n.score === undefined ? "–" : n.score), body);
        list.append(li);
      });
      box.append(list);
    }
    box.hidden = false;
    if (redraw) redraw(); // needs the visible width
  }

  function showChoices(d) {
    var names = (d.closest_candidates || []).map(function (c) { return c.name; }).filter(Boolean);
    say(d.status === "ambiguous" ? "More than one wine matches. Pick one:" : names.length ? "No exact match. Did you mean:" : "No wine found. Check the vintage and spelling.");
    if (!names.length) return;
    var list = el("ul");
    names.forEach(function (name) {
      var li = el("li"), b = el("button", "link", name);
      b.type = "button";
      b.onclick = function () { $("wine").value = name; search(name); };
      li.append(b); list.append(li);
    });
    $("message").append(list);
  }

  var busy = false;
  async function search(wine) {
    if (busy) return;
    if (!/\b(19|20)\d{2}\b/.test(wine)) { say("Add the 4-digit vintage, such as 2019.", true); return; }
    if (/[{}<>]/.test(wine)) { say("Remove the brackets from the wine name.", true); return; }
    busy = true; $("go").disabled = true;
    $("result").hidden = true; $("result").replaceChildren();
    say("Getting the notes…");
    var later = setTimeout(function () { say("Reading the notes. New wines take about 10 seconds…"); }, 4000);
    try {
      var res = await fetch("/", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + getToken() },
        body: JSON.stringify({ wine_query: wine })
      });
      var d = await res.json().catch(function () { return {}; });
      clearTimeout(later);
      if (res.status === 401) { setToken(null); show(); say("That token didn't work. Check it and enter it again.", true); }
      else if (!res.ok) say(d.error || "Something went wrong. Try again.", true);
      else if (d.status === "ok") { say(""); showWine(d); }
      else showChoices(d);
    } catch (e) {
      say("Couldn't connect. Check your internet and try again.", true);
    } finally {
      clearTimeout(later); busy = false; $("go").disabled = false;
    }
  }

  $("token-form").onsubmit = function (e) {
    e.preventDefault();
    var t = $("token").value.trim();
    if (!/^[\x21-\x7e]+$/.test(t)) { say("Paste only the token, with no spaces.", true); return; }
    setToken(t); $("token").value = ""; say(""); show();
  };
  $("search-form").onsubmit = function (e) { e.preventDefault(); search($("wine").value.trim()); };
  $("forget").onclick = function () { setToken(null); $("result").hidden = true; $("result").replaceChildren(); say(""); show(); };
  show();
})();
</script>
</body>
</html>`;
