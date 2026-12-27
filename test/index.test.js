import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { scoreTrend } from "../src/trend.js";
import { pickNotes } from "../src/summary.js";

let aiCalls = 0, ai = async () => ({ response: " Nice wine. " });
const store = new Map();
const env = (allowed = true) => ({
  AI: { run: async (m, input) => { aiCalls++; return ai(m, input); } },
  SUMMARIES: { get: async (k) => store.get(k) ?? null, put: async (k, v) => void store.set(k, v) },
  CLOUDCRUISE_API_KEY: "test-key", CALLER_TOKENS: '{"tok":"Sam"}',
  WORKFLOW_ID: "wf", VAULT_USER_ID: "vault", LIMITER: { limit: async () => ({ success: allowed }) },
});
let calls;
const mock = (polls, startStatus = 202) => {
  calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith("/run")) return Response.json({ session_id: "s1" }, { status: startStatus });
    return Response.json(polls.length > 1 ? polls.shift() : polls[0]);
  };
};
globalThis.setTimeout = ((real) => (fn) => real(fn, 0))(globalThis.setTimeout);
const call = (body, { token = "tok", method = "POST", e = env() } = {}) =>
  worker.fetch(new Request("https://x/", { method, headers: { Authorization: `Bearer ${token}` },
    body: method === "POST" ? JSON.stringify(body) : undefined }), e);
const good = { wine_query: "2019 Chateau Leoville Barton" };
const done = (data) => ({ status: "execution.success", data, input_variables: { CELLARTRACKER: "vault" } });

test("returns only wine data and fixes workflow and login", async () => {
  mock([{ status: "execution.start" }, done({ status: "ok", note_count: 87 })]);
  const res = await call({ ...good, CELLARTRACKER: "other", workflow_id: "other" });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: "ok", note_count: 87, summary: null, summary_notes_used: 0, written_notes: 0, score_trend: null });
  assert.deepEqual(JSON.parse(calls[0].init.body), { workflow_id: "wf",
    run_input_variables: { wine_query: good.wine_query, CELLARTRACKER: "vault" } });
  assert.equal(calls.length, 3);
});
test("bad tokens never reach CloudCruise", async () => {
  mock([done({})]);
  for (const token of ["nope", "", "constructor", "__proto__"]) assert.equal((await call(good, { token })).status, 401);
  assert.equal(calls.length, 0);
});
test("bad input, method and rate limit never reach CloudCruise", async () => {
  mock([done({})]);
  for (const b of [null, {}, { wine_query: 5 }, { wine_query: "Leoville" }, { wine_query: "2019 {{x}}" },
    { wine_query: "2019 <USER>" }, { wine_query: "2019 " + "a".repeat(200) }]) assert.equal((await call(b)).status, 400);
  assert.equal((await call(null, { method: "PUT" })).status, 405);
  assert.equal((await call(good, { e: env(false) })).status, 429);
  assert.equal(calls.length, 0);
});
test("signed out, failed, rejected and slow runs", async () => {
  mock([done({ status: "blocked" })]); assert.equal((await call(good)).status, 503);
  mock([{ status: "execution.failed", data: null }]); assert.equal((await call(good)).status, 502);
  mock([], 401); assert.equal((await call(good)).status, 502);
  mock([{ status: "execution.start" }]); assert.equal((await call(good)).status, 504);
});
const notes = (n) => Array.from({ length: n }, (_, i) => ({ tasting_date: "d" + i, score: 90, note_text: i % 5 === 4 ? null : "note " + i }));
const wineOf = (id, n) => done({ status: "ok", wine_id: id, matched_wine_name: "W", note_count: n, recent_notes: notes(n).slice(0, 10), all_notes: notes(n) });
test("adds a summary, saves it, and hides the full list unless asked", async () => {
  aiCalls = 0; mock([wineOf("1", 20)]);
  const a = await (await call(good)).json();
  assert.equal(a.summary, "Nice wine."); assert.equal(a.summary_notes_used, 16); assert.equal(a.written_notes, 16);
  assert.equal(a.recent_notes.length, 10); assert.equal("all_notes" in a, false);
  const b = await (await call({ ...good, include_all_notes: true })).json();
  assert.equal(b.all_notes.length, 20); assert.equal(aiCalls, 1);
});
test("AI failure still returns the notes and is not saved", async () => {
  const ok = ai; ai = async () => { throw new Error("allowance used up"); };
  mock([wineOf("2", 20)]); const res = await call(good); const d = await res.json(); ai = ok;
  assert.equal(res.status, 200); assert.equal(d.summary, null); assert.equal(d.recent_notes.length, 10);
  assert.equal((await (await call(good)).json()).summary, "Nice wine.");
});
test("too few written notes means no AI call", async () => {
  aiCalls = 0; mock([wineOf("3", 2)]); assert.equal((await (await call(good)).json()).summary, null); assert.equal(aiCalls, 0);
});
test("big wines: newest 60 plus 40 spread to the oldest, no repeats", () => {
  const all = notes(826), w = all.filter((n) => n.note_text), p = pickNotes(all);
  assert.equal(new Set(p).size, 100); assert.deepEqual(p.slice(0, 60), w.slice(0, 60)); assert.equal(p.at(-1), w.at(-1));
  assert.equal(new Set(pickNotes(notes(127))).size, 100);
});
test("serves the page without a token, and locks down scripts", async () => {
  mock([done({})]);
  const res = await call(null, { method: "GET", token: "" }), html = await res.text();
  assert.equal(res.status, 200); assert.match(res.headers.get("Content-Type"), /text\/html/);
  const nonce = /script-src 'nonce-([^']+)'/.exec(res.headers.get("Content-Security-Policy"))[1];
  assert.ok(html.includes('<script nonce="' + nonce + '">')); assert.equal(html.includes("NONCE"), false);
  for (const secret of ["test-key", "tok\"", "vault"]) assert.equal(html.includes(secret), false);
  assert.equal((await worker.fetch(new Request("https://x/other"), env())).status, 404);
  assert.equal(calls.length, 0);
});
test("accents and curly quotes are removed before searching", async () => {
  mock([done({ status: "not_found" })]);
  await call({ wine_query: "2020 Domaine Prieuré Roch Ladoix Le Cloud" });
  await call({ wine_query: "2011 Viña d’Œuf Größe Smørg" });
  const sent = calls.filter((c) => c.url.endsWith("/run")).map((c) => JSON.parse(c.init.body).run_input_variables.wine_query);
  assert.deepEqual(sent, ["2020 Domaine Prieure Roch Ladoix Le Cloud", "2011 Vina d'Oeuf Grosse Smorg"]);
});
test("score trend: yearly line across years, every score within one year, nothing for a couple", () => {
  const at = (year, scores) => scores.map((score, i) => ({ tasting_date: year + "-0" + (i + 1) + "-01", score }));
  const five = [90, 91, 92, 93, 95];
  const big = scoreTrend([...at(2026, five), ...at(2025, five), ...at(2024, five), ...at(2023, five), ...at(2022, [96]), { tasting_date: null, score: 80 }, { tasting_date: "2021-01-01", score: null }]);
  assert.equal(big.type, "yearly"); assert.deepEqual(big.points.map((p) => p.year), [2022, 2023, 2024, 2025, 2026]);
  assert.deepEqual(big.points[4], { year: 2026, average: 92.2, count: 5 });
  const small = scoreTrend([...at(2026, [90, 91]), ...at(2023, [94])]);
  assert.deepEqual(small, { type: "yearly", points: [{ year: 2023, average: 94, count: 1 }, { year: 2026, average: 90.5, count: 2 }] });
  const oneYear = scoreTrend(at(2026, five));
  assert.equal(oneYear.type, "scores"); assert.equal(oneYear.points.length, 5); assert.equal(oneYear.points[0].date, "2026-01-01");
  assert.equal(scoreTrend(at(2026, [90, 91])), null); assert.equal(scoreTrend(undefined), null);
});
