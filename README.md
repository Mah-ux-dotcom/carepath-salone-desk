# CarePath Salone Desk

This is an agentic website that helps anyone in Sierra Leone find the nearest **working** health facility. It covers all 1,616 facilities in the Ministry of Health's official list. It is an entry to the Cognizant Open Agentic Web Challenge, 2027.

> Work in progress. This README grows as milestones land.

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

## Layout

```
core/     shared engine: cleaning, nearest, search, danger signs, tests
data/     cleaned dataset + pinned hash (built from the official CSV)
```

## Run the tests

```bash
cd core && npm test
```

## Licence

- Code: MIT.
- Data: CC BY 4.0, from the MoHS and GRID3. See [DATA-NOTICE.md](DATA-NOTICE.md).
