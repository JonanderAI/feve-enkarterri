import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { startLoader } from './loader.js';
import { RELIEF, World, Track, Traffic, buildRailway } from './mundo.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeTrain, setTrainNight, setEnv, setDoors, setDetail } from './trenes.js';

const $ = id => document.getElementById(id), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const icon = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`, svg = (n, c = '') => { const e = el('span', 'ico ' + c); e.innerHTML = icon(n); return e; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = matchMedia('(max-width: 820px)');
const store = { get: k => { try { return localStorage.getItem('feve-' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('feve-' + k, v); } catch { } } };

// ---------- renderer and loading scene
const canvas = $('gl');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { $('lt').textContent = 'Este navegador no tiene activado WebGL, necesario para el mapa 3D.'; throw e; }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
{ const p = new THREE.PMREMGenerator(renderer); setEnv(p.fromScene(new RoomEnvironment(), .04).texture); p.dispose(); }
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6)); renderer.setSize(innerWidth, innerHeight, false);
const onSize = () => renderer.setSize(innerWidth, innerHeight, false); addEventListener('resize', onSize);
const intro = startLoader(renderer); $('load').classList.add('on');

// ---------- data
const files = ['horarios', 'via', 'terreno', 'mapa', 'edificios'], label = ['Cargando horarios', 'Tendiendo la vía', 'Levantando montes', 'Trazando carreteras', 'Construyendo pueblos'];
const data = {}; let done = 0;
const step = n => { $('load').style.setProperty('--p', n); document.querySelectorAll('#route i').forEach(i => i.classList.toggle('ok', n >= +i.dataset.p - .01)); }; step(0);
try {
  await Promise.all(files.map(async (f, i) => { const r = await fetch(`data/${f}.json`); if (!r.ok) throw new Error(f); data[f] = await r.json(); done++; step(done / 7); $('lt').textContent = label[Math.min(done, 4)]; }));
} catch (e) { $('lt').textContent = 'No se han podido cargar los datos. Recarga la página.'; throw e; }

// ---------- time (always Europe/Madrid)
const fmtP = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const nowMs = () => Date.now();
function clock(ms = nowMs()) { const p = {}; for (const { type, value } of fmtP.formatToParts(ms)) p[type] = value; return { day: p.year + p.month + p.day, min: +p.hour * 60 + +p.minute + (+p.second + (ms % 1000) / 1000) / 60 }; }
const hm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(Math.floor(m) % 60).padStart(2, '0');
const H = data.horarios, days = Object.keys(H.cal).sort(), name = s => H.st[s][0].replace('Bilbao la Concordia', 'Bilbao La Concordia');
const prevDay = d => days[days.indexOf(d) - 1];
const dayLabel = d => { const t = new Date(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6), 12); return t.toLocaleDateString('es-ES', { weekday: 'long' }).replace(/^./, c => c.toUpperCase()) + ' ' + t.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' }); };
// train record: {n, l, s:[[stop,arr,dep]]}
const pats = H.pats.map(p => p.map(([n, l, s]) => ({ n, l, s, badge: l === 'B' ? 'C4' : 'C5', color: l === 'B' ? 'var(--c4)' : 'var(--c5)', dest: name(s.at(-1)[0] === '05485' ? '05483' : s.at(-1)[0]), orig: name(s[0][0]) })));
const rt = new Map(); let gone = new Set(), notes = [];      // live: delay per train, cancelled trains, notices
const lateOf = (t, d) => d === today0() ? rt.get(t.n) || 0 : 0, isGone = (t, d) => gone.has(t.n) && d === today0(), today0 = () => clock().day;
const trainsOn = d => H.cal[d] == null ? [] : pats[H.cal[d]];
function running(c) {
  const o = []; for (const [d, off] of [[c.day, 0], [prevDay(c.day), 1440]]) for (const t of trainsOn(d)) { if (off === 0 && gone.has(t.n)) continue; const m = c.min + off; if (m >= t.s[0][2] - 3 && m <= t.s.at(-1)[1] + 1.2 + Math.max(live.get(t.n + d)?.late || 0, off ? 0 : rt.get(t.n) || 0)) o.push([t, m, t.n + d]); }
  return o;
}

// ---------- scene
const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xcfd9de, 9000, 30000); scene.background = new THREE.Color(0xcfd9de);
const cam = new THREE.PerspectiveCamera(42, 1, 1, 200000);
const sun = new THREE.DirectionalLight(0xffe2ba, 3), hemi = new THREE.HemisphereLight(0xdfeaf5, 0x9a9078, 1.5);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .6; scene.add(sun, sun.target, hemi);
for (const T of [data.via.B.p, data.via.S.p, ...data.via.x]) for (const p of T) p[2] *= RELIEF;
const world = new World(scene, data); world.cuttings([data.via.B.p, data.via.S.p]);
const TB = new Track(data.via.B.p, data.via.B.s, data.via.B.len), TS = new Track(data.via.S.p, data.via.S.s, data.via.S.len), tracks = { B: TB, S: TS };
let split = 0; while (Math.hypot(TB.p[split][0] - TS.p[split][0], TB.p[split][1] - TS.p[split][1]) < 8) split++;
world.style = store.get('mapa2') === 'real' ? 'real' : 'gris'; world.lines = [TB.p, TS.p];
const UNDER = new Set(['13206', '05455']);      // Ametzola and Basurto Hospital platforms are below street level
const rails = buildRailway(world, [TB, TS], split, [H.B, H.S].map(L => L.map(s => [s, name(s)])), [data.via.B, data.via.S, data.via.x], UNDER); world.setStyle(world.style); rails.setStyle(world.style);
const traffic = new Traffic(world);
// side of the train that faces the platform: 1 or -1 along increasing track index, 0 for both
const doorSide = { B: {}, S: {} }; for (const [l, L] of [['B', H.B], ['S', H.S]]) data.via[l].pl.forEach(([lo, hi], i) => { doorSide[l][L[i]] = UNDER.has(L[i]) ? 0 : lo < -2.2 && hi <= 2.2 ? -1 : 1; });
const stopD = { B: Object.fromEntries(H.B.map((s, i) => [s, TB.sd[i]])), S: Object.fromEntries(H.S.map((s, i) => [s, TS.sd[i]])) };

// far-view route ribbons, constant screen width
const MAXT = 14, trail = { value: Array.from({ length: MAXT }, () => new THREE.Vector2(-1e6, 0)) }, reveal = { value: 0 };
const ribbons = [[TS, 0x27509b, split - 1], [TB, 0x7c1f63, 0]].map(([T, color, s0]) => {
  const p = [], sd = [], ix = [], dd = []; let o = 0;
  for (let i = s0; i < T.p.length; i++) { const a = T.p[Math.max(0, i - 1)], b = T.p[Math.min(T.p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; for (const k of [-1, 1]) { p.push(T.p[i][0], T.p[i][2] + 3, T.p[i][1]); sd.push(-(b[1] - a[1]) / l * k, (b[0] - a[0]) / l * k); dd.push(i * T.step); } if (o) ix.push(o - 2, o - 1, o, o - 1, o + 1, o); o += 2; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('sd', new THREE.Float32BufferAttribute(sd, 2)); g.setAttribute('dd', new THREE.Float32BufferAttribute(dd, 1)); g.setIndex(ix);
  const m = new THREE.ShaderMaterial({ uniforms: { c: { value: new THREE.Color(color) }, a: { value: 1 }, px: { value: 1 }, len: { value: 900 }, tr: trail, rv: reveal }, transparent: true, depthTest: false, side: THREE.DoubleSide,
    vertexShader: 'attribute vec2 sd;attribute float dd;uniform float px;varying float vD;void main(){vD=dd;vec4 v=modelViewMatrix*vec4(position,1.);float w=max(.24,-v.z*px);gl_Position=projectionMatrix*modelViewMatrix*vec4(position+vec3(sd.x,0.,sd.y)*w,1.);}',
    fragmentShader: `uniform vec3 c;uniform float a,len,rv;uniform vec2 tr[${MAXT}];varying float vD;void main(){if(vD>rv)discard;float g=0.;for(int i=0;i<${MAXT};i++){float q=(tr[i].x-vD)*tr[i].y;if(q>0.&&q<len)g=max(g,pow(1.-q/len,1.6));}gl_FragColor=vec4(mix(c,vec3(1.,.72,.2),g*.9),max(a,g));\n#include <colorspace_fragment>\n}` });
  const r = new THREE.Mesh(g, m); r.frustumCulled = false; r.renderOrder = 5; r.userData.s = T === TS; scene.add(r); return r;
});

const ctl = new MapControls(cam, canvas); ctl.enableDamping = true; ctl.dampingFactor = .09; ctl.maxPolarAngle = 1.5; ctl.minDistance = 14; ctl.maxDistance = 96000; ctl.zoomToCursor = true;

// ---------- sun and sky
function sunPos(ms) {
  const d = ms / 864e5 - 10957.5, r = Math.PI / 180, g = (357.529 + .98560028 * d) * r, L = (280.459 + .98564736 * d + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * r, e = 23.439 * r;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L)), ha = (280.46061837 + 360.98564736629 * d - 3.1) * r - ra, la = 43.23 * r;
  return { alt: Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha)), az: Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(la) - Math.tan(dec) * Math.cos(la)) };
}
const C = h => new THREE.Color(h), sky = { day: C('#c3d8e6'), dusk: C('#e6bfa0'), night: C('#2b3754') }, tmpC = new THREE.Color();
let night = 0;
function light(ms, dist) {
  const { alt, az } = sunPos(ms), a = alt * 57.3; const plain = world.style === 'gris'; night = plain ? 0 : 1 - THREE.MathUtils.smoothstep(a, -7, 2.5); const dusk = plain ? 0 : Math.exp(-(((a - 2) / 6) ** 2));
  const e = Math.max(alt, .2), v = plain ? new THREE.Vector3(-.62, .74, .5) : night > .6 ? new THREE.Vector3(-.5, .8, .35) : new THREE.Vector3(-Math.sin(az) * Math.cos(e), Math.sin(e), Math.cos(az) * Math.cos(e));
  sun.position.copy(ctl.target).addScaledVector(v.normalize(), 6000); sun.target.position.copy(ctl.target);
  sun.color.set('#fff3df').lerp(tmpC.set('#ffb37a'), dusk * .75).lerp(tmpC.set('#b4c2e2'), night); sun.intensity = plain ? 2.15 : lerp(3, 1.15, night); if (plain) sun.color.set('#fffaf2');
  hemi.color.set('#dcebf7').lerp(tmpC.set('#93a1c6'), night); hemi.groundColor.set('#a39a80').lerp(tmpC.set('#50566a'), night); hemi.intensity = plain ? 2.25 : lerp(1.7, 1.5, night); if (plain) { hemi.color.set('#f3f7ff'); hemi.groundColor.set('#c3c8d2'); }
  scene.background.copy(sky.day).lerp(sky.dusk, dusk * .8 * (1 - night)).lerp(sky.night, night); if (plain) scene.background.set('#eef1f5'); scene.fog.color.copy(scene.background); world.fogMix.value.copy(scene.background).convertLinearToSRGB();
  scene.fog.near = Math.max(3500, dist * .95); scene.fog.far = Math.max(17000, dist * 1.9);
  const s = clamp(dist * 1.05, 90, 5200), c = sun.shadow.camera; c.left = c.bottom = -s; c.right = c.top = s; c.near = 100; c.far = 14000; c.updateProjectionMatrix(); sun.shadow.normalBias = clamp(s / 900, .08, 3);
    for (const v of [0, 1, 2]) world.mats['wall' + v].emissiveIntensity = night * .95; world.mats.lampGlow.opacity = night; world.U.uNight.value = night; setTrainNight(clamp(night * 1.3, .12, 1)); document.body.classList.toggle('night', night > .5);
}

// ---------- train motion
const ease = u => { const a = .16, v = 1 / (1 - a); return u < a ? v * u * u / (2 * a) : u > 1 - a ? 1 - v * (1 - u) ** 2 / (2 * a) : v * (u - a / 2); };
function where(t, m) {                         // position along its track at minute m
  const s = t.s, D = stopD[t.l]; let i = 0; while (i < s.length - 1 && m >= s[i + 1][1] - (s[i + 1][1] === s[i + 1][2] ? .35 : 0)) i++;
  const nx = s[i + 1], d0 = D[s[i][0]];
  if (!nx || m <= s[i][2]) return { i, stop: true, d: d0, d1: nx ? D[nx[0]] : null, v: 0 };
  const a = s[i][2], b = nx[1] - (nx[1] === nx[2] ? .35 : 0), u = clamp((m - a) / Math.max(.2, b - a), 0, 1), d1 = D[nx[0]];
  if (d0 == null || d1 == null) return { i, stop: false, d: null, d1: null };
  const d = lerp(d0, d1, ease(u)), dd = lerp(d0, d1, ease(Math.min(1, u + .004)));
  return { i, stop: false, d, d1, v: Math.abs(dd - d) / (.004 * Math.max(.2, b - a)) * .06 };
}
const live = new Map(), trainRoot = new THREE.Group(); scene.add(trainRoot);
const A = new THREE.Vector3(), B = new THREE.Vector3(), V = new THREE.Vector3();
const head = new THREE.SpotLight(0xfff0cc, 0, 260, .32, .6, 1.1); scene.add(head, head.target);
function place(o) {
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
let dtF = 0, sel = null, mode = 'free';                 // free | follow | cab | cine
function syncTrains(c) {
  const seen = new Set();
  for (const [t, m, id] of running(c)) {
    seen.add(id); let o = live.get(id);
    if (!o) {
      o = { id, t, pos: new THREE.Vector3(), yaw: 0, scale: 1, g: makeTrain(t.l === 'B' ? 3600 : 2400, t.dest), late: 0 }; trainRoot.add(o.g); live.set(id, o);
      const p = o.pin = el('button', 'tr'); p.style.setProperty('--k', t.color); o.tip = el('span', 'tip glass'); const b = el('b'); b.innerHTML = '<i class="dir"><svg viewBox="-30 -30 60 60"><path d="M25.2 -2.6Q28 0 25.2 2.6L12.2 14.1A18.6 18.6 0 1 1 12.2 -14.1Z"/></svg></i>'; o.arrow = b.firstChild; b.append(el('span', '', t.badge)); p.append(o.tip, b); p.setAttribute('aria-label', `Tren ${t.n} a ${t.dest}`); p.onclick = () => select(id); $('pins').append(p);
    }
    if (o.gps && Date.now() - o.seen > 18e4) o.gps = false; o.late += ((o.gps ? o.goal : 0) - o.late) * .02; o.m0 = m; o.m = m - o.late; const w = o.w = where(t, o.m); const L = t.l === 'B' ? H.B : H.S; o.dir = L.indexOf(t.s.at(-1)[0]) > L.indexOf(t.s[0][0]) ? 1 : -1;
    o.on = w.d != null; o.g.visible = o.on;
    if (o.on) { tracks[t.l].at(w.d, V); const k = clamp((V.distanceTo(cam.position) / 260) ** .5, 1, 4.5); o.scale = mode === 'cab' ? 1 : k; setDetail(o.g, V.distanceTo(cam.position) / k < 420); place(o); o.tun = tracks[t.l].kind(w.d) === 1; for (const x of o.g.userData.xray) x.visible = !(mode === 'cab' && sel === id); }
  }
  for (const [id, o] of live) if (!seen.has(id)) { trainRoot.remove(o.g); o.pin.remove(); live.delete(id); if (sel === id) deselect(); }
}

// ---------- pins
const stations = [...new Set([...H.B, ...H.S.slice(0, H.S.indexOf('05497') + 1)])].map((s, i) => {
  const l = stopD.B[s] != null ? 'B' : 'S', p = tracks[l].at(stopD[l][s]).clone(), b = el('button', 'st'); const em = el('em', '', name(s)); b.append(em, el('i')); b.onclick = () => { setMe(s); show('here'); }; $('pins').append(b);
  const rank = { '05451': 0, '05467': 0, '05483': 0, '05497': 0, '05473': 1, '05457': 1, '05485': 1, '05471': 2, '05475': 2, '05487': 2, '05463': 2 }[s] ?? 3;
  const n = tracks[l].at(stopD[l][s] + 40); return { s, p: p.clone(), b, rank, yaw: Math.atan2(n.x - p.x, n.z - p.z) };
}).sort((a, b) => a.rank - b.rank), byMe = () => [...stations].sort((a, b) => (b.s === me) - (a.s === me));
const scr = new THREE.Vector3();
function project(p, dy) { scr.copy(p); scr.y += dy; scr.project(cam); return scr.z < 1 && Math.abs(scr.x) < 1.1 && Math.abs(scr.y) < 1.1 ? [(scr.x + 1) / 2 * innerWidth, (1 - scr.y) / 2 * innerHeight] : null; }
function tipOf(o) {
  if (o.id !== sel) return; const n = o.t.s[o.w.i + 1]; o.tip.textContent = o.w.stop ? name(o.t.s[o.w.i][0]) : name(n[0]); o.tip.append(el('small', '', o.w.stop ? ' · en estación' : ` · ${Math.abs(o.w.d1 - o.w.d) > 950 ? (Math.abs(o.w.d1 - o.w.d) / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' km' : Math.round(Math.abs(o.w.d1 - o.w.d) / 10) * 10 + ' m'}`));
}
function pins() {
  const inTun = mode === 'cab' && live.get(sel)?.tun; const used = [], hit = (x, y, w, h) => used.some(r => Math.abs(r[0] - x) < (r[2] + w) / 2 && Math.abs(r[1] - y) < (r[3] + h) / 2);
  const mine = stations.find(x => x.s === me), mq = mine && project(mine.p, 9);
  for (const o of live.values()) {
    const far = o.pos.distanceTo(cam.position) > (o.far ? 1100 : 1300), q = o.on && !inTun && !(mode === 'cab' && o.id === sel) && project(o.pos, far ? 1.5 : 5.5 * o.scale + 1);
    if (q) { const k = 6 * o.scale; scr.set(o.pos.x + Math.sin(o.yaw) * k, o.pos.y + (far ? 1.5 : 5.5 * o.scale + 1), o.pos.z + Math.cos(o.yaw) * k).project(cam); o.arrow.style.transform = `rotate(${Math.atan2((1 - scr.y) / 2 * innerHeight - q[1], (scr.x + 1) / 2 * innerWidth - q[0])}rad)`; } o.pin.classList.toggle('on', o.id === sel); o.pin.classList.toggle('next', nextIds.has(o.id) && !sel);
    if (!q) { o.pin.style.display = 'none'; continue; }
    if (o.far !== far) o.pin.classList.toggle('far', o.far = far);        // far away the marker rides on the track itself
    if (far) { o.pin.style.display = ''; o.pin.style.transform = `translate(${q[0]}px,${q[1]}px) translate(-50%,-50%)`; used.push([q[0], q[1], 34, 34]); tipOf(o); continue; }
    if (mq && Math.abs(q[0] - mq[0]) < 74 && q[1] - mq[1] > -50 && q[1] - mq[1] < 80) q[1] = mq[1] - 50;
    for (let k = 0; k < 4 && used.some(r => r[2] === 50 && Math.abs(r[0] - q[0]) < 40 && Math.abs(r[1] + 32 - q[1]) < 40); k++) q[0] += 42;
    o.pin.style.display = ''; o.pin.style.transform = `translate(${q[0]}px,${q[1] - 4}px) translate(-50%,-100%)`; used.push([q[0], q[1] - 32, 50, 56]);
    if (o.id === sel) { tipOf(o); used.push([q[0], q[1] - 80, 220, 40]); }
  }
  for (const s of byMe()) {
    const far = s.p.distanceTo(cam.position), q = !inTun && far < (s.s === me ? 2e5 : [150000, 26000, 15000, 8000][s.rank]) && project(s.p, 9), w = s.b.w ||= (s.s === me ? 40 : 24) + name(s.s).length * 7.8;
    if (!q || s.s !== me && hit(q[0], q[1] - 18, w, 38)) { s.b.style.display = 'none'; continue; }
    s.b.style.display = ''; s.b.style.transform = `translate(${q[0]}px,${q[1]}px) translate(-50%,-100%)`; used.push([q[0], q[1] - 18, w, 38]);
  }
}

// ---------- camera
let tween = null;
const offset = (dist, polar, yaw) => new THREE.Vector3(Math.sin(polar) * Math.sin(yaw), Math.cos(polar), Math.sin(polar) * Math.cos(yaw)).multiplyScalar(dist);
const yawNow = () => Math.atan2(cam.position.x - ctl.target.x, cam.position.z - ctl.target.z);
function fly(p, dist, polar = 1, yaw = yawNow(), ms = 2200) {
  if (typeof p === 'object' && p.isVector3) mode === 'free' || setMode('free');
  tween = { t0: performance.now(), ms: calm ? 1 : ms, p0: cam.position.clone(), q0: ctl.target.clone(), get: typeof p === 'function' ? p : () => p, off: offset(dist, polar, yaw), hop: ctl.target.distanceTo(typeof p === 'function' ? p() : p) * .18 };
}
let lookV = 'side';
function setMode(m) { mode = m; document.querySelectorAll('#views button').forEach(b => b.classList.toggle('on', m === b.dataset.v || m === 'follow' && b.dataset.v === lookV)); ctl.enabled = m !== 'cab'; const f = m !== 'free'; ctl.enablePan = !f; ctl.zoomToCursor = !f; ctl.minDistance = f ? 24 : 40; ctl.maxDistance = f && m !== 'both' ? 2600 : 96000; ctl.mouseButtons.LEFT = f ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN; ctl.touches.ONE = f ? THREE.TOUCH.ROTATE : THREE.TOUCH.PAN; cam.fov = m === 'cab' ? (tall() ? 74 : 60) : 42; cam.updateProjectionMatrix(); }
const last = new THREE.Vector3(), okT = new THREE.Vector3(18500, 80, 8600);
let offY = 0, offX = 0;
function shiftView(dt) {                       // keeps the subject in the part of the screen the panels leave free
  const w = innerWidth, h = innerHeight, m = mobile.matches, y = m ? (sheet.offsetHeight - 70) / 2 - (sel ? 44 : 14) : 0, x = m || mode === 'cab' ? 0 : -Math.min(210, w * .16), k = 1 - Math.exp(-dt * 7);
  offY += (y - offY) * k; offX += (x - offX) * k; cam.setViewOffset(w, h, offX, offY, w, h);
}
const tall = () => innerWidth < innerHeight, near = d => tall() ? d * 1.38 : d;
// the station the train is seen against: yours while it is still ahead, otherwise its next stop
function anchor(o) { const i = o.w.stop ? o.w.i : o.w.i + 1, s = o.t.s, j = s.findIndex((q, k) => k >= i && q[0] === me), id = j >= 0 ? me : s[Math.min(i, s.length - 1)][0]; return stations.find(q => q.s === id); }
function both(o, S) {                          // framing that holds train and station: closer as the train arrives
  const sep = Math.hypot(S.p.x - o.pos.x, S.p.z - o.pos.z), along = sep > 40 ? Math.atan2(o.pos.x - S.p.x, o.pos.z - S.p.z) : o.yaw + Math.PI, t = tall();
  return { p: new THREE.Vector3().lerpVectors(o.pos, S.p, .5), d: Math.max(t ? 150 : 110, sep * (t ? 2.45 : 1.95) + 70), pol: lerp(1.02, .72, clamp(sep / 5000, 0, 1)), yaw: along + (t ? .22 : .95) };
}
function look(v) {                             // both | side | top | cab | cine
  const o = live.get(sel); if (!o?.on) return; lookV = v; tween = null;
  if (v === 'both') { const S = anchor(o); if (!S) return look('side'); setMode('both'); last.copy(o.pos); const q = both(o, S); fly(() => both(o, S).p, q.d, q.pol, q.yaw, 2200); return; }
  if (v === 'cab') { setMode('cab'); return; }
  setMode(v === 'cine' ? 'cine' : 'follow'); last.copy(o.pos); const far = cam.position.distanceTo(o.pos) > 1500;
  if (v === 'top') fly(() => o.pos, near(300), .38, o.yaw + Math.PI, far ? 2800 : 1600); else fly(() => o.pos, near(v === 'cine' ? 50 : 72), v === 'cine' ? 1.22 : 1.04, o.yaw + (v === 'cine' ? .42 : tall() ? .4 : .62), far ? 2800 : 1600);
}
const dist0 = () => cam.position.distanceTo(ctl.target);
function camera(dt) {
  const o = live.get(sel);
  if (mode === 'cab' && o?.on) {
    const T = tracks[o.t.l], d = o.w.d + o.dir * (o.g.userData.len + 1.1); T.at(d, A); T.at(d + 26 * o.dir, B); cam.position.set(A.x, A.y + 3.05, A.z); cam.lookAt(B.x, B.y + 2.5, B.z); ctl.target.copy(B); return;
  }
  if ((mode === 'follow' || mode === 'cine') && o?.on && !tween) { V.subVectors(o.pos, last); ctl.target.add(V); cam.position.add(V); }
  if (o?.on) last.copy(o.pos);
  if (tween) {
    const u = Math.min(1, (performance.now() - tween.t0) / tween.ms), e = u < .5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2, q = tween.get();
    ctl.target.lerpVectors(tween.q0, q, e); V.copy(q).add(tween.off); cam.position.lerpVectors(tween.p0, V, e); cam.position.y += Math.sin(e * Math.PI) * tween.hop; if (u === 1) tween = null;
  } else if (mode === 'both' && o?.on) {
    const S = anchor(o); if (!S) setMode('follow'); else { const q = both(o, S), k = 1 - Math.exp(-dt * 1.6); V.subVectors(cam.position, ctl.target); const l = V.length(), pol = Math.acos(clamp(V.y / l, -1, 1)), y = Math.atan2(V.x, V.z), dy = Math.atan2(Math.sin(q.yaw - y), Math.cos(q.yaw - y)); ctl.target.lerp(q.p, k); cam.position.copy(ctl.target).add(offset(l * (q.d / l) ** k, pol + (q.pol - pol) * k, y + dy * k)); }
  } else if (mode === 'cine') { V.subVectors(cam.position, ctl.target); V.applyAxisAngle(A.set(0, 1, 0), dt * .13); V.y = V.length() * (.3 + .17 * Math.sin(performance.now() / 5200)); V.setLength(near(46 + 13 * Math.sin(performance.now() / 7300))); cam.position.copy(ctl.target).add(V); }
  if (mode === 'free' && !tween) { if (world.zone(ctl.target.x, ctl.target.z) > .3) okT.copy(ctl.target); else { V.subVectors(okT, ctl.target); V.y = 0; ctl.target.add(V); cam.position.add(V); } const g = world.h(ctl.target.x, ctl.target.z); ctl.target.y += (g - ctl.target.y) * .1;  }
  if (!tween) ctl.update();
  const g = world.h(cam.position.x, cam.position.z) + 2.5; if (cam.position.y < g) cam.position.y = g; cam.lookAt(ctl.target);
}

// ---------- panel
const sheet = $('sheet'); let tab = 'here', still = null, showPast = false, me = store.get('me') || '05467'; if (!H.st[me]) me = '05467';
const buzz = () => { try { navigator.vibrate?.(8); } catch { } };
const TABS = ['here', 'dep', 'run', 'full'], fresh = p => { p.classList.remove('still'); setTimeout(() => p.classList.add('still'), 700); };
function show(t) {
  tab = t; document.querySelector('nav').style.setProperty('--i', TABS.indexOf(t)); document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-selected', b.dataset.t === t));
  for (const k of TABS) $('p-' + k).hidden = k !== t; fresh($('p-' + t)); sheet.classList.toggle('wide', t === 'full'); if (mobile.matches) setH(t === 'full' ? 2 : 1); draw();
  if (t === 'full') requestAnimationFrame(() => { const n = document.querySelector('tr.my td.nx') || document.querySelector('td.nx'), h = $('tt').querySelector('tbody th'); if (n) $('tt').scrollLeft = n.offsetLeft - h.offsetWidth - 60; });
}
function view(detail) { $('list').style.display = detail ? 'none' : 'contents'; $('detail').style.display = detail ? 'contents' : 'none'; $('detail').hidden = !detail; sheet.classList.toggle('wide', !detail && tab === 'full'); if (mobile.matches && (detail || tab !== 'full')) setH(1); if (!detail) fresh($('p-' + tab)); }
function select(id, v) { const o = live.get(id); v ||= tab === 'here' && o?.on && anchor(o)?.s === me ? 'both' : 'side'; still = null; sel = id; view(true); buzz(); if (o?.on) look(v); drawDetail(); $('detail').querySelector('.pane').scrollTop = 0; }
function deselect() { sel = still = null; if (mode !== 'free') setMode('free'); view(false); draw(); }
const badge = t => { const b = el('span', 'bd'); b.append(t.badge); return b; };
const eta = m => m < .7 ? 'Ya' : m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)} h ${Math.round(m % 60)} min`;
const lateTxt = o => o?.mute && !o.gps ? 'sin señal' : !o?.gps ? '' : o.rep >= 1 ? `+${o.rep} min` : 'puntual';
function row(t, title, sub, right, rsub, cb, past) {
  const b = el('button', 'row' + (past ? ' past' : '')); b.style.setProperty('--k', t.color); const a = el('span'), r = el('span', 'r'); a.append(el('strong', '', title), el('em', '', sub)); r.append(right, el('em', '', rsub)); b.append(badge(t), a, r); b.onclick = cb; return b;
}
function status(o) {
  if (o.w.d == null) return 'Fuera del mapa, en Cantabria'; const s = o.t.s;
  if (o.m < s[0][2]) return `Sale de ${name(s[0][0])}`; if (o.w.i === s.length - 1) return `En ${name(s.at(-1)[0])}`; return o.tun ? 'En un túnel' : o.w.stop ? `Parado en ${name(s[o.w.i][0])}` : `Próxima: ${name(s[o.w.i + 1][0])}`;
}
const open = (t, d) => { const id = t.n + d; if (live.has(id)) select(id); else { sel = null; still = [t, d]; if (mode !== 'free') setMode('free'); view(true); drawDetail(); } };
const outward = t => { const L = t.l === 'B' ? H.B : H.S; return L.indexOf(t.s.at(-1)[0]) > L.indexOf(t.s[0][0]); };
// next departures from a station, soonest first, corrected with the live delay when there is one
function departures(s, c) {
  const o = []; for (const d of [c.day, days[days.indexOf(c.day) + 1]]) if (d) for (const t of trainsOn(d)) {
    const i = t.s.findIndex(q => q[0] === s); if (i < 0 || i === t.s.length - 1) continue; const L = live.get(t.n + d), late = L?.gps ? L.late : d === c.day ? rt.get(t.n) || 0 : 0, m = t.s[i][2] + (d === c.day ? 0 : 1440) + Math.max(0, late); if (m > c.min - .35) o.push({ late, gone: d === c.day && gone.has(t.n), t, d, i, in: m - c.min, at: t.s[i][2], L, tomorrow: d !== c.day });
  }
  return o.sort((a, b) => a.in - b.in);
}
const cards = {}; let nextIds = new Set();
function board(c) {
  const L = departures(me, c), B = $('board'); nextIds = new Set();
  let prevCard = null; for (const k of ['i', 'B', 'S']) {
    const A0 = L.filter(x => (outward(x.t) ? x.t.l : 'i') === k), D = A0.filter(x => !x.gone), x = D[0], lost = A0.filter(q => q.gone && q.in < 180); let e = cards[k];
    if (!x) { e?.b.remove(); delete cards[k]; continue; }
    if (!e || e.id !== x.t.n + x.d + me) {
      const b = el('button', 'card'); b.innerHTML = '<div class="m"><span class="bd"></span><span><strong></strong><span class="w"></span></span><span class="t"><span class="big"></span><span class="clk"></span></span></div><div class="way"><u></u></div><div class="then"></div><div class="lost" hidden></div>';
      const n = { id: x.t.n + x.d + me, b, q: s => b.querySelector(s) }; e ? e.b.replaceWith(b) : prevCard ? prevCard.after(b) : B.prepend(b); e = cards[k] = n; b.onclick = () => open(x.t, x.d);
      b.style.setProperty('--k', x.t.color); n.q('.bd').replaceWith(badge(x.t)); n.q('strong').textContent = x.t.dest;
      const w = n.q('.way'), from = Math.max(0, x.i - 5); n.from = from; for (let i = from; i <= x.i; i++) { const p = el('i'); p.style.left = (x.i === from ? 100 : (i - from) / (x.i - from) * 100) + '%'; w.append(p); } n.t = el('b'); w.append(n.t);
    }
    prevCard = e.b; if (x.L) nextIds.add(x.t.n + x.d);
    const clk = e.q('.clk'), dl = Math.round(x.late), far = x.tomorrow || x.in > 600; clk.textContent = far ? (x.tomorrow ? 'mañana' : '') : gpsAt && x.late > .9 ? `${hm(x.at)} · +${dl} min` : hm(x.at); clk.className = 'clk' + (x.late > .9 ? ' late' : '');
    const lo = e.q('.lost'); lo.hidden = !lost.length; if (lost.length) lo.textContent = `Cancelado el de las ${lost.map(q => hm(q.at)).join(' y ')}`;
    const big = e.q('.big'), go = x.in < .7; big.className = 'big' + (go ? ' go' : ''); if (go) big.textContent = 'Ya'; else if (x.in < 60) big.replaceChildren(String(Math.round(x.in)), el('small', '', 'min')); else if (x.tomorrow || x.in > 600) big.textContent = hm(x.at); else big.replaceChildren(String(Math.floor(x.in / 60)), el('small', '', 'h '), String(Math.round(x.in % 60)).padStart(2, '0'), el('small', '', 'min'));
    const o = x.L, live1 = o && o.m >= x.t.s[0][2], left = live1 ? x.i - (o.w.stop ? o.w.i : o.w.i + 1) : 0;
    e.q('.w').textContent = !live1 ? `Sale a las ${hm(x.t.s[0][2])}` : left <= 0 ? (o.w.stop ? 'Está en tu estación' : 'Llegando a tu estación') : o.mute ? 'Sin señal, según horario' : `A ${left === 1 ? '1 parada' : left + ' paradas'}, ${o.w.stop ? 'en' : 'pasado'} ${name(x.t.s[o.w.i][0]).replace(' Zorrozgoiti', '')}`;
    let u = 0; if (live1 && x.i > e.from) { const s = x.t.s, i = o.w.i, f = o.w.stop || i >= x.i ? 0 : clamp((o.m - s[i][2]) / Math.max(.3, s[i + 1][1] - s[i][2]), 0, 1); u = clamp((i + f - e.from) / (x.i - e.from), 0, 1); }
    e.t.style.left = u * 100 + '%'; e.t.style.opacity = live1 ? 1 : .35; e.q('.way u').style.transform = `scaleX(${u})`; e.q('.way').style.display = x.i === 0 ? 'none' : '';
    const th = e.q('.then'), A = D.slice(1).filter(y => y.tomorrow === x.tomorrow).slice(0, 3), T1 = A.length ? null : D.slice(1).find(y => y.tomorrow), k2 = A.map(y => y.at) + '|' + T1?.at;
    if (th.dataset.k !== k2) { th.dataset.k = k2; th.replaceChildren(...(A.length ? ['Después', ...A.map(y => el('b', '', hm(y.at)))] : T1 ? ['Último de hoy. Mañana', el('b', '', hm(T1.at))] : [])); }
  }
  if (!L.length && !B.querySelector('.empty')) B.append(el('p', 'empty', 'No hay más trenes en el horario cargado.')); else if (L.length) B.querySelector('.empty')?.remove();
}
function draw() {
  const c = clock();
  if (tab === 'here' || !nextIds.size) board(c);
  if (tab === 'run') {
    const L = [...live.values()].sort((a, b) => a.t.l === b.t.l ? a.m - b.m : a.t.l < b.t.l ? -1 : 1), f = document.createDocumentFragment();
    for (const o of L) { const s = o.t.s, r = row(o.t, o.t.dest, status(o), eta(Math.max(0, s.at(-1)[1] - o.m)), o.gps || o.mute ? lateTxt(o) : `llega ${hm(s.at(-1)[1])}`, () => select(o.id)), p = el('span', 'prog'), i = el('i'); if (o.gps) r.querySelector('.r em').className = o.rep >= 1 ? 'late' : 'ontime'; i.style.transform = `scaleX(${clamp((o.m - s[0][2]) / (s.at(-1)[1] - s[0][2]), 0, 1)})`; p.append(i); r.append(p); f.append(r); }
    if (!L.length) { const n = nextTrain(c); f.append(el('p', 'empty', n ? `No hay trenes circulando. El primero sale ${n[1]} a las ${hm(n[0].s[0][2])} de ${n[0].orig}.` : 'No hay trenes circulando en este momento.')); }
    $('p-run').replaceChildren(f);
  }
  if (tab === 'dep') drawDeps(c);
  if (tab === 'full') drawTable(c);
}
function nextTrain(c) { const a = trainsOn(c.day).find(t => t.s[0][2] > c.min); if (a) return [a, 'hoy']; const d = days[days.indexOf(c.day) + 1]; return d ? [trainsOn(d)[0], 'mañana'] : null; }
function drawDeps(c) {
  const f = $('from').value, t = $('to').value, d = $('day').value, today = d === c.day, L = [];
  for (const x of trainsOn(d)) { const i = x.s.findIndex(q => q[0] === f), j = x.s.findIndex(q => q[0] === t); if (i >= 0 && j > i) L.push([x, x.s[i][2], x.s[j][1]]); }
  L.sort((a, b) => a[1] - b[1]); const out = document.createDocumentFragment(), old = today ? L.filter(q => q[1] < c.min) : [];
  if (old.length) { const b = el('button', 'more', showPast ? 'Ocultar los que ya han salido' : `Ver ${old.length} que ya han salido`); b.onclick = () => { showPast = !showPast; draw(); }; out.append(b); }
  for (const [x, a, b] of L) { const past = today && a + Math.max(0, lateOf(x, d)) < c.min; if (past && !showPast) continue; out.append(row(x, `${hm(a)} → ${hm(b)}`, x.dest, today && gone.has(x.n) ? 'Cancelado' : today && !past ? eta(a + Math.max(0, lateOf(x, d)) - c.min) : `${b - a} min`, today && !past && lateOf(x, d) > .9 ? `+${Math.round(lateOf(x, d))} min` : today && !past ? `${b - a} min de viaje` : 'de viaje', () => open(x, d), past)); if (today && gone.has(x.n)) out.lastChild.classList.add('gone'); }
  if (!L.length) out.append(el('p', 'empty', f === t ? 'Elige dos estaciones distintas.' : 'No hay tren directo entre estas estaciones. Prueba con transbordo en Aranguren.'));
  else if (today && old.length === L.length && !showPast) out.append(el('p', 'empty', 'Ya no quedan trenes hoy. Elige otro día.'));
  $('deps').replaceChildren(out);
}
function drawTable(c) {
  const [l, r] = $('dir').value, d = $('day2').value, S = l === 'B' ? H.B : H.S, order = r === '1' ? [...S].reverse() : S, T = trainsOn(d).filter(t => t.l === l && order.indexOf(t.s.at(-1)[0]) > order.indexOf(t.s[0][0]));
  const R = order.map(s => [s, T.map(t => t.s.find(q => q[0] === s)?.[2])]).filter(v => v[1].some(q => q != null)), key = t => (t.s.find(x => x[0] === (l === 'B' ? '05467' : '05484')) || t.s[0])[2], ix = T.map((t, i) => i).sort((a, b) => key(T[a]) - key(T[b]));
  const tb = el('table'), th = el('thead'), hr = el('tr'); hr.append(el('th', '', 'Estación')); ix.forEach(i => hr.append(el('th', '', T[i].n))); th.append(hr); const bd = el('tbody');
  for (const [s, v] of R) { const tr = el('tr', s === me ? 'my' : ''), h = el('th', '', name(s)); h.scope = 'row'; tr.append(h); let nx = d !== c.day; ix.forEach(i => { const m = v[i], td = el('td', m == null ? 'no' : '', m == null ? '·' : hm(m)); if (!nx && m != null && m >= c.min) { td.className = 'nx'; nx = true; } tr.append(td); }); bd.append(tr); }
  tb.append(th, bd); const x = $('tt').scrollLeft, y = $('tt').scrollTop; $('tt').replaceChildren(tb); $('tt').scrollLeft = x; $('tt').scrollTop = y;
}
function drawDetail() {
  const o = live.get(sel), t = o?.t || still?.[0]; if (!t) return; sheet.style.setProperty('--k', t.color);
  $('dbd').textContent = t.badge; $('dt').textContent = t.dest; $('views').hidden = !o?.on;
  const st = el('span', '', o?.gps ? lateTxt(o) + (o.w.stop ? '' : ` · ${Math.round(o.w.v)} km/h`) : o?.mute ? 'sin señal' : o?.on && !o.w.stop ? `unos ${Math.round(o.w.v)} km/h` : `Tren ${t.n}`); if (o?.gps) st.className = o.rep >= 1 ? 'late' : 'ontime';
  $('state').replaceChildren(el('u'), document.createTextNode(o ? status(o) : dayLabel(still[1])), st);
  const s = t.s, i0 = o ? (o.w.stop ? o.w.i : o.w.i + 1) : 0, j0 = Math.max(0, i0 - 1);
  $('stops').replaceChildren(...s.slice(j0).map((q, j) => { const i = j + j0, l = el('li', [i < i0 && 'done', o && i === i0 && 'nx', q[0] === me && 'my'].filter(Boolean).join(' ')), m = q[1] - (o?.m ?? 0); l.append(el('span', '', name(q[0])), el('small', '', o && i >= i0 && m > .5 ? eta(m) : ''), el('span', '', hm(i === s.length - 1 ? q[1] : q[2]))); return l; }));
}
const opts = (e, L, v) => { e.replaceChildren(...L.map(([k, n]) => { const o = el('option', '', n); o.value = k; return o; })); if (v != null) e.value = v; };
const allS = [...new Set([...H.B, ...H.S])].map(s => [s, name(s)]).sort((a, b) => a[1].localeCompare(b[1], 'es'));
opts($('me'), allS, me); opts($('from'), allS, H.st[store.get('from')] ? store.get('from') : me); opts($('to'), allS, H.st[store.get('to')] ? store.get('to') : me === '05451' ? '05467' : '05451');
const today = clock().day, d0 = H.cal[today] != null ? today : days[0], dl = days.filter(d => d >= d0).map(d => [d, d === today ? 'Hoy, ' + dayLabel(d).toLowerCase() : dayLabel(d)]); opts($('day'), dl, d0); opts($('day2'), dl, d0);
function setMe(s, go = true) { me = s; store.set('me', s); $('me').value = s; $('munder').hidden = !UNDER.has(s); $('from').value = s; if ($('to').value === s) $('to').value = s === '05451' ? '05467' : '05451'; for (const q of stations) { q.b.classList.toggle('me', q.s === s); q.w = 0; } if (go) goMe(); draw(); }
function goMe(ms = 2600) { if (sel || still) deselect(); setMode('free'); const q = stations.find(x => x.s === me); if (q) fly(q.p, UNDER.has(me) ? near(190) : tall() ? 620 : 400, UNDER.has(me) ? .8 : tall() ? .92 : 1.02, q.yaw + (tall() ? .5 : .75), ms); }
$('me').onchange = () => setMe($('me').value); $('here').onclick = () => { show('here'); goMe(); };
for (const k of ['from', 'to']) $(k).onchange = () => { store.set(k, $(k).value); fresh($('p-dep')); draw(); };
$('day').onchange = () => { $('day2').value = $('day').value; draw(); }; $('day2').onchange = () => { $('day').value = $('day2').value; draw(); }; $('dir').onchange = draw;
$('swap').onclick = () => { const a = $('from').value, s = $('swap'); $('from').value = $('to').value; $('to').value = a; store.set('from', $('from').value); store.set('to', a); s.classList.remove('t'); void s.offsetWidth; s.classList.add('t'); fresh($('p-dep')); draw(); };
document.querySelectorAll('nav button').forEach(b => b.onclick = () => show(b.dataset.t));
$('back').onclick = () => { const p = live.get(sel)?.pos.clone(); deselect(); if (tab === 'here') goMe(); else if (p) fly(p, near(620), .95); };
document.querySelectorAll('#views button').forEach(b => b.onclick = () => look(b.dataset.v));
// phone sheet: three heights, draggable
let hs = 1; const hOf = i => [112, clamp(innerHeight * (sel || still ? .44 : .54), 300, 480), innerHeight * .88][i]; function setH(i) { hs = i; sheet.style.setProperty('--sh-h', hOf(i) + 'px'); } setH(1);
{ let y0 = null, h0, mv; const g = $('grab'); g.onpointerdown = e => { y0 = e.clientY; h0 = sheet.offsetHeight; mv = false; g.setPointerCapture(e.pointerId); sheet.classList.add('drag'); };
  g.onpointermove = e => { if (y0 == null) return; if (Math.abs(e.clientY - y0) > 5) mv = true; sheet.style.setProperty('--sh-h', clamp(h0 + y0 - e.clientY, 90, innerHeight * .92) + 'px'); };
  g.onpointerup = g.onpointercancel = () => { if (y0 == null) return; y0 = null; sheet.classList.remove('drag'); const h = sheet.offsetHeight; setH(mv ? [0, 1, 2].sort((a, b) => Math.abs(hOf(a) - h) - Math.abs(hOf(b) - h))[0] : hs === 1 ? 0 : 1); };
  g.onkeydown = e => { if (e.key === 'ArrowUp') setH(Math.min(2, hs + 1)); if (e.key === 'ArrowDown') setH(Math.max(0, hs - 1)); if (e.key === 'Enter' || e.key === ' ') setH(hs === 1 ? 2 : 1); }; }
const overview = ms => { if (sel || still) deselect(); setMode('free'); const t = tall(); fly(new THREE.Vector3(t ? 19000 : 19600, 80, t ? 8600 : 9800), t ? 84000 : 52000, t ? .46 : .62, t ? 1.36 : .1, ms); };
$('overview').onclick = () => overview(2600);
$('north').onclick = () => { if (mode === 'cab') return; const o = live.get(sel), r = dist0(), m = mode; fly(m !== 'free' && o ? () => o.pos : ctl.target.clone(), r, Math.acos(clamp((cam.position.y - ctl.target.y) / r, -1, 1)), 0, 900); };
$('style').onclick = () => { const k = world.style === 'gris' ? 'real' : 'gris'; store.set('mapa2', k); world.setStyle(k); rails.setStyle(k); styleUi(); };
function styleUi() { const r = world.style === 'real'; $('style').innerHTML = icon(r ? 'model' : 'peak'); $('style').title = r ? 'Cambiar a maqueta blanca' : 'Cambiar a mapa realista'; $('style').setAttribute('aria-label', $('style').title); } styleUi();
{ const f = d => `${d.slice(6)}/${d.slice(4, 6)}/${d.slice(0, 4)}`; $('valid').textContent = `Horarios del ${f(days[0])} al ${f(days.at(-1))}`; }
$('info').onclick = () => $('dlg').showModal(); $('ok').onclick = () => $('dlg').close();
canvas.addEventListener('pointerdown', () => { tween = null; if (mode === 'cine' || mode === 'both') { lookV = 'side'; setMode('follow'); } });
canvas.addEventListener('wheel', () => { tween = null; if (mode === 'cine' || mode === 'both') { lookV = 'side'; setMode('follow'); } }, { passive: true });
addEventListener('keydown', e => { if (e.key === 'Escape' && (sel || still) && !$('dlg').open) $('back').click(); });

// ---------- live GPS (only where the page can reach a feed, see README of the self-hosted build)
const FEED = document.querySelector('meta[name=feve-live]').content; let gpsAt = 0;
function project1(T, x, z) { let b = 1e18, k = 0; for (let i = 0; i < T.p.length; i++) { const d = (T.p[i][0] - x) ** 2 + (T.p[i][1] - z) ** 2; if (d < b) { b = d; k = i; } } return [k * T.step, Math.sqrt(b)]; }
async function poll() {
  try {
    const r = await fetch(FEED, { cache: 'no-store' }); if (!r.ok) throw 0; const g = await r.json(), at = Date.parse(g.at), c = clock(at); if (!(Date.now() - at < 18e4)) throw 0; gpsAt = at; gone = new Set(g.cancelled || []); notes = g.notices || []; rt.clear(); for (const x of g.trains) rt.set(x.n, +x.late || 0); drawNotes(); syncTrains(c);
    for (const x of g.trains) for (const o of live.values()) if (o.t.n === x.n) {
      const off = o.m0 - c0().min, m = c.min + off, late = +x.late || 0; let best = late;
      const X = (x.lon + 3.365) * 111320 * Math.cos(43.31 * Math.PI / 180), Z = (43.31 - x.lat) * 111132, [d, e] = project1(tracks[o.t.l], X, Z);
      // still at its first station minutes after leaving time, and reported on time: Renfe has no signal from it
      const s0 = o.t.s[0], D0 = stopD[o.t.l][s0[0]]; o.mute = late < 1 && D0 != null && e < 400 && Math.abs(d - D0) < 250 && m - s0[2] > 5; if (o.mute) { o.gps = false; continue; }
      // the delay that puts the timetable train where the GPS sees it, never far from the one Renfe reports; a repeated position is stale, so it is ignored
      const key = x.lat + ',' + x.lon, moved = o.key && o.key !== key; o.key = key; o.rep = late;
      if (e < 400 && moved) { let bs = 1e9; for (let q = late - 2; q <= late + 2; q += .1) { const w = where(o.t, m - q); if (w.d == null) continue; const s = Math.abs(w.d - d) + Math.abs(q - late) * 60; if (s < bs) { bs = s; best = q; } } }
      o.goal = best; o.seen = Date.now(); if (!o.gps) { o.gps = true; o.late = best; }
    }
  } catch { if (Date.now() - gpsAt > 18e4) { rt.clear(); gone.clear(); notes = []; drawNotes(); } }
  setTimeout(poll, document.hidden ? 60000 : 15000);
}
const c0 = () => clock();
function drawNotes() { const k = JSON.stringify(notes), n = $('notes'); if (n.dataset.k === k) return; n.dataset.k = k; n.hidden = !notes.length; n.replaceChildren(el('summary', '', notes.length === 1 ? '1 aviso de Renfe' : `${notes.length} avisos de Renfe`), ...notes.map(t => el('p', '', t))); }
if (FEED) { $('how').textContent = 'La hora es siempre la actual y los trenes siguen los datos en directo de Renfe: posición, retrasos y cancelaciones. Si un tren no envía posición, va según su horario.'; }

// ---------- loop
// opens the ground over an underground station while it is being looked at; trains in a tunnel show through as a tint
let cutR = 0, cutOn = false; const cutP = new THREE.Vector3();
function cutaway(dt) {
  const d = dist0(); let r = 0;
  if (mode === 'free' && d < 900) { let q = null, b = 160; for (const s of stations) if (UNDER.has(s.s)) { const e = Math.hypot(s.p.x - ctl.target.x, s.p.z - ctl.target.z); if (e < b) { b = e; q = s; } } if (q) { r = clamp(d * .34, 52, 120); cutP.copy(q.p); } }
  cutR += (r - cutR) * (1 - Math.exp(-dt * 4)); if (!r && cutR < 1.5) cutR = 0; world.openPit(cutP.x, cutP.z, cutP.y, cutR);
  if (cutOn !== cutR > 1) { cutOn = cutR > 1; for (const t of world.tiles) t.b?.children.forEach(m => { m.castShadow = !cutOn; }); }
}
const flash = new THREE.PointLight(0x9fc4ff, 0, 60, 1.6), arc = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xcfe2ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, map: world.mats.lampGlow.map })); scene.add(flash, arc);
function sparks() { const o = live.get(sel), on = o?.on && !calm && mode !== 'cab' && !o.w.stop && o.t.l === 'B' && (night > .4 || o.tun) && Math.random() < .045; arc.visible = on; flash.intensity = on ? 90 : 0; if (on) { const p = o.g.userData.a.position; arc.position.set(p.x, p.y + 5.1 * o.scale, p.z); arc.scale.setScalar((1 + Math.random() * 2) * o.scale); flash.position.copy(arc.position); } }
// lowers quality on slow devices instead of stuttering
let idleNow = false, slow = 0, pt = 0, q0 = 0, readyAt = 1e12;
function perf(t) {
  const d = t - pt; pt = t; if (d > 200 || idleNow || q0 > 1 || document.hidden) return false; slow = slow * .97 + d * .03; if (t - readyAt < 7000 || slow < 36) return false;
  q0++; slow = 16; readyAt = t; if (q0 === 1) sun.shadow.mapSize.set(1024, 1024); else { sun.castShadow = false; } sun.shadow.map?.dispose(); sun.shadow.map = null; document.body.classList.add('lite'); return true;
}
function resize() { renderer.setPixelRatio(Math.min(devicePixelRatio, [mobile.matches ? 1.6 : 1.75, 1.15, .9][q0] ?? 1)); renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); if (mobile.matches) setH(hs); }
addEventListener('resize', resize); resize();
ctl.target.set(18500, 80, 8600); cam.position.copy(ctl.target).add(offset(33000, .7, .5));
let prev = performance.now(), tick = 0, tl = 0, tu = 0;
let busyAt = 0, odd = 0; for (const e of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'resize']) addEventListener(e, () => { busyAt = performance.now(); }, { passive: true, capture: true });
renderer.shadowMap.autoUpdate = false;
function frame(t) {
  odd++; const idle = !tween && t - busyAt > 1200 && (mode === 'free' || dist0() > 400); idleNow = idle; if (idle && odd % 2) return;
  const dt = Math.min(.1, (t - prev) / 1000); prev = t; const ms = nowMs(), c = clock(ms);
  dtF = dt; syncTrains(c); camera(dt); shiftView(dt); cutaway(dt);
  const dist = mode === 'cab' ? 260 : cam.position.distanceTo(ctl.target);
  if (t - tl > 60) { light(ms, dist); tl = t; { let i = 0; for (const o of live.values()) if (o.on && i < MAXT) trail.value[i++].set(o.w.d, o.w.stop ? 0 : o.dir); while (i < MAXT) trail.value[i++].set(-1e6, 0); } } else { V.subVectors(sun.position, sun.target.position); sun.target.position.copy(ctl.target); sun.position.copy(ctl.target).add(V); }
  cam.near = mode === 'cab' ? .35 : clamp(dist * .02, .4, 200); cam.far = Math.max(26000, dist * 3); cam.updateProjectionMatrix();
  const k = clamp((dist - 700) / 2500, 0, 1); for (const r of ribbons) { r.visible = mode !== 'cab' && k > .05; r.material.depthTest = k < .05; r.position.y = k < .05 ? -2.94 : 0; r.material.uniforms.len.value = clamp(dist * .09, 120, 4200); r.material.uniforms.a.value = k < .05 ? .85 : clamp(k * 3, .3, 1); r.material.uniforms.px.value = 2.6 / innerHeight * Math.tan(cam.fov * Math.PI / 360) * (k < .05 ? 0 : 1.1); }
  const o = live.get(sel) || [...live.values()].find(q => q.on); head.intensity = o?.on && dist < 1500 ? night * 900 : 0;
  if (head.intensity) { const T = tracks[o.t.l]; T.at(o.w.d + o.dir * (o.g.userData.len + 1), A); T.at(o.w.d + o.dir * 90, B); head.position.set(A.x, A.y + 3.2, A.z); head.target.position.copy(B); }
  rails.visible = dist < 14000;
  world.U.uT.value = t / 1000 % 4000; if (!tween || tick % 2) world.sharpen(ctl.target.x, ctl.target.z, dist < 1300 && !(tween && dist > 700)); traffic.update(dt, ctl.target.x, ctl.target.z, world.style === 'real' && dist < 1900, night); sparks(); if (perf(t)) resize();
  world.animate(t); if (reveal.value < 6e4) reveal.value += dt * (calm ? 1e6 : 21000);
  world.update(ctl.target.x, ctl.target.z, dist, tween ? 5 : 9);
  $('north').firstChild.style.transform = `rotate(${yawNow()}rad)`;
  if (idle ? odd % 4 === 0 : odd % 2 === 0) renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, cam); pins();
  if (t - tu > 1000) {
    tu = t; tick++; const k = hm(c.min); if ($('clock').dataset.k !== k) { $('clock').dataset.k = k; $('clock').innerHTML = k.replace(':', '<i>:</i>'); }
    if (FEED) { const a = Math.round((Date.now() - gpsAt) / 1000); $('live').classList.toggle('on', a < 180); $('livet').textContent = a < 180 ? `En directo · hace ${a} s` : 'Según horario'; }
    if (sel) { drawDetail(); board(c); } else if (!still && (tab === 'run' || tab === 'here')) draw(); else if (!still && tick % 30 === 0) draw();
  }
}
// first pass: whole world at low detail before the curtain lifts
const nextFrame = () => new Promise(r => document.hidden ? setTimeout(r) : requestAnimationFrame(r)); let left = 1; while (left > 0) { left = world.update(18500, 8600, 33000, 26); step(5 / 7 + 2 / 7 * (1 - left / world.tiles.length)); await nextFrame(); }
setMode('free'); view(false); syncTrains(clock()); setMe(me, false); show('here'); if (FEED) poll(); intro.leave(); $('lt').textContent = 'Salimos'; if (!calm) await new Promise(r => setTimeout(r, 650)); $('load').classList.add('cover'); await new Promise(r => setTimeout(r, calm ? 0 : 420)); intro.stop(); removeEventListener('resize', onSize); resize(); prev = performance.now(); renderer.setAnimationLoop(frame);
setTimeout(() => { $('load').classList.add('bye'); document.body.classList.remove('loading'); }, calm ? 0 : 120); setTimeout(() => $('load').remove(), 1500); overview(calm ? 1 : 2400);
readyAt = performance.now(); let touched = false; addEventListener('pointerdown', () => { touched = true; }, { once: true, capture: true }); setTimeout(() => { if (!touched) goMe(3600); }, calm ? 0 : 3100);
document.addEventListener('visibilitychange', () => { prev = performance.now(); });
