import json,sys
from playwright.sync_api import sync_playwright
data=open('/home/claude/meadows-live/test/out.json').read()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':390,'height':844})
    errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.route('**/api/conditions',lambda r:r.fulfill(status=200,content_type='application/json',body=data))
    pg.goto('file:///home/claude/meadows-live/index.html'); pg.wait_for_timeout(800)
    pg.screenshot(path='/home/claude/meadows-live/test/top.png')
    pg.screenshot(path='/home/claude/meadows-live/test/full.png',full_page=True)
    print(errs)
    b.close()
