// Cosmic Playground: hovering platforms, glowing blocks, a column where things
// fall upwards, a pair of portals, a gliding shuttle and a prize pod.
import * as THREE from 'three';
import { kit } from './kit.js';

const CYAN = '#57e3ff', MAGENTA = '#ff5fd2', LIME = '#b6ff5c', VIOLET = '#9d7bff', AMBER = '#ffc44d';

export default {
  id: 'cosmic',
  name: 'Cosmic Playground',
  icon: 'cosmic',
  card: ['#7b5cff', '#2b1f7a'],
  blurb: 'Floating platforms, a column where gravity runs backwards, portals and a prize pod with a button.',
  focusY: 2.8,
  az: 0.6,
  theme: {
    surround: 'space',
    sky: ['#070620', '#231a5e', '#070620'],
    hemi: ['#8fa0ff', '#3a1f6a', 0.55],
    sun: { color: '#d9e0ff', intensity: 2.2, pos: [8, 22, 10] },
    fill: '#ff7de9',
    fillIntensity: 0.7,
    env: 0.55,
    exposure: 1.1,
    floor: { tex: 'grid', color: '#8088c8', emissive: '#ffffff', rough: 0.4, metal: 0.4, rim: '#2a2f6a', rimTex: null, rimRough: 0.3, rimMetal: 0.6, rimGlow: '#1c1466', phys: 'plastic' },
    bloom: 0.55,
  },
  build(w) {
    const { B, C, T, coins, deco } = kit(w);

    // A hovering disc with a glowing edge and a light beam underneath.
    const platform = (x, y, z, r, color) => {
      C(x, y - 0.24, z, r, 0.24, { mat: 'metal', c: '#3a3f7a', fixed: true });
      const ring = deco(new THREE.TorusGeometry(r, 0.05, 8, 48), w.lib.get('neon', color), [x, y - 0.12, z], { rx: Math.PI / 2, shadow: false });
      ring.userData.ownGeometry = true;
      const beam = deco(new THREE.CylinderGeometry(r * 0.25, r * 0.6, y - 0.24, 24, 1, true),
        w.lib.custom(`beam${color}`, () => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })),
        [x, (y - 0.24) / 2, z], { shadow: false });
      beam.renderOrder = 3;
      return y;
    };
    const cube = (x, y, z, c, s = 0.6) => B(x, y, z, s, s, s, { mat: 'neon', c, bevel: 0.08 });

    // Central platform: a pyramid of glowing cubes around a chest.
    const y1 = platform(0, 2.2, 0, 2.2, CYAN);
    for (const [x, z] of [[-1.0, -1.0], [-0.33, -1.0], [0.33, -1.0], [1.0, -1.0]]) cube(x, y1, z, MAGENTA);
    for (const x of [-0.66, 0, 0.66]) cube(x, y1 + 0.602, -1.0, CYAN);
    for (const x of [-0.33, 0.33]) cube(x, y1 + 1.204, -1.0, LIME);
    T('star', 0, y1 + 1.806, -1.0);
    w.chest([0, y1, 0.3], { tier: 'royal', ry: 0.2 });
    coins(-1.3, y1, 0.6, 4);
    coins(1.3, y1, 0.6, 4);

    // Low platform, front-left.
    const y2 = platform(-4.6, 1.2, 2.4, 1.6, MAGENTA);
    for (const [x, z, c] of [[-0.5, -0.3, VIOLET], [0.15, -0.3, AMBER], [-0.18, 0.4, CYAN]]) cube(-4.6 + x, y2, 2.4 + z, c);
    cube(-4.6 - 0.18, y2 + 0.602, 2.4, LIME);
    T('ruby', -4.6 - 0.18, y2 + 1.204, 2.4);
    w.mystery([-3.9, y2, 3.0]);

    // High platform, back-right, inside a moon-gravity dome.
    const y3 = platform(4.4, 3.5, -2.6, 1.6, LIME);
    for (let i = 0; i < 5; i++) B(4.4 + (i % 2 ? 0.25 : -0.25), y3 + i * 0.262, -2.6, 1.3, 0.26, 0.5, { mat: 'neon', c: [CYAN, MAGENTA, AMBER, VIOLET, LIME][i], ry: i * 0.5 });
    T('emerald', 4.4, y3 + 5 * 0.262, -2.6);
    coins(5.4, y3, -2.0, 3);
    w.gravityZone({ p: [4.4, 0, -2.6], r: 2.6, h: 9, scale: 0.22, drag: 0.996, c: LIME });

    // Top platform with the jackpot chest.
    const y5 = platform(-3.6, 4.4, -3.6, 1.4, AMBER);
    w.chest([-3.6, y5, -3.6], { tier: 'jackpot', ry: 0.8 });
    T('sapphire', -4.4, y5, -3.0);

    // Small platform with the pod button.
    const y4 = platform(3.9, 1.0, 3.9, 1.3, VIOLET);
    // Prize pod floating above the centre; the button empties it.
    const pod = deco(new THREE.SphereGeometry(0.8, 24, 16), w.lib.get('glass', '#ff9df0'), [0, 7.2, 0.2], { shadow: false });
    pod.renderOrder = 2;
    const podRing = deco(new THREE.TorusGeometry(0.95, 0.07, 8, 40), w.lib.get('neon', MAGENTA), [0, 7.2, 0.2], { rx: Math.PI / 2, shadow: false });
    void podRing;
    w.button({
      p: [3.9, y4, 3.9], c: MAGENTA, cooldown: 9999,
      onPress: () => {
        pod.visible = false;
        const drop = ['capsule', 'capsule', 'gold', 'gold', 'gold', 'gold', 'gold', 'gold', 'star'];
        drop.forEach((type, i) => {
          const e = w.treasure(type, [(i % 3 - 1) * 0.5, 7.2 + (i / 3) * 0.3, 0.2 + ((i * 7) % 3 - 1) * 0.4], { loose: true });
          e.looseAt = w.time + 0.5;
        });
        w.onEvent?.('pod', { p: pod.position });
      },
    });

    // The upside-down column: anything inside drifts up and hovers.
    w.gravityZone({ p: [-0.8, 0, 5.4], r: 1.7, h: 6.2, scale: -0.45, c: CYAN });
    for (const [x, z, type] of [[-1.5, 5.0, 'amethyst'], [-0.2, 5.0, 'topaz'], [-0.8, 6.2, 'sapphire'], [-0.8, 5.4, 'capsule']]) {
      const e = w.treasure(type, [x, 5.6, z]);
      e.body.setGravityScale(0, true);
      e.gs = 0;
    }
    for (const [x, z, c] of [[-1.4, 5.9, MAGENTA], [-0.1, 6.0, LIME]]) cube(x, 0, z, c, 0.5);

    // A shuttle gliding between two docks with cargo on board.
    const shuttle = w.mover({ a: [-2.6, 1.0, -7.0], b: [2.2, 1.0, -7.0], s: [1.6, 0.18, 1.2], period: 12, c: AMBER });
    const cargo = [w.treasure('goldbrick', [-2.95, 1.22, -7.0], { ry: 1.57 }), w.treasure('goldbrick', [-2.25, 1.22, -7.0], { ry: 1.57 })];
    cargo.push(...w.coinStack([-2.6, 1.09, -6.6], 3));
    for (const e of cargo) e.ride = shuttle;

    // Portals: in at floor level on the left, out high on the right.
    w.portals([-7.4, 0.75, -1.2, Math.PI / 2], [6.6, 5.6, 1.6, -Math.PI / 2 - 0.5]);

    // Spring pads to reach the platforms.
    w.springPad({ p: [1.8, 0, 3.4], r: 0.75, power: 14, c: CYAN, push: 0.8 });
    w.springPad({ p: [-6.4, 0, -4.6], r: 0.75, power: 15, c: MAGENTA, push: 0.8 });

    // A row of glowing dominoes on the floor.
    w.dominoes(Array.from({ length: 8 }, (_, i) => [6.6 - i * 0.62, -5.6 + i * 0.28]), { mat: 'neon', colors: [CYAN, MAGENTA, LIME, VIOLET, AMBER], s: [0.5, 0.95, 0.15] });
    coins(1.2, 0, -3.3, 4);
    coins(6.9, 0, 0.9, 4, 'silver');
    T('capsule', 7.1, 0, -5.8);
  },
};
