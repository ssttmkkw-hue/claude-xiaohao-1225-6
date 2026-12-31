// Treasure Castle: a painted wooden toy castle with a gate that swings, a keep
// with a hidden chest, plank bridges and a jar of coins on the roof.
import { kit } from './kit.js';

const CREAM = ['#f4ead2', '#efe2c4', '#f8f0dc'];
const BLUE = '#5b8def', RED = '#e2574c', YELLOW = '#f7c948';

export default {
  id: 'castle',
  name: 'Treasure Castle',
  icon: 'castle',
  card: ['#6f9bf2', '#3d5fc4'],
  blurb: 'A toy castle with a swinging gate, bridges, a secret chamber and a jar of coins on the roof.',
  focusY: 2.2,
  az: 0.55,
  theme: {
    sky: ['#4f9fee', '#d2ecff', '#bfe3a2'],
    hemi: ['#ffffff', '#7fa860', 0.62],
    sun: { color: '#fff6de', intensity: 2.8, pos: [8, 22, 12] },
    floor: { tex: 'grass', color: '#6cc24a', rim: '#bdb4a2', rimTex: 'stone', rimRough: 0.8, phys: 'felt' },
    ground: ['#cfeab0', '#a9d58a'],
    pedestal: '#8f8778',
    bloom: 0.18,
  },
  build(w) {
    const { B, T, coins } = kit(w);
    const R = 3.7; // half-size of the castle square
    const BH = 0.6; // brick height
    let n = 0;
    const cream = () => CREAM[n++ % 3];

    // A wall of staggered bricks from a to b along one axis.
    const wall = (axis, fixedCoord, from, to, gate) => {
      const len = 0.95;
      for (let row = 0; row < 3; row++) {
        const shift = row % 2 ? len / 2 : 0;
        for (let u = from + shift; u < to - 0.01; u += len) {
          let a = u, b = Math.min(u + len, to);
          if (row % 2 && u === from + shift) {
            // Half brick to square off the staggered row.
            const hb = [from, from + shift];
            place(hb[0], hb[1], row);
          }
          place(a, b, row);
        }
      }
      function place(a, b, row) {
        const mid = (a + b) / 2, size = b - a - 0.012;
        if (size < 0.2) return;
        if (gate && row < 2 && mid > gate[0] && mid < gate[1]) return;
        const y = row * (BH + 0.002);
        if (axis === 'x') B(mid, y, fixedCoord, size, BH, 0.55, { c: cream() });
        else B(fixedCoord, y, mid, 0.55, BH, size, { c: cream() });
      }
    };
    const top = 3 * (BH + 0.002);
    const inner = R - 0.75;
    wall('x', -R, -inner, inner);
    wall('z', -R, -inner, inner);
    wall('z', R, -inner, inner);
    // Front wall with a gateway; a long lintel spans the opening.
    wall('x', R, -inner, inner, [-1.0, 1.0]);
    B(0, 2 * (BH + 0.002), R, 2.86, BH, 0.55, { c: BLUE });

    // Battlements.
    for (const u of [-2.3, -1.15, 1.15, 2.3]) {
      B(u, top, -R, 0.5, 0.4, 0.55, { c: BLUE });
      B(u, top, R, 0.5, 0.4, 0.55, { c: RED });
    }
    for (const u of [-2.3, 2.3]) {
      B(-R, top, u, 0.55, 0.4, 0.5, { c: YELLOW });
      B(R, top, u, 0.55, 0.4, 0.5, { c: YELLOW });
    }

    // Hollow corner towers: two rings of four blocks, a cap and a cone roof.
    const tower = (x, z, roof, prize) => {
      const L = 1.05, t = 0.42, hh = 1.0;
      for (let ring = 0; ring < 2; ring++) {
        const y = ring * (hh + 0.002);
        const s = (L - t) / 2;
        B(x - s, y, z - (L + t) / 2 + t, L, hh, t, { c: cream() });
        B(x + s, y, z + (L + t) / 2 - t, L, hh, t, { c: cream() });
        B(x + (L + t) / 2 - t, y, z - s, t, hh, L, { c: cream() });
        B(x - (L + t) / 2 + t, y, z + s, t, hh, L, { c: cream() });
      }
      const capY = 2 * (hh + 0.002);
      B(x, capY, z, 1.7, 0.2, 1.7, { c: BLUE });
      w.cone({ p: [x, capY + 0.2 + 0.6, z], r: 0.8, h: 1.2, c: roof, mat: 'balsa' });
      // Something hidden in the hollow.
      if (prize === 'coins') coins(x, 0, z, 5);
      else T(prize, x, 0, z, { secret: prize === 'diamond' });
    };
    tower(-R, -R, RED, 'diamond');
    tower(R, -R, BLUE, 'emerald');
    tower(-R, R, BLUE, 'coins');
    tower(R, R, RED, 'ruby');

    // The gate: two doors hinged on the gateposts.
    w.door({ p: [-1.0, 0, R], s: [0.98, 1.16, 0.14], ry: 0, c: '#8a5a2b', min: -1.7, max: 1.7 });
    w.door({ p: [1.0, 0, R], s: [0.98, 1.16, 0.14], ry: Math.PI, c: '#8a5a2b', min: -1.7, max: 1.7 });

    // The keep. Ground floor hides the royal chest behind thin panels.
    const kh = 1.6;
    for (const [x, z] of [[-1.15, -1.15], [1.15, -1.15], [-1.15, 1.15], [1.15, 1.15]]) B(x, 0, z, 0.5, kh, 0.5, { c: RED });
    B(0, 0, -1.2, 1.76, kh - 0.02, 0.16, { c: cream() });
    B(-1.2, 0, 0, 0.16, kh - 0.02, 1.76, { c: cream() });
    B(1.2, 0, 0, 0.16, kh - 0.02, 1.76, { c: cream() });
    B(0, 0, 1.2, 1.76, kh - 0.02, 0.16, { c: cream() });
    w.chest([0, 0, 0], { tier: 'royal', secret: true });
    B(0, kh, 0, 3.0, 0.2, 3.0, { c: BLUE });
    // Upper room: open pillars with gems, then the roof and the coin jar.
    const y2 = kh + 0.2;
    for (const [x, z] of [[-0.95, -0.95], [0.95, -0.95], [-0.95, 0.95], [0.95, 0.95]]) B(x, y2, z, 0.4, 1.0, 0.4, { c: YELLOW });
    T('sapphire', -0.3, y2, 0.2);
    T('amethyst', 0.35, y2, -0.25);
    T('topaz', 0.1, y2, 0.5);
    B(0, y2 + 1.0, 0, 2.4, 0.2, 2.4, { c: RED });
    w.jar([0, y2 + 1.2, 0], { coins: 21, r: 0.62, h: 1.15 });

    // Plank bridges from the walls to the keep, with coins to shake off.
    B(-2.45, top, 0, 2.4, 0.1, 0.9, { c: '#c9995a' });
    B(2.45, top, 0, 2.4, 0.1, 0.9, { c: '#c9995a' });
    for (const x of [-2.9, -2.3, 2.3, 2.9]) coins(x, top + 0.1, 0, 2);
    T('star', 0, top + 0.1 + 0.2, -R, {});

    // Courtyard and outside.
    w.mystery([2.2, 0, -2.2]);
    coins(-2.3, 0, 2.2, 4, 'silver');
    coins(2.3, 0, 2.3, 4, 'silver');
    T('capsule', -2.2, 0, -2.2);
    // A cart of gold just outside the gate, and a battering ram on a seesaw.
    T('goldbrick', 0, 0, 6.2, { ry: 0.3 });
    coins(-4.9, 0, 5.3, 4);
    coins(5.6, 0, -4.9, 4);
    w.barrel({ p: [5.4, 0.42, 1.2], axis: 'z' });
    w.barrel({ p: [-5.6, 0.48, -1.5] });
    coins(-5.6, 0.96, -1.5, 3);
  },
};
