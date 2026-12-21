const {Client}=require('C:/Users/dell/AppData/Local/Temp/claude/s/562241578325/scratchpad/validate/node_modules/pg');
const {U}=require('./ids.json');const base='http://localhost:3002/api/v1';
const get=async(t,p)=>{const r=await fetch(base+p,{headers:t?{Authorization:'Bearer '+t}:{}});return{s:r.status,t:await r.text()}};
const out=[];const c=(n,ok,d='')=>{out.push({n,ok,d});console.log((ok?'PASS ':'FAIL ')+n+(d?' :: '+d:''))};
(async()=>{
 const db=new Client({connectionString:'postgresql://postgres:postgres@127.0.0.1:55440/postgres'});await db.connect();
 const cb=(await db.query("select id from courses where course_code='COURSE-B-ONLY'")).rows[0].id;
 const tp=(await db.query("select id,user_id from tutor_profiles limit 1")).rows[0];
 const asg=(await db.query("insert into assignments (course_id,title,description,assignment_type,maximum_marks,max_score,passing_marks,start_at,due_at,status,created_by) values ($1,'B-PRIVATE-ASSIGNMENT','x','WRITTEN_HOMEWORK',50,50,20,now()-interval '1 day',now()+interval '7 day','PUBLISHED',$2) returning id",[cb,tp.user_id])).rows[0].id;
 await db.query("insert into assignment_targets (assignment_id,target_type,target_id) values ($1,'STUDENT',$2)",[asg,U.kidB.id]);
 const A=U.kidA.token,Bt=U.kidB.token;
 const eps=['/users/me/profile','/students/me/dashboard','/enrolments/me/courses','/learning/courses','/students/me/assignments','/students/me/examinations','/students/me/classes?tab=upcoming&limit=3','/students/me/notifications','/students/me/notifications/unread-count'];
 for(const e of eps){const a=await get(A,e),b=await get(Bt,e),n=await get(null,e);
  c(`${e}: A 200 / no token 401`,a.s===200&&n.s===401,`A=${a.s} B=${b.s} none=${n.s}`);
  c(`${e}: A body has no B markers`,!/B-ONLY|kidB|B-PRIVATE/.test(a.t));
  c(`${e}: B body has no A markers`,!/A-SECRET|kidA/.test(b.t));}
 // own data present
 c('A sees own course',/A-SECRET-COURSE/.test((await get(A,'/enrolments/me/courses')).t));
 c('B sees own course + own assignment',/B-ONLY-COURSE/.test((await get(Bt,'/enrolments/me/courses')).t)&&/B-PRIVATE-ASSIGNMENT/.test((await get(Bt,'/students/me/assignments')).t));
 // IDOR attempts
 for(const q of ['?studentId='+U.kidB.id,'?userId='+U.kidB.id]){const r=await get(A,'/students/me/assignments'+q);c('A + '+q+' still only own',!/B-PRIVATE/.test(r.t),r.s)}
 const r1=await get(A,'/assignments/'+asg);c('A reads B-only assignment by id denied',[403,404].includes(r1.s)&&!/B-PRIVATE/.test(r1.t),r1.s);
 const r2=await get(Bt,'/assignments/'+asg);c('B reads own assignment by id',r2.s===200,r2.s);
 const r3=await fetch(base+'/assignments/'+asg+'/submissions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+A},body:JSON.stringify({writtenAnswer:'x'})});c('A submits to B-only assignment denied',[403,404].includes(r3.status),r3.status);
 const r4=await get(A,'/assignments/'+asg+'/submissions');c('A lists submissions of B assignment denied',[403,404].includes(r4.s),r4.s);
 // other roles
 for(const [n,t] of [['parent',U.parentA.token]]){const r=await get(t,'/students/me/assignments');c(n+' on student assignments: no student data',!/B-PRIVATE|A-SECRET/.test(r.t),r.s)}
 const bad=await get('abc.def.ghi','/students/me/dashboard');c('garbage token 401',bad.s===401);
 require('fs').writeFileSync('stu-results.json',JSON.stringify(out,null,1));
 console.log('FAILS',out.filter(o=>!o.ok).length,'of',out.length);
 await db.end();process.exit(0)})().catch(e=>{console.log('ERR',e.stack);process.exit(1)});
