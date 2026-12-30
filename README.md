# CarePath Salone Desk

This is an agentic website that helps anyone in Sierra Leone find the nearest **working** health facility. It covers all 1,616 facilities in the Ministry of Health's official list. It is an entry to the Cognizant Open Agentic Web Challenge, 2027.

**Live:** https://mah-ux-dotcom.github.io/carepath-salone-desk/ · **Partner site (CarePath Field):** https://carepath-field-nfe4.onrender.com/

## Why

Sierra Leone has 1,616 registered health facilities, but people usually find one by asking around. The official list, published by the Ministry of Health and GRID3 (CC BY 4.0), records where each facility is, what type it is and whether it is working. CarePath turns that list into answers that people and AI agents can use.

## How it is built

- **Facts come from code, not from a language model.**
  - The facility, the distance and the type always come from `core/` and the official dataset.
  - The AI only phrases the answer.
- **Danger signs come first.**
  - If a message mentions a danger sign in English or common Krio, such as "not breathing", "fit de ketch am" or "i fɔdɔm", the first line of the reply is "Call 112 now".
- **The data is pinned.**
  - The app checks the dataset against a SHA-256 hash and refuses to start if it has been changed.
- **It works without a key.**
  - The search panel runs entirely in the browser with no API key.
  - An AI agent is optional: you bring your own key.

## Built for Sierra Leone, ready for other countries

Everything country-specific (emergency number, towns, facility types, local-language danger words, data credit) lives in one country profile. Tests run the engine on a made-up second country to prove that no Sierra Leone fact is hard-coded. GRID3 publishes the same kind of open facility list for many countries. See [COUNTRIES.md](COUNTRIES.md) for how to add one.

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

## Linked site: CarePath Field

[`field/`](field/) is a second agentic website, published on its own origin at `https://carepath-field-nfe4.onrender.com`. It's a visit log and danger-sign checklist for **community health workers**, and its assistant **calls this Desk** as a partner network.

- **What it does:**
  - Field checks WHO danger signs with its own code (IMCI for children; WHO danger signs in pregnancy).
  - It saves visits in the health worker's browser, with no names, and exports a CSV for the monthly report.
  - To decide where to refer, its agent calls `https://mah-ux-dotcom.github.io/carepath-salone-desk/carepath_desk`.
- **Consent first:** before contacting the Desk, the visitor sees a card with the Desk's name, its host and the request text, for example "Nearest hospital to Kasse". Nothing is sent until they choose Allow. **Always allow** skips the card for that host until the page is reloaded.
- **What a request contains:** the place and the type of facility only. The assistant is told never to include names or phone numbers. The runtime doesn't filter requests itself, so the visitor checks the card.
- **Where it runs:** the Desk's network runs in the health worker's browser, on their own key. It gets only the four reads this Desk shares through `bridge/` (danger signs, nearest facilities, search, dataset info), and none of Field's actions. A call costs more tokens than the card's estimate.
- **Tests:** `field/tests/field.test.mjs` runs both sites' real networks. It checks that Field finds the danger sign, shows exactly one card, contacts the Desk only after Allow, and that the Desk answers from the official data. It also checks that declining means the Desk is never contacted.
- **Deploy:** `render.yaml` publishes `field/` as a free static site.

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
field/                        CarePath Field, the partner site that calls this Desk (own network, runtime, tests)
```

## Run it

```bash
node tools/serve_site.mjs . --port 8080     # then open http://localhost:8080
```

## Test it

```bash
cd core && npm test && cd ..                 # engine, including the full dataset
node --test "tests/*.test.mjs"               # network, actions, page, bridge
node --test field/tests/field.test.mjs       # Field + a full cross-site call to the Desk
# conformance check, with the official kit from github.com/cognizant-ai-labs/agentic-web:
node <agentic-web>/skills/agentify-website/scripts/build_network.mjs carepath_desk.hocon --manifest agent-manifest.json --check
```

## Credits

- `runtime/` is the agentic web browser runtime from [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web), under the Apache License 2.0 (`runtime/LICENSE.txt`). It is copied unchanged.

## Licence

- Code: MIT.
- Data: CC BY 4.0, from the MoHS and GRID3. See [DATA-NOTICE.md](DATA-NOTICE.md).
