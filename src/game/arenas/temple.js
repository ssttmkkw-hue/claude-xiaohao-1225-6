// Golden Temple: heavy stone pillars under a slab roof, crystal props that
// shatter, a boulder waiting above a ramp, a golden urn and a sealed shrine.
import * as THREE from 'three';
import { kit } from './kit.js';

const STONE = '#cbbf9f', DARK = '#a6997c', MOSS = '#8fa27a';

export default {
  id: 'temple',
  name: 'Golden Temple',
  icon: 'temple',
  card: ['#f2b84b', '#b8742a'],
  blurb: 'Heavy pillars, brittle crystal props, a golden urn and a boulder that only needs a nudge.',
  focusY: 2.6,
  az: 0.7,
  theme: {
    sky: ['#f0a04b', '#ffe1ad', '#5e7d4b'],
    hemi: ['#ffe9c4', '#5e7d4b', 0.6],
    sun: { color: '#ffd9a0', intensity: 3.0, pos: [13, 18, 7] },
    fill: '#9fd0ff',
    floor: { tex: 'tiles', color: '#cdb98f', rim: '#9c8c6c', rimTex: 'stone', rimRough: 0.9, phys: 'stone' },
    ground: ['#86a86a', '#5e7d4b'],
    pedestal: '#7d7058',
    bloom: 0.24,
  },
  build(w) {
    const { B, F, C, T, coins, deco } = kit(w);

    // Stepped base (immovable).
    F(0, 0, 0, 9.4, 0.5, 6.6, { mat: 'stone', c: DARK });
    F(0.6, 0.5, 0, 6.6, 0.5, 4.8, { mat: 'stone', c: STONE });
    const base = 1.0;

    // Six columns: four stone, two crystal. Lintels and a slab roof on top.
    const ph = 2.4;
    const cols = [[-1.8, -1.6], [0.6, -1.6], [3.0, -1.6], [-1.8, 1.6], [0.6, 1.6], [3.0, 1.6]];
    cols.forEach(([x, z], i) => {
      const crystal = i === 1 || i === 3;
      if (crystal) {
        B(x, base, z, 0.5, ph, 0.5, { mat: 'glass', look: 'gem', c: '#7fe8ff', data: { breakable: 0.9 }, density: 0.9 });
      } else {
        C(x, base, z, 0.36, 0.3, { mat: 'stone', c: DARK, density: 1.3 });
        C(x, base + 0.302, z, 0.3, ph - 0.604, { mat: 'stone', c: STONE, density: 1.1 });
        C(x, base + ph - 0.3, z, 0.36, 0.3, { mat: 'stone', c: DARK, density: 1.3 });
      }
    });
    const ly = base + ph + 0.004;
    for (const x of [-1.8, 0.6, 3.0]) B(x, ly, 0, 0.7, 0.4, 4.1, { mat: 'stone', c: STONE, density: 1.2 });
    const ry = ly + 0.402;
    B(-0.875, ry, 0, 2.85, 0.28, 4.4, { mat: 'stone', c: DARK, density: 1.0 });
    B(2.075, ry, 0, 2.85, 0.28, 4.4, { mat: 'stone', c: DARK, density: 1.0 });
    // Offerings on the roof.
    const rt = ry + 0.28;
    T('ruby', -1.2, rt, 0.8);
    T('emerald', 0.2, rt, -0.9);
    T('topaz', 2.3, rt, 0.4);
    T('star', 0.6, rt, 0.1);
    coins(-0.9, rt, -1.3, 4);
    coins(2.9, rt, -1.2, 4);

    // The golden urn under the roof: tip it to spill the coins.
    w.jar([0.6, base, 0], { look: 'gold', coins: 24, r: 0.7, h: 1.25 });
    w.totalValue += 0;
    T('goldbrick', -1.0, base, 0.1, { ry: 0.6 });
    T('goldbrick', 2.2, base, -0.2, { ry: -0.4 });

    // The boulder on its ledge, with a ramp aimed at the columns.
    F(-8.3, 0, 1.0, 2.0, 2.75, 2.2, { mat: 'stone', c: DARK });
    w.fixedBox({ p: [-5.05, 1.73, 1.0], s: [4.9, 0.3, 1.9], rz: -0.365, mat: 'stone', c: STONE });
    for (const z of [0.0, 2.0]) w.fixedBox({ p: [-5.05, 1.96, z], s: [4.9, 0.26, 0.16], rz: -0.365, mat: 'stone', c: DARK });
    const boulder = w.ball({ r: 0.72, p: [-8.0, 2.75 + 0.72, 1.0], mat: 'stone', c: '#9c917c', density: 1.6, angDamp: 0.5 });
    // A small chock keeps it honest...
    const chock = B(-7.2, 2.75, 1.0, 0.22, 0.26, 1.2, { mat: 'wood', c: '#a9743c' });
    // ...until somebody steps on the trap plate out front.
    w.button({
      p: [-5.2, 0, 4.6], c: '#ffb62e', cooldown: 9999,
      onPress: () => {
        if (chock.body) { chock.body.wakeUp(); chock.body.applyImpulse({ x: 0.1, y: 0.22, z: 0.2 }, true); }
        if (boulder.body) { boulder.body.wakeUp(); boulder.body.applyImpulse({ x: boulder.body.mass() * 3.2, y: 0, z: 0 }, true); }
        w.onEvent?.('trap', { p: boulder.p1 });
      },
    });

    // Shrine on crystal legs, carrying a royal chest.
    const sx = -1.6, sz = -5.3;
    for (const [x, z] of [[-0.75, -0.55], [0.75, -0.55], [-0.75, 0.55], [0.75, 0.55]]) {
      B(sx + x, 0, sz + z, 0.26, 1.3, 0.26, { mat: 'glass', look: 'gem', c: '#b9f5ff', data: { breakable: 0.55 }, density: 0.9 });
    }
    B(sx, 1.302, sz, 2.1, 0.22, 1.6, { mat: 'stone', c: STONE, density: 1.0 });
    w.chest([sx, 1.524, sz], { tier: 'royal', ry: 0.15 });

    // Sealed vault with a hinged stone door: the diamond is inside.
    const vx = 5.6, vz = 4.3;
    F(vx, 0, vz - 0.75, 1.9, 1.3, 0.2, { mat: 'stone', c: DARK });
    F(vx + 0.85, 0, vz, 0.2, 1.3, 1.3, { mat: 'stone', c: DARK });
    F(vx - 0.85, 0, vz, 0.2, 1.3, 1.3, { mat: 'stone', c: DARK });
    F(vx, 1.3, vz, 1.9, 0.2, 1.7, { mat: 'stone', c: MOSS });
    w.door({ p: [vx - 0.75, 0, vz + 0.75], s: [1.5, 1.2, 0.16], ry: 0, mat: 'stone', c: STONE, density: 0.9, min: -1.8, max: 0.05 });
    T('diamond', vx, 0, vz, { secret: true });
    coins(vx - 0.4, 0, vz - 0.3, 3);

    // Gold brick pyramid on the lower step, stone on the bottom rows.
    const px = 3.4, pz = 2.85;
    for (const x of [-0.66, 0, 0.66]) B(px + x, 0.5, pz, 0.62, 0.24, 0.3, { mat: 'stone', c: DARK, density: 1.2 });
    for (const x of [-0.33, 0.33]) T('goldbrick', px + x, 0.742, pz);
    T('goldbrick', px, 0.984, pz);

    // Loose offerings and jungle scenery.
    coins(-3.6, 0.5, 2.6, 4);
    coins(-3.9, 0.5, -2.4, 4, 'silver');
    w.mystery([4.4, 0.5, -2.7]);
    T('capsule', 0.4, 0, 5.6);
    T('sapphire', -6.2, 0, -3.6);
    for (const [x, z] of [[-4.2, 3.0], [-4.2, -3.0]]) {
      C(x, 0.5, z, 0.3, 1.1, { mat: 'stone', c: DARK, fixed: true });
      const flame = deco(new THREE.SphereGeometry(0.24, 12, 10), w.lib.get('neon', '#ffb347'), [x, 1.85, z], { shadow: false });
      flame.scale.y = 1.5;
    }
    for (const [x, z, s] of [[8.6, -4.6, 1.1], [-6.8, 6.6, 0.9], [8.2, 0.2, 0.7], [-2.6, -8.6, 0.8]]) {
      deco(new THREE.IcosahedronGeometry(s, 1), w.lib.get('plastic', '#4f9a58', { flatShading: true, roughness: 0.9 }), [x, s * 0.6, z]);
    }
  },
};
