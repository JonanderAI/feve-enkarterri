// Terrain, buildings, forest and railway. World axes: x east, y up, z south (metres).
import * as THREE from 'three';

export const W = 2048;
export const RELIEF = 1.5;                       // heights are drawn taller than they are, so the valleys read from far away
const PAL = {
  gris: { plain: true, land: '#dadfe5', urban: '#dadfe5', water: '#a9c9e2', road: '#ffffff', big: '#ffffff', casing: '#b4bdc9', path: '#c3cad4', dash: '#aeb7c4', bank: '#8fb0cb', wall: ['#f6f5f2', '#f1f0ed', '#f9f8f6'], shed: ['#efeeeb'], flat: ['#fbfaf8', '#f5f4f1'], tile: ['#e9e6e1', '#e3e1dd', '#eeebe6'], wood: '#d6dcdb', tree: (k, r) => [.36 + r() * .06, .07 + r() * .05, .77 + r() * .09] },
  real: { land: '#a3b07e', patch: ['#acb886', '#9aa974', '#b3bb8c', '#a0ae7b'], wood: '#6f8557', urban: '#bfb8ab', water: '#5f8fa3', road: '#a9a8a4', casing: '#d3cdc0', path: '#c2b28e', big: '#7d8084',
    use: ['#a8b87f', '#c3b980', '#8fae6a', '#bdb7a9', '#b6b3ac', '#b1ad9c'],
    wall: ['#efe6d6', '#f3ede1', '#e2d2ba', '#ecd9bd', '#e3dccf', '#efd2ae', '#f6f1e8', '#dfe3e0'], brick: ['#d08a68', '#c67d5c', '#d99a78', '#bd7a5f'], shed: ['#cfd2d0', '#b9c2c4', '#d8d3c8', '#a9b7bd'], tile: ['#c0704f', '#b06345', '#ca8160', '#a85c42'], flat: ['#b3aea5', '#a29f98', '#c2bcb1', '#94989a'], tree: (k, r) => [k ? .2 + r() * .1 : .3 + r() * .06, .3 + r() * .16, k ? .3 + r() * .12 : .2 + r() * .08] }
};
const mobile = matchMedia('(max-width: 820px), (pointer: coarse)').matches;
const Q = mobile ? { near: 1024, mid: 512, nearR: 1900, midR: 5200, bldR: 3300, treeR: 2300, trees: 1100 }
  : { near: 2048, mid: 1024, nearR: 2100, midR: 7000, bldR: 5200, treeR: 3600, trees: 2600 };

const cum = a => { let s = 0; return a.map(v => s += v); };
const rnd = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

export class World {
  constructor(scene, data) {
    Object.assign(this, { scene, map: data.mapa, bld: data.edificios });
    const t = data.terreno;
    this.x0 = t.x0; this.y0 = t.y0; this.nx = t.nx; this.ny = t.ny;
    this.via = data.via; const up = a => cum(a).map(v => v * RELIEF); this.coarse = t.c.map(up); this.wet = {}; this.mask = t.m.map(cum); this.style = 'gris'; this.fogMix = { value: new THREE.Color() };
    this.U = { fm: this.fogMix, hi: { value: null }, hiR: { value: new THREE.Vector4(0, 0, 1, 0) }, cut: { value: new THREE.Vector4(0, 0, 0, 0) }, uT: { value: 0 }, uReal: { value: 0 }, uNight: { value: 0 } };
    this.makePit();
    this.fine = {}; for (const k in t.f) this.fine[k] = up(t.f[k]);
    this.tiles = [];
    this.group = new THREE.Group(); scene.add(this.group);
    for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++) {
      const x = this.x0 + i, y = this.y0 + j;
      this.tiles.push({ x, y, k: x + ',' + y, cx: (x + .5) * W, cz: (y + .5) * W, lvl: -1 });
    }
    this.mats = this.materials();
  }
  // 1 inside the navigable zone, near 0 outside it
  zone(x, z) {
    const u = x / 128 - this.x0 * 16, v = z / 128 - this.y0 * 16; if (u < 0 || v < 0 || u >= this.nx * 16 || v >= this.ny * 16) return 0;
    const a = u | 0, b = v | 0, p = u - a, q = v - b, r = this.mask[b], s = this.mask[b + 1];
    return ((r[a] * (1 - p) + r[a + 1] * p) * (1 - q) + (s[a] * (1 - p) + s[a + 1] * p) * q) / 99;
  }
  // ground is cut per pixel; buildings and trees are never sliced, they leave whole
  cutaway(m, extra, tree) {
    m.onBeforeCompile = s => { this.sink(s, extra, tree); extra?.(s); };
    m.customProgramCacheKey = () => (extra ? 'ground' : tree ? 'tree' : 'building');
    return m;
  }
  sink(s, extra, tree) {
    Object.assign(s.uniforms, this.U);
    const pos = 'varying vec3 vWp;varying float vK;\n';
    s.vertexShader = pos + (extra ? '' : `uniform vec4 cut;
${tree ? '' : 'attribute vec4 bc;attribute float bb;'}
float hideK(vec2 c,float rad,float top){float k=0.;
if(cut.w>.5)k=1.-smoothstep(cut.z+rad,cut.z+rad+12.,distance(c,cut.xy));
return k;}
`) + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvK=0.;\n' + (extra ? '' : tree ? `#ifdef USE_INSTANCING
{vec4 c=modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.);vK=hideK(c.xz,2.5,c.y+12.);transformed*=1.-vK;}
#endif` : '{vec4 c=modelMatrix*vec4(bc.x,0.,bc.y,1.);vK=hideK(c.xz,bc.z,bc.w);transformed.y=mix(transformed.y,min(transformed.y,bb+.35),vK);}'))
      .replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_INSTANCING\nvWp=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;\n#else\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;\n#endif');
    s.fragmentShader = 'uniform vec4 cut;uniform float uT,uReal,uNight;' + pos + s.fragmentShader.replace('#include <map_fragment>', (extra ? 'if(cut.w>.5&&distance(vWp.xz,cut.xy)<cut.z)discard;' : 'if(vK>.985)discard;') + '\n#include <map_fragment>');
  }
  depth(tree) {                                  // shadows follow the sunk shape
    return (this.dm ||= {})[tree ? 't' : 'b'] ||= (() => { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); m.onBeforeCompile = s => this.sink(s, null, tree); m.customProgramCacheKey = () => (tree ? 'dt' : 'db'); return m; })();
  }
  // earth walls and floor shown where the ground is cut open over a tunnel
  makePit() {
    const n = 80, p = new Float32Array((n + 1) * 6), c = [], ix = []; for (let i = 0; i <= n; i++) { c.push(1, 1, 1, .62, .62, .64); if (i < n) { const a = i * 2; ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix);
    this.pit = new THREE.Group(); this.pitWall = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })); this.pitWall.frustumCulled = false;
    this.pitFloor = new THREE.Mesh(new THREE.CircleGeometry(1, 80).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial()); this.pitRim = new THREE.LineLoop(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), new THREE.LineBasicMaterial({ color: 0xffffff })); this.pitRim.frustumCulled = false;
    this.pit.add(this.pitWall, this.pitFloor, this.pitRim); this.pit.visible = false; this.scene.add(this.pit);
  }
  openPit(x, z, y, r) {                          // r = 0 closes it
    const on = r > 1; this.U.cut.value.set(x, z, r, on ? 1 : 0); this.pit.visible = on; if (!on) return;
    const a = this.pitWall.geometry.attributes.position, b = this.pitRim.geometry.attributes.position; for (let i = 0; i <= 80; i++) { const t = i / 80 * Math.PI * 2, X = x + Math.cos(t) * r, Z = z + Math.sin(t) * r, h = Math.max(this.h(X, Z), y - 1); a.setXYZ(i * 2, X, h, Z); a.setXYZ(i * 2 + 1, X, y - 2, Z); if (i < 80) b.setXYZ(i, X, h + .3, Z); }
    a.needsUpdate = b.needsUpdate = true; this.pitFloor.position.set(x, y - 2, z); this.pitFloor.scale.set(r, 1, r);
    const n = this.U.uNight.value, f = 1 - n * .72; this.pitWall.material.color.set(this.style === 'gris' ? 0xd3d8df : 0x8b7358).multiplyScalar(f); this.pitFloor.material.color.set(this.style === 'gris' ? 0xb9c0ca : 0x5c4d3d).multiplyScalar(f);
  }
  setStyle(k) { this.style = k; this.U.uReal.value = k === 'real' ? 1 : 0; for (const t of this.tiles) { t.lvl = Math.min(t.lvl, -1); this.free(t.b); this.free(t.t); this.free(t.s); t.b = t.t = t.s = undefined; } }
  // a tunnel only counts where the hill really covers it; near its mouths the line runs in a cutting instead
  cuttings(tracks) {
    this.dig = []; for (const p of tracks) { const n = p.length, g = p.map(q => q[3] === 1 ? this.h0(q[0], q[1]) - q[2] : -9); for (let i = 0; i < n; i++) { if (p[i][3] !== 1) continue; let j = i; while (j < n && p[j][3] === 1) j++; let a = i, b = j - 1; while (a <= b && g[a] < 7) a++; while (b >= a && g[b] < 7) b--; if (b - a < 4) { a = j; b = j - 1; } for (let k = i; k < j; k++) if (k < a || k > b) { p[k][3] = 0; if (g[k] > -.4) this.dig.push([p[k][0], p[k][1], Math.min(9, g[k] + .7)]); } i = j - 1; } }
  }
  h(x, z) { return this.h0(x, z) - this.carve(x, z); }
  // depth of river beds and road underpasses, from an 8 m mask per tile
  carve(x, z) {
    const i = Math.floor(x / W), j = Math.floor(z / W), k = i + ',' + j; if (!this.fine[k]) return 0; const m = this.wet[k] ??= this.wetMask(i, j); if (!m) return 0;
    const u = Math.max(0, Math.min((x - i * W) / 8 - .5, 254.999)), v = Math.max(0, Math.min((z - j * W) / 8 - .5, 254.999)), a = u | 0, b = v | 0, p = u - a, q = v - b, o = b * 256 + a;
    return ((m[o] * (1 - p) + m[o + 1] * p) * (1 - q) + (m[o + 256] * (1 - p) + m[o + 257] * p) * q) / 255 * 9.2;
  }
  wetMask(i, j) {
    const m = this.map[i + ',' + j] || {}, big = (m.v || []).filter(q => q[0] > 1), ox = i * W, oz = j * W, inT = (x, z) => x > ox - 90 && z > oz - 90 && x < ox + W + 90 && z < oz + W + 90, cuts = this.via.c.filter(c => inT(c[1], c[2])), dig = (this.dig || []).filter(d => inT(d[0], d[1])); if (!(m.w || []).length && !big.length && !cuts.length && !dig.length) return false;
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); g.scale(1 / 8, 1 / 8); g.lineCap = g.lineJoin = 'round';
    const path = (q, a, dx = 0, dz = 0) => { g.beginPath(); for (let n = a; n < q.length - 1; n += 2) n > a ? g.lineTo(q[n] - dx, q[n + 1] - dz) : g.moveTo(q[n] - dx, q[n + 1] - dz); };
    for (const [w, v] of [[30, 25], [22, 63], [15, 100], [9, 128]]) {
      g.strokeStyle = g.fillStyle = `rgb(${v},${v},${v})`; g.lineWidth = w; for (const rings of m.w || []) for (const q of rings) { path(q, 0); g.closePath(); g.stroke(); }
      g.lineWidth = 8 + w; for (const q of big) { path(q, 1); g.stroke(); }
      for (const q of cuts) { const n = (q.length - 1) / 2, t = Math.round(n * (.1 + .3 * v / 128)); g.lineWidth = q[0] + w * .7; path(q.slice(0, 1 + (n - t) * 2), 1 + t * 2, ox, oz); g.stroke(); }
    }
    g.fillStyle = '#808080'; for (const rings of m.w || []) { g.beginPath(); for (const q of rings) { for (let n = 0; n < q.length; n += 2) n ? g.lineTo(q[n], q[n + 1]) : g.moveTo(q[n], q[n + 1]); g.closePath(); } g.fill('evenodd'); }
    g.strokeStyle = '#000'; g.lineWidth = 17; g.lineCap = 'butt';            // the railway keeps its embankment
    for (const T of [this.via.B.p, this.via.S.p, ...this.via.x]) { g.beginPath(); let on = false; for (const p of T) { if (p[3] || !inT(p[0], p[1])) { on = false; continue; } on ? g.lineTo(p[0] - ox, p[1] - oz) : g.moveTo(p[0] - ox, p[1] - oz); on = true; } g.stroke(); }
    g.globalCompositeOperation = 'lighten'; for (const [r, f] of [[26, .35], [19, .7], [13, 1]]) for (const [x, z, h] of dig) { const v = h / 9.2 * 255 * f | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.arc(x - ox, z - oz, r, 0, 7); g.fill(); }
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
    // 4 x 4 bays; variant 0 plaster, 1 brick with balconies, 2 village house with shutters
    const facade = (v, night) => {
      const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), r = rnd(7 + v);
      const F = (x, y, w, h, f) => { g.fillStyle = f; g.fillRect(x, y, w, h); };
      F(0, 0, 512, 512, night ? '#000' : '#fff');
      if (!night && v === 1) for (let y = 0; y < 512; y += 5) for (let x = (y / 5 & 1) * 6 - 6; x < 512; x += 12) F(x, y, 11.2, 4.3, ['#f4e4dc', '#ffffff', '#ead5ca', '#f9efe9'][r() * 4 | 0]);
      if (!night && v !== 1) { g.globalAlpha = .05; for (let i = 0; i < 1500; i++) F(r() * 512, r() * 512, 2 + r() * 9, 1 + r() * 5, r() < .5 ? '#000' : '#fff'); g.globalAlpha = 1; }
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const bal = v === 1 && (i & 1), w = v === 2 ? 40 : bal ? 78 : 50, h = v === 2 ? 58 : bal ? 88 : 62, x = i * 128 + 64 - w / 2, y = j * 128 + (bal ? 22 : 30), lit = r() < .4, bl = r() < .45 ? r() * .75 : 0;
        if (night) { if (lit) { F(x, y + h * bl, w, h * (1 - bl), ['#ffd08a', '#ffbf69', '#ffe2b0', '#ffc98a'][r() * 4 | 0]); F(x + w / 2 - 1, y, 2, h, '#000'); } continue; }
        F(x - 6, y - 6, w + 12, h + 12, '#e6dfd4'); F(x, y, w, h, '#3f4c55'); const q = g.createLinearGradient(x, y, x + w, y + h); q.addColorStop(0, '#9db7c4'); q.addColorStop(.5, '#54656f'); q.addColorStop(1, '#2f3a41'); F(x, y, w, h, q);
        F(x, y, w, h * bl, '#d8d2c6'); for (let k = 3; k < h * bl; k += 5) F(x, y + k, w, 1, '#b9b2a5'); F(x + w / 2 - 2, y, 4, h, '#f3efe8'); F(x - 9, y + h + 4, w + 18, 5, '#cfc7b9');
        if (v === 2) for (const s of [-1, 1]) { const X = s < 0 ? x - 23 : x + w + 5; F(X, y - 3, 18, h + 6, '#5d7a5c'); for (let k = 2; k < h; k += 6) F(X + 2, y + k, 14, 2, '#4b654b'); }
        if (bal) { F(x - 14, y + h - 4, w + 28, 9, '#cbbfb0'); for (let k = -12; k < w + 14; k += 7) F(x + k, y + h - 34, 2.4, 32, '#4d4a48'); F(x - 14, y + h - 37, w + 28, 4, '#4d4a48'); }
      }
      if (!night) for (let j = 0; j < 4; j++) F(0, j * 128 + 124, 512, 3, v === 1 ? '#dfcabc' : '#ded6c9');
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t;
    };
    const tiles = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = rnd(4); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = 205 + r() * 50; g.fillStyle = `rgb(${v},${v * .97},${v * .95})`; g.fillRect(x * 16, y * 16, 16, 16); const q = g.createLinearGradient(x * 16, 0, x * 16 + 16, 0); q.addColorStop(0, 'rgba(0,0,0,.35)'); q.addColorStop(.5, 'rgba(255,255,255,.12)'); q.addColorStop(1, 'rgba(0,0,0,.3)'); g.fillStyle = q; g.fillRect(x * 16, y * 16, 16, 16); g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x * 16, y * 16 + 13, 16, 3); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const std = o => new THREE.MeshStandardMaterial({ roughness: .92, metalness: 0, ...o });
    return {
      ...Object.fromEntries([0, 1, 2].map(v => ['wall' + v, this.cutaway(std({ map: facade(v, false), emissiveMap: facade(v, true), emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, side: THREE.DoubleSide }))])),
      wallGris: this.cutaway(std({ vertexColors: true, side: THREE.DoubleSide })), roof: this.cutaway(std({ vertexColors: true, side: THREE.DoubleSide })), roofTile: this.cutaway(std({ map: tiles, vertexColors: true, side: THREE.DoubleSide })),
      tree: this.cutaway(std({ flatShading: true, vertexColors: true }), null, true), trunk: std({ color: 0x6b5a48 }),
      deck: std({ color: 0xffffff, side: THREE.DoubleSide }), stone: std({ color: 0xb9b2a5, side: THREE.DoubleSide }), dark: std({ color: 0x3b4044 }), platform: std({ color: 0xc7bcb0 }), edge: std({ color: 0xe6b24a }),
      ballast: std({ color: 0x8d8780, side: THREE.DoubleSide }), rail: std({ color: 0x8b8f92, roughness: .35, metalness: .6, side: THREE.DoubleSide }),
      lampGlow: new THREE.PointsMaterial({ size: 9, map: (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), q = g.createRadialGradient(16, 16, 0, 16, 16, 16); q.addColorStop(0, 'rgba(255,240,200,1)'); q.addColorStop(.3, 'rgba(255,196,110,.5)'); q.addColorStop(1, 'rgba(255,170,80,0)'); g.fillStyle = q; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
      glass: std({ color: 0xbfd6e2, transparent: true, opacity: .38, roughness: .1 }), pole: std({ color: 0x9aa3a5 }), wire: new THREE.LineBasicMaterial({ color: 0x5a6265, transparent: true, opacity: .7 })
    };
  }
  paint(t, res) {
    const c = document.createElement('canvas'); c.width = c.height = res;
    const g = c.getContext('2d'); g.scale(res / W, res / W); this.draw(g, t, res); return c;
  }
  // sharp ground around the point being watched, blended over the tile textures
  sharpen(x, z, on) {
    const S = 640, N = mobile ? 1536 : 2048, u = this.U.hiR.value; if (!on) { u.w = 0; return; }
    const same = this.hiK === this.style; if (u.w && same && Math.hypot(x - u.x - S / 2, z - u.y - S / 2) < 130) return;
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
    const line = (q, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (let i = 1; i < q.length; i += 2) i > 1 ? g.lineTo(q[i], q[i + 1]) : g.moveTo(q[i], q[i + 1]); g.stroke(); };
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
    const RW = [1.6, 4, 6.5, 9, 11, 17], min = 1.1 / s;
    const rs = (m.r || []).filter(q => P.plain ? q[0] > (res > 3000 ? -1 : res > 600 ? 0 : 2) : q[0] || res > 600).sort((a, b) => a[0] - b[0]);
    if (res > 600) for (const q of rs) if (q[0] > (P.plain ? 0 : 1)) line(q, RW[q[0]] + (P.plain ? 1.5 : 3.4), P.casing);
    for (const q of rs) if (q[0] > 1 || res > 400) line(q, Math.max(RW[q[0]], q[0] > 2 ? min : 0), q[0] === 0 ? P.path : q[0] < 5 ? P.road : P.big);
    if (res > 1000) { g.setLineDash([8, 10]); for (const q of rs) if (q[0] > 2) line(q, q[0] > 4 ? .8 : .45, P.dash || '#f7f4ec'); g.setLineDash([]); if (!P.plain) for (const q of rs) if (q[0] > 3 && res > 1500) { g.globalAlpha = .7; line(q, RW[q[0]] - .9, '#f7f4ec'); line(q, RW[q[0]] - 1.5, q[0] > 4 ? P.big : P.road); g.globalAlpha = 1; } }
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
    this.cutaway(mt, s => {
      s.vertexShader = 'attribute float zo;varying float vZo;varying vec3 vNw;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvZo=zo;vNw=normal;');
      s.fragmentShader = `uniform vec3 fm;uniform sampler2D hi;uniform vec4 hiR;varying float vZo;varying vec3 vNw;
float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
` + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
if(hiR.w>.5){vec2 hq=(vWp.xz-hiR.xy)/hiR.z,he=min(hq,1.-hq);float hm=smoothstep(0.,.07,min(he.x,he.y));if(hm>0.)sampledDiffuseColor=mix(sampledDiffuseColor,texture2D(hi,vec2(hq.x,1.-hq.y)),hm);}
float wat=smoothstep(.985,.9,sampledDiffuseColor.a);diffuseColor.rgb=sampledDiffuseColor.rgb;
float fd=clamp(1.-vViewPosition.z/520.,0.,1.);
if(uReal>.5){diffuseColor.rgb*=1.+(ns(vWp.xz*1.6)*.5+ns(vWp.xz*5.3)*.5-.5)*.36*fd*uReal*(1.-wat);
diffuseColor.rgb*=1.+(ns(vWp.xz*.013)-.5)*.2*uReal*(1.-wat);}
{vec3 nw=normalize(vNw);float sh=dot(nw,normalize(vec3(-.62,.62,.42)))-.638,hi2=smoothstep(30.,820.,vWp.y),k=mix(.3,.3,uReal)*(1.-uNight*.6);
diffuseColor.rgb*=clamp(1.+sh*k,.82,1.14);diffuseColor.rgb*=1.-(1.-nw.y)*mix(.2,.2,uReal);
diffuseColor.rgb*=mix(mix(vec3(.94,.96,.99),vec3(1.09,1.075,1.05),hi2),vec3(1.),uReal);}
if(wat>.01){float rip=ns(vWp.xz*.09+uT*.13)+ns(vWp.xz*.23-uT*.19);diffuseColor.rgb*=1.+wat*(rip-1.)*.16;}`)
        .replace('#include <opaque_fragment>', `if(uReal>.5){float cl=smoothstep(.5,.74,ns(vWp.xz*.0006+uT*.007)*.66+ns(vWp.xz*.0017-uT*.005)*.34);outgoingLight*=1.-cl*.3*(1.-uNight);}
if(wat>.01)outgoingLight+=wat*pow(ns(vWp.xz*1.1+uT*.7)*ns(vWp.xz*.9-uT*.6),6.)*2.2*(1.-uNight*.6);
#include <opaque_fragment>`)
        .replace('#include <fog_fragment>', '#include <fog_fragment>\nfloat gz=dot(gl_FragColor.rgb,vec3(.33));gl_FragColor.rgb=mix(mix(fm,vec3(gz),.28),gl_FragColor.rgb,smoothstep(.12,.8,vZo));gl_FragColor.rgb=mix(fm,gl_FragColor.rgb,smoothstep(.01,.12,vZo));if(cut.w>.5)gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(1.),.75*smoothstep(1.6,0.,abs(distance(vWp.xz,cut.xy)-cut.z)));');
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
      { let x = 0, z = 0; for (const v of p) { x += v.x / p.length; z += v.y / p.length; } const rad = Math.sqrt(A / Math.PI) * 1.05, tp = y1 + (p.length === 4 && A < 460 ? 3 : 0); for (const d of [...W3, RF, RT]) while (d.y.length < d.p.length / 3) { d.b.push(x, z, rad, tp); d.y.push(base); } }
    }
    const G = new THREE.Group(), mk = (d, m) => { if (!d.i.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(d.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(d.c, 3)); g.setAttribute('bc', new THREE.Float32BufferAttribute(d.b, 4)); g.setAttribute('bb', new THREE.Float32BufferAttribute(d.y, 1)); if (d.u) g.setAttribute('uv', new THREE.Float32BufferAttribute(d.u, 2)); g.setIndex(d.i); d.n ? g.setAttribute('normal', new THREE.Float32BufferAttribute(d.n, 3)) : g.computeVertexNormals(); const x = new THREE.Mesh(g, m); x.customDepthMaterial = this.depth(false); x.castShadow = x.receiveShadow = true; G.add(x); };
    W3.forEach((w, v) => mk(w, plain ? this.mats.wallGris : this.mats['wall' + v])); mk(RF, this.mats.roof); mk(RT, plain ? this.mats.roof : this.mats.roofTile); if (!G.children.length) return null;
    G.position.set(t.x * W, 0, t.y * W); return G;
  }
  // street lights, only seen at night in the realistic style
  lights(t) {
    const m = this.map[t.k], p = []; if (!m || PAL[this.style].plain) return null;
    for (const q of m.r || []) if (q[0] > 1) for (let i = 1, acc = 0; i < q.length - 3 && p.length < 4200; i += 2) { const dx = q[i + 2] - q[i], dz = q[i + 3] - q[i + 1], l = Math.hypot(dx, dz); while (acc < l) { const x = q[i] + dx * acc / l - dz / l * 4.5, z = q[i + 1] + dz * acc / l + dx / l * 4.5; if (x > 0 && z > 0 && x < W && z < W && this.zone(t.x * W + x, t.y * W + z) > .5) p.push(x, this.h(t.x * W + x, t.y * W + z) + 6.5, z); acc += 36; } acc -= l; }
    if (!p.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const o = new THREE.Points(g, this.mats.lampGlow); o.position.set(t.x * W, 0, t.y * W); return o;
  }
  trees(t) {
    const m = this.map[t.k]; if (!m || !this.fine[t.k] || PAL[this.style].plain) return null; const plain = false;
    const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }); g.scale(n / W, n / W);
    g.fillStyle = '#300'; g.fillRect(0, 0, W, W); g.fillStyle = '#f00';
    for (const rings of m.f || []) { g.beginPath(); for (const q of rings) { for (let i = 0; i < q.length; i += 2) i ? g.lineTo(q[i], q[i + 1]) : g.moveTo(q[i], q[i + 1]); g.closePath(); } g.fill('evenodd'); }
    g.fillStyle = g.strokeStyle = '#000'; g.lineCap = 'round';
    for (const rings of m.w || []) { g.beginPath(); const q = rings[0]; for (let i = 0; i < q.length; i += 2) i ? g.lineTo(q[i], q[i + 1]) : g.moveTo(q[i], q[i + 1]); g.fill(); }
    for (const q of [...(m.r || []), ...(m.v || [])]) { g.lineWidth = 16; g.beginPath(); for (let i = 1; i < q.length; i += 2) i > 1 ? g.lineTo(q[i], q[i + 1]) : g.moveTo(q[i], q[i + 1]); g.stroke(); }
    for (const q of this.bld[t.k] || []) { g.lineWidth = 12; g.beginPath(); for (let i = 2; i < q.length; i += 2) i > 2 ? g.lineTo(q[i] / 2, q[i + 1] / 2) : g.moveTo(q[i] / 2, q[i + 1] / 2); g.closePath(); g.fill(); g.stroke(); }
    g.lineWidth = 26; for (const l of this.lines || []) { g.beginPath(); let on = false; for (const p of l) { const x = p[0] - t.x * W, y = p[1] - t.y * W; if (x < -99 || y < -99 || x > W + 99 || y > W + 99) { on = false; continue; } on ? g.lineTo(x, y) : g.moveTo(x, y); on = true; } g.stroke(); }
    const d = g.getImageData(0, 0, n, n).data, r = rnd(t.x * 17 + t.y * 131), A = [[], []];
    for (let i = 0; i < Q.trees * (plain ? 1.3 : 2.4) && A[0].length + A[1].length < Q.trees * (plain ? .55 : 1); i++) {
      const x = r() * W, z = r() * W, v = d[((z * n / W | 0) * n + (x * n / W | 0)) * 4];
      if (this.zone(t.x * W + x, t.y * W + z) < .5) continue;
      if (v > 200 || v > 20 && r() < .07) A[v > 200 && r() < .6 ? 0 : 1].push([x, z, v > 200 ? 1 : .7]);
    }
    const G = new THREE.Group(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), col = new THREE.Color();
    if (!World.geo) {
      const join = L => { const P = [], N = [], C = []; for (const [g0, c] of L) { const g = g0.index ? g0.toNonIndexed() : g0; P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) C.push(...c); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g; };
      const cone = (r, h, y) => new THREE.ConeGeometry(r, h, 7, 1, true).translate(0, y, 0), ico = (r, x, y, z) => new THREE.IcosahedronGeometry(r, 0).rotateY(x).translate(x, y, z), tr = [new THREE.CylinderGeometry(.22, .4, 3.4, 5, 1, true).translate(0, 1.7, 0), [.9, .62, .5]];
      World.geo = [join([[cone(3.1, 6, 5), [.78, .8, .78]], [cone(2.4, 5.2, 8.3), [.92, .94, .9]], [cone(1.5, 4.4, 11.4), [1.08, 1.1, 1.02]], tr]), join([[ico(3.2, 0, 5.4, 0), [.88, .9, .86]], [ico(2.3, 1.9, 6.4, .7), [1.05, 1.06, .98]], [ico(2.1, -1.6, 6.9, -.8), [1.12, 1.12, 1]], tr])];
    }
    A.forEach((a, k) => {
      if (!a.length) return; const im = new THREE.InstancedMesh(World.geo[k], this.mats.tree, a.length);
      a.forEach(([x, z, s], i) => { const f = s * (.75 + r() * .75); im.setMatrixAt(i, M.compose(P.set(x, this.h(t.x * W + x, t.y * W + z) - .4, z), q.setFromAxisAngle(S.set(0, 1, 0), r() * 6), S.set(f, f * (.85 + r() * .4), f))); im.setColorAt(i, col.setHSL(...PAL[this.style].tree(k, r))); });
      im.customDepthMaterial = this.depth(true); im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); G.add(im);
    });
    G.position.set(t.x * W, 0, t.y * W); return G;
  }
  free(o) { if (!o) return; this.group.remove(o); o.traverse(m => { if (m.isInstancedMesh) m.dispose(); else if (m.geometry) m.geometry.dispose(); if (m.material?.map && !Object.values(this.mats).includes(m.material)) { m.material.map.dispose(); m.material.dispose(); } }); }
  // freshly built towns rise out of the ground
  animate(now) { for (const t of this.tiles) if (t.b && t.b.position.y < 0) { const u = Math.min(1, (now - t.bt) / 1100); t.b.position.y = u === 1 ? 0 : -34 * (1 - u) ** 3; } }
  // builds at most `budget` ms of work; returns pending count
  update(tx, tz, dist, budget = 9) {
    const t0 = performance.now(), hi = dist < 5200, jobs = [];
    for (const t of this.tiles) {
      const d = Math.hypot(t.cx - tx, t.cz - tz), fine = !!this.fine[t.k];
      const want = !hi || !fine ? (fine && d < Q.midR * 1.4 ? 1 : 0) : d < Q.nearR && dist < 2200 ? 2 : d < Q.midR ? 1 : 0;
      if (t.lvl < 0 || (want > t.lvl) || (want < t.lvl && d > Q.midR * 1.6)) jobs.push([d + (t.lvl < 0 ? 0 : 1200), 'g', t, want]);
      const wb = fine && d < Q.bldR, wt = fine && d < Q.treeR && dist < 4500;
      if (wb && t.b === undefined) jobs.push([d + 900, 'b', t]); else if (t.b && d > Q.bldR * 1.7) { this.free(t.b); t.b = undefined; }
      if (wt && t.t === undefined) jobs.push([d + 1300, 't', t]); else if (t.t && d > Q.treeR * 1.8) { this.free(t.t); t.t = undefined; }
      if (wb && t.s === undefined && this.style === 'real') jobs.push([d + 1500, 's', t]); else if (t.s && d > Q.bldR * 1.7) { this.free(t.s); t.s = undefined; }
    }
    jobs.sort((a, b) => a[0] - b[0]); let n = 0;
    for (const [, k, t, w] of jobs) {
      if (k === 'g') { const m = this.ground(t, w); this.free(t.g); this.group.add(t.g = m); t.lvl = w; }
      if (k === 'b') { t.b = this.buildings(t); if (t.b) { this.group.add(t.b); t.bt = performance.now(); t.b.position.y = this.instant ? 0 : -34; } }
      if (k === 's') { t.s = this.lights(t); if (t.s) this.group.add(t.s); }
      if (k === 't') { t.t = this.trees(t); if (t.t) this.group.add(t.t); }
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

// road bridges over the rivers and flyovers over the line
function decks(world, G) {
  const M = world.mats, top = { p: [], i: [] }, bod = { p: [], i: [] };
  const run = (pts, w, y, low) => {                // ribbon with parapets; `low` gives the bottom of its sides
    let a = -1, b = -1; pts.forEach(([x, z], k) => {
      const m = pts[Math.max(0, k - 1)], n = pts[Math.min(pts.length - 1, k + 1)], l = Math.hypot(n[0] - m[0], n[1] - m[1]) || 1, sx = -(n[1] - m[1]) / l * w / 2, sz = (n[0] - m[0]) / l * w / 2, Y = y[k], L = low[k];
      const o = top.p.length / 3; top.p.push(x - sx, Y, z - sz, x + sx, Y, z + sz); if (a >= 0) top.i.push(a, a + 1, o, a + 1, o + 1, o); a = o;
      const q = bod.p.length / 3, e = 1 + .5 / w; for (const [f, h] of [[-1, Y], [-1, Y + .75], [-e, Y + .75], [-e, L], [e, L], [e, Y + .75], [1, Y + .75], [1, Y]]) bod.p.push(x + sx * f, h, z + sz * f); if (b >= 0) for (let c = 0; c < 7; c++) bod.i.push(b + c, q + c, b + c + 1, b + c + 1, q + c, q + c + 1); b = q;
    });
  };
  const pier = (x, z, y0, y1, r) => { const g = new THREE.CylinderGeometry(r, r, y1 - y0, 10).translate(x, (y0 + y1) / 2, z), o = bod.p.length / 3; bod.p.push(...g.attributes.position.array); for (const i of g.index.array) bod.i.push(i + o); };
  const pairs = (q, a) => { const o = []; for (let i = a; i < q.length; i += 2) o.push([q[i], q[i + 1]]); return o; };
  for (const q of world.via.r) {
    const p = pairs(q, 1), n = p.length - 1, a = world.h0(...p[0]) + .35, b = world.h0(...p[n]) + .35, y = p.map((_, i) => a + (b - a) * i / n + Math.sin(i / n * Math.PI) * .5); run(p, q[0], y, y.map(v => v - .9)); if (n > 4) for (let i = 3; i < n - 1; i += 4) pier(...p[i], world.h(...p[i]) - 1, y[i] - .5, .7);
  }
  const ease = v => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };
  for (const q of world.via.o) {
    const p = pairs(q, 3), c = q[1]; let d = 0; const D = p.map((v, i) => i ? d += Math.hypot(v[0] - p[i - 1][0], v[1] - p[i - 1][1]) : 0), all = d, g = p.map(v => world.h0(...v)), Y = q[2] * RELIEF + 8.3;
    const y = p.map((_, i) => { const s = D[i] - c, e = s < 0 ? c : all - c; return Math.max(g[i] + .3, g[i] + .3 + (Y - g[i]) * ease(1.15 - Math.abs(s) / e)); }); run(p, q[0], y, y.map((v, i) => Math.abs(D[i] - c) < 24 ? v - 1 : Math.min(v - 1, g[i] - 1.5)));
  }
  const mk = (d, m) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(d.p, 3)); g.setIndex(d.i); const f = g.toNonIndexed(); f.computeVertexNormals(); const o = new THREE.Mesh(f, m); o.castShadow = o.receiveShadow = o.userData.deck = true; G.add(o); }; mk(top, M.deck); mk(bod, M.stone);
}

export function buildRailway(world, tracks, split, names, via, under) {
  const M = world.mats, G = new THREE.Group(), r0 = rnd(9);
  // ballast with painted sleepers, 2.4 m of track per repeat, the same for main lines and sidings
  const bed = plain => { const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), r = rnd(3), px = m => (m + 1.6) / 3.2 * 512; g.fillStyle = plain ? '#b9c0ca' : '#8f8880'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) { const v = plain ? 176 + r() * 34 : 105 + r() * 95, z = 2.5 + r() * 4; g.fillStyle = `rgb(${v},${v * (plain ? 1.03 : .96)},${v * (plain ? 1.08 : .91)})`; g.beginPath(); g.ellipse(r() * 512, r() * 512, z, z * .7, r() * 3, 0, 7); g.fill(); }
    if (!plain) { g.fillStyle = 'rgba(92,62,40,.28)'; for (const m of [-.52, .52]) g.fillRect(px(m) - 26, 0, 52, 512); }
    for (let k = 0; k < 4; k++) { const y = k * 128 + 44; g.fillStyle = 'rgba(20,26,36,.28)'; g.fillRect(px(-.97), y + 4, px(.97) - px(-.97) + 5, 46); g.fillStyle = plain ? '#eceff3' : '#b9b2a8'; g.fillRect(px(-.97), y, px(.97) - px(-.97), 42); g.fillStyle = plain ? '#d5dae1' : '#a19a90'; g.fillRect(px(-.97), y + 32, px(.97) - px(-.97), 10); g.fillStyle = plain ? '#8d97a5' : '#5b4c41'; for (const m of [-.52, .52]) g.fillRect(px(m) - 20, y + 8, 40, 24); }
    const t = new THREE.CanvasTexture(c); t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; t.colorSpace = THREE.SRGBColorSpace; return t; };
  const std = o => new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide, ...o });
  const mTop = std({ map: bed(false) }), mPlain = std({ map: bed(true) }), mBed = std({ color: 0xc9cdd3 }), mEdge = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }), mTube = std({ color: 0x77716a, side: THREE.FrontSide, emissive: 0x3a352d }), mHead = std({ color: 0xd4d9dc, roughness: .22, metalness: .75 }), mStrip = new THREE.MeshBasicMaterial({ color: 0xfff1cf });
  const tops = [], beds = [], poles = [], pillars = [], lamps = [], posts = [];
  const mk = (p, i, m, u) => { if (!i.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (u) g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(i); g.computeVertexNormals(); const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.castShadow = m === M.stone || m === M.platform; G.add(o); return o; };
  const strip = (P, I, prev, pts) => { const o = P.length / 3; for (const q of pts) P.push(q[0], q[1], q[2]); if (prev >= 0) for (let k = 0; k < pts.length - 1; k++) I.push(prev + k, o + k, prev + k + 1, prev + k + 1, o + k, o + k + 1); return o; };
  const sideOf = (P, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  const TUBE = [[-1.55, -.03], [-2.3, -.03], [-2.35, 2.9], [-1.9, 4.6], [-.9, 5.5], [0, 5.7], [.9, 5.5], [1.9, 4.6], [2.35, 2.9], [2.3, -.03], [1.55, -.03]], HALL = [[-1.55, -.03], [-6.4, -.03], [-6.5, 4.4], [-5.4, 6.2], [-2.6, 7.2], [0, 7.5], [2.6, 7.2], [5.4, 6.2], [6.5, 4.4], [6.4, -.03], [1.55, -.03]];
  // one stretch of track: ballast, rails, bridges, tunnel lining and overhead line
  function lay(P, step, s0, opt) {
    const n = P.length, halls = opt.halls || [];
    for (let c = s0; c < n - 1; c += 120) {
      const e = Math.min(n - 1, c + 120), A = { tp: [], tu: [], ti: [], bp: [], bi: [], rp: [], ri: [], hp: [], hi: [], sp: [], si: [], qp: [], qi: [], wire: [] };
      let pt = -1, pb = -1, pr = [-1, -1], ph = [-1, -1], ps = -1, pq = -1;
      for (let i = c; i <= e; i++) {
        const [x, z, y0, k = 0] = P[i], y = y0 - (opt.low || 0), [sx, sz] = sideOf(P, i), at = (o, dy) => [x + sx * o, y + dy, z + sz * o];
        const o = A.tp.length / 3; A.tp.push(...at(-1.6, 0), ...at(1.6, 0)); A.tu.push(0, i * step / 2.4, 1, i * step / 2.4); if (pt >= 0) A.ti.push(pt, o, pt + 1, pt + 1, o, o + 1); pt = o;
        if (k === 2) {
          pb = -1; ps = strip(A.sp, A.si, ps, [at(-2.7, .85), at(-2.4, .85), at(-2.4, -.15), at(2.4, -.15), at(2.4, .85), at(2.7, .85), at(2.7, -1.5), at(-2.7, -1.5), at(-2.7, .85)]);
          if (i % 2 === 0) { const g = world.h(x, z); if (y - g > 2.5) pillars.push([x, z, y - 1.4, g - 2, Math.atan2(sx, sz)]); }
        } else if (k === 1) ps = pb = -1; else { ps = -1; pb = strip(A.bp, A.bi, pb, [at(-4.6, -3), at(-1.6, -.02), at(1.6, -.02), at(4.6, -3)]); }
        if (k === 1) { const hall = halls.some(h => Math.abs(i - h) <= 7); pq = strip(A.qp, A.qi, pq, (hall ? HALL : TUBE).map(q => at(...q))); if (!hall && i % 3 === 0) lamps.push([...at(-2.1, 3.3), Math.atan2(sx, sz)]); } else pq = -1;
        [-.52, .52].forEach((g, j) => { pr[j] = strip(A.rp, A.ri, pr[j], [at(g - .075, .05), at(g - .07, .085), at(g - .014, .105), at(g - .02, .17), at(g + .02, .17), at(g + .014, .105), at(g + .07, .085), at(g + .075, .05)]); ph[j] = strip(A.hp, A.hi, ph[j], [at(g - .036, .168), at(g - .036, .2), at(g + .036, .2), at(g + .036, .168)]); });
        if (opt.wire && i < e && opt.wire(i)) {
          const N = P[i + 1], h = j => 6.35 - .75 * (1 - Math.abs((j % 5) / 2.5 - 1)), t = P[i + 1][3] === 1 || k === 1; A.wire.push(x, y + 5.15, z, N[0], N[2] + 5.15, N[1]);
          if (!t) { A.wire.push(x, y + h(i), z, N[0], N[2] + h(i + 1), N[1], x, y + 5.15, z, x, y + h(i), z); }
          if (i % 5 === 0 && !k) poles.push([...at(2.75, -.8), Math.atan2(sx, sz)]);
        }
      }
      tops.push(mk(A.tp, A.ti, mTop, A.tu)); beds.push(mk(A.bp, A.bi, M.ballast)); mk(A.rp, A.ri, M.rail); mk(A.hp, A.hi, mHead); mk(A.sp, A.si, M.stone); mk(A.qp, A.qi, mTube);
      if (A.wire.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(A.wire, 3)); const w = new THREE.LineSegments(g, M.wire); G.add(w); }
    }
  }
  const board = text => { const c = document.createElement('canvas'); c.width = 512; c.height = 96; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 96); g.fillStyle = '#7c1f63'; g.fillRect(0, 0, 512, 12); g.fillStyle = '#14161a'; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = 54; do g.font = `700 ${s}px Figtree,sans-serif`; while (g.measureText(text).width > 480 && --s > 20); g.fillText(text, 256, 56); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }); };
  tracks.forEach((T, ti) => {
    const s0 = ti ? split - 2 : 0, n = T.p.length, halls = T.stops.filter((_, q) => under.has(names[ti][q][0])); lay(T.p, T.step, s0, { halls, wire: i => !ti || i < split });
    for (let i = Math.max(s0, 1); i < n; i++) if ((T.p[i][3] === 1) !== (T.p[i - 1][3] === 1)) {      // tunnel mouths
      const [x, z, y] = T.p[i], [sx, sz] = sideOf(T.p, i), g = new THREE.Group(), inward = T.p[i][3] !== 1, sh = new THREE.Shape(); sh.moveTo(-6.5, -2); sh.lineTo(6.5, -2); sh.lineTo(6.5, 7.2); sh.lineTo(-6.5, 7.2); const ho = new THREE.Path(); ho.moveTo(-2.4, -1.9); ho.lineTo(-2.4, 3.2); ho.absarc(0, 3.2, 2.4, Math.PI, 0, true); ho.lineTo(2.4, -1.9); sh.holes.push(ho);
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 1.4, bevelEnabled: false }), M.stone), rim = new THREE.Mesh(new THREE.TorusGeometry(2.6, .28, 6, 20, Math.PI).translate(0, 3.2, inward ? 1.5 : -.1), M.platform), b = new THREE.Mesh(new THREE.PlaneGeometry(5, 8), new THREE.MeshBasicMaterial({ color: 0x0b0d0e, side: THREE.FrontSide })); m.castShadow = true; b.position.set(0, 2, .05); if (!inward) b.rotation.y = Math.PI; g.add(m, rim, b);
      g.position.set(x, y, z); g.rotation.y = Math.atan2(-sz, sx); G.add(g);
    }
    T.stops.forEach((si, q) => {
      if (ti && si < split) return; const [id, label] = names[ti][q], deep = under.has(id), [lo0, hi0] = via[ti].pl[q], lo = lo0 < -2.2 ? lo0 : 0, hi = hi0 > 2.2 ? hi0 : 0, sides = deep ? [[-1, 1.55], [1, 1.55]] : hi - lo > 2.2 ? [[-1, 1.55 - lo], [1, 1.55 + hi]] : [[-1, 1.55]], mat = board(label), a = Math.max(0, si - 4), b = Math.min(n - 1, si + 4), wd = deep ? 4.6 : 3.7;
      for (const [s, off] of sides) {
        const pp = [], pi = [], ep = [], ei = [], tp = [], tI = []; let l = -1, l2 = -1, l3 = -1;
        for (let i = a; i <= b; i++) { const [x, z, y] = T.p[i], [sx, sz] = sideOf(T.p, i), at = (o, dy) => [x + sx * o * s, y + dy, z + sz * o * s]; l = strip(pp, pi, l, [at(off, -1), at(off, .95), at(off + wd, .95), at(off + wd, deep ? .9 : -2.5)]); l2 = strip(ep, ei, l2, [at(off + .45, .965), at(off + .75, .965)]); l3 = strip(tp, tI, l3, [at(off + .02, .97), at(off + .16, .97)]); }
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
      if (deep) {                                // street entrance over an underground station
        const [x, z] = T.p[si], [sx, sz] = sideOf(T.p, si), X = x + sx * 11, Z = z + sz * 11, g = new THREE.Group(), add = (w, h, d, m, a, b, c) => { const e = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); e.position.set(a, b, c); e.castShadow = true; g.add(e); }; add(4, .2, 7, M.dark, 0, 3.1, 0); for (const k of [-1.9, 1.9]) add(.08, 3, 6.8, M.glass, k, 1.5, 0); add(3.7, .1, 6.6, M.dark, 0, .1, 0); add(.2, 6, .2, M.pole, 2.6, 3, 3.6); const m = new THREE.Mesh(new THREE.PlaneGeometry(3.4, .64), mat); m.position.set(0, 3.6, 3.52); g.add(m); g.position.set(X, world.h(X, Z), Z); g.rotation.y = Math.atan2(-sz, sx); G.add(g); g.userData.top = true; entrances.push(g);
      }
    });
  });
  for (const P of via[2]) lay(P, 9, 0, { low: .03 });
  instance(new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), M.stone, pillars, (v, p, q, s) => { p.set(v[0], v[3], v[1]); q.setFromAxisAngle(UP, v[4]); s.set(1.5, v[2] - v[3], 3.6); }, G);
  instance(mergeColored([[boxG(.24, 7.6, .24, 0, 3.8, 0), [1, 1, 1]], [boxG(.5, .5, .5, 0, .2, 0), [.8, .8, .8]], [boxG(.07, .07, 2.9, 0, 7, -1.4), [1, 1, 1]], [boxG(.06, .06, 2.7, 0, 6.1, -1.35), [1, 1, 1]], [new THREE.CylinderGeometry(.09, .09, .5, 6).rotateX(Math.PI / 2).translate(0, 7, -.45), [.65, .32, .25]], [new THREE.CylinderGeometry(.09, .09, .5, 6).rotateX(Math.PI / 2).translate(0, 6.1, -.45), [.65, .32, .25]]]), new THREE.MeshStandardMaterial({ color: 0xaab2b5, vertexColors: true, roughness: .7 }), poles, (v, p, q) => { p.set(v[0], v[1], v[2]); q.setFromAxisAngle(UP, v[3]); }, G);
  instance(new THREE.BoxGeometry(.1, .16, 1), mStrip, lamps, (v, p, q, s) => { p.set(v[0], v[1], v[2]); q.setFromAxisAngle(UP, v[3]); if (v[4]) s.set(2.4, .6, v[4]); }, G, false);
  instance(new THREE.BoxGeometry(.11, 1, .11).translate(0, .5, 0), M.pole, posts, (v, p, q, s) => { p.set(v[0], v[1], v[2]); s.set(1, v[v.length - 1], 1); }, G);
  instance(new THREE.BoxGeometry(.32, .1, 1), mStrip, posts.filter(v => v.length > 4), (v, p, q) => { p.set(v[0], v[1] + 5, v[2]); q.setFromAxisAngle(UP, v[3]); }, G, false);
  decks(world, G);
  G.setStyle = k => {
    const p = PAL[k].plain; tops.forEach(m => m && (m.material = p ? mPlain : mTop)); beds.forEach(m => m && (m.material = p ? mBed : M.ballast));
    M.stone.color.set(p ? 0xe9eaec : 0xb9b2a5); M.platform.color.set(p ? 0xf4f5f6 : 0xbdb4a9); M.dark.color.set(p ? 0xd3d7dc : 0x3b4044); M.edge.color.set(p ? 0xd9dde2 : 0xe6b24a); mTube.color.set(p ? 0xb4bac2 : 0x8d857b); M.deck.color.set(p ? 0xffffff : 0xa9a8a4); M.pole.color.set(p ? 0xb9c0c7 : 0x9aa3a5);
  };
  G.updateMatrixWorld(true); const bins = new Map(), old = []; G.traverse(o => { if (!o.isMesh || o.isInstancedMesh || o.userData.deck) return; o.geometry.computeBoundingSphere(); const c = o.geometry.boundingSphere.center.clone().applyMatrix4(o.matrixWorld), k = [o.material.uuid, Math.floor(c.x / W), Math.floor(c.z / W), +o.castShadow, +!!o.geometry.attributes.uv].join(); (bins.get(k) || bins.set(k, []).get(k)).push(o); old.push(o); });
  const all = []; for (const L of bins.values()) { const out = {}; let n = 0; const ix = [], N3 = new THREE.Matrix3(), v = new THREE.Vector3(); for (const a of ['position', 'normal', 'uv']) if (L[0].geometry.attributes[a]) out[a] = []; for (const o of L) { const A = o.geometry.attributes, c = A.position.count; N3.getNormalMatrix(o.matrixWorld); for (let i = 0; i < c; i++) { v.fromBufferAttribute(A.position, i).applyMatrix4(o.matrixWorld); out.position.push(v.x, v.y, v.z); v.fromBufferAttribute(A.normal, i).applyMatrix3(N3).normalize(); out.normal.push(v.x, v.y, v.z); if (out.uv) out.uv.push(A.uv.getX(i), A.uv.getY(i)); } if (o.geometry.index) for (const i of o.geometry.index.array) ix.push(i + n); else for (let i = 0; i < c; i++) ix.push(i + n); n += c; }
    const g = new THREE.BufferGeometry(); for (const a in out) g.setAttribute(a, new THREE.Float32BufferAttribute(out[a], a === 'uv' ? 2 : 3)); g.setIndex(ix); const m = new THREE.Mesh(g, L[0].material); m.castShadow = L[0].castShadow; m.receiveShadow = L[0].receiveShadow; all.push(m); }
  for (const o of old) { o.removeFromParent(); o.geometry.dispose(); } G.add(...all); tops.length = beds.length = 0; tops.push(...all.filter(m => m.material === mTop)); beds.push(...all.filter(m => m.material === M.ballast));
  G.traverse(o => { o.renderOrder = o.userData.deck ? 0 : 2; });   // after the tint of hidden trains, so masts in front of one are not stained
  world.scene.add(G); return G;
}
const entrances = [];

// cars on the real road network, realistic style only
export class Traffic {
  constructor(world) {
    this.w = world; this.n = mobile ? 70 : 150; const glass = [.1, .12, .15], tyre = [.06, .06, .07];
    const wheel = (x, z) => [new THREE.CylinderGeometry(.33, .33, .22, 10).rotateZ(Math.PI / 2).translate(x, .33, z), tyre], body = mergeColored([[boxG(1.78, .62, 4.2, 0, .66, 0), [1, 1, 1]], [boxG(1.6, .52, 2.2, 0, 1.2, -.2), glass], [boxG(1.5, .06, 2, 0, 1.48, -.2), [1, 1, 1]], wheel(-.8, 1.3), wheel(.8, 1.3), wheel(-.8, -1.3), wheel(.8, -1.3)]);
    this.m = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: .25 }), this.n); this.m.castShadow = true;
    this.l = new THREE.InstancedMesh(mergeColored([[boxG(.35, .16, .08, -.6, .74, 2.12), [3, 2.8, 2.2]], [boxG(.35, .16, .08, .6, .74, 2.12), [3, 2.8, 2.2]], [boxG(.35, .14, .08, -.62, .78, -2.12), [2.2, .1, .08]], [boxG(.35, .14, .08, .62, .78, -2.12), [2.2, .1, .08]]]), new THREE.MeshBasicMaterial({ vertexColors: true }), this.n);
    for (const m of [this.m, this.l]) { m.frustumCulled = false; m.visible = false; world.scene.add(m); } const c = new THREE.Color(), P = ['#f2f3f4', '#d9dcde', '#8b9094', '#2b2f34', '#7f1d22', '#1e3a66', '#c9b28a', '#3f5a48']; for (let i = 0; i < this.n; i++) this.m.setColorAt(i, c.set(P[i * 7 % 8]));
    this.cars = []; this.at = new THREE.Vector3(1e9, 0, 0); this.X = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3();
  }
  roads(x, z) {
    this.at.set(x, 0, z); this.rd = []; const R = 1500; for (const t of this.w.tiles) if (Math.hypot(t.cx - x, t.cz - z) < R + 1400) for (const q of this.w.map[t.k]?.r || []) if (q[0] > 1 && q.length > 6) { const p = []; let l = 0; for (let i = 1; i < q.length; i += 2) { const X = t.x * W + q[i], Z = t.y * W + q[i + 1]; if (p.length) l += Math.hypot(X - p.at(-1)[0], Z - p.at(-1)[1]); p.push([X, Z, l]); } if (l > 60 && Math.hypot(p[0][0] - x, p[0][1] - z) < R && this.w.zone(p[0][0], p[0][1]) > .5) this.rd.push({ p, l, c: q[0] }); }
    this.tot = this.rd.reduce((a, r) => a + r.l * (r.c > 2 ? 2 : 1), 0); this.cars = this.rd.length ? Array.from({ length: Math.min(this.n, this.tot / 130 | 0) }, () => this.spawn(Math.random())) : [];
  }
  spawn(u) { let k = Math.random() * this.tot, r = this.rd[0]; for (const q of this.rd) { k -= q.l * (q.c > 2 ? 2 : 1); if (k < 0) { r = q; break; } } return { r, d: u * r.l, f: Math.random() < .5 ? 1 : -1, v: [0, 0, 7, 12, 15, 24][r.c] * (.8 + Math.random() * .4) }; }
  update(dt, x, z, on, night) {
    this.m.visible = on; this.l.visible = on && night > .3; if (!on) return; if (Math.hypot(this.at.x - x, this.at.z - z) > 700) this.roads(x, z);
    for (let i = 0; i < this.n; i++) {
      let c = this.cars[i]; if (!c) { this.X.makeScale(0, 0, 0); this.m.setMatrixAt(i, this.X); this.l.setMatrixAt(i, this.X); continue; }
      c.d += c.v * dt; if (c.d > c.r.l) c = this.cars[i] = this.spawn(0); const D = c.f > 0 ? c.d : c.r.l - c.d, P = c.r.p; let k = 1; while (k < P.length - 1 && P[k][2] < D) k++; const a = P[k - 1], b = P[k], L = b[2] - a[2] || 1, u = (D - a[2]) / L, dx = (b[0] - a[0]) / L * c.f, dz = (b[1] - a[1]) / L * c.f, o = c.r.c > 2 ? 2 : 1.5, X = a[0] + (b[0] - a[0]) * u - dz * o, Z = a[1] + (b[1] - a[1]) * u + dx * o, cut = this.w.U.cut.value, e = Math.min(1, c.d / 8, (c.r.l - c.d) / 8) * (cut.w && Math.hypot(X - cut.x, Z - cut.y) < cut.z ? 0 : 1);
      this.p.set(X, this.w.h(X, Z) + .06, Z); c.a = c.a == null ? Math.atan2(dx, dz) : c.a + Math.atan2(Math.sin(Math.atan2(dx, dz) - c.a), Math.cos(Math.atan2(dx, dz) - c.a)) * Math.min(1, dt * 6); this.q.setFromAxisAngle(UP, c.a); this.s.setScalar(e); this.X.compose(this.p, this.q, this.s); this.m.setMatrixAt(i, this.X); this.l.setMatrixAt(i, this.X);
    }
    this.m.instanceMatrix.needsUpdate = this.l.instanceMatrix.needsUpdate = true;
  }
}
