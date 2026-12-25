# Brick & Roll

A playful two-player 3D physics treasure game for the browser. Two friends share one
table, take turns launching balls into handcrafted toy structures, and keep whatever
treasure they knock loose. Nothing is rebuilt between turns: the block you loosen is
the block your friend brings down.

Built with Three.js and the Rapier rigid-body engine. Everything is procedural —
geometry, textures, sound effects and music are generated in code, so there are no
asset downloads, no accounts and no external services.

## Play

```bash
npm install
npm run dev
```

Then open the address Vite prints. To make a single self-contained file:

```bash
npm run build
```

`dist/index.html` contains the whole game (engine, physics WASM, styles) and can be
opened straight from disk or hosted anywhere as a static file.

## How to play

| Action | Mouse / touch | Keyboard |
| --- | --- | --- |
| Aim and set power | Drag back from the ball; sideways steers, further back is harder | Arrow keys aim, hold Space to charge |
| Launch | Let go | Release Space |
| Loft (arc height) | Slider on the right | W / S |
| Walk around the table | Drag anywhere else (the launcher moves with you) | A / D |
| Zoom | Scroll or pinch | |
| Choose a ball | Tap it in the tray | 1 – 9 |
| Reset the camera | Settings → Reset camera | C |
| Ghost ball: turn solid | Tap during flight | |

Treasure is yours when you knock it loose, tip it out of its container, or touch it
with your ball. Blocks pushed off the table score a little too.

### Modes

- **Friendly Competition** — seven shots each on one shared arena; most treasure wins.
- **Cooperative Treasure Hunt** — share fourteen shots and empty the arena together.
- **Free Play Sandbox** — unlimited shots, every ball unlocked, rebuild or change
  arena whenever you like.

### Arenas

| Arena | What makes it different |
| --- | --- |
| The Wooden Tower | A tall stacking tower with gems between its layers, a pendulum, a seesaw and a domino run |
| Treasure Castle | Block walls, hollow corner towers, hinged gates and a royal chest sealed inside the keep |
| Pirate Island | A deck on barrels, a rope bridge, a cargo crate on a rope and a chest in the crow's nest |
| Candy Factory | A conveyor, a spinner and spring pads, all switched on by a big red button |
| Golden Temple | Crystal columns, a golden urn, a sealed vault and a boulder trap with a pressure plate |
| Cosmic Playground | Moon-gravity dome, an anti-gravity column, portals, a gliding shuttle and a prize pod |

### Balls

Classic is always available. Everyone starts with Heavy, Bouncy, Mini and two random
specials; more are won from mystery boxes and prize capsules.

Heavy · Bouncy · Split · Magnetic · Mini · Ghost · Ice · Shockwave · Golden · Rainbow

## How it is put together

```
src/
  main.js              boot: physics, stage, audio, UI, game, controls
  core/physics.js      Rapier world, fixed timestep, collision groups, contact events
  core/materials.js    physical material table + procedural textures and materials
  render/              stage (renderer, lights, post-processing, themes), models,
                       camera rig, aim guide
  fx/effects.js        pooled particles, confetti, collect animations
  audio/audio.js       synthesised impact sounds and generative music (WebAudio)
  game/arenaWorld.js   entities, treasure, containers and every mechanism
                       (seesaw, pendulum, door, spinner, conveyor, spring pad,
                       rope, button, gravity zone, portals, bridge…)
  game/arenas/         the six arenas, each a small declarative build function
  game/balls.js        ball catalogue
  game/match.js        pure match state: turns, shots, inventory, scoring, awards
  game/game.js         turn flow, ball effects, rewards, announcements
  input/controls.js    pointer, touch and keyboard input
  ui/ui.js             menu, HUD, banners, settings, summary
```

Notes on the simulation:

- Fixed 60 Hz physics step with render interpolation; slow motion scales the clock,
  not the step.
- Balls use continuous collision detection; resting bodies sleep.
- Every impact is measured from pre-step velocities and reduced mass. That one
  number drives sound volume, dust, camera shake, glass breaking, chest lids and
  rope snapping, so what you hear and see always matches what happened.
- No scripted destruction: towers fall because their supports moved.

### Ready for online play

Match state, input and simulation are deliberately separate:

- `Match` holds no rendering or physics references and serialises with `toJSON()`.
- A turn is one small command, `{ ball, az, yaw, loft, power }`, passed to
  `Game.executeShot(cmd)`. Local controls build that command; a network layer could
  send the same object to the other player.
- Arenas are built from data by deterministic functions, so both sides can construct
  the same table.

## Testing

The build was exercised headlessly in Chromium: every arena settles without drift,
each mechanism was triggered with aimed shots, full matches were played to the
summary screen in all three modes (desktop and phone-portrait layouts), and repeated
arena switches were checked for leaked GPU or physics resources.

## Credits

The interface uses the Fredoka and Nunito typefaces (SIL Open Font License 1.1),
embedded as a latin subset. Three.js and Rapier are used under their MIT and
Apache-2.0 licences.
