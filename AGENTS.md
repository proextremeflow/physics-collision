# Instructions for agents (Hauratrons Physics Collision VR)

- Read `README.md`, `docs/PHYSICS.md` and `docs/ROADMAP.md` first. Docs are the source of truth; record unclear requirements in `docs/ROADMAP.md` under *Open questions* instead of inventing them.
- Work on feature branches; never push to `main`, never merge, deploy or publish without the owner's approval. No new repositories, no visibility changes, nothing that costs money.
- Rules of the two times belong in `src/core` (no three.js, no DOM). Rendering and input belong in `src/game`. Keep `src/core` portable so it can be ported to Unreal Engine later.
- Every rule change needs a test in `tests/*.test.js`; run `npm test` and, after client changes, `npm run build` and `tests/browser_test.py`. Report results separately for Node, browser and VR headset; never call VR tested without a headset run.
- Docs and code in English; in-game text in Polish.
- Never commit `node_modules/`, `dist/`, secrets or `.env` files. Keep dependency versions pinned.
