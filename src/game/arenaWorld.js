// The physical toy box. An ArenaWorld owns one Rapier world plus the Three.js
// objects that mirror it, and offers a small vocabulary (blocks, treasure,
// chests, seesaws, pendulums, conveyors...) that the arena files build with.
import * as THREE from 'three';
import { Physics, RAPIER, GROUP, groups, FIXED_DT } from '../core/physics.js';
import { PHYS, WOOD_TINTS, GEM_COLORS } from '../core/materials.js';

export const TREASURE = {
  silver: { value: 5, rarity: 0, name: 'Silver coin' },
  gold: { value: 10, rarity: 0, name: 'Gold coin' },
  ruby: { value: 25, rarity: 1, name: 'Ruby' },
  emerald: { value: 25, rarity: 1, name: 'Emerald' },
  sapphire: { value: 25, rarity: 1, name: 'Sapphire' },
  amethyst: { value: 25, rarity: 1, name: 'Amethyst' },
  topaz: { value: 25, rarity: 1, name: 'Topaz' },
  capsule: { value: 15, rarity: 2, name: 'Prize capsule' },
  star: { value: 50, rarity: 2, name: 'Star' },
  goldbrick: { value: 60, rarity: 2, name: 'Golden brick' },
  diamond: { value: 100, rarity: 4, name: 'Diamond' },
};
export const RARITY = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
export const TABLE_RADIUS = 12;

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const Y = new THREE.Vector3(0, 1, 0);

const quatOf = (o) => {
  if (o.q) return o.q;
  _e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0, 'YXZ');
  return new THREE.Quaternion().setFromEuler(_e);
};

let nextId = 1;

export class ArenaWorld {
  constructor(scene, lib, models) {
    this.scene = scene;
    this.lib = lib;
    this.models = models;
    this.physics = new Physics();
    this.root = new THREE.Group();
    scene.add(this.root);
    this.entities = new Set();
    this.dynamic = [];
    this.mechs = [];
    this.zones = [];
    this.time = 0;
    this.settling = false;
    this.seed = 12345;
    this.onImpact = null; // (a, b, relSpeed)
    this.onEvent = null; // (name, data) for buttons, pads, portals...
    this.totalValue = 0;
  }

  rand() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  // --- core entity plumbing -----------------------------------------------

  add(o) {
    const phys = PHYS[o.mat ?? 'wood'];
    const type = o.type ?? 'dynamic';
    const q = quatOf(o);
    let desc =
      type === 'fixed' ? RAPIER.RigidBodyDesc.fixed()
      : type === 'kinVel' ? RAPIER.RigidBodyDesc.kinematicVelocityBased()
      : type === 'kinPos' ? RAPIER.RigidBodyDesc.kinematicPositionBased()
      : RAPIER.RigidBodyDesc.dynamic();
    desc = desc.setTranslation(o.p[0], o.p[1], o.p[2]).setRotation(q);
    if (type === 'dynamic') {
      desc = desc.setLinearDamping(o.linDamp ?? 0.03).setAngularDamping(o.angDamp ?? 0.08);
      if (o.ccd) desc = desc.setCcdEnabled(true);
    }
    const body = this.physics.world.createRigidBody(desc);
    const member = o.group ?? (type === 'dynamic' ? (o.kind === 'block' ? GROUP.BLOCK : GROUP.SOLID) : GROUP.STATIC);
    const ent = {
      id: nextId++, kind: o.kind ?? 'block', mat: o.mat ?? 'wood', phys, body, mesh: o.mesh,
      type, dynamic: type !== 'fixed', alive: true, awake: true, dirty: true,
      p0: new THREE.Vector3(...o.p), p1: new THREE.Vector3(...o.p),
      q0: q.clone(), q1: q.clone(),
      vel: new THREE.Vector3(), velPrev: new THREE.Vector3(),
      rest: null, shot: new THREE.Vector3(), moved: false, size: o.size ?? 0.4,
      member, sensor: !!o.sensor,
    };
    for (const s of o.shapes) {
      let cd;
      if (s.t === 'box') cd = RAPIER.ColliderDesc.cuboid(s.h[0], s.h[1], s.h[2]);
      else if (s.t === 'cyl') cd = RAPIER.ColliderDesc.cylinder(s.hh, s.r);
      else if (s.t === 'rcyl') cd = RAPIER.ColliderDesc.roundCylinder(s.hh, s.r, s.round);
      else if (s.t === 'ball') cd = RAPIER.ColliderDesc.ball(s.r);
      else if (s.t === 'cone') cd = RAPIER.ColliderDesc.cone(s.hh, s.r);
      else if (s.t === 'hull') cd = RAPIER.ColliderDesc.convexHull(s.pts) ?? RAPIER.ColliderDesc.ball(0.18);
      if (s.p) cd = cd.setTranslation(s.p[0], s.p[1], s.p[2]);
      if (s.q) cd = cd.setRotation(s.q);
      cd = cd
        .setDensity(s.density ?? o.density ?? phys.density)
        .setFriction(s.friction ?? o.friction ?? phys.friction)
        .setRestitution(o.restitution ?? phys.restitution)
        .setCollisionGroups(groups(member, o.filter ?? 0xffff));
      if (phys.bouncy || o.bouncy) cd = cd.setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max);
      if (o.sensor || s.sensor) cd = cd.setSensor(true);
      if (type === 'dynamic' || o.events) cd = cd.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
      const col = this.physics.world.createCollider(cd, body);
      this.physics.owners.set(col.handle, ent);
    }
    ent.mass = type === 'dynamic' ? body.mass() : Infinity;
    if (o.mesh) {
      o.mesh.position.copy(ent.p1);
      o.mesh.quaternion.copy(q);
      this.root.add(o.mesh);
    }
    if (o.data) Object.assign(ent, o.data);
    this.entities.add(ent);
    if (ent.dynamic) this.dynamic.push(ent);
    return ent;
  }

  remove(ent) {
    if (!ent.alive) return;
    ent.alive = false;
    const b = ent.body;
    for (let i = 0; i < b.numColliders(); i++) this.physics.owners.delete(b.collider(i).handle);
    this.physics.world.removeRigidBody(b);
    if (ent.mesh && !ent.keepMesh) this.root.remove(ent.mesh);
    this.entities.delete(ent);
  }

  // Detach the physics body but keep the mesh (used by collect animations).
  detach(ent) {
    ent.keepMesh = true;
    this.remove(ent);
  }

  setGroups(ent, member, filter = 0xffff) {
    const g = groups(member, filter);
    for (let i = 0; i < ent.body.numColliders(); i++) ent.body.collider(i).setCollisionGroups(g);
    ent.member = member;
  }

  step() {
    const dt = FIXED_DT;
    this.time += dt;
    const dyn = this.dynamic;
    let dead = 0;
    for (let i = 0; i < dyn.length; i++) {
      const e = dyn[i];
      if (!e.alive) { dead++; continue; }
      if (e.body.isSleeping()) {
        if (e.awake) {
          e.awake = false;
          e.dirty = true;
          e.p0.copy(e.p1);
          e.q0.copy(e.q1);
          e.vel.set(0, 0, 0);
          e.velPrev.set(0, 0, 0);
        }
        continue;
      }
      e.awake = true;
      e.p0.copy(e.p1);
      e.q0.copy(e.q1);
      e.velPrev.copy(e.vel);
    }
    if (dead > 40) this.dynamic = dyn.filter((e) => e.alive);
    for (const m of this.mechs) m.pre?.(dt);
    if (this.zones.length) this._applyZones();
    this.physics.step((a, b) => this._contact(a, b));
    for (const e of this.dynamic) {
      if (!e.alive || !e.awake) continue;
      const t = e.body.translation();
      const r = e.body.rotation();
      const v = e.body.linvel();
      e.p1.set(t.x, t.y, t.z);
      e.q1.set(r.x, r.y, r.z, r.w);
      e.vel.set(v.x, v.y, v.z);
    }
  }

  _contact(a, b) {
    if (this.settling) return;
    if (a.onTouch) a.onTouch(b);
    if (b.onTouch) b.onTouch(a);
    if (a.sensor || b.sensor) return;
    const rel = _v.subVectors(a.velPrev, b.velPrev).length();
    if (rel < 0.5) return;
    this.onImpact?.(a, b, rel);
  }

  // Draws every moving object between its last two physics states.
  render(alpha) {
    for (const e of this.dynamic) {
      if (!e.alive || !e.mesh) continue;
      if (e.awake) {
        e.mesh.position.lerpVectors(e.p0, e.p1, alpha);
        e.mesh.quaternion.slerpQuaternions(e.q0, e.q1, alpha);
      } else if (e.dirty) {
        e.mesh.position.copy(e.p1);
        e.mesh.quaternion.copy(e.q1);
        e.dirty = false;
      }
    }
    for (const m of this.mechs) m.draw?.(alpha);
  }

  // Lets a freshly built arena come to rest, then records where everything sits.
  settle(steps = 150) {
    this.settling = true;
    for (let i = 0; i < steps; i++) this.step();
    this.settling = false;
    for (const e of this.dynamic) {
      if (!e.alive) continue;
      if (e.type === 'dynamic') {
        e.body.setLinvel({ x: 0, y: 0, z: 0 }, false);
        e.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
        e.body.sleep();
      }
      e.rest = e.p1.clone();
      e.restQ = e.q1.clone();
      e.dirty = true;
    }
    this.time = 0;
  }

  dispose() {
    for (const m of this.mechs) m.dispose?.();
    this.scene.remove(this.root);
    this.root.traverse((o) => {
      if (o.userData.ownGeometry) o.geometry.dispose();
      if (o.userData.ownMaterial) o.material.dispose();
    });
    this.physics.dispose();
    this.entities.clear();
    this.dynamic = [];
    this.mechs = [];
    this.zones = [];
  }

  // --- building blocks ----------------------------------------------------

  // o: { s:[sx,sy,sz], p:[x,y,z] (centre), ry/rx/rz, mat, c, fixed, kind }
  block(o) {
    const mat = o.mat ?? 'wood';
    const [sx, sy, sz] = o.s;
    const color = o.c ?? (mat === 'wood' || mat === 'balsa' ? WOOD_TINTS[Math.floor(this.rand() * WOOD_TINTS.length)]
      : mat === 'stone' ? ['#cfc8ba', '#c4bcad', '#d8d2c6'][Math.floor(this.rand() * 3)] : '#ffffff');
    const mesh = this.models.mesh(this.models.box(sx, sy, sz, o.bevel), this.lib.get(o.look ?? mat, color));
    return this.add({
      ...o, kind: o.kind ?? (o.fixed ? 'static' : 'block'), type: o.fixed ? 'fixed' : (o.type ?? 'dynamic'),
      mat, mesh, size: Math.max(sx, sy, sz) * 0.5,
      shapes: [{ t: 'box', h: [sx / 2, sy / 2, sz / 2] }],
      data: { dims: [sx, sy, sz], color, ...(o.data ?? {}) },
    });
  }

  // Cylinder; axis 'y' (standing) by default, 'x' or 'z' to lie it down.
  cyl(o) {
    const mat = o.mat ?? 'stone';
    const color = o.c ?? (mat === 'stone' ? '#d6cfc0' : '#e2bd82');
    const mesh = o.mesh ?? this.models.mesh(this.models.cyl(o.r, o.h), this.lib.get(o.look ?? mat, color));
    const rot = { ...o };
    if (o.axis === 'x') rot.rz = Math.PI / 2;
    if (o.axis === 'z') rot.rx = Math.PI / 2;
    return this.add({
      ...rot, kind: o.kind ?? (o.fixed ? 'static' : 'block'), type: o.fixed ? 'fixed' : 'dynamic',
      mat, mesh, size: Math.max(o.r, o.h / 2),
      shapes: [{ t: 'cyl', hh: o.h / 2, r: o.r }],
      angDamp: o.angDamp ?? 0.25,
      data: { dims: [o.r * 2, o.h, o.r * 2], color, ...(o.data ?? {}) },
    });
  }

  ball(o) {
    const mat = o.mat ?? 'stone';
    const color = o.c ?? '#bdb6a8';
    const mesh = this.models.mesh(this.models.sphere(o.r), this.lib.get(o.look ?? mat, color));
    return this.add({
      ...o, kind: o.kind ?? 'block', mat, mesh, size: o.r, group: o.group ?? GROUP.SOLID,
      shapes: [{ t: 'ball', r: o.r }], angDamp: o.angDamp ?? 0.35, linDamp: 0.05,
      data: { dims: [o.r * 2, o.r * 2, o.r * 2], color, ...(o.data ?? {}) },
    });
  }

  barrel(o) {
    const r = o.r ?? 0.42, h = o.h ?? 0.95;
    return this.cyl({ angDamp: 0.9, ...o, r, h, mat: 'wood', mesh: this.models.barrel(r, h), group: GROUP.BLOCK, kind: 'block' });
  }

  cone(o) {
    const mesh = this.models.mesh(this.models.cone(o.r, o.h), this.lib.get(o.look ?? o.mat ?? 'wood', o.c ?? '#d9534f'));
    return this.add({
      ...o, kind: 'block', mat: o.mat ?? 'wood', mesh, size: o.r,
      shapes: [{ t: 'cone', hh: o.h / 2, r: o.r }],
      data: { dims: [o.r * 2, o.h, o.r * 2], color: o.c ?? '#d9534f' },
    });
  }

  // --- treasure -----------------------------------------------------------

  treasure(type, p, o = {}) {
    const def = TREASURE[type];
    let mesh, shapes, mat = 'gem', extra = {};
    if (type === 'gold' || type === 'silver') {
      mesh = this.models.coin(type);
      shapes = [{ t: 'rcyl', hh: 0.02, r: 0.152, round: 0.016 }];
      mat = 'coin';
      extra = { angDamp: 0.7, linDamp: 0.08 };
    } else if (type === 'star') {
      mesh = this.models.star();
      shapes = [{ t: 'cyl', hh: 0.2, r: 0.17 }];
      mat = 'coin';
      extra = { angDamp: 0.6, density: 1.2 };
    } else if (type === 'goldbrick') {
      const s = o.s ?? [0.62, 0.24, 0.3];
      mesh = this.models.goldBrick(...s);
      shapes = [{ t: 'box', h: [s[0] / 2, s[1] / 2, s[2] / 2] }];
      mat = 'gold';
    } else if (type === 'capsule') {
      const colors = ['#ff5d73', '#46b7ff', '#7bd65a', '#b57bff', '#ff9d3c'];
      mesh = this.models.capsule(colors[Math.floor(this.rand() * colors.length)]);
      shapes = [{ t: 'ball', r: 0.23 }];
      mat = 'plastic';
      extra = { angDamp: 0.5, linDamp: 0.08 };
    } else {
      mesh = this.models.gem(type);
      shapes = [{ t: 'hull', pts: this.models.gemHull(mesh) }];
      extra = { angDamp: 0.6, linDamp: 0.06 };
    }
    const ent = this.add({
      ...extra, ...o, kind: 'treasure', mat, mesh, p, shapes, size: 0.2, group: GROUP.SOLID,
      data: {
        t: { type, value: def.value, rarity: def.rarity, name: def.name, secret: !!o.secret },
        loose: !!o.loose, looseAt: o.loose ? this.time : 0, born: this.time, color: GEM_COLORS[type] ?? (type === 'silver' ? '#e8eef5' : '#ffd24a'),
      },
    });
    if (!o.loose) this.totalValue += def.value;
    return ent;
  }

  // A neat stack of coins standing on a surface whose top is at p[1].
  coinStack(p, n = 4, type = 'gold', o = {}) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(this.treasure(type, [p[0], p[1] + 0.04 + i * 0.076, p[2]], o));
    return out;
  }

  // Chest centred on p (p[1] = bottom of the chest).
  chest(p, o = {}) {
    const tier = o.tier ?? 'wood';
    const m = this.models.chest(tier);
    const [W, H, D] = m.size;
    const ent = this.add({
      ...o, kind: 'chest', mat: 'wood', mesh: m.group, p: [p[0], p[1] + 0.35, p[2]], size: 0.5, group: GROUP.SOLID,
      shapes: [{ t: 'box', h: [W / 2, 0.35, D / 2] }], density: 0.9, angDamp: 0.3,
      data: {
        chest: {
          tier, opened: false, lid: m.lid, glow: m.glow, openT: 0, toSpawn: 0, secret: !!o.secret,
          coins: tier === 'jackpot' ? 26 : tier === 'royal' ? 16 : 10,
        },
      },
    });
    const worth = { wood: 10 * 9, royal: 16 * 10 + 50, jackpot: 26 * 10 + 100 }[tier];
    this.totalValue += worth;
    return ent;
  }

  mystery(p, o = {}) {
    const mesh = this.models.mysteryBox();
    this.totalValue += 40;
    return this.add({
      ...o, kind: 'mystery', mat: 'plastic', mesh, p: [p[0], p[1] + 0.26, p[2]], size: 0.3, group: GROUP.SOLID,
      shapes: [{ t: 'box', h: [0.26, 0.26, 0.26] }], data: { mystery: { opened: false } },
    });
  }

  // Glass jar full of real coins. The glass shatters under a hard knock.
  jar(p, o = {}) {
    const r = o.r ?? 0.6, h = o.h ?? 1.15;
    const mesh = this.models.jar(r, h, o.look);
    const shapes = [{ t: 'cyl', hh: 0.04, r, p: [0, 0.04, 0] }];
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      shapes.push({
        t: 'box', h: [r * 0.34, h / 2, 0.035], p: [Math.sin(a) * (r - 0.035), h / 2, Math.cos(a) * (r - 0.035)],
        q: new THREE.Quaternion().setFromAxisAngle(Y, a),
      });
    }
    const jar = this.add({
      kind: 'jar', mat: o.look === 'gold' ? 'gold' : 'glass', mesh, p: [p[0], p[1], p[2]], shapes, size: r, group: GROUP.SOLID,
      density: o.look === 'gold' ? 1.6 : 0.9, angDamp: 0.4, data: { breakable: o.look === 'gold' ? undefined : (o.tough ?? 2.2), jackpot: o.look !== 'gold', dims: [r * 2, h, r * 2], center: [0, h / 2, 0] },
    });
    const coins = [];
    const count = o.coins ?? 18;
    for (let i = 0; i < count; i++) {
      const a = i * 2.4, rr = (i % 3 === 0 ? 0 : r * 0.5);
      const type = o.fill?.[i % o.fill.length] ?? (i % 4 === 3 ? 'silver' : 'gold');
      coins.push(this.treasure(type, [p[0] + Math.sin(a) * rr, p[1] + 0.14 + Math.floor(i / 3) * 0.085, p[2] + Math.cos(a) * rr], { jar }));
    }
    jar.contents = coins;
    for (const c of coins) c.inJar = jar;
    return jar;
  }

  // Break a brittle object into tumbling shards.
  shatter(ent, impulse) {
    if (!ent.alive) return [];
    const [sx, sy, sz] = ent.dims ?? [0.5, 0.5, 0.5];
    const c = ent.center ?? [0, 0, 0];
    const base = ent.p1.clone();
    const q = ent.q1.clone();
    const v = ent.vel.clone();
    const color = ent.color ?? '#bfeaff';
    const look = ent.mat === 'glass' ? 'glass' : ent.mat;
    this.remove(ent);
    const shards = [];
    const n = Math.min(12, Math.max(5, Math.round((sx * sy * sz) * 14)));
    for (let i = 0; i < n; i++) {
      const s = [sx * (0.2 + this.rand() * 0.25), sy * (0.15 + this.rand() * 0.25), Math.max(0.05, sz * (0.1 + this.rand() * 0.2))];
      const local = new THREE.Vector3(c[0] + (this.rand() - 0.5) * sx * 0.8, c[1] + (this.rand() - 0.5) * sy * 0.8, c[2] + (this.rand() - 0.5) * sz * 0.8).applyQuaternion(q);
      const sh = this.block({
        s, p: [base.x + local.x, base.y + local.y, base.z + local.z], rx: this.rand() * 3, ry: this.rand() * 3,
        mat: ent.mat, look, c: color, kind: 'debris', group: GROUP.DEBRIS, bevel: 0.01,
        data: { dieAt: this.time + 5 + this.rand() * 2 },
      });
      sh.mesh.castShadow = false;
      const out = local.clone().normalize().multiplyScalar(1.5 + this.rand() * 2.5);
      sh.body.setLinvel({ x: v.x + out.x + (impulse?.x ?? 0), y: v.y + out.y + 1.5, z: v.z + out.z + (impulse?.z ?? 0) }, true);
      sh.body.setAngvel({ x: (this.rand() - 0.5) * 12, y: (this.rand() - 0.5) * 12, z: (this.rand() - 0.5) * 12 }, true);
      shards.push(sh);
    }
    return shards;
  }

  // --- static scenery -----------------------------------------------------

  fixedBox(o) {
    return this.block({ ...o, fixed: true });
  }

  fixedCyl(o) {
    return this.cyl({ ...o, fixed: true });
  }

  // Purely decorative mesh (no physics).
  decor(mesh, p, o = {}) {
    mesh.position.set(...p);
    if (o.ry) mesh.rotation.y = o.ry;
    if (o.scale) mesh.scale.setScalar(o.scale);
    this.root.add(mesh);
    return mesh;
  }

  // --- mechanisms ---------------------------------------------------------

  // Plank on a pivot. p = pivot point on the ground.
  seesaw(o) {
    const L = o.length ?? 3.2, W = o.width ?? 0.9, h = o.height ?? 0.42, ry = o.ry ?? 0;
    const q = new THREE.Quaternion().setFromAxisAngle(Y, ry);
    const pivot = [o.p[0], o.p[1] + h, o.p[2]];
    const fulcrumMesh = this.models.mesh(this.models.cyl(0.2, W * 0.9), this.lib.get('metal', '#8c95a3'));
    const fulcrum = this.add({
      kind: 'static', type: 'fixed', mat: 'metal', p: [o.p[0], o.p[1] + h - 0.26, o.p[2]], q: q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2)),
      mesh: fulcrumMesh, shapes: [{ t: 'cyl', hh: W * 0.45, r: 0.2 }],
    });
    const baseMesh = this.models.mesh(this.models.box(0.6, h - 0.2, W, 0.04), this.lib.get('wood', o.baseColor ?? '#9c6a3c'));
    this.decor(baseMesh, [o.p[0], o.p[1] + (h - 0.2) / 2, o.p[2]], { ry });
    const g = new THREE.Group();
    const plank = this.models.mesh(this.models.box(L, 0.1, W), this.lib.get('wood', o.c ?? '#e3b877'));
    g.add(plank);
    const shapes = [{ t: 'box', h: [L / 2, 0.05, W / 2] }];
    for (const sx of [-1, 1]) {
      const lip = this.models.mesh(this.models.box(0.08, 0.16, W), this.lib.get('wood', o.lipColor ?? '#d9534f'));
      lip.position.set(sx * (L / 2 - 0.04), 0.1, 0);
      g.add(lip);
      shapes.push({ t: 'box', h: [0.04, 0.08, W / 2], p: [sx * (L / 2 - 0.04), 0.1, 0] });
    }
    // tilt > 0 starts the +x end resting on the ground.
    const pq = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -(o.tilt ?? 0)));
    const plankEnt = this.add({
      kind: 'mech', mat: 'wood', mesh: g, p: pivot, q: pq, shapes, size: L / 2, angDamp: 0.4, density: 0.5,
    });
    // The fulcrum body is rotated to lie the cylinder down, so anchor the
    // joint on a separate fixed frame that shares the plank's orientation.
    const jd = RAPIER.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    const frame = this.physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(...pivot).setRotation(q));
    const joint = this.physics.world.createImpulseJoint(jd, frame, plankEnt.body, true);
    joint.setContactsEnabled(false);
    plankEnt.fulcrum = fulcrum;
    // Where to put cargo: world position on top of either end.
    plankEnt.endPos = (side, inset = 0.45) => {
      const d = new THREE.Vector3(side * (L / 2 - inset), 0.06, 0).applyQuaternion(pq);
      return [pivot[0] + d.x, pivot[1] + d.y, pivot[2] + d.z];
    };
    return plankEnt;
  }

  // A weight on a rod hanging from a gantry. Swings in the plane given by ry.
  pendulum(o) {
    const L = o.length ?? 3, r = o.r ?? 0.42, ry = o.ry ?? 0, a = o.angle ?? 0;
    const q = new THREE.Quaternion().setFromAxisAngle(Y, ry);
    const top = o.p; // pivot point
    const half = o.span ?? 1.3;
    const frameMat = this.lib.get(o.frameMat ?? 'wood', o.frameColor ?? '#b9814a');
    // Gantry: two posts along the pivot axis and a crossbar.
    const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    for (const s of [-1, 1]) {
      this.fixedBox({
        s: [0.22, top[1] + 0.15, 0.22], p: [top[0] + axis.x * half * s, (top[1] + 0.15) / 2, top[2] + axis.z * half * s], ry,
        mat: o.frameMat ?? 'wood', c: o.frameColor ?? '#b9814a',
      });
    }
    const bar = this.models.mesh(this.models.box(0.2, 0.2, half * 2 + 0.4), frameMat);
    this.decor(bar, [top[0], top[1] + 0.12, top[2]], { ry });
    const frame = this.physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(...top).setRotation(q));

    const g = new THREE.Group();
    const rod = this.models.mesh(this.models.cyl(0.045, L), this.lib.get('metal', '#9aa3b0'));
    rod.position.y = -L / 2;
    const bob = this.models.mesh(this.models.sphere(r), this.lib.get(o.bobMat ?? 'metal', o.c ?? '#59626e'));
    bob.position.y = -L;
    const ring = this.models.mesh(this.models.geo('pendRing', () => new THREE.TorusGeometry(0.09, 0.03, 8, 16)), this.lib.get('gold', '#ffd24a'), false);
    ring.rotation.y = Math.PI / 2;
    g.add(rod, bob, ring);
    const bq = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), a));
    const ent = this.add({
      kind: 'mech', mat: 'metal', mesh: g, p: top, q: bq, size: r, angDamp: 0.22, linDamp: 0,
      shapes: [
        { t: 'box', h: [0.04, L / 2 - r * 0.5, 0.04], p: [0, -L / 2 + r * 0.5, 0], density: 0.3 },
        { t: 'ball', r, p: [0, -L, 0], density: o.density ?? 3.2 },
      ],
      data: { pendulum: true },
    });
    const jd = RAPIER.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    this.physics.world.createImpulseJoint(jd, frame, ent.body, true);
    const d = new THREE.Vector3(Math.sin(a) * L, -Math.cos(a) * L, 0).applyQuaternion(q);
    ent.bobPos = [top[0] + d.x, top[1] + d.y, top[2] + d.z];
    return ent;
  }

  // Door hinged on a vertical post. p = hinge position on the ground.
  door(o) {
    const [w, h, t] = o.s;
    const ry = o.ry ?? 0;
    const q = new THREE.Quaternion().setFromAxisAngle(Y, ry);
    const post = this.physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(o.p[0], o.p[1] + h / 2 + 0.04, o.p[2]).setRotation(q));
    const c = new THREE.Vector3(w / 2, 0, 0).applyQuaternion(q);
    const g = new THREE.Group();
    g.add(this.models.mesh(this.models.box(w, h, t), this.lib.get(o.mat ?? 'wood', o.c ?? '#8a5a2b')));
    for (const y of [-h * 0.3, h * 0.3]) {
      const band = this.models.mesh(this.models.box(w * 0.96, 0.07, t + 0.03, 0.01), this.lib.get('metal', '#6d7480'));
      band.position.y = y;
      g.add(band);
    }
    const knob = this.models.mesh(this.models.sphere(0.06, 12), this.lib.get('gold', '#ffd24a'));
    knob.position.set(w * 0.34, 0, t / 2 + 0.04);
    g.add(knob);
    const ent = this.add({
      kind: 'mech', mat: o.mat ?? 'wood', mesh: g, q, size: w / 2, angDamp: 1.2, density: o.density ?? 0.5,
      p: [o.p[0] + c.x, o.p[1] + h / 2 + 0.04, o.p[2] + c.z],
      shapes: [{ t: 'box', h: [w / 2, h / 2, t / 2] }],
    });
    const jd = RAPIER.JointData.revolute({ x: 0, y: 0, z: 0 }, { x: -w / 2, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    const j = this.physics.world.createImpulseJoint(jd, post, ent.body, true);
    j.setLimits(o.min ?? -1.9, o.max ?? 1.9);
    return ent;
  }

  // Motor-driven paddle wheel. Sleeps until something bumps it or a button
  // starts it, then spins for a few seconds.
  spinner(o) {
    const R = o.r ?? 2, arms = o.arms ?? 2, h = o.h ?? 0.5, t = o.t ?? 0.22;
    const g = new THREE.Group();
    const hub = this.models.mesh(this.models.cyl(0.34, h + 0.2), this.lib.get(o.hubMat ?? 'candy', o.hubColor ?? '#ffffff'));
    g.add(hub);
    const cap = this.models.mesh(this.models.sphere(0.3, 20), this.lib.get('candy', o.capColor ?? '#ff5d8f'));
    cap.position.y = h / 2 + 0.12;
    cap.scale.y = 0.6;
    g.add(cap);
    const shapes = [{ t: 'cyl', hh: (h + 0.2) / 2, r: 0.34 }];
    const colors = o.colors ?? ['#ff5d8f', '#46c2ff'];
    for (let i = 0; i < arms; i++) {
      const a = (i / arms) * Math.PI;
      const arm = this.models.mesh(this.models.box(R * 2, h, t), this.lib.get(o.mat ?? 'candy', colors[i % colors.length]));
      arm.rotation.y = a;
      g.add(arm);
      shapes.push({ t: 'box', h: [R, h / 2, t / 2], q: new THREE.Quaternion().setFromAxisAngle(Y, a) });
    }
    const ent = this.add({
      kind: 'mech', type: 'kinVel', mat: o.mat ?? 'candy', mesh: g, p: [o.p[0], o.p[1] + h / 2 + 0.08, o.p[2]],
      shapes, size: R, events: true, friction: 0.4,
    });
    const mech = {
      ent, speed: o.speed ?? 2.4, runFor: 0, cur: 0,
      start: (sec = 5) => { mech.runFor = Math.max(mech.runFor, sec); },
      pre: (dt) => {
        const target = mech.runFor > 0 ? mech.speed : 0;
        mech.runFor = Math.max(0, mech.runFor - dt);
        if (mech.cur === target) return;
        mech.cur += Math.sign(target - mech.cur) * Math.min(Math.abs(target - mech.cur), dt * 3);
        ent.body.setAngvel({ x: 0, y: mech.cur, z: 0 }, true);
      },
    };
    ent.onTouch = (other) => {
      if (other.kind === 'ball' && mech.runFor <= 0) {
        mech.start(o.bumpTime ?? 4.5);
        this.onEvent?.('machine', { p: ent.p1 });
      }
    };
    ent.mech = mech;
    this.mechs.push(mech);
    return mech;
  }

  // A line of powered rollers: a real conveyor that carries whatever lands on it.
  rollers(o) {
    const n = o.count ?? 8, r = o.r ?? 0.2, W = o.width ?? 1.3, gap = o.gap ?? 0.46, ry = o.ry ?? 0;
    const q = new THREE.Quaternion().setFromAxisAngle(Y, ry);
    const dir = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const lay = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
    const ents = [];
    const mat = this.lib.get('rubber', o.c ?? '#ff8fb1');
    const mat2 = this.lib.get('rubber', o.c2 ?? '#ffffff');
    for (let i = 0; i < n; i++) {
      const p = [o.p[0] + dir.x * i * gap, o.p[1], o.p[2] + dir.z * i * gap];
      const mesh = this.models.mesh(this.models.cyl(r, W, 16), i % 2 ? mat : mat2);
      const stripe = this.models.mesh(this.models.box(r * 2.02, W * 0.12, 0.05, 0.01), this.lib.get('candy', '#7a4bd6'), false);
      mesh.add(stripe);
      ents.push(this.add({
        kind: 'mech', type: 'kinVel', mat: 'rubber', mesh, p, q: lay, shapes: [{ t: 'cyl', hh: W / 2, r }],
        size: r, events: true, friction: 1.4, restitution: 0.05, bouncy: false,
      }));
    }
    // Side rails keep cargo on the belt.
    const len = (n - 1) * gap + r * 2;
    const mid = [o.p[0] + dir.x * (len / 2 - r), o.p[1], o.p[2] + dir.z * (len / 2 - r)];
    for (const s of [-1, 1]) {
      this.fixedBox({
        s: [len + 0.2, r * 2 + 0.24, 0.12], ry, mat: 'candy', c: o.railColor ?? '#7a4bd6',
        p: [mid[0] + axis.x * s * (W / 2 + 0.1), o.p[1] + 0.06, mid[2] + axis.z * s * (W / 2 + 0.1)],
      });
    }
    for (const k of [0.12, 0.88]) {
      const leg = this.models.mesh(this.models.box(0.3, Math.max(0.1, o.p[1] - r), W + 0.3), this.lib.get('candy', o.railColor ?? '#7a4bd6'));
      this.decor(leg, [o.p[0] + dir.x * len * k - dir.x * r, (o.p[1] - r) / 2, o.p[2] + dir.z * len * k - dir.z * r], { ry });
    }
    const mech = {
      ents, speed: o.speed ?? 6, runFor: 0, cur: 0,
      start: (sec = 6) => { mech.runFor = Math.max(mech.runFor, sec); },
      pre: (dt) => {
        const target = mech.runFor > 0 ? mech.speed : 0;
        mech.runFor = Math.max(0, mech.runFor - dt);
        if (mech.cur === target) return;
        mech.cur += Math.sign(target - mech.cur) * Math.min(Math.abs(target - mech.cur), dt * 8);
        // Rolling about the roller axis so the top surface moves along +dir.
        const w = { x: -axis.x * mech.cur, y: 0, z: -axis.z * mech.cur };
        for (const e of ents) e.body.setAngvel(w, true);
      },
    };
    for (const e of ents) {
      e.onTouch = (other) => {
        if (other.type === 'dynamic' && mech.runFor <= 0.5) mech.start(o.runTime ?? 5);
      };
    }
    this.mechs.push(mech);
    return mech;
  }

  // Jelly pad that flings whatever lands on it.
  springPad(o) {
    const r = o.r ?? 0.7, power = o.power ?? 12;
    const g = new THREE.Group();
    const base = this.models.mesh(this.models.cyl(r + 0.08, 0.14), this.lib.get('metal', '#c9ced6'));
    base.position.y = -0.1;
    const dome = this.models.mesh(this.models.sphere(r, 28), this.lib.get('rubber', o.c ?? '#ff6fa5'));
    dome.scale.y = 0.42;
    dome.position.y = -0.06;
    g.add(base, dome);
    const ent = this.add({
      kind: 'pad', type: 'fixed', mat: 'rubber', mesh: g, p: [o.p[0], o.p[1] + 0.17, o.p[2]], size: r, events: true,
      shapes: [{ t: 'cyl', hh: 0.085, r }, { t: 'ball', r: r * 0.55, p: [0, -0.2, 0] }], restitution: 0.3, bouncy: false,
    });
    const mech = {
      ent, squash: 0,
      draw: () => {
        if (mech.squash > 0) {
          mech.squash = Math.max(0, mech.squash - 0.05);
          const s = Math.sin(mech.squash * Math.PI * 3) * mech.squash;
          dome.scale.y = 0.42 * (1 - 0.6 * s);
          dome.scale.x = dome.scale.z = 1 + 0.25 * s;
        }
      },
    };
    ent.onTouch = (other) => {
      if (other.type !== 'dynamic' || this.settling) return;
      if (other.velPrev.y > -0.8 && other.velPrev.length() < 1.2) return;
      const out = _v.subVectors(other.p1, ent.p1).setY(0);
      if (out.lengthSq() < 0.01) out.set(this.rand() - 0.5, 0, this.rand() - 0.5);
      out.normalize().multiplyScalar(o.push ?? 1.6);
      const v = other.velPrev;
      other.body.setLinvel({ x: v.x * 0.7 + out.x, y: power * (other.kind === 'ball' ? 1 : 0.8), z: v.z * 0.7 + out.z }, true);
      mech.squash = 1;
      other.padBounces = (other.padBounces ?? 0) + 1;
      this.onEvent?.('spring', { p: ent.p1, other });
    };
    this.mechs.push(mech);
    return mech;
  }

  // Platform that glides back and forth between a and b.
  mover(o) {
    const [sx, sy, sz] = o.s;
    const g = new THREE.Group();
    g.add(this.models.mesh(this.models.box(sx, sy, sz), this.lib.get(o.mat ?? 'neon', o.c ?? '#57e3ff')));
    const ent = this.add({
      kind: 'mech', type: 'kinPos', mat: o.mat ?? 'neon', mesh: g, p: [...o.a], ry: o.ry ?? 0, size: sx / 2,
      shapes: [{ t: 'box', h: [sx / 2, sy / 2, sz / 2] }], friction: 1.2,
    });
    const a = new THREE.Vector3(...o.a), b = new THREE.Vector3(...o.b);
    const mech = {
      ent, t: o.phase ?? 0, period: o.period ?? 9,
      pre: (dt) => {
        mech.t += dt;
        const k = 0.5 - 0.5 * Math.cos((mech.t / mech.period) * Math.PI * 2);
        _v.lerpVectors(a, b, k);
        ent.body.setNextKinematicTranslation({ x: _v.x, y: _v.y, z: _v.z });
      },
    };
    this.mechs.push(mech);
    ent.mech = mech;
    return ent;
  }

  // Hang an entity from a fixed point on a rope. A hard knock snaps the rope.
  hang(ent, anchor, o = {}) {
    const attach = o.attach ?? [0, 0.3, 0];
    const wp = new THREE.Vector3(...attach).applyQuaternion(ent.q1).add(ent.p1);
    const len = o.length ?? wp.distanceTo(new THREE.Vector3(...anchor));
    const fixed = this.physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(...anchor));
    const jd = RAPIER.JointData.rope(len, { x: 0, y: 0, z: 0 }, { x: attach[0], y: attach[1], z: attach[2] });
    let joint = this.physics.world.createImpulseJoint(jd, fixed, ent.body, true);
    const rope = this.models.mesh(this.models.geo('rope', () => new THREE.CylinderGeometry(0.03, 0.03, 1, 6)), this.lib.get('wood', o.c ?? '#caa46a'));
    this.root.add(rope);
    const A = new THREE.Vector3(...anchor);
    const mech = {
      ent, broken: false, tough: o.tough ?? 5,
      snap: () => {
        if (mech.broken) return;
        mech.broken = true;
        this.physics.world.removeImpulseJoint(joint, true);
        joint = null;
        rope.visible = false;
        this.onEvent?.('snap', { p: A, ent });
      },
      draw: () => {
        if (mech.broken) return;
        if (!ent.alive) { rope.visible = false; mech.broken = true; return; }
        _v.set(...attach).applyQuaternion(ent.mesh.quaternion).add(ent.mesh.position);
        rope.position.lerpVectors(A, _v, 0.5);
        rope.scale.set(1, A.distanceTo(_v), 1);
        rope.quaternion.setFromUnitVectors(Y, _v.sub(A).normalize());
      },
    };
    ent.hang = mech;
    this.mechs.push(mech);
    return mech;
  }

  // Big friendly button. Anything landing on it presses it.
  button(o) {
    const g = new THREE.Group();
    const base = this.models.mesh(this.models.cyl(0.55, 0.14), this.lib.get('metal', '#c9ced6'));
    const capMat = this.lib.custom(`btn${nextId}`, () => new THREE.MeshPhysicalMaterial({
      color: o.c ?? '#ff4d5e', roughness: 0.25, clearcoat: 1, emissive: new THREE.Color(o.c ?? '#ff4d5e'), emissiveIntensity: 0.25,
    }));
    const cap = this.models.mesh(this.models.cyl(0.42, 0.2), capMat);
    cap.position.y = 0.14;
    g.add(base, cap);
    const ent = this.add({
      kind: 'button', type: 'fixed', mat: 'plastic', mesh: g, p: [o.p[0], o.p[1] + 0.07, o.p[2]], size: 0.5, events: true,
      shapes: [{ t: 'cyl', hh: 0.07, r: 0.55 }, { t: 'cyl', hh: 0.1, r: 0.42, p: [0, 0.14, 0] }],
    });
    const mech = {
      ent, cool: 0, presses: 0,
      pre: (dt) => { mech.cool = Math.max(0, mech.cool - dt); },
      draw: () => {
        const down = mech.cool > (o.cooldown ?? 3) - 0.4;
        cap.position.y += ((down ? 0.07 : 0.14) - cap.position.y) * 0.3;
        capMat.emissiveIntensity += ((mech.cool > 0 ? 1.4 : 0.25) - capMat.emissiveIntensity) * 0.2;
      },
    };
    ent.onTouch = (other) => {
      if (other.type !== 'dynamic' || mech.cool > 0 || this.settling) return;
      if (other.velPrev.length() < 1) return;
      mech.cool = o.cooldown ?? 3;
      mech.presses++;
      this.onEvent?.('button', { p: ent.p1, other });
      o.onPress?.(other, mech);
    };
    this.mechs.push(mech);
    return mech;
  }

  // Vertical column where gravity is different. scale < 0 floats things up to
  // the top of the column, where they hover.
  gravityZone(o) {
    const z = { x: o.p[0], z: o.p[2], y0: o.p[1], y1: o.p[1] + o.h, r: o.r, scale: o.scale ?? -0.4, drag: o.drag ?? 0.985 };
    this.zones.push(z);
    const mat = this.lib.custom(`zone${nextId++}`, () => new THREE.MeshBasicMaterial({
      color: o.c ?? '#7fe8ff', transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    const col = new THREE.Mesh(this.models.geo(`zone|${o.r}|${o.h}`, () => new THREE.CylinderGeometry(o.r, o.r, o.h, 40, 1, true)), mat);
    col.position.set(z.x, o.p[1] + o.h / 2, z.z);
    col.renderOrder = 3;
    this.root.add(col);
    const ringMat = this.lib.get('neon', o.c ?? '#7fe8ff');
    for (const y of [o.p[1] + 0.03, z.y1]) {
      const ring = new THREE.Mesh(this.models.geo(`zring|${o.r}`, () => new THREE.TorusGeometry(o.r, 0.05, 8, 48)), ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(z.x, y, z.z);
      this.root.add(ring);
    }
    z.mesh = col;
    return z;
  }

  _applyZones() {
    for (const e of this.dynamic) {
      if (!e.alive || !e.awake || e.type !== 'dynamic') continue;
      let scale = 1, drag = 1;
      for (const z of this.zones) {
        const dx = e.p1.x - z.x, dz = e.p1.z - z.z;
        if (dx * dx + dz * dz > z.r * z.r || e.p1.y < z.y0 - 0.2) continue;
        if (z.scale < 0) {
          // Push up inside the column, easing to weightless just under the top.
          const k = (z.y1 - e.p1.y) / 0.8;
          if (k < -1.5) continue;
          scale = Math.max(z.scale, Math.min(1, -k * 0.7));
          if (k > 0) scale = Math.max(z.scale, -k);
          drag = z.drag;
        } else if (e.p1.y < z.y1) {
          scale = z.scale;
          drag = z.drag;
        }
      }
      if (e.gs !== scale) {
        e.gs = scale;
        e.body.setGravityScale(scale, true);
      }
      if (drag < 1) {
        const v = e.body.linvel();
        e.body.setLinvel({ x: v.x * drag, y: v.y * drag, z: v.z * drag }, true);
        const w = e.body.angvel();
        e.body.setAngvel({ x: w.x * drag, y: w.y * drag, z: w.z * drag }, true);
      }
    }
  }

  // Two linked rings: a ball that rolls into one pops out of the other.
  portals(a, b, o = {}) {
    const make = (p, color) => {
      const g = new THREE.Group();
      const ring = this.models.mesh(this.models.geo('portalRing', () => new THREE.TorusGeometry(0.62, 0.09, 12, 40)), this.lib.get('neon', color), false);
      const disc = new THREE.Mesh(this.models.geo('portalDisc', () => new THREE.CircleGeometry(0.58, 32)), this.lib.custom(`portal${color}`, () => new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      })));
      g.add(ring, disc);
      g.rotation.y = p[3] ?? 0;
      const ent = this.add({
        kind: 'portal', type: 'fixed', mat: 'neon', mesh: g, p: [p[0], p[1], p[2]], ry: p[3] ?? 0, sensor: true, events: true,
        shapes: [{ t: 'ball', r: 0.5 }], size: 0.6,
      });
      ent.facing = new THREE.Vector3(0, 0, 1).applyAxisAngle(Y, p[3] ?? 0);
      return ent;
    };
    const A = make(a, o.c1 ?? '#57e3ff'), B = make(b, o.c2 ?? '#ff7de9');
    const link = (from, to) => {
      from.onTouch = (other) => {
        if (other.type !== 'dynamic' || this.settling) return;
        if (other.kind !== 'ball' && other.kind !== 'treasure') return;
        if ((other.portalAt ?? -9) > this.time - 0.8) return;
        other.portalAt = this.time;
        const speed = Math.max(4, other.vel.length());
        const out = to.facing.clone().multiplyScalar(speed);
        other.body.setTranslation({ x: to.p1.x + to.facing.x * 0.6, y: to.p1.y, z: to.p1.z + to.facing.z * 0.6 }, true);
        other.body.setLinvel({ x: out.x, y: Math.max(1.5, other.vel.y * 0.3 + 1.5), z: out.z }, true);
        other.p0.copy(other.p1.set(to.p1.x + to.facing.x * 0.6, to.p1.y, to.p1.z + to.facing.z * 0.6));
        other.teleports = (other.teleports ?? 0) + 1;
        this.onEvent?.('portal', { from: from.p1, to: to.p1, other });
      };
    };
    link(A, B);
    link(B, A);
    const mech = { draw: () => { A.mesh.children[1].rotation.z += 0.03; B.mesh.children[1].rotation.z -= 0.03; } };
    this.mechs.push(mech);
    return [A, B];
  }

  // Plank bridge slung between two fixed points.
  bridge(a, b, o = {}) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const n = o.planks ?? 6;
    const dir = B.clone().sub(A);
    const total = dir.length();
    const seg = total / n;
    const ry = Math.atan2(-dir.z, dir.x);
    const q = new THREE.Quaternion().setFromAxisAngle(Y, ry);
    const W = o.width ?? 1, gap = 0.04;
    dir.normalize();
    const world = this.physics.world;
    let prev = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(A.x, A.y, A.z).setRotation(q));
    let prevAnchor = { x: 0, y: 0, z: 0 };
    const planks = [];
    for (let i = 0; i < n; i++) {
      const c = A.clone().addScaledVector(dir, seg * (i + 0.5));
      const e = this.block({
        s: [seg - gap, 0.1, W], p: [c.x, c.y, c.z], q, mat: 'wood', c: o.c ?? '#c9995a', kind: 'mech', group: GROUP.SOLID,
        angDamp: 0.8, linDamp: 0.3, density: 0.5, friction: 1.1,
      });
      const jd = RAPIER.JointData.revolute(prevAnchor, { x: -seg / 2, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
      const j = world.createImpulseJoint(jd, prev, e.body, true);
      j.setContactsEnabled(false);
      prev = e.body;
      prevAnchor = { x: seg / 2, y: 0, z: 0 };
      planks.push(e);
    }
    const end = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(B.x, B.y, B.z).setRotation(q));
    const j = world.createImpulseJoint(RAPIER.JointData.revolute(prevAnchor, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), prev, end, true);
    j.setContactsEnabled(false);
    return planks;
  }

  // --- handy composites ---------------------------------------------------

  // Jenga-style tower. layers: array of optional per-layer overrides.
  tower(o) {
    const [L, H, W] = o.block ?? [2.1, 0.42, 0.7];
    const out = [];
    let y = o.p[1];
    for (let i = 0; i < o.layers; i++) {
      const spec = o.spec?.[i] ?? {};
      const turn = (i % 2 === 1) !== !!o.flip;
      for (let k = -1; k <= 1; k++) {
        const slot = spec[k + 1];
        if (slot === null) continue;
        const off = k * W;
        const p = turn ? [o.p[0] + off, y + H / 2, o.p[2]] : [o.p[0], y + H / 2, o.p[2] + off];
        const ry = (turn ? Math.PI / 2 : 0) + (o.ry ?? 0);
        if (o.ry) {
          const v = new THREE.Vector3(p[0] - o.p[0], 0, p[2] - o.p[2]).applyAxisAngle(Y, o.ry);
          p[0] = o.p[0] + v.x; p[2] = o.p[2] + v.z;
        }
        if (slot === 'gold') out.push(this.treasure('goldbrick', p, { ry, s: [L, H, W] }));
        else out.push(this.block({ s: [L, H, W - 0.012], p, ry, mat: o.mat ?? 'wood', c: slot?.c ?? o.c, ...(o.opts ?? {}) }));
      }
      y += H + 0.002;
    }
    return { top: y, blocks: out };
  }

  dominoes(points, o = {}) {
    const [w, h, t] = o.s ?? [0.55, 1.0, 0.16];
    const out = [];
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const n = points[Math.min(i + 1, points.length - 1)], m = points[Math.max(i - 1, 0)];
      const ry = Math.atan2(-(n[1] - m[1]), n[0] - m[0]) + Math.PI / 2;
      out.push(this.block({
        s: [w, h, t], p: [p[0], (o.y ?? 0) + h / 2, p[1]], ry, mat: o.mat ?? 'wood',
        c: o.colors ? o.colors[i % o.colors.length] : o.c,
      }));
    }
    return out;
  }
}
