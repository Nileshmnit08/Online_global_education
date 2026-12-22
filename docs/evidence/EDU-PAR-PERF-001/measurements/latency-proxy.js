// LOCAL ONLY. TCP proxy 127.0.0.1:55439 -> 127.0.0.1:55438 that delays every chunk by ONE_WAY_MS in each direction,
// so each PostgreSQL round trip costs ~2 x ONE_WAY_MS, like the production API (Vercel iad1) to the pooler (Tokyo).
// Also counts round trips (client->server chunks) so statements per request can be read off.
const net = require('net');
const ONE_WAY_MS = Number(process.env.ONE_WAY_MS ?? 75);
let sent = 0;
const server = net.createServer((client) => {
  const upstream = net.connect(55438, '127.0.0.1');
  const delay = (from, to, count) => from.on('data', (chunk) => { if (count) sent += 1; setTimeout(() => to.write(chunk), ONE_WAY_MS); });
  delay(client, upstream, true);
  delay(upstream, client, false);
  const close = () => { client.destroy(); upstream.destroy(); };
  client.on('error', close); upstream.on('error', close); client.on('close', close); upstream.on('close', close);
});
server.listen(55439, '127.0.0.1', () => console.log(`LATENCY PROXY READY 55439 -> 55438, ${ONE_WAY_MS} ms each way`));
// Round-trip counter: GET http://127.0.0.1:55440/ returns the count, /reset sets it to 0.
require('http').createServer((req, res) => { if (req.url === '/reset') sent = 0; res.end(String(sent)); }).listen(55440, '127.0.0.1');
