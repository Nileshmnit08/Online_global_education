// Dumps the public schema (columns, constraints, indexes) in a stable text form, inside a READ ONLY transaction.
// Usage: node schema-dump.js live|local <out.txt>. Never prints the connection string; output has no row data.
const path = require('path');
const fs = require('fs');
const { Client } = require(require.resolve('pg', { paths: ['C:/Users/dell/AppData/Local/Temp/claude/s/562241578325/scratchpad/validate'] }));
const api = 'd:/Online_Global_Tution/services/api';
let cfg;
if (process.argv[2] === 'live') {
  const env = fs.readFileSync(path.join(api, '.env'), 'utf8');
  const line = env.split(/\r?\n/).find((l) => /^\s*DATABASE_URL\s*=/.test(l));
  const raw = line.split('=').slice(1).join('=').trim().replace(/^["']|["']$/g, '');
  const u = new URL(raw);
  u.search = '';
  cfg = { connectionString: u.toString(), ssl: { rejectUnauthorized: false } };
} else {
  cfg = { connectionString: 'postgresql://postgres:postgres@127.0.0.1:55438/postgres' };
}
const Q = [
  ['COL', `SELECT table_name||'.'||column_name||' '||data_type||coalesce('('||character_maximum_length||')','')||' '||is_nullable||' default='||coalesce(column_default,'') AS x
           FROM information_schema.columns WHERE table_schema='public' ORDER BY 1`],
  ['CON', `SELECT c.relname||' '||k.conname||' '||pg_get_constraintdef(k.oid) AS x FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid
           JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' ORDER BY 1`],
  ['IDX', `SELECT indexdef AS x FROM pg_indexes WHERE schemaname='public' ORDER BY 1`],
  ['TRG', `SELECT event_object_table||' '||trigger_name AS x FROM information_schema.triggers WHERE trigger_schema='public' ORDER BY 1`],
];
(async () => {
  const db = new Client(cfg);
  await db.connect();
  const out = [];
  try {
    await db.query('BEGIN READ ONLY');
    for (const [tag, sql] of Q) for (const r of (await db.query(sql)).rows) out.push(`${tag} ${r.x}`);
    await db.query('ROLLBACK');
  } finally {
    await db.end();
  }
  fs.writeFileSync(process.argv[3], out.join('\n') + '\n');
  console.log(`${process.argv[2]}: ${out.length} lines`);
})().catch((e) => { console.log('ERROR', String(e.message).slice(0, 200)); process.exit(1); });
