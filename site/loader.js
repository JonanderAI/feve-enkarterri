// Loading scene: the train crosses an endless model landscape while the real map is being built.
import * as THREE from 'three';
import { makeTrain, setTrainNight } from './trenes.js';
import { mergeColored } from './mundo.js';

const L = 420, TAU = Math.PI * 2;
const px = z => 15 * Math.sin(z / L * TAU * 2) + 8 * Math.sin(z / L * TAU + 1), py = z => 1.4 * Math.sin(z / L * TAU * 2 + .6);
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const valley = z => { z = ((z % L) + L) % L; return smooth(210, 245, z) * (1 - smooth(305, 340, z)); };
function ground(x, z) {
  const d = Math.abs(x - px(z)), hills = 4 + 5 * Math.sin(x * .045 + 1) * Math.cos(z / L * TAU * 3) + 7 * smooth(26, 85, d) * (1.1 + Math.sin(z / L * TAU * 4 + x * .03)), near = smooth(5, 24, d), v = valley(z);
  return (py(z) - .75) * (1 - near) + hills * near - v * (13 + 3 * Math.sin(x * .06)) * (1 - .35 * smooth(20, 70, d)) + (v > .02 ? 0 : 0);
}

export function startLoader(renderer) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(36, 1, .5, 600), sky = 0xeef1f5; scene.background = new THREE.Color(sky); scene.fog = new THREE.Fog(sky, 70, 190);
  const sun = new THREE.DirectionalLight(0xfff6e6, 2.3); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 10, far: 220 }); sun.shadow.normalBias = .15; scene.add(sun, sun.target, new THREE.HemisphereLight(0xf6f9ff, 0xc3c8d2, 2.1));
  const std = o => new THREE.MeshStandardMaterial({ roughness: .95, side: THREE.DoubleSide, ...o }), M = { land: std({ color: 0xe4e8ea, side: THREE.FrontSide }), bed: std({ color: 0x565c65 }), edge: new THREE.MeshBasicMaterial({ color: 0xffffff }), rail: std({ color: 0xc9ced3, metalness: .7, roughness: .25 }), stone: std({ color: 0xf6f7f8 }), vc: std({ vertexColors: true, flatShading: true }), stripe: new THREE.MeshBasicMaterial({ color: 0x7c1f63 }), river: new THREE.MeshBasicMaterial({ color: 0xbcd6ea }) };
  const part = new THREE.Group(), mesh = (p, i, m) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(i); g.computeVertexNormals(); const o = new THREE.Mesh(g, m); o.receiveShadow = true; o.castShadow = m === M.stone; part.add(o); };
  { const p = [], ix = [], NX = 70, NZ = 120; for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const z = j / NZ * L, u = i / NX * 2 - 1, x = px(z) + Math.sign(u) * Math.pow(Math.abs(u), 1.5) * 130; p.push(x, ground(x, z), z); } for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i; ix.push(a, a + NX + 1, a + 1, a + 1, a + NX + 1, a + NX + 2); } mesh(p, ix, M.land); }
  const strip = (pts, m, z0 = 0, z1 = L) => { const p = [], ix = [], k = pts.length; let r = 0; for (let z = z0; z <= z1 + .01; z += 3, r++) { const dx = px(z + .5) - px(z - .5), l = Math.hypot(dx, 1), nx = 1 / l, nz = -dx / l; for (const [o, y] of pts) p.push(px(z) + nx * o, py(z) + y, z + nz * o); if (r) for (let a = 0; a < k - 1; a++) { const b = (r - 1) * k + a; ix.push(b, b + k, b + 1, b + 1, b + k, b + k + 1); } } mesh(p, ix, m); };
  strip([[-3.6, -2], [-1.9, 0], [1.9, 0], [3.6, -2]], M.bed); strip([[-1.95, .03], [-1.75, .03]], M.edge); strip([[1.75, .03], [1.95, .03]], M.edge); strip([[-.13, .035], [.13, .035]], M.stripe);
  for (const g of [-.52, .52]) strip([[g - .06, .04], [g - .04, .2], [g + .04, .2], [g + .06, .04]], M.rail); strip([[-2.9, .9], [-2.5, .9], [-2.5, -.1], [2.5, -.1], [2.5, .9], [2.9, .9], [2.9, -1.7], [-2.9, -1.7], [-2.9, .9]], M.stone, 216, 336);
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z), inst = (g, m, A) => { const o = new THREE.InstancedMesh(g, m, A.length), X = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0); A.forEach(([x, y, z, r, s, sy], i) => o.setMatrixAt(i, X.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, r), new THREE.Vector3(s, sy ?? s, s)))); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; part.add(o); };
  const yaw = z => Math.atan2(px(z + .5) - px(z - .5), 1), T = [], P = [], W = [], H = [], K = []; let seed = 5; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let z = 0; z < L; z += .7) T.push([px(z), py(z) + .02, z, yaw(z), 1]); for (let z = 222; z < 334; z += 14) { const y = ground(px(z) + 6, z) - 4; P.push([px(z), y, z, yaw(z), 1, py(z) - 1.6 - y]); } for (let z = 6; z < L; z += 28) K.push([px(z) + 3 * Math.cos(yaw(z)), py(z) - .6, z - 3 * Math.sin(yaw(z)), yaw(z), 1]);
  for (let i = 0; i < 330; i++) { const z = R() * L, s = R() < .5 ? -1 : 1, x = px(z) + s * (11 + R() * R() * 95); (R() < .6 ? W : H).push([x, ground(x, z) - .2, z, R() * 6, .5 + R() * .55]); }
  inst(box(1.9, .12, .26, 0, .04, 0), std({ color: 0xaab0b9 }), T); inst(new THREE.BoxGeometry(1.8, 1, 3.8).translate(0, .5, 0), M.stone, P);
  inst(mergeColored([[box(.2, 7.6, .2, 0, 3.8, 0), [.72, .75, .79]], [box(3, .08, .08, -1.5, 6.9, 0), [.72, .75, .79]]]), M.vc, K);
  const g1 = [.8, .87, .82], g2 = [.88, .93, .88], tr = [.8, .74, .68]; inst(mergeColored([[new THREE.ConeGeometry(2.6, 5.4, 7).translate(0, 4.6, 0), g1], [new THREE.ConeGeometry(1.9, 4.6, 7).translate(0, 7.6, 0), g2], [new THREE.CylinderGeometry(.3, .4, 2.4, 6).translate(0, 1.2, 0), tr]]), M.vc, W);
  inst(mergeColored([[new THREE.IcosahedronGeometry(2.6, 0).translate(0, 4.8, 0), g1], [new THREE.IcosahedronGeometry(1.8, 0).translate(1.5, 5.9, .4), g2], [new THREE.CylinderGeometry(.3, .4, 3, 6).translate(0, 1.5, 0), tr]]), M.vc, H);
  const roof = new THREE.CylinderGeometry(.01, 4.6, 2.6, 4).rotateY(Math.PI / 4).scale(1, 1, 1.35), C = []; for (const [z, o] of [[40, 15], [56, 21], [66, 14], [150, -16], [164, -22], [176, -15], [372, 16], [388, -17], [392, 24]]) { const x = px(z) + o; C.push([x, ground(x, z) - .8, z, yaw(z), 1]); } inst(mergeColored([[box(6, 5.6, 8.4, 0, 2.8, 0), [.98, .97, .95]], [roof.translate(0, 6.9, 0), [.86, .55, .43]], [box(1.1, 1.3, .1, -1.5, 3.6, 4.22), [.42, .5, .56]], [box(1.1, 1.3, .1, 1.5, 3.6, 4.22), [.42, .5, .56]], [box(.1, 1.3, 1.1, 3.02, 3.6, 2), [.42, .5, .56]], [box(.1, 1.3, 1.1, 3.02, 3.6, -2), [.42, .5, .56]], [box(.1, 1.3, 1.1, -3.02, 3.6, 2), [.42, .5, .56]], [box(.1, 1.3, 1.1, -3.02, 3.6, -2), [.42, .5, .56]]]), M.vc, C);
  const river = new THREE.Mesh(new THREE.PlaneGeometry(300, 24).rotateX(-Math.PI / 2), M.river); river.position.set(0, -13.6, 275); part.add(river);
  for (const k of [-1, 0, 1]) { const c = part.clone(); c.position.z = k * L; scene.add(c); }
  const train = makeTrain(3600, 'Karrantza'), u = train.userData; scene.add(train); for (const x of u.xray) x.visible = false; setTrainNight(.25);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), t0 = performance.now(); let d = 20, prev = t0, v = 6, run = true, out = 0;
  const at = (z, o) => o.set(px(z), py(z), z);
  function frame() {
    if (!run) return; const t = performance.now(), dt = Math.min(.05, (t - prev) / 1000); prev = t; v += ((out ? 42 : 15) - v) * dt * (out ? 2.4 : .8); d = (d + v * dt) % L;
    for (const [c, off, f] of [[u.a, u.len / 2 + .45, 1], [u.b, -u.len / 2 - .45, -1]]) { at(d + off + 5.6, a); at(d + off - 5.6, b); c.position.addVectors(a, b).multiplyScalar(.5); c.position.y += .2; a.sub(b); c.rotation.set(-Math.atan2(a.y, Math.hypot(a.x, a.z)) * f, Math.atan2(a.x * f, a.z * f), 0, 'YXZ'); }
    at(d, u.joint.position); u.joint.position.y += 2.25; u.joint.rotation.y = yaw(d); for (const [w, k] of u.wheels) for (const q of w) q.rotation.x = k * d / .4;
    const w = innerWidth, h = innerHeight, tall = w < h, s = (t - t0) / 1000, an = yaw(d) + .62 + .3 * Math.sin(s * .35), R = (tall ? 84 : 62) - Math.min(9, s * 2), e = .33 + .07 * Math.sin(s * .27);
    at(d + 2, a); a.y += 2.4; cam.position.set(a.x + Math.sin(an) * Math.cos(e) * R, a.y + Math.sin(e) * R, a.z + Math.cos(an) * Math.cos(e) * R); cam.aspect = w / h; cam.setViewOffset(w, h, 0, -h * (tall ? .02 : .07), w, h); cam.lookAt(a); cam.updateProjectionMatrix();
    sun.position.set(a.x - 45, a.y + 70, a.z + 38); sun.target.position.copy(a); renderer.render(scene, cam); requestAnimationFrame(frame);
  }
  frame();
  return { leave() { out = 1; }, stop() { run = false; scene.traverse(o => { if (o.isInstancedMesh) o.dispose(); }); sun.shadow.map?.dispose(); } };
}
