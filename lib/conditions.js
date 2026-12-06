// Pure data logic: turns raw NWS + SNOTEL responses into the JSON the page draws.
// No network calls in here, so it can be tested with fixtures.

const TZ = 'America/Los_Angeles';
const LAPSE_F_PER_FT = 3.5 / 1000; // rough air temperature drop per foot of elevation

const cToF = (c) => c * 9 / 5 + 32;
const kmhToMph = (k) => k * 0.621371;
const mmToIn = (mm) => mm / 25.4;
const r1 = (n) => Math.round(n * 10) / 10;
const r0 = (n) => Math.round(n);

function tzParts(ms) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
  const o = {};
  for (const p of f.formatToParts(ms)) o[p.type] = +p.value;
  return o;
}
function tzOffsetMs(ms) {
  const o = tzParts(ms);
  return Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute, o.second) - Math.floor(ms / 1000) * 1000;
}
function localMidnight(ms) {
  const o = tzParts(ms);
  const guess = Date.UTC(o.year, o.month - 1, o.day);
  const first = guess - tzOffsetMs(guess);
  return guess - tzOffsetMs(first);
}
const fmtDay = (ms, opts) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...opts }).format(ms);

// "2026-12-02T12:00:00+00:00/PT3H" or "/P1DT6H" -> { start, hours }
function parseValidTime(vt) {
  const [s, d] = vt.split('/');
  const m = /P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/.exec(d) || [];
  const hours = (+m[1] || 0) * 24 + (+m[2] || 0) || 1;
  return { start: Date.parse(s), hours };
}

// Expand a gridData series to a Map of hour-start-ms -> value.
// amount=true: the value is a total over the interval, so split it evenly per hour.
function expand(series, conv = (x) => x, amount = false) {
  const map = new Map();
  if (!series || !Array.isArray(series.values)) return map;
  for (const { validTime, value } of series.values) {
    if (value == null) continue;
    const { start, hours } = parseValidTime(validTime);
    const v = conv(value);
    for (let h = 0; h < hours; h++) map.set(start + h * 3600e3, amount ? v / hours : v);
  }
  return map;
}

function windChillF(tF, mph) {
  if (tF > 50 || mph < 3) return tF;
  return 35.74 + 0.6215 * tF - 35.75 * Math.pow(mph, 0.16) + 0.4275 * tF * Math.pow(mph, 0.16);
}

function partOfDay(ms) {
  const h = tzParts(ms).hour;
  if (h < 5) return 'overnight';
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  if (h < 21) return 'evening';
  return 'overnight';
}

function pickCondition(short, snowNext6) {
  const s = (short || '').toLowerCase();
  let kind = 'cloud';
  if (/snow|flurr|blizzard|wintry/.test(s) || snowNext6 > 0.1) kind = 'snow';
  else if (/rain|shower|drizzle|thunder|storm/.test(s)) kind = 'rain';
  else if (/sunny|clear|fair/.test(s)) kind = 'sun';
  return { text: short || 'Conditions unavailable', kind };
}

function makeSummary(d) {
  const t = d.now.tempF;
  const adj = t <= 15 ? 'Frigid' : t <= 28 ? 'Cold' : t <= 36 ? 'Chilly' : t <= 50 ? 'Cool' : 'Mild';
  const wet = d.snowToDawn >= 0.5 ? 'with snow building' : d.snowToDawn > 0 ? 'with light snow' : d.liquidToDawn >= 0.05 ? 'with rain' : 'and mostly dry';
  const dawn = d.dawnDay;
  const parts = [`${adj} ${t}°F start ${wet}`];
  if (d.snowToDawn >= 0.5) parts[0] += `, about ${r0(d.snowToDawn)} inch${r0(d.snowToDawn) === 1 ? '' : 'es'} by ${dawn}'s first light`;
  parts.push(`and gusts up to ${r0(d.peakGust24)} mph in the ${d.gustPart}`);
  return parts.join(', ').replace(', and', ', and') + '.';
}

/**
 * grid:    NWS /gridpoints/... JSON
 * hourly:  NWS /gridpoints/.../forecast/hourly JSON (for the short forecast text), or null
 * snotel:  parsed AWDB JSON array, or null
 */
function compute({ grid, hourly, snotel, nowMs = Date.now(), baseElevFt = 5380, station = '' }) {
  const p = grid.properties;
  const gridElevFt = p.elevation && p.elevation.value != null ? p.elevation.value * 3.28084 : baseElevFt;
  const adjF = (gridElevFt - baseElevFt) * LAPSE_F_PER_FT;

  const T = expand(p.temperature, (c) => cToF(c) + adjF);
  const AT = expand(p.apparentTemperature, (c) => cToF(c) + adjF);
  const WS = expand(p.windSpeed, kmhToMph);
  const WG = expand(p.windGust, kmhToMph);
  const POP = expand(p.probabilityOfPrecipitation);
  const SN = expand(p.snowfallAmount, mmToIn, true);
  const QPF = expand(p.quantitativePrecipitation, mmToIn, true);

  const start = localMidnight(nowMs);
  const N = 72;
  const hours = [];
  let lastT = null, lastWs = 0, lastWg = 0, lastP = 0;
  for (let h = 0; h <= N; h++) {
    const ts = start + h * 3600e3;
    const t = T.has(ts) ? T.get(ts) : null;
    const ws = WS.has(ts) ? WS.get(ts) : null;
    const wg = WG.has(ts) ? WG.get(ts) : null;
    const pp = POP.has(ts) ? POP.get(ts) : null;
    if (t != null) lastT = t; if (ws != null) lastWs = ws; if (wg != null) lastWg = wg; if (pp != null) lastP = pp;
    hours.push({
      ts,
      tempF: t != null ? t : lastT,
      feelsF: AT.has(ts) ? AT.get(ts) : (t != null ? windChillF(t, ws != null ? ws : lastWs) : lastT),
      windMph: ws != null ? ws : lastWs,
      gustMph: Math.max(wg != null ? wg : lastWg, ws != null ? ws : lastWs),
      pop: pp != null ? pp : lastP,
      snowIn: SN.get(ts) || 0,
      liquidIn: QPF.get(ts) || 0,
    });
  }
  // Early hours of today may predate the grid. Back-fill from the first known value.
  const firstKnown = hours.find((x) => x.tempF != null);
  if (!firstKnown) throw new Error('No temperature data in the grid forecast');
  for (const x of hours) if (x.tempF == null) { x.tempF = firstKnown.tempF; x.feelsF = x.feelsF == null ? firstKnown.feelsF : x.feelsF; }

  const periods = [];
  for (let i = 0; i < 9; i++) {
    const slice = hours.slice(i * 8, i * 8 + 8);
    periods.push({
      inches: r1(slice.reduce((a, b) => a + b.snowIn, 0)),
      pop: r0(Math.max(...slice.map((x) => x.pop))),
    });
  }

  const nowIdx = Math.min(N, Math.max(0, Math.floor((nowMs - start) / 3600e3)));
  const nowH = hours[nowIdx];
  const dawnMs = start + 24 * 3600e3 + 7 * 3600e3; // 7 AM tomorrow
  const toDawn = hours.filter((x) => x.ts >= nowMs - 3600e3 && x.ts < dawnMs);
  const next24 = hours.filter((x) => x.ts >= nowMs - 3600e3 && x.ts < nowMs + 24 * 3600e3);
  const peakG = next24.reduce((a, b) => (b.gustMph > a.gustMph ? b : a), next24[0] || nowH);
  const snowNext6 = hours.slice(nowIdx, nowIdx + 6).reduce((a, b) => a + b.snowIn, 0);
  const shortFc = hourly && hourly.properties && hourly.properties.periods && hourly.properties.periods[0]
    ? hourly.properties.periods[0].shortForecast : '';

  const now = {
    tempF: r0(nowH.tempF), windMph: r0(nowH.windMph), gustMph: r0(nowH.gustMph), feelsF: r0(nowH.feelsF),
    cond: pickCondition(shortFc, snowNext6),
  };

  const temps = hours.map((x) => x.tempF);
  const liquid72 = hours.slice(0, N).reduce((a, b) => a + b.liquidIn, 0);
  const stats = {
    highF: r0(Math.max(...temps)), lowF: r0(Math.min(...temps)),
    peakPop: r0(Math.max(...hours.map((x) => x.pop))),
    peakGust: r0(Math.max(...hours.map((x) => x.gustMph))),
    liquid72: r1(liquid72),
  };

  // Observed (SNOTEL)
  let observed = null;
  try { observed = parseSnotel(snotel, nowMs); } catch (e) { observed = null; }

  // Forecast vs observed. Temp now; liquid precip over the last 6 hours.
  const compare = { temp: null, precip: null, wind: null };
  if (observed && observed.tempF != null) {
    const d = r0(nowH.tempF) - r0(observed.tempF);
    compare.temp = { forecast: r0(nowH.tempF), observed: r0(observed.tempF), diff: d, close: Math.abs(d) <= 3 };
  }
  if (observed && observed.precip6 != null) {
    const f6 = hours.slice(Math.max(0, nowIdx - 6), nowIdx).reduce((a, b) => a + b.liquidIn, 0);
    const d = r1(f6 - observed.precip6);
    compare.precip = { forecast: r1(f6), observed: r1(observed.precip6), diff: d, close: Math.abs(d) <= 0.1 };
  }

  const dayLabels = [0, 1, 2].map((i) => fmtDay(start + i * 24 * 3600e3 + 12 * 3600e3, { weekday: 'short' }));
  const summary = makeSummary({
    now,
    snowToDawn: toDawn.reduce((a, b) => a + b.snowIn, 0),
    liquidToDawn: toDawn.reduce((a, b) => a + b.liquidIn, 0),
    dawnDay: fmtDay(dawnMs, { weekday: 'long' }),
    peakGust24: peakG.gustMph,
    gustPart: partOfDay(peakG.ts),
  });

  return {
    fetchedAt: new Date(nowMs).toISOString(),
    forecastIssued: p.updateTime || null,
    observedAt: observed ? observed.at : null,
    station,
    dateLabel: fmtDay(nowMs, { month: 'short', day: 'numeric' }),
    dayLabels,
    start: new Date(start).toISOString(),
    now, summary, stats, compare, periods,
    hours: hours.map((x) => ({ tempF: r1(x.tempF), feelsF: r1(x.feelsF), windMph: r1(x.windMph), gustMph: r1(x.gustMph), pop: r0(x.pop) })),
  };
}

// AWDB: [{ stationTriplet, data: [{ stationElement: { elementCode }, values: [{ date, value }] }] }]
// SNOTEL timestamps are in fixed PST (UTC-8, no daylight saving).
function parseSnotel(json, nowMs) {
  if (!Array.isArray(json) || !json[0] || !Array.isArray(json[0].data)) return null;
  const series = (code) => {
    const s = json[0].data.find((d) => d.stationElement && d.stationElement.elementCode === code);
    if (!s || !Array.isArray(s.values)) return [];
    return s.values
      .filter((v) => v.value != null)
      .map((v) => ({ ms: Date.parse(String(v.date).replace(' ', 'T') + ':00-08:00'), v: +v.value }))
      .filter((v) => !isNaN(v.ms) && v.ms <= nowMs + 3600e3)
      .sort((a, b) => a.ms - b.ms);
  };
  const tobs = series('TOBS');
  const prec = series('PREC');
  if (!tobs.length && !prec.length) return null;
  const lastT = tobs[tobs.length - 1];
  let precip6 = null, at = lastT ? lastT.ms : null;
  if (prec.length) {
    const last = prec[prec.length - 1];
    const ref = prec.filter((x) => x.ms <= last.ms - 6 * 3600e3).pop();
    if (ref && last.v >= ref.v) precip6 = last.v - ref.v;
    at = Math.max(at || 0, last.ms);
  }
  return { tempF: lastT ? lastT.v : null, precip6, at: at ? new Date(at).toISOString() : null };
}

module.exports = { compute, parseSnotel, localMidnight, expand, parseValidTime };
