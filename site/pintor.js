// Works out how far every spot is from the edge of a road (red), a pavement (green) or water (blue). The ground draws the edges
// from that, sharp at any zoom. It runs in a worker of its own, so the map never waits; without workers the page calls it itself.
export const REACH = 3;                       // metres covered on each side of an edge
const kept = new Map(), W = 2048;
const open = (P, k) => (P || []).flat().map(q => { const o = new Float32Array(q.length + 2); let x = 0, z = 0, i = 0; for (; i < q.length; i += 2) { if (k) { x += q[i] / k; z += q[i + 1] / k; } else { x = q[i]; z = q[i + 1]; } o[i] = x; o[i + 1] = z; } o[i] = o[0]; o[i + 1] = o[1]; return o; });
async function tile(t) {
  if (kept.has(t.k)) return kept.get(t.k); const j = t.none ? {} : await fetch(t.u).then(r => r.ok ? r.json() : r.status === 404 ? {} : Promise.reject(new Error(t.u)));
  const o = { c: [open(j.r, 5), open(j.p, 5), open(t.w, 0)], m: j.m || [], z: j.z || [] }; kept.set(t.k, o); if (kept.size > 24) kept.delete(kept.keys().next().value); return o;
}
export async function paint(q) {
  const T = await Promise.all(q.tiles.map(tile)), N = q.N, k = N / q.S, out = new Uint8Array(N * N * 4), D = new Float32Array(N * N), R = REACH * k, R2 = R * R;
  for (let c = 0; c < 3; c++) {
    D.fill(R2); for (let p = c; p < out.length; p += 4) out[p] = 0;
    q.tiles.forEach((t, n) => {
      const ox = t.x, oz = t.z, a0 = Math.max(0, Math.round(ox * k)), a1 = Math.min(N, Math.round((ox + W) * k)), b0 = Math.max(0, Math.round(oz * k)), b1 = Math.min(N, Math.round((oz + W) * k)); if (a1 <= a0 || b1 <= b0) return;
      const X = Array.from({ length: b1 - b0 }, () => []);
      for (const r of T[n].c[c]) for (let i = 0; i + 3 < r.length; i += 2) {
        const x = (r[i] + ox) * k - .5, z = (r[i + 1] + oz) * k - .5, u = (r[i + 2] + ox) * k - .5, v = (r[i + 3] + oz) * k - .5, lo = Math.min(z, v), hi = Math.max(z, v); if (hi < b0 - R || lo > b1 + R) continue;
        for (let j = Math.max(b0, Math.ceil(lo)); j < b1 && j < hi; j++) X[j - b0].push(x + (u - x) * (j - z) / (v - z));   // where each row enters and leaves
        if (Math.max(x, u) < a0 - R || Math.min(x, u) > a1 + R) continue;
        const dx = u - x, dz = v - z, l = dx * dx + dz * dz || 1e-9, i0 = Math.max(a0, Math.ceil(Math.min(x, u) - R)), i1 = Math.min(a1 - 1, Math.floor(Math.max(x, u) + R)), j0 = Math.max(b0, Math.ceil(lo - R)), j1 = Math.min(b1 - 1, Math.floor(hi + R));
        for (let j = j0; j <= j1; j++) for (let e = i0; e <= i1; e++) { let f = ((e - x) * dx + (j - z) * dz) / l; f = f < 0 ? 0 : f > 1 ? 1 : f; const g = e - x - dx * f, h = j - z - dz * f, d = g * g + h * h, o = j * N + e; if (d < D[o]) D[o] = d; }
      }
      X.forEach((L, j) => { if (!L.length) return; L.sort((a, b) => a - b); for (let i = 0; i + 1 < L.length; i += 2) { const e = Math.min(a1, Math.ceil(L[i + 1])); for (let x = Math.max(a0, Math.ceil(L[i])); x < e; x++) out[((j + b0) * N + x) * 4 + c] = 1; } });
    });
    for (let o = 0, p = c; o < D.length; o++, p += 4) { const d = D[o] >= R2 ? 127.5 : Math.sqrt(D[o]) / R * 127.5; out[p] = out[p] ? 127.5 + d : 127.5 - d; }
  }
  for (let p = 3; p < out.length; p += 4) out[p] = 255;
  return { px: out, marks: q.tiles.map((t, i) => [t.x, t.z, T[i].m, T[i].z]) };
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = async ({ data: q }) => {
  try { const o = await paint(q); self.postMessage(o, [o.px.buffer]); } catch (e) { self.postMessage({ error: String(e) }); }
};
