const fs=require('fs'),path=require('path'),{spawn}=require('child_process');
const root='d:/Online_Global_Tution',migDir=root+'/infra/database/migrations';
const dir=path.join(__dirname,'pgdata');
(async()=>{
 const {default:EP}=await import('file:///C:/Users/dell/AppData/Local/Temp/claude/s/562241578325/scratchpad/validate/node_modules/embedded-postgres/dist/index.js');
 fs.rmSync(dir,{recursive:true,force:true});
 const pg=new EP({databaseDir:dir,user:'postgres',password:'postgres',port:55440,persistent:false,initdbFlags:['--encoding=UTF8','--locale=C'],onLog:()=>{}});
 await pg.initialise();await pg.start();
 const db=pg.getPgClient();await db.connect();
 for(const f of fs.readdirSync(migDir).filter(f=>f.endsWith('.sql')).sort()){try{await db.query(fs.readFileSync(path.join(migDir,f),'utf8'))}catch(e){console.log('MIG FAIL',f,e.message)}}
 console.log('migrations applied');
 const env={...process.env,PORT:'3002',SKIP_DB_CONNECT:'true',THROTTLE_LIMIT:'5000',CORS_ORIGINS:'http://localhost:3001',DATABASE_URL:'postgresql://postgres:postgres@127.0.0.1:55440/postgres?connection_limit=3&sslmode=disable'};
 const child=spawn('node',['dist/main.js'],{cwd:root+'/services/api',env});
 let log='';const w=d=>{log+=d;fs.appendFileSync(path.join(__dirname,'api.out'),d)};child.stdout.on('data',w);child.stderr.on('data',w);
 for(let i=0;i<60&&!log.includes('successfully started');i++)await new Promise(r=>setTimeout(r,1000));
 console.log('READY');
 setInterval(()=>{},1<<30);
})().catch(e=>{console.log('Error',e.stack);process.exit(1)});
