// The way into a tunnel: a stone front with its arch, a ring of voussoirs, a coping, wings that hold the slope back and a vault
// that fades into the dark. Garages under a building get a plain framed opening. Everything goes into one shared mesh.
const hex = c => [1, 3, 5].map(i => { const v = parseInt(c.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
const STONE = hex('#ded7ca'), RING = [hex('#f3ede1'), hex('#e6dfd1')], COPE = hex('#f5f1e8'), SIDE = hex('#cfc8bb'), DARK = hex('#12161c'), VAULT = hex('#8d8a84'), FRAME = hex('#eceae6'), BACK = hex('#dfe3e4');
export function mouth(m, { x, z, y, u, hw, H, top = H + 1.5, back = 1.2, deep = 6, wing = 0, side = 1.2, slope = 0, garage }) {
  const v = [-u[1], u[0]], at = (s, h, f) => [x + v[0] * s + u[0] * f, y + h, z + v[1] * s + u[1] * f];
  const quad = (a, b, c, d, k, k2 = k) => { const o = m.p.length / 3; m.p.push(...a, ...b, ...c, ...d); m.c.push(...k, ...k, ...k2, ...k2); m.i.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const box = (s0, s1, h0, h1, f0, f1, k) => { quad(at(s0, h0, f1), at(s1, h0, f1), at(s1, h1, f1), at(s0, h1, f1), k); quad(at(s0, h1, f0), at(s1, h1, f0), at(s1, h1, f1), at(s0, h1, f1), k); for (const s of [s0, s1]) quad(at(s, h0, f0), at(s, h0, f1), at(s, h1, f1), at(s, h1, f0), k); };
  if (garage) {
    const a = hw; quad(at(-a, -.3, .12), at(a, -.3, .12), at(a, H, .12), at(-a, H, .12), DARK, hex('#2a3038')); for (const s of [-1, 1]) box(Math.min(s * a, s * (a + .35)), Math.max(s * a, s * (a + .35)), -.4, H + .35, 0, .4, FRAME); box(-a - .35, a + .35, H, H + .4, 0, .55, FRAME); return;
  }
  // the arch: straight sides and a round top, flatter the wider it is
  const ry = Math.min(hw, H * .5), hs = H - ry, n = 16, arc = (e = 0) => { const o = [[-hw - e, -1.2], [-hw - e, hs]]; for (let i = 1; i < n; i++) { const a = Math.PI * (1 - i / n); o.push([Math.cos(a) * (hw + e), hs + Math.sin(a) * (ry + e)]); } o.push([hw + e, hs], [hw + e, -1.2]); return o; }, A = arc(), R = arc(.6), W = hw + side;
  // front, coping and corners
  for (const s of [-1, 1]) quad(at(s * hw, -3, 0), at(s * W, -3, 0), at(s * W, top, 0), at(s * hw, top, 0), STONE); for (let i = 1; i < A.length - 2; i++) quad(at(A[i][0], A[i][1], 0), at(A[i + 1][0], A[i + 1][1], 0), at(A[i + 1][0], top, 0), at(A[i][0], top, 0), STONE);
  box(-W - .25, W + .25, top - .1, top + .4, -.8, .35, COPE); if (side > 1) for (const s of [-1, 1]) box(Math.min(s * (W - .7), s * (W + .12)), Math.max(s * (W - .7), s * (W + .12)), -3, top, -.4, .22, RING[1]);
  for (let i = 0; i < A.length - 1; i++) { const k = RING[i & 1]; quad(at(...A[i], .14), at(...A[i + 1], .14), at(...R[i + 1], .14), at(...R[i], .14), k); quad(at(...R[i], .14), at(...R[i + 1], .14), at(...R[i + 1], 0), at(...R[i], 0), k); }
  box(-.42, .42, H - .1, H + 1, 0, .3, COPE);
  // vault, darker with every metre
  const N = 7, mix = t => VAULT.map((c, i) => c + (DARK[i] - c) * Math.min(1, t) ** .6); for (let j = 0; j < N; j++) { const f0 = .14 - j / N * deep, f1 = .14 - (j + 1) / N * deep, c0 = mix(j / N), c1 = mix((j + 1) / N), h0 = f0 * slope, h1 = f1 * slope; for (let i = 0; i < A.length - 1; i++) quad(at(A[i][0], A[i][1] + h0, f0), at(A[i + 1][0], A[i + 1][1] + h0, f0), at(A[i + 1][0], A[i + 1][1] + h1, f1), at(A[i][0], A[i][1] + h1, f1), c0, c1); quad(at(-hw, h0 - .14, f0), at(hw, h0 - .14, f0), at(hw, h1 - .14, f1), at(-hw, h1 - .14, f1), c0, c1); }
  { const o = m.p.length / 3, f = .14 - deep, h = f * slope; for (const [s, q] of A) { m.p.push(...at(s, q + h, f)); m.c.push(...DARK); } for (let i = 1; i < A.length - 1; i++) m.i.push(o, o + i, o + i + 1); }
  // thin veils one behind another: road, track and whatever goes in fade out little by little (seen only from outside)
  const D = m.dim ||= { p: [], i: [] }; for (let j = 0; j < 12; j++) { const f = -.25 - j / 12 * (deep - .3), o = D.p.length / 3; for (const [s, q] of A) D.p.push(...at(s, q + f * slope, f)); for (let i = 1; i < A.length - 1; i++) D.i.push(o, o + i, o + i + 1); }
  // the body behind the front, so nothing shows through until the hill takes over
  for (const s of [-1, 1]) quad(at(s * W, -3, 0), at(s * W, -3, -back), at(s * W, top, -back), at(s * W, top, 0), SIDE); quad(at(-W, top, 0), at(W, top, 0), at(W, top, -back), at(-W, top, -back), BACK); if (back > deep) quad(at(-W, -3, -back), at(W, -3, -back), at(W, top, -back), at(-W, top, -back), SIDE);
  // wings, stepping down and opening out
  if (wing) for (const s of [-1, 1]) { const M = 4, p = i => { const t = i / M; return [s * (W - .5 + t * t * 3.4), top - .4 - (top - 1.6) * t, t * wing]; }; for (let i = 0; i < M; i++) { const [s0, h0, f0] = p(i), [s1, h1, f1] = p(i + 1), e = s * .6; quad(at(s0, -3, f0), at(s1, -3, f1), at(s1, h1, f1), at(s0, h0, f0), STONE); quad(at(s0 + e, -3, f0), at(s1 + e, -3, f1), at(s1 + e, h1, f1), at(s0 + e, h0, f0), SIDE); quad(at(s0 - s * .1, h0, f0), at(s1 - s * .1, h1, f1), at(s1 + e + s * .1, h1, f1), at(s0 + e + s * .1, h0, f0), COPE); if (i === M - 1) quad(at(s1, -3, f1), at(s1 + e, -3, f1), at(s1 + e, h1, f1), at(s1, h1, f1), STONE); } }
}

let dim; export function fade(T, m) { if (!m.dim) return null; const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(m.dim.p, 3)); g.setIndex(m.dim.i); const o = new T.Mesh(g, dim ||= new T.MeshBasicMaterial({ color: '#12161c', transparent: true, opacity: .3, depthWrite: false })); o.renderOrder = 5; o.userData.deck = true; return o; }
