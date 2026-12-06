// Vercel serverless function: GET /api/conditions
// Fetches NWS + SNOTEL and returns one JSON object for the page.
const { compute } = require('../lib/conditions');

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

module.exports = async (req, res) => {
  try {
    const point = await getJSON(`https://api.weather.gov/points/${LAT},${LON}`);
    const gridUrl = point.properties.forecastGridData;
    const hourlyUrl = point.properties.forecastHourly;

    const day = (ms) => new Date(ms - 8 * 3600e3).toISOString().slice(0, 10); // SNOTEL dates are Pacific Standard Time
    const snotelUrl = (back) => 'https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/data'
      + `?stationTriplets=${encodeURIComponent(STATION)}&elements=TOBS,PREC&duration=HOURLY`
      + `&beginDate=${day(Date.now() - back * 3600e3)}&endDate=${day(Date.now())}`;
    // The USDA server is slow and sometimes times out (504). Try a wide window, then a narrow one.
    let snotelStatus = 'ok';
    const getSnotel = async () => {
      const tries = [[24, 18000], [0, 12000]]; // the USDA server can take 10+ seconds
      for (const [back, ms] of tries) {
        try { snotelStatus = 'ok'; return await getJSON(snotelUrl(back), {}, ms); }
        catch (e) { snotelStatus = String(e.message || e); }
      }
      return null;
    };
    const [grid, hourly, snotel] = await Promise.all([
      getJSON(gridUrl),
      getJSON(hourlyUrl).catch(() => null),      // only used for the "Snow showers" label
      getSnotel(),                                // observed data is optional
    ]);

    if (req.query && req.query.debug) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ snotelUrl: snotelUrl(48), snotelStatus, snotelSample: JSON.stringify(snotel).slice(0, 2000) });
    }
    const data = compute({ grid, hourly, snotel, baseElevFt: BASE_ELEV_FT, station: STATION, snotelStatus });
    // Vercel's CDN keeps this for 15 min, then serves the old copy while it fetches a new one.
    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600');
    res.status(200).json(data);
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: String(e.message || e) });
  }
};
