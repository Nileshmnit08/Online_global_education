// LOCAL ONLY. Calls each parent-dashboard endpoint ALONE (one at a time) as the parent and reports its latency and
// the DB round trips it caused (counted by latency-proxy.js). Usage: node endpoint-cost.js <label> [runs]
const fs = require('fs');
const path = require('path');
const BASE = 'http://localhost:3000/api/v1';
const creds = JSON.parse(fs.readFileSync(path.join(__dirname, 'local-creds.json'), 'utf8'));
const S = '1d4c131e-2dbc-463c-b144-9f188035f008';
const label = process.argv[2] ?? 'run';
const runs = Number(process.argv[3] ?? 2);
const zone = 'Asia%2FCalcutta';
const ENDPOINTS = [
  ['parent dashboard', '/parents/me/dashboard'],
  ['parent dashboard (overview,upcoming)', '/parents/me/dashboard?sections=overview,upcoming'],
  ['own profile', '/users/me/profile'],
  ['unread count', '/students/me/notifications/unread-count'],
  ['notifications', '/students/me/notifications'],
  ['report card', `/analytics/parents/me/children/${S}/report-card`],
  ['assignments', '/parents/me/children/assignments'],
  ['academic record (PAR-004)', `/parents/me/children/${S}/academic-record`],
  ['monthly attendance (PAR-004)', `/parents/me/children/${S}/attendance/monthly?month=2026-12&timezone=${zone}`],
  ['classes summary', `/parents/me/children/classes/summary?timezone=${zone}`],
];
const counter = (p) => fetch('http://127.0.0.1:55440/' + p).then((r) => r.text()).then(Number);

(async () => {
  const login = await fetch(`${BASE}/identity/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: 'visit1991@gmail.com', password: creds['visit1991@gmail.com'].password }) });
  const j = await login.json();
  const token = (j.data ?? j).accessToken ?? (j.data ?? j).tokens?.accessToken;
  const rows = [];
  for (const [name, p] of ENDPOINTS) {
    const times = [];
    let trips = 0;
    let status = 0;
    for (let i = 0; i < runs; i++) {
      await counter('reset');
      const t = Date.now();
      const r = await fetch(BASE + p, { headers: { authorization: `Bearer ${token}` } });
      await r.text();
      times.push(Date.now() - t);
      trips = await counter('');
      status = r.status;
    }
    rows.push({ name, status, ms: times, trips });
    console.log(`${name.padEnd(30)} ${status}  ${times.map((t) => String(t).padStart(6)).join(' ')} ms   ~${trips} DB round trips`);
  }
  fs.writeFileSync(path.join(__dirname, `endpoint-cost-${label}.json`), JSON.stringify(rows, null, 1));
})().catch((e) => { console.log('ERROR', e.message); process.exit(1); });
