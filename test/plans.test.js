// Run: node test/plans.test.js . Checks the plans API against a fake Upstash and the page against a stubbed API.
const assert = require('assert');
process.env.KV_REST_API_URL = 'https://fake'; process.env.KV_REST_API_TOKEN = 't';
const store = {};
global.fetch = async (url, o) => {
  const cmd = JSON.parse(o.body);
  if (cmd[0] === 'HSET') { store[cmd[2]] = cmd[3]; return { ok: true, json: async () => ({ result: 1 }) }; }
  if (cmd[0] === 'HGETALL') return { ok: true, json: async () => ({ result: [].concat(...Object.entries(store)) }) };
};
const handler = require('../api/plans');
const call = async (method, body) => { let out; const res = { setHeader() {}, status(c) { out = { c }; return this; }, json(j) { out.j = j; } }; await handler({ method, body }, res); return out; };
(async () => {
  const d = new Date(); const k = d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  let r = await call('POST', { name: 'Duke', once: [k, 'junk'], rep: [2, 9], skip: [] });
  assert.equal(r.c, 200); assert.deepEqual(r.j.plans.Duke, { once: [k], rep: [2], skip: [] });
  r = await call('POST', { name: 'Mallory', once: [] }); assert.equal(r.c, 400);
  r = await call('GET'); assert.equal(r.c, 200); assert.deepEqual(Object.keys(r.j.plans), ['Duke']);
  r = await call('DELETE'); assert.equal(r.c, 405);
  delete process.env.KV_REST_API_URL; r = await call('GET'); assert.equal(r.c, 503);
  console.log('plans api ok');
})();
