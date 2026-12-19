// Saves what NOAA and ECMWF are forecasting right now, so the forecasts can be scored against
// SNOTEL and NWAC readings later. Observations are not saved: those can be fetched after the fact.
// Usage: node scripts/snapshot.mjs <output folder>
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { summarize } = require('../lib/snowlab.js');

const UA = process.env.NWS_USER_AGENT || 'MeadowsConditionsPage (forecast log)';
const LAT = '45.33', LON = '-121.67';
const out = process.argv[2] || 'snap';

async function getJSON(url, tries = 3) {
  let err;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': UA, Accept: 'application/geo+json, application/json' } });
      if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
      return await r.json();
    } catch (e) { err = e; await new Promise((s) => setTimeout(s, 3000 * (i + 1))); }
  }
  throw err;
}

const KEEP = ['temperature', 'snowfallAmount', 'quantitativePrecipitation', 'probabilityOfPrecipitation', 'snowLevel', 'windSpeed', 'windGust', 'skyCover'];
async function noaa() {
  const point = await getJSON(`https://api.weather.gov/points/${LAT},${LON}`);
  const g = (await getJSON(point.properties.forecastGridData)).properties;
  const series = {};
  for (const k of KEEP) if (g[k]) series[k] = { uom: g[k].uom, values: g[k].values };
  return { updateTime: g.updateTime, generatedAt: g.generatedAt, elevation: g.elevation, series };
}
async function ecmwf() {
  const url = 'https://ensemble-api.open-meteo.com/v1/ensemble?latitude=45.33&longitude=-121.67&elevation=1640'
    + '&hourly=temperature_2m,snowfall,precipitation&models=ecmwf_ifs025&forecast_days=7&timezone=America%2FLos_Angeles';
  return summarize(await getJSON(url), 168);
}

const now = new Date();
const rec = { savedAt: now.toISOString(), station: 'Mt Hood Meadows base, 5,380 ft', noaa: null, ecmwf: null, errors: [] };
for (const [k, f] of [['noaa', noaa], ['ecmwf', ecmwf]]) {
  try { rec[k] = await f(); } catch (e) { rec.errors.push(`${k}: ${e.message || e}`); }
}
if (!rec.noaa && !rec.ecmwf) { console.error('both sources failed', rec.errors); process.exit(1); }
mkdirSync(out, { recursive: true });
const name = now.toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-') + 'Z.json';
writeFileSync(`${out}/${name}`, JSON.stringify(rec));
console.log('saved', name, rec.errors.length ? rec.errors : '');
