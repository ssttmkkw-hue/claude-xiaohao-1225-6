// Pointer, touch and keyboard input.
//   Drag from the ball: pull back for power, sideways to aim, release to launch.
//   Drag anywhere else: orbit the table (the launcher follows the camera).
//   Wheel or pinch: zoom.
import * as THREE from 'three';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MAX_YAW = 0.62;
const _p = new THREE.Vector3();

export class Controls {
  constructor(canvas, game) {
    this.canvas = canvas;
    this.game = game;
    this.pointers = new Map();
    this.mode = null; // 'aim' | 'orbit' | 'pinch'
    this.start = null;
    this.keys = new Set();
    this.charging = false;

    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, (e) => this.up(e, n === 'pointercancel'));
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      game.rig.zoom(Math.exp(e.deltaY * 0.0012));
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => this.key(e, true));
    addEventListener('keyup', (e) => this.key(e, false));
  }

  // Screen position of the ball on the launcher.
  ballScreen() {
    const g = this.game;
    g.rig.launcher(_p);
    _p.y = 0.5;
    _p.project(g.stage.camera);
    const r = this.canvas.getBoundingClientRect();
    return { x: (_p.x * 0.5 + 0.5) * r.width, y: (-_p.y * 0.5 + 0.5) * r.height };
  }

  down(e) {
    const g = this.game;
    g.audio.unlock();
    this.canvas.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) {
      if (this.mode === 'aim') this.cancelAim();
      this.mode = 'pinch';
      const [a, b] = [...this.pointers.values()];
      this.pinch = Math.hypot(a.x - b.x, a.y - b.y);
      return;
    }
    if (g.phase === 'flight') g.action();
    const r = this.canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    let aim = false;
    if (g.phase === 'aim' && e.button === 0) {
      const b = this.ballScreen();
      const reach = Math.max(95, Math.min(r.width, r.height) * 0.17);
      aim = Math.hypot(x - b.x, y - b.y) < reach || y > r.height * 0.8;
    }
    this.mode = aim ? 'aim' : 'orbit';
    this.start = { x, y, yaw: g.aim.yaw, moved: 0 };
    if (aim) {
      g.aim.dragging = true;
      g.aim.power = 0;
      g.ui.hintDone('aim');
    }
  }

  move(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const g = this.game;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (this.mode === 'pinch' && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinch > 0) g.rig.zoom(this.pinch / d);
      this.pinch = d;
      g.rig.orbit(-dx * 0.003, 0);
      return;
    }
    const r = this.canvas.getBoundingClientRect();
    if (this.mode === 'aim') {
      const x = e.clientX - r.left, y = e.clientY - r.top;
      // Slingshot: pull back for power, sideways to steer the opposite way.
      const pull = Math.min(r.height * 0.34, 300);
      g.aim.power = clamp((y - this.start.y) / pull, 0, 1);
      g.aim.yaw = clamp(this.start.yaw + (x - this.start.x) * 0.0042, -MAX_YAW, MAX_YAW);
    } else if (this.mode === 'orbit') {
      this.start.moved += Math.abs(dx) + Math.abs(dy);
      g.rig.orbit(-dx * 0.0055, dy * 0.004);
      if (this.start.moved > 40) g.ui.hintDone('orbit');
    }
  }

  cancelAim() {
    const g = this.game;
    g.aim.dragging = false;
    g.aim.power = 0.55;
  }

  up(e, cancelled) {
    const g = this.game;
    this.pointers.delete(e.pointerId);
    if (this.mode === 'aim' && this.pointers.size === 0) {
      g.aim.dragging = false;
      if (!cancelled && g.aim.power > 0.07) g.launch();
      else g.aim.power = 0.55;
    }
    if (this.pointers.size === 0) this.mode = null;
    else if (this.mode === 'pinch') this.mode = 'orbit';
  }

  key(e, down) {
    const g = this.game;
    if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
    const k = e.key.toLowerCase();
    if (down) this.keys.add(k);
    else this.keys.delete(k);
    if (g.phase === 'flight' && down && k === ' ') { g.action(); e.preventDefault(); return; }
    if (g.phase !== 'aim') return;
    if (k === ' ') {
      e.preventDefault();
      if (down && !this.charging && !e.repeat) {
        this.charging = true;
        this.chargeT = 0;
        g.audio.unlock();
        g.aim.dragging = true;
        g.aim.power = 0;
      } else if (!down && this.charging) {
        this.charging = false;
        g.aim.dragging = false;
        g.launch();
      }
    } else if (down && k >= '1' && k <= '9') {
      g.ui.selectIndex(Number(k) - 1);
    } else if (down && k === '0') g.ui.selectIndex(9);
    else if (down && k === 'c') g.rig.recentre();
  }

  // Held keys, called every frame.
  update(dt) {
    const g = this.game;
    if (g.phase !== 'aim') { this.charging = false; return; }
    const K = this.keys;
    if (K.has('arrowleft')) g.aim.yaw = clamp(g.aim.yaw + dt * 0.7, -MAX_YAW, MAX_YAW);
    if (K.has('arrowright')) g.aim.yaw = clamp(g.aim.yaw - dt * 0.7, -MAX_YAW, MAX_YAW);
    if (K.has('a')) g.rig.orbit(-dt * 1.2, 0);
    if (K.has('d')) g.rig.orbit(dt * 1.2, 0);
    if (K.has('w') || K.has('arrowup')) g.setLoft(g.aim.loft + dt * 0.5);
    if (K.has('s') || K.has('arrowdown')) g.setLoft(g.aim.loft - dt * 0.5);
    if (this.charging) {
      // Power sweeps up and back down while the key is held.
      this.chargeT += dt;
      const t = (this.chargeT * 0.75) % 2;
      g.aim.power = t < 1 ? t : 2 - t;
    }
  }
}
