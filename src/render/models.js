// Procedural geometry for every object in the game. Nothing is loaded from
// disk: blocks, coins, gems, chests and props are all built here, with
// rounded edges and bevels so they read as manufactured toy pieces.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GEM_COLORS } from '../core/materials.js';

const V2 = (x, y) => new THREE.Vector2(x, y);

export class Models {
  constructor(lib) {
    this.lib = lib;
    this.geos = new Map();
  }

  geo(key, make) {
    let g = this.geos.get(key);
    if (!g) {
      g = make();
      this.geos.set(key, g);
    }
    return g;
  }

  mesh(geometry, material, shadows = true) {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = shadows;
    m.receiveShadow = shadows;
    return m;
  }

  box(sx, sy, sz, bevel) {
    const r = bevel ?? Math.min(0.06, Math.min(sx, sy, sz) * 0.22);
    const key = `box|${sx.toFixed(3)}|${sy.toFixed(3)}|${sz.toFixed(3)}|${r.toFixed(3)}`;
    return this.geo(key, () => new RoundedBoxGeometry(sx, sy, sz, 3, r));
  }

  // Cylinder along Y with softened rims.
  cyl(r, h, seg = 28) {
    const key = `cyl|${r.toFixed(3)}|${h.toFixed(3)}|${seg}`;
    return this.geo(key, () => {
      const b = Math.min(0.05, r * 0.2, h * 0.2);
      const hh = h / 2;
      const pts = [
        V2(0, -hh), V2(r - b, -hh), V2(r - b * 0.3, -hh + b * 0.3), V2(r, -hh + b),
        V2(r, hh - b), V2(r - b * 0.3, hh - b * 0.3), V2(r - b, hh), V2(0, hh),
      ];
      return new THREE.LatheGeometry(pts, seg);
    });
  }

  sphere(r, seg = 32) {
    return this.geo(`sph|${r.toFixed(3)}|${seg}`, () => new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7)));
  }

  cone(r, h, seg = 24) {
    return this.geo(`cone|${r.toFixed(3)}|${h.toFixed(3)}|${seg}`, () => new THREE.ConeGeometry(r, h, seg));
  }

  // --- treasure -----------------------------------------------------------

  coin(kind) {
    const g = this.geo('coin', () => {
      const r = 0.17, t = 0.035;
      const pts = [
        V2(0, -t * 0.6), V2(r * 0.72, -t * 0.6), V2(r * 0.8, -t), V2(r - 0.01, -t), V2(r, -t + 0.01),
        V2(r, t - 0.01), V2(r - 0.01, t), V2(r * 0.8, t), V2(r * 0.72, t * 0.6), V2(0, t * 0.6),
      ];
      return new THREE.LatheGeometry(pts, 24);
    });
    const color = kind === 'silver' ? '#dfe6ee' : '#ffc93a';
    const m = this.mesh(g, this.lib.get('coin', color));
    const star = this.mesh(this.starGeo(0.085, 0.022), this.lib.get('coin', kind === 'silver' ? '#f5f8fb' : '#ffe27a'), false);
    star.rotation.x = -Math.PI / 2;
    star.position.y = 0.012;
    m.add(star);
    const star2 = star.clone();
    star2.rotation.x = Math.PI / 2;
    star2.position.y = -0.012;
    m.add(star2);
    return m;
  }

  gemGeo(cut) {
    return this.geo(`gem|${cut}`, () => {
      let g;
      if (cut === 'round') {
        g = new THREE.LatheGeometry([V2(0, -0.19), V2(0.2, 0.03), V2(0.13, 0.13), V2(0, 0.13)], 8);
      } else if (cut === 'emerald') {
        g = new THREE.LatheGeometry([V2(0, -0.15), V2(0.2, -0.02), V2(0.2, 0.06), V2(0.12, 0.14), V2(0, 0.14)], 6);
        g.scale(1.1, 1, 0.8);
      } else if (cut === 'diamond') {
        g = new THREE.LatheGeometry([V2(0, -0.27), V2(0.27, 0.04), V2(0.17, 0.16), V2(0, 0.16)], 10);
      } else {
        g = new THREE.OctahedronGeometry(0.2, 0);
        g.scale(0.85, 1.15, 0.85);
      }
      g = g.toNonIndexed();
      g.computeVertexNormals();
      return g;
    });
  }

  gem(kind) {
    const cut = { ruby: 'round', emerald: 'emerald', sapphire: 'octa', amethyst: 'round', topaz: 'octa', diamond: 'diamond' }[kind] ?? 'round';
    const g = this.gemGeo(cut);
    return this.mesh(g, this.lib.get('gem', GEM_COLORS[kind] ?? '#ffffff'));
  }

  // Hull points for a gem's collider.
  gemHull(mesh) {
    return new Float32Array(mesh.geometry.attributes.position.array);
  }

  starGeo(r, depth) {
    return this.geo(`star|${r}|${depth}`, () => {
      const s = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 ? r * 0.48 : r;
        const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
        const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
        if (i === 0) s.moveTo(x, y);
        else s.lineTo(x, y);
      }
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, {
        depth, bevelEnabled: true, bevelThickness: depth * 0.5, bevelSize: r * 0.08, bevelSegments: 2,
      });
      g.translate(0, 0, -depth / 2);
      return g;
    });
  }

  star() {
    const m = this.mesh(this.starGeo(0.26, 0.09), this.lib.get('gold', '#ffe14d', { emissiveIntensity: 3 }));
    return m;
  }

  goldBrick(sx = 0.62, sy = 0.24, sz = 0.3) {
    return this.mesh(this.box(sx, sy, sz, 0.05), this.lib.get('gold', '#ffcf40'));
  }

  capsule(color) {
    const g = new THREE.Group();
    const top = this.mesh(
      this.geo('capTop', () => new THREE.SphereGeometry(0.23, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)),
      this.lib.get('plastic', color));
    const bottom = this.mesh(
      this.geo('capBot', () => new THREE.SphereGeometry(0.23, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)),
      this.lib.get('plastic', '#ffffff'));
    const band = this.mesh(
      this.geo('capBand', () => new THREE.TorusGeometry(0.232, 0.018, 8, 28)),
      this.lib.get('gold', '#ffd24a'), false);
    band.rotation.x = Math.PI / 2;
    g.add(top, bottom, band);
    return g;
  }

  mysteryBox() {
    const mat = this.lib.custom('mystery', () => new THREE.MeshPhysicalMaterial({
      map: this.lib.texture('question'), roughness: 0.3, clearcoat: 0.8,
      emissive: new THREE.Color('#ff9a2e'), emissiveIntensity: 0.25,
    }));
    return this.mesh(this.box(0.52, 0.52, 0.52, 0.07), mat);
  }

  // Treasure chest: a banded wooden body with a domed lid on a pivot, so the
  // lid can swing open. Returns the group plus the lid pivot.
  chest(tier = 'wood') {
    const W = 0.95, H = 0.42, D = 0.62;
    const woodColor = tier === 'royal' ? '#7a3b8f' : tier === 'jackpot' ? '#b8372e' : '#a9682f';
    const bandMat = this.lib.get(tier === 'wood' ? 'metal' : 'gold', tier === 'wood' ? '#c9a548' : '#ffd24a');
    const wood = this.lib.get('wood', woodColor);
    const g = new THREE.Group();
    const body = this.mesh(this.box(W, H, D, 0.04), wood);
    body.position.y = -0.14;
    g.add(body);
    for (const x of [-W * 0.32, W * 0.32]) {
      const band = this.mesh(this.box(0.09, H + 0.02, D + 0.03, 0.015), bandMat);
      band.position.set(x, -0.14, 0);
      g.add(band);
    }
    const trim = this.mesh(this.box(W + 0.03, 0.06, D + 0.03, 0.02), bandMat);
    trim.position.y = 0.05;
    g.add(trim);

    const lid = new THREE.Group();
    lid.position.set(0, 0.08, -D / 2);
    const dome = this.mesh(
      this.geo('chestLid', () => {
        const c = new THREE.CylinderGeometry(D / 2, D / 2, W, 20, 1, false, 0, Math.PI);
        c.rotateZ(Math.PI / 2);
        c.rotateX(-Math.PI / 2);
        return c;
      }), wood);
    dome.scale.y = 0.72;
    dome.position.set(0, 0, D / 2);
    lid.add(dome);
    for (const x of [-W * 0.32, W * 0.32]) {
      const band = this.mesh(
        this.geo('chestLidBand', () => {
          const c = new THREE.CylinderGeometry(D / 2 + 0.015, D / 2 + 0.015, 0.09, 20, 1, false, 0, Math.PI);
          c.rotateZ(Math.PI / 2);
          c.rotateX(-Math.PI / 2);
          return c;
        }), bandMat);
      band.scale.y = 0.72;
      band.position.set(x, 0, D / 2);
      lid.add(band);
    }
    const lock = this.mesh(this.box(0.14, 0.18, 0.06, 0.02), this.lib.get('gold', '#ffd24a'));
    lock.position.set(0, -0.02, D + 0.02);
    lid.add(lock);
    g.add(lid);

    // Warm glow that appears once the chest is open.
    const glow = new THREE.PointLight('#ffcf5a', 0, 4, 2);
    glow.position.y = 0.2;
    g.add(glow);
    return { group: g, lid, glow, size: [W, 0.7, D] };
  }

  jar(r, h, look) {
    const g = this.geo(`jar|${r}|${h}`, () => {
      const t = 0.05;
      const pts = [
        V2(0, 0), V2(r, 0), V2(r, h * 0.82), V2(r * 0.82, h * 0.95), V2(r * 0.86, h),
        V2(r * 0.86 - t, h), V2(r * 0.82 - t, h * 0.94), V2(r - t, h * 0.8), V2(r - t, t), V2(0, t),
      ];
      return new THREE.LatheGeometry(pts, 28);
    });
    if (look === 'gold') {
      const urn = this.mesh(g, this.lib.get('gold', '#f5b83a', { side: THREE.DoubleSide }));
      for (const y of [h * 0.2, h * 0.7]) {
        const band = this.mesh(this.geo(`urnBand|${r}`, () => new THREE.TorusGeometry(r + 0.01, 0.035, 8, 32)), this.lib.get('gem', '#2fe08a'), false);
        band.rotation.x = Math.PI / 2;
        band.position.y = y;
        urn.add(band);
      }
      return urn;
    }
    const m = this.mesh(g, this.lib.get('glass', '#bfeaff'), false);
    m.castShadow = true;
    m.renderOrder = 2;
    return m;
  }

  barrel(r, h) {
    const g = new THREE.Group();
    const body = this.mesh(
      this.geo(`barrel|${r}|${h}`, () => {
        const hh = h / 2;
        const pts = [];
        pts.push(V2(0, -hh));
        for (let i = 0; i <= 8; i++) {
          const t = i / 8;
          pts.push(V2(r * (0.84 + 0.16 * Math.sin(t * Math.PI)), -hh + t * h));
        }
        pts.push(V2(0, hh));
        return new THREE.LatheGeometry(pts, 20);
      }), this.lib.get('wood', '#b9783f'));
    g.add(body);
    for (const y of [-h * 0.28, h * 0.28]) {
      const hoop = this.mesh(
        this.geo(`hoop|${r}`, () => new THREE.TorusGeometry(r * 0.965, 0.03, 6, 24)),
        this.lib.get('metal', '#77808c'), false);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.y = y;
      g.add(hoop);
    }
    return g;
  }

  dispose() {
    for (const g of this.geos.values()) g.dispose();
    this.geos.clear();
  }
}
