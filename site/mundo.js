// Terrain, buildings, forest and railway. World axes: x east, y up, z south (metres).
import * as THREE from 'three';
import { site } from './sitios.js';
import { mouth, fade } from './bocas.js';
// road widths: track, service, street, road, main road, one carriageway of a motorway, slip road
const RW = [1.6, 3.4, 5.6, 7, 8.4, 9.4, 5.8];

export const W = 2048;
export const RELIEF = 1;                         // heights as they really are
const BAKED = RELIEF / 1.5;                       // roads, bridges and earthworks were worked out on a ground half as high again
const PAL = {
  gris: { plain: true, land: '#e3e7e8', urban: '#e3e7e8', water: '#9fcbe8', road: '#c3cad2', main: '#bfc6cf', big: '#b9c1cb', walk: '#eae8e3', casing: '#f4f5f6', gold: '#f4f5f6', path: '#d2d6da', dash: '#ffffff', bank: '', wall: ['#f6f5f2', '#f1f0ed', '#f9f8f6'], shed: ['#efeeeb'], flat: ['#f3f2ef', '#eeedea'], tile: ['#e9e6e1', '#e3e1dd', '#eeebe6'], wood: '#cfe0c9', tree: (k, r) => [.36 + r() * .06, .07 + r() * .05, .77 + r() * .09] },
};
const roadInk = (P, k) => k > 4 ? P.big : k === 4 ? P.main : P.road, edgeInk = (P, k) => k > 3 ? P.gold : P.casing;
// one canvas of each size does for all the tiles: phones allow a page little canvas memory, and once it is gone they come out blank.
// What is painted goes to the graphics card at once, before the next one is drawn over it
const TREES = new THREE.Vector2(...(matchMedia('(max-width: 820px), (pointer: coarse)').matches ? [1300, 2500] : [1900, 3400]));
const sheets = {}; function sheet(n, read) { const k = n + (read ? 'r' : ''), c = (sheets[k] ||= [])[0] || document.createElement('canvas'); if (!sheets[k][0]) { c.width = c.height = n; sheets[k] = [c, c.getContext('2d', read ? { willReadFrequently: true } : undefined)]; } const g = sheets[k][1]; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.lineCap = 'butt'; g.lineJoin = 'miter'; g.setLineDash([]); g.clearRect(0, 0, n, n); return sheets[k]; }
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
    Object.assign(this, { scene, map: data.mapa, bld: {} });
    const t = data.terreno;
    this.x0 = t.x0; this.y0 = t.y0; this.nx = t.nx; this.ny = t.ny;
    this.via = data.via; for (const q of this.via.b) for (let i = 3; i < q.length; i += 3) q[i] *= BAKED; for (const q of this.via.h) for (let i = 5; i < q.length; i += 3) q[i] *= BAKED; for (const q of this.via.q) q[2] *= BAKED; for (const t of Object.values(this.map)) { for (const q of t.q || []) { q[2] *= BAKED; q[5] *= BAKED; } for (const q of t.y || []) if (q) for (let i = 0; i < q.length; i++) q[i] *= BAKED; }
    const up = a => cum(a).map(v => v * RELIEF); this.coarse = t.c.map(up); this.wet = {}; this.mask = t.m.map(cum); this.style = 'gris'; this.fogMix = { value: new THREE.Color() };
    this.U = { uN: { value: 0 }, uFlat: { value: 0 }, fm: this.fogMix, hi: { value: null }, hiR: { value: new THREE.Vector4(0, 0, 1, 0) }, sd: { value: null }, sd2: { value: null }, pR: { value: new THREE.Vector4(0, 0, 0, 0) }, cut: { value: new THREE.Vector4(0, 0, 0, 0) }, cutD: { value: new THREE.Vector2(1, 0) }, uT: { value: 0 } };
    this.makeFloor();
    this.fine = {}; // a 16 m survey per tile, each point stored as what its left and upper neighbours do not foretell
    for (const k in t.f) { const q = t.f[k], o = this.fine[k] = new Float32Array(16641); let up = new Int32Array(129); for (let j = 0, n = 0; j < 129; j++) { let a = 0; for (let i = 0; i < 129; i++, n++) { a += q[n]; up[i] += a; o[n] = up[i] * RELIEF; } } }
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
    // every other point is enough (the shading comes from the normal map), in blocks, and nothing where the detailed ground covers it
    const parts = {}, B = Math.ceil((n - 1) / 10 / 2) * 2; for (let j = 0; j + 2 < n; j += 2) for (let i = 0; i + 2 < n; i += 2) { const x = d.x + i * S, z = d.z + j * S; if (Math.min(x - X0, X1 - x - 2 * S, z - Z0, Z1 - z - 2 * S) > 500) continue; const a = j * n + i, b = a + 2 * n; (parts[(i / B | 0) + ',' + (j / B | 0)] ||= []).push(a, b, a + 2, a + 2, b, b + 2); }
    for (const k in parts) for (const v of parts[k]) ix.push(v);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
    const nm = new THREE.TextureLoader().load('data/lejos.jpg'); nm.anisotropy = 8;
    // shaded with the same recipe as the detailed ground, from a finer normal map
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, normalMap: nm, normalMapType: THREE.ObjectSpaceNormalMap }); m.onBeforeCompile = s => {
      s.vertexShader = 'varying float vY;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvY=position.y;');
      s.uniforms.uFlat = this.U.uFlat; s.uniforms.uN = this.U.uN; s.fragmentShader = 'uniform float uFlat,uN;varying float vY;\n' + s.fragmentShader.replace('#include <lights_fragment_begin>', 'normal=normalize(mix(normal,(viewMatrix*vec4(0.,1.,0.,0.)).xyz,uFlat));\n#include <lights_fragment_begin>').replace('#include <color_fragment>', `#include <color_fragment>
if(vColor.b-vColor.r<.2){vec3 nw=normalize(texture2D(normalMap,vNormalMapUv).xyz*2.-1.);float sh=(dot(nw,normalize(vec3(-.62,.62,.42)))-.638)*(1.-uFlat);diffuseColor.rgb*=clamp(1.+sh*.3,.82,1.14)*(1.-(1.-nw.y)*.2*(1.-uFlat));diffuseColor.rgb*=mix(vec3(.94,.96,.99),vec3(1.09,1.075,1.05),smoothstep(30.,820.,vY));}`)
        .replace('#include <opaque_fragment>', 'outgoingLight=mix(outgoingLight,diffuseColor.rgb*mix(vec3(1.2),vec3(.10,.125,.19),uN),.38);\n#include <opaque_fragment>'); };
    const o = this.far = new THREE.Group(); { const v = new THREE.Vector3(); for (const k in parts) { const e = new THREE.BufferGeometry(), b = new THREE.Box3(); for (const a in g.attributes) e.setAttribute(a, g.attributes[a]); e.setIndex(parts[k]); for (const i of parts[k]) b.expandByPoint(v.fromArray(p, i * 3)); e.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); o.add(new THREE.Mesh(e, m)); } } this.scene.add(o); const l = new THREE.Color(PAL[this.style].land); this.U.edge = { value: new THREE.Vector4(X0, Z0, X1, Z1) }; this.U.land = { value: l };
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
      s.vertexShader = (extra ? '' : HOLE.split('float grain')[0] + 'attribute vec2 bc;attribute vec3 ed;varying vec3 vEd;varying float vF;\n') + 'varying vec3 vWp;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;' + (extra ? '' : 'vEd=ed;vF=cut.w>.5?1.-smoothstep(1.,1.22,hole((modelMatrix*vec4(bc.x,0.,bc.y,1.)).xz)):0.;'));
      s.fragmentShader = (extra ? HOLE : 'varying float vF;varying vec3 vEd;uniform float born;\n' + HOLE) + 'uniform float uT;varying vec3 vWp;\n' + s.fragmentShader.replace('#include <map_fragment>', (extra ? 'if(cut.w>.5&&hole(vWp.xz)<1.)discard;' : 'if(max(vF,1.-born)>grain()*.98+.01)discard;') + '\n#include <map_fragment>');
      // corners and eaves catch the light as if they were a little rounded
      if (!extra) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{float w=clamp(length(fwidth(vWp))*1.2,.42,1.3);vec3 f=1.-smoothstep(vec3(0.),vec3(w),vEd);vec3 up=(viewMatrix*vec4(0.,1.,0.,0.)).xyz;normal=normalize(normal+cross(up,normal)*(f.x-f.y)*.62+up*f.z*.75);}`);
      if (!extra) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight=mix(outgoingLight,diffuseColor.rgb*mix(vec3(1.03),vec3(.10,.125,.19),uN),.4);\n#include <opaque_fragment>');   // the shaded side stays pale
      s.fragmentShader = 'uniform float uFlat,uN;\n' + (extra ? s.fragmentShader : s.fragmentShader.replace('#include <lights_fragment_begin>', 'diffuseColor.rgb*=mix(vec3(1.),vec3(.8,.765,.71),uFlat);\n#include <lights_fragment_begin>')).replace('#include <lights_fragment_begin>', 'normal=normalize(mix(normal,(viewMatrix*vec4(0.,1.,0.,0.)).xyz,uFlat));\n#include <lights_fragment_begin>'); extra?.(s);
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
    const i = Math.floor(x / 16), j = Math.floor(z / 16), c = this.carve(x, z), h = this.hm(x, z), o = []; let g = h, near = 0;
    if (c >= .15) { g = h + c; for (const q of this.via.c) for (let n = 1; n < q.length; n += 2) if (Math.abs(q[n] - x) < 18 && Math.abs(q[n + 1] - z) < 18) g = h; }
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of this.decks?.[(i + a) + ',' + (j + b)] || []) { const e = Math.hypot(q[0] - x, q[1] - z); if (e > q[3] + 2.5 || (dx || dz) && Math.abs(q[4] * dx + q[5] * dz) < .8) continue; const s = o.find(v => Math.abs(v[0] - q[2]) < .8); if (!s) o.push([q[2], e, q[6] === 2]); else if (e < s[1]) { s[0] = q[2]; s[1] = e; s[2] = q[6] === 2; } if (e < 4) near = 6; }
    o.push([g, near, false]); return o;
  }
  // walks along the road under a point, both ways: [x, z, 0, direction]; .o is the start, .w its width
  follow(x, z, r, far) {
    const S = [], i0 = Math.floor(x / W), j0 = Math.floor(z / W); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const X = (i0 + a) * W, Z = (j0 + b) * W; for (const q of this.map[(i0 + a) + ',' + (j0 + b)]?.r || []) if (q[0]) for (let n = 3; n < q.length; n += 2) { const ax = q[n - 2] + X, az = q[n - 1] + Z, bx = q[n] + X, bz = q[n + 1] + Z; if (Math.min(ax, bx) < x + 60 && Math.max(ax, bx) > x - 60 && Math.min(az, bz) < z + 60 && Math.max(az, bz) > z - 60) { const l = Math.hypot(bx - ax, bz - az); if (l > .2) S.push([ax, az, (bx - ax) / l, (bz - az) / l, l, RW[q[0]]]); } } }
    const snap = (X, Z, dx, dz, R, C) => { let best = null, c = 1e9; for (const s of S) { const co = s[2] * dx + s[3] * dz; if (Math.abs(co) < C) continue; const t = Math.max(0, Math.min(s[4], (X - s[0]) * s[2] + (Z - s[1]) * s[3])), qx = s[0] + s[2] * t, qz = s[1] + s[3] * t, e = Math.hypot(qx - X, qz - Z), k = e + (1 - Math.abs(co)) * 6; if (e < R && k < c) { c = k; best = [qx, qz, 0, s[2] * Math.sign(co), s[3] * Math.sign(co), s[5]]; } } return best; };
    const o = snap(x, z, Math.sin(r), Math.cos(r), 9, .75), L = []; if (!o) return L; for (const s of [-1, 1]) { const A = []; let p = o; for (let d = 1.5; d <= far + 3; d += 1.5) { const n = snap(p[0] + p[3] * 1.5 * s, p[1] + p[4] * 1.5 * s, p[3], p[4], 1.6, .8); if (!n || Math.hypot(n[0] - p[0], n[1] - p[1]) < .5) break; A.push(n); p = n; } if (s < 0) L.push(...A.reverse(), o); else L.push(...A); if (s < 0) L.o = L.length - 1; }
    for (let k = 0; k < 6; k++) for (let i = 1; i < L.length - 1; i++) for (const c of [0, 1]) L[i][c] = L[i][c] * .5 + (L[i - 1][c] + L[i + 1][c]) * .25; L.forEach((q, i) => { const a = L[Math.max(0, i - 1)], b = L[Math.min(L.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; q[3] = (b[0] - a[0]) / l; q[4] = (b[1] - a[1]) / l; }); L.w = o[5]; return L;
  }
  roadY(x, z, dx, dz) { return this.levels(x, z, dx, dz).reduce((a, b) => b[1] < a[1] ? b : a)[0]; }
  // earthworks: near the line the ground meets the foot of the ballast, and eases back to the real relief further out
  lift(x, z) {
    const i = Math.floor(x / W), j = Math.floor(z / W), k = i + ',' + j; if (!this.fine[k]) return 0; const m = (this.up ||= {})[k] ??= this.liftGrid(i, j, k); if (!m) return 0;
    const u = Math.max(0, Math.min((x - i * W) / 8, 255.999)), v = Math.max(0, Math.min((z - j * W) / 8, 255.999)), a = u | 0, b = v | 0, p = u - a, q = v - b, o = b * 257 + a; return (m[o] * (1 - p) + m[o + 1] * p) * (1 - q) + (m[o + 257] * (1 - p) + m[o + 258] * p) * q;
  }
  // the earthworks of every tile, worked out beforehand (alzado.gz): second differences in steps of 5 cm, low bytes and then high ones
  known(buf) {
    const b = new Uint8Array(buf), K = Object.keys(this.fine).sort(), n = 257 * 257, up = this.up ||= {}; if (b.length !== K.length * n * 2) return;
    K.forEach((k, t) => { let m = null; Object.defineProperty(up, k, { configurable: true, enumerable: true, get() { if (!m) { m = new Float32Array(n); const o = t * n * 2, col = new Int32Array(257); for (let j = 0, i = 0; j < 257; j++) { let a = 0; for (let x = 0; x < 257; x++, i++) { const z = b[o + i] | b[o + n + i] << 8; a += z >> 1 ^ -(z & 1); m[i] = (col[x] += a) / 20 * BAKED; } } } return m; } }); });
  }
  liftGrid(i, j, k) {
    const L = this.grade?.[k] || [], rs = [], river = (this.map[k]?.w || []).length; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const mm = this.map[(i + a) + ',' + (j + b)]; (mm?.r || []).forEach((q, qi) => { if (!q[0]) return; const yy = mm.y?.[qi]; if (!a && !b) { rs.push([q, 0, 0, yy]); return; } for (let n = 1; n < q.length; n += 2) { const x = q[n] + a * W, z = q[n + 1] + b * W; if (x > -170 && z > -170 && x < W + 170 && z < W + 170) { rs.push([q, a * W, b * W, yy]); break; } } }); } if (!L.length && !rs.length && !river) return false; const o = new Float32Array(257 * 257), w = new Float32Array(257 * 257), ox = i * W, oz = j * W;
    for (const [x, z, y] of L) { const u = (x - ox) / 8, v = (z - oz) / 8; for (let b = Math.max(0, Math.ceil(v - 3.2)); b <= Math.min(256, v + 3.2); b++) for (let a = Math.max(0, Math.ceil(u - 3.2)); a <= Math.min(256, u + 3.2); a++) { const d = Math.hypot(a - u, b - v) * 8, t = Math.min(1, Math.max(0, (26 - d) / 15)), f = t * t * (3 - 2 * t) + (d < 11 ? (11 - d) * .01 : 0), n = b * 257 + a; const g = (y - .24 - this.h0(ox + a * 8, oz + b * 8)) * Math.min(1, f); if (d < 13 && w[n] >= .8 ? g < o[n] : f > w[n]) { w[n] = Math.max(w[n], f); o[n] = g; } } }
    // roads lie level from side to side and agree with the ones beside them; the ground around eases into them.
    // Worked out on a wider grid, so that neighbouring tiles meet
    const E = 16, N = 257 + E * 2, near = new Float32Array(N * N).fill(99), py = new Float32Array(N * N).fill(NaN), px = new Float32Array(N * N), pz = new Float32Array(N * N), lo = -E * 8, hi = W + E * 8;
    for (const [q, X0, Z0, yy] of rs) { const hw = RW[q[0]] / 2, r = hw + 34; let ya = 0, yb = yy ? yy[0] : NaN; for (let i = 3; i < q.length; i += 2) { ya = yb; yb = yy ? ya + yy[(i - 1) / 2] : NaN; const ax = q[i - 2] + X0, az = q[i - 1] + Z0, bx = q[i] + X0, bz = q[i + 1] + Z0, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, x0 = Math.max(0, Math.ceil((Math.min(ax, bx) - r - lo) / 8)), x1 = Math.min(N - 1, Math.floor((Math.max(ax, bx) + r - lo) / 8)), z0 = Math.max(0, Math.ceil((Math.min(az, bz) - r - lo) / 8)), z1 = Math.min(N - 1, Math.floor((Math.max(az, bz) + r - lo) / 8));
      for (let b = z0; b <= z1; b++) for (let a = x0; a <= x1; a++) { const gx = lo + a * 8, gz = lo + b * 8, t = Math.max(0, Math.min(1, ((gx - ax) * dx + (gz - az) * dz) / l2)), X = ax + dx * t, Z = az + dz * t, d = Math.hypot(gx - X, gz - Z) - hw, n = b * N + a; if (d < near[n]) { near[n] = d; px[n] = X; pz[n] = Z; py[n] = (ya + (yb - ya) * t) / 10; } } } }
    const M = []; let H = new Float32Array(N * N).fill(NaN), H2 = H.slice(); for (let b = 1; b < N - 1; b++) for (let a = 1; a < N - 1; a++) { const n = b * N + a; if (near[n] < 11) { M.push(n); const y = py[n]; H[n] = y === y ? y : this.h0(ox + px[n], oz + pz[n]); } }
    for (let k = 0; k < 5; k++) { for (const n of M) { let v = H[n] * 2, c = 2; for (const e of [1, -1, N, -N]) { const u = H[n + e]; if (u === u) { v += u; c++; } } H2[n] = v / c; } [H, H2] = [H2, H]; }
    const at = n => { const u = (px[n] - lo) / 8, v = (pz[n] - lo) / 8, a = Math.min(N - 2, u | 0), b = Math.min(N - 2, v | 0), p = u - a, q = v - b, i = b * N + a; let s = 0, c = 0; for (const [e, f] of [[i, (1 - p) * (1 - q)], [i + 1, p * (1 - q)], [i + N, (1 - p) * q], [i + N + 1, p * q]]) if (H[e] === H[e]) { s += H[e] * f; c += f; } return c > .05 ? s / c : this.h0(ox + px[n], oz + pz[n]); };
    let G = new Float32Array(N * N), G2; for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) { const n = b * N + a; if (near[n] >= 34) continue; const t = Math.min(1, (34 - near[n]) / 23), y = H[n] === H[n] ? H[n] : at(n); G[n] = t * t * (3 - 2 * t) * (y - this.h0(ox + lo + a * 8, oz + lo + b * 8)); }
    { const Q = []; for (let b = 1; b < N - 1; b++) for (let a = 1; a < N - 1; a++) { const n = b * N + a; if (near[n] < 60 && H[n] !== H[n]) Q.push(n); } G2 = G.slice(); for (let k = 0; k < 8; k++) { for (const n of Q) G2[n] = G[n] * .4 + (G[n - 1] + G[n + 1] + G[n - N] + G[n + N]) * .15; [G, G2] = [G2, G]; } }
    // where a road runs well above or below the line, its shelf stays whole and the earthworks begin past it
    const w0 = w.slice(); // the road beside the ballast, though, follows the line
    for (let b = 0; b < 257; b++) for (let a = 0; a < 257; a++) { const n = b * 257 + a, q = (b + E) * N + a + E; if (w[n] <= 0 || w[n] >= .8 || near[q] > 17) continue; const rw = w0[Math.max(0, Math.min(256, Math.round(pz[q] / 8))) * 257 + Math.max(0, Math.min(256, Math.round(px[q] / 8)))], k = 1 - Math.min(1, Math.max(0, (.3 - rw) / .2)) * Math.min(1, Math.max(0, (Math.abs(o[n] / w[n] - G[q]) - 4) / 6)) * Math.min(1, (17 - near[q]) / 6); o[n] *= k; w[n] *= k; }
    for (let b = 0; b < 257; b++) for (let a = 0; a < 257; a++) { const n = b * 257 + a; if (w[n] < 1) o[n] += (1 - w[n]) * G[(b + E) * N + a + E]; }
    // a river lies flat from bank to bank and falls gently along its course
    { const wm = new Array(9), wet = (a, b) => { const I = a >> 8, J = b >> 8, q = (J + 1) * 3 + I + 1; let m = wm[q]; if (m === undefined) { const K = (i + I) + ',' + (j + J); m = wm[q] = this.fine[K] ? (this.raw ||= {})[K] ??= this.wetMask(i + I, j + J) : false; } return m ? m[(b & 255) * 256 + (a & 255)] : 0; };
      let any = river; for (let a = -1; a < 2 && !any; a++) for (let b = -1; b < 2; b++) if ((this.map[(i + a) + ',' + (j + b)]?.w || []).length || (this.map[(i + a) + ',' + (j + b)]?.v || []).some(q => q[0] > 1)) any = true;
      let V = new Float32Array(N * N).fill(NaN), V2 = V.slice(); const C = []; if (any) for (let b = 1; b < N - 1; b++) for (let a = 1; a < N - 1; a++) { const n = b * N + a, A = a - E, B = b - E; if (H[n] === H[n]) continue; const m = Math.max(wet(A, B), wet(A - 1, B), wet(A, B - 1), wet(A - 1, B - 1)); if (m >= 118) { C.push(n); V[n] = this.h0(ox + lo + a * 8, oz + lo + b * 8); } }
      if (C.length) {
        // each cell first drops to the lowest ground around, then the course is evened out
        for (let k = 0; k < 3; k++) { for (const n of C) { let v = V[n]; for (const e of [1, -1, N, -N]) if (V[n + e] < v) v = V[n + e]; V2[n] = v; } [V, V2] = [V2, V]; } for (let k = 0; k < 36; k++) { for (const n of C) { let v = V[n], c = 1; for (const e of [1, -1, N, -N]) if (V[n + e] === V[n + e]) { v += V[n + e]; c++; } V2[n] = v / c; } [V, V2] = [V2, V]; }
        const D = new Float32Array(N * N), on = new Uint8Array(N * N); for (const n of C) { D[n] = V[n] - this.h0(ox + lo + n % N * 8, oz + lo + (n / N | 0) * 8); on[n] = 1; }
        for (let k = 2, front = C; k < 6; k++) { const add = [], next = []; for (const f of front) for (const e of [1, -1, N, -N]) { const n = f + e, a = n % N, b = n / N | 0; if (on[n] || H[n] === H[n] || a < 1 || b < 1 || a > N - 2 || b > N - 2) continue; on[n] = 99; next.push(n); } for (const n of next) { let v = 0, c = 0; for (const e of [1, -1, N, -N]) if (on[n + e] === k - 1) { v += D[n + e]; c++; } add.push(v / c * .68); } next.forEach((n, i) => { D[n] = add[i]; on[n] = k; }); front = next; }
        { let S = D.slice(); const L = []; for (let n = N; n < N * N - N; n++) if (on[n]) L.push(n); for (let k = 0; k < 5; k++) { for (const n of L) { let v = D[n] * 2, c = 2; for (const e of [1, -1, N, -N]) if (on[n + e]) { v += D[n + e]; c++; } S[n] = v / c; } for (const n of L) D[n] = S[n]; } }
        for (let b = 0; b < 257; b++) for (let a = 0; a < 257; a++) { const q = (b + E) * N + a + E, n = b * 257 + a; if (on[q] && w[n] < 1) o[n] += (1 - w[n]) * (on[q] === 1 ? D[q] - G[q] : D[q] - G[q] * .5); }
      } }
    // the hill above a railway cutting comes down in one smooth face
    { const L = [], R = []; for (let b = 1; b < 256; b++) for (let a = 1; a < 256; a++) { const n = b * 257 + a, q = (b + E) * N + a + E; if (w[n] > .55 || H[q] === H[q] || !(w[n] || w[n - 3] || w[n + 3] || w[n - 771] || w[n + 771])) continue; L.push(n); R.push(Math.min(1, Math.min(a, b, 256 - a, 256 - b) / 5) * .6); }
      const c = new Float32Array(L.length); for (let k = 0; k < 12; k++) { for (let i = 0; i < c.length; i++) { const n = L[i], e = R[i]; c[i] = o[n] * (1 - e) + (o[n - 1] + o[n + 1] + o[n - 257] + o[n + 257]) * e / 4; } for (let i = 0; i < c.length; i++) o[L[i]] = c[i]; } }
    return o;
  }
  // depth of river beds and road underpasses, from an 8 m mask per tile
  carve(x, z) {
    const i = Math.floor(x / W), j = Math.floor(z / W), k = i + ',' + j; if (!this.fine[k]) return 0; const m = this.wet[k] ??= this.bed(i, j); if (!m) return 0;
    const u = Math.max(0, Math.min((x - i * W) / 8 - .5, 254.999)), v = Math.max(0, Math.min((z - j * W) / 8 - .5, 254.999)), a = u | 0, b = v | 0, p = u - a, q = v - b, o = b * 256 + a;
    return ((m[o] * (1 - p) + m[o + 1] * p) * (1 - q) + (m[o + 256] * (1 - p) + m[o + 257] * p) * q) / 255 * 9.2;
  }
  // the river bed without the steps of the 8 m mask, so that the banks run smooth; underpasses keep their sharp sides
  bed(i, j) {
    const k = i + ',' + j, m = (this.raw ||= {})[k] ??= this.wetMask(i, j); if (!m) return false; let a = Float32Array.from(m), b = new Float32Array(65536); const N = 256, sharp = new Uint8Array(65536), dry = new Uint8Array(65536);
    for (const q of this.via.c) for (let n = 1; n < q.length; n += 2) { const u = Math.round((q[n] - i * W) / 8), v = Math.round((q[n + 1] - j * W) / 8); if (u < -4 || v < -4 || u > 260 || v > 260) continue; for (let y = Math.max(0, v - 4); y <= Math.min(255, v + 4); y++) sharp.fill(1, y * N + Math.max(0, u - 4), y * N + Math.min(256, u + 5)); }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const n = y * N + x; if (!m[n]) dry[n] = 1; }
    for (let r = 0; r < 3; r++) { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const n = y * N + x; b[n] = a[n] * .5 + (a[n - (x > 0)] + a[n + (x < 255)]) * .25; } for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const n = y * N + x; a[n] = b[n] * .5 + (b[n - (y > 0 ? N : 0)] + b[n + (y < 255 ? N : 0)]) * .25; } }
    const o = new Uint8Array(65536); for (let n = 0; n < 65536; n++) o[n] = sharp[n] ? m[n] : dry[n] ? Math.max(0, a[n] - 14) * .5 : Math.min(a[n], 128); return o;
  }
  wetMask(i, j) {
    const m = this.map[i + ',' + j] || {}, big = (m.v || []).filter(q => q[0] > 1), ox = i * W, oz = j * W, inT = (x, z) => x > ox - 90 && z > oz - 90 && x < ox + W + 90 && z < oz + W + 90, cuts = this.via.c.filter(c => inT(c[1], c[2])); if (!(m.w || []).length && !big.length && !cuts.length) return false;
    const [, g] = sheet(256, true); g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); g.scale(1 / 8, 1 / 8); g.lineCap = g.lineJoin = 'round';
    const path = (q, a, dx = 0, dz = 0) => { g.beginPath(); for (let n = a; n < q.length - 1; n += 2) n > a ? g.lineTo(q[n] - dx, q[n + 1] - dz) : g.moveTo(q[n] - dx, q[n + 1] - dz); };
    for (const [w, v] of [[30, 25], [22, 63], [15, 100], [9, 128]]) {
      g.strokeStyle = g.fillStyle = `rgb(${v},${v},${v})`; g.lineWidth = w; for (const rings of m.w || []) for (const q of rings) { path(q, 0); g.closePath(); g.stroke(); }
      g.lineWidth = 8 + w; for (const q of big) { path(q, 1); g.stroke(); }
    }
    g.fillStyle = '#808080'; for (const rings of m.w || []) { g.beginPath(); for (const q of rings) { for (let n = 0; n < q.length; n += 2) n ? g.lineTo(q[n], q[n + 1]) : g.moveTo(q[n], q[n + 1]); g.closePath(); } g.fill('evenodd'); }
    g.strokeStyle = '#000'; for (const q of m.r || []) if (q[0] > 1) { g.lineWidth = RW[q[0]] + 4; path(q, 1); g.stroke(); }
    for (const [w, v] of [[30, 25], [22, 63], [15, 100], [9, 128]]) {
      g.strokeStyle = `rgb(${v},${v},${v})`;
      for (const q of cuts) { const n = (q.length - 1) / 2, t = Math.round(n * (.1 + .3 * v / 128)); g.lineWidth = q[0] + w * .7; path(q.slice(0, 1 + (n - t) * 2), 1 + t * 2, ox, oz); g.stroke(); }
    }
    g.strokeStyle = '#000'; g.lineWidth = 17; g.lineCap = 'butt';            // the railway keeps its embankment, and so do the roads that run along a bank
    for (const q of this.via.k || []) { g.lineWidth = q[0] + 7; path(q, 1, ox, oz); g.stroke(); } g.lineWidth = 17;
    for (const T of [this.via.B.p, this.via.S.p, ...this.via.x]) { g.beginPath(); let on = false; for (const p of T) { if (p[3] || !inT(p[0], p[1])) { on = false; continue; } on ? g.lineTo(p[0] - ox, p[1] - oz) : g.moveTo(p[0] - ox, p[1] - oz); on = true; } g.stroke(); }
    const d = g.getImageData(0, 0, 256, 256).data, o = new Uint8Array(65536); for (let n = 0; n < 65536; n++) o[n] = d[n * 4]; return o;
  }
  h0(x, z) {
    const i = Math.floor(x / W), j = Math.floor(z / W), f = this.fine[i + ',' + j];
    if (f) {
      const u = Math.min((x - i * W) / 16, 127.999), v = Math.min((z - j * W) / 16, 127.999), a = u | 0, b = v | 0, p = u - a, q = v - b, o = b * 129 + a;
      return ((f[o] * (1 - p) + f[o + 1] * p) * (1 - q) + (f[o + 129] * (1 - p) + f[o + 130] * p) * q) / 4;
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
    const [c, g] = sheet(res); g.scale(res / W, res / W); this.draw(g, t, res); return c;
  }
  // sharp ground around the point being watched, blended over the tile textures
  // around the point being watched: the edges of roads, pavements and water, worked out by the painter, and the fine mesh on top
  sharpen(x, z, on, dist) {
    const S = 1120, N = mobile ? 1536 : 2048, u = this.U.hiR.value, near = Math.hypot(x - u.x - S / 2, z - u.y - S / 2); if (!on) { u.w = 0; this.U.pR.value.w = 0; if (this.patch) this.patch.visible = this.ways.visible = false; return; }
    const mix = Math.max(0, Math.min(1, (1750 - dist) / 420)), full = mix === 1; if (this.sdOk) u.w = Math.max(.001, mix * mix * (3 - 2 * mix)); if ((!this.sdOk || near > 210 || this.sdStale) && !this.sdBusy) this.survey(Math.round(x / 8) * 8 - S / 2, Math.round(z / 8) * 8 - S / 2, S, N);
    if (!u.w || near > 330 || !full) { this.job = null; this.U.pR.value.w = 0; if (this.patch) this.patch.visible = this.ways.visible = false; return; }
    const go = () => { const j = this.job; this.until = performance.now() + (this.instant ? 1e9 : p.w ? 4 : 11); if (j.g.next().done) { p.set(j.x, j.z, j.Z, 1); this.patchV = j.v; this.job = null; } }, p = this.U.pR.value; if (this.job) return go();
    const Z = mobile ? 480 : 600, X0 = Math.round(x / 8) * 8 - Z / 2, Z0 = Math.round(z / 8) * 8 - Z / 2; if (p.w && this.patchV === this.sdV && Math.hypot(X0 - p.x, Z0 - p.y) < 90) return;
    this.job = { g: this.closeUp(X0, Z0, Z), x: X0, z: Z0, Z, v: this.sdV }; go();
  }
  async survey(x0, z0, S, N) {
    this.sdBusy = true; this.sdStale = false; const T = this.tiles.filter(t => { const X = t.x * W, Z = t.y * W; return X < x0 + S && Z < z0 + S && X + W > x0 && Z + W > z0; }), base = new URL('data/c/', document.baseURI).href;
    const q = { S, N, tiles: T.map(t => ({ k: t.k, x: t.x * W - x0, z: t.y * W - z0, u: `${base}${t.x}_${t.y}.json`, e: `${base}../e/${t.x}_${t.y}.json`, w: this.map[t.k]?.w || [], none: !this.fine[t.k], cut: this.ramps?.[t.x + ',' + t.y] || [] })) };
    try {
      let o; if (this.painter === undefined) { try { this.painter = new Worker(new URL('pintor.js', import.meta.url), { type: 'module' }); } catch { this.painter = null; } }
      if (this.painter) { try { const w = this.painter; o = await new Promise((ok, no) => { const t = setTimeout(() => no(new Error('worker')), 20000); w.onmessage = e => { clearTimeout(t); ok(e.data); }; w.onerror = () => { clearTimeout(t); no(new Error('worker')); }; w.postMessage(q); }); if (o.error) throw new Error(o.error); } catch (e) { if (e.message !== 'worker') throw e; this.painter = null; o = null; } }
      o ||= await (await import('./pintor.js')).paint(q); const marks = o.marks;
      const t = this.sdT ||= Object.assign(new THREE.DataTexture(null, N, N), { generateMipmaps: true, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 }); t.image = { data: o.px, width: N, height: N }; t.needsUpdate = true;
      const t2 = this.sdT2 ||= Object.assign(new THREE.DataTexture(null, N / 2, N / 2), { generateMipmaps: true, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 }); t2.image = { data: o.px2, width: N / 2, height: N / 2 }; t2.needsUpdate = true; this.U.sd2.value = t2;
      if (!this.hc) { this.hc = document.createElement('canvas'); this.hc.width = this.hc.height = 1024; const h = this.U.hi.value = new THREE.CanvasTexture(this.hc); h.colorSpace = THREE.SRGBColorSpace; h.flipY = false; }
      const g = this.hc.getContext('2d'), k = 1024 / S; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.fillStyle = PAL[this.style].land; g.fillRect(0, 0, 1024, 1024); for (const t of T) { g.save(); g.setTransform(k, 0, 0, k, (t.x * W - x0) * k, (t.y * W - z0) * k); g.beginPath(); g.rect(0, 0, W, W); g.clip(); this.draw(g, t, 1024, true); g.restore(); }
      this.U.hi.value.needsUpdate = true; this.U.sd.value = t; this.U.hiR.value.set(x0, z0, S, 1); this.marks = marks.map(([a, b, ...q]) => [a + x0, b + z0, ...q]); this.sdOk = true; this.sdV = (this.sdV || 0) + 1;
    } catch { await new Promise(r => setTimeout(r, 4000)); }
    this.sdBusy = false;
  }
  // height of the close-up mesh: exact at its 4 m corners, flat in between, as it is drawn
  // the axes of the streets with their own height, by cells of 32 m
  street(x, z, R, out) {
    const A = this.ax ||= new Map(), S = this.axT ||= new Set(); for (const X of [x - R, x + R]) for (const Z of [z - R, z + R]) { const i = Math.floor(X / W), j = Math.floor(Z / W), k = i + ',' + j; if (S.has(k)) continue; S.add(k); const m = this.map[k]; const ox = i * W, oz = j * W, add = s => { for (let u = Math.floor(Math.min(s[0], s[3]) / 32); u <= Math.floor(Math.max(s[0], s[3]) / 32); u++) for (let v = Math.floor(Math.min(s[1], s[4]) / 32); v <= Math.floor(Math.max(s[1], s[4]) / 32); v++) { const c = u * 100003 + v; let l = A.get(c); if (!l) A.set(c, l = []); l.push(s); } }; for (const q of m?.q || []) add([q[0] + ox, q[1] + oz, q[2] / 10, q[3] + ox, q[4] + oz, q[5] / 10, q[6], 1]); if (!m?.y) continue;
      m.r.forEach((q, n) => { if (!m.y[n]) return; const hw = RW[q[0]] / 2; let y = m.y[n][0]; for (let a = 3, b = 1; a + 1 < q.length; a += 2, b++) { const y1 = y + m.y[n][b], s = [q[a - 2] + ox, q[a - 1] + oz, y / 10, q[a] + ox, q[a + 1] + oz, y1 / 10, hw]; y = y1; add(s); } }); }
    // the height there, each street counting for more the nearer it is; [height, metres past its kerb]
    let sw = 0, sy = 0, near = 99; const seen = this.axS ||= []; seen.length = 0; for (let u = Math.floor((x - R) / 32); u <= Math.floor((x + R) / 32); u++) for (let v = Math.floor((z - R) / 32); v <= Math.floor((z + R) / 32); v++) { const l = A.get(u * 100003 + v); if (l) for (const s of l) { const dx = s[3] - s[0], dz = s[4] - s[1], t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz || 1))), X = s[0] + dx * t - x, Z = s[1] + dz * t - z, d2 = X * X + Z * Z; if (d2 > (R + s[6]) ** 2) continue; const d = Math.max(0, Math.sqrt(d2) - s[6]); if (d > R) continue; const w = (s[7] ? .004 : 1) / ((d + .5) ** 3 * (1 + d2 * .12)); /* a street decides over the car park beside it */ sw += w; sy += w * (s[2] + (s[5] - s[2]) * t); if (d < near) near = d; } }
    out[0] = sw ? sy / sw : NaN; out[1] = near; return out;
  }
  // flat from kerb to kerb and a little beyond, then back to the hillside; the railway keeps its bed
  settle(x, z, h, warm) {
    const o = warm ? [0, 0] : this.street(x, z, 13, this.st2 ||= [0, 0]); if (!(o[1] < 13)) return h; let t = Math.min(1, Math.max(0, (13 - o[1]) / 7.2)); if (t <= 0) return h; const c = Math.floor(x / 8) * 100003 + Math.floor(z / 8);
    if (!this.rail8) { this.rail8 = new Map(); for (const k in this.grade) for (const q of this.grade[k]) { const c = Math.floor(q[0] / 8) * 100003 + Math.floor(q[1] / 8); let l = this.rail8.get(c); if (!l) this.rail8.set(c, l = []); l.push(q); } }
    let d = 81; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of this.rail8.get(c + a * 100003 + b) || []) d = Math.min(d, (q[0] - x) ** 2 + (q[1] - z) ** 2); if (d < 72) { const e = Math.sqrt(d); t *= Math.max(0, Math.min(1, o[1] < 2 ? (e - 2.2) / 1.2 : (e - 3.6) / 3.2)); } t = t * t * (3 - 2 * t); return h + (o[0] - h) * t - (o[1] < 4.8 ? .16 * t : 0);      // a hand lower under the streets, which are pieces of their own
  }
  corner(i, j) { const a = i >> 9, b = j >> 9, C = (this.cor ||= {})[a + ',' + b] ||= new Float32Array(262144).fill(NaN), k = (j & 511) * 512 + (i & 511), v = C[k]; return v === v ? v : C[k] = this.below(i * 4, j * 4, this.settle(i * 4, j * 4, this.h(i * 4, j * 4))); }
  // the ground never rises over the tracks
  overRail(x, z, y) { if (!this.rail8) this.settle(x, z, y, true); const c = Math.floor(x / 8) * 100003 + Math.floor(z / 8); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of this.rail8.get(c + a * 100003 + b) || []) if ((q[0] - x) ** 2 + (q[1] - z) ** 2 < 30 && y > q[2] + .7 && y < q[2] + 12) return !(this.lids || []).some(L => { if (L.bk !== 6.6) return false; const f = (x - L.x) * L.u[0] + (z - L.z) * L.u[1], s = (z - L.z) * L.u[0] - (x - L.x) * L.u[1]; return f < 2.5 && f > -30 && Math.abs(s) < 16; }); return false; }
  below(x, z, h) { if (!this.rail8) this.settle(x, z, h, true); const c = Math.floor(x / 8) * 100003 + Math.floor(z / 8); let d = 49, y = 1e9; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of this.rail8.get(c + a * 100003 + b) || []) { const e = (q[0] - x) ** 2 + (q[1] - z) ** 2; if (e < 49 && q[2] < y) y = q[2]; } return this.under(x, z, Math.min(h, y - .22), 4.2); }
  // nor over a bridge: a bank that climbs past the edge of the deck is cut back to it
  under(x, z, h, r) {
    let M = this.brg; if (!M) { M = this.brg = new Map(); for (const q of this.via.b) for (let i = 1; i < q.length; i += 3) { const v = [q[i] / 20, q[i + 1] / 20, q[i + 2] / 20, q[0]], c = Math.floor(v[0] / 16) * 100003 + Math.floor(v[1] / 16), l = M.get(c); l ? l.push(v) : M.set(c, [v]); } }
    const c = Math.floor(x / 16) * 100003 + Math.floor(z / 16); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of M.get(c + a * 100003 + b) || []) if (h > q[2] - .3 && (q[0] - x) ** 2 + (q[1] - z) ** 2 < (q[3] + r) ** 2) h = q[2] - .3; return h;
  }
  // the height to stand on: a street keeps its own, level from side to side and smooth along; elsewhere the ground
  hm(x, z) { const o = this.street(x, z, 9, this.st3 ||= [0, 0]); if (!(o[1] < 7.5)) return this.gm(x, z); const y = o[0]; if (o[1] < 4.5) return y; const t = (7.5 - o[1]) / 3, g = this.gm(x, z); return g + (y - g) * t * t * (3 - 2 * t); }
  gm(x, z) { const u = x / 4, v = z / 4, i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j, b = this.corner(i + 1, j), c = this.corner(i, j + 1); if (p + q <= 1) { const a = this.corner(i, j); return a + (b - a) * p + (c - a) * q; } const d = this.corner(i + 1, j + 1); return d + (c - d) * (1 - p) + (b - d) * (1 - q); }
  // the ground around the point being watched, on a 4 m grid, with its roads as real shapes
  // done in slices of a few milliseconds, so that the map never stops; nothing on screen changes until the last one
  *closeUp(x0, z0, S) {
    const late = () => performance.now() > this.until, marks = this.marks || [];
    const D = 4, n = S / D, N = n + 1, K = N + 2, X0 = x0, Z0 = z0, ys = new Float32Array(K * K), old = this.cu;
    for (let j = 0; j < K; j++) { if (late()) yield; for (let i = 0; i < K; i++) { const a = i + (old ? (X0 - old.x) / D : 0), b = j + (old ? (Z0 - old.z) / D : 0); ys[j * K + i] = old && a >= 0 && b >= 0 && a < K && b < K ? old.ys[b * K + a] : this.corner(X0 / D + i - 1, Z0 / D + j - 1); } }
    this.cu = { x: X0, z: Z0, ys };
    if (!this.patch) {
      const g = new THREE.BufferGeometry(), T = N * N + 4 * N, ix = []; for (const [k, c] of [['position', 3], ['normal', 3], ['uv', 2], ['zo', 1]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(T * c), c)); g.attributes.zo.array.fill(1);
      const part = [], C = 6, cz = Math.ceil(n / C); for (let v = 0; v < C; v++) for (let u = 0; u < C; u++) { const q = []; for (let j = v * cz; j < Math.min(n, v * cz + cz); j++) for (let i = u * cz; i < Math.min(n, u * cz + cz); i++) { const a = j * N + i; q.push(a, a + N, a + 1, a + 1, a + N, a + N + 1); } if (q.length) part.push(q); }
      let b = N * N; for (const f of [i => i, i => n * N + i, i => i * N, i => i * N + n]) { for (let i = 0; i < n; i++) ix.push(f(i), f(i + 1), b + i, f(i + 1), b + i + 1, b + i, f(i), b + i, f(i + 1), f(i + 1), b + i, b + i + 1); b += N; }
      part.push(ix); this.patch = new THREE.Group(); this.patchA = g.attributes; const mt = this.soil(this.U.hi.value, 1); for (const q of part) { const e = new THREE.BufferGeometry(); for (const k in g.attributes) e.setAttribute(k, g.attributes[k]); e.setIndex(q); const o = new THREE.Mesh(e, mt); o.receiveShadow = true; o.renderOrder = -3; this.patch.add(o); }
      this.ways = new THREE.Mesh(new THREE.BufferGeometry(), this.soil(null, 2)); this.ways.frustumCulled = false; this.ways.receiveShadow = true; this.ways.renderOrder = -2; this.scene.add(this.patch, this.ways);
    }
    const A = this.patchA, p = A.position.array, q = A.normal.array, w = A.uv.array, put = (o, i, j, dy) => { const c = (j + 1) * K + i + 1, i0 = Math.max(0, i - 5), i1 = Math.min(K - 1, i + 7), j0 = Math.max(0, j - 5), j1 = Math.min(K - 1, j + 7), a = (ys[(j + 1) * K + i0] - ys[(j + 1) * K + i1]) / (i1 - i0) * 2, b = (ys[j0 * K + i + 1] - ys[j1 * K + i + 1]) / (j1 - j0) * 2, l = Math.hypot(a, 2 * D, b);   // read over 48 m, so the grid of the relief does not show as ribs
      p[o * 3] = X0 + i * D; p[o * 3 + 1] = ys[c] - dy; p[o * 3 + 2] = Z0 + j * D; q[o * 3] = a / l; q[o * 3 + 1] = 2 * D / l; q[o * 3 + 2] = b / l; w[o * 2] = i / n; w[o * 2 + 1] = 1 - j / n; };
    let o = 0; for (let j = 0; j < N; j++) { if (late()) yield; for (let i = 0; i < N; i++) put(o++, i, j, 0); } for (const f of [i => [i, 0], i => [i, n], i => [0, i], i => [n, i]]) for (let i = 0; i < N; i++) put(o++, ...f(i), 9);
    // the paint on the roads: centre lines, edge lines and zebras, as thin strips on that same mesh
    const P = [], C = [], I = [], dash0 = new THREE.Color(PAL[this.style].dash), zeb = new THREE.Color('#ffffff'), pt = (x, z, c, up = .06, y = this.hm(x, z)) => { P.push(x, y + up, z); C.push(c.r, c.g, c.b); return P.length / 3 - 1; };
    const lots = [], white = new THREE.Color('#f7f9fb'); const bay = new THREE.Color('#ffffff'); for (const [X, Z, , , , , U, A1, A2] of marks) { yield* this.slabs(A1, X, Z, X0, Z0, S, pt, I, late, '#bfc6cf', .03); { const i0 = I.length; yield* this.slabs(A2, X, Z, X0, Z0, S, pt, I, late, '#cdd3da', .03); lots.push([i0, I.length]); } yield* this.kerbs(U || [], X, Z, X0, Z0, S, pt, I, late, 0); }
    for (const [X, Z, M, B, E, Y] of marks) {
      for (const [list, dash] of [[M, dash0], [E || [], white], [Y || [], bay]]) for (const q of list) { if (late()) yield; if (X + q[0] < X0 + 4 || X + q[0] > X0 + S - 18 || Z + q[1] < Z0 + 4 || Z + q[1] > Z0 + S - 18 || list === Y && this.overRail(X + q[0], Z + q[1], this.hm(X + q[0], Z + q[1])) || q.length > 8 && dash === white && (X + Math.max(...q.filter((_, i) => !(i & 1))) > X0 + S - 4 || Z + Math.max(...q.filter((_, i) => i & 1)) > Z0 + S - 4)) continue; let a = -1, b = -1; const n = q.length >> 1; for (let i = 0; i < n; i++) { const h = Math.min(n - 1, i + 1), l = Math.max(0, i - 1), dx = q[h * 2] - q[l * 2], dz = q[h * 2 + 1] - q[l * 2 + 1], L = Math.hypot(dx, dz) || 1, hw = q.length & 1 ? .24 : .14, sx = -dz / L * hw, sz = dx / L * hw, parts = i ? Math.max(1, Math.round(Math.hypot(q[i * 2] - q[i * 2 - 2], q[i * 2 + 1] - q[i * 2 - 1]) / 3)) : 1; for (let k = 1; k <= parts; k++) { const f = i ? k / parts : 1, x = i ? q[i * 2 - 2] + (q[i * 2] - q[i * 2 - 2]) * f : q[0], z = i ? q[i * 2 - 1] + (q[i * 2 + 1] - q[i * 2 - 1]) * f : q[1], c = pt(X + x - sx, Z + z - sz, dash), d = pt(X + x + sx, Z + z + sz, dash); if (a >= 0) I.push(a, b, c, b, d, c); a = c; b = d; } } }
      for (const [x, z, r, w] of B) { if (X + x < X0 + 8 || X + x > X0 + S - 8 || Z + z < Z0 + 8 || Z + z > Z0 + S - 8) continue; const dx = Math.sin(r), dz = Math.cos(r), N = Math.floor((w - .7) / 1.05); for (let i = 0; i < N; i++) { const s = (i - (N - 1) / 2) * 1.05, v = [[-1.4, -.26], [-1.4, .26], [1.4, -.26], [1.4, .26]].map(([l, t]) => pt(X + x - dz * (s + t) + dx * l, Z + z + dx * (s + t) + dz * l, zeb)); I.push(v[0], v[1], v[2], v[1], v[3], v[2]); } }
    }
    for (const [X, Z, , , , , U, , , A3] of marks) yield* this.slabs(A3, X, Z, X0, Z0, S, pt, I, late, '#eae8e3', .17);
    for (const [X, Z, , , , , U] of marks) yield* this.kerbs(U || [], X, Z, X0, Z0, S, pt, I, late, 1);
    if (late()) yield;
    for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, e = I[i + 2] * 3; if ((P[b + 2] - P[a + 2]) * (P[e] - P[a]) < (P[b] - P[a]) * (P[e + 2] - P[a + 2])) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]]; }
    if (late()) yield;
    // a slope that would come up through a street or its pavement is cut back to it
    const cut = (x, z, h) => { const u = (x - X0) / D, v = (z - Z0) / D, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= n || j >= n) return; const s = u - i, t = v - j, up = s + t <= 1, k = [up ? j * N + i : (j + 1) * N + i + 1, j * N + i + 1, (j + 1) * N + i], a = up ? 1 - s - t : s + t - 1, b = up ? s : 1 - t, e = p[k[0] * 3 + 1] * a + p[k[1] * 3 + 1] * b + p[k[2] * 3 + 1] * (1 - a - b) - h + .05; if (e > 0 && e < 6) for (const q of k) p[q * 3 + 1] -= e; };
    for (let i = 0; i < I.length; i += 3) { if (!(i % 600) && late()) yield; const a = I[i] * 3, b = I[i + 1] * 3, e = I[i + 2] * 3; if (Math.abs((P[b] - P[a]) * (P[e + 2] - P[a + 2]) - (P[e] - P[a]) * (P[b + 2] - P[a + 2])) < .5) continue; for (const q of [a, b, e]) cut(P[q], P[q + 2], P[q + 1]); cut((P[a] + P[b] + P[e]) / 3, (P[a + 2] + P[b + 2] + P[e + 2]) / 3, (P[a + 1] + P[b + 1] + P[e + 1]) / 3); }
    // and where a car park stands over lower ground, the ground comes up to meet it
    const fill = (x, z, h) => { const i = Math.floor((x - X0) / D), j = Math.floor((z - Z0) / D); for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const u = i + a, v = j + b, o = v * N + u; if (u < 0 || v < 0 || u >= N || v >= N) continue; const y = p[o * 3 + 1], e = h - .07 - y; if (e > .05 && e < 4) p[o * 3 + 1] = Math.max(y, this.below(X0 + u * D, Z0 + v * D, h - .07)); } };
    for (const [a, b] of lots) for (let i = a; i < b; i++) { if (!(i % 900) && late()) yield; const k = I[i] * 3; fill(P[k], P[k + 2], P[k + 1]); }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('rc', new THREE.Float32BufferAttribute(C, 3)); G.setIndex(I); { const H = new Float32Array(P.length); for (let i = 0; i < P.length; i += 3) { const a = Math.max(0, Math.min(n, Math.round((P[i] - X0) / D))), b = Math.max(0, Math.min(n, Math.round((P[i + 2] - Z0) / D))), k = (b * N + a) * 3; H[i] = q[k]; H[i + 1] = q[k + 1]; H[i + 2] = q[k + 2]; } G.setAttribute('normal', new THREE.BufferAttribute(H, 3)); G.setAttribute('zo', new THREE.BufferAttribute(new Float32Array(P.length / 3).fill(1), 1)); }
    { const gp = [], gn = [], gu = [], gi = [], at = (x, z) => { const u = Math.max(0, Math.min(n - .001, (x - X0) / D)), v = Math.max(0, Math.min(n - .001, (z - Z0) / D)), i = u | 0, j = v | 0, s = u - i, t = v - j, h = (a, b) => p[(b * N + a) * 3 + 1]; return s + t <= 1 ? h(i, j) + (h(i + 1, j) - h(i, j)) * s + (h(i, j + 1) - h(i, j)) * t : h(i + 1, j + 1) + (h(i, j + 1) - h(i + 1, j + 1)) * (1 - s) + (h(i + 1, j) - h(i + 1, j + 1)) * (1 - t); };
      for (const L of this.lids || []) { if (L.x < X0 + 16 || L.z < Z0 + 16 || L.x > X0 + S - 16 || L.z > Z0 + S - 16) continue; const F = Math.max(2, Math.ceil(Math.abs(L.f1 - L.f0) / 1.5)), C = 6, vx = -L.u[1], vz = L.u[0], b0 = gp.length / 3, sm = v => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); }, add = (s, f, bank) => { const x = L.x + vx * s + L.u[0] * f, z = L.z + vz * s + L.u[1] * f, g = at(x, z) + .05; let y; if (L.floor) { y = bank ? g : L.y + (g - L.y) * sm((f - L.f1 + 2.4) / 2.4); if (Math.abs(s) < 2.7) y = Math.min(y, L.y - .25 * Math.max(0, f - 2) / 6); } else { const t = sm((L.f0 - f) / L.bk), top = L.top + (L.y + f * (L.slope || 0) - L.top) * t; y = bank ? Math.max(g, top) : top + Math.max(0, g - top) * t; } gp.push(x, y, z); const k = (Math.max(0, Math.min(n, Math.round((z - Z0) / D))) * N + Math.max(0, Math.min(n, Math.round((x - X0) / D)))) * 3; gn.push(q[k], q[k + 1], q[k + 2]); gu.push((x - X0) / S, 1 - (z - Z0) / S); };
        for (let a = 0; a <= F; a++) { const f = L.f0 + (L.f1 - L.f0) * a / F, w = L.floor ? L.w + .25 + (Math.max(0, f) / 9) ** 2 * 3.4 : L.w; add(-w - .95, f, true); for (let c = 0; c <= C; c++) add((c / C * 2 - 1) * w, f); add(w + .95, f, true); } const R = C + 3; for (let a = 0; a < F; a++) for (let c = 0; c < R - 1; c++) { const i = b0 + a * R + c; gi.push(i, i + 1, i + R, i + 1, i + R + 1, i + R, i, i + R, i + 1, i + 1, i + R, i + R + 1); } }
      if (!this.turf) { this.turf = new THREE.Mesh(new THREE.BufferGeometry(), this.patch.children[0].material); this.turf.frustumCulled = false; this.turf.receiveShadow = true; this.turf.renderOrder = -3; this.scene.add(this.turf); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(gn, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(gu, 2)); g.setAttribute('zo', new THREE.Float32BufferAttribute(new Float32Array(gp.length / 3).fill(2), 1)); g.setIndex(gi); this.turfG = g; }
    if (late()) yield;
    for (const k in A) A[k].needsUpdate = true;
    { const v = new THREE.Vector3(); for (const o of this.patch.children) { const e = o.geometry, x = e.index.array, b = new THREE.Box3(); for (let i = 0; i < x.length; i += 3) b.expandByPoint(v.fromArray(p, x[i] * 3)); b.expandByScalar(D * 2); e.boundingSphere = b.getBoundingSphere(e.boundingSphere || new THREE.Sphere()); } }
    this.ways.geometry.dispose(); this.ways.geometry = G; this.turf.geometry.dispose(); this.turf.geometry = this.turfG; this.patch.visible = this.ways.visible = true;
  }
  // flat pieces lying on the ground: [cell, outline, holes...], cut in cells of 64 m and split until they follow the relief
  *slabs(L, X, Z, X0, Z0, S, pt, I, late, ink, up) {
    const memo = this.sm ||= new WeakMap(), c = (this.sc ||= {})[ink] ||= new THREE.Color(ink);
    for (const q of L || []) {
      const cx = X + Math.floor(q[0] / 32) * 64, cz = Z + (q[0] & 31) * 64; if (cx > X0 + S || cx + 64 < X0 || cz > Z0 + S || cz + 64 < Z0) continue; if (late()) yield;
      let m = memo.get(q); if (!m) {
        const R = q.slice(1).map(r => { const o = []; let x = 0, z = 0; for (let i = 0; i < r.length; i += 2) o.push(new THREE.Vector2((x += r[i]) / 20, (z += r[i + 1]) / 20)); return o; }), V = R.flat().flatMap(p => [p.x, p.y]), T = [], mid = new Map();
        const half = (a, b) => { const k = a < b ? a * 65536 + b : b * 65536 + a; let i = mid.get(k); if (i === undefined) { i = V.length / 2; V.push((V[a * 2] + V[b * 2]) / 2, (V[a * 2 + 1] + V[b * 2 + 1]) / 2); mid.set(k, i); } return i; }, len = (a, b) => (V[a * 2] - V[b * 2]) ** 2 + (V[a * 2 + 1] - V[b * 2 + 1]) ** 2;
        const todo = THREE.ShapeUtils.triangulateShape(R[0], R.slice(1)); while (todo.length) { const [a, b, d] = todo.pop(), l = len(a, b), n = len(b, d), o = len(d, a), g = Math.max(l, n, o); if (g < 27) { T.push(a, b, d); continue; } if (g === l) { const h = half(a, b); todo.push([a, h, d], [h, b, d]); } else if (g === n) { const h = half(b, d); todo.push([b, h, a], [h, d, a]); } else { const h = half(d, a); todo.push([d, h, b], [h, a, b]); } }
        memo.set(q, m = { V, T, H: new Float32Array(V.length / 2).fill(NaN) });
      }
      let o = -1; for (let i = 0; i < m.V.length; i += 2) { if (!(i & 63) && late()) yield; const h = i >> 1; if (m.H[h] !== m.H[h]) m.H[h] = this.hm(X + m.V[i], Z + m.V[i + 1]); const k = pt(X + m.V[i], Z + m.V[i + 1], c, up, m.H[h]); if (o < 0) o = k; } if (!m.clear) { m.clear = true; const T = []; for (let i = 0; i < m.T.length; i += 3) { const [a, b, d] = [m.T[i], m.T[i + 1], m.T[i + 2]]; if (!this.overRail(X + (m.V[a * 2] + m.V[b * 2] + m.V[d * 2]) / 3, Z + (m.V[a * 2 + 1] + m.V[b * 2 + 1] + m.V[d * 2 + 1]) / 3, (m.H[a] + m.H[b] + m.H[d]) / 3)) T.push(a, b, d); } m.T = T; } for (const t of m.T) I.push(o + t);
    }
  }
  // the edges: a stone kerb between asphalt and pavement, a clean line where there is none, and the step at the back.
  // first the faces, which the pavement may hide; then the stones on top
  *kerbs(L, X, Z, X0, Z0, S, pt, I, late, top) {
    const memo = this.km ||= new WeakMap(), K = this.kc ||= { face: new THREE.Color('#aeb4bd'), lip: new THREE.Color('#f8f7f4'), line: new THREE.Color('#f6f8fa'), back: new THREE.Color('#c9ccd1'), wall: new THREE.Color('#d3d6da') };
    for (const q of L) {
      const kind = Math.abs(q[0]) % 9, sg = q[0] === 9 || q[0] < 0 ? -1 : 1; if (top && kind !== 1) continue;
      let m = memo.get(q); if (!m) {
        const o = []; let x = 0, z = 0, a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 1; i < q.length; i += 2) { const px = x, pz = z; x += q[i]; z += q[i + 1]; const n = i > 1 ? Math.max(1, Math.ceil(Math.hypot(x - px, z - pz) / 90)) : 1; for (let k = 1; k <= n; k++) o.push((px + (x - px) * k / n) / 20, (pz + (z - pz) * k / n) / 20); if (i === 1) { o.length = 0; o.push(x / 20, z / 20); } a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); }
        const n = o.length / 2, shut = n > 3 && Math.hypot(o[0] - o[n * 2 - 2], o[1] - o[n * 2 - 1]) < .3, N = new Float32Array(n * 2), dir = (i, k) => { const x = o[k * 2] - o[i * 2], z = o[k * 2 + 1] - o[i * 2 + 1], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
        for (let i = 0; i < n; i++) { const u = i ? i - 1 : shut ? n - 2 : -1, v = i < n - 1 ? i + 1 : shut ? 1 : -1, A = u < 0 ? dir(i, v) : dir(u, i), B = v < 0 ? A : dir(i, v); let x = -(A[1] + B[1]), z = A[0] + B[0]; const l = Math.hypot(x, z) || 1; x /= l; z /= l; const f = 1 / Math.max(.6, x * -A[1] + z * A[0]); N[i * 2] = x * f * sg; N[i * 2 + 1] = z * f * sg; }     // corners keep the width of the stone
        memo.set(q, m = { o, N, n, H: new Float32Array(n).fill(NaN), G: new Float32Array(n).fill(NaN), box: [a / 20, b / 20, c / 20, d / 20] });
      }
      const { o, N, n, box } = m; if (X + box[2] < X0 || X + box[0] > X0 + S || Z + box[3] < Z0 || Z + box[1] > Z0 + S) continue; let was = null;
      for (let i = 0; i < n; i++) {
        if (!(i & 15) && late()) yield; const x = X + o[i * 2], z = Z + o[i * 2 + 1], a = N[i * 2], b = N[i * 2 + 1]; if (x < X0 - 6 || z < Z0 - 6 || x > X0 + S + 6 || z > Z0 + S + 6) { was = null; continue; }
        if (m.H[i] !== m.H[i]) m.H[i] = this.hm(x, z); const h = m.H[i], at = (d, c, up) => pt(x + a * d, z + b * d, c, up, h), r = top ? [at(.02, K.lip, .18), at(-.26, K.lip, .18)] : kind === 1 ? [at(.05, K.face, .03), at(0, K.face, .17)] : kind === 2 ? [at(-.1, K.back, -.04), at(.02, K.back, .17)] : [at(.2, K.line, .04), at(-.02, K.line, .04)];
        // where the ground stands above or below the edge, a wall closes the step
        if (!top && kind !== 1) { if (!m.even) { const g = m.G.map((v, k) => this.gm(X + o[k * 2] - N[k * 2] * .5, Z + o[k * 2 + 1] - N[k * 2 + 1] * .5)); for (let k = 0; k < n; k++) { let q = 0, c = 0; for (let e = Math.max(0, k - 4); e <= Math.min(n - 1, k + 4); e++) { q += g[e]; c++; } m.G[k] = q / c; } m.even = true; } const up = kind ? .17 : .03; r.push(pt(x - a * .03, z - b * .03, K.wall, up, h), pt(x - a * .05, z - b * .05, K.wall, m.G[i] > h ? .12 : -.2, m.G[i])); }
        if (was) for (let q = 0; q < r.length; q += 2) I.push(was[q], was[q + 1], r[q], was[q + 1], r[q + 1], r[q]); was = r;
      }
    }
  }
  draw(g, t, res, bare) {
    const s = res / W, m = this.map[t.k] || {}, r = rnd(t.x * 73 + t.y * 991), P = PAL[this.style];
    g.fillStyle = P.land; g.fillRect(0, 0, W, W);
    if (!P.plain) for (let i = 0; i < 46; i++) {               // meadow patches
      g.fillStyle = P.patch[i & 3]; g.globalAlpha = .32;
      const x = r() * W, y = r() * W, w = 60 + r() * 200, h = 50 + r() * 150, a = r() * 3;
      g.save(); g.translate(x, y); g.rotate(a); g.fillRect(-w / 2, -h / 2, w, h); g.restore();
    }
    g.globalAlpha = 1;
    const river = m.w;
    const poly = (ps, col) => { g.fillStyle = col; for (const rings of ps || []) { g.beginPath(); for (const q of rings) { for (let i = 0; i < q.length; i += 2) i ? g.lineTo(q[i], q[i + 1]) : g.moveTo(q[i], q[i + 1]); g.closePath(); } g.fill('evenodd'); } };
    if (P.use) {
      const hatch = P.plain ? [] : [null, 7, null, null, null, null];
      for (const q of m.l || []) {
        const [k, ...rings] = q; g.save(); g.beginPath(); for (const p of rings) { for (let i = 0; i < p.length; i += 2) i ? g.lineTo(p[i], p[i + 1]) : g.moveTo(p[i], p[i + 1]); g.closePath(); }
        g.globalAlpha = k > 2 ? .55 : .8; g.fillStyle = P.use[k]; g.fill('evenodd');
        if (hatch[k] && res > 600) { g.clip('evenodd'); g.globalAlpha = .28; g.strokeStyle = '#8d8450'; g.lineWidth = 1.6; const a = r() * 3, cx = rings[0][0], cy = rings[0][1]; g.translate(cx, cy); g.rotate(a); g.beginPath(); for (let i = -60; i < 60; i++) { g.moveTo(-420, i * hatch[k]); g.lineTo(420, i * hatch[k]); } g.stroke(); }
        g.restore();
      }
    }
    poly(m.f, P.wood); if (bare) return;
    if (P.plain) { poly(m.g, '#c8e0bf'); poly(m.d, '#bcd8c1'); poly(m.a, '#e9edf2'); if (m.u) { const u = m.u, fat = Math.max(0, .9 / s - 1.6); g.fillStyle = '#b4ccb3'; g.beginPath(); let x = 0, z = 0; for (let i = 0; i < u.length; i += 3) { x += u[i]; z += u[i + 1]; const q = 1.5 + u[i + 2] * .15 + fat; g.moveTo(x + q, z); g.arc(x, z, q, 0, 6.3); } g.globalAlpha = res < 400 ? .45 : .8; g.fill(); g.globalAlpha = 1; } }
    const trace = q => { const n = q.length; g.beginPath(); g.moveTo(q[1], q[2]); if (n < 6) { g.lineTo(q[3], q[4]); return; } for (let i = 3; i < n - 3; i += 2) g.quadraticCurveTo(q[i], q[i + 1], i + 4 >= n ? q[i + 2] : (q[i] + q[i + 2]) / 2, i + 4 >= n ? q[i + 3] : (q[i + 1] + q[i + 3]) / 2); }, len = q => { let l = 0; for (let i = 3; i < q.length; i += 2) l += Math.hypot(q[i] - q[i - 2], q[i + 1] - q[i - 1]); return l; };
    const line = (q, w, col) => { if (q.length < 5) return; g.strokeStyle = col; g.lineWidth = w; trace(q); g.stroke(); };
    g.lineCap = g.lineJoin = 'round';
    if (res > 600 && !P.plain) { for (const rings of river || []) { g.strokeStyle = '#c9bf9f'; g.lineWidth = 7; g.beginPath(); for (const q of rings) { for (let i = 0; i < q.length; i += 2) i ? g.lineTo(q[i], q[i + 1]) : g.moveTo(q[i], q[i + 1]); g.closePath(); } g.stroke(); } for (const q of m.v || []) line(q, q[0] > 1 ? 16 : 6, '#93a06c'); }
    if (P.bank && res > 600) { g.strokeStyle = P.bank; g.lineWidth = 2.4; for (const rings of river || []) for (const q of rings) { g.beginPath(); for (let i = 0; i < q.length; i += 2) i ? g.lineTo(q[i], q[i + 1]) : g.moveTo(q[i], q[i + 1]); g.closePath(); g.stroke(); } for (const q of m.v || []) line(q, (q[0] > 1 ? 11 : 3) + 2, P.bank); }
    poly(river, P.water);
    for (const q of m.v || []) line(q, q[0] > 1 ? 11 : 3, P.water);
    // water is marked in the alpha channel so the shader can animate it
    g.globalCompositeOperation = 'destination-out'; poly(river, 'rgba(0,0,0,.14)'); for (const q of m.v || []) line(q, q[0] > 1 ? 11 : 3, 'rgba(0,0,0,.14)'); g.globalCompositeOperation = 'source-over';
    const min = 1.1 / s;
    const rs = (m.r || []).filter(q => P.plain ? q[0] > (res > 3000 ? -1 : res > 600 ? 0 : 2) : q[0] || res > 600).sort((a, b) => a[0] - b[0]);
    // up close the roads are shapes of their own; the picture only keeps a narrower one below
    if (res > 3000) { for (const q of rs) if (q[0]) line(q, RW[q[0]] - .5, roadInk(P, q[0])); } else {
    if (res > 600) for (const q of rs) if (q[0] > (P.plain ? 0 : 1)) line(q, RW[q[0]] + .9, edgeInk(P, q[0]));
    for (const q of rs) if (q[0] > 1 || res > 400) line(q, Math.max(RW[q[0]], q[0] > 2 ? min : 0), q[0] === 0 ? P.path : roadInk(P, q[0]));
    // markings: edge lines and a lane line on motorways, a centre line on two-way roads, none on streets and slip roads
    if (res > 1000) for (const q of rs) if (q[0] > 2 && q[0] < 6) { const l = len(q), m = 12, w = .3, big = q[0] === 5; if (big) { g.lineCap = 'butt'; line(q, RW[5] - 1.2, P.dash); line(q, RW[5] - 1.7, P.big); g.lineCap = 'round'; } if (l < m * 2 + 20) continue; g.strokeStyle = P.dash; g.lineWidth = w; g.lineCap = 'butt';
      const u = l - m * 2, k = Math.max(1, Math.round(u / 12)), a = u / k; g.setLineDash([0, m, ...Array.from({ length: k }, () => [a * .38, a * .62]).flat(), 0, m * 2]); trace(q); g.stroke(); g.setLineDash([]); g.lineCap = 'round'; }
    }
    if (res >= 512) { const big = (m.v || []).filter(q => q[0] > 1); poly(river, P.water); for (const q of big) line(q, 11, P.water); g.globalCompositeOperation = 'destination-out'; poly(river, 'rgba(0,0,0,.14)'); for (const q of big) line(q, 11, 'rgba(0,0,0,.14)'); g.globalCompositeOperation = 'source-over'; }
  }
  // the ground's own look. kind: 0 tile, 1 close-up mesh, 2 road shapes, 3 level crossings. Only the ground is drawn before the roads, so they win over it by a good margin
  soil(tex, kind) {
    const mt = new THREE.MeshStandardMaterial({ map: tex, roughness: 1, ...(kind === 2 ? { side: THREE.DoubleSide } : {}) });
    this.lens(mt, s => { s.uniforms.kind = { value: kind }; { const P = PAL[this.style], c = v => ({ value: new THREE.Color(v) }); s.uniforms.cRoad = c(P.road); s.uniforms.cKerb = c(P.casing); s.uniforms.cWalk = c(P.walk); s.uniforms.cWater = c(P.water); s.uniforms.cBank = c('#c3cad3'); s.uniforms.cGreen = c('#c8e0bf'); s.uniforms.cPark = c('#e3e8ee'); s.uniforms.cPitch = c('#bcd8c1'); }
      s.vertexShader = (kind > 1 ? 'attribute vec3 rc;varying vec3 vRc;\n' : '') + 'attribute float zo;varying float vZo;varying vec3 vNw;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvZo=zo;vNw=normal;' + (kind > 1 ? 'vRc=rc;' : '')).replace('#include <project_vertex>', '#include <project_vertex>' + (kind === 2 ? '\n{float e=length(mvPosition.xyz);vec4 q=projectionMatrix*vec4(mvPosition.xyz*(1.-(rc.r>.985?min(.16,e*.003):min(.02,e*.0004))/e),1.);gl_Position.z=q.z/q.w*gl_Position.w;}' : ''));
      s.fragmentShader = `${kind > 1 ? 'varying vec3 vRc;' : ''}uniform int kind;uniform vec4 edge;uniform vec3 land;uniform vec3 fm;uniform sampler2D hi;uniform sampler2D sd;uniform sampler2D sd2;uniform vec4 hiR;uniform vec4 pR;uniform vec3 cRoad;uniform vec3 cKerb;uniform vec3 cWalk;uniform vec3 cWater;uniform vec3 cBank;uniform vec3 cGreen;uniform vec3 cPark;uniform vec3 cPitch;varying float vZo;varying vec3 vNw;
float hs(vec2 p){p=fract(mod(p,289.)*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
` + s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
float wat0=-1.;
${kind === 3 ? 'vec4 sampledDiffuseColor=vec4(vRc,1.);' : kind === 2 ? 'vec4 sampledDiffuseColor=vec4(vRc,1.);{vec2 pq=vWp.xz-pR.xy,pe=min(pq,pR.z-pq);if(min(pe.x,pe.y)<.3)discard;}' : `if(kind==0&&pR.w>.5){vec2 pq=vWp.xz-pR.xy,pe=min(pq,pR.z-pq);if(min(pe.x,pe.y)>.6)discard;}
if(hiR.w>.0){vec2 hq=(vWp.xz-hiR.xy)/hiR.z,he=min(hq,1.-hq);float hm=smoothstep(0.,.05,min(he.x,he.y))*hiR.w;if(hm>0.){
  // metres to the nearest edge of a road, a pavement and water; positive inside. Water and streets lie lower than the ground:
  // the line of sight is carried on down to them, so banks and kerbs show their faces from any angle
  vec3 q=(texture2D(sd,hq).rgb-.5)*6.;float w=length(fwidth(vWp.xz))*.5+.012;vec3 vd=mix(normalize(vWp-cameraPosition),vec3(0.,-1.,0.),uFlat);vec2 go=vd.xz/max(.14,-vd.y);
  vec4 h4=texture2D(hi,hq);vec3 c=mix(land,h4.rgb,step(.4,h4.a));float wt=smoothstep(-w,w,q.b);
  vec4 z=texture2D(sd2,hq)-.5;z*=vec4(12.,6.,6.,6.);
  c=mix(c,cGreen,smoothstep(-w,w,z.a));c=mix(c,cGreen*.97,smoothstep(-w,w,z.a)*(1.-smoothstep(0.,1.6,z.a)));
  c=mix(c,cPitch,smoothstep(-w,w,z.b));
  c*=1.-.07*smoothstep(-3.,.0,q.b)*(1.-wt);
  if(q.b>-w){const float H=2.6;vec2 b=hq+go*H/hiR.z;float d=(texture2D(sd,b).b-.5)*6.,in1=smoothstep(-w,w,d),low=clamp(q.b/max(.05,q.b-d),0.,1.);
    float sh=smoothstep(-.5,.5,(texture2D(sd,b+vec2(-.84,.68)*H/hiR.z).b-.5)*6.);
    vec3 bank=mix(cBank,cBank*.74,low);vec3 wa=mix(cWater*1.1,cWater*.86,smoothstep(.2,3.,d));wa*=mix(.84,1.,sh);
    vec2 wp=vWp.xz+go*H;float n1=ns(mat2(.8,.6,-.6,.8)*wp*.35+uT*.22)-.5,n2=ns(mat2(.6,-.8,.8,.6)*wp*.8-uT*.31)-.5;float fr=pow(1.-clamp(-vd.y+(n1+n2)*.16,0.,1.),2.6);
    wa=mix(wa,vec3(.88,.94,1.),fr*.72);wa+=vec3(.1)*(1.-smoothstep(.0,.55,d+n2*.5))*in1;
    c=mix(c,mix(bank,wa,in1),wt);wat0=wt*in1;}else wat0=0.;
  if(kind==1){if(max(q.r,q.g)>.45&&vZo<1.5)discard;q.r=-3.;q.g=-3.;}
  float fine_=clamp(.42/w-.25,0.,1.);c=mix(c,cKerb,smoothstep(-w,w,q.g+.14)*.8*mix(.25,1.,fine_));c=mix(c,cWalk,smoothstep(-w,w,q.g));
  float rd=smoothstep(-w,w,q.r),up=smoothstep(-w,w,q.g);c=mix(c,mix(cKerb,vec3(.93,.95,.97),up),smoothstep(-w,w,q.r+mix(.2,.24,up))*mix(.3,1.,fine_));
  if(rd>0.){float d=q.r,face=0.;if(up>.5){d=(texture2D(sd,hq+go*.3/hiR.z).r-.5)*6.;face=(1.-smoothstep(-w,w,d))*fine_*up;}
    vec3 r=mix(cRoad,cPark,smoothstep(-w,w,z.g)*.9)*(1.-.09*(1.-smoothstep(0.,1.1,d))*mix(.5,1.,up));c=mix(c,mix(r,cKerb*.9,face),rd);}
  {float a=clamp(1.+z.r/6.,0.,1.);c*=1.-.2*a*a*a*(1.-wt);}                       // the light that houses keep from the ground around them
  wat0*=1.-smoothstep(-w,w,q.r+.2);sampledDiffuseColor.rgb=mix(sampledDiffuseColor.rgb,c,hm);wat0=mix(smoothstep(.985,.9,sampledDiffuseColor.a),wat0,hm);}}`}
if(sampledDiffuseColor.a<.4)sampledDiffuseColor=vec4(land,1.);
float wat=wat0>=0.?wat0:smoothstep(.985,.9,sampledDiffuseColor.a);{vec2 e0=min(vWp.xz-edge.xy,edge.zw-vWp.xz);float ed=1.-smoothstep(0.,2600.,min(e0.x,e0.y));sampledDiffuseColor.rgb=mix(sampledDiffuseColor.rgb,land,ed);wat*=1.-ed;}diffuseColor.rgb=sampledDiffuseColor.rgb;
float fd=clamp(1.-vViewPosition.z/520.,0.,1.);
{vec3 nw=normalize(vNw);float sh=dot(nw,normalize(vec3(-.62,.62,.42)))-.638,hi2=smoothstep(30.,820.,vWp.y),k=.3;
vec3 flat0=diffuseColor.rgb;nw=mix(nw,vec3(0.,1.,0.),uFlat);sh*=1.-uFlat;diffuseColor.rgb*=clamp(1.+sh*k,.82,1.14);diffuseColor.rgb*=1.-(1.-nw.y)*.2;
${kind === 2 ? 'diffuseColor.rgb=flat0;' : 'diffuseColor.rgb*=mix(vec3(.94,.96,.99),vec3(1.09,1.075,1.05),hi2);'}diffuseColor.rgb=mix(diffuseColor.rgb,flat0,wat);diffuseColor.rgb=mix(diffuseColor.rgb,pow(diffuseColor.rgb,vec3(1.5)),uN*(1.-wat));}
if(wat>.01){float rip=ns(mat2(.8,.6,-.6,.8)*vWp.xz*.09+uT*.13)+ns(mat2(.6,-.8,.8,.6)*vWp.xz*.23-uT*.19);diffuseColor.rgb*=1.+wat*(rip-1.)*.16;}`)
        .replace('#include <opaque_fragment>', `
outgoingLight=mix(outgoingLight,diffuseColor.rgb*mix(vec3(1.2),vec3(.10,.125,.19),uN),.38);   // soft shade: slopes and shadows never go dark
if(wat>.01)outgoingLight=mix(outgoingLight,diffuseColor.rgb*mix(vec3(1.04),vec3(.12,.17,.27),uN),wat*.86);
if(wat>.01)outgoingLight+=wat*pow(ns(mat2(.88,.47,-.47,.88)*vWp.xz*1.1+uT*.7)*ns(mat2(.6,-.8,.8,.6)*vWp.xz*.9-uT*.6),7.)*mix(.7,.16,uN);
#include <opaque_fragment>`)
        ;
    });
    if (kind > 1) mt.customProgramCacheKey = () => 'ways' + kind; if (kind === 3) mt.side = THREE.DoubleSide; return mt;
  }
  ground(t, lvl) {
    const fine = this.fine[t.k], n = lvl === 0 ? 16 : fine ? (lvl > 1 ? (mobile ? 96 : 128) : 64) : 16, st = W / n, N = n + 1, K = N + 2, ys = new Float32Array(K * K); for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) { const x = t.x * W + (i - 1) * st, z = t.y * W + (j - 1) * st; ys[j * K + i] = lvl ? this.under(x, z, this.h(x, z), Math.min(7, st * .7)) : this.h0(x, z); }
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
    const tex = new THREE.CanvasTexture(this.paint(t, [256, Q.mid, Q.near][lvl])); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = lvl ? 8 : 2; this.renderer?.initTexture(tex);
    const mt = this.soil(tex, 0);
    const m = new THREE.Mesh(g, mt);
    m.position.set(t.x * W, 0, t.y * W); m.receiveShadow = true; m.renderOrder = -3; return m;
  }
  // [height x10, roof height x10, corners, outline..., ridge...], in quarters of a metre, each point from the one before
  buildings(t) {
    const J = this.bld[t.k]; if (!J) return null; const L = J.b || [];
    const S = PAL[this.style], r = rnd(t.x * 31 + t.y * 7 + 5), col = new THREE.Color(), pick = a => { col.set(a[r() * a.length | 0]); return [col.r, col.g, col.b]; }, P = [], N = [], C = [], B = [], D = [], I = []; let cx = 0, cz = 0, ed = null;
    const pt = (x, y, z, n, c, f) => { P.push(x, y, z); N.push(n[0], n[1], n[2]); C.push(c[0] * f, c[1] * f, c[2] * f); B.push(cx, cz); ed ? D.push(ed[0], ed[1], ed[2]) : D.push(9, 9, 9); return P.length / 3 - 1; };
    const face = (a, b, d, c) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]; let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1, s = n[1] < 0 ? -1 : 1; n = n.map(v => v / l * s); const f = .97 + .03 * n[1], i = pt(...a, n, c, f), j = pt(...b, n, c, f), k = pt(...d, n, c, f); s > 0 ? I.push(i, j, k) : I.push(i, k, j); };
    const stone = [[.865, .815, .735], [.8, .7, .635]], pane = [.42, .47, .55]; for (const q of [...L, ...(J.c || [])]) { const holy = q === L[L.length] || (J.c || []).includes(q);
      const m = q[2], ring = (s, e) => { const o = []; let x = 0, z = 0; for (let i = s; i < e; i += 2) { x += q[i]; z += q[i + 1]; o.push(new THREE.Vector2(x / 4, z / 4)); } return o; }, p = ring(3, 3 + m * 2), e = ring(3 + m * 2, q.length); if (m < 3 || this.zone(t.x * W + p[0].x, t.y * W + p[0].y) < .5) continue;
      if (THREE.ShapeUtils.area(p) < 0) { p.reverse(); e.reverse(); } const g = p.map(v => this.h(t.x * W + v.x, t.y * W + v.y)), lo = Math.min(...g), y1 = Math.min(Math.max(...g), lo + 6) + q[0] / 10, wall = holy ? stone[0] : pick(S.wall); cx = p.reduce((a, v) => a + v.x, 0) / m; cz = p.reduce((a, v) => a + v.y, 0) / m;
      // walls darken towards the street, as light does between houses
      const out = i => { const a = p[(i + m - 1) % m], b = p[i], c = p[(i + 1) % m]; return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) > .3 * a.distanceTo(b) * b.distanceTo(c) ? 0 : 9; };          // only corners that stick out are softened
      for (let i = 0; i < m; i++) { const j = (i + 1) % m, a = p[i], b = p[j], d = a.distanceTo(b); if (d < .05) continue; const n = [(b.y - a.y) / d, 0, -(b.x - a.x) / d], ya = Math.min(y1 - .4, g[i] + 5), yb = Math.min(y1 - .4, g[j] + 5), oa = out(i), ob = out(j), A = y => { ed = [oa, d + ob, y1 - y]; }, Z = y => { ed = [d + oa, ob, y1 - y]; }; A(g[i] - 1.5); const k = pt(a.x, g[i] - 1.5, a.y, n, wall, .84); Z(g[j] - 1.5); pt(b.x, g[j] - 1.5, b.y, n, wall, .84); Z(yb); pt(b.x, yb, b.y, n, wall, .97); A(ya); pt(a.x, ya, a.y, n, wall, .97); Z(y1); pt(b.x, y1, b.y, n, wall, 1); A(y1); pt(a.x, y1, a.y, n, wall, 1); I.push(k, k + 2, k + 1, k, k + 3, k + 2, k + 3, k + 4, k + 2, k + 3, k + 5, k + 4);
        if (holy && d > 7) { ed = null; const c = Math.floor(d / 5.5), top = y1 - 1.2, low = Math.max(Math.max(g[i], g[j]) + 2.2, top - 2.6); if (top - low > 1.2) for (let e = 0; e < c; e++) for (const [w, col, o, x] of [[.62, [.93, .9, .84], .05, .16], [.42, pane, .09, 0]]) { const u = (e + .5) / c, X = a.x + (b.x - a.x) * u + n[0] * o, Z = a.y + (b.y - a.y) * u + n[2] * o, tx = (b.x - a.x) / d, tz = (b.y - a.y) / d, S = [[-w, low - x], [w, low - x]]; for (let q = 0; q <= 6; q++) { const h = q / 6 * Math.PI; S.push([Math.cos(h) * w, top - w + Math.sin(h) * w + x]); } const f = S.map(([s, y]) => pt(X + tx * s, y, Z + tz * s, n, col, 1)); for (let q = 1; q + 1 < f.length; q++) I.push(f[0], f[q], f[q + 1], f[0], f[q + 1], f[q]); } } } ed = null;
      const top = holy ? stone[1] : pick(e.length ? S.tile : S.flat), y2 = y1 + q[1] / 10, all = [...p, ...e], at = i => [all[i].x, i < m ? y1 : y2, all[i].y];
      if (e.length > 2) { for (let i = 0; i < m; i++) { const j = (i + 1) % m; face(at(i), at(j), at(j + m), top); face(at(i), at(j + m), at(i + m), top); } for (const f of THREE.ShapeUtils.triangulateShape(e, [])) face(at(f[0] + m), at(f[1] + m), at(f[2] + m), top); }
      else for (const f of THREE.ShapeUtils.triangulateShape(p, [])) face(at(f[0]), at(f[1]), at(f[2]), top);
    }
    for (const q of J.m || []) if (this.zone(t.x * W + q[1], t.y * W + q[2]) > .5) { cx = q[1]; cz = q[2]; if (q[0] < 3 && !q.out) { let b = 60, x = 0, z = 0; for (const c of J.c || []) { let X = 0, Z = 0, sx = 0, sz = 0; for (let i = 0; i < c[2]; i++) { X += c[3 + i * 2]; Z += c[4 + i * 2]; sx += X; sz += Z; } const u = q[1] - sx / c[2] / 4, v = q[2] - sz / c[2] / 4, l = Math.hypot(u, v); if (l < b) { b = l; x = u / l; z = v / l; } } if (b < 60) q.out = [x, z]; } landmark(q, this.h(t.x * W + q[1], t.y * W + q[2]), pt, face, I, v => { ed = v; }, (x, z) => this.gm(t.x * W + x, t.y * W + z)); ed = null; }
    const G = new THREE.Group(); G.position.set(t.x * W, 0, t.y * W); if (J.t?.length) G.add(this.trees(t, J.t)); if (!I.length) return G.children.length ? G : null; const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['bc', B, 2], ['ed', D, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); g.setIndex(I); const o = new THREE.Mesh(g, this.mats.roof); o.castShadow = o.receiveShadow = true; G.add(o); return G;
  }
  // round crowns on short trunks, as tall as the survey saw them
  trees(t, L) {
    const grow = s => { s.uniforms.eye = this.eye ||= { value: new THREE.Vector3() }; s.uniforms.reach = { value: TREES }; s.vertexShader = 'uniform vec3 eye;uniform vec2 reach;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
{vec4 o=modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.);float k=1.-smoothstep(reach.x,reach.y,distance(o.xyz,eye)*(1.+.12*sin(o.x*1.7+o.z*2.3)));transformed*=vec3(mix(.55,1.,k),k,mix(.55,1.,k))*step(.004,k);}`); };
    if (!this.treeG) { const g = new THREE.IcosahedronGeometry(1, mobile ? 0 : 1), k = new THREE.CylinderGeometry(.09, .13, 1, 5, 1, true).toNonIndexed(), P = [], N = [], C = [], a = g.attributes.position, b = k.attributes.position, n = k.attributes.normal, u = new THREE.Vector3(), lo = new THREE.Color('#aec6ad'), hi = new THREE.Color('#d3e2cb'), w = new THREE.Color('#c3bcb2');
      for (let i = 0; i < a.count; i++) { u.fromBufferAttribute(a, i).normalize(); const s = 1 + .07 * Math.sin(u.x * 5 + 1) * Math.cos(u.z * 4 + u.y * 3), y = u.y < 0 ? u.y * .8 : u.y; P.push(u.x * s, 1.62 + y * s * 1.02, u.z * s); N.push(u.x, u.y, u.z); const f = (u.y + 1) / 2; C.push(lo.r + (hi.r - lo.r) * f, lo.g + (hi.g - lo.g) * f, lo.b + (hi.b - lo.b) * f); }
      for (let i = 0; i < b.count; i++) { P.push(b.getX(i) * 1.1, b.getY(i) + .42, b.getZ(i) * 1.1); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(w.r, w.g, w.b); }
      const o = this.treeG = new THREE.BufferGeometry(); for (const [k, v] of [['position', P], ['normal', N], ['color', C]]) o.setAttribute(k, new THREE.Float32BufferAttribute(v, 3));
      this.mats.tree = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }); this.mats.tree.onBeforeCompile = s => { grow(s); if (!/uniform float uN/.test(s.fragmentShader)) { s.uniforms.uN = this.U.uN; s.fragmentShader = 'uniform float uN;\n' + s.fragmentShader; } s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight=mix(outgoingLight,diffuseColor.rgb*mix(vec3(1.03),vec3(.10,.125,.19),uN),.45);\n#include <opaque_fragment>'); };
      this.mats.treeShade = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); this.mats.treeShade.onBeforeCompile = grow; }
    const n = L.length / 3, m = new THREE.InstancedMesh(this.treeG, this.mats.tree, n), X = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), c = new THREE.Color(), r = rnd(t.x * 17 + t.y * 91 + 3); let x = 0, z = 0;
    for (let i = 0; i < n; i++) { x += L[i * 3]; z += L[i * 3 + 1]; const h = L[i * 3 + 2] * (.92 + r() * .16), w = 1.1 + h * .15 + r() * .5; p.set(x / 2, this.h(t.x * W + x / 2, t.y * W + z / 2) - .25, z / 2); s.set(w, h / 2.64, w); m.setMatrixAt(i, X.compose(p, q.setFromAxisAngle(Y, r() * 6.28), s)); const k = .93 + r() * .1; m.setColorAt(i, c.setRGB(k * (.98 + r() * .05), k, k * (.96 + r() * .05))); }
    m.castShadow = true; m.receiveShadow = true; m.computeBoundingSphere(); m.userData.tree = true; m.customDepthMaterial = this.mats.treeShade; return m;
  }
  // after the graphics card has forgotten everything, the ground is painted again
  repaint() { for (const t of this.tiles) { this.free(t.g); t.g = null; t.lvl = -1; } this.sdV = (this.sdV || 0) + 1; if (this.U.hi.value) this.U.hi.value.needsUpdate = true; }
  free(o) { if (!o) return; this.group.remove(o); o.traverse(m => { if (m.isInstancedMesh) { m.dispose(); return; } else if (m.geometry) m.geometry.dispose(); if (m.material?.map && !Object.values(this.mats).includes(m.material)) { m.material.map.dispose(); m.material.dispose(); } }); }
  // builds at most `budget` ms of work; returns pending count
  // buildings come tile by tile, when somebody gets near
  fetchTown(t) { if (this.asked?.has(t.k)) return; (this.asked ||= new Set()).add(t.k); fetch(`data/e/${t.x}_${t.y}.json`).then(r => r.ok ? r.json() : r.status === 404 ? [] : Promise.reject()).then(v => { this.bld[t.k] = Array.isArray(v) ? { b: v } : v; }).catch(() => setTimeout(() => this.asked.delete(t.k), 5000)); }
  update(tx, tz, dist, budget = 9) {
    const t0 = performance.now(), hi = dist < 5200, jobs = [];
    for (const t of this.tiles) {
      const d = Math.hypot(t.cx - tx, t.cz - tz), fine = !!this.fine[t.k];
      const want = !hi || !fine ? (fine && d < Q.midR * 1.4 ? 1 : 0) : d < Q.nearR && dist < 2200 ? 2 : d < Q.midR ? 1 : 0;
      if (t.lvl < 0 || (want > t.lvl) || (want < t.lvl && d > Q.midR * 1.6)) jobs.push([d + (t.lvl < 0 ? 0 : 1200), 'g', t, want]);
      const wb = fine && d < Q.bldR;
      if (wb && t.b === undefined) { if (this.bld[t.k]) jobs.push([d + 900, 'b', t]); else this.fetchTown(t); } else if (t.b && d > Q.bldR * 1.7) { this.free(t.b); t.b = undefined; }
    }
    jobs.sort((a, b) => a[0] - b[0]); let n = 0;
    for (const [, k, t, w] of jobs) {
      if (k === 'g' && w) { const up = this.up ||= {}, c = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].map(([a, b]) => [t.x + a, t.y + b, (t.x + a) + ',' + (t.y + b)]).find(q => this.fine[q[2]] && up[q[2]] === undefined); if (c) { up[c[2]] = this.liftGrid(...c); if (performance.now() - t0 > budget) break; } }     // the earthworks of a tile and its neighbours, one at a time
      if (k === 'g') { const m = this.ground(t, w); this.free(t.g); this.group.add(t.g = m); t.lvl = w; }
      if (k === 'b') { t.b = this.buildings(t); if (t.b) { this.group.add(t.b); const t0 = performance.now(); for (const x of t.b.children) if (!x.userData.tree) x.onBeforeRender = (r, sc, c, g, m) => { const v = this.instant ? 1 : Math.min(1, (performance.now() - t0) / 900), u = m.userData.born; if (u && u.value !== v) { u.value = v; m.uniformsNeedUpdate = true; } }; } }
      n++; if (performance.now() - t0 > budget) break;
    }
    if (this.camera) { const c = this.camera.position; (this.eye ||= { value: new THREE.Vector3() }).value.copy(c); for (const t of this.tiles) if (t.b) for (const o of t.b.children) if (o.userData.tree) o.visible = Math.hypot(Math.max(0, Math.abs(c.x - t.cx) - W / 2), Math.max(0, Math.abs(c.z - t.cz) - W / 2), c.y - o.boundingSphere.center.y) < TREES.y * 1.14; }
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
// what is not a plain house: 1 a church tower, 2 a bell wall, 3 a tower house, 4 a chimney, 5 a tank
function landmark(q, y0, pt, face, I, edge, ground) {
  const [kind, x, z] = q, St = [.875, .845, .785], Tl = [.77, .715, .655], Dk = [.42, .47, .55], Wt = [.9, .905, .91];
  const turn = a => { const s = Math.sin(a), c = Math.cos(a); return (u, v) => [x + s * u + c * v, z + c * u - s * v]; };      // u along the building, v across it
  const wall = (a, b, lo, hi, c, lit = 1) => { let d = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / d, nz = -(b[0] - a[0]) / d; if (nx * ((a[0] + b[0]) / 2 - mid[0]) + nz * ((a[1] + b[1]) / 2 - mid[1]) < 0) { [a, b] = [b, a]; nx = -nx; nz = -nz; } const n = [nx, 0, nz]; edge([0, d, hi - lo]); const k = pt(a[0], lo, a[1], n, c, lit); edge([d, 0, hi - lo]); pt(b[0], lo, b[1], n, c, lit); edge([d, 0, 0]); pt(b[0], hi, b[1], n, c, 1); edge([0, d, 0]); pt(a[0], hi, a[1], n, c, 1); edge(null); I.push(k, k + 2, k + 1, k, k + 3, k + 2); }; let mid = [x, z];
  const lid = (R, y, c) => { for (let i = 1; i + 1 < R.length; i++) face([R[0][0], y, R[0][1]], [R[i][0], y, R[i][1]], [R[i + 1][0], y, R[i + 1][1]], c); };
  const block = (R, lo, hi, c, lit) => { const m = mid; mid = [R.reduce((a, v) => a + v[0], 0) / R.length, R.reduce((a, v) => a + v[1], 0) / R.length]; R.forEach((a, i) => wall(a, R[(i + 1) % R.length], lo, hi, c, lit)); lid(R, hi, c); mid = m; };
  const rect = (T, a, b, u = 0, v = 0) => [T(u - a, v - b), T(u + a, v - b), T(u + a, v + b), T(u - a, v + b)], peak = (R, y, h, c) => { const mx = R.reduce((a, v) => a + v[0], 0) / R.length, mz = R.reduce((a, v) => a + v[1], 0) / R.length; R.forEach((a, i) => { const b = R[(i + 1) % R.length]; face([a[0], y, a[1]], [b[0], y, b[1]], [mx, y + h, mz], c); }); };
  // an arched opening, painted just in front of a wall that faces out along (nx, nz)
  const arch = (c, t, n, w, lo, hi, col = Dk, off = .05) => { const S = [[-w, lo], [w, lo]]; for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI; S.push([Math.cos(a) * w, hi - w + Math.sin(a) * w]); } const k = S.map(([u, y]) => pt(c[0] + t[0] * u + n[0] * off, y, c[1] + t[1] * u + n[1] * off, [n[0], 0, n[1]], col, 1)); for (let i = 1; i + 1 < k.length; i++) I.push(k[0], k[i], k[i + 1], k[0], k[i + 1], k[i]); };
  const cross = (T, y) => { block(rect(T, .09, .09), y - .3, y + 1.7, Dk); block(rect(T, .09, .52), y + 1.05, y + 1.22, Dk); };
  const drum = (r0, r1, lo, hi, c, n = 20) => { for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, A = [Math.cos(a), Math.sin(a)], B = [Math.cos(b), Math.sin(b)], k = pt(x + A[0] * r0, lo, z + A[1] * r0, [A[0], 0, A[1]], c, .93); pt(x + B[0] * r0, lo, z + B[1] * r0, [B[0], 0, B[1]], c, .93); pt(x + B[0] * r1, hi, z + B[1] * r1, [B[0], 0, B[1]], c, 1); pt(x + A[0] * r1, hi, z + A[1] * r1, [A[0], 0, A[1]], c, 1); I.push(k, k + 2, k + 1, k, k + 3, k + 2); } }, ring = (r, n = 20) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * 6.2832) * r, z + Math.sin(i / n * 6.2832) * r]);
  // San Vicente, in Sodupe: whitewashed tower with stone corners, eight-sided belfry with its clock, lantern, porch and steps
  if (kind === 9) {
    const T = turn(q[3]), Sn = [.825, .775, .695], Sd = [.75, .68, .585], Lm = [.955, .945, .92], Tr = [.79, .675, .6], Dr = [.44, .24, .22], Lt = [.93, .9, .84], n4 = (a, b, c, d, k) => { face(a, b, c, k); face(a, c, d, k); }, P3 = (u, v, y) => { const p = T(u, v); return [p[0], y0 + y, p[1]]; }, W = T(-1, 0), wn = [W[0] - x, W[1] - z], O = T(0, 0), dv = (() => { const a = T(0, 1); return [a[0] - O[0], a[1] - O[1]]; })();
    const slab = (u0, u1, v0, v1, lo, hi, c, lit) => block([T(u0, v0), T(u1, v0), T(u1, v1), T(u0, v1)], y0 + lo, y0 + hi, c, lit);
    // nave, with its two chapels level with the tower, and the tiled roof
    slab(-1, 35, -9.4, 9.4, -2, 7.4, Sn, .88); const R = [[-1.5, -9.9], [35.5, -9.9], [35.5, 9.9], [-1.5, 9.9]], e = 7.35, t = 10.9; for (const [a, b] of [[-9.9, 0], [9.9, 0]]) n4(P3(-1.5, a, e), P3(35.5, a, e), P3(35.5, b, t), P3(-1.5, b, t), Tr);
    for (const u of [-1, 35]) face(P3(u, -9.4, 7.35), P3(u, 9.4, 7.35), P3(u, 0, 10.75), Sn);
    for (const u of [6, 13, 20, 27, 32]) for (const s of [-1, 1]) { const c = T(u, s * 9.4), a = [dv[0] * s, dv[1] * s]; arch(c, wn, a, .55, y0 + 4.2, y0 + 6.6, Lt); arch(c, wn, a, .38, y0 + 4.4, y0 + 6.4, Dk, .09); }
    for (const v of [-6.4, 6.4]) { const c = T(-1, v); arch(c, dv, wn, .5, y0 + 2.3, y0 + 5.6, Lt); arch(c, dv, wn, .3, y0 + 2.5, y0 + 5.4, Dk, .09); }
    // porch along the south side, on stone pillars
    { const u0 = 3, u1 = 30.5; n4(P3(u0 - .4, -9.4, 4.6), P3(u1 + .4, -9.4, 4.6), P3(u1 + .4, -15.6, 3.1), P3(u0 - .4, -15.6, 3.1), Tr); slab(u0, u1, -15.2, -14.8, 2.75, 3.1, Sd); for (let u = u0 + .3; u < u1 + .3; u += 4.5) slab(u - .3, u + .3, -15.3, -14.7, -1.5, 2.8, Sn); slab(u1 - .4, u1, -15, -9.4, -1.5, 3.2, Sn); }
    // tower: masonry below, lime above, corners and courses in stone
    slab(-3.5, 3.5, -3.5, 3.5, -2, 4.9, Sd, .88); slab(-3.35, 3.35, -3.35, 3.35, 4.9, 16, Lm, .97); for (const y of [4.8, 8.7, 12.4]) slab(-3.5, 3.5, -3.5, 3.5, y, y + .28, Sd); slab(-3.75, 3.75, -3.75, 3.75, 15.8, 16.25, Sd);
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (let i = 0, y = 5.1; y < 15.7; i++, y += .68) { const l = i & 1 ? 1.05 : .62, m = i & 1 ? .62 : 1.05, u = a * 3.42, v = b * 3.42; slab(Math.min(u, u - a * l), Math.max(u, u - a * l), Math.min(v, v - b * m), Math.max(v, v - b * m), y, y + .6, Sd); }
    { const c = T(-3.35, 0); arch(c, dv, wn, .28, y0 + 6.2, y0 + 7.2, Dk); }
    // door: light voussoirs, dark red leaves, and the steps up to it
    { const c = T(-3.5, 0); arch(c, dv, wn, 1.6, y0 + .9, y0 + 4.5, Lt, .06); arch(c, dv, wn, 1.02, y0 + .9, y0 + 3.9, Dr, .12); for (const v of [0]) { const a = T(-3.5, v - .035), b = T(-3.5, v + .035), o = k => [k[0] + wn[0] * .16, k[1] + wn[1] * .16], [A, B] = [o(a), o(b)]; face([A[0], y0 + .9, A[1]], [B[0], y0 + .9, B[1]], [B[0], y0 + 3.7, B[1]], [.3, .16, .15]); } for (let i = 0; i < 4; i++) slab(-5.5 + i * .3, -3.4, -2.8 + i * .5, 2.8 - i * .5, -1.2, .22 + i * .23, [.8, .81, .82]); }
    // belfry
    const oct = (r0, r1, lo, hi, c, lit) => { const G = (r, i) => { const a = (i + .5) / 8 * 6.2832; return T(Math.cos(a) * r, Math.sin(a) * r); }; for (let i = 0; i < 8; i++) { const a = G(r0, i), b = G(r0, i + 1), c2 = G(r1, i + 1), d = G(r1, i), nx = (a[0] + b[0]) / 2 - O[0], nz = (a[1] + b[1]) / 2 - O[1], l = Math.hypot(nx, nz) || 1, n = [nx / l, 0, nz / l], k = pt(a[0], y0 + lo, a[1], n, c, lit || .95); pt(b[0], y0 + lo, b[1], n, c, lit || .95); pt(c2[0], y0 + hi, c2[1], n, c, 1); pt(d[0], y0 + hi, d[1], n, c, 1); I.push(k, k + 2, k + 1, k, k + 3, k + 2, k, k + 1, k + 2, k, k + 2, k + 3); } };
    oct(3.05, 3.05, 16.2, 20, Sd); oct(3.35, 3.35, 19.7, 20.15, Sd); oct(3.35, 1.15, 20.15, 21.7, Tr); oct(1, 1, 21.6, 23.1, Lm); oct(1.25, .1, 23.1, 24, Tr);
    for (let i = 0; i < 8; i++) { const a = (i + 1) / 8 * 6.2832, f = 3.05 * Math.cos(Math.PI / 8), c = T(Math.cos(a) * f, Math.sin(a) * f), n = [(c[0] - O[0]) / f, (c[1] - O[1]) / f], h = [-n[1], n[0]]; arch(c, h, n, .98, y0 + 16.5, y0 + 19.6, Lm, .03); const west = i === 3 || i === 1 || i === 5; if (!west) { arch(c, h, n, .56, y0 + 16.8, y0 + 19.3, Dk, .07); continue; } const disc = (r, col, o) => { const k = pt(c[0] + n[0] * o, y0 + 18.1, c[1] + n[1] * o, [n[0], 0, n[1]], col, 1); for (let j = 0; j <= 16; j++) { const b = j / 16 * 6.2832; pt(c[0] + h[0] * Math.cos(b) * r + n[0] * o, y0 + 18.1 + Math.sin(b) * r, c[1] + h[1] * Math.cos(b) * r + n[1] * o, [n[0], 0, n[1]], col, 1); if (j) I.push(k, k + j, k + j + 1, k, k + j + 1, k + j); } }; disc(.86, Sd, .08); disc(.72, [.98, .98, .97], .11); for (const [b, l, w] of [[1.1, .42, .05], [2.6, .6, .04]]) { const u = [Math.cos(b), Math.sin(b)], G = (a, s) => [c[0] + h[0] * (u[0] * a - u[1] * s) + n[0] * .14, y0 + 18.1 + u[1] * a + u[0] * s, c[1] + h[1] * (u[0] * a - u[1] * s) + n[1] * .14]; const k = pt(...G(-.08, -w), [n[0], 0, n[1]], Dk, 1); pt(...G(l, -w), [n[0], 0, n[1]], Dk, 1); pt(...G(l, w), [n[0], 0, n[1]], Dk, 1); pt(...G(-.08, w), [n[0], 0, n[1]], Dk, 1); I.push(k, k + 1, k + 2, k, k + 2, k + 3, k, k + 2, k + 1, k, k + 3, k + 2); } }
    cross(T, y0 + 24.1); return;
  }
  if (kind >= 10) return site(q, y0, { pt, face, I, turn, wall, block, rect, lid, peak, cross, H: ground });
  // the way in: under the tower, on the side that looks away from the church
  if (kind < 3 && q.out) { const T = turn(q[3]), a = kind === 1 ? q[4] / 2 : .42, V = [[1, 0], [-1, 0], ...(kind === 1 ? [[0, 1], [0, -1]] : [])].map(([u, v]) => { const c = T(u * a, v * a); return { c, n: [(c[0] - x) / a, (c[1] - z) / a] }; }).sort((A, B) => B.n[0] * q.out[0] + B.n[1] * q.out[1] - A.n[0] * q.out[0] - A.n[1] * q.out[1])[0], t = [-V.n[1], V.n[0]], w = Math.min(1.35, q[4] * .3); arch(V.c, t, V.n, w, y0 - .1, y0 + w * 2.5, [.93, .9, .84], .06); arch(V.c, t, V.n, w * .68, y0 - .1, y0 + w * 2.05, [.44, .24, .22], .11); }
  if (kind === 1) { const [, , , yaw, w, top] = q, T = turn(yaw), a = w / 2, H = y0 + Math.max(top * .86, q[6] + 2.5), bell = H - w * .92; block(rect(T, a, a), y0 - 2, H, St, .86); block(rect(T, a + .28, a + .28), bell - .45, bell, St); block(rect(T, a + .4, a + .4), H - .15, H + .45, St); peak(rect(T, a + .25, a + .25), H + .45, w * .82, Tl); cross(T, H + .45 + w * .82);
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const c = T(u * a, v * a), n = [(c[0] - x) / a, (c[1] - z) / a]; for (const o of w > 5.4 ? [-w * .2, w * .2] : [0]) arch([c[0] - n[1] * o, c[1] + n[0] * o], [-n[1], n[0]], n, w > 5.4 ? w * .115 : w * .16, bell + .25, H - w * .2); } }
  if (kind === 2) { const [, , , yaw, w, top] = q, T = turn(yaw), a = w / 2, H = y0 + top - w * .42, d = .42; block(rect(T, d, a), y0 - 2, H, St, .86); for (const s of [-1, 1]) { const A = T(s * d, -a), B = T(s * d, a), C = T(s * d, 0); face([A[0], H, A[1]], [B[0], H, B[1]], [C[0], H + w * .42, C[1]], St); } for (const s of [-1, 1]) { const A = T(-d - .12, s * (a + .15)), B = T(d + .12, s * (a + .15)), C = T(d + .12, 0), D = T(-d - .12, 0); face([A[0], H - .06, A[1]], [B[0], H - .06, B[1]], [C[0], H + w * .45, C[1]], Tl); face([A[0], H - .06, A[1]], [C[0], H + w * .45, C[1]], [D[0], H + w * .45, D[1]], Tl); }
    for (const s of [-1, 1]) { const c = T(s * d, 0), n = [(c[0] - x) / d, (c[1] - z) / d]; arch(c, [-n[1], n[0]], n, w * .2, H - w * .72, H - .1); } cross(T, H + w * .45); }
  if (kind === 3) { const [, , , yaw, L, V, h] = q, T = turn(yaw), a = L / 2, b = V / 2, H = y0 + h; block(rect(T, a, b), y0 - 2, H, St, .86); block(rect(T, a + .3, b + .3), H - .5, H, St); for (const [len, at] of [[L, (o, s) => rect(T, .55, .28, o, s * (b + .02))], [V, (o, s) => rect(T, .28, .55, s * (a + .02), o)]]) { const n = Math.max(3, Math.round(len / 2)); for (let i = 0; i <= n; i++) for (const s of [-1, 1]) block(at((i / n - .5) * len, s), H, H + 1.15, St); } }
  if (kind === 4) { const [, , , w, h] = q, H = y0 + h, k = w * .64, m = .86; drum(w, w + (k - w) * m, y0 - 2, y0 + h * m, Wt, 16); drum(w + (k - w) * m, w + (k - w) * .93, y0 + h * m, y0 + h * .93, [.84, .66, .62], 16); drum(w + (k - w) * .93, k, y0 + h * .93, H, Wt, 16); lid(ring(k, 16), H, Dk); }
  const q4 = (a, b, c, d, k, ref) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]]; let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1; n = n.map(t => t / l); const o = n[0] * (a[0] - ref[0]) + n[1] * (a[1] - ref[1]) + n[2] * (a[2] - ref[2]) < 0; if (o) n = n.map(t => -t); const i = pt(...a, n, k, 1); pt(...b, n, k, 1); pt(...c, n, k, 1); pt(...d, n, k, 1); o ? I.push(i, i + 2, i + 1, i, i + 3, i + 2) : I.push(i, i + 1, i + 2, i, i + 2, i + 3); };
  const beam = (a, b, w, k) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), t = d.map(v => v / l), up = Math.abs(t[1]) > .9 ? [1, 0, 0] : [0, 1, 0], c = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]; let s = c(t, up); const m = Math.hypot(...s); s = s.map(v => v / m * w / 2); const h = c(s, t), C = (p, i) => { const e = i === 0 || i === 3 ? -1 : 1, f = i < 2 ? -1 : 1; return p.map((v, n) => v + s[n] * e + h[n] * f); }, mid = a.map((v, n) => (v + b[n]) / 2); for (let i = 0; i < 4; i++) q4(C(a, i), C(b, i), C(b, (i + 1) % 4), C(a, (i + 1) % 4), k, mid); q4(C(a, 0), C(a, 1), C(a, 2), C(a, 3), k, mid); q4(C(b, 0), C(b, 1), C(b, 2), C(b, 3), k, mid); };
  // San Mames: a white shell of upright panels, a roof open over the pitch and the stands inside
  if (kind === 6) { const [, , , yaw, h] = q, P = []; for (let i = 5; i < q.length; i += 2) P.push([q[i], q[i + 1]]); const n = P.length, T = turn(yaw), s = Math.sin(yaw), c = Math.cos(yaw), Sh = [.93, .94, .955], Sg = [.74, .775, .82], Rf = [.9, .915, .94], Rs = [.79, .82, .86], Se = [.8, .36, .34], Sd = [.87, .5, .47], Gr = [.5, .7, .5], Lw = [.95, .97, .95];
    // the opening is the pitch with some room to spare, its corners rounded; each point of the shell looks at one of it
    const hole = (p, a, b, e) => { const u = p[0] * s + p[1] * c, v = p[0] * c - p[1] * s, t = Math.atan2(v / b, u / a), k = (Math.abs(Math.cos(t)) ** e + Math.abs(Math.sin(t)) ** e) ** (-1 / e), U = Math.cos(t) * k * a, V = Math.sin(t) * k * b; return T(U, V); }, at = (i, f, y) => { const p = P[(i + n) % n]; return [x + p[0] * f, y0 + y, z + p[1] * f]; }, to = (a, b, k, y) => [a[0] + (b[0] - a[0]) * k, y0 + y, a[2] + (b[1] - a[2]) * k], C = [x, y0 + h * .4, z], up = [x, y0 - 900, z];
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], ia = hole(a, 60, 41, 5), ib = hole(b, 60, 41, 5), ja = hole(a, 55, 36.5, 7), jb = hole(b, 55, 36.5, 7), A = at(i, 1, 0), B = at(i + 1, 1, 0);
      q4(at(i, .955, -2), at(i + 1, .955, -2), at(i + 1, .955, 4.6), at(i, .955, 4.6), Sg, C);                         // the glazed foot, set back
      const w = .02, m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], M = (f, y) => [x + m[0] * f, y0 + y, z + m[1] * f];       // each panel leans one way below and the other above
      q4(at(i, 1 + w, 4), M(.985, 4), M(1 + w, h - 2.5), at(i, .985, h - 2.5), Sh, C); q4(M(.985, 4), at(i + 1, 1 + w, 4), at(i + 1, .985, h - 2.5), M(1 + w, h - 2.5), Sg, C); q4(at(i, .955, 4), at(i + 1, .955, 4), at(i + 1, 1.02, 4), at(i, 1.02, 4), Sg, [x, y0 + 900, z]);
      const k = i % 2 ? Rf : Rs, a1 = to(A, ia, .42, h), b1 = to(B, ib, .42, h), a2 = to(A, ia, 1, h - 3.4), b2 = to(B, ib, 1, h - 3.4); q4(at(i, 1.015, h - 2.6), at(i + 1, 1.015, h - 2.6), b1, a1, k, up); q4(a1, b1, b2, a2, i % 2 ? Rs : Rf, up); q4(a2, b2, to(B, ib, 1, h - 5), to(A, ia, 1, h - 5), Rs, [x + (ia[0] - x) * 2, y0 + h - 4, z + (ia[1] - z) * 2]);
      for (const [f0, f1, h0, h1, k] of [[.3, .62, h - 7, 9.5, Se], [.62, 1, 8, 1.2, Sd]]) q4(to(A, ja, f0, h0), to(B, jb, f0, h0), to(B, jb, f1, h1), to(A, ja, f1, h1), k, up); }
    const flat = (R, y, k) => lid(R, y0 + y, k); flat(rect(T, 57, 38), .9, [.8, .84, .86]); flat(rect(T, 52.5, 34), 1.05, Gr); for (let i = -5; i <= 5; i += 2) flat(rect(T, 4.77, 34, i * 9.54, 0), 1.09, [.56, .75, .55]);
    const ln = (a, b, u, v) => flat(rect(T, a, b, u, v), 1.16, Lw); for (const v of [-34, 34]) ln(52.5, .18, 0, v); for (const u of [-52.5, 0, 52.5]) ln(.18, 34, u, 0); for (const e of [-1, 1]) { ln(.18, 20.2, e * 36, 0); for (const v of [-20.2, 20.2]) ln(8.25, .18, e * 44.2, v); } for (let i = 0; i < 28; i++) { const a = i / 28 * 6.2832, b = (i + 1) / 28 * 6.2832, p = (t, r) => T(Math.cos(t) * r, Math.sin(t) * r); lid([p(a, 8.95), p(b, 8.95), p(b, 9.3), p(a, 9.3)], y0 + 1.16, Lw); } }
  // Torre Iberdrola: a three-cornered prism of glass with bowed sides that narrows as it rises, floor by floor
  if (kind === 7) { const [, , , , h] = q, P = []; for (let i = 5; i < q.length; i += 2) P.push([q[i], q[i + 1]]); const n = P.length, G1 = [.6, .71, .79], G2 = [.68, .78, .85], Ln = [.86, .9, .935], F = 41, fl = (h - 7) / F, wd = y => 1 - .15 * Math.max(0, y / h) ** 1.25, N = P.map((p, i) => { const a = P[(i + n - 1) % n], b = P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = (b[1] - a[1]) / l, v = -(b[0] - a[0]) / l, o = u * p[0] + v * p[1] < 0 ? -1 : 1; return [u * o, .03, v * o]; });
    const belt = (f0, f1, k, g) => { const s0 = pt(x + P[0][0] * wd(f0) * g, y0 + f0, z + P[0][1] * wd(f0) * g, N[0], k, 1); for (let i = 0; i <= n; i++) { const p = P[i % n], m = N[i % n]; if (i) pt(x + p[0] * wd(f0) * g, y0 + f0, z + p[1] * wd(f0) * g, m, k, 1); pt(x + p[0] * wd(f1) * g, y0 + f1, z + p[1] * wd(f1) * g, m, k, 1); } for (let i = 0; i < n; i++) { const a = s0 + i * 2; if (ccw) I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); else I.push(a, a + 2, a + 1, a + 2, a + 3, a + 1); } }; let ar = 0; for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; ar += a[0] * b[1] - b[0] * a[1]; } const ccw = ar > 0;
    belt(-2, 6.4, G1, .93); for (let i = 0; i < F; i++) { const y = 6.4 + i * fl; belt(y, y + fl * .8, i % 2 ? G1 : G2, 1); belt(y + fl * .8, y + fl, Ln, 1.004); } belt(h - .6, h + 3.2, G2, 1); const cap = (y, g, k) => lid(P.map(p => [x + p[0] * wd(y) * g, z + p[1] * wd(y) * g]), y0 + y, k); cap(h - .4, 1, [.8, .83, .87]); cap(6.4, 1, Ln); }
  // La Carola, a stork crane: a braced portal on a 15 m track, the mast in its upper arch, the engine house with its cab and fixed
  // weight at 32 to 37 m, and the steep arm, its tie bar and the beak on top at 60 m, luffed as the survey of the city caught it
  if (kind === 8) {
    const yaw = Math.atan2(18, -8), T = turn(yaw), sh = -3.6, Rd = [.76, .13, .09], Rk = [.6, .1, .075], Wd = [.86, .84, .8], Gl = [.5, .6, .68], Gy = [.62, .65, .69], V = (u, v, y) => { const p = T(u + sh, v); return [p[0], y0 + y, p[1]]; };
    const lattice = (A, B, n, w0, w1, sides = [0, 1, 2, 3]) => { const at = (k, f) => A[k].map((v, i) => v + (B[k][i] - v) * f); for (let k = 0; k < A.length; k++) beam(A[k], B[k], w0, Rd); for (let i = 0; i < n; i++) for (const k of sides) { const m = (k + 1) % A.length, f = i / n, g = (i + 1) / n; beam(at(k, g), at(m, g), w1, Rd); beam(at(k, i % 2 ? g : f), at(m, i % 2 ? f : g), w1, Rk); } };
    const sq = (y, a, b = a, u = 0) => [V(u - a, -b, y), V(u + a, -b, y), V(u + a, b, y), V(u - a, b, y)];
    // bogies on their rails
    for (const v of [-7.3, 7.3]) { beam(V(-13, v, .2), V(13, v, .2), .3, Gy); for (const u of [-7.3, 7.3]) { beam(V(u - 2.3, v, 1), V(u + 2.3, v, 1), 1.15, Rk); for (const o of [-1.7, -.6, .6, 1.7]) beam(V(u + o, v - .45, .62), V(u + o, v + .45, .62), .8, Gy); } }
    // the lower arch: four braced legs, each a slim lattice, and the frame that ties them
    const L0 = sq(1.6, 7.3), L1 = sq(12.6, 5.9); for (let k = 0; k < 4; k++) { const c = (q, d) => [[-d, -d], [d, -d], [d, d], [-d, d]].map(([a, b]) => [q[0] + a, q[1], q[2] + b]); lattice(c(L0[k], .42), c(L1[k], .75), 5, .26, .15); }
    for (const y of [12.6, 14.6]) { const R = sq(y, 6.3); for (let k = 0; k < 4; k++) beam(R[k], R[(k + 1) % 4], .62, Rd); } { const A = sq(12.6, 6.3), B = sq(14.6, 6.3); for (let k = 0; k < 4; k++) { const m = (k + 1) % 4, at = (R, f) => R[k].map((v, i) => v + (R[m][i] - v) * f); for (let i = 0; i < 6; i++) beam(at(i % 2 ? A : B, i / 6), at(i % 2 ? B : A, (i + 1) / 6), .2, Rk); beam(A[k], B[k], .6, Rd); } }
    // knee braces make an arch of each side
    for (let k = 0; k < 4; k++) { const m = (k + 1) % 4, P0 = L0[k].map((v, i) => v + (L1[k][i] - v) * .62), P1 = L0[m].map((v, i) => v + (L1[m][i] - v) * .62), D = L1[k].map((v, i) => v + (L1[m][i] - v) * .3), E = L1[k].map((v, i) => v + (L1[m][i] - v) * .7); beam(P0, D, .34, Rd); beam(P1, E, .34, Rd); }
    // the upper arch leans in to the collar where the mast turns
    lattice(sq(14.6, 5.7), sq(29.4, 2.5), 5, .6, .26); lattice(sq(9.5, 1.35), sq(31, 1.35), 9, .3, .15); beam(V(0, 0, 8.9), V(0, 0, 9.6), 3.2, Rk);
    { const R = i => { const a = i / 16 * 6.2832; return [V(Math.cos(a) * 3.1, Math.sin(a) * 3.1, 30), V(Math.cos(a) * 3.1, Math.sin(a) * 3.1, 31.2)]; }; for (let i = 0; i < 16; i++) { const [a, b] = R(i), [c, d] = R(i + 1); q4(a, c, d, b, Rk, V(0, 0, 30.6)); } lid(Array.from({ length: 16 }, (_, i) => { const p = R(i)[1]; return [p[0], p[2]]; }), y0 + 31.2, Rk); }
    // the castle: engine house, the weight behind it and the cab, lined with wood, at the front
    const room = (u0, u1, w, h0, h1, c) => block([V(u0, -w, 0), V(u1, -w, 0), V(u1, w, 0), V(u0, w, 0)].map(p => [p[0], p[2]]), y0 + h0, y0 + h1, c); room(-7.4, 3.6, 2.7, 31.2, 31.9, Rk); room(-6.8, 1.4, 2.4, 31.9, 35.4, Rd); { const P = [V(-7, -2.7, 35.4), V(1.6, -2.7, 35.4), V(1.6, 0, 36.7), V(-7, 0, 36.7), V(-7, 2.7, 35.4), V(1.6, 2.7, 35.4)]; q4(P[0], P[1], P[2], P[3], Rk, V(-3, 0, 20)); q4(P[4], P[5], P[2], P[3], Rk, V(-3, 0, 20)); face(P[0], P[3], P[4], Rk); face(P[1], P[2], P[5], Rk); }
    room(-9.6, -7.2, 2.3, 31.6, 34.4, Gy); for (const v of [-1.6, 0, 1.6]) for (const s of [-1, 1]) { const o = s * 2.43; q4(V(-3 + v * 1.4 - .6, o, 33.2), V(-3 + v * 1.4 + .6, o, 33.2), V(-3 + v * 1.4 + .6, o, 34.6), V(-3 + v * 1.4 - .6, o, 34.6), Gl, V(-3, 0, 34)); }
    { const cab = (a, b, c, d, h0, h1, k) => block([V(a, c, 0), V(b, c, 0), V(b, d, 0), V(a, d, 0)].map(p => [p[0], p[2]]), y0 + h0, y0 + h1, k); cab(2, 4.8, 1.5, 4.1, 31.9, 33.1, Wd); cab(2.1, 4.7, 1.6, 4, 33.1, 34.4, Gl); cab(1.9, 4.95, 1.4, 4.2, 34.4, 34.7, Rd); }
    // the A frame behind, which holds the pivot of the tie bar and of the moving weight
    const top = [-2.4, 45.5]; for (const v of [-1.7, 1.7]) { beam(V(1.6, v, 31.9), V(top[0], v * .55, top[1]), .46, Rd); beam(V(-6.2, v, 35), V(top[0], v * .55, top[1]), .4, Rd); beam(V(-.2, v * .85, 38), V(-4.9, v * .85, 38.6), .26, Rk); beam(V(-.9, v * .75, 41), V(-3.9, v * .75, 41.6), .24, Rk); } beam(V(top[0], -1.2, top[1]), V(top[0], 1.2, top[1]), .5, Rd);
    // the arm, square and thickest a third of the way up; the beak rides on its head, held by the tie bar
    const foot = [2.7, 32.4], head = [12.2, 56.6], d = [head[0] - foot[0], head[1] - foot[1]], l = Math.hypot(...d), e = [d[0] / l, d[1] / l], nn = [-e[1], e[0]], sec = (f, a, b) => { const u = foot[0] + d[0] * f, y = foot[1] + d[1] * f; return [V(u - nn[0] * a, -b, y - nn[1] * a), V(u + nn[0] * a, -b, y + nn[1] * a), V(u + nn[0] * a, b, y + nn[1] * a), V(u - nn[0] * a, b, y - nn[1] * a)]; };
    lattice(sec(0, .3, 1.5), sec(.34, 1.15, 1.25), 4, .32, .17); lattice(sec(.34, 1.15, 1.25), sec(1, .35, .6), 8, .3, .15);
    const back = [head[0] - 4.6, 60], nose = [head[0] + 8.4, 52.6]; for (const v of [-.6, .6]) { const H = V(head[0], v, head[1]), B = V(back[0], v * .8, back[1]), N = V(nose[0], v * .4, nose[1]), U = V(head[0] + .4, v * .8, head[1] + 2.4); beam(B, H, .34, Rd); beam(H, N, .34, Rd); beam(B, U, .28, Rd); beam(U, N, .28, Rd); beam(H, U, .26, Rk); const m = (a, b, f) => a.map((q, i) => q + (b[i] - q) * f); beam(m(B, H, .5), m(B, U, .5), .18, Rk); beam(m(B, H, .5), U, .18, Rk); for (const f of [.3, .6]) beam(m(H, N, f), m(U, N, f), .18, Rk); beam(U, m(H, N, .3), .18, Rk); beam(m(U, N, .3), m(H, N, .6), .18, Rk); beam(V(top[0], v, top[1]), B, .3, Rd); }
    for (const [u, y] of [head, back, nose]) beam(V(u, -.7, y), V(u, .7, y), .55, Rk);
    // the moving weight at the tail of its rocker, pulled up by the arm
    for (const v of [-1.1, 1.1]) { beam(V(top[0], v, top[1]), V(-8.4, v, 41.2), .4, Rd); beam(V(top[0] + 2.4, v, top[1] + 1.8), V(foot[0] + d[0] * .4, v, foot[1] + d[1] * .4), .22, Rk); beam(V(top[0], v, top[1]), V(top[0] + 2.4, v, top[1] + 1.8), .4, Rd); } beam(V(-8.6, -1.7, 40.6), V(-8.6, 1.7, 40.6), 2.5, Gy);
    // the hook
    for (const v of [-.25, .25]) beam(V(nose[0], v, nose[1]), V(nose[0], v, 24), .09, Gy); beam(V(nose[0], 0, 24.2), V(nose[0], 0, 22.4), 1, Rk); beam(V(nose[0], 0, 22.4), V(nose[0], 0, 21), .3, Gy);
  }
  if (kind === 5) { const [, , , w, h] = q, H = y0 + h, n = w > 8 ? 36 : 22; drum(w, w, y0 - 2, H, Wt, n); drum(w + .12, w + .12, H - .35, H + .02, [.8, .82, .85], n); peak(ring(w, n), H, w * .13, Wt); }
}
const boxG = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

// everything a road does off the ground: ramps on walls, bridges with parapets and piers, tunnels
async function decks(world, G) {
  const H = world.decks = {}, cells = {}, col = c => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; }, C = { road: col('#ffffff'), line: col('#ffffff'), kerb: col('#eceae6'), wall: col('#dfe4ea'), slab: col('#c6ced8'), pier: col('#d3d9e1'), dark: col('#94a0af') };
  // open ends of tunnels: the ones that do not carry on in another tunnel
  const tE = new Map(), tk = (x, z) => Math.round(x / 4) + ',' + Math.round(z / 4); for (const q of world.via.h) if (q[2] === 2) for (const i of [3, q.length - 3]) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const k = (Math.round(q[i] / 4) + a) + ',' + (Math.round(q[i + 1] / 4) + b); (tE.get(k) || tE.set(k, []).get(k)).push([q, i]); }
  const inner = (q, i) => (tE.get(tk(q[i], q[i + 1])) || []).some(([o, j]) => !(o === q && j === i) && Math.hypot(o[j] - q[i], o[j + 1] - q[i + 1]) < 2.5), cuts = [];
  const smooth = y => { for (let r = 0; r < 6; r++) { let a = y[0]; for (let i = 1; i < y.length - 1; i++) { const b = y[i]; y[i] = b * .5 + (a + y[i + 1]) * .25; a = b; } } return y; };
  // a piece that turns back on itself is two carriageways
  const L0 = [], deadEnd = new Map(); for (const q of world.via.h) { if (q[2] === 2) deadEnd.set(q, [inner(q, 3), inner(q, q.length - 3)]); if (q[2] !== 2) continue; const at = i => [q[3 + i * 3], q[4 + i * 3]], n = (q.length - 3) / 3; let from = 0; for (let i = 1; i < n - 1; i++) { const a = at(i - 1), b = at(i), c = at(i + 1); if ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < -.3 * Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1])) { if (i - from > 0) L0.push([...q.slice(0, 3), ...q.slice(3 + from * 3, 6 + i * 3)]); from = i + 1; } } if (n - from > 1) L0.push(from ? [...q.slice(0, 3), ...q.slice(3 + from * 3)] : q); }
  const all = []; for (let q of L0) {
    await breathe(); let [w, k, t] = q; const shut = deadEnd.get(q) || [false, false], abs = t === 3; if (abs) t = 1; if (t === 2 && q.length > 8) { const push = (a, b) => { const l = Math.hypot(q[a] - q[b], q[a + 1] - q[b + 1]) || 1; return [q[a] + (q[a] - q[b]) / l * 3.5, q[a + 1] + (q[a + 1] - q[b + 1]) / l * 3.5, .05]; }, e = q.length - 3, A0 = shut[0] ? [] : push(3, 6), B0 = shut[1] ? [] : push(e, e - 3); q = [...q.slice(0, 3), ...A0, ...q.slice(3), ...B0]; }
    const n = (q.length - 3) / 3, P = [], g = [], y = [], S = []; for (let i = 0; i < n; i++) { const x = q[3 + i * 3], z = q[4 + i * 3]; P.push([x, z]); g.push(world.h(x, z) + world.carve(x, z)); y.push((abs ? 0 : g[i]) + q[5 + i * 3] + .1); } if (!abs) smooth(y);
    // a tunnel stays below the hill even where a valley dips between its mouths; a deck never sinks into the ground
    // a short one with hardly any hill on top is just the road passing under the tracks
    if (t === 2) { let l = 0, up = -1e9; for (let i = 0; i < n; i++) { if (i) l += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); up = Math.max(up, g[i]); } if (l < 80 && up - Math.max(g[0], g[n - 1]) < 7) { const m = P[n >> 1]; if (!world.via.c.some(c => { for (let i = 1; i < c.length; i += 2) if (Math.hypot(c[i] - m[0], c[i + 1] - m[1]) < 26) return true; })) continue; t = 0; for (let i = 0; i < n; i++) y[i] = g[i] + .1; } }          // under another street it is simply out of sight
    if (t === 2) { let d = 0; const D = P.map((p, i) => i ? d += Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) : 0); const ya = shut[0] ? g[0] - 8 : y[0], yb = shut[1] ? g[n - 1] - 8 : y[n - 1]; for (let i = 0; i < n; i++) { const e = Math.min(shut[0] ? 1e9 : D[i], shut[1] ? 1e9 : d - D[i]), f = Math.min(1, e / 62); y[i] = Math.min(ya + (yb - ya) * D[i] / (d || 1), g[i] + .1 - 8.4 * f * f * (3 - 2 * f)); } } else for (let r = 0; r < 2; r++) { for (let i = 0; i < n; i++) y[i] = Math.max(y[i], g[i] + .12); if (!r && !abs) smooth(y); }
    for (let i = 0; i < n; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; S.push([-(b[1] - a[1]) / l, (b[0] - a[0]) / l]); }
    // a ramp barely above the ground stays clear of it from kerb to kerb
    if (!t) for (let i = 0; i < n; i++) for (const o of [-w / 2 - .4, 0, w / 2 + .4]) for (const f of [-.6, -.3, 0, .3, .6]) { const q = P[f < 0 ? Math.max(0, i - 1) : Math.min(n - 1, i + 1)], e = Math.abs(f); y[i] = Math.max(y[i], world.hm(P[i][0] + (q[0] - P[i][0]) * e + S[i][0] * o, P[i][1] + (q[1] - P[i][1]) * e + S[i][1] * o) + .1); }
    // the ends of a bridge meet the ground as it really lies there, and the difference is spread along the deck
    if (abs) for (const e of [0, n - 1]) { let r = -1e9; for (const o of [-w / 2 - .4, 0, w / 2 + .4]) r = Math.max(r, world.hm(P[e][0] + S[e][0] * o, P[e][1] + S[e][1] * o) + .1 - y[e]); if (r <= 0 || r > 9) continue; let d = 0; for (let i = e, v = e ? -1 : 1; i >= 0 && i < n && d < 80; i += v) { const u = 1 - d / 80, q = P[i + v]; y[i] += r * u * u * (3 - 2 * u); if (!q) break; d += Math.hypot(q[0] - P[i][0], q[1] - P[i][1]); } }
    all.push({ w, k, t, n, P, g, y, S, shut });
  }
  // two pieces of one road with only a few metres of ground between them are one piece: that bit has no level ground to lie on
  { const E = []; all.forEach(d => { if (d.t !== 2) for (const i of [0, d.n - 1]) { const a = d.P[i], b = d.P[i ? i - 1 : 1], l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; E.push({ d, i, x: a[0], z: a[1], u: (a[0] - b[0]) / l, v: (a[1] - b[1]) / l }); } }); const C = new Map(), key = (a, b) => a + ',' + b; for (const e of E) { const k = key(Math.floor(e.x / 26), Math.floor(e.z / 26)); (C.get(k) || C.set(k, []).get(k)).push(e); }
    const round = e => { const o = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const q of C.get(key(Math.floor(e.x / 26) + a, Math.floor(e.z / 26) + b)) || []) if (q.d !== e.d) o.push(q); return o; }; for (const e of E) e.free = !round(e).some(q => Math.hypot(q.x - e.x, q.z - e.z) < 1.6);
    for (const e of E) { if (!e.free) continue; let b = 26, o = null; for (const q of round(e)) { const l = Math.hypot(q.x - e.x, q.z - e.z); if (q.free && q.d.k === e.d.k && l < b && ((q.x - e.x) * e.u + (q.z - e.z) * e.v) / l > .8 && -(q.u * e.u + q.v * e.v) > .7) { b = l; o = q; } } if (!o) continue; e.free = o.free = false; const { d } = e, q = o.d, end = [d.P, d.g, d.y, d.S], S = q.S[o.i], c = Math.sign(S[0] * d.S[e.i][0] + S[1] * d.S[e.i][1]) || 1, add = [[o.x, o.z], q.g[o.i], q.y[o.i], [S[0] * c, S[1] * c]]; end.forEach((L, n) => e.i ? L.push(add[n]) : L.unshift(add[n])); d.n++; } }
  // pieces that follow one another meet at the same height and heading
  const ends = new Map(), at0 = p => Math.round(p[0] / 3) + ',' + Math.round(p[1] / 3); for (const d of all) for (const i of [0, d.n - 1]) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const k = (Math.round(d.P[i][0] / 3) + a) + ',' + (Math.round(d.P[i][1] / 3) + b); (ends.get(k) || ends.set(k, []).get(k)).push([d, i]); }
  // an end moves to the height it is given and takes the deck along with it, more of it the bigger the change
  const lift = (d, i, v) => { const e = v - d.y[i], s = i ? -1 : 1; if (Math.abs(e) < .01) return; let len = 0; for (let k = 1; k < d.n; k++) len += Math.hypot(d.P[k][0] - d.P[k - 1][0], d.P[k][1] - d.P[k - 1][1]); const R = Math.min(len, Math.max(45, Math.abs(e) * 16)); let l = 0; for (let k = i; k >= 0 && k < d.n; k += s) { const u = Math.max(0, 1 - l / R); d.y[k] += e * u * u * (3 - 2 * u); const q = d.P[k + s]; if (!q) break; l += Math.hypot(q[0] - d.P[k][0], q[1] - d.P[k][1]); } };
  const met = new Set(), jobs = []; for (const d of all) { d.on = [false, false]; if (d.t === 2) continue; for (const [e, i] of [[0, 0], [1, d.n - 1]]) {
    const m = (ends.get(at0(d.P[i])) || []).filter(([o, j]) => o !== d && o.t !== 2 && Math.hypot(o.P[j][0] - d.P[i][0], o.P[j][1] - d.P[i][1]) < 1.6 && Math.abs(o.y[j] - d.y[i]) < 13); if (!m.length) continue; d.on[e] = true;
    const o = m.find(([o, j]) => Math.abs(o.S[j][0] * d.S[i][0] + o.S[j][1] * d.S[i][1]) > .9); if (o) { const [q, j] = o, c = Math.sign(q.S[j][0] * d.S[i][0] + q.S[j][1] * d.S[i][1]), x = d.S[i][0] + q.S[j][0] * c, z = d.S[i][1] + q.S[j][1] * c, l = Math.hypot(x, z); (d.turn ||= []).push([i, [x / l, z / l]]); }
    const L = [[d, i], ...m], id = L.map(([q, j]) => all.indexOf(q) * 2 + (j ? 1 : 0)); if (id.some(k => met.has(k))) continue; id.forEach(k => met.add(k)); jobs.push(L);
  } }
  // everything that meets at a point meets at one height: the highest, so no ramp sinks into the ground
  for (const L of jobs) { const H = L.map(([q, j]) => q.y[j]), v = L.some(([q]) => q.t !== L[0][0].t) ? Math.max(...H) : H.reduce((a, b) => a + b, 0) / H.length; for (const [q, j] of L) lift(q, j, v); }
  for (const d of all) for (const [i, v] of d.turn || []) d.S[i] = v;
  // no sudden change of slope: each three points share the correction, the ends stay where they were joined and nothing goes underground
  const low = (d, i) => Math.max(...[-d.w / 2 - .4, 0, d.w / 2 + .4].map(o => world.hm(d.P[i][0] + d.S[i][0] * o, d.P[i][1] + d.S[i][1] * o) - (d.R?.[i] || 0) * o)) + .1;
  // where it comes down on a hillside it leans as the ground does
  const lean = (d, i) => { const o = d.w / 2 + .4, h = v => world.hm(d.P[i][0] + d.S[i][0] * v, d.P[i][1] + d.S[i][1] * v), r = Math.max(-.95, Math.min(.95, (h(o) - h(-o)) / 2 / o)); let l = 0; d.R ||= d.y.map(() => 0); for (let k = i, v = i ? -1 : 1; k >= 0 && k < d.n && l < 30; k += v) { const u = 1 - l / 30, q = d.P[k + v]; if (!q) break; d.R[k] = r * u * u * (3 - 2 * u); l += Math.hypot(q[0] - d.P[k][0], q[1] - d.P[k][1]); } d.F = null; };
  const ease = d => { if (d.t === 2 || d.n < 4) return; const { P, y, n } = d, F = d.F ||= P.map((p, i) => d.t === 1 ? Math.max(low(d, i), y[i] - 1) : low(d, i)), L = P.map((p, i) => i ? Math.max(2, Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1])) : 1);
    for (let r = 0; r < 150; r++) { let any = false; for (let i = 1; i < n - 1; i++) { const a = 1 / L[i], b = 1 / L[i + 1], k = (y[i + 1] - y[i]) * b - (y[i] - y[i - 1]) * a, m = .012 + .003 * (L[i] + L[i + 1]), e = Math.abs(k) - m; if (e < .004) continue; any = true; const p = i > 1 ? a : 0, q = i < n - 2 ? b : 0, c = a + b, u = Math.sign(k) * e / (p * a + q * b + c * c); y[i] = Math.max(F[i], y[i] + c * u); if (p) y[i - 1] = Math.max(F[i - 1], y[i - 1] - p * u); if (q) y[i + 1] = Math.max(F[i + 1], y[i + 1] - q * u); } if (!any) break; } };
  // a slip road that ends on the side of another deck takes its height there
  { const C = new Map(), key = (x, z) => Math.floor(x / 24) + ',' + Math.floor(z / 24); all.forEach(d => { if (d.t !== 2) for (let i = 0; i < d.n - 1; i++) { const k = key(d.P[i][0], d.P[i][1]); (C.get(k) || C.set(k, []).get(k)).push([d, i]); } });
    for (let round = 0; round < 4; round++) { if (round) for (const d of all) ease(d); await breathe(); for (const d of all) if (d.t !== 2) for (const [e, i] of [[0, 0], [1, d.n - 1]]) { if (d.on[e]) continue; const [x, z] = d.P[i]; let b = 5, y = null, to = null; for (const turn of [.8, 0]) if (y == null) for (let a = -1; a < 2; a++) for (let c = -1; c < 2; c++) for (const [o, j] of C.get(key(x + a * 24, z + c * 24)) || []) { if (o === d || Math.abs(o.S[j][0] * d.S[i][0] + o.S[j][1] * d.S[i][1]) < turn) continue; const [p, q] = [o.P[j], o.P[j + 1]], dx = q[0] - p[0], dz = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz || 1))), m = Math.hypot(p[0] + dx * t - x, p[1] + dz * t - z), h = o.y[j] + (o.y[j + 1] - o.y[j]) * t; if (m < b && Math.abs(h - d.y[i]) < 13) { b = m; y = h; to = [p[0] + dx * t, p[1] + dz * t]; } } if (y != null) { lift(d, i, y); if (round === 3) (d.tail ||= []).push([e, to]); continue; }
      // and one that meets a road on the ground comes down to it
      lean(d, i); const g = i => low(d, i), h = g(i); if (d.y[i] - h > .08 && d.y[i] - h < 13) { lift(d, i, h); let l = 0; for (let k = i, v = i ? -1 : 1; k >= 0 && k < d.n && l < 220; k += v) { d.y[k] = Math.max(d.y[k], g(k)); const q = d.P[k + v]; if (q) l += Math.hypot(q[0] - d.P[k][0], q[1] - d.P[k][1]); } } } } }
  // the last metre or two up to that deck
  for (const d of all) for (const [e, [x, z]] of d.tail || []) { const i = e ? d.n - 1 : 0, a = d.P[i], b = d.P[e ? i - 1 : 1], l = Math.hypot(x - a[0], z - a[1]), k = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; if (l < .8 || ((x - a[0]) * (a[0] - b[0]) + (z - a[1]) * (a[1] - b[1])) / l / k < .5) continue; const add = [[x, z], d.g[i], d.y[i] - .015, d.S[i], d.R?.[i] || 0]; [d.P, d.g, d.y, d.S, d.R].forEach((L, n) => L && (e ? L.push(add[n]) : L.unshift(add[n]))); d.n++; }
  all.forEach((d, id) => { for (let i = 0; i < d.n - 1; i++) for (let u = 0; u < 1; u += .34) { const { P, S, y } = d, x = P[i][0] + (P[i + 1][0] - P[i][0]) * u, z = P[i][1] + (P[i + 1][1] - P[i][1]) * u; (H[Math.floor(x / 16) + ',' + Math.floor(z / 16)] ||= []).push([x, z, y[i] + (y[i + 1] - y[i]) * u, d.w / 2, S[i][1], -S[i][0], d.t, id]); } });
  // bridges come worked out as whole platforms (puentes.json): outline and surface with their heights, and where the outside is open
  const BR = await fetch(new URL('data/puentes.json', document.baseURI)).then(r => r.ok ? r.json() : { d: [] }).catch(() => ({ d: [] }));
  world.via.b.forEach((q, id) => { const n = (q.length - 1) / 3, at = i => [q[1 + i * 3] / 20, q[2 + i * 3] / 20, q[3 + i * 3] / 20 + .05]; for (let i = 0; i < n - 1; i++) { const a = at(i), b = at(i + 1), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; for (let u = 0; u < 1; u += .34) { const x = a[0] + (b[0] - a[0]) * u, z = a[1] + (b[1] - a[1]) * u; (H[Math.floor(x / 16) + ',' + Math.floor(z / 16)] ||= []).push([x, z, a[2] + (b[2] - a[2]) * u, q[0], (b[0] - a[0]) / l, (b[1] - a[1]) / l, 1, 1e5 + id]); } } });
  for (const b of BR.d) {
    for (let i = 2; i < b.v.length; i += 3) b.v[i] *= BAKED; for (const q of b.m) for (let i = 2; i < q.length; i += 3) q[i] *= BAKED;
    await breathe(); const n = b.v.length / 3, V = new Float32Array(n * 3); { let x = 0, z = 0, y = 0; for (let i = 0; i < n; i++) { V[i * 3] = (x += b.v[i * 3]) / 20; V[i * 3 + 1] = (y += b.v[i * 3 + 2]) / 20 + .05; V[i * 3 + 2] = (z += b.v[i * 3 + 1]) / 20; } }
    const m = cells[Math.floor(V[0] / 700) + ',' + Math.floor(V[2] / 700)] ||= { p: [], c: [], i: [] }, road = C.r ||= col('#bfc6cf'), T = b.t, put = (x, y, z, c) => { m.p.push(x, y, z); m.c.push(...c); return m.p.length / 3 - 1; };
    const o0 = m.p.length / 3; for (let i = 0; i < n; i++) put(V[i * 3], V[i * 3 + 1], V[i * 3 + 2], road); const o1 = m.p.length / 3; for (let i = 0; i < n; i++) put(V[i * 3], V[i * 3 + 1] - 1.1, V[i * 3 + 2], C.slab);
    for (let i = 0; i < T.length; i += 3) { const [a, c, d] = [T[i], T[i + 1], T[i + 2]], up = (V[c * 3 + 2] - V[a * 3 + 2]) * (V[d * 3] - V[a * 3]) > (V[c * 3] - V[a * 3]) * (V[d * 3 + 2] - V[a * 3 + 2]); m.i.push(o0 + a, o0 + (up ? c : d), o0 + (up ? d : c), o1 + a, o1 + (up ? d : c), o1 + (up ? c : d)); }
    let s = 0, f = 0; b.r.forEach((k, ring) => {
      let A = 0; for (let i = 0; i < k; i++) { const a = (s + i) * 3, c = (s + (i + 1) % k) * 3; A += V[a] * V[c + 2] - V[c] * V[a + 2]; } const sg = (A > 0 ? 1 : -1) * (ring ? -1 : 1), dir = (i, j) => { const a = (s + i) * 3, c = (s + j) * 3, x = V[c] - V[a], z = V[c + 2] - V[a + 2], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
      let was = null; for (let q = 0; q <= k; q++) { const i = q % k, h = (i + k - 1) % k, j = (i + 1) % k, on = d => b.f[f + (d + k) % k] === '1', P = dir(h, i), N = dir(i, j); let nx = (P[1] + N[1]) * sg, nz = -(P[0] + N[0]) * sg; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; const w = .36 / Math.max(.6, (nx * P[1] - nz * P[0]) * sg), c = (s + i) * 3, x = V[c], y = V[c + 1], z = V[c + 2], up = !on(i) ? 0 : on(i - 1) && on(i + 1) ? .6 : .12;
        const e = [put(x - nx * w, y, z - nz * w, C.kerb), put(x - nx * w, y + up, z - nz * w, C.kerb), put(x - nx * w, y + up, z - nz * w, C.kerb), put(x, y + up, z, C.kerb), put(x, y + up, z, C.slab), put(x, y - 1.1, z, C.slab), up]; if (was) for (const t of was[6] || up ? [0, 2, 4] : [4]) m.i.push(was[t], was[t + 1], e[t], was[t + 1], e[t + 1], e[t]); was = e; } s += k; f += k; });
    for (const q of b.m) { let g = -1; const k = q.length / 3; for (let i = 0; i < k; i++) { const at = v => [q[v * 3] / 20, q[v * 3 + 1] / 20], a = at(Math.max(0, i - 1)), c = at(Math.min(k - 1, i + 1)), l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, sx = -(c[1] - a[1]) / l * .15, sz = (c[0] - a[0]) / l * .15, [x, z] = at(i), y = q[i * 3 + 2] / 20 + .1, o = put(x - sx, y, z - sz, C.line); put(x + sx, y, z + sz, C.line); if (g >= 0) m.i.push(g, g + 1, o, g + 1, o + 1, o); g = o; } }
  }
  // no parapet where another road joins at the same level
  const joined = (x, z, h, id) => { const I = Math.floor(x / 16), J = Math.floor(z / 16); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const v of H[(I + a) + ',' + (J + b)] || []) if (v[7] !== id && Math.abs(v[2] - h) < 1.3 && Math.hypot(v[0] - x, v[1] - z) < v[3] + .1) return true; return false; };
  for (let id = 0; id < all.length; id++) {
    await breathe(); const { w, k, t, n, P, g, y, S, on, R, shut } = all[id];
    const m = cells[Math.floor(P[0][0] / 700) + ',' + Math.floor(P[0][1] / 700)] ||= { p: [], c: [], i: [] }, hw = w / 2, e = hw + .4, brd = t === 1;
    const strip = (c, f, back) => { let o = -1; for (let i = 0; i < n; i++) { const v = f(i), b = m.p.length / 3; if (!v) { o = -1; continue; } for (const [s, h] of v) { m.p.push(P[i][0] + S[i][0] * s, R ? h + s * R[i] : h, P[i][1] + S[i][1] * s); m.c.push(...c); } if (o >= 0) back ? m.i.push(o, b, o + 1, o + 1, b, b + 1) : m.i.push(o, o + 1, b, o + 1, b + 1, b); o = b; } };
    strip(C.r ||= col('#bfc6cf'), i => [[-hw, y[i]], [hw, y[i]]]);
    for (const s of [-1, 1]) {
      const free = P.map((p, i) => !joined(p[0] + S[i][0] * s * (e - .1), p[1] + S[i][1] * s * (e - .1), y[i], id)), end = i => Math.min(1, Math.min(on[0] ? 9 : i, on[1] ? 9 : n - 1 - i) / 1.5), r = i => !free[i] ? 0 : brd ? .1 + .5 * end(i) : .06;
      strip(C.kerb, i => free[i] ? [[s * hw, y[i]], [s * hw, y[i] + r(i)]] : null, s < 0); strip(C.kerb, i => free[i] ? [[s * hw, y[i] + r(i)], [s * e, y[i] + r(i)]] : null, s < 0);
      if (t === 2) continue; const low = i => brd ? y[i] - 1.1 : Math.min(g[i] - 1.2, y[i] - .5, world.hm(P[i][0] + S[i][0] * s * (e + 1), P[i][1] + S[i][1] * s * (e + 1)) - .8 - (R ? R[i] * s * e : 0)), out = i => brd ? e : e + Math.min(2, Math.max(0, y[i] - g[i]) * .3); strip(brd ? C.slab : C.wall, i => [[s * e, y[i] + r(i)], [s * out(i), low(i)]], s < 0);
      if (k === 5) strip(C.line, i => !free[i] ? null : [[s * (hw - .85), y[i] + .035], [s * (hw - .6), y[i] + .035]], s < 0);
    }
    if (brd) strip(C.slab, i => [[-e, y[i] - 1.1], [e, y[i] - 1.1]], true);
    // the way into a tunnel: a ramp dug between two walls, down to an arch where the ground is thick enough to hold one
    if (t === 2) { const gy = [], F = []; for (let i = 0; i < n; i++) { const o = S[i]; gy.push([-1, 1].map(s => world.hm(P[i][0] + o[0] * s * (hw + 1.3), P[i][1] + o[1] * s * (hw + 1.3)))); } for (const [a, d, e0] of [[0, 1, 0], [n - 1, -1, 1]]) {
      if (shut?.[e0]) continue; const H = w < 4.5 ? 3 : w < 7 ? 4.4 : 5.6, need = H + 1; let z = a; while (z + d >= 0 && z + d < n && g[z] - y[z] < need) z += d; const deep = g[z] - y[z]; if (deep < need - .8) continue;
      const seq = []; for (let i = a; i !== z + d; i += d) seq.push(i); const wo = hw + .5, wi = hw + 1.05;
      const wallTop = (i, s) => Math.min(Math.max(gy[i][s > 0 ? 1 : 0], y[i]) + .35, y[i] + Math.max(H + 1.8, deep + .9)), V3 = (i, s, h) => [P[i][0] + S[i][0] * s, h, P[i][1] + S[i][1] * s], quad = (A, B, C2, D2, c) => { const b = m.p.length / 3; for (const v of [A, B, C2, D2]) { m.p.push(...v); m.c.push(...c); } m.i.push(b, b + 1, b + 2, b, b + 2, b + 3); };
      if (seq.length > 1) { for (const s of [-1, 1]) for (let q = 0; q < seq.length - 1; q++) { const i = seq[q], j = seq[q + 1], h0 = wallTop(i, s), h1 = wallTop(j, s), C1 = C.ret ||= col('#ddd7cc'), C2 = C.cop ||= col('#f1ece2'); quad(V3(i, s * wo, y[i] - .4), V3(j, s * wo, y[j] - .4), V3(j, s * wo, h1), V3(i, s * wo, h0), C1); quad(V3(i, s * (wo - .08), h0), V3(j, s * (wo - .08), h1), V3(j, s * wi, h1), V3(i, s * wi, h0), C2); quad(V3(i, s * wi, h0), V3(j, s * wi, h1), V3(j, s * wi, h1 - 3), V3(i, s * wi, h0 - 3), C1); }
        const ring = []; for (const s of [1, -1]) for (const i of s > 0 ? seq : [...seq].reverse()) { const p = P[Math.max(0, Math.min(n - 1, z - d))], l = Math.hypot(P[z][0] - p[0], P[z][1] - p[1]) || 1, e = i === z ? 1.3 : 0; ring.push(P[i][0] + S[i][0] * s * (hw + .8) + (P[z][0] - p[0]) / l * e, P[i][1] + S[i][1] * s * (hw + .8) + (P[z][1] - p[1]) / l * e); } const ix = Math.floor(P[a][0] / W), iz = Math.floor(P[a][1] / W); cuts.push(ring); void ix; void iz; }
      const q = P[Math.max(0, Math.min(n - 1, z - d))], l = Math.hypot(P[z][0] - q[0], P[z][1] - q[1]) || 1, u = [(q[0] - P[z][0]) / l, (q[1] - P[z][1]) / l]; const slope = (y[z] - y[Math.max(0, Math.min(n - 1, z + d))]) / l; (world.lids ||= []).push({ x: P[z][0], z: P[z][1], u, w: hw + .75, f0: -.78, f1: -6, y: y[z] + H + .45, top: y[z] + Math.max(H + 1.5, Math.min(deep + .7, H + 4)) + .3, bk: 1.2, slope }); mouth(m, { x: P[z][0], z: P[z][1], y: y[z], u, hw: hw + .45, H, top: Math.max(H + 1.5, Math.min(deep + .7, H + 4)), back: 1.4, deep: 5.5, wing: 0, side: .75, slope });
    } }
    if (k > 2 && k < 6) { let d = 0, on = 0; for (let i = 0; i < n - 1; i++) { const L = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); for (let a = Math.ceil(d / 12) * 12; a < d + L; a += 12) { const at = v => { const f = Math.min(1, (v - d) / L), sx = S[i][0], sz = S[i][1], x = P[i][0] + (P[i + 1][0] - P[i][0]) * f, z = P[i][1] + (P[i + 1][1] - P[i][1]) * f, h = y[i] + (y[i + 1] - y[i]) * f + .035; return [[x - sx * .15, h, z - sz * .15], [x + sx * .15, h, z + sz * .15]]; }, b = m.p.length / 3; for (const v of [...at(a), ...at(Math.min(d + L, a + 4.6))]) { m.p.push(...v); m.c.push(...C.line); } m.i.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } d += L; } }
  }
  for (const [x, z, yaw, w, h] of world.via.g || []) { const m = cells[Math.floor(x / 700) + ',' + Math.floor(z / 700)] ||= { p: [], c: [], i: [] }; mouth(m, { x, z, y: world.hm(x, z) - .05, u: [Math.sin(yaw), Math.cos(yaw)], hw: w / 2, H: h, garage: true }); }
  world.ramps = {}; cuts.push(...(world.gateCuts || [])); for (const R of cuts) { const X = R.filter((_, i) => !(i & 1)), Z = R.filter((_, i) => i & 1); for (let a = Math.floor(Math.min(...X) / W); a <= Math.floor(Math.max(...X) / W); a++) for (let b = Math.floor(Math.min(...Z) / W); b <= Math.floor(Math.max(...Z) / W); b++) { const o = new Float32Array(R.length + 2); for (let i = 0; i < R.length; i += 2) { o[i] = R[i] - a * W; o[i + 1] = R[i + 1] - b * W; } o[R.length] = o[0]; o[R.length + 1] = o[1]; (world.ramps[a + ',' + b] ||= []).push(o); } } world.sdStale = true;
  for (const [x, z, o, w] of world.via.q) { const g0 = world.h(x, z), want = g0 + world.carve(x, z) + o; let q = null, near = 5; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const v of H[(Math.floor(x / 16) + a) + ',' + (Math.floor(z / 16) + b)] || []) { const e = Math.hypot(v[0] - x, v[1] - z) + Math.abs(v[2] - want) * .4; if (v[6] === 1 && e < near) { near = e; q = v; } } if (!q) continue;
    const m = cells[Math.floor(x / 700) + ',' + Math.floor(z / 700)] ||= { p: [], c: [], i: [] }, top = q[2] - 1.05, yaw = Math.atan2(q[4], q[5]), wd = q[3] * 2, hd = Math.min(1.5, (top - g0) * .3), foot = wd * .36, tk = 1.5;
    // plan: a rounded wall; it opens towards the deck over the last stretch
    const ring = (h, a, d) => { const o = m.p.length / 3; for (let i = 0; i < 12; i++) { const u = i / 12 * Math.PI * 2, U = Math.sign(Math.cos(u)) * Math.abs(Math.cos(u)) ** .5 * a / 2, V = Math.sign(Math.sin(u)) * Math.abs(Math.sin(u)) ** .5 * d / 2, s = Math.sin(yaw), c = Math.cos(yaw); m.p.push(x + c * U + s * V, h, z - s * U + c * V); m.c.push(...C.pier); } return o; };
    const R = [ring(g0 - 1.5, foot, tk), ring(top - hd, foot, tk), ring(top - .35, wd * .82, tk + .2), ring(top, wd * .82, tk + .2)]; for (let k = 0; k < 3; k++) for (let i = 0; i < 12; i++) { const j = (i + 1) % 12, a = R[k], b = R[k + 1]; m.i.push(a + i, b + i, a + j, a + j, b + i, b + j); } }
  const mt = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }); mt.onBeforeCompile = s => { s.uniforms.uN = world.U.uN; s.fragmentShader = 'uniform float uN;\n' + s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight=mix(outgoingLight,diffuseColor.rgb*mix(vec3(1.2),vec3(.10,.125,.19),uN),.38);\n#include <opaque_fragment>'); }; for (const m of Object.values(cells)) { await breathe(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(m.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(m.c, 3)); g.setIndex(m.i); const f = g.toNonIndexed(); f.computeVertexNormals(); const o = new THREE.Mesh(f, mt); o.castShadow = o.receiveShadow = o.userData.deck = true; G.add(o); const v = fade(THREE, m); if (v) G.add(v); }
}

// long jobs hand the screen back every few milliseconds, so the loading scene keeps moving
let since = 0, turn = 9; export const breathe = async () => { const t = performance.now(); if (t - since < turn) return; await new Promise(r => document.hidden ? setTimeout(r) : requestAnimationFrame(r)); since = performance.now(); turn = Math.max(9, Math.min(60, (since - t) * .7)); };      // where a picture takes long to draw, it works longer between two of them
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
        // the deck reaches the abutment at each end, where the ballast stops
        const brd = k === 2 || k !== 1 && (P[i - 1]?.[3] === 2 || P[i + 1]?.[3] === 2);
        if (brd) {
          pb = k === 2 ? -1 : strip(A.bp, A.bi, pb, [at(-5.2, -3), at(-2.5, -.3), at(-1.6, -.02), at(1.6, -.02), at(2.5, -.3), at(5.2, -3)]); if (k !== 2 && P[i + 1]?.[3] === 2) ps = -1; ps = strip(A.sp, A.si, ps, [at(-2.15, .3), at(-1.9, .3), at(-1.9, -.06), at(1.9, -.06), at(1.9, .3), at(2.15, .3), at(2.15, -1.25), at(-2.15, -1.25), at(-2.15, .3)]);
          if (k !== 2 && P[i + 1]?.[3] !== 2) ps = -1; if (k === 2 && i % 2 === 0) { const g = world.h(x, z); if (y - g > 2.5 && i > s0 + 1 && P[i - 1][3] === 2 && P[i + 1]?.[3] === 2) pillars.push([x, z, y - 1.4, g - 2, Math.atan2(sx, sz)]); }
        } else if (k === 1) ps = pb = -1; else { ps = -1; pb = strip(A.bp, A.bi, pb, [at(-5.2, -3), at(-2.5, -.3), at(-1.6, -.02), at(1.6, -.02), at(2.5, -.3), at(5.2, -3)]); }
        if (k !== 2 && k !== 1 && brd) { const g = Math.min(world.h(x, z), world.h(...at(4, 0).filter((_, n) => n !== 1)), world.h(...at(-4, 0).filter((_, n) => n !== 1))) - 3; abut.push([x, g, z, Math.atan2(sx, sz) + Math.PI / 2, y - .1 - g]); }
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
  const gates = { p: [], c: [], i: [] };
  for (const [ti, T] of tracks.entries()) {
    const s0 = ti ? split - 2 : 0, n = T.p.length, halls = T.stops.filter((_, q) => under.has(names[ti][q][0])); await lay(T.p, T.step, s0, { halls, wire: i => !ti || i < split });
    for (let i = Math.max(s0, 1); i < n; i++) if ((T.p[i][3] === 1) !== (T.p[i - 1][3] === 1)) {      // tunnel mouths
      const into = T.p[i][3] === 1 ? 1 : -1, c = Math.max(0, Math.min(n - 1, i - into * Math.round(3 / T.step))), [x, z, y] = T.p[c], [sx, sz] = sideOf(T.p, c), m = gates; { const U = into > 0 ? [-sz, sx] : [sz, -sx], V = [-U[1], U[0]], R = (s, f) => [x + V[0] * s + U[0] * f, z + V[1] * s + U[1] * f], tall = [-4, 0, 4].every(s => world.hm(...R(s, -3.5)) > y + 7.9), E = [[4.4, tall ? -.6 : -7], [4.4, .2], [4.55, 2.5], [5.35, 5], [6.6, 7.5], [1.9, 7.6], [1.9, 12.5]]; (world.gateCuts ||= []).push([...E.flatMap(([s, f]) => R(s, f)), ...[...E].reverse().flatMap(([s, f]) => R(-s, f))]); (world.lids ||= []).push({ x, z, u: U, w: 4.3, f0: -.78, f1: -13.4, y: y - .35 + 7.98, top: y - .35 + 8.2, bk: 6.6 }, { x, z, u: U, w: 4.2, f0: .1, f1: 8.6, y: y - .5, floor: true }); } mouth(m, { x, z, y: y - .35, u: into > 0 ? [-sz, sx] : [sz, -sx], hw: 2.7, H: 6, top: 7.9, back: 13, deep: 6, wing: 9, side: 1.9, rail: true });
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
  const arms = []; { const rp = [], ri = [], kp = [], ki = [], gp = [], gi = [], sp = [], si = [], ep = [], ei = []; for (const [x, z, y0, a, r, w0, l, d, wide = 0] of world.via.n) {
    const y = y0 * RELIEF, tx = Math.sin(a), tz = Math.cos(a), path = world.follow(x, z, r, 34); if (path.length < 6) continue; const mid = path.o, w = path.w || w0 - .6, H = w / 2;
    let fx = path[mid][3], fz = path[mid][4]; const sn = Math.max(.42, Math.abs(tx * fz - tz * fx)), flat = (1.9 + wide) / sn + .6, end = Math.min(34, (13 + wide) / sn), pt = u => { const f = Math.max(0, Math.min(path.length - 1.001, mid + u / 1.5)), i = f | 0, t = f - i, a = path[i], b = path[i + 1]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[3] + (b[3] - a[3]) * t, a[4] + (b[4] - a[4]) * t]; };
    // the street already comes level with the rails: here only the panels between them, the grooves, the lines and the barriers
    const top = u => { const [X, Z] = pt(u); return world.hm(X, Z) + .03; };
    const cos = tx * fx + tz * fz, sgn = tx * fz - tz * fx > 0 ? 1 : -1, lay = (o, u, up) => { const c = u * H / sn + o * cos / sn * sgn, X = x + tx * c + tz * o, Z = z + tz * c - tx * o; return [X, Math.max(y + up + .13, world.hm(X, Z) + up + .03), Z]; }, across = (P, J, o0, o1, up) => { let g = -1; for (let u = -1; u < 1.01; u += .25) g = strip(P, J, g, [lay(o0, u, up), lay(o1, u, up)]); };
    for (const [o0, o1] of [[-1.35, -.63], [-.41, .41], [.63, 1.35]]) across(rp, ri, o0, o1, .02); for (const o of [-.52, .52]) across(gp, gi, o - .06, o + .06, .05);
    for (const s of [-1, 1]) {
      const st = flat + 2.6, u = st * s, side = s, line = (u0, u1, o0, o1) => { let g = -1; for (const v of [u0, u1]) { const [X, Z, ux, uz] = pt(v); g = strip(sp, si, g, [[X + uz * o0, top(v) + .05, Z - ux * o0], [X + uz * o1, top(v) + .05, Z - ux * o1]]); } }, [bx, bz, vx, vz] = pt(u); line(u + s * .9, u + s * 1.25, side > 0 ? .15 : -H + .25, side > 0 ? H - .25 : -.15);
      const o = side * (H + 1.05), px = bx + vz * o, pz = bz - vx * o, g = world.hm(px, pz), py = Math.max(g, top(u) - .5), e = new THREE.Group(), P = (W, T, L, m, X, Y, Z, rz = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(W, T, L), m); b.position.set(X, Y, Z); b.rotation.z = rz; b.castShadow = true; e.add(b); };
      P(.42, 1.15 + py - g, .42, M.platform, 0, .57 - (py - g) / 2, 0); P(.09, 2.7, .09, M.pole, .5 * side, 1.35, 0); P(.95, .1, .04, M.sig, .5 * side, 2.55, 0, .52); P(.95, .1, .04, M.sig, .5 * side, 2.55, 0, -.52); P(.62, .26, .1, M.dark, .5 * side, 1.95, 0);
      e.position.set(px, py, pz); e.rotation.y = Math.atan2(vx, vz); G.add(e); arms.push({ x: px, y: py + 1.02, z: pz, r: Math.atan2(-vz * side, vx * side), len: w + 1.3, l, d, u: 0 });
    } }
    const pl = PAL[world.style], P = [], C = [], I = []; for (const [p, i, c] of [[ep, ei, pl.land], [kp, ki, pl.casing], [rp, ri, '#aab2bc'], [gp, gi, '#707a87'], [sp, si, pl.dash]]) { const b = P.length / 3, k = new THREE.Color(c); for (const v of p) P.push(v); for (let n = 0; n < p.length; n += 3) C.push(k.r, k.g, k.b); for (const v of i) I.push(v + b); }
    if (I.length) { const g = new THREE.BufferGeometry(), n = P.length / 3; for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, e = I[t + 2] * 3; if ((P[b + 2] - P[a + 2]) * (P[e] - P[a]) < (P[b] - P[a]) * (P[e + 2] - P[a + 2])) [I[t + 1], I[t + 2]] = [I[t + 2], I[t + 1]]; } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('rc', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('zo', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1)); g.setIndex(I); g.computeVertexNormals(); const o = new THREE.Mesh(g, world.soil(null, 3)); o.receiveShadow = o.userData.deck = true; G.add(o); } }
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
  if (gates.i.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(gates.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(gates.c, 3)); g.setIndex(gates.i); const f = g.toNonIndexed(); f.computeVertexNormals(); const o = new THREE.Mesh(f, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide })); o.castShadow = o.receiveShadow = true; G.add(o); const v = fade(THREE, gates); if (v) G.add(v); }
  await breathe(); await decks(world, G); await breathe();
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap(v => [v[0], v[1] - .1, v[2]]), 3)); G.glow = new THREE.Points(g, M.lampGlow); G.glow.visible = false; G.add(G.glow); }
  M.stone.color.set(0xe9eaec); M.platform.color.set(0xf4f5f6); M.dark.color.set(0xd3d7dc); M.edge.color.set(0xd9dde2); M.pole.color.set(0xb9c0c7);
  G.updateMatrixWorld(true); const bins = new Map(), old = []; G.traverse(o => { if (!o.isMesh || o.isInstancedMesh || o.userData.deck) return; o.geometry.computeBoundingSphere(); const c = o.geometry.boundingSphere.center.clone().applyMatrix4(o.matrixWorld), k = [o.material.uuid, Math.floor(c.x / 1024), Math.floor(c.z / 1024), +o.castShadow, +!!o.geometry.attributes.uv, +!!o.geometry.attributes.color].join(); (bins.get(k) || bins.set(k, []).get(k)).push(o); old.push(o); });
  const all = []; for (const L of bins.values()) { await breathe(); const out = {}; let n = 0; const ix = [], N3 = new THREE.Matrix3(), v = new THREE.Vector3(); for (const a of ['position', 'normal', 'uv', 'color']) if (L[0].geometry.attributes[a]) out[a] = []; for (const o of L) { const A = o.geometry.attributes, c = A.position.count; N3.getNormalMatrix(o.matrixWorld); for (let i = 0; i < c; i++) { v.fromBufferAttribute(A.position, i).applyMatrix4(o.matrixWorld); out.position.push(v.x, v.y, v.z); v.fromBufferAttribute(A.normal, i).applyMatrix3(N3).normalize(); out.normal.push(v.x, v.y, v.z); if (out.uv) out.uv.push(A.uv.getX(i), A.uv.getY(i)); if (out.color) out.color.push(A.color.getX(i), A.color.getY(i), A.color.getZ(i)); } if (o.geometry.index) for (const i of o.geometry.index.array) ix.push(i + n); else for (let i = 0; i < c; i++) ix.push(i + n); n += c; }
    const g = new THREE.BufferGeometry(); for (const a in out) g.setAttribute(a, new THREE.Float32BufferAttribute(out[a], a === 'uv' ? 2 : 3)); g.setIndex(ix); const m = new THREE.Mesh(g, L[0].material); m.castShadow = L[0].castShadow; m.receiveShadow = L[0].receiveShadow; all.push(m); }
  for (const o of old) { o.removeFromParent(); o.geometry.dispose(); } G.add(...all);
  G.traverse(o => { o.renderOrder = o.userData.deck ? 0 : 2; });   // after the tint of hidden trains, so masts in front of one are not stained
  // rails and wires are thinner than a pixel from afar, so they stay out until the camera comes near
  { const L = []; G.traverse(o => { const r = o.material === M.rail || o.material === mHead ? 1100 : o.material === M.wire ? 2200 : o.material === M.pole ? 3500 : 0; if (!r) return; o.geometry.computeBoundingSphere(); if (o.isInstancedMesh) return; if (o.material !== M.pole) o.castShadow = false; L.push([o, r]); }); G.lod = p => { for (const [o, r] of L) { const b = o.geometry.boundingSphere; o.visible = b.center.distanceTo(p) - b.radius < r; } }; }
  world.scene.add(G); return G;
}
