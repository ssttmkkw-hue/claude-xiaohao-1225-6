// Three-quarter orbit camera. In aim mode the player orbits the table and the
// launcher follows; during a shot the rig leans gently towards the action and
// then glides back.
import * as THREE from 'three';

export const LAUNCH_RADIUS = 9.7;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.az = 0;
    this.el = 0.5;
    this.dist = 24;
    this.user = { az: 0, el: 0.5, dist: 24 };
    this.focus = new THREE.Vector3(0, 2, 0);
    this.target = new THREE.Vector3(0, 2, 0);
    this.action = null; // point of interest during a shot
    this.actionWeight = 0;
    this.pull = 0; // extra distance for big collapses
    this.trauma = 0;
    this.shakeEnabled = true;
    this.time = 0;
    this._t = new THREE.Vector3();
  }

  reset(focusY = 2, az = 0) {
    this.focus.set(0, focusY, 0);
    this.user = { az, el: 0.5, dist: this.baseDist() };
    this.az = az - 0.5;
    this.el = 0.7;
    this.dist = this.user.dist + 10;
    this.target.copy(this.focus);
    this.action = null;
    this.pull = 0;
  }

  baseDist() {
    return this.camera.aspect < 1 ? 26.5 : 24;
  }

  orbit(dAz, dEl) {
    this.user.az += dAz;
    this.user.el = clamp(this.user.el + dEl, 0.16, 1.25);
  }

  zoom(f) {
    this.user.dist = clamp(this.user.dist * f, 13, 46);
  }

  recentre() {
    this.user.el = 0.5;
    this.user.dist = this.baseDist();
  }

  shake(amount) {
    if (this.shakeEnabled) this.trauma = Math.min(0.9, this.trauma + amount);
  }

  // World position of the launcher for the current orbit angle.
  launcher(out = new THREE.Vector3()) {
    return out.set(Math.sin(this.user.az) * LAUNCH_RADIUS, 0, Math.cos(this.user.az) * LAUNCH_RADIUS);
  }

  setAction(point, weight = 0.35, pull = 0) {
    if (point) {
      this.action ??= new THREE.Vector3();
      this.action.copy(point);
    } else this.action = null;
    this.actionWeight = weight;
    this.pull = pull;
  }

  update(dt) {
    this.time += dt;
    const k = 1 - Math.exp(-dt * 5);
    // Shortest way round for the azimuth.
    let d = this.user.az - this.az;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    this.az += d * k;
    if (Math.abs(d) < 1e-4) this.user.az = this.az;
    this.el += (this.user.el - this.el) * k;
    this.dist += (this.user.dist + this.pull - this.dist) * (1 - Math.exp(-dt * 3));

    // Look a little towards the launcher so it stays in frame, and towards
    // the action while things are moving.
    const t = this._t.copy(this.focus);
    t.x += Math.sin(this.az) * 3.2;
    t.z += Math.cos(this.az) * 3.2;
    if (this.action) {
      t.lerp(this.action, this.actionWeight);
      t.y = Math.max(0.8, Math.min(t.y, 6));
    }
    this.target.lerp(t, 1 - Math.exp(-dt * 3.2));

    const ce = Math.cos(this.el);
    const cam = this.camera;
    cam.position.set(
      this.target.x + Math.sin(this.az) * ce * this.dist,
      this.target.y + Math.sin(this.el) * this.dist,
      this.target.z + Math.cos(this.az) * ce * this.dist,
    );
    cam.lookAt(this.target);
    if (this.trauma > 0.001) {
      const s = this.trauma * this.trauma;
      const n = (f, o) => Math.sin(this.time * f + o) * Math.sin(this.time * f * 1.7 + o * 2.3);
      cam.position.x += n(47, 1) * s * 0.45;
      cam.position.y += n(53, 2) * s * 0.45;
      cam.rotation.z += n(41, 3) * s * 0.02;
      this.trauma = Math.max(0, this.trauma - dt * 1.6);
    }
  }
}
