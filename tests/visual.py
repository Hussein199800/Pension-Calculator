"""Browser audit. Run with python tests/visual.py /tmp/shots, optionally giving a source directory."""
import sys, json
from pathlib import Path
from shutil import which
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

out = Path(sys.argv[1])
root = Path(sys.argv[2]) if len(sys.argv)>2 else Path(__file__).resolve().parents[1]
out.mkdir(parents=True,exist_ok=True)
problems=[]
sizes=[(360,800),(768,1024),(1280,840),(320,720),(390,844),(844,390),(820,1180),(1366,900),(1024,768),(1920,1080)]
if len(sys.argv)>3: sizes=[s for s in sizes if str(s[0]) in sys.argv[3:]]
audit="""() => {
const issues=[];
if(document.documentElement.scrollWidth>innerWidth+1) issues.push('overflow '+document.documentElement.scrollWidth);
const visible = e => e.offsetWidth && e.offsetHeight && getComputedStyle(e).visibility!='hidden';
const controls = document.querySelectorAll('input:not([type=hidden]),button,select,textarea,a,summary,[tabindex="0"],label.btn');
for(let e of controls){
 if (!visible(e) || e.disabled || e.closest('.sidebar') && e.getBoundingClientRect().left>=innerWidth) continue;
 const id=e.id||e.name||e.className||e.outerHTML.slice(0,65);
 if(e.matches('input,textarea,select') && !e.labels.length && !(e.ariaLabel || e.title || e.hasAttribute('aria-labelledby'))) issues.push('label '+id)
 if(e.matches('input,select,textarea') && parseFloat(getComputedStyle(e).fontSize)<16) issues.push('font '+id)
 if(e.matches('input[type=checkbox],input[type=radio]')&& e.labels.length)e=e.labels[0];
 if(e.matches('.skip-link'))continue;
 if(e.offsetWidth<44||e.offsetHeight<44)issues.push('hit '+id+' '+e.offsetWidth+'x'+e.offsetHeight);
}
const rgb = s => (s.match(/[0-9.]+/g)||[]).map(Number);
const lum = arr => arr.slice(0,3).map(v=>v/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
for(const el of document.querySelectorAll('body *')){
 if(!visible(el)|| !([...el.childNodes].some(t=>t.nodeType===3&&t.textContent.trim())||el.matches('select,textarea,input:not([type=checkbox],[type=radio]),i.ti')))continue;
 let bg;
 for(let n=el;n;n=n.parentElement){
  bg=rgb(getComputedStyle(n).backgroundColor);
  if(bg.length===3)break;
 }
 if(bg.length!==3)continue;
 const style=getComputedStyle(el);
 const fg=rgb(style.color);
 const a=lum(fg), b=lum(bg);
 const ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
 if(ratio<(el.matches('i.ti')?3:4.5))issues.push('contrast '+el.tagName+'.'+el.className+' '+fg+' / '+bg+' '+ratio.toFixed(2))
}
return [...new Set(issues)]}"""
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=which("chromium"))
 for theme in ['light','dark']:
  for w,h in sizes:
   key=f'{theme}-{w}'
   p=b.new_page(viewport={'width':w,'height':h},color_scheme=theme,reduced_motion='reduce')
   p.set_default_timeout(5000)
   p.on('pageerror',lambda e:problems.append([key,'JS',str(e)]))
   def route(r):
    u=urlparse(r.request.url)
    if u.hostname=='localhost':
     return r.fulfill(path=str(root/u.path.lstrip('/')))
    r.abort()
   p.route('**/*',route)
   p.add_init_script("""localStorage.setItem('pc.feesDraft.v1', JSON.stringify({name:'سامي أحمد العلي',fatherName:'وليد',joinDate:'2023-05-28',fileNo:'2348',scope:'both',kinds:['new','traineeToMaster'],ageDirect:'30',ageMode:'direct',masterDate:'2026-01-08',status:'other',statusYear:'2026',notes:'يرجى إرفاق نسخة من الإيصال بإضبارة المحامي.',exempt:{new:{branch:true,reason:'قرار الفرع'},traineeToMaster:{branch:true,reason:'قرار الفرع'}}}));
   localStorage.setItem('pc.draft.v1',JSON.stringify({type:'ordinary',name:'محام تجريبي',joinDate:'1992-01-01',retirementDate:'2026-01-01',birthDate:'1960-01-01',service:{mode:'dates',start:'1992-01-01'},untilMonth:'2026-06'}));""")
   p.goto("http://localhost/index.html#fcalc")
   p.add_style_tag(content='*{transition:none!important;animation:none!important;scroll-behavior:auto!important}')
   p.evaluate('document.fonts.ready')
   def print_sample(name):
    if w==1280 and theme=='light':
     pdf=p.pdf(path=str(out/(name+'.pdf')),format='A4',print_background=True)
     assert len(pdf)>5000, f"Empty PDF: {name}"
   def snap(name,js=''):
    if js:p.evaluate(js)
    p.evaluate("document.querySelector('#toasts').replaceChildren()")
    for problem in p.evaluate(audit):problems.append([key,name,problem])
    p.screenshot(path=str(out/(key+'-'+name+'.jpg')),type='jpeg',quality=78)
   snap('login')
   p.fill('#loginUser','admin');p.fill('#loginPass','1234');p.click('#loginForm [type=submit]')
   snap('home', "go('home')")
   assert p.is_hidden('#homeMatches') and not p.locator('#homeRecent').evaluate('el => el.open')
   p.click('#homeBatch')
   assert p.locator('#batchPanel').evaluate('el => el.open')
   p.evaluate("document.querySelector('#batchPanel').open=false;go('home')")
   p.click('.home-tools [data-go=fcalc]')
   p.evaluate('window.scrollTo(0,0)')
   assert p.is_hidden('#moreInfo [name=motherName]')
   snap('fcalc')
   snap('choices',"document.querySelector('.ftypes').scrollIntoView({block:'start'})")
   snap('actions',"document.querySelector('#feeForm .sticky-actions').scrollIntoView({block:'end'})")
   p.evaluate("window.scrollTo(0,0)")
   snap('menu',"if(document.querySelector('#menuBtn').offsetWidth)openNav()")
   p.evaluate('closeNav()')
   for sec in ['freport','fcases','cases','report','help','backup','settings','fsettings']:
    snap(sec,"go('"+sec+"')")
   for i,name in enumerate(['print','excel','annual','age','fixed']):
    snap('fs-'+name,"""() => {
    const button=document.querySelector('[data-fs-tab="%s"]');
    if(button)button.click();
    else document.querySelectorAll('[data-page=fsettings]>.card')[%s].scrollIntoView();
    }"""%(i,i))
    if name=='age':
     snap('age-grid',"() => {const grid=document.querySelector('#fsGrid').parentElement;grid.scrollIntoView({block:'center'});grid.scrollLeft=-450;grid.scrollTop=120}")
   p.evaluate("go('settings')")
   for i in range(1,5):
    snap('settings-'+str(i),f"document.querySelector('[aria-controls=pension-panel-{i}]').click()")
    assert p.evaluate("document.activeElement.id")==f'pension-panel-{i}'
   snap('calc',"go('calc')")
   p.evaluate("document.querySelector('#caseForm [data-act=save]').click()")
   snap('pension',"document.querySelector('#caseForm').requestSubmit()")
   print_sample('pension')
   snap('saved',"go('cases')")
   for k in ['health','heirs']:
    snap(k,"""() => {go('calc');document.querySelector('#caseForm [value=%s]').click()}"""%k)
   snap('pension-types',"document.querySelector('#caseForm .types').scrollIntoView({block:'start'})")
   snap('heir-row',"() => {document.querySelector('#addHeir').click(); document.querySelector('#heirTable').scrollIntoView({block:'center'})}")
   snap('batch',"() => {go('fcalc');document.querySelector('#batchPanel').open=true}")
   snap('batch-kinds',"document.querySelector('#batchKinds').scrollIntoView({block:'start'})")
   p.evaluate("document.querySelector('#batchPanel').open=false")
   for name in ['fee-person','fee-dates','exemptBox','noteTitle']:
    snap(name,"document.getElementById('"+name+"').scrollIntoView({block:'start'})")
   expected = ["2,550", "950", "9,500"]
   assert p.inner_text('#statementAmount bdi') == '13,000'
   assert p.locator('.desktop-breakdown bdi').all_text_contents() == expected
   assert p.locator('#statementFunds bdi').all_text_contents() == ['10,000','3,000']
   snap('second-step',"document.querySelector('#operation-traineeToMaster').scrollIntoView({block:'start'})")
   snap('identity',"document.querySelector('.ledger-head').scrollIntoView({block:'center'})")
   assert p.locator("#feeRemaining .op-total td.n").all_inner_texts() == expected
   assert p.locator("#fees-central .op-total bdi").all_inner_texts() == ["2,550","950","6,500"]
   assert "جدول 2023" in p.locator("#fees-central .op-total").first.inner_text()
   for selector in ['#fees-branch .op-total + .waiver-line', '#feeRemaining .op-total + .waiver-row .waiver-line']:
    assert p.locator(selector).evaluate_all('els=>els.map(e=>e.dataset.waiver)') == ['new','traineeToMaster']
   snap('subtotal',"document.querySelector('#fees-central .op-total').scrollIntoView({block:'center'})")
   snap('due',"document.querySelector('#feeRemaining').scrollIntoView({block:'start'})")
   snap('balance',"document.querySelector('#feeRemaining').scrollIntoView({block:'center'})")
   p.evaluate("document.querySelector('#feeForm [data-fact=save]').click()")
   snap('short',"document.querySelector('#feeForm').requestSubmit()")
   assert p.locator("#feeReport .op-total td.n").all_inner_texts() == expected
   assert "13,000" in p.inner_text("#feeReport .final .v")
   for fund, amount in [('central','10,000'),('branch','3,000')]:
    assert p.locator('#feeReport .due-list .fund-'+fund).count()
    assert p.inner_text('#feeReport .fund-split .fund-'+fund+' bdi') == amount
   assert p.locator('#feeReport .waivers .waiver-row .waiver-line').evaluate_all('els=>els.map(e=>e.dataset.waiver)') == ['new','traineeToMaster']
   assert p.inner_text('#feeReport .father-name strong') == 'وليد'
   print_sample('short')
   p.uncheck("#feeReportDue")
   assert [v.split()[0] for v in p.locator("#feeReport .op-summary td.n").all_inner_texts()] == expected
   p.check("#feeReportDue")
   p.check("#feeReportMode [value=full]");p.uncheck("#feeReportDue")
   assert p.locator('#feeReport .tc .op-total td.n').all_inner_texts()==expected[:2]+["6,500"]
   assert p.locator('#feeReport .tb .op-total td.n').all_inner_texts()==['0','0','3,000']
   assert p.locator('#feeReport .waivers .waiver-row').count()==2
   assert not p.locator('#feeReport .tc .waiver-row').count()
   snap('full')
   print_sample('full')
   snap('paper',"document.querySelector('#feeReport').scrollIntoView({block:'start'})")
   p.check('[data-format=feeReport] input')
   snap('economy',"document.querySelector('#feeReport .final').scrollIntoView({block:'center'})")
   print_sample('economy')
   snap('records',"go('fcases')")
   snap('case-actions',"document.querySelector('#feeCasesList').scrollIntoView({block:'center'})")
   snap('dialog',"() => {document.querySelector('[data-fdel]').click()}")
   p.keyboard.press('Escape')
   snap('preferences',"document.querySelector('#viewBtn').click()");p.keyboard.press("Escape")
   snap('jump',"document.querySelector('#jumpBtn').click()");p.keyboard.press("Escape")
   p.evaluate("go('fsettings');document.querySelector('[data-fs-tab=\"1\"]')?.click()")
   p.set_input_files('#fsXlsx',root/'tests/fixtures/fees_2026.xlsx')
   p.wait_for_selector('.modal')
   snap('import')
   p.click('[data-modal=cancel]')
   p.evaluate("go('fcalc');document.querySelector('#batchPanel').open=true")
   p.evaluate("""async () => {
     const dt=new DataTransfer();
     dt.items.add(new File(XLSXIO.build([{name:'دفعة',rows:[['الاسم','العمر','تاريخ الانتساب'],['سامي أحمد',30,'2023-05-28'],['أحمد عمر',40,'2027-01-20']]}]),'example.xlsx'));
     const file=document.querySelector('#batchFile');
     file.files=dt.files;
     await file.onchange()
   }""")
   snap('preview',"document.querySelector('#batchPreview').scrollIntoView({block:'center'})")
   p.evaluate("document.querySelector('#batchPanel').open=false")
   p.fill('#feeForm [name=name]','')
   snap('errors',"document.querySelector('#feeForm').requestSubmit()")
   p.fill('#feeForm [name=name]','اختبار اسم طويل ' * 7)
   for op in p.locator('.ftypes [name=kinds]:enabled').evaluate_all('els=>els.map(e=>e.value)'):
    p.evaluate("""op=>{
      const f=document.querySelector('#feeForm');
      for(const e of f.querySelectorAll('.ftypes [name=kinds]'))e.checked=e.value===op;
      for(const [k,v] of Object.entries({annFrom:'2023',annTo:'2026',decisionDate:'2026-02-11',eventDate:'2024-01-01',birthDate:'1990-01-01'}))f.elements[k].value=v;
      f.querySelector('.ftypes [name=kinds]:checked').dispatchEvent(new Event('change',{bubbles:true}));
    }""",op)
    snap('op-'+op,"document.querySelector('#feeLive').scrollIntoView({block:'start'})")
   # Stress the layout only. Never feed synthetic figures back to the calculator.
   p.evaluate("""() => {
    for(const e of document.querySelectorAll('#feeRemaining td.n,.due-banner strong,.ledger-links b,#statementAmount bdi,#statementFunds bdi,.desktop-breakdown bdi'))
      e.textContent='123,456,789,012,345';
    document.documentElement.dataset.scale='large'
   }""")
   for problem in p.evaluate(audit):problems.append([key,'large',problem])
   assert p.evaluate("document.querySelector('#feeRemaining').scrollWidth <= document.querySelector('#feeRemaining').clientWidth+1")
   assert p.evaluate("""() => [...document.querySelectorAll('.statement,.op-number,.operation-step,.op-title,.desktop-breakdown')].every(e=>e.scrollWidth<=e.clientWidth+1)"""), key
   p.set_viewport_size({'width':h,'height':w})
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), key
   assert p.input_value('#feeForm [name=name]').startswith('اختبار')
   p.close()
   (out/'issues.json').write_text(json.dumps(problems,ensure_ascii=False))
   print(key,len(problems),flush=True)
 b.close()

if problems: raise SystemExit(f'{len(problems)} findings in {out}/issues.json')
