// Pirate Island: decks on barrels, a rope bridge, a crow's nest with a chest,
// a crate dangling from a crane and cannonballs waiting on a ramp.
import * as THREE from 'three';
import { kit } from './kit.js';

export default {
  id: 'pirate',
  name: 'Pirate Island',
  icon: 'pirate',
  card: ['#3fc1c9', '#177e89'],
  blurb: 'Decks balanced on barrels, a swaying rope bridge, a dangling cargo crate and treasure in the crow\'s nest.',
  focusY: 2.2,
  az: 0.5,
  theme: {
    surround: 'sea',
    sky: ['#2f97e6', '#c6ecff', '#c6ecff'],
    hemi: ['#ffffff', '#d9c48a', 0.7],
    sun: { color: '#fff3d0', intensity: 3.0, pos: [12, 22, 6] },
    floor: { tex: 'sand', color: '#f0dba4', rim: '#e3cb8f', rimTex: 'sand', rimRough: 0.95, phys: 'felt' },
    water: '#22a4c9',
    bloom: 0.2,
  },
  build(w) {
    const { B, F, C, T, coins, deco } = kit(w);
    const PLANK = '#b9854c', DARK = '#8a5a2b';

    // --- the wreck: a deck resting on four barrels ---------------------------
    const dx = -2.6, dz = -0.6;
    for (const [x, z] of [[-1.3, -0.95], [1.3, -0.95], [-1.3, 0.95], [1.3, 0.95]]) w.barrel({ p: [dx + x, 0.48, dz + z] });
    const deckY = 0.96;
    for (let i = 0; i < 4; i++) B(dx, deckY, dz - 1.2 + i * 0.8, 3.7, 0.14, 0.78, { c: i % 2 ? PLANK : '#c6935a' });
    const top = deckY + 0.14;
    // The captain's chest is tucked underneath.
    w.chest([dx, 0, dz], { tier: 'royal', secret: true, ry: 0.2 });
    // Barrel pyramid on deck.
    for (const z of [-0.95, 0, 0.95]) w.barrel({ p: [dx - 1.0, top + 0.4, dz + z], r: 0.38, h: 0.8 });
    B(dx - 1.0, top + 0.802, dz, 0.9, 0.1, 2.8, { c: PLANK });
    for (const z of [-0.5, 0.5]) w.barrel({ p: [dx - 1.0, top + 0.904 + 0.4, dz + z], r: 0.38, h: 0.8 });
    coins(dx - 1.0, top + 0.904 + 0.8, dz - 0.5, 3);
    T('sapphire', dx - 1.0, top + 0.904 + 0.8, dz + 0.5);
    coins(dx + 0.9, top, dz - 0.9, 4);
    T('ruby', dx + 1.2, top, dz + 0.2);
    T('emerald', dx + 0.6, top, dz + 0.9);

    // Mast with a crow's nest and a chest up top.
    C(dx + 0.3, 0, dz - 2.4, 0.16, 6.2, { mat: 'wood', c: DARK, fixed: true });
    C(dx + 0.3, 4.6, dz - 2.4, 1.0, 0.16, { mat: 'wood', c: PLANK, fixed: true });
    w.chest([dx + 0.3, 4.76, dz - 2.4 + 0.25], { tier: 'wood', ry: -0.3 });
    T('star', dx + 0.3 - 0.6, 4.76, dz - 2.4 - 0.45);
    const flag = deco(new THREE.PlaneGeometry(1.3, 0.8), w.lib.custom('flag', () => new THREE.MeshStandardMaterial({ color: '#2b2d42', side: THREE.DoubleSide, roughness: 0.9 })), [dx + 0.3 + 0.75, 5.7, dz - 2.4]);
    flag.userData.ownGeometry = true;

    // Crane arm with a crate of loot on a rope.
    F(dx + 0.3 + 1.6, 5.2, dz - 2.4, 3.3, 0.16, 0.16, { mat: 'wood', c: DARK });
    const crate = B(dx + 3.3, 2.5, dz - 2.4, 0.8, 0.8, 0.8, {
      c: '#c98f55', kind: 'crate', group: 4, data: { breakable: 1.6, loot: ['gold', 'gold', 'gold', 'gold', 'gold', 'gold', 'sapphire', 'amethyst'] },
    });
    w.hang(crate, [dx + 3.3, 5.2, dz - 2.4], { attach: [0, 0.4, 0], tough: 0.9 });
    w.totalValue += 110;
    // Seesaw underneath: the crate lands on one end and flings the other.
    const see = w.seesaw({ p: [dx + 3.9, 0, dz - 2.4], length: 3.0, ry: 0, tilt: 0.26, c: PLANK, lipColor: DARK });
    const e1 = see.endPos(1, 0.5);
    w.treasure('capsule', [e1[0], e1[1] + 0.24, e1[2]]);

    // --- the dock on stilts ------------------------------------------------
    const qx = 3.6, qz = 1.4, qy = 1.1;
    for (const [x, z] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) C(qx + x, 0, qz + z, 0.17, qy, { mat: 'wood', c: DARK, fixed: true });
    F(qx, qy - 0.14, qz - 1.2, 2.8, 0.14, 0.3, { mat: 'wood', c: DARK });
    F(qx, qy - 0.14, qz + 1.2, 2.8, 0.14, 0.3, { mat: 'wood', c: DARK });
    for (let i = 0; i < 4; i++) B(qx - 1.05 + i * 0.7, qy, qz, 0.68, 0.12, 2.9, { c: i % 2 ? PLANK : '#c6935a' });
    const dockTop = qy + 0.12;
    w.chest([qx + 0.5, dockTop, qz - 0.7], { tier: 'wood', ry: 0.5 });
    // Cannonball pyramid.
    for (const [x, z] of [[0, 0], [0.62, 0], [0, 0.62], [0.62, 0.62]]) w.ball({ r: 0.3, p: [qx - 0.7 + x, dockTop + 0.36, qz + 0.4 + z], mat: 'metal', c: '#3c4350', angDamp: 0.6 });
    w.ball({ r: 0.3, p: [qx - 0.39, dockTop + 0.36 + 0.43, qz + 0.71], mat: 'metal', c: '#3c4350', angDamp: 0.6 });
    // A shallow tray keeps the bottom layer together until something hits it.
    {
      const g = new THREE.Group();
      const mat = w.lib.get('wood', DARK);
      const shapes = [{ t: 'box', h: [0.7, 0.03, 0.7], p: [0, -0.03, 0] }];
      g.add(w.models.mesh(w.models.box(1.4, 0.06, 1.4, 0.02), mat));
      g.children[0].position.y = -0.03;
      for (const [x, z, sx, sz] of [[0, -0.66, 1.4, 0.08], [0, 0.66, 1.4, 0.08], [-0.66, 0, 0.08, 1.4], [0.66, 0, 0.08, 1.4]]) {
        const rail = w.models.mesh(w.models.box(sx, 0.16, sz, 0.02), mat);
        rail.position.set(x, 0.08, z);
        g.add(rail);
        shapes.push({ t: 'box', h: [sx / 2, 0.08, sz / 2], p: [x, 0.08, z] });
      }
      w.add({ kind: 'block', mat: 'wood', mesh: g, p: [qx - 0.39, dockTop + 0.06, qz + 0.71], shapes, size: 0.7, group: 4, density: 0.8 });
    }
    // Ramp from the dock down to the beach, pointing at the wreck.
    w.fixedBox({ p: [qx - 2.52, 0.6, qz + 0.85], s: [2.5, 0.12, 1.1], rz: -0.44, mat: 'wood', c: PLANK });

    // Rope bridge between dock and wreck, loaded with coins.
    const bridge = w.bridge([dx + 2.06, top - 0.03, dz + 0.1], [qx - 1.62, top - 0.03, qz - 0.8], { planks: 6, width: 0.9, c: '#c9995a' });
    for (const i of [1, 2, 3, 4]) {
      const p = bridge[i].p1;
      w.treasure(i % 2 ? 'gold' : 'silver', [p.x, p.y + 0.1, p.z]);
    }

    // --- beach -----------------------------------------------------------------
    w.barrel({ p: [1.2, 0.48, -4.6] });
    coins(1.2, 0.96, -4.6, 4);
    w.barrel({ p: [-6.6, 0.48, 3.4] });
    w.mystery([-6.6, 0.96, 3.4]);
    w.barrel({ p: [5.9, 0.42, -3.2], axis: 'z' });
    w.barrel({ p: [6.1, 0.42, -4.3], axis: "x" });
    T('goldbrick', -0.4, 0, 5.4, { ry: 0.5 });
    coins(-1.3, 0, 5.9, 3, 'silver');
    coins(0.5, 0, 6.1, 3);
    T('topaz', 6.6, 0, 4.6);
    // Rocks and palms (fixed scenery).
    for (const [x, z, r] of [[-8.6, -3.2, 0.9], [-7.6, -4.3, 0.6], [7.9, 5.6, 0.8], [1.5, -8.4, 0.7]]) {
      w.add({ kind: 'static', type: 'fixed', mat: 'stone', p: [x, r * 0.45, z], size: r, shapes: [{ t: 'ball', r }],
        mesh: w.models.mesh(w.models.sphere(r, 12), w.lib.get('stone', '#9aa3a8', { flatShading: true })) });
    }
    const palm = (x, z, lean) => {
      C(x, 0, z, 0.18, 3.6, { mat: 'wood', c: '#9c6a3c', fixed: true, rz: lean });
      const tx = x - Math.sin(lean) * 1.8, ty = 3.6;
      for (let i = 0; i < 6; i++) {
        const leaf = deco(new THREE.ConeGeometry(0.34, 2.2, 5), w.lib.get('plastic', '#3fb35f'), [tx, ty, z], { rz: 1.15 });
        leaf.rotation.order = 'YXZ';
        leaf.rotation.y = (i / 6) * Math.PI * 2;
        leaf.translateY(0.9);
      }
    };
    palm(-8.2, 1.2, 0.12);
    palm(7.6, -6.4, -0.1);
  },
};
