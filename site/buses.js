// Low-floor bus in the green of the regional network. Units are metres; +z is the driving direction.
import * as THREE from 'three';
import { mergeColored } from './mundo.js';

const LEN = 12, HW = 1.275, Y0 = .32, Y1 = 3.04, GREEN = '#86b84f', DEEP = '#467c2c', LIME = '#a9d36b', GLASS = '#141a20', INK = '#0f1417', RAX = -2.55, FAX = 3.25;
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
let env = null, K = null; export const setBusEnv = e => { env = e; }; let dark = 0; export const setBusNight = v => { dark = v; if (K) K.body.emissiveIntensity = .1 + v * .9; };
// outline: half width and front and rear faces at each height
const half = y => y < .5 ? HW - (.5 - y) * .16 : y < 1.25 ? HW : HW - (y - 1.25) * .034, nose = y => LEN / 2 - (y < .62 ? (.62 - y) * .22 : y < 1.1 ? 0 : .34 * ((y - 1.1) / 1.94) ** 1.25), tail = y => -LEN / 2 + (y < .6 ? (.6 - y) * .3 : y < 1.5 ? 0 : .1 * ((y - 1.5) / 1.54) ** 1.4);

// both flanks and both ends share one atlas: rows are left, right and front + rear. mode: c colour, n lights at night, r roughness
const AX = 2048, ROW = 448, px = m => (m + LEN / 2) / LEN * AX, py = (y, r) => ROW * r + (Y1 - y) / (Y1 - Y0) * ROW;
function atlas(mode) {
  const day = mode === 'c', night = mode === 'n', of = (c, n, r) => day ? c : night ? n : r, SH = '#101010', MT = '#6e6e6e', RG = '#c8c8c8';
  const t = canvas(AX, ROW * 3, g => {
    g.fillStyle = of(GREEN, '#000', MT); g.fillRect(0, 0, AX, ROW * 3);
    const box = (x0, x1, y0, y1, row, c, r = 0) => { g.fillStyle = c; g.beginPath(); g.roundRect(px(x0), py(y1, row), px(x1) - px(x0), py(y0, row) - py(y1, row), r); g.fill(); };
    const pane = (a, b, y0, y1, row, seats = true) => {
      const X = px(a), Y = py(y1, row), w = px(b) - X, h = py(y0, row) - Y; g.save(); g.beginPath(); g.roundRect(X, Y, w, h, 9); g.clip(); g.fillStyle = of('#2a353d', '#ffdfa8', SH); g.fillRect(X, Y, w, h);
      if (mode !== 'r' && seats) for (let x = X + 16; x < X + w - 18; x += 46) { g.fillStyle = of('rgba(12,17,22,.62)', 'rgba(80,60,30,.5)'); g.beginPath(); g.roundRect(x, Y + h - 44, 26, 60, 8); g.fill(); if ((x * 7 | 0) % 5 < 2) { g.beginPath(); g.arc(x + 14, Y + h - 58, 11, 0, 7); g.fill(); } }
      if (day) { const q = g.createLinearGradient(0, Y, 0, Y + h); q.addColorStop(0, 'rgba(196,220,234,.62)'); q.addColorStop(.5, 'rgba(120,148,166,.2)'); q.addColorStop(1, 'rgba(10,14,18,.1)'); g.fillStyle = q; g.fillRect(X, Y, w, h); g.fillStyle = 'rgba(255,255,255,.1)'; g.beginPath(); g.moveTo(X + w * .15, Y + h); g.lineTo(X + w * .15 + h * .5, Y); g.lineTo(X + w * .15 + h * .5 + 38, Y); g.lineTo(X + w * .15 + 38, Y + h); g.fill(); }
      g.restore();
    };
    for (const row of [0, 1]) {                 // z grows to the right in both rows; the right flank is mirrored by its UVs
      if (day) {
        g.save(); g.beginPath(); g.rect(0, ROW * row, AX, ROW); g.clip(); const wave = (d, end) => { g.beginPath(); g.moveTo(0, py(1.36 + d, row)); g.bezierCurveTo(px(-3.4), py(1.3 + d, row), px(-1.2), py(.66 + d, row), px(4.6), py(.5 + d * .5, row)); end(); };
        g.fillStyle = DEEP; wave(0, () => { g.lineTo(px(4.6), py(Y0, row)); g.lineTo(0, py(Y0, row)); g.fill(); }); g.strokeStyle = LIME; g.lineWidth = 11; wave(.045, () => g.stroke()); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 4; wave(.1, () => g.stroke()); g.restore();
        const q = g.createLinearGradient(0, py(2.98, row), 0, py(2.6, row)); q.addColorStop(0, 'rgba(255,255,255,.2)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, py(2.98, row), AX, py(2.6, row) - py(2.98, row));
      }
      box(-LEN / 2, LEN / 2, Y0, .43, row, of('#20262b', '#000', RG));
      box(-5.62, LEN / 2, 1.2, 2.62, row, of(GLASS, '#000', SH), 20); box(5.56, LEN / 2, 1.02, 2.94, row, of(GLASS, '#000', SH), 0);
      const drs = row ? [[-.62, .72], [4.16, 5.4]] : [];
      for (const [a, b] of [[-5.48, -4.2], [-4.13, -2.5], [-2.43, -.75], [-.68, .8], [.87, 2.45], [2.52, 4.08], [4.15, 5.42]]) if (!drs.some(([p, q]) => a < q && b > p)) pane(a, b, 1.3, 2.52, row, b < 5);
      if (day) { g.strokeStyle = 'rgba(16,34,12,.3)'; g.lineWidth = 2; for (const m of [-5.1, -3.5, -1.6, 1.3, 2.3, 4.05]) { g.beginPath(); g.moveTo(px(m), py(1.17, row)); g.lineTo(px(m), py(.44, row)); g.stroke(); } g.beginPath(); g.moveTo(0, py(2.76, row)); g.lineTo(AX, py(2.76, row)); g.stroke(); for (const m of [-4.6, -1, 1.8]) { g.strokeRect(px(m), py(.95, row), 74, 46); } }
      for (const m of [-4.4, -.9, 2.3]) box(m, m + .1, .52, .57, row, of('#f0a13a', '#ff9a2a', SH), 3);
      for (const [a, b] of drs) { box(a - .05, b + .05, .4, 2.62, row, of(INK, '#3b3020', SH), 8); const m = (a + b) / 2; pane(a + .03, m - .025, .52, 2.5, row, false); pane(m + .025, b - .03, .52, 2.5, row, false); if (day) { g.fillStyle = '#e8c64a'; for (const x of [m - .09, m + .06]) g.fillRect(px(x), py(1.7, row), 5, 110); } }
    }
    // ends: the front fills the left half of the row, the rear the right one
    const ex = (x, r) => (x / (HW * 2) + .5) * AX / 2 + r * AX / 2, eb = (x0, x1, y0, y1, r, c, rad = 0) => { g.fillStyle = c; g.beginPath(); g.roundRect(ex(x0, r), py(y1, 2), ex(x1, r) - ex(x0, r), py(y0, 2) - py(y1, 2), rad); g.fill(); };
    eb(-1.3, 1.3, 1.02, 2.94, 0, of(GLASS, '#000', SH), 0);
    if (day) { const q = g.createLinearGradient(0, py(2.5, 2), 0, py(1.1, 2)); q.addColorStop(0, 'rgba(196,220,234,.66)'); q.addColorStop(.6, 'rgba(96,120,136,.34)'); q.addColorStop(1, 'rgba(24,34,42,.3)'); eb(-1.2, 1.2, 1.08, 2.5, 0, q, 22); g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.moveTo(ex(-.75, 0), py(1.1, 2)); g.lineTo(ex(-.2, 0), py(2.5, 2)); g.lineTo(ex(.1, 0), py(2.5, 2)); g.lineTo(ex(-.45, 0), py(1.1, 2)); g.fill(); eb(.32, .86, 1.08, 1.5, 0, 'rgba(12,16,20,.55)', 18); }
    if (night) eb(-1.2, 1.2, 1.5, 2.5, 0, '#6b5533', 20);
    if (day) { eb(-1.3, 1.3, .96, 1.02, 0, LIME); eb(-1.3, 1.3, Y0, .5, 0, '#23292e', 0); eb(-.5, .5, .52, .7, 0, INK, 12); for (let i = 0; i < 3; i++) eb(-.45, .45, .545 + i * .048, .562 + i * .048, 0, '#3b444c', 3); eb(-.27, .27, .38, .48, 0, '#f3f4f4', 4); eb(-.1, .1, .8, .9, 0, 'rgba(255,255,255,.85)', 20); }
    for (const s of [-1, 1]) {
      const c = (x, w) => [s * x - w, s * x + w]; if (mode !== 'r') eb(...c(.79, .24), .62, .92, 0, of('#1b2228', '#000'), 24); for (const x of [.68, .88]) { g.fillStyle = of('#eef6fb', '#fff4d6', SH); g.beginPath(); g.ellipse(ex(s * x, 0), py(.765, 2), 30, 12.5, 0, 0, 7); g.fill(); if (day) { g.fillStyle = '#b9cbd6'; g.beginPath(); g.ellipse(ex(s * x, 0), py(.765, 2), 14, 6, 0, 0, 7); g.fill(); } } eb(...c(.79, .21), .885, .91, 0, of('#ffffff', '#ffffff', SH), 4);
      eb(...c(.93, .13), .72, 1.3, 1, of('#23292e', '#000', SH), 14); for (const [y, k, n] of [[.8, '#c62a22', '#d01818'], [.98, '#e08a2a', '#5a2a00'], [1.16, '#c62a22', '#d01818']]) { g.fillStyle = of(k, n, SH); g.beginPath(); g.ellipse(ex(s * .93, 1), py(y, 2), 28, 11.5, 0, 0, 7); g.fill(); }
    }
    eb(-.98, .98, 1.72, 2.56, 1, of(GLASS, '#c8a874', SH), 20);
    if (day) { const q = g.createLinearGradient(0, py(2.56, 2), 0, py(1.72, 2)); q.addColorStop(0, 'rgba(196,220,234,.5)'); q.addColorStop(1, 'rgba(24,34,42,.1)'); eb(-.92, .92, 1.78, 2.5, 1, q, 16); eb(-1.3, 1.3, Y0, .66, 1, DEEP); eb(-1.3, 1.3, Y0, .45, 1, '#23292e'); eb(-.72, .72, .74, 1.56, 1, 'rgba(16,34,12,.16)', 10); for (let i = 0; i < 9; i++) eb(-.64, .64, .82 + i * .075, .85 + i * .075, 1, 'rgba(16,34,12,.45)', 3); eb(-.27, .27, .5, .6, 1, '#f3f4f4', 4); }
  });
  if (mode === 'r') t.colorSpace = THREE.NoColorSpace; return t;
}
// cross section lofted along the bus; the ends are rounded in plan and lean back
function shell() {
  const R = .24, side = [Y0, .42, .5, .62, .9, 1.1, 1.25, 1.6, 2, 2.4, Y1 - R].map(y => [half(y), y]); for (let i = 1; i <= 6; i++) { const a = i / 6 * Math.PI / 2, w = half(Y1 - R); side.push([w - R + Math.cos(a) * R, Y1 - R + Math.sin(a) * R]); }
  side.push([.5, Y1 + .02], [.0005, Y1 + .03]); const ring = [...side, ...side.slice().reverse().map(([x, y]) => [-x, y])], M = ring.length, p = [], uv = [], ix = [], Z = [], N = 6;
  for (let i = N; i >= 0; i--) Z.push([-1, i / N * Math.PI / 2, .3]); for (const z of [-4, -2, 0, 2, 4]) Z.push([0, z]); for (let i = 0; i <= N; i++) Z.push([1, i / N * Math.PI / 2, .27]);
  for (const [e, a, r] of Z) for (const [x, y] of ring) { let X = x, z = a, h = y; if (e) { const w = half(Math.min(y, Y1 - R)); X = x * (w - r + r * Math.cos(a)) / w; z = e > 0 ? nose(Math.min(y, Y1)) - r + r * Math.sin(a) : tail(Math.min(y, Y1)) + r - r * Math.sin(a); if (y > 2.7) h = y - (1 - Math.cos(a)) * .14 * (y - 2.7) / .34; } p.push(X, h, z); uv.push(px(z) / AX, 1 - py(Math.min(y, Y1 - .09), x > 0 ? 0 : 1) / (ROW * 3)); }
  for (let j = 0; j < Z.length - 1; j++) for (let i = 0; i < M - 1; i++) { const a = j * M + i, b = a + M; ix.push(a, a + 1, b, a + 1, b + 1, b); }
  const cap = (j, r) => { const o = p.length / 3; for (let i = 0; i < M; i++) { const k = (j * M + i) * 3, x = p[k], y = p[k + 1]; p.push(x, y, p[k + 2]); uv.push((x * (r ? -1 : 1) / (HW * 2) + .5) * .5 + r * .5, 1 - py(Math.max(Y0 + .01, Math.min(Y1 - .09, y)), 2) / (ROW * 3)); } for (let i = 0; i < M / 2 - 1; i++) { const a = o + i, b = o + i + 1, c = o + M - 1 - i, d = o + M - 2 - i; r ? ix.push(a, c, b, b, c, d) : ix.push(a, b, c, b, d, c); } }; cap(Z.length - 1, 0); cap(0, 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
const pod = (w, h, d, x, y, z, r = .18, b = .05) => { const s = new THREE.Shape(), a = w / 2 - b, c = d / 2 - b; s.moveTo(-a + r, -c); s.lineTo(a - r, -c); s.quadraticCurveTo(a, -c, a, -c + r); s.lineTo(a, c - r); s.quadraticCurveTo(a, c, a - r, c); s.lineTo(-a + r, c); s.quadraticCurveTo(-a, c, -a, c - r); s.lineTo(-a, -c + r); s.quadraticCurveTo(-a, -c, -a + r, -c); return new THREE.ExtrudeGeometry(s, { depth: h - b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 4 }).rotateX(-Math.PI / 2).translate(x, y, z); };
function kit() {
  if (K) return K; const std = o => new THREE.MeshStandardMaterial({ envMap: env, envMapIntensity: .55, roughness: .42, ...o }), cyl = (r, h, n, x, y, z) => new THREE.CylinderGeometry(r, r, h, n).translate(x, y, z), bx = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), Wh = [.86, .88, .9], Gr = [.3, .33, .36], Dk = [.1, .11, .13], Gn = [.2, .4, .09];
  K = { shell: shell(), body: std({ map: atlas('c'), roughness: 1, roughnessMap: atlas('r'), emissiveMap: atlas('n'), emissive: 0xffffff, emissiveIntensity: .1 + dark * .9, side: THREE.DoubleSide }), vc: std({ vertexColors: true, roughness: .6, side: THREE.DoubleSide }), dark: std({ color: 0x1d2226, roughness: .7, side: THREE.DoubleSide }), tyre: std({ color: 0x34393f, roughness: .9, side: THREE.DoubleSide }), hole: std({ color: 0x0b0d10, roughness: 1 }), hall: new THREE.MeshBasicMaterial({ vertexColors: true }), leaf: std({ color: 0x27323a, roughness: .12 }), ray: new THREE.MeshBasicMaterial({ color: 0x3f7a22, opacity: .62, blending: THREE.CustomBlending, toneMapped: false, depthWrite: false, depthFunc: THREE.GreaterDepth, fog: false }) };
  // the skin opens where a door does, and a lit hall with its step, seats and rails lies behind it
  { const d = K.body.userData.door = { value: new THREE.Vector4(0, 0, 0, 0) }; K.body.onBeforeCompile = s => { s.uniforms.door = d; s.vertexShader = 'varying vec3 vDp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvDp=position;'); s.fragmentShader = 'uniform vec4 door;varying vec3 vDp;\n' + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif(vDp.x<0.&&vDp.y>.5&&vDp.y<2.42&&(abs(vDp.z-door.x)<door.y||abs(vDp.z-door.z)<door.w))discard;'); }; }
  K.room = w => { const a = w / 2 + .02, x0 = -HW + .03, x1 = .35, W = x1 - x0, m = (x0 + x1) / 2, Fl = [.42, .45, .49], Wl = [.74, .77, .8], Sd = [.6, .64, .68], Ce = [.86, .88, .9], Ye = [.86, .72, .22], Se = [.24, .42, .2], Sh = [.3, .5, .25]; return mergeColored([
    [bx(W, .02, w, m, .56, 0), Fl], [bx(.09, .03, w, x0 + .05, .57, 0), Ye], [bx(.02, 1.96, w, x1, 1.5, 0), Wl], [bx(.03, .72, w - .1, x1 - .02, 1.85, 0), [.5, .58, .65]], [bx(W, 1.96, .02, m, 1.5, -a), Sd], [bx(W, 1.96, .02, m, 1.5, a), Sd], [bx(W, .02, w, m, 2.45, 0), Ce], [bx(W * .7, .03, .1, m, 2.42, 0), [1, 1, .97]],
    ...[-.3, .3].flatMap(z => [[bx(.42, .1, .44, x1 - .3, 1.02, z), Se], [bx(.09, .62, .44, x1 - .1, 1.34, z), Sh], [bx(.06, .44, .3, x1 - .3, .78, z), Sd]]), [cyl(.022, 1.88, 8, x0 + .42, 1.5, w * .3), Ye], [bx(.03, .03, w * .5, x0 + .42, 1.3, w * .06), Ye]]); };
  // roof plant: air conditioning with its fans, a long cover and a hatch
  K.top = mergeColored([[pod(1.86, .24, 2.7, 0, Y1 - .01, 1.5), Wh], ...[.8, 1.5, 2.2].flatMap(z => [[cyl(.27, .03, 18, 0, Y1 + .245, z), Gr], [cyl(.09, .05, 10, 0, Y1 + .25, z), Dk]]), [pod(1.6, .17, 3.1, 0, Y1 - .01, -2.9), Wh], ...[-.5, 0, .5].map(x => [bx(.04, .02, 2.7, x, Y1 + .17, -2.9), Gr]), [pod(.8, .08, .8, 0, Y1 - .01, -.5, .1, .03), Gr], [pod(.5, .1, .35, .4, Y1 - .01, 4.1, .08, .03), Wh], [cyl(.012, .34, 5, -.35, Y1 + .16, 4.2), Dk]]);
  // mirrors hang from the front corners, wipers rest on the glass
  const M = []; for (const s of [-1, 1]) M.push([bx(.05, .05, .42, 0, 0, .1).rotateY(s * .75).translate(s * 1.12, 2.62, 5.78), Dk], [pod(.2, .46, .16, 0, 0, 0, .06, .03).translate(s * 1.33, 2.12, 6.02), Dk], [pod(.16, .2, .12, 0, 0, 0, .05, .02).translate(s * 1.33, 1.86, 6.02), Dk], [bx(.035, .035, .16, s * 1.33, 2.6, 6), Dk]);
  for (const s of [-1, 1]) M.push([bx(.9, .025, .025, .42, 0, 0).rotateZ(s > 0 ? .16 : .16).rotateX(-.18).translate(s > 0 ? .08 : -.92, 1.12, 6.02), Dk]); K.face = mergeColored(M);
  const w = new THREE.LatheGeometry([[.29, -.14], [.42, -.15], [.475, -.12], [.49, -.06], [.49, .06], [.475, .12], [.42, .15], [.29, .14]].map(v => new THREE.Vector2(...v)), 28).rotateZ(Math.PI / 2); K.w = w;
  // a dished rim: bright lip, deeper disc, hub and a ring of bolts
  const r = [], turn = g => g.rotateZ(Math.PI / 2), dish = (P, c, s) => r.push([turn(new THREE.LatheGeometry(P.map(([a, x]) => new THREE.Vector2(a, -s * x)), 32)), c]);
  for (const s of [-1, 1]) { dish([[.3, .11], [.3, .145], [.268, .142], [.258, .12]], [.86, .88, .9], s); dish([[.258, .12], [.2, .076], [.125, .078]], [.6, .63, .67], s); dish([[.125, .078], [.115, .118], [.08, .132], [.001, .134]], [.78, .8, .83], s); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; r.push([turn(new THREE.CylinderGeometry(.017, .017, .03, 6)).translate(s * .088, Math.cos(a) * .163, Math.sin(a) * .163), [.9, .92, .94]]); } }
  K.r = mergeColored(r);
  // soft contact shade, there even when real shadows are off
  K.pool = new THREE.PlaneGeometry(4.2, 14).rotateX(-Math.PI / 2); K.poolm = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -20, map: canvas(84, 280, (g, w, h) => { g.shadowColor = 'rgba(38,50,70,.55)'; g.shadowBlur = 20; g.shadowOffsetX = 1000; g.fillRect(17 - 1000, 20, w - 34, h - 40); }) });
  K.arch = new THREE.CircleGeometry(.6, 30, -.2, Math.PI + .4); K.lip = new THREE.TorusGeometry(.6, .028, 6, 30, Math.PI + .36).rotateZ(-.18); K.lipm = std({ color: 0x2c4f1c, roughness: .6 }); return K;
}
const sign = (t, w, h, size) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: canvas(512, Math.round(512 * h / w), (g, W, H) => { g.fillStyle = '#0b0c0e'; g.fillRect(0, 0, W, H); g.fillStyle = '#ffb02e'; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = size; do g.font = `700 ${s}px Figtree,sans-serif`; while (g.measureText(t).width > W - 20 && --s > 12); g.fillText(t, W / 2, H / 2 + 2); }) }));
export const BUS_LEN = LEN;
export function makeBus(line, dest) {
  const k = kit(), g = new THREE.Group(), a = new THREE.Group(), fine = new THREE.Group(), add = (geo, m, x, y, z, p = a) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); p.add(o); return o; }, box = (w, h, d) => new THREE.BoxGeometry(w, h, d); g.add(a); a.add(fine);
  add(k.shell, k.body, 0, 0, 0); add(k.top, k.vc, 0, 0, 0); add(k.face, k.vc, 0, 0, 0, fine); add(box(2.36, .26, 11.3), k.dark, 0, .4, 0);
  const wheels = []; for (const z of [FAX, RAX]) for (const s of [-1, 1]) { for (const [G, m] of [[k.arch, k.hole], [k.lip, k.lipm]]) { const h = add(G, m, s * (HW + .003), .49, z, m === k.hole ? a : fine); h.rotation.y = s * Math.PI / 2; h.castShadow = false; } const w = new THREE.Group(); w.position.set(s * (HW - .055), .49, z); w.add(new THREE.Mesh(k.w, k.tyre), new THREE.Mesh(k.r, k.vc)); a.add(w); wheels.push(w); }
  const f = sign(`${line}  ${dest}`, 1.95, .29, 58); f.position.set(0, 2.72, nose(2.72) + .012); f.rotation.x = -.2; fine.add(f); const b = sign(line, .62, .22, 170); b.position.set(-.62, 2.72, tail(2.72) - .02); b.rotation.set(0, Math.PI, 0); fine.add(b); const q = sign(`${line}  ${dest}`, 1.3, .2, 60); q.position.set(-half(2.4) - .012, 2.42, 3.3); q.rotation.y = -Math.PI / 2; fine.add(q);
  // doors on the right-hand side (-x when looking along +z)
  const doors = [[.05, 1.34], [4.78, 1.24]].map(([z, w]) => { const hall = add(k['r' + w] ||= k.room(w), k.hall, 0, 0, z); hall.visible = false; const L = [-1, 1].map(e => { const o = add(k['l' + w + e] ||= mergeColored([[box(.035, 1.98, w / 2 - .01), [.16, .19, .22]], [box(.045, 1.74, w / 2 - .11), [.36, .45, .52]], [box(.07, .62, .035).translate(-.02, -.1, -e * (w / 4 - .1)), [.86, .72, .22]]]), k.vc, -HW - .02, 1.46, z + e * w / 4); o.rotation.z = -.034; o.visible = false; return { o, z: z + e * w / 4, e, w }; }); return { hall, L }; });
  a.traverse(o => { if (o.isMesh && o.geometry !== k.arch) { o.castShadow = o.receiveShadow = true; o.renderOrder = 2; } });
  fine.traverse(o => { o.castShadow = false; }); const body = a.children.find(o => o.geometry === k.shell), mid = a.children.filter(o => o !== fine && o !== body && o.geometry !== k.top && !doors.some(d => d.hall === o || d.L.some(l => l.o === o)));
  body.onBeforeRender = (R, S, C, G, m) => { const o = g.userData.open || 0; m.userData.door.value.set(doors[0].hall.position.z, o > .01 ? o * .67 * .9 : 0, doors[1].hall.position.z, o > .01 ? o * .62 * .9 : 0); m.uniformsNeedUpdate = true; };
  { const o = add(k.pool, k.poolm, 0, .07, 0); o.renderOrder = 0; }
  const ray = new THREE.Mesh(k.shell, k.ray); ray.renderOrder = 1; a.add(ray);
  g.userData = { bus: true, a, fine, body, mid, len: LEN / 2, wheels: [[wheels, 1]], xray: [ray], doors }; return g;
}
export function setBusDoors(g, open) { const u = g.userData; if (u.open === open) return; u.open = open; for (const d of u.doors) { d.hall.visible = open > .01; for (const l of d.L) { l.o.visible = open > .01; l.o.position.z = l.z + l.e * open * l.w * .46; l.o.position.x = -HW - .02 - Math.min(1, open * 5) * .05; } } }
