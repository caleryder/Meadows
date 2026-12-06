(function () {
  var sec = document.getElementById('wg');
  sec.hidden = true; // stays hidden until the plans load, so a broken backend never shows a dead section
  var ROSTER = ['Cale', 'Duke', 'John', 'Sean', 'Zach'].sort();
  var WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var ORDER = [1, 2, 3, 4, 5, 6, 0];
  function get(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function put(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  var me = get('wg-me', null);
  if (ROSTER.indexOf(me) < 0) me = null;
  var days = [], today = new Date(); today.setHours(12, 0, 0, 0);
  for (var i = 0; i < 10; i++) { var d = new Date(today); d.setDate(d.getDate() + i); days.push({ key: d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(), d: d, i: i }); }
  var saved = { once: {}, rep: {}, skip: {} }, draft = clone(saved), flash = 0, failed = 0, busy = 0;
  var pick = document.getElementById('wg-pick'), main = document.getElementById('wg-main'), chips = document.getElementById('wg-chips'), box = document.getElementById('wg-days'), repBox = document.getElementById('wg-rep'), saveBtn = document.getElementById('wg-save');
  var ck = '<svg class="ck" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"/></svg>';
  var pl = '<svg class="pl" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square"/></svg>';
  var rp = '<svg class="wg-rp" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 7V6a2 2 0 012-2h7M10 2l2 2-2 2M13 9v1a2 2 0 01-2 2H4M6 14l-2-2 2-2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="square"/></svg>';
  function label(x) { return x.i === 0 ? 'Today' : x.i === 1 ? 'Tomorrow' : WD[x.d.getDay()].slice(0, 3) + ', ' + MO[x.d.getMonth()] + ' ' + x.d.getDate(); }
  function isIn(st, n, x) {
    if ((st.skip[n] || []).indexOf(x.key) >= 0) return false;
    if ((st.once[x.key] || []).indexOf(n) >= 0) return true;
    return (st.rep[n] || []).indexOf(x.d.getDay()) >= 0;
  }
  function viaRep(st, n, x) { return (st.once[x.key] || []).indexOf(n) < 0 && (st.rep[n] || []).indexOf(x.d.getDay()) >= 0 && (st.skip[n] || []).indexOf(x.key) < 0; }
  // server shape is per person: { Name: { once: [keys], rep: [weekdays], skip: [keys] } }
  function fromServer(plans) {
    var st = { once: {}, rep: {}, skip: {} };
    Object.keys(plans || {}).forEach(function (n) {
      var p = plans[n]; st.rep[n] = p.rep || []; st.skip[n] = p.skip || [];
      (p.once || []).forEach(function (k) { (st.once[k] = st.once[k] || []).push(n); });
    });
    return st;
  }
  function mine(st) {
    var once = []; Object.keys(st.once).forEach(function (k) { if (st.once[k].indexOf(me) >= 0) once.push(k); });
    return { once: once.sort(), rep: (st.rep[me] || []).slice().sort(), skip: (st.skip[me] || []).slice().sort() };
  }
  function dirty() { return !!me && JSON.stringify(mine(draft)) !== JSON.stringify(mine(saved)); }
  function render() {
    main.hidden = !me;
    chips.innerHTML = '<option value=""' + (me ? '' : ' selected') + ' disabled>Select your name</option>' + ROSTER.map(function (n) { return '<option value="' + n + '"' + (n === me ? ' selected' : '') + '>' + n + '</option>'; }).join('');
    if (!me) return;
    repBox.innerHTML = ORDER.map(function (w) {
      var on = (draft.rep[me] || []).indexOf(w) >= 0;
      return '<button type="button" class="wg-wd' + (on ? ' on' : '') + '" data-w="' + w + '" aria-pressed="' + on + '">' + WD[w].slice(0, 3) + '</button>';
    }).join('');
    box.innerHTML = days.map(function (x) {
      var m = isIn(draft, me, x), list = [];
      if (m) list.push('You');
      ROSTER.forEach(function (n) { if (n !== me && isIn(draft, n, x)) list.push(n); });
      return '<button type="button" class="wg-row' + (m ? ' me' : '') + '" data-k="' + x.key + '" aria-pressed="' + m + '"><span class="wg-t"><span class="wg-d">' + label(x) + (viaRep(draft, me, x) ? rp : '') + '</span><span class="wg-n' + (list.length ? ' has' : '') + '">' + (list.length ? list.join(', ') : 'No one yet') + '</span></span><span class="wg-tg">' + pl + ck + '</span></button>';
    }).join('');
    var dr = dirty();
    saveBtn.disabled = !dr || busy;
    saveBtn.innerHTML = dr ? (failed ? 'Not saved, try again' : 'Save') : (flash ? '<span class="wg-ok">' + ck.replace('class="ck"', '') + 'Saved</span>' : 'Save');
  }
  function load() {
    return fetch('/api/plans', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (j) {
      saved = fromServer(j.plans); draft = clone(saved); sec.hidden = false; render();
    });
  }
  chips.addEventListener('change', function () {
    if (!chips.value) return;
    me = chips.value; put('wg-me', me); flash = 0; failed = 0; render(); openCal(true);
  });
  repBox.addEventListener('click', function (e) {
    var b = e.target.closest('.wg-wd'); if (!b) return;
    var w = +b.getAttribute('data-w'), r = draft.rep[me] || [], at = r.indexOf(w);
    if (at >= 0) r.splice(at, 1); else r.push(w);
    draft.rep[me] = r;
    if (at < 0) draft.skip[me] = (draft.skip[me] || []).filter(function (k) { return !days.some(function (x) { return x.key === k && x.d.getDay() === w; }); });
    flash = 0; failed = 0; render();
  });
  box.addEventListener('click', function (e) {
    var r = e.target.closest('.wg-row'); if (!r) return;
    var k = r.getAttribute('data-k'), x = days.filter(function (y) { return y.key === k; })[0];
    var once = draft.once[k] || [], sk = draft.skip[me] || [];
    if (isIn(draft, me, x)) {
      if (once.indexOf(me) >= 0) once.splice(once.indexOf(me), 1);
      if ((draft.rep[me] || []).indexOf(x.d.getDay()) >= 0 && sk.indexOf(k) < 0) sk.push(k);
    } else {
      if (sk.indexOf(k) >= 0) sk.splice(sk.indexOf(k), 1);
      if ((draft.rep[me] || []).indexOf(x.d.getDay()) < 0 && once.indexOf(me) < 0) once.push(me);
    }
    draft.once[k] = once; draft.skip[me] = sk; flash = 0; failed = 0; render();
  });
  var tgl = document.getElementById('wg-tgl'), cal = document.getElementById('wg-cal');
  function openCal(o) { cal.hidden = !o; tgl.hidden = o; }
  tgl.addEventListener('click', function () { openCal(true); });
  document.getElementById('wg-x').addEventListener('click', function () { draft = clone(saved); flash = 0; failed = 0; render(); openCal(false); });
  saveBtn.addEventListener('click', function () {
    if (!dirty() || busy) return;
    busy = 1; var body = mine(draft); body.name = me; render();
    fetch('/api/plans', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) { saved = fromServer(j.plans); draft = clone(saved); busy = 0; failed = 0; flash = 1; render(); setTimeout(function () { flash = 0; render(); }, 1800); })
      .catch(function () { busy = 0; failed = 1; render(); });
  });
  load().catch(function () { /* storage not connected or unreachable: the section stays hidden */ });
})();
