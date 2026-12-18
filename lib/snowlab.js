// Hourly snow likelihood for the base area from the ECMWF ensemble (51 members) via Open-Meteo.
// For each hour: how many members are wet, how many of those are snow, plus temperature and amounts.
const CM = 2.54;
const cToF = (c) => c * 9 / 5 + 32;
const r2 = (v) => Math.round(v * 100) / 100;
const r0 = (v) => Math.round(v);
const keys = (h, name) => Object.keys(h).filter((k) => new RegExp('^' + name + '_member\\d+$').test(k));
function q(sorted, p) { const i = (sorted.length - 1) * p, a = Math.floor(i), b = Math.ceil(i); return sorted[a] + (sorted[b] - sorted[a]) * (i - a); }

function summarize(json, hours = 120) {
  const h = json.hourly;
  const T = keys(h, 'temperature_2m'), S = keys(h, 'snowfall'), P = keys(h, 'precipitation');
  if (!T.length || !S.length || !P.length) throw new Error('Missing ensemble members in the response');
  const n = Math.min(hours, h.time.length);
  const out = { start: h.time[0], members: S.length, pSnow: [], pWet: [], snowGivenWet: [], tempF: [], t10: [], t90: [], snowIn: [], liquidIn: [] };
  for (let i = 0; i < n; i++) {
    let wet = 0, snow = 0, sn = 0, pr = 0;
    for (let m = 0; m < S.length; m++) {
      const p = h[P[m]] ? h[P[m]][i] || 0 : 0, s = h[S[m]][i] || 0;
      if (p >= 0.1) { wet++; if (s >= 0.05) snow++; }
      sn += s; pr += p;
    }
    const t = T.map((k) => cToF(h[k][i])).sort((a, b) => a - b);
    out.pWet.push(r2(wet / S.length));
    out.pSnow.push(r2(snow / S.length));
    out.snowGivenWet.push(wet ? r2(snow / wet) : null);
    out.tempF.push(r0(q(t, 0.5))); out.t10.push(r0(q(t, 0.1))); out.t90.push(r0(q(t, 0.9)));
    out.snowIn.push(r2(sn / S.length / CM));
    out.liquidIn.push(r2(pr / S.length / 25.4));
  }
  return out;
}
module.exports = { summarize };
