import http from 'node:http';
import net, { type AddressInfo, type LookupFunction } from 'node:net';
import { lookup } from 'node:dns';
import { APP_PORT, HELPER_PORT, LLAMA_PORT, MEDIA_PORT } from '../config.js';
import { assertPublicUrl, publicLookup } from './guard.js';

/** Which addresses a proxy connects to. Refuses all others with an error. */
export interface Reach {
  check: (url: string) => URL;
  lookup: LookupFunction;
}

const PUBLIC_ONLY: Reach = { check: assertPublicUrl, lookup: publicLookup };

const OWN_PORTS = new Set([APP_PORT, LLAMA_PORT, MEDIA_PORT, HELPER_PORT].map(String));

/** Programs on this computer, such as one that is being built, but never the app itself or its engines. */
export const LOCAL_ONLY: Reach = {
  check: (raw) => {
    const url = new URL(raw);
    if (!['localhost', '127.0.0.1'].includes(url.hostname) || OWN_PORTS.has(url.port)) throw new Error('Refusing this address');
    return url;
  },
  lookup: (hostname, options, callback) => lookup(hostname, options, callback),
};

export interface Proxy {
  url: string;
  close: () => void;
}

/**
 * A proxy for the app's browsers that only connects to allowed addresses, normally all public ones. The check is
 * made on the connection itself, so redirects and changing DNS answers cannot get around it.
 */
export async function startProxy(reach = PUBLIC_ONLY): Promise<Proxy> {
  const sockets = new Set<net.Socket>();
  const track = <T extends net.Socket>(socket: T): T => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    return socket;
  };

  const server = http.createServer((req, res) => {
    const refuse = () => {
      if (!res.headersSent) res.writeHead(403);
      res.end();
    };
    try {
      const url = reach.check(req.url ?? '');
      const upstream = http.request(url, { method: req.method, headers: req.headers, lookup: reach.lookup }, (reply) => {
        res.writeHead(reply.statusCode ?? 502, reply.headers);
        reply.on('error', () => res.destroy());
        reply.pipe(res);
      });
      upstream.on('error', refuse);
      res.on('close', () => upstream.destroy());
      req.pipe(upstream);
    } catch {
      refuse();
    }
  });
  server.on('connection', track);
  // HTTPS and web sockets ask for a tunnel.
  server.on('connect', (req: http.IncomingMessage, client: net.Socket, head: Buffer) => {
    client.on('error', () => client.destroy());
    try {
      const { hostname, port } = reach.check(`https://${req.url}`);
      const host = hostname.replace(/^\[|\]$/g, '');
      const upstream = track(net.connect({ host, port: Number(port || 443), lookup: reach.lookup }));
      upstream.on('connect', () => {
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        upstream.write(head);
        upstream.pipe(client).pipe(upstream);
      });
      upstream.on('error', () => client.destroy());
      client.on('close', () => upstream.destroy());
    } catch {
      client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => {
      server.close();
      for (const socket of sockets) socket.destroy();
    },
  };
}
