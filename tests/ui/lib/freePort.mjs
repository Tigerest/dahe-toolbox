import { createServer } from 'node:net';

/**
 * Letting the system choose a port is not enough: it may choose one that browsers
 * never connect to, such as 6000, and then `fetch` and `WebSocket` refuse it. This
 * range has none of those.
 */
const FIRST_PORT = 20_000;
const PORT_COUNT = 10_000;

function isFree(port) {
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}

export async function findFreePort() {
  for (;;) {
    const port = FIRST_PORT + Math.floor(Math.random() * PORT_COUNT);
    if (await isFree(port)) return port;
  }
}
