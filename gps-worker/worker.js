// Reads Renfe's public live feeds and serves just this line, with CORS, so the static page can use them.
const FLEET = 'https://tiempo-real.renfe.com/renfe-visor/flota.json';
const TRIPS = 'https://gtfsrt.renfe.com/trip_updates.json';
const ALERTS = 'https://gtfsrt.renfe.com/alerts.json';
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
    const es = (text.includes('//') ? text.split('//') : text.trim().split(/\s{2,}/)).at(-1).trim().replace(/#\w+\s*/g, '').replace(/^[A-ZÁÉÍÓÚÜÑ\s-]{4,}\.\s*/, '');
    return [{ kind: KINDS.find(k => k[1].test(es))?.[0] || 'info', station: key ? STATIONS[key] : null, text: es, since: alert.activePeriod?.[0]?.start ? new Date(alert.activePeriod[0].start * 1000).toISOString() : null }];
  });
  return { at: madridToIso(fleet.fechaActualizacion), trains, cancelled: [...new Set(cancelled)], notices: notices.filter((n, i) => notices.findIndex(m => m.text === n.text) === i) };
}

const get = async url => { const r = await fetch(url, { cf: { cacheTtl: 15, cacheEverything: true } }); if (!r.ok) throw new Error(`Renfe ${r.status}`); return r.json(); };

export default {
  async fetch() {
    try {
      const [fleet, trips, alerts] = await Promise.all([get(FLEET), get(TRIPS).catch(() => null), get(ALERTS).catch(() => null)]);
      return Response.json(build(fleet, trips, alerts), { headers: { ...CORS, 'cache-control': 'public, max-age=10' } });
    } catch (e) {
      return Response.json({ error: e.message }, { status: 502, headers: CORS });
    }
  }
};
