// Vercel serverless function: GET /api/conditions
// Fetches NWS + SNOTEL and returns one JSON object for the page.
const { compute } = require('../lib/conditions');
const { parseNwac } = require('../lib/nwac');

const UA = process.env.NWS_USER_AGENT || 'MeadowsConditionsPage (set NWS_USER_AGENT to your contact email)';
const LAT = process.env.BASE_LAT || '45.33';
const LON = process.env.BASE_LON || '-121.67';
const BASE_ELEV_FT = Number(process.env.BASE_ELEV_FT || 5380);
const STATION = process.env.SNOTEL_STATION || '651:OR:SNTL'; // verify this triplet for the station you want

async function getJSON(url, headers = {}, timeoutMs = 8000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': UA, Accept: 'application/geo+json, application/json', ...headers } });
  if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
  return r.json();
}

// Converts the report generator CSV into the same shape the REST API returns.
function csvToSnotel(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  if (lines.length < 2) return null;
  const head = lines[0].split(',');
  const ti = head.findIndex((h) => /temperature|air temp|tobs/i.test(h));
  const pi = head.findIndex((h) => /precip|prec/i.test(h));
  const tv = [], pv = [];
  for (const l of lines.slice(1)) {
    const c = l.split(',');
    if (!/^\d{4}-\d\d-\d\d$/.test(c[0])) continue;
    const date = `${c[0]} ${c[1]}`;
    const t = ti >= 0 ? parseFloat(c[ti]) : NaN, p = pi >= 0 ? parseFloat(c[pi]) : NaN;
    if (!isNaN(t)) tv.push({ date, value: t });
    if (!isNaN(p)) pv.push({ date, value: p });
  }
  if (!tv.length && !pv.length) return null;
  return [{ stationTriplet: STATION, data: [
    { stationElement: { elementCode: 'TOBS' }, values: tv },
    { stationElement: { elementCode: 'PREC' }, values: pv } ] }];
}

module.exports = async (req, res) => {
  try {
    const point = await getJSON(`https://api.weather.gov/points/${LAT},${LON}`);
    const gridUrl = point.properties.forecastGridData;
    const hourlyUrl = point.properties.forecastHourly;

    const day = (ms) => new Date(ms - 8 * 3600e3).toISOString().slice(0, 10); // SNOTEL dates are Pacific Standard Time
    const snotelUrl = (back) => 'https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/data'
      + `?stationTriplets=${encodeURIComponent(STATION)}&elements=TOBS,PREC&duration=HOURLY`
      + `&beginDate=${day(Date.now() - back * 3600e3)}&endDate=${day(Date.now())}`;
    // The USDA REST service often times out (504). Try it briefly, then fall back to the report generator CSV.
    let snotelStatus = 'ok';
    const csvUrl = 'https://wcc.sc.egov.usda.gov/reportGenerator/view_csv/customSingleStationReport/hourly/'
      + `${encodeURIComponent(STATION)}%7Cid=%22%22%7Cname/-36,0/TOBS::value,PREC::value`;
    const getSnotel = async () => {
      const errs = [];
      try { return await getJSON(snotelUrl(24), {}, 8000); } catch (e) { errs.push('rest: ' + (e.message || e)); }
      try {
        const r = await fetch(csvUrl, { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': UA } });
        if (!r.ok) throw new Error(`${r.status} from csv`);
        const out = csvToSnotel(await r.text());
        if (out) { snotelStatus = 'ok (csv)'; return out; }
        throw new Error('csv had no rows');
      } catch (e) { errs.push('csv: ' + (e.message || e)); }
      snotelStatus = errs.join('; ');
      return null;
    };
    const getNwac = () => fetch('https://nwac.us/weather/stations/mt-hood-meadows', { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; MeadowsConditionsPage; +' + UA + ')', Accept: 'text/html,*/*' } })
      .then((r) => (r.ok ? r.text() : null)).then((h) => (h ? parseNwac(h) : null)).catch(() => null);
    const [grid, hourly, snotel, nwac] = await Promise.all([
      getJSON(gridUrl),
      getJSON(hourlyUrl).catch(() => null),      // only used for the "Snow showers" label
      getSnotel(),                                // observed data is optional
      getNwac(),                                  // wind from NWAC's Blue station (optional)
    ]);

    if (req.query && req.query.debug) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ snotelUrl: snotelUrl(48), snotelStatus, snotelSample: JSON.stringify(snotel).slice(0, 2000) });
    }
    const data = compute({ grid, hourly, snotel, baseElevFt: BASE_ELEV_FT, station: STATION, snotelStatus, nwac });
    // Vercel's CDN keeps this for 15 min, then serves the old copy while it fetches a new one.
    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600');
    res.status(200).json(data);
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: String(e.message || e) });
  }
};
