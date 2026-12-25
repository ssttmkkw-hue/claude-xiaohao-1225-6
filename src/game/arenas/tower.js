// The Wooden Tower: a tall stacking-block tower with treasure tucked between
// its layers, a pendulum waiting on a wobbly post, and a run of growing
// dominoes that ends on a seesaw catapult.
import { kit, polar } from './kit.js';

export default {
  id: 'tower',
  name: 'The Wooden Tower',
  icon: 'tower',
  card: ['#eeb260', '#b96f35'],
  blurb: 'A tall stacking tower hiding gems between its layers. Mind the pendulum and the growing dominoes.',
  focusY: 2.7,
  az: 0.75,
  theme: {
    sky: ['#86c3ff', '#dff1ff', '#f3e4c8'],
    hemi: ['#fff6e6', '#b08a5a', 0.6],
    sun: { color: '#fff1d6', intensity: 2.7, pos: [10, 22, 9] },
    floor: { tex: 'felt', color: '#2f9e78', rim: '#b9793f', phys: 'felt' },
    ground: ['#f6ead6', '#ead8bb'],
    pedestal: '#8a5a33',
    bloom: 0.18,
  },
  build(w) {
    const { B, C, T, coins, pedestal } = kit(w);
    const H = 0.422;

    // The main tower. null leaves a slot open, 'gold' makes it a golden brick.
    const tower = w.tower({
      p: [0, 0, 0], layers: 14,
      spec: {
        2: [undefined, null, undefined],
        4: [undefined, 'gold', undefined],
        6: [undefined, null, undefined],
        9: [undefined, 'gold', undefined],
        11: [undefined, null, undefined],
      },
    });
    // Treasure sitting in the open slots (even layers run along x).
    T('ruby', -0.45, 2 * H, 0);
    T('emerald', 0.45, 2 * H, 0);
    coins(-0.5, 6 * H, 0, 3);
    T('sapphire', 0.15, 6 * H, 0);
    coins(0.6, 6 * H, 0, 3, 'silver');
    T('diamond', 0, 11 * H, 0, { secret: true, ry: 0.4 });
    w.chest([0, tower.top, 0], { tier: 'royal', ry: 0.3 });
    T('star', 0.72, tower.top, 0.72);
    coins(-0.75, tower.top, -0.7, 3);

    // Two little side towers with prizes on top.
    const side = (x, z, ry, prize) => {
      const t = w.tower({ p: [x, 0, z], layers: 6, block: [1.5, 0.36, 0.5], ry, c: undefined, spec: { 2: [undefined, null, undefined], 4: [undefined, null, undefined] } });
      T('amethyst', x, 2 * 0.362, z);
      coins(x, 4 * 0.362, z, 3);
      if (prize === 'mystery') w.mystery([x, t.top, z]);
      else T('capsule', x, t.top, z);
      return t;
    };
    side(-3.3, 4.7, 0.5, 'mystery');
    side(0.6, -5.6, 0.2, 'capsule');

    // Pendulum held back on a three-block post. Knock the post away and the
    // weight swings into the tower.
    const pend = w.pendulum({ p: [-3.2, 5.3, 0], length: 3.7, r: 0.46, angle: -1.08, span: 1.35, c: '#d9534f', bobMat: 'candy', density: 3.4 });
    const [bx, by, bz] = pend.bobPos;
    const postH = by - 0.46;
    for (let i = 0; i < 3; i++) B(bx - 0.08, (postH / 3) * i, bz, 0.7, postH / 3 - 0.002, 0.7, { c: ['#4fb0e8', '#f7b538', '#6cc56a'][i] });

    // Dominoes that grow as they go, curving round to a seesaw.
    let ang = -52;
    let last = null, lastH = 0, dir = [0, 1];
    for (let i = 0; i < 12; i++) {
      const h = 0.62 * Math.pow(1.13, i);
      const [x, z] = polar(7.3, ang);
      const a = (ang * Math.PI) / 180;
      dir = [-Math.sin(a), Math.cos(a)];
      B(x, 0, z, h * 0.55, h, h * 0.16, { ry: Math.atan2(dir[0], dir[1]), c: ['#ef5b5b', '#f7b538', '#4fb0e8', '#6cc56a', '#b07be0', '#ff8fb1'][i % 6] });
      last = [x, z];
      lastH = h;
      ang += ((h * 0.56) / 7.3) * (180 / Math.PI);
    }
    // Seesaw lined up with the last domino. Far end is loaded and resting down.
    const sx = last[0] + dir[0] * (lastH * 0.42 + 1.6), sz = last[1] + dir[1] * (lastH * 0.42 + 1.6);
    const see = w.seesaw({ p: [sx, 0, sz], length: 3.2, ry: Math.atan2(-dir[1], dir[0]), tilt: 0.25 });
    const end = see.endPos(1, 0.5);
    w.treasure('topaz', [end[0], end[1] + 0.2, end[2]]);
    const end2 = see.endPos(1, 0.95);
    w.treasure('star', [end2[0], end2[1] + 0.21, end2[2]]);

    // Coin stacks on turned pedestals around the table.
    for (const [x, z, n, type] of [[-2.6, -3.6, 4, 'gold'], [3.4, 2.2, 5, 'gold'], [-5.6, -4.2, 4, 'silver'], [4.9, -1.9, 3, 'gold'], [1.6, 4.4, 4, 'silver']]) {
      const h = pedestal(x, z, 0.5, { c: '#d9534f' });
      coins(x, h, z, n, type);
    }
    // A marble sitting at the top of a little ramp, aimed at the side tower.
    w.fixedBox({ p: [-6.2, 0.55, 3.2], s: [2.6, 0.12, 0.9], rz: -0.32, ry: -0.45, mat: 'wood', c: '#c98f55' });
    C(-7.5, 0, 3.75, 0.3, 0.9, { mat: 'wood', c: '#4fb0e8', fixed: true });
    w.ball({ r: 0.34, p: [-7.5, 1.25, 3.75], mat: 'stone', c: '#8a94a6' });
  },
};
