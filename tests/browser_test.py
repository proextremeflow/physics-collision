"""Desktop mode of the built game (dist/index.html) in headless Chromium without a GPU.
Walks, strikes, grabs, throws, anchors, returns time, replays and switches the view; saves
screenshots to docs/screens/. VR itself needs a headset and is not covered here."""
import math, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
page_url = (root / 'dist/index.html').as_uri()
shots = root / 'docs/screens'; shots.mkdir(parents=True, exist_ok=True)
errors = []
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'), headless=True, args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport={'width': 1280, 'height': 720})
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.add_init_script('window.TEST_MODE=1')
    page.goto(page_url)
    js = page.evaluate
    def frames(seconds, hold=()):
        for k in hold: js(f'game.keys.add("{k}")')
        js(f'(()=>{{for(let i=0;i<{round(seconds*72)};i++)game.frame(1/72)}})()')
        for k in hold: js(f'game.keys.delete("{k}")')
    def shot(name): page.screenshot(path=str(shots / name), type='jpeg', quality=82)
    def aim_at(x, y, z):
        p = js('[game.rig.position.x, game.rig.position.z]')
        dx, dz, dy = x - p[0], z - p[1], y - 1.65
        js(f'game.aim({math.atan2(-dx, -dz)}, {math.atan2(dy, math.hypot(dx, dz))})')

    frames(0.5)
    st = js('game.stats()')
    assert abs(st['k'] - 60) < 1e-6 and st['broken'] == 0, st
    assert 'Twój zegar' in js('document.getElementById("hud").textContent')
    shot('01-slow-street.jpg')
    print('Start: clock x60, street in slow time, HUD OK')

    # 1. The red car crawls: 2 s of player time is 1/30 s of world time.
    red = js('game.level.cars[0]')
    x0 = js(f'game.world.entities.get({red}).body.position.x'); frames(2); x1 = js(f'game.world.entities.get({red}).body.position.x')
    assert abs((x1 - x0) - 12 * 2 / 60) < 0.05, (x0, x1)
    print('Red car moved %.2f m in 2 s of player time (12 m/s world)' % (x1 - x0))

    # 2. Walk to the crates and strike the stack.
    aim_at(-3, 0.9, 6.2)
    frames(1.25, hold=['KeyW'])
    aim_at(-3, 0.75, 6.2)
    for _ in range(4):
        js('game.strike()'); frames(0.35)
    st = js('game.stats()')
    assert st['strikes'] >= 1, st
    shot('02-strike-crates.jpg')
    print('Strikes on the crate stack:', st['strikes'], 'broken already:', st['broken'])

    # 3. Grab a cup from the café table and throw it at the shop window.
    js('game.rig.position.set(1.6, 0, 5.5)')
    aim_at(2.0, 0.98, 5.85)
    held = js('game.grabAhead()')
    assert held, 'grab failed'
    assert js(f'game.world.entities.get({held}).domain') == 'fast'
    frames(0.2)
    aim_at(10.4, 1.4, 6.95)
    page.mouse.move(640, 360); page.mouse.down(button='right'); page.mouse.up(button='right')
    frames(0.5)
    e = js(f'(()=>{{const e=game.world.entities.get({held});return [e.domain, e.body.velocity.length()]}})()')
    assert e[0] == 'slow' and e[1] > 100, e
    print('Cup thrown: back in world time at %.0f m/s (world)' % e[1])
    shot('03-cup-in-flight.jpg')

    # 4. Anchor the ball in the player's time: it falls normally for the player.
    js('game.rig.position.set(1.0, 0, 5.8)')
    aim_at(1.0, 0.26, 5.0)
    ball = js('game.grabAhead()')
    assert ball
    js('game.handR.pos.y += 1.0')
    frames(0.1)
    page.keyboard.press('f')
    y0 = js(f'game.world.entities.get({ball}).body.position.y'); frames(0.3); y1 = js(f'game.world.entities.get({ball}).body.position.y')
    assert js(f'game.world.entities.get({ball}).domain') == 'fast' and y0 - y1 > 0.3, (y0, y1)
    print('Anchored ball fell %.2f m in 0.3 s of player time (world objects: ~0)' % (y0 - y1))
    page.keyboard.press('g')

    # 5. Time returns: the accumulated momentum is released.
    page.keyboard.press('t')
    frames(5)
    st = js('game.stats()')
    glass = js('game.level.glass.filter(id=>game.world.entities.get(id).body.sleepState!==2).length')
    assert st['k'] < 1.01, st
    assert st['broken'] >= 1 or glass > 0, (st, glass)
    js('game.aim(-1.2, -0.15)'); frames(0.05)
    shot('04-time-returns.jpg')
    print('Time back to x1: broken %d, glass shards moving %d, world energy %.0f kJ' % (st['broken'], glass, st['energy'] / 1000))

    # 6. Replay at half speed.
    js('game.startReplay(5)')
    assert js('!!game.replay')
    frames(4)
    shot('05-replay.jpg')
    frames(8)
    assert not js('!!game.replay')
    print('Replay of the last 5 s of world time played and ended')

    # 7. Third-person view.
    page.keyboard.press('v'); frames(0.1)
    assert js('game.view.third')
    shot('06-third-person.jpg')
    page.keyboard.press('v')
    print('View toggle eyes / behind the back OK')
    browser.close()

assert not errors, errors
print('OK  desktop mode in the browser')
