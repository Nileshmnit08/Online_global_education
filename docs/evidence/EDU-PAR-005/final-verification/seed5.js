const {Client}=require('C:/Users/dell/AppData/Local/Temp/claude/s/562241578325/scratchpad/validate/node_modules/pg');
const {U}=require('./ids.json');
(async()=>{const db=new Client({connectionString:'postgresql://postgres:postgres@127.0.0.1:55440/postgres'});await db.connect();const q=(a,b)=>db.query(a,b);
try{
const T=(await fetch('http://localhost:3002/api/v1/identity/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'tutorx@example.test',password:'Local-Only!Passw0rd1',role:'TUTOR'})}).then(r=>r.json())).data.user.id;
const tp=(await q('insert into tutor_profiles (user_id) values ($1) returning id',[T])).rows[0].id;
const mkc=async(kid,code)=>{const c=(await q("select id from courses where course_code=$1",[code])).rows[0].id;
 const lc=(await q("insert into live_classes (course_id,tutor_id,title,scheduled_start_at,scheduled_end_at,provider_code,status,timezone,created_by) values ($1,$2,'[TEST] class','2026-12-01T10:00:00Z','2026-12-01T11:00:00Z','NONE','COMPLETED','UTC',$3) returning id",[c,tp,T])).rows[0].id;
 await q("insert into attendance_records (live_class_id,student_id,status,recorded_by,recorded_at,updated_at) values ($1,$2,'PRESENT'::\"AttendanceStatus\",$3,now(),now())",[lc,U[kid].id,T]);};
await mkc('kidA','COURSE-A-SECRET');await mkc('kidB','COURSE-B-ONLY');await mkc('kidD','COURSE-D-OTHER');
for(const [k,t] of [['parentA','PARENT-A-OWN-NOTICE'],['parentB','PARENT-B-OWN-NOTICE']])
 await q("insert into notifications (recipient_user_id,user_id,payload,notification_type,category,title,message,source_module,priority) values ($1,$1,'{}','ANNOUNCEMENT','ACADEMIC',$2::text,'m','TEST','NORMAL')",[U[k].id,t]);
console.log('seeded2');}catch(e){console.log('ERR',e.message)}
await db.end();process.exit(0)})();
