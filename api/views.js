// GET /api/views : current count. POST /api/views : add one view, return the count.
const { redis, creds } = require('../lib/plans');
const KEY = 'meadows:views';
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!creds()) return res.status(503).json({ error: 'storage not connected' });
  try {
    if (req.method === 'POST') return res.status(200).json({ views: Number(await redis(['INCR', KEY])) });
    if (req.method !== 'GET') return res.status(405).json({ error: 'method not allowed' });
    res.status(200).json({ views: Number((await redis(['GET', KEY])) || 0) });
  } catch (e) {
    res.status(502).json({ error: String(e.message || e) });
  }
};
