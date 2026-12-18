// The first level runs stably: nothing explodes on its own, traffic moves, time returns cleanly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildStreet } from '../src/core/scenario.js';

const FRAME = 1 / 72;
test('Ulica Snerga: idle in slow time, then normal time, without anything breaking by itself', () => {
  const s = buildStreet({ k: 60 }), w = s.world;
  w.addHand('left'); w.addHand('right');
  for (const h of w.hands) { h.pos.set(0, -5, 0); h.prev.copy(h.pos); }   // hands out of the way
  for (let i = 0; i < 72 * 10; i++) w.step(FRAME);                          // 10 s player time
  const red = w.entities.get(s.cars[0]).body;
  assert.ok(Math.abs(red.velocity.x - 12) < 0.3, `red car ${red.velocity.x}`);
  assert.ok(Math.abs(red.position.x - (-34 + 12 * 10 / 60)) < 0.2, 'crawled 2 m');
  assert.equal(w.stats.broken, 0);
  const glassAwake = s.glass.filter(id => w.entities.get(id).body.sleepState !== 2).length;
  assert.equal(glassAwake, 0, 'shop window intact');
  w.returnTime();
  for (let i = 0; i < 72 * 6; i++) w.step(FRAME);
  assert.ok(w.k < 1.001);
  assert.equal(w.stats.broken, 0, 'no breakage without the player');
  for (const id of s.crates) assert.ok(w.entities.get(id).body.position.y > 0.3, 'crate stack still standing');
  const cup = w.entities.get(s.props[0]).body;
  assert.ok(Math.abs(cup.position.y - 0.975) < 0.02, `cups stay on the table (${cup.position.y})`);
});

test('throwing a cup at the crate stack in slow time wrecks it when time returns', () => {
  const s = buildStreet({ k: 80 }), w = s.world;
  const hand = w.addHand('right');
  const cup = w.entities.get(s.props[0]).body;
  hand.pos.set(cup.position.x, cup.position.y + 0.07, cup.position.z); hand.prev.copy(hand.pos);
  assert.equal(w.grab(hand), s.props[0]);
  // Aim at the stack (x ≈ -3, z = 6.2) and throw at 6 m/s.
  const target = [-3, 0.9, 6.2], from = [hand.pos.x, hand.pos.y, hand.pos.z];
  const d = target.map((v, i) => v - from[i]), len = Math.hypot(...d), dir = d.map(v => v / len);
  for (let i = 0; i < 8; i++) { hand.pos.x += dir[0] * 6 * FRAME; hand.pos.y += dir[1] * 6 * FRAME; hand.pos.z += dir[2] * 6 * FRAME; w.step(FRAME); }
  w.release(hand);
  w.returnTime();
  for (let i = 0; i < 72 * 6; i++) w.step(FRAME);
  assert.ok(w.stats.broken >= 1, 'at least one crate shattered');
  assert.ok(w.events.some(e => e.type === 'break'));
});
