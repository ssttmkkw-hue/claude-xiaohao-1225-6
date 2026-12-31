// Shorthand used by the arena files. Heights are given as the surface an
// object stands on, so stacks read naturally from the ground up.
import * as THREE from 'three';

const LIFT = { gold: 0.045, silver: 0.045, star: 0.21, capsule: 0.24, goldbrick: 0.13, diamond: 0.28 };

export function kit(w) {
  // Block whose bottom face is at y.
  const B = (x, y, z, sx, sy, sz, o = {}) => w.block({ p: [x, y + sy / 2, z], s: [sx, sy, sz], ...o });
  // Fixed (immovable) block.
  const F = (x, y, z, sx, sy, sz, o = {}) => w.fixedBox({ p: [x, y + sy / 2, z], s: [sx, sy, sz], ...o });
  // Standing cylinder whose bottom is at y.
  const C = (x, y, z, r, h, o = {}) => w.cyl({ p: [x, y + h / 2, z], r, h, ...o });
  // Treasure resting on a surface at height y.
  const T = (type, x, y, z, o = {}) => w.treasure(type, [x, y + (LIFT[type] ?? 0.2), z], o);
  const coins = (x, y, z, n = 4, type = 'gold', o = {}) => w.coinStack([x, y, z], n, type, o);
  // Small turned pedestal with something on top.
  const pedestal = (x, z, h = 0.5, o = {}) => {
    C(x, 0, z, o.r ?? 0.36, h, { mat: o.mat ?? 'wood', c: o.c ?? '#c98f55', fixed: o.fixed });
    return h;
  };
  // Decorative, physics-free mesh helpers.
  const deco = (geo, mat, p, o = {}) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = o.shadow ?? true;
    m.receiveShadow = true;
    m.userData.ownGeometry = true;
    if (o.rx) m.rotation.x = o.rx;
    if (o.rz) m.rotation.z = o.rz;
    return w.decor(m, p, o);
  };
  return { B, F, C, T, coins, pedestal, deco };
}

export const polar = (r, deg) => [Math.cos((deg * Math.PI) / 180) * r, Math.sin((deg * Math.PI) / 180) * r];
