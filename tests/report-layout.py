"""Exercise PDF, embedded HTML and narrow report layouts on isolated sample data."""
from pathlib import Path
from itertools import product
from shutil import which
from urllib.parse import urlparse
import sys
from subprocess import check_output
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
out = Path(sys.argv[1])
out.mkdir(exist_ok=True, parents=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which("chromium"))
    page = browser.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))

    def route(r):
        u = urlparse(r.request.url)
        if u.hostname != 'localhost':
            return r.abort()
        path = root / u.path.lstrip('/')
        if u.path == '/js/fees-ui.js':
            # Exercise the actual private renderer without exporting test hooks to users.
            return r.fulfill(content_type='application/javascript',body=path.read_text().replace(
                'window.FeesUI = {','window.FeesUI = {compute, buildReport,'))
        return r.fulfill(path=str(path))

    page.route('**/*', route)
    page.goto('http://localhost/index.html')
    page.evaluate("""() => {
      window.sample = cfg => {
        const base={name:'ليان عمر الحسن',fatherName:'عمر',fileNo:'1742',branch:'إدلب',preparer:'منظّم التقرير',birthDate:'1960-01-01',joinDate:'2023-05-28'};
        if(cfg.type){
          const c={...base,joinDate:'1997-01-01',retirementDate:'2026-04-01',medicalDate:'2026-04-03',deathDate:'2026-05-03',untilMonth:'2026-11',
            includeAid:true,requestedHalfAid:true,service:{mode:'manual',manual:{y:29,m:3}},status:'inService',
            heirs:['spouse','daughter','son','daughter'].map((relation,i)=>({relation,birth:'2012-01-01',name:['سلمى','ميس','سامي','ليان'][i]})),...cfg};
          const R=PensionCalc.computeCase(c);
          if(R.errors.length) throw Error(R.errors);
          return PensionReport.render(c,R,{letterhead:Letterhead.html({})});
        }
        const c={...base,scope:'both',kinds:['new','traineeToMaster'],masterDate:'2026-01-08',ageMode:'direct',ageDirect:'30',status:'other',statusYear:'2026',
          eventDate:'2022-06-01',decisionDate:'2026-01-02',lastPaidYear:'2021',annFrom:'2021',annTo:'2026',clearance:true,
          yearState:{},itemState:{},...cfg};
        localStorage.setItem(KEY_FSET,JSON.stringify(cfg.settings||{}));
        if(cfg.mixed){
          const items=FeesUI.compute(c).items;
          for (const [i,s] of ['paid','cancel','exempt'].entries()) c.itemState[items[i].key]={s,reason:'مستند '+i,date:'2025-02-01'};
        }
        const result=FeesUI.compute(c);
        if(result.errors.length) throw Error(result.errors);
        const html=FeesUI.buildReport(c,result,c.short,c.due,c.sign!==false);
        const doc=new DOMParser().parseFromString(html,'text/html');
        for(const cls of ['.lead .v','.final .v']) if(doc.querySelector(cls).textContent!==PensionCalc.fmt(result.total)+' ل.س') throw Error(cls);
        if (!!doc.querySelector('.sign') !== (c.sign!==false)) throw Error('signatures');
        if(result.total && !doc.querySelector('.op-summary')) throw Error('missing subtotal');
        for (const [fund,total] of [['tc',result.centralTotal],['tb',result.branchTotal]]) {
          const table = doc.querySelector('.fund-detail.'+fund);
          if (table && table.querySelector('.fund-total .n').textContent!==PensionCalc.fmt(total))
            throw Error('fund total '+fund);
        }
        if (doc.querySelector('.split-summary')) {
          const amount = sel => [...doc.querySelectorAll('.split-summary .op-total '+sel)]
            .reduce((sum,el)=>sum+Number(el.textContent.replaceAll(',','')),0);
          if (amount('.share-central')!==result.centralTotal || amount('.share-branch')!==result.branchTotal ||
              amount('td.n')!==result.total) throw Error('operation totals');
        }
        // مجموع كل عملية ولكل جهة يظهر في كل أنواع التقرير
        if(result.total && result.scope==='both' && !doc.querySelector('.split-summary')) throw Error('operation and party totals');
        if(cfg.zero && result.total!==0) throw Error('zero case');
        if(cfg.notes && !doc.querySelector('.general-note').textContent.includes(cfg.notes)) throw Error('notes');
        return html;
      };
    }""")
    cases = {k:dict(kinds=[k]) for k in ['new','traineeToMaster','transfer','cancelSelf','reCancel','omitted','admStruck','secStruck','annualOnly']}
    cases.update({k:dict(type=k) for k in ['ordinary','health','heirs']})
    for short,due,sign in product([False,True],repeat=3):
        cases[f'multi-{int(short)}{int(due)}{int(sign)}']=dict(short=short,due=due,sign=sign,exempt={'new':{'branch':True,'reason':'قرار الفرع'}})
    cases.update(single_due=dict(scope="central",due=True,short=True), single_branch=dict(scope="branch",due=True,short=True),
                 central=dict(scope='central'),branch=dict(scope='branch'),
                 mixed=dict(mixed=True,yearState={'c2024':{'s':'exempt','reason':'قرار'},'c2025':{'s':'paid','reason':'إيصال'},'b2026':{'s':'cancel','reason':'تصحيح'}}),
                 zero=dict(kinds=['transfer'],zero=True,exempt={'transfer':dict(branch=True,central=True,reason='قرار النقابة')}),
                 empty=dict(settings={'lhOn':False,'fontSize':'s'},name='',branch='',fatherName='',fileNo=''),
                 large=dict(settings={'lhLogo':'none','fontSize':'l'}, name='اسم طويل للاختبار '*6,notes='ملاحظة للاختبار ومراجعة المستندات. '*40,brFee={'traineeToMaster':'1234567890123'}),
                 receipt=dict(receiptNo='2997',receiptDate='2026-06-22'))
    cases['statement']=dict(short=True,due=True,name='سامي أحمد العلي',fatherName='وليد',fileNo='2348',
        notes='يرجى إرفاق نسخة من الإيصال بإضبارة المحامي.',
        exempt={k:dict(branch=True,reason='قرار الفرع') for k in ['new','traineeToMaster']})
    cases['mixed_summary']=dict(cases['statement'],mixed=True,yearState={'c2024':{'s':'paid'},'b2026':{'s':'exempt','reason':'قرار'}})
    cases['extended']=dict(cases['statement'],name='عبد الرحمن محمد عبد الله الحسن اليوسف',notes='يرجى إرفاق نسخة من الإيصال بإضبارة المحامي، ومطابقة الاسم الثلاثي مع قيد النفوس، وتسليم الأصل إلى الخازن قبل نهاية الشهر، ومراجعة الفرع لاستلام الهوية النقابية بعد اكتمال الأوراق المطلوبة.',
        memberNo='321456',receiptNo='45678',receiptDate='2026-06-22')
    cases['both_full']=dict(cases['extended'],exempt={},receiptNo='')
    cases['light']=dict(short=True,due=True,scope='central',kinds=['transfer'])
    cases['statement_large_font']=dict(cases['statement'],settings={'fontSize':'l'})
    doc = browser.new_page(offline=True)
    for name,cfg in cases.items():
        print(name,flush=True)
        html = page.evaluate("async cfg=>PensionReport.portable(sample(cfg),'اختبار')",cfg)
        statement = cfg.get('short') and cfg.get('due')
        assert html.count('data:font/woff;base64,') == (4 if statement else 2)
        doc.set_content(html)
        doc.evaluate('document.fonts.ready')
        fonts = ['IBM Plex Sans Arabic']*2 if statement else ['Noto Arabic Report','Cairo Report']
        for selector,font in zip(['.rpt h1','.rpt .v'],fonts):
            assert doc.locator(selector).first.evaluate('(el,font)=>getComputedStyle(el).fontFamily.includes(font)',font)
            assert doc.evaluate('font=>document.fonts.check(`16px "${font}"`)',font)
        assert doc.evaluate("""() => {
          const nodes = ['.tc','.tb','.waivers','.general-note'].map(s=>document.querySelector(s)).filter(Boolean);
          return nodes.every((n,i)=>!i || (nodes[i-1].compareDocumentPosition(n)&4));
        }"""), name
        for width in [320,390,820,1180,1366]:
            doc.set_viewport_size(dict(width=width,height=900))
            issues=doc.evaluate("""() => [...document.querySelectorAll('html,.rpt,.rpt *')].filter(el=>
               el.clientWidth && !(el.closest('thead') && getComputedStyle(el.closest('thead')).clipPath !== 'none') && el.scrollWidth>el.clientWidth+2).map(el=>el.tagName+'.'+el.className)""")
            assert not issues,(name,width,issues)
        doc.pdf(path=out/(name+'.pdf'),format='A4',print_background=True)
        if statement:
            info = check_output(['pdfinfo',out/(name+'.pdf')],text=True)
            assert any(line.split()==['Pages:', '1'] for line in info.splitlines()),name
            if name == 'statement':
                assert doc.locator('.balance td:last-child').all_text_contents()==['10,000','3,000','13,000 ل.س']
                assert doc.locator('.waivers .waiver-row').count()==2
                assert doc.locator('.part-total .n').all_text_contents()==['2,550']
                assert doc.locator('.op-total .n').all_text_contents()==['2,550','950','9,500']
                assert doc.locator('.op-total .share-branch').all_text_contents()==['0','0','3,000']
    assert not errors, errors
    browser.close()
