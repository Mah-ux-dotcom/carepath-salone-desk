# CarePath Salone Desk

This is an agentic website that helps anyone in Sierra Leone find the nearest **working** health facility. It covers all 1,616 facilities in the Ministry of Health's official list. It is an entry to the Cognizant Open Agentic Web Challenge, 2027.

**Live:** https://mah-ux-dotcom.github.io/carepath-salone-desk/

## Why

Sierra Leone has 1,616 registered health facilities, but people usually find one by asking around. The official list, published by the Ministry of Health and GRID3 (CC BY 4.0), records where each facility is, what type it is and whether it is working. CarePath turns that list into answers that people and AI agents can use.

## How it is built

- **Facts come from code, not from a language model.**
  - The facility, the distance and the type always come from `core/` and the official dataset.
  - The AI only phrases the answer.
- **Danger signs come first.**
  - If a message mentions a danger sign, such as not breathing, fits or heavy bleeding, the first line of the reply is "Call 112 now".
- **The data is pinned.**
  - The app checks the dataset against a SHA-256 hash and refuses to start if it has been changed.
- **It works without a key.**
  - The search panel runs entirely in the browser with no API key.
  - An AI agent is optional: you bring your own key.

## What's in it

- **The page** (`index.html`, `js/`)
  - Type a town, community or district, or share your location.
  - Pick a facility type to get the nearest working facilities, with a map, distances and directions.
  - Danger words, such as "not breathing", show a "Call 112" alert.
  - Works without a key or an account.
- **The agent network** (`carepath_desk.hocon` → `carepath_desk.network.json`)
  - Two agents, built with the official `agentify-website` kit:
    - `carepath_desk`, the front agent, talks to the visitor.
    - `safety_triage` checks for danger signs, and it is the only agent that can. The desk must consult it before giving any directions.
  - The agents use five website actions, which are the page's own functions:

    | Action | Effect | What it does |
    | --- | --- | --- |
    | `check_danger_signs` | read | Called first for any health problem. If there is a danger sign, the reply starts with "call 112". |
    | `find_nearest_facilities` | write (the page view only) | Finds and shows the nearest working facilities. |
    | `search_facilities` | read | Looks up a named facility. |
    | `get_dataset_info` | read | Source, licence, hash, districts, facility types, and what the desk cannot do. |
    | `get_page_state` | read | What the page is showing now. |

- **Open to other agent sites** (`bridge/`)
  - Any agentic website can call this desk's network.
  - The four public reads are shared with every site (`"*"`), because the data is public under CC BY 4.0.
  - No writes are shared.
- **Bring your own key**
  - The assistant runs in the visitor's browser on their own AI key.
  - The site pays for nothing and stores nothing.

## Layout

```
index.html, styles.css, js/   the page (js/desk.js holds the rules, shared by the page and the bridge)
site-actions.js, site.js      the page's actions and the assistant mount
carepath_desk.hocon           the agent network (source of truth)
bridge/                       what other agent sites may call
core/                         shared engine: cleaning, nearest, search, danger signs
data/                         cleaned dataset + pinned SHA-256, built from data/source/
runtime/                      the agentic web browser runtime (unchanged copy)
tests/                        runtime + page tests with a scripted model (no AI calls)
```

## Run it

```bash
node tools/serve_site.mjs . --port 8080     # then open http://localhost:8080
```

## Test it

```bash
cd core && npm test && cd ..                 # engine, including the full dataset
node --test "tests/*.test.mjs"               # network, actions, page, bridge
# conformance check, with the official kit from github.com/cognizant-ai-labs/agentic-web:
node <agentic-web>/skills/agentify-website/scripts/build_network.mjs carepath_desk.hocon --manifest agent-manifest.json --check
```

## Credits

- `runtime/` is the agentic web browser runtime from [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web), under the Apache License 2.0 (`runtime/LICENSE.txt`). It is copied unchanged.

## Licence

- Code: MIT.
- Data: CC BY 4.0, from the MoHS and GRID3. See [DATA-NOTICE.md](DATA-NOTICE.md).
