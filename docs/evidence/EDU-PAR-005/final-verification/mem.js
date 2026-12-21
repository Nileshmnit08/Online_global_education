const {chromium}=require('d:/Online_Global_Tution/apps/web/node_modules/@playwright/test');
const {U}=require('./ids.json');const fs=require('fs');
const pw='Local-Only!Passw0rd1',B='http://localhost:3001';
(async()=>{
 const br=await chromium.launch({channel:'msedge',args:['--js-flags=--expose-gc']});
 const ctx=await br.newContext({viewport:{width:1440,height:1000}});
 await ctx.addInitScript(()=>{
  const st=window.__res={io:0,ioLive:0,iv:0,ivLive:new Set(),ro:0,roLive:0,lis:0};
  const IO=window.IntersectionObserver;
  window.IntersectionObserver=class extends IO{constructor(...a){super(...a);st.io++;st.ioLive++;this.__l=1;}disconnect(){if(this.__l){this.__l=0;st.ioLive--;}super.disconnect()}};
  const si=window.setInterval,ci=window.clearInterval;
  window.setInterval=(...a)=>{const id=si(...a);st.iv++;st.ivLive.add(id);return id};window.clearInterval=id=>{st.ivLive.delete(id);return ci(id)};
 });
 const page=await ctx.newPage();const cdp=await ctx.newCDPSession(page);
 await cdp.send('Performance.enable');
 const reqs=[];page.on('request',r=>{if(r.url().includes('/api/v1/'))reqs.push({t:Date.now(),u:r.url().replace(B,'')})});
 const snap=async(label)=>{await cdp.send('HeapProfiler.collectGarbage');await cdp.send('HeapProfiler.collectGarbage');await page.waitForTimeout(300);
  const m=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));
  const r=await page.evaluate(()=>({io:__res.io,ioLive:__res.ioLive,ivLive:__res.ivLive.size,dom:document.getElementsByTagName('*').length}));
  const o={label,heapMB:+(m.JSHeapUsedSize/1048576).toFixed(2),nodes:m.Nodes,listeners:m.JSEventListeners,documents:m.Documents,...r};console.log(JSON.stringify(o));return o};
 await page.goto(B+'/login');await page.getByLabel('Email or Mobile').fill(U.parentA.email);await page.getByLabel('Password',{exact:true}).fill(pw);await page.getByRole('button',{name:'Log In'}).click();
 await page.waitForURL(/\/parent\//);await page.waitForLoadState('networkidle');await page.waitForTimeout(1500);
 await page.locator('select').first().selectOption(U.kidA.id);await page.waitForTimeout(800);
 const titles=['Academic progress','Learning information','Notifications','Attendance','Fees & payments','Messages'];
 const out=[];
 out.push(await snap('baseline (collapsed)'));
 const cycle=async(n)=>{for(let i=0;i<n;i++){for(const t of titles){const b=page.getByRole('button',{name:new RegExp('^'+t)});await b.click();await page.waitForTimeout(40);}await page.getByRole('button',{name:/^Messages/}).click();await page.waitForTimeout(40);}};
 await cycle(5);out.push(await snap('after 5 warm-up rounds (30 toggles)'));
 const r0=reqs.length;
 for(let k=1;k<=3;k++){await cycle(30);out.push(await snap(`after +30 rounds x6 panels (round set ${k}, ${k*180} more toggles)`))}
 console.log('requests during 540 toggles (cached):',reqs.length-r0);
 // child switch cycles
 const sel=page.locator('select').first();
 for(let i=0;i<20;i++){await sel.selectOption(i%2?U.kidA.id:U.kidB.id);await page.waitForTimeout(120);await page.getByRole('button',{name:/^Academic progress/}).click();await page.waitForTimeout(80)}
 await page.waitForTimeout(1000);out.push(await snap('after 20 child switches with open progress'));
 // route round trips (client side): dashboard -> children -> dashboard
 for(let i=0;i<25;i++){
  const link=page.getByRole('link',{name:/Children|My children/i}).first();
  if(await link.count()){await link.click();await page.waitForURL(/\/parent\/children/);await page.waitForTimeout(150);await page.goBack();await page.waitForURL(/\/parent\/dashboard/);await page.waitForTimeout(150);}
  else{console.log('no children nav link');break}
 }
 await page.waitForTimeout(1000);out.push(await snap('after 25 route round trips dashboard<->children'));
 // scroll lazy section in and out
 for(let i=0;i<10;i++){await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));await page.waitForTimeout(300);await page.evaluate(()=>window.scrollTo(0,0));await page.waitForTimeout(200)}
 out.push(await snap('after 10 scroll in/out of lazy details'));
 // idle polling
 const ri=reqs.length;await page.waitForTimeout(125000);
 console.log('requests during 125 s idle:',reqs.length-ri,reqs.slice(ri).map(r=>r.u).join(' | '));
 out.push(await snap('after 125 s idle'));
 // unmount: navigate away to a different portal page, observers should be 0 live
 await page.goto(B+'/parent/children');await page.waitForTimeout(1000);
 const live=await page.evaluate(()=>({ioLive:__res.ioLive,iv:__res.ivLive.size}));console.log('after leaving dashboard (new document):',JSON.stringify(live));
 fs.writeFileSync('mem.json',JSON.stringify({out,idleRequests:reqs.length-ri},null,1));
 await br.close();
})().catch(e=>{console.log('ERR',e.stack);process.exit(1)});
