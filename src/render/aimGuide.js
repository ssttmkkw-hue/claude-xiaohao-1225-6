// The launcher on the table rim, the ball waiting on it, and the dotted
// trajectory preview shown while aiming.
import * as THREE from 'three';
import { GRAVITY } from '../core/physics.js';
import { BALLS, ballMesh } from '../game/balls.js';

const DOTS = 34;
const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _s = new THREE.Vector3();
const _q = new THREE.Quaternion();

export class AimGuide {
  constructor(scene) {
    this.group = new THREE.Group();
    scene.add(this.group);

    // Launch tee: a brass cup on a little turned base.
    const brass = new THREE.MeshStandardMaterial({ color: '#e0b04a', roughness: 0.25, metalness: 1 });
    const dark = new THREE.MeshStandardMaterial({ color: '#3b3f4a', roughness: 0.5, metalness: 0.6 });
    this.tee = new THREE.Group();
    const V = (x, y) => new THREE.Vector2(x, y);
    const base = new THREE.Mesh(new THREE.LatheGeometry([V(0, 0), V(0.62, 0), V(0.62, 0.05), V(0.5, 0.1), V(0.3, 0.14), V(0.26, 0.2), V(0, 0.2)], 32), dark);
    const cup = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.05, 10, 28), brass);
    cup.rotation.x = Math.PI / 2;
    cup.position.y = 0.22;
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.42, 3), brass);
    this.arrow.rotation.x = Math.PI / 2;
    this.arrow.position.set(0, 0.08, -0.95);
    this.arrow.scale.set(1, 1, 0.35);
    for (const m of [base, cup, this.arrow]) { m.castShadow = true; m.receiveShadow = true; }
    this.tee.add(base, cup, this.arrow);
    this.group.add(this.tee);

    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 0.86, 48, 1, 0, Math.PI * 2),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.03;
    this.group.add(this.ring);

    this.dotMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, depthWrite: false });
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 10, 8), this.dotMat, DOTS);
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 4;
    this.group.add(this.dots);

    this.hit = new THREE.Mesh(
      new THREE.RingGeometry(0.2, 0.3, 28),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, depthTest: false }));
    this.hit.renderOrder = 7;
    this.group.add(this.hit);

    this.ball = null;
    this.ballType = null;
    this.time = 0;
  }

  setBall(type) {
    if (this.ballType === type) return;
    if (this.ball) this.group.remove(this.ball);
    this.ballType = type;
    this.ball = ballMesh(type);
    this.group.add(this.ball);
  }

  // origin: launcher position; dir: unit launch direction; speed: m/s.
  update(dt, { origin, dir, speed, type, color, active, physics, camera, power }) {
    this.time += dt;
    this.setBall(type);
    const r = BALLS[type].r;
    this.tee.position.copy(origin);
    this.tee.rotation.y = Math.atan2(-dir.x, -dir.z);
    this.ball.position.set(origin.x, origin.y + 0.24 + r, origin.z);
    this.ball.rotation.y += dt * 0.8;
    this.ring.position.set(origin.x, 0.03, origin.z);
    this.ring.material.color.set(color);
    const pulse = 1 + Math.sin(this.time * 4) * 0.04;
    this.ring.scale.setScalar(pulse * (active ? 1 + power * 0.5 : 1));
    this.ring.material.opacity = active ? 0.95 : 0.5;
    this.arrow.position.z = -0.95 - (active ? power * 0.5 : 0);

    // Ballistic preview, stopped at the first thing in the way.
    const start = _p.set(origin.x, origin.y + 0.24 + r, origin.z).addScaledVector(dir, 0.3);
    const vx = dir.x * speed, vy = dir.y * speed, vz = dir.z * speed;
    let px = start.x, py = start.y, pz = start.z;
    let shown = 0, hitPoint = null;
    const step = 0.05;
    this.dotMat.opacity = active ? 0.85 : 0.4;
    this.dotMat.color.set(active ? '#ffffff' : color);
    for (let i = 1; i <= DOTS * 2 && shown < DOTS; i++) {
      const t = i * step;
      const nx = start.x + vx * t, ny = start.y + vy * t - 0.5 * GRAVITY * t * t, nz = start.z + vz * t;
      _n.set(nx - px, ny - py, nz - pz);
      const len = _n.length();
      _n.multiplyScalar(1 / len);
      const hit = physics?.castRay({ x: px, y: py, z: pz }, { x: _n.x, y: _n.y, z: _n.z }, len + r * 0.5);
      if (hit && hit.entity) {
        hitPoint = new THREE.Vector3(px + _n.x * hit.toi, py + _n.y * hit.toi, pz + _n.z * hit.toi);
        break;
      }
      if (ny < -1) break;
      px = nx; py = ny; pz = nz;
      if (i % 2 === 0) {
        const k = 1 - shown / DOTS;
        _s.setScalar((0.5 + 0.6 * k) * (1 + 0.25 * Math.sin(this.time * 7 - shown * 0.6)));
        _m.compose(_n.set(nx, ny, nz), _q, _s);
        this.dots.setMatrixAt(shown++, _m);
      }
    }
    this.dots.count = shown;
    this.dots.instanceMatrix.needsUpdate = true;
    if (hitPoint && active) {
      this.hit.visible = true;
      this.hit.position.copy(hitPoint);
      this.hit.quaternion.copy(camera.quaternion);
      this.hit.scale.setScalar(1 + Math.sin(this.time * 8) * 0.12);
    } else this.hit.visible = false;
  }

  setVisible(v) {
    this.group.visible = v;
  }
}
