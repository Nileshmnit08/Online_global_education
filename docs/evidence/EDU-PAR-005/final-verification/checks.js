const {U}=require('./ids.json');const fs=require('fs');
const base='http://localhost:3002/api/v1';
const get=async(t,p)=>{const r=await fetch(base+p,{headers:t?{Authorization:'Bearer '+t}:{}});const txt=await r.text();return{status:r.status,txt}};
const out=[];let fail=0;
const chk=async(name,tok,p,exp,{has=[],not=[]}={})=>{const r=await get(tok,p);let ok=exp.includes(r.status);const notes=[];
 for(const h of has){if(!r.txt.includes(h)){ok=false;notes.push('missing '+h)}}
 for(const n of not){if(r.txt.includes(n)){ok=false;notes.push('LEAK '+n)}}
 if(!ok)fail++;out.push({name,path:p,status:r.status,expected:exp.join('/'),ok,notes:notes.join(';')});return r};
const A=U.kidA.id,B=U.kidB.id,C=U.kidC.id,D=U.kidD.id,X=U.loner.id;
const pA=U.parentA.token,pB=U.parentB.token,pC=U.parentC.token;
const rc=id=>`/analytics/parents/me/children/${id}/report-card`;
const att=id=>`/parents/me/children/${id}/attendance/monthly`;
const rec=id=>`/parents/me/children/${id}/academic-record`;
(async()=>{
 // auth
 await chk('no token dashboard',null,'/parents/me/dashboard?sections=overview,upcoming',[401]);
 await chk('no token report-card',null,rc(A),[401]);
 await chk('garbage token',  'abc.def.ghi','/parents/me/dashboard',[401]);
 // parentA own children
 await chk('A dashboard overview',pA,'/parents/me/dashboard?sections=overview,upcoming',[200],{has:['kidA','kidB'],not:['kidD','D-OTHER']});
 await chk('A dashboard child B',pA,`/parents/me/dashboard?sections=overview,upcoming&studentId=${B}`,[200],{not:['D-OTHER']});
 await chk('A dashboard child D (not theirs)',pA,`/parents/me/dashboard?sections=overview,upcoming&studentId=${D}`,[403,404]);
 await chk('A dashboard child C (suspended)',pA,`/parents/me/dashboard?sections=overview,upcoming&studentId=${C}`,[403,404]);
 await chk('A dashboard unrelated loner',pA,`/parents/me/dashboard?sections=overview,upcoming&studentId=${X}`,[403,404]);
 // report card
 await chk('A report-card kidA (VIEW_PROGRESS)',pA,rc(A),[200],{has:['A-SECRET-COURSE'],not:['B-ONLY','D-OTHER']});
 await chk('A report-card kidB (VIEW_PROGRESS)',pA,rc(B),[200],{has:['B-ONLY-COURSE'],not:['A-SECRET','D-OTHER']});
 await chk('A report-card kidD (other family)',pA,rc(D),[403,404],{not:['D-OTHER']});
 await chk('A report-card kidC (suspended)',pA,rc(C),[403,404]);
 await chk('A report-card loner',pA,rc(X),[403,404]);
 await chk('B report-card kidA (other family)',pB,rc(A),[403,404],{not:['A-SECRET']});
 await chk('B report-card kidD',pB,rc(D),[200],{has:['D-OTHER-FAMILY-COURSE'],not:['A-SECRET','B-ONLY']});
 await chk('C(unlinked parent) report-card kidA',pC,rc(A),[403,404],{not:['A-SECRET']});
 await chk('C(unlinked parent) dashboard',pC,'/parents/me/dashboard?sections=overview,upcoming',[200]);
 // section-level permissions
 await chk('A attendance kidA (VIEW_ATTENDANCE)',pA,att(A),[200]);
 await chk('A attendance kidB (no VIEW_ATTENDANCE)',pA,att(B),[403]);
 await chk('A attendance kidD',pA,att(D),[403,404]);
 await chk('B attendance kidD (no perm)',pB,att(D),[403]);
 await chk('A academic-record kidA (RESULTS/ASSIGNMENTS)',pA,rec(A),[200]);
 await chk('A academic-record kidB (no perm)',pA,rec(B),[403]);
 await chk('A academic-record kidD',pA,rec(D),[403,404]);
 await chk('A assignments list',pA,'/parents/me/children/assignments',[200],{not:['D-OTHER']});
 await chk('A classes summary',pA,'/parents/me/children/classes/summary',[200],{not:['D-OTHER']});
 // student calling parent endpoints
 for(const [n,t] of [['kidA',U.kidA.token],['loner',U.loner.token]]){
  await chk(n+' -> parent dashboard',t,'/parents/me/dashboard?sections=overview,upcoming',[403,200],{not:['kidB','D-OTHER']});
  await chk(n+' -> report-card of own guardian child',t,rc(B),[403,404],{not:['B-ONLY']});
  await chk(n+' -> attendance kidA',t,att(A),[403,404],{not:['A-SECRET']});
 }
 // notifications: student endpoint returns only own; parent token on student endpoint
 await chk('kidA notifications own',U.kidA.token,'/students/me/notifications',[200],{has:['A-SECRET-NOTICE'],not:['B-ONLY-NOTICE','D-OTHER-NOTICE']});
 await chk('parentA notifications (own inbox, not children)',pA,'/students/me/notifications',[200,403],{not:['A-SECRET-NOTICE','B-ONLY-NOTICE','D-OTHER']});
 await chk('parentA unread-count',pA,'/students/me/notifications/unread-count',[200,403]);
 // IDOR variants
 await chk('malformed id',pA,rc('not-a-uuid'),[400,403,404]);
 await chk('random uuid',pA,rc('00000000-0000-4000-8000-000000000000'),[403,404]);
 fs.writeFileSync('results.json',JSON.stringify(out,null,1));
 console.table(out.map(o=>({name:o.name,status:o.status,exp:o.expected,ok:o.ok,notes:o.notes})));
 console.log('FAILS',fail,'of',out.length);
})();
