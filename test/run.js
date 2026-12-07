// Checks the data logic against synthetic fixtures. Not a test of the real NWS or SNOTEL services.
const assert = require('assert');
const { compute } = require('../lib/conditions');
const f = require('./fixture');
const d = compute({ grid: f.grid, hourly: f.hourly, snotel: f.snotel, nowMs: f.NOW });
assert.strictEqual(d.hours.length, 121);
assert.strictEqual(d.periods.length, 15);
assert.strictEqual(d.dayLabels.length, 5);
assert(d.stats.highF >= d.stats.lowF);
assert(d.summary.endsWith('.'));
console.log('ok', d.summary);
