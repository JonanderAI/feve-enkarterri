// Loading scene: the Balmaseda train comes into Sodupe while the Santander one leaves on the next track.
import * as THREE from 'three';
import { makeTrain, setTrainNight, setDoors } from './trenes.js';
import { mergeColored } from './mundo.js';
import { makeBus } from './buses.js';

const GAP = 2.1, LEN = 640;                       // half the distance between tracks, length of the set
const ease = v => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };

export function startLoader(renderer) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, 1, 1, 700), sky = 0xeef1f5; scene.background = new THREE.Color(sky); scene.fog = new THREE.Fog(sky, 90, 300);
  const sun = new THREE.DirectionalLight(0xfffaf2, 2.15); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 60, bottom: -60, near: 10, far: 240 }); sun.shadow.normalBias = .1; scene.add(sun, sun.target, new THREE.HemisphereLight(0xf6f9ff, 0xc3c8d2, 2.2));
  const std = o => new THREE.MeshStandardMaterial({ roughness: .92, side: THREE.DoubleSide, ...o }), M = { land: std({ color: 0xd6dce4 }), water: std({ color: 0xa9cfea, roughness: .3 }), road: std({ color: 0xf7f8fa }), kerb: std({ color: 0xb9c2ce }), bed: std({ color: 0xb9c0ca }), tie: std({ color: 0xe9edf1 }), rail: std({ color: 0x7f8790, metalness: .6, roughness: .3 }), plat: std({ color: 0xf6f7f8 }), edge: std({ color: 0xd9b45a }), pole: std({ color: 0xaeb6bf }), roof: std({ color: 0xcdd3da }), glass: std({ color: 0xc9dbe6, transparent: true, opacity: .45 }), vc: std({ vertexColors: true }) };
  const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), add = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; scene.add(o); return o; };
  const X = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), inst = (g, m, L) => { const o = new THREE.InstancedMesh(g, m, L.length); L.forEach(([x, y, z, r = 0, s = 1], i) => o.setMatrixAt(i, X.compose(new THREE.Vector3(x, y, z), Q.setFromAxisAngle(UP, r), new THREE.Vector3(s, s, s)))); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; scene.add(o); };

  // valley floor and soft hills on both sides
  { const p = [], ix = [], NX = 60, NZ = 90; for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const u = i / NX * 2 - 1, x = Math.sign(u) * Math.abs(u) ** 1.6 * 230, z = (j / NZ - .5) * LEN, k = ease((Math.abs(x) - 34) / 120); p.push(x, -.75 + k * (30 + 13 * Math.sin(z * .018 + (x > 0 ? 1.4 : 4)) + 6 * Math.sin(z * .041 + x * .03)), z); } for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i; ix.push(a, a + NX + 1, a + 1, a + 1, a + NX + 1, a + NX + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); add(g, M.land, false); }
  // double track with its overhead line
  { const sh = new THREE.Shape([[-4.9, -.8], [-3.9, 0], [3.9, 0], [4.9, -.8]].map(v => new THREE.Vector2(...v))); add(new THREE.ExtrudeGeometry(sh, { depth: LEN, bevelEnabled: false }).translate(0, 0, -LEN / 2), M.bed); }
  for (const t of [-GAP, GAP]) { for (const g of [-.52, .52]) add(box(.075, .2, LEN, t + g, .14, 0), M.rail); add(box(.03, .03, LEN, t, 6.2, 0), M.pole, false); add(box(.03, .03, LEN, t, 5.35, 0), M.pole, false); }
  { const L = []; for (let z = -LEN / 2; z < LEN / 2; z += .62) L.push([-GAP, .02, z], [GAP, .02, z]); inst(box(1.95, .12, .26), M.tie, L); const P = []; for (let z = -300; z <= 300; z += 40) P.push([0, 0, z]); inst(mergeColored([[box(.22, 7.6, .22, -5.1, 3.4, 0), [.72, .76, .8]], [box(.22, 7.6, .22, 5.1, 3.4, 0), [.72, .76, .8]], [box(10.2, .16, .16, 0, 7.1, 0), [.72, .76, .8]], [box(.1, .9, .1, -GAP, 6.65, 0), [.6, .42, .36]], [box(.1, .9, .1, GAP, 6.65, 0), [.6, .42, .36]]]), M.vc, P.filter(p => Math.abs(p[2]) > 50 || p[2] % 80 === 0)); }

  // station: two platforms, shelters, name boards and the building
  const sign = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 104; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 104); g.fillStyle = '#7c1f63'; g.fillRect(0, 0, 512, 14); g.fillStyle = '#14161a'; g.font = '700 66px Figtree,system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Sodupe', 256, 62); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return new THREE.MeshBasicMaterial({ map: t }); })();
  for (const s of [-1, 1]) {
    const x = s * (GAP + 1.55 + 2.4); add(box(4.8, 1.75, 92, x, .08, 0), M.plat); add(box(.34, .03, 92, s * (GAP + 2.1), .97, 0), M.edge, false);
    add(box(3.4, .18, 22, x + s * .4, 4.2, s * 4), M.roof); for (const z of [-8, 0, 8]) add(box(.16, 3.2, .16, x + s * 1.3, 2.55, s * 4 + z), M.pole); add(box(.06, 2.1, 19, x + s * 1.5, 2.3, s * 4), M.glass, false); add(box(.6, .1, 9, x + s * .9, 1.45, s * 4), M.pole);
    for (const z of [-30, 26]) { const o = new THREE.Mesh(new THREE.PlaneGeometry(3.8, .77), sign); o.position.set(x + s * 1.9, 3.05, z); o.rotation.y = -s * Math.PI / 2; scene.add(o); for (const k of [-1.6, 1.6]) add(box(.12, 2.4, .12, x + s * 1.98, 2, z + k), M.pole); }
    inst(mergeColored([[box(.12, 4.6, .12, 0, 2.3, 0), [.7, .74, .78]], [box(1.1, .1, .3, -s * .4, 4.6, 0), [.95, .96, .97]]]), M.vc, [-40, -18, 16, 40].map(z => [x + s * 1.9, .95, z]));
  }
  const W = [.98, .975, .965], T = [.93, .925, .91], D = [.8, .83, .87], win = []; for (const z of [-7.4, -3.7, 0, 3.7, 7.4]) for (const y of [2.4, 5.9]) win.push([box(.1, y < 3 ? 2.3 : 1.8, 1.4, 4.03, y, z), D]);
  const gable = new THREE.CylinderGeometry(.01, .7071, 1, 4).rotateY(Math.PI / 4).scale(9.4, 3, 21).translate(0, 9.6, 0); const st = add(mergeColored([[box(8, 8.2, 19, 0, 4.1, 0), W], [gable, T], [box(5, 4.6, 8, 0, 2.3, 13), W], [box(5.8, .3, 8.8, 0, 4.7, 13), T], [box(8.3, .25, 19.3, 0, 4.2, 0), T], ...win]), M.vc); st.position.set(-15.5, -.75, 6);
  const house = mergeColored([[box(9, 7, 11, 0, 3.5, 0), W], [new THREE.CylinderGeometry(.01, .7071, 1, 4).rotateY(Math.PI / 4).scale(10, 3, 12).translate(0, 8.5, 0), T]]), flat = mergeColored([[box(13, 13, 17, 0, 6.5, 0), [.95, .95, .95]], [box(13.4, .4, 17.4, 0, 13, 0), [.88, .89, .9]]]);
  inst(house, M.vc, [[-26, -.75, -30, .2], [-28, -.75, 60, -.1], [-27, -.75, -58, .1], [-24, -.75, -86, 0]]); inst(flat, M.vc, [[-32, -.75, -4, .1], [62, -.75, 10, 0], [66, -.75, -40, .2], [-34, -.75, 34, -.1], [60, -.75, 60, .1], [-33, -.75, -118, 0]]);
  // river and road beside the line, as on the map
  add(box(26, .1, LEN, 34, -.72, 0), M.kerb, false); add(box(23, .1, LEN, 34, -.68, 0), M.water, false); add(box(8.4, .1, LEN, 17, -.72, 0), M.kerb, false); add(box(7.2, .1, LEN, 17, -.68, 0), M.road, false); { const L = []; for (let z = -300; z < 300; z += 9) L.push([17, -.62, z]); inst(box(.22, .03, 4), M.kerb, L); }

  const own = makeTrain(3600, 'Balmaseda'), other = makeTrain(2400, 'Santander'), put = (g, x, z, dir) => { const u = g.userData, o = u.len / 2 + .45; u.a.position.set(0, .24, o); u.b.position.set(0, .24, -o); u.b.rotation.y = Math.PI; u.joint.position.y = 2.29; g.position.set(x, 0, z); g.rotation.y = dir > 0 ? 0 : Math.PI; for (const [w, k] of u.wheels) for (const q of w) q.rotation.x = k * z * dir / .4; };
  for (const g of [own, other]) { scene.add(g); for (const x of g.userData.xray) x.visible = false; } setTrainNight(.3);
  // buses on the road beside the line, one each way
  const bus = [makeBus('A0651', 'Balmaseda'), makeBus('A0651', 'Bilbao')]; bus.forEach((b, i) => { b.userData.xray[0].visible = false; b.rotation.y = i ? Math.PI : 0; b.position.set(i ? 18.9 : 15.1, -.63, 0); scene.add(b); });
  // brakes into the platform and waits there with the doors open for as long as the map takes
  // the scene has its own clock: if the machine stalls while it builds the map, the trains wait instead of jumping
  const STOP = 8, FROM = -118; let run = true, out = 0, prev = performance.now(), zoom = 0, s = 0, step = 1 / 60;
  function frame() {
    if (!run) return; const t = performance.now(), raw = Math.min(.05, (t - prev) / 1000); prev = t; step += (raw - step) * .15; const dt = step; s += dt; zoom += (out - zoom) * dt * 2;
    const k = Math.min(1, s / STOP), z = FROM * (1 - k) ** 2; put(own, -GAP, z, 1); setDoors(own, ease((s - STOP - .5) / 1.3), -1);
    const zo = 30 - 1.5 * Math.max(0, s - .6) ** 2; other.visible = zo > -300; put(other, GAP, zo, -1);
    bus.forEach((b, i) => { const d = i ? 62 - s * 11.5 : -92 + s * 11.8 - 1.5 * Math.max(0, s - 6); b.position.z = d; for (const q of b.userData.wheels[0][0]) q.rotation.x = Math.abs(s * 24) % 6.283; });
    const w = innerWidth, h = innerHeight, tall = w < h, g = 1 - Math.exp(-s / 9), a = .56 - g * .34, e = .25 + g * .06 + zoom * .4, D = (tall ? 104 : 66) * (1 + zoom * .35), y = 2.2, cz = z * .94 + 2;
    cam.aspect = w / h; cam.position.set(Math.sin(a + .35) * Math.cos(e) * D * .62 + 3, y + Math.sin(e) * D, cz + Math.cos(a) * Math.cos(e) * D); cam.setViewOffset(w, h, 0, h * .07, w, h); cam.lookAt(-1, y, cz); cam.updateProjectionMatrix();
    sun.position.set(48, 78, z + 44); sun.target.position.set(0, 0, z); renderer.shadowMap.needsUpdate = true; renderer.render(scene, cam); requestAnimationFrame(frame);
  }
  frame();
  return { leave() { out = 1; }, stop() { run = false; scene.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); sun.shadow.map?.dispose(); } };
}
