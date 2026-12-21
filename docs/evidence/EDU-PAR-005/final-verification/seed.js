const {Client}=require('C:/Users/dell/AppData/Local/Temp/claude/s/562241578325/scratchpad/validate/node_modules/pg');
const fs=require('fs');
const base='http://localhost:3002/api/v1',pw='Local-Only!Passw0rd1';
const call=async(m,p,b,t)=>{const r=await fetch(base+p,{method:m,headers:{'Content-Type':'application/json',...(t&&{Authorization:'Bearer '+t})},body:b&&JSON.stringify(b)});let j=null;try{j=await r.json()}catch{}return{status:r.status,body:j,data:j?.data}};
(async()=>{
 const db=new Client({connectionString:'postgresql://postgres:postgres@127.0.0.1:55440/postgres'});await db.connect();
 const U={};
 for(const [k,role] of [['parentA','PARENT'],['parentB','PARENT'],['parentC','PARENT'],['kidA','STUDENT'],['kidB','STUDENT'],['kidC','STUDENT'],['kidD','STUDENT'],['loner','STUDENT']]){
  const email=k.toLowerCase()+'@example.test';
  const r=await call('POST','/identity/register',{email,password:pw,role});
  if(r.status>=300){console.log('reg fail',k,r.status,JSON.stringify(r.body).slice(0,200));continue}
  U[k]={email,id:r.data.user.id,token:r.data.accessToken};
  await call('PUT','/users/me/profile',{firstName:k,lastName:'Test',displayName:k+' Test'},r.data.accessToken);
 }
 const link=async(par,kid,label)=>{
  const inv=await call('POST','/parents/me/invitations',{direction:'PARENT_TO_STUDENT',targetEmail:U[kid].email,relationshipType:'GUARDIAN'},U[par].token);
  if(inv.status>=300){console.log('invite fail',label,inv.status,JSON.stringify(inv.body).slice(0,200));return}
  const acc=await call('POST','/parents/invitations/accept',{invitationToken:inv.data.invitationToken},U[kid].token);
  const ver=await call('POST',`/parents/relationships/${acc.data.relationshipId}/verify`,{verificationMethod:'STUDENT_CONFIRMATION',grantConsent:true},U[kid].token);
  console.log('link',label,ver.data?.accessStatus||ver.status);
  return acc.data.relationshipId;
 };
 const R={};
 R.A=await link('parentA','kidA','A');R.B=await link('parentA','kidB','B');R.C=await link('parentA','kidC','C(pending left?)');R.D=await link('parentB','kidD','D');
 const perms=await db.query("select r.id rel, u.email, string_agg(p.permission_code||':'||p.permission_status, ',' order by p.permission_code) perms, r.access_status from student_guardian_relationships r join users u on u.id=r.student_id left join guardian_access_permissions p on p.relationship_id=r.id group by r.id,u.email,r.access_status");
 console.table(perms.rows);
 fs.writeFileSync(__dirname+'/ids.json',JSON.stringify({U,R},null,1));
 await db.end();
})().catch(e=>{console.log('ERR',e.stack);process.exit(1)});
