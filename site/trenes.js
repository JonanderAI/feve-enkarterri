// 3D models of the two units: 3600 (electric, Balmaseda) and 2400 (diesel, Santander).
// Units are metres; +z is the driving direction. Static parts are merged per material, so a car is a handful of draw calls.
import * as THREE from 'three';

const canvas = (w, h, k, draw, color = true) => {
  const c = document.createElement('canvas'); c.width = w * k; c.height = h * k;
  const g = c.getContext('2d'); g.scale(k, k); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); if (color) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t;
};
const Y0 = 0.8, Y1 = 3.75, HW = 1.28;          // body bottom, roof top, half width
const smooth = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

// livery and layout of each unit; z along the car, metres
const WHITE = '#eef0ef', PURPLE = '#6f1d59', YELLOW = '#f0b323', RED = '#d8321f';
const SPEC = {
  3600: { len: 16.4, num: '3621', bulge: .2, lean: y => .1 * smooth(1, 2, y) + .4 * smooth(1.75, 3.75, y) ** 1.2,
    doors: [[-3.4, 1.46, '#454f58'], [3.4, 1.46, '#454f58']], strip: [[-7.3, 6.05]], cab: [6.45, 7.35] },
  2400: { len: 17, num: '2424', bulge: .05, lean: y => .2 * smooth(1.8, 3.75, y),
    doors: [[-4.3, 1.3, WHITE], [4.1, 1.3, WHITE]], panes: [[-7.7, -6.45], [-6.35, -5.1], [-3.45, -2.15], [-2.05, -.75], [-.65, .65], [.75, 2.05], [2.15, 3.25], [5.0, 6.05]], cab: [6.75, 7.75] }
};

// ---------- textures. mode: day (albedo), night (emissive), rough (roughness in the green channel)
function painter(g, w, h, X, S) {
  const Y = y => h - (y - Y0) / (Y1 - Y0) * h, H = (a, b) => Y(a) - Y(b);
  return { Y, H, band: (a, b, c) => { g.fillStyle = c; g.fillRect(0, Y(b), w, H(a, b)); },
    box: (x0, x1, y0, y1, c, r = 0) => { g.fillStyle = c; g.beginPath(); g.roundRect(X(x0), Y(y1), S(x1 - x0), H(y0, y1), r); g.fill(); },
    poly: (p, c) => { g.fillStyle = c; g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))); g.fill(); } };
}
function side(sp, type, mode) {
  const len = sp.len, day = mode === 'day', n36 = type === 3600;
  return canvas(1024, 184, day ? 3 : 1, (g, w, h) => {
    const X = m => (m + len / 2) / len * w, S = m => m / len * w, { Y, H, band, box, poly } = painter(g, w, h, X, S), r3 = (() => { let s = 9; return () => (s = s * 16807 % 2147483647) / 2147483647; })();
    const MATT = '#006a00', GLOSS = '#001400', pick = (d, n, r) => day ? d : mode === 'night' ? n : r;
    g.fillStyle = pick(WHITE, '#000', MATT); g.fillRect(0, 0, w, h);
    if (day) {
      if (!n36) {
        // white body with a thin purple and red line that opens into a red cab end
        band(1.5, 1.6, PURPLE); band(1.36, 1.46, RED);
        const E = len / 2; poly([[E - .62, 3.75], [E, 3.75], [E, .8], [E - 1.35, .8], [E - 2.9, 1.6], [E - 1.95, 1.6], [E - 1.95, 1.92], [E - .62, 1.92]], RED);
        poly([[E - 3.1, 1.6], [E - 2.9, 1.6], [E - 1.35, .8], [E - 1.62, .8]], PURPLE); poly([[E - .55, 1.92], [E, 1.92], [E, .8], [E - .1, .8]], WHITE);
      } else { band(1.5, 1.63, YELLOW); band(1.2, 1.4, PURPLE); }
      band(3.5, 3.75, '#c9cdcd');
      // soft shading that stands in for ambient occlusion and road dirt
      let q = g.createLinearGradient(0, Y(1.15), 0, h); q.addColorStop(0, 'rgba(60,56,50,0)'); q.addColorStop(1, 'rgba(60,56,50,.3)'); g.fillStyle = q; g.fillRect(0, Y(1.15), w, h);
      q = g.createLinearGradient(0, Y(3.45), 0, Y(3.1)); q.addColorStop(0, 'rgba(40,50,60,.16)'); q.addColorStop(1, 'rgba(40,50,60,0)'); g.fillStyle = q; g.fillRect(0, Y(3.45), w, H(3.1, 3.45));
      g.strokeStyle = 'rgba(40,48,54,.2)'; g.lineWidth = .5; for (let m = -7.4; m < 8; m += 2.45) { g.beginPath(); g.moveTo(X(m), Y(1.85)); g.lineTo(X(m), h); g.stroke(); }
      g.beginPath(); g.moveTo(0, Y(3.44)); g.lineTo(w, Y(3.44)); g.moveTo(0, Y(1.0)); g.lineTo(w, Y(1.0)); g.stroke();
      for (const m of [-6.2, -.6, 1.6]) { g.strokeRect(X(m), Y(.98), S(.9), H(.84, .98)); }
    }
    const glass = (a, b, y0, y1, r, dim) => {
      if (day) box(a - .05, b + .05, y0 - .05, y1 + .05, '#15191c', r + 1.5);
      box(a, b, y0, y1, pick('#1d252b', dim ? '#40392a' : '#ffdca0', GLOSS), r); if (mode === 'rough') return;
      g.save(); g.beginPath(); g.roundRect(X(a), Y(y1), S(b - a), H(y0, y1), r); g.clip();
      if (!dim) for (let m = a + .2; m < b - .15; m += .8) {      // seat backs and a few heads
        box(m, m + .4, y0, y0 + .3, day ? '#33475c' : '#8a5a3a', 2); if (r3() < .4) { g.fillStyle = day ? '#4b4340' : '#4a3226'; g.beginPath(); g.arc(X(m + .22), Y(y0 + .4), 2.6, 0, 7); g.fill(); box(m + .05, m + .4, y0, y0 + .3, day ? ['#5b3b41', '#3d5268', '#4e4e52'][r3() * 3 | 0] : '#4a3226', 2); }
      }
      if (day) {
        let q = g.createLinearGradient(0, Y(y1), 0, Y(y0)); q.addColorStop(0, 'rgba(168,198,216,.62)'); q.addColorStop(.5, 'rgba(96,122,140,.22)'); q.addColorStop(1, 'rgba(10,14,18,.1)'); g.fillStyle = q; g.fillRect(X(a), Y(y1), S(b - a), H(y0, y1));
        g.fillStyle = 'rgba(255,255,255,.09)'; for (let i = a + .35; i < b + .6; i += 1.9) poly([[i, y1], [i + .42, y1], [i + .02, y0], [i - .4, y0]], 'rgba(255,255,255,.09)');
      }
      g.restore();
    };
    if (n36) {                                   // continuous dark glazing
      for (const [a, b] of sp.strip) { glass(a, b, 2.02, 3.02, 5); if (day) for (let m = a + 1.46; m < b - .3; m += 1.46) { g.fillStyle = '#0f1316'; g.fillRect(X(m) - .6, Y(3.02), 1.2, H(2.02, 3.02)); box(m - 1.36, m - .1, 2.73, 2.745, 'rgba(8,10,12,.7)'); } }
    } else {
      if (day) for (const [a, b] of [[-7.78, -5.02], [-3.53, 3.33]]) box(a, b, 1.98, 3.02, '#15191c', 5);
      for (const [a, b] of sp.panes) { glass(a, b, 2.03, 2.97, 3); if (day) box(a + .08, b - .08, 2.7, 2.712, 'rgba(8,10,12,.75)'); }
      if (day) { for (const [a, b] of [[5.0, 6.05], [-7.6, -6.6]]) for (let i = 0; i < 5; i++) box(a, b, 3.2 + i * .035, 3.216 + i * .035, 'rgba(50,58,64,.65)'); box(6.72, 7.78, 1.62, 1.8, '#1b2023', 2); for (let i = 0; i < 4; i++) box(6.76, 7.74, 1.645 + i * .037, 1.655 + i * .037, '#4a5256'); }
    }
    glass(sp.cab[0], sp.cab[1], n36 ? 1.95 : 1.96, 3.02, 4, true); if (day) box((sp.cab[0] + sp.cab[1]) / 2 - .02, (sp.cab[0] + sp.cab[1]) / 2 + .02, 1.98, 3.0, '#0f1316');
    for (const [m, wd] of sp.doors) { if (day) { box(m - wd / 2 - .07, m + wd / 2 + .07, .8, 3.2, 'rgba(24,30,34,.75)', 4); box(m - wd / 2, m + wd / 2, .9, 3.12, sp.doors[0][2], 2); for (const e of [-1, 1]) box(m + (e < 0 ? -wd / 2 + .12 : .12), m + (e < 0 ? -.12 : wd / 2 - .12), 1.8, 3, '#1d252b', 3); } else { box(m - wd / 2, m + wd / 2, .8, 3.14, mode === 'night' ? '#000' : MATT); } if (day) box(m + wd / 2 + .14, m + wd / 2 + .24, 1.86, 1.98, '#3fae62', 1); }
  }, mode !== 'rough');
}
const FX = x => (x + 1.35) / 2.7;               // front face planar mapping
const GLASS36 = [[-.9, 3.16], [.9, 3.16], [1.1, 2.02], [-1.1, 2.02]];
function front(sp, type, mode) {
  const day = mode === 'day', n36 = type === 3600;
  return canvas(256, 280, day ? 4 : 1, (g, w, h) => {
    const X = x => FX(x) * w, S = m => m / 2.7 * w, { Y, H, band, box, poly } = painter(g, w, h, X, S), MATT = '#006a00', GLOSS = '#000c00';
    const round = (p, r) => { g.beginPath(); const n = p.length, q = p.map(([x, y]) => [X(x), Y(y)]); g.moveTo((q[0][0] + q[n - 1][0]) / 2, (q[0][1] + q[n - 1][1]) / 2); for (let i = 0; i < n; i++) g.arcTo(...q[i], ...q[(i + 1) % n], r); g.closePath(); };
    const screen = (p, r) => {
      if (day) { round(p.map(([x, y]) => [x + Math.sign(x - (p[0][0] + p[1][0]) / 2) * .045, y + (y > 2.6 ? .045 : -.045)]), r + 3); g.fillStyle = '#0e1113'; g.fill(); }
      round(p, r); g.fillStyle = day ? '#1a2127' : GLOSS; g.fill(); if (!day) return; g.save(); g.clip();
      box(-1.2, 1.2, 1.9, 2.24, '#0c0f11'); box(p[0][0] + .35, p[0][0] + .75, 2.1, 2.62, '#222b33', 8);      // desk and seat
      const q = g.createLinearGradient(0, Y(3.2), 0, Y(1.95)); q.addColorStop(0, 'rgba(178,208,226,.7)'); q.addColorStop(.55, 'rgba(100,126,144,.28)'); q.addColorStop(1, 'rgba(10,14,18,.05)'); g.fillStyle = q; g.fillRect(0, 0, w, h);
      const a = p[0][0], b = p[1][0]; poly([[a + (b - a) * .1, 3.3], [a + (b - a) * .4, 3.3], [a + (b - a) * .14, 1.9], [a - (b - a) * .16, 1.9]], 'rgba(255,255,255,.12)'); poly([[a + (b - a) * .5, 3.3], [a + (b - a) * .58, 3.3], [a + (b - a) * .32, 1.9], [a + (b - a) * .24, 1.9]], 'rgba(255,255,255,.1)'); g.restore();
    };
    g.fillStyle = day ? WHITE : MATT; g.fillRect(0, 0, w, h);
    if (n36) {
      if (day) { band(1.5, 1.63, YELLOW); band(1.2, 1.4, PURPLE); poly([[-.72, 3.75], [.72, 3.75], [.86, 3.28], [-.86, 3.28]], '#e6e9e9'); g.strokeStyle = 'rgba(40,48,54,.28)'; g.lineWidth = .7; g.strokeRect(X(-1.15), Y(1.93), S(2.3), H(1.68, 1.93)); }
      screen(GLASS36, 9); if (!day) return;
      box(-.4, .4, .8, 1.13, '#191d20', 5); g.fillStyle = '#6f777b'; g.font = '700 25px Figtree,sans-serif'; g.textAlign = 'center'; g.fillText(sp.num, X(.76), Y(1.72));
    } else {
      if (day) {
        poly([[-1.35, 3.8], [1.35, 3.8], [1.35, 1.97], [-1.35, 1.97]], RED); band(1.94, 1.97, '#8d1d12');
        poly([[-.62, .8], [.78, .8], [.78, 1.0], [.68, 1.13], [-.52, 1.13], [-.62, 1.0]], '#16191b');
        g.strokeStyle = 'rgba(50,8,4,.5)'; g.lineWidth = .9; g.strokeRect(X(-1.1), Y(3.1), S(.84), H(1.02, 3.1));
      }
      screen([[-1.03, 2.98], [-.35, 2.98], [-.35, 1.99], [-1.03, 1.99]], 4); screen([[-.18, 2.98], [1.08, 2.98], [1.08, 1.99], [-.18, 1.99]], 5); if (!day) return;
      g.fillStyle = '#3b3f42'; g.font = '700 17px Figtree,sans-serif'; g.textAlign = 'center'; g.fillText(sp.num, X(.87), Y(1.76));
    }
    const q = g.createLinearGradient(0, Y(1.2), 0, h); q.addColorStop(0, 'rgba(60,56,50,0)'); q.addColorStop(1, 'rgba(60,56,50,.28)'); g.fillStyle = q; g.fillRect(0, Y(1.2), w, h);
  }, mode === 'day');
}

// ---------- body shell. Rows: [z, widthScale, topDrop, faceAmount]; face amount 0..1 blends in the shape of the cab front
const vtx = (sp, [z, ws, drop, f], x, y) => { const v = (y - Y0) / (Y1 - Y0), u = x / HW; return [x * ws, y - drop * v * v, z - f * (sp.lean(y) + sp.bulge * u * u)]; };
const geo = (pos, uv, idx) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g; };
function loft(sp, profile, rows) {
  const n = profile.length, pos = [], uv = [], idx = [], len = sp.len;
  for (const r of rows) for (const [x, y] of profile) { const v = vtx(sp, r, x, y); pos.push(...v); uv.push((v[2] + len / 2) / len, (y - Y0) / (Y1 - Y0)); }
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < n - 1; i++) { const a = r * n + i, b = a + 1, c = a + n, d = c + 1; idx.push(a, b, c, b, d, c); }
  return geo(pos, uv, idx);
}
function cap(sp, profile, row, back) {          // concentric rings, so the face can curve
  const pos = [], uv = [], idx = [], n = profile.length, R = back ? 1 : 9, cy = 2.2, add = (x, y) => { pos.push(...vtx(sp, row, x, y)); uv.push(FX(x), (y - Y0) / (Y1 - Y0)); };
  add(0, cy); for (let k = 1; k <= R; k++) for (const [x, y] of profile) add(x * k / R, cy + (y - cy) * k / R);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; back ? idx.push(0, 1 + j, 1 + i) : idx.push(0, 1 + i, 1 + j); for (let k = 1; k < R; k++) { const a = 1 + (k - 1) * n, b = a + n; idx.push(a + i, b + i, a + j, a + j, b + i, b + j); } }
  return geo(pos, uv, idx);
}
function merge(list) {
  const P = [], N = [], U = [], I = []; let o = 0;
  for (const g of list) { P.push(g.attributes.position.array); N.push(g.attributes.normal.array); U.push(g.attributes.uv.array); const n = g.attributes.position.count; if (g.index) for (const i of g.index.array) I.push(i + o); else for (let i = 0; i < n; i++) I.push(i + o); o += n; }
  const cat = a => { const r = new Float32Array(a.reduce((s, x) => s + x.length, 0)); let k = 0; for (const x of a) { r.set(x, k); k += x.length; } return r; };
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(cat(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(cat(N), 3)); g.setAttribute('uv', new THREE.BufferAttribute(cat(U), 2)); g.setIndex(I); return g;
}
let env = null; export const setEnv = t => { env = t; };
const paint = o => new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, metalness: 0, clearcoat: .6, clearcoatRoughness: .1, envMap: env, envMapIntensity: .6, color: 0xc9ccce, ...o });
const std = o => new THREE.MeshStandardMaterial({ roughness: .55, metalness: .1, side: THREE.DoubleSide, envMap: env, envMapIntensity: .5, ...o });

const M4 = new THREE.Matrix4(), QT = new THREE.Quaternion(), EU = new THREE.Euler(), ONE = new THREE.Vector3(1, 1, 1);
const cache = {}, shared = {};
function common() {
  if (shared.dark) return shared;
  const wheel = canvas(64, 64, 2, g => { g.fillStyle = '#5d6467'; g.fillRect(0, 0, 64, 64); g.translate(32, 32); g.fillStyle = '#b9bfc1'; g.beginPath(); g.arc(0, 0, 31, 0, 7); g.arc(0, 0, 26, 0, 7, true); g.fill(); g.fillStyle = '#4b5255'; for (let i = 0; i < 6; i++) { g.rotate(Math.PI / 3); g.beginPath(); g.arc(0, 16, 4.5, 0, 7); g.fill(); } g.fillStyle = '#a9afb1'; g.beginPath(); g.arc(0, 0, 8, 0, 7); g.fill(); });
  const glow = canvas(64, 64, 1, g => { const q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(.2, 'rgba(255,245,215,.45)'); q.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); });
  const gl = (color, opacity) => new THREE.SpriteMaterial({ map: glow, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity });
  return Object.assign(shared, {
    dark: std({ color: 0x24282b, roughness: .85 }), grey: std({ color: 0x7e8689, roughness: .5, metalness: .35 }), roof: std({ color: 0xb6bcbd, roughness: .65 }), wheel: std({ map: wheel, metalness: .4, roughness: .45 }), panto: std({ color: 0x40474c, metalness: .6, roughness: .4 }), ins: std({ color: 0x8c4b36, roughness: .3 }),
    chrome: std({ color: 0xc9cfd1, metalness: .85, roughness: .25 }), plate: std({ color: 0xb09a6a, roughness: .7 }), white: paint({ color: 0xbdc1c2, roughness: .5 }), black: std({ color: 0x0f1214, roughness: .35 }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xfff3d2 }), tail: new THREE.MeshBasicMaterial({ color: 0xff3327 }), off: std({ color: 0xa9b4ba, roughness: .15, metalness: .4 }), offR: std({ color: 0x7c1712, roughness: .2 }),
    glow: gl(0xfff0c8, .6), glowR: gl(0xff3b2e, .5)
  });
}
function kit(type) {
  if (cache[type]) return cache[type];
  const sp = SPEC[type], n36 = type === 3600, len = sp.len, E = len / 2, C = common(), half = [];
  if (n36) {
    half.push([HW * .8, Y0], [HW * .93, .86], [HW * .985, .98], [HW, 1.2], [HW, 2.1], [HW * .985, 2.7], [HW * .955, 3.06]); const r = .62; for (let i = 0; i <= 9; i++) { const a = i / 9 * Math.PI / 2; half.push([HW * .945 - r + Math.cos(a) * r, 3.17 + Math.sin(a) * .58]); }
  } else {                                      // slab sides and a hard chamfer up to the roof
    const A = [HW * .925, 3.1], B = [HW * .66, 3.6]; half.push([HW * .985, Y0], [HW, .9], [HW, 1.85], [HW * .985, 2.2], A, A, B, B, [HW * .5, 3.68], [HW * .25, 3.735]);
  }
  const profile = [...half, ...half.slice().reverse().map(([x, y]) => [-x, y])];
  const nose = n36 ? [[E - 1.7, 1, 0, 0], [E - 1.2, .998, 0, .1], [E - .8, .992, .01, .3], [E - .5, .982, .025, .52], [E - .28, .968, .045, .72], [E - .12, .948, .07, .87], [E - .03, .925, .095, .96], [E, .905, .12, 1]]
    : [[E - .5, 1, 0, 0], [E - .3, 1, 0, .4], [E - .06, 1, 0, .94], [E - .025, .992, .01, .98], [E, .972, .025, 1]];
  const rows = [[-E, .94, .06, 0], [-E + .1, 1, 0, 0], [-E / 2, 1, 0, 0], [0, 1, 0, 0], [E / 2, 1, 0, 0], ...nose], face = rows.at(-1);
  // face(x, y, out): matrix of a point on the cab front, leaning with it
  const face3 = (x, y) => vtx(sp, face, x, y), tilt = y => -Math.atan2(sp.lean(y + .1) - sp.lean(y - .1), .2);
  const k = cache[type] = { sp, len, n36, at: (x, y, out = 0) => { const v = face3(x, y); return [v[0], v[1], v[2] + out, tilt(y)]; },
    body: loft(sp, profile, rows), front: cap(sp, profile, face), rear: cap(sp, profile, rows[0], true),
    mBody: paint({ map: side(sp, type, 'day'), roughnessMap: side(sp, type, 'rough'), roughness: 1, emissiveMap: side(sp, type, 'night'), emissive: 0xffffff, emissiveIntensity: 0 }), mFront: paint({ map: front(sp, type, 'day'), roughnessMap: front(sp, type, 'rough'), roughness: 1 }) };
  k.shell = merge([k.body, k.front, k.rear]); k.cars = [parts(k, true), parts(k, false)]; return k;
}
// every fixed part of one car, merged by material
function parts(k, lead) {
  const { sp, n36 } = k, E = sp.len / 2, bag = {}, C = shared;
  const put = (m, g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { M4.compose(new THREE.Vector3(x, y, z), QT.setFromEuler(EU.set(rx, ry, rz)), ONE); (bag[m] ||= []).push(g.applyMatrix4(M4)); };
  const B = (m, w, h, d, x, y, z, rx, ry, rz) => put(m, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
  const CY = (m, r0, r1, l, x, y, z, ax = 'y', n = 14) => put(m, new THREE.CylinderGeometry(r0, r1, l, n), x, y, z, ax === 'z' ? Math.PI / 2 : 0, 0, ax === 'x' ? Math.PI / 2 : 0);
  const F = (m, g, x, y, out) => { const [a, b, c, t] = k.at(x, y, out); put(m, g, a, b, c, t); };
  const rod = (m, r, p, q) => { const a = new THREE.Vector3(...p), b = new THREE.Vector3(...q), d = b.clone().sub(a), l = d.length(), g = new THREE.CylinderGeometry(r, r, l, 7); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); put(m, g, ...a.add(b).multiplyScalar(.5).toArray()); };
  const slab = (m, pts, depth, x, y, z, ry = 0) => { const s = new THREE.Shape(pts.map(p => new THREE.Vector2(...p))); put(m, new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 1, curveSegments: 6 }), x, y, z, 0, ry); };

  // underframe
  B('dark', 2.3, .16, sp.len - .7, 0, .78, -.05); B('dark', .5, .3, sp.len - 5, 0, .58, 0);
  if (n36) { for (const [z, l, m] of [[-2.1, 1.5, 'grey'], [-.4, 1.4, 'dark'], [1.2, 1.3, 'grey'], [2.35, .7, 'dark']]) for (const s of [-1, 1]) { B(m, .62, .46, l, s * .82, .52, z); for (let i = 0; i < 4; i++) B('dark', .02, .03, l - .2, s * 1.14, .4 + i * .08, z); } }
  else {
    for (const s of [-1, 1]) { put('grey', new THREE.CapsuleGeometry(.23, 1.5, 4, 14), s * .86, .52, -2, Math.PI / 2); for (const z of [-2.5, -1.5]) CY('dark', .245, .245, .06, s * .86, .52, z, 'z'); B('dark', .6, .5, 1.5, s * .84, .5, 0); for (let i = 0; i < 5; i++) B('grey', .02, .025, 1.3, s * 1.15, .34 + i * .075, 0); B('grey', .5, .4, .9, s * .88, .54, 1.45); CY('chrome', .12, .12, 1, s * .9, .5, 2.6, 'z'); }
  }
  // bogies: frame, axle boxes and coil springs
  k.axles = [];
  for (const z of [-E + 3, E - 3.3]) {
    for (const s of [-1, 1]) {
      slab('dark', [[-1.42, .0], [-1.2, .13], [-.5, .1], [-.32, -.06], [.32, -.06], [.5, .1], [1.2, .13], [1.42, .0], [1.3, -.1], [.6, -.1], [.36, -.24], [-.36, -.24], [-.6, -.1], [-1.3, -.1]], .1, s * .86 - .05, .56, z, Math.PI / 2);
      for (const d of [-.92, .92]) { B('grey', .16, .22, .26, s * .92, .4, z + d); CY('grey', .055, .055, .05, s * 1.01, .4, z + d, 'x'); for (const e of [-.22, .22]) CY('chrome', .06, .06, .2, s * .9, .58, z + d + e, 'y', 8); }
      for (const e of [-.14, .14]) CY('chrome', .085, .085, .26, s * .92, .52, z + e, 'y', 10);
    }
    B('dark', 1.5, .2, .5, 0, .5, z); k.axles.push(z - .92, z + .92);
  }
  // roof
  const top = Y1;
  if (n36) {
    slab('white', [[-.78, 0], [.78, 0], [.62, .24], [-.62, .24]], 3.2, 0, top - .07, 3.35); slab('white', [[-.72, 0], [.72, 0], [.58, .22], [-.58, .22]], 2.8, 0, top - .07, -6.6);
    for (const [z0, n] of [[3.7, 9], [-6.3, 7]]) for (let i = 0; i < n; i++) B('dark', .9, .02, .16, 0, top + .215, z0 + i * .3);
    if (lead) {
      const y = top + .1; for (const x of [-.55, .55]) for (const z of [-.55, 1.35]) { for (let i = 0; i < 3; i++) CY('ins', .1, .12, .05, x, y + .02 + i * .07, z); CY('ins', .05, .05, .24, x, y + .1, z); }
      for (const x of [-.55, .55]) rod('panto', .035, [x, y + .24, -.6], [x, y + .24, 1.4]); for (const z of [-.55, .4, 1.35]) rod('panto', .035, [-.55, y + .24, z], [.55, y + .24, z]);
      rod('panto', .05, [0, y + .26, 1.1], [0, y + .78, -.35]); rod('panto', .025, [.12, y + .26, .7], [.06, y + .72, -.42]); for (const s of [-1, 1]) rod('panto', .03, [s * .1, y + .78, -.38], [s * .36, y + 1.33, .75]); rod('panto', .03, [-.36, y + 1.33, .75], [.36, y + 1.33, .75]);
      for (const z of [.6, .9]) { rod('panto', .035, [-.62, y + 1.38, z], [.62, y + 1.38, z]); for (const s of [-1, 1]) rod('panto', .03, [s * .62, y + 1.38, z], [s * .84, y + 1.22, z]); } rod('panto', .02, [-.4, y + .3, 1.3], [-.5, y + .3, 3.4]);
      B('grey', .5, .22, .7, .35, y + .06, -1.5); CY('ins', .07, .09, .22, -.35, y + .08, -1.5);
    } else { B('roof', 1.1, .16, 2.2, 0, top + .02, .3); for (let i = 0; i < 5; i++) B('dark', .9, .02, .2, 0, top + .11, -.5 + i * .4); }
  } else {
    for (const z of [-4.4, 2.6]) { slab('roof', [[-.72, 0], [.72, 0], [.6, .24], [-.6, .24]], 2.1, 0, top - .1, z); for (const d of [.55, 1.5]) { CY('dark', .36, .36, .03, 0, top + .16, z + d, 'y', 22); CY('grey', .1, .1, .05, 0, top + .17, z + d); for (let i = 0; i < 3; i++) B('grey', .7, .02, .03, 0, top + .18, z + d, 0, i * Math.PI / 3); } }
    slab('grey', [[-.5, 0], [.5, 0], [.42, .18], [-.42, .18]], 1.5, 0, top - .08, -1.2); for (let i = 0; i < 6; i++) B('dark', .78, .02, .12, 0, top + .12, -1.02 + i * .22);
    for (const x of [-.2, .2]) { CY('dark', .075, .075, .34, x, top + .1, .95); CY('black', .055, .055, .02, x, top + .275, .95); } CY('dark', .012, .02, .5, .3, top + .2, 5.8); for (const s of [-1, 1]) B('roof', .04, .03, sp.len - 1.4, s * .8, 3.64, 0);
  }
  // cab front fittings
  const out = [], hoods = []; k.lamps = n36 ? { w: [[-.16, 3.42, .1], [.16, 3.42, .1]], l: [[-.86, 1.56, .055], [.86, 1.56, .055]], r: [[-.86, 1.56, .055], [.86, 1.56, .055]] }
    : { w: [[-.15, 3.4, .1], [.15, 3.4, .1]], l: [[-.66, 1.56, .055], [.87, 1.56, .055]], r: [[-.68, 3.42, .055], [.68, 3.42, .055]] };
  for (const [x, y, r] of k.lamps.w) { F('black', new THREE.CylinderGeometry(r + .045, r + .055, .12, 24, 1, false).rotateX(Math.PI / 2), x, y, .03); F('chrome', new THREE.TorusGeometry(r + .012, .012, 6, 24), x, y, .092); }
  for (const [x, y] of k.lamps.l) { F('black', new THREE.BoxGeometry(.2, .19, .05), x, y, .01); F('chrome', new THREE.TorusGeometry(.066, .009, 6, 18), x, y, .038); }
  if (n36) {
    for (const [a, b] of [[-.5, -.02], [.12, .62]]) { const p = k.at(a, 2.02, .04), q = k.at(b, 2.5, .035); rod('black', .014, p.slice(0, 3), q.slice(0, 3)); }
    for (const s of [-1, 1]) { B('dark', .13, .62, .2, s * 1.42, 2.5, E - 1.25); rod('dark', .02, [s * 1.2, 2.86, E - 1.35], [s * 1.42, 2.78, E - 1.25]); rod('dark', .02, [s * 1.24, 2.2, E - 1.35], [s * 1.42, 2.24, E - 1.25]); }
  } else {
    for (const s of [-1, 1]) { F('black', new THREE.BoxGeometry(.34, .2, .12), s * .62, 3.42, .02); F('off', new THREE.CircleGeometry(.055, 16), s * .55, 3.42, .085);
      slab('grey', [[-.27, -.36], [.27, -.36], [.27, .36], [-.27, .36]], .1, s < 0 ? -1.42 : 1.32, 2.42, E - .62, Math.PI / 2); rod('dark', .018, [s * 1.2, 2.88, E - .75], [s * 1.36, 2.72, E - .7]); }
    for (const [a, b, y] of [[-1, -.42, 1.86], [-.12, .62, 1.86]]) { const p = k.at(a, y, .075), q = k.at(b, y, .075); rod('chrome', .017, p.slice(0, 3), q.slice(0, 3)); for (const x of [a + .04, b - .04]) rod('chrome', .013, k.at(x, y, 0).slice(0, 3), k.at(x, y, .075).slice(0, 3)); }
    { const p = k.at(.72, 1.95, .05), q = k.at(.34, 2.5, .045), r = k.at(.16, 2.24, .045), s = k.at(.5, 2.76, .045); rod('black', .013, p.slice(0, 3), q.slice(0, 3)); rod('black', .016, r.slice(0, 3), s.slice(0, 3)); }
    B('plate', 1.1, .03, .3, .08, 1.16, E + .1, .12); for (const s of [-.36, .52]) rod('dark', .015, [s, 1.14, E + .2], [s, .98, E - .02]);
  }
  // coupler, hoses and plough
  B('dark', .5, .34, .3, .06, .86, E - .1); CY('grey', .09, .09, .5, .06, .86, E + .15, 'z'); B('grey', .34, .26, .16, .06, .86, E + .42); B('dark', .2, .1, .1, .06, .86, E + .53); CY('grey', .13, .13, .05, -.17, .9, E + .44, 'z'); CY('grey', .13, .13, .05, .29, .9, E + .44, 'z');
  for (const [x, c] of [[-.42, 'black'], [.54, 'black'], [.66, 'black']]) { const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[x, .98, E - .05], [x, .9, E + .16], [x * .92, .62, E + .2], [x * .8, .5, E + .06]].map(p => new THREE.Vector3(...p))), 10, .022, 6); put(c, g); }
  slab('dark', [[-1.1, 0], [1.1, 0], [.88, -.4], [-.88, -.4]], .1, 0, .78, E - .3); for (const s of [-1, 1]) B('dark', .9, .34, .07, s * .5, .55, E - .1, .18, s * .3);
  if (!n36) for (const s of [-1, 1]) { B('white', .32, .24, .2, s * 1.05, .72, E - .16); B('off', .11, .11, .02, s * 1.02, .98, E + .008); }
  return Object.fromEntries(Object.entries(bag).map(([m, l]) => [m, merge(l)]));
}
function sign(text, w) {                       // amber LED destination display
  const t = canvas(256, 40, 2, (g, W, h) => { g.fillStyle = '#0b0c0e'; g.fillRect(0, 0, W, h); g.fillStyle = '#ffb02e'; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = 27; do g.font = `700 ${s}px Figtree,sans-serif`; while (g.measureText(text).width > W - 14 && --s > 12); g.fillText(text, W / 2, h / 2 + 1); });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, w * 40 / 256), new THREE.MeshBasicMaterial({ map: t }));
}
function doors(k, g) {                          // sliding leaves over a lit vestibule
  const out = []; k.leaf ||= {}; shared.hall ||= new THREE.MeshBasicMaterial({ map: canvas(64, 96, 2, (c, w, h) => { const q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#fff3d6'); q.addColorStop(1, '#c9b48c'); c.fillStyle = q; c.fillRect(0, 0, w, h); c.fillStyle = '#7b8791'; c.fillRect(0, h - 12, w, 12); c.fillStyle = '#f5c02a'; c.fillRect(30, 0, 3, h - 12); c.fillStyle = 'rgba(60,90,125,.7)'; c.fillRect(4, 48, 16, 36); c.fillRect(44, 48, 16, 36); }) });
  const { sp, n36 } = k, y0 = .9, y1 = 3.12, H = y1 - y0, yy = v => (y1 - v) / H * 128;
  for (const [m, wd, col] of sp.doors) for (const s of [-1, 1]) {
    const mat = k.leaf[m] ||= paint({ map: canvas(48, 128, 3, (c, w) => {
      c.fillStyle = col; c.fillRect(0, 0, w, 128); if (!n36) for (const [a, b, f] of [[1.5, 1.6, PURPLE], [1.36, 1.46, RED]]) { c.fillStyle = f; c.fillRect(0, yy(b), w, yy(a) - yy(b)); }
      const x = n36 ? 6 : 13, b = n36 ? 96 : 70; c.fillStyle = '#0e1214'; c.beginPath(); c.roundRect(x - 2, 6, w - x * 2 + 4, b, n36 ? 6 : 10); c.fill(); const q = c.createLinearGradient(0, 8, 0, b); q.addColorStop(0, '#8fadbd'); q.addColorStop(.55, '#3a4852'); q.addColorStop(1, '#1b2227'); c.fillStyle = q; c.beginPath(); c.roundRect(x, 8, w - x * 2, b - 4, n36 ? 5 : 8); c.fill();
      c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = 1.6; c.strokeRect(.8, .8, w - 1.6, 126.4); }) });
    const hall = new THREE.Mesh(new THREE.PlaneGeometry(wd, H), shared.hall); hall.position.set(s * 1.272, (y0 + y1) / 2, m); hall.rotation.y = s * Math.PI / 2; hall.visible = false; g.add(hall); const L = [];
    // leaves follow the slight inward lean of the side
    k.leafG ||= {}; const lg = k.leafG[wd] ||= (() => { const q = new THREE.BoxGeometry(.03, H, wd / 2, 1, 6, 1), p = q.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) + (y0 + y1) / 2; if (y > 1.9) p.setX(i, p.getX(i) - (y - 1.9) * (n36 ? .045 : .062)); } return q; })();
    for (const e of [-1, 1]) { const q = new THREE.Mesh(lg, mat); q.position.set(s * 1.285, (y0 + y1) / 2, m + e * wd / 4); if (s < 0) q.rotation.y = Math.PI; q.userData.z = m + e * wd / 4; q.userData.e = e * (wd / 2 - .04); g.add(q); L.push(q); }
    out.push({ s, hall, L });
  }
  return out;
}
let axle = null;
const wheelset = () => axle ||= merge([-1, 1].flatMap(s => [new THREE.CylinderGeometry(.4, .4, .1, 26).rotateZ(Math.PI / 2).translate(s * .54, 0, 0), new THREE.CylinderGeometry(.43, .43, .03, 26).rotateZ(Math.PI / 2).translate(s * .48, 0, 0)]).concat(new THREE.CylinderGeometry(.07, .07, 1.1, 10).rotateZ(Math.PI / 2)));
function car(k, lead, dest) {
  const g = new THREE.Group(), C = shared, add = (geo, m) => { const o = new THREE.Mesh(geo, m); g.add(o); return o; };
  add(k.body, k.mBody); add(k.front, k.mFront); add(k.rear, C.dark); const fine = new THREE.Group(); g.add(fine); for (const [m, geo] of Object.entries(k.cars[lead ? 0 : 1])) (m === 'dark' ? g : fine).add(new THREE.Mesh(geo, C[m]));
  const wheels = k.axles.slice(0, 4).map(z => { const w = add(wheelset(), C.wheel); w.position.set(0, .4, z); fine.add(w); return w; });
  // the leading cab shows white lights, the trailing one red
  const L = k.lamps, disc = (l, d) => merge(l.map(([x, y, r]) => { const [a, b, c, t] = k.at(x, y, d); return new THREE.CircleGeometry(r, 18).rotateX(t).translate(a, b, c); }));
  k.disc ||= { w: disc(L.w, .095), l: disc(L.l, .04), r: disc(L.r, k.n36 ? .042 : .085) };
  add(k.disc.w, lead ? C.lamp : C.off); add(k.disc.l, lead ? C.lamp : C.off); if (!lead || !k.n36) add(k.disc.r, lead ? C.offR : C.tail);
  for (const [x, y, r] of lead ? [...L.w, ...L.l] : L.r) { const [a, b, c] = k.at(x, y, .16), s = new THREE.Sprite(lead ? C.glow : C.glowR); s.position.set(a, b, c); s.scale.setScalar(r > .08 ? .75 : .5); g.add(s); }
  if (dest) { const [x, y, w] = k.n36 ? [0, 3.03, .95] : [.42, 3.09, .92], [a, b, c, t] = k.at(x, y, .03), q = sign(dest, w); q.position.set(a, b, c); q.rotation.x = t; g.add(q); }
  g.userData = { fine, wheels, doors: doors(k, fine) }; return g;
}
// what is seen of a train through a hill or a building: a flat tint drawn after them and before the train itself
const tint = {}, seen = c => tint[c] ||= new THREE.MeshBasicMaterial({ color: c, opacity: .62, toneMapped: false, blending: THREE.CustomBlending, depthWrite: false, depthFunc: THREE.GreaterDepth, side: THREE.FrontSide, fog: false });
export function makeTrain(type, dest) {
  common(); const k = kit(type), g = new THREE.Group(), a = car(k, true, dest), b = car(k, false, null), joint = new THREE.Group();
  shared.bellows ||= merge(Array.from({ length: 9 }, (_, i) => new THREE.BoxGeometry(i & 1 ? 2.26 : 2.06, i & 1 ? 2.72 : 2.52, .11).translate(0, 0, (i - 4) * .115))); joint.add(new THREE.Mesh(shared.bellows, shared.dark));
  g.add(a, b, joint);
  g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.renderOrder = 2; } });
  for (const c of [a, b]) { const f = c.userData.fine; f.traverse(o => { o.castShadow = false; }); c.userData.body = c.children[0]; c.userData.mid = c.children.filter((o, i) => i > 1 && o !== f); }
  const xray = [a, b].map(c => { const m = new THREE.Mesh(k.shell, seen(type === 3600 ? 0x4d133d : 0x861f13)); m.renderOrder = 1; c.add(m); return m; });
  g.userData = { a, b, joint, xray, len: k.len, wheels: [[a.userData.wheels, 1], [b.userData.wheels, -1]] };
  return g;
}
// side: which side opens, seen from the leading car
export function setDoors(g, open, side) { const u = g.userData; if (u.open === open) return; u.open = open; for (const [c, f] of [[u.a, 1], [u.b, -1]]) for (const d of c.userData.doors) { const o = side === 0 || d.s === side * f ? open : 0; d.hall.visible = o > .01; for (const q of d.L) { q.position.z = q.userData.z + q.userData.e * o; q.position.x = d.s * (1.285 + Math.min(1, o * 6) * .045); } } }
// 0 everything, 1 without the small parts, 2 just the painted body, for when it is a few pixels long
export const setDetail = (g, l) => { const u = g.userData; if (u.lod === l) return; u.lod = l; const P = u.bus ? [u] : [u.a.userData, u.b.userData]; for (const p of P) { p.fine.visible = l < 1; for (const o of p.mid) o.visible = l < 2; p.body.castShadow = l < 2; } if (u.joint) u.joint.visible = l < 2; };
export const setTrainNight = v => { for (const k of Object.values(cache)) k.mBody.emissiveIntensity = v; };
