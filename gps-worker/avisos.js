// Saved trips and their notifications. One Durable Object keeps every subscription, works out once a day which trips run,
// and wakes up each minute only while one of them is near.
import { DurableObject } from 'cloudflare:workers';
import { live } from './worker.js';
import { draw } from './tarjeta.js';

const SITE = 'https://jonanderai.github.io/feve-enkarterri/';
const HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
const enc = new TextEncoder(), b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

// ---------- Web Push: RFC 8291 encryption and RFC 8292 identification
const hkdf = async (salt, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
export async function seal(sub, text) {
  const ua = un64(sub.keys.p256dh), auth = un64(sub.keys.auth), me = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']), pub = new Uint8Array(await crypto.subtle.exportKey('raw', me.publicKey));
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, me.privateKey, 256));
  const ikm = await hkdf(auth, secret, cat(enc.encode('WebPush: info\0'), ua, pub), 32), salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']), iv = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, cat(enc.encode(text), new Uint8Array([2])))); return cat(salt, new Uint8Array([0, 0, 16, 0, 65]), pub, body);
}
export async function sign(jwk, endpoint) {
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']), part = o => b64(enc.encode(JSON.stringify(o))), head = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SITE });
  return `vapid t=${head}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head)))}, k=${b64(cat(new Uint8Array([4]), un64(jwk.x), un64(jwk.y)))}`;
}

// ---------- what to say and when
export function madrid(now = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now)).map(x => [x.type, x.value]));
  const day = p.year + p.month + p.day; return { day, dow: (new Date(Date.UTC(+p.year, p.month - 1, +p.day)).getUTCDay() + 6) % 7, min: +p.hour * 60 + +p.minute + p.second / 60 };
}
const hm = m => { m = Math.round(m); return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(((m % 60) + 60) % 60).padStart(2, '0'); };
// minutes a bus takes for a stretch, as the page has it: the official hours at each stop are only an even split of the trip
const ride = m => .45 + 1.33 * Math.min(m, 3000) / 1000 + .72 * Math.max(0, m - 3000) / 1000;
// today's trip behind a saved one: same line and terminus, at that stop within a few minutes of the usual time
export function resolve(w, day, T, B) {
  let best = null; const see = (id, s, coords, real) => { const i = s.findIndex(q => w.stops.includes(q[0])); if (i < 0 || String(s.at(-1)[0]) !== String(w.last)) return; const d = Math.abs(s[i][1] - w.at); if (d <= 6 && (!best || d < best.d)) best = { d, id, i, m: real ? real[i] : s[i][1], s: s.slice(0, i + 1).map((q, n) => coords ? [q[0], real[n], ...coords(q[0])] : [q[0], q[1]]) }; };
  if (w.k === 'tren') { const l = w.line === 'C4' ? 'B' : 'S', p = T.cal[day]; if (p == null) return null; for (const [n, L, s] of T.pats[p]) if (L === l) see(String(n), s.map(q => [q[0], q[2]])); }
  else for (const k of B.cal[day] || []) for (const [n, p, f, m0] of B.trips[k] || []) { const P = B.pats[p], line = P.line ?? P[1]; if (line !== w.line) continue; const st = P.st ?? P[3], D = P.D ?? P[4]; let a = m0; const real = D.map((d, i) => i ? (a += ride(d - D[i - 1])) + 1 : m0); see(n, st.map((q, i) => { const v = B.prof[f][i]; return ['b' + q, m0 + (Array.isArray(v) ? v[1] ?? v[0] : v) / 60]; }), id => B.st[id.slice(1)].slice(1, 3), real); }
  return best && { day, id: best.id, i: best.i, m: best.m, s: w.k === 'bus' ? best.s : null };
}
const X = lon => (lon + 3.365) * 111320 * Math.cos(43.31 * Math.PI / 180), Z = lat => (43.31 - lat) * 111132;
// minutes late right now, null when it is not sending anything; passed: it has already gone by
export function delay(w, p, data, now) {
  if (w.k === 'tren') { const t = data.trains.find(t => String(t.n) === p.id); return { gone: data.cancelled.includes(p.id), late: t ? t.late : null, passed: false }; }
  const b = (data.buses || []).find(b => b.n === p.id); if (!b) return { gone: false, late: null, passed: false }; const k = p.s.findIndex(q => q[0] === 'b' + b.next); if (b.at) now -= Math.max(0, Math.min(5, (Date.now() / 1000 - b.at) / 60));   // the position is a minute or two old
  if (k < 0) return { gone: false, late: null, passed: b.next != null && now > p.s[0][1] + 5 };
  if (k === 0 || k === 1 && Math.hypot(X(b.lon) - p.s[0][2], Z(b.lat) - p.s[0][3]) < 400) return { gone: false, late: Math.max(0, now - p.s[0][1]), passed: false }; const a = p.s[k - 1], c = p.s[k], x = X(b.lon), z = Z(b.lat), u = Math.hypot(x - a[2], z - a[3]), v = Math.hypot(x - c[2], z - c[3]), f = u + v ? u / (u + v) : 0; return { gone: false, late: now - (a[1] + (c[1] - a[1]) * f), passed: false };
}
const T = {
  es: { soon: (n, t) => n < 1 ? `Llega ya a ${t}` : `En ${n} min en ${t}`, ok: h => `Va puntual, pasa a las ${h}.`, late: (d, h) => `Lleva ${d} min de retraso, pasa a las ${h}.`, early: (d, h) => `Va ${d} min adelantado, pasa a las ${h}.`, blind: h => `Según horario, a las ${h}. No está enviando su posición.`, lateT: d => `Lleva ${d} min de retraso`, lateB: (t, h, o) => `Pasará por ${t} a las ${h}, en vez de a las ${o}.`, gone: 'Hoy no circula', goneB: (t, h) => `Cancelado el de las ${h} en ${t}.`, test: 'Avisos activados', testB: 'Así te llegarán los de tus trenes y buses.' },
  eu: { soon: (n, t) => n < 1 ? `Iristen ari da: ${t}` : `${n} min barru: ${t}`, ok: h => `Garaiz doa, ${h} pasatuko da.`, late: (d, h) => `${d} min atzeratuta, ${h} pasatuko da.`, early: (d, h) => `${d} min aurreratuta, ${h} pasatuko da.`, blind: h => `Ordutegiaren arabera, ${h}. Ez du kokapenik bidaltzen.`, lateT: d => `${d} minutuko atzerapena`, lateB: (t, h, o) => `${t}: ${h} pasatuko da, ${o} beharrean.`, gone: 'Gaur ez dabil', goneB: (t, h) => `Bertan behera: ${h}, ${t}.`, test: 'Abisuak aktibatuta', testB: 'Horrela iritsiko zaizkizu zure tren eta busenak.' }
};
// st is what has been said so far; returns the next notice, if any, and updates it
export function decide(w, p, d, now, st, lang = 'es') {
  const t = T[lang] || T.es, head = `${w.line} ${w.dest}`, late = d.late == null ? 0 : w.k === 'tren' ? Math.max(0, d.late) : d.late >= 0 ? d.late : d.late * Math.max(0, Math.min(1, (45 - (p.m + d.late - now)) / 30)), eta = p.m + late, left = eta - now, L = Math.round(late), rest = { url: `./?v=${encodeURIComponent(p.id + p.day)}`, tag: w.id };
  if (st.done) return null; if (d.gone) { st.done = 1; return w.cut ? { ...rest, title: `${head}: ${low(t.gone)}`, body: t.goneB(w.town, hm(p.m)) } : null; }
  if (d.passed || left < -2) { st.done = 1; return null; }
  if (w.lead && !st.soon && left <= w.lead) { st.soon = 1; st.late = L; return { ...rest, title: `${head}: ${low(t.soon(Math.max(0, Math.round(left)), w.town))}`, body: d.late == null ? t.blind(hm(p.m)) : L >= 2 ? t.late(L, hm(eta)) : L <= -2 ? t.early(-L, hm(eta)) : t.ok(hm(eta)) }; }
  if (w.late && d.late != null && L >= 5 && L - (st.late || 0) >= 5 && left < 90) { st.late = L; return { ...rest, title: `${head}: ${low(t.lateT(L))}`, body: t.lateB(w.town, hm(eta), hm(p.m)) }; }
  return null;
}

const valid = sub => { let u; try { u = new URL(sub?.endpoint); } catch { return false; } return u.protocol === 'https:' && HOSTS.test(u.hostname) && u.href.length <= 1000 && !!sub.keys?.p256dh && !!sub.keys?.auth && String(sub.keys.p256dh).length <= 120 && String(sub.keys.auth).length <= 60; };
const low = v => v[0].toLowerCase() + v.slice(1);
const clean = w => { const s = (v, n) => String(v ?? '').replace(/[<>\n]/g, '').slice(0, n), i = (v, a, b) => Math.max(a, Math.min(b, Math.round(Number(v)) || 0)); return { id: s(w.id, 24), k: w.k === 'tren' ? 'tren' : 'bus', line: s(w.line, 8), dest: s(w.dest, 50), town: s(w.town, 50), last: s(w.last, 12), stops: (Array.isArray(w.stops) ? w.stops : []).slice(0, 40).map(x => s(x, 12)), at: Math.max(0, Math.min(1800, Number(w.at) || 0)), days: i(w.days, 0, 127), lead: i(w.lead, 0, 60), late: !!w.late, cut: !!w.cut }; };

export class Avisos extends DurableObject {
  draw(t) { return draw(t); }   // here and not in the front worker: it takes more computing time than a plain request may use
  async keys() { let k = await this.ctx.storage.get('vapid'); if (!k) { const g = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']); k = await crypto.subtle.exportKey('jwk', g.privateKey); await this.ctx.storage.put('vapid', k); } return k; }
  async publicKey() { const k = await this.keys(); return b64(cat(new Uint8Array([4]), un64(k.x), un64(k.y))); }
  async nameOf(sub) { return 's:' + b64(await crypto.subtle.digest('SHA-256', enc.encode(sub.endpoint))); }
  async save(sub, lang, watches) {
    if (!valid(sub)) return 'Bad subscription';
    const key = await this.nameOf(sub), L = (Array.isArray(watches) ? watches : []).slice(0, 20).map(clean).filter(w => w.id && w.stops.length && w.days); if (!L.length) { await this.ctx.storage.delete(key); return null; }
    if (!await this.ctx.storage.get(key) && (await this.ctx.storage.list({ prefix: 's:', limit: 501 })).size > 500) return 'Full';
    await this.ctx.storage.put(key, { sub: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }, lang: lang === 'eu' ? 'eu' : 'es', L }); await this.ctx.storage.delete('plan'); await this.ctx.storage.setAlarm(Date.now() + 1500); return null;
  }
  async test(sub) {
    if (!valid(sub)) return 'Bad subscription'; const key = await this.nameOf(sub), v = await this.ctx.storage.get(key), at = this.tried ||= new Map(); if (Date.now() - (at.get(key) || 0) < 5000) return 'Slow down'; if (at.size > 500) at.clear(); at.set(key, Date.now());
    const t = T[v?.lang] || T.es, r = await this.send(v?.sub || sub, { title: t.test, body: t.testB, tag: 'test', url: './' }); return r === true ? null : `Not delivered ${r}`;
  }
  async send(sub, msg) {
    const r = await fetch(sub.endpoint, { method: 'POST', headers: { authorization: await sign(await this.keys(), sub.endpoint), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '900', urgency: 'high' }, body: await seal(sub, JSON.stringify(msg)) });
    if (r.status === 404 || r.status === 410) await this.ctx.storage.delete(await this.nameOf(sub)); return r.ok || `${r.status} ${(await r.text().catch(() => '')).slice(0, 120)}`;
  }
  async today(day, dow) {
    const old = await this.ctx.storage.get('plan'), said = await this.ctx.storage.get('said') || {}; if (old?.day === day) return old; const get = f => fetch(`${SITE}data/${f}.json`, { cf: { cacheTtl: 600 } }).then(r => { if (!r.ok) throw new Error(f); return r.json(); }), [H, B] = await Promise.all([get('horarios'), get('buses')]);
    const P = []; for (const [k, v] of await this.ctx.storage.list({ prefix: 's:' })) for (const w of v.L) { if (!(w.days >> dow & 1)) continue; const p = resolve(w, day, H, B); if (p) P.push({ k, w: w.id, p }); }
    const plan = { day, P }; await this.ctx.storage.put('plan', plan); if (said.day !== day) await this.ctx.storage.put('said', { day }); return plan;
  }
  async alarm() {
    const { day, dow, min } = madrid(); let next = 60;
    try {
      const plan = await this.today(day, dow), said = await this.ctx.storage.get('said') || { day }, open = plan.P.filter(x => !said[x.k + x.w]?.done && x.p.m > min - 90), near = open.filter(x => x.p.m - min < 95);
      if (near.length) {
        const data = await live().catch(() => ({ trains: [], cancelled: [], buses: [] })); for (const x of near) { const v = await this.ctx.storage.get(x.k), w = v?.L.find(q => q.id === x.w); if (!w) continue; const st = said[x.k + x.w] ||= {}, msg = decide(w, x.p, delay(w, x.p, data, min), min, st, v.lang); if (msg) await this.send(v.sub, msg).catch(() => { }); }
        await this.ctx.storage.put('said', said);
      } else if (open.length) next = Math.max(60, (Math.min(...open.map(x => x.p.m)) - 94 - min) * 60);
      else next = (1445 - min) * 60; if (!(await this.ctx.storage.list({ prefix: 's:', limit: 1 })).size) return;
    } catch (e) { console.error(e.message); }
    await this.ctx.storage.setAlarm(Date.now() + Math.min(next, 86400) * 1000);
  }
}
