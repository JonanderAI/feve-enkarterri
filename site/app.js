import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { gestures } from './gestos.js';
import { Tunnel } from './tunel.js';
import { makeBus, setBusDoors, setBusEnv, setBusNight } from './buses.js';
import { T as _t, LOC, lang, setLang, place as inLang, translatePage } from './idioma.js';
import { RELIEF, World, Track, buildRailway, breathe, mergeColored } from './mundo.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeTrain, setTrainNight, setEnv, setDoors, setDetail } from './trenes.js';

const $ = id => document.getElementById(id), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const icon = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`, svg = (n, c = '') => { const e = el('span', 'ico ' + c); e.innerHTML = icon(n); return e; };
translatePage();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = matchMedia('(max-width: 820px)');
const store = { get: k => { try { return localStorage.getItem('feve-' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('feve-' + k, v); } catch { } } };

// ---------- renderer and loading scene
const canvas = $('gl'), fail = t => { $('lt').textContent = t; $('load').classList.add('err'); };
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { fail(_t('Este navegador no tiene activado WebGL, necesario para el mapa 3D.')); throw e; }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
{ const p = new THREE.PMREMGenerator(renderer); const e = p.fromScene(new RoomEnvironment(), .04).texture; setEnv(e); setBusEnv(e); p.dispose(); }
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6)); renderer.setSize(innerWidth, innerHeight, false);
const onSize = () => renderer.setSize(innerWidth, innerHeight, false); addEventListener('resize', onSize);

// ---------- data
const files = ['horarios', 'via', 'terreno', 'mapa', 'buses', 'lejos'], data = {};
try {
  data.lift = fetch('data/alzado.gz').then(r => r.ok ? new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : null).catch(() => null);
  await Promise.all(files.map(async (f, i) => { const r = await fetch(`data/${f}.json`); if (!r.ok) throw new Error(f); data[f] = await r.json(); }));
} catch (e) { fail(_t('No se han podido cargar los datos. Recarga la página.')); throw e; }

// ---------- time (always Europe/Madrid)
const fmtP = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const nowMs = () => Date.now();
function clock(ms = nowMs()) { const p = {}; for (const { type, value } of fmtP.formatToParts(ms)) p[type] = value; return { day: p.year + p.month + p.day, min: +p.hour * 60 + +p.minute + (+p.second + (ms % 1000) / 1000) / 60 }; }
const hm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(Math.floor(m) % 60).padStart(2, '0');
const H = data.horarios, days = Object.keys(H.cal).sort(), NM = {}, name = s => NM[s] ??= inLang(H.st[s][0].replace('Bilbao la Concordia', 'Bilbao La Concordia')), BIO = inLang('Bilbao'), BIOL = inLang('Bilbao La Concordia');
const prevDay = d => days[days.indexOf(d) - 1];
const dayLabel = d => { const t = new Date(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6), 12); if (lang === 'eu') return `${['Igandea', 'Astelehena', 'Asteartea', 'Asteazkena', 'Osteguna', 'Ostirala', 'Larunbata'][t.getDay()]} ${d.slice(0, 4)}/${d.slice(4, 6)}/${d.slice(6)}`; return t.toLocaleDateString(LOC, { weekday: 'long' }).replace(/^./, c => c.toUpperCase()) + ' ' + t.toLocaleDateString(LOC, { day: '2-digit', month: '2-digit', year: 'numeric' }); };
// train record: {n, l, s:[[stop,arr,dep]]}
const pats = H.pats.map(p => p.map(([n, l, s]) => ({ n, l, s, badge: l === 'B' ? 'C4' : 'C5', color: l === 'B' ? 'var(--c4)' : 'var(--c5)', dest: name(s.at(-1)[0] === '05485' ? '05483' : s.at(-1)[0]), orig: name(s[0][0]) })));
// ---------- buses: same record as a train, plus the distance of every stop along its road
const BUS = data.buses, bkey = id => 'b' + id; for (const id in BUS.st) H.st[bkey(id)] = BUS.st[id];
const busPat = BUS.pats.map(([sh, line, dest, st, D]) => ({ sh, line, dest: inLang(dest), dest0: dest, st: st.map(bkey), D })), busById = new Map(), busSv = {};
// Bizkaibus spreads the whole trip evenly over the distance, motorway or village alike, so its hour at each stop is not when the
// bus goes by. Here every stretch takes what buses were seen to take (Dec 2026): `s` holds those hours and `o` the official ones
const ride = m => .45 + 1.33 * Math.min(m, 3000) / 1000 + .72 * Math.max(0, m - 3000) / 1000; for (const P of busPat) { let a = 0; P.R = P.D.map((d, i) => i ? a += ride(d - P.D[i - 1]) : 0); }
const off = (t, i) => t.o ? t.o[i] : t.s[i][2];
for (const k in BUS.trips) busSv[k] = BUS.trips[k].map(([n, p, f, m0]) => { const P = busPat[p], t = { n, p, l: 'p' + p, bus: true, badge: P.line, color: 'var(--bus)', dest: P.dest, orig: name(P.st[0]), D: P.D, o: P.st.map((q, i) => { const v = BUS.prof[f][i]; return m0 + (v[1] ?? v[0] ?? v) / 60; }), s: P.st.map((q, i) => { const a = m0 + P.R[i] + (i ? 1 : 0); return [q, a, a]; }) }; busById.set(n, t); return t; }).sort((a, b) => a.s[0][2] - b.s[0][2]);
const busDay = {}, busesOn = d => busDay[d] ??= (BUS.cal[d] || []).flatMap(k => busSv[k]);
// a town is what you choose: its stations and every bus stop around them. Its key is the main station, or its first stop
const towns = new Map(), townOf = {}; {
  const SAME = { '13206': '05451', '05455': '05451' }, add = (k, n, st) => { const t = { k, n, st, ids: [...st] }; towns.set(k, t); for (const q of st) townOf[q] = k; return t; }, by = n => [...towns.values()].find(t => t.n === n), far = {};
  for (const s of new Set([...H.B, ...H.S])) { const n = name(s), into = SAME[s] || (n === 'Mimetiz' ? by('Zalla')?.k : n === 'La Calzada' ? by('Balmaseda')?.k : null); if (into) { towns.get(into).st.push(s); towns.get(into).ids.push(s); townOf[s] = into; } else add(s, n === BIOL ? BIO : n.replace(' Zorrozgoiti', '').replace('Villaverde de Trucios', 'Villaverde'), [s]); }
  for (const id in BUS.st) { const k = bkey(id), [, x, z, w] = H.st[k]; let b = 1100, q = null; for (const s in townOf) if (s[0] !== 'b') { const e = Math.hypot(H.st[s][1] - x, H.st[s][2] - z); if (e < b) { b = e; q = townOf[s]; } } q ??= by(inLang(w))?.k; if (q) { towns.get(q).ids.push(k); townOf[k] = q; } else (far[w] ||= []).push(k); }
  for (const w in far) add(far[w][0], inLang(w), []).ids.push(...far[w]); for (const w in far) for (const k of far[w]) townOf[k] = far[w][0];
  for (const t of towns.values()) { const c = t.st.length ? H.st[t.k] : [0, ...[1, 2].map(i => t.ids.reduce((a, k) => a + H.st[k][i], 0) / t.ids.length)], e = k => Math.hypot(H.st[k][1] - c[1], H.st[k][2] - c[2]); t.ids = [...t.st, ...t.ids.filter(k => k[0] === 'b').sort((a, b) => e(a) - e(b))]; t.c = c; t.main = t.ids[0]; t.bus = t.ids.some(k => k[0] === 'b'); }
}
const idsOf = s => towns.get(townOf[s]).ids, townName = s => towns.get(townOf[s]).n;
// where a bus pattern calls at a place: the closest of its stops
const callMemo = {}, callAt = (p, s) => { const k = p + s; if (k in callMemo) return callMemo[k]; for (const id of idsOf(s)) { const i = busPat[p].st.indexOf(id); if (i >= 0) return callMemo[k] = i; } return callMemo[k] = -1; };
const callOf = (t, s) => { if (t.bus) return callAt(t.p, s); const T = towns.get(townOf[s]).st; for (const k of T) { const i = t.s.findIndex(q => q[0] === k); if (i >= 0) return i; } return -1; };
// what the map and the lists show: trains, buses or both, and only the lines that call at your town
let kinds = store.get('ver') || 'ambos'; const kindOn = t => kinds === 'ambos' || kinds === (t.bus ? 'bus' : 'tren'), servMemo = {};
const lineId = t => t.bus ? t.badge : t.l, serves = s => servMemo[s] ??= new Set([...busPat.filter((p, i) => callAt(i, s) >= 0).map(p => p.line), ...pats.flat().filter(t => towns.get(townOf[s]).st.some(k => t.s.some(q => q[0] === k))).map(t => t.l)]);
const visible = t => kindOn(t) && serves(me).has(lineId(t));
const rt = new Map(); let gone = new Set(), notes = [];      // live: delay per train, cancelled trains, notices
const lateOf = (t, d) => d === today0() ? rt.get(t.n) || 0 : 0, isGone = (t, d) => gone.has(t.n) && d === today0(), today0 = () => clock().day;
const trainsOn = d => H.cal[d] == null ? [] : pats[H.cal[d]];
function running(c) {
  const o = []; for (const [d, off] of [[c.day, 0], [prevDay(c.day), 1440]]) for (const t of [...trainsOn(d), ...busesOn(d)]) { if (off === 0 && gone.has(t.n)) continue; const m = c.min + off; if (m >= t.s[0][2] - 3 && m <= t.s.at(-1)[1] + 1.2 + Math.max(live.get(t.n + d)?.late || 0, off ? 0 : rt.get(t.n) || 0)) o.push([t, m, t.n + d]); }
  return o;
}

// ---------- scene
const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xcfd9de, 9000, 30000); scene.background = new THREE.Color(0xcfd9de);
const cam = new THREE.PerspectiveCamera(42, 1, 1, 200000);
const sun = new THREE.DirectionalLight(0xffe2ba, 3), hemi = new THREE.HemisphereLight(0xdfeaf5, 0x9a9078, 1.5);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .6; scene.add(sun, sun.target, hemi);
for (const T of [data.via.B.p, data.via.S.p, ...data.via.x]) for (const p of T) p[2] *= RELIEF;
await breathe(); const world = new World(scene, data); world.renderer = renderer; world.camera = cam; canvas.addEventListener('webglcontextrestored', () => world.repaint()); world.makeFar(data.lejos); await breathe(); world.cuttings([data.via.B.p, data.via.S.p]);
const TB = new Track(data.via.B.p, data.via.B.s, data.via.B.len), TS = new Track(data.via.S.p, data.via.S.s, data.via.S.len), tracks = { B: TB, S: TS };
let split = 0; while (Math.hypot(TB.p[split][0] - TS.p[split][0], TB.p[split][1] - TS.p[split][1]) < 8) split++;
world.lines = [TB.p, TS.p];
const UNDER = new Set(['13206', '05455']);      // Ametzola and Basurto Hospital platforms are below street level
let rails = null, laid = false; { const q = await data.lift; if (q) world.known(q); }
// roads as tracks: resampled, rounded at the corners, on the right-hand lane and at the height of the asphalt
const decode = a => { const o = [[a[0] / 10, a[1] / 10]]; for (let i = 2, x = a[0], z = a[1]; i < a.length; i += 2) o.push([(x += a[i]) / 10, (z += a[i + 1]) / 10]); return o; }, roadMemo = {};
function roadTrack(sh) {
  if (roadMemo[sh]) return roadMemo[sh]; const q = decode(BUS.sh[sh]), c = [0]; for (let i = 1; i < q.length; i++) c.push(c[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]));
  const L = c.at(-1), n = Math.round(L / 5); let p = [], j = 0; for (let i = 0; i <= n; i++) { const d = i / n * L; while (j < q.length - 2 && c[j + 1] < d) j++; const f = clamp((d - c[j]) / (c[j + 1] - c[j] || 1), 0, 1); p.push([lerp(q[j][0], q[j + 1][0], f), lerp(q[j][1], q[j + 1][1], f)]); }
  const soft = (P, k, N) => { for (let r = 0; r < N; r++) for (let i = 1, a = P[0][k]; i < n; i++) { const b = P[i][k]; P[i][k] = b * .5 + (a + P[i + 1][k]) * .25; a = b; } }; soft(p, 0, 4); soft(p, 1, 4);
  // at an interchange several roads share a spot: take the chain of levels a bus could really climb
  const V = p.map((v, i) => { const a = p[Math.max(0, i - 2)], b = p[Math.min(n, i + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l; return { x: v[0] - dz * 1.6, z: v[1] + dx * 1.6, L: world.levels(v[0], v[1], dx, dz) }; });
  for (let i = 0; i <= n; i++) for (const q of V[i].L) { let best = 0, from = 0; if (i) { best = 1e9; V[i - 1].L.forEach((w, k) => { const c = w[3] + Math.max(0, Math.abs(q[0] - w[0]) - .5) * 14; if (c < best) { best = c; from = k; } }); } q[3] = best + q[1]; q[4] = from; }
  const o = []; for (let i = n, k = V[n].L.reduce((m, q, j, L) => q[3] < L[m][3] ? j : m, 0); i >= 0; i--) { const q = V[i].L[k]; o[i] = [V[i].x, V[i].z, q[0], q[2] && world.h(V[i].x, V[i].z) > q[0] + 4 ? 1 : 0]; k = q[4]; }
  soft(o, 2, 3); for (const v of o) v[2] += .05;
  return roadMemo[sh] = new Track(o, [], L);
}
const inMap = v => v.x > (world.x0 + .1) * 2048 && v.x < (world.x0 + world.nx - .1) * 2048 && v.z > (world.y0 + .1) * 2048 && v.z < (world.y0 + world.ny - .1) * 2048;
// side of the train that faces the platform: 1 or -1 along increasing track index, 0 for both
const doorSide = { B: {}, S: {} }; for (const [l, L] of [['B', H.B], ['S', H.S]]) data.via[l].pl.forEach(([lo, hi], i) => { doorSide[l][L[i]] = UNDER.has(L[i]) ? 0 : lo < -2.2 && hi <= 2.2 ? -1 : 1; });
const stopD = { B: Object.fromEntries(H.B.map((s, i) => [s, TB.sd[i]])), S: Object.fromEntries(H.S.map((s, i) => [s, TS.sd[i]])) };

// far-view route ribbons, constant screen width
const reveal = { value: 0 }, ribbonOf = ([T, color, s0, skip = 1]) => {
  const p = [], sd = [], ix = [], dd = []; let o = 0;
  for (let i = s0; i < T.p.length; i += skip) { const a = T.p[Math.max(0, i - 1)], b = T.p[Math.min(T.p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; for (const k of [-1, 1]) { p.push(T.p[i][0], T.p[i][2] + 3, T.p[i][1]); sd.push(-(b[1] - a[1]) / l * k, (b[0] - a[0]) / l * k); dd.push(i * T.step); } if (o) ix.push(o - 2, o - 1, o, o - 1, o + 1, o); o += 2; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('sd', new THREE.Float32BufferAttribute(sd, 2)); g.setAttribute('dd', new THREE.Float32BufferAttribute(dd, 1)); g.setIndex(ix);
  const m = new THREE.ShaderMaterial({ uniforms: { c: { value: new THREE.Color(color) }, a: { value: 1 }, px: { value: 1 }, rv: T === TS || T === TB ? reveal : { value: 1e9 } }, transparent: true, depthTest: false, side: THREE.DoubleSide,
    vertexShader: 'attribute vec2 sd;attribute float dd;uniform float px;varying float vD;void main(){vD=dd;vec4 v=modelViewMatrix*vec4(position,1.);float w=max(.24,-v.z*px);gl_Position=projectionMatrix*modelViewMatrix*vec4(position+vec3(sd.x,0.,sd.y)*w,1.);}',
    fragmentShader: `uniform vec3 c;uniform float a,rv;varying float vD;void main(){if(vD>rv)discard;gl_FragColor=vec4(c,a);\n#include <colorspace_fragment>\n}` });
  const r = new THREE.Mesh(g, m); r.frustumCulled = false; r.renderOrder = 5; r.userData.s = T === TS; scene.add(r); return r;
}, ribbons = [[TS, 0x27509b, split - 1], [TB, 0x7c1f63, 0]].map(ribbonOf);
ribbons[0].userData.show = () => kinds !== 'bus' && serves(me).has('S'); ribbons[1].userData.show = () => kinds !== 'bus' && (serves(me).has('B') || serves(me).has('S'));
// from afar, the roads your buses take, laid one at a time so nothing stutters
const lineRib = new Map(), linePats = {}; busPat.forEach((p, i) => { const k = p.line + p.dest; if (!(k in linePats) || busPat[linePats[k]].D.at(-1) < p.D.at(-1)) linePats[k] = i; });
function busLines() { if (laid) for (const k in linePats) { const i = linePats[k], p = busPat[i]; if (lineRib.has(i) || !serves(me).has(p.line)) continue; const r = ribbonOf([roadTrack(p.sh), 0x4c8a2b, 0, 5]); r.userData.thin = .7; r.renderOrder = 4; r.userData.show = () => !sel && kinds !== 'tren' && serves(me).has(p.line); ribbons.push(r); lineRib.set(i, r); return; } }
let busRib = null; function busRoute(t) { if (busRib) { scene.remove(busRib); busRib.geometry.dispose(); busRib.material.dispose(); ribbons.splice(ribbons.indexOf(busRib), 1); busRib = null; } if (t) { busRib = ribbonOf([tracks[t.l] ||= roadTrack(busPat[t.p].sh), 0x4c8a2b, 0]); ribbons.push(busRib); } }

const ctl = new MapControls(cam, canvas); ctl.enableDamping = true; ctl.dampingFactor = .09; ctl.maxPolarAngle = 1.5; ctl.minDistance = 14; ctl.maxDistance = 62000; ctl.zoomToCursor = true;

// ---------- light: one fixed studio sun, so the model reads the same at any hour
sun.color.set('#fffaf2'); sun.intensity = 2.15; hemi.color.set('#f3f7ff'); hemi.groundColor.set('#c3c8d2'); hemi.intensity = 2.25; scene.background.set('#eef1f5'); scene.fog.color.copy(scene.background); world.fogMix.value.copy(scene.background).convertLinearToSRGB();
// night falls on the model too: moonlight, a dark sky, and the lights of trains, buses and stations
let nightNow = window.esNoche?.() ?? false, nk = nightNow ? 1 : 0, nkSet = -1; const NC = (a, b) => [new THREE.Color(a), new THREE.Color(b)], NS = NC('#fffaf2', '#c3d1f2'), NH = NC('#f3f7ff', '#a9b9dc'), NG = NC('#c3c8d2', '#454f68'), NB = NC('#eef1f5', '#121824'), NR = [NC('#27509b', '#5d92f0'), NC('#7c1f63', '#d568b4'), NC('#4c8a2b', '#6dbb45')];
function dusk(dt) {
  const to = nightNow ? 1 : 0; if (nk !== to) nk = calm ? to : clamp(nk + Math.sign(to - nk) * dt * .9, 0, 1); if (nkSet === nk + ribbons.length * 9) return; nkSet = nk + ribbons.length * 9; const k = nk * nk * (3 - 2 * nk);
  sun.color.lerpColors(...NS, k); sun.intensity = lerp(2.15, .42, k); hemi.color.lerpColors(...NH, k); hemi.groundColor.lerpColors(...NG, k); hemi.intensity = lerp(2.25, .4, k); scene.background.lerpColors(...NB, k); scene.fog.color.copy(scene.background); world.fogMix.value.copy(scene.background).convertLinearToSRGB(); world.U.uN.value = k; setBusNight(k); if (rails?.glow) rails.glow.visible = k > .5;
  ribbons.forEach((r, i) => r.material.uniforms.c.value.lerpColors(...NR[i > 1 ? 2 : i], k)); renderer.shadowMap.needsUpdate = true;
}
function setNight(n) { if (n === nightNow) return; nightNow = n; window.ponTema?.(n); }
const SUN = new THREE.Vector3(-.62, .74, .5).normalize(); let glowIn = .12;
function light(dist) {
  sun.position.copy(ctl.target).addScaledVector(SUN, 6000); sun.target.position.copy(ctl.target); scene.fog.near = Math.max(9000, dist * 1.25); scene.fog.far = Math.max(60000, dist * 3.4);
  const s = clamp(dist * 1.05, 90, 5200), c = sun.shadow.camera; c.left = c.bottom = -s; c.right = c.top = s; { const r = Math.max(420, s * 2.6); c.near = Math.max(50, 6000 - r); c.far = 6000 + r; sun.shadow.bias = -.2 * Math.max(1, s / 90) / r; } c.updateProjectionMatrix(); sun.shadow.normalBias = clamp(s / 700, .14, 3);
  glowIn += ((live.get(sel)?.tun || nightNow ? 1 : .12) - glowIn) * .12; setTrainNight(glowIn);
}

// ---------- train motion
const ease = u => { const a = .16, v = 1 / (1 - a); return u < a ? v * u * u / (2 * a) : u > 1 - a ? 1 - v * (1 - u) ** 2 / (2 * a) : v * (u - a / 2); };
function where(t, m) {                         // position along its track at minute m
  const s = t.s, D = stopD[t.l], at = k => t.bus ? t.D[k] : D[s[k][0]]; let i = 0; while (i < s.length - 1 && m >= s[i + 1][1] - (s[i + 1][1] === s[i + 1][2] ? .35 : 0)) i++;
  const nx = s[i + 1], d0 = at(i);
  if (!nx || m <= s[i][2]) return { i, stop: true, d: d0, d1: nx ? at(i + 1) : null, v: 0 };
  const a = s[i][2], b = nx[1] - (nx[1] === nx[2] ? .35 : 0), u = clamp((m - a) / Math.max(.2, b - a), 0, 1), d1 = at(i + 1);
  if (d0 == null || d1 == null) return { i, stop: false, d: null, d1: null };
  const d = lerp(d0, d1, ease(u)), dd = lerp(d0, d1, ease(Math.min(1, u + .004)));
  return { i, stop: false, d, d1, v: Math.abs(dd - d) / (.004 * Math.max(.2, b - a)) * .06 };
}
const live = new Map(), trainRoot = new THREE.Group(); scene.add(trainRoot);
const A = new THREE.Vector3(), B = new THREE.Vector3(), V = new THREE.Vector3();
const head = new THREE.SpotLight(0xfff0cc, 0, 260, .32, .6, 1.1); scene.add(head, head.target);
function placeBus(o) {
  const T = tracks[o.t.l], u = o.g.userData, sc = o.scale, D0 = clamp(o.w.d, 6 * sc, T.len - 6 * sc); for (const w of u.wheels[0][0]) w.rotation.x = o.w.d / .48 % 6.2832;
  T.at(D0 + 3.3 * sc, A); T.at(D0 - 2.55 * sc, B); V.subVectors(A, B); const l = Math.hypot(V.x, V.z) || 1; u.a.position.lerpVectors(B, A, 2.55 / 5.85); u.a.scale.setScalar(sc); u.a.rotation.set(-Math.atan2(V.y, l), Math.atan2(V.x, V.z), 0, 'YXZ');
  { const s = o.t.s[o.w.i], want = o.w.stop && ((s[2] - o.m) * 60 > 4 || o.w.i === o.t.s.length - 1) ? 1 : 0; o.door = clamp((o.door || 0) + Math.sign(want - (o.door || 0)) * dtF * .9, 0, 1); setBusDoors(o.g, o.door * o.door * (3 - 2 * o.door)); }
  o.pos.copy(u.a.position); o.yaw = Math.atan2(V.x, V.z);
}
function place(o) {
  if (o.t.bus) return placeBus(o);
  for (const [w, k] of o.g.userData.wheels) for (const q of w) q.rotation.x = k * o.dir * o.w.d / .4 % 6.2832;
  const T = tracks[o.t.l], u = o.g.userData, sc = o.scale, gap = (u.len / 2 + .45) * sc, dir = o.dir;
  const D0 = clamp(o.w.d, gap * 2, T.len - gap * 2);
  for (const [c, off, flip] of [[u.a, gap, 1], [u.b, -gap, -1]]) {
    const d = D0 + off * dir; T.at(d + 5.6 * sc * dir, A); T.at(d - 5.6 * sc * dir, B); V.subVectors(A, B); const l = Math.hypot(V.x, V.z);
    c.position.set((A.x + B.x) / 2, (A.y + B.y) / 2 + .16, (A.z + B.z) / 2); c.scale.setScalar(sc); c.rotation.set(-Math.atan2(V.y, l) * flip, Math.atan2(V.x * flip, V.z * flip), 0, 'YXZ');
  }
  T.at(D0, A); T.at(D0 + dir * 3, B); u.joint.position.set(A.x, A.y + (2.05 * sc + .16) , A.z); u.joint.position.y -= 0; u.joint.rotation.y = Math.atan2(B.x - A.x, B.z - A.z); u.joint.scale.setScalar(sc);
  { const s = o.t.s[o.w.i], left = (s[2] - o.m) * 60, want = o.w.stop && (left > 5 || o.w.i === o.t.s.length - 1) ? 1 : 0; o.door = clamp((o.door || 0) + Math.sign(want - (o.door || 0)) * dtF * .75, 0, 1); const k = doorSide[o.t.l][s[0]]; setDoors(o.g, o.door * o.door * (3 - 2 * o.door), k === 0 ? 0 : (k ?? 1) * dir); }
  o.pos.copy(A); o.yaw = Math.atan2(B.x - A.x, B.z - A.z);
}
let dtF = 0, sel = null, mode = 'free';                 // free | follow | both | cab
function syncTrains(c) {
  const seen = new Set();
  for (const [t, m, id] of running(c)) {
    seen.add(id); let o = live.get(id);
    if (!o) {
      if (t.bus) tracks[t.l] ||= roadTrack(busPat[t.p].sh);
      o = { id, t, pos: new THREE.Vector3(), yaw: 0, scale: 1, g: t.bus ? makeBus(t.badge, t.dest) : makeTrain(t.l === 'B' ? 3600 : 2400, t.dest), late: 0 }; trainRoot.add(o.g); live.set(id, o);
      const p = o.pin = el('button', 'tr off'); p.style.setProperty('--k', t.color); o.tip = el('span', 'tip'); o.tip.innerHTML = '<i class="dirc"><svg viewBox="0 0 24 24"><path/></svg><b class="num"></b></i><span class="txt"></span>'; p.append(o.tip); p.setAttribute('aria-label', t.bus ? _t('Bus {0} a {1}', t.badge, t.dest) : _t('Tren {0} a {1}', t.n, t.dest)); p.onclick = () => { const L = o.many > 1 && o.crew; if (!L) return select(id); const B = new THREE.Box3().setFromPoints(L.map(v => v.pos)), m = B.getCenter(new THREE.Vector3()); fly(m, clamp(B.getSize(new THREE.Vector3()).length() * 1.6, 500, dist0() * .4), 1, yawNow(), 1300); }; $('pins').append(p);
    }
    if (o.gps && Date.now() - o.seen > 18e4) o.gps = false; { const goal = o.gps ? o.goal : o.mute ? 0 : Math.min(rt.get(t.n) || 0, o.cut && o.cut.rep === o.rep ? o.cut.late : 1e3), e = goal - o.late, lim = dtF / 60; if (Math.abs(e) > 4 || !o.w) o.late = goal; else if (Math.abs(e) > .12) o.late += clamp(e * (1 - Math.exp(-dtF / 9)), -lim * .6, lim * .75); } o.m0 = m; o.m = m - o.late;
    // a late train does not sit out the whole stop of the timetable: past its hour it goes as soon as people are on
    if (!t.bus && o.late > 0) for (const q of t.s) { if (q[1] > o.m) break; if (o.m < q[2] && m >= q[2] && o.m >= q[1] + .4) { o.late = m - q[2]; o.goal = Math.min(o.goal ?? 0, o.late); o.cut = { rep: o.rep, late: o.late }; o.m = q[2]; } }
    const w = o.w = where(t, o.m); const L = t.l === 'B' ? H.B : H.S; o.dir = t.bus || L.indexOf(t.s.at(-1)[0]) > L.indexOf(t.s[0][0]) ? 1 : -1;
    o.on = w.d != null && (!t.bus || inMap(tracks[t.l].at(w.d, V))); o.vis = sel === id || !sel && visible(t); o.g.visible = o.on && (o.vis || kindOn(t));   // with one chosen the rest still go by, without their labels
   
    if (o.on) { tracks[t.l].at(w.d, V); const k = clamp((V.distanceTo(cam.position) / 260) ** .5, 1, t.bus ? 3 : 4.5); o.scale = mode === 'cab' ? 1 : k; { const e = V.distanceTo(cam.position) / k; setDetail(o.g, e < 420 ? 0 : e < 1000 ? 1 : 2); } place(o); o.tun = tracks[t.l].kind(w.d) === 1; for (const x of o.g.userData.xray) x.visible = !(mode === 'cab' && sel === id); }
  }
  for (const [id, o] of live) if (!seen.has(id)) { trainRoot.remove(o.g); if (o.t.bus) o.g.userData.fine.traverse(q => { if (q.material?.map) { q.material.map.dispose(); q.material.dispose(); q.geometry.dispose(); } }); o.pin.remove(); live.delete(id); if (sel === id) deselect(); }
}

// ---------- pins
// a stop is a mark on its exact spot, with the name written straight on the map and, in your town, the minutes left
function sign(co) { const em = el('em'), tx = el('span', 'tx'), lb = el('span', 'lb'); lb.append(el('span', 'nm'), el('span', 'sb')); tx.append(lb); em.append(el('span', 'mk')); if (co) em.append(el('span', 'mk co')); em.append(tx); return em; }
// within a town its own name is left out: "Sodupe (Herriko Enparantza)" is "Herriko Enparantza"
const nickMemo = {}, nick = s => nickMemo[s] ??= (() => { const cut = k => { const m = /^(.+?) \((.+)\)$/.exec(name(k)); return !m ? name(k) : m[1] === townName(k in townOf ? townOf[k] : k) ? m[2] : m[1]; }, c = cut(s); return idsOf(s).some(k => k !== s && name(k) !== name(s) && cut(k) === c) ? name(s) : c; })();
let closeBy = false, mins = new Map(),      // from afar a stop is just its name; its minutes come with the zoom
  minsAt = 0, minsMe = '';
function countDown(c) {
  const I = new Set(idsOf(me)); mins = new Map(); minsAt = performance.now(); minsMe = me + kinds;
  for (const t of [...trainsOn(c.day), ...busesOn(c.day)]) if (!gone.has(t.n) && kindOn(t)) t.s.forEach((q, i) => { if (i === t.s.length - 1 || !I.has(q[0])) return; const L = live.get(t.n + c.day); if (hasPassed(L, i)) return; const n = q[2] + (L?.gps ? drift(L.late, q[2], L.m0) : Math.max(0, rt.get(t.n) || 0)) - c.min; if (n < -.35 || n > 59.4) return; const o = mins.get(q[0]); if (!o || o.n > n) mins.set(q[0], { n, k: t.color }); });
}
function signText(s, b, L, big) {
  const M = big ? [] : L.map(ids => ids.map(k => mins.get(k)).filter(Boolean).sort((a, c) => a.n - c.n)[0]).filter(Boolean), w = M.map(m => m.n < .7 ? _t('ahora') : Math.round(m.n) + ' min'), nm = s.l === 'p' && !s.mineB ? nick(s.s) : name(s.s), k = nm + '|' + w + '|' + M.map(m => m.k) + !!s.dir + !!s.co; if (s.tk === k) return; s.tk = k;
  const sb = b.querySelector('.sb'); b.classList.toggle('low', !!M.length || !!s.dir); b.querySelector('.nm').textContent = nm; sb.querySelectorAll('.mn').forEach(e => e.remove()); M.forEach((m, i) => { const e = el('span', 'mn', w[i]); e.style.setProperty('--k', m.k); sb.append(e); });
}
const openTown = s => { allStops(); if (townOf[s.s] !== me) setMe(townOf[s.s], false); show('here'); buzz(); draw(); if (mode !== 'free') setMode('free'); fly(s.p, 640, .8, yawNow(), 1100); };
const stations = [...new Set([...H.B, ...H.S.slice(0, H.S.indexOf('05497') + 1)])].map((s, i) => {
  const l = stopD.B[s] != null ? 'B' : 'S', p = tracks[l].at(stopD[l][s]).clone(), b = el('button', 'st off'); b.append(sign(true)); b.setAttribute('aria-label', name(s)); b.onclick = () => { const q = stations.find(q => q.s === s); q.co ? openTown(q) : openStop(q); }; $('pins').append(b);
  const rank = { '05451': 0, '05467': 0, '05483': 0, '05497': 0, '05473': 1, '05457': 1, '05485': 1, '05471': 2, '05475': 2, '05487': 2, '05463': 2 }[s] ?? 3;
  const n = tracks[l].at(stopD[l][s] + 40); return { s, l, d: stopD[l][s], p: p.clone(), b, rank, yaw: Math.atan2(n.x - p.x, n.z - p.z) };
}).sort((a, b) => a.rank - b.rank), byMe = () => [...stations].sort((a, b) => (b.s === me) - (a.s === me));
// bus stops: a small shelter by the kerb, and a name that shows only up close or along the chosen bus
const stopsB = {}; { const L = []; for (const P of busPat) { const q = decode(BUS.sh[P.sh]); let c = 0, k = 0; P.st.forEach((s, n) => { while (k < q.length - 2 && c + Math.hypot(q[k + 1][0] - q[k][0], q[k + 1][1] - q[k][1]) < P.D[n]) { c += Math.hypot(q[k + 1][0] - q[k][0], q[k + 1][1] - q[k][1]); k++; } if (stopsB[s]) return; const l = Math.hypot(q[k + 1][0] - q[k][0], q[k + 1][1] - q[k][1]) || 1, dx = (q[k + 1][0] - q[k][0]) / l, dz = (q[k + 1][1] - q[k][1]) / l, x = q[k][0] + dx * (P.D[n] - c) - dz * 6.4, z = q[k][1] + dz * (P.D[n] - c) + dx * 6.4, p = new THREE.Vector3(x, 0, z); if (!inMap(p)) return; p.y = world.roadY(x, z); stopsB[s] = { s, l: 'p', d: P.D[n], p, yaw: Math.atan2(dx, dz), b: null }; L.push(stopsB[s]); }); }
  const bx = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), W = [.95, .96, .97], K = [.55, .6, .65], g = mergeColored([[bx(1.5, .1, 3.8, -.3, 2.55, 0), W], [bx(.06, 2, 3.5, -.95, 1.45, 0), [.74, .84, .9]], [bx(.1, 2.55, .1, -.95, 1.27, -1.75), K], [bx(.1, 2.55, .1, -.95, 1.27, 1.75), K], [bx(.42, .08, 2.4, -.65, .5, 0), K], [bx(.07, 2.9, .07, .3, 1.45, 2.5), K], [bx(.06, .55, .5, .3, 2.75, 2.5), [.36, .6, .22]]]), m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }), L.length), X = new THREE.Matrix4(), Q = new THREE.Quaternion(), U = new THREE.Vector3(0, 1, 0), O = new THREE.Vector3(1, 1, 1);
  L.forEach((v, i) => m.setMatrixAt(i, X.compose(v.p, Q.setFromAxisAngle(U, v.yaw), O))); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); stopsB.mesh = m; }
Object.defineProperty(stopsB, 'mesh', { enumerable: false });
const stopsMemo = {}, stopsFor = s => stopsMemo[s] ??= [...new Set(busPat.filter(p => serves(s).has(p.line)).flatMap(p => p.st))].map(k => stopsB[k]).filter(Boolean);
// where the buses of a stop go, the busiest first; nothing where they only arrive
const headMemo = {}, headsOf = s => headMemo[s] ??= (() => { const N = new Map(); for (const k in busSv) for (const t of busSv[k]) { const i = t.s.findIndex(q => q[0] === s); if (i >= 0 && i < t.s.length - 1) { const d = t.dest.replace(BIOL, BIO); N.set(d, (N.get(d) || 0) + 1); } } return [...N].sort((a, b) => b[1] - a[1]).map(v => v[0]); })();
const headTxt = s => { const L = headsOf(s); return L.slice(0, 2).join(', ') + (L.length > 2 ? ` +${L.length - 2}` : ''); };
// one stop alone: touching it on the map leaves you there, with only what calls at it
let only = ''; function openStop(s) {
  if (townOf[s.s] !== me) setMe(townOf[s.s], false); only = s.s; if (goal && !departures(me, clock(), only).some(x => callOf(x.t, goal) > x.i)) setGoal(''); drawOnly(); show('here'); buzz(); if (mode !== 'free') setMode('free'); goMe(1300);
}
function drawOnly() { const b = $('only'), h = only[0] === 'b' ? headTxt(only) : ''; b.hidden = !only; if (only) { b.classList.toggle('bus', only[0] === 'b'); b.querySelector('b').textContent = name(only); b.querySelector('small').textContent = h ? _t('Hacia {0}', h) : _t('Solo esta parada'); } for (const k in cards) { cards[k].b.remove(); delete cards[k]; } }
const allStops = () => { if (!only) return false; only = ''; drawOnly(); return true; }; $('only').querySelector('button').onclick = () => { allStops(); buzz(); draw(); goMe(1300); };
const spot = s => stations.find(q => q.s === s) || stopsB[s] || idsOf(s).map(k => stopsB[k]).find(Boolean);
const scr = new THREE.Vector3();
function project(p, dy) { scr.copy(p); scr.y += dy; scr.project(cam); return scr.z < 1 && Math.abs(scr.x) < 1.1 && Math.abs(scr.y) < 1.1 ? [(scr.x + 1) / 2 * innerWidth, (1 - scr.y) / 2 * innerHeight] : null; }
// moving (turned to where it heads), standing at a platform, no live signal
const STATE = { go: ['M12 19V5M6 11l6-6 6 6', _t('En marcha')], stop: ['M8.5 6v12M15.5 6v12', _t('Parado')], mute: ['M5 5l14 14M12 18.500v.05M8.500 14.500a5 5 0 0 1 3-1.400M5.500 11a9.500 9.500 0 0 1 3-2M12.500 7.900A9.500 9.500 0 0 1 18.500 11', _t('Sin señal')] };
// where it is standing, if it is: its label then says so and the one of the place steps aside
const halted = o => o.w?.stop && !o.far ? o.t.s[o.w.i][0] : '';
function tipOf(o) {
  const on = o.id === sel, m = on ? null : nextEta.get(o.id), w = on ? short((o.t.s[o.w.stop ? o.w.i : o.w.i + 1] || o.t.s[o.w.i])[0]) : o.t.dest.replace(BIOL, BIO), t = m == null || m > 90 ? '' : m < .7 ? _t('ahora') : `${Math.round(m)} min`, at = o.halt = halted(o), k = w + '|' + t + '|' + at; if (o.tk !== k) { o.tk = k; o.pin.classList.toggle('two', !!at); const h = t ? [el('small', '', t)] : []; if (at) { const b = el('span', 'at'); b.append(el('i', '', on ? _t(o.t.bus ? 'En la parada' : 'En la estación') : w), el('b', '', on ? short(at) : _t('En {0}', short(at)))); o.tip.lastChild.replaceChildren(b, ...h); } else o.tip.lastChild.replaceChildren(w, ...h); }
  const g = !on ? 'go' : o.w.stop ? 'stop' : o.mute ? 'mute' : 'go', p = o.tip.querySelector('path'); if (o.tg !== g) { o.tg = g; p.setAttribute('d', STATE[g][0]); p.parentNode.setAttribute('aria-label', STATE[g][1]); }
  p.parentNode.style.transform = g === 'go' ? `rotate(${o.head + Math.PI / 2}rad)` : '';
}
const rankOf = o => o.id === sel ? 0 : nextIds.has(o.id) ? 1 : o.t.bus ? 3 : 2; let tickP = 0; const show2 = () => show('here');
// Every vehicle is a small disc right on top of it, pointing where it goes. It opens into a name only when it matters and
// there is room: first what is coming to your town, with its minutes. Those that crowd together become one disc with a number.
let laidAt = 0, laidKey = '', plan = new Map();
const D = 26, measure = (o, k, el, q) => { const L = o.lab ||= {}; if (L.k !== k) { L.k = k; L.w = 0; } if (!L.w) { const t = el.querySelector(q); L.w = t.scrollWidth; } return L.w; };
function pins() {
  const inTun = mode === 'cab' && live.get(sel)?.tun, so = live.get(sel), nextS = mode === 'cab' && so ? so.t.s[Math.min(so.w.i + (so.w.stop ? 0 : 1), so.t.s.length - 1)][0] : null, track = so?.on && mode !== 'free' && mode !== 'cab', pn = track ? [so.t.s[so.w.i]?.[0], so.t.s[so.w.i + 1]?.[0]] : [], cars = [], marks = [], dist = dist0(), wide = dist > 2600;
  for (const o of [...live.values()].sort((a, b) => rankOf(a) - rankOf(b))) {
    const e = o.pos.distanceTo(cam.position), far = e > (o.far ? 1100 : 1300), up = far ? 1.5 : (o.t.bus ? 3.6 : 5.5) * o.scale + .4, q = o.on && o.vis && !inTun && !(mode === 'cab' && o.id === sel) && project(o.pos, up); o.far = far; o.pin.classList.toggle('on', o.id === sel); if (!q) { o.pin.classList.add('off'); o.open = false; continue; }
    const k = 6 * o.scale * (far ? 4 : 1); scr.set(o.pos.x + Math.sin(o.yaw) * k, o.pos.y + up, o.pos.z + Math.cos(o.yaw) * k).project(cam); o.head = Math.atan2((1 - scr.y) / 2 * innerHeight - q[1], (scr.x + 1) / 2 * innerWidth - q[0]); tipOf(o); cars.push([o, q[0], q[1] - (far ? 0 : (o.id === sel ? 17 : 13) + 10), !far]);
  }
  const addStop = (s, el, q, key) => { const up = el.classList.contains('dot') ? 0 : (el.classList.contains('low') ? s.l === 'p' ? 19 : 21 : 17) * 1.571; marks.push([s, el, q[0], q[1] - up, key, up]); }, near2 = closeBy = dist < (closeBy ? 860 : 800); if (performance.now() - minsAt > 4000 || minsMe !== me + kinds) countDown(clock());
  for (const s of byMe()) {
    const far = s.p.distanceTo(cam.position), mine = s.s === me, q = !(nextS && s.s !== nextS) && !inTun && far < (mine ? 2e5 : [60000, 50000, 42000, 34000][s.rank]) && project(s.p, 1.5); if (!q) { s.b.classList.add('off'); s.open = false; continue; }
    s.b.classList.toggle('dot', wide && !mine); s.b.classList.toggle('me', mine); s.co = null; addStop(s, s.b, q, mine ? 0 : pn.includes(s.s) || nextS ? 1 : 4);
  }
  const route = so?.t.bus && track ? so.t.s : null, order = so?.t.bus || kinds !== 'tren' ? stopsFor(me) : []; if (tickP++ % 10 === 0) order.forEach(s => { s.e = s.p.distanceTo(cam.position); });
  for (const s of order) {
    const mineB = me[0] === 'b' && spot(me) === s, my = townOf[s.s] === me, q = !inTun && mode !== 'cab' && (pn.includes(s.s) ? s.e < 9000 : mineB ? s.e < 60000 : route ? s.e < 1500 && route.some(q => q[0] === s.s) : !so && s.e < (my ? 2600 : 700)) && project(s.p, .8); if (!q) { s.b?.classList.add('off'); s.open = false; continue; }
    if (!s.b) { s.b = el('button', 'st bs off'); { const em = sign(), h = headTxt(s.s), a = el('span', 'hd'); if (h) { a.append(h); em.querySelector('.sb').append(a); s.hd = a; } s.b.append(em); s.b.setAttribute('aria-label', h ? _t('{0}, hacia {1}', name(s.s), h) : name(s.s)); } s.b.onclick = () => openStop(s); $('pins').append(s.b); } s.mineB = mineB; s.b.classList.toggle('me', mineB); s.b.classList.toggle('pick', s.s === only); s.mini = !near2 && !mineB && s.s !== only; s.b.classList.toggle('dot', s.mini); s.b.classList.toggle('mini', s.mini);
    // close enough to tell the two sides of the road apart: each says where it goes
    s.dir = !!s.hd && (near2 || s.s === only); s.b.classList.toggle('dir', s.dir);
    // from further away the stop beside a station is part of it
    const st = !near2 && s.s !== only && marks.find(m => m[0].l !== 'p' && townOf[m[0].s] === townOf[s.s] && Math.hypot(m[2] - q[0], m[3] + m[5] - q[1]) < 46); if (st) { (st[0].co ||= []).push(s.s); s.b.classList.add('off'); s.open = false; continue; }
    addStop(s, s.b, q, mineB || s.s === only ? 0 : pn.includes(s.s) ? 1 : 5);
  }
  for (const [s, b] of marks) { b.classList.toggle('duo', !!s.co); const same = s.l === 'p' && !s.dir ? idsOf(s.s).filter(k => name(k) === name(s.s)) : [s.s]; signText(s, b, s.co ? [same, s.co] : [same], !near2 && s.s !== only); }
  // who is open, closed or grouped is settled five times a second; positions follow every frame
  const now = performance.now(), key = sel + mode + me + kinds + cars.length + marks.length; if (now - laidAt > 200 || key !== laidKey) { laidAt = now; laidKey = key; arrange(cars, marks, wide); }
  const held = new Set(cars.filter(([o]) => o.halt && plan.get(o) > 0).map(([o]) => o.halt));
  for (const [o, x, y] of cars) { const st = plan.get(o) || 0, c = o.pin.classList; c.toggle('off', st === -1); if (st === -1) continue; c.toggle('open', st > 0); c.toggle('left', st === 2); c.toggle('mid', st === 3); o.pin.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; }
  for (const [s, b, x, y, , up] of marks) { const st = held.has(s.s) ? -1 : plan.get(s) ?? -1, c = b.classList; c.toggle('off', st === -1); if (st === -1) continue; c.toggle('open', st > 0); c.toggle('left', st === 2); c.toggle('slim', !!s.slim); b.style.transform = `translate(${x.toFixed(1)}px,${(y + up).toFixed(1)}px)`; }
}
const span = m => { const L = m[0].lab; if (L?.k !== m[0].tk) m[1].classList.remove('slim'); return measure(m[0], m[0].tk, m[1], '.tx') + 16; };
function arrange(cars, marks, wide) {
  const old = plan, boxes = [], next = plan = new Map(), top = mobile.matches ? [innerWidth / 2, 28, innerWidth, 60] : [200, 34, 400, 60], low = mobile.matches ? innerHeight - (parseFloat(document.documentElement.style.getPropertyValue('--sh-h')) || 300) : innerHeight;
  const tall = o => o.halt ? 40 : o.id === sel ? 34 : 28;
  const free = (b, own) => !boxes.some(v => v[4] !== own && Math.abs(v[0] - b[0]) < (v[2] + b[2]) / 2 && Math.abs(v[1] - b[1]) < (v[3] + b[3]) / 2) && b[0] - b[2] / 2 > 4 && b[0] + b[2] / 2 < innerWidth - 4;
  boxes.push([...top, null]);
  // groups: whoever lies under a more important disc joins it
  const G = []; for (const [o, x, y, near] of cars) { const g = o.id !== sel && G.find(g => g.o.id !== sel && Math.hypot(g.x - x, g.y - y) < (g.in.has(o) || o.group === g.o ? 30 : 23)); if (g) { g.L.push(o); next.set(o, -1); o.group = g.o; } else { G.push({ o, x, y, near, L: [o], in: new Set() }); o.group = null; } }
  for (const g of G) { const n = g.L.length; if (g.o.many !== n) { g.o.many = n; g.o.pin.classList.toggle('many', n > 1); g.o.pin.querySelector('.num').textContent = n > 1 ? n : ''; } g.o.crew = g.L; const mix = g.L.some(o => o.t.color !== g.o.t.color); g.o.pin.classList.toggle('mix', mix); boxes.push([g.x, g.y, D + 4, D + 4, g.o]); }
  for (const o of cars) if (!G.some(g => g.o === o[0])) o[0].many = 0;
  const tryOpen = (o, x, y, w, h, mid, ord) => { const was = old.get(o) || 0, pad = was > 0 ? -3 : 5, W1 = w + D + 10; if (mid) { const b = [x, y, W1 + pad, h + pad, o]; if (o.id === sel || free(b, o)) { boxes.push(b); next.set(o, 3); return true; } } for (const side of ord || (was === 2 ? [2, 1] : [1, 2])) { const b = [x + (side === 1 ? 1 : -1) * (W1 / 2 - D / 2), y, W1 + pad, h + pad, o]; if (free(b, o)) { boxes.push(b); next.set(o, side); return true; } } next.set(o, 0); return false; };
  // your town first, then the chosen one, what is coming to you, the stops around it, and the rest while there is room
  const car = g => tryOpen(g.o, g.x, g.y, measure(g.o, g.o.tk, g.o.pin, '.txt'), tall(g.o), g.near && g.L.length === 1);
  for (const m of marks) if (m[0].dir && m[4] > 1 && m[3] < low) boxes.push([m[2], m[3], 22, 22, m[0]]);      // both sides of the road keep their place
  // whoever stands at your stop speaks for it, instead of being covered by its label
  for (const m of marks) if (m[4] === 0) { const g = G.find(g => g.o.halt === m[0].s && g.near && g.L.length === 1); if (g && car(g)) { next.set(m[0], -1); continue; } const w = span(m), W1 = w + 36; m[0].slim = false; const right = m[2] + W1 < innerWidth && !(m[2] - W1 > 0 && marks.some(n => n !== m && n[2] > m[2] && n[2] - m[2] < W1 + 6 && Math.abs(n[3] - m[3]) < (m[0].dir ? 40 : 30)) || m[2] - W1 > 0 && G.some(g => g.x > m[2] + 14 && g.x - m[2] < W1 + 12 && Math.abs(g.y - m[3]) < 32)); next.set(m[0], right ? 1 : 2); boxes.push([m[2] + (right ? 1 : -1) * (W1 / 2 - 16), m[3], W1 + 10, 50, m[0]]); }
  G.sort((a, b) => (nextEta.get(a.o.id) ?? 1e3) - (nextEta.get(b.o.id) ?? 1e3)); for (const g of G) if (g.o.id === sel && !next.has(g.o)) car(g);
  let n = 0; for (const g of G) if (g.o.id !== sel && nextIds.has(g.o.id) && g.L.length === 1 && !next.has(g.o)) { if (n < (wide ? 5 : 9)) n += car(g); else next.set(g.o, 0); }
  const openMark = m => { m[0].slim = false; if (m[0].mini) { const w = span(m) - 10, q = w / 2 - 19, dx = clamp(m[2], w / 2 + 8, innerWidth - w / 2 - 8) - m[2], b = [m[2] + dx, m[3] - 23, w + 6, 32, m[0]]; if (Math.abs(dx) < q && free(b, m[0])) { boxes.push(b); next.set(m[0], 3); m[1].style.setProperty('--dx', dx.toFixed(0) + 'px'); } else next.set(m[0], 0); return; } tryOpen(m[0], m[2], m[3], span(m), m[1].classList.contains('low') ? 44 : 36); }, away = m => { const n = marks.find(n => n !== m && Math.hypot(n[2] - m[2], n[3] - m[3]) < 90); return n && n[2] > m[2] ? [2, 1] : [1, 2]; };
  for (const m of marks) if (m[4] === 1) { boxes.push([m[2], m[3], 24, 24, m[0]]); openMark(m); }
  for (const g of G) if (!next.has(g.o)) { if (g.L.length > 1 || wide) next.set(g.o, 0); else car(g); }
  const seen = new Set(); for (const m of marks) if (m[4] > 1) { const nm = name(m[0].s), dup = !m[0].dir && [...seen].some(v => v[0] === nm && Math.hypot(v[1] - m[2], v[2] - m[3]) < 130); if (dup || m[3] > low || !free([m[2], m[3], 20, 20, m[0]], m[0])) { next.set(m[0], -1); continue; } seen.add([nm, m[2], m[3]]); boxes.push([m[2], m[3], 22, 22, m[0]]); openMark(m); }
  // no room for the name: the minutes alone, on the side away from its neighbour
  for (const m of marks) if (m[4] && next.get(m[0]) === 0) { const k = m[1].querySelectorAll('.mn').length; m[0].slim = !!k && tryOpen(m[0], m[2], m[3], 46 * k + 6, 32, false, away(m)); }
}

// ---------- camera
let tween = null;
const offset = (dist, polar, yaw) => new THREE.Vector3(Math.sin(polar) * Math.sin(yaw), Math.cos(polar), Math.sin(polar) * Math.cos(yaw)).multiplyScalar(dist);
const yawNow = () => Math.atan2(cam.position.x - ctl.target.x, cam.position.z - ctl.target.z);
let flat2 = store.get('plano') === '1', intro = true;      // it opens as a flat map and rises once everything is in place
function fly(p, dist, polar = 1, yaw = yawNow(), ms = 2200) {
  if (flat2 || intro) { polar = .001; yaw = 0; }
  if (typeof p === 'object' && p.isVector3) mode === 'free' || setMode('free');
  const g = typeof p === 'function' ? p : () => p, a = new THREE.Vector3().subVectors(cam.position, ctl.target), d = Math.max(1, a.length()), y0 = Math.atan2(a.x, a.z);
  // far jumps rise first, cross and come down; near ones just glide
  const w0 = d, w1 = Math.max(1, typeof dist === 'number' ? dist : d), far = Math.hypot(ctl.target.x - g().x, ctl.target.z - g().z), R2 = 1.7, R4 = R2 * R2; let path; if (far < Math.max(w0, w1) * .12) { const S = Math.log(w1 / w0) / Math.sqrt(R2); path = { S: Math.abs(S), at: s => [S ? s : s, w0 * (w1 / w0) ** s] }; } else { const b0 = (w1 * w1 - w0 * w0 + R4 * far * far) / (2 * w0 * R2 * far), b1 = (w1 * w1 - w0 * w0 - R4 * far * far) / (2 * w1 * R2 * far), r0 = Math.log(-b0 + Math.sqrt(b0 * b0 + 1)), r1 = Math.log(-b1 + Math.sqrt(b1 * b1 + 1)), k = Math.sqrt(R2), S = (r1 - r0) / k, c0 = Math.cosh(r0); path = { S, at: s => { const v = k * s * S + r0; return [w0 / (R2 * far) * (c0 * Math.tanh(v) - Math.sinh(r0)), w0 * c0 / Math.cosh(v)]; } }; }
  const top = Math.max(...[.3, .4, .5, .6, .7].map(s => path.at(s)[1])) / Math.max(w0, w1), span = clamp(700 + path.S * 620, 900, 3600); tween = { t0: performance.now(), ms: calm || ms <= 1 ? 1 : ms < 1700 ? Math.min(ms, span) : span, q0: ctl.target.clone(), get: g, d1: dist, path, p0: Math.acos(clamp(a.y / d, -1, 1)), p1: polar, lean: clamp((top - 1) * .5, 0, 1), y0, y1: y0 + Math.atan2(Math.sin(yaw - y0), Math.cos(yaw - y0)) };
}
let lookV = 'side';
function setMode(m) { mode = m; if (m !== 'free') intro = false; document.body.classList.toggle('cab', m === 'cab'); document.querySelectorAll('#views button').forEach(b => b.classList.toggle('on', m === b.dataset.v || m === 'follow' && b.dataset.v === lookV)); ctl.enabled = m !== 'cab'; const f = m !== 'free'; ctl.enablePan = !f || flat2; ctl.enableRotate = !flat2; ctl.maxPolarAngle = flat2 ? .001 : 1.5; ctl.zoomToCursor = !f; ctl.minDistance = f ? 24 : 40; ctl.maxDistance = f && m !== 'both' ? 2600 : 62000; ctl.mouseButtons.LEFT = f && !flat2 ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN; ctl.touches.ONE = ctl.touches.TWO = -1; cam.fov = m === 'cab' ? (tall() ? 74 : 60) : 42; cam.updateProjectionMatrix(); }
const last = new THREE.Vector3(), okT = new THREE.Vector3(18500, 80, 8600);
let offY = 0, offX = 0, touch = null;
function shiftView(dt) {                       // keeps the subject in the part of the screen the panels leave free
  const w = innerWidth, h = innerHeight, m = mobile.matches, y = m ? (sheet.offsetHeight - 70) / 2 - (sel ? 44 : 14) : 0, x = m || mode === 'cab' ? 0 : -Math.min(210, w * .16), k = 1 - Math.exp(-dt * 7);
  offY += (y - offY) * k; offX += (x - offX) * k; cam.setViewOffset(w, h, offX, offY, w, h);
}
const tall = () => innerWidth < innerHeight, near = d => tall() ? d * 1.38 : d;
// the station the train is seen against: yours while it is still ahead, otherwise its next stop
function anchor(o) { const i = o.w.stop ? o.w.i : o.w.i + 1, s = o.t.s, ids = idsOf(me), j = s.findIndex((q, k) => k >= i && ids.includes(q[0])); return spot(s[j >= 0 ? j : Math.min(i, s.length - 1)][0]); }
const eye = new THREE.PerspectiveCamera(42, 1, 1, 200000);
function both(o, S) {                          // framing that holds train and station: closer as the train arrives
  const sep = Math.hypot(S.p.x - o.pos.x, S.p.z - o.pos.z), along = sep > 40 ? Math.atan2(o.pos.x - S.p.x, o.pos.z - S.p.z) : o.yaw + Math.PI, t = tall();
  const q = { p: new THREE.Vector3().lerpVectors(o.pos, S.p, .5), d: Math.max(120, sep * 1.6), pol: lerp(1.02, .72, clamp(sep / 5000, 0, 1)), yaw: along + (t ? .22 : .95) };
  const w = innerWidth, h = innerHeight, m = mobile.matches, x0 = m ? 40 : 460, x1 = w - (m ? 40 : 70), y0 = m ? 150 : 110, y1 = m ? h - sheet.offsetHeight - 40 : h - 60, e = 24 * Math.min(o.scale, 1.6), dx = Math.sin(o.yaw) * e, dz = Math.cos(o.yaw) * e;
  const pts = [[o.pos.x + dx, o.pos.y, o.pos.z + dz], [o.pos.x - dx, o.pos.y, o.pos.z - dz], [S.p.x, S.p.y, S.p.z]]; eye.fov = 42; eye.aspect = w / h; eye.setViewOffset(w, h, offX, offY, w, h); eye.updateProjectionMatrix();
  const at = (x, y, z) => { scr.set(x, y, z).project(eye); return [(scr.x + 1) / 2 * w, (1 - scr.y) / 2 * h]; };
  for (let k = 0; k < 6; k++) { eye.position.copy(q.p).add(offset(q.d, q.pol, q.yaw)); eye.lookAt(q.p); eye.updateMatrixWorld(); const [cx, cy] = at(q.p.x, q.p.y, q.p.z); let r = .02; for (const v of pts) { const [X, Y] = at(...v); r = Math.max(r, X > cx ? (X - cx) / Math.max(20, x1 - cx) : (cx - X) / Math.max(20, cx - x0), Y > cy ? (Y - cy) / Math.max(20, y1 - cy) : (cy - Y) / Math.max(20, cy - y0)); } q.d = clamp(q.d * clamp(r, .5, 2), 95, 60000); }
  return q;
}
function look(v) {                             // both | side | top | cab
  const o = live.get(sel); if (!o?.on) return; lookV = v; tween = null; introAt = 0;
  if (v === 'both') { const S = anchor(o); if (!S) return look('side'); setMode('both'); last.copy(o.pos); const q = both(o, S); fly(() => both(o, S).p, q.d, q.pol, q.yaw, 2200); return; }
  if (v === 'cab') { if (flat2) setFlat(false, true); setMode('cab'); if (mobile.matches) setH(1); return; }
  if (mobile.matches && mode === 'cab') { setMode('follow'); setH(1); }
  setMode('follow'); last.copy(o.pos); const far = cam.position.distanceTo(o.pos) > 1500;
  if (v === 'top') fly(() => o.pos, near(o.t.bus ? 190 : 380), .38, o.yaw + Math.PI, far ? 2800 : 1600); else fly(() => o.pos, near(o.t.bus ? 66 : 122), 1.04, o.yaw + (tall() ? .4 : .62), far ? 3600 : 1900);
}
// 2D is a real plan: the view opens into parallel lines as it comes to stand over the map, so nothing leans or hides what is behind
let plan2 = 1; { const own = cam.updateProjectionMatrix; cam.updateProjectionMatrix = function () {
  own.call(this); if (!plan2 || mode === 'cab') return; const k = plan2, d = this.position.distanceTo(ctl.target), v = this.view, h = 2 * d * Math.tan(this.fov * Math.PI / 360), w = this.aspect * h, x = v?.enabled ? 2 * v.offsetX / v.fullWidth : 0, y = v?.enabled ? 2 * v.offsetY / v.fullHeight : 0, n = d - 1500, f = d + 1500, e = this.projectionMatrix.elements;
  const o = [2 / w, 0, 0, 0, 0, 2 / h, 0, 0, 0, 0, -2 / (f - n), 0, -x, y, -(f + n) / (f - n), 1]; for (let i = 0; i < 16; i++) e[i] = e[i] * (1 - k) + o[i] * d * k; this.projectionMatrixInverse.copy(this.projectionMatrix).invert(); }; }
function unfold(dt) { const to = (flat2 || intro) && mode !== 'cab' ? 1 : 0; if (plan2 !== to) plan2 = calm ? to : clamp(plan2 + Math.sign(to - plan2) * dt * 1.1, 0, 1); world.U.uFlat.value = plan2; sun.shadow.intensity = 1 - plan2; }
function setFlat(on, quiet) {
  flat2 = on; store.set('plano', on ? '1' : ''); document.body.classList.toggle('flat', on); $('dbtn').textContent = on ? '3D' : '2D'; $('dbtn').setAttribute('aria-label', on ? _t('Ver el mapa en 3D') : _t('Ver el mapa en 2D')); $('dbtn').title = $('dbtn').getAttribute('aria-label'); if (quiet) return;
  setMode(mode); if (live.get(sel)?.on && mode !== 'free') look(lookV === 'cab' ? 'side' : lookV); else fly(ctl.target.clone(), dist0(), 1, on ? 0 : .5, 1100);
}
$('dbtn').onclick = () => { buzz(); setFlat(!flat2); }; setFlat(flat2, true); setMode(mode);
const dist0 = () => cam.position.distanceTo(ctl.target);
function camera(dt) {
  const o = live.get(sel);
  if (mode === 'cab' && o?.on) {
    const T = tracks[o.t.l], d = o.w.d + o.dir * (o.g.userData.len + 1.1); T.at(d, A); T.at(d + 26 * o.dir, B); cam.position.set(A.x, A.y + (o.t.bus ? 2.3 : 3.05), A.z); cam.lookAt(B.x, B.y + (o.t.bus ? 1.8 : 2.5), B.z); ctl.target.copy(B); return;
  }
  if (mode === 'follow' && o?.on && !tween) { V.subVectors(o.pos, last); ctl.target.add(V); cam.position.add(V); }
  if (o?.on) last.copy(o.pos);
  if (tween) {
    const u = Math.min(1, (performance.now() - tween.t0) / tween.ms), e = u < .5 ? 4 * u * u * u : 1 - (2 - 2 * u) ** 3 / 2, w = tween, [k, d] = u === 1 ? [1, w.d1] : w.path.at(e), turn = e * e * (3 - 2 * e), pol = lerp(w.p0, w.p1, turn), hump = Math.sin(e * Math.PI) ** 2 * w.lean;
    ctl.target.lerpVectors(w.q0, w.get(), clamp(k, 0, 1)); cam.position.copy(ctl.target).add(offset(d, lerp(pol, Math.min(pol, .42), hump), lerp(w.y0, w.y1, turn))); if (u === 1) tween = null;
  } else if (mode === 'both' && o?.on) {
    const S = anchor(o); if (!S) setMode('follow'); else { const q = both(o, S), k = 1 - Math.exp(-dt * 1.6); if (flat2) { q.pol = .001; q.yaw = 0; } V.subVectors(cam.position, ctl.target); const l = V.length(), pol = Math.acos(clamp(V.y / l, -1, 1)), y = Math.atan2(V.x, V.z), dy = Math.atan2(Math.sin(q.yaw - y), Math.cos(q.yaw - y)); ctl.target.lerp(q.p, k); cam.position.copy(ctl.target).add(offset(l * (q.d / l) ** k, pol + (q.pol - pol) * k, y + dy * k)); }
  }
  if (mode === 'free' && !tween) { if (world.zone(ctl.target.x, ctl.target.z) > .3) okT.copy(ctl.target); else { V.subVectors(okT, ctl.target); V.y = 0; ctl.target.add(V); cam.position.add(V); } const g = world.h(ctl.target.x, ctl.target.z); { const e = (g - ctl.target.y) * .1; ctl.target.y += e; cam.position.y += e; } }
  if (!tween && digR > 5 && (mode === 'follow' || mode === 'both')) { V.subVectors(cam.position, ctl.target); const l = V.length(), p = Math.acos(clamp(V.y / l, -1, 1)); if (p > .66) cam.position.copy(ctl.target).add(offset(l, p - (p - .66) * Math.min(1, dt * 2), Math.atan2(V.x, V.z))); }
  if (!tween) { touch?.tick(dt); ctl.update(); }
  const H0 = world.hole, inPit = digR > 5 && Math.hypot(cam.position.x - H0.x, cam.position.z - H0.z) < H0.top * .9, g = inPit ? H0.y + 14 : world.h(cam.position.x, cam.position.z) + 2.5; if (cam.position.y < g) cam.position.y = g; cam.lookAt(ctl.target);
}

// ---------- panel
const sheet = $('sheet'); let tab = 'here', still = null, showPast = false, me = store.get('estacion'), chosen = !!townOf[me]; me = chosen ? townOf[me] : '05451';
const buzz = () => { try { navigator.vibrate?.(8); } catch { } };
const TABS = ['here', 'dep', 'full', 'run', 'set'], enter = p => { p.classList.add('enter'); clearTimeout(p.tm); p.tm = setTimeout(() => p.classList.remove('enter'), 900); }, fresh = p => { enter(p); p.classList.remove('still'); setTimeout(() => p.classList.add('still'), 700); };
function show(t) {
  tab = t; document.querySelector('nav').style.setProperty('--i', TABS.indexOf(t)); document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-selected', b.dataset.t === t));
  for (const k of TABS) $('p-' + k).hidden = k !== t; fresh($('p-' + t)); sheet.classList.toggle('wide', t === 'full' && fullView); if (mobile.matches) setH(t === 'full' ? 2 : 1); draw(); if (t === 'run') readNews();
  if (t === 'full') requestAnimationFrame(() => { const n = document.querySelector('tr.my td.nx') || document.querySelector('td.nx'), h = $('tt').querySelector('tbody th'); if (n) $('tt').scrollLeft = n.offsetLeft - h.offsetWidth - 60; });
}
function view(detail) { $('list').style.display = detail ? 'none' : 'contents'; $('detail').style.display = detail ? 'contents' : 'none'; $('detail').hidden = !detail; sheet.classList.toggle('wide', !detail && tab === 'full' && fullView); if (mobile.matches && (detail || tab !== 'full')) setH(1); if (detail) enter($('detail')); else fresh($('p-' + tab)); }
let introAt = 0;                                 // when the opening view hands over to the close one
function select(id, v) { if (FEED && Date.now() - asked > 2500) poll(); const o = live.get(id); still = null; sel = id; busRoute(o?.t.bus ? o.t : null); view(true); buzz(); if (o?.on) { look(v || 'side'); } drawDetail(); $('detail').querySelector('.pane').scrollTop = 0; }
function deselect() { sel = still = null; busRoute(null); if (mode !== 'free') setMode('free'); view(false); draw(); }
const badge = t => { const b = el('span', 'bd'); b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#k-${t.bus ? 'bus' : 'tren'}"/></svg>`; b.append(t.badge); return b; };
const eta = m => { if (m < .7) return _t('ahora'); m = Math.round(m); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h` + (m % 60 ? ` ${m % 60} min` : ""); };
const lateTxt = o => o?.mute && !o.gps ? _t('sin señal') : !o?.gps ? '' : o.rep >= 1 ? `+${o.rep} min` : _t('puntual');
// one look for every state: late, on time, cancelled, no signal
const tagOf = o => { const x = lateTxt(o); return x ? el('span', 'tag ' + (o.mute && !o.gps ? 'mute' : o.rep >= 1 ? 'late' : 'ok'), x) : ''; }, cancelTag = () => el('span', 'tag gone', _t('cancelado'));
function row(t, title, sub, right, rsub, cb, past) {
  const b = el('button', 'row' + (past ? ' past' : '')); b.style.setProperty('--k', t.color); const a = el('span'), r = el('span', 'r'); a.append(el('strong', '', title), el('em', '', sub)); { const m = el('em'); m.append(rsub); r.append(right, m); } b.append(badge(t), a, r); b.onclick = cb; return b;
}
function status(o) {
  if (o.t.bus && !o.on) return _t('Ahora está fuera del mapa'); if (o.w.d == null) return _t('Fuera del mapa, en Cantabria'); const s = o.t.s;
  if (o.m < s[0][2]) return _t('Sale de {0}', name(s[0][0])); if (o.w.i === s.length - 1) return _t('En {0}', name(s.at(-1)[0])); return o.tun ? _t('En un túnel') : o.w.stop ? _t('Parado en {0}', name(s[o.w.i][0])) : _t('Próxima: {0}', name(s[o.w.i + 1][0]));
}
const open = (t, d) => { const id = t.n + d; if (live.has(id)) select(id); else { sel = null; still = [t, d]; if (mode !== 'free') setMode('free'); view(true); drawDetail(); } };
const outward = t => { const L = t.l === 'B' ? H.B : H.S; return L.indexOf(t.s.at(-1)[0]) > L.indexOf(t.s[0][0]); };
// next departures from a station, soonest first, corrected with the live delay when there is one
// the real position rules: one that runs early and has already gone by is not a departure any more
// an early one is taken at its word when it is near, and less and less further on, where it may wait for its time
const drift = (late, at, now) => late >= 0 ? late : late * clamp((45 - (at + late - now)) / 30, 0, 1);
const hasPassed = (L, i) => !!L?.gps && L.w && (L.w.i > i || L.w.i === i && !L.w.stop);
function departures(s, c, at) {
  const o = []; for (const d of [c.day, days[days.indexOf(c.day) + 1]]) if (d) for (const t of [...trainsOn(d), ...busesOn(d)]) {
    const i = at ? t.s.findIndex(q => q[0] === at) : callOf(t, s); if (i < 0 || i === t.s.length - 1) continue; const L = live.get(t.n + d); if (hasPassed(L, i)) continue; const late = L?.gps ? drift(L.late, t.s[i][2], L.m0) : d === c.day ? rt.get(t.n) || 0 : 0, m = t.s[i][2] + (d === c.day ? 0 : 1440) + (L?.gps ? late : Math.max(0, late)); if (m > c.min - .35) o.push({ late: t.bus ? m - (d === c.day ? 0 : 1440) - off(t, i) : late, gone: d === c.day && gone.has(t.n), t, d, i, in: m - c.min, at: off(t, i), L, tomorrow: d !== c.day });
  }
  return o.sort((a, b) => a.in - b.in);
}
// town where a service starts; a couple of them are better known by their village
const fromOf = t => { const n = townName(t.s[0][0]); return inLang({ Aiara: 'Respaldiza', Barakaldo: 'Cruces' }[n] || n); };
const SPAN = 30, cards = {}; const nextEta = new Map(); let nextIds = new Set();      // SPAN: minutes drawn on each bar
let walk = clamp(+(store.get('pie') || 0), 0, 45);
// where you are heading, if you say so: only what takes you there directly stays on the list
// where you go, and how many times you have asked for each place
let goal = '', goals = {}; try { const v = JSON.parse(store.get('destinos')); if (Array.isArray(v)) v.forEach((k, i) => { goals[k] = 1 - i / 100; }); else goals = v || {}; for (const k in goals) if (!towns.has(k)) delete goals[k]; } catch { }
const arrives = (x, j) => x.t.s[j][1] + (x.L?.gps ? Math.round(drift(x.L.late, x.t.s[j][1], x.L.m0)) : x.t.bus ? 0 : Math.max(0, Math.round(x.late)));
let reachMemo = {}; function reach(s) { const d = today0(), k = s + d; if (reachMemo[k]) return reachMemo[k]; const n = new Map(); for (const t of [...trainsOn(d), ...busesOn(d)]) { const i = callOf(t, s); if (i >= 0) for (const q of new Set(t.s.slice(i + 1).map(q => townOf[q[0]]))) if (q && q !== s) n.set(q, (n.get(q) || 0) + 1); } return reachMemo[k] = n; }
// the trips you ask for, with their hour: what repeats at this time of day comes ready
let trips = []; try { trips = JSON.parse(store.get('viajes')) || []; } catch { } trips = trips.filter(v => towns.has(v[0]) && towns.has(v[1])).slice(-150);
const nowTrip = () => { const d = new Date(nowMs()), g = +new Intl.DateTimeFormat('en', { timeZone: 'Europe/Madrid', hour: 'numeric', hour12: false }).format(d) % 24 * 60 + d.getMinutes(), w = /Sat|Sun/.test(new Intl.DateTimeFormat('en', { timeZone: 'Europe/Madrid', weekday: 'short' }).format(d)); return [+w, g, Math.floor(d / 864e5)]; };
function learnTrip() { const [w, m, d] = nowTrip(); if (!goal || trips.some(v => v[0] === me && v[1] === goal && v[4] === d && Math.abs(v[3] - m) < 180)) return; trips.push([me, goal, w, m, d]); store.set('viajes', JSON.stringify(trips)); }
function usualTrip() {
  const [w, m] = nowTrip(), T = new Map(), add = (k, d) => T.set(k, (T.get(k) || new Set()).add(d)); for (const v of trips) { if (v[2] !== w) continue; const e = Math.abs(v[3] - m); if (Math.min(e, 1440 - e) <= 120) add(v[0] + '|' + v[1], v[4]); else if (v[3] < 780 && m > 780) add(v[1] + '|' + v[0], v[4]); }   // and what you did in the morning, back in the afternoon
  return [...T].map(([k, s]) => [k.split('|'), s.size]).filter(([k, n]) => n > 1 && (k[0] === me || !youHere() && !auto)).sort((a, b) => b[1] - a[1])[0]?.[0];
}
function ready() { if (goal || only || sel || still || tab !== 'here') return; const u = usualTrip(); if (!u) return; if (u[0] !== me) setMe(u[0], true, false); setGoal(u[1], true); $('why').textContent = _t('Tu trayecto de siempre a esta hora'); $('why').hidden = false; }
let learnT = 0; function setGoal(k, usual) { goal = k && k !== me ? k : ''; clearTimeout(learnT); $('why').hidden = true; if (goal && !usual) learnT = setTimeout(learnTrip, 5000); if (goal && !usual) { goals[goal] = Math.floor(goals[goal] || 0) + 1 + Date.now() / 1e14; store.set('destinos', JSON.stringify(goals)); } $('goal').value = goal; for (const k in cards) { cards[k].b.remove(); delete cards[k]; } $('board').replaceChildren(); enter($('p-here')); if (!usual) buzz(); drawGoal(); draw(); }
function drawGoal() {
  const R = reach(me), L = [...new Set([...Object.keys(goals).sort((a, b) => goals[b] - goals[a]), ...[...R].sort((a, b) => b[1] - a[1]).map(v => v[0]).filter(k => k === '05451' || k === '05483' || k === '05475')])].filter(k => k !== me && k !== goal && (R.has(k) || goals[k])).slice(0, 2); $('board').classList.toggle('to', !!goal);
  $('goalx').hidden = !goal; $('chips').hidden = !!goal || !L.length; $('chips').replaceChildren(...L.map(k => { const b = el('button', '', townName(k)); b.type = 'button'; b.onclick = () => setGoal(k); return b; })); labels();
}
function board(c) {
  // trains and buses in one list, whatever reaches your town first on top
  const L0 = departures(me, c, only).filter(x => (only || kindOn(x.t)) && (!goal || callOf(x.t, goal) > x.i)), B = $('board'), G = new Map(); nextIds = new Set(); nextEta.clear(); for (const x of L0) { const k = x.t.bus ? x.t.badge + x.t.dest : outward(x.t) ? x.t.l : 'i'; if (!G.has(k)) G.set(k, []); G.get(k).push(x); }
  const today1 = L0.some(x => !x.gone && !x.tomorrow), keys = [...G.keys()].map(k => [k, G.get(k)[0]]).filter(([, x]) => x && (!today1 || !x.tomorrow || !x.t.bus)).sort((a, b) => a[1].in - b[1].in).slice(0, 10).map(v => v[0]);
  for (const k in cards) if (!keys.includes(k)) { cards[k].b.remove(); delete cards[k]; }
  let prevCard = null; for (const k of keys) {
    const A0 = G.get(k), D = A0.filter(y => !y.gone && y !== A0[0]), x = A0[0], lost = A0.filter(q => q.gone && q.in < 180); let e = cards[k];
        if (!e || e.id !== x.t.n + x.d + me) {
      const b = el('button', 'card'); b.innerHTML = '<div class="m"><span class="bd"></span><span class="dn"><strong></strong><em></em></span><span class="big"></span></div><div class="way"><u></u><b></b></div><div class="ends"><span class="w"></span><span class="clk"></span></div><div class="then"></div>';
      const n = { id: x.t.n + x.d + me, b, q: s => b.querySelector(s) }; e ? e.b.replaceWith(b) : prevCard ? prevCard.after(b) : B.prepend(b); e = cards[k] = n; b.onclick = () => open(x.t, x.d);
      b.style.setProperty('--k', x.t.color); n.q('.bd').replaceWith(badge(x.t)); { const from = fromOf(x.t), to = x.t.dest.replace(BIOL, BIO); n.q('strong').replaceChildren(...(from && from !== to ? [el('i', '', from + ' – ')] : []), to); if (watchOf(x.t)) n.q('strong').insertAdjacentHTML('beforeend', '<svg class="bl" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.250a6 6 0 0 0-6 6v3.900L4.400 16.200a.9.9 0 0 0 .8 1.300h13.600a.9.9 0 0 0 .8-1.300L18 13.150V9.250a6 6 0 0 0-6-6zM9.900 20.500a2.400 2.400 0 0 0 4.200 0"/></svg>'); }
      const w = n.q('.way'); n.t = n.q('.way b'); n.dots = []; for (let i = 0; i < x.i; i++) { const m = x.t.s[x.i][2] - x.t.s[i][2]; if (m > SPAN) continue; const p = el('i'); p.style.left = (1 - m / SPAN) * 100 + '%'; w.append(p); n.dots.push([1 - m / SPAN, p]); }
    }
    if (prevCard ? prevCard.nextElementSibling !== e.b : B.firstElementChild !== e.b) prevCard ? prevCard.after(e.b) : B.prepend(e.b);
    prevCard = e.b; if (x.L) { nextIds.add(x.t.n + x.d); nextEta.set(x.t.n + x.d, x.in); }
    const guess = x.t.bus && !x.L?.gps && !x.gone, clk = e.q('.clk'), dl = Math.round(x.late), fin = goal ? _t('Llega a {0} a las {1}', townName(goal), hm(arrives(x, callOf(x.t, goal)))) : _t('Llega a las {0}', hm(arrives(x, x.t.s.length - 1))); if (e.fin !== fin) { e.fin = fin; e.q('.dn em').textContent = fin; } const far = x.tomorrow || x.in > 600; clk.className = 'clk';
    if (far) clk.textContent = x.tomorrow ? _t('mañana') : ''; else if ((gpsAt || x.t.bus) && Math.abs(dl) >= (x.t.bus ? 2 : 1)) clk.replaceChildren(el('s', '', hm(x.at)), el('b', guess ? '' : dl > 0 ? 'late' : 'ontime', (guess ? '~' : '') + hm(x.at + dl))); else { clk.textContent = hm(x.at); if (x.L?.gps) clk.classList.add('ontime'); }
    const big = e.q('.big'), go = x.in < .7; big.className = 'big' + (go ? ' go' : ''); e.b.classList.toggle('gone', x.gone); if (x.gone) { if (!big.querySelector('.tag')) big.replaceChildren(cancelTag()); clk.replaceChildren(el('s', '', hm(x.at))); } else if (go) big.textContent = x.L?.w?.stop && x.L.w.i === x.i ? x.t.bus ? _t('En la parada') : _t('En la vía') : x.t.bus && !x.L?.gps ? _t('Sin señal') : _t('Llegando'); else if (x.in < 59.5) big.replaceChildren((guess ? '~' : '') + Math.round(x.in), el('small', '', 'min')); else if (x.tomorrow || x.in > 600) big.textContent = hm(x.at); else big.replaceChildren(String(Math.floor(Math.round(x.in) / 60)), el('small', '', 'h '), String(Math.round(x.in) % 60).padStart(2, '0'), el('small', '', 'min'));
    const o = x.L, live1 = o && o.m >= x.t.s[0][2], left = live1 ? x.i - (o.w.stop ? o.w.i : o.w.i + 1) : 0;
    const at = x.t.bus ? name(x.t.s[x.i][0]) : ''; e.q('.w').textContent = x.t.bus ? o?.mute ? _t('{0}. Sin señal, hora aproximada', at) : o?.gps && o.w.stop && o.w.i === 0 ? _t('{0}. Aún no ha salido de {1}', at, short(x.t.s[0][0])) : live1 && left > 0 ? _t(left === 1 ? '{0}, a 1 parada' : '{0}, a {1} paradas', at, left) : at : !live1 ? _t('Sale a las {0}', hm(x.t.s[0][2])) : left <= 0 ? (o.w.stop ? _t('Parado en la estación') : x.in > 1.5 ? _t('La tuya es la próxima') : _t('Entrando en la estación')) : o.mute ? _t('Sin señal, va según horario') : _t(left === 1 ? 'A 1 parada · {0}' : 'A {1} paradas · {0}', short(x.t.s[o.w.i][0]), left);
    const u = live1 ? clamp(1 - x.in / SPAN, 0, 1) : 0; e.t.style.left = `calc(${u * 100}% - ${u * 7}px)`; e.t.hidden = !live1 || x.in > SPAN; e.q('.way u').style.width = u * 100 + '%'; e.q('.way').hidden = x.i === 0; for (const [p, d] of e.dots) d.classList.toggle('ok', p <= u + .004);
    // when to set off, if you told how far you live
    { const g = e.leave ||= e.b.appendChild(el('span', 'leave')), ft = onFoot(x.t.s[x.i][0]), m = Math.floor(x.in - ft); g.hidden = !ft || x.gone || x.tomorrow || x.in > 90 || x.in < .7; if (!g.hidden) { const s = m >= 1 ? _t('Sal en {0} min', m) : m >= -1 ? _t('Sal ya') : _t('No llegas'); if (g.textContent !== s) { g.textContent = s; g.className = 'leave' + (m >= 1 ? '' : m >= -1 ? ' now' : ' no'); } } }
    // what comes after, with the cancelled ones struck out where they would have been
    const th = e.q('.then'), A = A0.filter(y => y !== x && y.tomorrow === x.tomorrow && (!y.gone || y.in < 240)).slice(0, 4), T1 = A.some(y => !y.gone) ? null : D.find(y => y.tomorrow), k2 = A.map(y => y.at + '/' + y.gone + Math.round(y.late)) + '|' + T1?.at + x.tomorrow;
    if (th.dataset.k !== k2) { th.dataset.k = k2; const it = y => y.gone ? el('s', 'cx', hm(y.at)) : el('b', y.late > .9 && y.L?.gps ? 'late' : '', hm(y.at + (y.t.bus ? Math.round(y.late) : Math.max(0, Math.round(y.late))))); th.replaceChildren(...(A.length ? [el('span', '', _t('Después')), ...A.slice(0, 3).map(it)] : T1 ? [el('span', '', _t('Último de hoy. Mañana')), el('b', '', hm(T1.at))] : [])); }
  }
  // the one that gets there first is not always the one that leaves first
  { const T = goal ? keys.map(k => [k, G.get(k)[0]]).filter(([, x]) => !x.gone && !x.tomorrow && x.in < 90).map(([k, x]) => [k, arrives(x, callOf(x.t, goal))]).sort((a, b) => a[1] - b[1]) : [], best = T.length > 1 && T[0][0] !== keys[0] && T[1][1] - T[0][1] >= 2 ? T[0][0] : null; for (const k of keys) { const e = cards[k]; e.b.classList.toggle('first', k === best); if (k === best) e.q('.dn em').dataset.t = _t('Llega antes'); } }
  if (!L0.length && goal && !B.querySelector('.empty')) { const b = el('button', 'line-b', _t('Ver cómo ir con un cambio')); b.onclick = () => { $('from').value = me; $('to').value = goal; show('dep'); }; const p = el('div', 'empty'); p.append(el('p', '', _t('No hay ninguno directo de {0} a {1}.', townName(me), townName(goal))), b); B.append(p); }
  else if (!L0.length && !B.querySelector('.empty')) B.append(el('p', 'empty', _t('No hay más salidas en el horario cargado.'))); else if (L0.length) B.querySelector('.empty')?.remove();
}
// the next two days at your stop, kept so that the list is there the instant the app is opened (see the script in the page)
let keptAt = 0; function keepNext(c) {
  const k = me + kinds + lang; if (goal || Date.now() - keptAt < 9e4 && keepNext.k === k) return; keptAt = Date.now(); keepNext.k = k; const G = new Map(), t0 = Date.now() - c.min * 6e4, i0 = days.indexOf(c.day);
  for (let n = 0; n < 3; n++) { const d = days[i0 + n]; if (d) for (const t of [...trainsOn(d), ...busesOn(d)]) { if (!kindOn(t)) continue; const i = callOf(t, me); if (i < 0 || i === t.s.length - 1) continue; const g = t.bus ? t.badge + t.dest : outward(t) ? t.l : 'i', m = t.s[i][2] + n * 1440; if (m < c.min - 1) continue; if (!G.has(g)) G.set(g, []); G.get(g).push([Math.round(t0 / 6e4 + m), t.bus ? 'bus' : t.l === 'B' ? 'c4' : 'c5', t.badge, t.dest.replace(BIOL, BIO), t.bus ? '' : t.n, hm(off(t, i))]); } }
  store.set('salidas', JSON.stringify({ n: townName(me), k: lang, g: [...G.values()].map(L => L.sort((a, b) => a[0] - b[0]).slice(0, 60)) }));
}
function draw() {
  labels();
  const c = clock();
  if (tab === 'here' || !nextIds.size) board(c);
  if (tab === 'run') drawWatches(c); else keepNext(c);
  if (tab === 'dep') drawDeps(c);
  if (tab === 'full') drawTable(c);
}
function nextTrain(c) { const a = trainsOn(c.day).find(t => t.s[0][2] > c.min); if (a) return [a, _t('hoy')]; const d = days[days.indexOf(c.day) + 1]; return d ? [trainsOn(d)[0], _t('mañana')] : null; }
const legs = (f, t, d) => { const L = []; for (const x of [...trainsOn(d), ...busesOn(d)]) { if (!kindOn(x)) continue; const i = callOf(x, f), j = callOf(x, t); if (i >= 0 && j > i) L.push([x, x.s[i][2], x.s[j][1]]); } return L.sort((a, b) => a[1] - b[1]); };
// with one change: for each departure, the second leg that gets there first, leaving at least 3 minutes to change
const xfer = new Map();
function transfers(f, t, d) {
  const key = [f, t, d, kinds, [...gone].length].join(), hit = xfer.get(key); if (hit) return hit;
  const T = [...trainsOn(d), ...busesOn(d)].filter(x => kindOn(x) && !isGone(x, d)), into = new Map(), R = [];
  for (const y of T) { const j = callOf(y, t); for (let i = 0; i < j; i++) { const k = townOf[y.s[i][0]]; if (k !== t) (into.get(k) || into.set(k, []).get(k)).push([y.s[i][2], y.s[j][1], y]); } }
  for (const v of into.values()) v.sort((a, b) => a[0] - b[0]);
  for (const x of T) { const i = callOf(x, f); if (i < 0) continue; let best = null; for (let k = i + 1; k < x.s.length; k++) { const at = townOf[x.s[k][0]], arr = x.s[k][1]; if (at === f) continue; for (const [dep, b, y] of into.get(at) || []) { if (dep < arr + 3) continue; if (dep > arr + 75) break; if (y !== x && (!best || b < best.b)) best = { x, y, at, a: x.s[i][2], b, wait: dep - arr }; } } if (best) R.push(best); }
  R.sort((a, b) => a.a - b.a || b.b - a.b); let last = 1e9; const o = R.reverse().filter(q => q.b < last && (last = q.b, true)).reverse(); if (xfer.size > 20) xfer.clear(); xfer.set(key, o); return o;
}
function drawDeps(c) {
  drawFavs(c);
  const f = $('from').value, t = $('to').value, d = $('day').value, today = d === c.day, L = [];
  L.push(...legs(f, t, d));
  L.sort((a, b) => a[1] - b[1]); const out = document.createDocumentFragment(), old = today ? L.filter(([x, a]) => a + Math.max(0, lateOf(x, d)) < c.min || hasPassed(live.get(x.n + d), callOf(x, f))) : [];
  const more = old.length ? el('button', 'more', showPast ? _t('Ocultar los que ya han salido') : _t('Ver {0} que ya han salido', old.length)) : null; if (more) { more.onclick = () => { showPast = !showPast; draw(); }; if (showPast) out.append(more); }
  for (const [x, a, b] of L) { const past = today && (a + Math.max(0, lateOf(x, d)) < c.min || hasPassed(live.get(x.n + d), callOf(x, f))); if (past && !showPast) continue; const off = today && gone.has(x.n), dl = today ? Math.max(0, Math.round(lateOf(x, d))) : 0, r = row(x, `${hm(a + dl)} → ${hm(b + dl)}`, x.dest, off ? '' : today && !past ? eta(a + dl - c.min) : `${Math.round(b - a)} min`, off ? cancelTag() : dl && !past ? el('span', 'tag late', `+${dl} min`) : today && !past ? _t('{0} min de viaje', Math.round(b - a)) : _t('de viaje'), () => open(x, d), past); if (off) r.classList.add('gone'); out.append(r); }
  if (!L.length && f !== t) {
    const X = transfers(f, t, d).filter(q => !today || q.a >= c.min); if (X.length) out.append(el('p', 'hint', _t('No hay directo. Con un cambio:')));
    for (const q of X.slice(0, 12)) { const r = row(q.x, `${hm(q.a)} → ${hm(q.b)}`, _t('Cambio en {0}, {1} min', townName(q.at), Math.round(q.wait)), today ? eta(q.a - c.min) : `${Math.round(q.b - q.a)} min`, today ? `${Math.round(q.b - q.a)} min` : _t('de viaje'), () => open(q.x, d)), g = el('span', 'two'), b2 = badge(q.y); b2.style.setProperty('--k', q.y.color); r.firstChild.replaceWith(g); g.append(badge(q.x), b2); out.append(r); }
    if (!X.length) out.append(el('p', 'empty', today ? _t('Hoy ya no queda ninguno. Elige otro día.') : _t('Ese día no hay forma de ir, ni con un cambio.')));
  }
  if (f === t) out.append(el('p', 'empty', _t('Elige dos sitios distintos.')));
  else if (L.length && today && old.length === L.length && !showPast) out.append(el('p', 'empty', _t('Hoy ya no queda ninguno. Elige otro día.')));
  if (more && !showPast) out.append(more); $('deps').replaceChildren(out);
}
// a stop's timetable the way it hangs on the post: one row per hour, minutes in a line
let fullView = store.get('tabla') === '1';
function drawHours(c) {
  const v = $('dir').value, d = $('day2').value, today = d === c.day, bus = v.startsWith('b:'), [, line, dest] = v.split(':'), [l, r] = v, S = l === 'B' ? H.B : H.S, ord = r === '1' ? [...S].reverse() : S;
  const T = bus ? busesOn(d).filter(t => t.badge === line && t.dest === dest) : trainsOn(d).filter(t => t.l === l && ord.indexOf(t.s.at(-1)[0]) > ord.indexOf(t.s[0][0])), mine = T.some(t => { const i = callOf(t, me); return i >= 0 && i < t.s.length - 1; });
  const L = T.map(t => [t, mine ? callOf(t, me) : 0]).filter(([t, i]) => i >= 0 && i < t.s.length - 1).map(([t, i]) => ({ t, i, m: off(t, i), e: t.s[i][2], late: today ? Math.max(0, Math.round(lateOf(t, d))) : 0 })).sort((a, b) => a.m - b.m), out = document.createDocumentFragment();
  if (!L.length) { $('tt').replaceChildren(el('p', 'empty', _t(bus ? 'Ese día no hay buses en este sentido.' : 'Ese día no hay trenes en este sentido.'))); return; }
  const passed = x => today && (x.e + x.late < c.min || hasPassed(live.get(x.t.n + d), x.i)), nx = today ? L.find(x => !passed(x) && !isGone(x.t, d)) : null;
  { const h = el('p', 'hw'); h.append(el('strong', '', _t('Salidas de {0}', mine ? townName(me) : name(L[0].t.s[0][0]))), el('span', '', _t('Primero {0}, último {1}', hm(L[0].m), hm(L.at(-1).m)))); out.append(h); }
  const g = new Map(); for (const x of L) { const k = Math.floor(x.m / 60); if (!g.has(k)) g.set(k, []); g.get(k).push(x); } const box = el('div', 'hrs'); box.style.setProperty('--k', L[0].t.color);
  { const old = L.filter(passed).length; if (old) { const b = el('button', 'more', showPast ? _t('Ocultar los que ya han salido') : _t('Ver {0} que ya han salido', old)); b.onclick = () => { showPast = !showPast; draw(); }; box.append(b); } if (old === L.length && !showPast) box.append(el('p', 'empty', _t('Hoy ya no queda ninguno. Elige otro día.'))); }
  // the hours whole, in three parts of the day
  let part = '', grid; for (const x of [...g.values()].flat()) { if (!showPast && passed(x)) continue; const h = x.m / 60, q = h < 14 ? _t('Mañana') : h < 21 ? _t('Tarde') : _t('Noche'); if (q !== part) { part = q; box.append(el('h4', '', q), grid = el('div', 'hg')); }
    const cx = isGone(x.t, d), b = el('button', (x === nx ? 'nx' : passed(x) ? 'past' : '') + (cx ? ' cx' : ''), hm(x.m)); if (x.late && !passed(x) && !cx) b.append(el('sup', '', '+' + x.late)); b.setAttribute('aria-label', hm(x.m) + (cx ? ', ' + _t('cancelado') : '')); b.onclick = () => open(x.t, d); grid.append(b); }
  out.append(box); const y = $('tt').scrollTop; $('tt').replaceChildren(out); $('tt').scrollTop = y;
}
function drawBusTable(c) {
  const [, line, dest] = $('dir').value.split(':'), d = $('day2').value, T = busesOn(d).filter(t => t.badge === line && t.dest === dest), order = []; for (const p of [...new Set(T.map(t => t.p))].sort((a, b) => busPat[b].st.length - busPat[a].st.length)) { let at = -1; for (const s of busPat[p].st) { const k = order.indexOf(s); if (k >= 0) at = k; else order.splice(++at, 0, s); } }
  if (!T.length) { $('tt').replaceChildren(el('p', 'empty', _t('Ese día no hay buses en este sentido.'))); return; }
  const tb = el('table'), bd = el('tbody'), ids = idsOf(me); for (const s of order) { const tr = el('tr', ids.includes(s) ? 'my' : ''), h = el('th', '', name(s)); h.scope = 'row'; tr.append(h); let nx = d !== c.day; for (const t of T) { const i = busPat[t.p].st.indexOf(s), m = i < 0 ? null : off(t, i), td = el('td', m == null ? 'no' : '', m == null ? '·' : hm(m)); if (!nx && m != null && t.s[i][2] + Math.max(0, lateOf(t, d)) >= c.min) { td.className = 'nx'; nx = true; } tr.append(td); } bd.append(tr); }
  tb.append(bd); const x = $('tt').scrollLeft, y = $('tt').scrollTop; $('tt').replaceChildren(tb); $('tt').scrollLeft = x; $('tt').scrollTop = y;
}
function drawTable(c) {
  linePick(); $('ways').querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-selected', fullView === !!i)); $('ways').style.setProperty('--i', +fullView); $('tt').classList.toggle('grid', fullView); $('sheet').classList.toggle('wide', fullView && tab === 'full'); if (!fullView) return drawHours(c);
  if ($('dir').value.startsWith('b:')) return drawBusTable(c); const [l, r] = $('dir').value, d = $('day2').value, S = l === 'B' ? H.B : H.S, order = r === '1' ? [...S].reverse() : S, T = trainsOn(d).filter(t => t.l === l && order.indexOf(t.s.at(-1)[0]) > order.indexOf(t.s[0][0]));
  const ids = idsOf(me), R = order.map(s => [s, T.map(t => t.s.find(q => q[0] === s)?.[2])]).filter(v => v[1].some(q => q != null)), key = t => (t.s.find(x => x[0] === (l === 'B' ? '05467' : '05484')) || t.s[0])[2], ix = T.map((t, i) => i).sort((a, b) => key(T[a]) - key(T[b]));
  const tb = el('table'), th = el('thead'), hr = el('tr'); hr.append(el('th', '', _t('Estación'))); ix.forEach(i => hr.append(el('th', isGone(T[i], d) ? 'cx' : '', T[i].n))); th.append(hr); const bd = el('tbody');
  for (const [s, v] of R) { const tr = el('tr', ids.includes(s) ? 'my' : ''), h = el('th', '', name(s)); h.scope = 'row'; tr.append(h); let nx = d !== c.day; ix.forEach(i => { const m = v[i], cx = isGone(T[i], d), td = el('td', m == null ? 'no' : '', m == null ? '·' : hm(m)); if (cx && m != null) td.className = 'cx'; else if (!nx && m != null && m + Math.max(0, lateOf(T[i], d)) >= c.min) { td.className = 'nx'; nx = true; } tr.append(td); }); bd.append(tr); }
  tb.append(th, bd); const x = $('tt').scrollLeft, y = $('tt').scrollTop; $('tt').replaceChildren(tb); $('tt').scrollLeft = x; $('tt').scrollTop = y;
}
function drawDetail() {
  const o = live.get(sel), t = o?.t || still?.[0]; if (!t) return; sheet.style.setProperty('--k', t.color);
  $('dbd').replaceChildren(...badge(t).childNodes); $('bell').classList.toggle('on', !!watchOf(t)); $('dt').textContent = t.dest.replace(BIOL, BIO);
  const off = !o && isGone(t, still?.[1]), tg = $('dtag'); $('detail').classList.toggle('off', off); tg.replaceChildren(); { const g = off ? cancelTag() : o ? tagOf(o) : ''; if (g) tg.append(g); }
  $('state').hidden = !!o?.on; if (!o?.on) $('state').textContent = o ? status(o) : off ? _t('Hoy no circula') : dayLabel(still[1]);
  $('tele').hidden = $('sub').hidden = !o?.on; if (!o?.on) subTab(0); $('cams').classList.toggle('no', !o?.on);
  { const a = o?.gps && !o.mute && o.told ? Math.max(0, Math.round((Date.now() - o.told) / 1000)) : 999, on = a < 240; $('upd').hidden = !o; $('upd').classList.toggle('on', on); $('upd').lastChild.textContent = !on ? _t('Ubicación estimada') : a < 120 ? _t('Actualizado hace {0} s', a) : _t('Actualizado hace {0} min', Math.floor(a / 60)); }      // how old its last position is
  if (o?.on) {
    const S0 = t.s, w = o.w, stop = w.stop, n = stop ? S0[w.i] : S0[w.i + 1], m = Math.abs(w.d1 - w.d), in1 = stop ? Math.max(0, n[2] - o.m) : n[1] - o.m, end = w.i === S0.length - 1, f = stop ? 1 : clamp((o.m - S0[w.i][2]) / Math.max(.3, n[1] - S0[w.i][2]), 0, 1), via = o.gps && (stop ? o.info?.via : o.info?.nextVia)?.match(/^\d+/)?.[0];
    $('tl').textContent = stop ? end ? _t('Final de trayecto') : _t('Parado en') : _t('Próxima parada'); $('tn').textContent = name(n[0]);
    $('tm').replaceChildren(...(stop ? end ? [] : o.m < S0[0][2] ? [hm(S0[0][2])] : [el('small', '', _t('sale ')), in1 < .5 ? _t('ahora') : `${Math.ceil(in1)}`, el('small', '', in1 < .5 ? '' : 'min')] : in1 < .6 ? [_t('Llegando')] : [String(Math.round(in1)), el('small', '', 'min')])); $('tm').classList.toggle('go', !stop && in1 < .6);
    $('tw').hidden = stop; $('tw').firstChild.style.width = f * 100 + '%'; $('tw').lastChild.style.left = `calc(${f * 100}% - ${f * 7}px)`; $('te').hidden = true; $('te').firstChild.textContent = `Desde ${short(S0[w.i][0])}`; $('te').lastChild.textContent = m > 950 ? `a ${(m / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} km` : `a ${Math.round(m / 10) * 10} m`;
    const F = [[_t('Retraso'), o.gps ? o.rep >= 1 ? t.bus ? _t('Unos {0} min', o.rep) : `${o.rep} min` : _t('Ninguno') : _t('Sin señal')], ...(o.gps && o.kmh && Date.now() - o.kmh.at < 24e4 ? [[_t('Velocidad media'), _t('Unos {0} km/h', Math.round(o.kmh.v))]] : []), ...(via ? [[stop ? _t('Está en') : _t('Entrará por'), _t('Vía {0}', via)]] : []), [_t('Sale de'), `${short(S0[0][0])}, ${hm(S0[0][2])}`], [_t('Llega a'), `${short(S0.at(-1)[0])}, ${hm(S0.at(-1)[1] + (o.gps ? Math.round(drift(o.late, S0.at(-1)[1], o.m0)) : 0))}`], ...(t.bus ? [[_t('Línea'), `${t.badge}, Bizkaibus`]] : [[_t('Tren'), t.n], [_t('Modelo'), t.l === 'B' ? _t('Serie 3600, eléctrico') : _t('Serie 2400, diésel')]])];
    const k = JSON.stringify(F); if ($('tf').dataset.k !== k) { $('tf').dataset.k = k; $('tf').replaceChildren(...F.map(([a, b]) => { const e = el('div'); e.append(el('span', '', a), el('b', '', b)); return e; })); }
  }
  const off1 = q => !o?.gps ? 0 : o.late >= 0 ? o.rep >= 1 ? Math.round(o.late) : 0 : Math.round(drift(o.late, q[1], o.m0));
  const s = t.s, myI = callOf(t, me), i0 = o ? (o.w.stop ? o.w.i : o.w.i + 1) : 0, j0 = Math.max(0, i0 - 1);
  $('stops').replaceChildren(...s.slice(j0).map((q, j) => { const i = j + j0, l = el('li', [i < i0 && 'done', o && !o.w.stop && i === o.w.i && 'seg-on', o && i === i0 && 'nx', i === myI && 'my'].filter(Boolean).join(' ')), m = q[1] - (o?.m ?? 0); if (o && !o.w.stop && i === o.w.i) { l.style.setProperty('--f', clamp((o.m - q[2]) / Math.max(.3, s[i + 1][1] - q[2]), 0, 1).toFixed(3)); } l.append(el('span', '', name(q[0])), el('small', '', ''), el('span', i >= i0 && off1(q) > 0 ? 'late' : '', (t.bus && !o?.gps && i ? '~' : '') + hm((i === s.length - 1 ? q[1] : q[2]) + (i >= i0 ? off1(q) : t.bus && o?.gps && i ? Math.round(o.late) : 0)))); return l; }));
}
// the towns come in three groups, so it is clear what each one has
const has = k => { const t = towns.get(k); return !t ? '' : t.st.length ? t.bus ? _t('Con tren y bus') : _t('Solo tren') : _t('Solo bus'); };
const opts = (e, L, v) => { const G = {}, out = []; for (const [k, n] of L) { const o = el('option', '', n), g = has(k); o.value = k; if (!g) out.push(o); else { if (!G[g]) { G[g] = el('optgroup'); G[g].label = g; } G[g].append(o); } } e.replaceChildren(...out, ...[_t('Con tren y bus'), _t('Solo tren'), _t('Solo bus')].map(g => G[g]).filter(Boolean)); if (v != null) e.value = v; };
const allS = [...towns.values()].map(t => [t.k, t.n]).sort((a, b) => a[1].localeCompare(b[1], 'es'));
for (const [k, v] of [...new Map(busPat.map(p => [`b:${p.line}:${p.dest}`, `${p.line}  ${p.dest}`]))].sort()) { const o = el('option', '', _t('{0} a {1}', ...v.split('  '))); o.value = k; $('dir').append(o); }
opts($('me'), allS, me); opts($('from'), allS, townOf[store.get('from')] || me); opts($('to'), allS, townOf[store.get('to')] || (me === '05451' ? '05467' : '05451'));
const today = clock().day, d0 = H.cal[today] != null ? today : days[0], dl = days.filter(d => d >= d0).map(d => [d, d === today ? _t('Hoy, {0}', dayLabel(d).split(' ')[1]) : dayLabel(d)]); opts($('day'), dl, d0); opts($('day2'), dl, d0);
function setMe(s, go = true, save = true) { me = s = townOf[s] || s; if (only) { only = ''; drawOnly(); } if (save && homeMe !== me) { const q = spot(me); if (q) { homeT.copy(q.p); homeD = UNDER.has(me) ? near(260) : tall() ? 1150 : 740; homeMe = me; } } if (save) { chosen = true; store.set('estacion', s); $('always').hidden = true; } $('me').value = $('mine2').value = s; { const t = towns.get(s), n = t.ids.filter(k => k[0] === 'b').length, b = !n ? '' : n === 1 ? _t('1 parada de bus') : _t('{0} paradas de bus', n); $('mehas').textContent = t.st.length ? b ? _t('Estación de tren y {0}', b) : _t('Estación de tren') : b; } if (gpsAt) drawNotes(); $('munder').hidden = !UNDER.has(s); $('from').value = s; if ($('to').value === s) $('to').value = s === '05451' ? '05467' : '05451'; for (const q of stations) { q.b.classList.toggle('me', q.s === s); q.w = 0; } $('gps').classList.remove('on'); if (goal === s) goal = $('goal').value = ''; drawGoal(); if (go) goMe(); draw(); }
// where you are, while the phone tells: the map stays on you and not on the station
let you = null, watchId = null; const youHere = () => you && you.s === me && you.m < 6000;
const youDot = el('div', 'off'); youDot.id = 'you'; $('pins').append(youDot);
const youRing = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3b8cff, transparent: true, opacity: .16, depthTest: false, depthWrite: false, fog: false })); youRing.renderOrder = 6; youRing.visible = false; scene.add(youRing);
function drawYou() { if (!you) return; const g = world.h(you.x, you.z); you.p.set(you.x, g + .6, you.z); const q = mode !== 'cab' && project(you.p, 0); youDot.classList.toggle('off', !q); if (q) youDot.style.transform = `translate(${q[0].toFixed(1)}px,${q[1].toFixed(1)}px)`; youRing.visible = you.acc > 14 && mode !== 'cab'; youRing.position.copy(you.p); youRing.scale.setScalar(Math.min(you.acc, 400)); }
function saw(c) { const p = placed(c); if (p.m > 3e4) return p; const o = you; you = { ...p, acc: c.accuracy || 20, p: o?.p || new THREE.Vector3(), t: Date.now() }; return you; }
function follow() { if (watchId != null || !navigator.geolocation?.watchPosition) return; watchId = navigator.geolocation.watchPosition(({ coords }) => { saw(coords); }, () => { }, { maximumAge: 1e4, enableHighAccuracy: true }); }
// minutes on foot to a stop, when you have not said them yourself
const onFoot = k => { if (!you || Date.now() - you.t > 9e5 || !H.st[k]) return walk; const m = Math.hypot(H.st[k][1] - you.x, H.st[k][2] - you.z) * 1.3 / 78; return m < 60 ? Math.max(1, Math.ceil(m)) : walk; };
function goMe(ms = 2600) { if (sel || still) deselect(); setMode('free'); { const o = only && (stopsB[only] || spot(only)); if (o) return fly(o.p, Math.min(dist0(), near(only[0] === 'b' ? 190 : 300)), .82, yawNow(), ms); } if (youHere()) return fly(new THREE.Vector3(you.x, world.h(you.x, you.z), you.z), tall() ? 900 : 620, tall() ? .86 : .96, spot(me)?.yaw + (tall() ? .5 : .75) || 0, ms); const q = spot(me); if (!q) return overview(ms); fly(q.p, UNDER.has(me) ? near(260) : tall() ? 1150 : 740, UNDER.has(me) ? .8 : tall() ? .86 : .96, q.yaw + (tall() ? .5 : .75), ms); }
for (const q of [$('me'), $('mine2')]) { opts(q, [['geo', _t('Usar mi ubicación')], ...allS], me); q.onchange = () => { if (q.value === 'geo') { q.value = me; pick(); locate(); } else setMe(q.value, q.id === 'me'); }; }
// own pickers: a button per select and one shared list; the select keeps the value and fires the change
const chooser = $('chooser'), clist = $('clist'), find = $('cfind'), plain = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); let pickFor = null;
opts($('goal'), [['', _t('¿A dónde vas?')], ...allS], ''); $('goal').onchange = () => setGoal($('goal').value); $('goalx').onclick = () => setGoal('');
const SEL = ['me', 'goal', 'mine2', 'from', 'to', 'plist', 'day', 'day2'].map(k => { const q = $(k), b = el('button', 'pk'); b.type = 'button'; b.append(el('span'), svg('down')); b.setAttribute('aria-haspopup', 'listbox'); q.after(b); q.tabIndex = -1; q.classList.add('raw'); q.setAttribute('aria-hidden', 'true'); b.onclick = e => { e.preventDefault(); openPicker(q); }; return [q, b]; });
function labels() { for (const [q, b] of SEL) { const t = q.selectedOptions[0]?.textContent || ''; if (b.firstChild.textContent !== t) b.firstChild.textContent = t; b.setAttribute('aria-label', `${q.getAttribute('aria-label') || ''} ${t}`.trim()); } }
const TITLE = { goal: _t('¿A dónde vas?'), me: _t('¿Dónde estás?'), mine2: _t('Tu pueblo'), from: _t('Desde'), to: _t('Hasta'), plist: _t('Tu pueblo'), day: _t('Día'), day2: _t('Día'), dir: _t('Línea') };
function openPicker(q) {
  pickFor = q; const st = ['me', 'goal', 'mine2', 'from', 'to', 'plist'].includes(q.id); $('ctitle').textContent = TITLE[q.id]; find.hidden = !st; find.value = ''; clist.className = st ? 'st-list' : ''; fill(); chooser.showModal(); clist.querySelector('.on')?.scrollIntoView({ block: 'center' }); if (!mobile.matches && st) find.focus();
}
function fill() {
  const q = pickFor, st = !find.hidden, f = plain(find.value.trim()), item = (v, t, c = '') => { const b = el('button', c + (v === q.value ? ' on' : ''), t); b.type = 'button'; b.onclick = () => { chooser.close(); q.value = v; q.dispatchEvent(new Event('change')); labels(); }; return b; }, out = [];
  if (!st) out.push(...[...q.options].map(o => item(o.value, o.textContent)));
  else {
    if ((q.id === 'me' || q.id === 'mine2') && !f) out.push(item('geo', _t('Usar mi ubicación'), 'geo'));
    const T = [...towns.values()], near = t => t.st.some(k => H.B.includes(k) || H.S.indexOf(k) <= H.S.indexOf('05497')); let any = false;
    if (q.id === 'goal' && goal && !f) out.push(item('', _t('Todos los destinos'), 'geo'));
    const R = q.id === 'goal' && reach(me);
    for (const [t, L, c] of R ? [[_t('Directo desde {0}', townName(me)), T.filter(t => R.has(t.k)), 'var(--pri)'], [_t('Con un cambio'), T.filter(t => !R.has(t.k) && t.k !== me && near(t) | !t.st.length), 'var(--line)']] : [[_t('Con tren'), T.filter(t => t.st.length && near(t)), 'var(--c4)'], [_t('Solo bus'), T.filter(t => !t.st.length).sort((a, b) => a.n.localeCompare(b.n, 'es')), 'var(--bus)'], [_t('Hacia Santander'), T.filter(t => t.st.length && !near(t)), 'var(--c5)']]) { const m = L.filter(q => plain(q.n + ' ' + q.ids.map(name).join(' ')).includes(f)); if (!m.length) continue; any = true; const g = el('div', 'line'); g.style.setProperty('--k', c); g.append(el('h3', '', t), ...m.map(q => item(q.k, q.n))); out.push(g); }
    if (!any) out.push(el('p', 'empty', _t('No hay ningún pueblo ni parada con ese nombre.')));
  }
  clist.replaceChildren(...out);
}
find.oninput = fill; $('cx').onclick = () => chooser.close(); chooser.onclick = e => { if (e.target === chooser) chooser.close(); };
// first visit: your station, from a list or from where you are
const pick = () => { if (!$('pick').open) $('pick').showModal(); $('pmsg').textContent = ''; $('plist').value = ''; labels(); };
opts($('plist'), [['', _t('Elegir de la lista')], ...allS]); $('plist').onchange = () => { if ($('plist').value) { setMe($('plist').value); $('pick').close(); } }; $('pgeo').onclick = () => locate(); $('pno').onclick = () => $('pick').close();
// the town nearest to where the phone is, and its closest stop on foot
function placed(p) { const x = (p.longitude + 3.365) * 111320 * Math.cos(43.31 * Math.PI / 180), z = (43.31 - p.latitude) * 111132, [m, k] = Object.keys(townOf).map(k => [Math.hypot(H.st[k][1] - x, H.st[k][2] - z), k]).sort((a, b) => a[0] - b[0])[0]; return { x, z, m, k, s: townOf[k] }; }
const nearest = () => new Promise((ok, no) => { if (!navigator.geolocation) return no({ code: 0 }); navigator.geolocation.getCurrentPosition(({ coords }) => ok(saw(coords)), no, { timeout: 12000, maximumAge: 6e4 }); });
const whyNot = e => e.code === 1 ? _t('No hay permiso para ver tu ubicación. Elígelo de la lista.') : e.code === 0 ? _t('Este navegador no da la ubicación. Elígelo de la lista.') : e.far ? _t('Estás a {0} km de la línea. Elige uno de la lista.', e.far) : _t('No se ha podido encontrar tu ubicación. Elígelo de la lista.');
const spotted = async () => { const p = await nearest(); if (p.m > 3e4) throw { far: Math.round(p.m / 1000) }; return p; };
function locate() {
  const b = $('pgeo'), say = t => { $('pmsg').textContent = t; b.disabled = false; b.textContent = _t('Usar mi ubicación'); }; b.disabled = true; b.textContent = _t('Buscando la más cercana');
  spotted().then(p => { say(''); follow(); setMe(p.s); $('pick').close(); atMe(p); }, e => say(whyNot(e)));
}
// opening where you are: asked once, after the first time you use it, and changed in the settings
let auto = store.get('aqui') === '1', asking = false;
const atMe = p => { $('mehas').textContent = _t('Estás aquí. {0}, a {1}', name(p.k), p.m < 950 ? `${Math.max(10, Math.round(p.m / 10) * 10)} m` : `${(p.m / 1000).toLocaleString(lang, { maximumFractionDigits: 1 })} km`); $('gps').classList.add('on'); };
async function here(quiet) {
  if (asking) return; asking = true; $('gps').classList.add('busy');
  try { const p = await spotted(); if (quiet && (touched || sel || still)) return; follow(); if (p.s !== me) setMe(p.s, true, false); else { allStops(); goMe(); } atMe(p); draw(); if (!quiet) { buzz(); $('always').hidden = auto || store.get('aqui') === '0'; } }
  catch (e) { if (!quiet) toast(whyNot(e)); } finally { asking = false; $('gps').classList.remove('busy'); }
}
const setAuto = v => { auto = v; store.set('aqui', v ? '1' : '0'); $('auto').checked = v; $('always').hidden = true; };
$('gps').onclick = () => here(); $('auto').checked = auto; $('auto').onchange = () => { setAuto($('auto').checked); if (auto) here(); }; { const [y, n] = $('always').querySelectorAll('button'); y.onclick = () => { setAuto(true); toast(_t('Hecho. Se abrirá donde estés.')); }; n.onclick = () => setAuto(false); }
// saved routes, kept on this device
let favs = []; try { favs = JSON.parse(store.get('rutas')) || []; } catch { } favs = favs.filter(f => townOf[f[0]] && townOf[f[1]]).map(f => f.map(k => townOf[k]));
const favAt = () => favs.findIndex(f => f[0] === $('from').value && f[1] === $('to').value);
$('fav').onclick = () => { const i = favAt(); if (i >= 0) favs.splice(i, 1); else favs.unshift([$('from').value, $('to').value]); store.set('rutas', JSON.stringify(favs)); buzz(); draw(); };
function drawFavs(c) {
  const on = favAt() >= 0; $('fav').classList.toggle('on', on); $('fav').lastChild.textContent = on ? _t('Guardada') : _t('Guardar'); $('fav').setAttribute('aria-pressed', on); $('fav').disabled = $('from').value === $('to').value;
  $('favs').hidden = !favs.length; $('favs').classList.toggle('one', favs.length === 1); $('favs').replaceChildren(...favs.map(([f, t]) => {
    const N = departures(f, c).filter(x => !x.gone && kindOn(x.t) && callOf(x.t, t) > x.i).slice(0, 4), end = x => x.t.s[callOf(x.t, t)][1] + (x.tomorrow ? 1440 : 0) + Math.max(0, x.late), n = N.reduce((m, x) => !m || end(x) < end(m) ? x : m, null), b = el('button', 'fv' + (f === $('from').value && t === $('to').value ? ' on' : '')), a = el('span'), dl = n ? Math.max(0, Math.round(n.late)) : 0; a.append(el('strong', '', `${townName(f)} → ${townName(t)}`), el('em', dl ? 'late' : '', n ? (n.tomorrow ? _t('mañana') + ' ' : '') + hm(n.at + dl) : _t('Con un cambio')));
    b.append(a, el('b', '', n && !n.tomorrow ? eta(n.in) : '')); b.setAttribute('aria-label', a.innerText); b.onclick = () => { $('from').value = f; $('to').value = t; store.set('from', f); store.set('to', t); fresh($('p-dep')); draw(); }; return b;
  }));
}
const short = s => name(s).replace(BIOL, BIO).replace(' Zorrozgoiti', '').replace(' Hospital', '').replace(' de Trucios', '');
for (const k of ['from', 'to']) $(k).onchange = () => { store.set(k, $(k).value); fresh($('p-dep')); draw(); };
$('day').onchange = () => { $('day2').value = $('day').value; draw(); }; $('day2').onchange = () => { $('day').value = $('day2').value; draw(); }; $('dir').onchange = draw; $('ways').querySelectorAll('button').forEach((b, i) => { b.onclick = () => { fullView = !!i; store.set('tabla', +fullView); draw(); }; });
// which vehicle, which line, which way: three taps instead of one endless list
const WAYS = [['C4', 'tren', 'B0', 'Balmaseda'], ['C4', 'tren', 'B1', BIO], ['C5', 'tren', 'S0', 'Santander'], ['C5', 'tren', 'S1', BIO], ...[...new Map(busPat.map(p => [`b:${p.line}:${p.dest}`, [p.line, 'bus', `b:${p.line}:${p.dest}`, p.dest]])).values()].sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)];
let pickKey = ''; function linePick() {
  const v = $('dir').value, cur = WAYS.find(w => w[2] === v) || WAYS[0], k = v + me; if (pickKey === k) return; pickKey = k; const here = serves(me), mine = w => here.has(w[1] === 'tren' ? w[2][0] : w[0]), go = w => { $('dir').value = w[2]; store.set('linea', w[2]); fresh($('p-full')); draw(); };
  for (const b of $('hk').children) { const on = b.dataset.k === cur[1]; b.setAttribute('aria-selected', on); if (!b.querySelector('svg')) b.insertAdjacentHTML('afterbegin', kindIc(b.dataset.k)); b.onclick = () => { if (!on) { const L = WAYS.filter(w => w[1] === b.dataset.k); go(L.find(mine) || L[0]); } }; }
  const lines = [...new Set(WAYS.filter(w => w[1] === cur[1]).map(w => w[0]))].sort((a, b) => mine(WAYS.find(w => w[0] === b)) - mine(WAYS.find(w => w[0] === a)));
  $('hl').replaceChildren(...lines.map(l => { const b = el('button', '', l); b.style.setProperty('--k', cur[1] === 'bus' ? 'var(--bus)' : l === 'C4' ? 'var(--c4)' : 'var(--c5)'); b.setAttribute('aria-pressed', l === cur[0]); b.onclick = () => { if (l !== cur[0]) go(WAYS.find(w => w[0] === l)); }; return b; })); $('hl').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  $('hd').replaceChildren(...WAYS.filter(w => w[0] === cur[0]).map(w => { const b = el('button', '', w[3]); b.setAttribute('aria-pressed', w[2] === v); b.onclick = () => go(w); return b; }));
}
{ const v = store.get('linea'); if (WAYS.some(w => w[2] === v)) $('dir').value = v; }
$('swap').onclick = () => { const a = $('from').value, s = $('swap'); $('from').value = $('to').value; $('to').value = a; store.set('from', $('from').value); store.set('to', a); s.classList.remove('t'); void s.offsetWidth; s.classList.add('t'); fresh($('p-dep')); draw(); };
// one selector for what is shown: both, trains or buses
const KINDS = { ambos: _t('Bus y tren'), bus: _t('Bus'), tren: _t('Tren') }, kindIc = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#k-${k}"/></svg>`;
const kindOpen = on => { $('kmenu').hidden = !on; $('kbtn').setAttribute('aria-expanded', on); };
function kindUi() { document.body.classList.toggle('k-bus', kinds === 'bus'); document.body.classList.toggle('k-tren', kinds === 'tren'); $('kbtn').innerHTML = `${kindIc(kinds)}<span>${KINDS[kinds]}</span>${icon('down')}`; for (const b of $('kmenu').children) b.setAttribute('aria-checked', b.dataset.k === kinds); }
$('kmenu').replaceChildren(...Object.keys(KINDS).map(k => { const b = el('button'); b.dataset.k = k; b.role = 'menuitemradio'; b.innerHTML = `<i>${kindIc(k)}</i><span>${KINDS[k]}</span>`; b.onclick = () => { kinds = k; kindOpen(false); $('kbtn').focus(); const o = live.get(sel); if (o && !kindOn(o.t)) deselect(); store.set('ver', k); buzz(); kindUi(); if (gpsAt) drawNotes(); draw(); }; return b; }));
$('kbtn').onclick = () => kindOpen($('kmenu').hidden); addEventListener('pointerdown', e => { if (!$('kinds').contains(e.target)) kindOpen(false); }); $('kinds').addEventListener('keydown', e => { if (e.key === 'Escape' && !$('kmenu').hidden) { e.stopPropagation(); kindOpen(false); $('kbtn').focus(); } }); kindUi();
document.querySelectorAll('nav button').forEach(b => b.onclick = () => { if (b.dataset.t === 'here' && tab === 'here') allStops(); show(b.dataset.t); if (b.dataset.t === 'here') goMe(); });
const subTab = i => { [...$('sub').children].forEach((b, k) => b.setAttribute('aria-selected', k === i)); $('sub').style.setProperty('--i', i); $('stops').hidden = i !== 0; $('cams').hidden = i !== 1; $('tf').hidden = i !== 2; }; [...$('sub').children].forEach((b, k) => { b.onclick = () => subTab(k); }); subTab(0);
{ const [a, b] = $('walk').querySelectorAll('button'), ui = () => { $('walk').querySelector('output').textContent = walk ? `${walk} min` : '–'; a.disabled = !walk; b.disabled = walk >= 45; }; ui(); a.onclick = () => { walk = Math.max(0, walk - 1); store.set('pie', walk); buzz(); ui(); }; b.onclick = () => { walk = Math.min(45, walk + 1); store.set('pie', walk); buzz(); ui(); }; }
// ---------- saved trips: each one remembers its line, its hour at your stop and what to warn about
const DAYS = lang === 'eu' ? ['Al', 'Ar', 'Az', 'Og', 'Or', 'Lr', 'Ig'] : ['L', 'M', 'X', 'J', 'V', 'S', 'D'], dowOf = d => (new Date(Date.UTC(+d.slice(0, 4), d.slice(4, 6) - 1, +d.slice(6))).getUTCDay() + 6) % 7;
let watches = []; try { watches = JSON.parse(store.get('favs')) || []; } catch { }
const lineOf = t => t.bus ? t.badge : t.l === 'B' ? 'C4' : 'C5', stopOf = t => { const i = callOf(t, me); return i >= 0 && i < t.s.length - (i ? 0 : 1) ? i : 0; };
const watchOf = t => { const i = stopOf(t); return watches.find(w => w.line === lineOf(t) && w.last === t.s.at(-1)[0] && w.stops.includes(t.s[i][0]) && Math.abs(w.at - off(t, i)) <= 6); };
const tripOf = (w, d) => { let best = null; for (const t of w.k === 'bus' ? busesOn(d) : trainsOn(d)) { if (lineOf(t) !== w.line || t.s.at(-1)[0] !== w.last) continue; const i = t.s.findIndex(q => w.stops.includes(q[0])); if (i < 0) continue; const e = Math.abs(off(t, i) - w.at); if (e <= 6 && (!best || e < best[2])) best = [t, i, e]; } return best; };
const daysTxt = n => n === 127 ? _t('Todos los días') : n === 31 ? _t('De lunes a viernes') : n === 96 ? _t('Fines de semana') : DAYS.filter((_, i) => n >> i & 1).join(' ');
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window, onApple = /iphone|ipad|ipod/i.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
const swReg = async () => { let reg = await navigator.serviceWorker.getRegistration() || await navigator.serviceWorker.register('sw.js'); if (!reg.active) reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('sw')), 25000))]); return reg; };
const pushApi = async (p, b) => { const r = await fetch(FEED + p, b ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) } : undefined), q = await r.json(); if (!r.ok || q.error) throw new Error(q.error || r.status); return q; };
const NEED = _t('En iPhone y iPad los avisos solo funcionan con la app instalada: añádela a la pantalla de inicio y ábrela desde ahí.'), LOCK = _t('Tienes los avisos bloqueados en este navegador. Actívalos en sus ajustes.');
// resolves to '' when notifications are on and up to date, or to what is missing
async function syncPush(ask) {
  if (!canPush()) return onApple ? NEED : _t('Este navegador no admite avisos. El viaje queda guardado igualmente.');
  try {
    if (Notification.permission !== 'granted') { if (!ask) return _t('Avisos sin activar'); if (await Notification.requestPermission() !== 'granted') return LOCK; }
    const reg = await swReg(); let sub = await reg.pushManager.getSubscription(); if (!sub && !ask && !watches.length) return '';
    const { key } = await pushApi('/push/key'), raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), old = sub?.options?.applicationServerKey && new Uint8Array(sub.options.applicationServerKey);
    if (old && (old.length !== raw.length || old.some((v, i) => v !== raw[i]))) { await sub.unsubscribe(); sub = null; }      // signed for another server: nothing would ever arrive
    sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
    await pushApi('/push', { sub, lang, watches }); store.set('push', '1'); return '';
  } catch (e) { console.warn(e); return _t('No se han podido activar los avisos ahora. El viaje queda guardado; prueba más tarde.'); } finally { pushState = null; }
}
// on, off, blocked, or what the device lacks
async function pushNow() { if (!canPush()) return onApple && !navigator.standalone ? 'install' : 'none'; if (Notification.permission === 'denied') return 'denied'; if (Notification.permission !== 'granted') return 'off'; try { const q = await navigator.serviceWorker.getRegistration(); return await q?.pushManager.getSubscription() && store.get('push') ? 'on' : 'off'; } catch { return 'off'; } }
let editing = null;
function editWatch(w, isNew) {
  editing = { w: { ...w }, isNew }; $('wt').textContent = `${w.line} ${w.k === 'bus' ? '' : ''}→ ${w.dest}`; $('ws').textContent = _t('El de las {0} en {1}', hm(w.at), w.town); $('wdel').hidden = isNew; $('wmsg').textContent = ''; { const x = !isNew && tripOf(w, today0()); $('wsee').hidden = !x; $('wsee').onclick = () => { $('watch').close(); open(x[0], today0()); }; }
  const ui = () => { const q = editing.w; [...$('wd').querySelectorAll('button')].forEach((b, i) => b.setAttribute('aria-pressed', !!(q.days >> i & 1))); $('w1').checked = q.lead > 0; $('w2').checked = q.late; $('w3').checked = q.cut; $('wm').hidden = !q.lead; $('wm').value = q.lead || 10; $('wmin').textContent = q.lead ? _t('{0} minutos antes', q.lead) : _t('Sin aviso'); $('wsave').disabled = !q.days; };
  $('wd').querySelector('div').replaceChildren(...DAYS.map((d, i) => { const b = el('button', '', d); b.type = 'button'; b.onclick = () => { editing.w.days ^= 1 << i; ui(); }; return b; })); ui();
  $('w1').onchange = () => { editing.w.lead = $('w1').checked ? 10 : 0; ui(); }; $('wm').oninput = () => { editing.w.lead = +$('wm').value; ui(); }; $('w2').onchange = () => { editing.w.late = $('w2').checked; }; $('w3').onchange = () => { editing.w.cut = $('w3').checked; }; $('watch').showModal();
}
const keepWatches = () => { store.set('favs', JSON.stringify(watches)); pushState = null; for (const k in cards) { cards[k].b.remove(); delete cards[k]; } if (sel || still) drawDetail(); else draw(); };
$('watch').querySelector('form').onsubmit = async e => { e.preventDefault(); const q = editing.w; watches = watches.filter(w => w.id !== q.id); watches.push(q); watches.sort((a, b) => a.at - b.at); keepWatches(); buzz(); $('wsave').disabled = true; const m = q.lead || q.late || q.cut ? await syncPush(true) : (syncPush(false), ''); $('wsave').disabled = false; if (m) { $('wmsg').textContent = m; $('wdel').hidden = false; } else { $('watch').close(); toast(_t('Guardado')); } };
$('wdel').onclick = () => { watches = watches.filter(w => w.id !== editing.w.id); keepWatches(); $('watch').close(); if (store.get('push')) syncPush(false).then(draw); }; $('wno').onclick = () => $('watch').close();
const watchTrip = (t, d) => { const old = watchOf(t), i = stopOf(t), my = callOf(t, me) === i; editWatch(old || { id: Math.random().toString(36).slice(2, 12), k: t.bus ? 'bus' : 'tren', line: lineOf(t), dest: t.dest.replace(BIOL, BIO), last: t.s.at(-1)[0], stops: my ? idsOf(me) : [t.s[i][0]], town: my ? townName(me) : name(t.s[i][0]), at: off(t, i), days: dowOf(d) < 5 ? 31 : 1 << dowOf(d), lead: 10, late: true, cut: true }, !old); };
$('bell').onclick = () => { const q = sharedTrip(); if (q) watchTrip(...q); };
let pushState = null, pushSeen = 0; function pushLine() { if (pushState != null && Date.now() - pushSeen < 8000) return; pushSeen = Date.now(); pushNow().then(v => { if (v !== pushState) { pushState = v; if (tab === 'run') drawWatches(clock()); } }); }
const PUSH = { on: ['Notificaciones activadas', 'Te llegan aunque la app esté cerrada.', 'Probar'], off: ['Notificaciones desactivadas', 'Actívalas para enterarte sin abrir la app.', 'Activar'], denied: ['Notificaciones bloqueadas', 'Permítelas en los ajustes del móvil, en el apartado de esta app.', ''], install: ['Falta instalar la app', 'En iPhone solo llegan con la app en la pantalla de inicio: toca Compartir y Añadir a pantalla de inicio.', ''], none: ['Este navegador no admite notificaciones', 'Prueba con otro navegador o con el móvil actualizado.', ''] };
async function pushTap(b, s) {
  b.disabled = true; const was = pushState; try {
    const m = await syncPush(true); if (m) { s.textContent = m; return; }
    const sub = await (await swReg()).pushManager.getSubscription(); await pushApi('/push/test', { sub }); toast(was === 'on' ? _t('Enviada. Te llegará enseguida') : _t('Activadas. Te llegará una de prueba'));
  } catch (e) { console.warn(e); s.textContent = _t(e.message === 'Slow down' ? 'Espera unos segundos y prueba otra vez.' : 'No se ha podido enviar la de prueba. Inténtalo en un rato.'); } finally { b.disabled = false; pushState = null; pushSeen = 0; pushLine(); }
}
const tells = w => [w.lead && _t('{0} min antes', w.lead), w.late && _t('retrasos'), w.cut && _t('cancelaciones')].filter(Boolean).join(', ') || _t('sin avisos'), BELL = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.250a6 6 0 0 0-6 6v3.900L4.400 16.200a.9.9 0 0 0 .8 1.300h13.600a.9.9 0 0 0 .8-1.300L18 13.150V9.250a6 6 0 0 0-6-6zM9.900 20.500a2.400 2.400 0 0 0 4.200 0"/></svg>';
function drawPush() {
  const P = $('pstate'), v = pushState || P.dataset.k || ''; if (!v || P.dataset.k === v) return; P.dataset.k = v; const [h, p, go] = PUSH[v], i = el('i', 'ti'), a = el('span'), s = el('small', '', _t(p)); i.innerHTML = BELL; a.append(_t(h), s); P.className = 'ln ' + v; P.replaceChildren(i, a);
  if (go) { const b = el('button', '', _t(go)); b.type = 'button'; b.onclick = () => pushTap(b, s); P.append(b); }
}
function drawWatches(c) {
  pushLine(); drawPush(); const P = $('wl'), d = c.day; let key = '' + me; const R = watches.map(w => { const on = w.days >> dowOf(d) & 1, x = tripOf(w, d), L = x && live.get(x[0].n + d), late = x ? L?.gps ? drift(L.late, x[0].s[x[1]][2], L.m0) : Math.max(0, lateOf(x[0], d)) : 0, left = x ? x[0].s[x[1]][2] + late - c.min : 0, gone1 = x && isGone(x[0], d), past = x && (left < -.7 || hasPassed(L, x[1])); const r = !x || !on ? _t('hoy no') : gone1 ? 'x' : past ? _t('ya pasó') : eta(left), s = !x || !on || past || gone1 ? '' : Math.round(late) >= 1 ? '+' + Math.round(late) + ' min' : L?.gps ? _t('puntual') : ''; key += [w.id, w.at, w.days, tells(w), r, s]; return [w, x, r, s, gone1 && on, past || !on]; });
  // what you could add: the next ones at your stop that are not saved yet
  const near = new Map(); for (const x of departures(me, c)) { const k = x.t.bus ? x.t.badge + x.t.dest : x.t.l + x.t.dest; if (!near.has(k) && !x.gone && kindOn(x.t) && !watchOf(x.t)) near.set(k, x); if (near.size > 3) break; } for (const x of near.values()) key += x.t.n + x.d;
  if (P.dataset.k === key) return; P.dataset.k = key; const f = document.createDocumentFragment(), color = w => w.k === 'bus' ? 'var(--bus)' : w.line === 'C4' ? 'var(--c4)' : 'var(--c5)';
  f.append(el('h3', '', _t('Tus viajes'))); if (!R.length) f.append(el('p', 'cap', _t('Guarda los que coges siempre y te avisamos antes de que pasen, si se retrasan o si no circulan.')));
  if (R.length) { const g = el('div', 'grp'); for (const [w, x, r, s, off, past] of R) { const b = el('button', 'fvw' + (past || !x ? ' past' : '')), a = el('span'), e = el('span', 'r'); b.style.setProperty('--k', color(w)); a.append(el('strong', '', `${hm(w.at)} → ${w.dest}`), el('em', '', `${w.town} · ${daysTxt(w.days)}`), el('em', 'tl', tells(w))); if (off) e.append(cancelTag()); else e.append(r, el('em', s[0] === '+' ? 'late' : '', s)); b.append(badge({ bus: w.k === 'bus', badge: w.line }), a, e); b.onclick = () => editWatch(w, false); g.append(b); } f.append(g); }
  if (near.size) { f.append(el('h3', '', _t('Añadir uno desde {0}', townName(me)))); const g = el('div', 'grp'); for (const x of near.values()) { const b = el('button', 'fvw'), a = el('span'), e = el('span', 'plus'); b.style.setProperty('--k', x.t.color); a.append(el('strong', '', `${hm(x.at)} → ${x.t.dest.replace(BIOL, BIO)}`), el('em', '', x.tomorrow ? _t('mañana') : _t('hoy'))); e.innerHTML = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5.500v13M5.500 12h13"/></svg>'; b.append(badge(x.t), a, e); b.onclick = () => watchTrip(x.t, x.d); g.append(b); } f.append(g); }
  P.replaceChildren(f);
}
// share the vehicle on screen: the link opens the map on it
const BIOL0 = 'Bilbao La Concordia', rawDest = t => t.bus ? busPat[t.p].dest0 : H.st[t.s.at(-1)[0]][0].replace('Bilbao la Concordia', BIOL0), raw0 = s => { const v = H.st[s], n = v[0].replace('Bilbao la Concordia', 'Bilbao'); return s[0] === 'b' ? v[3] || n : n; };
const sharedTrip = () => { const o = live.get(sel); return o ? [o.t, o.id.slice(-8)] : still; };
async function share(url, text, b) { try { if (navigator.share) await navigator.share({ title: 'Transporte Enkarterri', text, url }); else { await navigator.clipboard.writeText(`${text} ${url}`); const l = b.getAttribute('aria-label'); toast(_t('Enlace copiado')); b.setAttribute('aria-label', l); } } catch { } }
let toastT = 0; const toast = m => { $('toast').textContent = m; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 2200); };
$('share').onclick = () => { const q = sharedTrip(); if (!q) return; const [t, d] = q, i = callOf(t, me), k = i > 0 ? i : t.s.length - 1, dl = Math.max(0, Math.round(live.get(sel)?.late || 0)); share(FEED ? `${FEED}/v/${[lineOf(t), raw0(t.s[0][0]), rawDest(t).replace(BIOL0, 'Bilbao'), i > 0 ? townName(me) : name(t.s[k][0]), hm(t.s[k][2] ?? t.s[k][1]).replace(':', '') + '-' + hm(t.s.at(-1)[1]).replace(':', ''), d].map(encodeURIComponent).join('/')}` : `${location.origin}${location.pathname}?v=${encodeURIComponent(t.n + d)}`, _t(i > 0 ? '{0} a {1}. Pasa por {2} a las {3}.' : '{0} a {1}. Llega a {2} a las {3}.', t.badge, t.dest, i > 0 ? townName(me) : name(t.s[k][0]), hm((i > 0 ? t.s[k][2] ?? t.s[k][1] : t.s[k][1]) + dl)), $('share')); };
$('tell').onclick = () => share(location.origin + location.pathname, _t('Trenes y buses de Enkarterri en directo'), $('tell'));
$('home').onclick = () => { allStops(); show('here'); goMe(1600); };
$('back').onclick = () => { const p = live.get(sel)?.pos.clone(); deselect(); if (tab === 'here') goMe(); else if (p) fly(p, near(800), .95); };
document.querySelectorAll('#views button').forEach(b => b.onclick = () => look(b.dataset.v));
// phone sheet: three heights, draggable
let hs = 1; const hOf = i => [112, mode === 'cab' ? 232 : clamp(innerHeight * (sel || still ? .44 : .54), 300, 480), innerHeight * .88][i]; function setH(i) { hs = i; document.documentElement.style.setProperty('--sh-h', hOf(i) + 'px'); } setH(1);
{ let y0 = null, h0, mv, tr = []; const g = $('grab'), from = y => { y0 = y; h0 = sheet.offsetHeight; mv = false; tr = []; }, to = y => { if (Math.abs(y - y0) > 5) { mv = true; sheet.classList.add('drag'); } tr.push([performance.now(), y]); if (tr.length > 5) tr.shift(); document.documentElement.style.setProperty('--sh-h', clamp(h0 + y0 - y, 90, innerHeight * .92) + 'px'); };
  // let go, it settles on the nearest height, or on the next one when it was thrown
  const drop = () => { if (y0 == null) return; y0 = null; sheet.classList.remove('drag'); const h = sheet.offsetHeight, a = tr[0], z = tr.at(-1), v = tr.length > 1 && performance.now() - z[0] < 90 ? (a[1] - z[1]) / Math.max(8, z[0] - a[0]) : 0, near = [0, 1, 2].sort((a, b) => Math.abs(hOf(a) - h) - Math.abs(hOf(b) - h))[0]; setH(!mv ? hs === 1 ? 0 : 1 : v > .45 ? hOf(near) > h ? near : Math.min(2, near + 1) : v < -.45 ? hOf(near) < h ? near : Math.max(0, near - 1) : near); };
  g.onpointerdown = e => { from(e.clientY); g.setPointerCapture(e.pointerId); }; g.onpointermove = e => { if (y0 != null) to(e.clientY); }; g.onpointerup = g.onpointercancel = drop;
  // the head of the panel drags it too, and so does a list that is already at its top
  let q = null; const wide = () => !mobile.matches; sheet.addEventListener('touchstart', e => { q = null; if (wide() || e.touches.length > 1 || e.target.closest('#grab, input, select')) return; const t = e.touches[0]; q = { x: t.clientX, y: t.clientY, head: !!e.target.closest('nav, #dethead'), pane: e.target.closest('.pane'), on: false }; }, { passive: true });
  sheet.addEventListener('touchmove', e => { if (!q) return; const t = e.touches[0], dx = t.clientX - q.x, dy = t.clientY - q.y; if (!q.on) { if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return; let k = e.target; while (k && k !== sheet && !(k.scrollTop > 0)) k = k.parentElement; const top = !k || k === sheet; if (Math.abs(dy) <= Math.abs(dx) || !(q.head || top && (dy > 0 || hs === 0)) || !e.cancelable) { q = null; return; } q.on = true; from(t.clientY); } e.preventDefault(); to(t.clientY); }, { passive: false });
  for (const k of ['touchend', 'touchcancel']) sheet.addEventListener(k, () => { if (q?.on) { mv = true; drop(); } q = null; });
  g.onkeydown = e => { if (e.key === 'ArrowUp') setH(Math.min(2, hs + 1)); if (e.key === 'ArrowDown') setH(Math.max(0, hs - 1)); if (e.key === 'Enter' || e.key === ' ') setH(hs === 1 ? 2 : 1); }; }
const overview = ms => { if (sel || still) deselect(); setMode('free'); const t = tall(); fly(new THREE.Vector3(t ? 21000 : 17500, 80, t ? 8200 : 9400), t ? 62000 : 47000, t ? .5 : .66, t ? 1.36 : .1, ms); };
{ const f = d => lang === 'eu' ? `${d.slice(0, 4)}/${d.slice(4, 6)}/${d.slice(6)}` : `${d.slice(6)}/${d.slice(4, 6)}/${d.slice(0, 4)}`; $('valid').textContent = _t('Horarios del {0} al {1}', f(days[0]), f(days.at(-1))); }
addEventListener('appinstalled', () => { $('inst').hidden = true; });
if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) $('inst').hidden = true;
$('install').onclick = async () => {
  const e = window.installer, ua = navigator.userAgent, ios = /iphone|ipad/i.test(ua) || /macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
  if (e) { window.installer = null; e.prompt(); const r = await e.userChoice; if (r.outcome === 'accepted') $('inst').hidden = true; else window.installer = e; return; }
  $('insth').textContent = ios ? _t('En iPhone y iPad se hace desde Safari: toca Compartir y después Añadir a pantalla de inicio.') : /android/i.test(ua) ? _t('Abre el menú del navegador (los tres puntos) y toca Instalar aplicación o Añadir a pantalla de inicio.') : /firefox/i.test(ua) ? _t('Firefox de ordenador no instala webs. Ábrela en Chrome o Edge y pulsa aquí otra vez.') : /safari/i.test(ua) && !/chrome|edg/i.test(ua) ? _t('En Safari: menú Archivo y después Añadir al Dock.') : _t('Pulsa el icono de instalar que hay a la derecha en la barra de direcciones, o el menú del navegador y después Instalar. Si ya la tienes instalada, no sale.'); $('insth').classList.add('hot');
};
for (const b of $('theme').children) { const on = () => { for (const q of $('theme').children) q.setAttribute('aria-pressed', q.dataset.m === (store.get('tema') || '')); }; on(); b.onclick = () => { store.set('tema', b.dataset.m); on(); buzz(); setNight(esNoche()); }; }
for (const b of $('langs').children) { b.setAttribute('aria-pressed', b.dataset.l === lang); b.onclick = () => { if (b.dataset.l !== lang) setLang(b.dataset.l); }; }
$('mail').onclick = () => { location.href = 'mailto:' + ['jonander.alonsoin', 'gmail.com'].join('@') + '?subject=' + encodeURIComponent('Transporte Enkarterri'); };
$('info').onclick = () => $('dlg').showModal(); $('ok').onclick = () => $('dlg').close();
const takeOver = () => { tween = null; introAt = 0; if (mode === 'both') { lookV = 'side'; setMode('follow'); } }; canvas.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch') takeOver(); });
touch = gestures({ canvas, pins: $('pins'), cam, ctl, offset, flat: () => flat2, following: () => mode !== 'free', off: () => mode === 'cab', begin: takeOver, move: () => duck(true), rest: () => duck(false) });
// while the map is being moved the panel steps down a little, and it comes back on its own
let duckT = 0; function duck(on) { clearTimeout(duckT); if (on) document.body.classList.toggle('duck', hs === 1 && mobile.matches); else duckT = setTimeout(() => document.body.classList.remove('duck'), 1100); }
sheet.addEventListener('pointerdown', () => { clearTimeout(duckT); document.body.classList.remove('duck'); }, { capture: true });
canvas.addEventListener('wheel', () => { tween = null; introAt = 0; if (mode === 'both') { lookV = 'side'; setMode('follow'); } }, { passive: true });
addEventListener('keydown', e => { if (e.key === 'Escape' && (sel || still) && !$('dlg').open) $('back').click(); });

// ---------- live GPS (only where the page can reach a feed, see README of the self-hosted build)
const FEED = document.querySelector('meta[name=feve-live]').content; let gpsAt = 0, busAt = 0, busNow = new Set();
function project1(T, x, z, from = 0, to = T.len) { let b = 1e18, k = 0; for (let i = Math.max(0, from / T.step | 0), n = Math.min(T.p.length, Math.ceil(to / T.step) + 1); i < n; i++) { const d = (T.p[i][0] - x) ** 2 + (T.p[i][1] - z) ** 2; if (d < b) { b = d; k = i; } } return [k * T.step, Math.sqrt(b)]; }
// Bizkaibus sends where each bus is, but its delay field is always zero: the delay is how far the bus is from where the timetable wants it
function busLate(t, x, now) {
  const T = tracks[t.l] ||= roadTrack(busPat[t.p].sh), n = x.next ? t.s.findIndex(q => q[0] === bkey(x.next)) : -1, X = (x.lon + 3.365) * 111320 * Math.cos(43.31 * Math.PI / 180), Z = (43.31 - x.lat) * 111132, [d, e] = n > 0 ? project1(T, X, Z, t.D[n - 1] - 250, t.D[n] + 250) : project1(T, X, Z); if (e > 150) return null;
  x.d = d; x.nx = n; if (d < t.D[0] + (n <= 1 ? 480 : 60)) { x.d = 0; return Math.max(0, now - t.s[0][2]); } let a = t.s[0][2], b = t.s.at(-1)[1]; for (let i = 0; i < 26; i++) { const m = (a + b) / 2; where(t, m).d < d ? a = m : b = m; } return now - a;
}
// average speed between two readings of the GPS, along the line; nothing when the readings are too old or too close
function gauge(o, x, at, d) {
  const T = tracks[o.t.l]; if (!T || !at) return; if (d == null) d = project1(T, (x.lon + 3.365) * 111320 * Math.cos(43.31 * Math.PI / 180), (43.31 - x.lat) * 111132)[0];
  const F = o.fix ||= []; if (F.length && F.at(-1).at >= at) return; const p = F.at(-1); if (p && p.lat === x.lat && p.lon === x.lon && at - p.at < 9e4) return; F.push({ at, d, lat: x.lat, lon: x.lon }); if (F.length > 2) F.shift(); if (F.length < 2) return;
  const dt = (F[1].at - F[0].at) / 1000, v = Math.abs(F[1].d - F[0].d) / dt * 3.6; o.kmh = dt >= 15 && dt < 200 && v < 125 ? { v, at } : null;
}
let pollT = 0, asked = 0;
async function poll() {
  clearTimeout(pollT); asked = Date.now();
  try {
    const r = await fetch(FEED, { cache: 'no-store' }); if (!r.ok) throw 0; const g = await r.json(), at = Date.parse(g.at), c = clock(at); if (!(Date.now() - at < 18e4)) throw 0; gpsAt = at; gone = new Set(g.cancelled || []); notes = (g.notices || []).map(x => ({ ...x, station: x.station && inLang(x.station), text: lang === 'eu' && x.eu || x.text })); rt.clear(); for (const x of g.trains) rt.set(x.n, +x.late || 0);
    const buses = (g.buses || []).filter(x => busById.has(x.n)); busAt = buses.length ? Date.now() : 0; busNow = new Set(buses.map(x => x.n)); 
    for (const x of buses) { const t = busById.get(x.n); let e = busLate(t, x, clock(x.at ? x.at * 1000 : Date.now() - 1e5).min); if (e != null && e < -700) e += 1440; x.lt = e; rt.set(x.n, e >= 2 ? e : 0); }
    drawNotes(); syncTrains(c); for (const o of live.values()) if (o.t.bus) o.mute = !!busAt && !busNow.has(o.t.n) && o.m0 - o.t.s[0][2] > 4;
    for (const x of buses) for (const o of live.values()) if (o.t.n === x.n && x.lt != null) { o.rep = x.lt >= 2 ? Math.round(x.lt) : 0; gauge(o, x, (x.at || 0) * 1000); o.told = x.at ? x.at * 1000 : at; o.goal = o.gps && Math.abs(x.lt - o.goal) < 3 ? o.goal + (x.lt - o.goal) * .6 : x.lt; o.seen = Date.now(); if (!o.gps) { o.gps = true; o.late = x.lt; } }
    for (const x of g.trains) for (const o of live.values()) if (o.t.n === x.n) {
      const off = o.m0 - c0().min, m = c.min + off, rep = +x.late || 0; let late = rep;
      // Renfe's own arrival estimate for the next stop gives the delay to the second instead of to the minute
      const nx = x.next && x.eta && rep > 0 ? o.t.s.find(q => q[0] === x.next) : null; if (nx) { const e = clock(Date.parse(x.eta)).min + off - nx[1]; if (Math.abs(e - rep) < 2) late = e; } o.info = x; if (o.cut) { if (o.cut.rep === rep) late = Math.min(late, o.cut.late); else o.cut = null; } let best = late;
      const X = (x.lon + 3.365) * 111320 * Math.cos(43.31 * Math.PI / 180), Z = (43.31 - x.lat) * 111132, [d, e] = project1(tracks[o.t.l], X, Z);
      // still at its first station minutes after leaving time, and reported on time: Renfe has no signal from it
      const s0 = o.t.s[0], D0 = stopD[o.t.l]?.[s0[0]]; o.mute = late < 1 && D0 != null && e < 400 && Math.abs(d - D0) < 250 && m - s0[2] > 5; if (o.mute) { o.gps = false; continue; }
      // the delay that puts the timetable train where the GPS sees it, never far from the one Renfe reports; a repeated position is stale, so it is ignored
      gauge(o, x, at, d); o.told = at; const key = x.lat + ',' + x.lon, moved = o.key && o.key !== key; o.key = key; o.rep = rep;
      if (e < 400 && moved) { let bs = 1e9; for (let q = late - 2; q <= late + 2; q += .1) { const w = where(o.t, m - q); if (w.d == null) continue; const s = Math.abs(w.d - d) + Math.abs(q - late) * 60; if (s < bs) { bs = s; best = q; } } }
      o.goal = o.gps && Math.abs(best - o.goal) < 3 ? o.goal + (best - o.goal) * .55 : best; o.seen = Date.now(); if (!o.gps) { o.gps = true; o.late = best; }
    }
  } catch { if (Date.now() - gpsAt > 18e4) { rt.clear(); gone.clear(); notes = []; drawNotes(); } }
  clearTimeout(pollT); pollT = setTimeout(poll, document.hidden ? 60000 : sel ? 5000 : 15000);
}
const c0 = () => clock();
const KIND = { cut: _t('Servicio cortado'), delay: _t('Retrasos en la línea'), access: _t('Accesos'), info: _t('Aviso') }, ORDER = ['cut', 'delay', 'info', 'access'];
function sinceTxt(iso) { if (!iso) return ''; const d = new Date(iso), n = new Date(), p = v => String(v).padStart(2, '0'), h = `${p(d.getHours())}:${p(d.getMinutes())}`; return d.toDateString() === n.toDateString() ? _t('Desde las {0}', h) : _t('Desde el {0}', lang === 'eu' ? `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())}` : `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`); }
// the line-wide ones and those of your station come first; the rest wait behind a tap
function drawNotes() {
  const n = $('notes'), k = JSON.stringify(notes) + me + kinds; if (n.dataset.k === k) return; n.dataset.k = k;
  const L = notes.map(x => typeof x === 'string' ? { kind: 'info', text: x } : x).filter(x => kindOn({ bus: !!x.lines })), here = new Set(busPat.flatMap((p, i) => callAt(i, me) >= 0 ? [p.line] : [])), mine = x => x.lines ? x.lines.some(l => here.has(l)) : towns.get(me).st.length > 0 && (!x.station || towns.get(me).st.some(k => name(k) === x.station)), rank = x => ORDER.indexOf(x.kind) + (mine(x) ? 0 : 10); L.sort((a, b) => rank(a) - rank(b));
  const item = x => { const a = el('article', 'note ' + x.kind), h = el('div', 'nh'); h.innerHTML = icon(x.kind === 'access' ? 'lift' : x.kind === 'info' ? 'info' : 'alert'); const b = el('div'); b.append(el('strong', '', x.lines ? _t('{0} en {1}', x.kind === 'cut' ? _t('Paradas anuladas') : _t('Aviso'), x.lines.join(', ')) : x.station ? _t('{0} en {1}', KIND[x.kind], x.station) : KIND[x.kind] || _t('Aviso')), el('p', '', x.text.replace(/(\d)-(\d)/g, '$1\u2060-\u2060$2'))); { const m = el('small'), more = x.text.length > 84; m.append([sinceTxt(x.since), more && _t('Ver más')].filter(Boolean).join(' · ')); if (m.textContent) b.append(m); if (more) { a.classList.add('fold'); a.tabIndex = 0; a.role = 'button'; a.ariaExpanded = 'false'; a.onclick = () => { const o = a.classList.toggle('open'); a.ariaExpanded = o; m.textContent = [sinceTxt(x.since), o ? _t('Ver menos') : _t('Ver más')].filter(Boolean).join(' · '); }; a.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); a.click(); } }; } } a.append(h, b); return a; };
  const M = L.filter(mine), R = L.filter(x => !mine(x) && !x.lines && towns.get(me).st.length), out = M.map(item); if (R.length) { const b = el('button', 'more', _t('Ver los de otras estaciones ({0})', R.length)); b.onclick = () => b.replaceWith(...R.map(item)); out.push(b); }
  n.hidden = !out.length; n.replaceChildren(...out); tellNews(M);
}
// what is wrong comes down once, like a notification; until it is read a dot stays on its tab
let told = {}, newsT = 0, newsM = []; try { told = JSON.parse(store.get('dichos')) || {}; } catch { }
const newsOff = () => { clearTimeout(newsT); $('news').classList.remove('on'); }, bellTab = document.querySelector('nav [data-t=run]');
function readNews() { for (const x of newsM) told[x.text] = 2; store.set('dichos', JSON.stringify(told)); bellTab.removeAttribute('data-n'); newsOff(); }
function tellNews(M) {
  newsM = M; if (gpsAt) { const has = new Set(notes.map(x => x.text || x)); for (const k in told) if (!has.has(k)) delete told[k]; } if (tab === 'run') { if (M.length) readNews(); return; } M.some(x => told[x.text] !== 2) ? bellTab.setAttribute('data-n', '') : bellTab.removeAttribute('data-n');
  const N = M.filter(x => !told[x.text] && (x.kind === 'cut' || x.kind === 'delay')); if (!N.length) return; const x = N[0], b = $('news'); for (const q of N) told[q.text] = 1; store.set('dichos', JSON.stringify(told));
  b.className = 'glass ' + x.kind; b.querySelector('.nh').innerHTML = icon('alert'); b.querySelector('strong').textContent = x.lines ? _t('{0} en {1}', x.kind === 'cut' ? _t('Paradas anuladas') : _t('Aviso'), x.lines.join(', ')) : KIND[x.kind]; b.querySelector('small').textContent = N.length > 1 ? _t('Y {0} avisos más', N.length - 1) : x.text; requestAnimationFrame(() => requestAnimationFrame(() => b.classList.add('on'))); clearTimeout(newsT); newsT = setTimeout(newsOff, 9000);
}
$('newsb').onclick = () => show('run'); $('newsx').onclick = () => readNews(); { let y = 0; $('news').addEventListener('pointerdown', e => { y = e.clientY; }); $('news').addEventListener('pointermove', e => { if (e.buttons && y - e.clientY > 18) newsOff(); }); }
if (FEED) { $('how').textContent = _t('La hora es siempre la actual. Trenes y buses siguen los datos en directo de Renfe y de Bizkaibus: posición, retrasos y avisos. Si alguno no envía su posición, va según su horario.'); }

// ---------- loop
// excavation that follows the chosen train through a tunnel, or shows an underground station
let digR = 0, digT = null, digD = 0; const digP = new THREE.Vector4(), tunnel = new Tunnel(scene); let tunO = null; scene.traverse(q => { if (q.isLight) q.layers.enable(1); });
function dig(dt) {
  const o = live.get(sel); let r = 0;
  // a train or a bus on its way under the hill is seen through it; an underground station is dug out
  { const T = o?.on && tracks[o.t.l], L = T && o.g.userData.len + 14, in_ = T && mode !== 'free' && mode !== 'cab' && !o.far && [-L, 0, L].some(e => T.kind(o.w.d + e) === 1) && world.h(o.pos.x, o.pos.z) > o.pos.y - 1; if (in_) tunO = o; tunnel.tick(dt, in_ ? o : null, T, o?.t.bus ? 0x3f7d22 : o?.t.l === 'B' ? 0x7c1f63 : 0x27509b, stations.filter(s => UNDER.has(s.s) && s.l === o?.t.l).map(s => s.d)); }
  if (mode === 'free' && !tween && dist0() < 1000) { let q = null, b = 190; for (const s of stations) if (UNDER.has(s.s)) { const e = Math.hypot(s.p.x - ctl.target.x, s.p.z - ctl.target.z); if (e < b) { b = e; q = s; } } if (q) { digP.set(q.p.x, q.p.z, q.p.y, q.yaw); digT = tracks[q.l]; digD = q.d; r = 32; } }
  digR += (r - digR) * (1 - Math.exp(-dt * 3.2)); if (!r && digR < 1.5) digR = 0; world.dig(digP.x, digP.y, digP.z, digR, digP.w);
  if (digR > 1 && digT) [-1, 1].forEach((e, i) => { const m = world.mouths[i], d = digD + e * digR * 1.3 * (i ? 1.05 : 1); digT.at(d, m.position); digT.at(d + e * 3, A); m.rotation.y = Math.atan2(A.x - m.position.x, A.z - m.position.z); }); if (rails) rails.glow.visible = digR > 1;
}
const flash = new THREE.PointLight(0x9fc4ff, 0, 60, 1.6), arc = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xcfe2ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, map: world.mats.lampGlow.map })); scene.add(flash, arc);
function sparks() { const o = live.get(sel), on = o?.on && !calm && mode !== 'cab' && !o.w.stop && o.t.l === 'B' && o.tun && Math.random() < .045; arc.visible = on; flash.intensity = on ? 90 : 0; if (on) { const p = o.g.userData.a.position; arc.position.set(p.x, p.y + 5.1 * o.scale, p.z); arc.scale.setScalar((1 + Math.random() * 2) * o.scale); flash.position.copy(arc.position); } }
// quality follows the machine: it climbs while frames come easily, steps back when they do not, and remembers where it settled
const TIER = [{ hi: 1.25, lo: .85, sh: 0, mp: 2 }, { hi: 1.6, lo: 1, sh: 1024, mp: 3.2 }, { hi: 2, lo: 1, sh: 2048, mp: 5.5 }, { hi: 2.5, lo: 1, sh: 2048, mp: 9 }, { hi: 3, lo: 2, sh: 4096, mp: 14 }];   // on a plain screen only whole ratios: in between, everything turns soft
let idleNow = false, pt = 0, ql = clamp(+(store.get('q') ?? 2), 0, 4), qcap = 4, readyAt = 1e12, fn = 0, fs = 0, good = 0, moved = 0, before = 0;
function perf(t) {
  const d = t - pt; pt = t; if (d > 200 || idleNow || tween || document.hidden || t < readyAt + 1500) { fn = fs = 0; return false; } fs += d; if (++fn < 75) return false; const avg = fs / fn; fn = fs = 0;
  if (moved < 0 && avg > before * .9) { moved = 0; qcap = ++ql; before = 1e9; return tier(t); }   // fewer pixels did not help, so the limit is elsewhere: put them back
  if (moved > 0 && avg > 21 && avg > before * 1.15) { moved = 0; qcap = --ql; return tier(t); }
  moved = 0; good = avg < 17.6 ? good + 1 : 0; if (avg > 29 && ql > 0 && before < 1e9) { before = avg; moved = -1; qcap = Math.min(qcap, --ql); return tier(t); } if (good > 1 && ql < qcap) { before = avg; good = 0; moved = 1; ql++; return tier(t); } return false;
}
function tier(t) { readyAt = t; store.set('q', ql); const q = TIER[ql]; sun.castShadow = q.sh > 0; if (q.sh && sun.shadow.mapSize.x !== q.sh) { sun.shadow.mapSize.set(q.sh, q.sh); sun.shadow.map?.dispose(); sun.shadow.map = null; } document.body.classList.toggle('lite', ql < 2); return true; }
function resize() { const q = TIER[ql], d = devicePixelRatio || 1; renderer.setPixelRatio(Math.min(d > 1.4 ? Math.min(d, q.hi) : d * q.lo, Math.sqrt(q.mp * 1e6 / (innerWidth * innerHeight)))); renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); if (mobile.matches) setH(hs); }
tier(1e12);
addEventListener('resize', resize); resize();
ctl.target.set(18500, 80, 8600); cam.position.copy(ctl.target).add(offset(33000, .7, .5));
let prev = performance.now(), tick = 0, tl = 0, tu = 0;
// the last view is kept as a picture, and the next time the app opens on it at once, with the map coming up behind in the same place
// the flat map you see on opening is kept from the time before: your stop from above, without trains, which will no longer be there
const homeT = new THREE.Vector3(); let homeD = 0, homeMe = '', shotK = '', shotAt = 0;
function snapshot(t) {
  if (innerWidth > 820) return;      // on a big screen the picture would look coarse: the train stands in for it
  const k = homeMe + nightNow + Math.round(innerWidth / innerHeight * 50); if (veiled || intro || tween || mode !== 'free' || sel || still || k === shotK || t - shotAt < 2500 || t - busyAt < 1200) return; shotAt = t;
  if (!world.sdOk || world.sdBusy || world.sdStale || world.job || !world.patch?.visible || nk !== +nightNow || Math.hypot(ctl.target.x - homeT.x, ctl.target.z - homeT.z) > 160) return;
  const w = Math.min(1290, Math.round(innerWidth * Math.min(2, devicePixelRatio || 1))), c = el('canvas'), P = cam.position.clone(), Q = cam.quaternion.clone(), T0 = ctl.target.clone(), was = plan2, si = sun.shadow.intensity, ring = youRing.visible; c.width = w; c.height = Math.round(w * innerHeight / innerWidth);
  plan2 = world.U.uFlat.value = 1; sun.shadow.intensity = 0; trainRoot.visible = youRing.visible = false; ctl.target.copy(homeT); cam.position.copy(homeT).add(offset(homeD, .001, 0)); cam.lookAt(homeT); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); renderer.render(scene, cam); c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
  plan2 = world.U.uFlat.value = was; sun.shadow.intensity = si; trainRoot.visible = true; youRing.visible = ring; ctl.target.copy(T0); cam.position.copy(P); cam.quaternion.copy(Q); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); renderer.render(scene, cam);
  { const s = el('canvas'); s.width = s.height = 32; const g = s.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0, 32, 32); const q = g.getImageData(0, 0, 32, 32).data; let bad = 0; for (let i = 0; i < q.length; i += 4) if (q[i] + q[i + 1] + q[i + 2] < 18) bad++; if (bad > 8) return; }      // a frame caught half drawn is no use
  shotK = k; c.toBlob(b => { if (!b) return; const f = new FileReader(); f.onload = () => { store.set('foto3', f.result); store.set('vista', JSON.stringify({ a: innerWidth / innerHeight, me: homeMe, n: nightNow })); }; f.readAsDataURL(b); }, 'image/jpeg', .8);
}
// the picture gives way once everything around is in place, or as soon as the map is touched
let veiled = true, calmN = 0; const unveil = () => { if (!veiled) return; veiled = false; document.body.classList.remove('veil'); setTimeout(() => $('still')?.remove(), 1000); const up = () => { if (tween || document.hidden) return void setTimeout(up, 120); if (!intro) return; intro = false; if (mode === 'free' && !sel && !still && !flat2) goMe(1800); }; setTimeout(up, calm ? 0 : 750); };
let busyAt = 0, odd = 0; for (const e of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'resize']) addEventListener(e, () => { busyAt = performance.now(); }, { passive: true, capture: true });
renderer.shadowMap.autoUpdate = false;
function frame(t) {
  odd++; const idle = !tween && t - busyAt > 1200 && (mode === 'free' || dist0() > 400); idleNow = idle; if (idle && odd % 2) return;
  const dt = Math.min(.1, (t - prev) / 1000); prev = t; const ms = nowMs(), c = clock(ms);
  if (introAt && t > introAt) { introAt = 0; if (mode === 'both') look('side'); }
  dtF = dt; syncTrains(c); dig(dt); camera(dt); unfold(dt); dusk(dt); shiftView(dt);
  const dist = mode === 'cab' ? 260 : cam.position.distanceTo(ctl.target);
  if (t - tl > 60) { light(dist); tl = t; } else { V.subVectors(sun.position, sun.target.position); sun.target.position.copy(ctl.target); sun.position.copy(ctl.target).add(V); }
  cam.near = mode === 'cab' ? .35 : clamp(dist * .02, .4, 200); cam.far = Math.max(26000, dist * 3); cam.updateProjectionMatrix();
  const k = clamp((dist - 700) / 2500, 0, 1); if (k > .05 && kinds !== 'tren' && !tween && odd % 3 === 0) busLines(); for (const r of ribbons) { r.visible = mode !== 'cab' && k > .05 && (r.userData.show?.() ?? true); r.material.depthTest = k < .05; r.position.y = k < .05 ? -2.94 : 0; r.material.uniforms.a.value = k < .05 ? .85 : clamp((k - .05) * 3, 0, 1); r.material.uniforms.px.value = 2.6 / innerHeight * Math.tan(cam.fov * Math.PI / 360) * (k < .05 ? 0 : 1.1) * (r.userData.thin || 1); }
  const o = live.get(sel) || [...live.values()].find(q => q.on && !q.t.bus); head.intensity = o?.on && o.tun && dist < 1500 && mode !== 'free' ? 700 : 0;
  if (head.intensity) { const T = tracks[o.t.l]; T.at(o.w.d + o.dir * (o.g.userData.len + 1), A); T.at(o.w.d + o.dir * 90, B); head.position.set(A.x, A.y + 3.2, A.z); head.target.position.copy(B); }
  if (rails) { rails.visible = dist < 14000; if (odd % 10 === 0 && rails.visible) rails.lod(cam.position); } stopsB.mesh.visible = dist < 2600;
  world.U.uT.value = t / 1000 % 4000; if (!tween || tick % 2) world.sharpen(ctl.target.x, ctl.target.z, dist < 1750 && !(tween && dist > 900 && !world.U.hiR.value.w), dist); sparks(); if (perf(t)) resize();
  if (rails?.visible) rails.barriers(dt, live);
  if (reveal.value < 6e4) reveal.value += dt * (calm ? 1e6 : 21000);
  { const n = world.update(ctl.target.x, ctl.target.z, dist, tween ? 5 : 9); if (veiled) { calmN = !n && laid && (dist > 1750 || world.patch?.visible) ? calmN + 1 : 0; if (calmN > 12 || tween) unveil(); } }
  if (odd % ((idle ? 4 : 2) * (dist > 2600 ? 3 : 1)) === 0) renderer.shadowMap.needsUpdate = true;
  cam.updateMatrixWorld(); renderer.render(scene, cam); snapshot(t); if (tunnel.a) tunnel.render(renderer, scene, cam, tunO?.g); pins(); drawYou();
  if (t - tu > 1000) {
    tu = t; tick++; if (tick % 20 === 0 && window.esNoche) setNight(esNoche()); const k = hm(c.min); if ($('clock').dataset.k !== k) { $('clock').dataset.k = k; $('clock').innerHTML = k.replace(':', '<i>:</i>'); }
    { const q = !sel && !still && mode === 'free' && !tween && (youHere() ? you : spot(me)), off = q && (Math.hypot(q.p.x - ctl.target.x, q.p.z - ctl.target.z) > 420 || dist0() > 2600); $('home').classList.toggle('on', !!off); const lb = youHere() ? _t('Mi ubicación') : townName(me); if (off && $('home').lastChild.textContent !== lb) $('home').lastChild.textContent = lb; }
    if (FEED) { const a = Math.round((Date.now() - gpsAt) / 1000); $('live').classList.toggle('on', a < 180); $('livet').textContent = a < 130 ? _t('En directo') : a < 180 ? _t('Hace 2 min') : navigator.onLine === false ? _t('Sin conexión') : _t('Según horario'); } else $('livet').textContent = _t('Según horario');
    if (sel) { drawDetail(); board(c); } else if (!still && (tab === 'run' || tab === 'here')) draw(); else if (!still && tick % 30 === 0) draw();
  }
}
// the times are ready before the map is
setMode('free'); view(false); syncTrains(clock()); $('board').replaceChildren(); setMe(me, false, false); show('here'); if (FEED) poll(); document.body.classList.add('usable');
// first pass: whole world at low detail before it shows
const nextFrame = () => new Promise(r => document.hidden ? setTimeout(r) : requestAnimationFrame(r)); let left = 1; while (left > 0) { left = world.update(18500, 8600, 33000, 13); await nextFrame(); }
removeEventListener('resize', onSize); resize(); prev = performance.now(); goMe(1); for (let i = 0; i < 3; i++) { await new Promise(r => setTimeout(r, 2)); camera(.05); shiftView(1); } homeT.copy(ctl.target); homeD = dist0(); homeMe = me; addEventListener('pointerdown', e => { if (e.target === canvas || $('pins').contains(e.target)) unveil(); }, { capture: true }); setTimeout(unveil, 14000);
reveal.value = 1e6; frame(prev); renderer.setAnimationLoop(frame); document.body.classList.remove('loading');
readyAt = performance.now(); let touched = false; addEventListener('pointerdown', () => { touched = true; }, { once: true, capture: true }); const link = (() => { const v = new URLSearchParams(location.search).get('v'); if (!v) return null; if (v.includes('/')) { history.replaceState(null, '', location.pathname); const [line, , dest, town, time, d] = v.split('/').map(q => { try { return decodeURIComponent(q); } catch { return q; } }), m = +time?.slice(0, 2) * 60 + +time?.slice(2), k = plain(town || ''); let best = null; for (const t of [...trainsOn(d), ...busesOn(d)]) if (lineOf(t) === line && rawDest(t).replace(BIOL0, 'Bilbao') === dest) t.s.forEach(q => { const e = Math.abs(q[2] - m) + (plain(name(q[0])) === k || plain(townName(townOf[q[0]])) === k ? 0 : 200); if (!best || e < best[0]) best = [e, t]; }); return best && best[0] < 230 ? [best[1], d] : null; } const d = v.slice(-8), n = v.slice(0, -8), t = [...trainsOn(d), ...busesOn(d)].find(q => String(q.n) === n); history.replaceState(null, '', location.pathname); return t ? [t, d] : null; })();
setTimeout(() => { if (link) open(...link); else if (!chosen) pick(); else if (!touched && auto) here(true).then(() => { if (!touched) ready(); }); else if (!touched) ready(); }, calm ? 0 : 700);
document.addEventListener('visibilitychange', () => { prev = performance.now(); if (FEED && !document.hidden && Date.now() - asked > 4000) poll(); });

// rails, bridges and tunnels are laid with the map already in use; then buses and stops take their height on them
await new Promise(r => setTimeout(r, 300));
rails = await buildRailway(world, [TB, TS], split, [H.B, H.S].map(L => L.map(s => [s, name(s)])), [data.via.B, data.via.S, data.via.x], UNDER);
for (const k in roadMemo) delete roadMemo[k]; for (const k in tracks) if (k[0] === 'p') { await breathe(); tracks[k] = roadTrack(busPat[+k.slice(1)].sh); } laid = true;
{ const X = new THREE.Matrix4(), v = new THREE.Vector3(); let i = 0; for (const k in stopsB) { const q = stopsB[k], y = world.roadY(q.p.x, q.p.z); stopsB.mesh.getMatrixAt(i, X); v.setFromMatrixPosition(X); X.setPosition(v.x, y, v.z); stopsB.mesh.setMatrixAt(i++, X); q.p.y = y; } stopsB.mesh.instanceMatrix.needsUpdate = true; if (sel) busRoute(live.get(sel)?.t.bus ? live.get(sel).t : null); }
// last of all, so that it does not compete with the first load: the offline copy, and saved notices renewed with the server
if (navigator.serviceWorker && (location.protocol === 'https:' || new URLSearchParams(location.search).has('sw'))) {
  const had = !!navigator.serviceWorker.controller; let fresh = false; navigator.serviceWorker.addEventListener('controllerchange', () => { fresh = had; });
  document.addEventListener('visibilitychange', () => { if (document.hidden && fresh && !document.querySelector('dialog[open]')) location.reload(); });      // a new version comes in while nobody is looking
  navigator.serviceWorker.register('sw.js').then(() => { if (canPush() && Notification.permission === 'granted' && (watches.length || store.get('push'))) syncPush(false); }).catch(() => { });
}
