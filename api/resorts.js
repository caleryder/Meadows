// GET /api/resorts : one-line pulse for a few other resorts (data only, nothing on the page uses it yet).
// ?debug=1 also lists which station each triplet really is, so the IDs can be checked.
const { RESORTS, pulse } = require('../lib/resorts');
const UA = process.env.NWS_USER_AGENT || 'MeadowsConditionsPage';
const H = { 'User-Agent': 'Mozilla/5.0 (compatible; MeadowsConditionsPage; +' + UA + ')', Accept: 'application/geo+json, application/json' };
const AWDB = 'https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1';
const get = async (url, ms = 9000) => { const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: H }); if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`); return r.json(); };
const day = (ms) => new Date(ms - 8 * 3600e3).toISOString().slice(0, 10);

module.exports = async (req, res) => {
  const debug = req.query && req.query.debug;
  const now = Date.now();
  const out = await Promise.all(RESORTS.map(async (rs) => {
    const errs = [];
    const station = (async () => {
      for (const st of rs.stations) {
        try {
          const j = await get(`${AWDB}/data?stationTriplets=${encodeURIComponent(st)}&elements=SNWD,WTEQ,TOBS&duration=HOURLY&beginDate=${day(now - 36 * 3600e3)}&endDate=${day(now + 24 * 3600e3)}`);
          if (Array.isArray(j) && j[0]) return { j, st };
        } catch (e) { errs.push(st + ': ' + (e.message || e)); }
      }
      return { j: null, st: null };
    })();
    const pts = get(`https://api.weather.gov/points/${rs.lat},${rs.lon}`);
    const grid = pts.then((p) => get(p.properties.forecastGridData)).catch((e) => { errs.push('noaa: ' + (e.message || e)); return null; });
    const hourlyP = pts.then((p) => get(p.properties.forecastHourly)).catch(() => null);
    const meta = debug ? get(`${AWDB}/stations?stationTriplets=${encodeURIComponent(rs.stations.join(','))}`).catch((e) => String(e.message || e)) : null;
    const [s, g, m, hr] = await Promise.all([station, grid, meta, hourlyP]);
    const p = pulse(rs, s.j, g, now, hr);
    return Object.assign(p, { station: s.st }, errs.length ? { errors: errs } : {}, debug ? { stationInfo: Array.isArray(m) ? m.map((x) => ({ t: x.stationTriplet, name: x.name, elev: x.elevation })) : m } : {});
  }));
  res.setHeader('Cache-Control', debug ? 'no-store' : 'public, s-maxage=900, stale-while-revalidate=3600');
  res.status(200).json({ fetchedAt: new Date(now).toISOString(), resorts: out });
};
