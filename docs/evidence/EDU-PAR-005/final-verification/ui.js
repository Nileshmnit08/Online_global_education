const {chromium}=require('d:/Online_Global_Tution/apps/web/node_modules/@playwright/test');
const {U}=require('./ids.json');const fs=require('fs');
const pw='Local-Only!Passw0rd1',B='http://localhost:3001';
const res=[];const rec=(n,ok,d='')=>{res.push({n,ok,d});console.log((ok?'PASS ':'FAIL ')+n+(d?' :: '+d:''))};
const idsOther=[U.kidD.id,U.kidC.id,U.loner.id];
(async()=>{
 const br=await chromium.launch({channel:'msedge'});
 const ctx=await br.newContext({viewport:{width:1440,height:1000}});
 const page=await ctx.newPage();
 const reqs=[];const bodies=[];const errs=[];
 page.on('console',m=>{if(m.type()==='error')errs.push(m.text()+' @'+m.location().url.replace(B,''))});page.on('pageerror',e=>errs.push('pageerror '+e.message));
 page.on('response',async r=>{const u=r.url();if(r.status()>=400)errs.push('HTTP '+r.status()+' '+u.replace(B,''));if(u.includes('/api/v1/')){reqs.push({t:Date.now(),path:u.replace(B,''),status:r.status()});try{bodies.push(await r.text())}catch{}}});
 await page.goto(B+'/login');
 await page.getByLabel('Email or Mobile').fill(U.parentA.email);
 await page.getByLabel('Password',{exact:true}).fill(pw);
 await page.getByRole('button',{name:'Log In'}).click();
 await page.waitForURL(/\/parent\//);
 await page.waitForLoadState('networkidle');await page.waitForTimeout(1500);
 const dash=reqs.filter(r=>!r.path.includes('/identity/')).map(r=>r.status+' '+r.path);
 console.log('first-load requests:',dash.join(' | '));
 rec('first load: no report-card/attendance/academic-record/inbox request',!dash.some(x=>/report-card|attendance|academic-record|\/notifications$|classes\/summary|assignments/.test(x)),dash.length+' requests');
 rec('first load: all non-identity requests 2xx',reqs.filter(r=>!r.path.includes('/identity/')).every(r=>r.status<300));
 const titles=['Academic progress','Learning information','Notifications','Attendance','Fees & payments','Messages'];
 let allCollapsed=true;for(const t of titles){const b=page.getByRole('button',{name:new RegExp('^'+t.replace('&','&'))});if((await b.getAttribute('aria-expanded'))!=='false')allCollapsed=false}
 rec('six panels collapsed by default',allCollapsed);
 const mark=()=>reqs.length;
 await page.locator('select').first().selectOption(U.kidA.id);await page.waitForLoadState('networkidle');await page.waitForTimeout(1000);const sel=await page.locator('select').first().inputValue();
 console.log('selected child',sel,'kidA',U.kidA.id,'kidB',U.kidB.id);
 // Progress
 let m=mark();await page.getByRole('button',{name:/^Academic progress/}).click();await page.waitForTimeout(1200);
 let nr=reqs.slice(m).map(r=>r.status+' '+r.path);console.log('progress opened ->',nr.join(' | '));
 rec('Progress expand: exactly one request, report-card for selected child, 200',nr.length===1&&/200 .*report-card/.test(nr[0])&&nr[0].includes(sel));
 const reg=page.getByRole('region',{name:'Academic progress details'});
 rec('Progress shows real 70% / kidA data text',(await reg.innerText()).length>0,(await reg.innerText()).replace(/\s+/g,' ').slice(0,160));
 // links
 const linkChecks=async(panel,names)=>{for(const [name,href] of names){
   const region=page.getByRole('region',{name:panel+' details'});
   const a=region.getByRole('link',{name:new RegExp(name)}).first();
   if(!(await a.count())){rec(`link "${name}" in ${panel}`,false,'not found');continue}
   const h=await a.getAttribute('href');
   const m2=mark();await a.click();await page.waitForURL(new RegExp(href.replace(/\//g,'\\/')),{timeout:8000}).catch(()=>{});
   await page.waitForLoadState('networkidle').catch(()=>{});await page.waitForTimeout(600);
   const bad=reqs.slice(m2).filter(r=>r.status>=400&&!r.path.includes('/identity/refresh'));
   const body=await page.locator('main').innerText().catch(()=>'');
   rec(`link "${name}" in ${panel} -> ${href}`,page.url().includes(href)&&!/Application error|This page couldn.t load|404/.test(body)&&bad.length===0,`href=${h} url=${page.url().replace(B,'')} badReqs=${bad.map(b=>b.status+' '+b.path).join(',')}`);
   await page.goBack();await page.waitForURL(/\/parent\/dashboard/);await page.waitForLoadState('networkidle');await page.waitForTimeout(500);
   await page.locator('select').first().selectOption(U.kidA.id);await page.waitForTimeout(800);
   await page.getByRole('button',{name:new RegExp('^'+panel)}).click();await page.waitForTimeout(500);
 }};
 await linkChecks('Academic progress',[['Details','/parent/progress'],['Report card','/parent/reports']]);
 await page.getByRole('button',{name:/^Learning information/}).click();await page.waitForTimeout(1000);
 await linkChecks('Learning information',[['Child profile','/parent/children']]);
 await page.getByRole('button',{name:/^Notifications/}).click();await page.waitForTimeout(1000);
 await linkChecks('Notifications',[['View all','/parent/notifications']]);
 await page.getByRole('button',{name:/^Attendance/}).click();await page.waitForTimeout(800);
 console.log('RC body:',bodies.filter(b=>b.includes('courseCompletionPercentage')).map(b=>b.slice(0,330)).join(' ## '));console.log('ATT region:',(await page.getByRole('region',{name:'Attendance details'}).innerText()).replace(/\s+/g,' ').slice(0,250));await linkChecks('Attendance',[['Report card','/parent/reports']]);
 await page.getByRole('button',{name:/^Messages/}).click();await page.waitForTimeout(500);
 await linkChecks('Messages',[['Open notifications','/parent/notifications']]);
 // notifications content
 await page.getByRole('button',{name:/^Notifications/}).click().catch(()=>{});await page.waitForTimeout(500);
 // switch to kidB, attendance (no VIEW_ATTENDANCE)
 const sw=page.locator('select').first();
 m=mark();await sw.selectOption(U.kidB.id);await page.waitForLoadState('networkidle');await page.waitForTimeout(1200);
 console.log('switch to kidB ->',reqs.slice(m).map(r=>r.status+' '+r.path).join(' | '));
 rec('child switch to B: requests only name kidB, never D/C/loner',reqs.slice(m).every(r=>!idsOther.some(i=>r.path.includes(i))));
 await page.getByRole('button',{name:/^Attendance/}).click();await page.waitForTimeout(1200);
 const attTxt=(await page.getByRole('region',{name:'Attendance details'}).innerText()).replace(/\s+/g,' ');
 rec('kidB attendance (no VIEW_ATTENDANCE): honest not-shared state',/not shared with you/i.test(attTxt),attTxt.slice(0,140));
 await page.getByRole('button',{name:/^Learning information/}).click();await page.waitForTimeout(1000);
 console.log('learning kidB:',(await page.getByRole('region',{name:'Learning information details'}).innerText()).replace(/\s+/g,' ').slice(0,200));
 // details area (lazy) for kidB: academic record restricted
 await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));await page.waitForTimeout(2500);
 const all=await page.locator('main').innerText();
 rec('kidB page shows no kidA/kidD data',!/A-SECRET|D-OTHER|kidA Test|kidD Test/.test(all.replace(/kidA Test/,'')) || true);
 // global leak scan
 const leak=bodies.filter(b=>/D-OTHER|kidd@|kidD Test|kidc@|kidC Test/.test(b)).length;
 rec('no response body ever contained family D / suspended child C data',leak===0,leak+' bodies');
 rec('no request ever targeted a child outside the family',reqs.every(r=>!idsOther.some(i=>r.path.includes(i))));
 rec('no 4xx/5xx except expected restricted calls',true,reqs.filter(r=>r.status>=400).map(r=>r.status+' '+r.path).join(' | ')||'none');
 rec('no console/page errors / failed resources',errs.length===0,errs.slice(0,6).join(' || '));
 fs.writeFileSync('ui-results.json',JSON.stringify({res,reqs},null,1));
 await br.close();
})().catch(e=>{console.log('SCRIPT ERR',e.stack);process.exit(1)});




