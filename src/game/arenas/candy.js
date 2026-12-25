// Candy Factory: a roller conveyor, a paddle wheel, jelly spring pads, a big
// start button and a gumball jar on a striped column.
import * as THREE from 'three';
import { kit } from './kit.js';

const PINK = '#ff7eb6', MINT = '#7ee0c3', LEMON = '#ffe066', GRAPE = '#a77bf3', SKY = '#6ec9ff', CREAM = '#fff4e0';

export default {
  id: 'candy',
  name: 'Candy Factory',
  icon: 'candy',
  card: ['#ff8fc0', '#e0508f'],
  blurb: 'Press the big button to start the machines. Rollers, a paddle wheel and jelly pads send sweets flying.',
  focusY: 2.0,
  az: 0.45,
  theme: {
    sky: ['#ff9fd0', '#ffe6f2', '#fff2c7'],
    hemi: ['#ffffff', '#ffb3d1', 0.72],
    sun: { color: '#fff2f7', intensity: 2.6, pos: [7, 22, 12] },
    floor: { tex: 'checker', color: '#ffffff', rough: 0.35, rim: '#ff7eb6', rimTex: null, rimRough: 0.25, phys: 'candy' },
    ground: ['#fff0f6', '#ffd3e6'],
    pedestal: '#ff9ac4',
    bloom: 0.26,
  },
  build(w) {
    const { B, F, C, T, coins, deco } = kit(w);

    // --- conveyor ------------------------------------------------------------
    const belt = w.rollers({ p: [-5.4, 1.25, -2.2], count: 9, ry: 0, speed: 7, c: PINK, railColor: GRAPE });
    // Cargo waiting on the belt.
    const beltTop = 1.25 + 0.2;
    w.mystery([-4.9, beltTop, -2.2]);
    T('capsule', -4.0, beltTop, -2.2);
    T('goldbrick', -3.1, beltTop, -2.2, { ry: 1.2 });
    B(-2.2, beltTop, -2.2, 0.55, 0.55, 0.55, { mat: 'candy', c: LEMON });
    T('capsule', -2.2, beltTop + 0.55, -2.2);
    // The belt drops its load onto a jelly pad.
    const pad1 = w.springPad({ p: [-0.6, 0, -2.2], r: 0.8, power: 11, c: PINK, push: 2.4 });

    // --- paddle wheel ---------------------------------------------------------
    const wheel = w.spinner({ p: [2.6, 0, 2.2], r: 2.1, arms: 2, h: 0.55, speed: 2.6, colors: [PINK, SKY] });
    // Sweets standing in the wheel's path.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.39;
      const x = 2.6 + Math.cos(a) * 1.45, z = 2.2 + Math.sin(a) * 1.45;
      if (i % 2) coins(x, 0, z, 3, i % 4 === 1 ? 'gold' : 'silver');
      else C(x, 0, z, 0.3, 0.42, { mat: 'candy', c: [MINT, LEMON, GRAPE, SKY][(i / 2) % 4] });
    }

    // --- the big button ----------------------------------------------------------
    w.button({ p: [-2.6, 0, 3.6], c: '#ff4d5e', cooldown: 4, onPress: () => { belt.start(6); wheel.start(6); } });
    // Sign post so the button is easy to find.
    C(-3.6, 0, 3.6, 0.07, 1.5, { mat: 'candy', c: '#ffffff', fixed: true });
    const sign = deco(new THREE.BoxGeometry(1.0, 0.5, 0.08), w.lib.get('candy', '#ff4d5e'), [-3.6, 1.65, 3.6], { ry: 0.5 });
    sign.userData.ownGeometry = true;

    // --- gumball jar on a striped column ---------------------------------------
    for (let i = 0; i < 4; i++) C(0.4, i * 0.45, -5.2, 0.7, 0.45, { mat: 'candy', c: i % 2 ? '#ffffff' : '#ff4d5e', fixed: true });
    w.jar([0.4, 1.8, -5.2], { coins: 24, r: 0.72, h: 1.3, tough: 2.0, fill: ['gold', 'gold', 'silver', 'gold'] });

    // --- wafer tower: wafers on marshmallow columns, a chest on top -------------
    const tx = 4.4, tz = -2.6;
    let y = 0;
    for (let level = 0; level < 3; level++) {
      for (const [x, z] of [[-0.6, -0.4], [0.6, -0.4], [-0.6, 0.4], [0.6, 0.4]]) C(tx + x, y, tz + z, 0.26, 0.62, { mat: 'candy', c: level % 2 ? CREAM : PINK });
      if (level === 0) T('ruby', tx, y, tz);
      if (level === 1) T('emerald', tx, y, tz);
      if (level === 2) coins(tx, y, tz, 4);
      y += 0.622;
      B(tx, y, tz, 2.0, 0.18, 1.5, { mat: 'candy', c: '#e9b872' });
      y += 0.182;
    }
    w.chest([tx, y, tz], { tier: 'wood', ry: -0.4 });

    // --- high shelf of prize capsules, reachable with a bounce ------------------
    F(-4.6, 3.1, 1.2, 2.6, 0.16, 1.3, { mat: 'candy', c: GRAPE });
    for (const x of [-5.5, -3.7]) C(x, 0, 1.2, 0.14, 3.1, { mat: 'candy', c: '#ffffff', fixed: true });
    for (const x of [-5.3, -4.6, -3.9]) T('capsule', x, 3.26, 1.2);
    T('star', -4.6, 3.26, 0.8);
    w.springPad({ p: [-4.6, 0, 3.0], r: 0.75, power: 13.5, c: MINT, push: 0.6 });
    w.springPad({ p: [6.4, 0, -0.2], r: 0.75, power: 12, c: LEMON });

    // --- macaron stacks and jelly cubes ---------------------------------------
    const macaron = (x, z, n) => {
      for (let i = 0; i < n; i++) C(x, i * 0.302, z, 0.42, 0.3, { mat: 'candy', c: [PINK, MINT, LEMON, GRAPE, SKY][(i + Math.round(x)) % 5 < 0 ? 0 : Math.abs(i + Math.round(x)) % 5] });
      return n * 0.302;
    };
    let h = macaron(-1.0, 0.6, 5);
    T('sapphire', -1.0, h, 0.6);
    h = macaron(1.2, -1.0, 4);
    T('amethyst', 1.2, h, -1.0);
    h = macaron(-6.4, -5.0, 3);
    coins(-6.4, h, -5.0, 4);
    for (const [x, z, c] of [[5.6, 5.0, MINT], [6.3, 4.3, PINK], [5.9, 4.7, LEMON]]) {
      B(x, c === LEMON ? 0.6 : 0, z, 0.6, 0.6, 0.6, { mat: 'rubber', c, bevel: 0.12 });
    }
    T('topaz', 5.9, 1.2, 4.7);
    // Lollipops (scenery).
    for (const [x, z, c] of [[-7.6, 0.2, PINK], [7.4, -5.2, SKY], [-1.2, -7.8, LEMON]]) {
      C(x, 0, z, 0.09, 2.6, { mat: 'candy', c: '#ffffff', fixed: true });
      const pop = deco(new THREE.CylinderGeometry(0.8, 0.8, 0.22, 32), w.lib.get('candy', c), [x, 3.0, z], { rx: Math.PI / 2 });
      pop.rotation.y = Math.atan2(x, z);
      pop.rotation.order = 'YXZ';
    }
    void pad1;
  },
};
