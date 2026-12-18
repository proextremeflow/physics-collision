// The first level: "Ulica Snerga", a fictional street at the moment the player's clock races ahead.
// Pure data on top of TimeWorld, so the same level runs in tests, in the browser and in VR.
import { TimeWorld } from './timeworld.js';

export const START = { pos: [0, 0, 5.4], yaw: 0 };   // on the pavement, facing the road (−z)

export function buildStreet({ k = 60, seed = 2027 } = {}) {
  const w = new TimeWorld({ k, seed });
  const S = (o) => w.addStatic(o);
  // Ground, road and pavements (y up, the road runs along x).
  S({ shape: 'box', size: [240, 1, 240], pos: [0, -0.5, 0], kind: 'ground' });
  S({ shape: 'box', size: [240, 0.15, 3], pos: [0, 0.075, 5.5], kind: 'pavement' });
  S({ shape: 'box', size: [240, 0.15, 3], pos: [0, 0.075, -5.5], kind: 'pavement' });
  // Buildings: blocks with gaps, facades at z = ±7.
  const blocks = [[-40, 18, 14], [-18, 12, 9], [-2, 10, 16], [14, 14, 11], [34, 16, 20]];
  for (const [x, len, h] of blocks) {
    S({ shape: 'box', size: [len, h, 8], pos: [x, h / 2, 11], kind: 'building' });
    S({ shape: 'box', size: [len * 0.9, h * 0.8, 8], pos: [x + 3, h * 0.4, -11], kind: 'building' });
  }
  const out = { world: w, cars: [], crates: [], props: [], glass: [], safe: null, door: null };
  // Traffic: two cars under way, one parked. Low rolling friction.
  const car = (x, z, vx, colour) => {
    const id = w.addBody({ parts: [{ shape: 'box', size: [4.2, 0.8, 1.8], offset: [0, 0, 0] }, { shape: 'box', size: [2.2, 0.62, 1.6], offset: [-0.25, 0.71, 0] }],
      mass: 1250, pos: [x, 0.62, z], vel: [vx, 0, 0], kind: 'car', label: colour, friction: 0.015, grabbable: false });
    out.cars.push(id); return id;
  };
  car(-34, -2, 12, 'red'); car(42, 2, -10, 'blue'); car(9, -2.9, 0, 'white');
  // A stack of breakable crates on the pavement.
  for (const [i, [x, y]] of [[-3.6, 0], [-3, 0], [-2.4, 0], [-3.3, 1], [-2.7, 1], [-3, 2]].entries())
    out.crates.push(w.addBody({ shape: 'box', size: [0.58, 0.58, 0.58], mass: 12, pos: [x, 0.15 + 0.29 + y * 0.58, 6.2], kind: 'crate', label: 'crate' + i, breakable: true }));
  // A café table with things to grab and throw.
  w.addStatic({ shape: 'box', size: [1.2, 0.05, 0.8], pos: [2.4, 0.9, 6.0], kind: 'table' });
  w.addStatic({ shape: 'box', size: [0.08, 0.75, 0.08], pos: [2.4, 0.525, 6.0], kind: 'table-leg' });
  for (const [i, x] of [2.0, 2.25, 2.5].entries())
    out.props.push(w.addBody({ shape: 'box', size: [0.08, 0.1, 0.08], mass: 0.3, pos: [x, 0.975, 5.85], kind: 'cup', label: 'cup' + i }));
  for (const [i, x] of [2.7, 2.85].entries())
    out.props.push(w.addBody({ shape: 'box', size: [0.07, 0.28, 0.07], mass: 0.8, pos: [x, 1.065, 6.1], kind: 'bottle', label: 'bottle' + i, breakable: true }));
  out.props.push(w.addBody({ shape: 'sphere', size: [0.11], mass: 0.45, pos: [1.0, 0.26, 5.0], kind: 'ball', label: 'ball' }));
  // Barrels and lamp posts (too heavy to lift into the player's time).
  for (const x of [-6, -6.7]) out.props.push(w.addBody({ shape: 'box', size: [0.6, 0.9, 0.6], mass: 60, pos: [x, 0.6, 6.4], kind: 'barrel', grabbable: false }));
  for (const x of [-12, 6, 22]) out.props.push(w.addBody({ shape: 'box', size: [0.16, 4.2, 0.16], mass: 90, pos: [x, 2.25, 4.3], kind: 'lamp', grabbable: false }));
  // Shop window: a pane of glass shards, asleep until something hits it.
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++)
    out.glass.push(w.addBody({ shape: 'box', size: [0.39, 0.49, 0.02], mass: 1.2, pos: [9.2 + i * 0.4, 0.7 + j * 0.5, 6.95], kind: 'glass', grabbable: false, sleep: true }));
  // A wall safe: a strike swings the heavy door, a long press barely moves it.
  out.safe = w.addStatic({ shape: 'box', size: [0.1, 1.2, 0.1], pos: [-8.6, 0.75, 6.85], kind: 'safe' });
  out.door = w.addBody({ shape: 'box', size: [0.9, 1.0, 0.06], mass: 250, pos: [-8.1, 0.75, 6.85], kind: 'door', grabbable: false });
  w.entities.get(out.door).body.angularDamping = 0.8;
  w.hinge(out.safe, out.door, { pivotA: [0.05, 0, 0], axisA: [0, 1, 0], pivotB: [-0.45, 0, 0], axisB: [0, 1, 0] });
  w.player.pos.set(...START.pos); w.player.prev.copy(w.player.pos);
  return out;
}
