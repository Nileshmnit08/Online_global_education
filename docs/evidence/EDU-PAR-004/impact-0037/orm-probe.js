// EDU-PAR-004 0037 impact probe. Runs the API's own Prisma query SHAPES, each inside its own READ ONLY transaction
// (PostgreSQL rejects any write). Prints OK/FAIL and the error's last line only; never prints the connection string
// or row contents (only counts / booleans).
// Usage: node orm-probe.js live|local
const path = require('path');
const fs = require('fs');
const api = 'd:/Online_Global_Tution/services/api';
if (process.argv[2] === 'live') {
  const env = fs.readFileSync(path.join(api, '.env'), 'utf8');
  const line = env.split(/\r?\n/).find((l) => /^\s*DATABASE_URL\s*=/.test(l));
  process.env.DATABASE_URL = line.split('=').slice(1).join('=').trim().replace(/^["']|["']$/g, '');
} else {
  process.env.DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:55438/postgres';
}
const { PrismaClient } = require(path.join(api, 'node_modules/@prisma/client'));
const prisma = new PrismaClient({ log: [] });
const withPeople = { participants: true };
const probes = [
  ['control: liveClass.count()', (tx) => tx.liveClass.count()],
  ['control: liveClass select id only', (tx) => tx.liveClass.findFirst({ select: { id: true } })],
  ['classes list/detail: liveClass.findFirst include participants (full row)', (tx) => tx.liveClass.findFirst({ include: withPeople })],
  ['admin dashboard: liveClass.groupBy status', (tx) => tx.liveClass.groupBy({ by: ['status'], _count: { _all: true } })],
  ['class reminders: liveClass.findMany full row', (tx) => tx.liveClass.findMany({ where: { status: 'SCHEDULED' }, include: withPeople, take: 1 })],
  ['tutor attendance list: liveClass select incl. bookingType/deliveryFormat', (tx) => tx.attendanceRecord.findFirst({ select: { id: true, liveClass: { select: { id: true, bookingType: true, deliveryFormat: true } } } })],
  ['class notices: liveClassEvent include liveClass', (tx) => tx.liveClassEvent.findFirst({ include: { liveClass: { include: withPeople } } })],
  ['notification monitor: liveClassEvent include liveClass select id,title', (tx) => tx.liveClassEvent.findFirst({ include: { liveClass: { select: { id: true, title: true } } } })],
  ['EDU-PAR-004 monthly attendance query shape', (tx) => tx.attendanceRecord.findFirst({ where: { liveClass: { status: { not: 'CANCELLED' } } }, select: { id: true, status: true, liveClass: { select: { id: true, title: true, startAt: true, endAt: true, courseId: true } } }, orderBy: [{ liveClass: { startAt: 'asc' } }, { id: 'asc' }] })],
  ['control: tutorService select id only', (tx) => tx.tutorService.findFirst({ select: { id: true } })],
  ['tutor services repository: tutorService.findFirst full row', (tx) => tx.tutorService.findFirst()],
  ['course admin: tutorService.findMany full row', (tx) => tx.tutorService.findMany({ take: 1 })],
];
(async () => {
  for (const [name, run] of probes) {
    try {
      const r = await prisma.$transaction(async (tx) => { await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY'); return run(tx); }, { timeout: 30000 });
      const shape = Array.isArray(r) ? `rows=${r.length}` : typeof r === 'number' ? `count=${r}` : r ? 'row=1' : 'row=0';
      console.log(`OK   | ${name} | ${shape}`);
    } catch (e) {
      const msg = String(e.message).split('\n').filter(Boolean).slice(-1)[0].slice(0, 220);
      console.log(`FAIL | ${name} | ${msg}`);
    }
  }
  await prisma.$disconnect();
})();
