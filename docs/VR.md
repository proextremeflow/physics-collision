# Running in VR

**Status: not yet tested on a headset** (18 Dec 2026). The WebXR code paths (session, controllers, thumbsticks, grip, buttons, wrist panel) are written against the WebXR Gamepads Module but have only been exercised in the desktop browser, where WebXR is unavailable.

## Meta Quest (standalone)

1. On a PC: `npm install && npm run build && npm run serve` (serves `http://localhost:8080`).
2. Connect the Quest by USB with developer mode on, then `adb reverse tcp:8080 tcp:8080`.
3. In the Quest browser open `http://localhost:8080`, press **Enter VR**.

WebXR requires a secure context; `localhost` through `adb reverse` counts as one. For Wi-Fi without a cable, serve over HTTPS (for example a reverse proxy with a local certificate).

## PC VR (SteamVR / Oculus Link)

Open `http://localhost:8080` in a Chromium browser with WebXR support while the headset runtime is active, press **Enter VR**.

## Controls

| Controller | Action |
| --- | --- |
| Grip | grab; let go to throw (trigger held while letting go: anchor in your time) |
| Hands | strike by swinging; resting a hand against something is a press |
| Left stick | walk, relative to where you look |
| Right stick left/right | snap turn 30° |
| Right stick up/down | clock faster / slower |
| A | time returns (×1) |
| B | clock ×100 |
| X | restart the street |
| Y | replay of the last 10 s |

## Comfort

Smooth locomotion at 1.6 m/s, snap turning, no camera motion that the head does not make. No third-person view in VR yet (see GAME_DESIGN.md).

## To check on the first headset run

Controller grip positions and hand sphere offsets, stick axes on Quest 2/3/Pro, frame rate with shadows (target 72/90 Hz; lower shadow map size if needed), wrist panel readability, sound start (needs a first click or trigger).
