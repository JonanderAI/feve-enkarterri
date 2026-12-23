// Low-floor bus in the green of the regional network. Units are metres; +z is the driving direction.
import * as THREE from 'three';

const LEN = 12, HW = 1.27, Y0 = .34, Y1 = 3.02, GREEN = '#86b84f', DEEP = '#4b8330', GLASS = '#1a2127', INK = '#0f1417';
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
let env = null, K = null; export const setBusEnv = e => { env = e; };

// both flanks and both ends share one atlas: rows are left, right and front + rear
const AX = 2048, ROW = 448, px = m => (m + LEN / 2) / LEN * AX, py = (y, r) => ROW * r + (Y1 - y) / (Y1 - Y0) * ROW;
function atlas(night) {
  return canvas(AX, ROW * 3, g => {
    g.fillStyle = night ? '#000' : GREEN; g.fillRect(0, 0, AX, ROW * 3);
    const box = (x0, x1, y0, y1, row, c, r = 0) => { g.fillStyle = c; g.beginPath(); g.roundRect(px(x0), py(y1, row), px(x1) - px(x0), py(y0, row) - py(y1, row), r); g.fill(); };
    const pane = (a, b, y0, y1, row) => {
      box(a, b, y0, y1, row, night ? '#ffe2b0' : '#27323a', 8); if (night) return; const q = g.createLinearGradient(0, py(y1, row), 0, py(y0, row)); q.addColorStop(0, 'rgba(178,206,222,.6)'); q.addColorStop(.55, 'rgba(110,138,156,.18)'); q.addColorStop(1, 'rgba(10,14,18,.12)'); g.fillStyle = q; g.beginPath(); g.roundRect(px(a), py(y1, row), px(b) - px(a), py(y0, row) - py(y1, row), 8); g.fill();
    };
    for (const row of [0, 1]) {                 // z grows to the right in both rows; the right flank is mirrored by its UVs
      if (!night) {
        g.save(); g.beginPath(); g.rect(0, ROW * row, AX, ROW); g.clip();
        g.fillStyle = DEEP; g.beginPath(); g.moveTo(0, py(1.32, row)); g.bezierCurveTo(px(-3), py(1.25, row), px(-.5), py(.72, row), px(3.6), py(.62, row)); g.lineTo(px(3.6), py(Y0, row)); g.lineTo(0, py(Y0, row)); g.fill();
        g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.moveTo(0, py(1.4, row)); g.bezierCurveTo(px(-3), py(1.33, row), px(-.5), py(.8, row), px(3.6), py(.7, row)); g.lineTo(px(3.6), py(.655, row)); g.bezierCurveTo(px(-.5), py(.75, row), px(-3), py(1.28, row), 0, py(1.35, row)); g.fill(); g.restore();
        box(-LEN / 2, LEN / 2, Y0, .42, row, 'rgba(30,40,30,.35)');
      }
      box(-5.7, LEN / 2, 1.24, 2.56, row, night ? '#000' : GLASS, 14);
      const drs = row ? [[-.62, .72], [4.5, 5.75]] : [];
      for (const [a, b] of [[-5.55, -4.2], [-4.1, -2.5], [-2.4, -.75], [-.65, .8], [.9, 2.55], [2.65, 4.3], [4.45, 5.85]]) if (!drs.some(([p, q]) => a < q && b > p)) pane(a, b, 1.34, 2.46, row);
      if (!night) { g.strokeStyle = 'rgba(20,40,16,.28)'; g.lineWidth = 2; for (const m of [-4.7, -1.5, 1.4, 4.2]) { g.beginPath(); g.moveTo(px(m), py(1.2, row)); g.lineTo(px(m), py(Y0, row)); g.stroke(); } g.beginPath(); g.moveTo(0, py(2.72, row)); g.lineTo(AX, py(2.72, row)); g.stroke(); }
      for (const [a, b] of drs) { box(a - .04, b + .04, .4, 2.56, row, night ? '#5a4c34' : INK, 6); const m = (a + b) / 2; pane(a + .04, m - .03, .55, 2.44, row); pane(m + .03, b - .04, .55, 2.44, row); }
    }
    // ends: the front fills the left half of the row, the rear the right one
    const ex = (x, r) => (x / (HW * 2) + .5) * AX / 2 + r * AX / 2, eb = (x0, x1, y0, y1, r, c, rad = 0) => { g.fillStyle = c; g.beginPath(); g.roundRect(ex(x0, r), py(y1, 2), ex(x1, r) - ex(x0, r), py(y0, 2) - py(y1, 2), rad); g.fill(); };
    eb(-1.2, 1.2, 1.05, 2.92, 0, night ? '#000' : GLASS, 26); if (!night) { const q = g.createLinearGradient(0, py(2.4, 2), 0, py(1.1, 2)); q.addColorStop(0, 'rgba(178,206,222,.62)'); q.addColorStop(1, 'rgba(40,54,64,.25)'); eb(-1.14, 1.14, 1.12, 2.46, 0, q, 20); eb(-.62, .62, .5, .72, 0, INK, 10); eb(-.3, .3, .42, .52, 0, '#f3f4f4', 3); }
    for (const s of [-1, 1]) { eb(s * .93 - .2, s * .93 + .2, .66, .86, 0, night ? '#fff6dc' : '#f4f7f8', 14); eb(s * 1.02 - .13, s * 1.02 + .13, .72, 1.18, 1, night ? '#c01818' : '#c62a22', 8); }
    eb(-1.05, 1.05, 1.72, 2.5, 1, night ? '#c8a874' : GLASS, 18); if (!night) { eb(-1.27, 1.27, Y0, .62, 1, DEEP); eb(-.75, .75, .75, 1.45, 1, 'rgba(20,40,16,.18)', 8); for (let i = 0; i < 7; i++) eb(-.68, .68, .82 + i * .085, .855 + i * .085, 1, 'rgba(20,40,16,.4)', 2); eb(-.3, .3, .5, .6, 1, '#f3f4f4', 3); }
  });
}
// rounded box lofted along z, with the ends pulled in a little
function shell() {
  const R = .3, ring = []; for (const [cx, cy, a0] of [[HW - R, Y1 - R, 0], [-HW + R, Y1 - R, Math.PI / 2]]) for (let i = 0; i <= 5; i++) { const a = a0 + i / 5 * Math.PI / 2; ring.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]); } ring.unshift([HW, Y0]); ring.push([-HW, Y0]);
  const Z = [[-6, .93, .1], [-5.93, .98, .03], [-5.75, 1, 0], [5.5, 1, 0], [5.78, .985, .02], [5.93, .95, .07], [6, .88, .15]], p = [], uv = [], ix = [], M = ring.length;
  Z.forEach(([z, k, dy]) => ring.forEach(([x, y]) => { p.push(x * k, y > 2 ? y - dy : y, z); uv.push(px(z) / AX, 1 - py(Math.min(y, Y1), x > 0 ? 0 : 1) / (ROW * 3)); }));
  const top = (Y1 - .06); for (let j = 0; j < Z.length - 1; j++) for (let i = 0; i < M - 1; i++) { const a = j * M + i, b = a + M; ix.push(a, a + 1, b, a + 1, b + 1, b); }
  const cap = (j, r, f) => { const o = p.length / 3, z = Z[j][0]; for (let i = 0; i < M; i++) { const x = p[(j * M + i) * 3], y = p[(j * M + i) * 3 + 1]; p.push(x, y, z); uv.push(((x * (r ? -1 : 1) * (f ? 1 : 1)) / (HW * 2) + .5) * .5 + r * .5, 1 - py(Math.max(Y0 + .01, Math.min(top, y)), 2) / (ROW * 3)); } for (let i = 1; i < M - 1; i++) f ? ix.push(o, o + i, o + i + 1) : ix.push(o, o + i + 1, o + i); };
  cap(Z.length - 1, 0, true); cap(0, 1, false);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
function kit() {
  if (K) return K; const std = o => new THREE.MeshStandardMaterial({ envMap: env, envMapIntensity: .4, roughness: .42, ...o });
  K = { shell: shell(), body: std({ map: atlas(false), emissiveMap: atlas(true), emissive: 0xffffff, emissiveIntensity: .1, side: THREE.DoubleSide }), roof: std({ color: 0x86b354, roughness: .8 }), dark: std({ color: 0x23282d, roughness: .85 }), grey: std({ color: 0xdfe3e6, roughness: .6 }), tyre: std({ color: 0x1b1e22, roughness: .95 }), rim: std({ color: 0xc6ccd2, metalness: .5, roughness: .35 }), hall: new THREE.MeshBasicMaterial({ color: 0xb99f70 }), leaf: std({ color: 0x27323a, roughness: .2 }), ray: new THREE.MeshBasicMaterial({ color: 0x3f7a22, opacity: .62, transparent: true, toneMapped: false, depthWrite: false, depthFunc: THREE.GreaterDepth, fog: false }) };
  const w = new THREE.CylinderGeometry(.48, .48, .3, 20).rotateZ(Math.PI / 2), r = new THREE.CylinderGeometry(.27, .22, .32, 10).rotateZ(Math.PI / 2); K.w = w; K.r = r; K.arch = new THREE.CircleGeometry(.62, 28, -.18, Math.PI + .36); return K;
}
const sign = (t, w, h, size) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: canvas(512, Math.round(512 * h / w), (g, W, H) => { g.fillStyle = '#0b0c0e'; g.fillRect(0, 0, W, H); g.fillStyle = '#ffb02e'; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = size; do g.font = `700 ${s}px Figtree,sans-serif`; while (g.measureText(t).width > W - 20 && --s > 12); g.fillText(t, W / 2, H / 2 + 2); }) }));
export const BUS_LEN = LEN;
export function makeBus(line, dest) {
  const k = kit(), g = new THREE.Group(), a = new THREE.Group(), fine = new THREE.Group(), add = (geo, m, x, y, z, p = a) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); p.add(o); return o; }, box = (w, h, d) => new THREE.BoxGeometry(w, h, d); g.add(a); a.add(fine);
  add(k.shell, k.body, 0, 0, 0); add(box(2.2, .05, 11.3), k.roof, 0, Y1 - .005, 0); add(box(2.4, .3, 11.4), k.dark, 0, .42, 0);
  add(box(1.7, .26, 2.5), k.grey, 0, 3.14, 1.4); add(box(1.5, .2, 1.8), k.grey, 0, 3.11, -3.2, fine);
  const wheels = []; for (const z of [3.3, -2.55]) for (const s of [-1, 1]) { { const h = add(k.arch, k.dark, s * (HW + .004), .48, z); h.rotation.y = s * Math.PI / 2; h.castShadow = false; } const w = new THREE.Group(); w.position.set(s * (HW - .125), .48, z); w.add(new THREE.Mesh(k.w, k.tyre), new THREE.Mesh(k.r, k.rim)); a.add(w); wheels.push(w); }
  for (const s of [-1, 1]) { const m = add(box(.1, .42, .24), k.dark, s * 1.46, 2.2, 5.86, fine); m.rotation.y = s * .2; add(box(.26, .05, .05), k.dark, s * 1.36, 2.46, 5.86, fine); }
  const f = sign(`${line}  ${dest}`, 1.9, .3, 58); f.position.set(0, 2.68, 6.01); fine.add(f); const b = sign(line, .62, .24, 170); b.position.set(-.62, 2.66, -6.01); b.rotation.y = Math.PI; fine.add(b); const q = sign(`${line}  ${dest}`, 1.3, .22, 60); q.position.set(-HW - .012, 2.4, 3.55); q.rotation.y = -Math.PI / 2; fine.add(q);
  // doors on the right-hand side (-x when looking along +z)
  const doors = [[.05, 1.34], [5.12, 1.25]].map(([z, w]) => { const hall = add(box(.02, 1.98, w), k.hall, -HW - .004, 1.45, z); hall.visible = false; const L = [-1, 1].map(e => { const o = add(box(.03, 1.98, w / 2 - .03), k.leaf, -HW - .02, 1.45, z + e * w / 4); o.visible = false; return { o, z: z + e * w / 4, e, w }; }); return { hall, L }; });
  a.traverse(o => { if (o.isMesh && o.geometry !== k.arch) { o.castShadow = o.receiveShadow = true; o.renderOrder = 2; } });
  const ray = new THREE.Mesh(k.shell, k.ray); ray.renderOrder = 1; a.add(ray);
  g.userData = { bus: true, a, fine, len: LEN / 2, wheels: [[wheels, 1]], xray: [ray], doors }; return g;
}
export function setBusDoors(g, open) { const u = g.userData; if (u.open === open) return; u.open = open; for (const d of u.doors) { d.hall.visible = open > .01; for (const l of d.L) { l.o.visible = open > .01; l.o.position.z = l.z + l.e * open * l.w * .46; l.o.position.x = -HW - .02 - Math.min(1, open * 5) * .05; } } }
