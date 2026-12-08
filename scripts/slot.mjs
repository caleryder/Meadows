// Prints the capture slot (06, 12, 1530 or 18) for the current Pacific time, or nothing.
// GitHub cron runs in UTC and can start late, so a 2 hour window after each slot counts.
const force = process.env.FORCE_SLOT;
let slot = '';
if (force) slot = force;
else {
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hour12: false }).format(new Date())) % 24;
  const m = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', minute: 'numeric' }).format(new Date()));
  if (h === 6 || h === 7) slot = '06';
  else if (h === 12 || h === 13) slot = '12';
  else if ((h === 15 && m >= 30) || h === 16) slot = '1530';
  else if (h === 18 || h === 19) slot = '18';
}
console.log(slot);
