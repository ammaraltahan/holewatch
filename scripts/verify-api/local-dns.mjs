/** DNS helpers for testing against a server running on this machine (Linux or WSL). */
import { createSocket } from 'node:dgram';
import { Resolver } from 'node:dns/promises';

/**
 * A stand-in upstream resolver that answers every A query with a documentation
 * address and everything else with no records, so test lookups never leave the machine.
 */
export async function startFakeUpstream() {
  const socket = createSocket('udp4');
  socket.on('message', (query, sender) => {
    // The question ends after its name (a zero byte), type and class.
    let end = 12;
    while (query[end] !== 0) end += query[end] + 1;
    const question = query.subarray(12, end + 5);
    const isA = query.readUInt16BE(end + 1) === 1;

    const header = Buffer.alloc(12);
    query.copy(header, 0, 0, 2);
    header.writeUInt16BE(0x8180, 2);
    header.writeUInt16BE(1, 4);
    header.writeUInt16BE(isA ? 1 : 0, 6);
    // name pointer, type A, class IN, TTL 1, 4 bytes: 192.0.2.53
    const answer = Buffer.from([0xc0, 0x0c, 0, 1, 0, 1, 0, 0, 0, 1, 0, 4, 192, 0, 2, 53]);
    socket.send(Buffer.concat(isA ? [header, question, answer] : [header, question]), sender.port, sender.address);
  });
  await new Promise((resolve) => socket.bind(0, '127.0.0.1', resolve));
  return { port: socket.address().port, close: () => socket.close() };
}

/**
 * Looks up `name` as if from the device at `from` (any 127.x.y.z address).
 * Returns the addresses in the answer, or the error code.
 */
export async function lookup(server, from, name) {
  const resolver = new Resolver({ timeout: 2000, tries: 2 });
  resolver.setServers([server]);
  resolver.setLocalAddress(from);
  try {
    return await resolver.resolve4(name);
  } catch (error) {
    return [error.code];
  }
}
