/* Live data: fetches /api/conditions and draws the numbers, charts and table. */
(function () {
  var K = 1.5, H = 120 * K, W = 340, COL = W / 5;
  var ICON = __ICONS__;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function nice(max, steps) { for (var i = 0; i < steps.length; i++) if (steps[i] * 4 >= max) return steps[i]; return Math.ceil(max / 4 / 10) * 10; }
  function fmt(n) { return (Math.round(n * 10) / 10).toString(); }
  function tm(iso) { return iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' }) : 'n/a'; }

  function smooth(pts) {
    if (pts.length < 2) return pts.length ? 'M' + pts[0][0] + ',' + pts[0][1] : '';
    var n = pts.length, d = 'M' + pts[0][0].toFixed(1) + ',' + pts[0][1].toFixed(1);
    for (var i = 0; i < n - 1; i++) {
      var p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || pts[i + 1];
      var c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
      var c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
      d += ' C' + c1x.toFixed(1) + ',' + c1y.toFixed(1) + ' ' + c2x.toFixed(1) + ',' + c2y.toFixed(1) + ' ' + p2[0].toFixed(1) + ',' + p2[1].toFixed(1);
    }
    return d;
  }
  function grid(ticks) {
    var s = '<rect class="today" x="0" y="0" width="' + COL.toFixed(2) + '" height="' + H + '"/>';
    ticks.forEach(function (t) { var y = t[0] * K; if (y < H) s += '<line class="hl" x1="0" y1="' + y.toFixed(1) + '" x2="' + W + '" y2="' + y.toFixed(1) + '"/>'; });
    [1, 2, 3, 4].map(function (k) { return k * COL; }).forEach(function (x) { s += '<line class="vl" x1="' + x.toFixed(2) + '" y1="0" x2="' + x.toFixed(2) + '" y2="' + H + '"/>'; });
    [0.5, 1.5, 2.5, 3.5, 4.5].map(function (k) { return k * COL; }).forEach(function (x) { s += '<line class="vl tk" x1="' + x.toFixed(2) + '" y1="' + (H - 6) + '" x2="' + x.toFixed(2) + '" y2="' + H + '"/>'; });
    return s + '<line class="base" x1="0" y1="' + H + '" x2="' + W + '" y2="' + H + '"/>';
  }
  function axis() {
    var items = [[0, 'AM', 'l']]; for (var k = 0; k < 5; k++) { items.push([(k + 0.5) * 20, 'PM', '']); items.push([(k + 1) * 20, 'AM', k === 4 ? 'r' : '']); }
    return '<div class="axis" aria-hidden="true">' + items.map(function (it) {
      return '<span class="t ' + it[2] + '" style="left:' + it[0].toFixed(3) + '%">' + (it[1] === 'PM' ? ICON.sun : ICON.moon) + '</span>';
    }).join('') + '</div>';
  }
  function days(labels) {
    var pos = [[10, ' today-l'], [30, ''], [50, ''], [70, ''], [90, '']];
    return '<div class="days" aria-hidden="true">' + pos.map(function (p, i) { return '<span class="d' + p[1] + '" style="left:' + p[0].toFixed(3) + '%">' + esc(labels[i]) + '</span>'; }).join('') + '</div>';
  }
  function ylabs(ticks) {
    var s = '';
    ticks.forEach(function (t) {
      var pct = (t[0] * K + 10) / (H + 20) * 100;
      if (t[1]) s += '<span class="yl2 L" style="top:' + pct.toFixed(2) + '%">' + t[1] + '</span>';
      if (t[2]) s += '<span class="yl2 R" style="top:' + pct.toFixed(2) + '%">' + t[2] + '</span>';
    });
    return s;
  }
  function sw(c) { return '<svg viewBox="0 0 16 10" aria-hidden="true"><line class="' + c + '" x1="0" y1="5" x2="16" y2="5"/></svg>'; }
  function dot(c) { return '<svg viewBox="0 0 10 10" aria-hidden="true"><circle class="' + c + '" cx="5" cy="5" r="4.5"/></svg>'; }
  var VB = 'viewBox="0 -10 340 ' + (H + 20) + '"';
  function block(title, legend, stats, svg, ticks, labels, extra, cls) {
    return '<div class="chart-block' + (cls || '') + '"><div class="chart-title"><h3>' + title + '</h3><button type="button" class="src-l src-t" data-k="' + ({ 'Temperature (\u00b0F)': 'Temp-5', 'Snow and precipitation': 'Precip-5', 'Wind (mph)': 'Wind-5' }[title] || '') + '">NOAA</button></div><div class="stats">' +
      stats.map(function (s) { return '<div class="stat"><div class="num">' + s[0] + '</div><div class="cap">' + s[1] + '</div></div>'; }).join('') +
      '</div><div class="legend">' + legend + '</div>' + days(labels) + '<div class="plot">' + ylabs(ticks) + svg + '</div>' + axis() + (extra || '') + '</div>';
  }
  // x for hour i of 120 (0 = first midnight, 120 = last midnight)
  function hx(i) { return i / 120 * W; }
  function every3(hours, f) { var out = []; for (var i = 0; i <= 120; i += 3) { var v = f(hours[i]); if (v != null) out.push([hx(i), v]); } return out; }

  function tempChart(d) {
    var all = []; d.hours.forEach(function (h) { if (h.tempF != null) all.push(h.tempF); if (h.feelsF != null) all.push(h.feelsF); });
    var mn = Math.min.apply(null, all) - 2, mxT = Math.max.apply(null, all) + 2, ts = (mxT - mn) > 45 ? 10 : 5;
    var lo = Math.floor(mn / ts) * ts, hi = Math.ceil(mxT / ts) * ts;
    var y = function (t) { return K * 120 * (hi - t) / (hi - lo); };
    var ticks = []; for (var t = hi; t >= lo; t -= ts) ticks.push([y(t) / K, t + "°", null]);
    ticks = ticks.filter(function (x) { return x[0] > 1 && x[0] < 119; });
    var air = every3(d.hours, function (h) { return h.tempF == null ? null : y(h.tempF); }), feel = every3(d.hours, function (h) { return h.feelsF == null ? null : y(h.feelsF); });
    var frz = (32 <= hi && 32 >= lo) ? '<line class="frz" x1="0" y1="' + y(32).toFixed(1) + '" x2="' + W + '" y2="' + y(32).toFixed(1) + '"/>' : '';
    var svg = '<svg class="chart" ' + VB + ' role="img" aria-label="Temperature for the next five days with air temperature, feels-like, and a dotted 32 degree freezing line">' +
      grid(ticks) + frz + '<path class="ln-ink2" d="' + smooth(feel) + '"/><path class="ln-ink" d="' + smooth(air) + '"/></svg>';
    return block('Temperature (°F)', '<span>' + sw('ln-ink') + 'Air temp</span><span>' + sw('ln-ink2') + 'Feels like</span>',
      [[d.stats.highF + '°', 'High'], [d.stats.lowF + '°', 'Low']], svg, ticks, d.dayLabels);
  }
  function snowChart(d) {
    var N = 15, SLOT = W / N, BW = 13;
    var mx = Math.max.apply(null, d.periods.map(function (p) { return p.inches; }));
    var step = nice(mx, [1, 2, 2.5, 5, 10, 20, 25, 50]), top = step * 4;
    var ticks = [0, 1, 2, 3, 4].map(function (i) { var v = step * i; return [120 - 30 * i, fmt(v), (i * 25) + '%']; });
    var bars = d.periods.map(function (p, i) {
      var h = 120 * p.inches / top;
      return '<rect class="' + (i < 3 ? 'bar-acc' : 'bar') + '" x="' + (i * SLOT + (SLOT - BW) / 2).toFixed(1) + '" y="' + (K * (120 - h)).toFixed(1) + '" width="' + BW + '" height="' + (K * h).toFixed(1) + '"/>';
    }).join('');
    var line = [];
    d.periods.forEach(function (p, i) { if (p.pop != null) line.push([(i + 0.5) * SLOT, K * (120 - 1.2 * p.pop)]); });
    if (line.length) {
      if (d.periods[0].pop != null) line.unshift([0, line[0][1]]);
      if (d.periods[d.periods.length - 1].pop != null) line.push([W, line[line.length - 1][1]]);
    }
    var svg = '<svg class="chart" ' + VB + ' role="img" aria-label="Snowfall bars in inches per eight hour period with a dashed chance of precipitation line">' + grid(ticks) + bars + '<path class="ln-dash" d="' + smooth(line) + '"/></svg>';
    return block('Snow and precipitation', '<span>' + dot('d-grey') + 'Snowfall per period (in)</span><span>' + sw('ln-dash') + 'Chance of precip (%)</span>',
      [[d.stats.peakPop + '%', 'Peak chance']], svg, ticks, d.dayLabels,
      '', ' rg');
  }
  function windChart(d) {
    var mx = Math.max.apply(null, d.hours.map(function (h) { return h.gustMph || 0; }));
    var step = nice(mx, [10, 15, 20, 25, 30, 50]), top = step * 4;
    var ticks = [0, 1, 2, 3, 4].map(function (i) { return [120 - 30 * i, fmt(step * i), null]; });
    var y = function (m) { return K * 120 * (1 - m / top); };
    var sus = every3(d.hours, function (h) { return h.windMph == null ? null : y(h.windMph); }), gust = every3(d.hours, function (h) { return h.gustMph == null ? null : y(h.gustMph); });
    var svg = '<svg class="chart" ' + VB + ' role="img" aria-label="Wind for the next five days with sustained speed and dashed gusts">' + grid(ticks) + '<path class="ln-dash2" d="' + smooth(gust) + '"/><path class="ln-ink" d="' + smooth(sus) + '"/></svg>';
    return block('Wind (mph)', '<span>' + sw('ln-ink') + 'Sustained</span><span>' + sw('ln-dash2') + 'Gusts</span>', [[String(d.stats.peakGust), 'Peak gust']], svg, ticks, d.dayLabels);
  }
  function srcA(o) { return o && o.source === 'nwac' ? ' data-s="nwac"' : ''; }
  function cmpRows(d) {
    var c = d.compare, r = '<div class="th">Metric</div><div class="th">Forecast</div><div class="th">Observed</div><div class="th">Match</div>';
    if (c.temp) r += '<div class="m">Temp</div><div>' + c.temp.forecast + '°F</div><div' + srcA(c.temp) + '>' + c.temp.observed + '°F</div><div class="match' + (c.temp.close ? '' : ' miss') + '">' + (c.temp.close ? ICON.chk + 'Close' : ICON.warn + 'Off ' + Math.abs(c.temp.diff) + '°F') + '</div>';
    else r += '<div class="m">Temp</div><div>' + d.now.tempF + '°F</div><div class="na">n/a</div><div><span class="pill">No reading</span></div>';
    var nx = c.precipNext6 != null ? fmt(c.precipNext6) + ' in' : '<span class="na">n/a</span>';
    if (c.precip && c.precip.close != null) r += '<div class="m">Precip</div><div>' + fmt(c.precip.forecast) + ' in</div><div' + srcA(c.precip) + '>' + fmt(c.precip.observed) + ' in</div><div class="match' + (c.precip.close ? '' : ' miss') + '">' + (c.precip.close ? ICON.chk + 'Close' : ICON.warn + 'Off ' + fmt(Math.abs(c.precip.diff)) + ' in') + '</div>';
    else if (c.precip) r += '<div class="m">Precip</div><div>' + nx + '</div><div' + srcA(c.precip) + '>' + fmt(c.precip.observed) + ' in</div><div><span class="pill">No past forecast</span></div>';
    else r += '<div class="m">Precip</div><div>' + nx + '</div><div class="na">n/a</div><div><span class="pill">No reading</span></div>';
    if (c.wind) r += '<div class="m">Wind</div><div>' + c.wind.forecast + ' mph</div><div>' + c.wind.observed + ' mph</div><div class="match' + (c.wind.close ? '' : ' miss') + '">' + (c.wind.close ? ICON.chk + 'Close' : ICON.warn + 'Off ' + Math.abs(c.wind.diff) + ' mph') + '</div>';
    else r += '<div class="m">Wind</div><div>' + d.now.windMph + ' mph</div><div class="na">n/a</div><div><span class="pill">No reading</span></div>';
    return r;
  }
  function render(d) {
    $('sum-h').textContent = 'Summary for ' + d.dateLabel;
    $('sum-p').textContent = d.summary;
    $('now-temp').textContent = d.now.tempF + '°F';
    $('now-cond').innerHTML = '<span class="wx">' + ICON[d.now.cond.kind] + '</span>' + esc(d.now.cond.text);
    $('f-wind').textContent = d.now.windMph + ' mph';
    $('f-gust').textContent = d.now.gustMph + ' mph';
    $('f-feel').textContent = d.now.feelsF + '°';
    $('b1').innerHTML = tempChart(d); $('b2').innerHTML = snowChart(d); $('b3').innerHTML = windChart(d);
    $('cmp').innerHTML = cmpRows(d);
    var page = tm(d.fetchedAt);
    $('upd-t').textContent = page; $('u-page').textContent = page; $('u-cond').textContent = page;
    $('u-fc').textContent = tm(d.forecastIssued); $('u-obs').textContent = tm(d.observedAt);
    if (window.__sfRefresh) window.__sfRefresh();
  }
  function fail() { var m = $('sum-p'); if (m && m.textContent === '') m.textContent = 'Live conditions are unavailable right now. Try again in a few minutes.'; }
  var last = '', tries = 0;
  // Show the last good reading right away (if under 6 hours old), then refresh. One quick retry if the first request fails.
  try {
    var c = JSON.parse(localStorage.getItem('cond-cache') || 'null');
    if (c && Date.now() - Date.parse(c.fetchedAt) < 6 * 3600e3) { last = c.fetchedAt; render(c); }
  } catch (e) {}
  function load() {
    fetch('/api/conditions', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { tries = 0; try { localStorage.setItem('cond-cache', JSON.stringify(d)); } catch (e) {} if (d.fetchedAt !== last) { last = d.fetchedAt; render(d); } })
      .catch(function () { if (tries++ < 2) setTimeout(load, 4000); else fail(); });
  }
  load(); setInterval(load, 15 * 60 * 1000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });

  // Webcam frames captured at 6 AM, 12 PM and 6 PM Pacific (see .github/workflows/cams.yml)
  (function cams() {
    var st = document.createElement('style');
    st.textContent = '.cam-slots{display:flex;gap:8px;margin-top:10px}.cam-slots button{font:inherit;font-size:13px;background:transparent;color:var(--ink-2);border:1px solid var(--line);border-radius:999px;padding:6px 12px;cursor:pointer}.cam-slots button[aria-pressed="true"]{color:var(--ink);border-color:var(--ink)}.cam-slots button:disabled{opacity:.35;cursor:default}.cam-time{font-size:13px;color:var(--ink-2)}';
    document.head.appendChild(st);
    var KEYS = { 'snow stake': 'snowstake', 'top of blue': 'topofblue' }, SLOTS = [['06', '6 AM'], ['12', '12 PM'], ['1530', '3:30 PM'], ['18', '6 PM']];
    fetch('/cams/meta.json?' + Date.now(), { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }).then(function (meta) {
      [].forEach.call(document.querySelectorAll('.cams > div'), function (box) {
        var nm = box.querySelector('.cam-name'), frame = box.querySelector('.cam-frame'), img = frame && frame.querySelector('img');
        if (!nm || !frame) return;
        var id = KEYS[nm.textContent.trim().toLowerCase()], have = (id && meta[id]) || {};
        if (img) img.remove();
        var pic = document.createElement('img'); pic.alt = nm.textContent + ' webcam frame'; pic.style.display = 'none'; frame.appendChild(pic);
        var keys = SLOTS.filter(function (x) { return have[x[0]]; });
        if (!keys.length) { if (id) { pic.src = '/cams/' + id + '-placeholder.jpg'; pic.style.display = 'block'; } return; }
        keys.sort(function (a, b) { return have[b[0]] < have[a[0]] ? -1 : 1; });
        var k = keys[0][0];
        pic.src = '/cams/' + id + '-' + k + '.jpg?v=' + encodeURIComponent(have[k]); pic.style.display = 'block';
      });
    });
  })();


  // View counter. Not counted: the owner (opens the page once with ?owner on each device, or picked Cale in Who's going), and repeat loads in the same browser tab session.
  (function views() {
    var el = $('views'); if (!el) return;
    el.hidden = true;
    var skip = false;
    // The owner flag lives in both localStorage and a one-year cookie, so clearing one does not turn counting back on.
    function ck(n) { return document.cookie.split('; ').some(function (c) { return c === n + '=1'; }); }
    try {
      if (/[?&]owner=0\b/.test(location.search)) { localStorage.removeItem('no-count'); document.cookie = 'no-count=; max-age=0; path=/; samesite=lax'; }
      else if (/[?&]owner\b/.test(location.search)) { localStorage.setItem('no-count', '1'); document.cookie = 'no-count=1; max-age=31536000; path=/; samesite=lax'; }
    } catch (e) {}
    try { skip = ck('no-count') || localStorage.getItem('no-count') === '1' || JSON.parse(localStorage.getItem('wg-me') || 'null') === 'Cale'; } catch (e) { skip = ck('no-count'); }
    var counted = false; try { counted = sessionStorage.getItem('counted') === '1'; } catch (e) {}
    var post = !skip && !counted;
    fetch('/api/views', { method: post ? 'POST' : 'GET', cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) {
      if (post) { try { sessionStorage.setItem('counted', '1'); } catch (e) {} }
      el.textContent = 'Views: ' + Number(j.views).toLocaleString('en-US'); el.hidden = false;
    }).catch(function () {});
  })();

  // Road conditions: red or green from /api/roads
  (function roads() {
    var el = document.getElementById('roads'); if (!el) return;
    function row(r) {
      var st = r.status === 'red' ? 'red' : r.status === 'green' ? '' : 'na', word = r.status === 'red' ? 'Red' : r.status === 'green' ? 'Green' : 'Unavailable';
      return '<a class="rd" href="https://tripcheck.com" target="_blank" rel="noopener"><div class="rd-t"><div class="rd-n">' + esc(r.name) + '</div><div class="rd-d">' + esc(r.sub) + (r.status === 'red' && r.reasons && r.reasons.length ? ', ' + esc(r.reasons.join('. ')) : '') + '</div></div><div class="rd-r"><div class="rd-s ' + st + '"><i></i>' + word + '</div>' + '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 12L12 4M5.5 4H12v6.5" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="square"/></svg>' + '</div></a>';
    }
    function go() {
      fetch('/api/roads', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (d) { el.innerHTML = d.routes.map(row).join(''); })
        .catch(function () { el.innerHTML = row({ name: 'US-26', sub: 'Sandy to Meadows', status: 'na' }) + row({ name: 'I-84 and OR-35', sub: 'Troutdale to Meadows', status: 'na' }); });
    }
    go(); setInterval(go, 5 * 60 * 1000);
  })();

  // Outlook: plain-language 7 to 10 day outlook from /api/outlook. Hidden if it cannot load.
  (function outlook() {
    var el = document.getElementById('outlook'), sec = document.getElementById('outlook-sec'); if (!el) return;
    function go() {
      fetch('/api/outlook', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (d) { el.innerHTML = '<p class="ol-g">' + esc(d.lines[0]) + '</p><p><span class="ol-n">' + esc(d.lines[1] || '') + '</span></p>'; sec.style.display = ''; })
        .catch(function () { sec.style.display = 'none'; });
    }
    sec.style.display = 'none'; go(); setInterval(go, 60 * 60 * 1000);
  })();
  // Snow chart: expected snowfall and temperature from the ECMWF ensemble (/api/snowlab). Hidden if it cannot load.
  (function snowChart() {
    var sec = document.getElementById('snow-sec'); if (!sec || !window.drawSnow) return;
    function go() {
      fetch('/api/snowlab', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (d) { if (!window.drawSnow(d)) throw new Error('no data'); sec.style.display = ''; })
        .catch(function () { sec.style.display = 'none'; });
    }
    sec.style.display = 'none'; go(); setInterval(go, 30 * 60 * 1000);
  })();
})();
