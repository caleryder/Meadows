// GET /api/roads : red or green for two routes, from ODOT TripCheck's public map data.
const { evaluate } = require('../lib/roads');
const UA = process.env.NWS_USER_AGENT || 'MeadowsConditionsPage';
const base = 'https://tripcheck.com/Scripts/map/data/';
const get = async (f) => {
  const r = await fetch(base + f + '.js', { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; MeadowsConditionsPage; +' + UA + ')', Accept: '*/*' } });
  if (!r.ok) throw new Error(`${r.status} ${f}`);
  return (await r.json()).features.map((x) => x.attributes);
};
module.exports = async (req, res) => {
  try {
    const [rw, incd, event] = await Promise.all([get('rw'), get('INCD'), get('EVENT').catch(() => [])]);
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=1800');
    res.status(200).json({ fetchedAt: new Date().toISOString(), routes: evaluate(rw, incd.concat(event)) });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: String(e.message || e) });
  }
};
