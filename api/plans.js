// GET /api/plans : everyone's plans. POST /api/plans {name, once, rep, skip} : save one person's plans.
const { readAll, writeOne, creds, ROSTER } = require('../lib/plans');
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!creds()) return res.status(503).json({ error: 'storage not connected' });
  try {
    if (req.method === 'POST') {
      const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      await writeOne(b.name, b);
    } else if (req.method !== 'GET') {
      return res.status(405).json({ error: 'method not allowed' });
    }
    res.status(200).json({ roster: ROSTER, plans: await readAll() });
  } catch (e) {
    res.status(e.code || 502).json({ error: String(e.message || e) });
  }
};
