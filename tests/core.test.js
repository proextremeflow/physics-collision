// Two time domains: the rules the game is built on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as CANNON from 'cannon-es';
import { TimeWorld, G, HAND_MASS, RESTITUTION, BREAK_SPEED } from '../src/core/timeworld.js';

const FRAME = 1 / 72;   // Quest refresh rate
function world(k = 1) {
  const w = new TimeWorld({ k, seed: 7 });
  w.addStatic({ shape: 'box', size: [200, 1, 200], pos: [0, -0.5, 0], kind: 'ground' });
  return w;
}
function run(w, seconds, each = () => {}) {
  const n = Math.round(seconds / FRAME);
  for (let i = 0; i < n; i++) { each(i, i * FRAME); w.step(FRAME); }
}
const near = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), `${msg}: ${a} vs ${b}`);

test('k = 1 is ordinary physics: 1 s of free fall is g/2', () => {
  const w = world(1);
  const id = w.addBody({ shape: 'sphere', size: [0.1], mass: 1, pos: [0, 10, 0] });
  run(w, 1);
  near(10 - w.entities.get(id).body.position.y, G / 2, 0.02, 'drop');
});

test('seen from the fast player, the world falls with g / k²', () => {
  for (const k of [10, 100]) {
    const w = world(k);
    const id = w.addBody({ shape: 'sphere', size: [0.1], mass: 1, pos: [0, 10, 0] });
    run(w, 1);
    near(10 - w.entities.get(id).body.position.y, 0.5 * (G / (k * k)), 0.05, `k=${k}`);
    near(w.t, 1 / k, 1e-9, 'world time');
  }
});

test('cars crawl but keep their momentum: 12 m/s looks like 0.12 m/s at k = 100', () => {
  const w = world(100);
  const car = w.addBody({ shape: 'box', size: [4, 1.4, 1.8], mass: 1200, pos: [0, 0.7, 0], vel: [12, 0, 0], friction: 0.0 });
  near(w.seenVelocity(car)[0], 0.12, 1e-9, 'seen speed');
  run(w, 5);
  near(w.entities.get(car).body.position.x, 0.6, 0.05, 'moved in 5 s of player time');
  w.returnTime(); run(w, 5);
  assert.ok(w.k < 1.0001 && w.entities.get(car).body.velocity.x > 10, 'back in normal time the car still does 12 m/s');
});

test('a strike transfers an impulse proportional to k; the crate flies at world speed', () => {
  const k = 100, v = 3;
  const w = world(k);
  const crate = w.addBody({ shape: 'box', size: [0.5, 0.5, 0.5], mass: 10, pos: [1, 0.25, 0] });
  const hand = w.addHand('right');
  hand.pos.set(0.5, 0.25, 0); hand.prev.copy(hand.pos);
  let hitAt = -1;
  run(w, 0.4, () => { hand.pos.x += v * FRAME; if (hitAt < 0 && w.stats.strikes) hitAt = w.tau; });
  const vx = w.entities.get(crate).body.velocity.x;
  const mu = 10 * HAND_MASS / (10 + HAND_MASS);
  near(vx, (1 + RESTITUTION) * mu * v * k / 10, 0.2, 'world speed of the crate');
  assert.ok(hitAt > 0 && w.stats.strikes === 1);
  near(w.seenVelocity(crate)[0], vx / k, 1e-9, 'seen speed');
});

test('long press on the safe door does almost nothing; a strike swings it (after time returns)', () => {
  const outcome = (handSpeed, pressSeconds) => {
    const w = world(100);
    const frame = w.addStatic({ shape: 'box', size: [0.1, 1.2, 0.1], pos: [1, 0.6, -0.45], kind: 'safe' });
    const door = w.addBody({ shape: 'box', size: [0.05, 1.0, 0.8], mass: 250, pos: [1, 0.6, 0], kind: 'door', grabbable: false, damping: 0.05 });
    w.entities.get(door).body.angularDamping = 0.8;   // a heavy safe door on stiff hinges
    w.hinge(frame, door, { pivotA: [0, 0, 0.05], axisA: [0, 1, 0], pivotB: [0, 0, -0.45], axisB: [0, 1, 0] });
    const hand = w.addHand('right');
    hand.pos.set(0.9, 0.6, 0.3); hand.prev.copy(hand.pos);   // fingertips on the door
    run(w, pressSeconds, () => { hand.pos.x += handSpeed * FRAME; });
    w.returnTime(); run(w, 4);
    const q = w.entities.get(door).body.quaternion, angle = 2 * Math.acos(Math.min(1, Math.abs(q.w)));
    return { angle, presses: w.stats.presses };
  };
  const press = outcome(0.01, 3), strike = outcome(4, 0.3);
  assert.ok(press.presses > 50, 'the press was sustained');
  assert.ok(press.angle < 0.35, `press opened the door ${press.angle} rad`);
  assert.ok(strike.angle > 1.0, `strike opened the door only ${strike.angle} rad`);
});

test('grab lifts an object into the player time; a throw enters the world k times faster', () => {
  const k = 50;
  const w = world(k);
  const cup = w.addBody({ shape: 'box', size: [0.08, 0.1, 0.08], mass: 0.3, pos: [0, 1.05, 0], kind: 'cup' });
  w.addStatic({ shape: 'box', size: [1, 1, 1], pos: [0, 0.5, 0], kind: 'table' });
  const hand = w.addHand('right');
  hand.pos.set(0, 1.12, 0); hand.prev.copy(hand.pos);
  assert.equal(w.grab(hand), cup);
  assert.equal(w.entities.get(cup).domain, 'fast');
  run(w, 0.2, () => { hand.pos.x += 5 * FRAME; });
  w.release(hand);
  const e = w.entities.get(cup);
  assert.equal(e.domain, 'slow');
  near(e.body.velocity.x, 5 * k, 0.01, 'world speed after the throw');
});

test('an anchored object keeps the player gravity at any k', () => {
  const w = world(80);
  const ball = w.addBody({ shape: 'sphere', size: [0.1], mass: 0.5, pos: [0, 20, 0] });
  w.anchor(ball);
  run(w, 1);
  near(20 - w.entities.get(ball).body.position.y, G / 2, 0.03, 'player-time fall');
});

test('cross-domain collision conserves world momentum', () => {
  const k = 10;
  const w = new TimeWorld({ k });
  w.slow.gravity.set(0, 0, 0); w.fast.gravity.set(0, 0, 0);
  const fastBall = w.addBody({ shape: 'sphere', size: [0.1], mass: 1, pos: [0, 5, 0] });
  const slowBall = w.addBody({ shape: 'sphere', size: [0.1], mass: 1, pos: [0.5, 5, 0] });
  w.anchor(fastBall, [1, 0, 0]);
  const before = 1 * 1 * k;   // world momentum of the fast ball
  run(w, 1);
  const vs = w.entities.get(slowBall).body.velocity.x, vfPlayer = w.entities.get(fastBall).body.velocity.x;
  near(vs + vfPlayer * k, before, 0.01, 'momentum');
  near(vs, (1 + RESTITUTION) * 0.5 * k, 0.02, 'slow ball speed');
});

test('walking into a parked car shoves it hard and the player does not walk through', () => {
  const w = world(100);
  const car = w.addBody({ shape: 'box', size: [4, 1.4, 1.8], mass: 1200, pos: [3, 0.7, 0], kind: 'car', friction: 0.02 });
  w.player.pos.set(-1, 0, 0); w.player.prev.copy(w.player.pos);
  run(w, 3, () => { w.player.pos.x += 1.4 * FRAME; });
  const rear = w.entities.get(car).body.position.x - 2;
  assert.ok(w.player.pos.x < rear - 0.3 + 0.05, `player at ${w.player.pos.x}, car rear at ${rear}`);
  assert.ok(w.entities.get(car).body.velocity.x > 5, 'the car got a world-time shove');
});

test('a breakable crate shatters from a fast-time strike but not from a gentle touch in normal time', () => {
  const hitWith = (k, v) => {
    const w = world(k);
    const crate = w.addBody({ shape: 'box', size: [0.5, 0.5, 0.5], mass: 10, pos: [1, 0.25, 0], breakable: true });
    const hand = w.addHand('right'); hand.pos.set(0.5, 0.25, 0); hand.prev.copy(hand.pos);
    run(w, 0.3, () => { hand.pos.x += v * FRAME; });
    return w;
  };
  const hard = hitWith(100, 3), soft = hitWith(1, 1);
  assert.equal(hard.stats.broken, 1);
  assert.equal([...hard.entities.values()].filter(e => e.kind === 'crate-piece').length, 8);
  assert.equal(soft.stats.broken, 0);
  assert.ok(BREAK_SPEED > 1.4 * (40 / 14) * 1 / 10);
});

test('same seed and inputs give the same world, bit for bit', () => {
  const play = () => {
    const w = world(30);
    for (let i = 0; i < 5; i++) w.addBody({ shape: 'box', size: [0.4, 0.4, 0.4], mass: 5, pos: [1 + 0.5 * i, 0.2, 0], breakable: true });
    const hand = w.addHand('right'); hand.pos.set(0.4, 0.2, 0); hand.prev.copy(hand.pos);
    run(w, 1, () => { hand.pos.x += 3 * FRAME; });
    w.returnTime(); run(w, 2);
    return JSON.stringify(w.snapshot());
  };
  assert.equal(play(), play());
});

test('the recorder keeps world-time frames for the replay', () => {
  const w = world(1);
  w.addBody({ shape: 'sphere', size: [0.1], mass: 1, pos: [0, 3, 0] });
  run(w, 2);
  assert.ok(Math.abs(w.recorder.frames.length - 120) <= 2, `${w.recorder.frames.length}`);
  assert.ok(Math.abs(w.recorder.last(1).length - 60) <= 2);
});
