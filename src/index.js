// Runs one CloudCruise workflow (CellarTracker notes by name) and returns its result with an AI summary.
// Callers use their own token. The CloudCruise API key never leaves this Worker.

import { servePage } from "./page.js";
import { summarize } from "./summary.js";
import { scoreTrend } from "./trend.js";

const API = "https://api.cloudcruise.com";
const FINAL = ["execution.success", "execution.failed", "execution.stopped"];
const POLL_MS = 1000;
const MAX_POLLS = 25;

const reply = (status, body) => Response.json(body, { status });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default {
  async fetch(req, env) {
    if (req.method === "GET") {
      return new URL(req.url).pathname === "/" ? servePage() : reply(404, { error: "Not found" });
    }
    if (req.method !== "POST") return reply(405, { error: "Use POST" });

    const people = JSON.parse(env.CALLER_TOKENS); // { "<token>": "<name>" }
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer /, "");
    if (!token || !Object.hasOwn(people, token)) return reply(401, { error: "Unauthorized" });
    const person = people[token];

    const { success } = await env.LIMITER.limit({ key: token });
    if (!success) return reply(429, { error: "Too many requests. Try again in a minute." });

    const body = await req.json().catch(() => null);
    const wine = typeof body?.wine_query === "string" ? plainLetters(body.wine_query).trim() : "";
    // Brackets are refused because CloudCruise treats {{ }} and < > as placeholders.
    if (!/\b(19|20)\d{2}\b/.test(wine) || wine.length > 150 || /[{}<>]/.test(wine)) {
      return reply(400, {
        error: 'Send {"wine_query": "2019 Chateau Leoville Barton"}: a 4-digit vintage plus the wine name',
      });
    }

    try {
      return await runWorkflow(env, person, wine, body.include_all_notes === true);
    } catch (err) {
      console.error(person, err.message);
      return reply(502, { error: "The lookup failed" });
    }
  },
};

// CellarTracker's search finds nothing when the text has accents, so "Prieuré" becomes "Prieure".
const SPECIAL = { œ: "oe", Œ: "Oe", æ: "ae", Æ: "Ae", ø: "o", Ø: "O", ß: "ss", ł: "l", Ł: "L", "‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-" };
export function plainLetters(text) {
  return text.replace(/[œŒæÆøØßłŁ‘’“”–—]/g, (c) => SPECIAL[c]).normalize("NFD").replace(/\p{M}/gu, "");
}

async function runWorkflow(env, person, wine, includeAll) {
  const { session_id } = await cloudcruise(env, "/run", {
    method: "POST",
    body: JSON.stringify({
      workflow_id: env.WORKFLOW_ID,
      run_input_variables: { wine_query: wine, CELLARTRACKER: env.VAULT_USER_ID },
    }),
  });
  console.log(`${person} started ${session_id}`);

  for (let i = 0; i < MAX_POLLS; i++) {
    await sleep(POLL_MS);
    const run = await cloudcruise(env, `/run/${session_id}`);
    if (!FINAL.includes(run.status)) continue;
    if (run.status !== "execution.success" || !run.data) {
      throw new Error(`run ${session_id} ended as ${run.status}`);
    }
    if (run.data.status === "blocked") {
      console.error(`run ${session_id} blocked: CellarTracker login needs a refresh`);
      return reply(503, { error: "CellarTracker is signed out. Ask the owner to sign in again." });
    }
    // Only the wine data goes back, never the run's inputs or vault details.
    if (run.data.status !== "ok") return reply(200, run.data);
    const { all_notes, ...wineData } = run.data;
    const summary = await summarize(env, run.data);
    return reply(200, { ...wineData, ...summary, score_trend: scoreTrend(all_notes), ...(includeAll && { all_notes }) });
  }
  console.error(`run ${session_id} still going after ${MAX_POLLS} checks`);
  return reply(504, { error: "The lookup is taking too long. Try again later." });
}

async function cloudcruise(env, path, init = {}) {
  const res = await fetch(API + path, {
    ...init,
    headers: { "Content-Type": "application/json", "cc-key": env.CLOUDCRUISE_API_KEY },
  });
  if (!res.ok) throw new Error(`CloudCruise ${path} returned ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}
