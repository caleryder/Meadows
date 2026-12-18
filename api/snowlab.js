// GET /api/snowlab : hourly snow likelihood for the next 5 days (prototype data for the lab page).
const { summarize } = require('../lib/snowlab');
const UA = process.env.NWS_USER_AGENT || 'MeadowsConditionsPage';
const URL_ = 'https://ensemble-api.open-meteo.com/v1/ensemble?latitude=45.33&longitude=-121.67&elevation=1640'
  + '&hourly=temperature_2m,snowfall,precipitation&models=ecmwf_ifs025&forecast_days=5&timezone=America%2FLos_Angeles';
module.exports = async (req, res) => {
  try {
    const r = await fetch(URL_, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; MeadowsConditionsPage; +' + UA + ')', Accept: '*/*' } });
    if (!r.ok) throw new Error(`${r.status} from open-meteo`);
    const out = summarize(await r.json());
    res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=7200');
    res.status(200).json(Object.assign({ fetchedAt: new Date().toISOString() }, out));
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: String(e.message || e) });
  }
};
