// GET /api/outlook : plain-language 10 day outlook for the base area from the ECMWF ensemble.
const { summarize } = require('../lib/outlook');
const UA = process.env.NWS_USER_AGENT || 'MeadowsConditionsPage';
const URL_ = 'https://ensemble-api.open-meteo.com/v1/ensemble?latitude=45.33&longitude=-121.67&elevation=1640'
  + '&hourly=snowfall,precipitation,temperature_2m&models=ecmwf_ifs025&forecast_days=10&timezone=America%2FLos_Angeles';
module.exports = async (req, res) => {
  try {
    const r = await fetch(URL_, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; MeadowsConditionsPage; +' + UA + ')', Accept: '*/*' } });
    if (!r.ok) throw new Error(`${r.status} from open-meteo`);
    const out = summarize(await r.json());
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=21600');
    res.status(200).json(Object.assign({ fetchedAt: new Date().toISOString() }, out));
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: String(e.message || e) });
  }
};
