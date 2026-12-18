# Physics of two times

## The rule

World ("slow domain") time *t*, player ("fast domain") time τ, clock factor *k* ≥ 1:

    dt = dτ / k

The slow domain is a cannon-es world stepped in world time. The fast domain (the player's hands, body, held and anchored objects) is a second cannon-es world stepped in player time. Static geometry (ground, buildings, table) exists in both.

## Consequences, as tested in `tests/core.test.js`

| Effect | Formula | Test |
| --- | --- | --- |
| Free fall seen by the player | s = ½·(g/k²)·τ² | k = 10 and 100, within 5 % |
| Seen velocity | v_seen = v_world / k | red car 12 m/s looks 0.12 m/s at k = 100 |
| Hand speed in the world | v_world = k·v_player | strike test |
| Strike (first contact) | J = (1+e)·μ·v_rel, μ = m_hand·m/(m_hand+m), v_rel in world time | crate 10 kg at k = 100, hand 3 m/s: 120 m/s world, within 20 % |
| Sustained press | J ≤ F_max·dt per step, F_max = 400 N | heavy safe door: press 3 s → < 0.35 rad; strike → > 1 rad |
| Throw | v_world = k·v_hand | cup 5 m/s at k = 50 → 250 m/s |
| Anchor | object integrated in player time | falls g/2 in 1 s at k = 80 |
| Cross-domain momentum | m_slow·v_slow + m_fast·k·v_fast conserved | within 1 % |

Constants (`src/core/timeworld.js`): hand 4 kg, body 80 kg (two spheres), press 400 N, restitution 0.4 across domains, lift limit 25 kg, break 9 m/s, k from 1 to 300 (eased at 1.6 ln-units per player second).

## Stepping

Each player frame is split into sub-steps so that a hand moves at most 2 cm and neither world steps more than 1/240 s at once. Cross-domain contacts are tested on sphere proxies (fast side) against boxes and spheres (slow side) after every sub-step. A contact's first sub-step is a strike; later sub-steps of the same contact are a press.

## Friction

cannon-es friction was measured to make a sliding box tumble and to ignore the friction coefficient (0.1 and 0.4 gave identical results; with friction 0 the box slides correctly). The game therefore switches cannon friction off and applies Coulomb friction itself on resting contacts (normal within ~53° of vertical): deceleration at most μ·g, reaction on the lower body if it is dynamic, spin damped with the same μ. Cars use μ = 0.015 (rolling).

## Determinism

Same seed and same inputs give the same world bit for bit (test). Randomness comes from a Park–Miller generator in `TimeWorld`; the client adds visual randomness only (rain, building windows).

## Known simplifications

- Fast-side shapes are spheres for cross-domain contacts (bounding sphere of held objects).
- Held objects are kinematic: they push slow objects through the strike/press model, not as rigid bodies.
- The player's body only collides with heavy slow objects (≥ 60 kg) and static geometry; lighter ones are struck.
- Breaking splits a box into eight boxes; no fracture patterns yet.
