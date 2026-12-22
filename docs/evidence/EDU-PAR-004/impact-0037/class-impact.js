// 0037 impact: GET every class-related endpoint as each role against the LOCAL API on the production-shaped
// throwaway DB (0037 rolled back, schema diff vs live = 0 lines). Read-only requests. Prints status + error code only.
const fs = require('fs');
const path = require('path');
const BASE = 'http://localhost:3000/api/v1';
const creds = JSON.parse(fs.readFileSync(path.join(__dirname, 'local-creds.json'), 'utf8'));
const S = '1d4c131e-2dbc-463c-b144-9f188035f008';

async function login(email) {
  const r = await fetch(`${BASE}/identity/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: email, password: creds[email].password }) });
  const j = await r.json().catch(() => ({}));
  const b = j.data ?? j;
  return b.accessToken ?? b.tokens?.accessToken;
}
async function get(token, p) {
  const r = await fetch(`${BASE}${p}`, { headers: { authorization: `Bearer ${token}` } });
  const j = await r.json().catch(() => null);
  return { status: r.status, data: j?.data, code: j?.error?.code, msg: j?.error?.message };
}
const rows = [];
async function probe(role, token, p, label) {
  const r = await get(token, p);
  const line = `${r.status >= 500 ? 'BROKEN' : r.status >= 400 ? 'REFUSED' : 'OK    '} | ${String(r.status).padEnd(3)} | ${role.padEnd(7)} | ${label} | ${p.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id')}${r.code ? ' | ' + r.code : ''}`;
  rows.push(line);
  console.log(line);
  return r;
}

(async () => {
  const parent = await login('visit1991@gmail.com');
  const student = await login('testnilesh123@gmail.com');
  const tutor = await login('test123@gmail.com');
  if (!parent || !student || !tutor) throw new Error('login failed');

  // Pick a test class id straight from a query that does not touch 0037 columns.
  const att = await get(parent, `/parents/me/children/${S}/attendance/monthly?month=2026-11`);
  const classId = att.data?.days?.flatMap((d) => d.classes ?? []).find((c) => c.classId)?.classId;

  await probe('student', student, '/students/me/classes', 'Student: My classes list');
  await probe('student', student, '/students/me/classes/summary', 'Student: classes summary / dashboard tile');
  await probe('student', student, '/students/me/classes/filters', 'Student: class filters');
  await probe('student', student, '/students/me/classes/group-sessions', 'Student: group sessions (0037 feature)');
  if (classId) await probe('student', student, `/students/me/classes/${classId}`, 'Student: class detail');
  await probe('student', student, '/students/me/attendance', 'Student: my attendance');
  await probe('student', student, '/students/me/notifications', 'Student: notifications inbox (runs reminder sync)');

  await probe('tutor', tutor, '/tutors/me/classes', 'Tutor: classes list');
  await probe('tutor', tutor, '/tutors/me/classes/summary', 'Tutor: classes summary');
  await probe('tutor', tutor, '/tutors/me/classes/filters', 'Tutor: class filters');
  if (classId) await probe('tutor', tutor, `/tutors/me/classes/${classId}`, 'Tutor: class detail');
  if (classId) await probe('tutor', tutor, `/tutors/me/classes/${classId}/attendance`, 'Tutor: take attendance');
  await probe('tutor', tutor, '/tutors/me/services', 'Tutor: my services (venue columns)');

  await probe('parent', parent, '/parents/me/children/classes', 'Parent: children classes');
  await probe('parent', parent, '/parents/me/children/classes/summary', 'Parent: classes summary');
  if (classId) await probe('parent', parent, `/parents/me/children/${S}/classes/${classId}`, 'Parent: class detail');
  await probe('parent', parent, '/parents/me/dashboard', 'Parent: dashboard');
  await probe('parent', parent, `/parents/me/children/${S}/attendance/monthly?month=2026-11`, 'Parent: monthly attendance (EDU-PAR-004)');
  await probe('parent', parent, `/parents/me/children/${S}/academic-record`, 'Parent: academic record (EDU-PAR-004)');
  await probe('parent', parent, '/students/me/notifications', 'Parent: notifications inbox');
  fs.writeFileSync(path.join(__dirname, 'class-impact-local.txt'), rows.join('\n') + '\n');
})().catch((e) => { console.log('ERROR', e.message); process.exit(1); });

