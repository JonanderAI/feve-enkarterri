// Touch: one finger drags the ground, which stays under it; two pinch, turn and carry the map around the point between them; two
// going up or down together tilt it. Double tap comes closer, a tap with two fingers goes back, and a double tap held and dragged zooms.
// Following a train or a bus, one finger circles around it.
import * as THREE from 'three';
export function gestures({ canvas, pins, cam, ctl, offset, flat, following, off, begin, move, rest }) {
  const P = new Map(), ray = new THREE.Raycaster(), n = new THREE.Vector2(), v = new THREE.Vector3(), clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  let how = '', y0 = 0, grab = null, two = null, moved = false, t0 = 0, most = 0, tapT = 0, tapX = 0, tapY = 0, second = false, held = [], glide = null, ease = null;
  const mine = e => e.pointerType === 'touch' && (e.target === canvas || pins.contains(e.target)) && !off();
  // the point of the ground under a spot of the screen; near the horizon it is held at a sensible distance
  const pick = (x, y) => { n.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2); cam.updateMatrixWorld(); if (flat()) { const a = new THREE.Vector3(n.x, n.y, -.5).unproject(cam), b = new THREE.Vector3(n.x, n.y, .5).unproject(cam), k = (y0 - a.y) / (b.y - a.y || 1); return new THREE.Vector3(a.x + (b.x - a.x) * k, y0, a.z + (b.z - a.z) * k); } ray.setFromCamera(n, cam); const d = ray.ray.direction, o = ray.ray.origin, far = cam.position.distanceTo(ctl.target) * 5, h = Math.max(1, o.y - y0), s = Math.min(far, d.y < -.001 ? h / -d.y : far); return new THREE.Vector3(o.x + d.x * s, y0, o.z + d.z * s); };
  const shift = (x, z) => { ctl.target.x += x; ctl.target.z += z; cam.position.x += x; cam.position.z += z; };
  const pull = (x, y) => { const c = pick(x, y), far = cam.position.distanceTo(ctl.target) * 1.5; let dx = grab.x - c.x, dz = grab.z - c.z; const l = Math.hypot(dx, dz); if (l > far) { dx *= far / l; dz *= far / l; } shift(dx, dz); return [dx, dz]; };
  const about = (G, s, a) => {                 // closer by s and turned by a, with G still in its place
    const d = cam.position.distanceTo(ctl.target); s = clamp(d * s, ctl.minDistance, ctl.maxDistance) / d; const c = Math.cos(a), q = Math.sin(a);
    for (const p of [ctl.target, cam.position]) { const x = (p.x - G.x) * s, z = (p.z - G.z) * s, h = p === cam.position ? (p.y - ctl.target.y) * s + ctl.target.y : p.y; p.set(G.x + x * c - z * q, h, G.z + x * q + z * c); } };
  const swing = (yaw, tilt) => { v.subVectors(cam.position, ctl.target); const d = v.length(), p = Math.acos(clamp(v.y / d, -1, 1)); cam.position.copy(ctl.target).add(offset(d, clamp(p + tilt, .02, ctl.maxPolarAngle - .02), Math.atan2(v.x, v.z) + yaw)); cam.lookAt(ctl.target); };
  const pair = () => { const [a, b] = [...P.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, l: Math.max(24, Math.hypot(a.x - b.x, a.y - b.y)), a: Math.atan2(b.y - a.y, b.x - a.x) }; };
  const mark = (x, y) => { grab = pick(x, y); };
  const note = (...d) => { const t = performance.now(); held.push([t, ...d]); while (held.length && t - held[0][0] > 90) held.shift(); };
  // how fast the fingers were going when they left
  const speed = () => { const t = performance.now(); if (held.length < 2 || t - held.at(-1)[0] > 60) return null; const s = Math.max(.016, (t - held[0][0]) / 1000), o = [0, 0, 0]; for (const q of held) for (let i = 1; i < q.length; i++) o[i - 1] += q[i]; return o.map(q => q / s); };

  addEventListener('pointerdown', e => {
    if (!mine(e)) return; const t = performance.now(); glide = ease = null; held = []; begin();
    if (!P.size) { t0 = t; most = 0; moved = false; how = ''; y0 = ctl.target.y; second = t - tapT < 320 && Math.hypot(e.clientX - tapX, e.clientY - tapY) < 36; }
    if (P.size > 1) return; P.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }); most = Math.max(most, P.size);
    if (P.size === 2) { for (const q of P.values()) { q.x0 = q.x; q.y0 = q.y; } two = pair(); two.l0 = two.l; two.a0 = two.a; two.turn = false; two.x0 = two.x; two.y0 = two.y; how = 'two?'; mark(two.x, two.y); } else mark(e.clientX, e.clientY);
  }, { capture: true });

  addEventListener('pointermove', e => {
    const p = P.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; if (off()) return;
    if (P.size === 1) {
      if (!how) { if (Math.hypot(p.x - p.x0, p.y - p.y0) < 7) return; how = second ? 'zoom' : following() && !flat() ? 'orbit' : 'pan'; if (!moved) mark(p.x, p.y); moved = true; move(); try { canvas.setPointerCapture(e.pointerId); } catch { } return; }
      if (how === 'pan') note(...pull(p.x, p.y)); else if (how === 'orbit') { const a = -dx * .0062, b = -dy * .0052; swing(a, b); note(a, b); } else if (how === 'zoom') about(following() ? ctl.target : grab, Math.exp(-dy * .008), 0); return;
    }
    const q = pair();
    if (how === 'two?') {
      const [a, b] = [...P.values()], ya = a.y - a.y0, yb = b.y - b.y0, xa = Math.abs(a.x - a.x0), xb = Math.abs(b.x - b.x0), gap = Math.abs(q.l - two.l0), go = Math.max(Math.hypot(xa, ya), Math.hypot(xb, yb)); if (go < 9) return;
      const lone = Math.min(Math.abs(ya), Math.abs(yb)); if (lone < 3 && go < 18) return;                          // wait for the other finger to say something
      how = !flat() && ya * yb > 0 && lone > 3 && Math.max(xa, xb) < Math.max(Math.abs(ya), Math.abs(yb)) * .6 && gap < Math.max(Math.abs(ya), Math.abs(yb)) * .7 && Math.abs(Math.cos(two.a0)) > .45 ? 'tilt' : 'two';
      moved = true; move(); for (const id of P.keys()) try { canvas.setPointerCapture(id); } catch { } two = { ...two, x: q.x, y: q.y, l: q.l, a: q.a }; mark(q.x, q.y); return;
    }
    if (how === 'tilt') { swing(0, -(q.y - two.y) * .0062); two.y = q.y; return; }
    let a = Math.atan2(Math.sin(q.a - two.a), Math.cos(q.a - two.a)); if (flat()) a = 0; else if (!two.turn) { const w = Math.atan2(Math.sin(q.a - two.a0), Math.cos(q.a - two.a0)); two.turn = Math.abs(w) > .14; a = 0; }
    const s = two.l / q.l; about(following() ? ctl.target : grab, s, -a); let m = [0, 0]; if (!following()) { cam.lookAt(ctl.target); m = pull(q.x, q.y); } note(0, 0, Math.log(s)); two.x = q.x; two.y = q.y; two.l = q.l; two.a = q.a;
  }, { capture: true });

  const end = e => {
    if (!P.delete(e.pointerId)) return; const t = performance.now(), quick = t - t0 < 280 && !moved && e.type === 'pointerup';
    if (P.size === 1) { const [p] = P.values(); if (moved) { how = following() && !flat() ? 'orbit' : 'pan'; const s = speed(); if (s && how !== 'orbit' && Math.abs(s[2]) > .5) glide = { k: 'zoom', x: s[2], z: 0 }; } p.x0 = p.x; p.y0 = p.y; mark(p.x, p.y); held = []; return; }
    if (P.size) return; rest();
    if (quick && most === 2) { tapT = 0; ease = { G: following() ? ctl.target : grab, s: Math.LN2, d: 0 }; }
    else if (quick && e.target === canvas) { if (second) { tapT = 0; ease = { G: following() ? ctl.target : grab, s: -Math.LN2 * 1.15, d: 0 }; } else { tapT = t; tapX = e.clientX; tapY = e.clientY; } }
    else if (moved && (how === 'pan' || how === 'orbit')) { const s = speed(); if (s) { const far = cam.position.distanceTo(ctl.target), top = how === 'pan' ? far * 3.2 : 4, l = Math.hypot(s[0], s[1]), k = Math.min(1, top / (l || 1)); if (l > (how === 'pan' ? far * .06 : .15)) glide = { k: how, x: s[0] * k, z: s[1] * k }; } }
    how = '';
  };
  addEventListener('pointerup', end, { capture: true }); addEventListener('pointercancel', end, { capture: true });
  // a label that was dragged is not a label that was pressed
  pins.addEventListener('click', e => { if (moved && e.pointerType === 'touch') { e.stopPropagation(); e.preventDefault(); } }, { capture: true });
  return {
    get busy() { return P.size > 0 || !!glide || !!ease; },
    tick(dt) {
      if (off()) { glide = ease = null; return; }
      if (ease) { const e = Math.min(1, ease.d + dt / .32), f = u => 1 - (1 - u) ** 3; about(ease.G, Math.exp(ease.s * (f(e) - f(ease.d))), 0); ease.d = e; if (e === 1) ease = null; }
      if (!glide) return; const k = Math.exp(-dt * (glide.k === 'zoom' ? 9 : 4.2)); if (glide.k === 'pan') shift(glide.x * dt, glide.z * dt); else if (glide.k === 'orbit') swing(glide.x * dt, glide.z * dt); else if (!P.size) about(following() ? ctl.target : grab, Math.exp(glide.x * dt), 0);
      glide.x *= k; glide.z *= k; if (Math.hypot(glide.x, glide.z) < (glide.k === 'pan' ? cam.position.distanceTo(ctl.target) * .012 : .03)) glide = null;
    }
  };
}
