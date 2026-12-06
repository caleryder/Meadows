// Plain-language 10 day outlook from the ECMWF ensemble (51 members) via Open-Meteo.
// Counts how many members bring snow, big snow, or rain each day, then writes a few sentences.
const CM = 2.54;
const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const pct = (arr, q) => { const a = arr.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.max(0, Math.round(q * (a.length - 1))))]; };
const N = (t) => '[[' + t + ']]'; // marks a number the page makes tappable

function classify(days) {
  return days.map((d) => {
    let c = 'dry';
    if (d.pBig >= 0.35) c = 'big';
    else if (d.pSnow >= 0.5) c = 'snow';
    else if (d.pRain >= 0.5) c = 'rain';
    else if (d.pSnow >= 0.25 || d.pRain >= 0.3) c = 'maybe';
    return Object.assign({ c }, d);
  });
}

function dayName(d, i) {
  if (i === 0) return 'today';
  if (i === 1) return 'tomorrow';
  const wd = WD[d.dow];
  return i >= 7 ? 'next ' + wd : wd;
}

// Groups consecutive days of the same class into runs {c, from, to}
function runs(days) {
  const out = [];
  days.forEach((d, i) => {
    const last = out[out.length - 1];
    if (last && last.c === d.c) last.to = i; else out.push({ c: d.c, from: i, to: i });
  });
  return out;
}

function span(days, r) {
  const a = dayName(days[r.from], r.from), b = dayName(days[r.to], r.to);
  return r.from === r.to ? a : `${a} through ${b}`;
}

function temps(days, r) {
  const sl = days.slice(r.from, r.to + 1);
  const hi = sl.map((d) => d.hi), lo = sl.map((d) => d.lo);
  const rng = (a, u) => { const x = Math.round(Math.min(...a)), y = Math.round(Math.max(...a)); return x === y ? `near ${x}${u}` : `${x} to ${y}${u}`; };
  return N(`highs ${rng(hi, '°F')}, lows ${rng(lo, '°F')}`);
}

function totals(days, r) {
  const sl = days.slice(r.from, r.to + 1);
  const per = sl[0].sn.map((_, m) => sl.reduce((a, d) => a + d.sn[m], 0));
  const lo = Math.round(pct(per, 0.25)), hi = Math.round(pct(per, 0.75));
  if (hi < 1) return N('under 1 in');
  return lo === hi ? N(`about ${hi} in`) : N(`about ${lo} to ${hi} in`);
}

function write(days) {
  const rs = runs(days);
  const lines = [];
  const active = rs.filter((r) => r.c !== 'dry');
  if (!active.length) return ['No snow in the outlook, ' + temps(days, { from: 0, to: days.length - 1 }) + '.'];
  const first = rs[0];
  if (first.c === 'dry') lines.push((first.to === days.length - 1 ? 'Dry through the outlook' : `Dry through ${dayName(days[first.to], first.to)}`) + ', ' + temps(days, first) + '.');
  for (const r of active) {
    const when = span(days, r);
    const slice = days.slice(r.from, r.to + 1);
    const agree = Math.max(...slice.map((d) => (r.c === 'big' ? d.pBig : r.c === 'snow' ? d.pSnow : d.pRain)));
    const sure = agree >= 0.75;
    if (r.c === 'big') lines.push((sure ? `Significant snow looks likely ${when}` : `Significant snow is possible ${when}, but the models disagree`) + ', ' + totals(days, r) + '.');
    else if (r.c === 'snow') lines.push((sure ? `Snow is likely ${when}` : `Some snow is possible ${when}`) + ', ' + totals(days, r) + '.');
    else if (r.c === 'rain') lines.push(`Rain is likely ${when}, ` + temps(days, r) + '.');
    else lines.push(`A chance of snow or rain ${when}.`);
    const nxt = rs[rs.indexOf(r) + 1];
    if (nxt && nxt.c === 'dry' && lines.length < 6) lines.push((nxt.to === days.length - 1 ? 'Dry after that' : `Dry ${span(days, nxt)}`) + ', ' + temps(days, nxt) + '.');
  }
  return lines.slice(0, 6);
}

function summarize(json, nowMs = Date.now()) {
  const h = json.hourly;
  const snowKeys = Object.keys(h).filter((k) => /^snowfall(_member\d+)?$/.test(k) && k !== 'snowfall');
  const tKeys = Object.keys(h).filter((k) => /^temperature_2m_member\d+$/.test(k));
  const precKeys = Object.keys(h).filter((k) => /^precipitation_member\d+$/.test(k));
  if (!snowKeys.length) throw new Error('No ensemble members in the response');
  const dates = [...new Set(h.time.map((t) => t.slice(0, 10)))].slice(0, 10);
  const daily = dates.map((date) => {
    const idx = h.time.map((t, i) => (t.startsWith(date) ? i : -1)).filter((i) => i >= 0);
    const sn = snowKeys.map((k) => idx.reduce((a, i) => a + (h[k][i] || 0), 0) / CM);
    const pr = precKeys.map((k, m) => ({ p: idx.reduce((a, i) => a + (h[k][i] || 0), 0), s: sn[m] || 0 }));
    const n = sn.length;
    const F = (c) => c * 9 / 5 + 32;
    const hiM = tKeys.map((k) => F(Math.max(...idx.map((i) => h[k][i])))), loM = tKeys.map((k) => F(Math.min(...idx.map((i) => h[k][i]))));
    return {
      sn, hi: tKeys.length ? pct(hiM, 0.5) : 0, lo: tKeys.length ? pct(loM, 0.5) : 0,
      date,
      dow: new Date(date + 'T12:00:00Z').getUTCDay(),
      pSnow: sn.filter((v) => v >= 1).length / n,
      pBig: sn.filter((v) => v >= 6).length / n,
      pRain: precKeys.length ? pr.filter((x) => x.p >= 5 && x.s < 1).length / precKeys.length : 0,
    };
  });
  const days = classify(daily);
  return { members: snowKeys.length, days: days.map((d) => ({ date: d.date, c: d.c })), lines: write(days) };
}

module.exports = { summarize, write, classify };
