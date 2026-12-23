// Loading scene: a round table-top layout, with the train going round it while the real map is being built.
import * as THREE from 'three';
import { makeTrain, setTrainNight, setDoors } from './trenes.js';
import { mergeColored } from './mundo.js';

const R = 40, DISC = 58, TAU = Math.PI * 2, LEN = R * TAU;       // loop radius, table radius, loop length in metres
const RIVER = [1.02, .17];                                        // its centre angle and half width
const at = (a, r, y, o) => o.set(Math.cos(a) * r, y, Math.sin(a) * r);

export function startLoader(renderer) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 1, 900); scene.background = new THREE.Color(0xeef1f5);
  const sun = new THREE.DirectionalLight(0xfffaf2, 2.2); sun.position.set(-70, 95, 48); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 10, far: 260 }); sun.shadow.normalBias = .12; sun.shadow.radius = 4; scene.add(sun, new THREE.HemisphereLight(0xf6f9ff, 0xc3c8d2, 2.1));
  const std = o => new THREE.MeshStandardMaterial({ roughness: .9, side: THREE.DoubleSide, ...o }), world = new THREE.Group(); scene.add(world);
  const M = { land: std({ color: 0xe9edf1 }), side: std({ color: 0xd3d9e0 }), base: std({ color: 0xffffff }), bed: std({ color: 0xbfc6d0 }), tie: std({ color: 0xf2f4f7 }), rail: std({ color: 0x8b939c, metalness: .6, roughness: .3 }), white: std({ color: 0xf8f9fa }), water: std({ color: 0xa9cfea, roughness: .25 }), vc: std({ vertexColors: true, flatShading: true }) };
  const add = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; world.add(o); return o; };

  // table: a disc with a river channel cut out of it
  const [ra, rw] = RIVER, top = new THREE.Shape(); { const n = 90; for (let i = 0; i <= n; i++) { const a = ra + rw + (TAU - rw * 2) * i / n; i ? top.lineTo(Math.cos(a) * DISC, Math.sin(a) * DISC) : top.moveTo(Math.cos(a) * DISC, Math.sin(a) * DISC); } for (const [r, k] of [[44, .8], [30, 1.05], [18, 1.5]]) top.lineTo(Math.cos(ra - rw * k) * r, Math.sin(ra - rw * k) * r); top.lineTo(Math.cos(ra - .1) * 9, Math.sin(ra - .1) * 9); top.lineTo(Math.cos(ra + .5) * 10, Math.sin(ra + .5) * 10); for (const [r, k] of [[18, 1.5], [30, 1.15], [44, 1.2]]) top.lineTo(Math.cos(ra + rw * k) * r, Math.sin(ra + rw * k) * r); }
  add(new THREE.ExtrudeGeometry(top, { depth: 4.4, bevelEnabled: false, curveSegments: 90 }).rotateX(Math.PI / 2), [M.land, M.side]);
  add(new THREE.CylinderGeometry(DISC - .3, DISC - .3, .4, 96).translate(0, -3.2, 0), M.water, false); add(new THREE.CylinderGeometry(DISC + 1.6, DISC + 1.6, 1.6, 120).translate(0, -5.2, 0), M.base);

  // track, a swept ring per part
  const ring = (pts, m, a0 = 0, a1 = TAU) => { const n = Math.ceil((a1 - a0) / TAU * 180), p = [], ix = [], k = pts.length; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; for (const [o, y] of pts) p.push(Math.cos(a) * (R + o), y, Math.sin(a) * (R + o)); if (i) for (let j = 0; j < k - 1; j++) { const b = (i - 1) * k + j; ix.push(b, b + k, b + 1, b + 1, b + k, b + k + 1); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return add(g, m); };
  ring([[-2.7, 0], [-1.6, .55], [1.6, .55], [2.7, 0]], M.bed, ra + rw * 1.15, ra - rw * 1.15 + TAU); ring([[-2.6, 1.3], [-2.3, 1.3], [-2.3, .5], [2.3, .5], [2.3, 1.3], [2.6, 1.3], [2.6, -.9], [-2.6, -.9], [-2.6, 1.3]], M.white, ra - rw * 1.5, ra + rw * 1.5);
  for (const g of [-.52, .52]) ring([[g - .06, .62], [g - .035, .8], [g + .035, .8], [g + .06, .62]], M.rail);
  const X = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3();
  const inst = (g, m, L) => { const o = new THREE.InstancedMesh(g, m, L.length); L.forEach(([x, y, z, r, s = 1], i) => o.setMatrixAt(i, X.compose(P.set(x, y, z), Q.setFromAxisAngle(UP, r), S.setScalar(s)))); o.castShadow = o.receiveShadow = true; world.add(o); };
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), polar = (a, r, y, t = 0, s) => [Math.cos(a) * r, y, Math.sin(a) * r, -a + t, s];
  inst(box(1.95, .14, .26, 0, .58, 0), M.tie, Array.from({ length: 390 }, (_, i) => polar(i / 390 * TAU, R, 0)));
  for (const a of [ra - .045, ra + .045]) add(new THREE.BoxGeometry(3.4, 3, .9).rotateY(-a).translate(Math.cos(a) * R, -2.2, Math.sin(a) * R), M.white);
  inst(mergeColored([[box(.2, 7.4, .2, 3.1, 3.7, 0), [.8, .83, .86]], [box(3, .09, .09, 1.7, 7, 0), [.8, .83, .86]]]), M.vc, Array.from({ length: 12 }, (_, i) => i / 12 * TAU + .2).map(a => polar(a, R, 0)));

  // village and woods inside and outside the loop
  const roof = (w, d, h) => new THREE.CylinderGeometry(.01, .7071, 1, 4).rotateY(Math.PI / 4).scale(w, h, d), house = (w, h, d) => mergeColored([[box(w, h, d, 0, h / 2, 0), [1, .99, .97]], [roof(w * 1.12, d * 1.1, h * .5).translate(0, h * 1.25, 0), [.87, .84, .82]]]);
  inst(house(6, 5, 8), M.vc, [polar(.2, 26, 0, .3), polar(.62, 21, 0, 1.2), polar(5.75, 25, 0, .8), polar(5.2, 17, 0, 2), polar(.1, 12, 0, .6)]); inst(house(7, 9, 7), M.vc, [polar(5.95, 14, 0, .4), polar(5.45, 28, 0, .2)]); inst(house(5, 4.4, 6), M.vc, [polar(1.75, 50, 0, .5), polar(2.05, 51, 0, 1.4), polar(6.1, 51, 0, .3)]);
  { const L = []; let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; while (L.length < 58) { const a = rnd() * TAU, r = rnd() < .5 ? 10 + rnd() * 23 : 47 + rnd() * 8; if (Math.abs(a - ra) < .42 || a > 5 && r < 34 || a < .9 && r < 34) continue; L.push(polar(a, r, 0, rnd() * 6, .55 + rnd() * .6)); }
    inst(mergeColored([[new THREE.ConeGeometry(2.4, 5, 7).translate(0, 4.2, 0), [.8, .86, .83]], [new THREE.ConeGeometry(1.8, 4.2, 7).translate(0, 7, 0), [.87, .92, .89]], [new THREE.CylinderGeometry(.28, .36, 2.2, 6).translate(0, 1.1, 0), [.8, .75, .7]]]), M.vc, L); }

  const train = makeTrain(3600, 'Karrantza'), u = train.userData; world.add(train); for (const x of u.xray) x.visible = false; setDoors(train, 0, 0); setTrainNight(.35);
  const A = new THREE.Vector3(), B = new THREE.Vector3(), t0 = performance.now(); let d = 12, prev = t0, v = 9, run = true, out = 0, zoom = 0;
  function frame() {
    if (!run) return; const t = performance.now(), dt = Math.min(.05, (t - prev) / 1000), s = (t - t0) / 1000; prev = t; v += ((out ? 30 : 14) - v) * dt * 1.2; d = (d + v * dt) % LEN; zoom += (out - zoom) * dt * 2.2;
    for (const [c, off, f] of [[u.a, u.len / 2 + .45, 1], [u.b, -u.len / 2 - .45, -1]]) { at((d + off + 5.6) / R, R, .8, A); at((d + off - 5.6) / R, R, .8, B); c.position.addVectors(A, B).multiplyScalar(.5); A.sub(B); c.rotation.y = Math.atan2(A.x * f, A.z * f); }
    at(d / R, R, 2.85, u.joint.position); u.joint.rotation.y = -d / R; for (const [w, k] of u.wheels) for (const q of w) q.rotation.x = k * d / .4;
    const w = innerWidth, h = innerHeight, tall = w < h, an = .75 + s * .11, e = .52 + zoom * .5, D = (tall ? 292 * Math.max(1, h / w) : 320) * (1 - .3 * zoom) * (1 + .25 * Math.exp(-s * 1.6)); cam.aspect = w / h;
    cam.position.set(Math.cos(an) * Math.cos(e) * D, Math.sin(e) * D, Math.sin(an) * Math.cos(e) * D); cam.setViewOffset(w, h, 0, h * .05, w, h); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix(); renderer.shadowMap.needsUpdate = true; renderer.render(scene, cam); requestAnimationFrame(frame);
  }
  frame();
  return { leave() { out = 1; }, stop() { run = false; scene.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); sun.shadow.map?.dispose(); } };
}
