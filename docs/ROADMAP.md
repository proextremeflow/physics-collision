# Roadmap

## 0.1 — prototype (this branch)
- [x] Two time domains with cross-domain impulses, press cap, grab/throw/anchor, friction, breaking, recorder (Node tests)
- [x] Level 1 "Ulica Snerga" (traffic, crates, café table, glass, safe, rain)
- [x] three.js WebXR client, desktop controls, eyes / behind-the-back view, HUD, wrist panel, replay, slowed sounds
- [x] Single-file build, headless browser test
- [ ] First run on a headset (owner)

## 0.2 — feel
- Haptics scaled with world impulse; hand sphere offsets per controller model
- Time-ramp effect (sound and colour), clock dial on the wrist
- Replay timeline scrubber, slow-motion and free camera in the replay
- Goals and score: "open the safe with less than 1 s of contact", "stop the red car", "make the stack fall onto the barrels"
- Performance budget for Quest (draw calls, shadow size), measured on the device

## 0.3 — content
- Second level (warehouse with shelves and a forklift), third (building site with a crane load hanging in slow time)
- Better breaking (Voronoi shards), deforming car body
- Spectator mode: fixed street camera watching the replay of your avatar (a comfortable "third person" for VR)

## Later
- Unreal Engine 5 client using a port of `src/core` (C++), Chaos physics for rendering-side debris
- Two players with different clocks (networked)

## Open questions
- License for the public repository (none chosen yet).
- Target headset(s) and whether a native (UE/OpenXR) build is wanted before the web version is tested.
- Game name in Polish for the store page.
