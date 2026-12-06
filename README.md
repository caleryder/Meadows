# Mt Hood Meadows conditions page

A static page (`index.html`) plus one serverless function (`api/conditions.js`).
The function fetches NOAA and SNOTEL data and returns JSON. The page draws it.

## Deploy on Vercel

1. Put this folder in a GitHub repo.
2. In Vercel: Add New > Project > import the repo. Framework preset: Other. No build command.
3. Project Settings > Environment Variables, add:
   - `NWS_USER_AGENT` = `MeadowsConditions (you@yourdomain.com)`  (NOAA asks for a contact address)
   - optional: `SNOTEL_STATION`, `BASE_LAT`, `BASE_LON`, `BASE_ELEV_FT`
4. Deploy, then open `/api/conditions`. You should see JSON, not an error.
5. Add your domain under Settings > Domains.

## What is not verified yet

I could not reach NOAA or SNOTEL from where I built this, so these are untested against the real services:

- The SNOTEL station ID (`651:OR:SNTL`, Mt Hood Test Site) and the shape of its response.
  If `/api/conditions` returns data but "Observed" shows n/a, check the station ID first.
- The NOAA grid field names. They follow the public API docs.
- Only the data logic and the page rendering were checked, using synthetic data (`npm test`).

## Still placeholders

- Webcam images are static screenshots. Get permission from Mt. Hood Meadows before using live feeds.
- Song of the day, hero photo and the Base area map are placeholders.
- Wind observed is n/a (SNOTEL has no wind). NWAC would be the source.

## How it works

- `lib/conditions.js`: converts NOAA grid data (metric, interval based) into hourly numbers in Pacific
  time, adjusts temperature for the elevation difference (3.5°F per 1,000 ft), builds the summary
  sentence, and compares forecast with SNOTEL.
- Vercel caches the response for 15 minutes (`s-maxage=900`), so NOAA is called at most about
  4 times an hour no matter how many people visit. Cron is not needed.
- `index.html` is a ready-to-serve file. `tools/` only holds the scripts I used to generate it from the prototype, so you can ignore it.
