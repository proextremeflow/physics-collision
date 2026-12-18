# Test report — 0.1 prototype

Date: 18 Dec 2026, 07:51 CET. Environment: cloud Linux, 2 vCPU, **no GPU, no VR headset**, Node 22.23.5, headless Chromium (software WebGL, SwiftShader).

| Layer | Command | Result |
| --- | --- | --- |
| Rules (Node) | `npm test` | 14/14 pass (2.7 s): ordinary physics at k=1, g/k² fall, car inertia, strike ∝ k, press vs strike on a safe door, grab/throw, anchor, momentum conservation, walking into a car, breaking, determinism, recorder, level stability, cup thrown at the crates |
| Build | `npm run build` | `dist/index.html`, 646 KiB, self-contained |
| Browser (desktop mode) | `tests/browser_test.py` | pass: clock ×60 HUD; red car 0.40 m in 2 s of player time; 7 strikes, 5 crates broken; cup back in world time at 117 m/s; anchored ball fell 0.46 m in 0.3 s; after time returns: 5 broken, 14 glass shards moving, 138 kJ; replay played and ended; eyes / behind-the-back toggle; no page errors |
| Dependencies | `npm audit` | 0 vulnerabilities |
| VR headset | — | **not run** (no headset in this environment); see `VR.md` for the first-run checklist |

Screenshots (software rendering, not representative of headset frame rate): `docs/screens/01-slow-street.jpg` … `06-third-person.jpg`.
