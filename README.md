# Hauratrons Physics Collision VR

A VR game about **two physics in one world**, inspired by Adam Wiśniewski-Snerg's novel *Robot*. The player's clock runs *k* times faster than the world's. To the player the world is slow, heavy and full of inertia: cars crawl but cannot be stopped, rain hangs in the air, a cup thrown in fast time becomes a projectile when time returns.

> **Status (0.1, 18 Dec 2026):** playable prototype in the browser (desktop mode tested headless). **Not yet tested on a VR headset.** See [docs/TEST_REPORT.md](docs/TEST_REPORT.md).

## Play

```bash
npm install
npm run build        # dist/index.html, one self-contained file, no network access needed
npm run serve        # http://localhost:8080
```

- **Desktop:** open the page, click to capture the mouse. WASD, mouse look, left button strike, right button grab / release to throw, E/Q clock faster/slower, T time returns, P replay, V eyes / behind the back, F release with a time anchor, R restart, H help.
- **VR (WebXR):** Quest browser or a PC VR browser, button *Enter VR*. Grip grabs and throws, swing your hands to strike, left stick walks, right stick turns (snap 30°) and sets the clock, A returns time, B clock ×100, X restart, Y replay. Trigger held while letting go anchors the object in your time. See [docs/VR.md](docs/VR.md) for headset setup.

## How the two times work

| Seen by the player (clock ×k) | Because |
| --- | --- |
| The world falls with g/k² | world time runs dτ/k per player second |
| Objects feel k² heavier | acceleration in player time is a/k² |
| A strike hits like a hammer in the world's time | the hand moves at k·v in world time; impulse ∝ k |
| A long, slow press does almost nothing | human force for τ/k seconds of world time |
| A thrown cup enters the world k× faster | it keeps the hand's speed, measured in world time |
| An *anchored* object falls normally for you | it stays in your time (and falls with g·k² for the world) |

Details and formulas: [docs/PHYSICS.md](docs/PHYSICS.md). Game design: [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md). Plan: [docs/ROADMAP.md](docs/ROADMAP.md).

## Repository

| Path | Contents |
| --- | --- |
| `src/core/` | Engine-independent rules: `timeworld.js` (two cannon-es worlds, cross-domain impulses, friction, breaking, recorder), `scenario.js` (level data) |
| `src/game/` | three.js + WebXR client, desktop controls, HUD |
| `tests/` | `node --test` rules and level tests, `browser_test.py` (Playwright, headless Chromium) |
| `tools/` | single-file build (esbuild), local static server |
| `docs/` | design, physics, VR, roadmap, test report, screenshots |

## Tests

```bash
npm test                                             # 14 rule and level tests (Node 22)
CHROMIUM_PATH=/path/to/chrome python3 tests/browser_test.py   # desktop mode end to end
```

## Po polsku

Gra VR o dwóch fizykach w jednym świecie, na motywach „Robota” Adama Wiśniewskiego-Snerga. Twój zegar biegnie k razy szybciej: świat prawie stoi, samochody pełzną, ale mają ogromną bezwładność, deszcz wisi w powietrzu. Uderzenie przekazuje pęd proporcjonalny do k, długie pchanie prawie nic nie daje, rzucony kubek po powrocie czasu staje się pociskiem. Najpierw „rzeźbisz” zamrożony świat, potem przywracasz czas (T / przycisk A) i oglądasz skutki oraz powtórkę. Wersja 0.1 działa w przeglądarce; w goglach jeszcze nie była testowana.

## Third-party

three.js (MIT), cannon-es (MIT), esbuild (MIT, build only). Versions pinned in `package.json`. The novel *Robot* is only the inspiration; no text or material from it is used.
