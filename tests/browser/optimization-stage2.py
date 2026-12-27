"""Offline Chromium integration smoke test for the real wizard UI (mock Foundry lifecycle).
Requires playwright and chromium; no external requests or live worlds.
Run from repository root: python tests/browser/optimization-stage2.py
"""
from pathlib import Path
import json, subprocess, mimetypes, os
from urllib.parse import urlparse, unquote
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
catalog=json.loads(subprocess.check_output(['node','--input-type=module','-e',"""
import {readCompendiumItems} from './tests/helpers/read-compendium.mjs';
import {reconcilePowerCatalog} from './apps/charactermancer/scripts/utils/mmc-power-catalog.mjs';
const data=Object.fromEntries(['powers','traits','tags','origins','occupations'].map(k=>[k,readCompendiumItems(k)]));
data.powers=reconcilePowerCatalog(data.powers);
for(const kind of ['traits','tags','origins','occupations'])data[kind].sort((a,b)=>a.name.localeCompare(b.name));
console.log(JSON.stringify(data));
"""],cwd=root))
errors=[]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1200,'height':850})
    page.on('pageerror',lambda e:errors.append(str(e)))
    def route(r):
        path=unquote(urlparse(r.request.url).path)
        if urlparse(r.request.url).hostname!='mmc.test':
            r.abort();return
        if path=='/':
            r.fulfill(content_type='text/html',body='<html><head><link rel="stylesheet" href="/apps/charactermancer/styles/styles.css"></head><body><main id="app" class="mmc-app"></main></body></html>');return
        f=(root/path.lstrip('/')).resolve()
        if not f.is_relative_to(root) or not f.is_file():
            r.fulfill(status=404,body='');return
        if path.endswith('/charactermancer.js'):
            # Expose the existing class only inside the test harness.
            r.fulfill(content_type='text/javascript',body=f.read_text()+'\nexport {MMCCharactermancer};');return
        typ='text/javascript' if f.suffix in ('.mjs','.js') else mimetypes.guess_type(f.name)[0] or 'application/octet-stream'
        r.fulfill(content_type=typ,body=f.read_bytes())
    page.route('**/*',route)
    page.goto('http://mmc.test/')
    page.evaluate("""async catalog=>{
      globalThis.foundry={utils:{deepClone:structuredClone},applications:{api:{ApplicationV2:class{
        constructor(){this.element=document.querySelector('#app');this.rendered=false;this.renders=0}
        async render(){this.renders++;const html=await this._renderHTML({},{});this._replaceHTML(html,this.element,{});this.rendered=true;await this._onRender({},{});return this;}
        _onRender(){} _onClose(){}
      }}}};
      globalThis.Hooks={once(){},on(){},off(){}};
      globalThis.game={i18n:{lang:'pt-BR'}};
      globalThis.ui={notifications:{warn:x=>{window.lastWarning=x;}}};
      globalThis.CONFIG={MULTIVERSE_D616:{elements:{gravity:{label:'Gravity'},plasma:{label:'Plasma'}}}};
      const {MMCCharactermancer}=await import('/apps/charactermancer/scripts/charactermancer.js');
      const app=window.app=new MMCCharactermancer();
      app._loaded=true;app.mmcState.data=catalog;
      app.mmcState.powerSets=[...new Set(catalog.powers.map(p=>p.system.powerSet))].filter(s=>s&&s!=='Basic').sort();
      app.mmcState.rank=3;app.mmcState.powerSet='Magic';app.step=4;
      app._mmcShowPowerEffect=p=>window.lastInfo=p;
      await app.render(true);
    }""",catalog)
    search=page.locator('input[name="search-powers-basic"]')
    initial=page.evaluate('app.renders')
    search.fill('Flare')
    assert page.locator('.mmc-list .mmc-power-name').all_text_contents()==['Flare']
    page.evaluate("window.originalRow=document.querySelector('.mmc-list .mmc-pwr')")
    search.fill('Flar')
    search.fill('Flare')
    assert page.evaluate("document.querySelector('.mmc-list .mmc-pwr')===originalRow")
    page.locator('.mmc-list [data-power-info]').click()
    assert page.evaluate("lastInfo.system.powerSet")=='Magic'
    search.focus()
    search.press('Escape')
    assert search.input_value()=='' and page.evaluate('app.mmcState.search.powers')==''
    page.wait_for_timeout(550)
    assert page.evaluate('app.renders')==initial
    assert search.evaluate('el=>el===document.activeElement')
    print('Power search, both lists, homonyms, actual delegated info button, focus, Escape, no application renders: PASS')
    search.fill('Energy Absorption')
    assert page.locator('.mmc-list .mmc-pwr button.mmc-btn').is_disabled()
    page.evaluate('async()=>{app.mmcState.rank=4;await app.render(true);}')
    page.locator('.mmc-list [data-add-power]').click()
    page.wait_for_function("app.mmcState.chosenPowers.length===1 && !!document.querySelector('[data-remove-power]')")
    assert page.locator('[data-remove-power]').count()==1
    page.locator('[data-remove-power]').click()
    page.wait_for_function("app.mmcState.chosenPowers.length===0 && !document.querySelector('[data-remove-power]')")
    print('Rank gating, adding and removing power: PASS')

    page.evaluate("async()=>{app.mmcState.rank=5;app.mmcState.powerSet='Resize';app.mmcState.search.powers='Grow';await app.render(true);}")
    grow2=page.locator('.mmc-list .mmc-pwr').filter(has=page.locator('.mmc-power-name',has_text='Grow 2'))
    grow1=page.locator('.mmc-list .mmc-pwr').filter(has=page.locator('.mmc-power-name',has_text='Grow 1'))
    assert grow2.locator('button.mmc-btn').is_disabled()
    grow1.locator('[data-add-power]').click()
    page.wait_for_function("app.mmcState.chosenPowers.some(p=>p.name==='Grow 1') && [...document.querySelectorAll('.mmc-list .mmc-pwr')].some(r=>r.querySelector('.mmc-power-name')?.textContent==='Grow 2'&&r.querySelector('[data-add-power]'))")
    grow2.locator('[data-add-power]').click()
    page.wait_for_function("app.mmcState.chosenPowers.length===2")
    print('Power prerequisite becomes available after selection: PASS')

    page.evaluate("async()=>{app.mmcState.chosenPowers=[];app.mmcState.origin=app.mmcState.data.origins.find(o=>o.name==='Mythic');app.step=3;await app.render(true);}")
    initial=page.evaluate('app.renders')
    trait=next(t for t in catalog['traits'] if t['system'].get('multiple') is True)
    search_trait=page.locator('input[name="search-traits"]')
    search_trait.fill(trait['name'])
    search_trait.fill('')
    search_trait.fill(trait['name'])
    assert page.evaluate('app.renders')==initial
    for n in (1,2):
        page.locator('[data-add-trait="'+trait['_id']+'"]').click()
        page.wait_for_function(f"app.mmcState.selectedTraits.length==={n}&&document.querySelectorAll('[data-remove-trait-index]').length==={n}")
    page.locator('[data-remove-trait-index]').first.click()
    page.wait_for_function("app.mmcState.selectedTraits.length===1&&document.querySelectorAll('[data-remove-trait-index]').length===1")
    tag=next(t for t in catalog['tags'] if t['system'].get('multiple') is True)
    search_tag=page.locator('input[name="search-tags"]')
    search_tag.fill('Allspeak')
    assert page.locator('[data-kind="tags"] button').first.is_disabled()
    search_tag.fill(tag['name'])
    for n in (1,2):
        page.locator('[data-add-tag="'+tag['_id']+'"]').click()
        page.wait_for_function(f"app.mmcState.selectedTags.length==={n}&&document.querySelectorAll('[data-remove-tag-index]').length==={n}")
    page.locator('[data-remove-tag-index]').first.click()
    page.wait_for_function("app.mmcState.selectedTags.length===1&&document.querySelectorAll('[data-remove-tag-index]').length===1")
    print('Local trait/tag search, origin-granted tag, repeatable traits/tags, remove exactly one occurrence: PASS')

    page.evaluate("async()=>{app.step=2;app.mmcState.rank=4;await app.render(true);}")
    page.locator('.mmc-search').fill('Weird Science: Power Cosmic')
    assert page.locator('.mmc-list .mmc-pwr button').is_disabled()
    page.evaluate("async()=>{app.mmcState.rank=5;await app.render(true);}")
    page.locator('.mmc-search').fill('Weird Science: Power Cosmic')
    page.locator('.mmc-list [data-pick]').click()
    assert page.evaluate('app.mmcState.origin.name')=='Weird Science: Power Cosmic'
    page.evaluate("async()=>{app.step=1;await app.render(true);}")
    page.locator('.mmc-search').fill('Assassin')
    page.locator('.mmc-list [data-pick]').click()
    assert page.evaluate('app.mmcState.occupation.name')=='Assassin'
    print('Origin rank gate and occupation/ origin delegated selection: PASS')

    page.evaluate("async()=>{app.step=4;app.mmcState.powerSet='Elemental Control';app.mmcState.search.powers='';await app.render(true);}")
    page.locator('select[name="defaultElement"]').select_option('plasma')
    page.wait_for_function("app.mmcState.defaultElement==='plasma'&&document.querySelector('.mmc-field p')?.textContent.includes('Weakness: Cadmium')")
    print('Element selector and Plasma notice: PASS')
    assert not errors,errors
    browser.close()
