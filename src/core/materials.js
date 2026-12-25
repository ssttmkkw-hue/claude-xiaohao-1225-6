// Physical and visual materials. Each named material pairs a set of rigid-body
// properties with a look and a sound family, so wood, stone, metal, rubber and
// glass feel different in every sense.
import * as THREE from 'three';

export const PHYS = {
  wood: { density: 0.5, friction: 0.55, restitution: 0.14, sound: 'wood' },
  balsa: { density: 0.3, friction: 0.6, restitution: 0.18, sound: 'wood' },
  stone: { density: 2.1, friction: 0.78, restitution: 0.05, sound: 'stone' },
  metal: { density: 4.2, friction: 0.35, restitution: 0.25, sound: 'metal' },
  gold: { density: 3.4, friction: 0.45, restitution: 0.2, sound: 'metal' },
  rubber: { density: 0.7, friction: 0.9, restitution: 0.84, sound: 'rubber', bouncy: true },
  glass: { density: 1.2, friction: 0.3, restitution: 0.1, sound: 'glass' },
  candy: { density: 0.7, friction: 0.5, restitution: 0.3, sound: 'plastic' },
  neon: { density: 0.5, friction: 0.5, restitution: 0.35, sound: 'synth' },
  ice: { density: 0.9, friction: 0.05, restitution: 0.1, sound: 'glass' },
  coin: { density: 2.6, friction: 0.5, restitution: 0.28, sound: 'coin' },
  gem: { density: 1.5, friction: 0.4, restitution: 0.35, sound: 'gem' },
  plastic: { density: 0.6, friction: 0.45, restitution: 0.55, sound: 'plastic' },
  felt: { density: 1, friction: 0.8, restitution: 0.1, sound: 'soft' },
};

function canvasTexture(size, draw, repeat = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

// Deterministic pseudo-random so textures look the same every run.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function woodGrain(ctx, s) {
  const r = rng(7);
  ctx.fillStyle = '#f4f1ec';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 90; i++) {
    const y = r() * s;
    const amp = 2 + r() * 6;
    const freq = 0.004 + r() * 0.01;
    const ph = r() * 10;
    ctx.strokeStyle = `rgba(${90 + r() * 40},${60 + r() * 30},${30 + r() * 20},${0.05 + r() * 0.16})`;
    ctx.lineWidth = 0.6 + r() * 2.2;
    ctx.beginPath();
    for (let x = 0; x <= s; x += 8) {
      const yy = y + Math.sin(x * freq + ph) * amp;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  for (let i = 0; i < 3; i++) {
    const x = r() * s, y = r() * s;
    for (let k = 6; k > 0; k--) {
      ctx.strokeStyle = `rgba(90,55,25,${0.05 + 0.02 * (6 - k)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(x, y, k * 5, k * 2.2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function speckle(base, dots, alpha) {
  return (ctx, s) => {
    const r = rng(11);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < dots; i++) {
      const v = r() > 0.5 ? 255 : 0;
      ctx.fillStyle = `rgba(${v},${v},${v},${r() * alpha})`;
      const d = 1 + r() * 3;
      ctx.fillRect(r() * s, r() * s, d, d);
    }
  };
}

function stoneTex(ctx, s) {
  speckle('#efefef', 5000, 0.12)(ctx, s);
  const r = rng(23);
  for (let i = 0; i < 14; i++) {
    ctx.strokeStyle = `rgba(60,60,70,${0.08 + r() * 0.1})`;
    ctx.lineWidth = 0.8 + r();
    ctx.beginPath();
    let x = r() * s, y = r() * s;
    ctx.moveTo(x, y);
    for (let k = 0; k < 5; k++) {
      x += (r() - 0.5) * 60;
      y += (r() - 0.5) * 60;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function tilesTex(ctx, s) {
  stoneTex(ctx, s);
  const n = 4, c = s / n;
  ctx.strokeStyle = 'rgba(50,45,40,0.45)';
  ctx.lineWidth = 4;
  for (let i = 0; i <= n; i++) {
    ctx.beginPath(); ctx.moveTo(i * c, 0); ctx.lineTo(i * c, s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * c); ctx.lineTo(s, i * c); ctx.stroke();
  }
}

function checkerTex(a, b) {
  return (ctx, s) => {
    const n = 4, c = s / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        ctx.fillStyle = (i + j) % 2 ? a : b;
        ctx.fillRect(i * c, j * c, c, c);
      }
  };
}

function gridTex(ctx, s) {
  ctx.fillStyle = '#10122a';
  ctx.fillRect(0, 0, s, s);
  const n = 4, c = s / n;
  ctx.strokeStyle = 'rgba(120,200,255,0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= n; i++) {
    ctx.beginPath(); ctx.moveTo(i * c, 0); ctx.lineTo(i * c, s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * c); ctx.lineTo(s, i * c); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(160,120,255,0.8)';
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) ctx.fillRect(i * c - 3, j * c - 3, 6, 6);
}

function plankTex(ctx, s) {
  woodGrain(ctx, s);
  ctx.strokeStyle = 'rgba(70,40,15,0.5)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath(); ctx.moveTo(0, (i * s) / 4); ctx.lineTo(s, (i * s) / 4); ctx.stroke();
  }
}

function questionTex(ctx, s) {
  const g = ctx.createLinearGradient(0, 0, s, s);
  g.addColorStop(0, '#ffd84a');
  g.addColorStop(1, '#ff9a2e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = s * 0.05;
  ctx.strokeRect(s * 0.08, s * 0.08, s * 0.84, s * 0.84);
  ctx.fillStyle = '#fff';
  ctx.font = `900 ${s * 0.7}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(160,70,0,0.6)';
  ctx.shadowBlur = s * 0.04;
  ctx.shadowOffsetY = s * 0.02;
  ctx.fillText('?', s / 2, s * 0.54);
}

// One library per arena: geometries and materials are cached here and all of
// them are released together when the arena is torn down.
export class MaterialLib {
  constructor() {
    this.cache = new Map();
    this.tex = {};
  }

  texture(name) {
    if (this.tex[name]) return this.tex[name];
    const make = {
      wood: () => canvasTexture(512, woodGrain),
      stone: () => canvasTexture(256, stoneTex),
      felt: () => canvasTexture(256, speckle('#f2f2f2', 9000, 0.09), 10),
      grass: () => canvasTexture(256, speckle('#f0f0f0', 12000, 0.16), 8),
      sand: () => canvasTexture(256, speckle('#f6f6f6', 9000, 0.1), 8),
      tiles: () => canvasTexture(512, tilesTex, 5),
      checker: () => canvasTexture(256, checkerTex('#ffffff', '#ffdbe9'), 5),
      grid: () => canvasTexture(256, gridTex, 6),
      planks: () => canvasTexture(512, plankTex, 2),
      question: () => canvasTexture(256, questionTex),
    }[name];
    const t = make();
    this.tex[name] = t;
    return t;
  }

  // Visual material for a named physical material in a given colour.
  get(type, color = '#ffffff', extra = {}) {
    const key = `${type}|${color}|${JSON.stringify(extra)}`;
    let m = this.cache.get(key);
    if (m) return m;
    const c = new THREE.Color(color);
    switch (type) {
      case 'wood':
      case 'balsa':
        m = new THREE.MeshPhysicalMaterial({
          color: c, map: this.texture('wood'), roughness: 0.52, metalness: 0,
          clearcoat: 0.35, clearcoatRoughness: 0.35,
        });
        break;
      case 'stone':
        m = new THREE.MeshStandardMaterial({
          color: c, map: this.texture('stone'), roughness: 0.88, metalness: 0,
        });
        break;
      case 'metal':
        m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.25, metalness: 1 });
        break;
      case 'gold':
        m = new THREE.MeshStandardMaterial({
          color: c, roughness: 0.2, metalness: 1, emissive: c.clone().multiplyScalar(0.08),
        });
        break;
      case 'rubber':
        m = new THREE.MeshPhysicalMaterial({
          color: c, roughness: 0.6, metalness: 0, sheen: 0.6, sheenRoughness: 0.5,
          sheenColor: new THREE.Color('#ffffff'),
        });
        break;
      case 'glass':
        m = new THREE.MeshPhysicalMaterial({
          color: c, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.3,
          clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6,
          side: THREE.DoubleSide, depthWrite: false,
        });
        break;
      case 'ice':
        m = new THREE.MeshPhysicalMaterial({
          color: c, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.72,
          clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.5,
        });
        break;
      case 'candy':
      case 'plastic':
        m = new THREE.MeshPhysicalMaterial({
          color: c, roughness: 0.25, metalness: 0, clearcoat: 0.9, clearcoatRoughness: 0.12,
        });
        break;
      case 'neon':
        m = new THREE.MeshStandardMaterial({
          color: c.clone().multiplyScalar(0.55), roughness: 0.3, metalness: 0.2,
          emissive: c, emissiveIntensity: 0.85,
        });
        break;
      case 'gem':
        m = new THREE.MeshPhysicalMaterial({
          color: c, roughness: 0.03, metalness: 0.1, flatShading: true,
          transparent: true, opacity: 0.9, envMapIntensity: 2.4,
          emissive: c.clone().multiplyScalar(0.28), clearcoat: 1,
        });
        break;
      case 'coin':
        m = new THREE.MeshStandardMaterial({
          color: c, roughness: 0.24, metalness: 1, emissive: c.clone().multiplyScalar(0.1),
        });
        break;
      default:
        m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
    }
    Object.assign(m, extra);
    this.cache.set(key, m);
    return m;
  }

  // A plain custom material that still gets disposed with the arena.
  custom(key, make) {
    let m = this.cache.get(key);
    if (!m) {
      m = make();
      this.cache.set(key, m);
    }
    return m;
  }

  dispose() {
    for (const m of this.cache.values()) m.dispose?.();
    for (const t of Object.values(this.tex)) t.dispose();
    this.cache.clear();
    this.tex = {};
  }
}

// Friendly palettes used by the arenas.
export const WOOD_TINTS = ['#e2b36c', '#d8a358', '#ebc284', '#cc944c', '#deac64'];
export const TOY_COLORS = ['#ef5b5b', '#f7b538', '#4fb0e8', '#6cc56a', '#b07be0', '#ff8fb1'];
export const GEM_COLORS = {
  ruby: '#ff3355',
  emerald: '#2fe08a',
  sapphire: '#3b8cff',
  amethyst: '#b65cff',
  topaz: '#ffb02e',
  diamond: '#dff6ff',
};
