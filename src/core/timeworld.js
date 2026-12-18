// Hauratrons Physics Collision VR: two time domains in one physical world.
//
// The world ("slow domain") runs in world time t. The player and everything that belongs to the
// player's time ("fast domain": hands, body, held objects, objects anchored to the player's time)
// run in player time τ. The player's clock runs k times faster: dt = dτ / k.
//
// Consequences, all emergent from that one rule:
//  - Seen by the player, world objects fall with g / k² and need k² more force to accelerate.
//    Cars crawl but have enormous inertia, as in Adam Wiśniewski-Snerg's novel "Robot".
//  - A hand moving at v (player time) moves at k·v in world time. A strike transfers an impulse
//    proportional to k; a long, slow press is capped at human force F for a world time of τ / k
//    and does almost nothing.
//  - An object thrown from the fast domain enters the world with k times the throw speed.
//
// Each domain is a cannon-es world stepped in its own time. Static geometry exists in both.
// Contacts across domains are resolved here with an impulse model on sphere proxies (fast side)
// against boxes and spheres (slow side). Rendering, VR and input live elsewhere (src/game).
import * as CANNON from 'cannon-es';

export const G = 9.81;
export const HAND_MASS = 4;          // kg, fist and forearm, effective mass in a strike
export const BODY_MASS = 80;         // kg, the player's body
export const PRESS_FORCE = 400;      // N, the most a human hand presses with
export const RESTITUTION = 0.4;      // cross-domain strikes
export const GRAB_MASS = 25;         // kg, heaviest object the player can lift into their time
export const BREAK_SPEED = 9;        // m/s world, impact that shatters a breakable
export const K_MIN = 1, K_MAX = 300;

const v3 = (x = 0, y = 0, z = 0) => new CANNON.Vec3(x, y, z);

export class TimeWorld {
  constructor({ k = 1, seed = 1 } = {}) {
    this.k = k; this.kTarget = k; this.kRate = 1.6;          // ln k per player second
    this.tau = 0; this.t = 0;
    this.seed = seed >>> 0 || 1;
    this.slow = new CANNON.World({ gravity: v3(0, -G, 0) });
    this.fast = new CANNON.World({ gravity: v3(0, -G, 0) });
    for (const w of [this.slow, this.fast]) {
      w.allowSleep = true;
      // cannon-es friction makes sliding boxes tumble and does not respect the coefficient
      // (measured, see docs/PHYSICS.md); Coulomb friction is applied by #friction instead.
      w.defaultContactMaterial.friction = 0;
      w.defaultContactMaterial.restitution = 0.15;
      w.solver.iterations = 12;
    }
    this.entities = new Map();   // id -> entity
    this.nextId = 1;
    this.hands = [];
    this.player = { pos: v3(0, 0, 0), vel: v3(), radius: 0.3, height: 1.75, prev: v3(0, 0, 0) };
    this.stats = { strikes: 0, presses: 0, broken: 0, maxImpact: 0, energyReleased: 0 };
    this.events = [];            // recent game events for the HUD: {type, id, at}
    this.recorder = new Recorder(this);
    this.slow.addEventListener('postStep', () => this.#afterSlowStep());
  }

  random() { // Park–Miller, reproducible
    this.seed = Number((BigInt(this.seed) * 16807n) % 2147483647n);
    return this.seed / 2147483647;
  }

  // ---------- Building the world ----------
  addStatic({ shape, size, pos, quat, kind = 'static', label = '' }) {
    const make = () => {
      const b = new CANNON.Body({ mass: 0, type: CANNON.Body.STATIC });
      b.addShape(shapeOf(shape, size));
      b.position.set(...pos);
      if (quat) b.quaternion.set(...quat);
      return b;
    };
    const slow = make(), fast = make();
    this.slow.addBody(slow); this.fast.addBody(fast);
    return this.#register({ kind, label, shape, size, body: slow, twin: fast, domain: 'static' });
  }

  // A dynamic object in the world's time. parts: [{shape, size, offset}] for compound bodies.
  addBody({ shape = 'box', size, parts, mass, pos, vel = [0, 0, 0], quat, kind = 'crate', label = '',
            breakable = false, grabbable = mass <= GRAB_MASS, friction = 0.45, sleep = false, damping = 0.01 }) {
    const b = new CANNON.Body({ mass, linearDamping: damping, angularDamping: 0.05 });
    const list = parts ?? [{ shape, size, offset: [0, 0, 0] }];
    for (const p of list) b.addShape(shapeOf(p.shape, p.size), v3(...(p.offset ?? [0, 0, 0])));
    b.position.set(...pos);
    b.velocity.set(...vel);
    if (quat) b.quaternion.set(...quat);
    b.friction = friction;
    b.allowSleep = true; b.sleepSpeedLimit = 0.05; b.sleepTimeLimit = 0.6;
    this.slow.addBody(b);
    if (sleep) b.sleep();
    const id = this.#register({ kind, label, shape: list[0].shape, size: list[0].size, parts: list, body: b, domain: 'slow',
      mass, breakable, grabbable, broken: false, pendingImpact: 0 });
    if (breakable) {
      const e = this.entities.get(id);
      b.addEventListener('collide', ev => { e.pendingImpact = Math.max(e.pendingImpact, Math.abs(ev.contact.getImpactVelocityAlongNormal())); });
    }
    return id;
  }

  hinge(idA, idB, { pivotA, axisA, pivotB, axisB }) {
    const a = this.entities.get(idA).body, b = this.entities.get(idB).body;
    const c = new CANNON.HingeConstraint(a, b, { pivotA: v3(...pivotA), axisA: v3(...axisA), pivotB: v3(...pivotB), axisB: v3(...axisB) });
    this.slow.addConstraint(c);
    return c;
  }

  addHand(name) {
    const hand = { name, radius: 0.07, pos: v3(), prev: v3(), held: null, holdOffset: v3(), touching: new Set(), velPlayer: v3() };
    this.hands.push(hand);
    return hand;
  }

  #register(e) {
    e.id = this.nextId++;
    e.body.entityId = e.id;
    if (e.twin) e.twin.entityId = e.id;
    this.entities.set(e.id, e);
    return e.id;
  }

  // ---------- Time ----------
  setTimeFactor(k) { this.kTarget = Math.min(K_MAX, Math.max(K_MIN, k)); }
  returnTime() { this.setTimeFactor(1); this.#event('return'); }

  // Player-frame velocity of a slow entity (what the player sees).
  seenVelocity(id) { const v = this.entities.get(id).body.velocity; return [v.x / this.k, v.y / this.k, v.z / this.k]; }

  // One player frame. Hands and the player must already have their new positions (player frame).
  step(dtau) {
    const lnk = Math.log(this.k), lnt = Math.log(this.kTarget), d = this.kRate * dtau;
    this.k = Math.exp(lnk + Math.max(-d, Math.min(d, lnt - lnk)));
    const k = this.k, dt = dtau / k;
    // Sub-steps: hands may move at most 2 cm, world at most 1/240 s per sub-step.
    let move = this.player.pos.distanceTo(this.player.prev);
    for (const h of this.hands) move = Math.max(move, h.pos.distanceTo(h.prev));
    const n = Math.max(1, Math.ceil(move / 0.02), Math.ceil(dt * 240), Math.ceil(dtau * 240));
    const subTau = dtau / n, sub = dt / n;
    const handFrom = this.hands.map(h => h.prev.clone()), handTo = this.hands.map(h => h.pos.clone());
    const pFrom = this.player.prev.clone(), pTo = this.player.pos.clone();
    for (const [i, h] of this.hands.entries()) h.velPlayer = handTo[i].vsub(handFrom[i]).scale(1 / dtau);
    this.player.vel = pTo.vsub(pFrom).scale(1 / dtau);
    for (let s = 1; s <= n; s++) {
      const f = s / n;
      this.hands.forEach((h, i) => { h.cur = lerp(handFrom[i], handTo[i], f); });
      this.player.cur = lerp(pFrom, pTo, f);
      this.#carryHeld();
      this.fast.step(subTau); this.#friction(this.fast, subTau);
      this.slow.step(sub); this.#friction(this.slow, sub);
      this.#crossDomain(sub);
      this.tau += subTau; this.t += sub;
      this.recorder.sample();
    }
    for (const h of this.hands) h.prev.copy(h.pos);
    this.player.prev.copy(this.player.pos);
    this.#pushPlayerOut();
  }

  // Coulomb friction between resting contacts (normal mostly vertical): the upper body slides on
  // the lower one with deceleration at most mu·g; the lower one gets the reaction if dynamic.
  #friction(world, dt) {
    const seen = new Set();
    for (const c of world.contacts) {
      let up = c.bi, low = c.bj, ny = c.ni.y;          // ni points from bi to bj
      if (ny > 0) { up = c.bj; low = c.bi; ny = -ny; }  // make `up` the body above
      if (-ny < 0.6 || up.type !== CANNON.Body.DYNAMIC) continue;
      const key = up.id + ':' + low.id;
      if (seen.has(key)) continue;
      seen.add(key);
      const mu = Math.min(up.friction ?? 0.45, low.friction ?? 0.6);
      const rx = up.velocity.x - low.velocity.x, rz = up.velocity.z - low.velocity.z, speed = Math.hypot(rx, rz);
      if (speed < 1e-9) continue;
      const lowDyn = low.type === CANNON.Body.DYNAMIC;
      const mRed = lowDyn ? up.mass * low.mass / (up.mass + low.mass) : up.mass;
      const j = Math.min(speed * mRed, mu * up.mass * G * dt);
      up.velocity.x -= rx / speed * j / up.mass; up.velocity.z -= rz / speed * j / up.mass;
      if (lowDyn) { low.velocity.x += rx / speed * j / low.mass; low.velocity.z += rz / speed * j / low.mass; }
      // Rolling and spinning on a surface die down with the same friction.
      const spin = Math.max(0, 1 - mu * 4 * dt);
      up.angularVelocity.scale(spin, up.angularVelocity);
    }
  }

  // ---------- Grabbing, throwing, anchoring ----------
  grab(hand) {
    if (hand.held) return null;
    let best = null, bestD = 0.25;
    for (const e of this.entities.values()) {
      if (!e.grabbable || e.domain === 'static' || e.broken) continue;
      const d = distanceToEntity(hand.pos, e) - hand.radius;
      if (d < bestD) { bestD = d; best = e; }
    }
    if (!best) return null;
    this.#toFast(best);
    best.body.type = CANNON.Body.KINEMATIC;
    best.body.collisionResponse = false;
    hand.held = best.id;
    hand.holdOffset = best.body.position.vsub(hand.pos);
    this.#event('grab', best.id);
    return best.id;
  }

  // Releasing: the object keeps the hand's velocity in player time. It returns to the world's time
  // (and so enters it k times faster) unless it is anchored to the player's time.
  release(hand, { anchor = false } = {}) {
    const e = hand.held && this.entities.get(hand.held);
    hand.held = null;
    if (!e) return null;
    e.body.type = CANNON.Body.DYNAMIC;
    e.body.collisionResponse = true;
    e.body.velocity.copy(hand.velPlayer);
    e.body.angularVelocity.set(0, 0, 0);
    e.body.wakeUp();
    if (!anchor) { this.#toSlow(e); e.body.velocity.scale(this.k, e.body.velocity); this.#event('throw', e.id); }
    else { e.anchored = true; this.#event('anchor', e.id); }
    return e.id;
  }

  // Move a world object into the player's time directly (game effects, tests).
  anchor(id, velPlayer = [0, 0, 0]) {
    const e = this.entities.get(id);
    this.#toFast(e); e.anchored = true; e.body.velocity.set(...velPlayer); e.body.wakeUp();
    return id;
  }

  // An anchored object lives in the player's time: normal gravity for the player, g·k² for the world.
  unanchor(id) { const e = this.entities.get(id); if (e?.domain === 'fast') { e.anchored = false; this.#toSlow(e); e.body.velocity.scale(this.k, e.body.velocity); } }

  #toFast(e) { if (e.domain === 'fast') return; const v = e.body.velocity.scale(1 / this.k); this.slow.removeBody(e.body); this.fast.addBody(e.body); e.body.velocity.copy(v); e.domain = 'fast'; }
  #toSlow(e) { if (e.domain === 'slow') return; this.fast.removeBody(e.body); this.slow.addBody(e.body); e.domain = 'slow'; }

  #carryHeld() {
    for (const h of this.hands) {
      if (!h.held) continue;
      const b = this.entities.get(h.held).body;
      b.position.copy(h.cur.vadd(h.holdOffset));
      b.velocity.copy(h.velPlayer);
    }
  }

  // ---------- Cross-domain contacts ----------
  // Fast-side proxies: hands, the player's body (two spheres), held and anchored objects
  // (bounding spheres). Slow side: every shape of every dynamic slow body.
  #fastProxies() {
    const list = [];
    for (const h of this.hands) list.push({ key: 'hand:' + h.name, pos: h.cur, vel: h.velPlayer, r: h.radius, mass: HAND_MASS, driven: true, hand: h });
    const p = this.player;
    for (const [i, z] of [0.5, 1.2].entries())
      list.push({ key: 'body' + i, pos: p.cur.vadd(v3(0, z, 0)), vel: p.vel, r: p.radius, mass: BODY_MASS / 2, driven: true });
    for (const e of this.entities.values()) {
      if (e.domain !== 'fast') continue;
      list.push({ key: 'e' + e.id, pos: e.body.position, vel: e.body.velocity, r: boundingRadius(e), mass: e.mass, driven: false, entity: e,
        held: this.hands.some(h => h.held === e.id) });
    }
    return list;
  }

  #crossDomain(dt) {
    const k = this.k;
    for (const q of this.#fastProxies()) {
      if (q.held) { q.driven = true; }
      for (const e of this.entities.values()) {
        if (e.domain !== 'slow' || e.broken) continue;
        const hit = contactEntity(q.pos, q.r, e);
        const tag = q.key + '>' + e.id;
        if (!hit) { this.touching?.delete(tag); continue; }
        this.touching ??= new Set();
        const first = !this.touching.has(tag);
        this.touching.add(tag);
        const b = e.body, n = hit.normal;                         // normal from the slow body to the proxy
        const r = hit.point.vsub(b.position);
        const vSlow = b.velocity.vadd(b.angularVelocity.cross(r));
        const vFastWorld = q.vel.scale(k);                        // player time -> world time
        const approach = vFastWorld.vsub(vSlow).dot(n) * -1;      // > 0 when closing
        if (approach <= 0) continue;
        const mSlow = b.mass, mFast = q.mass;
        const mu = mSlow * mFast / (mSlow + mFast);
        let J;
        if (first || !q.driven) { J = (1 + RESTITUTION) * mu * approach; if (q.driven) this.stats.strikes++; }
        else { J = Math.min(mu * approach, PRESS_FORCE * dt); this.stats.presses++; }   // sustained press: human force for dt
        const impulse = n.scale(-J);
        b.wakeUp();
        b.applyImpulse(impulse, r);
        if (!q.driven) {                                           // the fast object recoils, in player time
          q.entity.body.velocity.vadd(n.scale(J / mFast / k), q.entity.body.velocity);
        }
        const dv = J / mSlow;
        this.stats.maxImpact = Math.max(this.stats.maxImpact, dv);
        if (e.breakable && dv > BREAK_SPEED) this.#shatter(e, hit.point);
        if (e.kind === 'glass') this.#wakeAround(hit.point, 0.45);
        if (first) this.#event('strike', e.id, dv);
      }
    }
  }

  // The player passes through nothing heavy: from their side slow objects barely move.
  #pushPlayerOut() {
    const p = this.player;
    for (const e of this.entities.values()) {
      if (e.domain === 'fast' || e.broken) continue;
      if (e.domain === 'slow' && e.mass < 60) continue;          // light things are pushed, not walls
      for (const z of [0.5, 1.2]) {
        const c = p.pos.vadd(v3(0, z, 0));
        const hit = contactEntity(c, p.radius, e, true);
        if (!hit || Math.abs(hit.normal.y) > 0.7) continue;
        const push = v3(hit.normal.x, 0, hit.normal.z);
        const len = push.length(); if (len < 1e-9) continue;
        push.scale(hit.depth / len, push);
        p.pos.vadd(push, p.pos); p.prev.vadd(push, p.prev);
      }
    }
  }

  // ---------- Breaking ----------
  #afterSlowStep() {
    for (const e of this.entities.values()) {
      if (!e.breakable || e.broken || e.domain !== 'slow') continue;
      const pending = e.pendingImpact; e.pendingImpact = 0;
      if (pending > BREAK_SPEED) this.#shatter(e, e.body.position);
    }
  }

  #shatter(e, at) {
    if (e.broken) return;
    e.broken = true;
    this.stats.broken++;
    const b = e.body, [sx, sy, sz] = e.size, v = b.velocity.clone();
    this.slow.removeBody(b);
    const pieces = [];
    for (let i = 0; i < 8; i++) {
      const o = [(i & 1 ? 0.25 : -0.25) * sx, (i & 2 ? 0.25 : -0.25) * sy, (i & 4 ? 0.25 : -0.25) * sz];
      const off = b.quaternion.vmult(v3(...o));
      const spread = 1 + 0.15 * v.length();
      const id = this.addBody({ shape: 'box', size: [sx / 2, sy / 2, sz / 2], mass: e.mass / 8, kind: e.kind + '-piece', label: e.label,
        pos: [b.position.x + off.x, b.position.y + off.y, b.position.z + off.z], quat: [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w],
        vel: [v.x + off.x * spread, v.y + off.y * spread, v.z + off.z * spread], breakable: false });
      pieces.push(id);
    }
    e.pieces = pieces;
    this.#event('break', e.id);
  }

  #wakeAround(point, r) {
    for (const e of this.entities.values()) if (e.kind === 'glass' && e.body.position.distanceTo(point) < r) e.body.wakeUp();
  }

  #event(type, id = 0, value = 0) { this.events.push({ type, id, value, tau: this.tau, t: this.t }); if (this.events.length > 64) this.events.shift(); }

  // ---------- Measures ----------
  kineticEnergy() {
    let e = 0;
    for (const x of this.entities.values()) if (x.domain === 'slow' && !x.broken) e += 0.5 * x.mass * x.body.velocity.lengthSquared();
    return e;
  }

  snapshot() {
    const out = [];
    for (const e of this.entities.values()) {
      if (e.domain === 'static') continue;
      const b = e.body;
      out.push([e.id, e.domain, e.broken ? 1 : 0, b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w, b.velocity.x, b.velocity.y, b.velocity.z]);
    }
    return { k: this.k, t: this.t, tau: this.tau, seed: this.seed, bodies: out, stats: { ...this.stats } };
  }
}

// Ring buffer of slow-domain poses sampled every 1/60 s of world time, for the replay.
export class Recorder {
  constructor(world, seconds = 30, rate = 60) { this.world = world; this.rate = rate; this.max = seconds * rate; this.frames = []; this.next = 0; }
  sample() {
    const w = this.world;
    if (w.t + 1e-12 < this.next) return;
    this.next = Math.max(this.next + 1 / this.rate, w.t);
    const poses = new Map();
    for (const e of w.entities.values()) {
      if (e.domain === 'static' || e.broken) continue;
      const b = e.body;
      poses.set(e.id, [b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w]);
    }
    this.frames.push({ t: w.t, poses });
    if (this.frames.length > this.max) this.frames.shift();
  }
  // Frames covering the last `seconds` of world time.
  last(seconds) { const t0 = this.world.t - seconds; return this.frames.filter(f => f.t >= t0); }
  clear() { this.frames = []; this.next = 0; }
}

// ---------- Geometry helpers ----------
function shapeOf(shape, size) {
  if (shape === 'sphere') return new CANNON.Sphere(size[0]);
  if (shape === 'plane') return new CANNON.Plane();
  return new CANNON.Box(v3(size[0] / 2, size[1] / 2, size[2] / 2));
}
function lerp(a, b, f) { return v3(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f); }
function boundingRadius(e) {
  if (e.shape === 'sphere') return e.size[0];
  const [x, y, z] = e.size; return 0.5 * Math.min(x, y, z) + 0.25 * (Math.max(x, y, z) - Math.min(x, y, z));
}

// Sphere (c, r) against every shape of an entity. Returns {point, normal (from body to sphere), depth} or null.
export function contactEntity(c, r, e, useStatic = false) {
  const b = e.domain === 'static' && !useStatic ? null : e.body;
  if (!b) return null;
  let best = null;
  b.shapes.forEach((s, i) => {
    const off = b.shapeOffsets[i], q = b.quaternion.mult(b.shapeOrientations[i]);
    const center = b.position.vadd(b.quaternion.vmult(off));
    let hit = null;
    if (s instanceof CANNON.Sphere) {
      const d = c.vsub(center), len = d.length();
      if (len < s.radius + r) { const n = len > 1e-9 ? d.scale(1 / len) : v3(0, 1, 0); hit = { point: center.vadd(n.scale(s.radius)), normal: n, depth: s.radius + r - len }; }
    } else if (s instanceof CANNON.Box) {
      const local = q.conjugate().vmult(c.vsub(center)), h = s.halfExtents;
      const cl = v3(clamp(local.x, -h.x, h.x), clamp(local.y, -h.y, h.y), clamp(local.z, -h.z, h.z));
      const d = local.vsub(cl), len = d.length();
      if (len < r) {
        let nl;
        if (len > 1e-9) nl = d.scale(1 / len);
        else { // centre inside the box: leave by the nearest face
          const gaps = [h.x - Math.abs(local.x), h.y - Math.abs(local.y), h.z - Math.abs(local.z)];
          const i2 = gaps.indexOf(Math.min(...gaps));
          nl = v3(i2 === 0 ? Math.sign(local.x) || 1 : 0, i2 === 1 ? Math.sign(local.y) || 1 : 0, i2 === 2 ? Math.sign(local.z) || 1 : 0);
          hit = { depth: r + Math.min(...gaps) };
        }
        const n = q.vmult(nl);
        hit = { point: center.vadd(q.vmult(cl)), normal: n, depth: hit?.depth ?? r - len };
      }
    }
    if (hit && (!best || hit.depth > best.depth)) best = hit;
  });
  return best;
}
function distanceToEntity(p, e) {
  const hit = contactEntity(p, 10, e);
  return hit ? 10 - hit.depth : Infinity;
}
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
