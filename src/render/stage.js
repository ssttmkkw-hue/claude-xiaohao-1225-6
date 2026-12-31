// Renderer, lights, sky, the tabletop and post-processing. One Stage lives for
// the whole session; arenas restyle it through applyTheme().
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { TABLE_RADIUS } from '../game/arenaWorld.js';

const SKY_VERT = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const SKY_FRAG = `varying vec3 vDir; uniform vec3 top; uniform vec3 mid; uniform vec3 bottom;
void main(){ float h = vDir.y; vec3 c = h > 0.0 ? mix(mid, top, pow(h, 0.6)) : mix(mid, bottom, pow(-h, 0.5)); gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.3, 400);

    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.environment = this.envTexture;

    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(180, 32, 16),
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, bottom: { value: new THREE.Color() } },
      }));
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);

    this.hemi = new THREE.HemisphereLight('#ffffff', '#806040', 0.6);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#ffffff', 2.6);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -15; sc.right = 15; sc.top = 15; sc.bottom = -15; sc.near = 2; sc.far = 70;
    sc.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);
    this.fill = new THREE.DirectionalLight('#bcd7ff', 0.5);
    this.fill.position.set(-12, 9, -10);
    this.scene.add(this.fill);

    this.themeGroup = new THREE.Group();
    this.scene.add(this.themeGroup);
    this.themeDisposables = [];
    this.animated = [];

    this.quality = 'high';
    this.composer = null;
    this.frameTimes = [];
    this.autoDowngrade = true;
    this.onQualityChange = null;
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  static defaultQuality() {
    const touch = matchMedia('(pointer: coarse)').matches;
    return touch ? 'medium' : 'high';
  }

  setQuality(q) {
    this.quality = q;
    const r = this.renderer;
    this.sun.shadow.mapSize.setScalar(q === 'low' ? 1024 : 2048);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    if (this.composer) {
      this.composer.dispose();
      this.gtao?.dispose?.();
      this.composer = null;
    }
    if (q === 'high') {
      const size = r.getDrawingBufferSize(new THREE.Vector2());
      const rt = new THREE.WebGLRenderTarget(size.x, size.y, { samples: 4, type: THREE.HalfFloatType });
      const c = new EffectComposer(r, rt);
      c.addPass(new RenderPass(this.scene, this.camera));
      const gtao = new GTAOPass(this.scene, this.camera, size.x, size.y);
      gtao.updateGtaoMaterial({ radius: 0.7, distanceExponent: 1.2, thickness: 1.2, scale: 1.25, samples: 10 });
      gtao.blendIntensity = 0.85;
      c.addPass(gtao);
      this.gtao = gtao;
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), this.theme?.bloom ?? 0.22, 0.55, 1.05);
      c.addPass(this.bloom);
      c.addPass(new OutputPass());
      this.composer = c;
    }
    this.resize();
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth;
    const h = this.canvas.clientHeight || innerHeight;
    const cap = this.quality === 'low' ? 1.25 : 2;
    const pr = Math.min(devicePixelRatio || 1, cap);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Portrait phones need a wider lens to keep the whole table in view.
    this.camera.fov = w < h ? 58 : 42;
    // Shift the picture up a little: the bottom of the screen belongs to the
    // ball tray, and the launch tee has to stay visible above it.
    this.camera.setViewOffset(w, h, 0, Math.round(h * (w < h ? -0.05 : 0.085)), w, h);
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
    }
    this.width = w;
    this.height = h;
  }

  clearTheme() {
    for (const d of this.themeDisposables) d.dispose();
    this.themeDisposables = [];
    this.animated = [];
    this.themeGroup.clear();
  }

  track(x) {
    this.themeDisposables.push(x);
    return x;
  }

  applyTheme(theme, lib) {
    this.clearTheme();
    this.theme = theme;
    const u = this.sky.material.uniforms;
    u.top.value.set(theme.sky[0]);
    u.mid.value.set(theme.sky[1]);
    u.bottom.value.set(theme.sky[2] ?? theme.sky[1]);
    this.scene.fog = new THREE.Fog(theme.sky[1], 60, 170);
    this.hemi.color.set(theme.hemi?.[0] ?? '#ffffff');
    this.hemi.groundColor.set(theme.hemi?.[1] ?? '#806040');
    this.hemi.intensity = (theme.hemi?.[2] ?? 0.55) * 0.62;
    this.sun.color.set(theme.sun?.color ?? '#fff4e0');
    this.sun.intensity = (theme.sun?.intensity ?? 2.6) * 1.2;
    this.sun.position.set(...(theme.sun?.pos ?? [9, 22, 11]));
    this.fill.color.set(theme.fill ?? '#bcd7ff');
    this.fill.intensity = theme.fillIntensity ?? 0.5;
    this.scene.environmentIntensity = theme.env ?? 0.42;
    this.renderer.toneMappingExposure = theme.exposure ?? 0.98;
    if (this.bloom) this.bloom.strength = theme.bloom ?? 0.22;

    const R = TABLE_RADIUS;
    const f = theme.floor;
    // Table top.
    const topMat = this.track(new THREE.MeshStandardMaterial({
      color: f.color, map: f.tex ? lib.texture(f.tex) : null, roughness: f.rough ?? 0.9, metalness: f.metal ?? 0,
      emissive: new THREE.Color(f.emissive ?? '#000000'), emissiveMap: f.emissive ? lib.texture(f.tex) : null, emissiveIntensity: f.emissive ? 0.6 : 0,
    }));
    const top = new THREE.Mesh(this.track(new THREE.CircleGeometry(R - 0.02, 96)), topMat);
    top.rotation.x = -Math.PI / 2;
    top.receiveShadow = true;
    this.themeGroup.add(top);
    // Bevelled rim and body of the table.
    const V = (x, y) => new THREE.Vector2(x, y);
    const rimPts = [V(R - 0.03, 0), V(R + 0.12, -0.02), V(R + 0.24, -0.12), V(R + 0.27, -0.3), V(R + 0.2, -0.62), V(R - 0.5, -0.86), V(R - 2.4, -1.5), V(R - 4, -1.7), V(0, -1.7)];
    const rimMat = this.track(new THREE.MeshPhysicalMaterial({
      color: f.rim ?? '#a8723f', map: f.rimTex === null ? null : lib.texture(f.rimTex ?? 'wood'), roughness: f.rimRough ?? 0.45,
      metalness: f.rimMetal ?? 0, clearcoat: 0.5, clearcoatRoughness: 0.3,
      emissive: new THREE.Color(f.rimGlow ?? '#000000'), emissiveIntensity: f.rimGlow ? 1.2 : 0,
    }));
    const rim = new THREE.Mesh(this.track(new THREE.LatheGeometry(rimPts, 96)), rimMat);
    rim.castShadow = true;
    rim.receiveShadow = true;
    this.themeGroup.add(rim);

    if (theme.surround === 'sea') this._sea(theme);
    else if (theme.surround === 'space') this._space(theme);
    else this._ground(theme);
  }

  _ground(theme) {
    // Pedestal and a soft backdrop far below the table.
    const ped = new THREE.Mesh(
      this.track(new THREE.CylinderGeometry(3.2, 4.6, 6, 40)),
      this.track(new THREE.MeshStandardMaterial({ color: theme.pedestal ?? '#7b5231', roughness: 0.6 })));
    ped.position.y = -4.6;
    ped.receiveShadow = true;
    this.themeGroup.add(ped);
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
    g.addColorStop(0, theme.ground?.[0] ?? '#f1e3cf');
    g.addColorStop(0.45, theme.ground?.[1] ?? '#e2cfb4');
    g.addColorStop(1, theme.sky[2] ?? theme.sky[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const tex = this.track(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    const ground = new THREE.Mesh(
      this.track(new THREE.CircleGeometry(150, 48)),
      this.track(new THREE.MeshStandardMaterial({ map: tex, roughness: 1 })));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -7.6;
    ground.receiveShadow = true;
    this.themeGroup.add(ground);
  }

  _sea(theme) {
    const mat = this.track(new THREE.MeshPhysicalMaterial({
      color: theme.water ?? '#2aa9c9', roughness: 0.32, metalness: 0, transparent: true, opacity: 0.88, envMapIntensity: 0.5,
    }));
    const geo = this.track(new THREE.PlaneGeometry(320, 320, 60, 60));
    geo.rotateX(-Math.PI / 2);
    const sea = new THREE.Mesh(geo, mat);
    sea.position.y = -0.55;
    sea.receiveShadow = true;
    this.themeGroup.add(sea);
    const base = geo.attributes.position.array.slice();
    this.animated.push((t) => {
      const p = geo.attributes.position.array;
      for (let i = 0; i < p.length; i += 3) {
        p[i + 1] = Math.sin(base[i] * 0.22 + t * 0.9) * 0.07 + Math.cos(base[i + 2] * 0.19 + t * 0.7) * 0.07;
      }
      geo.attributes.position.needsUpdate = true;
      geo.computeVertexNormals();
    });
    const bed = new THREE.Mesh(
      this.track(new THREE.CircleGeometry(160, 32)),
      this.track(new THREE.MeshStandardMaterial({ color: theme.seabed ?? '#1c6f8a', roughness: 1 })));
    bed.rotation.x = -Math.PI / 2;
    bed.position.y = -3.2;
    this.themeGroup.add(bed);
  }

  _space(theme) {
    const n = 900;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    let s = 99;
    const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, b = Math.acos(r() * 2 - 1), d = 120 + r() * 40;
      pos.set([Math.sin(b) * Math.cos(a) * d, Math.cos(b) * d, Math.sin(b) * Math.sin(a) * d], i * 3);
      const c = new THREE.Color().setHSL(0.55 + r() * 0.3, 0.6, 0.7 + r() * 0.3);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const g = this.track(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const stars = new THREE.Points(g, this.track(new THREE.PointsMaterial({ size: 1.3, vertexColors: true, fog: false, sizeAttenuation: true })));
    this.themeGroup.add(stars);
    this.animated.push((t) => { stars.rotation.y = t * 0.004; });
    const planet = (color, emissive, radius, p, ring) => {
      const m = new THREE.Mesh(
        this.track(new THREE.SphereGeometry(radius, 40, 24)),
        this.track(new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: 0.35, roughness: 0.8, fog: false })));
      m.position.set(...p);
      this.themeGroup.add(m);
      if (ring) {
        const rg = new THREE.Mesh(
          this.track(new THREE.RingGeometry(radius * 1.4, radius * 2.1, 64)),
          this.track(new THREE.MeshBasicMaterial({ color: ring, transparent: true, opacity: 0.45, side: THREE.DoubleSide, fog: false })));
        rg.position.copy(m.position);
        rg.rotation.x = Math.PI / 2.4;
        this.themeGroup.add(rg);
      }
    };
    planet('#7a5cff', '#4a2ccc', 16, [-70, 18, -95], '#c9b8ff');
    planet('#ff9a6b', '#cc4a2c', 7, [80, 40, -70]);
    planet('#3fd6c5', '#168a7c', 4, [50, -22, 85]);
  }

  render(dt, time) {
    for (const a of this.animated) a(time);
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);

    // Step down a quality level if the device cannot hold a playable frame rate.
    if (this.autoDowngrade && this.quality !== 'low') {
      this.frameTimes.push(dt);
      if (this.frameTimes.length >= 150) {
        const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
        this.frameTimes = [];
        if (avg > 1 / 30) {
          const next = this.quality === 'high' ? 'medium' : 'low';
          this.setQuality(next);
          this.onQualityChange?.(next, true);
        }
      }
    }
  }
}
