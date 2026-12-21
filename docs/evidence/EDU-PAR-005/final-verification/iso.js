const {chromium}=require('d:/Online_Global_Tution/apps/web/node_modules/@playwright/test');
const {U}=require('./ids.json');const pw='Local-Only!Passw0rd1',B='http://localhost:3001';
(async()=>{const br=await chromium.launch({channel:'msedge'});
 for(const who of ['parentA','parentB','parentC']){
  const page=await (await br.newContext({viewport:{width:1440,height:1000}})).newPage();const reqs=[];const bodies=[];
  page.on('response',async r=>{if(r.url().includes('/api/v1/')){reqs.push(r.status()+' '+r.url().replace(B,''));try{bodies.push(await r.text())}catch{}}});
  await page.goto(B+'/login');await page.getByLabel('Email or Mobile').fill(U[who].email);await page.getByLabel('Password',{exact:true}).fill(pw);await page.getByRole('button',{name:'Log In'}).click();
  await page.waitForURL(/\/parent\//);await page.waitForLoadState('networkidle');await page.waitForTimeout(1200);
  for(const t of ['Academic progress','Notifications','Attendance']){await page.getByRole('button',{name:new RegExp('^'+t)}).click();await page.waitForTimeout(900)}
  await page.getByRole('button',{name:/^Notifications/}).click();await page.waitForTimeout(900);
  const notif=(await page.getByRole('region',{name:'Notifications details'}).innerText().catch(()=>'')).replace(/\s+/g,' ').slice(0,160);
  await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));await page.waitForTimeout(2500);
  const main=await page.locator('main').innerText();
  const others={parentA:['kidD','kidC','D-OTHER','PARENT-B'],parentB:['kidA','kidB','kidC','A-SECRET','B-ONLY','PARENT-A'],parentC:['kidA','kidB','kidD','A-SECRET','D-OTHER','PARENT-A','PARENT-B']}[who];
  const leakDom=others.filter(o=>main.includes(o)),leakApi=others.filter(o=>bodies.some(b=>b.includes(o)));
  console.log(who,'| select options:',await page.locator('select option').allInnerTexts().catch(()=>[]),'| notif panel:',notif,'| DOM leaks:',leakDom.join(',')||'none','| API-body leaks:',leakApi.join(',')||'none','| reqs>=400:',reqs.filter(r=>+r.slice(0,3)>=400).join(',')||'none');
  console.log('  requests:',reqs.filter(r=>!r.includes('/identity/')).map(r=>r.replace('/api/v1','')).join(' | '));
 }
 await br.close()})();
