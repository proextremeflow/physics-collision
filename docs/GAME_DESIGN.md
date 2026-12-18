# Game design — Hauratrons Physics Collision VR

## Idea

Inspired by Adam Wiśniewski-Snerg's novel *Robot*: one person lives in a different time than the world around them. In this game it is the player. Their clock runs *k* times faster (×1 to ×300). The world does not change its laws; it is only seen from a faster clock. Everything interesting follows from that single rule (see `PHYSICS.md`).

## Core loop

1. **Sculpt** in slow time: the street almost stands still. Walk among crawling cars and hanging rain, strike, push, grab and throw. Every touch stores momentum in the world that it cannot show yet.
2. **Return time** (T / A): the clock eases back to ×1 and the world spends everything you gave it: crates burst, glass shatters, cars slide.
3. **Watch the replay** (P / Y) of the last seconds of world time at half speed.
4. Restart, or slow the clock again in the middle of the chaos and keep sculpting.

## Mechanics (version 0.1)

| Mechanic | What the player does | What happens |
| --- | --- | --- |
| Clock | E/Q, right stick | k eases toward the target; HUD shows world gravity as seen by the player (g/k²) |
| Strike | swing a hand (VR), left mouse button | impulse from a 4 kg fist moving at k·v in world time |
| Press | hold a hand against something | at most 400 N for τ/k of world time: heavy things do not move |
| Grab and throw | grip / right mouse button | objects up to 25 kg join the player's time; on release they rejoin the world with k× the throw speed |
| Time anchor | trigger while releasing / F | the object stays in the player's time: falls normally for the player, at g·k² for the world |
| Body | walking into things | the body (80 kg) strikes slow objects; heavy ones stop the player (they barely move from the player's side) |
| Breakables | crates, bottles | shatter above 9 m/s world impact |
| Glass | shop window | shards sleep until hit, then fall |
| Safe | heavy hinged door | a long press barely opens it; a strike throws it open once time returns |

## Level 1: Ulica Snerga

A fictional street: road with traffic (red car 12 m/s, blue car 10 m/s, parked white car), pavements, café table with cups and bottles, a ball, a stack of six crates, barrels, lamp posts, a shop window, a wall safe. Rain falls at 7 m/s and hangs still in slow time. No people are in the level, by design: the game is about objects and physics, not harming anyone.

## View

First person in VR (eyes). On desktop V switches between eyes and a camera behind the back. Third person in VR is not offered yet: a camera that moves without the head moving is the classic cause of motion sickness. Games that do it well (diorama style, the camera fixed in space while the character moves) are a possible later mode: *Spectator* — a fixed camera on the street while the player watches their avatar's replay.

## Planned (see ROADMAP.md)

Levels with goals (open the safe without touching it for more than a second, stop a car with a thrown object, rebuild a falling stack), a timeline scrubber for the replay, multiplayer (two players with different clocks), haptics scaled with world impulses, Unreal Engine port of `src/core`.
