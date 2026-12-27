# CellarTracker notes search: project guide

A personal project. Type a vintage and wine name, get CellarTracker scores, tasting notes, an AI summary and a score chart.

- Live page and API: https://cellartracker-notes.jimmyteng.workers.dev
- Secrets are not in this file. Never ask for them in chat; they belong in Cloudflare and CloudCruise.

## How it works

1. A person searches on the page (GET serves it), or a program sends a POST with its own access token.
2. The Cloudflare Worker checks the token and rate limit, strips accents, and starts the CloudCruise workflow.
3. The CloudCruise workflow uses a saved CellarTracker login to request list.asp (search) and notes.asp (all notes), then parses the HTML with fixed rules. No browser, no AI.
4. The Worker adds an AI summary (Cloudflare Workers AI) and a score trend, then replies with JSON.

## API

POST https://cellartracker-notes.jimmyteng.workers.dev
Headers: Authorization: Bearer YOUR_TOKEN, Content-Type: application/json
Body: {"wine_query": "2019 Chateau Leoville Barton", "include_all_notes": false}

wine_query needs a 4-digit vintage and is at most 150 characters. A search with no clear match still returns HTTP 200, so check status: ok, not_found or ambiguous.
Errors: 400 bad input, 401 bad token, 429 rate limit, 502 lookup failed, 503 CellarTracker signed out, 504 too slow.

## Setup

- Cloudflare: Worker cellartracker-notes on a personal free account. Bindings: AI, SUMMARIES (KV), LIMITER (about 10 requests a minute per token).
- Worker secrets: CLOUDCRUISE_API_KEY, and CALLER_TOKENS, one JSON line such as {"token":"Name"}. Saving CALLER_TOKENS replaces the whole list.
- CloudCruise: workflow type "api", in a personal workspace. API workflows reject AI nodes, so the summary runs in the Worker.
- Commands: npm install, npm test. Once Cloudflare is connected to this repo, pushing to main deploys.
- workflow.json is a reference copy of the CloudCruise workflow. Editing it here does not change CloudCruise.

## Things to know

- Matching is strict: every word typed must be in the wine name, and the vintage must be the same. "Chateau" is ignored; "Domaine" is not. Typos and non-vintage wines fail.
- CellarTracker search returns nothing for accented text, so accents are removed first.
- The Worker depends on these workflow outputs: all_notes, notes_loaded, note_count, wine_id, matched_wine_name.
- Summaries are saved for up to 30 days, until a new note appears. They use up to 100 written notes.
- AI summaries are the first free limit reached: an estimated 40 to 140 new wines a day. After that, searches still work without a summary.
- A 503 means the CellarTracker login expired; run the separate login workflow in CloudCruise.
- Every search uses one CellarTracker account. Its terms on automated access have not been read.

## Ideas not built

Ignore "Domaine" when matching, label partial matches "Closest match", support non-vintage wines, save results for a day, add a daily cap per person.

Before pushing to main, run npm test. Never commit tokens, API keys or tokens.txt.
