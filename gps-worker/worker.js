// Reads the public live feeds of Renfe and Bizkaibus and serves just the lines of the page, with CORS.
const FLEET = 'https://tiempo-real.renfe.com/renfe-visor/flota.json';
const TRIPS = 'https://gtfsrt.renfe.com/trip_updates.json';
const ALERTS = 'https://gtfsrt.renfe.com/alerts.json';
const BUS = 'https://ctb-gtfs-rt.s3.eu-south-2.amazonaws.com/bizkaibus-';
const BUS_LINES = ['A0651', 'A0652', 'A0653', 'A0654', 'A3323', 'A3334', 'A3341', 'A3342', 'A3343'];
const CORS = { 'access-control-allow-origin': '*' };
const LINES = ['C4', 'C5'];
const TRIP = /^60\d{2}[A-Z](\d+)(C4|C5)$/;       // 60 = Bilbao; the train number sits between the date code and the line
// how Renfe writes each station in its notices -> its name on the page
const STATIONS = { 'CONCORDIA': 'Bilbao La Concordia', 'AMETZOLA': 'Ametzola', 'BASURTO': 'Basurto Hospital', 'ZORROZGOITI': 'Zorrotza Zorrozgoiti', 'SANTA AGUEDA': 'Santa Águeda', 'KASTREXANA': 'Kastrexana', 'IRAUREGUI': 'Irauregui', 'ZARAMILLO': 'Zaramillo', 'LA QUADRA': 'La Quadra', 'SODUPE': 'Sodupe', 'ARTXUBE': 'Artxube', 'LAMBARRI': 'Lambarri', 'GUENES': 'Güeñes', 'ARANGUREN': 'Aranguren', 'ZALLA': 'Zalla', 'IBARRA': 'Ibarra', 'LA HERRERA': 'La Herrera', 'BALMASEDA': 'Balmaseda', 'LA CALZADA': 'La Calzada', 'MIMETIZ': 'Mimetiz', 'TRASLAVINA': 'Traslaviña', 'ARTZENTALES': 'Artzentales', 'VILLAVERDE': 'Villaverde de Trucios', 'KARRANTZA': 'Karrantza', 'CARRANZA': 'Karrantza' };
const KINDS = [
  ['cut', /suspendid|interrump|cortad|sin servicio|autob[uú]s|suprimid|cancelad|huelga/i],
  ['delay', /demora|retras/i],
  ['access', /ascensor|escalera|acceso|andén|anden/i]
];

const plain = s => s.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Renfe timestamps are local Madrid time without an offset
export function madridToIso(local) {
  const utc = new Date(local + 'Z');
  const zone = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Madrid', timeZoneName: 'longOffset' }).formatToParts(utc).find(p => p.type === 'timeZoneName').value;
  return new Date(local + (zone.slice(3) || '+00:00')).toISOString();
}

export function build(fleet, trips, alerts, now = Date.now() / 1000) {
  const trains = fleet.trenes
    .filter(t => String(t.nucleo) === '60' && LINES.includes(t.codLinea))
    .map(t => ({ n: t.codTren, late: Number(t.retrasoMin) || 0, lat: t.latitud, lon: t.longitud, next: t.codEstSig, eta: t.horaLlegadaSigEst ? madridToIso(t.horaLlegadaSigEst) : null, via: t.via || null, nextVia: t.nextVia || null }));
  const cancelled = (trips?.entity || [])
    .filter(e => e.tripUpdate?.trip?.scheduleRelationship === 'CANCELED')
    .map(e => TRIP.exec(e.tripUpdate.trip.tripId)?.[1]).filter(Boolean);
  const notices = (alerts?.entity || []).flatMap(({ alert }) => {
    const text = alert?.descriptionText?.translation?.[0]?.text; if (!text) return [];
    if (alert.activePeriod?.length && !alert.activePeriod.some(p => (!p.start || p.start <= now) && (!p.end || p.end >= now))) return [];
    const routes = (alert.informedEntity || []).map(e => /^60T\d+(C\d)$/.exec(e.routeId || '')?.[1]).filter(Boolean);
    const head = plain(text), key = Object.keys(STATIONS).find(k => head.startsWith(k) || head.startsWith('LA ' + k) || head.startsWith('BILBAO LA ' + k)), ours = routes.length > 0 && routes.every(r => LINES.includes(r));
    if (!key && !ours) return [];
    // Basque first, then Spanish, split by // or by a wide gap; the station in capitals goes to its own field
    const parts = text.includes('//') ? text.split('//') : text.trim().split(/\s{2,}/), tidy = t => t.trim().replace(/#\w+\s*/g, '').replace(/^[A-ZÁÉÍÓÚÜÑ\s-]{4,}\.\s*/, ''), es = tidy(parts.at(-1)), eu = parts.length > 1 ? tidy(parts[0]) : null;
    return [{ kind: KINDS.find(k => k[1].test(es))?.[0] || 'info', station: key ? STATIONS[key] : null, text: es, eu, since: alert.activePeriod?.[0]?.start ? new Date(alert.activePeriod[0].start * 1000).toISOString() : null }];
  });
  return { at: madridToIso(fleet.fechaActualizacion), trains, cancelled: [...new Set(cancelled)], notices: notices.filter((n, i) => notices.findIndex(m => m.text === n.text) === i) };
}

// ---------- GTFS-Realtime: a protocol buffer read as { field: [values] }, nested messages on demand
const text = new TextDecoder();
export function read(b) {
  const o = {}; let i = 0; const varint = () => { let v = 0, m = 1, c; do { c = b[i++]; v += (c & 127) * m; m *= 128; } while (c & 128); return v; };
  while (i < b.length) {
    const k = varint(), f = Math.floor(k / 8), w = k & 7; let v;
    if (w === 0) v = varint(); else if (w === 2) { const n = varint(); v = b.subarray(i, i + n); i += n; } else if (w === 5) { v = new DataView(b.buffer, b.byteOffset + i, 4).getFloat32(0, true); i += 4; } else if (w === 1) { v = new DataView(b.buffer, b.byteOffset + i, 8).getFloat64(0, true); i += 8; } else throw new Error('Bad protobuf');
    (o[f] ||= []).push(v);
  }
  return o;
}
const sub = (m, f) => m?.[f]?.[0] ? read(m[f][0]) : null, str = (m, f) => m?.[f]?.[0] ? text.decode(m[f][0]) : null;
const entities = b => (read(b)[2] || []).map(read), lineOf = trip => /^trp_(A\d+)_/.exec(trip || '')?.[1];
// a translated text in one language; Spanish falls back to the first one there is
const said = (m, l) => { const t = (m?.[1] || []).map(read), x = t.find(x => str(x, 2) === l); return x ? str(x, 1) || '' : l === 'es' ? str(t[0], 1) || '' : ''; };
const flat = t => t.replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').replace(/ ?- (Paradas?|Geltoki\w*|\w+tako geralekua\w*) /g, ' $1 ').trim();

export function buildBuses(vehicles, updates, alerts, now = Date.now() / 1000) {
  const next = new Map(); for (const e of entities(updates)) { const u = sub(e, 3), id = str(sub(u, 1), 1), s = sub(u, 2); if (BUS_LINES.includes(lineOf(id)) && s) next.set(id, str(s, 4)); }
  const buses = entities(vehicles).flatMap(e => { const v = sub(e, 4), id = str(sub(v, 1), 1), p = sub(v, 2); if (!p || !BUS_LINES.includes(lineOf(id))) return []; const at = v[5]?.[0] || now; if (now - at > 240) return []; return [{ n: id.slice(4), lat: p[1][0], lon: p[2][0], next: next.get(id) || null }]; });
  const seen = new Map(); if (alerts) for (const e of entities(alerts)) {
    const a = sub(e, 5); if (!a) continue; const lines = (a[5] || []).map(read).map(i => 'A' + (str(i, 2) || '').padStart(4, '0')).filter(l => BUS_LINES.includes(l)); if (!lines.length) continue;
    const t = flat(said(sub(a, 11), 'es')); if (!t) continue; const o = seen.get(t); if (o) o.lines = [...new Set([...o.lines, ...lines])]; else seen.set(t, { kind: /suprimid|anulad|suspendid|sin servicio/i.test(t) ? 'cut' : 'info', station: null, lines: [...new Set(lines)], text: t, eu: flat(said(sub(a, 11), 'eu')) || null, since: null });
  }
  return { buses, notices: [...seen.values()] };
}

const getBus = async name => { const r = await fetch(`${BUS}${name}.pb`, { cf: { cacheTtl: 10, cacheEverything: true } }); if (!r.ok) throw new Error(`Bizkaibus ${r.status}`); return new Uint8Array(await r.arrayBuffer()); };
const get = async url => { const r = await fetch(url, { cf: { cacheTtl: 15, cacheEverything: true } }); if (!r.ok) throw new Error(`Renfe ${r.status}`); return r.json(); };

export default {
  async fetch() {
    try {
      const [fleet, trips, alerts, bus] = await Promise.all([get(FLEET).catch(() => null), get(TRIPS).catch(() => null), get(ALERTS).catch(() => null), Promise.all([getBus('vehicle-positions'), getBus('trip-updates'), getBus('service-alerts').catch(() => null)]).then(b => buildBuses(...b)).catch(() => null)]);
      if (!fleet && !bus) throw new Error('No live feed answers');
      const out = fleet ? build(fleet, trips, alerts) : { at: new Date().toISOString(), trains: [], cancelled: [], notices: [] };
      if (bus) { out.buses = bus.buses; out.notices.push(...bus.notices); }
      return Response.json(out, { headers: { ...CORS, 'cache-control': 'public, max-age=10' } });
    } catch (e) {
      return Response.json({ error: e.message }, { status: 502, headers: CORS });
    }
  }
};
