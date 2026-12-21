// Plain-language 10 day outlook from the ECMWF ensemble (51 members) via Open-Meteo.
// Counts how many members bring snow, big snow, or rain each day, then writes a few sentences.
const CM = 2.54;
const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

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

const sure = (r, days) => Math.max(...days.slice(r.from, r.to + 1).map((d) => (r.c === 'big' ? d.pBig : r.c === 'snow' ? d.pSnow : d.pRain))) >= 0.75;

// "later next week", "this weekend", ... from the start day of a run. Weeks run Monday to Sunday.
function timing(days, i) {
  if (i === 0) return 'today';
  if (i === 1) return 'tomorrow';
  const m0 = (days[0].dow + 6) % 7; // Monday = 0
  const wk = Math.floor((m0 + i) / 7), t = (m0 + i) % 7;
  const part = t <= 1 ? 'early' : t === 2 ? 'midweek' : t <= 4 ? 'later' : 'weekend';
  const w = wk === 0 ? 'this' : wk === 1 ? 'next' : null;
  if (!w) return 'the week after next';
  if (part === 'weekend') return `${w} weekend`;
  if (part === 'midweek') return `midweek ${w === 'this' ? 'this week' : 'next week'}`;
  return `${part} ${w} week`;
}

// The next 5 days are covered by the charts above, so the outlook speaks only to day 6 onward.
const FROM = 5;
function write(days) {
  const rs = runs(days.slice(FROM)).map((r) => Object.assign(r, { from: r.from + FROM, to: r.to + FROM }));
  const snowy = rs.filter((r) => r.c === 'big' || r.c === 'snow');
  const wet = rs.filter((r) => r.c === 'rain' || r.c === 'maybe');
  // The gist, first
  let gist;
  if (!snowy.length) gist = wet.length ? 'Not much snow in the long-term forecast.' : 'No snow in the long-term forecast.';
  else {
    const main = snowy.find((r) => r.c === 'big') || snowy[0];
    gist = `${main.c === 'big' ? 'Significant snow' : 'Snow'} ${sure(main, days) ? 'looks likely' : 'is possible'} ${timing(days, main.from)}.`;
  }
  // The story, in order
  const story = [];
  const conn = ['Then', 'After that', 'Later'];
  let c = 0;
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  rs.forEach((r, k) => {
    const prev = rs[k - 1], span_ = span(days, r), s = sure(r, days);
    const lead = k === 0 ? '' : conn[Math.min(c++, conn.length - 1)] + ' ';
    if (r.c === 'dry') {
      if (k === 0) story.push(r.to === days.length - 1 ? 'It stays dry the whole way.' : `It stays dry through ${dayName(days[r.to], r.to)}.`);
      else story.push(`It dries out again ${span_}.`);
    } else if (r.c === 'rain') story.push(cap(lead + (k ? 'a ' : 'A ').slice(k ? 0 : 0) + 'milder, wetter system brings rain ' + span_ + '.').replace(/^(Then|After that|Later) A /, '$1 a '));
    else if (r.c === 'big' || r.c === 'snow') {
      const cold = prev && (prev.c === 'rain' || prev.c === 'maybe');
      const body = (cold ? 'it turns colder and ' : '') + (s ? `snow is likely ${span_}` : `snow is possible ${span_}`);
      const tail = r.c === 'big' ? (s ? ', and it could add up to a lot' : ', and it could be a big one if it comes together') : '';
      story.push(cap(lead + body + tail + '.'));
    } else story.push(k === 0 ? `Unsettled weather is possible ${span_}.` : cap(lead + `it looks unsettled, with a chance of snow or rain ${span_}.`));
  });
  return [gist, story.slice(0, 5).join(' ')];
}

function summarize(json, nowMs = Date.now()) {
  const h = json.hourly;
  const snowKeys = Object.keys(h).filter((k) => /^snowfall(_member\d+)?$/.test(k) && k !== 'snowfall');
  const precKeys = Object.keys(h).filter((k) => /^precipitation_member\d+$/.test(k));
  if (!snowKeys.length) throw new Error('No ensemble members in the response');
  const dates = [...new Set(h.time.map((t) => t.slice(0, 10)))].slice(0, 10);
  const daily = dates.map((date) => {
    const idx = h.time.map((t, i) => (t.startsWith(date) ? i : -1)).filter((i) => i >= 0);
    const sn = snowKeys.map((k) => idx.reduce((a, i) => a + (h[k][i] || 0), 0) / CM);
    const pr = precKeys.map((k, m) => ({ p: idx.reduce((a, i) => a + (h[k][i] || 0), 0), s: sn[m] || 0 }));
    const n = sn.length;
    return {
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
