// Hauratrons Physics Collision VR: rendering, VR and desktop controls on top of TimeWorld.
// The rules of the two times live in src/core; this file shows them and feeds the player's
// hands, body and buttons into them.
import * as THREE from 'three';
import { VRButton } from 'three/examples/jsm/webxr/VRButton.js';
import { buildStreet, START } from '../core/scenario.js';
import { K_MIN, K_MAX } from '../core/timeworld.js';

const EYE = 1.65, WALK = 1.6, RUN = 3.6, FRAME_MAX = 1 / 30;
const TEST = !!window.TEST_MODE;

// ---------- Renderer and scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: !TEST, preserveDrawingBuffer: TEST });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.xr.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const skyNormal = new THREE.Color(0x9cc4e4), skySlow = new THREE.Color(0x48607e);
scene.background = skyNormal.clone();
scene.fog = new THREE.Fog(skyNormal.clone(), 30, 140);
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 400);
const rig = new THREE.Group();            // the player's feet; the camera sits in it
rig.add(camera);
scene.add(rig);
scene.add(new THREE.HemisphereLight(0xdfeeff, 0x384030, 1.1));
const sun = new THREE.DirectionalLight(0xfff1d8, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -35, right: 35, top: 35, bottom: -35, near: 1, far: 120 });
scene.add(sun, sun.target);

// ---------- Materials ----------
const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
const M = {
  ground: mat(0x2c2f33, { roughness: 0.95 }), pavement: mat(0x8d8f8c), table: mat(0x6b4a2e), 'table-leg': mat(0x333333),
  crate: mat(0xb07a3c), 'crate-piece': mat(0xa06d34), cup: mat(0xf2f2ee), bottle: mat(0x2f7a45, { roughness: 0.3 }), 'bottle-piece': mat(0x2f7a45),
  ball: mat(0xf4f4f4), barrel: mat(0x3f6db3), lamp: mat(0x2e3238, { metalness: 0.6 }), safe: mat(0x4b4f55, { metalness: 0.7 }),
  door: mat(0x5d636b, { metalness: 0.8, roughness: 0.4 }), glass: new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.35, roughness: 0.05 }),
  red: mat(0xc0322b, { roughness: 0.4, metalness: 0.3 }), blue: mat(0x2c57b8, { roughness: 0.4, metalness: 0.3 }), white: mat(0xe8e8e4, { roughness: 0.4, metalness: 0.3 }),
  windowGlass: mat(0x1d2a38, { roughness: 0.2 }), wheel: mat(0x111111), hand: mat(0xe0b59a), anchored: mat(0xffc04d, { emissive: 0x553300 }),
};
function buildingMaterial(w, h) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#7d7468'; g.fillRect(0, 0, 128, 128);
  for (let y = 8; y < 128; y += 32) for (let x = 8; x < 128; x += 32) { g.fillStyle = Math.random() < 0.3 ? '#e8d9a0' : '#27323d'; g.fillRect(x, y, 16, 18); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(w / 4, h / 4); t.colorSpace = THREE.SRGBColorSpace;
  return mat(0xffffff, { map: t });
}

// Road markings (visual only): dashed centre line and edge lines.
{
  const paint = new THREE.MeshStandardMaterial({ color: 0xe9e6d8, roughness: 0.6 });
  for (let x = -118; x < 120; x += 6) { const d = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.14), paint); d.rotation.x = -Math.PI / 2; d.position.set(x, 0.005, 0); d.receiveShadow = true; scene.add(d); }
  for (const z of [-3.85, 3.85]) { const l = new THREE.Mesh(new THREE.PlaneGeometry(240, 0.12), paint); l.rotation.x = -Math.PI / 2; l.position.set(0, 0.005, z); scene.add(l); }
}

// ---------- Level ----------
let level, world, meshes = new Map(), handL, handR;
const view = { yaw: START.yaw, pitch: 0, third: false };

function meshFor(e) {
  const g = new THREE.Group();
  const parts = e.parts ?? [{ shape: e.shape, size: e.size, offset: [0, 0, 0] }];
  for (const [i, p] of parts.entries()) {
    let m;
    if (p.shape === 'sphere') m = new THREE.Mesh(new THREE.SphereGeometry(p.size[0], 20, 14), M[e.kind] ?? M.crate);
    else {
      const material = e.kind === 'building' ? buildingMaterial(p.size[0], p.size[1]) : e.kind === 'car' ? (i === 0 ? M[e.label] : M.windowGlass) : (M[e.kind] ?? M.crate);
      m = new THREE.Mesh(new THREE.BoxGeometry(...p.size), material);
    }
    m.position.set(...(p.offset ?? [0, 0, 0]));
    m.castShadow = e.kind !== 'ground' && e.kind !== 'building'; m.receiveShadow = true;
    g.add(m);
  }
  if (e.kind === 'car') for (const [x, z] of [[1.3, 0.85], [1.3, -0.85], [-1.3, 0.85], [-1.3, -0.85]]) {
    const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.22, 16), M.wheel);
    wh.rotation.x = Math.PI / 2; wh.position.set(x, -0.35, z); g.add(wh);
  }
  scene.add(g);
  return g;
}

function loadLevel() {
  for (const m of meshes.values()) scene.remove(m);
  meshes = new Map();
  level = buildStreet({ k: 60 });
  world = level.world;
  handL = world.addHand('left'); handR = world.addHand('right');
  view.yaw = START.yaw; view.pitch = 0;
  rig.position.set(...START.pos);
  placeHands(0);
  for (const h of [handL, handR]) h.prev.copy(h.pos);
  world.player.prev.copy(world.player.pos);
  replay = null;
}

// ---------- Hands and avatar ----------
const handMesh = (side) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), M.hand); m.castShadow = true; scene.add(m); return m; };
const handMeshes = { left: handMesh('left'), right: handMesh('right') };
const avatar = new THREE.Group();
{
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 0.9, 6, 12), mat(0x334455)); body.position.y = 0.95; body.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), M.hand); head.position.y = 1.62; head.castShadow = true;
  avatar.add(body, head); scene.add(avatar);
}
let strike = 0;            // desktop strike animation, 0..1
const strikeTime = 0.14;
const desktopHand = new THREE.Vector3(0.22, -0.28, -0.42);

function placeHands(dtau) {
  if (renderer.xr.isPresenting) {
    for (const [i, h] of [[0, null], [1, null]]) void h;
    const grips = [renderer.xr.getControllerGrip(0), renderer.xr.getControllerGrip(1)];
    const session = renderer.xr.getSession();
    for (const [i, src] of [...(session?.inputSources ?? [])].entries()) {
      const hand = src.handedness === 'left' ? handL : handR;
      const p = new THREE.Vector3(); grips[i]?.getWorldPosition(p);
      hand.pos.set(p.x, p.y, p.z);
    }
  } else {
    const fwd = desktopHand.clone();
    if (strike > 0) { strike = Math.max(0, strike - dtau / strikeTime); fwd.z -= 0.55 * Math.sin(Math.PI * (1 - strike)); fwd.y += 0.08 * Math.sin(Math.PI * (1 - strike)); }
    if (handR.held && throwing > 0) { throwing = Math.max(0, throwing - dtau); fwd.z -= 0.35 * (1 - throwing / 0.18); }
    const head = eyeWorld();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(view.pitch, view.yaw, 0, 'YXZ'));
    const r = fwd.applyQuaternion(q).add(head);
    handR.pos.set(r.x, r.y, r.z);
    const l = new THREE.Vector3(-0.24, -0.35, -0.3).applyQuaternion(q).add(head);
    handL.pos.set(l.x, l.y, l.z);
  }
}
function eyeWorld() { return new THREE.Vector3(rig.position.x, rig.position.y + EYE, rig.position.z); }

// ---------- Input ----------
const keys = new Set();
let throwing = 0, replay = null, helpOn = true;
addEventListener('keydown', e => {
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'KeyE') setK(world.kTarget * 1.6);
  if (e.code === 'KeyQ') setK(world.kTarget / 1.6);
  if (e.code === 'KeyT') { world.returnTime(); say('Czas wraca do normy…'); }
  if (e.code === 'KeyR') { loadLevel(); say('Ulica od nowa.'); }
  if (e.code === 'KeyP') startReplay(10);
  if (e.code === 'KeyV') { view.third = !view.third; say(view.third ? 'Widok zza pleców' : 'Widok z oczu'); }
  if (e.code === 'KeyF') { const id = world.release(handR, { anchor: true }); if (id) say('Przedmiot zakotwiczony w twoim czasie: spada dla ciebie normalnie.'); }
  if (e.code === 'KeyG') { for (const x of world.entities.values()) if (x.anchored && x.domain === 'fast') world.unanchor(x.id); say('Kotwice zwolnione.'); }
  if (e.code === 'KeyH') { helpOn = !helpOn; }
});
addEventListener('keyup', e => keys.delete(e.code));
renderer.domElement.addEventListener('click', () => { if (!renderer.xr.isPresenting && !TEST) renderer.domElement.requestPointerLock?.(); });
addEventListener('mousemove', e => {
  if (document.pointerLockElement !== renderer.domElement) return;
  view.yaw -= e.movementX * 0.0022; view.pitch = Math.max(-1.4, Math.min(1.4, view.pitch - e.movementY * 0.0022));
});
addEventListener('mousedown', e => {
  if (renderer.xr.isPresenting) return;
  if (e.button === 0 && !handR.held) strike = 1;
  if (e.button === 2) { const id = world.grab(handR) ?? grabAhead(); if (id) say('Trzymasz: ' + labelOf(id) + '. Jest teraz w twoim czasie.'); }
});
addEventListener('mouseup', e => { if (e.button === 2 && handR.held) { throwing = 0.18; pendingRelease = true; } });
addEventListener('contextmenu', e => e.preventDefault());
let pendingRelease = false;

// On a desktop the hand cannot reach far: look at a nearby object to bring the hand to it.
function grabAhead() {
  const ray = new THREE.Raycaster(eyeWorld(), new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(view.pitch, view.yaw, 0, 'YXZ')), 0, 2.2);
  const hits = ray.intersectObjects([...meshes.values()], true);
  for (const h of hits) {
    let o = h.object; while (o.parent && o.parent !== scene) o = o.parent;
    const id = o.userData.id, e = world.entities.get(id);
    if (!e?.grabbable || e.domain === 'static') continue;
    const p = e.body.position; handR.pos.set(p.x, p.y, p.z); handR.prev.copy(handR.pos);
    return world.grab(handR);
  }
  return null;
}
function setK(k) { world.setTimeFactor(k); say(`Twój zegar: ×${Math.round(Math.min(K_MAX, Math.max(K_MIN, k)))}`); }
const labelOf = id => ({ cup: 'kubek', bottle: 'butelka', ball: 'piłka', crate: 'skrzynka', 'crate-piece': 'odłamek' }[world.entities.get(id)?.kind] ?? 'przedmiot');

// VR controllers: thumbsticks, grip, buttons.
const prevButtons = {};
function readXR(dtau) {
  const session = renderer.xr.getSession(); if (!session) return;
  for (const src of session.inputSources) {
    const gp = src.gamepad; if (!gp) continue;
    const side = src.handedness, hand = side === 'left' ? handL : handR;
    const pressed = gp.buttons.map(b => b.pressed), was = prevButtons[side] ?? [];
    const edge = i => pressed[i] && !was[i], up = i => !pressed[i] && was[i];
    const ax = gp.axes[2] ?? 0, ay = gp.axes[3] ?? 0;
    if (edge(1)) { const id = world.grab(hand); if (id) say('Trzymasz: ' + labelOf(id)); }
    if (up(1)) world.release(hand, { anchor: pressed[0] });       // trigger held while letting go: anchor
    if (side === 'left') {                                         // smooth locomotion, head-relative
      const dir = new THREE.Vector3(); camera.getWorldDirection(dir); dir.y = 0; dir.normalize();
      const right = new THREE.Vector3(-dir.z, 0, dir.x);
      const v = dir.multiplyScalar(-ay * WALK).add(right.multiplyScalar(ax * WALK));
      rig.position.addScaledVector(v, dtau);
      if (edge(4)) loadLevel();
      if (edge(5)) startReplay(10);
    } else {
      if (Math.abs(ax) > 0.7 && !(prevButtons.snap)) { rig.rotation.y -= Math.sign(ax) * Math.PI / 6; prevButtons.snap = true; }
      if (Math.abs(ax) < 0.3) prevButtons.snap = false;
      if (Math.abs(ay) > 0.2) world.setTimeFactor(world.kTarget * Math.exp(-ay * 1.5 * dtau));
      if (edge(4)) { world.returnTime(); say('Czas wraca do normy…'); }
      if (edge(5)) setK(100);
    }
    prevButtons[side] = pressed;
  }
}

// ---------- Desktop movement ----------
function moveDesktop(dtau) {
  const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  if (!f && !s) return;
  const speed = keys.has('ShiftLeft') ? RUN : WALK;
  const dir = new THREE.Vector3(s, 0, -f).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), view.yaw);
  rig.position.addScaledVector(dir, speed * dtau);
}

// ---------- Replay ----------
function startReplay(seconds) {
  const frames = world.recorder.last(seconds);
  if (frames.length < 2) { say('Nie ma jeszcze czego powtarzać: przywróć czas (T).'); return; }
  replay = { frames, i: 0, clock: frames[0].t };
  say(`Powtórka ostatnich ${seconds} s czasu świata`);
}

// ---------- Rain: hangs still in slow time ----------
const RAIN = 1400, rainPos = new Float32Array(RAIN * 3);
for (let i = 0; i < RAIN; i++) { rainPos[3 * i] = (Math.random() - 0.5) * 40; rainPos[3 * i + 1] = Math.random() * 14; rainPos[3 * i + 2] = (Math.random() - 0.5) * 40; }
const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rain = new THREE.Points(rainGeo, new THREE.PointsMaterial({ color: 0xcfe3ff, size: 0.035, transparent: true, opacity: 0.7 }));
scene.add(rain);
function stepRain(dtWorld) {
  for (let i = 0; i < RAIN; i++) { rainPos[3 * i + 1] -= 7 * dtWorld; if (rainPos[3 * i + 1] < 0) rainPos[3 * i + 1] += 14; }
  rain.position.set(Math.round(rig.position.x / 40) * 40, 0, Math.round(rig.position.z / 40) * 40);
  rainGeo.attributes.position.needsUpdate = true;
}

// ---------- Sound: world sounds are slowed and muffled in slow time ----------
let audio = null;
addEventListener('pointerdown', () => { if (!audio && window.AudioContext) audio = new AudioContext(); });
function thump(strength, slow) {
  if (!audio) return;
  const n = audio.sampleRate * 0.4, buf = audio.createBuffer(1, n, audio.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n * 0.15));
  const src = audio.createBufferSource(); src.buffer = buf; src.playbackRate.value = Math.max(0.08, 1 / Math.sqrt(slow));
  const lp = audio.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400 + 6000 / slow;
  const gain = audio.createGain(); gain.gain.value = Math.min(1, 0.15 + strength / 60);
  src.connect(lp).connect(gain).connect(audio.destination); src.start();
}

// ---------- HUD ----------
const hud = document.getElementById('hud'), log = document.getElementById('log'), help = document.getElementById('help');
let messages = [];
function say(text) { messages.unshift({ text, at: performance.now() }); messages = messages.slice(0, 5); }
const wristCanvas = document.createElement('canvas'); wristCanvas.width = 512; wristCanvas.height = 256;
const wristTex = new THREE.CanvasTexture(wristCanvas);
const wrist = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.08), new THREE.MeshBasicMaterial({ map: wristTex, transparent: true }));
wrist.visible = false; scene.add(wrist);
let hudClock = 0;
function drawHud() {
  const s = world.stats, kk = world.k;
  const lines = [`Twój zegar ×${kk < 10 ? kk.toFixed(1) : Math.round(kk)}${Math.abs(world.kTarget - kk) > 0.05 * kk ? ' → ×' + Math.round(world.kTarget) : ''}`,
    `Czas świata ${world.t.toFixed(3)} s · twój ${world.tau.toFixed(1)} s`,
    `Grawitacja świata dla ciebie: ${(9.81 / (kk * kk)).toPrecision(2)} m/s²`,
    `Uderzenia ${s.strikes} · rozbite ${s.broken} · energia świata ${(world.kineticEnergy() / 1000).toFixed(0)} kJ`];
  if (replay) lines.unshift('▶ POWTÓRKA');
  hud.textContent = lines.join('\n');
  const now = performance.now();
  log.textContent = messages.filter(m => now - m.at < 6000).map(m => m.text).join('\n');
  help.style.display = helpOn && !renderer.xr.isPresenting ? 'block' : 'none';
  if (renderer.xr.isPresenting) {
    const g = wristCanvas.getContext('2d');
    g.fillStyle = 'rgba(8,16,24,0.85)'; g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#9ff0d8'; g.font = 'bold 34px sans-serif'; g.fillText(lines[0], 16, 50);
    g.fillStyle = '#e8f0f4'; g.font = '24px sans-serif'; lines.slice(1).forEach((l, i) => g.fillText(l, 16, 92 + i * 34));
    g.fillStyle = '#ffc04d'; g.fillText(messages[0] && now - messages[0].at < 6000 ? messages[0].text.slice(0, 40) : '', 16, 236);
    wristTex.needsUpdate = true;
  }
}

// ---------- Frame ----------
let lastEvents = 0;
function frame(dtau) {
  dtau = Math.min(FRAME_MAX, dtau);
  if (replay) { replayFrame(dtau); render(); return; }
  if (renderer.xr.isPresenting) readXR(dtau); else moveDesktop(dtau);
  // The player's feet: the rig plus, in VR, where the head stands inside the play area.
  const head = new THREE.Vector3(); camera.getWorldPosition(head);
  const feet = renderer.xr.isPresenting ? new THREE.Vector3(head.x, rig.position.y, head.z) : rig.position.clone();
  world.player.pos.set(feet.x, 0, feet.z);
  placeHands(dtau);
  if (pendingRelease && throwing <= 0) { pendingRelease = false; const id = world.release(handR); if (id) say('Rzut! W czasie świata leci ' + Math.round(world.k) + '× szybciej.'); }
  const kBefore = world.k;
  world.step(dtau);
  // The body may have been pushed out of a car or a wall.
  const dx = world.player.pos.x - feet.x, dz = world.player.pos.z - feet.z;
  rig.position.x += dx; rig.position.z += dz;
  stepRain(dtau / kBefore);
  for (; lastEvents < world.events.length + (world.events.length >= 64 ? 0 : 0); lastEvents++) {
    const e = world.events[lastEvents]; if (!e) break;
    if (e.type === 'break') { thump(30, world.k); say('Trzask! Rozbite: ' + (world.entities.get(e.id)?.label || 'coś')); }
    if (e.type === 'strike') thump(Math.min(40, e.value), world.k);
  }
  if (world.events.length >= 64) lastEvents = Math.min(lastEvents, 64);
  render();
}

function syncMeshes() {
  for (const e of world.entities.values()) {
    let m = meshes.get(e.id);
    if (!m) { m = meshFor(e); m.userData.id = e.id; meshes.set(e.id, m); }
    m.visible = !e.broken;
    const b = e.body;
    m.position.set(b.position.x, b.position.y, b.position.z);
    m.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    if (e.domain === 'fast' && e.anchored) m.children[0].material = M.anchored;
  }
}

function replayFrame(dtau) {
  const r = replay; r.clock += dtau * 0.5;     // half speed
  while (r.i < r.frames.length - 1 && r.frames[r.i + 1].t <= r.clock) r.i++;
  for (const [id, p] of r.frames[r.i].poses) { const m = meshes.get(id); if (m) { m.position.set(p[0], p[1], p[2]); m.quaternion.set(p[3], p[4], p[5], p[6]); m.visible = true; } }
  if (r.i >= r.frames.length - 1) { replay = null; say('Koniec powtórki.'); }
}

function render() {
  if (!replay) syncMeshes();
  // Slow time looks colder and darker; normal time is a grey city day.
  const slow = Math.min(1, Math.log(world.k) / Math.log(100));
  scene.background.copy(skyNormal).lerp(skySlow, slow); scene.fog.color.copy(scene.background);
  renderer.toneMappingExposure = 1.0 - 0.25 * slow;
  for (const [side, h] of [['left', handL], ['right', handR]]) handMeshes[side].position.set(h.pos.x, h.pos.y, h.pos.z);
  sun.position.set(rig.position.x + 20, 40, rig.position.z + 12); sun.target.position.copy(rig.position);
  if (!renderer.xr.isPresenting) {
    const q = new THREE.Euler(view.pitch, view.yaw, 0, 'YXZ');
    if (view.third) {
      const back = new THREE.Vector3(0, 0.5, 3.2).applyEuler(new THREE.Euler(view.pitch * 0.5, view.yaw, 0, 'YXZ'));
      camera.position.set(back.x, EYE + back.y, back.z); camera.rotation.copy(q);
    } else { camera.position.set(0, EYE, 0); camera.rotation.copy(q); }
  } else {
    const l = handMeshes.left.position; wrist.position.set(l.x, l.y + 0.06, l.z); wrist.lookAt(camera.getWorldPosition(new THREE.Vector3())); wrist.visible = true;
  }
  avatar.visible = view.third && !renderer.xr.isPresenting;
  avatar.position.set(rig.position.x, 0, rig.position.z); avatar.rotation.y = view.yaw;
  if ((hudClock = (hudClock + 1) % 6) === 0 || TEST) drawHud();
  renderer.render(scene, camera);
}

addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

// ---------- Start ----------
loadLevel();
say('Twój zegar przyspieszył: świat prawie stoi. Uderz, rzuć, przesuń… potem T: czas wraca.');
if (navigator.xr) document.body.appendChild(VRButton.createButton(renderer));
let last = performance.now();
if (!TEST) renderer.setAnimationLoop((now) => { frame((now - last) / 1000); last = now; });

// Hooks for automated tests (headless browser) and for debugging in the console.
window.game = {
  get world() { return world; }, get level() { return level; }, get replay() { return replay; }, view, rig, handR, handL, keys,
  frame, loadLevel, startReplay, setK, grabAhead, strike: () => { strike = 1; },
  release: (anchor = false) => world.release(handR, { anchor }), aim: (yaw, pitch) => { view.yaw = yaw; view.pitch = pitch; },
  stats: () => ({ ...world.stats, k: world.k, t: world.t, tau: world.tau, energy: world.kineticEnergy() }),
};
