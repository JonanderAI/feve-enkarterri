// Loading scene, set in the town you saved: its name on the boards, its trains or its buses, and a few cameras taking turns.
import * as THREE from 'three';
import { makeTrain, setTrainNight, setDoors } from './trenes.js';
import { mergeColored } from './mundo.js';
import { makeBus, setBusDoors } from './buses.js';

const GAP = 2.1, LEN = 640;                       // half the distance between tracks, length of the set
const ease = v => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };

// { n: name, l: 'B' | 'S' | '' (its railway), c: lines and destinations of its buses }, kept by the page when you choose a town
const home = () => { try { const v = JSON.parse(localStorage.getItem('feve-casa')); if (v?.n) return v; } catch { } return { n: 'Sodupe', l: 'B', c: [['A0651', 'Balmaseda'], ['A0651', 'Bilbao']] }; };
export function startLoader(renderer) {
  const H = home(), rail = !!H.l, C = H.c?.length ? H.c : null; let seed = [...H.n].reduce((a, c) => a * 31 + c.charCodeAt(0) >>> 0, 7); const rnd = () => (seed = seed * 1664525 + 1013904223 >>> 0) / 4294967296, still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, 1, 1, 700), sky = 0xeef1f5; scene.background = new THREE.Color(sky); scene.fog = new THREE.Fog(sky, 90, 300);
  const sun = new THREE.DirectionalLight(0xfffaf2, 2.15); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 60, bottom: -60, near: 10, far: 240 }); sun.shadow.normalBias = .1; scene.add(sun, sun.target, new THREE.HemisphereLight(0xf6f9ff, 0xc3c8d2, 2.2));
  const std = o => new THREE.MeshStandardMaterial({ roughness: .92, side: THREE.DoubleSide, ...o }), M = { land: std({ color: 0xd6dce4 }), water: std({ color: 0xa9cfea, roughness: .3 }), road: std({ color: 0xf7f8fa }), kerb: std({ color: 0xb9c2ce }), bed: std({ color: 0xb9c0ca }), tie: std({ color: 0xe9edf1 }), rail: std({ color: 0x7f8790, metalness: .6, roughness: .3 }), plat: std({ color: 0xf6f7f8 }), edge: std({ color: 0xd9b45a }), pole: std({ color: 0xaeb6bf }), roof: std({ color: 0xcdd3da }), glass: std({ color: 0xc9dbe6, transparent: true, opacity: .45 }), vc: std({ vertexColors: true }) };
  const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), add = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; scene.add(o); return o; };
  const X = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), inst = (g, m, L) => { const o = new THREE.InstancedMesh(g, m, L.length); L.forEach(([x, y, z, r = 0, s = 1], i) => o.setMatrixAt(i, X.compose(new THREE.Vector3(x, y, z), Q.setFromAxisAngle(UP, r), new THREE.Vector3(s, s, s)))); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; scene.add(o); };

  // valley floor and soft hills on both sides
  { const p = [], ix = [], NX = 60, NZ = 90; for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const u = i / NX * 2 - 1, x = Math.sign(u) * Math.abs(u) ** 1.6 * 230, z = (j / NZ - .5) * LEN, k = ease((Math.abs(x) - 34) / 120); p.push(x, -.75 + k * (30 + 13 * Math.sin(z * .018 + (x > 0 ? 1.4 : 4)) + 6 * Math.sin(z * .041 + x * .03)), z); } for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i; ix.push(a, a + NX + 1, a + 1, a + 1, a + NX + 1, a + NX + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); add(g, M.land, false); }
  // everything of the railway hangs from one group: towns with buses only do without it
  const all = scene.children.length;
  { const sh = new THREE.Shape([[-4.9, -.8], [-3.9, 0], [3.9, 0], [4.9, -.8]].map(v => new THREE.Vector2(...v))); add(new THREE.ExtrudeGeometry(sh, { depth: LEN, bevelEnabled: false }).translate(0, 0, -LEN / 2), M.bed); }
  for (const t of [-GAP, GAP]) { for (const g of [-.52, .52]) add(box(.075, .2, LEN, t + g, .14, 0), M.rail); add(box(.03, .03, LEN, t, 6.2, 0), M.pole, false); add(box(.03, .03, LEN, t, 5.35, 0), M.pole, false); }
  { const L = []; for (let z = -LEN / 2; z < LEN / 2; z += .62) L.push([-GAP, .02, z], [GAP, .02, z]); inst(box(1.95, .12, .26), M.tie, L); const P = []; for (let z = -300; z <= 300; z += 40) P.push([0, 0, z]); inst(mergeColored([[box(.22, 7.6, .22, -5.1, 3.4, 0), [.72, .76, .8]], [box(.22, 7.6, .22, 5.1, 3.4, 0), [.72, .76, .8]], [box(10.2, .16, .16, 0, 7.1, 0), [.72, .76, .8]], [box(.1, .9, .1, -GAP, 6.65, 0), [.6, .42, .36]], [box(.1, .9, .1, GAP, 6.65, 0), [.6, .42, .36]]]), M.vc, P.filter(p => Math.abs(p[2]) > 50 || p[2] % 80 === 0)); }

  // station: two platforms, shelters, name boards and the building
  const sign = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 104; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 104); g.fillStyle = !rail ? '#3f7d22' : H.l === 'S' ? '#27509b' : '#7c1f63'; g.fillRect(0, 0, 512, 14); g.fillStyle = '#14161a'; g.font = '700 66px Figtree,system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; { let f = 66; while (f > 24 && g.measureText(H.n).width > 480) g.font = `700 ${--f}px Figtree,system-ui,sans-serif`; } g.fillText(H.n, 256, 62); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return new THREE.MeshBasicMaterial({ map: t }); })();
  for (const s of [-1, 1]) {
    const x = s * (GAP + 1.55 + 2.4); add(box(4.8, 1.75, 92, x, .08, 0), M.plat); add(box(.34, .03, 92, s * (GAP + 2.1), .97, 0), M.edge, false);
    add(box(3.4, .18, 22, x + s * .4, 4.2, s * 4), M.roof); for (const z of [-8, 0, 8]) add(box(.16, 3.2, .16, x + s * 1.3, 2.55, s * 4 + z), M.pole); add(box(.06, 2.1, 19, x + s * 1.5, 2.3, s * 4), M.glass, false); add(box(.6, .1, 9, x + s * .9, 1.45, s * 4), M.pole);
    for (const r of [0, Math.PI]) { const o = new THREE.Mesh(new THREE.PlaneGeometry(3.2, .65), sign); o.position.set(x + s * .4, 3.62, s * 4 + (r ? -11.05 : 11.05)); o.rotation.y = r; scene.add(o); }
    for (const z of [-30, 26]) { const o = new THREE.Mesh(new THREE.PlaneGeometry(3.8, .77), sign); o.position.set(x + s * 1.9, 3.05, z); o.rotation.y = -s * Math.PI / 2; scene.add(o); for (const k of [-1.6, 1.6]) add(box(.12, 2.4, .12, x + s * 1.98, 2, z + k), M.pole); }
    inst(mergeColored([[box(.12, 4.6, .12, 0, 2.3, 0), [.7, .74, .78]], [box(1.1, .1, .3, -s * .4, 4.6, 0), [.95, .96, .97]]]), M.vc, [-40, -18, 16, 40].map(z => [x + s * 1.9, .95, z]));
  }
  const W = [.98, .975, .965], T = [.93, .925, .91], D = [.8, .83, .87], win = []; for (const z of [-7.4, -3.7, 0, 3.7, 7.4]) for (const y of [2.4, 5.9]) win.push([box(.1, y < 3 ? 2.3 : 1.8, 1.4, 4.03, y, z), D]);
  const gable = new THREE.CylinderGeometry(.01, .7071, 1, 4).rotateY(Math.PI / 4).scale(9.4, 3, 21).translate(0, 9.6, 0); const st = add(mergeColored([[box(8, 8.2, 19, 0, 4.1, 0), W], [gable, T], [box(5, 4.6, 8, 0, 2.3, 13), W], [box(5.8, .3, 8.8, 0, 4.7, 13), T], [box(8.3, .25, 19.3, 0, 4.2, 0), T], ...win]), M.vc); st.position.set(-15.5, -.75, 6);
  if (!rail) for (const o of scene.children.slice(all)) o.visible = false;
  const house = mergeColored([[box(9, 7, 11, 0, 3.5, 0), W], [new THREE.CylinderGeometry(.01, .7071, 1, 4).rotateY(Math.PI / 4).scale(10, 3, 12).translate(0, 8.5, 0), T]]), flat = mergeColored([[box(13, 13, 17, 0, 6.5, 0), [.95, .95, .95]], [box(13.4, .4, 17.4, 0, 13, 0), [.88, .89, .9]]]);
  { const A = [], B = [], near = rail ? -25 : -8; for (let z = -150; z < 150; z += 24 + rnd() * 12) { if (rnd() < .82 && (!rail || Math.abs(z - 6) > 24)) A.push([near - rnd() * 6, -.75, z, (rnd() - .5) * .5]); if (rnd() < .5) B.push([-44 - rnd() * 10, -.75, z + 8, (rnd() - .5) * .4]); if (rnd() < .6) (rnd() < .5 ? A : B).push([58 + rnd() * 12, -.75, z, (rnd() - .5) * .6]); } inst(house, M.vc, A); if (B.length) inst(flat, M.vc, B); }
  // river and road beside the line, as on the map
  add(box(26, .1, LEN, 34, -.72, 0), M.kerb, false); add(box(23, .1, LEN, 34, -.68, 0), M.water, false); add(box(8.4, .1, LEN, 17, -.72, 0), M.kerb, false); add(box(7.2, .1, LEN, 17, -.68, 0), M.road, false); { const L = []; for (let z = -300; z < 300; z += 9) L.push([17, -.62, z]); inst(box(.22, .03, 4), M.kerb, L); }

  // the bus stop: pavement, shelter and the board with the name
  if (!rail) { add(box(4.6, .3, 40, 10.6, -.6, 0), M.plat); add(box(.3, .32, 40, 12.95, -.6, 0), M.kerb); add(box(2, .14, 7, 10, 2.15, 1), M.roof); add(box(.06, 2.2, 6.6, 9.1, .95, 1), M.glass, false); for (const z of [-2.2, 4.2]) add(box(.12, 2.6, .12, 9.1, .8, z), M.pole); add(box(.5, .1, 4, 9.5, .05, 1), M.pole); for (const y of [0, Math.PI]) { const o = new THREE.Mesh(new THREE.PlaneGeometry(3.8, .77), sign); o.position.set(10, 2.75, y ? -2.56 : 4.56); o.rotation.y = y; scene.add(o); } const o = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 1.1), sign); o.position.set(11.02, 2.85, 1); o.rotation.y = Math.PI / 2; scene.add(o); }
  const own = makeTrain(H.l === 'S' ? 2400 : 3600, H.l === 'S' ? 'Santander' : 'Balmaseda'), other = makeTrain(H.l === 'S' ? 2400 : 3600, 'Bilbao'), put = (g, x, z, dir) => { const u = g.userData, o = u.len / 2 + .45; u.a.position.set(0, .24, o); u.b.position.set(0, .24, -o); u.b.rotation.y = Math.PI; u.joint.position.y = 2.29; g.position.set(x, 0, z); g.rotation.y = dir > 0 ? 0 : Math.PI; for (const [w, k] of u.wheels) for (const q of w) q.rotation.x = k * z * dir / .4; };
  for (const g of [own, other]) { scene.add(g); for (const x of g.userData.xray) x.visible = false; } own.visible = rail; setTrainNight(.3);
  // buses on the road beside the line, one each way
  const bus = C ? [makeBus(...C[0]), makeBus(...(C[1] || C[0]))] : []; bus.forEach((b, i) => { b.userData.xray[0].visible = false; b.rotation.y = i ? Math.PI : 0; b.position.set(i ? 18.9 : 15.1, -.63, 0); scene.add(b); });
  // brakes into the platform and waits there with the doors open for as long as the map takes
  // the scene has its own clock: if the machine stalls while it builds the map, the trains wait instead of jumping
  // cameras: along the line, from the platform, from above, across the road and beside the wheels. Each visit starts with a different one
  const V = new THREE.Vector3(), T3 = new THREE.Vector3(), CUT = 3.4; let kept = null; const SHOTS = rail ? [
    (z, u, t) => { const a = .86 - u * .16, D = t ? 104 : 66; return [[Math.sin(a) * D * .6 + 3, 2.2 + D * .27, z + 2 + Math.cos(a - .3) * D * .95], [-1, 2.2, z + 2]]; },
    (z, u, t) => [[-5.2 - u * .4, 2.7, Math.max(z + 27, 12) + 12 + (t ? 9 : 0)], [-3.2, 2.7, Math.max(z + 14, -20)]],
    (z, u, t) => { const a = .9 + u * .35, D = t ? 92 : 62; return [[Math.sin(a) * D * .62, D * .8, z + Math.cos(a) * D * .62], [0, 0, z + 2]]; },
    (z, u, t) => { const D = t ? 48 : 27; return [[-GAP + D, 13 + D * .2, z + 15 - u * 7], [-GAP, 2, z + 5 - u * 4]]; },
    (z, u, t) => [[5.2 + (t ? 2 : 0), 2.5, z + 34 + (t ? 9 : 0) - u * 5], [-1.8, 2.1, z + 11]]
  ] : [
    (z, u, t) => { const a = .8 - u * .2, D = t ? 46 : 29; return [[15 - Math.sin(a) * D * .75, 2 + D * .24, z + Math.cos(a) * D], [14.5, .8, z + 1]]; },
    (z, u, t) => [[10.8, 1.5, 19 + (t ? 8 : 0) - u * 1.5], [14.2, 1, Math.max(z, -26)]],
    (z, u, t) => { const a = -.7 + u * .4, D = t ? 60 : 40; return [[14 + Math.sin(a) * D * .6, D * .8, z + Math.cos(a) * D * .6], [14, 0, z]]; },
    (z, u, t) => { const D = t ? 34 : 19; return [[15 + D, 3.6, z + 9 - u * 5], [14, 1, z + 1]]; }
  ]; let first = 0; try { first = still ? 0 : (+localStorage.getItem('feve-cam') || 0) % SHOTS.length; localStorage.setItem('feve-cam', first + 1); } catch { }
  const STOP = rail ? 8 : 6.5, FROM = rail ? -118 : -84; let run = true, out = 0, prev = performance.now(), zoom = 0, s = 0, step = 1 / 60;
  function frame() {
    if (!run) return; const t = performance.now(), raw = Math.min(.05, (t - prev) / 1000); prev = t; step += (raw - step) * .15; const dt = step; s += dt; zoom += (out - zoom) * dt * 2;
    const k = Math.min(1, s / STOP), z = FROM * (1 - k) ** 2; put(own, -GAP, z, 1); setDoors(own, ease((s - STOP - .5) / 1.3), -1);
    const zo = 30 - 1.5 * Math.max(0, s - .6) ** 2; other.visible = rail && zo > -300; put(other, GAP, zo, -1);
    bus.forEach((b, i) => { const d = i ? 62 - s * 11.5 : !rail ? z : -92 + s * 11.8 - 1.5 * Math.max(0, s - 6); if (!rail && !i) setBusDoors(b, ease((s - STOP - .5) / 1.3)); b.position.z = d; for (const q of b.userData.wheels[0][0]) q.rotation.x = Math.abs(s * 24) % 6.283; });
    const w = innerWidth, h = innerHeight, tall = w < h, n = still ? 0 : Math.floor(s / CUT), u = s / CUT - n, v = SHOTS[(first + n) % SHOTS.length], [P, L] = out ? kept ||= v(z, u, tall) : v(z, u, tall);
    cam.aspect = w / h; V.set(...P); T3.set(...L); V.sub(T3).multiplyScalar(1 + zoom * .5); V.y += zoom * V.length() * .35; cam.position.copy(T3).add(V); cam.setViewOffset(w, h, 0, h * .07, w, h); cam.lookAt(T3); cam.updateProjectionMatrix();
    sun.position.set(48, 78, z + 44); sun.target.position.set(0, 0, z); renderer.shadowMap.needsUpdate = true; renderer.render(scene, cam); requestAnimationFrame(frame);
  }
  frame();
  return { leave() { out = 1; }, stop() { run = false; scene.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); sun.shadow.map?.dispose(); } };
}
