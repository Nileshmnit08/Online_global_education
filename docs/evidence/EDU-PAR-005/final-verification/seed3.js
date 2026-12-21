const {Client}=require('C:/Users/dell/AppData/Local/Temp/claude/s/562241578325/scratchpad/validate/node_modules/pg');
const {U}=require('./ids.json');
(async()=>{
 const db=new Client({connectionString:'postgresql://postgres:postgres@127.0.0.1:55440/postgres'});await db.connect();
 try{for(const [k,t] of [['kidA','A-SECRET-NOTICE'],['kidB','B-ONLY-NOTICE'],['kidD','D-OTHER-NOTICE']])
  await db.query("insert into notifications (recipient_user_id,user_id,payload,notification_type,category,title,message,source_module,priority) values ($1,$1,'{}','ANNOUNCEMENT','ACADEMIC',$2::text,$2::text,'TEST','NORMAL')",[U[k].id,t]);console.log('ok')}catch(e){console.log('ERR',e.message)}
 await db.end();process.exit(0);
})();
