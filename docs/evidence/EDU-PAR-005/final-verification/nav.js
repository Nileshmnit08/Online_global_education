const {chromium}=require('d:/Online_Global_Tution/apps/web/node_modules/@playwright/test');
const {U}=require('./ids.json');
(async()=>{const br=await chromium.launch({channel:'msedge'});const page=await (await br.newContext({viewport:{width:1440,height:1000}})).newPage();
 await page.goto('http://localhost:3001/login');await page.getByLabel('Email or Mobile').fill(U.parentA.email);await page.getByLabel('Password',{exact:true}).fill('Local-Only!Passw0rd1');await page.getByRole('button',{name:'Log In'}).click();await page.waitForURL(/\/parent\//);
 await page.goto('http://localhost:3001/parent/children');await page.waitForLoadState('networkidle');
 console.log('sidebar nav labels:',await page.locator('aside nav, nav').evaluateAll(n=>n.map(x=>x.getAttribute('aria-label'))));
 console.log('"Parent navigation" count:',await page.getByRole('navigation',{name:'Parent navigation'}).count(),'| "Parent Main" count:',await page.getByRole('navigation',{name:'Parent Main'}).count());
 await br.close()})();
