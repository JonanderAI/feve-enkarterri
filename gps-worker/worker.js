const FEED = 'https://tiempo-real.renfe.com/renfe-visor/flota.json';
const CORS = { 'access-control-allow-origin': '*' };

// Renfe timestamps are local Madrid time without an offset
function madridToIso(local) {
  const utc = new Date(local + 'Z');
  const zone = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Madrid', timeZoneName: 'longOffset' }).formatToParts(utc).find(p => p.type === 'timeZoneName').value;
  return new Date(local + (zone.slice(3) || '+00:00')).toISOString();
}

export default {
  async fetch() {
    try {
      const res = await fetch(FEED, { cf: { cacheTtl: 15, cacheEverything: true } });
      if (!res.ok) throw new Error(`Renfe ${res.status}`);
      const data = await res.json();
      const trains = data.trenes
        .filter(t => String(t.nucleo) === '60' && (t.codLinea === 'C4' || t.codLinea === 'C5'))
        .map(t => ({ n: t.codTren, late: t.retrasoMin, lat: t.latitud, lon: t.longitud }));
      return Response.json({ at: madridToIso(data.fechaActualizacion), trains }, { headers: { ...CORS, 'cache-control': 'public, max-age=10' } });
    } catch (e) {
      return Response.json({ error: e.message }, { status: 502, headers: CORS });
    }
  }
};
