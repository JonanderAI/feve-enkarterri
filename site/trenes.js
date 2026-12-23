// 3D models of the two units. Units are metres; +z is the driving direction.
import * as THREE from 'three';

const canvas = (w, h, k, draw, color = true) => {
  const c = document.createElement('canvas'); c.width = w * k; c.height = h * k;
  const g = c.getContext('2d'); g.scale(k, k); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); if (color) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t;
};
const Y0 = 0.75, Y1 = 3.75, HW = 1.28;         // body bottom, roof top, half width
const vy = (y, h) => h - ((y - Y0) / (Y1 - Y0)) * h;
const rect = (g, x, y, w, h, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };

// mode: day (albedo), night (emissive), rough (roughness in the green channel)
function side(type, len, mode) {
  return canvas(1024, 192, 2, (g, w, h) => {
    const day = mode === 'day', n36 = type === 3600, X = m => (m + len / 2) / len * w, S = m => m / len * w, H = (a, b) => vy(a, h) - vy(b, h);
    const pick = (d, n, r) => day ? d : mode === 'night' ? n : r, MATT = '#006000', GLOSS = '#000c00';
    g.fillStyle = pick(n36 ? '#f6f7f6' : '#eef3f0', '#000', MATT); g.fillRect(0, 0, w, h);
    const band = (a, b, c) => { g.fillStyle = c; g.fillRect(0, vy(b, h), w, H(a, b)); };
    if (day) {
      band(3.42, 3.75, '#d5d9d8');
      if (n36) { band(1.42, 1.54, '#f5c02a'); band(1.2, 1.4, '#7c1f63'); band(.75, .87, '#aab0b1'); }
      else {
        band(.75, 1.5, '#23407f'); const y = vy(1.5, h);
        g.fillStyle = '#f4bb1c'; g.beginPath(); g.moveTo(X(-7.6), h); g.lineTo(X(-7.1), y); g.lineTo(X(.8), y); g.lineTo(X(.1), h); g.fill();
        band(.75, .88, '#cfd6d4');
      }
      g.strokeStyle = 'rgba(40,50,55,.13)'; g.lineWidth = .8;      // panel joints
      for (let m = -7.6; m < 8; m += 1.9) { g.beginPath(); g.moveTo(X(m), vy(1.85, h)); g.lineTo(X(m), h); g.stroke(); }
      g.beginPath(); g.moveTo(0, vy(3.4, h)); g.lineTo(w, vy(3.4, h)); g.stroke();
    }
    const glass = (x, y1, y0, wd, r, dim) => {
      rect(g, X(x), vy(y1, h), S(wd), H(y0, y1), r, pick('#1a2126', dim ? '#4d432c' : '#ffdf9c', GLOSS));
      if (mode === 'rough') return; g.save(); g.beginPath(); g.roundRect(X(x), vy(y1, h), S(wd), H(y0, y1), r); g.clip();
      if (!dim) for (let m = Math.ceil((x + .3) / .82) * .82; m < x + wd - .1; m += .82) { g.fillStyle = day ? 'rgba(70,98,132,.75)' : '#8a5a3a'; g.beginPath(); g.roundRect(X(m), vy(y0 + .38, h), S(.36), 40, 3); g.fill(); if ((m * 7.3 | 0) % 3) { g.fillStyle = day ? 'rgba(214,178,150,.8)' : '#5a3a2a'; g.beginPath(); g.arc(X(m + .3), vy(y0 + .5, h), 3.4, 0, 7); g.fill(); g.fillStyle = day ? ['#8c4a4a', '#4a6b8c', '#6b6b6b'][m * 3 & 1] : '#4a3226'; g.fillRect(X(m + .16), vy(y0 + .42, h), S(.28), 30); } }
      if (!day) { g.restore(); return; }
      const q = g.createLinearGradient(0, vy(y1, h), 0, vy(y0, h)); q.addColorStop(0, 'rgba(150,185,205,.55)'); q.addColorStop(.45, 'rgba(90,115,130,.12)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(X(x), vy(y1, h), S(wd), H(y0, y1));
      g.fillStyle = 'rgba(255,255,255,.07)'; for (let i = 0; i < wd; i += 1.7) { g.beginPath(); g.moveTo(X(x + i + .5), vy(y1, h)); g.lineTo(X(x + i + .95), vy(y1, h)); g.lineTo(X(x + i + .4), vy(y0, h)); g.lineTo(X(x + i - .05), vy(y0, h)); g.fill(); } g.restore();
    };
    const door = (m, wd, y1, face, pane) => {
      if (day) { rect(g, X(m - wd / 2 - .06), vy(y1 + .05, h), S(wd + .12), H(.92, y1 + .05), 3, 'rgba(30,38,42,.55)'); rect(g, X(m - wd / 2), vy(y1, h), S(wd), H(.95, y1), 2, face); }
      for (const s of [-1, 1]) glass(m + (s < 0 ? -wd / 2 + .11 : .07), y1 - .16, pane, wd / 2 - .18, 5);
      if (day) { g.fillStyle = 'rgba(20,26,30,.75)'; g.fillRect(X(m) - .7, vy(y1, h), 1.4, H(.95, y1)); g.fillStyle = '#c9ced0'; for (const s of [-.09, .06]) g.fillRect(X(m + s), vy(1.75, h), 1.6, H(1.35, 1.75)); rect(g, X(m + wd / 2 + .1), vy(1.95, h), 4, 5, 2, '#3fae62'); }
    };
    if (n36) {
      glass(-6.7, 2.98, 1.95, 12.8, 6);
      if (day) { g.fillStyle = '#39434a'; for (let m = -5.3; m < 6; m += 1.52) g.fillRect(X(m), vy(2.98, h), 1.6, H(1.95, 2.98)); g.fillStyle = 'rgba(120,135,142,.6)'; g.fillRect(X(-6.7), vy(2.68, h), S(12.8), .9); }
      door(-3.4, 1.46, 3.08, '#2f363b', 1.55); door(3.4, 1.46, 3.08, '#2f363b', 1.55); glass(6.75, 2.98, 1.9, .82, 6, true);
    } else {
      for (const [a, b] of [[-7.4, -4.6], [-2.45, 2.45]]) for (let m = a; m < b - .3; m += 1.225) { if (day) rect(g, X(m - .04), vy(2.99, h), S(1.18), H(1.96, 2.99), 5, '#9aa5a5'); glass(m, 2.95, 2, 1.1, 4); }
      door(-3.55, 1.5, 3.1, '#f4bb1c', 1.7); door(3.6, 1.5, 3.1, '#eef3f0', 1.7); if (day) rect(g, X(6.02), vy(3.05, h), S(1.08), H(1.8, 3.05), 4, '#384147'); glass(6.1, 2.98, 1.87, .92, 3, true);
      if (day) for (const m of [-6.6, 5.2]) { g.fillStyle = '#8f9998'; g.fillRect(X(m), vy(3.3, h), S(.8), H(3.14, 3.3)); g.fillStyle = '#5f6867'; for (let i = 0; i < 4; i++) g.fillRect(X(m), vy(3.29 - i * .04, h), S(.8), .7); }
    }
  }, mode !== 'rough');
}
const FX = x => (x + 1.35) / 2.7;               // front face planar mapping
function front(type, mode) {
  return canvas(256, 288, 2, (g, w, h) => {
    const X = x => FX(x) * w, day = mode === 'day', MATT = '#006000', GLOSS = '#000a00', path = (p, c) => { g.fillStyle = c; g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(X(x), vy(y, h)) : g.moveTo(X(x), vy(y, h))); g.fill(); };
    const screen = p => { path(p, day ? '#12171b' : GLOSS); if (!day) return; g.save(); g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(X(x), vy(y, h)) : g.moveTo(X(x), vy(y, h))); g.clip(); const q = g.createLinearGradient(0, vy(3.2, h), 0, vy(1.95, h)); q.addColorStop(0, 'rgba(165,200,220,.6)'); q.addColorStop(.6, 'rgba(70,90,104,.2)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h); path([[-.9, 3.3], [-.35, 3.3], [-.75, 1.9], [-1.2, 1.9]], 'rgba(255,255,255,.1)'); g.restore(); };
    g.fillStyle = day ? (type === 3600 ? '#f6f7f6' : '#eef3f0') : MATT; g.fillRect(0, 0, w, h);
    if (type === 3600) {
      screen([[-.95, 3.12], [.95, 3.12], [1.07, 1.95], [-1.07, 1.95]]); if (!day) return;
      g.strokeStyle = '#05080a'; g.lineWidth = 3; for (const s of [0, .55]) { g.beginPath(); g.moveTo(X(-.15 + s), vy(1.97, h)); g.lineTo(X(.35 + s), vy(2.32, h)); g.stroke(); }
      g.fillStyle = '#f5c02a'; g.fillRect(0, vy(1.54, h), w, vy(1.42, h) - vy(1.54, h)); g.fillStyle = '#7c1f63'; g.fillRect(0, vy(1.4, h), w, vy(1.2, h) - vy(1.4, h));
      rect(g, X(-.42), vy(1.14, h), X(.42) - X(-.42), vy(.82, h) - vy(1.14, h), 5, '#23272a');
      g.fillStyle = '#747b7e'; g.font = '700 23px Figtree,sans-serif'; g.fillText('3621', X(.45), vy(1.62, h));
      g.strokeStyle = 'rgba(40,50,55,.2)'; g.lineWidth = 1; g.strokeRect(X(-1.18), vy(1.84, h), X(1.18) - X(-1.18), vy(1.58, h) - vy(1.84, h));
    } else {
      if (day) { g.fillStyle = '#23407f'; g.fillRect(0, vy(1.5, h), X(-.08), h); path([[.25, 1.64], [1.5, 1.64], [1.5, .7], [.42, .7]], '#f4bb1c'); g.fillStyle = '#cfd6d4'; g.fillRect(0, vy(.92, h), w, h); }
      if (day) { rect(g, X(-1.15), vy(3.06, h), X(-.26) - X(-1.15), vy(1.9, h) - vy(3.06, h), 5, '#2b3338'); rect(g, X(-.24), vy(3.06, h), X(1.16) - X(-.24), vy(1.9, h) - vy(3.06, h), 5, '#2b3338'); }
      screen([[-1.09, 3], [-.32, 3], [-.32, 1.96], [-1.09, 1.96]]); screen([[-.17, 3], [1.1, 3], [1.1, 1.96], [-.17, 1.96]]); if (!day) return;
      g.fillStyle = 'rgba(190,200,200,.75)'; g.fillRect(X(-.12), vy(2.98, h), X(1.05) - X(-.12), 22);
      g.strokeStyle = '#05080a'; g.lineWidth = 3; g.beginPath(); g.moveTo(X(.25), vy(2.65, h)); g.lineTo(X(.75), vy(2, h)); g.stroke();
      g.strokeStyle = '#98a3a2'; g.lineWidth = 1.4; g.strokeRect(X(-1.17), vy(3.14, h), X(-.22) - X(-1.17), vy(.98, h) - vy(3.14, h));
      rect(g, X(-1), vy(1.78, h), 34, 4, 2, '#8c9796'); rect(g, X(.05), vy(1.84, h), 46, 4, 2, '#8c9796'); rect(g, X(-.4), vy(1.1, h), X(.5) - X(-.4), vy(.8, h) - vy(1.1, h), 3, '#26292b');
      g.fillStyle = '#15191c'; g.font = '700 26px Figtree,sans-serif'; g.fillText('3536', X(.5), vy(1.7, h));
    }
  }, mode === 'day');
}

// Lofts a cross-section along z. rows: [z, widthScale, topDrop, lean]
const vtx = ([z, ws, drop, lean], x, y) => { const f = (y - Y0) / (Y1 - Y0); return [x * ws, y - drop * f * f, z - lean * f]; };
const geo = (pos, uv, idx) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g; };
function loft(profile, rows, len) {
  const n = profile.length, pos = [], uv = [], idx = [];
  for (const r of rows) for (const [x, y] of profile) { pos.push(...vtx(r, x, y)); uv.push((r[0] + len / 2) / len, (y - Y0) / (Y1 - Y0)); }
  for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < n - 1; i++) { const a = r * n + i, b = a + 1, c = a + n, d = c + 1; idx.push(a, b, c, b, d, c); }
  return geo(pos, uv, idx);
}
function cap(profile, row, back) {
  const pos = [], uv = [], idx = [], n = profile.length, add = (x, y) => { pos.push(...vtx(row, x, y)); uv.push(FX(x), (y - Y0) / (Y1 - Y0)); };
  add(0, 2.1); for (const [x, y] of profile) add(x, y);
  for (let i = 1; i <= n; i++) { const j = i % n + 1; back ? idx.push(0, i, j) : idx.push(0, j, i); }
  return geo(pos, uv, idx);
}
let env = null; export const setEnv = t => { env = t; };
const paint = o => new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, metalness: 0, clearcoat: .7, clearcoatRoughness: .12, envMap: env, envMapIntensity: .55, ...o });
const std = o => new THREE.MeshStandardMaterial({ roughness: .55, metalness: .1, side: THREE.DoubleSide, envMap: env, envMapIntensity: .5, ...o });
const box = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); return b; };

const cache = {};
function kit(type) {
  if (cache[type]) return cache[type];
  const n36 = type === 3600, len = n36 ? 16.4 : 17, r = n36 ? .56 : .3, half = [[HW * .92, Y0], [HW * .985, .92], [HW, 1.15], [HW, 2.45], [HW * .985, 2.9], [HW * .96, 3.1]];
  for (let i = 0; i <= 7; i++) { const a = i / 7 * Math.PI / 2; half.push([HW * .95 - r + Math.cos(a) * r, Y1 - r * .85 + Math.sin(a) * r * .85]); }
  const profile = [...half, ...half.slice().reverse().map(([x, y]) => [-x, y])], E = len / 2;
  const nose = n36 ? [[E - 1.5, 1, 0, 0], [E - 1.1, .996, .01, .03], [E - .75, .985, .03, .1], [E - .45, .965, .07, .2], [E - .2, .935, .13, .34], [E - .05, .9, .18, .46], [E, .87, .21, .52]]
    : [[E - .4, 1, 0, 0], [E - .2, .995, .01, .015], [E - .07, .975, .03, .045], [E, .94, .07, .07]];
  const rows = [[-E, .95, .05, 0], [-E + .12, 1, 0, 0], [-E / 2, 1, 0, 0], [0, 1, 0, 0], [E / 2, 1, 0, 0], ...nose];
  const wheel = canvas(64, 64, 2, g => { g.fillStyle = '#6d7477'; g.fillRect(0, 0, 64, 64); g.translate(32, 32); g.fillStyle = '#b9bfc1'; g.beginPath(); g.arc(0, 0, 31, 0, 7); g.arc(0, 0, 25, 0, 7, true); g.fill(); g.fillStyle = '#3e4447'; for (let i = 0; i < 6; i++) { g.rotate(Math.PI / 3); g.beginPath(); g.arc(0, 16, 5.5, 0, 7); g.fill(); } g.fillStyle = '#c9ced0'; g.beginPath(); g.arc(0, 0, 7, 0, 7); g.fill(); });
  const glow = canvas(64, 64, 1, g => { const q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(.25, 'rgba(255,245,215,.5)'); q.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); });
  return cache[type] = {
    len, n36, last: rows.at(-1), body: loft(profile, rows, len), front: cap(profile, rows.at(-1)), rear: cap(profile, rows[0], true),
    mBody: paint({ map: side(type, len, 'day'), roughnessMap: side(type, len, 'rough'), roughness: 1, emissiveMap: side(type, len, 'night'), emissive: 0xffffff, emissiveIntensity: 0 }),
    mFront: paint({ map: front(type, 'day'), roughnessMap: front(type, 'rough'), roughness: 1 }),
    mDark: std({ color: 0x25292d, roughness: .8 }), mGrey: std({ color: 0x9aa1a3, roughness: .5, metalness: .4 }), mRoof: std({ color: 0xd3d7d6, roughness: .6 }), mWheel: std({ map: wheel, metalness: .5, roughness: .4 }), mPanto: std({ color: 0x4a5257, metalness: .6, roughness: .4 }), mIns: std({ color: 0x8c4b36, roughness: .3 }),
    mLamp: new THREE.MeshBasicMaterial({ color: 0xfff4d6 }), mRed: new THREE.MeshBasicMaterial({ color: 0xff2f25 }), mRim: std({ color: 0x1c2023, roughness: .4 }),
    mGlow: new THREE.SpriteMaterial({ map: glow, color: 0xfff0c8, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .75 }), mGlowR: new THREE.SpriteMaterial({ map: glow, color: 0xff3b2e, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .5 }),
    wheel: new THREE.CylinderGeometry(.4, .4, .12, 24).rotateZ(Math.PI / 2), lamp: new THREE.CircleGeometry(.12, 20), rim: new THREE.CircleGeometry(.165, 20)
  };
}
function sign(text) {                          // amber LED destination display
  const t = canvas(256, 40, 2, (g, w, h) => { g.fillStyle = '#0c0d0f'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffb02e'; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = 27; do g.font = `700 ${s}px Figtree,sans-serif`; while (g.measureText(text).width > w - 14 && --s > 12); g.fillText(text, w / 2, h / 2 + 1); });
  return new THREE.Mesh(new THREE.PlaneGeometry(1.24, .194), new THREE.MeshBasicMaterial({ map: t }));
}
const DOOR = { 3600: [[-3.4, 1.46, '#2f363b'], [3.4, 1.46, '#2f363b']], 3500: [[-3.55, 1.5, '#f4bb1c'], [3.6, 1.5, '#eef3f0']] };
function doors(k, g) {                          // sliding leaves over a lit vestibule
  const out = []; k.leaf ||= {}; k.mHall ||= new THREE.MeshBasicMaterial({ map: canvas(64, 96, 2, (c, w, h) => { const q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#fff3d6'); q.addColorStop(1, '#c9b48c'); c.fillStyle = q; c.fillRect(0, 0, w, h); c.fillStyle = '#7b8791'; c.fillRect(0, h - 12, w, 12); c.fillStyle = '#f5c02a'; c.fillRect(30, 0, 3, h - 12); c.fillStyle = 'rgba(60,90,125,.7)'; c.fillRect(4, 48, 16, 36); c.fillRect(44, 48, 16, 36); }) });
  for (const [m, wd, col] of DOOR[k.n36 ? 3600 : 3500]) for (const s of [-1, 1]) {
    const mat = k.leaf[col] ||= paint({ map: canvas(48, 128, 2, (c, w, h) => { c.fillStyle = col; c.fillRect(0, 0, w, h); const q = c.createLinearGradient(0, 8, 0, 90); q.addColorStop(0, '#8fb0c0'); q.addColorStop(1, '#1b2227'); c.fillStyle = q; c.beginPath(); c.roundRect(9, 9, w - 18, 82, 7); c.fill(); c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 2; c.strokeRect(1, 1, w - 2, h - 2); }) });
    const hall = new THREE.Mesh(new THREE.PlaneGeometry(wd, 2.1), k.mHall); hall.position.set(s * 1.288, 2.02, m); hall.rotation.y = s * Math.PI / 2; hall.visible = false; g.add(hall); const L = [];
    for (const e of [-1, 1]) { const q = new THREE.Mesh(new THREE.BoxGeometry(.03, 2.12, wd / 2), mat); q.position.set(s * 1.3, 2.02, m + e * wd / 4); q.userData.z = m + e * wd / 4; q.userData.e = e * (wd / 2 - .04); g.add(q); L.push(q); }
    out.push({ s, hall, L });
  }
  return out;
}
function car(k, lead, dest) {
  const g = new THREE.Group(), E = k.len / 2, add = (geo, m) => { const o = new THREE.Mesh(geo, m); g.add(o); return o; };
  add(k.body, k.mBody); add(k.front, k.mFront); add(k.rear, k.mDark);
  g.add(box(2.25, .4, 7.2, k.mDark, 0, .6, 0), box(2.3, .5, 1.9, k.mGrey, 0, .55, -1.6), box(2.3, .42, 1.3, k.mGrey, 0, .58, 1.3), box(1.7, .5, .3, k.mDark, 0, .72, E - .2));
  const wheels = [];
  for (const z of [-E + 3, E - 3.4]) {
    g.add(box(1.5, .22, 2.4, k.mDark, 0, .52, z)); for (const x of [-.82, .82]) g.add(box(.14, .26, 2.9, k.mDark, x, .45, z), box(.18, .34, .5, k.mGrey, x, .5, z));
    for (const dz of [-.92, .92]) for (const x of [-.58, .58]) { const w = add(k.wheel, k.mWheel); w.position.set(x, .4, z + dz); wheels.push(w); }
  }
  // roof equipment
  g.add(box(1.6, .28, 3.4, k.mRoof, 0, Y1 + .06, -3.1), box(1.3, .3, 2, k.mGrey, 0, Y1 + .06, 4), box(.5, .14, k.len - 5, k.mRoof, 0, Y1 + .01, 0)); for (let i = 0; i < 6; i++) g.add(box(1.32, .04, .12, k.mDark, 0, Y1 + .22, 3.2 + i * .3));
  for (const z of [-4, -2.2]) { const f = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, .06, 20), k.mDark); f.position.set(0, Y1 + .22, z); g.add(f); }
  if (lead) {
    const y = Y1 + .12, arm = (y0, z0, y1, z1, X) => { const l = Math.hypot(y1 - y0, z1 - z0); for (const x of X) { const b = box(.055, .055, l, k.mPanto, x, (y0 + y1) / 2, (z0 + z1) / 2); b.rotation.x = -Math.atan2(y1 - y0, z1 - z0); g.add(b); } };
    for (const x of [-.55, .55]) for (const z of [-.5, 1.3]) { const i = new THREE.Mesh(new THREE.CylinderGeometry(.09, .13, .26, 10), k.mIns); i.position.set(x, y, z); g.add(i); }
    g.add(box(1.25, .06, .08, k.mPanto, 0, y + .15, -.5), box(1.25, .06, .08, k.mPanto, 0, y + .15, 1.3)); arm(y + .15, -.45, y + .78, 1.15, [-.3, .3]); arm(y + .78, 1.15, y + 1.32, .1, [-.22, .22]);
    for (const z of [0, .22]) g.add(box(1.5, .05, .07, k.mPanto, 0, y + 1.34, z));
  }
  const at = (m, x, y, out = .02) => { const [X, Y, Z] = vtx(k.last, x, y); m.position.set(X, Y, Z + out); m.rotation.x = k.n36 ? -.15 : 0; g.add(m); return m; };
  // rubber mirrors and coupler
  for (const s of [-1, 1]) g.add(box(.1, .5, .16, k.mDark, s * 1.42, 2.55, E - 1.05), box(.18, .04, .04, k.mDark, s * 1.34, 2.75, E - 1.05));
  const co = new THREE.Mesh(new THREE.CylinderGeometry(.15, .15, .5, 14).rotateX(Math.PI / 2), k.mGrey); co.position.set(0, .82, E + .1); g.add(co);
  const lamps = [], glows = [], yb = k.n36 ? 1.3 : 1.74;
  for (const [x, y] of [[-.17, 3.5], [.17, 3.5], [-.86, yb], [.86, yb]]) {
    at(new THREE.Mesh(k.rim, k.mRim), x, y, y > 3 ? .05 : .03); lamps.push(at(new THREE.Mesh(k.lamp, k.mLamp), x, y, y > 3 ? .065 : .045)); const s = new THREE.Sprite(k.mGlow); s.scale.setScalar(.85); glows.push(at(s, x, y, .16));
  }
  if (dest) at(sign(dest), k.n36 ? 0 : .15, k.n36 ? 3.2 : 3.27, .05);
  g.userData = { lamps, glows, wheels, doors: doors(k, g) }; return g;
}
export function makeTrain(type, dest) {
  const k = kit(type), g = new THREE.Group(), a = car(k, true, dest), b = car(k, false, null), joint = new THREE.Group();
  b.userData.lamps.forEach((m, i) => { m.material = k.mRed; m.visible = i > 1; }); b.userData.glows.forEach((m, i) => { m.material = k.mGlowR; m.visible = i > 1; });
  for (let i = -3; i <= 3; i++) joint.add(box(i & 1 ? 2.25 : 2.1, i & 1 ? 2.75 : 2.6, .15, k.mDark, 0, 0, i * .15));
  g.add(a, b, joint);
  g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
  g.userData = { a, b, joint, len: k.len, wheels: [[a.userData.wheels, 1], [b.userData.wheels, -1]] };
  return g;
}
// side: which side opens, seen from the leading car
export function setDoors(g, open, side) { const u = g.userData; if (u.open === open) return; u.open = open; for (const [c, f] of [[u.a, 1], [u.b, -1]]) for (const d of c.userData.doors) { const o = side === 0 || d.s === side * f ? open : 0; d.hall.visible = o > .01; for (const q of d.L) { q.position.z = q.userData.z + q.userData.e * o; q.position.x = d.s * (1.3 + Math.min(1, o * 6) * .035); } } }
export const setTrainNight = v => { for (const k of Object.values(cache)) k.mBody.emissiveIntensity = v; };
