// Scores past snowfall forecasts against what SNOTEL measured at the Meadows base area.
// "N days ahead" = the forecast issued N x 24 hours before the middle of the day being scored.
// A forecast counts as accurate when it lands within 30% of the measured snow, or when both are under 1 inch.
// Only days where either number is 1 inch or more are scored, so dry days do not pad the result.
// Usage: node scripts/score.mjs <log folder with snap/> [days, default 30]
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const UA = process.env.NWS_USER_AGENT || 'MeadowsConditionsPage (forecast scoring)';
const LOG = process.argv[2] || 'log';
const DAYS = +(process.argv[3] || 30);
const STATION = '651:OR:SNTL';
const LEADS = [1, 2, 3];
const TOL = 0.3, MIN_IN = 1;
const r1 = (v) => Math.round(v * 10) / 10;

async function get(url, as = 'json', tries = 4, timeout = 30000) {
  let err;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { 'User-Agent': UA, Accept: '*/*' } });
      if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
      return as === 'json' ? await r.json() : await r.text();
    } catch (e) { err = e; await new Promise((s) => setTimeout(s, 3000 * (i + 1))); }
  }
  throw err;
}

// Pacific standard day (SNOTEL stamps are fixed PST).
const pstDay = (ms) => new Date(ms - 8 * 3600e3).toISOString().slice(0, 10);
const dayList = () => {
  const out = [], today = pstDay(Date.now());
  for (let i = DAYS; i >= 1; i--) out.push(pstDay(Date.parse(today + 'T12:00:00Z') - i * 86400e3 + 8 * 3600e3));
  return out;
};

// ---- Observed: SNOTEL snow depth, hourly. Snow gained = sum of rises in the smoothed hourly depth.
async function snotelDepth() {
  const begin = pstDay(Date.now() - (DAYS + 2) * 86400e3), end = pstDay(Date.now());
  try {
    const j = await get('https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/data?stationTriplets=' + encodeURIComponent(STATION)
      + `&elements=SNWD,WTEQ&duration=HOURLY&beginDate=${begin}&endDate=${end}`, 'json', 2, 20000);
    const ser = (code) => { const e = j[0].data.find((d) => d.stationElement.elementCode === code); return e ? e.values.filter((v) => v.value != null).map((v) => ({ ms: Date.parse(v.date.replace(' ', 'T') + ':00-08:00'), v: +v.value })) : []; };
    return { depth: ser('SNWD'), swe: ser('WTEQ') };
  } catch (e) { console.error('snotel rest failed:', e.message); }
  const csv = await get('https://wcc.sc.egov.usda.gov/reportGenerator/view_csv/customSingleStationReport/hourly/'
    + encodeURIComponent(STATION) + `%7Cid=%22%22%7Cname/-${(DAYS + 2) * 24},0/SNWD::value,WTEQ::value`, 'text', 3, 40000);
  const lines = csv.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  const depth = [], swe = [];
  for (const l of lines.slice(1)) {
    const c = l.split(',');
    if (!/^\d{4}-\d\d-\d\d$/.test(c[0])) continue;
    const ms = Date.parse(`${c[0]}T${c[1]}:00-08:00`), d = parseFloat(c[2]), w = parseFloat(c[3]);
    if (!isNaN(d)) depth.push({ ms, v: d });
    if (!isNaN(w)) swe.push({ ms, v: w });
  }
  return { depth, swe };
}
function observed(series, days) {
  const s = series.slice().sort((a, b) => a.ms - b.ms);
  const sm = s.map((x, i) => {
    const w = [s[i - 1], x, s[i + 1]].filter(Boolean).map((y) => y.v).sort((a, b) => a - b);
    return { ms: x.ms, v: w[Math.floor(w.length / 2)] };
  });
  const byDay = {};
  for (let i = 1; i < sm.length; i++) {
    const gap = sm[i].ms - sm[i - 1].ms;
    if (gap > 3 * 3600e3) continue;
    const d = sm[i].v - sm[i - 1].v;
    if (d > 0) byDay[pstDay(sm[i].ms)] = (byDay[pstDay(sm[i].ms)] || 0) + d;
  }
  const hrs = {};
  for (const x of sm) hrs[pstDay(x.ms)] = (hrs[pstDay(x.ms)] || 0) + 1;
  const out = {};
  for (const d of days) if ((hrs[d] || 0) >= 20) out[d] = r1(byDay[d] || 0);
  return out;
}

// ---- ECMWF: Open-Meteo single-runs archive (ECMWF IFS 9 km, base elevation). One archived run per day and lead.
// "N days ahead" = the 00/06/12/18 UTC run closest before (noon of the day minus N x 24h).
async function ecmwfPrev(days) {
  const out = {}; LEADS.forEach((n) => (out[n] = {}));
  const jobs = [];
  for (const n of LEADS) for (const d of days) {
    const target = Date.parse(d + 'T12:00:00-08:00') - n * 86400e3;
    const run = new Date(Math.floor(target / (6 * 3600e3)) * 6 * 3600e3).toISOString().slice(0, 16);
    jobs.push({ n, d, run });
  }
  const cache = new Map();
  let fails = 0, firstErr = '';
  for (const { n, d, run } of jobs) {
    try {
      if (!cache.has(run)) {
        const j = await get('https://single-runs-api.open-meteo.com/v1/forecast?latitude=45.33&longitude=-121.67&elevation=1640'
          + `&run=${encodeURIComponent(run)}&hourly=snowfall&models=ecmwf_ifs&forecast_days=9&timezone=America%2FLos_Angeles`, 'json', 2, 25000);
        cache.set(run, j.hourly);
      }
      const h = cache.get(run); let sum = 0, cnt = 0;
      h.time.forEach((t, i) => { if (t.slice(0, 10) === d && h.snowfall[i] != null) { sum += h.snowfall[i] / 2.54; cnt++; } });
      if (cnt >= 22) out[n][d] = r1(sum);
    } catch (e) { fails++; firstErr = firstErr || e.message; }
  }
  console.log('ecmwf runs fetched', cache.size, 'failed jobs', fails, firstErr);
  if (!cache.size) throw new Error('no ECMWF runs: ' + firstErr);
  return out;
}

// ---- ECMWF ensemble average (what the chart shows): our own snapshots.
function ensFromLog(days) {
  const snaps = readdirSync(`${LOG}/snap`).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(`${LOG}/snap/${f}`, 'utf8')))
    .filter((s) => s.ecmwf && s.ecmwf.snowIn && s.ecmwf.start).map((s) => ({ at: Date.parse(s.savedAt), t0: Date.parse(s.ecmwf.start + ':00-08:00'), v: s.ecmwf.snowIn }));
  const out = {};
  for (const n of LEADS) {
    out[n] = {};
    for (const d of days) {
      const noon = Date.parse(d + 'T12:00:00-08:00'), target = noon - n * 86400e3;
      const best = snaps.filter((x) => x.at <= target + 3 * 3600e3 && x.at >= target - 3 * 3600e3).sort((a, b) => Math.abs(a.at - target) - Math.abs(b.at - target))[0];
      if (!best) continue;
      let sum = 0, cnt = 0; const d0 = Date.parse(d + 'T00:00:00-08:00');
      for (let k = 0; k < 24; k++) { const v = best.v[Math.round((d0 + k * 3600e3 - best.t0) / 3600e3)]; if (v != null) { sum += v; cnt++; } }
      if (cnt >= 22) out[n][d] = r1(sum);
    }
  }
  return out;
}

// ---- NOAA: our own snapshots. Needs a snapshot near (noon of the day minus N x 24h).
function noaaFromLog(days) {
  const snaps = readdirSync(`${LOG}/snap`).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(`${LOG}/snap/${f}`, 'utf8')))
    .filter((s) => s.noaa && s.noaa.series && s.noaa.series.snowfallAmount).map((s) => ({ at: Date.parse(s.savedAt), s: s.noaa.series.snowfallAmount.values }));
  const hoursOf = (vals) => {
    const m = new Map();
    for (const { validTime, value } of vals) {
      if (value == null) continue;
      const [st, dur] = validTime.split('/'); const h = /PT?(\d+)H/.exec(dur) ? +/PT?(\d+)H/.exec(dur)[1] : (/P(\d+)D/.test(dur) ? 24 * +/P(\d+)D/.exec(dur)[1] : 1);
      const t0 = Date.parse(st);
      for (let k = 0; k < h; k++) m.set(t0 + k * 3600e3, value / h / 25.4);
    }
    return m;
  };
  const out = {};
  for (const n of LEADS) {
    out[n] = {};
    for (const d of days) {
      const noon = Date.parse(d + 'T12:00:00-08:00'), target = noon - n * 86400e3;
      const best = snaps.filter((x) => x.at <= target + 3 * 3600e3 && x.at >= target - 3 * 3600e3).sort((a, b) => Math.abs(a.at - target) - Math.abs(b.at - target))[0];
      if (!best) continue;
      const h = hoursOf(best.s); let sum = 0, cnt = 0;
      for (let k = 0; k < 24; k++) { const v = h.get(Date.parse(d + 'T00:00:00-08:00') + k * 3600e3); if (v != null) { sum += v; cnt++; } }
      if (cnt >= 22) out[n][d] = r1(sum);
    }
  }
  return out;
}

const hit = (p, o) => (p < MIN_IN && o < MIN_IN) || (o >= MIN_IN && Math.abs(p - o) <= TOL * o);
function score(pred, obs, days) {
  const res = {};
  for (const n of LEADS) {
    let k = 0, ok = 0, abs = 0; const rows = [];
    for (const d of days) {
      const p = pred[n] && pred[n][d], o = obs[d];
      if (p == null || o == null || (p < MIN_IN && o < MIN_IN)) continue;
      k++; const good = hit(p, o); if (good) ok++; abs += Math.abs(p - o);
      rows.push({ date: d, predicted: p, measured: o, accurate: good });
    }
    res[n] = { scoredDays: k, accurateDays: ok, pct: k ? Math.round(100 * ok / k) : null, avgMissIn: k ? r1(abs / k) : null, rows };
  }
  return res;
}

// Extra views of the same data: storm-sized totals over 3-day blocks, overall bias, and whether real snow days were caught.
function extras(pred, obs, days) {
  const res = {};
  for (const n of LEADS) {
    const P = (d) => (pred[n] && pred[n][d] != null ? pred[n][d] : null);
    let called = 0, calledOk = 0, bp = 0, bo = 0, kb = 0, okb = 0, tp = 0, to = 0, nd = 0, f2 = 0, f2n = 0, big = 0, bigHit = 0, fa = 0, predBig = 0;
    for (let i = 0; i + 2 < days.length; i += 3) {
      const w = days.slice(i, i + 3), ps = w.map(P), os = w.map((d) => obs[d]);
      if (ps.includes(null) || os.some((v) => v == null)) continue;
      const sp = ps.reduce((a, b) => a + b, 0), so = os.reduce((a, b) => a + b, 0);
      if (sp < 2 && so < 2) continue;
      kb++; bp += sp; bo += so; if (Math.abs(sp - so) <= TOL * so) okb++;
    }
    for (const d of days) {
      const p = P(d), o = obs[d]; if (p == null || o == null) continue;
      nd++; tp += p; to += o;
      if (p >= MIN_IN || o >= MIN_IN) { f2n++; if (o > 0 && p >= 0.5 * o && p <= 2 * o) f2++; }
      if (o >= 3) { big++; if (p >= 2) bigHit++; }
      if (p >= 2) { called++; if (o >= 1) calledOk++; }
      if (p >= 3) { predBig++; if (o < 1) fa++; }
    }
    res[n] = { blocks3: { scored: kb, within30: okb, predictedIn: r1(bp), measuredIn: r1(bo) },
      totals: { days: nd, predictedIn: r1(tp), measuredIn: r1(to) },
      withinFactor2: { scored: f2n, hit: f2 }, calledSnow: { forecastAtLeast2: called, measuredAtLeast1: calledOk }, bigDays: { measuredAtLeast3: big, forecastAtLeast2: bigHit, forecastAtLeast3: predBig, ofThoseMeasuredUnder1: fa } };
  }
  return res;
}
const days = dayList(), errors = [];
let obs = {};
let obsSwe = {};
try { const sn = await snotelDepth(); obs = observed(sn.depth, days); obsSwe = observed(sn.swe, days); } catch (e) { errors.push('observed: ' + e.message); }
let ec = {}, no = {}, en = {};
try { ec = await ecmwfPrev(days); } catch (e) { errors.push('ecmwf: ' + e.message); }
try { no = noaaFromLog(days); } catch (e) { errors.push('noaa: ' + e.message); }
try { en = ensFromLog(days); } catch (e) { errors.push('ensemble: ' + e.message); }
if (!Object.keys(obs).length) { console.error('no measured data, keeping the last result', errors); process.exit(1); }
const out = {
  generatedAt: new Date().toISOString(), windowDays: DAYS,
  rule: { tolerance: TOL, bothUnderIn: MIN_IN, scored: 'days where the forecast or the measured snow is at least 1 in', measured: 'SNOTEL Mt Hood Test Site snow depth gain' },
  observedDays: Object.keys(obs).length, errors,
  ecmwf: score(ec, obs, days), ecmwfAverage: score(en, obs, days), noaa: score(no, obs, days), observed: obs, observedWaterIn: obsSwe,
  more: { ecmwf: extras(ec, obs, days), ecmwfAverage: extras(en, obs, days), noaa: extras(no, obs, days) }, predicted: { ecmwf: ec, ecmwfAverage: en, noaa: no },
};
writeFileSync(`${LOG}/accuracy.json`, JSON.stringify(out, null, 1));
for (const k of ['ecmwf', 'ecmwfAverage', 'noaa']) console.log(k, LEADS.map((n) => `${n}d: ${out[k][n].accurateDays}/${out[k][n].scoredDays}`).join('  '));
console.log('observed days', out.observedDays, errors);
