"""Builds index.html for the live page from the prototype template. Run: python3 tools/make_live.py"""
import re, json, sys
SRC = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/meadows/gen/template.html'
BUILD = '/home/claude/meadows/gen/build.py'
html = open(SRC).read(); b = open(BUILD).read()
grab = lambda name: re.search(name + r"='(.*?)'\n", b).group(1)
icons = {
  'sun': grab('SUN'), 'moon': grab('MOON'), 'chk': grab('chk'), 'warn': grab('warn'), 'snow': grab('snowic'),
  'cloud': '<svg viewBox="0 0 48 48" aria-hidden="true"><path class="cloud" d="M15 34a6.5 6.5 0 0 1-.9-12.9A10 10 0 0 1 33.6 19.4 7.3 7.3 0 0 1 35 34z"/></svg>',
  'rain': '<svg viewBox="0 0 48 48" aria-hidden="true"><path class="cloud" d="M15 28a6.5 6.5 0 0 1-.9-12.9A10 10 0 0 1 33.6 13.4 7.3 7.3 0 0 1 35 28z"/><g class="flake"><path d="M13 34l-2 8M24 34l-2 8M35 34l-2 8"/></g></svg>',
  'sun2': '',
}
icons['sun'] = icons['sun']  # axis icon doubles as the clear-sky icon is not suitable, so use a larger one below
icons['sun'] = icons['sun']
clear = '<svg viewBox="0 0 48 48" aria-hidden="true"><g class="flake"><circle cx="24" cy="24" r="8"/><path d="M24 6v6M24 36v6M6 24h6M36 24h6M11.3 11.3l4.2 4.2M32.5 32.5l4.2 4.2M11.3 36.7l4.2-4.2M32.5 15.5l4.2-4.2"/></g></svg>'
js = open('tools/live.js').read()
# the page uses 'sun' for the axis tick and for clear sky, so keep two names
icons2 = dict(icons); icons2['sun'] = icons['sun']
js = js.replace('__ICONS__', json.dumps({**icons, 'clear': clear}))
js = js.replace("(d.now.cond.kind)", "(d.now.cond.kind)")
js = js.replace("ICON[d.now.cond.kind]", "ICON[d.now.cond.kind === 'sun' ? 'clear' : d.now.cond.kind]")

# placeholders for charts and static icons
for k in ('{{B1}}', '{{B2}}', '{{B3}}'): html = html.replace(k, '<div id="b%s"></div>' % k[3])
html = html.replace('{{CHK}}', '').replace('{{WARN}}', '')
cam = re.search(r"cam='(.*?)'\n", b).group(1); html = html.replace('{{CAM}}', cam)
html = html.replace('{{SNOW}}', '')

def sub(old, new, count=1):
    global html
    assert old in html, old[:60]
    html = html.replace(old, new, count)
sub('<h2 id="h-sum">Summary for Dec 10</h2>', '<h2 id="h-sum"><span id="sum-h">Summary</span></h2>')
sub('<p class="lead">Cold 24°F start with snow building through the morning, about 5 inches by Friday\'s first light, and gusts up to 34 mph in the afternoon.</p>', '<p class="lead" id="sum-p"></p>')
sub('<div class="now-temp">24°F</div>', '<div class="now-temp" id="now-temp">&nbsp;</div>')
sub('<div class="now-cond"><span class="wx"></span>Snow showers</div>', '<div class="now-cond" id="now-cond"></div>')
sub('<div class="k">Wind</div><div class="v">12 mph</div>', '<div class="k">Wind</div><div class="v" id="f-wind">&nbsp;</div>')
sub('<div class="k">Gusts</div><div class="v">22 mph</div>', '<div class="k">Gusts</div><div class="v" id="f-gust">&nbsp;</div>')
sub('<div class="k">Feels like</div><div class="v">20°</div>', '<div class="k">Feels like</div><div class="v" id="f-feel">&nbsp;</div>')
html = re.sub(r'<div class="cmp">.*?</div>\n</section>', '<div class="cmp" id="cmp"></div>\n</section>', html, count=1, flags=re.S)
sub('Updated 7:05 AM', 'Updated <span id="upd-t">…</span>')
for old, i in (('Page', 'u-page'), ('Conditions', 'u-cond'), ('Forecast', 'u-fc'), ('Observed', 'u-obs')):
    html = re.sub(r'(<div class="spr-k">%s</div>.*?<div class="spr-v")>[^<]*</div>' % old, r'\1 id="%s">…</div>' % i, html, count=1, flags=re.S)
# split flap needs to re-run when live numbers arrive
sub('window.__sfReplay = function () {', 'window.__sfRefresh = function () { if (on) { disable(); enable(); } };\n    window.__sfReplay = function () {')

# Who's going: swap the prototype script (localStorage) for the live one (API)
wg_i = html.index("<script>\n(function () {\n  var ROSTER")
wg_j = html.index("</script>", wg_i) + len("</script>")
html = html[:wg_i] + "<script>\n" + open('tools/wg.js').read() + "\n</script>" + html[wg_j:]
# the sample data for the snow chart is only for the prototype
html = re.sub(r'  /\*SAMPLE\*/.*?/\*END\*/\n', '', html, count=1, flags=re.S)
# live script goes last
sub('</body>', '<script>\n' + js + '\n</script>\n</body>')
open('index.html', 'w').write(html)
print('index.html', len(html))
