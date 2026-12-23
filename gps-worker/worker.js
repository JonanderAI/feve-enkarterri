// Reads Renfe's public live feeds and serves just this line, with CORS, so the static page can use them.
const FLEET = 'https://tiempo-real.renfe.com/renfe-visor/flota.json';
const TRIPS = 'https://gtfsrt.renfe.com/trip_updates.json';
const ALERTS = 'https://gtfsrt.renfe.com/alerts.json';
const CORS = { 'access-control-allow-origin': '*' };
const LINES = ['C4', 'C5'];
const TRIP = /^60\d{2}[A-Z](\d+)(C4|C5)$/;       // 60 = Bilbao; the train number sits between the date code and the line
const STATIONS = ['LA CONCORDIA', 'CONCORDIA', 'AMETZOLA', 'BASURTO', 'ZORROTZA ZORROZGOITI', 'ZORROZGOITI', 'SANTA AGUEDA', 'KASTREXANA', 'IRAUREGUI', 'ZARAMILLO', 'LA QUADRA', 'SODUPE', 'ARTXUBE', 'LAMBARRI', 'GUENES', 'GUEÑES', 'ARANGUREN', 'IBARRA', 'LA HERRERA', 'BALMASEDA', 'LA CALZADA', 'MIMETIZ', 'TRASLAVIÑA', 'ARTZENTALES', 'VILLAVERDE', 'KARRANTZA', 'CARRANZA'];

const plain = s => s.toUpperCase().replace(/[ÁÄ]/g, 'A').replace(/[ÉË]/g, 'E').replace(/[ÍÏ]/g, 'I').replace(/[ÓÖ]/g, 'O').replace(/[ÚÜ]/g, 'U');

// Renfe timestamps are local Madrid time without an offset
export function madridToIso(local) {
  const utc = new Date(local + 'Z');
  const zone = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Madrid', timeZoneName: 'longOffset' }).formatToParts(utc).find(p => p.type === 'timeZoneName').value;
  return new Date(local + (zone.slice(3) || '+00:00')).toISOString();
}

export function build(fleet, trips, alerts, now = Date.now() / 1000) {
  const trains = fleet.trenes
    .filter(t => String(t.nucleo) === '60' && LINES.includes(t.codLinea))
    .map(t => ({ n: t.codTren, late: Number(t.retrasoMin) || 0, lat: t.latitud, lon: t.longitud }));
  const cancelled = (trips?.entity || [])
    .filter(e => e.tripUpdate?.trip?.scheduleRelationship === 'CANCELED')
    .map(e => TRIP.exec(e.tripUpdate.trip.tripId)?.[1]).filter(Boolean);
  const notices = (alerts?.entity || []).flatMap(({ alert }) => {
    const text = alert?.descriptionText?.translation?.[0]?.text; if (!text) return [];
    if (alert.activePeriod?.length && !alert.activePeriod.some(p => (!p.start || p.start <= now) && (!p.end || p.end >= now))) return [];
    const routes = (alert.informedEntity || []).map(e => /^60T\d+(C\d)$/.exec(e.routeId || '')?.[1]).filter(Boolean);
    const here = STATIONS.some(s => plain(text).startsWith(plain(s))), ours = routes.length > 0 && routes.every(r => LINES.includes(r));
    return here || ours ? [text.split('//').at(-1).trim()] : [];   // the text comes in Basque // Spanish
  });
  return { at: madridToIso(fleet.fechaActualizacion), trains, cancelled: [...new Set(cancelled)], notices: [...new Set(notices)] };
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
