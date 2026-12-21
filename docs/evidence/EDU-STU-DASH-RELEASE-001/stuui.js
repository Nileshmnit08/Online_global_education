const {chromium}=require('d:/Online_Global_Tution/apps/web/node_modules/@playwright/test');
const {U}=require('./ids.json');const B='http://localhost:3001',pw='Local-Only!Passw0rd1';
(async()=>{const br=await chromium.launch({channel:'msedge',args:['--js-flags=--expose-gc']});
 for(const who of ['kidA','kidB']){
  const ctx=await br.newContext({viewport:{width:1440,height:1000}});const page=await ctx.newPage();const cdp=await ctx.newCDPSession(page);await cdp.send('Performance.enable');
  const reqs=[],bodies=[],errs=[];page.on('response',async r=>{const u=r.url();if(u.includes('/api/v1/')){reqs.push(r.status()+' '+u.replace(B+'/api/v1',''));try{bodies.push(await r.text())}catch{}}else if(r.status()>=400)errs.push(r.status()+' '+u.replace(B,''))});
  page.on('pageerror',e=>errs.push('pageerror '+e.message));
  await page.goto(B+'/login');await page.getByLabel('Email or Mobile').fill(U[who].email);await page.getByLabel('Password',{exact:true}).fill(pw);await page.getByRole('button',{name:'Log In'}).click();
  await page.waitForURL(/\/student\//);await page.waitForLoadState('networkidle');await page.waitForTimeout(2000);
  const api=reqs.filter(r=>!r.includes('/identity/'));const dup=api.filter((r,i)=>api.indexOf(r)!==i);
  console.log(`== ${who}: ${api.length} API requests, duplicates: ${dup.length?dup.join(','):'none'}, non-2xx: ${api.filter(r=>+r.slice(0,3)>=300).join(',')||'none'}`);console.log(api.join('\n'));
  const main=(await page.locator('main').innerText()).replace(/\s+/g,' ');
  console.log('page text:',main.slice(0,420));
  const other=who==='kidA'?['B-ONLY','kidB','B-PRIVATE']:['A-SECRET','kidA'];
  console.log('cross-student leak in DOM:',other.filter(o=>main.includes(o)).join(',')||'none','| in API bodies:',other.filter(o=>bodies.some(b=>b.includes(o))).join(',')||'none');
  // controls
  const links=await page.locator('main a[href^="/student"]').evaluateAll(a=>[...new Set(a.map(x=>x.getAttribute('href')))]);
  const hdr=await page.locator('header a[href^="/student"], nav a[href^="/student"]').evaluateAll(a=>[...new Set(a.map(x=>x.getAttribute('href')))]);
  const all=[...new Set([...links,...hdr])];console.log('student links:',all.join(' '));
  for(const h of all){await page.goto(B+h);await page.waitForLoadState('networkidle').catch(()=>{});const t=await page.locator('main').innerText().catch(()=>'');const st=/Application error|couldn.t load|404/i.test(t);console.log(`  ${h} -> ${page.url().replace(B,'')} ${st?'ERROR-TEXT':'ok'}`)}
  if(who==='kidA'){ // memory/cleanup
   await page.goto(B+'/student/dashboard');await page.waitForTimeout(1500);
   const snap=async l=>{await cdp.send('HeapProfiler.collectGarbage');await cdp.send('HeapProfiler.collectGarbage');const m=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x=>[x.name,x.value]));console.log(l,(m.JSHeapUsedSize/1048576).toFixed(2)+'MB','nodes',m.Nodes,'listeners',m.JSEventListeners)};
   await snap('baseline');const n0=reqs.length;
   for(let i=0;i<30;i++){await page.getByRole('link',{name:/My Courses/}).first().click();await page.waitForURL(/\/student\/courses/);await page.goBack();await page.waitForURL(/\/student\/dashboard/);await page.waitForTimeout(100)}
   await page.waitForTimeout(1000);await snap('after 30 route round trips');
   const n1=reqs.length;await page.waitForTimeout(125000);console.log('requests during 125s idle:',reqs.length-n1);await snap('after idle');
  }
  console.log('errors/failed resources:',errs.join(' | ')||'none');
  await ctx.close();}
 await br.close()})().catch(e=>{console.log('ERR',e.stack);process.exit(1)});
