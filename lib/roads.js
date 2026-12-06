// Red or green for two routes to Mt. Hood Meadows, from ODOT TripCheck's map data.
// rw = road weather reports, events = INCD.js and EVENT.js features.
const BOX = { lat: [45.2, 45.75], lon: [-122.5, -121.4] }; // keeps coast US-26 and eastern Oregon out

const ROUTES = [
  { id: 'us26', name: 'US-26', sub: 'Sandy to Meadows',
    parts: [{ link: 'US26', linkId: '26', route: 'US-26', mp: [25, 60] }, { link: 'ORE35', route: 'OR-35', mp: [60, 66] }] },
  { id: 'i84', name: 'I-84 and OR-35', sub: 'Troutdale to Meadows',
    parts: [{ link: 'I-84', route: 'I-84', mp: [13, 64] }, { link: 'ORE35', route: 'OR-35', mp: [62, 102] }] },
];

const overlap = (a0, a1, b) => Math.min(a0, a1) <= b[1] && Math.max(a0, a1) >= b[0];

function evaluate(rw, events) {
  return ROUTES.map((rt) => {
    const reasons = [], notes = [];
    let seen = 0;
    for (const p of rt.parts) {
      for (const a of rw || []) {
        if (!a.activeReport || a.linkName !== p.link) continue;
        if (p.linkId && String(a.linkId) !== p.linkId) continue;
        if (!overlap(a.linkStartMP, a.linkEndMP, p.mp)) continue;
        seen++;
        const where = String(a.locationName || '').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
        if (a.chainRestrictionCode >= 3 || /all vehicles|passenger|cars/i.test(a.chainRestrictionDesc || '')) reasons.push(`Chains required, ${where}`);
        else if (a.chainRestrictionCode >= 1 && !notes.includes('Carry chains or traction tires')) notes.push('Carry chains or traction tires');
        if ([2, 3, 6].includes(a.pavementConditionCode) && !notes.some((n) => n.startsWith('Ice'))) notes.push('Ice or packed snow in places');
      }
      for (const e of events || []) {
        if (e.route !== p.route) continue;
        if (!(e.startLatitude >= BOX.lat[0] && e.startLatitude <= BOX.lat[1] && e.startLongitude >= BOX.lon[0] && e.startLongitude <= BOX.lon[1])) continue;
        if (!overlap(e.beginMP, e.endMP != null ? e.endMP : e.beginMP, p.mp)) continue;
        const sev = e.odotSeverityDescript || '';
        const what = e.eventSubTypeName || e.eventTypeName || 'Incident';
        if (/closure/i.test(sev)) reasons.push(`Closed: ${what}${e.locationName ? ', ' + e.locationName : ''}`);
        else if (/20 minutes - 2 hours|over 2 hours|more than/i.test(sev)) reasons.push(`Delay: ${what}`);
      }
    }
    return { id: rt.id, name: rt.name, sub: rt.sub, status: reasons.length ? 'red' : 'green', reasons: [...new Set(reasons)].slice(0, 3), notes: reasons.length ? [] : notes, reports: seen };
  });
}

module.exports = { evaluate, ROUTES };
