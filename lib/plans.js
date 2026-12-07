// Who's going: validation and storage helpers. Storage is Upstash Redis over its REST API (one hash, one field per person).
const ROSTER = ['Cale', 'Duke', 'John', 'Sean', 'Zach'];
const FIELD = 'meadows:plans';
const KEY_RE = /^\d{4}-\d{1,2}-\d{1,2}$/;

function creds() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}
async function redis(cmd) {
  const c = creds();
  if (!c) throw new Error('storage not connected');
  const r = await fetch(c.url, { method: 'POST', headers: { Authorization: 'Bearer ' + c.token, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd), signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error('storage ' + r.status);
  const j = await r.json();
  if (j.error) throw new Error('storage ' + j.error);
  return j.result;
}
const dayNum = (k) => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };

// Clean one person's record. Drops anything malformed or older than a few days.
function clean(rec, nowMs) {
  const today = Math.floor(nowMs / 864e5);
  const keys = (a) => (Array.isArray(a) ? a : []).filter((k) => typeof k === 'string' && KEY_RE.test(k) && dayNum(k) >= today - 3 && dayNum(k) <= today + 60).slice(0, 80);
  const rep = [...new Set((Array.isArray(rec.rep) ? rec.rep : []).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))];
  return { once: [...new Set(keys(rec.once))], rep, skip: [...new Set(keys(rec.skip))] };
}

async function readAll() {
  const flat = (await redis(['HGETALL', FIELD])) || [];
  const out = {};
  for (let i = 0; i < flat.length; i += 2) {
    if (!ROSTER.includes(flat[i])) continue;
    try { out[flat[i]] = clean(JSON.parse(flat[i + 1]), Date.now()); } catch (e) { /* skip bad record */ }
  }
  return out;
}
async function writeOne(name, rec) {
  if (!ROSTER.includes(name)) throw Object.assign(new Error('unknown name'), { code: 400 });
  await redis(['HSET', FIELD, name, JSON.stringify(clean(rec || {}, Date.now()))]);
}
module.exports = { ROSTER, clean, readAll, writeOne, creds, redis };
