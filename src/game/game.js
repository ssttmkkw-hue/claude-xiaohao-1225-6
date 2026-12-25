// The conductor: runs the fixed-step loop, turns a ShotCommand into a physical
// ball, watches what the simulation does with it, and hands out treasure.
import * as THREE from 'three';
import { RAPIER, FIXED_DT, GRAVITY, GROUP, groups } from '../core/physics.js';
import { MaterialLib } from '../core/materials.js';
import { Models } from '../render/models.js';
import { CameraRig } from '../render/cameraRig.js';
import { AimGuide } from '../render/aimGuide.js';
import { Effects } from '../fx/effects.js';
import { ArenaWorld, TABLE_RADIUS, RARITY } from './arenaWorld.js';
import { BALLS, SPECIALS, ballMesh } from './balls.js';
import { Match, MODES, awardTitles } from './match.js';
import { ARENAS } from './arenas/index.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const BRICK_POINTS = 2;
const MIN_SPEED = 7, MAX_SPEED = 25;
const _v = new THREE.Vector3();
const _u = new THREE.Vector3();
const _q = new THREE.Quaternion();

const DUST = { wood: '#ecd9b6', stone: '#d5cfc3', metal: '#f4f4f4', rubber: '#ffffff', glass: '#e8fbff', plastic: '#ffffff', synth: '#bfe9ff', coin: '#ffe9a6', gem: '#ffffff', soft: '#ffffff' };

export class Game {
  constructor(stage, audio, ui) {
    this.stage = stage;
    this.audio = audio;
    this.ui = ui;
    this.rig = new CameraRig(stage.camera);
    this.fx = new Effects(stage);
    this.guide = new AimGuide(stage.scene);
    this.world = null;
    this.match = null;
    this.arena = null;
    this.phase = 'menu';
    this.aim = { yaw: 0, loft: 0.32, power: 0.55, dragging: false };
    this.ballType = 'classic';
    this.settings = { slowmo: true, shake: true };
    this.timeScale = 1;
    this.slowUntil = 0;
    this.clock = 0;
    this.acc = 0;
    this.last = performance.now();
    this.shot = null;
    this.frozen = [];
    this.lowGravUntil = 0;
    this.sounds = [];
    this.lastCollectSound = 0;
    this.twinkleT = 0;
    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
  }

  // --- arena lifecycle ----------------------------------------------------

  unloadArena() {
    this.fx.clear();
    this.shot = null;
    this.frozen = [];
    this.lowGravUntil = 0;
    if (this.world) {
      this.world.dispose();
      this.models.dispose();
      this.lib.dispose();
      this.world = null;
    }
  }

  loadArena(id) {
    this.unloadArena();
    const def = ARENAS.find((a) => a.id === id) ?? ARENAS[0];
    this.arena = def;
    this.lib = new MaterialLib();
    this.models = new Models(this.lib);
    const w = new ArenaWorld(this.stage.scene, this.lib, this.models);
    w.add({
      kind: 'ground', type: 'fixed', mat: def.theme.floor.phys ?? 'felt', p: [0, -0.5, 0], size: TABLE_RADIUS,
      shapes: [{ t: 'cyl', hh: 0.5, r: TABLE_RADIUS }],
    });
    def.build(w);
    this.stage.applyTheme(def.theme, this.lib);
    w.settle(def.settle ?? 150);
    for (const e of w.dynamic) if (e.ride) e.rideOff = e.p1.clone().sub(e.ride.p1);
    w.onImpact = (a, b, rel) => this.onImpact(a, b, rel);
    w.onEvent = (name, data) => this.onWorldEvent(name, data);
    this.world = w;
    this.rig.reset(def.focusY ?? 2.2, def.az ?? 0.6);
    this.audio.setTheme(def.music ?? def.id);
    return w;
  }

  showMenuBackdrop() {
    this.phase = 'menu';
    this.match = null;
    if (!this.world) this.loadArena(ARENAS[0].id);
    this.guide.setVisible(false);
    this.audio.setTheme('menu');
  }

  startMatch({ mode, arenaId, names }) {
    this.loadArena(arenaId);
    this.match = new Match({ mode, arenaId, names });
    this.ballType = 'classic';
    this.aim = { yaw: 0, loft: 0.32, power: 0.55, dragging: false };
    this.phase = 'aim';
    this.guide.setVisible(true);
    this.ui.startMatch(this.match, this.arena);
    this.ui.turn(this.match, true);
    this.audio.turn();
  }

  // Sandbox: rebuild the current arena without touching scores.
  resetArena() {
    if (!this.match) return;
    this.loadArena(this.arena.id);
    this.phase = 'aim';
    this.guide.setVisible(true);
    this.ui.toast('Arena rebuilt');
  }

  switchArena(id) {
    if (!this.match) return;
    this.loadArena(id);
    this.match.arenaId = id;
    this.phase = 'aim';
    this.guide.setVisible(true);
    this.ui.startMatch(this.match, this.arena);
  }

  quitToMenu() {
    this.match = null;
    this.phase = 'menu';
    this.guide.setVisible(false);
    this.audio.roll(0);
    this.audio.setTheme('menu');
  }

  // --- aiming -------------------------------------------------------------

  selectBall(type) {
    if (this.phase !== 'aim' || !this.match) return;
    if (this.match.ballCount(type) <= 0) return;
    this.ballType = type;
    this.audio.click();
    this.ui.tray(this.match, this.ballType);
  }

  setLoft(rad, fromUI = false) {
    this.aim.loft = clamp(rad, 0.03, 1.05);
    if (!fromUI) this.ui.setLoft(this.aim.loft);
  }

  launchDir(out = new THREE.Vector3()) {
    const a = this.rig.user.az + this.aim.yaw;
    const cl = Math.cos(this.aim.loft);
    return out.set(-Math.sin(a) * cl, Math.sin(this.aim.loft), -Math.cos(a) * cl);
  }

  launchSpeed(power = this.aim.power, type = this.ballType) {
    const k = type === 'heavy' ? 0.88 : type === 'mini' ? 1.12 : 1;
    return (MIN_SPEED + (MAX_SPEED - MIN_SPEED) * power) * k;
  }

  /** Builds the ShotCommand for the current aim. */
  currentCommand() {
    return { ball: this.ballType, az: this.rig.user.az, yaw: this.aim.yaw, loft: this.aim.loft, power: this.aim.power };
  }

  launch() {
    if (this.phase !== 'aim' || !this.match) return;
    this.executeShot(this.currentCommand());
  }

  /** Plays a ShotCommand. All input (local now, remote later) ends up here. */
  executeShot(cmd) {
    const m = this.match, w = this.world;
    if (m.ballCount(cmd.ball) <= 0) cmd.ball = 'classic';
    m.consume(cmd.ball);
    this.rig.user.az = cmd.az;
    this.aim.yaw = cmd.yaw;
    this.aim.loft = cmd.loft;
    this.aim.power = cmd.power;
    const def = BALLS[cmd.ball];
    const origin = this.rig.launcher();
    const dir = this.launchDir();
    const speed = this.launchSpeed(cmd.power, cmd.ball);
    const pos = new THREE.Vector3(origin.x, 0.24 + def.r, origin.z).addScaledVector(dir, 0.3);

    for (const e of w.dynamic) {
      if (!e.alive) continue;
      e.shot.copy(e.p1);
      e.moved = false;
    }
    // Ice thaws when its time is up; whatever it was holding now gives way.
    this.frozen = this.frozen.filter((f) => {
      if (--f.turns > 0 && f.ent.alive) return true;
      this.thaw(f.ent);
      return false;
    });

    this.shot = {
      cmd, t: 0, balls: [], chain: 0, points: 0, blocksOff: 0, calm: 0, mult: cmd.ball === 'golden' ? 2 : 1,
      player: m.current, items: 0, lucky: false, slowUsed: false, recent: [], setup: 0, events: new Set(),
      bestRarity: -1, brickPts: 0, brickPos: null, chests: 0,
    };
    const ball = this.spawnBall(cmd.ball, pos, dir.multiplyScalar(speed));
    ball.body.setAngvel({ x: -dir.z * 4, y: 0, z: dir.x * 4 }, true);
    this.audio.resetCombo();
    this.audio.launch(cmd.power, cmd.ball === 'heavy' ? 1.8 : cmd.ball === 'mini' ? 0.6 : 1);
    this.fx.impact(pos, 0.4, '#ffffff');
    this.phase = 'flight';
    this.guide.setVisible(false);
    this.ui.flight(cmd.ball);
    if (cmd.ball === 'ghost') this.ui.hint('Tap to make the ghost ball solid');
  }

  spawnBall(type, pos, vel, o = {}) {
    const def = BALLS[type];
    const r = o.r ?? def.r;
    const ghost = type === 'ghost' && !o.solid;
    const ent = this.world.add({
      kind: 'ball', mat: 'wood', mesh: ballMesh(type, r), p: [pos.x, pos.y, pos.z], size: r, ccd: true,
      shapes: [{ t: 'ball', r }], density: o.density ?? def.density, friction: def.friction, restitution: def.restitution,
      bouncy: !!def.bouncy, linDamp: 0.04, angDamp: 0.55,
      group: ghost ? GROUP.GHOST : GROUP.BALL, filter: ghost ? 0xffff & ~GROUP.BLOCK : 0xffff,
      data: { ballType: type, def, r, bounces: 0, fired: !!o.fired, born: this.world.time, restT: 0, spent: false, ghost, sound: def.sound },
    });
    ent.phys = { ...ent.phys, sound: def.sound };
    ent.body.setLinvel({ x: vel.x, y: vel.y, z: vel.z }, true);
    ent.vel.copy(vel);
    ent.velPrev.copy(vel);
    this.shot?.balls.push(ent);
    return ent;
  }

  // Tap during flight: used by the ghost ball.
  action() {
    if (this.phase !== 'flight' || !this.shot) return;
    for (const b of this.shot.balls) if (b.alive && b.ghost) b.wantSolid = true;
  }

  // --- simulation ---------------------------------------------------------

  frame(now) {
    requestAnimationFrame(this.frame);
    const real = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.clock += real;
    const target = this.clock < this.slowUntil ? 0.32 : 1;
    this.timeScale += (target - this.timeScale) * (1 - Math.exp(-real * 9));
    const dt = real * this.timeScale;

    if (this.world) {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= FIXED_DT && steps < 5) {
        this.fixedStep();
        this.acc -= FIXED_DT;
        steps++;
      }
      if (steps === 5) this.acc = 0;
      this.world.render(this.acc / FIXED_DT);
      this.frameUpdate(dt, real);
    }
    this.controls?.update(real);
    this.rig.shakeEnabled = this.settings.shake;
    this.rig.update(real);
    this.fx.update(dt, this.stage.camera);
    while (this.sounds.length && this.sounds[0].at <= this.clock) this.sounds.shift().fn();
    this.ui.frame(real, this);
    this.stage.render(real, this.clock);
  }

  fixedStep() {
    const w = this.world;
    w.step();
    const t = w.time;
    const shot = this.phase === 'flight' ? this.shot : null;
    if (shot) shot.t += FIXED_DT;
    let fast = 0, pending = 0, cx = 0, cy = 0, cz = 0, cn = 0;

    if (this.lowGravUntil && t > this.lowGravUntil) {
      this.lowGravUntil = 0;
      w.physics.world.gravity = { x: 0, y: -GRAVITY, z: 0 };
    }

    for (const e of w.dynamic) {
      if (!e.alive || e.type !== 'dynamic') continue;
      if (e.p1.y < -0.7 && !e.splashed && this.arena.theme.surround === 'sea' && e.kind !== 'debris') {
        e.splashed = true;
        this.fx.splash(_v.set(e.p1.x, -0.5, e.p1.z));
        this.audio._noise(0.3, 0.2, 'bandpass', 900, 0.8, 0, 300);
      }
      if (e.p1.y < (e.kind === 'treasure' ? -1.4 : -7)) {
        this.fellOff(e);
        continue;
      }
      switch (e.kind) {
        case 'treasure':
          if (this.updateTreasure(e, t)) pending++;
          break;
        case 'chest':
          if (this.updateChest(e)) pending++;
          break;
        case 'mystery':
          if (e.awake && e.rest && e.p1.distanceToSquared(e.rest) > 0.5) this.openMystery(e);
          break;
        case 'debris':
          if (t > e.dieAt) { e.keepMesh = true; w.remove(e); this.fx.vanish(e.mesh); }
          continue;
        case 'ball':
          this.updateBall(e, t);
          continue;
        default:
      }
      if (!e.awake) continue;
      if (shot && !e.moved && e.p1.distanceToSquared(e.shot) > 0.09) {
        e.moved = true;
        shot.chain++;
        shot.recent.push(shot.t);
        if (e.weakBy !== undefined && e.weakBy !== shot.player) shot.setup++;
      }
      // Swinging pendulums and see-saws may keep rocking; do not wait for them.
      if (e.kind === 'mech' && shot && shot.t > 5) continue;
      let sp = e.vel.lengthSq();
      if (e.ride && !e.loose) sp = _v.subVectors(e.vel, e.ride.vel).lengthSq();
      if (sp > 0.5) {
        fast++;
        if (sp > 4) { cx += e.p1.x; cy += e.p1.y; cz += e.p1.z; cn++; }
      }
    }

    if (!shot) return;
    // Cinematic slow motion when a lot starts moving at once.
    while (shot.recent.length && shot.recent[0] < shot.t - 0.5) shot.recent.shift();
    if (!shot.slowUsed && shot.recent.length >= 9 && this.settings.slowmo) {
      shot.slowUsed = true;
      this.slowUntil = this.clock + 1.5;
      this.audio.whoosh(false);
    }
    // Lean the camera towards the action.
    const lead = shot.balls.find((b) => b.alive && !b.spent);
    if (cn >= 3) {
      _v.set(cx / cn, cy / cn, cz / cn);
      this.rig.setAction(_v, 0.45, Math.min(7, shot.chain * 0.22));
    } else if (lead) this.rig.setAction(lead.p1, 0.28, Math.min(7, shot.chain * 0.22));

    const live = shot.balls.some((b) => b.alive && !b.spent);
    if (!live && fast === 0 && pending === 0) shot.calm += FIXED_DT;
    else shot.calm = 0;
    if ((shot.calm > 0.7 && shot.t > 1.2 && !this.fx.busy) || shot.t > 14) this.resolveShot();
  }

  updateTreasure(e, t) {
    if (!e.rest && !e.loose) {
      if (!e.awake) e.rest = e.p1.clone();
      return false;
    }
    if (!e.loose) {
      if (!e.awake) return false;
      let moved;
      if (e.inJar) {
        const jar = e.inJar;
        if (!jar.alive) moved = true;
        else {
          _v.subVectors(e.p1, jar.p1).applyQuaternion(_q.copy(jar.q1).invert());
          moved = Math.hypot(_v.x, _v.z) > jar.dims[0] / 2 + 0.05 || _v.y > jar.dims[1] + 0.12 || _v.y < -0.15;
        }
      } else if (e.ride) {
        moved = _v.copy(e.ride.p1).add(e.rideOff).distanceToSquared(e.p1) > 0.5;
      } else moved = e.p1.distanceToSquared(e.rest) > 0.64;
      if (moved) {
        e.loose = true;
        e.looseAt = t;
        e.calm = 0;
      }
      return false;
    }
    const age = t - e.looseAt;
    if (e.touched) {
      if (t - e.touchedAt > 0.1) this.collect(e);
    } else if (age > 0.7) {
      if (!e.awake || e.vel.lengthSq() < 0.3) e.calm = (e.calm ?? 0) + FIXED_DT;
      else e.calm = 0;
      if (e.calm > 0.3 || age > 3.5) this.collect(e);
    }
    return true;
  }

  updateChest(e) {
    const c = e.chest;
    if (!c.opened) {
      if (e.awake) {
        _u.set(0, 1, 0).applyQuaternion(e.q1);
        if (_u.y < 0.72 || e.rest.y - e.p1.y > 0.45) this.openChest(e, 'tumble');
      }
      return false;
    }
    c.openT = Math.min(1, c.openT + FIXED_DT * 2.6);
    const k = c.openT;
    c.lid.rotation.x = -1.95 * (1 - Math.pow(1 - k, 3)) - Math.sin(k * Math.PI) * 0.25;
    c.glow.intensity = c.loot.length ? 3 : Math.max(0.6, c.glow.intensity - FIXED_DT * 2);
    if (!c.loot.length || c.openT < 0.3) return c.loot.length > 0;
    c.acc = (c.acc ?? 0) + FIXED_DT;
    while (c.acc > 0.05 && c.loot.length) {
      c.acc -= 0.05;
      const type = c.loot.pop();
      const up = _u.set(0, 1, 0).applyQuaternion(e.q1);
      const p = [e.p1.x + up.x * 0.45, e.p1.y + up.y * 0.45, e.p1.z + up.z * 0.45];
      const coin = this.world.treasure(type, p, { loose: true, rx: Math.random() * 3, rz: Math.random() * 3 });
      const sp = 5.5 + Math.random() * 3;
      coin.body.setLinvel({
        x: e.vel.x + up.x * sp + (Math.random() - 0.5) * 3.4, y: e.vel.y + Math.max(2.5, up.y * sp), z: e.vel.z + up.z * sp + (Math.random() - 0.5) * 3.4,
      }, true);
      coin.body.setAngvel({ x: (Math.random() - 0.5) * 20, y: (Math.random() - 0.5) * 20, z: (Math.random() - 0.5) * 20 }, true);
      this.audio.impact('coin', 0.5);
    }
    return true;
  }

  updateBall(b, t) {
    const sp = b.vel.length();
    if (sp < 0.35) b.restT += FIXED_DT;
    else b.restT = 0;
    if (!b.spent && (b.restT > 0.8 || t - b.born > 9)) b.spent = true;

    if (b.ballType === 'magnet' && !b.spent) {
      const R = 4.4;
      for (const e of this.world.dynamic) {
        if (!e.alive || e.kind !== 'treasure' || e.t.type === 'goldbrick') continue;
        const d2 = e.p1.distanceToSquared(b.p1);
        if (d2 > R * R || d2 < 0.01) continue;
        const d = Math.sqrt(d2);
        const pull = 34 * (1 - d / R) * e.mass * FIXED_DT;
        _v.subVectors(b.p1, e.p1).multiplyScalar(pull / d);
        e.body.applyImpulse({ x: _v.x, y: _v.y + e.mass * GRAVITY * FIXED_DT * 0.5 * (1 - d / R), z: _v.z }, true);
        if (!b.magnetSeen) { b.magnetSeen = true; this.audio.whoosh(true); }
      }
    }
    if (b.ghost) {
      if (t - b.born > 1.7) b.wantSolid = true;
      if (b.wantSolid) {
        let overlap = false;
        this.world.physics.world.intersectionsWithShape(b.body.translation(), b.body.rotation(), new RAPIER.Ball(b.r * 1.05), (col) => {
          const o = this.world.physics.owners.get(col.handle);
          if (o && o.kind === 'block' && o.type === 'dynamic') { overlap = true; return false; }
          return true;
        });
        if (!overlap) {
          b.ghost = false;
          this.world.setGroups(b, GROUP.BALL);
          const solid = ballMesh('ghost', b.r);
          solid.material = solid.material.clone();
          solid.material.opacity = 1;
          solid.material.transparent = false;
          solid.material.depthWrite = true;
          solid.userData.ownMaterial = true;
          this.world.root.remove(b.mesh);
          this.world.root.add(solid);
          b.mesh = solid;
          this.fx.spark(b.p1, '#c9b8ff', 14, 3);
          this.fx.ring(b.p1, '#c9b8ff', 1.4, 0.4);
          this.audio.ghost();
        }
      }
    }
  }

  // Per-frame cosmetics that do not need the fixed step.
  frameUpdate(dt, real) {
    const w = this.world;
    let rollSpeed = 0, heavy = 1;
    if (this.shot && this.phase === 'flight') {
      for (const b of this.shot.balls) {
        if (!b.alive) continue;
        const sp = b.vel.length();
        if (sp > 2.5 && !b.spent) this.fx.trail(b.mesh.position, b.def.trail, 0.25 + b.r * 0.9);
        if (b.p1.y < b.r + 0.2 && Math.abs(b.vel.y) < 1.5) {
          rollSpeed = Math.max(rollSpeed, sp);
          heavy = b.ballType === 'heavy' ? 1.6 : b.ballType === 'mini' ? 0.6 : 1;
        }
        if (b.ballType === 'rainbow') b.mesh.material.map.offset.x += dt * 0.8;
      }
    }
    this.audio.roll(rollSpeed, heavy);

    // Treasure glints so rewards stay easy to spot.
    this.twinkleT -= real;
    if (this.twinkleT <= 0) {
      this.twinkleT = 0.12;
      const list = w.dynamic;
      for (let k = 0; k < 2; k++) {
        const e = list[Math.floor(Math.random() * list.length)];
        if (e?.alive && (e.kind === 'treasure' || e.kind === 'mystery')) this.fx.twinkle(e.p1, e.color ?? '#fff3b0');
      }
    }

    if (this.phase === 'aim' && this.match) {
      const origin = this.rig.launcher(_u);
      this.guide.update(real, {
        origin, dir: this.launchDir(), speed: this.launchSpeed(), type: this.ballType, color: this.match.active.color,
        active: this.aim.dragging, power: this.aim.power, physics: w.physics, camera: this.stage.camera,
      });
    } else if (this.phase === 'menu') {
      this.rig.user.az += real * 0.08;
    } else if (this.phase === 'resolve') {
      this.resolveT -= real;
      if (this.resolveT <= 0 && !this.fx.busy) this.nextTurn();
    }
  }

  // --- contacts -----------------------------------------------------------

  onImpact(a, b, rel) {
    const ma = a.mass, mb = b.mass;
    const meff = ma === Infinity ? mb : mb === Infinity ? ma : (ma * mb) / (ma + mb);
    const J = rel * meff;
    const light = ma <= mb ? a : b, other = light === a ? b : a;
    const strength = clamp(rel / 16, 0, 1) * clamp(0.4 + Math.sqrt(meff) * 0.9, 0.3, 1.3);
    this.audio.impact(light.phys.sound, strength, light.size);
    if (other.phys.sound !== light.phys.sound && other.kind !== 'ground') this.audio.impact(other.phys.sound, strength * 0.6, other.size);
    if (rel > 3 && J > 0.2) {
      _v.copy(light.p1);
      if (other.kind === 'ground') _v.y = 0.05;
      this.fx.impact(_v, clamp(J / 3, 0.05, 1), DUST[light.phys.sound] ?? '#ffffff');
      if (light.phys.sound === 'metal' && rel > 7) this.fx.spark(_v, '#fff1c4', 5, 3, 0.25, 0.3);
    }
    if (J > 1) this.rig.shake(clamp(J / 16, 0, 0.3));
    this.special(a, b, rel, J);
    this.special(b, a, rel, J);
  }

  special(x, y, rel, J) {
    if (!x.alive) return;
    if (x.kind === 'ball') this.ballHit(x, y, rel);
    else if (x.kind === 'chest') {
      if (!x.chest.opened && J > 1.1) this.openChest(x, y.kind === 'ball' ? 'ball' : 'crash');
    } else if (x.kind === 'mystery') {
      if (J > 0.3) this.openMystery(x);
    }
    if (x.breakable && J > x.breakable) this.breakIt(x);
    if (x.hang && !x.hang.broken && J > x.hang.tough) x.hang.snap();
  }

  ballHit(ball, other, rel) {
    const t = this.world.time;
    if (other.kind !== 'ground' && rel > 2) ball.bounces++;
    if (other.kind === 'treasure') {
      if (!other.touched) {
        other.touched = true;
        other.touchedAt = t;
      }
      if (!other.loose) { other.loose = true; other.looseAt = t; }
      if (this.shot && ((ball.bounces >= 6 && this.shot.t > 2.5) || ball.padBounces || ball.teleports)) this.shot.lucky = true;
    }
    if (ball.fired || other.kind === 'ground' || rel < 1.2 || !this.shot) return;
    ball.fired = true;
    const p = ball.p1.clone();
    switch (ball.ballType) {
      case 'split': {
        const v = ball.velPrev.clone();
        const sp = Math.max(6, v.length() * 0.85);
        v.setY(0).normalize();
        this.world.remove(ball);
        for (const a of [-0.45, 0, 0.45]) {
          const d = v.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), a).multiplyScalar(sp);
          d.y = 2.2;
          const off = d.clone().setY(0).normalize().multiplyScalar(0.12);
          this.spawnBall('split', p.clone().add(off).setY(p.y + 0.1), d, { r: 0.2, fired: true });
        }
        this.fx.burst(p, ['#7bd65a', '#ffffff'], 18, 4);
        this.audio.split();
        break;
      }
      case 'ice':
        this.freezeAround(p, 2.1);
        break;
      case 'shock':
        this.shockwave(p, 3.4, 8);
        break;
      case 'rainbow':
        this.rainbow(ball, p);
        break;
      default:
    }
  }

  freezeAround(p, R) {
    let n = 0;
    for (const e of this.world.dynamic) {
      if (!e.alive || e.kind !== 'block' || e.type !== 'dynamic' || !e.mesh.isMesh) continue;
      if (e.p1.distanceToSquared(p) > R * R) continue;
      e.type = 'frozen';
      e.body.setBodyType(RAPIER.RigidBodyType.Fixed, false);
      e.iceMat = e.mesh.material;
      e.mesh.material = this.lib.get('ice', '#bfe9ff');
      this.frozen.push({ ent: e, turns: 2 });
      n++;
    }
    this.fx.ring(p, '#bfe9ff', R, 0.6);
    this.fx.spark(p, '#e8fbff', 30, 5, 0.4, 0.9);
    this.audio.freeze();
    if (n) this.announce(`Frozen solid! ${n} ${n === 1 ? 'block' : 'blocks'}`, 'small');
  }

  thaw(e) {
    if (!e.alive || e.type !== 'frozen') return;
    e.type = 'dynamic';
    e.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    e.mesh.material = e.iceMat;
    this.fx.spark(e.p1, '#e8fbff', 6, 2, 0.3, 0.5);
  }

  shockwave(p, R, power) {
    for (const e of this.world.dynamic) {
      if (!e.alive || e.type !== 'dynamic' || e.kind === 'ball') continue;
      const d = e.p1.distanceTo(p);
      if (d > R) continue;
      const k = 1 - d / R;
      _v.subVectors(e.p1, p);
      _v.y = Math.abs(_v.y) + 0.4;
      _v.normalize().multiplyScalar(power * k * Math.min(e.mass, 1.4));
      e.body.applyImpulse({ x: _v.x, y: _v.y, z: _v.z }, true);
    }
    this.fx.ring(p, '#ffb45c', R, 0.5);
    this.fx.ring(p, '#ffffff', R * 0.6, 0.35);
    this.fx.burst(p, ['#ffb45c', '#fff1c4'], 26, 7);
    this.rig.shake(0.45);
    this.audio.boom();
  }

  rainbow(ball, p) {
    const w = this.world;
    const pick = ['coinrain', 'lowgrav', 'multiball', 'giant', 'starfall', 'quake'][Math.floor(Math.random() * 6)];
    this.fx.burst(p, ['#ff5d73', '#ffe14d', '#7bd65a', '#46b7ff', '#b57bff'], 40, 7);
    this.audio.fanfare(false);
    const drop = (type, n, spread) => {
      for (let i = 0; i < n; i++) {
        const e = w.treasure(type, [p.x + (Math.random() - 0.5) * spread, 7 + Math.random() * 4, p.z + (Math.random() - 0.5) * spread], { loose: true, rx: Math.random() * 3 });
        e.looseAt = w.time + 0.6;
      }
    };
    switch (pick) {
      case 'coinrain':
        this.announce('Rainbow: Coin Shower!', 'nice');
        drop('gold', 12, 5);
        break;
      case 'starfall':
        this.announce('Rainbow: Falling Stars!', 'nice');
        drop('star', 2, 4);
        drop('silver', 6, 5);
        break;
      case 'lowgrav':
        this.announce('Rainbow: Moon Gravity!', 'nice');
        w.physics.world.gravity = { x: 0, y: -GRAVITY * 0.18, z: 0 };
        this.lowGravUntil = w.time + 4.5;
        for (const e of w.dynamic) {
          if (!e.alive || e.type !== 'dynamic' || e.p1.distanceToSquared(p) > 30) continue;
          e.body.applyImpulse({ x: 0, y: e.mass * (1.2 + Math.random() * 1.6), z: 0 }, true);
        }
        break;
      case 'multiball': {
        this.announce('Rainbow: Ball Party!', 'nice');
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          this.spawnBall('bouncy', p.clone().add(_v.set(Math.cos(a) * 0.3, 0.3, Math.sin(a) * 0.3)), new THREE.Vector3(Math.cos(a) * 6, 5, Math.sin(a) * 6), { r: 0.2, fired: true });
        }
        break;
      }
      case 'giant': {
        this.announce('Rainbow: Giant Ball!', 'nice');
        const v = ball.velPrev.clone();
        w.remove(ball);
        this.spawnBall('rainbow', p.clone().setY(Math.max(p.y, 0.75)), v.multiplyScalar(0.9), { r: 0.68, fired: true, density: 3 });
        this.audio.boom();
        break;
      }
      default:
        this.announce('Rainbow: Tiny Earthquake!', 'nice');
        for (const e of w.dynamic) {
          if (!e.alive || e.type !== 'dynamic' || e.kind === 'ball') continue;
          const k = Math.min(e.mass, 1.5);
          e.body.applyImpulse({ x: (Math.random() - 0.5) * 3.6 * k, y: (0.6 + Math.random()) * k, z: (Math.random() - 0.5) * 3.6 * k }, true);
        }
        this.rig.shake(0.6);
        this.audio.boom();
    }
  }

  breakIt(e) {
    const p = e.p1.clone();
    if (e.center) p.y += e.center[1];
    const jackpot = e.jackpot;
    const glass = e.mat === 'glass';
    this.world.shatter(e);
    if (glass) this.audio.shatter();
    else this.audio.impact('wood', 1, 0.3);
    this.fx.spark(p, glass ? '#e8fbff' : '#ffe9c4', 22, 5, 0.35, 0.7);
    if (e.loot) {
      this.fountain(p, e.loot);
      this.announce('Crate smashed! Loot everywhere', 'nice');
    }
    if (jackpot) {
      this.announce(this.shot && this.shot.t > 2.5 ? 'Unexpected Jackpot!' : 'Jackpot!', 'big');
      this.audio.jackpot();
      this.fx.confetti(p, 50);
      this.noteRarity(4, 'the Jackpot Jar');
      if (this.settings.slowmo && this.shot && !this.shot.slowUsed) { this.shot.slowUsed = true; this.slowUntil = this.clock + 1.3; }
    }
  }

  onWorldEvent(name, d) {
    switch (name) {
      case 'spring':
        this.audio.spring();
        this.fx.ring(_v.copy(d.p).setY(d.p.y + 0.15), '#ff9dc4', 1.2, 0.35);
        break;
      case 'button':
        this.audio.buttonPress();
        this.fx.ring(d.p, '#ffffff', 1.5, 0.4);
        break;
      case 'portal':
        this.audio.portal();
        this.fx.spark(d.from, '#57e3ff', 16, 4);
        this.fx.spark(d.to, '#ff7de9', 16, 4);
        if (d.other.kind === 'ball') this.announce('Whoosh! Through the portal', 'small');
        break;
      case 'snap':
        this.audio.impact('wood', 0.9, 0.2);
        this.announce('Snap! Down it comes', 'small');
        break;
      case 'machine':
        this.audio.buttonPress();
        break;
      case 'trap':
        this.audio.boom();
        this.announce('The boulder trap is sprung!', 'small');
        break;
      case 'pod':
        this.audio.chestOpen('royal');
        this.announce('Prize pod open!', 'small');
        break;
      default:
    }
  }

  // --- rewards ------------------------------------------------------------

  lootFor(tier) {
    const coins = (n) => Array.from({ length: n }, (_, i) => (i % 5 === 4 ? 'silver' : 'gold'));
    if (tier === 'royal') return [...coins(14), 'ruby', 'sapphire'];
    if (tier === 'jackpot') return [...coins(22), 'emerald', 'amethyst', 'topaz', 'star'];
    return coins(10);
  }

  openChest(e, how) {
    const c = e.chest;
    if (c.opened) return;
    c.opened = true;
    c.loot = this.lootFor(c.tier);
    c.glow.intensity = 3;
    this.audio.chestOpen(c.tier);
    this.fx.burst(e.p1, ['#ffd24a', '#fff3b0'], 30, 6);
    const p = this.match?.active;
    if (p) p.stats.chests++;
    if (this.shot) this.shot.chests++;
    const surprise = how !== 'ball' || (this.shot && this.shot.t > 3);
    if (c.secret) { this.announce('You Found a Secret!', 'big'); if (p) p.stats.secrets++; }
    else if (c.tier === 'jackpot') this.announce(surprise ? 'Unexpected Jackpot!' : 'Jackpot Chest!', 'big');
    else if (c.tier === 'royal') this.announce('Royal Chest!', 'big');
    else this.announce(surprise ? 'Surprise! Treasure Chest' : 'Treasure Chest!', 'nice');
    this.noteRarity(c.tier === 'wood' ? 3 : 4, c.tier === 'wood' ? 'a Treasure Chest' : c.tier === 'royal' ? 'the Royal Chest' : 'the Jackpot Chest');
    if (c.tier !== 'wood') this.fx.confetti(e.p1, 40);
  }

  openMystery(e) {
    if (e.mystery.opened) return;
    e.mystery.opened = true;
    const p = e.p1.clone();
    e.keepMesh = true;
    this.world.remove(e);
    this.fx.vanish(e.mesh, 0.3);
    this.fx.burst(p, ['#ffd84a', '#ff9a2e', '#ffffff'], 28, 6);
    this.audio.pop();
    this.mysteryReward(p);
  }

  fountain(p, types) {
    for (const type of types) {
      const e = this.world.treasure(type, [p.x, Math.max(0.4, p.y) + 0.2, p.z], { loose: true, rx: Math.random() * 3 });
      e.body.setLinvel({ x: (Math.random() - 0.5) * 4, y: 5 + Math.random() * 3, z: (Math.random() - 0.5) * 4 }, true);
      e.body.setAngvel({ x: (Math.random() - 0.5) * 16, y: 0, z: (Math.random() - 0.5) * 16 }, true);
    }
  }

  mysteryReward(p) {
    const m = this.match;
    const sandbox = !m || m.mode === 'sandbox';
    const r = Math.random();
    if (!sandbox && r < 0.36) return this.giveBall(p);
    if (!sandbox && r < 0.5 && m.grantShot()) {
      this.announce('Mystery Box: Bonus Turn!', 'big');
      this.ui.floatAt(p, '+1 TURN', 'rare', this.stage);
      return undefined;
    }
    if (r < 0.75) {
      this.announce('Mystery Box: Coin Burst!', 'nice');
      return this.fountain(p, Array(8).fill('gold'));
    }
    if (r < 0.9) {
      this.announce('Mystery Box: Gems!', 'nice');
      return this.fountain(p, ['ruby', 'emerald', 'sapphire']);
    }
    this.announce('Mystery Box: Stars!', 'nice');
    return this.fountain(p, ['star', 'star']);
  }

  giveBall(p) {
    const m = this.match;
    const type = SPECIALS[Math.floor(Math.random() * SPECIALS.length)];
    m.grantBall(type);
    this.announce(`New ball: ${BALLS[type].name}!`, 'nice');
    this.ui.floatAt(p, `${BALLS[type].name} ball`, 'rare', this.stage);
    this.ui.tray(m, this.ballType, type);
  }

  noteRarity(rank, name) {
    const p = this.match?.active;
    if (!p) return;
    if (this.shot) this.shot.bestRarity = Math.max(this.shot.bestRarity, rank);
    if (rank > p.stats.rarestRank) {
      p.stats.rarestRank = rank;
      p.stats.rarest = name;
    }
  }

  collect(e) {
    if (!e.alive) return;
    const m = this.match;
    const t = e.t;
    const shot = this.shot;
    const pos = e.mesh.position.clone();
    this.world.detach(e);
    if (!m) { this.fx.vanish(e.mesh); return; }
    const value = t.value * (shot?.mult ?? 1);
    const idx = m.current;
    m.award(value);
    const st = m.active.stats;
    st.treasures++;
    this.noteRarity(t.rarity, `${/^[aeiou]/i.test(t.name) ? 'an' : 'a'} ${t.name}`);
    if (shot) { shot.points += value; shot.items++; }
    const delay = Math.min(0.5, (shot?.items ?? 0) * 0.015);
    this.fx.collect(e.mesh, () => this.ui.cardNDC(idx), () => this.ui.bump(idx), delay);
    this.fx.spark(pos, e.color, t.rarity >= 1 ? 12 : 5, 3.5, 0.35);
    this.ui.floatAt(pos, `+${value}`, RARITY[t.rarity], this.stage);
    const at = Math.max(this.clock, this.lastCollectSound + 0.06);
    this.lastCollectSound = at;
    this.sounds.push({ at, fn: () => this.audio.collect(t.rarity) });

    if (t.secret) {
      st.secrets++;
      this.announce('You Found a Secret!', 'big');
      this.fx.confetti(pos, 30);
    } else if (t.type === 'diamond') {
      this.announce('A Diamond! Incredible!', 'big');
      this.fx.confetti(pos, 40);
    } else if (t.type === 'star') this.announce('Shining Star!', 'nice');
    else if (t.type === 'goldbrick') this.announce('Golden Brick!', 'nice');
    if (shot?.lucky && !shot.events.has('lucky')) {
      shot.events.add('lucky');
      st.luckyBounces++;
      this.announce('Lucky Bounce!', 'nice');
    }
    if (t.type === 'capsule') {
      this.audio.pop();
      const r = Math.random();
      if (m.mode !== 'sandbox' && r < 0.6) this.giveBall(pos);
      else if (m.mode !== 'sandbox' && r < 0.78 && m.grantShot()) {
        this.announce('Capsule: Bonus Turn!', 'big');
        this.ui.floatAt(pos, '+1 TURN', 'rare', this.stage);
      } else this.fountain(pos, ['gold', 'gold', 'gold', 'ruby']);
    }
  }

  fellOff(e) {
    const m = this.match;
    const w = this.world;
    const edge = _v.copy(e.p1).setY(0);
    if (edge.length() > TABLE_RADIUS) edge.setLength(TABLE_RADIUS);
    edge.y = 0.4;
    switch (e.kind) {
      case 'treasure':
        if (!e.rest && !e.loose) w.remove(e);
        else {
          e.mesh.position.copy(edge);
          this.collect(e);
        }
        break;
      case 'block':
        w.remove(e);
        if (m && e.type === 'dynamic') {
          m.award(BRICK_POINTS);
          m.active.stats.blocksOff++;
          if (this.shot) {
            this.shot.blocksOff++;
            this.shot.points += BRICK_POINTS;
            this.shot.brickPts += BRICK_POINTS;
            this.shot.brickPos = edge.clone();
          }
        }
        break;
      case 'chest':
        if (!e.chest.opened && m) {
          // An unopened chest that goes overboard still pays out, in one lump.
          const worth = this.lootFor(e.chest.tier).reduce((s, t) => s + ({ silver: 5, gold: 10, star: 50 }[t] ?? 25), 0) * (this.shot?.mult ?? 1);
          m.award(worth);
          if (this.shot) this.shot.points += worth;
          m.active.stats.chests++;
          this.ui.floatAt(edge, `Chest overboard! +${worth}`, 'epic', this.stage);
          this.announce('Chest Overboard!', 'big');
          this.audio.chestOpen(e.chest.tier);
          this.noteRarity(3, 'a Treasure Chest');
          this.ui.bump(m.current);
        }
        w.remove(e);
        break;
      case 'mystery':
        e.p1.copy(edge);
        this.openMystery(e);
        break;
      default:
        w.remove(e);
    }
  }

  announce(text, tone = 'small') {
    this.ui.banner(text, tone);
    this.audio.announce(tone);
  }

  // --- turn flow ----------------------------------------------------------

  remainingTreasure() {
    let n = 0;
    for (const e of this.world.entities) {
      if (e.kind === 'treasure' || e.kind === 'mystery' || (e.kind === 'chest' && !e.chest.opened)) n++;
    }
    return n;
  }

  resolveShot() {
    const shot = this.shot, m = this.match, w = this.world;
    // Anything still loose is banked now so nothing carries over by accident.
    for (const e of [...w.dynamic]) {
      if (e.alive && e.kind === 'treasure' && e.loose) this.collect(e);
    }
    for (const b of shot.balls) {
      if (!b.alive) continue;
      b.keepMesh = true;
      w.remove(b);
      this.fx.vanish(b.mesh, 0.35);
      this.fx.impact(b.p1, 0.3, '#ffffff');
    }
    this.audio.roll(0);
    this.rig.setAction(null);
    if (shot.brickPts && shot.brickPos) this.ui.floatAt(shot.brickPos, `+${shot.brickPts} bricks`, 'common', this.stage);

    const me = m.active, pal = m.other;
    const st = me.stats;
    st.bestShot = Math.max(st.bestShot, shot.points);
    st.longestChain = Math.max(st.longestChain, shot.chain);
    st.biggestCollapse = Math.max(st.biggestCollapse, shot.blocksOff);

    // Who loosened what: remembered so a later collapse can thank them.
    const setup = shot.setup >= 4 && shot.points >= 50;
    for (const e of w.dynamic) {
      if (e.alive && e.moved && e.kind === 'block') e.weakBy = shot.player;
    }
    const coop = m.mode === 'coop';
    if (setup) {
      pal.stats.assists++;
      this.announce(coop ? 'Perfect Teamwork!' : 'Thanks for the Setup!', 'big');
      me.stats.moments.push(`cashed in on ${pal.name}'s setup for ${shot.points}`);
    } else if (shot.cmd.power < 0.36 && (shot.chain >= 10 || shot.points >= 60)) {
      this.announce('One Tiny Push!', 'big');
    } else if (shot.chain >= 22) {
      this.announce('What a Chain Reaction!', 'big');
    } else if (shot.points >= 180) {
      this.announce('Treasure Avalanche!', 'big');
    } else if (shot.blocksOff >= 8) {
      this.announce('Timber!', 'nice');
    }
    if (shot.points >= 120) me.stats.moments.push(`a ${shot.points}-point shot`);
    if (shot.chain >= 22) me.stats.moments.push(`a ${shot.chain}-piece chain reaction`);

    // A shot that found nothing still leaves a present behind for later.
    if (shot.points === 0 && m.mode !== 'sandbox' && this.remainingTreasure() > 0) {
      const a = Math.random() * Math.PI * 2, r = 1.5 + Math.random() * 3.5;
      w.treasure('capsule', [Math.cos(a) * r, 9, Math.sin(a) * r]);
      this.ui.banner('So close! A prize capsule drops in…', 'small');
      this.audio.whoosh(false);
    }
    this.ui.shotResult(shot.points, shot.mult);
    this.phase = 'resolve';
    this.resolveT = shot.points > 0 ? 1.5 : 1.9;
  }

  nextTurn() {
    const m = this.match;
    const cleared = m.mode !== 'sandbox' && this.remainingTreasure() === 0;
    const over = m.endShot() || cleared;
    this.shot = null;
    if (over) {
      m.finish();
      this.endMatch(cleared);
      return;
    }
    if (m.ballCount(this.ballType) <= 0) this.ballType = 'classic';
    this.aim.yaw = 0;
    this.phase = 'aim';
    this.guide.setVisible(true);
    this.ui.turn(m);
    this.audio.turn();
  }

  endMatch(cleared) {
    this.phase = 'over';
    this.guide.setVisible(false);
    this.audio.fanfare(true);
    this.fx.confetti(new THREE.Vector3(0, 4, 0), 120);
    this.ui.summary(this.match, awardTitles(this.match), this.arena, cleared);
  }
}

export { MODES, ARENAS };
