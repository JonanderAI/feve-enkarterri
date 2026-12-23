// Terrain, buildings, forest and railway. World axes: x east, y up, z south (metres).
import * as THREE from 'three';
// road widths: track, service, street, road, main road, one carriageway of a motorway, slip road
const RW = [1.6, 3.4, 5.6, 7, 8.4, 9.4, 5.8];

export const W = 2048;
export const RELIEF = 1.5;                       // heights are drawn taller than they are, so the valleys read from far away
const PAL = {
  gris: { plain: true, land: '#dadfe5', urban: '#dadfe5', water: '#a9c9e2', road: '#ffffff', big: '#ffffff', casing: '#98a4b5', path: '#b4bdc9', dash: '#a3adbb', bank: '#8fb0cb', wall: ['#f6f5f2', '#f1f0ed', '#f9f8f6'], shed: ['#efeeeb'], flat: ['#fbfaf8', '#f5f4f1'], tile: ['#e9e6e1', '#e3e1dd', '#eeebe6'], wood: '#d6dcdb', tree: (k, r) => [.36 + r() * .06, .07 + r() * .05, .77 + r() * .09] },
};
const mobile = matchMedia('(max-width: 820px), (pointer: coarse)').matches;
const Q = mobile ? { near: 1024, mid: 512, nearR: 1900, midR: 5200, bldR: 3300 }
  : { near: 2048, mid: 1024, nearR: 2100, midR: 7000, bldR: 5200 };

const cum = a => { let s = 0; return a.map(v => s += v); };
const rnd = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// Excavation over whatever runs below ground. `cut` is its centre, radius and on/off in world metres, `cutD` the direction
// of the track: a loose shape, longer along the line. Under 1 is inside. `rim` is the same outline for the walls.
const HOLE = `uniform vec4 cut;uniform vec2 cutD;
float hole(vec2 p){p-=cut.xy;p=vec2(dot(p,cutD)/1.3,p.y*cutD.x-p.x*cutD.y);float a=atan(p.y,p.x);return length(p)/(cut.z*(1.+.07*sin(a*2.+1.)+.06*sin(a*3.+2.2)+.035*sin(a*5.+.6)+.015*sin(a*11.)));}
float grain(){return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));}
`, rim = a => 1 + .07 * Math.sin(a * 2 + 1) + .06 * Math.sin(a * 3 + 2.2) + .035 * Math.sin(a * 5 + .6) + .015 * Math.sin(a * 11);
export class World {
  constructor(scene, data) {
    Object.assign(this, { scene, map: data.mapa, bld: data.edificios });
    const t = data.terreno;
    this.x0 = t.x0; this.y0 = t.y0; this.nx = t.nx; this.ny = t.ny;
    this.via = data.via; const up = a => cum(a).map(v => v * RELIEF); this.coarse = t.c.map(up); this.wet = {}; this.mask = t.m.map(cum); this.style = 'gris'; this.fogMix = { value: new THREE.Color() };
    this.U = { fm: this.fogMix, hi: { value: null }, hiR: { value: new THREE.Vector4(0, 0, 1, 0) }, cut: { value: new THREE.Vector4(0, 0, 0, 0) }, cutD: { value: new THREE.Vector2(1, 0) }, uT: { value: 0 } };
    this.makeFloor();
    this.fine = {}; for (const k in t.f) this.fine[k] = up(t.f[k]);
    this.tiles = [];
    this.group = new THREE.Group(); scene.add(this.group);
    for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++) {
      const x = this.x0 + i, y = this.y0 + j;
      this.tiles.push({ x, y, k: x + ',' + y, cx: (x + .5) * W, cz: (y + .5) * W, lvl: -1 });
    }
    this.mats = this.materials();
  }
  // everything around the detailed map: one coarse relief with the sea, so the land never ends in white
  makeFar(d) {
    const n = d.h.length, S = d.s, p = new Float32Array(n * n * 3), c = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), ix = [], H = d.h.map(r => cum(r)), land = new THREE.Color(PAL[this.style].land), sea = new THREE.Color('#b4d2e8');
    const X0 = this.x0 * W, X1 = (this.x0 + this.nx) * W, Z0 = this.y0 * W, Z1 = (this.y0 + this.ny) * W;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = d.x + i * S, z = d.z + j * S, k = j * n + i, o = k * 3, wet = H[j][i] === 0, y = wet ? -3 : H[j][i] * RELIEF, inn = Math.min(x - X0, X1 - x, z - Z0, Z1 - z), t = wet ? sea : land;
      p[o] = x; p[o + 1] = inn > 0 ? y - Math.min(300, 45 + inn * .3) : y; p[o + 2] = z; c[o] = t.r; c[o + 1] = t.g; c[o + 2] = t.b; uv[k * 2] = i / (n - 1); uv[k * 2 + 1] = 1 - j / (n - 1);
    }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; ix.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
    const nm = new THREE.TextureLoader().load('data/lejos.jpg'); nm.anisotropy = 8;
    // shaded with the same recipe as the detailed ground, from a finer normal map
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, normalMap: nm, normalMapType: THREE.ObjectSpaceNormalMap }); m.onBeforeCompile = s => {
      s.vertexShader = 'varying float vY;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvY=position.y;');
      s.fragmentShader = 'varying float vY;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
if(vColor.b-vColor.r<.2){vec3 nw=normalize(texture2D(normalMap,vNormalMapUv).xyz*2.-1.);float sh=dot(nw,normalize(vec3(-.62,.62,.42)))-.638;diffuseColor.rgb*=clamp(1.+sh*.3,.82,1.14)*(1.-(1.-nw.y)*.2);diffuseColor.rgb*=mix(vec3(.94,.96,.99),vec3(1.09,1.075,1.05),smoothstep(30.,820.,vY));}`)
        .replace('#include <opaque_fragment>', 'outgoingLight=mix(outgoingLight,diffuseColor.rgb*1.2,.38);\n#include <opaque_fragment>'); };
    const o = this.far = new THREE.Mesh(g, m); o.frustumCulled = false; this.scene.add(o); const l = new THREE.Color(PAL[this.style].land); this.U.edge = { value: new THREE.Vector4(X0, Z0, X1, Z1) }; this.U.land = { value: l };
  }
  // 1 inside the navigable zone, near 0 outside it
  zone(x, z) {
    const u = x / 128 - this.x0 * 16, v = z / 128 - this.y0 * 16; if (u < 0 || v < 0 || u >= this.nx * 16 || v >= this.ny * 16) return 0;
    const a = u | 0, b = v | 0, p = u - a, q = v - b, r = this.mask[b], s = this.mask[b + 1];
    return ((r[a] * (1 - p) + r[a + 1] * p) * (1 - q) + (s[a] * (1 - p) + s[a + 1] * p) * q) / 99;
  }
  // the ground opens; a building standing on the opening fades out whole and comes back, never sliced
  lens(m, extra) {
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.U); if (!extra) { s.uniforms.born = { value: 1 }; m.userData.born = s.uniforms.born; }
      s.vertexShader = (extra ? '' : HOLE.split('float grain')[0] + 'attribute vec2 bc;varying float vF;\n') + 'varying vec3 vWp;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;' + (extra ? '' : 'vF=cut.w>.5?1.-smoothstep(1.,1.22,hole((modelMatrix*vec4(bc.x,0.,bc.y,1.)).xz)):0.;'));
      s.fragmentShader = (extra ? HOLE : 'varying float vF;uniform float born;\n' + HOLE) + 'uniform float uT;varying vec3 vWp;\n' + s.fragmentShader.replace('#include <map_fragment>', (extra ? 'if(cut.w>.5&&hole(vWp.xz)<1.)discard;' : 'if(max(vF,1.-born)>grain()*.98+.01)discard;') + '\n#include <map_fragment>');
      extra?.(s);
    };
    m.customProgramCacheKey = () => (extra ? 'ground' : 'solid'); return m;
  }
  makeFloor() {
    const n = 112, K = 7, c = [], ix = []; this.pn = n; this.pk = K;
    for (let r = 0; r < K; r++) for (let i = 0; i <= n; i++) { const t = r / (K - 1), a = i / n * Math.PI * 2, l = .9 + .13 * Math.cos(a - 2.2) + (r & 1 ? .035 : -.02), v = (.9 - .4 * t ** .8) * l; c.push(v * .95, v * .985, v * 1.06); }
    for (let r = 0; r < K - 1; r++) for (let i = 0; i < n; i++) { const a = r * (n + 1) + i, b = a + n + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); } const o = K * (n + 1); c.push(.44, .47, .53); for (let i = 0; i < n; i++) ix.push(o, (K - 1) * (n + 1) + i, (K - 1) * (n + 1) + i + 1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((o + 1) * 3), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c.map(v => v ** 1.7), 3)); g.setIndex(ix); this.floor = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })); this.floor.frustumCulled = false; this.floor.visible = false; this.scene.add(this.floor);
    const sh = new THREE.Shape(); sh.moveTo(-5.4, -1.6); sh.lineTo(5.4, -1.6); sh.lineTo(5, 5.6); sh.quadraticCurveTo(0, 9.4, -5, 5.6); const o2 = new THREE.Path(); o2.moveTo(-2.45, -1.5); o2.lineTo(-2.45, 3.4); o2.absarc(0, 3.4, 2.45, Math.PI, 0, true); o2.lineTo(2.45, -1.5); sh.holes.push(o2);
    const eg = new THREE.ExtrudeGeometry(sh, { depth: 5.5, bevelEnabled: false, curveSegments: 14 }), em = new THREE.MeshStandardMaterial({ color: 0xdfe3e8, roughness: .9 }), dk = new THREE.MeshBasicMaterial({ color: 0x15181d, side: THREE.DoubleSide }); this.mouths = [0, 1].map(() => { const g = new THREE.Group(), b = new THREE.Mesh(new THREE.PlaneGeometry(5, 7.6).translate(0, 2.2, 5), dk); g.add(new THREE.Mesh(eg, em), b); g.visible = false; this.scene.add(g); return g; });
  }
  // x, z, y of the track, radius at the bottom, direction. Returns nothing; r = 0 closes it
  dig(x, z, y, r, yaw) {
    const on = r > 1, f = this.floor; f.visible = on; for (const m of this.mouths) m.visible = on; if (!on) { this.U.cut.value.w = 0; return; }
    const top = r + Math.max(0, Math.min(110, this.h(x, z) - y)) * .5, dx = Math.sin(yaw), dz = Math.cos(yaw), p = f.geometry.attributes.position, n = this.pn, K = this.pk, q = (a, R) => { const k = R * rim(a), u = Math.cos(a) * k * 1.3, v = Math.sin(a) * k; return [x + dx * u - dz * v, z + dz * u + dx * v]; };
    this.U.cut.value.set(x, z, top, 1); this.U.cutD.value.set(dx, dz); this.hole = { x, z, top, y };
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, [X, Z] = q(a, top + .25), h = Math.max(this.h(X, Z) + .12, y); for (let k = 0; k < K; k++) { const t = k / (K - 1), R = top + (r - top) * t ** .8 + (k && k < K - 1 ? (k & 1 ? .5 : -.35) : 0), [u, v] = k ? q(a, R) : [X, Z]; p.setXYZ(k * (n + 1) + i, u, h + (y - 1.7 - h) * t, v); } } p.setXYZ(K * (n + 1), x, y - 1.7, z); p.needsUpdate = true;
  }
  // a tunnel only counts where the hill really covers it; near its mouths the line runs in a cutting instead
  cuttings(tracks) {
    for (const p of tracks) { const n = p.length, g = p.map(q => q[3] === 1 ? this.h0(q[0], q[1]) - q[2] : -9); for (let i = 0; i < n; i++) { if (p[i][3] !== 1) continue; let j = i; while (j < n && p[j][3] === 1) j++; let a = i, b = j - 1; while (a <= b && g[a] < 7) a++; while (b >= a && g[b] < 7) b--; if (b - a < 4) { a = j; b = j - 1; } for (let k = i; k < j; k++) if (k < a || k > b) p[k][3] = 0; i = j - 1; } }
    // open-air points by tile: the ground is graded to them
    this.grade = {}; for (const p of [...tracks, ...this.via.x]) for (const q of p) if (!q[3]) for (const i of new Set([Math.floor((q[0] - 26) / W), Math.floor((q[0] + 26) / W)])) for (const j of new Set([Math.floor((q[1] - 26) / W), Math.floor((q[1] + 26) / W)])) (this.grade[i + ',' + j] ||= []).push(q);
  }
  h(x, z) { return this.h0(x, z) + this.lift(x, z) - this.carve(x, z); }
  // every road level at a point, heading along dx, dz: [height, misfit, in a tunnel]. The ground is always one of them
  levels(x, z, dx = 0, dz = 0) {
    const i = Math.floor(x / 16), j = Math.floor(z / 16), c = this.carve(x, z), h = this.h(x, z), o = []; let g = h, near = 0;
    if (c >= .15) { g = h + c; for (const q of this.via.c) for (let n = 1; n < q.length; n += 2) if (Math.abs(q[n] - x) < 18 && Math.abs(q[n + 1] - z) < 18) g = h; }
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of this.decks?.[(i + a) + ',' + (j + b)] || []) { const e = Math.hypot(q[0] - x, q[1] - z); if (e > q[3] + 2.5 || (dx || dz) && Math.abs(q[4] * dx + q[5] * dz) < .8) continue; const s = o.find(v => Math.abs(v[0] - q[2]) < .8); if (!s) o.push([q[2], e, q[6] === 2]); else if (e < s[1]) { s[0] = q[2]; s[1] = e; s[2] = q[6] === 2; } if (e < 4) near = 6; }
    for (const [X, Z, end, top, fx, fz] of this.ramps || []) { const u = (x - X) * fx + (z - Z) * fz, w = Math.abs((x - X) * fz - (z - Z) * fx); if (Math.abs(u) < end && w < 7) g = Math.max(top(u), h); }
    o.push([g, near, false]); return o;
  }
  roadY(x, z, dx, dz) { return this.levels(x, z, dx, dz).reduce((a, b) => b[1] < a[1] ? b : a)[0]; }
  // earthworks: near the line the ground meets the foot of the ballast, and eases back to the real relief further out
  lift(x, z) {
    const i = Math.floor(x / W), j = Math.floor(z / W), k = i + ',' + j; if (!this.fine[k]) return 0; const m = (this.up ||= {})[k] ??= this.liftGrid(i, j, k); if (!m) return 0;
    const u = Math.max(0, Math.min((x - i * W) / 8, 255.999)), v = Math.max(0, Math.min((z - j * W) / 8, 255.999)), a = u | 0, b = v | 0, p = u - a, q = v - b, o = b * 257 + a; return (m[o] * (1 - p) + m[o + 1] * p) * (1 - q) + (m[o + 257] * (1 - p) + m[o + 258] * p) * q;
  }
  liftGrid(i, j, k) {
    const L = this.grade?.[k]; if (!L) return false; const o = new Float32Array(257 * 257), w = new Float32Array(257 * 257), ox = i * W, oz = j * W;
    for (const [x, z, y] of L) { const u = (x - ox) / 8, v = (z - oz) / 8; for (let b = Math.max(0, Math.ceil(v - 3.2)); b <= Math.min(256, v + 3.2); b++) for (let a = Math.max(0, Math.ceil(u - 3.2)); a <= Math.min(256, u + 3.2); a++) { const d = Math.hypot(a - u, b - v) * 8, t = Math.min(1, Math.max(0, (26 - d) / 15)), f = t * t * (3 - 2 * t) + (d < 11 ? (11 - d) * .01 : 0), n = b * 257 + a; const g = (y - .62 - this.h0(ox + a * 8, oz + b * 8)) * Math.min(1, f); if (d < 13 && w[n] >= .8 ? g < o[n] : f > w[n]) { w[n] = Math.max(w[n], f); o[n] = g; } } }
    return o;
  }
  // depth of river beds and road underpasses, from an 8 m mask per tile
  carve(x, z) {
    const i = Math.floor(x / W), j = Math.floor(z / W), k = i + ',' + j; if (!this.fine[k]) return 0; const m = this.wet[k] ??= this.wetMask(i, j); if (!m) return 0;
    const u = Math.max(0, Math.min((x - i * W) / 8 - .5, 254.999)), v = Math.max(0, Math.min((z - j * W) / 8 - .5, 254.999)), a = u | 0, b = v | 0, p = u - a, q = v - b, o = b * 256 + a;
    return ((m[o] * (1 - p) + m[o + 1] * p) * (1 - q) + (m[o + 256] * (1 - p) + m[o + 257] * p) * q) / 255 * 9.2;
  }
  wetMask(i, j) {
    const m = this.map[i + ',' + j] || {}, big = (m.v || []).filter(q => q[0] > 1), ox = i * W, oz = j * W, inT = (x, z) => x > ox - 90 && z > oz - 90 && x < ox + W + 90 && z < oz + W + 90, cuts = this.via.c.filter(c => inT(c[1], c[2])); if (!(m.w || []).length && !big.length && !cuts.length) return false;
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); g.scale(1 / 8, 1 / 8); g.lineCap = g.lineJoin = 'round';
    const path = (q, a, dx = 0, dz = 0) => { g.beginPath(); for (let n = a; n < q.length - 1; n += 2) n > a ? g.lineTo(q[n] - dx, q[n + 1] - dz) : g.moveTo(q[n] - dx, q[n + 1] - dz); };
    for (const [w, v] of [[30, 25], [22, 63], [15, 100], [9, 128]]) {
      g.strokeStyle = g.fillStyle = `rgb(${v},${v},${v})`; g.lineWidth = w; for (const rings of m.w || []) for (const q of rings) { path(q, 0); g.closePath(); g.stroke(); }
      g.lineWidth = 8 + w; for (const q of big) { path(q, 1); g.stroke(); }
      for (const q of cuts) { const n = (q.length - 1) / 2, t = Math.round(n * (.1 + .3 * v / 128)); g.lineWidth = q[0] + w * .7; path(q.slice(0, 1 + (n - t) * 2), 1 + t * 2, ox, oz); g.stroke(); }
    }
    g.fillStyle = '#808080'; for (const rings of m.w || []) { g.beginPath(); for (const q of rings) { for (let n = 0; n < q.length; n += 2) n ? g.lineTo(q[n], q[n + 1]) : g.moveTo(q[n], q[n + 1]); g.closePath(); } g.fill('evenodd'); }
    g.strokeStyle = '#000'; g.lineWidth = 17; g.lineCap = 'butt';            // the railway keeps its embankment, and so do the roads that run along a bank
    for (const q of this.via.k || []) { g.lineWidth = q[0] + 7; path(q, 1, ox, oz); g.stroke(); } g.lineWidth = 17;
    for (const T of [this.via.B.p, this.via.S.p, ...this.via.x]) { g.beginPath(); let on = false; for (const p of T) { if (p[3] || !inT(p[0], p[1])) { on = false; continue; } on ? g.lineTo(p[0] - ox, p[1] - oz) : g.moveTo(p[0] - ox, p[1] - oz); on = true; } g.stroke(); }
    const d = g.getImageData(0, 0, 256, 256).data, o = new Uint8Array(65536); for (let n = 0; n < 65536; n++) o[n] = d[n * 4]; return o;
  }
  h0(x, z) {
    const i = Math.floor(x / W), j = Math.floor(z / W), f = this.fine[i + ',' + j];
    if (f) {
      const u = Math.min((x - i * W) / 32, 63.999), v = Math.min((z - j * W) / 32, 63.999), a = u | 0, b = v | 0, p = u - a, q = v - b, o = b * 65 + a;
      return ((f[o] * (1 - p) + f[o + 1] * p) * (1 - q) + (f[o + 65] * (1 - p) + f[o + 66] * p) * q) / 4;
    }
    const u = Math.max(0, Math.min(x / 128 - this.x0 * 16, this.nx * 16 - .001)), v = Math.max(0, Math.min(z / 128 - this.y0 * 16, this.ny * 16 - .001));
    const a = u | 0, b = v | 0, p = u - a, q = v - b, r = this.coarse[b], s = this.coarse[b + 1];
    return (r[a] * (1 - p) + r[a + 1] * p) * (1 - q) + (s[a] * (1 - p) + s[a + 1] * p) * q;
  }
  materials() {
    const std = o => new THREE.MeshStandardMaterial({ roughness: .92, metalness: 0, ...o });
    return {
      wall: this.lens(std({ vertexColors: true, side: THREE.DoubleSide })), roof: this.lens(std({ vertexColors: true, side: THREE.DoubleSide })),
      deck: std({ color: 0xffffff, side: THREE.DoubleSide }), plate: std({ color: 0xaab3bf }), sig: std({ color: 0xc8323c }), stone: std({ color: 0xb9b2a5, side: THREE.DoubleSide }), dark: std({ color: 0x3b4044 }), platform: std({ color: 0xc7bcb0 }), edge: std({ color: 0xe6b24a }),
      ballast: std({ color: 0x8d8780, side: THREE.DoubleSide }), rail: std({ color: 0x8b8f92, roughness: .35, metalness: .6, side: THREE.DoubleSide }),
      lampGlow: new THREE.PointsMaterial({ size: 7, map: (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), q = g.createRadialGradient(16, 16, 0, 16, 16, 16); q.addColorStop(0, 'rgba(255,240,200,1)'); q.addColorStop(.3, 'rgba(255,196,110,.5)'); q.addColorStop(1, 'rgba(255,170,80,0)'); g.fillStyle = q; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })(), transparent: true, opacity: .85, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }),
      glass: std({ color: 0xbfd6e2, transparent: true, opacity: .38, roughness: .1 }), pole: std({ color: 0x9aa3a5 }), wire: new THREE.LineBasicMaterial({ color: 0x5a6265, transparent: true, opacity: .7 })
    };
  }
  paint(t, res) {
    const c = document.createElement('canvas'); c.width = c.height = res;
    const g = c.getContext('2d'); g.scale(res / W, res / W); this.draw(g, t, res); return c;
  }
  // sharp ground around the point being watched, blended over the tile textures
  sharpen(x, z, on) {
    const S = mobile ? 560 : 680, N = mobile ? 2048 : 3072, u = this.U.hiR.value; if (!on) { u.w = 0; return; }
    const same = this.hiK === this.style; if (u.w && same && Math.hypot(x - u.x - S / 2, z - u.y - S / 2) < 110) return;
    if (!this.hc) { this.hc = document.createElement('canvas'); this.hc.width = this.hc.height = N; const t = this.U.hi.value = new THREE.CanvasTexture(this.hc); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; }
    const g = this.hc.getContext('2d'), x0 = x - S / 2, z0 = z - S / 2, k = N / S; this.hiK = this.style; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, N, N);
    for (const t of this.tiles) { const X = t.x * W - x0, Z = t.y * W - z0; if (X > S || Z > S || X + W < 0 || Z + W < 0) continue; g.save(); g.setTransform(k, 0, 0, k, X * k, Z * k); g.beginPath(); g.rect(0, 0, W, W); g.clip(); this.draw(g, t, 6000); g.restore(); }
    u.set(x0, z0, S, 1); this.U.hi.value.needsUpdate = true;
  }
  draw(g, t, res) {
    const s = res / W, m = this.map[t.k] || {}, r = rnd(t.x * 73 + t.y * 991), P = PAL[this.style];
    g.fillStyle = P.land; g.fillRect(0, 0, W, W);
    if (!P.plain) for (let i = 0; i < 46; i++) {               // meadow patches
      g.fillStyle = P.patch[i & 3]; g.globalAlpha = .32;
      const x = r() * W, y = r() * W, w = 60 + r() * 200, h = 50 + r() * 150, a = r() * 3;
      g.save(); g.translate(x, y); g.rotate(a); g.fillRect(-w / 2, -h / 2, w, h); g.restore();
    }
    g.globalAlpha = 1;
    const poly = (ps, col) => { g.fillStyle = col; for (const rings of ps || []) { g.beginPath(); for (const q of rings) { for (let i = 0; i < q.length; i += 2) i ? g.lineTo(q[i], q[i + 1]) : g.moveTo(q[i], q[i + 1]); g.closePath(); } g.fill('evenodd'); } };
    if (P.use) {
      const hatch = [null, 7, null, null, null, null];
      for (const q of m.l || []) {
        const [k, ...rings] = q; g.save(); g.beginPath(); for (const p of rings) { for (let i = 0; i < p.length; i += 2) i ? g.lineTo(p[i], p[i + 1]) : g.moveTo(p[i], p[i + 1]); g.closePath(); }
        g.globalAlpha = k > 2 ? .55 : .8; g.fillStyle = P.use[k]; g.fill('evenodd');
        if (hatch[k] && res > 600) { g.clip('evenodd'); g.globalAlpha = .28; g.strokeStyle = '#8d8450'; g.lineWidth = 1.6; const a = r() * 3, cx = rings[0][0], cy = rings[0][1]; g.translate(cx, cy); g.rotate(a); g.beginPath(); for (let i = -60; i < 60; i++) { g.moveTo(-420, i * hatch[k]); g.lineTo(420, i * hatch[k]); } g.stroke(); }
        g.restore();
      }
    }
    poly(m.f, P.wood);
    const trace = q => { const n = q.length; g.beginPath(); g.moveTo(q[1], q[2]); if (n < 6) { g.lineTo(q[3], q[4]); return; } for (let i = 3; i < n - 3; i += 2) g.quadraticCurveTo(q[i], q[i + 1], i + 4 >= n ? q[i + 2] : (q[i] + q[i + 2]) / 2, i + 4 >= n ? q[i + 3] : (q[i + 1] + q[i + 3]) / 2); }, len = q => { let l = 0; for (let i = 3; i < q.length; i += 2) l += Math.hypot(q[i] - q[i - 2], q[i + 1] - q[i - 1]); return l; };
    const line = (q, w, col) => { if (q.length < 5) return; g.strokeStyle = col; g.lineWidth = w; trace(q); g.stroke(); };
    g.lineCap = g.lineJoin = 'round';
    for (const q of this.bld[t.k] || []) {        // urban ground around buildings
      if (res < 512) break; if (P.plain) { const w = q[0] > 9 ? 9 : 5; g.beginPath(); for (let i = 2; i < q.length; i += 2) i > 2 ? g.lineTo(q[i] / 2, q[i + 1] / 2) : g.moveTo(q[i] / 2, q[i + 1] / 2); g.closePath(); g.strokeStyle = 'rgba(96,110,132,.1)'; for (const f of [1, .55, .22]) { g.lineWidth = w * f; g.stroke(); } continue; }
      g.fillStyle = g.strokeStyle = P.urban; g.lineWidth = q[0] > 9 ? 20 : 9; g.beginPath();
      for (let i = 2; i < q.length; i += 2) i > 2 ? g.lineTo(q[i] / 2, q[i + 1] / 2) : g.moveTo(q[i] / 2, q[i + 1] / 2);
      g.closePath(); g.stroke(); g.fill();
    }
    if (res > 600 && !P.plain) { for (const rings of m.w || []) { g.strokeStyle = '#c9bf9f'; g.lineWidth = 7; g.beginPath(); for (const q of rings) { for (let i = 0; i < q.length; i += 2) i ? g.lineTo(q[i], q[i + 1]) : g.moveTo(q[i], q[i + 1]); g.closePath(); } g.stroke(); } for (const q of m.v || []) line(q, q[0] > 1 ? 16 : 6, '#93a06c'); }
    if (P.bank && res > 600) { g.strokeStyle = P.bank; g.lineWidth = 2.4; for (const rings of m.w || []) for (const q of rings) { g.beginPath(); for (let i = 0; i < q.length; i += 2) i ? g.lineTo(q[i], q[i + 1]) : g.moveTo(q[i], q[i + 1]); g.closePath(); g.stroke(); } for (const q of m.v || []) line(q, (q[0] > 1 ? 11 : 3) + 2, P.bank); }
    poly(m.w, P.water);
    for (const q of m.v || []) line(q, q[0] > 1 ? 11 : 3, P.water);
    // water is marked in the alpha channel so the shader can animate it
    g.globalCompositeOperation = 'destination-out'; poly(m.w, 'rgba(0,0,0,.14)'); for (const q of m.v || []) line(q, q[0] > 1 ? 11 : 3, 'rgba(0,0,0,.14)'); g.globalCompositeOperation = 'source-over';
    const min = 1.1 / s;
    const rs = (m.r || []).filter(q => P.plain ? q[0] > (res > 3000 ? -1 : res > 600 ? 0 : 2) : q[0] || res > 600).sort((a, b) => a[0] - b[0]);
    if (res > 600) for (const q of rs) if (q[0] > (P.plain ? 0 : 1)) line(q, RW[q[0]] + .9, P.casing);
    for (const q of rs) if (q[0] > 1 || res > 400) line(q, Math.max(RW[q[0]], q[0] > 2 ? min : 0), q[0] === 0 ? P.path : q[0] < 5 ? P.road : P.big);
    // markings: edge lines and a lane line on motorways, a centre line on two-way roads, none on streets and slip roads
    if (res > 1000) for (const q of rs) if (q[0] > 2 && q[0] < 6) { const l = len(q), m = 12, w = .3, big = q[0] === 5; if (big) { g.lineCap = 'butt'; line(q, RW[5] - 1.2, P.dash); line(q, RW[5] - 1.7, P.big); g.lineCap = 'round'; } if (l < m * 2 + 20) continue; g.strokeStyle = P.dash; g.lineWidth = w; g.lineCap = 'butt';
      const u = l - m * 2, k = Math.max(1, Math.round(u / 12)), a = u / k; g.setLineDash([0, m, ...Array.from({ length: k }, () => [a * .38, a * .62]).flat(), 0, m * 2]); trace(q); g.stroke(); g.setLineDash([]); g.lineCap = 'round'; }
    if (res >= 512) { const big = (m.v || []).filter(q => q[0] > 1); poly(m.w, P.water); for (const q of big) line(q, 11, P.water); g.globalCompositeOperation = 'destination-out'; poly(m.w, 'rgba(0,0,0,.14)'); for (const q of big) line(q, 11, 'rgba(0,0,0,.14)'); g.globalCompositeOperation = 'source-over'; }
  }
  ground(t, lvl) {
    const fine = this.fine[t.k], n = lvl === 0 ? 16 : fine ? (lvl > 1 ? (mobile ? 96 : 128) : 64) : 16, st = W / n, N = n + 1, K = N + 2, ys = new Float32Array(K * K); for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) ys[j * K + i] = this.h(t.x * W + (i - 1) * st, t.y * W + (j - 1) * st);
    const g = new THREE.BufferGeometry(), pos = new Float32Array((N * N + 4 * N) * 3), uv = new Float32Array((N * N + 4 * N) * 2), nor = new Float32Array((N * N + 4 * N) * 3), zo = new Float32Array(N * N + 4 * N), idx = [];
    const v = new THREE.Vector3(); let o = 0;
    const put = (i, j, dy) => {
      const x = i * st, z = j * st, X = t.x * W + x, Z = t.y * W + z, c = (j + 1) * K + i + 1; zo[o] = this.zone(X, Z);
      pos.set([x, ys[c] - dy, z], o * 3); uv.set([i / n, 1 - j / n], o * 2);
      v.set(ys[c - 1] - ys[c + 1], 2 * st, ys[c - K] - ys[c + K]).normalize(); nor.set([v.x, v.y, v.z], o * 3); return o++;
    };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) put(i, j, 0);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * N + i; idx.push(a, a + N, a + 1, a + 1, a + N, a + N + 1); }
    const skirt = f => { const b = o; for (let i = 0; i < N; i++) { const [p, q] = f(i); put(p, q, 45); } for (let i = 0; i < n; i++) { const [p, q] = f(i), [p2, q2] = f(i + 1), a = q * N + p, c = q2 * N + p2; idx.push(a, c, b + i, c, b + i + 1, b + i, a, b + i, c, c, b + i, b + i + 1); } };
    skirt(i => [i, 0]); skirt(i => [i, n]); skirt(i => [0, i]); skirt(i => [n, i]);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('zo', new THREE.BufferAttribute(zo, 1)); g.setIndex(idx);
    const tex = new THREE.CanvasTexture(this.paint(t, [256, Q.mid, Q.near][lvl])); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = lvl ? 8 : 2;
    const mt = new THREE.MeshStandardMaterial({ map: tex, roughness: 1 });
    this.lens(mt, s => {
      s.vertexShader = 'attribute float zo;varying float vZo;varying vec3 vNw;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvZo=zo;vNw=normal;');
      s.fragmentShader = `uniform vec4 edge;uniform vec3 land;uniform vec3 fm;uniform sampler2D hi;uniform vec4 hiR;varying float vZo;varying vec3 vNw;
float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
` + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
if(hiR.w>.5){vec2 hq=(vWp.xz-hiR.xy)/hiR.z,he=min(hq,1.-hq);float hm=smoothstep(0.,.07,min(he.x,he.y));if(hm>0.)sampledDiffuseColor=mix(sampledDiffuseColor,texture2D(hi,vec2(hq.x,1.-hq.y)),hm);}
float wat=smoothstep(.985,.9,sampledDiffuseColor.a);{vec2 e0=min(vWp.xz-edge.xy,edge.zw-vWp.xz);float ed=1.-smoothstep(0.,2600.,min(e0.x,e0.y));sampledDiffuseColor.rgb=mix(sampledDiffuseColor.rgb,land,ed);wat*=1.-ed;}diffuseColor.rgb=sampledDiffuseColor.rgb;
float fd=clamp(1.-vViewPosition.z/520.,0.,1.);
{vec3 nw=normalize(vNw);float sh=dot(nw,normalize(vec3(-.62,.62,.42)))-.638,hi2=smoothstep(30.,820.,vWp.y),k=.3;
diffuseColor.rgb*=clamp(1.+sh*k,.82,1.14);diffuseColor.rgb*=1.-(1.-nw.y)*.2;
diffuseColor.rgb*=mix(vec3(.94,.96,.99),vec3(1.09,1.075,1.05),hi2);}
if(wat>.01){float rip=ns(vWp.xz*.09+uT*.13)+ns(vWp.xz*.23-uT*.19);diffuseColor.rgb*=1.+wat*(rip-1.)*.16;}`)
        .replace('#include <opaque_fragment>', `
outgoingLight=mix(outgoingLight,diffuseColor.rgb*1.2,.38);   // soft shade: slopes and shadows never go dark
if(wat>.01)outgoingLight+=wat*pow(ns(vWp.xz*1.1+uT*.7)*ns(vWp.xz*.9-uT*.6),6.)*2.2;
#include <opaque_fragment>`)
        ;
    });
    const m = new THREE.Mesh(g, mt);
    m.position.set(t.x * W, 0, t.y * W); m.receiveShadow = true; return m;
  }
  buildings(t) {
    const L = this.bld[t.k]; if (!L) return null;
    const S = PAL[this.style], plain = S.plain, W3 = [0, 1, 2].map(() => ({ p: [], u: [], c: [], n: [], i: [], b: [], y: [] })), RF = { p: [], c: [], i: [], b: [], y: [] }, RT = { p: [], u: [], c: [], i: [], b: [], y: [] }, r = rnd(t.x * 31 + t.y * 7 + 5), col = new THREE.Color(), pick = a => a[r() * a.length | 0];
    const boxAt = (x, y, z, w, h, d, c) => { col.set(c); const o = RF.p.length / 3; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) for (const k of [0, 1]) { RF.p.push(x + a * w / 2, y + k * h, z + b * d / 2); RF.c.push(col.r, col.g, col.b); } for (let i = 0; i < 4; i++) { const a = o + i * 2, b = o + (i + 1) % 4 * 2; RF.i.push(a, a + 1, b, b, a + 1, b + 1); } RF.i.push(o + 1, o + 5, o + 3, o + 1, o + 7, o + 5); };
    for (const q of L) {
      const p = []; for (let i = 2; i < q.length; i += 2) p.push(new THREE.Vector2(q[i] / 2, q[i + 1] / 2));
      if (p.length < 3 || this.zone(t.x * W + p[0].x, t.y * W + p[0].y) < .5) continue;
      const ar = THREE.ShapeUtils.area(p); if (ar < 0) p.reverse(); const A = Math.abs(ar); let h = q[0], base = 1e9, top = -1e9;
      if (h === 5) h = A > 900 ? 8 : 5.2 + r() * 2.6;
      for (const v of p) { const y = this.h(t.x * W + v.x, t.y * W + v.y); base = Math.min(base, y); top = Math.max(top, y); }
      const y0 = base - 1 + q[1], y1 = Math.min(top, base + 5) + h, shed = A > 1100 && h < 13, V = plain || shed ? 0 : h > 10 ? (r() < .5 ? 1 : 0) : 2, w = W3[V];
      col.set(shed ? pick(S.shed) : V === 1 ? pick(S.brick) : pick(S.wall)); const cw = [col.r, col.g, col.b]; let run = r() * 4 | 0;
      const quad = (a, b, lo, hi, nx, nz, uv, c, dk, off = 0) => { const o = w.p.length / 3; w.p.push(a.x + nx * off, lo, a.y + nz * off, b.x + nx * off, lo, b.y + nz * off, b.x + nx * off, hi, b.y + nz * off, a.x + nx * off, hi, a.y + nz * off); w.u.push(...uv); for (let k = 0; k < 4; k++) { const f = k < 2 ? dk : 1; w.n.push(nx, 0, nz); w.c.push(c[0] * f, c[1] * f, c[2] * f); } w.i.push(o, o + 2, o + 1, o, o + 3, o + 2); };
      for (let i = 0; i < p.length; i++) {
        const a = p[i], b = p[(i + 1) % p.length], d = a.distanceTo(b); if (d < .05) continue; const nx = (b.y - a.y) / d, nz = -(b.x - a.x) / d;
        const bays = shed || d < 2.4 ? 0 : Math.max(1, Math.round(d / 3.4)), u0 = bays ? run / 4 : .002, u1 = bays ? (run + bays) / 4 : .004, fl = Math.max(1, Math.round((y1 - y0 - 1) / 3)) / 4, v0 = bays ? 0 : .002; run += bays;
        quad(a, b, y0, y1, nx, nz, [u0, v0, u1, v0, u1, bays ? fl : .004, u0, bays ? fl : .004], cw, plain ? .76 : .7);
        if (!plain && h > 12 && d > 4) quad(a, b, y0, y0 + 4.2, nx, nz, [.002, .002, .004, .002, .004, .004, .002, .004], r() < .5 ? [.2, .22, .24] : [.42, .38, .34], .8, .06);   // shop fronts
      }
      if (p.length === 4 && A < 460 && h < 14) {   // tiled roof, hipped or gabled
        const c0 = [...cw]; col.set(pick(S.tile)); const c = [col.r, col.g, col.b]; if (p[0].distanceTo(p[1]) < p[1].distanceTo(p[2])) p.push(p.shift());
        const sh = Math.min(p[1].distanceTo(p[2]), 14), y2 = y1 + sh * .27, mid = (a, b) => [(a.x + b.x) / 2, (a.y + b.y) / 2], gab = r() < .5;
        let [ax, az] = mid(p[3], p[0]), [bx, bz] = mid(p[1], p[2]); const l = Math.hypot(bx - ax, bz - az) || 1, k = gab ? -.35 / l : Math.min(.42, sh * .35 / l), dx = (bx - ax) / l, dz = (bz - az) / l;
        [ax, az, bx, bz] = [ax + dx * k * l, az + dz * k * l, bx - dx * k * l, bz - dz * k * l];
        const cx = (ax + bx) / 2, cz = (az + bz) / 2, e = p.map(v => { const X = v.x - cx, Z = v.y - cz, al = X * dx + Z * dz, la = -X * dz + Z * dx, a2 = al + Math.sign(al) * .4, l2 = la + Math.sign(la) * .5; return [cx + dx * a2 - dz * l2, y1 - .12, cz + dz * a2 + dx * l2]; }), R0 = [ax, y2, az], R1 = [bx, y2, bz];
        const tri = (cc, ...v) => { const n = RT.p.length / 3, f = .92 + r() * .14, o = v[0], E = [v[1][0] - o[0], v[1][2] - o[2]], L = Math.hypot(...E) || 1; v.forEach(q => { RT.p.push(...q); const X = q[0] - o[0], Z = q[2] - o[2]; RT.u.push((X * E[0] + Z * E[1]) / L / 2.4, cc === c ? (Math.abs(-X * E[1] + Z * E[0]) / L + (q[1] - o[1])) / 2.6 : .03); RT.c.push(cc[0] * f, cc[1] * f, cc[2] * f); }); for (let i = 1; i < v.length - 1; i++) RT.i.push(n, n + i + 1, n + i); };
        tri(c, e[0], e[1], R1, R0); tri(c, e[2], e[3], R0, R1); tri(gab ? c0 : c, e[1], e[2], R1); tri(gab ? c0 : c, e[3], e[0], R0);
        if (!plain && r() < .7) boxAt(ax + (bx - ax) * .3, y2 - .7, az + (bz - az) * .3, .8, 1.7, .8, '#cdbfae');
      } else {
        const tile = !plain && !shed && r() < .6, G = tile ? RT : RF, o = G.p.length / 3; col.set(tile ? pick(S.tile) : pick(S.flat));
        for (const v of p) { G.p.push(v.x, y1, v.y); G.c.push(col.r, col.g, col.b); if (tile) G.u.push(v.x / 2.6, v.y / 2.6); } for (const f of THREE.ShapeUtils.triangulateShape(p, [])) G.i.push(o + f[0], o + f[2], o + f[1]);
        if (!plain && !tile && A > 90) { const x = p.reduce((a, v) => a + v.x, 0) / p.length, z = p.reduce((a, v) => a + v.y, 0) / p.length; if (shed) for (let k = 0; k < Math.min(5, A / 700); k++) boxAt(x + (r() - .5) * 14, y1 - .1, z + (r() - .5) * 14, 1.8, .9, 1.8, '#dfe3e4'); else { boxAt(x, y1 - .1, z, 3.4, 2.5, 3, '#c9c2b6'); boxAt(x + 3.4, y1 - .1, z + 1, 1.2, 1, 1.4, '#e2e4e3'); } }
      }
      { let x = 0, z = 0; for (const v of p) { x += v.x / p.length; z += v.y / p.length; } for (const d of [...W3, RF, RT]) while (d.b.length / 2 < d.p.length / 3) d.b.push(x, z); }
    }
    const G = new THREE.Group(), mk = (d, m) => { if (!d.i.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(d.p, 3)); g.setAttribute('bc', new THREE.Float32BufferAttribute(d.b, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(d.c, 3)); if (d.u) g.setAttribute('uv', new THREE.Float32BufferAttribute(d.u, 2)); g.setIndex(d.i); d.n ? g.setAttribute('normal', new THREE.Float32BufferAttribute(d.n, 3)) : g.computeVertexNormals(); const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; G.add(x); };
    W3.forEach((w, v) => mk(w, this.mats.wall)); mk(RF, this.mats.roof); mk(RT, this.mats.roof); if (!G.children.length) return null;
    G.position.set(t.x * W, 0, t.y * W); return G;
  }
  free(o) { if (!o) return; this.group.remove(o); o.traverse(m => { if (m.isInstancedMesh) m.dispose(); else if (m.geometry) m.geometry.dispose(); if (m.material?.map && !Object.values(this.mats).includes(m.material)) { m.material.map.dispose(); m.material.dispose(); } }); }
  // builds at most `budget` ms of work; returns pending count
  update(tx, tz, dist, budget = 9) {
    const t0 = performance.now(), hi = dist < 5200, jobs = [];
    for (const t of this.tiles) {
      const d = Math.hypot(t.cx - tx, t.cz - tz), fine = !!this.fine[t.k];
      const want = !hi || !fine ? (fine && d < Q.midR * 1.4 ? 1 : 0) : d < Q.nearR && dist < 2200 ? 2 : d < Q.midR ? 1 : 0;
      if (t.lvl < 0 || (want > t.lvl) || (want < t.lvl && d > Q.midR * 1.6)) jobs.push([d + (t.lvl < 0 ? 0 : 1200), 'g', t, want]);
      const wb = fine && d < Q.bldR;
      if (wb && t.b === undefined) jobs.push([d + 900, 'b', t]); else if (t.b && d > Q.bldR * 1.7) { this.free(t.b); t.b = undefined; }
    }
    jobs.sort((a, b) => a[0] - b[0]); let n = 0;
    for (const [, k, t, w] of jobs) {
      if (k === 'g') { const m = this.ground(t, w); this.free(t.g); this.group.add(t.g = m); t.lvl = w; }
      if (k === 'b') { t.b = this.buildings(t); if (t.b) { this.group.add(t.b); const t0 = performance.now(); for (const x of t.b.children) x.onBeforeRender = (r, sc, c, g, m) => { const v = this.instant ? 1 : Math.min(1, (performance.now() - t0) / 900), u = m.userData.born; if (u && u.value !== v) { u.value = v; m.uniformsNeedUpdate = true; } }; } }
      n++; if (performance.now() - t0 > budget) break;
    }
    return jobs.length - n;
  }
}

export class Track {
  constructor(p, stops, len) {
    this.p = p; this.stops = stops; this.step = len / (p.length - 1); this.len = len; this.sd = stops.map(i => i * this.step);
  }
  at(d, v = new THREE.Vector3()) {
    const u = Math.max(0, Math.min(d / this.step, this.p.length - 1.001)), i = u | 0, f = u - i, a = this.p[i], b = this.p[i + 1];
    return v.set(a[0] + (b[0] - a[0]) * f, a[2] + (b[2] - a[2]) * f, a[1] + (b[1] - a[1]) * f);
  }
  kind(d) { return this.p[Math.max(0, Math.min(this.p.length - 1, Math.round(d / this.step)))][3]; }
}

const UP = new THREE.Vector3(0, 1, 0);
const instance = (geo, mat, L, f, G, cast = true) => { if (!L.length) return null; const m = new THREE.InstancedMesh(geo, mat, L.length), X = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(); L.forEach((v, i) => { s.set(1, 1, 1); q.identity(); f(v, p, q, s, i, m); m.setMatrixAt(i, X.compose(p, q, s)); }); m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; G.add(m); return m; };
export function mergeColored(L) {                // [geometry, [r,g,b]] pairs into one vertex-coloured geometry
  const P = [], N = [], C = []; for (const [g0, c] of L) { const g = g0.index ? g0.toNonIndexed() : g0; P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) C.push(...c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g;
}
const boxG = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

// everything a road does off the ground: ramps on walls, bridges with parapets and piers, tunnels
async function decks(world, G) {
  const H = world.decks = {}, cells = {}, col = c => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; }, C = { road: col('#ffffff'), line: col('#a3adbb'), kerb: col('#b3bdca'), wall: col('#dfe4ea'), slab: col('#c6ced8'), dark: col('#2b3038') };
  const smooth = y => { for (let r = 0; r < 6; r++) { let a = y[0]; for (let i = 1; i < y.length - 1; i++) { const b = y[i]; y[i] = b * .5 + (a + y[i + 1]) * .25; a = b; } } return y; };
  for (const q of world.via.h) {
    await breathe(); const [w, k, t] = q, n = (q.length - 3) / 3, P = [], g = [], y = [], S = []; for (let i = 0; i < n; i++) { const x = q[3 + i * 3], z = q[4 + i * 3]; P.push([x, z]); g.push(world.h(x, z) + world.carve(x, z)); y.push(g[i] + q[5 + i * 3] + .1); } smooth(y);
    const m = cells[Math.floor(P[0][0] / 2048) + ',' + Math.floor(P[0][1] / 2048)] ||= { p: [], c: [], i: [] }, hw = w / 2, e = hw + .4, brd = t === 1;
    for (let i = 0; i < n; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; S.push([-(b[1] - a[1]) / l, (b[0] - a[0]) / l]); }
    for (let i = 0; i < n - 1; i++) for (let u = 0; u < 1; u += .34) { const x = P[i][0] + (P[i + 1][0] - P[i][0]) * u, z = P[i][1] + (P[i + 1][1] - P[i][1]) * u; (H[Math.floor(x / 16) + ',' + Math.floor(z / 16)] ||= []).push([x, z, y[i] + (y[i + 1] - y[i]) * u, hw, S[i][1], -S[i][0], t]); }
    const strip = (c, f) => { let o = -1; for (let i = 0; i < n; i++) { const v = f(i), b = m.p.length / 3; if (!v) { o = -1; continue; } for (const [s, h] of v) { m.p.push(P[i][0] + S[i][0] * s, h, P[i][1] + S[i][1] * s); m.c.push(...c); } if (o >= 0) m.i.push(o, b, o + 1, o + 1, b, b + 1); o = b; } };
    strip(C.road, i => [[-hw, y[i]], [hw, y[i]]]);
    for (const s of [-1, 1]) {
      const end = i => Math.min(1, Math.min(i, n - 1 - i) / 1.5), r = i => brd ? .1 + .65 * end(i) : .06;
      strip(C.kerb, i => [[s * hw, y[i]], [s * hw, y[i] + r(i)]]); strip(C.kerb, i => [[s * hw, y[i] + r(i)], [s * e, y[i] + r(i)]]);
      if (t === 2) continue; const low = i => brd ? y[i] - 1.1 : Math.min(g[i] - 1.2, y[i] - .5), out = i => brd ? e : e + Math.min(2, Math.max(0, y[i] - g[i]) * .3); strip(brd ? C.slab : C.wall, i => [[s * e, y[i] + r(i)], [s * out(i), low(i)]]);
      if (k === 5) strip(C.line, i => [[s * (hw - .85), y[i] + .035], [s * (hw - .6), y[i] + .035]]);
    }
    if (brd) strip(C.slab, i => [[-e, y[i] - 1.1], [e, y[i] - 1.1]]);
    // tunnel mouths: a concrete gallery from the portal to where the hill covers the road
    if (t === 2) for (const [a, d] of [[0, 1], [n - 1, -1]]) {
      if (g[a] - y[a] > 4.5) continue; let z = a; while (z + d >= 0 && z + d < n && g[z] - y[z] < 7.2) z += d;
      const A = Math.min(a, z), Z = Math.max(a, z), o = hw + 1.3, on = f => i => i >= A && i <= Z ? f(i) : null;
      for (const s of [-1, 1]) strip(C.wall, on(i => [[s * o, y[i] - 1], [s * o, y[i] + 6.6]]));
      strip(C.wall, on(i => [[-o, y[i] + 6.6], [o, y[i] + 6.6]]));
      const quad = (c, x0, x1, h0, h1, back) => { const k0 = m.p.length / 3, q = P[a], v = S[a], fx = -v[1] * d * back, fz = v[0] * d * back; for (const [x, h] of [[x0, h0], [x1, h0], [x0, h1], [x1, h1]]) { m.p.push(q[0] + v[0] * x - fx, y[a] + h, q[1] + v[1] * x - fz); m.c.push(...c); } m.i.push(k0, k0 + 1, k0 + 2, k0 + 2, k0 + 1, k0 + 3); };
      quad(C.dark, -o + .1, o - .1, 0, 5.4, 0); for (const s of [-1, 1]) quad(C.wall, s * (hw + .4), s * o, -1, 6.6, .12); quad(C.wall, -o, o, 5.3, 7.1, .12);
    }
    if (k > 2 && k < 6) { let d = 0, on = 0; for (let i = 0; i < n - 1; i++) { const L = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); for (let a = Math.ceil(d / 12) * 12; a < d + L; a += 12) { const at = v => { const f = Math.min(1, (v - d) / L), sx = S[i][0], sz = S[i][1], x = P[i][0] + (P[i + 1][0] - P[i][0]) * f, z = P[i][1] + (P[i + 1][1] - P[i][1]) * f, h = y[i] + (y[i + 1] - y[i]) * f + .035; return [[x - sx * .15, h, z - sz * .15], [x + sx * .15, h, z + sz * .15]]; }, b = m.p.length / 3; for (const v of [...at(a), ...at(Math.min(d + L, a + 4.6))]) { m.p.push(...v); m.c.push(...C.line); } m.i.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); } d += L; } }
  }
  for (const [x, z, o, w] of world.via.q) { const g0 = world.h(x, z), want = g0 + world.carve(x, z) + o; let q = null, near = 5; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const v of H[(Math.floor(x / 16) + a) + ',' + (Math.floor(z / 16) + b)] || []) { const e = Math.hypot(v[0] - x, v[1] - z) + Math.abs(v[2] - want) * .4; if (v[6] === 1 && e < near) { near = e; q = v; } } if (!q) continue;
    const m = cells[Math.floor(x / 2048) + ',' + Math.floor(z / 2048)] ||= { p: [], c: [], i: [] }, b = m.p.length / 3, top = q[2] - .9, c = new THREE.CylinderGeometry(.7, .7, top - g0 + 1.5, 10, 1, true).translate(x, (top + g0 - 1.5) / 2, z); m.p.push(...c.attributes.position.array); for (let i = 0; i < c.attributes.position.count; i++) m.c.push(...C.slab); for (const i of c.index.array) m.i.push(i + b); }
  const mt = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, side: THREE.DoubleSide }); for (const m of Object.values(cells)) { await breathe(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(m.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(m.c, 3)); g.setIndex(m.i); const f = g.toNonIndexed(); f.computeVertexNormals(); const o = new THREE.Mesh(f, mt); o.castShadow = o.receiveShadow = o.userData.deck = true; G.add(o); }
}

// long jobs hand the screen back every few milliseconds, so the loading scene keeps moving
let since = 0; export const breathe = async () => { if (performance.now() - since < 9) return; await new Promise(r => document.hidden ? setTimeout(r) : requestAnimationFrame(r)); since = performance.now(); };
export async function buildRailway(world, tracks, split, names, via, under) {
  const M = world.mats, G = new THREE.Group(), r0 = rnd(9);
  // ballast with painted sleepers, 2.4 m of track per repeat, the same for main lines and sidings
  const bed = () => { const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), r = rnd(3), px = m => (m + 1.6) / 3.2 * 512; g.fillStyle = '#b9c0ca'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) { const v = 176 + r() * 34, z = 2.5 + r() * 4; g.fillStyle = `rgb(${v},${v * 1.03},${v * 1.08})`; g.beginPath(); g.ellipse(r() * 512, r() * 512, z, z * .7, r() * 3, 0, 7); g.fill(); }
    for (let k = 0; k < 4; k++) { const y = k * 128 + 44; g.fillStyle = 'rgba(20,26,36,.28)'; g.fillRect(px(-.97), y + 4, px(.97) - px(-.97) + 5, 46); g.fillStyle = '#eceff3'; g.fillRect(px(-.97), y, px(.97) - px(-.97), 42); g.fillStyle = '#d5dae1'; g.fillRect(px(-.97), y + 32, px(.97) - px(-.97), 10); g.fillStyle = '#8d97a5'; for (const m of [-.52, .52]) g.fillRect(px(m) - 20, y + 8, 40, 24); }
    const t = new THREE.CanvasTexture(c); t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; t.colorSpace = THREE.SRGBColorSpace; return t; };
  const std = o => new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide, ...o });
  const mTop = std({ map: bed() }), mBed = std({ color: 0xc9cdd3 }), mEdge = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), mTube = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.FrontSide }), mHead = std({ color: 0xd4d9dc, roughness: .22, metalness: .75 }), mStrip = new THREE.MeshBasicMaterial({ color: 0xfff1cf });
  const poles = [], abut = [], pillars = [], lamps = [], posts = [];
  const mk = (p, i, m, u, c) => { if (!i.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (u) g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); if (c) g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(i); g.computeVertexNormals(); const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.castShadow = m === M.stone || m === M.platform; G.add(o); return o; };
  const strip = (P, I, prev, pts) => { const o = P.length / 3; for (const q of pts) P.push(q[0], q[1], q[2]); if (prev >= 0) for (let k = 0; k < pts.length - 1; k++) I.push(prev + k, o + k, prev + k + 1, prev + k + 1, o + k, o + k + 1); return o; };
  const sideOf = (P, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  const TUBE = [[-1.55, -.03], [-2.3, -.03], [-2.35, 2.9], [-1.9, 4.6], [-.9, 5.5], [0, 5.7], [.9, 5.5], [1.9, 4.6], [2.35, 2.9], [2.3, -.03], [1.55, -.03]], HALL = [[-1.55, -.03], [-6.4, -.03], [-6.5, 4.4], [-5.4, 6.2], [-2.6, 7.2], [0, 7.5], [2.6, 7.2], [5.4, 6.2], [6.5, 4.4], [6.4, -.03], [1.55, -.03]];
  const cell = {}, keyOf = (x, z) => Math.floor(x / 12) + ',' + Math.floor(z / 12); for (const P of [tracks[0].p, tracks[1].p, ...via[2]]) P.forEach((q, i) => { if (P === tracks[1].p && i < split + 3) return; const n = P[i + 1]; for (const f of n ? [0, .5] : [0]) { const x = q[0] + (n ? (n[0] - q[0]) * f : 0), z = q[1] + (n ? (n[1] - q[1]) * f : 0); (cell[keyOf(x, z)] ||= []).push([x, z, P]); } });
  const crowd = (x, z, own) => { for (const a of [-3, 3]) for (const b of [-3, 3]) for (const q of cell[keyOf(x + a, z + b)] || []) if (q[2] !== own && Math.hypot(q[0] - x, q[1] - z) < 3.1) return true; return false; };
  // one stretch of track: ballast, rails, bridges, tunnel lining and overhead line
  async function lay(P, step, s0, opt) {
    const n = P.length, halls = opt.halls || [];
    for (let c = s0; c < n - 1; c += 120) {
      await breathe();
      const e = Math.min(n - 1, c + 120), A = { tp: [], tu: [], ti: [], bp: [], bi: [], rp: [], ri: [], hp: [], hi: [], sp: [], si: [], qp: [], qi: [], qc: [], wire: [] };
      let pt = -1, pb = -1, pr = [-1, -1], ph = [-1, -1], ps = -1, pq = -1;
      for (let i = c; i <= e; i++) {
        const [x, z, y0, k = 0] = P[i], y = y0 - (opt.low || 0), [sx, sz] = sideOf(P, i), at = (o, dy) => [x + sx * o, y + dy, z + sz * o];
        const o = A.tp.length / 3; A.tp.push(...at(-1.6, 0), ...at(1.6, 0)); A.tu.push(0, i * step / 2.4, 1, i * step / 2.4); if (pt >= 0) A.ti.push(pt, o, pt + 1, pt + 1, o, o + 1); pt = o;
        if (k === 2) {
          pb = -1; ps = strip(A.sp, A.si, ps, [at(-2.15, .3), at(-1.9, .3), at(-1.9, -.06), at(1.9, -.06), at(1.9, .3), at(2.15, .3), at(2.15, -1.25), at(-2.15, -1.25), at(-2.15, .3)]);
          if (i % 2 === 0) { const g = world.h(x, z); if (y - g > 2.5 && i > s0 + 1 && P[i - 1][3] === 2 && P[i + 1]?.[3] === 2) pillars.push([x, z, y - 1.4, g - 2, Math.atan2(sx, sz)]); }
        } else if (k === 1) ps = pb = -1; else { ps = -1; pb = strip(A.bp, A.bi, pb, [at(-5.2, -3), at(-1.6, -.02), at(1.6, -.02), at(5.2, -3)]); }
        if (i > s0 && (k === 2) !== ((P[i - 1][3] || 0) === 2) && k !== 1) { const g = Math.min(world.h(x, z), world.h(...at(4, 0).filter((_, n) => n !== 1)), world.h(...at(-4, 0).filter((_, n) => n !== 1))) - 3; abut.push([x, g, z, Math.atan2(sx, sz) + Math.PI / 2, y - .1 - g]); }
        if (k === 1) { const hall = halls.some(h => Math.abs(i - h) <= 7); pq = strip(A.qp, A.qi, pq, (hall ? HALL : TUBE).map(q => at(...q))); { const b = hall ? .95 : i % 3 ? .42 : 1; for (const [, h] of TUBE) { const v = b * (.32 + .34 * Math.min(1, Math.max(0, h) / 3.4)); A.qc.push(v, v * .9, v * .74); } } if (!hall && i % 3 === 0) lamps.push([...at(-2.1, 3.3), Math.atan2(sx, sz)]); } else pq = -1;
        [-.52, .52].forEach((g, j) => { pr[j] = strip(A.rp, A.ri, pr[j], [at(g - .075, .05), at(g - .07, .085), at(g - .014, .105), at(g - .02, .17), at(g + .02, .17), at(g + .014, .105), at(g + .07, .085), at(g + .075, .05)]); ph[j] = strip(A.hp, A.hi, ph[j], [at(g - .036, .168), at(g - .036, .2), at(g + .036, .2), at(g + .036, .168)]); });
        if (opt.wire && i < e && opt.wire(i)) {
          const N = P[i + 1], h = j => 6.35 - .75 * (1 - Math.abs((j % 5) / 2.5 - 1)), t = P[i + 1][3] === 1 || k === 1; A.wire.push(x, y + 5.15, z, N[0], N[2] + 5.15, N[1]);
          if (!t) { A.wire.push(x, y + h(i), z, N[0], N[2] + h(i + 1), N[1], x, y + 5.15, z, x, y + h(i), z); }
          if (i % 5 === 0 && !k) { const c = [2.75, -2.75].find(o => { const [X, , Z] = at(o, 0); return !crowd(X, Z, P); }); if (c && !world.via.n.some(v => Math.hypot(v[0] - x, v[1] - z) < 9)) poles.push([...at(c, -.8), Math.atan2(sx, sz) + (c < 0 ? Math.PI : 0)]); }
        }
      }
      mk(A.tp, A.ti, mTop, A.tu); mk(A.bp, A.bi, mBed); mk(A.rp, A.ri, M.rail); mk(A.hp, A.hi, mHead); mk(A.sp, A.si, M.stone); mk(A.qp, A.qi, mTube, null, A.qc);
      if (A.wire.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(A.wire, 3)); const w = new THREE.LineSegments(g, M.wire); G.add(w); }
    }
  }
  const board = text => { const c = document.createElement('canvas'); c.width = 512; c.height = 96; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 96); g.fillStyle = '#7c1f63'; g.fillRect(0, 0, 512, 12); g.fillStyle = '#14161a'; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = 54; do g.font = `700 ${s}px Figtree,sans-serif`; while (g.measureText(text).width > 480 && --s > 20); g.fillText(text, 256, 56); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }); };
  for (const [ti, T] of tracks.entries()) {
    const s0 = ti ? split - 2 : 0, n = T.p.length, halls = T.stops.filter((_, q) => under.has(names[ti][q][0])); await lay(T.p, T.step, s0, { halls, wire: i => !ti || i < split });
    for (let i = Math.max(s0, 1); i < n; i++) if ((T.p[i][3] === 1) !== (T.p[i - 1][3] === 1)) {      // tunnel mouths
      const [x, z, y] = T.p[i], [sx, sz] = sideOf(T.p, i), g = new THREE.Group(), inward = T.p[i][3] !== 1, sh = new THREE.Shape(); sh.moveTo(-6.5, -2); sh.lineTo(6.5, -2); sh.lineTo(6.5, 7.2); sh.lineTo(-6.5, 7.2); const ho = new THREE.Path(); ho.moveTo(-2.4, -1.9); ho.lineTo(-2.4, 3.2); ho.absarc(0, 3.2, 2.4, Math.PI, 0, true); ho.lineTo(2.4, -1.9); sh.holes.push(ho);
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 1.4, bevelEnabled: false }), M.stone), rim = new THREE.Mesh(new THREE.TorusGeometry(2.6, .28, 6, 20, Math.PI).translate(0, 3.2, inward ? 1.5 : -.1), M.platform), b = new THREE.Mesh(new THREE.PlaneGeometry(5, 8), new THREE.MeshBasicMaterial({ color: 0x0b0d0e, side: THREE.FrontSide })); m.castShadow = true; b.position.set(0, 2, .05); if (!inward) b.rotation.y = Math.PI; g.add(m, rim, b);
      g.position.set(x, y, z); g.rotation.y = Math.atan2(-sz, sx); G.add(g);
    }
    T.stops.forEach((si, q) => {
      if (ti && si < split) return; const [id, label] = names[ti][q], deep = under.has(id), [lo0, hi0] = via[ti].pl[q], lo = lo0 < -2.2 ? lo0 : 0, hi = hi0 > 2.2 ? hi0 : 0, sides = deep ? [[-1, 1.55], [1, 1.55]] : hi - lo > 2.2 ? [[-1, 1.55 - lo], [1, 1.55 + hi]] : [[-1, 1.55]], mat = board(label), a = Math.max(0, si - 5), b = Math.min(n - 1, si + 5), wd = deep ? 4.6 : 3.7;
      for (const [s, off] of sides) {
        const pp = [], pi = [], ep = [], ei = [], tp = [], tI = []; let l = -1, l2 = -1, l3 = -1;
        for (let i = a; i <= b; i++) { const [x, z, y] = T.p[i], [sx, sz] = sideOf(T.p, i), at = (o, dy) => [x + sx * o * s, y + dy, z + sz * o * s], end = !deep && (i === a || i === b), H = end ? -.9 : .95; l = strip(pp, pi, l, [at(off, -1.6), at(off, H), at(off + wd, H), at(off + wd, deep ? .9 : -1.6)]); if (end) continue; l2 = strip(ep, ei, l2, [at(off + .45, .965), at(off + .75, .965)]); l3 = strip(tp, tI, l3, [at(off + .02, .97), at(off + .16, .97)]); }
        mk(pp, pi, M.platform); mk(ep, ei, M.edge); mk(tp, tI, mEdge);
        const at = (al, la, dy) => { const i = Math.max(0, Math.min(n - 1, Math.round(si + al / T.step))), [x, z, y] = T.p[i], [sx, sz] = sideOf(T.p, i), f = al - (i - si) * T.step; return [x + sx * s * (off + la) + sz * f, y + dy, z + sz * s * (off + la) - sx * f, Math.atan2(-sz, sx) + (s > 0 ? Math.PI : 0)]; };
        for (const al of deep ? [-30, -10, 10, 30] : [-24, 24]) { const [x, y, z, ro] = at(al, deep ? 4.55 : 3.3, deep ? 3 : 3.1), m = new THREE.Mesh(new THREE.PlaneGeometry(deep ? 4 : 3.2, deep ? .75 : .6), mat); m.position.set(x, y, z); m.rotation.y = ro + Math.PI / 2; G.add(m); if (!deep) for (const k of [-1.4, 1.4]) posts.push([...at(al + k, 3.36, .9).slice(0, 3), 2.5]); }
        if (deep) for (let al = -36; al <= 36; al += 9) lamps.push([...at(al, 2.2, 5.1), 4]); else for (const al of [-32, -14, 14, 32]) posts.push([...at(al, 3.4, .9), 5]);
        if (!deep) {                             // shelter: roof, glass back and bench
          const [x, y, z, ro] = at(0, 2.1, 0), g = new THREE.Group(), add = (w, h, d, m, X, Y, Z) => { const e = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); e.position.set(X, Y, Z); e.castShadow = m !== M.glass; g.add(e); return e; };
          add(3.1, .16, 15, M.dark, 0, 4.05, 0).rotation.z = .05; for (const Z of [-6.4, 0, 6.4]) { add(.14, 3.1, .14, M.pole, -1.15, 2.5, Z); } for (const Z of [-4.6, 0, 4.6]) add(.05, 2, 4.2, M.glass, -1.3, 2.2, Z); for (const Z of [-3.4, 3.4]) { add(.5, .08, 2.4, M.edge, -.8, 1.42, Z); add(.4, .42, .1, M.pole, -.8, 1.2, Z - .9); add(.4, .42, .1, M.pole, -.8, 1.2, Z + .9); } add(.7, 1.9, .5, M.dark, -.7, 1.9, 6.9);
          g.position.set(x, y, z); g.rotation.y = ro; G.add(g);
        }
      }
    });
  }
  for (const P of via[2]) if (P.length > 2) await lay(P, Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]), 0, { low: .03 });
  // level crossings: the road itself climbs over the rails, with its kerbs and stop lines; slim barriers on both sides
  const arms = [], ramps = world.ramps = []; { const rp = [], ri = [], kp = [], ki = [], gp = [], gi = [], sp = [], si = [], ep = [], ei = []; for (const [x, z, y0, a, r, w0, l, d, wide = 0] of world.via.n) {
    const y = y0 * RELIEF, fx = Math.sin(r), fz = Math.cos(r), tx = Math.sin(a), tz = Math.cos(a), w = w0 - .6, H = w / 2, sn = Math.max(.42, Math.abs(tx * fz - tz * fx)), flat = (1.9 + wide) / sn, end = (13 + wide) / sn;
    const top = u => { const k = Math.min(1, Math.max(0, (Math.abs(u) - flat) / (end - flat))), e = k * k * (3 - 2 * k), g = world.h(x + fx * end * Math.sign(u || 1), z + fz * end * Math.sign(u || 1)) - .75; return (y + .135) * (1 - e) + g * e; };
    ramps.push([x, z, end, u => top(u), fx, fz]); let p = -1, q = -1, c = -1, e0 = -1, e1 = -1; const N = 22; for (let n = 0; n <= N; n++) { const u = (n / N * 2 - 1) * end, h = top(u), at = (o, dy) => [x + fx * u + fz * o, h + dy, z + fz * u - fx * o]; p = strip(rp, ri, p, [at(-H, 0), at(H, 0)]); q = strip(kp, ki, q, [at(-H - .5, 0), at(-H, 0)]); c = strip(kp, ki, c, [at(H, 0), at(H + .5, 0)]); e0 = strip(ep, ei, e0, [at(-H - 2.6, -1.7), at(-H - .5, 0)]); e1 = strip(ep, ei, e1, [at(H + .5, 0), at(H + 2.6, -1.7)]); }
    for (const o of [-.63, -.41, .41, .63]) { let g = -1; for (const v of [-1, 1]) { const m = v * (H / sn), X = x + tx * m, Z = z + tz * m, at = b => [X + tz * (o + b), y + .142, Z - tx * (o + b)]; g = strip(gp, gi, g, [at(-.045), at(.045)]); } }
    for (const s of [-1, 1]) {
      const st = flat + 2.6, u = st * s, side = -s, line = (u0, u1, o0, o1) => { let g = -1; for (const v of [u0, u1]) g = strip(sp, si, g, [[x + fx * v + fz * o0, top(v) + .02, z + fz * v - fx * o0], [x + fx * v + fz * o1, top(v) + .02, z + fz * v - fx * o1]]); }; line(u + s * .9, u + s * 1.25, side > 0 ? .15 : -H + .25, side > 0 ? H - .25 : -.15);
      const o = side * (H + 1.05), px = x + fx * u + fz * o, pz = z + fz * u - fx * o, g = world.h(px, pz), py = Math.max(g, top(u) - .5), e = new THREE.Group(), P = (W, T, L, m, X, Y, Z, rz = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(W, T, L), m); b.position.set(X, Y, Z); b.rotation.z = rz; b.castShadow = true; e.add(b); };
      P(.42, 1.15 + py - g, .42, M.platform, 0, .57 - (py - g) / 2, 0); P(.09, 2.7, .09, M.pole, .5 * side, 1.35, 0); P(.95, .1, .04, M.sig, .5 * side, 2.55, 0, .52); P(.95, .1, .04, M.sig, .5 * side, 2.55, 0, -.52); P(.62, .26, .1, M.dark, .5 * side, 1.95, 0);
      e.position.set(px, py, pz); e.rotation.y = r; G.add(e); arms.push({ x: px, y: py + 1.02, z: pz, r: Math.atan2(-fz * side, fx * side), len: w + 1.3, l, d, u: 0 });
    } }
    const road = std({ color: 0xf1f3f6 }), kerb = std({ color: 0xa7b1c0 }), gap = std({ color: 0x707a87 }), mark = std({ color: 0xa3adbb }); mk(rp, ri, road); mk(kp, ki, kerb); mk(gp, gi, gap); mk(sp, si, mark); mk(ep, ei, std({ color: 0xe9edf2 })); }
  const bar = new THREE.InstancedMesh(mergeColored(Array.from({ length: 6 }, (_, i) => [new THREE.BoxGeometry(.06, .1, 1 / 6).translate(0, 0, (i + .5) / 6), i & 1 ? [.8, .2, .24] : [.98, .98, .98]])), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 }), Math.max(1, arms.length)); bar.castShadow = true; bar.frustumCulled = false; G.add(bar);
  const bq = new THREE.Quaternion(), be = new THREE.Euler(0, 0, 0, 'YXZ'), bm = new THREE.Matrix4(), bp = new THREE.Vector3(), bs = new THREE.Vector3(); let first = true;
  G.barriers = (dt, live) => { let ch = first; first = false; arms.forEach((a, i) => { let near = false; for (const o of live.values()) if (!o.t.bus) if (o.on && (o.t.l === 'S') === !!a.l || o.on && !a.l && o.w.d < split * tracks[0].step) if (Math.abs(o.w.d - a.d) < 60 || (a.d - o.w.d) * o.dir > 0 && Math.abs(o.w.d - a.d) < 420) { near = true; break; } const t = near ? 1 : 0; if (a.u !== t || ch) { const v = a.u + Math.sign(t - a.u) * Math.min(Math.abs(t - a.u), dt * .32); a.u = v; ch = true; const e = v * v * (3 - 2 * v); bar.setMatrixAt(i, bm.compose(bp.set(a.x, a.y, a.z), bq.setFromEuler(be.set(-(1 - e) * 1.42, a.r, 0)), bs.set(1, 1, a.len))); } }); if (ch) bar.instanceMatrix.needsUpdate = true; };
  // turnouts: long sleepers laid over the painted ones, growing until the two tracks are apart
  { const p = [], ix = [], c = []; for (const [x, z, y, a, w] of world.via.t) { const fx = Math.sin(a), fz = Math.cos(a), h = y * RELIEF + .014, H = w / 2, n = p.length / 3, q = (s, f) => p.push(x + fz * s + fx * f, h, z - fx * s + fz * f); q(-H, -.1); q(H, -.1); q(-H, .1); q(H, .1); ix.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); }
    const o = mk(p, ix, std({ color: 0xcdd3db })); if (o) o.castShadow = false; }
  for (const [x, z, y, a] of world.via.e) { const g = new THREE.Group(), add = (w, h, d, m, X, Y, Z) => { const e = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); e.position.set(X, Y, Z); e.castShadow = true; g.add(e); }; add(1.9, .22, .22, M.edge, 0, 1, .5); for (const k of [-.52, .52]) { add(.14, 1.1, .14, M.pole, k, .5, .5); add(.1, .1, 1.3, M.pole, k, .45, 1.1); } g.position.set(x, y * RELIEF, z); g.rotation.y = a; G.add(g); }
  instance(new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), M.stone, abut, (v, p, q, s) => { p.set(v[0], v[1], v[2]); q.setFromAxisAngle(UP, v[3]); s.set(5.2, v[4], 2.2); }, G);
  instance(new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), M.stone, pillars, (v, p, q, s) => { p.set(v[0], v[3], v[1]); q.setFromAxisAngle(UP, v[4]); s.set(1.3, v[2] - v[3], 3.2); }, G);
  instance(mergeColored([[boxG(.24, 7.6, .24, 0, 3.8, 0), [1, 1, 1]], [boxG(.5, .5, .5, 0, .2, 0), [.8, .8, .8]], [boxG(.07, .07, 2.9, 0, 7, -1.4), [1, 1, 1]], [boxG(.06, .06, 2.7, 0, 6.1, -1.35), [1, 1, 1]], [new THREE.CylinderGeometry(.09, .09, .5, 6).rotateX(Math.PI / 2).translate(0, 7, -.45), [.65, .32, .25]], [new THREE.CylinderGeometry(.09, .09, .5, 6).rotateX(Math.PI / 2).translate(0, 6.1, -.45), [.65, .32, .25]]]), new THREE.MeshStandardMaterial({ color: 0xaab2b5, vertexColors: true, roughness: .7 }), poles, (v, p, q) => { p.set(v[0], v[1], v[2]); q.setFromAxisAngle(UP, v[3]); }, G);
  instance(new THREE.BoxGeometry(.1, .16, 1), mStrip, lamps, (v, p, q, s) => { p.set(v[0], v[1], v[2]); q.setFromAxisAngle(UP, v[3]); if (v[4]) s.set(2.4, .6, v[4]); }, G, false);
  instance(new THREE.BoxGeometry(.11, 1, .11).translate(0, .5, 0), M.pole, posts, (v, p, q, s) => { p.set(v[0], v[1], v[2]); s.set(1, v[v.length - 1], 1); }, G);
  instance(new THREE.BoxGeometry(.32, .1, 1), mStrip, posts.filter(v => v.length > 4), (v, p, q) => { p.set(v[0], v[1] + 5, v[2]); q.setFromAxisAngle(UP, v[3]); }, G, false);
  await breathe(); await decks(world, G); await breathe();
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap(v => [v[0], v[1] - .1, v[2]]), 3)); G.glow = new THREE.Points(g, M.lampGlow); G.glow.visible = false; G.add(G.glow); }
  M.stone.color.set(0xe9eaec); M.platform.color.set(0xf4f5f6); M.dark.color.set(0xd3d7dc); M.edge.color.set(0xd9dde2); M.pole.color.set(0xb9c0c7);
  G.updateMatrixWorld(true); const bins = new Map(), old = []; G.traverse(o => { if (!o.isMesh || o.isInstancedMesh || o.userData.deck) return; o.geometry.computeBoundingSphere(); const c = o.geometry.boundingSphere.center.clone().applyMatrix4(o.matrixWorld), k = [o.material.uuid, Math.floor(c.x / W), Math.floor(c.z / W), +o.castShadow, +!!o.geometry.attributes.uv, +!!o.geometry.attributes.color].join(); (bins.get(k) || bins.set(k, []).get(k)).push(o); old.push(o); });
  const all = []; for (const L of bins.values()) { await breathe(); const out = {}; let n = 0; const ix = [], N3 = new THREE.Matrix3(), v = new THREE.Vector3(); for (const a of ['position', 'normal', 'uv', 'color']) if (L[0].geometry.attributes[a]) out[a] = []; for (const o of L) { const A = o.geometry.attributes, c = A.position.count; N3.getNormalMatrix(o.matrixWorld); for (let i = 0; i < c; i++) { v.fromBufferAttribute(A.position, i).applyMatrix4(o.matrixWorld); out.position.push(v.x, v.y, v.z); v.fromBufferAttribute(A.normal, i).applyMatrix3(N3).normalize(); out.normal.push(v.x, v.y, v.z); if (out.uv) out.uv.push(A.uv.getX(i), A.uv.getY(i)); if (out.color) out.color.push(A.color.getX(i), A.color.getY(i), A.color.getZ(i)); } if (o.geometry.index) for (const i of o.geometry.index.array) ix.push(i + n); else for (let i = 0; i < c; i++) ix.push(i + n); n += c; }
    const g = new THREE.BufferGeometry(); for (const a in out) g.setAttribute(a, new THREE.Float32BufferAttribute(out[a], a === 'uv' ? 2 : 3)); g.setIndex(ix); const m = new THREE.Mesh(g, L[0].material); m.castShadow = L[0].castShadow; m.receiveShadow = L[0].receiveShadow; all.push(m); }
  for (const o of old) { o.removeFromParent(); o.geometry.dispose(); } G.add(...all);
  G.traverse(o => { o.renderOrder = o.userData.deck ? 0 : 2; });   // after the tint of hidden trains, so masts in front of one are not stained
  world.scene.add(G); return G;
}
