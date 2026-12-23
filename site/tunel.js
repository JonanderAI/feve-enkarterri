// The way through the hill: the ground stays whole and, over the chosen train or bus, it lets the tunnel be seen as a pale tube with
// its rings, lamps and track. It is drawn on top of the map, in a pass of its own (layer 1).
import * as THREE from 'three';
const ALONG = 210;
export class Tunnel {
  constructor(scene) {
    const g = this.geo = new THREE.BufferGeometry(); this.a = 0; this.key = '';
    this.mat = new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: true, uniforms: { a: { value: 0 }, at: { value: new THREE.Vector3() }, far: { value: ALONG } },
      vertexShader: 'attribute vec4 rgba;varying vec4 c;varying vec3 w;void main(){c=rgba;w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform float a,far;uniform vec3 at;varying vec4 c;varying vec3 w;void main(){float d=distance(w.xz,at.xz),k=c.a*a*(1.-smoothstep(far*.45,far*.96,d));if(k<.012)discard;gl_FragColor=vec4(c.rgb*(1.+.1*(1.-smoothstep(0.,34.,d))),k);
#include <colorspace_fragment>
}` });
    // the veil goes first and leaves no depth, then the tube, then the train, and the rings over it. The first two are blended among the
    // solid things, which are drawn before the see-through ones
    this.veil = new THREE.Mesh(new THREE.BufferGeometry(), this.mat.clone()); this.veil.material.uniforms = this.mat.uniforms; this.veil.material.depthWrite = false; this.veil.material.depthTest = false; this.mesh = new THREE.Mesh(g, this.mat.clone()); this.mesh.material.uniforms = this.mat.uniforms; for (const m of [this.veil, this.mesh]) Object.assign(m.material, { transparent: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }); this.rings = new THREE.Mesh(new THREE.BufferGeometry(), this.mat); this.mat.depthWrite = false;
    for (const [m, o] of [[this.veil, -20], [this.mesh, -19], [this.rings, 21]]) { m.layers.set(1); m.frustumCulled = false; m.renderOrder = o; m.visible = false; scene.add(m); }
  }
  build(T, d, s, tint, bus, halls) {
    const P = [], C = [], I = [], VP = [], VC = [], VI = [], HP = [], HC = [], HI = [], step = 5, c = h => { const k = new THREE.Color(h); return [k.r, k.g, k.b]; }, A = new THREE.Vector3(), B = new THREE.Vector3(), R = [], W = bus ? 4.6 : 2.7, line = c(tint), lin = c('#f1f4f8'), low = c('#cdd5df'), bed = c(bus ? '#dfe4ea' : '#b9c1cc'), rail = c('#6f7986'), tie = c('#e3e7ec'), glow = c('#fff3cf'), veil = c('#e6ebf1'), slab = c('#dde3ea'), edge = c('#eac45c');
    for (let q = Math.ceil((d - ALONG) / step) * step; q <= d + ALONG; q += step) { if (q < 0 || q > T.len) continue; T.at(q, A); T.at(Math.min(T.len, q + 2), B); const l = Math.hypot(B.x - A.x, B.z - A.z) || 1; R.push({ q, x: A.x, y: A.y, z: A.z, sx: -(B.z - A.z) / l, sz: (B.x - A.x) / l, in: T.kind(q) === 1, hall: halls.some(h => Math.abs(h - q) < 62) }); }
    const at = (r, o, h) => [r.x + r.sx * o * s, r.y + h * s, r.z + r.sz * o * s], quad = (a, b, e, f, k, al, al2 = al, k2 = k, p = P, col = C, ix = I) => { const n = p.length / 3; p.push(...a, ...b, ...e, ...f); col.push(...k, al, ...k2, al2, ...k2, al2, ...k, al); ix.push(n, n + 1, n + 2, n, n + 2, n + 3); };
    // how far the open air is, so the veil thins out before the mouth
    R.forEach((r, i) => { let k = 9; for (let n = 0; n < 9; n++) if (R[i - n] && !R[i - n].in || R[i + n] && !R[i + n].in) { k = n; break; } r.v = Math.min(1, k / 7); r.mouth = r.in && (R[i - 1] && !R[i - 1].in || R[i + 1] && !R[i + 1].in); });
    const arc = w => Array.from({ length: 15 }, (_, i) => { const t = i / 14 * Math.PI; return [Math.cos(t) * w, 2.5 + Math.sin(t) * w * .98]; });
    for (let i = 0; i + 1 < R.length; i++) {
      const a = R[i], b = R[i + 1]; if (!a.in || !b.in) continue; const hall = a.hall && b.hall, w = hall ? 7.4 : W, wide = hall ? 21 : 15;
      for (const m of [-1, 1]) {
        { const n = VP.length / 3; VP.push(...at(a, 0, -1), ...at(a, m * wide, -1), ...at(b, m * wide, -1), ...at(b, 0, -1)); VC.push(...veil, .93 * a.v, ...veil, 0, ...veil, 0, ...veil, .93 * b.v); VI.push(n, n + 1, n + 2, n, n + 2, n + 3); }
        // the lining stands to the height of the windows, so the train is always in sight
        const top = 2.2; quad(at(a, m * w, -.3), at(a, m * w, top), at(b, m * w, top), at(b, m * w, -.3), low, .96, .96, lin); quad(at(a, m * w, top), at(a, m * (w + .34), top), at(b, m * (w + .34), top), at(b, m * w, top), line, 1);
        if (hall) { quad(at(a, m * 1.85, .95), at(a, m * w, .95), at(b, m * w, .95), at(b, m * 1.85, .95), slab, 1); quad(at(a, m * 1.85, -.3), at(a, m * 1.85, .95), at(b, m * 1.85, .95), at(b, m * 1.85, -.3), low, 1, 1, slab); quad(at(a, m * 1.88, .975), at(a, m * 2.2, .975), at(b, m * 2.2, .975), at(b, m * 1.88, .975), edge, 1); }
        if (!bus) quad(at(a, m * .57, .17), at(a, m * .45, .17), at(b, m * .45, .17), at(b, m * .57, .17), rail, 1);
      }
      quad(at(a, -w, -.3), at(a, w, -.3), at(b, w, -.3), at(b, -w, -.3), bed, 1);
      if (bus) { const f = u => ({ ...a, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u }); if (a.q % 10 === 0) quad(at(f(0), -.09, -.24), at(f(0), .09, -.24), at(f(.7), .09, -.24), at(f(.7), -.09, -.24), rail, .7); }
      else for (let k = 0; k < 5; k++) { const f = u => ({ ...a, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u }), e = f(k / 5), g = f(k / 5 + .055); quad(at(e, -1.05, -.05), at(e, 1.05, -.05), at(g, 1.05, -.05), at(g, -1.05, -.05), tie, 1); }
      if ((a.q % 20 === 0 || a.mouth || b.mouth) && !hall) { const g = { ...a, x: a.x + (b.x - a.x) * .07, y: a.y + (b.y - a.y) * .07, z: a.z + (b.z - a.z) * .07 }, S = arc(w); for (let k = 0; k < 14; k++) quad(at(a, ...S[k]), at(a, ...S[k + 1]), at(g, ...S[k + 1]), at(g, ...S[k]), a.mouth || b.mouth ? line : lin, a.mouth || b.mouth ? .85 : .6, undefined, undefined, HP, HC, HI); }
      if (a.q % 20 === 10) for (const m of [-1, 1]) { const g = { ...a, x: a.x + (b.x - a.x) * .24, y: a.y + (b.y - a.y) * .24, z: a.z + (b.z - a.z) * .24 }; quad(at(a, m * (w - .04), 1.62), at(a, m * (w - .04), 1.86), at(g, m * (w - .04), 1.86), at(g, m * (w - .04), 1.62), glow, 1); }
    }
    for (const [g, p, k, ix] of [[this.mesh.geometry, P, C, I], [this.veil.geometry, VP, VC, VI], [this.rings.geometry, HP, HC, HI]]) { g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('rgba', new THREE.Float32BufferAttribute(k, 4)); g.setIndex(ix); }
  }
  // o: what is being followed, or null once it is out in the open
  tick(dt, o, T, tint, halls) {
    this.a += ((o ? 1 : 0) - this.a) * (1 - Math.exp(-dt * 5)); if (!o && this.a < .01) this.a = 0; this.mesh.visible = this.veil.visible = this.rings.visible = this.a > 0; this.mat.uniforms.a.value = this.a; if (!o) return;
    const k = o.t.n + Math.round(o.w.d / 25) + '/' + o.scale.toFixed(1); if (k !== this.key) { this.key = k; this.build(T, o.w.d, o.scale, tint, !!o.t.bus, halls); } this.mat.uniforms.at.value.copy(o.pos);
  }
  render(renderer, scene, cam, g) {
    if (!this.a) return; const bg = scene.background, ac = renderer.autoClear; if (this.of !== g) { this.of?.traverse(m => m.layers.disable(1)); this.of = g; } g?.traverse(m => { if (!m.isLight) m.layers.enable(1); });
    scene.background = null; renderer.autoClear = false; renderer.clearDepth(); cam.layers.set(1); renderer.render(scene, cam); cam.layers.set(0); renderer.autoClear = ac; scene.background = bg;
  }
}
