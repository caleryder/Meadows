process.env.KV_REST_API_URL = 'https://fake'; process.env.KV_REST_API_TOKEN = 't';
const assert = require('assert'); let n = 0;
global.fetch = async (u, o) => { const c = JSON.parse(o.body); if (c[0] === 'INCR') n++; return { ok: true, json: async () => ({ result: c[0] === 'INCR' ? n : String(n) }) }; };
const h = require('../api/views');
const call = async (m) => { let o; await h({ method: m }, { setHeader() {}, status(c) { o = { c }; return this; }, json(j) { o.j = j; } }); return o; };
(async () => { assert.deepEqual((await call('POST')).j, { views: 1 }); assert.deepEqual((await call('GET')).j, { views: 1 }); assert.equal((await call('PUT')).c, 405); console.log('views api ok'); })();
