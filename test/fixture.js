// Synthetic data shaped like NWS gridData and AWDB responses. For testing only, not real weather.
const NOW = Date.parse('2026-12-02T15:05:00Z'); // 7:05 AM Pacific
function series(startMs, hoursTotal, step, f) {
  const values = [];
  for (let h = 0; h < hoursTotal; h += step) {
    values.push({ validTime: new Date(startMs + h * 3600e3).toISOString().replace('.000Z', '+00:00') + `/PT${step}H`, value: f(h) });
  }
  return { uom: 'x', values };
}
const S = Math.floor(NOW / 3600e3) * 3600e3 - 30 * 3600e3;
const grid = { properties: {
  updateTime: '2026-12-02T14:40:00+00:00', elevation: { value: 1500, unitCode: 'wmoUnit:m' },
  temperature: series(S, 120, 1, (h) => -6 + 4 * Math.sin((h - 9) / 24 * 2 * Math.PI) - h / 40),
  apparentTemperature: series(S, 120, 1, (h) => -10 + 4 * Math.sin((h - 9) / 24 * 2 * Math.PI) - h / 40),
  windSpeed: series(S, 120, 1, (h) => 18 + 12 * Math.sin(h / 9)),
  windGust: series(S, 120, 3, (h) => 35 + 25 * Math.sin(h / 9 + 0.4)),
  probabilityOfPrecipitation: series(S, 120, 6, (h) => Math.max(5, Math.min(95, 60 + 40 * Math.sin(h / 14)))),
  snowfallAmount: series(S, 120, 6, (h) => (h > 28 && h < 70 ? 25 : 2)),
  quantitativePrecipitation: series(S, 120, 6, (h) => (h > 28 && h < 70 ? 3 : 0.3)),
} };
const hourly = { properties: { periods: [{ shortForecast: 'Snow Showers' }] } };
const snotel = [{ stationTriplet: '651:OR:SNTL', data: [
  { stationElement: { elementCode: 'TOBS' }, values: Array.from({ length: 40 }, (_, i) => ({ date: new Date(NOW - (39 - i) * 3600e3 - 8 * 3600e3 + 3600e3).toISOString().slice(0, 16).replace('T', ' '), value: 22 + Math.sin(i / 5) })) },
  { stationElement: { elementCode: 'PREC' }, values: Array.from({ length: 40 }, (_, i) => ({ date: new Date(NOW - (39 - i) * 3600e3 - 8 * 3600e3 + 3600e3).toISOString().slice(0, 16).replace('T', ' '), value: 10 + i * 0.05 })) },
] }];
module.exports = { NOW, grid, hourly, snotel };
