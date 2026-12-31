// Particles, shock rings and the "treasure flies to your score" animation.
import * as THREE from 'three';

const VERT = `
attribute float size; attribute float alpha; attribute vec3 tint;
varying float vAlpha; varying vec3 vTint; uniform float scale;
void main(){ vAlpha = alpha; vTint = tint; vec4 mv = modelViewMatrix * vec4(position,1.0);
  gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`;
const FRAG = (shape) => `
varying float vAlpha; varying vec3 vTint;
void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c);
  ${shape}
  if (a < 0.01) discard; gl_FragColor = vec4(vTint, a * vAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const SOFT = 'float a = smoothstep(0.5, 0.12, d);';
const SPARK = 'float a = smoothstep(0.5, 0.0, d); a = a*a + 0.55 * max(0.0, 1.0 - abs(c.x) * abs(c.y) * 90.0) * smoothstep(0.5, 0.15, d);';

class Particles {
  constructor(scene, max, additive) {
    this.max = max;
    this.n = 0;
    this.pos = new Float32Array(max * 3);
    this.tint = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.size0 = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('tint', new THREE.BufferAttribute(this.tint, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG(additive ? SPARK : SOFT), transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { scale: { value: 600 } },
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
    this.c = new THREE.Color();
  }

  emit(p, v, life, size, color, grav = 0, drag = 1) {
    let i = this.n;
    if (i >= this.max) i = Math.floor(Math.random() * this.max);
    else this.n++;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set([v.x, v.y, v.z], i * 3);
    this.c.set(color);
    this.tint.set([this.c.r, this.c.g, this.c.b], i * 3);
    this.life[i] = this.maxLife[i] = life;
    this.size[i] = this.size0[i] = size;
    this.grav[i] = grav;
    this.drag[i] = drag;
    this.alpha[i] = 1;
  }

  update(dt) {
    let n = this.n;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        // Swap the last live particle into this slot.
        n--;
        if (i !== n) {
          for (const a of [this.pos, this.vel, this.tint]) a.copyWithin(i * 3, n * 3, n * 3 + 3);
          for (const a of [this.life, this.maxLife, this.size, this.size0, this.grav, this.drag, this.alpha]) a[i] = a[n];
        }
        i--;
        continue;
      }
      const k = this.life[i] / this.maxLife[i];
      const d = Math.pow(this.drag[i], dt * 60);
      this.vel[i * 3] *= d;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt;
      this.vel[i * 3 + 2] *= d;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.alpha[i] = Math.min(1, k * 2.2);
      this.size[i] = this.size0[i] * (0.5 + 0.5 * k);
    }
    this.n = n;
    this.geo.setDrawRange(0, n);
    for (const a of ['position', 'tint', 'size', 'alpha']) this.geo.attributes[a].needsUpdate = true;
  }
}

const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;
const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

export class Effects {
  constructor(stage) {
    this.stage = stage;
    this.scene = stage.scene;
    this.dust = new Particles(this.scene, 900, false);
    this.sparks = new Particles(this.scene, 1400, true);
    this.flying = [];
    this.rings = [];
    this.ringGeo = new THREE.RingGeometry(0.82, 1, 48);
    this.ringGeo.rotateX(-Math.PI / 2);
  }

  // Puff of dust where two things collide.
  impact(p, strength, color = '#e9dcc6') {
    const n = Math.min(10, Math.round(2 + strength * 9));
    for (let i = 0; i < n; i++) {
      _v.set(rnd(1.4), Math.random() * 1.2, rnd(1.4)).multiplyScalar(0.6 + strength * 1.6);
      this.dust.emit(p, _v, 0.45 + Math.random() * 0.5, 0.35 + strength * 0.5, color, -0.4, 0.92);
    }
  }

  spark(p, color, n = 8, speed = 3, size = 0.35, life = 0.6) {
    for (let i = 0; i < n; i++) {
      _v.set(rnd(), rnd(), rnd()).normalize().multiplyScalar(speed * (0.4 + Math.random() * 0.8));
      this.sparks.emit(p, _v, life * (0.5 + Math.random()), size * (0.6 + Math.random() * 0.8), color, 3, 0.94);
    }
  }

  // One soft glint, for treasure waiting to be found.
  twinkle(p, color) {
    _v.set(0, 0.25, 0);
    _a.set(p.x + rnd(0.15), p.y + 0.1 + Math.random() * 0.15, p.z + rnd(0.15));
    this.sparks.emit(_a, _v, 0.7, 0.5, color, 0, 1);
  }

  trail(p, color, size = 0.4) {
    _v.set(rnd(0.15), rnd(0.15), rnd(0.15));
    this.sparks.emit(p, _v, 0.32, size, color, 0, 0.9);
  }

  burst(p, colors, n = 30, speed = 6) {
    for (let i = 0; i < n; i++) {
      _v.set(rnd(), Math.random() * 1.4, rnd()).normalize().multiplyScalar(speed * (0.3 + Math.random() * 0.9));
      this.sparks.emit(p, _v, 0.7 + Math.random() * 0.8, 0.45 + Math.random() * 0.5, colors[i % colors.length], 9, 0.96);
    }
  }

  confetti(p, n = 60) {
    const colors = ['#ff5d73', '#ffe14d', '#7bd65a', '#46b7ff', '#b57bff', '#ff9d3c', '#ffffff'];
    for (let i = 0; i < n; i++) {
      _v.set(rnd(4), 4 + Math.random() * 7, rnd(4));
      this.dust.emit(p, _v, 1.6 + Math.random() * 1.2, 0.3 + Math.random() * 0.25, colors[i % colors.length], 9, 0.965);
    }
  }

  splash(p) {
    for (let i = 0; i < 14; i++) {
      _v.set(rnd(2.2), 2.5 + Math.random() * 4, rnd(2.2));
      this.dust.emit(p, _v, 0.7 + Math.random() * 0.4, 0.4, '#e8fbff', 14, 0.98);
    }
    this.ring(p, '#e8fbff', 1.6, 0.6);
  }

  ring(p, color, radius = 3, life = 0.6) {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));
    m.position.copy(p);
    m.renderOrder = 6;
    this.scene.add(m);
    this.rings.push({ m, t: 0, life, radius });
  }

  // Lift a collected object off the table and fly it to a point on screen.
  // target: () => {x, y} in normalised device coordinates.
  collect(mesh, target, onArrive, delay = 0) {
    this.scene.attach(mesh);
    mesh.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    this.flying.push({
      mesh, target, onArrive, t: -delay, dur: 0.75 + Math.random() * 0.2, from: mesh.position.clone(),
      scale: mesh.scale.x, spin: 8 + Math.random() * 8, lift: 1.2 + Math.random() * 1.2,
    });
  }

  // Fade and shrink a mesh, then drop it from the scene.
  vanish(mesh, dur = 0.35) {
    this.scene.attach(mesh);
    this.flying.push({ mesh, t: 0, dur, vanish: true, scale: mesh.scale.x });
  }

  update(dt, camera) {
    this.dust.mat.uniforms.scale.value = this.sparks.mat.uniforms.scale.value =
      this.stage.renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    this.dust.update(dt);
    this.sparks.update(dt);

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt / r.life;
      const s = r.radius * (1 - Math.pow(1 - Math.min(1, r.t), 3));
      r.m.scale.set(s, 1, s);
      r.m.material.opacity = 0.9 * (1 - r.t);
      if (r.t >= 1) {
        this.scene.remove(r.m);
        r.m.material.dispose();
        this.rings.splice(i, 1);
      }
    }

    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i];
      f.t += dt / f.dur;
      if (f.t < 0) continue;
      const t = Math.min(1, f.t);
      if (f.vanish) {
        f.mesh.scale.setScalar(f.scale * (1 + t * 0.4) * (1 - t * t));
      } else {
        const ndc = f.target();
        _a.set(ndc.x, ndc.y, 0.5).unproject(camera).sub(camera.position).normalize().multiplyScalar(7).add(camera.position);
        _b.copy(f.from);
        _b.y += f.lift + 1.5;
        const e = t * t * (3 - 2 * t);
        // Quadratic curve: up off the table, then in towards the score card.
        f.mesh.position.set(
          (1 - e) * (1 - e) * f.from.x + 2 * (1 - e) * e * _b.x + e * e * _a.x,
          (1 - e) * (1 - e) * f.from.y + 2 * (1 - e) * e * _b.y + e * e * _a.y,
          (1 - e) * (1 - e) * f.from.z + 2 * (1 - e) * e * _b.z + e * e * _a.z,
        );
        const pop = t < 0.2 ? 1 + t * 3 : 1.6 - (t - 0.2) * 1.6;
        f.mesh.scale.setScalar(f.scale * Math.max(0.12, pop));
        f.mesh.rotation.y += f.spin * dt;
        f.mesh.rotation.x += f.spin * 0.4 * dt;
      }
      if (f.t >= 1) {
        this.scene.remove(f.mesh);
        f.onArrive?.();
        this.flying.splice(i, 1);
      }
    }
  }

  get busy() {
    return this.flying.some((f) => !f.vanish);
  }

  clear() {
    for (const f of this.flying) this.scene.remove(f.mesh);
    this.flying = [];
    for (const r of this.rings) { this.scene.remove(r.m); r.m.material.dispose(); }
    this.rings = [];
    this.dust.n = 0;
    this.sparks.n = 0;
  }
}
