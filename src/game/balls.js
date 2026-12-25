// Ball catalogue. Each ball is a real rigid body with its own size, mass,
// bounce and surface; the special ones add one playful rule on top.
import * as THREE from 'three';

export const BALLS = {
  classic: {
    name: 'Classic', hint: 'A trusty maple ball. Always available.',
    r: 0.3, density: 6.0, friction: 0.55, restitution: 0.32, look: 'wood', color: '#f3e1c2', accent: '#e2574c', sound: 'wood', trail: '#ffe9c4',
  },
  heavy: {
    name: 'Heavy', hint: 'Dense steel. Ploughs through anything in its way.',
    r: 0.4, density: 8, friction: 0.5, restitution: 0.08, look: 'metal', color: '#5d6672', accent: '#c9ced6', sound: 'metal', trail: '#b8c2d0',
  },
  bouncy: {
    name: 'Bouncy', hint: 'Rubber. Keeps rebounding in directions nobody planned.',
    r: 0.33, density: 1.3, friction: 0.9, restitution: 0.93, bouncy: true, look: 'rubber', color: '#ff5d8f', accent: '#ffe14d', sound: 'rubber', trail: '#ff9dbb',
  },
  split: {
    name: 'Split', hint: 'Breaks into three smaller balls on its first real hit.',
    r: 0.31, density: 3.6, friction: 0.5, restitution: 0.4, look: 'candy', color: '#7bd65a', accent: '#ffffff', sound: 'plastic', trail: '#b8f09f',
  },
  magnet: {
    name: 'Magnet', hint: 'Pulls nearby coins and gems towards it as it rolls.',
    r: 0.3, density: 4.2, friction: 0.6, restitution: 0.2, look: 'metal', color: '#d93a3a', accent: '#e8eef5', sound: 'metal', trail: '#ff8a8a',
  },
  mini: {
    name: 'Mini', hint: 'Tiny and quick. Slips through gaps into hidden nooks.',
    r: 0.15, density: 9, friction: 0.4, restitution: 0.45, look: 'metal', color: '#46c2ff', accent: '#ffffff', sound: 'metal', trail: '#9fe0ff',
  },
  ghost: {
    name: 'Ghost', hint: 'Passes through ordinary blocks. Tap to make it solid.',
    r: 0.3, density: 4.0, friction: 0.5, restitution: 0.3, look: 'ghost', color: '#c9b8ff', accent: '#ffffff', sound: 'synth', trail: '#d9ccff',
  },
  ice: {
    name: 'Ice', hint: 'Freezes the blocks it hits in place for a couple of turns.',
    r: 0.3, density: 3.2, friction: 0.08, restitution: 0.2, look: 'ice', color: '#a9e6ff', accent: '#ffffff', sound: 'glass', trail: '#d4f4ff',
  },
  shock: {
    name: 'Shockwave', hint: 'Sends out a burst that shoves everything nearby.',
    r: 0.3, density: 4.0, friction: 0.5, restitution: 0.25, look: 'candy', color: '#ff9d3c', accent: '#3a2a55', sound: 'plastic', trail: '#ffc98a',
  },
  golden: {
    name: 'Golden', hint: 'Treasure collected with this shot is worth double.',
    r: 0.3, density: 4.6, friction: 0.5, restitution: 0.3, look: 'gold', color: '#ffcf40', accent: '#fff3b0', sound: 'metal', trail: '#ffe58a',
  },
  rainbow: {
    name: 'Rainbow', hint: 'Does something different and silly every time.',
    r: 0.3, density: 3.8, friction: 0.5, restitution: 0.5, look: 'rainbow', color: '#ff7de9', accent: '#ffffff', sound: 'plastic', trail: '#ffffff',
  },
};

export const BALL_ORDER = ['classic', 'heavy', 'bouncy', 'split', 'magnet', 'mini', 'ghost', 'ice', 'shock', 'golden', 'rainbow'];
export const SPECIALS = BALL_ORDER.filter((b) => b !== 'classic');

// Surface pattern so you can see the ball spin.
function ballTexture(def, id) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (def.look === 'rainbow') {
    const g = ctx.createLinearGradient(0, 0, 256, 0);
    ['#ff5d73', '#ff9d3c', '#ffe14d', '#7bd65a', '#46b7ff', '#b57bff', '#ff5d73'].forEach((col, i) => g.addColorStop(i / 6, col));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
  } else {
    ctx.fillStyle = def.color;
    ctx.fillRect(0, 0, 256, 128);
  }
  ctx.fillStyle = def.accent;
  if (id === 'classic' || id === 'golden' || id === 'ice') {
    ctx.fillRect(0, 52, 256, 24);
  } else if (id === 'heavy') {
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(21 + i * 43, 64, 9, 0, 7); ctx.fill(); }
  } else if (id === 'bouncy' || id === 'split') {
    for (let i = 0; i < 8; i++) { ctx.beginPath(); ctx.arc(16 + i * 32, i % 2 ? 40 : 88, 12, 0, 7); ctx.fill(); }
  } else if (id === 'magnet') {
    ctx.fillRect(0, 64, 256, 64);
    ctx.fillStyle = '#2f6fe0';
    ctx.fillRect(0, 64, 256, 12);
  } else if (id === 'shock') {
    ctx.lineWidth = 9; ctx.strokeStyle = def.accent; ctx.beginPath();
    for (let x = 0; x <= 256; x += 16) ctx.lineTo(x, 64 + ((x / 16) % 2 ? -18 : 18));
    ctx.stroke();
  } else if (id === 'mini' || id === 'ghost') {
    ctx.fillRect(0, 58, 256, 12);
  } else if (id === 'rainbow') {
    for (let i = 0; i < 10; i++) { ctx.beginPath(); ctx.arc(12 + i * 26, i % 2 ? 30 : 98, 6, 0, 7); ctx.fill(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

// Session-wide cache: ball looks are shared by every arena.
const matCache = new Map();
export function ballMaterial(id) {
  let m = matCache.get(id);
  if (m) return m;
  const def = BALLS[id];
  const map = ballTexture(def, id);
  switch (def.look) {
    case 'metal':
      m = new THREE.MeshStandardMaterial({ map, roughness: 0.22, metalness: 0.95 });
      break;
    case 'gold':
      m = new THREE.MeshStandardMaterial({ map, roughness: 0.16, metalness: 1, emissive: new THREE.Color('#5a3d00'), emissiveIntensity: 0.6 });
      break;
    case 'rubber':
      m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.55, sheen: 0.7, sheenColor: new THREE.Color('#ffffff') });
      break;
    case 'ghost':
      m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.15, transparent: true, opacity: 0.45, emissive: new THREE.Color('#8f7bff'), emissiveIntensity: 0.6, depthWrite: false });
      break;
    case 'ice':
      m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.08, transparent: true, opacity: 0.85, clearcoat: 1, envMapIntensity: 1.6 });
      break;
    case 'rainbow':
      m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.2, clearcoat: 1, emissiveMap: map, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.35 });
      break;
    case 'wood':
      m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.4, clearcoat: 0.7, clearcoatRoughness: 0.2 });
      break;
    default:
      m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.1 });
  }
  matCache.set(id, m);
  return m;
}

const geoCache = new Map();
export function ballGeometry(r) {
  const k = r.toFixed(3);
  let g = geoCache.get(k);
  if (!g) {
    g = new THREE.SphereGeometry(r, 36, 24);
    geoCache.set(k, g);
  }
  return g;
}

export function ballMesh(id, r) {
  const m = new THREE.Mesh(ballGeometry(r ?? BALLS[id].r), ballMaterial(id));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// CSS background used for the ball chips in the tray.
export function ballSwatch(id) {
  const d = BALLS[id];
  if (id === 'rainbow') return 'conic-gradient(#ff5d73,#ff9d3c,#ffe14d,#7bd65a,#46b7ff,#b57bff,#ff5d73)';
  return `radial-gradient(circle at 32% 28%, #ffffffcc 0 8%, ${d.color} 26%, ${shade(d.color, -0.35)} 100%)`;
}

function shade(hex, k) {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, k * 0.5);
  return `#${c.getHexString()}`;
}
