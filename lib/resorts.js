// Quick "pulse" for other resorts: SNOTEL (what fell, base, temp) + NOAA grid (wind, next 24 h) -> one hand icon.
// Pure logic, no network. Thresholds are a first draft: shaka/up/meh/down.
const { expand, pickCondition, makeSummary, partOfDay, fmtDay, localMidnight } = require('./conditions');

// thinIn 0 = no thin-base check (Three Creeks sits 1,800 ft below Bachelor's upper mountain, so its depth is not representative).
const RESORTS = [
  { id: 'meadows', name: 'Mt Hood Meadows', lat: 45.33, lon: -121.67, stations: ['651:OR:SNTL'], thinIn: 24, url: 'https://www.skihood.com' },
  { id: 'timberline', name: 'Timberline', lat: 45.331, lon: -121.711, stations: ['651:OR:SNTL'], thinIn: 24, url: 'https://www.timberlinelodge.com' },
  { id: 'skibowl', name: 'Mt Hood Skibowl', lat: 45.30, lon: -121.77, stations: ['655:OR:SNTL'], thinIn: 16, url: 'https://www.skibowl.com' },
  { id: 'bachelor', name: 'Mt Bachelor', lat: 44.0, lon: -121.68, stations: ['815:OR:SNTL'], thinIn: 0, url: 'https://www.mtbachelor.com' },
  { id: 'hoodoo', name: 'Hoodoo', lat: 44.408, lon: -121.871, stations: ['526:OR:SNTL'], thinIn: 20, url: 'https://www.skihoodoo.com' },
  { id: 'baker', name: 'Mt Baker', lat: 48.857, lon: -121.667, stations: ['909:WA:SNTL'], thinIn: 18, url: 'https://www.mtbaker.us' },
];

const cToF = (c) => c * 9 / 5 + 32;
const kmhToMph = (k) => k * 0.621371;
const r1 = (n) => Math.round(n * 10) / 10;

// AWDB hourly -> { ms, v } series (SNOTEL stamps are fixed PST)
function series(json, code, nowMs) {
  const d = Array.isArray(json) && json[0] && Array.isArray(json[0].data) ? json[0].data.find((x) => x.stationElement && x.stationElement.elementCode === code) : null;
  if (!d || !Array.isArray(d.values)) return [];
  return d.values.filter((v) => v.value != null)
    .map((v) => ({ ms: Date.parse(String(v.date).replace(' ', 'T') + ':00-08:00'), v: +v.value }))
    .filter((v) => !isNaN(v.ms) && v.ms <= nowMs + 3600e3).sort((a, b) => a.ms - b.ms);
}
const med3 = (a) => a.map((p, i) => ({ ms: p.ms, v: [a[Math.max(0, i - 1)].v, p.v, a[Math.min(a.length - 1, i + 1)].v].sort((x, y) => x - y)[1] }));
const gain = (s) => s.reduce((t, p, i) => (i && p.v > s[i - 1].v ? t + p.v - s[i - 1].v : t), 0);

// SNOTEL depth gain over the last 24 h (smoothed). Depth is whole inches and settling hides some snow, so this runs low.
function observed(json, nowMs) {
  const sd = med3(series(json, 'SNWD', nowMs)), te = series(json, 'TOBS', nowMs), we = series(json, 'WTEQ', nowMs);
  if (!sd.length && !te.length) return null;
  const since = nowMs - 24 * 3600e3, last = (s) => (s.length ? s[s.length - 1].v : null);
  const w = (s) => s.filter((p) => p.ms >= since - 3600e3);
  return {
    snow24: sd.length ? r1(gain(w(sd))) : null,
    depth: last(sd), tempF: last(te), swe24: we.length ? r1(gain(w(we))) : null,
    at: new Date(Math.max(...[sd, te].map((s) => (s.length ? s[s.length - 1].ms : 0)))).toISOString(),
  };
}

// NOAA grid at the resort's own coordinates: now and next 24 h
function forecast(grid, nowMs) {
  const p = grid && grid.properties;
  if (!p) return null;
  const hr = Math.floor(nowMs / 3600e3) * 3600e3;
  const t = expand(p.temperature, cToF), w = expand(p.windSpeed, kmhToMph), g = expand(p.windGust, kmhToMph);
  const sn = expand(p.snowfallAmount, (mm) => mm / 25.4, true), pop = expand(p.probabilityOfPrecipitation);
  const next = (m, n, f) => { let o = null; for (let h = 0; h < n; h++) { const v = m.get(hr + h * 3600e3); if (v != null) o = o == null ? v : f(o, v); } return o; };
  return {
    tempF: t.get(hr) == null ? null : r1(t.get(hr)), windMph: w.get(hr) == null ? null : Math.round(w.get(hr)),
    gustMph: next(g, 24, Math.max) == null ? null : Math.round(next(g, 24, Math.max)),
    snowNext24: r1([...Array(24).keys()].reduce((a, h) => a + (sn.get(hr + h * 3600e3) || 0), 0)),
    popMax: next(pop, 24, Math.max),
  };
}

// Same sentence as the Meadows page: now to 7 AM tomorrow, from the resort's own NOAA grid.
function summarize(grid, nowMs, tempF) {
  const p = grid && grid.properties;
  if (!p || tempF == null) return null;
  const sn = expand(p.snowfallAmount, (mm) => mm / 25.4, true), q = expand(p.quantitativePrecipitation, (mm) => mm / 25.4, true);
  const g = expand(p.windGust, kmhToMph), w = expand(p.windSpeed, kmhToMph);
  const hr = Math.floor(nowMs / 3600e3) * 3600e3, dawnMs = localMidnight(nowMs) + 31 * 3600e3;
  let snow = 0, liq = 0, peak = 0, peakTs = hr;
  for (let t = hr; t < dawnMs; t += 3600e3) {
    snow += sn.get(t) || 0; liq += q.get(t) || 0;
    const v = Math.max(g.get(t) || 0, w.get(t) || 0);
    if (v > peak) { peak = v; peakTs = t; }
  }
  return makeSummary({ now: { tempF: Math.round(tempF) }, snowToDawn: snow, liquidToDawn: liq, dawnDay: fmtDay(dawnMs, { weekday: 'long' }), peakGust24: peak, gustPart: partOfDay(peakTs) });
}

// shaka > up > meh > down, checked down-first for rain, thin base and wind
function rate(o, f, thinIn) {
  const temp = o && o.tempF != null ? o.tempF : f && f.tempF;
  const snow = o && o.snow24 != null ? o.snow24 : null;
  const wind = f && f.gustMph != null ? f.gustMph : (f && f.windMph);
  if (temp == null && snow == null) return null;
  const rain = temp != null && temp >= 35;
  const thin = o && o.depth != null && o.depth < thinIn;
  if (rain || thin || (wind != null && wind >= 50)) return 'down';
  if (snow != null && snow >= 5 && temp != null && temp <= 30 && (wind == null || wind < 30)) return 'shaka'; // 5 in, a touch under 6, since depth gain reads low
  if ((snow != null && snow >= 2) || (snow == null && f && f.snowNext24 >= 2)) return 'up';
  return 'meh';
}

// Short condition line ("Snow showers", "Cloudy") from NOAA's hourly forecast, as on the Meadows page.
function condition(grid, hourly, nowMs) {
  const per = hourly && hourly.properties && hourly.properties.periods && hourly.properties.periods[0];
  if (!per) return null;
  let snow6 = 0;
  try { const sn = expand(grid.properties.snowfallAmount, (mm) => mm / 25.4, true), hr = Math.floor(nowMs / 3600e3) * 3600e3; for (let t = hr; t < hr + 6 * 3600e3; t += 3600e3) snow6 += sn.get(t) || 0; } catch (e) { /* no grid */ }
  return pickCondition(per.shortForecast, snow6);
}

function pulse(resort, obsJson, grid, nowMs = Date.now(), hourly = null) {
  let o = null, f = null;
  try { o = obsJson ? observed(obsJson, nowMs) : null; } catch (e) { o = null; }
  try { f = grid ? forecast(grid, nowMs) : null; } catch (e) { f = null; }
  return { id: resort.id, name: resort.name, url: resort.url, showBase: resort.thinIn > 0, icon: rate(o, f, resort.thinIn), observed: o, forecast: f,
    cond: (() => { try { return condition(grid, hourly, nowMs); } catch (e) { return null; } })(),
    forecastIssued: grid && grid.properties && grid.properties.updateTime || null,
    summary: (() => { try { return summarize(grid, nowMs, o && o.tempF != null ? o.tempF : f && f.tempF); } catch (e) { return null; } })() };
}

module.exports = { RESORTS, pulse, rate, observed, forecast };
