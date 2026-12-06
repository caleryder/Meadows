// Reads the latest hourly row from NWAC's Mt. Hood Meadows station page (server rendered HTML table).
// Wind is measured at the Blue station (6,540 ft). Temperature and snow are at the base (5,380 ft).
const dec = (s) => s.replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&');
const text = (h) => dec(h.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '|')).split('|').map((x) => x.trim()).filter(Boolean);

function parseNwac(html, nowMs = Date.now()) {
  const trs = html.match(/<tr[\s\S]*?<\/tr>/g) || [];
  if (trs.length < 2) return null;
  const heads = (trs[0].match(/<th[\s\S]*?<\/th>/g) || []).map((th) => { const p = text(th); return p.length ? p[0] + '@' + p[p.length - 1] : ''; });
  const idx = (k) => heads.indexOf(k);
  const iT = idx('Time (PST)@Time (PST)') >= 0 ? idx('Time (PST)@Time (PST)') : 0;
  const col = { spd: idx("Spd@6540'"), gust: idx("Gust@6540'"), dir: heads.lastIndexOf("Dir@6540'"), tempBase: idx("Temp@5380'"), pcp1: idx("Pcp1@5380'") };
  if (col.spd < 0 || col.gust < 0) return null;
  const rows = trs.slice(1).map((tr) => (tr.match(/<td[\s\S]*?<\/td>/g) || []).map((td) => text(td).join('')));
  // Hourly precipitation at the base over the last 6 rows (newest first). Needs most of the hours present.
  const p6 = col.pcp1 >= 0 ? rows.slice(0, 6).map((c) => parseFloat(c[col.pcp1])).filter((v) => !isNaN(v)) : [];
  const precip6 = p6.length >= 5 ? Math.round(p6.reduce((a, b) => a + b, 0) * 100) / 100 : null;
  for (const c of rows) {
    const spd = parseFloat(c[col.spd]), gust = parseFloat(c[col.gust]);
    const m = /(\d\d)\/(\d\d) (\d\d):(\d\d)/.exec(c[iT] || '');
    if (!m || isNaN(spd) || isNaN(gust)) continue;
    // Times are fixed PST. Pick the year so the stamp is not in the future.
    const y = new Date(nowMs).getUTCFullYear();
    let ms = Date.parse(`${y}-${m[1]}-${m[2]}T${m[3]}:${m[4]}:00-08:00`);
    if (ms > nowMs + 36 * 3600e3) ms = Date.parse(`${y - 1}-${m[1]}-${m[2]}T${m[3]}:${m[4]}:00-08:00`);
    const tb = parseFloat(c[col.tempBase]);
    return { windMph: spd, gustMph: gust, dir: col.dir >= 0 ? c[col.dir] : null, tempBaseF: isNaN(tb) ? null : tb, precip6, at: new Date(ms).toISOString() };
  }
  return null;
}
module.exports = { parseNwac };
