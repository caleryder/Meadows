// Opens each webcam player in a headless browser and saves a tight frame to cams/.
// Usage: SLOT=06 node scripts/capture.mjs
import fs from 'node:fs';
import { chromium } from 'playwright';

const SLOT = process.env.SLOT;
const CAMS = [
  { id: 'snowstake', page: true, url: 'https://manage.hdrelay.com/webPlayer/iframe/63d44d707803e58fc2e6d8cc' },
  { id: 'topofblue', url: 'https://api.wetmet.net/widgets/stream/frame.php?uid=c878c340832e23aab90526673b71cc17' },
];
const ptDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(d);
const META = 'cams/meta.json';
const meta = fs.existsSync(META) ? JSON.parse(fs.readFileSync(META, 'utf8')) : {};
fs.mkdirSync('cams', { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
let saved = 0;
for (const cam of CAMS) {
  const prev = meta[cam.id] && meta[cam.id][SLOT];
  if (prev && ptDay(new Date(prev)) === ptDay(new Date())) { console.log(cam.id, 'already captured today'); continue; }
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  try {
    await page.goto(cam.url, { referer: 'https://www.skihood.com/', waitUntil: 'domcontentloaded', timeout: 30000 });
    if (cam.page) {
      // This player draws the stream without a <video> element, so take the whole player page and hide the viewer-count box.
      await page.mouse.move(5, 715);
      await page.waitForTimeout(16000);
      await page.evaluate(() => {
        for (const el of document.querySelectorAll('button,div,span,a')) {
          const t = (el.innerText || '').trim();
          if (/^(GO LIVE|LAST HOURS)$/i.test(t)) { el.style.visibility = 'hidden'; if (el.parentElement && (el.parentElement.innerText || '').length < 30) el.parentElement.style.visibility = 'hidden'; }
        }
        let best = null;
        for (const el of document.querySelectorAll('div,span,p')) {
          if (/Concurrent viewers/i.test(el.innerText || '') && (!best || el.innerText.length < best.innerText.length)) best = el;
        }
        if (best) { let t = best; while (t.parentElement && t.parentElement !== document.body && /Total viewers|Concurrent/i.test(t.parentElement.innerText) && t.parentElement.innerText.length < 80) t = t.parentElement; t.style.display = 'none'; }
      });
      console.log('TREE', JSON.stringify(await page.evaluate(() => {
        const out = [];
        const walk = (root, d) => { for (const el of root.querySelectorAll('*')) { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && r.width < 1280) out.push([el.tagName, (el.className && el.className.baseVal === undefined ? String(el.className) : '').slice(0, 40), (el.children.length ? '' : (el.innerText || '')).slice(0, 20), Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), d]); if (el.shadowRoot) walk(el.shadowRoot, d + 1); } };
        walk(document, 0); return out.slice(0, 60);
      })));
      await page.screenshot({ path: `cams/${cam.id}-${SLOT}.jpg`, type: 'jpeg', quality: 82, clip: { x: 0, y: 0, width: 1280, height: 720 } });
      meta[cam.id] = Object.assign(meta[cam.id] || {}, { [SLOT]: new Date().toISOString() });
      saved++; console.log(cam.id, 'saved (page)');
      await ctx.close(); continue;
    }
    await page.waitForTimeout(4000);
    await page.mouse.click(640, 360).catch(() => {});
    await page.waitForFunction(() => { const v = document.querySelector('video'); return v && v.videoWidth > 0 && v.currentTime > 3; }, null, { timeout: 60000 });
    await page.addStyleTag({ content: '.vjs-control-bar,.vjs-big-play-button,.vjs-loading-spinner,.vjs-text-track-display{display:none !important}' });
    await page.waitForTimeout(800);
    const box = await page.evaluate(() => { const r = document.querySelector('video').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
    await page.screenshot({ path: `cams/${cam.id}-${SLOT}.jpg`, type: 'jpeg', quality: 82, clip: box });
    meta[cam.id] = Object.assign(meta[cam.id] || {}, { [SLOT]: new Date().toISOString() });
    saved++; console.log(cam.id, 'saved', box);
  } catch (e) {
    console.log(cam.id, 'FAILED:', e.message.split('\n')[0]);
    try {
      const info = await page.evaluate(() => ({ videos: [...document.querySelectorAll('video')].map((v) => ({ w: v.videoWidth, t: v.currentTime, rs: v.readyState, err: v.error && v.error.code, src: (v.currentSrc || '').slice(0, 80), paused: v.paused })), iframes: document.querySelectorAll('iframe').length, text: document.body.innerText.slice(0, 160) }));
      console.log(cam.id, 'DEBUG', JSON.stringify(info));
      await page.screenshot({ path: `cams/debug-${cam.id}.png` });
    } catch (e2) { console.log('debug failed', e2.message.split('\n')[0]); }
  }
  await ctx.close();
}
await browser.close();
fs.writeFileSync(META, JSON.stringify(meta, null, 1));
console.log('saved', saved);
